import { Box } from '../dataset';

/** Coverage is tracked on blocks of this many image pixels. */
export const BLOCK = 32;

/**
 * Which parts of a view's breast have been seen at full resolution. The breast is the set of
 * blocks where most pixels hold tissue; a block counts as seen once it has been on screen while the
 * view showed at least one image pixel per device pixel.
 */
export class Coverage {
  readonly columns: number;
  readonly rows: number;
  /** 1 for a block of breast, per block, row by row. */
  readonly tissue: Uint8Array;
  readonly seen: Uint8Array;
  private readonly total: number;
  private count = 0;

  constructor(pixels: Uint16Array, width: number, height: number) {
    this.columns = Math.ceil(width / BLOCK);
    this.rows = Math.ceil(height / BLOCK);
    this.tissue = new Uint8Array(this.columns * this.rows);
    this.seen = new Uint8Array(this.columns * this.rows);
    for (let by = 0; by < this.rows; by++) {
      for (let bx = 0; bx < this.columns; bx++) {
        let full = 0;
        let all = 0;
        // Every fourth pixel of the block is enough to tell tissue from background.
        for (let y = by * BLOCK; y < Math.min(height, (by + 1) * BLOCK); y += 4) {
          for (let x = bx * BLOCK; x < Math.min(width, (bx + 1) * BLOCK); x += 4) {
            all++;
            if (pixels[y * width + x]) full++;
          }
        }
        this.tissue[by * this.columns + bx] = full * 2 > all ? 1 : 0;
      }
    }
    this.total = this.tissue.reduce((sum, t) => sum + t, 0);
  }

  /** The share of the breast seen so far, from 0 to 1. */
  get fraction(): number {
    return this.total ? this.count / this.total : 0;
  }

  /** Mark the blocks of breast inside a box of the image as seen. */
  mark({ x, y, width, height }: Box): void {
    const [x0, y0] = [Math.max(0, Math.floor(x / BLOCK)), Math.max(0, Math.floor(y / BLOCK))];
    const x1 = Math.min(this.columns, Math.ceil((x + width) / BLOCK));
    const y1 = Math.min(this.rows, Math.ceil((y + height) / BLOCK));
    for (let by = y0; by < y1; by++) {
      for (let bx = x0; bx < x1; bx++) {
        const i = by * this.columns + bx;
        if (this.tissue[i] && !this.seen[i]) {
          this.seen[i] = 1;
          this.count++;
        }
      }
    }
  }

  /** Blocks of breast inside a box of the image, seen or not. */
  tissueIn({ x, y, width, height }: Box): number {
    let count = 0;
    const x1 = Math.min(this.columns, Math.ceil((x + width) / BLOCK));
    const y1 = Math.min(this.rows, Math.ceil((y + height) / BLOCK));
    for (let by = Math.max(0, Math.floor(y / BLOCK)); by < y1; by++) {
      for (let bx = Math.max(0, Math.floor(x / BLOCK)); bx < x1; bx++)
        count += this.tissue[by * this.columns + bx];
    }
    return count;
  }
}
