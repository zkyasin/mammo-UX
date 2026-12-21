import { Point } from '../motion/camera';

/** Where a lesion lies in a breast, as breast imaging reports it. */
export interface Location {
  /** On a clock face seen facing the patient, 12 up. */
  readonly clock: number;
  readonly quadrant: 'upper outer' | 'upper inner' | 'lower outer' | 'lower inner';
  /** Along the line from the nipple to the chest wall. */
  readonly third: 'anterior' | 'middle' | 'posterior';
  /** From the nipple, in image pixels of the CC view. */
  readonly distance: number;
}

/**
 * Locate a lesion marked on the CC and the MLO views of one breast. The CC shows the lateral side
 * up, so its vertical offset from the nipple says outer or inner; the MLO shows the superior side
 * up, so its vertical offset says upper or lower. The MLO is oblique, which understates height:
 * the clock position is an estimate, as when a reader works it out from the films.
 */
export function locate(
  laterality: 'L' | 'R',
  cc: { lesion: Point; nipple: Point; chestWall: number },
  mlo: { lesion: Point; nipple: Point },
): Location {
  const lateral = cc.nipple.y - cc.lesion.y;
  const superior = mlo.nipple.y - mlo.lesion.y;
  // Facing the patient, the right breast's outer side is on the viewer's left.
  const across = laterality === 'R' ? -lateral : lateral;
  const hour = Math.round(Math.atan2(across, superior) / (Math.PI / 6));
  const distance = Math.hypot(cc.lesion.x - cc.nipple.x, cc.lesion.y - cc.nipple.y);
  const depth = distance / Math.abs(cc.chestWall - cc.nipple.x);
  return {
    clock: ((hour % 12) + 12) % 12 || 12,
    quadrant: `${superior >= 0 ? 'upper' : 'lower'} ${lateral >= 0 ? 'outer' : 'inner'}`,
    third: depth < 1 / 3 ? 'anterior' : depth < 2 / 3 ? 'middle' : 'posterior',
    distance,
  };
}
