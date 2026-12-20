import { Camera, Point } from './camera';

/** A finger has to travel this far, in CSS pixels, before a touch becomes a pan. */
const SLOP = 8;
/** A tap is shorter than this, and a double tap's taps closer in time, in milliseconds. */
const TAP_TIME = 300;
/** A double tap's taps are closer than this, in CSS pixels. */
const TAP_DISTANCE = 40;

/**
 * Turns pointers into camera moves. One finger pans once it leaves the slop; two fingers zoom
 * around their midpoint and pan with it; a double tap toggles one image pixel per device pixel.
 * The view under the first finger receives the whole gesture.
 */
export class Gestures {
  /** The camera of the last view touched, for keyboard commands. */
  active?: Camera;
  private camera?: Camera;
  private readonly pointers = new Map<number, Point>();
  private start?: { point: Point; time: number };
  private panning = false;
  private lastTap?: { point: Point; time: number };

  constructor(private readonly hit: (point: Point) => Camera | undefined) {}

  down(id: number, point: Point, time: number): void {
    if (!this.pointers.size) {
      this.camera = this.hit(point);
      this.active = this.camera ?? this.active;
      this.start = { point, time };
      this.panning = false;
    }
    this.pointers.set(id, point);
    // Moves restart from here, so adding a finger never makes the image jump.
    if (this.pointers.size > 1) this.panning = true;
  }

  move(id: number, point: Point, time: number): void {
    const previous = this.pointers.get(id);
    if (!previous || !this.camera) return;
    if (!this.panning && this.start && distance(point, this.start.point) < SLOP) return;
    this.panning = true;
    const ids = [...this.pointers.keys()];
    this.pointers.set(id, point);
    const index = ids.indexOf(id);
    if (ids.length === 1) {
      this.camera.manipulate(time, 1, previous, {
        x: point.x - previous.x,
        y: point.y - previous.y,
      });
    } else if (index < 2) {
      // Zoom around where the fingers were, then follow their midpoint.
      const other = this.pointers.get(ids[1 - index])!;
      const anchor = midpoint(previous, other);
      const moved = midpoint(point, other);
      const factor = distance(point, other) / distance(previous, other);
      this.camera.manipulate(time, factor, anchor, {
        x: moved.x - anchor.x,
        y: moved.y - anchor.y,
      });
    }
  }

  up(id: number, point: Point, time: number): void {
    if (!this.pointers.delete(id) || this.pointers.size) return;
    if (this.panning) this.camera?.release(time);
    else if (this.start && time - this.start.time < TAP_TIME) this.tap(point, time);
    this.camera = undefined;
  }

  /** The system took the pointer (a palm, a system gesture): never a tap. */
  cancel(id: number, time: number): void {
    const point = this.pointers.get(id);
    this.panning = true;
    if (point) this.up(id, point, time);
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
