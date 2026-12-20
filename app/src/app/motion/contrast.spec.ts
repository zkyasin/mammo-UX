import { Contrast } from './contrast';

describe('Contrast', () => {
  it('shifts the center and scales the width, keeping the VOI function', () => {
    const contrast = new Contrast();
    contrast.set({ center: 512, width: 512, fn: 'SIGMOID' });
    contrast.adjust(-40, 0.5);
    expect(contrast.value.center).toBe(472);
    expect(contrast.value.width).toBeCloseTo(256, 9);
    expect(contrast.value.fn).toBe('SIGMOID');
  });

  it('never narrows the window below 2', () => {
    const contrast = new Contrast();
    contrast.set({ center: 0, width: 4, fn: 'LINEAR' });
    contrast.adjust(0, 0.01);
    expect(contrast.value.width).toBeCloseTo(2, 9);
  });

  it('glides to a fitted window', () => {
    const contrast = new Contrast();
    contrast.set({ center: 512, width: 512, fn: 'LINEAR' });
    contrast.animateTo({ center: 300, width: 100 });
    for (let i = 0; i < 240 && contrast.moving; i++) contrast.step(1 / 120);
    expect(contrast.value.center).toBe(300);
    expect(contrast.value.width).toBeCloseTo(100, 6);
  });
});
