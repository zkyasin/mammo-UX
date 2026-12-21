import { Frame } from './decode';
import { RemoteImage } from './source';

/** At most this many frames are fetched and decoded at once. */
const PARALLEL = 4;
/**
 * The preview: the first eighth of a frame's bytes, decoded at a quarter of its resolution. In
 * resolution-first order, the dataset's frames hold that image in their first 7 to 8 %.
 */
const PREVIEW = { share: 1 / 8, level: 2 };

/**
 * The decoded frames of a multi-frame image around the one in view. A preview of the first frame
 * in view comes first, then that frame alone, then the others nearest first. When the cache is
 * full, the frame farthest from the one in view makes room.
 */
export class Stack {
  /** The frame in view, around which frames load. */
  center = 0;
  /** A smaller image of the first frame in view, until a frame is decoded. */
  preview?: Frame;
  private stage: 'new' | 'preview' | 'frames' = 'new';
  private readonly frames = new Map<number, Frame>();
  private readonly pending = new Set<number>();
  /** Frames that failed to load are not asked for again. */
  private readonly failed = new Set<number>();

  /**
   * @param budget how many decoded frames to keep; a 2457 x 1996 frame takes 9.8 MB.
   * @param loaded called whenever a frame arrives.
   */
  constructor(
    private readonly image: RemoteImage,
    private readonly decode: (bytes: Uint8Array, level?: number) => Promise<Frame>,
    public budget: number,
    private readonly loaded: (index: number) => void,
  ) {}

  get length(): number {
    return this.image.info.frames;
  }

  /** The frames decoded so far. */
  get decoded(): number[] {
    return [...this.frames.keys()];
  }

  get(index: number): Frame | undefined {
    return this.frames.get(index);
  }

  /** The decoded frame nearest to `index`, to show while that one loads. */
  nearest(index: number): number | undefined {
    let best: number | undefined;
    for (const i of this.frames.keys()) {
      if (best === undefined || Math.abs(i - index) < Math.abs(best - index)) best = i;
    }
    return best;
  }

  /** Move the frame in view and load what is missing around it. */
  focus(center: number): void {
    this.center = center;
    if (this.stage === 'new') this.fetchPreview();
    if (this.stage === 'preview') return;
    // One at a time until a frame is decoded, so that the frame in view does not share the network.
    while (this.pending.size < (this.frames.size ? PARALLEL : 1)) {
      const next = this.wanted().find(
        (i) => !this.frames.has(i) && !this.pending.has(i) && !this.failed.has(i),
      );
      if (next === undefined) return;
      this.fetch(next);
    }
  }

  /** The frames to keep, nearest to the center first. */
  private wanted(): number[] {
    const order = [this.center];
    for (let d = 1; order.length < Math.min(this.budget, this.length); d++) {
      for (const i of [this.center + d, this.center - d]) {
        if (i >= 0 && i < this.length && order.length < this.budget) order.push(i);
      }
    }
    return order;
  }

  private async fetchPreview(): Promise<void> {
    this.stage = 'preview';
    try {
      const bytes = await this.image.frame(this.center, PREVIEW.share);
      this.preview = await this.decode(bytes, PREVIEW.level);
      this.loaded(this.center);
    } catch {
      // The full frame follows anyway.
    } finally {
      this.stage = 'frames';
      this.focus(this.center);
    }
  }

  private async fetch(index: number): Promise<void> {
    this.pending.add(index);
    try {
      this.frames.set(index, await this.decode(await this.image.frame(index)));
      this.preview = undefined;
      this.evict();
      this.loaded(index);
    } catch {
      this.failed.add(index);
    } finally {
      this.pending.delete(index);
      this.focus(this.center);
    }
  }

  private evict(): void {
    const keep = new Set(this.wanted());
    for (const i of this.frames.keys()) {
      if (this.frames.size <= this.budget) return;
      if (!keep.has(i)) this.frames.delete(i);
    }
  }
}
