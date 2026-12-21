import { CaseView } from '../dataset';
import { locate } from './clock';
import { Scene } from './scene';
import { arcs, latest, report } from './triangulation';

const view = (laterality: 'L' | 'R', position: 'CC' | 'MLO'): CaseView =>
  ({
    laterality,
    position,
    crop: { x: 100, y: 0, width: 1000, height: 1000 },
    nipple: { x: 100, y: 500 },
  }) as CaseView;

const views = [view('R', 'CC'), view('R', 'MLO'), view('L', 'CC'), view('L', 'MLO')];
// Image pixels on screen as they are, so arcs keep their image size.
const scene = {
  toScreen: ({ x, y }: { x: number; y: number }) => ({ x, y }),
  scale: () => 1,
} as unknown as Scene;

describe('triangulation', () => {
  it('keeps the last target of each view', () => {
    const targets = latest([
      { view: 0, x: 1, y: 1 },
      { view: 0, x: 2, y: 2 },
      { view: 1, x: 3, y: 3 },
    ]);
    expect([...targets.values()].map((t) => t.x)).toEqual([2, 3]);
  });

  it('draws, on the other view of the breast, the arc at the target’s distance from the nipple', () => {
    const { arcs: drawn } = arcs(scene, views, latest([{ view: 0, x: 400, y: 900 }]));
    expect(drawn).toEqual([{ center: { x: 100, y: 500 }, radius: 500, toward: 1 }]);
  });

  it('reports the location once both views of a breast have a target', () => {
    const onCc = { view: 0, x: 600, y: 500 };
    const onMlo = { view: 1, x: 400, y: 300 };
    expect(report(views, latest([onCc]), 'R')).toBeUndefined();
    const at = locate(
      'R',
      { lesion: onCc, nipple: views[0].nipple, chestWall: 1100 },
      { lesion: onMlo, nipple: views[1].nipple },
    );
    expect(report(views, latest([onCc, onMlo]), 'R')).toBe(
      `Right breast · ${at.clock} o’clock · ${at.quadrant} quadrant · ${at.third} third · 500 px from the nipple`,
    );
  });
});
