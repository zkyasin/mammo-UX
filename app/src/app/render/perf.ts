/** Frame rate and the 95th percentile of the time spent preparing a frame on the main thread. */
export class Perf {
  private frames: number[] = [];
  private work: number[] = [];

  record(time: number, ms: number): void {
    this.frames = [...this.frames.filter((t) => time - t < 1000), time];
    this.work = [...this.work.slice(-239), ms];
  }

  summary(now: number): { fps: number; p95: number } {
    const sorted = [...this.work].sort((a, b) => a - b);
    return {
      fps: this.frames.filter((t) => now - t < 1000).length,
      p95: sorted[Math.floor(sorted.length * 0.95)] ?? 0,
    };
  }
}
