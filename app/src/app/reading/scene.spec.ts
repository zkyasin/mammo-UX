import { CaseView } from '../dataset';
import { Camera } from '../motion/camera';
import { Pane } from './pane';
import { Scene } from './scene';

const view = { findings: [{ x: 100, y: 100, width: 40, height: 20 }] } as unknown as CaseView;

// Two views side by side, each 500 px square, at half scale.
const cameras = [0, 500].map(
  (x) =>
    new Camera({
      cell: { x, y: 0, width: 500, height: 500 },
      crop: { x: 0, y: 0, width: 1000, height: 1000 },
      chestWall: 'left',
      fit: { sx: 0.5, sy: 0.5, tx: x, ty: 0 },
      onePixel: 1,
    }),
);
const scene = new Scene(
  () => [new Pane(view), new Pane(view)],
  () => cameras,
);

describe('Scene', () => {
  it('finds the view under a screen point', () => {
    expect(scene.at({ x: 100, y: 100 })).toBe(0);
    expect(scene.at({ x: 700, y: 100 })).toBe(1);
    expect(scene.at({ x: 700, y: 600 })).toBe(-1);
  });

  it('converts between screen and image points', () => {
    const point = scene.locate({ x: 750, y: 250 });
    expect(point).toEqual({ view: 1, x: 500, y: 500 });
    expect(scene.toScreen(point!)).toEqual({ x: 750, y: 250 });
  });

  it('places the Duke boxes on screen', () => {
    expect(scene.findings()).toEqual([
      { x: 50, y: 50, width: 20, height: 10 },
      { x: 550, y: 50, width: 20, height: 10 },
    ]);
  });

  it('has no rail until a view’s frames are open', () => {
    expect(scene.rail(0)).toBeUndefined();
    expect(scene.railAt({ x: 16, y: 250 })).toBe(-1);
  });
});
