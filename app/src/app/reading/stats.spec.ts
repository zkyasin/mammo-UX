import { brightest, grayGap, histogram, windowOf } from './stats';

// A 4 x 2 frame: a background column, then values 100 to 600.
const pixels = Uint16Array.from([0, 100, 200, 300, 0, 400, 500, 600]);
const all = { x: 0, y: 0, width: 4, height: 2 };

describe('histogram', () => {
  it('counts the values of a box in equal bins, without the background', () => {
    const counts = histogram(pixels, 4, all, 10, 4);
    // Bins of 256 values: 100 and 200, then 300 to 500, then 600.
    expect([...counts]).toEqual([2, 3, 1, 0]);
  });
});

describe('windowOf', () => {
  it('spans the tissue of a box', () => {
    expect(windowOf(pixels, 4, all)).toEqual({ center: 350, width: 500 });
  });

  it('has nothing to say about background', () => {
    expect(windowOf(pixels, 4, { x: 0, y: 0, width: 1, height: 2 })).toBeUndefined();
  });
});

describe('brightest', () => {
  it('finds the brightest spot near a point', () => {
    const frame = new Uint16Array(20 * 20).fill(100);
    for (const [x, y] of [
      [13, 11],
      [14, 11],
      [15, 11],
      [13, 12],
      [14, 12],
      [15, 12],
      [13, 13],
      [14, 13],
      [15, 13],
    ]) {
      frame[y * 20 + x] = x === 14 && y === 12 ? 1000 : 500;
    }
    expect(brightest(frame, 20, 20, 10.2, 10.7, 5)).toEqual({ x: 14.5, y: 12.5 });
  });

  it('looks no further than its radius', () => {
    const frame = new Uint16Array(20 * 20).fill(100);
    frame[18 * 20 + 18] = 1000;
    expect(brightest(frame, 20, 20, 5, 5, 3)).toEqual({ x: 5.5, y: 5.5 });
  });
});

describe('grayGap', () => {
  const counts = Uint32Array.from([1, 1, 1, 1]);
  const window = { center: 512, width: 1024 };

  it('is nought for the same window', () => {
    expect(grayGap(counts, 1024, window, window)).toBe(0);
  });

  it('measures a shift in gray level over the counted values', () => {
    // Moving the window by an eighth of its width brightens every value by an eighth.
    expect(grayGap(counts, 1024, window, { center: 384, width: 1024 })).toBeCloseTo(0.125);
  });
});
