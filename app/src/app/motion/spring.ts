/**
 * A critically damped spring: it reaches its target as fast as possible without overshooting.
 * Started with the release velocity of a gesture v toward x + v / omega, it follows the
 * exponential slow-down of momentum scrolling exactly; toward a nearer target (an edge, a zoom
 * stop) it lands there smoothly.
 */
export class Spring {
  target: number;
  private velocity = 0;
  private omega = 1;

  constructor(public value: number) {
    this.target = value;
  }

  get moving(): boolean {
    return this.velocity !== 0 || this.value !== this.target;
  }

  /** Follow a finger: jump to the value and drop any motion. */
  set(value: number): void {
    this.value = this.target = value;
    this.velocity = 0;
  }

  /** Move toward `target`, starting at `velocity` per second, settling in about 5 / omega s. */
  animate(target: number, velocity: number, omega: number): void {
    this.target = target;
    this.velocity = velocity;
    this.omega = omega;
  }

  /** Advance by `dt` seconds, with the closed-form solution so any frame rate gives the same path. */
  step(dt: number, precision: number): void {
    const a = this.value - this.target;
    const b = this.velocity + this.omega * a;
    const decay = Math.exp(-this.omega * dt);
    this.value = this.target + (a + b * dt) * decay;
    this.velocity = (b - this.omega * (a + b * dt)) * decay;
    if (Math.abs(this.value - this.target) < precision && Math.abs(this.velocity) < precision) {
      this.set(this.target);
    }
  }
}
