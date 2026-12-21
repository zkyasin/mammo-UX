import { Camera, Placement } from './camera';

// A 400 x 800 cell holding a right breast of 1000 x 2000 image pixels, fitted at 0.4.
const placement: Placement = {
  cell: { x: 0, y: 0, width: 400, height: 800 },
  crop: { x: 996, y: 0, width: 1000, height: 2000 },
  chestWall: 'right',
  fit: { sx: 0.4, sy: 0.4, tx: -398.4, ty: 0 },
  onePixel: 0.5,
};

const settle = (camera: Camera) => {
  for (let i = 0; i < 600 && camera.moving; i++) camera.step(1 / 120);
};

describe('Camera', () => {
  it('keeps the chest wall pinned while the image is narrower than its cell', () => {
    const camera = new Camera(placement);
    camera.manipulate(0, 1, { x: 200, y: 400 }, { x: -50, y: 0 });
    camera.release(16);
    settle(camera);
    expect(camera.transform.tx).toBeCloseTo(placement.fit.tx, 6);
    expect(camera.transform.sx).toBeCloseTo(placement.fit.sx, 6);
  });

  it('resists a pan past the edge and springs back on release', () => {
    const camera = new Camera(placement);
    camera.jump(4, { x: 400, y: 0 }, { x: 0, y: 0 });
    const start = camera.transform.tx;
    for (let t = 0; t < 100; t += 10) camera.manipulate(t, 1, { x: 0, y: 0 }, { x: -10, y: 0 });
    expect(start - camera.transform.tx).toBeLessThan(50);
    camera.release(16);
    settle(camera);
    expect(camera.transform.tx).toBeCloseTo(start, 6);
  });

  it('lands on one image pixel per device pixel when a pinch ends near it', () => {
    const camera = new Camera(placement);
    camera.manipulate(0, 1.15, { x: 300, y: 400 }, { x: 0, y: 0 });
    camera.manipulate(500, 1.0, { x: 300, y: 400 }, { x: 0, y: 0 });
    camera.release(600);
    settle(camera);
    expect(camera.transform.sx).toBeCloseTo(0.5, 6);
  });

  it('carries the momentum of a fling', () => {
    const camera = new Camera(placement);
    camera.jump(4, { x: 200, y: 400 }, { x: 0, y: 0 });
    const start = camera.transform.ty;
    for (let t = 0; t <= 80; t += 8) camera.manipulate(t, 1, { x: 200, y: 400 }, { x: 0, y: -8 });
    camera.release(88);
    settle(camera);
    // 1 px/ms for 0.3 s of momentum, on top of the 88 px dragged.
    expect(start - camera.transform.ty).toBeCloseTo(88 + 300, -1);
  });

  it('toggles between the fitted view and one pixel per device pixel', () => {
    const camera = new Camera(placement);
    camera.toggleOnePixel({ x: 300, y: 300 });
    settle(camera);
    expect(camera.magnified).toBe(true);
    expect(camera.transform.sx).toBeCloseTo(0.5, 6);
    camera.toggleOnePixel({ x: 300, y: 300 });
    settle(camera);
    expect(camera.transform.sx).toBeCloseTo(0.4, 6);
  });

  it('zooms to one pixel per device pixel even when the fitted view comes close to it', () => {
    const camera = new Camera({ ...placement, fit: { ...placement.fit, sx: 0.45, sy: 0.45 } });
    expect(camera.magnified).toBe(false);
    camera.toggleOnePixel({ x: 300, y: 300 });
    settle(camera);
    expect(camera.transform.sx).toBeCloseTo(0.5, 6);
  });
});
