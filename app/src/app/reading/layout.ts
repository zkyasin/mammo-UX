import { Box } from '../dataset';

/** Maps image pixels to screen pixels on each axis: screen = image * scale + offset. */
export interface Transform {
  readonly sx: number;
  readonly sy: number;
  readonly tx: number;
  readonly ty: number;
}

export interface Hangable {
  readonly laterality: 'L' | 'R';
  readonly position: 'CC' | 'MLO';
  readonly crop: Box;
}

export interface Hung {
  readonly cell: Box;
  readonly transform: Transform;
}

export interface Area {
  readonly width: number;
  readonly height: number;
}

/** Right views on the left of the screen, each pair back to back at the chest wall. */
const ORDER = [
  ['R', 'MLO'],
  ['L', 'MLO'],
  ['R', 'CC'],
  ['L', 'CC'],
] as const;

/**
 * Hang a mammography study as the IHE Mammography Image profile asks: views of the same
 * projection side by side and back to back, all at the same physical size. The views fill one row
 * or a 2 x 2 grid, whichever shows them larger. `pairGap` separates the two views of a pair and
 * `gap` the pairs. Returns one placement per view, in the order given.
 */
export function hang(views: readonly Hangable[], area: Area, pairGap = 2, gap = 16): Hung[] {
  const slots = views.map((v) =>
    ORDER.findIndex(([side, position]) => side === v.laterality && position === v.position),
  );
  const [best] = [1, 2]
    .map((rows) => {
      const cells = grid(area, rows, pairGap, gap);
      const scale = Math.min(
        ...views.map(({ crop }, i) =>
          Math.min(cells[slots[i]].width / crop.width, cells[slots[i]].height / crop.height),
        ),
      );
      return { cells, scale };
    })
    .sort((a, b) => b.scale - a.scale);

  return views.map(({ laterality, crop }, i) => {
    const cell = best.cells[slots[i]];
    const s = best.scale;
    const x = laterality === 'R' ? cell.x + cell.width - crop.width * s : cell.x;
    const y = cell.y + (cell.height - crop.height * s) / 2;
    return { cell, transform: { sx: s, sy: s, tx: x - crop.x * s, ty: y - crop.y * s } };
  });
}

function grid(area: Area, rows: number, pairGap: number, gap: number): Box[] {
  const columns = ORDER.length / rows;
  const pairs = columns / 2;
  const width = (area.width - pairs * pairGap - (pairs - 1) * gap) / columns;
  const height = (area.height - (rows - 1) * gap) / rows;
  return ORDER.map((_, i) => {
    const column = i % columns;
    const row = Math.floor(i / columns);
    return {
      x: column * width + Math.ceil(column / 2) * pairGap + Math.floor(column / 2) * gap,
      y: row * (height + gap),
      width,
      height,
    };
  });
}
