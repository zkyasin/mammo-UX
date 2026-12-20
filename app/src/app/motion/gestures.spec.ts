import { Camera } from './camera';
import { ContrastVariant, Gestures } from './gestures';

const setup = (variant: ContrastVariant = 'slide') => {
  const camera = { manipulate: vi.fn(), release: vi.fn(), toggleOnePixel: vi.fn() };
  const contrast = { adjust: vi.fn(), fit: vi.fn() };
  const gestures = new Gestures(() => camera as unknown as Camera, contrast);
  gestures.variant = variant;
  return { camera, contrast, gestures };
};

describe('Gestures', () => {
  it('pans only once a finger leaves the slop, then releases', () => {
    const { camera, gestures } = setup();
    gestures.down(1, { x: 0, y: 0 }, 0);
    gestures.move(1, { x: 5, y: 0 }, 10);
    expect(camera.manipulate).not.toHaveBeenCalled();
    gestures.move(1, { x: 12, y: 0 }, 20);
    expect(camera.manipulate).toHaveBeenLastCalledWith(20, 1, { x: 0, y: 0 }, { x: 12, y: 0 });
    gestures.up(1, { x: 12, y: 0 }, 30);
    expect(camera.release).toHaveBeenCalledWith(30);
  });

  it('zooms around the midpoint of two fingers that spread', () => {
    const { camera, contrast, gestures } = setup();
    gestures.down(1, { x: 100, y: 100 }, 0);
    gestures.down(2, { x: 200, y: 100 }, 5);
    gestures.move(2, { x: 300, y: 100 }, 20);
    expect(camera.manipulate).toHaveBeenLastCalledWith(20, 2, { x: 150, y: 100 }, { x: 50, y: 0 });
    expect(contrast.adjust).not.toHaveBeenCalled();
  });

  it('changes contrast when two fingers slide together', () => {
    const { camera, contrast, gestures } = setup('slide');
    gestures.down(1, { x: 100, y: 100 }, 0);
    gestures.down(2, { x: 200, y: 100 }, 5);
    gestures.move(1, { x: 100, y: 80 }, 20);
    gestures.move(2, { x: 200, y: 80 }, 21);
    expect(contrast.adjust).toHaveBeenLastCalledWith({ x: 0, y: -10 });
    expect(camera.manipulate).not.toHaveBeenCalled();
  });

  it('changes contrast with one finger while the thumb holds the button', () => {
    const { camera, contrast, gestures } = setup('thumb');
    gestures.thumb = true;
    gestures.down(1, { x: 0, y: 0 }, 0);
    gestures.move(1, { x: 20, y: 0 }, 20);
    expect(contrast.adjust).toHaveBeenCalledWith({ x: 20, y: 0 });
    expect(camera.manipulate).not.toHaveBeenCalled();
  });

  it('fits the window under a two-finger tap', () => {
    const { contrast, gestures } = setup('tap');
    gestures.down(1, { x: 100, y: 100 }, 0);
    gestures.down(2, { x: 140, y: 100 }, 10);
    gestures.up(1, { x: 100, y: 100 }, 90);
    gestures.up(2, { x: 140, y: 100 }, 95);
    expect(contrast.fit).toHaveBeenCalledWith({ x: 120, y: 100 });
  });

  it('changes contrast while the right mouse button drags', () => {
    const { camera, contrast, gestures } = setup();
    gestures.down(1, { x: 0, y: 0 }, 0, 2);
    gestures.move(1, { x: 0, y: 3 }, 10);
    expect(contrast.adjust).toHaveBeenCalledWith({ x: 0, y: 3 });
    gestures.up(1, { x: 0, y: 3 }, 20);
    expect(camera.release).not.toHaveBeenCalled();
  });

  it('toggles one pixel per device pixel on a double tap', () => {
    const { camera, gestures } = setup();
    for (const time of [0, 150]) {
      gestures.down(1, { x: 50, y: 60 }, time);
      gestures.up(1, { x: 50, y: 60 }, time + 60);
    }
    expect(camera.toggleOnePixel).toHaveBeenCalledOnce();
    expect(camera.release).not.toHaveBeenCalled();
  });
});
