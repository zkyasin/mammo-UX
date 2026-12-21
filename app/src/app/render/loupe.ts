import { ImageInfo, Voi } from '../dicom/image';
import { ImagePoint } from '../motion/aim';
import { Point } from '../motion/camera';
import { Area } from '../reading/layout';
import { rotate } from '../reading/orientation';
import { Marks } from './overlay';
import { ImageTexture, Layer } from './renderer';

/** The loupe's radius, and how far above the finger its center sits, in CSS pixels. */
const RADIUS = 80;
const OFFSET = 120;

/**
 * The loupe over an aiming finger: a second pass of the aimed image, `magnification` times larger
 * than the view's `scale`, centered on the aimed point and masked to a circle. It sits above the
 * finger so it stays in sight, or below near the top, and always inside the area.
 */
export function loupe(
  finger: Point,
  aimed: ImagePoint,
  scale: number,
  magnification: number,
  area: Area,
  image: { texture: ImageTexture; info: ImageInfo; rotate180: boolean; voi: Voi },
): { layer: Layer; mark: NonNullable<Marks['loupe']> } {
  const above = finger.y - OFFSET - RADIUS >= 0;
  const center = {
    x: Math.min(Math.max(finger.x, RADIUS), area.width - RADIUS),
    y: above ? finger.y - OFFSET : finger.y + OFFSET,
  };
  const s = scale * magnification;
  const t = { sx: s, sy: s, tx: center.x - aimed.x * s, ty: center.y - aimed.y * s };
  return {
    layer: {
      texture: image.texture,
      info: image.info,
      cell: { x: center.x - RADIUS, y: center.y - RADIUS, width: 2 * RADIUS, height: 2 * RADIUS },
      transform: rotate(t, image.rotate180, image.info),
      voi: image.voi,
      circle: { ...center, r: RADIUS },
    },
    mark: { ...center, r: RADIUS, magnification },
  };
}
