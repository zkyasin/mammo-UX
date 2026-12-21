import { Study } from '../dataset';
import { AimVariant } from '../motion/aim';
import { ContrastVariant } from '../motion/gestures';
import { Outcome, Trial } from '../reading/reading';

/** How the reading view behaves. */
export interface Settings {
  readonly aim: AimVariant;
  readonly magnet: boolean;
  readonly contrast: ContrastVariant;
  readonly focusOnTap: boolean;
}

export const DEFAULTS: Settings = {
  aim: 'loupe',
  magnet: false,
  contrast: 'slide',
  focusOnTap: true,
};

/** A technique a task compares. */
export interface Condition {
  readonly id: string;
  readonly label: string;
  readonly settings: Settings;
}

/** How far off a trial ended, in its task's unit, and what else is worth keeping. */
export interface Score {
  readonly error: number;
  readonly details: Readonly<Record<string, number>>;
}

/** One trial of a session: its study and condition, what to do, and how to score the outcome. */
export interface Step {
  readonly condition: Condition;
  readonly study: Study;
  readonly trial: Trial;
  score(outcome: Outcome): Score;
}

/** A task the lab runs, session after session. */
export interface Task {
  readonly id: string;
  readonly title: string;
  /** What a session holds, before it starts. */
  readonly about: string;
  /** What to do, during a trial. */
  readonly instruction: string;
  /** The unit of the error. */
  readonly unit: string;
  readonly conditions: readonly Condition[];
  /** The trials of a session, condition after condition in the session's order. */
  plan(session: number, study: Study, studies: readonly Study[]): Step[];
}

/** A row of a cyclic Latin square: across sessions, each item comes at each place equally often. */
export function order<T>(items: readonly T[], session: number): T[] {
  return items.map((_, i) => items[(i + session) % items.length]);
}

/** The same items in an order of their own for each seed. */
export function shuffle<T>(items: readonly T[], seed: number): T[] {
  const next = random(seed);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** One trial as recorded: where, with what, how far off and how long. */
export interface Result {
  readonly session: number;
  readonly study: string;
  readonly condition: string;
  readonly trial: number;
  readonly view: string;
  readonly error: number;
  readonly seconds: number;
  readonly details: Readonly<Record<string, number>>;
}

/** Median error and time per condition. */
export function summary(
  conditions: readonly Condition[],
  results: readonly Result[],
): { condition: Condition; error: number; seconds: number; n: number }[] {
  return conditions
    .map((condition) => {
      const own = results.filter((r) => r.condition === condition.id);
      return {
        condition,
        error: median(own.map((r) => r.error)),
        seconds: median(own.map((r) => r.seconds)),
        n: own.length,
      };
    })
    .filter((row) => row.n > 0);
}

/** One row per trial, with the task's details as columns of their own. */
export function toCsv(results: readonly Result[]): string {
  const rows: Record<string, string | number>[] = results.map(({ details, ...rest }) => ({
    ...rest,
    ...details,
  }));
  const columns = Object.keys(rows[0] ?? {});
  return (
    [columns.join(','), ...rows.map((row) => columns.map((c) => row[c]).join(','))].join('\n') +
    '\n'
  );
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** A small seeded random generator (mulberry32): the same seed gives the same sequence. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
