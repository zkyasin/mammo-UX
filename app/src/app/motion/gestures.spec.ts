import { Camera } from './camera';
import { Gestures } from './gestures';

const camera = () =>
  ({ manipulate: vi.fn(), release: vi.fn(), toggleOnePixel: vi.fn() }) as unknown as Camera & {
    manipulate: ReturnType<typeof vi.fn>;
    release: ReturnType<typeof vi.fn>;
    toggleOnePixel: ReturnType<typeof vi.fn>;
  };

describe('Gestures', () => {
  it('pans only once a finger leaves the slop, then releases', () => {
    const target = camera();
    const gestures = new Gestures(() => target);
    gestures.down(1, { x: 0, y: 0 }, 0);
    gestures.move(1, { x: 5, y: 0 }, 10);
    expect(target.manipulate).not.toHaveBeenCalled();
    gestures.move(1, { x: 12, y: 0 }, 20);
    expect(target.manipulate).toHaveBeenLastCalledWith(20, 1, { x: 0, y: 0 }, { x: 12, y: 0 });
    gestures.up(1, { x: 12, y: 0 }, 30);
    expect(target.release).toHaveBeenCalledWith(30);
  });

  it('zooms around the midpoint of two fingers', () => {
    const target = camera();
    const gestures = new Gestures(() => target);
    gestures.down(1, { x: 100, y: 100 }, 0);
    gestures.down(2, { x: 200, y: 100 }, 5);
    gestures.move(2, { x: 300, y: 100 }, 20);
    expect(target.manipulate).toHaveBeenLastCalledWith(20, 2, { x: 150, y: 100 }, { x: 50, y: 0 });
  });

  it('toggles one pixel per device pixel on a double tap', () => {
    const target = camera();
    const gestures = new Gestures(() => target);
    for (const time of [0, 150]) {
      gestures.down(1, { x: 50, y: 60 }, time);
      gestures.up(1, { x: 50, y: 60 }, time + 60);
    }
    expect(target.toggleOnePixel).toHaveBeenCalledOnce();
    expect(target.release).not.toHaveBeenCalled();
  });
});
