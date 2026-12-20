import { Point } from './camera';

/**
 * How a finger designates a point: through a loupe offset above it, with a crosshair (Shift,
 * Vogel and Baudisch, CHI 2007), or directly under it, the baseline it is compared with.
 */
export type AimVariant = 'loupe' | 'direct';

/** A point of a view, in the image pixels of the manifest (after any rotation). */
export interface ImagePoint {
  readonly view: number;
  readonly x: number;
  readonly y: number;
}

export interface Placed extends ImagePoint {
  readonly time: number;
}

/** What aiming needs from the views. */
export interface Views {
  /** The image point under a screen point, if a view is there. */
  locate(screen: Point): ImagePoint | undefined;
  /** The brightest spot within `radius` screen pixels of a point. */
  snap(point: ImagePoint, radius: number): ImagePoint;
}

/** The magnet looks this far around the crosshair, in pixels of the loupe. */
const MAGNET_RADIUS = 16;

/**
 * Designating a point for a biopsy: aim with a finger or a pen, lift to propose the point, then
 * confirm it with a short slide that starts on it, so a stray lift never places a target.
 */
export class Aim {
  variant: AimVariant = 'loupe';
  magnet = false;
  /** Loupe magnification over the view, changed by twisting a second finger. */
  magnification = 3;
  proposal?: Placed;
  targets: Placed[] = [];
  /** The finger or pen while aiming, on screen. */
  private live?: { readonly screen: Point; readonly view: number; readonly pen: boolean };

  constructor(private readonly views: Views) {}

  /** While aiming: where the finger or pen is, and whether it is a pen. */
  get aiming(): { readonly screen: Point; readonly pen: boolean } | undefined {
    return this.live;
  }

  /** Whether the loupe is showing: when a finger aims through it. A pen hides little. */
  get loupe(): boolean {
    return this.variant === 'loupe' && this.live?.pen === false;
  }

  /** The point designated now, pulled by the magnet when it is on. */
  point(): ImagePoint | undefined {
    if (!this.live) return undefined;
    const point = this.views.locate(this.live.screen);
    if (point?.view !== this.live.view) return undefined;
    const radius = MAGNET_RADIUS / (this.loupe ? this.magnification : 1);
    return this.magnet ? this.views.snap(point, radius) : point;
  }

  /** Start aiming at a screen point. False when no view is there. */
  start(screen: Point, pen: boolean): boolean {
    const point = this.views.locate(screen);
    if (point) this.live = { screen, view: point.view, pen };
    return point !== undefined;
  }

  move(screen: Point): void {
    if (this.live) this.live = { ...this.live, screen };
  }

  /** Twisting clockwise magnifies, between 1.5 and 8: half a turn spans the whole range. */
  twist(radians: number): void {
    this.magnification = Math.min(8, Math.max(1.5, this.magnification * Math.exp(radians / 2)));
  }

  /** Lift: propose the designated point. */
  release(time: number): void {
    const point = this.point();
    this.live = undefined;
    if (point) this.proposal = { ...point, time };
  }

  confirm(time: number): void {
    if (this.proposal) this.targets = [...this.targets, { ...this.proposal, time }];
    this.proposal = undefined;
  }

  /** Drop what is being aimed or proposed. */
  cancel(): void {
    this.live = undefined;
    this.proposal = undefined;
  }
}
