import { ImageInfo } from '../dicom/image';
import { Point } from '../motion/camera';
import { Transform } from './layout';

type Size = Pick<ImageInfo, 'columns' | 'rows'>;

/** The transform of a stored frame, rotated by 180 degrees when the manifest asks for it. */
export function rotate(t: Transform, rotate180: boolean, { columns, rows }: Size): Transform {
  if (!rotate180) return t;
  return { sx: -t.sx, sy: -t.sy, tx: t.tx + t.sx * columns, ty: t.ty + t.sy * rows };
}

/** A point of the manifest's image in the stored frame, or back: the rotation is its own inverse. */
export function toStored(point: Point, rotate180: boolean, { columns, rows }: Size): Point {
  return rotate180 ? { x: columns - point.x, y: rows - point.y } : { x: point.x, y: point.y };
}
