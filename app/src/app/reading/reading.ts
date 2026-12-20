import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { Box, CaseView, Dataset, Study } from '../dataset';
import { Decoder } from '../dicom/decoder';
import { defaultVoi, ImageInfo, Voi } from '../dicom/image';
import { openImage } from '../dicom/source';
import { Camera, Point } from '../motion/camera';
import { Contrast } from '../motion/contrast';
import { ContrastVariant, Gestures } from '../motion/gestures';
import { Loop } from '../render/loop';
import { Perf } from '../render/perf';
import { ImageTexture, Layer, Renderer } from '../render/renderer';
import { ContrastBar } from './contrast-bar';
import { Area, hang, Transform } from './layout';
import { histogram, windowOf } from './stats';

interface Loaded {
  readonly view: CaseView;
  readonly info: ImageInfo;
  readonly texture: ImageTexture;
  /** The decoded frame, kept for statistics. */
  readonly pixels: Uint16Array;
  readonly counts: Uint32Array;
}

/** A fitted window looks at the tissue within this distance of the fingers, in CSS pixels. */
const FIT_RADIUS = 40;

const origin: Point = { x: 0, y: 0 };

/** Keys and what they do to the view touched last. */
const KEYS: Record<string, (camera: Camera) => void> = {
  f: (c) => c.zoomTo(c.placement.fit.sx),
  a: (c) => c.zoomTo(c.placement.onePixel),
  '+': (c) => c.zoomTo(c.transform.sx * 1.5),
  '=': (c) => c.zoomTo(c.transform.sx * 1.5),
  '-': (c) => c.zoomTo(c.transform.sx / 1.5),
  ArrowLeft: (c) => c.jump(1, origin, { x: 64, y: 0 }),
  ArrowRight: (c) => c.jump(1, origin, { x: -64, y: 0 }),
  ArrowUp: (c) => c.jump(1, origin, { x: 0, y: 64 }),
  ArrowDown: (c) => c.jump(1, origin, { x: 0, y: -64 }),
};

/**
 * Shows the four views of a study, hung back to back at the same physical size, and lets each
 * one be panned and zoomed by touch, mouse, trackpad or keyboard. Pointer events go straight to
 * the gesture engine and the drawing loop, outside Angular's change detection.
 */
@Component({
  selector: 'app-reading',
  imports: [ContrastBar],
  template: `
    <div class="stage" #stage>
      <canvas #canvas tabindex="0" role="img" [attr.aria-label]="description()"></canvas>
      @for (label of labels(); track label.text) {
        <span
          class="label"
          [class.outer-right]="label.right"
          [style.left.px]="label.x"
          [style.top.px]="label.y"
        >
          {{ label.text }}
        </span>
      }
      @if (perf(); as p) {
        <output class="perf">{{ p.fps }} fps · p95 {{ p.p95.toFixed(1) }} ms</output>
      }
      @if (error(); as message) {
        <p class="status">{{ message }}</p>
      } @else if (loaded().length < study().views.length) {
        <p class="status">Loading {{ study().id }}</p>
      }
    </div>
    <app-contrast-bar
      [voi]="voi()"
      [counts]="counts()"
      [max]="max()"
      [(variant)]="variant"
      (voiChange)="setWindow($event)"
      (restore)="resetWindow()"
      (thumb)="gestures.thumb = $event"
    />
  `,
  styles: `
    :host {
      display: grid;
      grid-template-rows: 1fr auto;
      min-height: 0;
    }
    .stage {
      position: relative;
      overflow: hidden;
    }
    canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      outline: none;
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
    }
    .label {
      position: absolute;
      padding: 8px 10px;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.04em;
      pointer-events: none;
    }
    .outer-right {
      translate: -100% 0;
    }
    .perf {
      position: absolute;
      right: 12px;
      bottom: 12px;
      font-size: 12px;
      color: var(--muted);
    }
    .status {
      position: absolute;
      inset: auto 0 16px;
      margin: 0;
      text-align: center;
      color: var(--muted);
    }
  `,
})
export class Reading {
  readonly study = input.required<Study>();

  private readonly dataset = inject(Dataset);
  private readonly decoder = inject(Decoder);
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private renderer?: Renderer;
  private readonly loop = new Loop((dt) => this.frame(dt));
  private readonly meter = new Perf();
  private readonly contrast = new Contrast();
  protected readonly gestures = new Gestures((point) => this.hit(point), {
    adjust: (delta) => this.adjustWindow(delta),
    fit: (point) => this.fitWindow(point),
  });

  private readonly area = signal<Area>({ width: 0, height: 0 });
  protected readonly loaded = signal<readonly Loaded[]>([]);
  protected readonly error = signal('');
  protected readonly perf = signal<{ fps: number; p95: number } | undefined>(undefined);
  protected readonly variant = signal<ContrastVariant>('slide');
  /** The window drawn last, for the controls. */
  protected readonly voi = signal<Voi>({ center: 0, width: 1, fn: 'LINEAR' });

  /** The histogram of every loaded view, and the range of stored values. */
  protected readonly counts = computed(() => {
    const total = new Uint32Array(256);
    for (const { counts } of this.loaded()) counts.forEach((count, i) => (total[i] += count));
    return total;
  });
  protected readonly max = computed(() => 1 << (this.loaded()[0]?.info.bitsStored ?? 16));

  /** One camera per view of the study, reset when the layout changes. */
  private readonly cameras = computed(() => {
    const views = this.study().views;
    const area = this.area();
    if (!area.width || !area.height) return [];
    return hang(views, area).map(
      ({ cell, transform }, i) =>
        new Camera({
          cell,
          crop: views[i].crop,
          chestWall: views[i].laterality === 'R' ? 'right' : 'left',
          fit: transform,
          onePixel: 1 / devicePixelRatio,
        }),
    );
  });

  /** Each view's name in the top corner of its cell, away from the chest wall. */
  protected readonly labels = computed(() =>
    this.loaded().flatMap(({ view }) => {
      const camera = this.cameras()[this.study().views.indexOf(view)];
      if (!camera) return [];
      const { cell } = camera.placement;
      const right = view.laterality === 'L';
      return {
        text: view.view.toUpperCase(),
        right,
        x: right ? cell.x + cell.width : cell.x,
        y: cell.y,
      };
    }),
  );

  protected readonly description = computed(
    () =>
      `${this.study()
        .views.map((v) => v.view.toUpperCase())
        .join(', ')} views of study ${this.study().id}`,
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      this.area.set({ width, height });
    });
    destroyRef.onDestroy(() => {
      resize.disconnect();
      this.loop.stop();
    });

    afterNextRender(() => {
      resize.observe(this.stage().nativeElement);
      this.listen(this.canvas().nativeElement, destroyRef);
    });

    effect(() => (this.gestures.variant = this.variant()));

    effect((onCleanup) => {
      const study = this.study();
      let stale = false;
      onCleanup(() => {
        stale = true;
        untracked(this.loaded).forEach(({ texture }) => this.renderer?.release(texture));
        this.loaded.set([]);
      });
      untracked(() => {
        this.error.set('');
        study.views.forEach((view) => this.load(view, () => stale));
      });
    });

    effect(() => {
      this.loaded();
      this.cameras();
      this.loop.invalidate();
    });
  }

  /** Step the cameras and draw every loaded view. Returns whether anything still moves. */
  private frame(dt: number): boolean {
    const cameras = this.cameras();
    cameras.forEach((camera) => camera.step(dt));
    this.contrast.step(dt);
    const voi = this.contrast.value;
    this.voi.set(voi);
    const layers = this.loaded().flatMap(({ view, info, texture }): Layer[] => {
      const camera = cameras[this.study().views.indexOf(view)];
      if (!camera) return [];
      const t = camera.transform;
      return [
        {
          texture,
          info,
          cell: camera.placement.cell,
          transform: view.rotate180 ? rotated(t, info) : t,
          voi,
        },
      ];
    });
    if (this.renderer && layers.length) {
      const start = performance.now();
      const { width, height } = this.area();
      this.renderer.draw(layers, width, height, devicePixelRatio);
      this.meter.record(start, performance.now() - start);
    }
    return this.contrast.moving || cameras.some((camera) => camera.moving);
  }

  protected setWindow(window: { center: number; width: number }): void {
    this.contrast.set({ ...window, fn: this.contrast.value.fn });
    this.loop.invalidate();
  }

  protected resetWindow(): void {
    const first = this.loaded()[0];
    if (first) this.contrast.animateTo(defaultVoi(first.info));
    this.loop.invalidate();
  }

  /** Up brightens (lowers the level), right adds contrast (narrows the window). */
  private adjustWindow(delta: Point): void {
    this.contrast.adjust((delta.y * this.max()) / 600, Math.exp(-delta.x / 200));
  }

  /** Fit the window to the tissue around a point of a view. */
  private fitWindow(point: Point): void {
    const camera = this.hit(point);
    const loaded = this.loaded().find(
      ({ view }) => this.cameras()[this.study().views.indexOf(view)] === camera,
    );
    if (!camera || !loaded) return;
    const { info, pixels, view } = loaded;
    const t = camera.transform;
    const r = FIT_RADIUS / t.sx;
    let [x, y] = [(point.x - t.tx) / t.sx, (point.y - t.ty) / t.sy];
    if (view.rotate180) [x, y] = [info.columns - x, info.rows - y];
    const [x0, y0] = [Math.max(0, Math.round(x - r)), Math.max(0, Math.round(y - r))];
    const [x1, y1] = [
      Math.min(info.columns, Math.round(x + r)),
      Math.min(info.rows, Math.round(y + r)),
    ];
    const window = windowOf(pixels, info.columns, {
      x: x0,
      y: y0,
      width: x1 - x0,
      height: y1 - y0,
    });
    if (window) this.contrast.animateTo(window);
  }

  private hit(point: Point): Camera | undefined {
    return this.cameras().find(({ placement }) => contains(placement.cell, point));
  }

  /** The view touched last, or the first one. */
  private active(): Camera | undefined {
    const cameras = this.cameras();
    return cameras.find((camera) => camera === this.gestures.active) ?? cameras[0];
  }

  private listen(canvas: HTMLCanvasElement, destroyRef: DestroyRef): void {
    const point = (e: MouseEvent): Point => ({ x: e.offsetX, y: e.offsetY });
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      handle: (e: HTMLElementEventMap[K]) => void,
    ) => {
      const listener = (e: HTMLElementEventMap[K]) => {
        handle(e);
        this.loop.invalidate();
      };
      canvas.addEventListener(type, listener, { passive: false });
      destroyRef.onDestroy(() => canvas.removeEventListener(type, listener));
    };

    on('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.gestures.down(e.pointerId, point(e), e.timeStamp, e.button);
    });
    on('contextmenu', (e) => e.preventDefault());
    on('pointermove', (e) => this.gestures.move(e.pointerId, point(e), e.timeStamp));
    on('pointerup', (e) => this.gestures.up(e.pointerId, point(e), e.timeStamp));
    on('pointercancel', (e) => this.gestures.cancel(e.pointerId, e.timeStamp));
    on('wheel', (e) => {
      e.preventDefault();
      const camera = this.hit(point(e));
      if (!camera) return;
      this.gestures.active = camera;
      const scale = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
      // Trackpad pinches arrive as wheel events with ctrlKey set.
      if (e.ctrlKey || e.metaKey)
        camera.jump(Math.exp((-e.deltaY * scale) / 100), point(e), origin);
      else camera.jump(1, point(e), { x: -e.deltaX * scale, y: -e.deltaY * scale });
    });
    on('keydown', (e) => {
      if (e.key === 'p') return this.togglePerf();
      if (e.key === 'r') return this.resetWindow();
      const command = KEYS[e.key];
      const camera = this.active();
      if (!command || !camera) return;
      e.preventDefault();
      command(camera);
    });
  }

  private togglePerf(): void {
    if (this.perf()) return this.perf.set(undefined);
    const update = () => {
      if (!this.perf()) return;
      this.perf.set(this.meter.summary(performance.now()));
      setTimeout(update, 500);
    };
    this.perf.set(this.meter.summary(performance.now()));
    setTimeout(update, 500);
  }

  /** Show the central frame of a view. */
  private async load(view: CaseView, stale: () => boolean): Promise<void> {
    try {
      const image = await openImage(this.dataset.url + view.file);
      const bytes = await image.frame(Math.floor(image.info.frames / 2));
      const frame = await this.decoder.decode(bytes);
      if (stale()) return;
      this.renderer ??= new Renderer(this.canvas().nativeElement);
      const texture = this.renderer.upload(frame);
      const { info } = image;
      const counts = histogram(frame.pixels, info.columns, view.crop, info.bitsStored);
      if (!this.loaded().length) this.contrast.set(defaultVoi(info));
      this.loaded.update((loaded) => [
        ...loaded,
        { view, info, texture, pixels: frame.pixels, counts },
      ]);
    } catch (error) {
      if (!stale()) this.error.set(`Could not show ${view.view.toUpperCase()}: ${error}`);
    }
  }
}

/** The transform of the stored frame when the manifest asks for a 180 degree rotation. */
function rotated(t: Transform, info: ImageInfo): Transform {
  return { sx: -t.sx, sy: -t.sy, tx: t.tx + t.sx * info.columns, ty: t.ty + t.sy * info.rows };
}

function contains({ x, y, width, height }: Box, p: Point): boolean {
  return p.x >= x && p.x < x + width && p.y >= y && p.y < y + height;
}
