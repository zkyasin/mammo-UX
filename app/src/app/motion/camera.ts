import { Box } from '../dataset';
import { Transform } from '../reading/layout';
import { Spring } from './spring';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Where a view sits on screen and what it must keep in sight. */
export interface Placement {
  readonly cell: Box;
  /** The breast, in image pixels. */
  readonly crop: Box;
  /** The side the chest wall touches while the image is narrower than its cell. */
  readonly chestWall: 'left' | 'right';
  readonly fit: Transform;
  /** The scale that shows one image pixel per device pixel. */
  readonly onePixel: number;
}

/** Momentum keeps going for about this long after a release, in seconds. Zooming carries less:
 *  overshooting the magnification a reader aimed for costs more than a longer pan. */
const MOMENTUM = 0.3;
const ZOOM_MOMENTUM = 0.1;
/** Time constant of programmatic moves (double tap, keys), in seconds. */
const SETTLE = 0.08;
/** Time constant of a move to a new layout, in seconds. */
const RELAYOUT = 0.09;
/** A release this close to a zoom stop (in natural log of the scale) lands on it. */
const SNAP = 0.2;
/** Velocity is measured over the last part of a gesture, in milliseconds. */
const VELOCITY_WINDOW = 100;

interface Sample {
  readonly time: number;
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/**
 * The zoom and pan of one view. The scale lives in log space, so a zoom feels the same at any
 * magnification. Gestures move it directly, with growing resistance past its limits; a release
 * keeps the gesture's momentum, then settles inside the limits and on a zoom stop when one is near.
 */
export class Camera {
  private readonly scale: Spring;
  private readonly x: Spring;
  private readonly y: Spring;
  private samples: Sample[] = [];
  private anchor: Point;

  constructor(readonly placement: Placement) {
    this.scale = new Spring(Math.log(placement.fit.sx));
    this.x = new Spring(placement.fit.tx);
    this.y = new Spring(placement.fit.ty);
    this.anchor = center(placement.cell);
  }

  get transform(): Transform {
    const s = Math.exp(this.scale.value);
    return { sx: s, sy: s, tx: this.x.value, ty: this.y.value };
  }

  get moving(): boolean {
    return this.scale.moving || this.x.moving || this.y.moving;
  }

  /** Whether the view shows at least one image pixel per device pixel, give or take 5 %. On a
   *  dense screen a fitted view can come close, and still not be at full resolution. */
  get magnified(): boolean {
    return this.scale.value >= Math.log(this.placement.onePixel) - 0.05;
  }

  /** Follow fingers: zoom by `factor` around `anchor`, then move by `delta`. */
  manipulate(time: number, factor: number, anchor: Point, delta: Point): void {
    const [low, high] = this.limits();
    let zoom = Math.log(factor);
    const scale = this.scale.value;
    if ((scale > high && zoom > 0) || (scale < low && zoom < 0)) {
      zoom *= resistance(Math.max(scale - high, low - scale), 0.5);
    }
    const s = Math.exp(scale + zoom);
    const f = Math.exp(zoom);
    const x = this.resisted('x', s, anchor.x - (anchor.x - this.x.value) * f, delta.x);
    const y = this.resisted('y', s, anchor.y - (anchor.y - this.y.value) * f, delta.y);
    this.scale.set(scale + zoom);
    this.x.set(x);
    this.y.set(y);
    this.anchor = { x: anchor.x + delta.x, y: anchor.y + delta.y };
    this.samples = [...this.samples, { time, scale: scale + zoom, x, y }].filter(
      (sample) => time - sample.time <= VELOCITY_WINDOW,
    );
  }

  /** Let go: keep the momentum of the last moves, then settle. */
  release(time: number): void {
    const v = this.velocity(time);
    this.samples = [];
    const [low, high] = this.limits();
    const scale = snap(clamp(this.scale.value + v.scale * ZOOM_MOMENTUM, low, high), this.stops());
    this.settle(scale, this.anchor, v, MOMENTUM, {
      x: this.x.value + v.x * MOMENTUM,
      y: this.y.value + v.y * MOMENTUM,
    });
  }

  /** Animate to `scale` keeping `anchor` in place, within the limits. */
  zoomTo(scale: number, anchor: Point = center(this.placement.cell)): void {
    const [low, high] = this.limits();
    this.settle(clamp(Math.log(scale), low, high), anchor, { scale: 0, x: 0, y: 0 }, SETTLE);
  }

  /** Toggle between the fitted view and one image pixel per device pixel around `anchor`. */
  toggleOnePixel(anchor: Point): void {
    this.zoomTo(this.magnified ? this.placement.fit.sx : this.placement.onePixel, anchor);
  }

  /** Start where an image was shown before and glide to the fitted view: when the layout
   *  changes, each view seems to move to its new place. */
  glideFrom(t: Transform): void {
    const { fit } = this.placement;
    this.scale.set(Math.log(t.sx));
    this.x.set(t.tx);
    this.y.set(t.ty);
    this.scale.animate(Math.log(fit.sx), 0, 1 / RELAYOUT);
    this.x.animate(fit.tx, 0, 1 / RELAYOUT);
    this.y.animate(fit.ty, 0, 1 / RELAYOUT);
  }

  /** Move at once, for wheels and keys: zoom by `factor` around `anchor`, then pan by `delta`. */
  jump(factor: number, anchor: Point, delta: Point): void {
    const [low, high] = this.limits();
    const scale = clamp(this.scale.value + Math.log(factor), low, high);
    const f = Math.exp(scale - this.scale.value);
    const s = Math.exp(scale);
    this.scale.set(scale);
    this.x.set(clamp(anchor.x - (anchor.x - this.x.value) * f + delta.x, ...this.range('x', s)));
    this.y.set(clamp(anchor.y - (anchor.y - this.y.value) * f + delta.y, ...this.range('y', s)));
  }

  step(dt: number): void {
    this.scale.step(dt, 1e-4);
    this.x.step(dt, 0.05);
    this.y.step(dt, 0.05);
  }

  /** Aim every spring at a resting place for `scale`: the panned position, zoomed around `anchor`
   *  and kept within the range of that scale. */
  private settle(
    scale: number,
    anchor: Point,
    velocity: { scale: number; x: number; y: number },
    time: number,
    pan: Point = { x: this.x.value, y: this.y.value },
  ): void {
    const s = Math.exp(scale);
    const f = Math.exp(scale - this.scale.value);
    const x = clamp(anchor.x - (anchor.x - pan.x) * f, ...this.range('x', s));
    const y = clamp(anchor.y - (anchor.y - pan.y) * f, ...this.range('y', s));
    this.scale.animate(scale, velocity.scale, 1 / time);
    this.x.animate(x, velocity.x, 1 / time);
    this.y.animate(y, velocity.y, 1 / time);
  }

  /** Move an offset by `delta`. The part of the move past the range is resisted, the more the
   *  further out the offset already is. */
  private resisted(axis: 'x' | 'y', scale: number, offset: number, delta: number): number {
    const [low, high] = this.range(axis, scale);
    const size = axis === 'x' ? this.placement.cell.width : this.placement.cell.height;
    const edge = delta > 0 ? high : low;
    const free =
      delta > 0
        ? Math.max(0, Math.min(delta, edge - offset))
        : Math.min(0, Math.max(delta, edge - offset));
    const excess = Math.max(0, delta > 0 ? offset - edge : edge - offset);
    return offset + free + (delta - free) * resistance(excess, size);
  }

  /** Zoom limits in log scale: from the fitted view to 8 device pixels per image pixel. */
  private limits(): [number, number] {
    const { fit, onePixel } = this.placement;
    return [Math.log(fit.sx), Math.log(Math.max(8 * onePixel, 2 * fit.sx))];
  }

  private stops(): number[] {
    return [Math.log(this.placement.fit.sx), Math.log(this.placement.onePixel)];
  }

  /** The offsets that keep the breast covering the cell, or pinned while it is smaller. */
  private range(axis: 'x' | 'y', scale: number): [number, number] {
    const { cell, crop, chestWall } = this.placement;
    const [start, size, from, length] =
      axis === 'x'
        ? [cell.x, cell.width, crop.x, crop.width]
        : [cell.y, cell.height, crop.y, crop.height];
    const covering = [start + size - (from + length) * scale, start - from * scale];
    if (length * scale >= size) return covering as [number, number];
    const pinned =
      axis === 'y'
        ? start + (size - length * scale) / 2 - from * scale
        : chestWall === 'right'
          ? covering[0]
          : covering[1];
    return [pinned, pinned];
  }

  /** Per second, over the last moves; zero if the fingers stopped before lifting. */
  private velocity(time: number): { scale: number; x: number; y: number } {
    const first = this.samples[0];
    const last = this.samples.at(-1);
    if (!first || !last || last === first || time - last.time > 50) return { scale: 0, x: 0, y: 0 };
    const dt = (last.time - first.time) / 1000;
    return {
      scale: (last.scale - first.scale) / dt,
      x: (last.x - first.x) / dt,
      y: (last.y - first.y) / dt,
    };
  }
}

/** How much of a move gets through when the view is already `excess` past a limit, out of `size`:
 *  the rubber band of iOS, e = size * (1 - 1 / (1 + 0.55 * pull / size)), taken step by step. */
function resistance(excess: number, size: number): number {
  return 0.55 * Math.max(0, 1 - excess / size) ** 2;
}

/** The nearest zoom stop within reach, or the scale itself. */
function snap(scale: number, stops: number[]): number {
  const [nearest] = [...stops].sort((a, b) => Math.abs(a - scale) - Math.abs(b - scale));
  return Math.abs(nearest - scale) < SNAP ? nearest : scale;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

function center({ x, y, width, height }: Box): Point {
  return { x: x + width / 2, y: y + height / 2 };
}
