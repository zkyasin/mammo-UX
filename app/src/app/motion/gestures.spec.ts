import { Camera } from './camera';
import { ContrastVariant, Gestures } from './gestures';

const setup = (variant: ContrastVariant = 'slide', proposal = false, rail = false) => {
  const camera = { manipulate: vi.fn(), release: vi.fn(), toggleOnePixel: vi.fn() };
  const on = {
    hit: () => camera as unknown as Camera,
    adjustContrast: vi.fn(),
    fitContrast: vi.fn(),
    aim: vi.fn(() => true),
    moveAim: vi.fn(),
    twistAim: vi.fn(),
    releaseAim: vi.fn(),
    cancelAim: vi.fn(),
    onProposal: vi.fn(() => proposal),
    confirm: vi.fn(),
    grabRail: vi.fn(() => rail),
    scrub: vi.fn(),
    releaseScrub: vi.fn(),
    slab: vi.fn(),
    tap: vi.fn(),
    changed: vi.fn(),
  };
  const gestures = new Gestures(on);
  gestures.variant = variant;
  return { camera, contrast: { adjust: on.adjustContrast, fit: on.fitContrast }, on, gestures };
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

  it('aims after a long press, follows the finger and proposes on lift', () => {
    vi.useFakeTimers();
    const { camera, on, gestures } = setup();
    gestures.down(1, { x: 10, y: 10 }, 0);
    vi.advanceTimersByTime(350);
    expect(on.aim).toHaveBeenCalledWith({ x: 10, y: 10 }, false);
    gestures.move(1, { x: 30, y: 10 }, 400);
    expect(on.moveAim).toHaveBeenLastCalledWith({ x: 30, y: 10 });
    gestures.up(1, { x: 30, y: 10 }, 500);
    expect(on.releaseAim).toHaveBeenCalledWith(500);
    expect(camera.manipulate).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('magnifies the loupe when a second finger turns clockwise around the first', () => {
    vi.useFakeTimers();
    const { on, gestures } = setup();
    gestures.down(1, { x: 0, y: 0 }, 0);
    vi.advanceTimersByTime(350);
    gestures.down(2, { x: 100, y: 0 }, 400);
    gestures.move(2, { x: 0, y: 100 }, 450);
    expect(on.twistAim).toHaveBeenCalledWith(Math.PI / 2);
    vi.useRealTimers();
  });

  it('lets a pen aim while a finger pans', () => {
    const { camera, on, gestures } = setup();
    gestures.down(1, { x: 0, y: 0 }, 0);
    gestures.down(9, { x: 50, y: 50 }, 5, 0, true);
    gestures.move(1, { x: 20, y: 0 }, 10);
    gestures.move(9, { x: 55, y: 50 }, 12);
    gestures.up(9, { x: 55, y: 50 }, 20);
    expect(camera.manipulate).toHaveBeenCalled();
    expect(on.moveAim).toHaveBeenCalledWith({ x: 55, y: 50 });
    expect(on.releaseAim).toHaveBeenCalledWith(20);
  });

  it('confirms a proposed target with a slide that starts on it', () => {
    const { camera, on, gestures } = setup('slide', true);
    gestures.down(1, { x: 0, y: 0 }, 0);
    gestures.move(1, { x: 20, y: 0 }, 10);
    expect(on.confirm).not.toHaveBeenCalled();
    gestures.move(1, { x: 45, y: 0 }, 20);
    expect(on.confirm).toHaveBeenCalledWith(20);
    expect(camera.manipulate).not.toHaveBeenCalled();
  });

  it('scrolls the frames from the rail, and sets the slab with a second finger', () => {
    const { camera, on, gestures } = setup('slide', false, true);
    gestures.down(1, { x: 10, y: 100 }, 0);
    expect(on.scrub).toHaveBeenLastCalledWith({ x: 10, y: 100 }, 0);
    gestures.move(1, { x: 10, y: 140 }, 20);
    expect(on.scrub).toHaveBeenLastCalledWith({ x: 10, y: 140 }, 20);
    gestures.down(2, { x: 10, y: 200 }, 30);
    gestures.move(2, { x: 10, y: 260 }, 40);
    expect(on.slab).toHaveBeenLastCalledWith(120);
    expect(camera.manipulate).not.toHaveBeenCalled();
  });

  it('reports a single tap once no second tap follows', () => {
    vi.useFakeTimers();
    const { camera, on, gestures } = setup();
    gestures.down(1, { x: 50, y: 60 }, 0);
    gestures.up(1, { x: 50, y: 60 }, 60);
    expect(on.tap).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(on.tap).toHaveBeenCalledWith({ x: 50, y: 60 });
    expect(camera.toggleOnePixel).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('toggles one pixel per device pixel on a double tap', () => {
    const { camera, on, gestures } = setup();
    for (const time of [0, 150]) {
      gestures.down(1, { x: 50, y: 60 }, time);
      gestures.up(1, { x: 50, y: 60 }, time + 60);
    }
    expect(camera.toggleOnePixel).toHaveBeenCalledOnce();
    expect(camera.release).not.toHaveBeenCalled();
    expect(on.tap).not.toHaveBeenCalled();
  });
});
