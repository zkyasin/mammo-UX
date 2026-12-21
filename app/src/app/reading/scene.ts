import { Box } from '../dataset';
import { ImagePoint } from '../motion/aim';
import { Camera, Point } from '../motion/camera';
import { Rail } from '../render/overlay';
import { BLOCK } from './coverage';
import { Area } from './layout';
import { toStored } from './orientation';
import { Pane } from './pane';
import { brightest, windowOf } from './stats';

/**
 * The views of a study as they are on screen, each pane with its camera: conversions between
 * screen and image points, and what is placed over each view.
 */
export class Scene {
  constructor(
    private readonly panes: () => readonly Pane[],
    private readonly cameras: () => readonly Camera[],
  ) {}

  /** The view under a screen point, or -1. */
  at(screen: Point): number {
    return this.cameras().findIndex(({ placement }) => contains(placement.cell, screen));
  }

  /** The image point under a screen point. */
  locate(screen: Point): ImagePoint | undefined {
    const view = this.at(screen);
    if (view < 0) return undefined;
    const t = this.cameras()[view].transform;
    return { view, x: (screen.x - t.tx) / t.sx, y: (screen.y - t.ty) / t.sy };
  }

  toScreen({ view, x, y }: ImagePoint): Point | undefined {
    const t = this.cameras()[view]?.transform;
    return t && { x: x * t.sx + t.tx, y: y * t.sy + t.ty };
  }

  toScreenBox(view: number, box: Box): Box | undefined {
    const corner = this.toScreen({ view, x: box.x, y: box.y });
    const s = this.scale(view);
    return corner && { ...corner, width: box.width * s, height: box.height * s };
  }

  /** Screen pixels per image pixel in a view. */
  scale(view: number): number {
    return this.cameras()[view]?.transform.sx ?? 0;
  }

  /** The part of a view's stored frame on screen, or undefined when the view is hidden. */
  visible(view: number): Box | undefined {
    const pane = this.panes()[view];
    const camera = this.cameras()[view];
    const info = pane?.info;
    if (!camera?.placement.cell.width || !info) return undefined;
    const { cell } = camera.placement;
    const t = camera.transform;
    const corners = [
      { x: (cell.x - t.tx) / t.sx, y: (cell.y - t.ty) / t.sy },
      { x: (cell.x + cell.width - t.tx) / t.sx, y: (cell.y + cell.height - t.ty) / t.sy },
    ].map((p) => toStored(p, pane.view.rotate180, info));
    const [x0, x1] = [corners[0].x, corners[1].x].sort((a, b) => a - b);
    const [y0, y1] = [corners[0].y, corners[1].y].sort((a, b) => a - b);
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }

  /** A view's frame rail, along the edge of its cell away from the chest wall. */
  rail(view: number, findings = false): Rail | undefined {
    const pane = this.panes()[view];
    const cell = this.cameras()[view]?.placement.cell;
    if (!cell?.width || !pane?.stack || !pane.texture) return undefined;
    const outerLeft = pane.view.laterality === 'R';
    return {
      x: outerLeft ? cell.x + 16 : cell.x + cell.width - 16,
      inward: outerLeft ? 1 : -1,
      top: cell.y + 44,
      bottom: cell.y + cell.height - 44,
      frames: pane.stack.length,
      position: pane.slice.value,
      slab: pane.slab,
      loaded: pane.stack.decoded,
      findings: findings ? pane.view.findings.map((f) => f.slice) : [],
    };
  }

  /** The view whose rail is under a screen point, or -1. */
  railAt(point: Point): number {
    return this.panes().findIndex((_, i) => {
      const rail = this.rail(i);
      return (
        rail !== undefined &&
        Math.abs(point.x - rail.x) < 18 &&
        point.y > rail.top - 12 &&
        point.y < rail.bottom + 12
      );
    });
  }

  /** The Duke lesion boxes, on screen. */
  findings(): Box[] {
    return this.panes().flatMap((pane, i) =>
      pane.view.findings.flatMap((box) => this.toScreenBox(i, box) ?? []),
    );
  }

  /** The center of the closest Duke box in a target's view, on screen, and its distance in pixels. */
  nearestFinding(target: ImagePoint): { to: Point; px: number } | undefined {
    const { findings } = this.panes()[target.view].view;
    const [best] = findings
      .map((f) => ({ x: f.x + f.width / 2, y: f.y + f.height / 2 }))
      .map((c) => ({ c, px: Math.hypot(c.x - target.x, c.y - target.y) }))
      .sort((a, b) => a.px - b.px);
    const to = best && this.toScreen({ view: target.view, ...best.c });
    return to && { to, px: best.px };
  }

  /** The brightest spot within `radius` screen pixels of a point, for the magnet. */
  brightest(point: ImagePoint, radius: number): ImagePoint {
    const pane = this.panes()[point.view];
    if (!pane?.pixels || !pane.info) return point;
    const stored = toStored(point, pane.view.rotate180, pane.info);
    const r = radius / this.scale(point.view);
    const { columns, rows } = pane.info;
    const spot = brightest(pane.pixels, columns, rows, stored.x, stored.y, r);
    return { view: point.view, ...toStored(spot, pane.view.rotate180, pane.info) };
  }

  /** A window fitted to the tissue within `radius` screen pixels of a screen point. */
  windowAround(screen: Point, radius: number): { center: number; width: number } | undefined {
    const point = this.locate(screen);
    const pane = point && this.panes()[point.view];
    if (!point || !pane?.pixels || !pane.info) return undefined;
    const { info, pixels } = pane;
    const r = radius / this.scale(point.view);
    const { x, y } = toStored(point, pane.view.rotate180, info);
    const [x0, y0] = [Math.max(0, Math.round(x - r)), Math.max(0, Math.round(y - r))];
    const [x1, y1] = [
      Math.min(info.columns, Math.round(x + r)),
      Math.min(info.rows, Math.round(y + r)),
    ];
    return windowOf(pixels, info.columns, { x: x0, y: y0, width: x1 - x0, height: y1 - y0 });
  }

  /** Screen boxes over the breast not yet seen at full resolution. */
  unseen(): Box[] {
    return this.panes().flatMap((pane, i) => {
      const { coverage, info } = pane;
      if (!coverage || !info || !this.cameras()[i]?.placement.cell.width) return [];
      const boxes: Box[] = [];
      for (let by = 0; by < coverage.rows; by++) {
        for (let bx = 0; bx < coverage.columns; bx++) {
          const k = by * coverage.columns + bx;
          if (!coverage.tissue[k] || coverage.seen[k]) continue;
          const corner = toStored({ x: bx * BLOCK, y: by * BLOCK }, pane.view.rotate180, info);
          const x = pane.view.rotate180 ? corner.x - BLOCK : corner.x;
          const y = pane.view.rotate180 ? corner.y - BLOCK : corner.y;
          const box = this.toScreenBox(i, { x, y, width: BLOCK, height: BLOCK });
          if (box) boxes.push(box);
        }
      }
      return boxes;
    });
  }

  /** "RMLO 34 % · … seen at full resolution · breast fills about 41 % of the screen". */
  coverage({ width, height }: Area): string {
    let tissue = 0;
    const views = this.panes().flatMap((pane, i) => {
      const visible = this.visible(i);
      if (!pane.coverage || !visible) return [];
      tissue += pane.coverage.tissueIn(visible) * (BLOCK * this.scale(i)) ** 2;
      return `${pane.view.view.toUpperCase()} ${Math.round(pane.coverage.fraction * 100)} %`;
    });
    const share = Math.min(100, Math.round((tissue / (width * height)) * 100));
    return `${views.join(' · ')} seen at full resolution · breast fills about ${share} % of the screen`;
  }
}

export function contains({ x, y, width, height }: Box, p: Point): boolean {
  return p.x >= x && p.x < x + width && p.y >= y && p.y < y + height;
}
