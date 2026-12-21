import { depth } from './depth';

const stereo = { shiftPerFrame: 2.68, frameSpacing: 1 };

describe('depth', () => {
  it('turns the sideways gap between the two images into a height', () => {
    const z = depth({ x: 500 - 30 * 2.68, y: 700 }, { x: 500 + 30 * 2.68, y: 700 }, stereo, false);
    expect(z.frames).toBeCloseTo(30, 9);
    expect(z.millimetres).toBeCloseTo(30, 9);
    expect([z.x, z.y]).toEqual([500, 700]);
  });

  it('reverses the gap for images shown rotated', () => {
    expect(depth({ x: 510, y: 0 }, { x: 490, y: 0 }, stereo, true).frames).toBeGreaterThan(0);
  });
});
