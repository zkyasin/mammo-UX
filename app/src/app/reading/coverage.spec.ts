import { BLOCK, Coverage } from './coverage';

// A 4 x 2 block frame whose left half is breast.
const width = 4 * BLOCK;
const height = 2 * BLOCK;
const pixels = new Uint16Array(width * height);
for (let y = 0; y < height; y++) pixels.fill(300, y * width, y * width + 2 * BLOCK);

describe('Coverage', () => {
  it('finds the breast and counts what has been seen of it', () => {
    const coverage = new Coverage(pixels, width, height);
    expect(coverage.tissueIn({ x: 0, y: 0, width, height })).toBe(4);
    coverage.mark({ x: 0, y: 0, width: BLOCK, height });
    expect(coverage.fraction).toBe(0.5);
    coverage.mark({ x: 0, y: 0, width, height });
    expect(coverage.fraction).toBe(1);
  });

  it('ignores background and boxes outside the image', () => {
    const coverage = new Coverage(pixels, width, height);
    coverage.mark({ x: 3 * BLOCK, y: 0, width: BLOCK, height });
    coverage.mark({ x: -500, y: -500, width: 100, height: 100 });
    expect(coverage.fraction).toBe(0);
  });
});
