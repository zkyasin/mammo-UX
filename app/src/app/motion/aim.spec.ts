import { Aim, ImagePoint, Views } from './aim';

const views: Views = {
  locate: ({ x, y }) => (x < 100 ? { view: 0, x: x * 2, y: y * 2 } : undefined),
  snap: (point) => ({ ...point, x: 42 }),
};

describe('Aim', () => {
  it('proposes the point under the finger on lift, then confirms it', () => {
    const aim = new Aim(views);
    aim.start({ x: 10, y: 20 }, false);
    aim.move({ x: 15, y: 20 });
    aim.release(100);
    expect(aim.proposal).toEqual({ view: 0, x: 30, y: 40, time: 100 });
    aim.confirm(200);
    expect(aim.targets).toEqual([{ view: 0, x: 30, y: 40, time: 200 }]);
    expect(aim.proposal).toBeUndefined();
  });

  it('proposes nothing when the finger left its view', () => {
    const aim = new Aim(views);
    aim.start({ x: 10, y: 20 }, false);
    aim.move({ x: 150, y: 20 });
    aim.release(100);
    expect(aim.proposal).toBeUndefined();
  });

  it('lets the magnet pull the point', () => {
    const aim = new Aim(views);
    aim.magnet = true;
    aim.start({ x: 10, y: 20 }, false);
    expect(aim.point()).toEqual<ImagePoint>({ view: 0, x: 42, y: 40 });
  });

  it('shows the loupe for a finger, not for a pen or the direct variant', () => {
    const aim = new Aim(views);
    aim.start({ x: 10, y: 20 }, true);
    expect(aim.loupe).toBe(false);
    aim.start({ x: 10, y: 20 }, false);
    expect(aim.loupe).toBe(true);
    aim.variant = 'direct';
    expect(aim.loupe).toBe(false);
  });

  it('keeps the magnification between 1.5 and 8', () => {
    const aim = new Aim(views);
    aim.twist(10);
    expect(aim.magnification).toBe(8);
    aim.twist(-10);
    expect(aim.magnification).toBe(1.5);
  });
});
