import { Voi, VoiFunction } from '../dicom/image';
import { Spring } from './spring';

/** Time constant of an animated change of window, in seconds. */
const SETTLE = 0.12;

/**
 * The window shared by the views of a study. The width lives in log space, so a drag changes
 * contrast by the same ratio at any width.
 */
export class Contrast {
  private readonly center = new Spring(0);
  private readonly width = new Spring(0);
  private fn: VoiFunction = 'LINEAR';

  get value(): Voi {
    return { center: this.center.value, width: Math.exp(this.width.value), fn: this.fn };
  }

  get moving(): boolean {
    return this.center.moving || this.width.moving;
  }

  set({ center, width, fn }: Voi): void {
    this.center.set(center);
    this.width.set(Math.log(width));
    this.fn = fn;
  }

  /** Follow a drag: shift the center and scale the width, never below 2. */
  adjust(shift: number, factor: number): void {
    this.center.set(this.center.value + shift);
    this.width.set(Math.max(Math.log(2), this.width.value + Math.log(factor)));
  }

  /** Glide to a window, keeping the VOI function. */
  animateTo({ center, width }: Pick<Voi, 'center' | 'width'>): void {
    this.center.animate(center, 0, 1 / SETTLE);
    this.width.animate(Math.log(Math.max(2, width)), 0, 1 / SETTLE);
  }

  step(dt: number): void {
    this.center.step(dt, 0.01);
    this.width.step(dt, 1e-4);
  }
}
