import { Box } from '../dataset';
import { Point } from '../motion/camera';

/** A view's slice rail: a vertical track from `top` to `bottom` at `x`. */
export interface Rail {
  readonly x: number;
  /** The side its label goes, toward the image: 1 for right, -1 for left. */
  readonly inward: 1 | -1;
  readonly top: number;
  readonly bottom: number;
  readonly frames: number;
  /** The frame in view, possibly between two while it glides. */
  readonly position: number;
  readonly slab: number;
  /** Frames already decoded. */
  readonly loaded: readonly number[];
  /** Central slices of the Duke lesions, when findings show. */
  readonly findings: readonly number[];
}

/** What to draw over the images, in CSS pixels. Ages are in milliseconds. */
export interface Marks {
  readonly rails: readonly Rail[];
  /** Half circles around a nipple, on the chest wall side (1 when it is on the right). */
  readonly arcs: readonly {
    readonly center: Point;
    readonly radius: number;
    readonly toward: 1 | -1;
  }[];
  readonly nipples: readonly Point[];
  /** A point to aim at, in a trial. */
  readonly goal?: Point;
  /** Breast not yet seen at full resolution, when coverage shows. */
  readonly unseen?: readonly Box[];
  /** Dashed guides, such as the line a lesion must lie on. */
  readonly lines?: readonly { readonly from: Point; readonly to: Point }[];
  /** A short note where the reader tapped. */
  readonly note?: { readonly point: Point; readonly text: string };
  readonly findings: readonly Box[];
  readonly loupe?: {
    readonly x: number;
    readonly y: number;
    readonly r: number;
    readonly magnification: number;
  };
  readonly crosshair?: Point;
  readonly proposal?: { readonly point: Point; readonly age: number };
  readonly targets: readonly {
    readonly point: Point;
    readonly age: number;
    readonly error?: { to: Point; px: number };
  }[];
}

const INK = '#e7e9ec';
const ACCENT = '#ff5a1f';
const TRUTH = '#5ac8fa';
const MUTED = '#8a9099';
const SHADOW = 'rgba(0, 0, 0, 0.7)';

/**
 * Crosshairs, targets, the loupe's rim and annotations, drawn on a 2D canvas above the image in the
 * same frame as the image. Nothing here touches diagnostic pixels: marks are thin, outlined for
 * contrast, and leave the aimed pixel itself uncovered.
 */
export class Overlay {
  private readonly context: CanvasRenderingContext2D;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.context = canvas.getContext('2d')!;
  }

  draw(marks: Marks, width: number, height: number, dpr: number): void {
    const [w, h] = [Math.round(width * dpr), Math.round(height * dpr)];
    if (this.canvas.width !== w || this.canvas.height !== h)
      [this.canvas.width, this.canvas.height] = [w, h];
    const c = this.context;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, width, height);
    c.font = '600 12px "Geist Variable", system-ui, sans-serif';

    // Cividis yellow: readable by every kind of colour vision, and never used for the image.
    c.fillStyle = 'rgba(253, 231, 55, 0.28)';
    for (const { x, y, width, height } of marks.unseen ?? []) c.fillRect(x, y, width, height);

    c.setLineDash([4, 4]);
    for (const box of marks.findings)
      stroke(c, () => c.rect(box.x, box.y, box.width, box.height), TRUTH);
    c.setLineDash([]);

    for (const { point, age, error } of marks.targets) {
      const r = ring(age, 10);
      if (error) {
        c.setLineDash([3, 3]);
        stroke(c, () => (c.moveTo(point.x, point.y), c.lineTo(error.to.x, error.to.y)), TRUTH);
        c.setLineDash([]);
        label(c, `${error.px.toFixed(0)} px`, point.x + r + 6, point.y + 4);
      }
      stroke(c, () => c.arc(point.x, point.y, r, 0, 2 * Math.PI), ACCENT, 2);
    }

    if (marks.proposal) {
      const { point, age } = marks.proposal;
      const r = ring(age, 12);
      c.setLineDash([5, 4]);
      stroke(c, () => c.arc(point.x, point.y, r, 0, 2 * Math.PI), ACCENT, 2);
      c.setLineDash([]);
      label(c, 'Slide to confirm', point.x - 46, point.y + r + 18);
    }

    if (marks.loupe) {
      const { x, y, r, magnification } = marks.loupe;
      c.save();
      c.shadowColor = SHADOW;
      c.shadowBlur = 24;
      stroke(c, () => c.arc(x, y, r, 0, 2 * Math.PI), INK, 2);
      c.restore();
      label(c, `×${magnification.toFixed(1)}`, x - 12, y + r + 18);
    }

    c.setLineDash([6, 5]);
    for (const { center, radius, toward } of marks.arcs) {
      const start = toward > 0 ? -Math.PI / 2 : Math.PI / 2;
      stroke(c, () => c.arc(center.x, center.y, radius, start, start + Math.PI), INK);
    }
    for (const { from, to } of marks.lines ?? []) {
      stroke(c, () => (c.moveTo(from.x, from.y), c.lineTo(to.x, to.y)), INK);
    }
    c.setLineDash([]);
    for (const { x, y } of marks.nipples) stroke(c, () => c.arc(x, y, 4, 0, 2 * Math.PI), MUTED, 2);

    for (const r of marks.rails) rail(c, r);
    if (marks.note) label(c, marks.note.text, marks.note.point.x + 14, marks.note.point.y - 14);
    if (marks.goal) {
      const { x, y } = marks.goal;
      stroke(c, () => c.arc(x, y, 7, 0, 2 * Math.PI), TRUTH, 2);
      stroke(c, () => c.arc(x, y, 1, 0, 2 * Math.PI), TRUTH, 2);
    }
    if (marks.crosshair) crosshair(c, marks.crosshair);
  }
}

/** The track, a tick per decoded frame, the lesions' slices, and a cursor on the frame in view. */
function rail(c: CanvasRenderingContext2D, r: Rail): void {
  const y = (frame: number) => r.top + ((r.bottom - r.top) * frame) / Math.max(1, r.frames - 1);
  stroke(c, () => (c.moveTo(r.x, r.top), c.lineTo(r.x, r.bottom)), MUTED);
  c.fillStyle = INK;
  for (const frame of r.loaded) c.fillRect(r.x - 1, y(frame) - 0.5, 2, 1);
  for (const frame of r.findings) {
    stroke(c, () => (c.moveTo(r.x - 7, y(frame)), c.lineTo(r.x - 2, y(frame))), TRUTH, 2);
  }
  const at = y(r.position);
  const half = ((r.bottom - r.top) * (r.slab - 1)) / 2 / Math.max(1, r.frames - 1);
  stroke(c, () => (c.moveTo(r.x, at - half - 5), c.lineTo(r.x, at + half + 5)), ACCENT, 4);
  const text = `${Math.round(r.position) + 1}/${r.frames}${r.slab > 1 ? ` · slab ${r.slab}` : ''}`;
  label(c, text, r.inward > 0 ? r.x + 10 : r.x - 10 - c.measureText(text).width, at + 4);
}

/** A ring that tightens to `radius` within a quarter second of being placed. */
function ring(age: number, radius: number): number {
  return radius + 18 * Math.exp(-age / 80);
}

/** Four ticks around a point, with a gap so the aimed pixel stays visible. */
function crosshair(c: CanvasRenderingContext2D, { x, y }: Point): void {
  stroke(
    c,
    () => {
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        c.moveTo(x + dx * 5, y + dy * 5);
        c.lineTo(x + dx * 16, y + dy * 16);
      }
    },
    INK,
  );
}

/** Stroke a path with a dark outline under it, so it reads on bright and dark tissue alike. */
function stroke(c: CanvasRenderingContext2D, path: () => void, color: string, width = 1): void {
  for (const [style, lineWidth] of [
    [SHADOW, width + 2],
    [color, width],
  ] as const) {
    c.beginPath();
    path();
    c.strokeStyle = style;
    c.lineWidth = lineWidth;
    c.stroke();
  }
}

function label(c: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  c.lineWidth = 3;
  c.strokeStyle = SHADOW;
  c.strokeText(text, x, y);
  c.fillStyle = INK;
  c.fillText(text, x, y);
}
