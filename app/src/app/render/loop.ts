/**
 * The single drawing loop: one frame per display refresh while something moves, none otherwise.
 * `frame` gets the seconds since the previous frame and returns whether to keep going.
 */
export class Loop {
  private request = 0;
  private last = 0;

  constructor(private readonly frame: (dt: number) => boolean) {}

  invalidate(): void {
    this.request ||= requestAnimationFrame((time) => this.run(time));
  }

  stop(): void {
    cancelAnimationFrame(this.request);
    this.request = 0;
  }

  private run(time: number): void {
    this.request = 0;
    // After a pause, or a hidden tab, step as if one frame had passed.
    const dt = this.last ? Math.min((time - this.last) / 1000, 1 / 20) : 1 / 120;
    const again = this.frame(dt);
    this.last = again ? time : 0;
    if (again) this.invalidate();
  }
}
