import { Box } from '../dataset';
import { Point } from '../motion/camera';

/** What to draw over the images, in CSS pixels. Ages are in milliseconds. */
export interface Marks {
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

    if (marks.crosshair) crosshair(c, marks.crosshair);
  }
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
