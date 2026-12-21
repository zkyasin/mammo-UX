import { Frame } from './decode';
import { RemoteImage } from './source';

/** At most this many frames are fetched and decoded at once. */
const PARALLEL = 4;

/**
 * The decoded frames of a multi-frame image around the one in view. Frames load nearest first,
 * and when the cache is full the frame farthest from the one in view makes room.
 */
export class Stack {
  /** The frame in view, around which frames load. */
  center = 0;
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
    private readonly decode: (bytes: Uint8Array) => Promise<Frame>,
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
    while (this.pending.size < PARALLEL) {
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

  private async fetch(index: number): Promise<void> {
    this.pending.add(index);
    try {
      this.frames.set(index, await this.decode(await this.image.frame(index)));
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
