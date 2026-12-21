import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';

import { Box, Dataset, Study } from '../dataset';
import { Decoder } from '../dicom/decoder';
import { defaultVoi, ImageInfo } from '../dicom/image';
import { openImage } from '../dicom/source';
import { Aim, ImagePoint } from '../motion/aim';
import { Camera, Point } from '../motion/camera';
import { Contrast } from '../motion/contrast';
import { Gestures } from '../motion/gestures';
import { listenTo } from '../motion/pointers';
import { Area } from '../reading/layout';
import { windowOf } from '../reading/stats';
import { rotate, toStored } from '../reading/orientation';
import { Loop } from '../render/loop';
import { loupe } from '../render/loupe';
import { Marks, Overlay } from '../render/overlay';
import { ImageTexture, Layer, Renderer } from '../render/renderer';
import { Approach, Breast, Target } from './approach';
import { depth, Depth } from './depth';

/** The stereo images show the breast moved sideways by up to this much, in pixels. */
const MARGIN = 300;
const NAMES = ['−15°', '+15°'];

/**
 * Biopsy planning on a simulated stereotactic pair: aim at the lesion on the −15° image, then on
 * the +15° image, where the second aim is held on the line the lesion must lie on. The sideways
 * shift between the two gives the lesion's height above the detector.
 */
@Component({
  selector: 'app-biopsy',
  imports: [Approach],
  template: `
    <nav aria-label="View">
      @for (view of study().views; track view.view; let i = $index) {
        <button type="button" [attr.aria-pressed]="i === selected()" (click)="selected.set(i)">
          {{ view.view.toUpperCase() }}
        </button>
      }
      <button type="button" class="export" [disabled]="!result() || !source()" (click)="export()">
        Export DICOM SR
      </button>
    </nav>
    <div class="body">
      <div class="stage" #stage>
        <canvas #canvas tabindex="0" role="img" [attr.aria-label]="description()"></canvas>
        <canvas #overlay aria-hidden="true"></canvas>
        @for (cell of cells(); track $index) {
          <span class="label" [style.left.px]="cell.x" [style.top.px]="cell.y">{{
            names[$index]
          }}</span>
        }
        @if (result(); as r) {
          <p class="report">
            Height {{ r.frames.toFixed(1) }} frames, about {{ r.millimetres.toFixed(0) }} mm above
            the detector
            @if (r.truth !== undefined) {
              · Duke central slice {{ r.truth }}, {{ abs(r.frames - r.truth).toFixed(1) }} frames
              off
            }
          </p>
        } @else {
          <p class="status">{{ step() }}</p>
        }
      </div>
      @if (breast(); as b) {
        <app-approach [breast]="b" [target]="target()" />
      }
    </div>
  `,
  styles: `
    :host {
      display: grid;
      grid-template: auto minmax(0, 1fr) / minmax(0, 1fr);
      min-height: 0;
    }
    nav {
      display: flex;
      gap: 4px;
      padding: 8px 16px;
    }
    button {
      height: 32px;
      padding: 0 12px;
      border: 0;
      border-radius: 6px;
      background: none;
      color: var(--muted);
      font: inherit;
      font-size: 13px;
    }
    .export {
      margin-left: auto;
      color: var(--ink);
    }
    .export:disabled {
      color: var(--muted);
      opacity: 0.5;
    }
    button[aria-pressed='true'] {
      background: var(--line);
      color: var(--ink);
    }
    .body {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(280px, 32%);
      min-height: 0;
    }
    @media (orientation: portrait) {
      .body {
        grid-template: minmax(0, 1fr) minmax(240px, 36%) / minmax(0, 1fr);
      }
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
      pointer-events: none;
    }
    .status,
    .report {
      position: absolute;
      bottom: 16px;
      left: 50%;
      translate: -50% 0;
      margin: 0;
      white-space: nowrap;
      pointer-events: none;
    }
    .status {
      color: var(--muted);
      font-size: 13px;
    }
    .report {
      padding: 8px 14px;
      border-radius: 8px;
      background: var(--surface);
      font-weight: 600;
    }
  `,
})
export class Biopsy {
  readonly study = input.required<Study>();

  private readonly dataset = inject(Dataset);
  private readonly decoder = inject(Decoder);
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly overlayCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('overlay');
  private renderer?: Renderer;
  private overlay?: Overlay;
  private readonly loop = new Loop((dt) => this.frame(dt));
  private readonly contrast = new Contrast();
  private readonly aim = new Aim({
    locate: (screen) => this.locate(screen),
    snap: (point) => point,
  });
  private readonly gestures = new Gestures({
    hit: (point) => this.cameras().find(({ placement }) => contains(placement.cell, point)),
    adjustContrast: (delta) => this.contrast.adjust(delta.y * 2, Math.exp(-delta.x / 200)),
    fitContrast: () => undefined,
    aim: (point, pen) => this.aim.start(point, pen),
    moveAim: (point) => this.aim.move(point),
    twistAim: (radians) => this.aim.twist(radians),
    releaseAim: (time) => this.aim.release(time),
    cancelAim: () => this.aim.cancel(),
    onProposal: (point) => this.onProposal(point),
    confirm: (time) => this.confirm(time),
    grabRail: () => false,
    scrub: () => undefined,
    releaseScrub: () => undefined,
    slab: () => undefined,
    tap: () => undefined,
    changed: () => this.loop.invalidate(),
  });

  /** The view to plan on: by default the first CC with a lesion. */
  protected readonly selected = linkedSignal(() => {
    const views = this.study().views;
    const index = views.findIndex((v) => v.position === 'CC' && v.findings.length);
    return Math.max(0, index);
  });
  private readonly view = computed(() => this.study().views[this.selected()]);
  private readonly area = signal<Area>({ width: 0, height: 0 });
  private readonly info = signal<ImageInfo | undefined>(undefined);
  /** The tomosynthesis image the target belongs to, for the report. */
  protected readonly source = signal<ImageInfo | undefined>(undefined);
  private textures: ImageTexture[] = [];
  protected readonly names = NAMES;
  protected readonly abs = Math.abs;
  protected readonly result = signal<(Depth & { truth?: number }) | undefined>(undefined);
  private readonly targets = signal(0);
  protected readonly step = computed(() =>
    this.targets() === 0
      ? 'Hold a finger still on the lesion in the −15° image, lift, then slide to confirm'
      : 'Now aim on the dashed line of the other image: the lesion lies on it',
  );
  protected readonly description = computed(
    () => `Simulated stereotactic pair of ${this.view().view.toUpperCase()} at −15 and +15 degrees`,
  );

  /** Millimetres per pixel, as implied by the pair's geometry. */
  private readonly pixel = computed(() => {
    const { angle, frameSpacing, shiftPerFrame } = this.view().stereo;
    return (frameSpacing * Math.tan((angle * Math.PI) / 180)) / shiftPerFrame;
  });

  /** The compressed breast and the target in millimetres, for the 3D view. */
  protected readonly breast = computed<Breast | undefined>(() => {
    const info = this.info();
    const { crop } = this.view();
    if (!info?.thickness) return undefined;
    return {
      width: crop.width * this.pixel(),
      depth: crop.height * this.pixel(),
      thickness: info.thickness,
    };
  });
  protected readonly target = computed<Target | undefined>(() => {
    const result = this.result();
    const { crop } = this.view();
    return (
      result && {
        x: (result.x - crop.x) * this.pixel(),
        y: (result.y - crop.y) * this.pixel(),
        z: result.millimetres,
      }
    );
  });

  /** The two images side by side, each fitted to show the breast and its sideways shift. */
  protected readonly cells = computed<Box[]>(() => {
    const { width, height } = this.area();
    const half = (width - 2) / 2;
    return [
      { x: 0, y: 0, width: half, height },
      { x: half + 2, y: 0, width: half, height },
    ];
  });

  private readonly cameras = computed(() => {
    const info = this.info();
    const { crop, laterality } = this.view();
    if (!info || !this.area().width) return [];
    const x = Math.max(0, crop.x - MARGIN);
    const shown = { ...crop, x, width: Math.min(info.columns, crop.x + crop.width + MARGIN) - x };
    return this.cells().map((cell) => {
      const s = Math.min(cell.width / shown.width, cell.height / shown.height);
      const fit = {
        sx: s,
        sy: s,
        tx: cell.x + (cell.width - shown.width * s) / 2 - shown.x * s,
        ty: cell.y + (cell.height - shown.height * s) / 2 - shown.y * s,
      };
      return new Camera({
        cell,
        crop: shown,
        chestWall: laterality === 'R' ? 'right' : 'left',
        fit,
        onePixel: 1 / devicePixelRatio,
      });
    });
  });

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
      listenTo(this.canvas().nativeElement, this.gestures, destroyRef, () =>
        this.loop.invalidate(),
      );
    });

    effect((onCleanup) => {
      const view = this.view();
      let stale = false;
      onCleanup(() => (stale = true));
      this.aim.cancel();
      this.aim.targets = [];
      this.targets.set(0);
      this.result.set(undefined);
      this.source.set(undefined);
      this.load(view.stereo.file, () => stale);
      openImage(this.dataset.url + view.file).then((image) => stale || this.source.set(image.info));
    });

    effect(() => {
      this.cameras();
      this.loop.invalidate();
    });
  }

  private async load(file: string, stale: () => boolean): Promise<void> {
    const image = await openImage(this.dataset.url + file);
    const frames = await Promise.all(
      [0, 1].map(async (i) => this.decoder.decode(await image.frame(i))),
    );
    if (stale()) return;
    this.renderer ??= new Renderer(this.canvas().nativeElement);
    this.overlay ??= new Overlay(this.overlayCanvas().nativeElement);
    this.textures.forEach((texture) => this.renderer!.release(texture));
    this.textures = frames.map((frame) => this.renderer!.upload(frame));
    // Averaging the frames narrows the range of values, and the breast's edge, where fewer frames
    // overlap, fades out: fit the window to the central half of the breast.
    const { x, y, width, height } = this.view().crop;
    const center = { x: x + width / 4, y: y + height / 4, width: width / 2, height: height / 2 };
    const window = windowOf(frames[0].pixels, image.info.columns, center);
    this.contrast.set({ ...defaultVoi(image.info), ...window });
    this.info.set(image.info);
  }

  private frame(dt: number): boolean {
    const cameras = this.cameras();
    const info = this.info();
    cameras.forEach((camera) => camera.step(dt));
    this.contrast.step(dt);
    const voi = this.contrast.value;
    const rotate180 = this.view().rotate180;
    if (!info || !this.renderer) return false;

    const layers: Layer[] = cameras.map((camera, i) => ({
      texture: this.textures[i],
      info,
      cell: camera.placement.cell,
      transform: rotate(camera.transform, rotate180, info),
      voi,
    }));
    const aimed = this.aim.point();
    const aiming = this.aim.aiming;
    let mark: Marks['loupe'];
    if (this.aim.loupe && aiming && aimed) {
      const scale = cameras[aimed.view].transform.sx;
      const texture = this.textures[aimed.view];
      const magnified = loupe(aiming.screen, aimed, scale, this.aim.magnification, this.area(), {
        texture,
        info,
        rotate180,
        voi,
      });
      layers.push(magnified.layer);
      mark = magnified.mark;
    }
    const { width, height } = this.area();
    this.renderer.draw(layers, width, height, devicePixelRatio);

    const now = performance.now();
    const proposal = this.aim.proposal;
    const guide = this.guide();
    this.overlay?.draw(
      {
        findings: [],
        rails: [],
        arcs: [],
        nipples: [],
        lines: guide ? [guide] : [],
        loupe: mark,
        crosshair: mark ?? (aimed && this.toScreen(aimed)),
        proposal: proposal && { point: this.toScreen(proposal)!, age: now - proposal.time },
        targets: this.aim.targets.map((t) => ({ point: this.toScreen(t)!, age: now - t.time })),
      },
      width,
      height,
      devicePixelRatio,
    );
    const placed = [proposal, ...this.aim.targets].some((p) => p && now - p.time < 400);
    return placed || this.contrast.moving || cameras.some((camera) => camera.moving);
  }

  /** The line the lesion must lie on in the image without a target yet. */
  private guide(): { from: Point; to: Point } | undefined {
    const [first] = this.aim.targets;
    if (!first || this.aim.targets.length > 1) return undefined;
    const other = 1 - first.view;
    const cell = this.cameras()[other]?.placement.cell;
    const y = this.toScreen({ view: other, x: 0, y: first.y })?.y;
    return cell && y !== undefined
      ? { from: { x: cell.x, y }, to: { x: cell.x + cell.width, y } }
      : undefined;
  }

  /** The image point under a screen point, held on the guide line once the other image has a target. */
  private locate(screen: Point): ImagePoint | undefined {
    const cameras = this.cameras();
    const view = cameras.findIndex(({ placement }) => contains(placement.cell, screen));
    if (view < 0) return undefined;
    const t = cameras[view].transform;
    const held = this.aim.targets.find((target) => target.view !== view);
    return { view, x: (screen.x - t.tx) / t.sx, y: held ? held.y : (screen.y - t.ty) / t.sy };
  }

  private toScreen({ view, x, y }: ImagePoint): Point | undefined {
    const t = this.cameras()[view]?.transform;
    return t && { x: x * t.sx + t.tx, y: y * t.sy + t.ty };
  }

  private onProposal(screen: Point): boolean {
    const proposal = this.aim.proposal && this.toScreen(this.aim.proposal);
    return !!proposal && Math.hypot(proposal.x - screen.x, proposal.y - screen.y) < 32;
  }

  /** Save the target as a DICOM structured report, on the frame of the tomosynthesis at its height. */
  protected async export(): Promise<void> {
    const [result, source] = [this.result(), this.source()];
    if (!result || !source) return;
    const { targetReport } = await import('./report');
    const view = this.view();
    const { x, y } = toStored(result, view.rotate180, source);
    const frame = Math.min(source.frames - 1, Math.max(0, Math.round(result.frames)));
    const report = targetReport(source, { x, y, frame, millimetres: result.millimetres });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([report], { type: 'application/dicom' }));
    link.download = `${this.study().id}-${view.view}-target.dcm`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  /** Keep one target per image; with both, work out the height and compare it with Duke. */
  private confirm(time: number): void {
    this.aim.confirm(time);
    const latest = new Map(this.aim.targets.map((t) => [t.view, t]));
    this.aim.targets = [...latest.values()];
    this.targets.set(this.aim.targets.length);
    const [minus, plus] = [latest.get(0), latest.get(1)];
    const view = this.view();
    if (!minus || !plus) return;
    const result = depth(minus, plus, view.stereo, view.rotate180);
    const nearest = [...view.findings].sort((a, b) => distance(a, result) - distance(b, result))[0];
    this.result.set({ ...result, truth: nearest?.slice });
  }
}

function distance(box: Box, p: Point): number {
  return Math.hypot(box.x + box.width / 2 - p.x, box.y + box.height / 2 - p.y);
}

function contains({ x, y, width, height }: Box, p: Point): boolean {
  return p.x >= x && p.x < x + width && p.y >= y && p.y < y + height;
}
