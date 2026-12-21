import { CaseView } from '../dataset';
import { ImagePoint } from '../motion/aim';
import { Point } from '../motion/camera';
import { Marks } from '../render/overlay';
import { locate } from './clock';
import { Scene } from './scene';

/** The last confirmed target of each view. */
export function latest(targets: readonly ImagePoint[]): Map<number, ImagePoint> {
  return new Map(targets.map((target) => [target.view, target]));
}

/**
 * A target on one view of a breast puts the lesion at the same distance from the nipple on the
 * other view: that arc there, on the chest wall side, and the nipples involved.
 */
export function arcs(
  scene: Scene,
  views: readonly CaseView[],
  targets: Map<number, ImagePoint>,
): Pick<Marks, 'arcs' | 'nipples'> {
  const arcs: Marks['arcs'][number][] = [];
  const nipples: Point[] = [];
  for (const [i, target] of targets) {
    const j = views.findIndex(
      (v) => v.laterality === views[i].laterality && v.position !== views[i].position,
    );
    const center = j >= 0 && scene.toScreen({ view: j, ...views[j].nipple });
    if (!center) continue;
    const radius = Math.hypot(target.x - views[i].nipple.x, target.y - views[i].nipple.y);
    arcs.push({
      center,
      radius: radius * scene.scale(j),
      toward: views[j].laterality === 'R' ? 1 : -1,
    });
    nipples.push(center, scene.toScreen({ view: i, ...views[i].nipple })!);
  }
  return { arcs, nipples };
}

/**
 * Where the lesion of a breast is, once both its CC and its MLO have a target: "Right breast ·
 * 4 o’clock · lower inner quadrant · middle third · 651 px from the nipple".
 */
export function report(
  views: readonly CaseView[],
  targets: Map<number, ImagePoint>,
  side: 'L' | 'R',
): string | undefined {
  const [cc, mlo] = (['CC', 'MLO'] as const).map((position) =>
    views.findIndex((v) => v.laterality === side && v.position === position),
  );
  const [onCc, onMlo] = [targets.get(cc), targets.get(mlo)];
  if (!onCc || !onMlo) return undefined;
  const { nipple, crop } = views[cc];
  const at = locate(
    side,
    { lesion: onCc, nipple, chestWall: side === 'R' ? crop.x + crop.width : crop.x },
    { lesion: onMlo, nipple: views[mlo].nipple },
  );
  return `${side === 'R' ? 'Right' : 'Left'} breast · ${at.clock} o’clock · ${at.quadrant} quadrant · ${at.third} third · ${Math.round(at.distance)} px from the nipple`;
}
