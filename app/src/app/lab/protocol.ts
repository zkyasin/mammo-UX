import { CaseView } from '../dataset';
import { AimVariant } from '../motion/aim';

/** A way of aiming that the aiming task compares. */
export interface Condition {
  readonly id: string;
  readonly label: string;
  readonly aim: AimVariant;
  readonly magnet: boolean;
}

export const CONDITIONS: readonly Condition[] = [
  { id: 'direct', label: 'Direct touch', aim: 'direct', magnet: false },
  { id: 'loupe', label: 'Loupe', aim: 'loupe', magnet: false },
  { id: 'magnet', label: 'Loupe and magnet', aim: 'loupe', magnet: true },
];

/** A row of a cyclic Latin square: across sessions, each condition comes at each place equally often. */
export function order(session: number): Condition[] {
  return CONDITIONS.map((_, i) => CONDITIONS[(i + session) % CONDITIONS.length]);
}

export interface Target {
  readonly view: number;
  readonly x: number;
  readonly y: number;
}

/**
 * `count` targets spread over the views, inside the breast: between 15 and 85 % of the way from
 * the nipple to the chest wall, within 30 % of the breast's height of the nipple's level. Seeded,
 * so every session can be replayed.
 */
export function targets(views: readonly CaseView[], count: number, seed: number): Target[] {
  const random = mulberry32(seed);
  return Array.from({ length: count }, (_, i) => {
    const view = i % views.length;
    const { nipple, crop, laterality } = views[view];
    const wall = laterality === 'R' ? crop.x + crop.width : crop.x;
    const along = 0.15 + 0.7 * random();
    const across = (random() * 2 - 1) * 0.3 * crop.height;
    return { view, x: nipple.x + along * (wall - nipple.x), y: nipple.y + across };
  });
}

/** The same items in an order of their own for each seed. */
export function shuffle<T>(items: readonly T[], seed: number): T[] {
  const random = mulberry32(seed);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** One aiming trial: the target, where it was placed, how far off in image pixels, and how long. */
export interface Result {
  readonly session: number;
  readonly study: string;
  readonly condition: string;
  readonly trial: number;
  readonly view: string;
  readonly targetX: number;
  readonly targetY: number;
  readonly aimedX: number;
  readonly aimedY: number;
  readonly error: number;
  readonly seconds: number;
}

/** Median error and time per condition. */
export function summary(
  results: readonly Result[],
): { condition: Condition; error: number; seconds: number; n: number }[] {
  return CONDITIONS.map((condition) => {
    const own = results.filter((r) => r.condition === condition.id);
    return {
      condition,
      error: median(own.map((r) => r.error)),
      seconds: median(own.map((r) => r.seconds)),
      n: own.length,
    };
  }).filter((row) => row.n > 0);
}

export function toCsv(results: readonly Result[]): string {
  const columns = Object.keys(results[0] ?? {}) as (keyof Result)[];
  return (
    [columns.join(','), ...results.map((r) => columns.map((c) => r[c]).join(','))].join('\n') + '\n'
  );
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** A small seeded random generator: the same seed gives the same sequence. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
