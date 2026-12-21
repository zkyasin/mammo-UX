import { Box } from '../dataset';
import { defaultVoi, ImageInfo, Voi } from '../dicom/image';
import { ImagePoint } from '../motion/aim';
import { Marks } from '../render/overlay';

/** A lab trial on one view, in image pixels of that view. */
export type Trial =
  /** Aim at a point and confirm the target. */
  | { readonly task: 'aim'; readonly view: number; readonly x: number; readonly y: number }
  /**
   * Match a reference window, drawn on the upper half of the view: the header's window, moved by
   * `shift` widths and scaled by `scale`.
   */
  | {
      readonly task: 'contrast';
      readonly view: number;
      readonly shift: number;
      readonly scale: number;
    }
  /** Bring the lesion ringed at a point into its sharpest frame. */
  | { readonly task: 'depth'; readonly view: number; readonly x: number; readonly y: number };

/** How a trial ended: when its first input and its end came, and the state of the view then. */
export interface Outcome {
  readonly start: number;
  readonly end: number;
  /** The confirmed target, which ends an aiming trial. */
  readonly target?: ImagePoint;
  readonly window: Voi;
  /** In a contrast trial, the reference and the mean gap in gray level to it, from 0 to 1. */
  readonly reference?: Voi;
  readonly gap?: number;
  readonly frame: number;
}

/** The window a contrast trial asks for. */
export function referenceWindow(
  info: ImageInfo,
  { shift, scale }: { shift: number; scale: number },
): Voi {
  const voi = defaultVoi(info);
  return { ...voi, center: voi.center + shift * voi.width, width: voi.width * scale };
}

/** The half of a cell that shows the reference window. */
export function upperHalf(cell: Box): Box {
  return { ...cell, height: cell.height / 2 };
}

/** The line between the reference and the reader's half, short of the rail at the edges. */
export function divider(cell: Box): Marks['lines'] {
  const y = cell.y + cell.height / 2;
  return [{ from: { x: cell.x + 40, y }, to: { x: cell.x + cell.width - 40, y } }];
}
