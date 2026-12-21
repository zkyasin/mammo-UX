import { Point } from '../motion/camera';

export interface Depth extends Point {
  /** Height above the detector, in frames and in millimetres. */
  readonly frames: number;
  readonly millimetres: number;
}

/**
 * Where a lesion is from where it was aimed at on the −angle and +angle images. A structure at
 * height z appears at x + z · shift on the +angle image and x − z · shift on the −angle one, so z is
 * their gap over twice the shift per frame, and x their mean; the formula of stereotactic biopsy,
 * z = (x1 − x2) / (tan θ1 − tan θ2). Images shown rotated by 180 degrees reverse the gap.
 */
export function depth(
  minus: Point,
  plus: Point,
  stereo: { shiftPerFrame: number; frameSpacing: number },
  rotate180: boolean,
): Depth {
  const gap = (plus.x - minus.x) * (rotate180 ? -1 : 1);
  const frames = gap / (2 * stereo.shiftPerFrame);
  return {
    x: (minus.x + plus.x) / 2,
    y: (minus.y + plus.y) / 2,
    frames,
    millimetres: frames * stereo.frameSpacing,
  };
}
