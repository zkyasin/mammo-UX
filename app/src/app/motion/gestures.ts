import { Camera, Point } from './camera';

/** A finger has to travel this far, in CSS pixels, before a touch becomes a gesture. */
const SLOP = 8;
/** A tap is shorter than this, and a double tap's taps closer in time, in milliseconds. */
const TAP_TIME = 300;
/** A double tap's taps are closer than this, in CSS pixels. */
const TAP_DISTANCE = 40;

/**
 * How fingers change the contrast: a parallel two-finger slide, one finger while the thumb holds
 * a button, or a two-finger tap that fits the window to the tissue under it.
 */
export type ContrastVariant = 'slide' | 'thumb' | 'tap';

export interface ContrastHandlers {
  /** A drag of (dx, dy) CSS pixels that should change the window. */
  adjust(delta: Point): void;
  /** Fit the window to the tissue around a point. */
  fit(point: Point): void;
}

type Mode = 'undecided' | 'pan' | 'pinch' | 'contrast';

/**
 * Turns pointers into camera and contrast changes. One finger pans once it leaves the slop; two
 * fingers zoom around their midpoint and pan with it; a double tap toggles one image pixel per
 * device pixel. Contrast depends on the variant, and a mouse's right button always drives it.
 * Each gesture picks its mode once, so it never switches halfway. The view under the first finger
 * receives the whole gesture.
 */
export class Gestures {
  variant: ContrastVariant = 'slide';
  /** Whether the thumb holds the contrast button. */
  thumb = false;
  /** The camera of the last view touched, for keyboard commands. */
  active?: Camera;

  private camera?: Camera;
  private readonly pointers = new Map<number, Point>();
  private mode: Mode = 'undecided';
  /** When the first finger landed, and where the fingers were when the last one did. */
  private start?: { time: number; points: Point[] };
  private lastTap?: { point: Point; time: number };

  constructor(
    private readonly hit: (point: Point) => Camera | undefined,
    private readonly contrast: ContrastHandlers,
  ) {}

  down(id: number, point: Point, time: number, button = 0): void {
    if (!this.pointers.size) {
      this.camera = this.hit(point);
      this.active = this.camera ?? this.active;
      this.mode = button === 2 ? 'contrast' : 'undecided';
    }
    this.pointers.set(id, point);
    this.start = { time: this.start?.time ?? time, points: [...this.pointers.values()] };
  }

  move(id: number, point: Point, time: number): void {
    const previous = this.pointers.get(id);
    if (!previous) return;
    if (this.mode === 'undecided') {
      this.mode = this.decide(new Map(this.pointers).set(id, point));
      // Until then fingers keep their landing points, so the first move covers the slop too.
      if (this.mode === 'undecided') return;
    }
    const ids = [...this.pointers.keys()];
    this.pointers.set(id, point);
    const delta = { x: point.x - previous.x, y: point.y - previous.y };
    const index = ids.indexOf(id);
    if (this.mode === 'contrast') {
      // The fingers' midpoint moves by this finger's move over their number.
      this.contrast.adjust({ x: delta.x / ids.length, y: delta.y / ids.length });
    } else if (ids.length === 1) {
      this.camera?.manipulate(time, 1, previous, delta);
    } else if (index < 2) {
      // Zoom around where the fingers were, then follow their midpoint.
      const other = this.pointers.get(ids[1 - index])!;
      const anchor = midpoint(previous, other);
      const moved = midpoint(point, other);
      const factor = distance(point, other) / distance(previous, other);
      this.camera?.manipulate(time, factor, anchor, {
        x: moved.x - anchor.x,
        y: moved.y - anchor.y,
      });
    }
  }

  up(id: number, point: Point, time: number): void {
    if (!this.pointers.delete(id) || this.pointers.size) return;
    const start = this.start;
    const quick = start !== undefined && time - start.time < TAP_TIME;
    if (this.mode === 'pan' || this.mode === 'pinch') {
      this.camera?.release(time);
    } else if (this.mode === 'undecided' && quick && start.points.length === 1) {
      this.tap(point, time);
    } else if (this.mode === 'undecided' && quick && this.variant === 'tap') {
      this.contrast.fit(midpoint(start.points[0], start.points[1]));
    }
    this.camera = undefined;
    this.start = undefined;
  }

  /** The system took the pointer (a palm, a system gesture): never a tap. */
  cancel(id: number, time: number): void {
    const point = this.pointers.get(id);
    this.start = undefined;
    if (point) this.up(id, point, time);
  }

  /** Once the fingers leave the slop, what the gesture is. */
  private decide(pointers: Map<number, Point>): Mode {
    const [a, b] = this.start?.points ?? [];
    const [p, q] = [...pointers.values()];
    if (!a) return 'undecided';
    if (!b || !q) {
      if (distance(a, p) < SLOP) return 'undecided';
      return this.variant === 'thumb' && this.thumb ? 'contrast' : 'pan';
    }
    const spread = Math.abs(distance(p, q) - distance(a, b));
    const travel = distance(midpoint(p, q), midpoint(a, b));
    if (Math.max(spread, travel) < SLOP) return 'undecided';
    return this.variant === 'slide' && travel > spread ? 'contrast' : 'pinch';
  }

  private tap(point: Point, time: number): void {
    const last = this.lastTap;
    if (last && time - last.time < TAP_TIME && distance(point, last.point) < TAP_DISTANCE) {
      this.camera?.toggleOnePixel(point);
      this.lastTap = undefined;
    } else {
      this.lastTap = { point, time };
    }
  }
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
