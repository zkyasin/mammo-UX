import { Hangable, hang } from './layout';

const view = (laterality: 'L' | 'R', position: 'CC' | 'MLO', x: number): Hangable => ({
  laterality,
  position,
  crop: { x, y: 0, width: 1000, height: 2000 },
});
// Right breasts touch the right edge of their image, left breasts the left edge.
const study = [
  view('L', 'CC', 0),
  view('R', 'MLO', 996),
  view('R', 'CC', 996),
  view('L', 'MLO', 0),
];

describe('hang', () => {
  it('puts the views of a wide screen in one row, back to back at the chest wall', () => {
    const [lcc, rmlo, rcc, lmlo] = hang(study, { width: 2000, height: 1000 }, 'all', 0, 0);
    const left = (h: typeof rmlo) => h.transform.tx + 0 * h.transform.sx;
    // One scale for every view, so they keep the same physical size.
    expect(new Set([lcc, rmlo, rcc, lmlo].map((h) => h.transform.sx))).toEqual(new Set([0.5]));
    expect([rmlo, lmlo, rcc, lcc].map((h) => h.cell.x)).toEqual([0, 500, 1000, 1500]);
    // RMLO's chest wall, at its crop's right edge, meets LMLO's at x = 500.
    expect(rmlo.transform.tx + (996 + 1000) * 0.5).toBe(500);
    expect(left(lmlo)).toBe(500);
  });

  it('uses a 2 x 2 grid on a tall screen, MLO above CC', () => {
    const [lcc, rmlo] = hang(study, { width: 1000, height: 2000 });
    expect(rmlo.cell.y).toBe(0);
    expect(lcc.cell.y).toBeGreaterThan(rmlo.cell.y);
    expect(lcc.cell.x).toBeGreaterThan(rmlo.cell.x);
  });

  it('fills the area with one projection’s pair, back to back, and hides the others', () => {
    const [lcc, rmlo, rcc, lmlo] = hang(study, { width: 1000, height: 1000 }, 'MLO', 0, 0);
    expect([rmlo.cell.x, lmlo.cell.x]).toEqual([0, 500]);
    expect(rmlo.transform.tx + (996 + 1000) * rmlo.transform.sx).toBe(500);
    expect([lcc.cell.width, rcc.cell.width]).toEqual([0, 0]);
  });

  it('gives a single view the whole area', () => {
    const placements = hang(study, { width: 800, height: 1000 }, 2);
    expect(placements[2].cell).toEqual({ x: 0, y: 0, width: 800, height: 1000 });
    expect(placements[2].transform.sx).toBe(0.5);
    expect(placements.filter((p) => p.cell.width === 0)).toHaveLength(3);
  });
});
