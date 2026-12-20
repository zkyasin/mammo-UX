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
