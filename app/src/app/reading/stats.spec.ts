import { histogram, windowOf } from './stats';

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
