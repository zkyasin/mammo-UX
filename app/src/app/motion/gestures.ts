import { Camera, Point } from './camera';

/** A finger has to travel this far, in CSS pixels, before a touch becomes a gesture. */
const SLOP = 8;
/** A tap is shorter than this, and a double tap's taps closer in time, in milliseconds. */
const TAP_TIME = 300;
/** A double tap's taps are closer than this, in CSS pixels. */
const TAP_DISTANCE = 40;
/** A finger held still this long starts aiming, in milliseconds. */
const LONG_PRESS = 350;
/** A slide this long, starting on a proposed target, confirms it, in CSS pixels. */
const CONFIRM = 40;

/**
 * How fingers change the contrast: a parallel two-finger slide, one finger while the thumb holds
 * a button, or a two-finger tap that fits the window to the tissue under it.
 */
export type ContrastVariant = 'slide' | 'thumb' | 'tap';

export interface Handlers {
  /** The camera of the view at a point. */
  hit(point: Point): Camera | undefined;
  /** A drag of (dx, dy) CSS pixels that should change the window. */
  adjustContrast(delta: Point): void;
  /** Fit the window to the tissue around a point. */
  fitContrast(point: Point): void;
  /** Start aiming at a point; false when there is nothing to aim at. */
  aim(point: Point, pen: boolean): boolean;
  moveAim(point: Point): void;
  /** A second finger turned around the aiming one by this angle. */
  twistAim(radians: number): void;
  releaseAim(time: number): void;
  cancelAim(): void;
  /** Whether a point lies on the proposed target. */
  onProposal(point: Point): boolean;
  confirm(time: number): void;
  /** Take hold of the slice rail at a point, if there is one. */
  grabRail(point: Point): boolean;
  /** A finger on the rail at this point. */
  scrub(point: Point, time: number): void;
  releaseScrub(time: number): void;
  /** Two fingers on the rail, this far apart vertically, set the slab thickness. */
  slab(spread: number): void;
  /** A single tap, once it is clear no second tap follows. */
  tap(point: Point): void;
  /** Something changed outside a pointer event (a long press, a tap): draw again. */
  changed(): void;
}

type Mode =
  'undecided' | 'pan' | 'pinch' | 'contrast' | 'aim' | 'confirm' | 'scrub' | 'slab' | 'done';

/**
 * Turns pointers into camera, contrast and aiming changes. One finger pans once it leaves the
 * slop; two fingers zoom around their midpoint and pan with it; a double tap toggles one image
 * pixel per device pixel; a finger held still aims, and a second finger turned around it changes
 * the loupe's magnification; a tap jumps to the frame where the tapped tissue is sharpest; one
 * finger on a slice rail scrolls the frames, two set the slab thickness. Contrast depends on the
 * variant, and a mouse's right button always drives it. A pen aims on its own while fingers keep moving the image. Each gesture picks its
 * mode once, so it never switches halfway; the view under the first finger receives all of it.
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
  private pen?: number;
  private longPress?: ReturnType<typeof setTimeout>;
  private singleTap?: ReturnType<typeof setTimeout>;

  constructor(private readonly on: Handlers) {}

  down(id: number, point: Point, time: number, button = 0, pen = false): void {
    if (pen) {
      if (this.pen === undefined && this.on.aim(point, true)) this.pen = id;
      return;
    }
    clearTimeout(this.longPress);
    if (!this.pointers.size) {
      this.camera = this.on.hit(point);
      this.active = this.camera ?? this.active;
      this.mode =
        button === 2
          ? 'contrast'
          : this.on.onProposal(point)
            ? 'confirm'
            : this.on.grabRail(point)
              ? 'scrub'
              : 'undecided';
      if (this.mode === 'undecided') this.longPress = setTimeout(() => this.hold(id), LONG_PRESS);
      if (this.mode === 'scrub') this.on.scrub(point, time);
    } else if (this.mode === 'scrub') {
      this.mode = 'slab';
    }
    this.pointers.set(id, point);
    this.start = { time: this.start?.time ?? time, points: [...this.pointers.values()] };
  }

  move(id: number, point: Point, time: number): void {
    if (id === this.pen) return this.on.moveAim(point);
    const previous = this.pointers.get(id);
    if (!previous) return;
    if (this.mode === 'undecided') {
      this.mode = this.decide(new Map(this.pointers).set(id, point));
      // Until then fingers keep their landing points, so the first move covers the slop too.
      if (this.mode === 'undecided') return;
      clearTimeout(this.longPress);
    }
    const ids = [...this.pointers.keys()];
    this.pointers.set(id, point);
    const delta = { x: point.x - previous.x, y: point.y - previous.y };
    const index = ids.indexOf(id);
    switch (this.mode) {
      case 'contrast':
        // The fingers' midpoint moves by this finger's move over their number.
        return this.on.adjustContrast({ x: delta.x / ids.length, y: delta.y / ids.length });
      case 'aim':
        if (index === 0) return this.on.moveAim(point);
        if (index === 1) return this.on.twistAim(turn(this.pointers.get(ids[0])!, previous, point));
        return;
      case 'scrub':
        if (index === 0) this.on.scrub(point, time);
        return;
      case 'slab': {
        const [a, b] = [...this.pointers.values()];
        if (b) this.on.slab(Math.abs(a.y - b.y));
        return;
      }
      case 'confirm':
        if (distance(point, this.start!.points[0]) < CONFIRM) return;
        this.on.confirm(time);
        this.mode = 'done';
        return;
      case 'pan':
      case 'pinch':
        if (ids.length === 1) return this.camera?.manipulate(time, 1, previous, delta);
        if (index < 2) {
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
  }

  up(id: number, point: Point, time: number): void {
    if (id === this.pen) {
      this.pen = undefined;
      return this.on.releaseAim(time);
    }
    const first = this.pointers.keys().next().value;
    if (!this.pointers.delete(id)) return;
    if (this.mode === 'aim' && id === first) {
      this.on.releaseAim(time);
      this.mode = 'done';
    }
    if (this.mode === 'scrub' && id === first) {
      this.on.releaseScrub(time);
      this.mode = 'done';
    }
    if (this.pointers.size) return;
    clearTimeout(this.longPress);
    const start = this.start;
    const quick = start !== undefined && time - start.time < TAP_TIME;
    if (this.mode === 'pan' || this.mode === 'pinch') {
      this.camera?.release(time);
    } else if (this.mode === 'undecided' && quick && start.points.length === 1) {
      this.tap(point, time);
    } else if (this.mode === 'undecided' && quick && this.variant === 'tap') {
      this.on.fitContrast(midpoint(start.points[0], start.points[1]));
    }
    this.camera = undefined;
    this.start = undefined;
  }

  /** The system took the pointer (a palm, a system gesture): never a tap, never a target. */
  cancel(id: number, time: number): void {
    if (id === this.pen || this.mode === 'aim') this.on.cancelAim();
    if (id === this.pen) this.pen = undefined;
    if (this.mode === 'aim') this.mode = 'done';
    const point = this.pointers.get(id);
    this.start = undefined;
    if (point) this.up(id, point, time);
  }

  /** A finger held still: aim from where it is. */
  private hold(id: number): void {
    const point = this.pointers.get(id);
    if (this.mode !== 'undecided' || this.pointers.size !== 1 || !point) return;
    if (this.on.aim(point, false)) {
      this.mode = 'aim';
      this.on.changed();
    }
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
    clearTimeout(this.singleTap);
    if (last && time - last.time < TAP_TIME && distance(point, last.point) < TAP_DISTANCE) {
      this.camera?.toggleOnePixel(point);
      this.lastTap = undefined;
    } else {
      this.lastTap = { point, time };
      this.singleTap = setTimeout(() => {
        this.on.tap(point);
        this.on.changed();
      }, TAP_TIME);
    }
  }
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** The angle a finger turned around `pivot` going from `a` to `b`, clockwise on screen. */
function turn(pivot: Point, a: Point, b: Point): number {
  const angle = Math.atan2(b.y - pivot.y, b.x - pivot.x) - Math.atan2(a.y - pivot.y, a.x - pivot.x);
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
