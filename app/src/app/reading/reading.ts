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
import { Aim, AimVariant, ImagePoint } from '../motion/aim';
import { Camera, Point } from '../motion/camera';
import { Contrast } from '../motion/contrast';
import { ContrastVariant, Gestures } from '../motion/gestures';
import { Loop } from '../render/loop';
import { Marks, Overlay } from '../render/overlay';
import { Perf } from '../render/perf';
import { ImageTexture, Layer, Renderer } from '../render/renderer';
import { Area, hang, Transform } from './layout';
import { brightest, histogram, windowOf } from './stats';
import { Toolbar } from './toolbar';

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
/** The loupe's radius, and how far above the finger its center sits, in CSS pixels. */
const LOUPE_RADIUS = 80;
const LOUPE_OFFSET = 120;
/** A slide that starts this close to a proposed target confirms it, in CSS pixels. */
const PROPOSAL_REACH = 32;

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

const HINTS: Record<ContrastVariant | AimVariant, string> = {
  slide: 'Slide two fingers to change contrast',
  thumb: 'Hold the button and drag one finger to change contrast',
  tap: 'Tap the tissue with two fingers to fit the contrast to it',
  loupe: 'Hold a finger still to aim through the loupe, turn a second finger to magnify it',
  direct: 'Hold a finger still to aim under it',
};

/**
 * Shows the four views of a study, hung back to back at the same physical size, and lets each
 * one be panned, zoomed, contrasted and aimed at by touch, pen, mouse, trackpad or keyboard.
 * Pointer events go straight to the gesture engine and the drawing loop, outside Angular's change
 * detection; images, loupe and marks are drawn in the same frame.
 */
@Component({
  selector: 'app-reading',
  imports: [Toolbar],
  template: `
    <div class="stage" #stage>
      <canvas #canvas tabindex="0" role="img" [attr.aria-label]="description()"></canvas>
      <canvas #overlay aria-hidden="true"></canvas>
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
      } @else {
        <p class="status">{{ hint() }}</p>
      }
    </div>
    <app-toolbar
      [voi]="voi()"
      [counts]="counts()"
      [max]="max()"
      [(contrast)]="contrastVariant"
      [(aim)]="aimVariant"
      [(magnet)]="magnet"
      [(findings)]="findings"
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
    canvas[aria-hidden] {
      pointer-events: none;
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
      inset: auto 0 12px;
      margin: 0;
      text-align: center;
      font-size: 13px;
      color: var(--muted);
      pointer-events: none;
    }
  `,
})
export class Reading {
  readonly study = input.required<Study>();

  private readonly dataset = inject(Dataset);
  private readonly decoder = inject(Decoder);
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly overlayCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('overlay');
  private renderer?: Renderer;
  private overlay?: Overlay;
  private readonly loop = new Loop((dt) => this.frame(dt));
  private readonly meter = new Perf();
  private readonly contrast = new Contrast();
  private readonly aim = new Aim({
    locate: (screen) => this.locate(screen),
    snap: (point, radius) => this.snap(point, radius),
  });
  protected readonly gestures = new Gestures({
    hit: (point) => this.cameras().find(({ placement }) => contains(placement.cell, point)),
    adjustContrast: (delta) => this.adjustWindow(delta),
    fitContrast: (point) => this.fitWindow(point),
    aim: (point, pen) => this.aim.start(point, pen),
    moveAim: (point) => this.aim.move(point),
    twistAim: (radians) => this.aim.twist(radians),
    releaseAim: (time) => this.aim.release(time),
    cancelAim: () => this.aim.cancel(),
    onProposal: (point) => this.onProposal(point),
    confirm: (time) => this.aim.confirm(time),
    changed: () => this.loop.invalidate(),
  });

  private readonly area = signal<Area>({ width: 0, height: 0 });
  protected readonly loaded = signal<readonly Loaded[]>([]);
  protected readonly error = signal('');
  protected readonly perf = signal<{ fps: number; p95: number } | undefined>(undefined);
  protected readonly contrastVariant = signal<ContrastVariant>('slide');
  protected readonly aimVariant = signal<AimVariant>('loupe');
  protected readonly magnet = signal(false);
  protected readonly findings = signal(false);
  /** The window drawn last, for the controls. */
  protected readonly voi = signal<Voi>({ center: 0, width: 1, fn: 'LINEAR' });

  /** The histogram of every loaded view, and the range of stored values. */
  protected readonly counts = computed(() => {
    const total = new Uint32Array(256);
    for (const { counts } of this.loaded()) counts.forEach((count, i) => (total[i] += count));
    return total;
  });
  protected readonly max = computed(() => 1 << (this.loaded()[0]?.info.bitsStored ?? 16));
  protected readonly hint = computed(
    () => `${HINTS[this.contrastVariant()]} · ${HINTS[this.aimVariant()]}`,
  );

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

    effect(() => {
      this.gestures.variant = this.contrastVariant();
      this.aim.variant = this.aimVariant();
      this.aim.magnet = this.magnet();
      this.findings();
      this.loop.invalidate();
    });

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
        this.aim.cancel();
        this.aim.targets = [];
        study.views.forEach((view) => this.load(view, () => stale));
      });
    });

    effect(() => {
      this.loaded();
      this.cameras();
      this.loop.invalidate();
    });
  }

  /** Step everything that moves, then draw the views, the loupe and the marks. */
  private frame(dt: number): boolean {
    const now = performance.now();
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
        { texture, info, cell: camera.placement.cell, transform: rotate(t, view, info), voi },
      ];
    });

    const aimed = this.aim.point();
    const aiming = this.aim.aiming;
    const loaded = aimed && this.loadedAt(aimed.view);
    let loupe: Marks['loupe'];
    if (this.aim.loupe && aiming && aimed && loaded) {
      const center = loupeCenter(aiming.screen, this.area());
      const s = cameras[aimed.view].transform.sx * this.aim.magnification;
      const t = { sx: s, sy: s, tx: center.x - aimed.x * s, ty: center.y - aimed.y * s };
      const r = LOUPE_RADIUS;
      layers.push({
        texture: loaded.texture,
        info: loaded.info,
        cell: { x: center.x - r, y: center.y - r, width: 2 * r, height: 2 * r },
        transform: rotate(t, loaded.view, loaded.info),
        voi,
        circle: { ...center, r },
      });
      loupe = { ...center, r, magnification: this.aim.magnification };
    }

    const { width, height } = this.area();
    if (this.renderer && layers.length) {
      const start = performance.now();
      this.renderer.draw(layers, width, height, devicePixelRatio);
      this.meter.record(start, performance.now() - start);
    }
    this.overlay?.draw(this.marks(now, loupe, aimed), width, height, devicePixelRatio);

    const settling = [this.aim.proposal, ...this.aim.targets].some((p) => p && now - p.time < 400);
    return settling || this.contrast.moving || cameras.some((camera) => camera.moving);
  }

  private marks(now: number, loupe: Marks['loupe'], aimed?: ImagePoint): Marks {
    const findings = this.findings()
      ? this.loaded().flatMap(({ view }) =>
          view.findings.map((box) => this.toScreenBox(this.study().views.indexOf(view), box)),
        )
      : [];
    const proposal = this.aim.proposal;
    return {
      findings: findings.filter((box) => box !== undefined),
      loupe,
      crosshair: loupe ?? (aimed && this.toScreen(aimed)),
      proposal: proposal && { point: this.toScreen(proposal)!, age: now - proposal.time },
      targets: this.aim.targets.map((target) => ({
        point: this.toScreen(target)!,
        age: now - target.time,
        error: this.findings() ? this.nearestFinding(target) : undefined,
      })),
    };
  }

  /** The center of the closest Duke box in the target's view, and its distance in pixels. */
  private nearestFinding(target: ImagePoint): { to: Point; px: number } | undefined {
    const view = this.study().views[target.view];
    const [best] = view.findings
      .map((f) => ({ x: f.x + f.width / 2, y: f.y + f.height / 2 }))
      .map((c) => ({ c, px: Math.hypot(c.x - target.x, c.y - target.y) }))
      .sort((a, b) => a.px - b.px);
    const to = best && this.toScreen({ view: target.view, ...best.c });
    return to && { to, px: best.px };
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
  private fitWindow(screen: Point): void {
    const point = this.locate(screen);
    const loaded = point && this.loadedAt(point.view);
    if (!point || !loaded) return;
    const { info, pixels } = loaded;
    const r = FIT_RADIUS / this.cameras()[point.view].transform.sx;
    const { x, y } = toStored(point, loaded);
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

  /** The image point under a screen point. */
  private locate(screen: Point): ImagePoint | undefined {
    const cameras = this.cameras();
    const view = cameras.findIndex(({ placement }) => contains(placement.cell, screen));
    if (view < 0) return undefined;
    const t = cameras[view].transform;
    return { view, x: (screen.x - t.tx) / t.sx, y: (screen.y - t.ty) / t.sy };
  }

  private toScreen({ view, x, y }: ImagePoint): Point | undefined {
    const t = this.cameras()[view]?.transform;
    return t && { x: x * t.sx + t.tx, y: y * t.sy + t.ty };
  }

  private toScreenBox(view: number, box: Box): Box | undefined {
    const corner = this.toScreen({ view, x: box.x, y: box.y });
    const s = this.cameras()[view]?.transform.sx ?? 0;
    return corner && { ...corner, width: box.width * s, height: box.height * s };
  }

  /** The brightest spot within `radius` screen pixels of a point, for the magnet. */
  private snap(point: ImagePoint, radius: number): ImagePoint {
    const loaded = this.loadedAt(point.view);
    if (!loaded) return point;
    const { info, pixels } = loaded;
    const stored = toStored(point, loaded);
    const r = radius / this.cameras()[point.view].transform.sx;
    const spot = brightest(pixels, info.columns, info.rows, stored.x, stored.y, r);
    return { view: point.view, ...toStored({ view: point.view, ...spot }, loaded) };
  }

  private onProposal(screen: Point): boolean {
    const proposal = this.aim.proposal && this.toScreen(this.aim.proposal);
    return !!proposal && Math.hypot(proposal.x - screen.x, proposal.y - screen.y) < PROPOSAL_REACH;
  }

  private loadedAt(view: number): Loaded | undefined {
    return this.loaded().find((loaded) => loaded.view === this.study().views[view]);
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
      this.gestures.down(e.pointerId, point(e), e.timeStamp, e.button, e.pointerType === 'pen');
    });
    on('pointermove', (e) => this.gestures.move(e.pointerId, point(e), e.timeStamp));
    on('pointerup', (e) => this.gestures.up(e.pointerId, point(e), e.timeStamp));
    on('pointercancel', (e) => this.gestures.cancel(e.pointerId, e.timeStamp));
    on('contextmenu', (e) => e.preventDefault());
    on('wheel', (e) => {
      e.preventDefault();
      const camera = this.cameras().find(({ placement }) => contains(placement.cell, point(e)));
      if (!camera) return;
      this.gestures.active = camera;
      const scale = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
      // Trackpad pinches arrive as wheel events with ctrlKey set.
      if (e.ctrlKey || e.metaKey) {
        camera.jump(Math.exp((-e.deltaY * scale) / 100), point(e), origin);
      } else {
        camera.jump(1, point(e), { x: -e.deltaX * scale, y: -e.deltaY * scale });
      }
    });
    on('keydown', (e) => {
      if (e.key === 'p') return this.togglePerf();
      if (e.key === 'r') return this.resetWindow();
      if (e.key === 'Enter') return this.aim.confirm(e.timeStamp);
      if (e.key === 'Escape') return this.aim.cancel();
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
      this.overlay ??= new Overlay(this.overlayCanvas().nativeElement);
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

/** The transform of the stored frame, rotated by 180 degrees when the manifest asks for it. */
function rotate(t: Transform, view: CaseView, info: ImageInfo): Transform {
  if (!view.rotate180) return t;
  return { sx: -t.sx, sy: -t.sy, tx: t.tx + t.sx * info.columns, ty: t.ty + t.sy * info.rows };
}

/** A point of the manifest's image in the stored frame, or back: the rotation is its own inverse. */
function toStored(point: ImagePoint, { view, info }: Loaded): Point {
  return view.rotate180
    ? { x: info.columns - point.x, y: info.rows - point.y }
    : { x: point.x, y: point.y };
}

/** Above the finger so it stays in sight, or below near the top; always inside the area. */
function loupeCenter(finger: Point, area: Area): Point {
  const r = LOUPE_RADIUS;
  const y = finger.y - LOUPE_OFFSET - r < 0 ? finger.y + LOUPE_OFFSET : finger.y - LOUPE_OFFSET;
  return { x: Math.min(Math.max(finger.x, r), area.width - r), y };
}

function contains({ x, y, width, height }: Box, p: Point): boolean {
  return p.x >= x && p.x < x + width && p.y >= y && p.y < y + height;
}
