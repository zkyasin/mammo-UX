import { CaseView } from '../dataset';
import { Frame } from '../dicom/decode';
import { ImageInfo } from '../dicom/image';
import { Stack } from '../dicom/stack';
import { Spring } from '../motion/spring';
import { ImageTexture } from '../render/renderer';
import { Coverage } from './coverage';

/** Where each block of a view is in focus: see the dataset card. */
export interface FocusMap {
  readonly block: number;
  readonly width: number;
  readonly height: number;
  readonly slices: Uint8Array;
  readonly confidence: Uint8Array;
}

/** A flick on the slice rail keeps going for about this long, in seconds. */
const MOMENTUM = 0.3;
/** Time constant of a jump to a frame, in seconds. */
const JUMP = 0.12;

/**
 * One view of a study: its frames, the frame in view (a spring, so scrolling has momentum), how
 * thick a slab it shows, and the pixels on screen.
 */
export class Pane {
  info?: ImageInfo;
  stack?: Stack;
  focus?: FocusMap;
  texture?: ImageTexture;
  /** The pixels on screen, for statistics. */
  pixels?: Uint16Array;
  /** The histogram of the first frame shown. */
  counts?: Uint32Array;
  /** What of the breast has been seen at full resolution. */
  coverage?: Coverage;
  /** How many frames the slab averages, an odd number. */
  slab = 1;
  readonly slice = new Spring(0);
  private composed = '';
  private samples: { time: number; value: number }[] = [];

  constructor(readonly view: CaseView) {}

  /** The frame in view. */
  get frame(): number {
    const last = (this.info?.frames ?? 1) - 1;
    return Math.min(last, Math.max(0, Math.round(this.slice.value)));
  }

  /** Follow a finger on the rail. */
  scrub(value: number, time: number): void {
    this.slice.set(this.clamp(value));
    this.samples = [...this.samples, { time, value: this.slice.value }].filter(
      (s) => time - s.time <= 100,
    );
  }

  /** Let go of the rail: keep the flick's speed for a moment, within the stack. */
  release(time: number): void {
    const [first, last] = [this.samples[0], this.samples.at(-1)];
    this.samples = [];
    const speed =
      first && last && last !== first && time - last.time < 50
        ? ((last.value - first.value) / (last.time - first.time)) * 1000
        : 0;
    this.slice.animate(this.clamp(this.slice.value + speed * MOMENTUM), speed, 1 / MOMENTUM);
  }

  /** Scroll by `frames`, at once. */
  scroll(frames: number): void {
    this.slice.set(this.clamp(this.slice.value + frames));
  }

  /** Glide to a frame. */
  jump(frame: number): void {
    this.slice.animate(this.clamp(frame), 0, 1 / JUMP);
  }

  /** The frame where the view is sharpest around an image point, and how sure the map is. */
  focusAt(x: number, y: number): { slice: number; confidence: number } | undefined {
    const map = this.focus;
    if (!map) return undefined;
    const [bx, by] = [Math.floor(x / map.block), Math.floor(y / map.block)];
    if (bx < 0 || by < 0 || bx >= map.width || by >= map.height) return undefined;
    const i = by * map.width + bx;
    return { slice: map.slices[i], confidence: map.confidence[i] / 255 };
  }

  /**
   * A new image to show, or undefined when the screen already shows the best available: the frame
   * in view, or the mean of the slab around it, or else the nearest decoded frame, or else the
   * preview of the first frame.
   */
  compose(): Frame | undefined {
    const stack = this.stack;
    if (!stack) return undefined;
    const half = (this.slab - 1) / 2;
    let frames = [];
    for (let i = this.frame - half; i <= this.frame + half; i++) {
      const frame = stack.get(i);
      if (frame) frames.push({ i, frame });
    }
    if (!frames.length) {
      const nearest = stack.nearest(this.frame);
      const { preview } = stack;
      if (nearest === undefined) return preview && this.change('preview') ? preview : undefined;
      frames = [{ i: nearest, frame: stack.get(nearest)! }];
    }
    if (!this.change(frames.map(({ i }) => i).join())) return undefined;
    const [{ frame }] = frames;
    this.pixels =
      frames.length === 1 ? frame.pixels : mean(frames.map(({ frame }) => frame.pixels));
    return { ...frame, pixels: this.pixels };
  }

  /** Whether `key` differs from what the screen shows, which it then becomes. */
  private change(key: string): boolean {
    if (key === this.composed) return false;
    this.composed = key;
    return true;
  }

  private clamp(value: number): number {
    return Math.min((this.info?.frames ?? 1) - 1, Math.max(0, value));
  }
}

function mean(frames: Uint16Array[]): Uint16Array {
  const sum = new Uint32Array(frames[0].length);
  for (const frame of frames) for (let i = 0; i < frame.length; i++) sum[i] += frame[i];
  return Uint16Array.from(sum, (value) => Math.round(value / frames.length));
}
