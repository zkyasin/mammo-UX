import { locate } from './clock';

// Nipples at (100, 500), chest wall 1000 px behind on the CC.
const nipple = { x: 100, y: 500 };
const cc = (lesion: { x: number; y: number }) => ({ lesion, nipple, chestWall: 1100 });
const mlo = (y: number) => ({ lesion: { x: 400, y }, nipple });

describe('locate', () => {
  it('puts an upper outer lesion of the right breast at 10 or 11 o’clock', () => {
    const at = locate('R', cc({ x: 400, y: 300 }), mlo(200));
    expect(at.quadrant).toBe('upper outer');
    expect(at.clock).toBeGreaterThanOrEqual(10);
    expect(at.clock).toBeLessThanOrEqual(11);
  });

  it('mirrors the clock for the left breast', () => {
    const at = locate('L', cc({ x: 400, y: 300 }), mlo(200));
    expect(at.quadrant).toBe('upper outer');
    expect([1, 2]).toContain(at.clock);
  });

  it('reads 6 o’clock straight below the nipple, and 12 straight above', () => {
    expect(locate('R', cc({ x: 400, y: 500 }), mlo(900)).clock).toBe(6);
    expect(locate('L', cc({ x: 400, y: 500 }), mlo(100)).clock).toBe(12);
  });

  it('gives the depth third and the distance from the nipple on the CC', () => {
    const at = locate('R', cc({ x: 900, y: 500 }), mlo(500));
    expect(at.distance).toBe(800);
    expect(at.third).toBe('posterior');
    expect(locate('R', cc({ x: 300, y: 500 }), mlo(500)).third).toBe('anterior');
  });
});
