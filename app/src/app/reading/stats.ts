import { Box } from '../dataset';

/**
 * Counts of the stored values inside `box` of a frame `columns` wide, in `bins` equal bins over
 * [0, 2^bits). Zero, the background around the breast, is left out.
 */
export function histogram(
  pixels: Uint16Array,
  columns: number,
  box: Box,
  bits: number,
  bins = 256,
): Uint32Array {
  const counts = new Uint32Array(bins);
  const shift = Math.max(0, bits - Math.log2(bins));
  for (let y = box.y; y < box.y + box.height; y++) {
    for (let x = box.x; x < box.x + box.width; x++) {
      const value = pixels[y * columns + x];
      if (value) counts[value >> shift]++;
    }
  }
  return counts;
}

/**
 * A window around the tissue in `box`: from its 2nd to its 98th percentile, so a few very
 * bright or dark pixels don't flatten the rest. Undefined when the box holds only background.
 */
export function windowOf(
  pixels: Uint16Array,
  columns: number,
  box: Box,
): { center: number; width: number } | undefined {
  const values: number[] = [];
  for (let y = box.y; y < box.y + box.height; y++) {
    for (let x = box.x; x < box.x + box.width; x++) {
      const value = pixels[y * columns + x];
      if (value) values.push(value);
    }
  }
  if (!values.length) return undefined;
  values.sort((a, b) => a - b);
  const low = values[Math.floor(values.length * 0.02)];
  const high = values[Math.ceil(values.length * 0.98) - 1];
  return { center: (low + high) / 2, width: Math.max(2, high - low) };
}

/**
 * The center of the brightest 3 x 3 neighbourhood within `radius` pixels of (x, y), in a frame
 * `columns` wide and `rows` high: where a calcification or a dense spot near the point is. Ties
 * go to the spot nearest the point, so flat tissue leaves the point where it was.
 */
export function brightest(
  pixels: Uint16Array,
  columns: number,
  rows: number,
  x: number,
  y: number,
  radius: number,
): { x: number; y: number } {
  const [cx, cy] = [Math.floor(x), Math.floor(y)];
  let best = { x, y };
  let top = -1;
  let nearest = Infinity;
  const r = Math.ceil(radius);
  for (let j = cy - r; j <= cy + r; j++) {
    for (let i = cx - r; i <= cx + r; i++) {
      const d = (i - cx) ** 2 + (j - cy) ** 2;
      if (d > radius ** 2) continue;
      if (i < 1 || j < 1 || i >= columns - 1 || j >= rows - 1) continue;
      let sum = 0;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) sum += pixels[(j + dj) * columns + i + di];
      }
      if (sum > top || (sum === top && d < nearest)) {
        [top, nearest, best] = [sum, d, { x: i + 0.5, y: j + 0.5 }];
      }
    }
  }
  return best;
}

/**
 * How far apart two linear windows draw the values counted in `counts`, equal bins over
 * [0, max): the mean difference in gray level, from 0 (the same picture) to 1 (black for white).
 */
export function grayGap(
  counts: Uint32Array,
  max: number,
  a: { center: number; width: number },
  b: { center: number; width: number },
): number {
  const gray = (value: number, { center, width }: typeof a) =>
    Math.min(1, Math.max(0, (value - center) / width + 0.5));
  let gap = 0;
  let total = 0;
  counts.forEach((count, i) => {
    const value = ((i + 0.5) * max) / counts.length;
    gap += count * Math.abs(gray(value, a) - gray(value, b));
    total += count;
  });
  return total ? gap / total : 0;
}
