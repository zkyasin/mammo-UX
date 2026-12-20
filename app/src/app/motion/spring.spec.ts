import { Spring } from './spring';

describe('Spring', () => {
  it('follows exponential momentum when aimed at the projected end point', () => {
    const spring = new Spring(0);
    const [velocity, omega] = [1000, 1 / 0.3];
    spring.animate(velocity / omega, velocity, omega);
    spring.step(0.3, 0.01);
    expect(spring.value).toBeCloseTo((velocity / omega) * (1 - Math.exp(-1)), 6);
  });

  it('gives the same path at 60 and 120 frames per second', () => {
    const [slow, fast] = [new Spring(0), new Spring(0)];
    for (const spring of [slow, fast]) spring.animate(100, -400, 20);
    for (let i = 0; i < 6; i++) slow.step(1 / 60, 1e-6);
    for (let i = 0; i < 12; i++) fast.step(1 / 120, 1e-6);
    expect(fast.value).toBeCloseTo(slow.value, 9);
  });

  it('comes to rest on its target without overshooting', () => {
    const spring = new Spring(0);
    spring.animate(10, 0, 30);
    let max = 0;
    for (let i = 0; i < 120 && spring.moving; i++) {
      spring.step(1 / 60, 0.001);
      max = Math.max(max, spring.value);
    }
    expect(spring.moving).toBe(false);
    expect(spring.value).toBe(10);
    expect(max).toBeLessThanOrEqual(10);
  });
});
