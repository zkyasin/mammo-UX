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
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { Box, Dataset, Study } from '../dataset';
import { Decoder } from '../dicom/decoder';
import { defaultVoi, Voi } from '../dicom/image';
import { openImage } from '../dicom/source';
import { Stack } from '../dicom/stack';
import { Aim, AimVariant, ImagePoint } from '../motion/aim';
import { Camera, Point } from '../motion/camera';
import { Contrast } from '../motion/contrast';
import { ContrastVariant, Gestures } from '../motion/gestures';
import { at, listenTo } from '../motion/pointers';
import { Loop } from '../render/loop';
import { loupe } from '../render/loupe';
import { Marks, Overlay, Rail } from '../render/overlay';
import { Perf } from '../render/perf';
import { Layer, Renderer } from '../render/renderer';
import { locate } from './clock';
import { Area, hang, Layout } from './layout';
import { rotate, toStored } from './orientation';
import { Pane } from './pane';
import { BLOCK, Coverage } from './coverage';
import { brightest, grayGap, histogram, windowOf } from './stats';
import { Hold } from './hold';
import { Arrangement, Toolbar } from './toolbar';

/** A lab trial on one view, in image pixels of that view. */
export type Trial =
  /** Aim at a point and confirm the target. */
  | { readonly task: 'aim'; readonly view: number; readonly x: number; readonly y: number }
  /**
   * Match a reference window, drawn on the upper half of the view: the header's window, moved by
   * `shift` widths and scaled by `scale`.
   */
  | {
      readonly task: 'contrast';
      readonly view: number;
      readonly shift: number;
      readonly scale: number;
    }
  /** Bring the lesion ringed at a point into its sharpest frame. */
  | { readonly task: 'depth'; readonly view: number; readonly x: number; readonly y: number };

/** How a trial ended: when its first input and its end came, and the state of the view then. */
export interface Outcome {
  readonly start: number;
  readonly end: number;
  /** The confirmed target, which ends an aiming trial. */
  readonly target?: ImagePoint;
  readonly window: Voi;
  /** In a contrast trial, the reference and the mean gap in gray level to it, from 0 to 1. */
  readonly reference?: Voi;
  readonly gap?: number;
  readonly frame: number;
}

/** A fitted window looks at the tissue within this distance of the fingers, in CSS pixels. */
const FIT_RADIUS = 40;
/** A slide that starts this close to a proposed target confirms it, in CSS pixels. */
const PROPOSAL_REACH = 32;
/** Decoded frames kept for the view being read, and for each of the others. */
const ACTIVE_BUDGET = 16;
const IDLE_BUDGET = 3;
/** How long a note stays after a tap, in milliseconds. */
const NOTE_TIME = 1500;

const origin: Point = { x: 0, y: 0 };

/** Keys and what they do to the view touched last. */
const KEYS: Record<string, (camera: Camera, pane: Pane) => void> = {
  f: (c) => c.zoomTo(c.placement.fit.sx),
  a: (c) => c.zoomTo(c.placement.onePixel),
  '+': (c) => c.zoomTo(c.transform.sx * 1.5),
  '=': (c) => c.zoomTo(c.transform.sx * 1.5),
  '-': (c) => c.zoomTo(c.transform.sx / 1.5),
  ArrowLeft: (c) => c.jump(1, origin, { x: 64, y: 0 }),
  ArrowRight: (c) => c.jump(1, origin, { x: -64, y: 0 }),
  ArrowUp: (c) => c.jump(1, origin, { x: 0, y: 64 }),
  ArrowDown: (c) => c.jump(1, origin, { x: 0, y: -64 }),
  PageUp: (_, p) => p.jump(p.frame - 1),
  PageDown: (_, p) => p.jump(p.frame + 1),
};

const HINTS: Record<ContrastVariant | AimVariant, string> = {
  slide: 'Slide two fingers to change contrast',
  thumb: 'Hold the button and drag one finger to change contrast',
  tap: 'Tap the tissue with two fingers to fit the contrast to it',
  loupe: 'Hold a finger still to aim through the loupe',
  direct: 'Hold a finger still to aim under it',
};

/**
 * Shows the four views of a study, hung back to back at the same physical size, and lets each
 * one be panned, zoomed, scrolled through, contrasted and aimed at by touch, pen, mouse, trackpad
 * or keyboard. Pointer events go straight to the gesture engine and the drawing loop, outside
 * Angular's change detection; images, loupe and marks are drawn in the same frame.
 */
@Component({
  selector: 'app-reading',
  imports: [Toolbar, Hold],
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
      } @else if (ready().length < study().views.length) {
        <p class="status">Loading {{ study().id }}</p>
      } @else if (!trial()) {
        <p class="status">{{ showCoverage() ? coverageText() : hint() }}</p>
      }
      @if (report(); as text) {
        <p class="report">{{ text }}</p>
      }
      @if (trial(); as t) {
        @if (t.task === 'contrast') {
          <span class="split">Reference</span>
          <span class="split mine">Yours</span>
          @if (contrastVariant() === 'thumb') {
            <app-hold class="hold" (held)="gestures.thumb = $event" />
          }
        }
        @if (t.task !== 'aim') {
          <button type="button" class="done" (click)="finish($event.timeStamp)">Done</button>
        }
      }
    </div>
    @if (!trial()) {
      <app-toolbar
        [voi]="voi()"
        [counts]="counts()"
        [max]="max()"
        [(arrangement)]="arrangement"
        [(contrast)]="contrastVariant"
        [(aim)]="aimVariant"
        [(magnet)]="magnet"
        [(findings)]="findings"
        [(coverage)]="showCoverage"
        (voiChange)="setWindow($event)"
        (restore)="resetWindow()"
        (thumb)="gestures.thumb = $event"
      />
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template: minmax(0, 1fr) auto / minmax(0, 1fr);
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
    .report {
      position: absolute;
      bottom: 40px;
      left: 50%;
      translate: -50% 0;
      margin: 0;
      padding: 8px 14px;
      border-radius: 8px;
      background: var(--surface);
      font-weight: 600;
      white-space: nowrap;
      pointer-events: none;
    }
    .split {
      position: absolute;
      top: 50%;
      left: 50%;
      translate: -50% calc(-100% - 6px);
      padding: 4px 10px;
      border-radius: 6px;
      background: var(--surface);
      font-size: 13px;
      font-weight: 600;
      pointer-events: none;
    }
    .mine {
      translate: -50% 6px;
    }
    .hold {
      position: absolute;
      left: 16px;
      bottom: 16px;
    }
    .done {
      position: absolute;
      bottom: 16px;
      left: 50%;
      translate: -50% 0;
      height: 44px;
      padding: 0 28px;
      border: 0;
      border-radius: 22px;
      background: var(--accent);
      color: #000;
      font: inherit;
      font-weight: 600;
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
  /** In the lab: what to do, on its view alone, without the toolbar. */
  readonly trial = input<Trial>();
  readonly done = output<Outcome>();
  readonly aimVariant = model<AimVariant>('loupe');
  readonly magnet = model(false);
  readonly contrastVariant = model<ContrastVariant>('slide');
  /** Whether a tap jumps to the frame where the tapped tissue is sharpest. */
  readonly focusOnTap = input(true);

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
    hit: (point) => this.hit(point),
    adjustContrast: (delta) => this.adjustWindow(delta),
    fitContrast: (point) => this.fitWindow(point),
    aim: (point, pen) => this.aim.start(point, pen),
    moveAim: (point) => this.aim.move(point),
    twistAim: (radians) => this.aim.twist(radians),
    releaseAim: (time) => this.aim.release(time),
    cancelAim: () => this.aim.cancel(),
    onProposal: (point) => this.onProposal(point),
    confirm: (time) => this.confirm(time),
    grabRail: (point) => (this.scrubbing = this.railAt(point)) >= 0,
    scrub: (point, time) => this.scrub(point, time),
    releaseScrub: (time) => this.panes()[this.scrubbing]?.release(time),
    slab: (spread) => this.setSlab(spread),
    tap: (point) => {
      if (this.focusOnTap()) this.focusAt(point);
    },
    changed: () => this.loop.invalidate(),
  });
  /** The pane being read, which keeps more frames decoded, and the one whose rail is held. */
  private reading = 0;
  private scrubbing = -1;
  private note?: { point: Point; text: string; time: number };
  /** When the current trial's first input came. */
  private trialStart?: number;

  private readonly area = signal<Area>({ width: 0, height: 0 });
  /** The panes that show an image. */
  protected readonly ready = signal<readonly Pane[]>([]);
  protected readonly error = signal('');
  protected readonly perf = signal<{ fps: number; p95: number } | undefined>(undefined);
  protected readonly arrangement = signal<Arrangement>('all');
  protected readonly findings = signal(false);
  protected readonly showCoverage = signal(false);
  /** Coverage of each view and the screen's share of breast, while coverage shows. */
  protected readonly coverageText = signal('');
  /** Where the targets of a breast's two views say the lesion is. */
  protected readonly report = signal('');
  /** The window drawn last, for the controls. */
  protected readonly voi = signal<Voi>({ center: 0, width: 1, fn: 'LINEAR' });

  /** One pane per view of the study. */
  private readonly panes = computed(() => this.study().views.map((view) => new Pane(view)));

  /** The views shown: "one" is the view being read. */
  private readonly layout = computed<Layout>(() => {
    const trial = this.trial();
    if (trial) return trial.view;
    const arrangement = this.arrangement();
    return arrangement === 'one' ? untracked(() => this.reading) : arrangement;
  });

  /**
   * One camera per view, reset when the area or the layout changes. On a change of layout, each
   * view glides from where it was to its new place.
   */
  private readonly cameras = linkedSignal({
    source: () => ({ views: this.study().views, area: this.area(), layout: this.layout() }),
    computation: (
      { views, area, layout },
      previous?: { source: { views: unknown; layout: Layout }; value: Camera[] },
    ) => {
      if (!area.width || !area.height) return [];
      const relayout = previous?.source.views === views && previous.source.layout !== layout;
      return hang(views, area, layout).map(({ cell, transform }, i) => {
        const camera = new Camera({
          cell,
          crop: views[i].crop,
          chestWall: views[i].laterality === 'R' ? 'right' : 'left',
          fit: transform,
          onePixel: 1 / devicePixelRatio,
        });
        const before = relayout ? previous.value[i] : undefined;
        if (before?.placement.cell.width && cell.width) camera.glideFrom(before.transform);
        return camera;
      });
    },
  });

  /** The histogram of every view, and the range of stored values. */
  protected readonly counts = computed(() => {
    const total = new Uint32Array(256);
    for (const { counts } of this.ready()) counts?.forEach((count, i) => (total[i] += count));
    return total;
  });
  protected readonly max = computed(() => 1 << (this.ready()[0]?.info?.bitsStored ?? 16));
  protected readonly hint = computed(
    () =>
      `Drag the rail or tap the tissue to move through the frames · ${HINTS[this.contrastVariant()]} · ${HINTS[this.aimVariant()]}`,
  );

  /** Each view's name in the top corner of its cell, away from the chest wall. */
  protected readonly labels = computed(() =>
    this.ready().flatMap((pane) => {
      const camera = this.cameras()[this.panes().indexOf(pane)];
      if (!camera?.placement.cell.width) return [];
      const { cell } = camera.placement;
      const right = pane.view.laterality === 'L';
      return {
        text: pane.view.view.toUpperCase(),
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
      this.showCoverage();
      this.loop.invalidate();
    });

    effect((onCleanup) => {
      const panes = this.panes();
      let stale = false;
      onCleanup(() => {
        stale = true;
        panes.forEach((pane) => pane.texture && this.renderer?.release(pane.texture));
        this.ready.set([]);
      });
      untracked(() => {
        this.error.set('');
        this.aim.cancel();
        this.aim.targets = [];
        this.report.set('');
        this.reading = 0;
        panes.forEach((pane) => this.load(pane, () => stale));
      });
    });

    effect(() => {
      this.cameras();
      this.loop.invalidate();
    });

    // A new trial starts from a clean slate: no target, the view fitted at its central frame and
    // the header's window, the clock not started.
    effect(() => {
      const trial = this.trial();
      untracked(() => {
        this.aim.cancel();
        this.aim.targets = [];
        this.trialStart = undefined;
        if (!trial) return;
        const camera = this.cameras()[trial.view];
        camera?.zoomTo(camera.placement.fit.sx);
        for (const pane of this.panes()) {
          pane.slab = 1;
          if (pane.info) pane.slice.set(Math.floor(pane.info.frames / 2));
        }
        const info = this.ready()[0]?.info;
        if (info) this.contrast.set(defaultVoi(info));
        this.loop.invalidate();
      });
    });
  }

  /** Step everything that moves, bring in new frames, then draw views, loupe and marks. */
  private frame(dt: number): boolean {
    const now = performance.now();
    const panes = this.panes();
    const cameras = this.cameras();
    cameras.forEach((camera) => camera.step(dt));
    panes.forEach((pane, i) => {
      pane.slice.step(dt, 0.001);
      this.show(pane, i);
    });
    this.contrast.step(dt);
    const voi = this.contrast.value;
    this.voi.set(voi);
    const reference = this.reference();
    panes.forEach((pane, i) => {
      const visible = cameras[i] && this.visible(pane, cameras[i]);
      if (visible && cameras[i].magnified) pane.coverage?.mark(visible);
    });
    if (this.showCoverage()) this.coverageText.set(this.describeCoverage());

    const layers = panes.flatMap((pane, i): Layer[] => {
      const camera = cameras[i];
      if (!camera || !pane.texture || !pane.info) return [];
      const layer: Layer = {
        texture: pane.texture,
        info: pane.info,
        cell: camera.placement.cell,
        transform: rotate(camera.transform, pane.view.rotate180, pane.info),
        voi,
      };
      if (!reference || i !== this.trial()?.view) return [layer];
      const upper = { ...layer.cell, height: layer.cell.height / 2 };
      return [layer, { ...layer, cell: upper, voi: reference }];
    });

    const aimed = this.aim.point();
    const aiming = this.aim.aiming;
    const pane = aimed && panes[aimed.view];
    let mark: Marks['loupe'];
    if (this.aim.loupe && aiming && aimed && pane?.texture && pane.info) {
      const { texture, info, view } = pane;
      const scale = cameras[aimed.view].transform.sx;
      const magnified = loupe(aiming.screen, aimed, scale, this.aim.magnification, this.area(), {
        texture,
        info,
        rotate180: view.rotate180,
        voi,
      });
      layers.push(magnified.layer);
      mark = magnified.mark;
    }

    const { width, height } = this.area();
    if (this.renderer && layers.length) {
      const start = performance.now();
      this.renderer.draw(layers, width, height, devicePixelRatio);
      this.meter.record(start, performance.now() - start);
    }
    this.overlay?.draw(this.marks(now, mark, aimed), width, height, devicePixelRatio);

    const placed = [this.aim.proposal, ...this.aim.targets].some((p) => p && now - p.time < 400);
    const noting = this.note !== undefined && now - this.note.time < NOTE_TIME;
    return (
      placed ||
      noting ||
      this.contrast.moving ||
      cameras.some((camera) => camera.moving) ||
      panes.some((p) => p.slice.moving)
    );
  }

  /** Keep the frames around the one in view loading, and put new pixels on screen. */
  private show(pane: Pane, index: number): void {
    const { stack, info } = pane;
    if (!stack || !info) return;
    stack.budget = index === this.reading ? ACTIVE_BUDGET : IDLE_BUDGET;
    if (stack.center !== pane.frame) stack.focus(pane.frame);
    const pixels = pane.compose();
    if (!pixels) return;
    if (pane.texture) return this.renderer?.update(pane.texture, pixels);
    this.renderer ??= new Renderer(this.canvas().nativeElement);
    this.overlay ??= new Overlay(this.overlayCanvas().nativeElement);
    pane.texture = this.renderer.upload({ width: info.columns, height: info.rows, pixels });
    pane.counts = histogram(pixels, info.columns, pane.view.crop, info.bitsStored);
    pane.coverage = new Coverage(pixels, info.columns, info.rows);
    if (!this.ready().length) this.contrast.set(defaultVoi(info));
    this.ready.update((ready) => [...ready, pane]);
  }

  private marks(now: number, loupe: Marks['loupe'], aimed?: ImagePoint): Marks {
    const panes = this.panes();
    const findings = this.findings()
      ? panes.flatMap((pane, i) => pane.view.findings.map((box) => this.toScreenBox(i, box)))
      : [];
    const proposal = this.aim.proposal;
    const note = this.note && now - this.note.time < NOTE_TIME ? this.note : undefined;
    return {
      findings: findings.filter((box) => box !== undefined),
      unseen: this.showCoverage() ? this.unseen() : [],
      goal: this.goal(),
      ...this.triangulation(),
      lines: this.divider(),
      rails: panes.flatMap((pane, i) => this.rail(pane, i) ?? []),
      note,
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

  /**
   * A target on one view of a breast puts the lesion at the same distance from the nipple on the
   * other view: draw that arc there, on the chest wall side, and mark the nipples involved.
   */
  private triangulation(): Pick<Marks, 'arcs' | 'nipples'> {
    const views = this.study().views;
    const arcs: Marks['arcs'][number][] = [];
    const nipples: Point[] = [];
    for (const [i, target] of this.latestTargets()) {
      const j = views.findIndex(
        (v) => v.laterality === views[i].laterality && v.position !== views[i].position,
      );
      const center = j >= 0 && this.toScreen({ view: j, ...views[j].nipple });
      if (!center) continue;
      const radius = Math.hypot(target.x - views[i].nipple.x, target.y - views[i].nipple.y);
      arcs.push({
        center,
        radius: radius * this.cameras()[j].transform.sx,
        toward: views[j].laterality === 'R' ? 1 : -1,
      });
      nipples.push(center, this.toScreen({ view: i, ...views[i].nipple })!);
    }
    return { arcs, nipples };
  }

  /** The last confirmed target of each view. */
  private latestTargets(): Map<number, ImagePoint> {
    return new Map(this.aim.targets.map((target) => [target.view, target]));
  }

  /** Confirm the proposed target and, once both views of its breast have one, locate the lesion. */
  private confirm(time: number): void {
    this.aim.confirm(time);
    const last = this.aim.targets.at(-1);
    if (!last) return;
    const trial = this.trial();
    if (trial) {
      if (trial.task === 'aim') this.done.emit(this.outcome(trial, time, last));
      return;
    }
    const views = this.study().views;
    const side = views[last.view].laterality;
    const [cc, mlo] = (['CC', 'MLO'] as const).map((position) =>
      views.findIndex((v) => v.laterality === side && v.position === position),
    );
    const targets = this.latestTargets();
    if (!targets.has(cc) || !targets.has(mlo)) return;
    const { laterality, nipple, crop } = views[cc];
    const at = locate(
      laterality,
      {
        lesion: targets.get(cc)!,
        nipple,
        chestWall: laterality === 'R' ? crop.x + crop.width : crop.x,
      },
      { lesion: targets.get(mlo)!, nipple: views[mlo].nipple },
    );
    this.report.set(
      `${laterality === 'R' ? 'Right' : 'Left'} breast · ${at.clock} o’clock · ${at.quadrant} quadrant · ${at.third} third · ${Math.round(at.distance)} px from the nipple`,
    );
  }

  /** End a contrast or depth trial. */
  protected finish(time: number): void {
    const trial = this.trial();
    if (trial) this.done.emit(this.outcome(trial, time));
  }

  private outcome(trial: Trial, end: number, target?: ImagePoint): Outcome {
    const pane = this.panes()[trial.view];
    const window = this.contrast.value;
    const reference = this.reference();
    return {
      start: this.trialStart ?? end,
      end,
      target,
      window,
      reference,
      gap: reference && pane.counts && grayGap(pane.counts, this.max(), window, reference),
      frame: pane.frame,
    };
  }

  /** In a contrast trial, the window to match. */
  private reference(): Voi | undefined {
    const trial = this.trial();
    const info = trial && this.panes()[trial.view].info;
    if (trial?.task !== 'contrast' || !info) return undefined;
    const voi = defaultVoi(info);
    return { ...voi, center: voi.center + trial.shift * voi.width, width: voi.width * trial.scale };
  }

  /** In a contrast trial, the line between the reader's half of the view and the reference. */
  private divider(): Marks['lines'] {
    const trial = this.trial();
    const cell = trial?.task === 'contrast' && this.cameras()[trial.view]?.placement.cell;
    if (!cell) return [];
    const y = cell.y + cell.height / 2;
    // Short of the edges, where the rail and its frame number are.
    return [{ from: { x: cell.x + 40, y }, to: { x: cell.x + cell.width - 40, y } }];
  }

  private goal(): Point | undefined {
    const trial = this.trial();
    return trial && trial.task !== 'contrast' ? this.toScreen(trial) : undefined;
  }

  /** The part of a pane's stored frame on screen, or undefined when the view is hidden. */
  private visible(pane: Pane, camera: Camera): Box | undefined {
    const { cell } = camera.placement;
    const t = camera.transform;
    if (!cell.width || !pane.info) return undefined;
    const corners = [
      { x: (cell.x - t.tx) / t.sx, y: (cell.y - t.ty) / t.sy },
      { x: (cell.x + cell.width - t.tx) / t.sx, y: (cell.y + cell.height - t.ty) / t.sy },
    ].map((p) => toStored(p, pane.view.rotate180, pane.info!));
    const [x0, x1] = [corners[0].x, corners[1].x].sort((a, b) => a - b);
    const [y0, y1] = [corners[0].y, corners[1].y].sort((a, b) => a - b);
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }

  /** Screen boxes over the breast not yet seen at full resolution. */
  private unseen(): Box[] {
    const cameras = this.cameras();
    return this.panes().flatMap((pane, i) => {
      const coverage = pane.coverage;
      if (!coverage || !pane.info || !cameras[i]?.placement.cell.width) return [];
      const boxes: Box[] = [];
      for (let by = 0; by < coverage.rows; by++) {
        for (let bx = 0; bx < coverage.columns; bx++) {
          const k = by * coverage.columns + bx;
          if (!coverage.tissue[k] || coverage.seen[k]) continue;
          const corner = toStored({ x: bx * BLOCK, y: by * BLOCK }, pane.view.rotate180, pane.info);
          const x = pane.view.rotate180 ? corner.x - BLOCK : corner.x;
          const y = pane.view.rotate180 ? corner.y - BLOCK : corner.y;
          const box = this.toScreenBox(i, { x, y, width: BLOCK, height: BLOCK });
          if (box) boxes.push(box);
        }
      }
      return boxes;
    });
  }

  /** "RMLO 34 % · … seen at full resolution · breast fills 41 % of the screen". */
  private describeCoverage(): string {
    const cameras = this.cameras();
    const { width, height } = this.area();
    let tissue = 0;
    const views = this.panes().flatMap((pane, i) => {
      const visible = cameras[i] && this.visible(pane, cameras[i]);
      if (!pane.coverage || !visible) return [];
      tissue += pane.coverage.tissueIn(visible) * (BLOCK * cameras[i].transform.sx) ** 2;
      return `${pane.view.view.toUpperCase()} ${Math.round(pane.coverage.fraction * 100)} %`;
    });
    const share = Math.min(100, Math.round((tissue / (width * height)) * 100));
    return `${views.join(' · ')} seen at full resolution · breast fills about ${share} % of the screen`;
  }

  /** A view's slice rail, along the edge of its cell away from the chest wall. */
  private rail(pane: Pane, index: number): Rail | undefined {
    const cell = this.cameras()[index]?.placement.cell;
    if (!cell?.width || !pane.stack || !pane.texture) return undefined;
    const outerLeft = pane.view.laterality === 'R';
    return {
      x: outerLeft ? cell.x + 16 : cell.x + cell.width - 16,
      inward: outerLeft ? 1 : -1,
      top: cell.y + 44,
      bottom: cell.y + cell.height - 44,
      frames: pane.stack.length,
      position: pane.slice.value,
      slab: pane.slab,
      loaded: pane.stack.decoded,
      findings: this.findings() ? pane.view.findings.map((f) => f.slice) : [],
    };
  }

  private railAt(point: Point): number {
    return this.panes().findIndex((pane, i) => {
      const rail = this.rail(pane, i);
      return (
        rail !== undefined &&
        Math.abs(point.x - rail.x) < 18 &&
        point.y > rail.top - 12 &&
        point.y < rail.bottom + 12
      );
    });
  }

  private scrub(point: Point, time: number): void {
    const pane = this.panes()[this.scrubbing];
    const rail = pane && this.rail(pane, this.scrubbing);
    if (!rail) return;
    this.reading = this.scrubbing;
    pane.scrub(((point.y - rail.top) / (rail.bottom - rail.top)) * (rail.frames - 1), time);
  }

  /** Two fingers on a rail: the further apart, the thicker the slab, up to 15 frames. */
  private setSlab(spread: number): void {
    const pane = this.panes()[this.scrubbing];
    if (pane) pane.slab = Math.min(15, 1 + 2 * Math.round(spread / 40));
  }

  /** Jump to the frame where the tapped tissue is sharpest. */
  private focusAt(screen: Point): void {
    const point = this.locate(screen);
    const pane = point && this.panes()[point.view];
    const focus = pane && pane.focusAt(point.x, point.y);
    if (!pane || !focus) return;
    this.reading = point.view;
    pane.jump(focus.slice);
    const sure = Math.round(focus.confidence * 100);
    this.note = {
      point: screen,
      text: `Frame ${focus.slice + 1} · ${sure} % sure`,
      time: performance.now(),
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
    const info = this.ready()[0]?.info;
    if (info) this.contrast.animateTo(defaultVoi(info));
    this.loop.invalidate();
  }

  /** Up brightens (lowers the level), right adds contrast (narrows the window). */
  private adjustWindow(delta: Point): void {
    this.contrast.adjust((delta.y * this.max()) / 600, Math.exp(-delta.x / 200));
  }

  /** Fit the window to the tissue around a point of a view. */
  private fitWindow(screen: Point): void {
    const point = this.locate(screen);
    const pane = point && this.panes()[point.view];
    if (!point || !pane?.pixels || !pane.info) return;
    const { info, pixels } = pane;
    const r = FIT_RADIUS / this.cameras()[point.view].transform.sx;
    const { x, y } = toStored(point, pane.view.rotate180, info);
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
    const camera = this.cameras().find(({ placement }) => contains(placement.cell, point));
    if (camera) this.reading = this.cameras().indexOf(camera);
    return camera;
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
    const pane = this.panes()[point.view];
    if (!pane?.pixels || !pane.info) return point;
    const stored = toStored(point, pane.view.rotate180, pane.info);
    const r = radius / this.cameras()[point.view].transform.sx;
    const { columns, rows } = pane.info;
    const spot = brightest(pane.pixels, columns, rows, stored.x, stored.y, r);
    return { view: point.view, ...toStored(spot, pane.view.rotate180, pane.info) };
  }

  private onProposal(screen: Point): boolean {
    const proposal = this.aim.proposal && this.toScreen(this.aim.proposal);
    return !!proposal && Math.hypot(proposal.x - screen.x, proposal.y - screen.y) < PROPOSAL_REACH;
  }

  private listen(canvas: HTMLCanvasElement, destroyRef: DestroyRef): void {
    const on = listenTo(canvas, this.gestures, destroyRef, () => this.loop.invalidate());
    on('pointerdown', (e) => (this.trialStart ??= e.timeStamp));
    on('wheel', (e) => {
      e.preventDefault();
      this.trialStart ??= e.timeStamp;
      const camera = this.hit(at(e));
      if (!camera) return;
      this.gestures.active = camera;
      const scale = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
      // Trackpad pinches arrive as wheel events with ctrlKey set.
      if (e.ctrlKey || e.metaKey) {
        camera.jump(Math.exp((-e.deltaY * scale) / 100), at(e), origin);
      } else if (e.shiftKey) {
        camera.jump(1, at(e), { x: -e.deltaX * scale, y: -e.deltaY * scale });
      } else {
        this.panes()[this.reading].scroll((e.deltaY * scale) / 40);
      }
    });
    on('keydown', (e) => {
      if (e.key === 'p') return this.togglePerf();
      if (e.key === 'r') return this.resetWindow();
      if (e.key === 'Enter') return this.confirm(e.timeStamp);
      if (e.key === 'Escape') return this.aim.cancel();
      const command = KEYS[e.key];
      const cameras = this.cameras();
      const camera = cameras.find((c) => c === this.gestures.active) ?? cameras[0];
      if (!command || !camera) return;
      e.preventDefault();
      command(camera, this.panes()[cameras.indexOf(camera)]);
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

  /** Open a view's frames at the central one, and its focus map. */
  private async load(pane: Pane, stale: () => boolean): Promise<void> {
    const { view } = pane;
    try {
      const [image, focus] = await Promise.all([
        openImage(this.dataset.url + view.file),
        fetch(this.dataset.url + view.focus.file).then((r) => r.arrayBuffer()),
      ]);
      if (stale()) return;
      const cells = view.focus.width * view.focus.height;
      pane.focus = {
        ...view.focus,
        slices: new Uint8Array(focus, 0, cells),
        confidence: new Uint8Array(focus, cells, cells),
      };
      pane.info = image.info;
      pane.stack = new Stack(
        image,
        (bytes) => this.decoder.decode(bytes),
        IDLE_BUDGET,
        () => !stale() && this.loop.invalidate(),
      );
      pane.slice.set(Math.floor(image.info.frames / 2));
      this.loop.invalidate();
    } catch (error) {
      if (!stale()) this.error.set(`Could not show ${view.view.toUpperCase()}: ${error}`);
    }
  }
}

function contains({ x, y, width, height }: Box, p: Point): boolean {
  return p.x >= x && p.x < x + width && p.y >= y && p.y < y + height;
}
