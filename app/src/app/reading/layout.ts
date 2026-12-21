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

/** Which views to show: all four, one projection's pair, or a single view. */
export type Layout = 'all' | 'MLO' | 'CC' | number;

const HIDDEN: Hung = {
  cell: { x: 0, y: 0, width: 0, height: 0 },
  transform: { sx: 1, sy: 1, tx: 0, ty: 0 },
};

/**
 * Hang a mammography study as the IHE Mammography Image profile asks: views of the same
 * projection side by side and back to back, all at the same physical size. Four views fill one row
 * or a 2 x 2 grid, whichever shows them larger; a pair or a single view fills the area. `pairGap`
 * separates the two views of a pair and `gap` the pairs. Returns one placement per view, in the
 * order given; views left out get an empty cell.
 */
export function hang(
  views: readonly Hangable[],
  area: Area,
  layout: Layout = 'all',
  pairGap = 2,
  gap = 16,
): Hung[] {
  const shown = views
    .map((view, i) => ({
      view,
      i,
      slot: ORDER.findIndex(([side, at]) => side === view.laterality && at === view.position),
    }))
    .filter(({ view, i }) => layout === 'all' || layout === view.position || layout === i)
    .sort((a, b) => a.slot - b.slot);
  const [best] = (shown.length === 4 ? [1, 2] : [1])
    .map((rows) => {
      const cells = grid(area, shown.length, rows, pairGap, gap);
      const scale = Math.min(
        ...shown.map(({ view: { crop } }, k) =>
          Math.min(cells[k].width / crop.width, cells[k].height / crop.height),
        ),
      );
      return { cells, scale };
    })
    .sort((a, b) => b.scale - a.scale);

  const placed = new Map(
    shown.map(({ view: { laterality, crop }, i }, k) => {
      const cell = best.cells[k];
      const s = best.scale;
      const x = laterality === 'R' ? cell.x + cell.width - crop.width * s : cell.x;
      const y = cell.y + (cell.height - crop.height * s) / 2;
      return [i, { cell, transform: { sx: s, sy: s, tx: x - crop.x * s, ty: y - crop.y * s } }];
    }),
  );
  return views.map((_, i) => placed.get(i) ?? HIDDEN);
}

/** `count` cells in `rows` rows: the two cells of a pair `pairGap` apart, pairs `gap` apart. */
function grid(area: Area, count: number, rows: number, pairGap: number, gap: number): Box[] {
  const columns = count / rows;
  const space = (column: number) => (column % 2 ? pairGap : gap);
  const gaps = Array.from({ length: columns - 1 }, (_, c) => space(c + 1));
  const width = (area.width - gaps.reduce((a, b) => a + b, 0)) / columns;
  const height = (area.height - (rows - 1) * gap) / rows;
  return Array.from({ length: count }, (_, i) => {
    const column = i % columns;
    const row = Math.floor(i / columns);
    return {
      x: column * width + gaps.slice(0, column).reduce((a, b) => a + b, 0),
      y: row * (height + gap),
      width,
      height,
    };
  });
}
