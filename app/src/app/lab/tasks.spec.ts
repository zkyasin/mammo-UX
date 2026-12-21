import { CaseView, Finding, Study } from '../dataset';
import { Outcome } from '../reading/reading';
import { AIMING, CONTRAST, DEPTH, references, targets } from './tasks';

const view = (laterality: 'L' | 'R', slices: readonly number[] = []): CaseView =>
  ({
    view: laterality === 'R' ? 'rcc' : 'lcc',
    laterality,
    crop: { x: laterality === 'R' ? 1000 : 0, y: 0, width: 1000, height: 2000 },
    nipple: { x: 1000, y: 1000 },
    findings: slices.map(
      (slice) => ({ x: 0, y: 0, width: 10, height: 10, slice }) as Finding,
    ) as readonly Finding[],
  }) as CaseView;

const study = (id: string, slices: number[][]): Study => ({
  id,
  patient: id,
  views: slices.map((s, i) => view(i % 2 ? 'L' : 'R', s)),
});

const outcome = (more: Partial<Outcome>): Outcome => ({
  start: 0,
  end: 1000,
  window: { center: 0, width: 1, fn: 'LINEAR' },
  frame: 0,
  ...more,
});

describe('tasks', () => {
  it('draws the same targets for the same seed, inside the breast', () => {
    const views = [view('R'), view('L')];
    const a = targets(views, 8, 42);
    expect(targets(views, 8, 42)).toEqual(a);
    for (const t of a) {
      const { crop } = views[t.view];
      expect(t.x).toBeGreaterThanOrEqual(crop.x);
      expect(t.x).toBeLessThanOrEqual(crop.x + crop.width);
      expect(Math.abs(t.y - 1000)).toBeLessThanOrEqual(600);
    }
  });

  it('aims at the same points with each technique and scores in pixels', () => {
    const steps = AIMING.plan(0, study('S', [[], []]), []);
    expect(steps.length).toBe(24);
    const points = (id: string) =>
      steps
        .filter((s) => s.condition.id === id)
        .map((s) => JSON.stringify(s.trial))
        .sort();
    expect(points('loupe')).toEqual(points('direct'));
    const { trial } = steps[0];
    if (trial.task !== 'aim') throw new Error('not an aiming trial');
    const target = { view: trial.view, x: trial.x + 3, y: trial.y + 4 };
    expect(steps[0].score(outcome({ target })).error).toBeCloseTo(5);
  });

  it('draws reference windows within their bounds', () => {
    for (const { shift, scale } of references(4, 50, 3)) {
      expect(Math.abs(shift)).toBeLessThanOrEqual(0.25);
      expect(scale).toBeGreaterThanOrEqual(0.35);
      expect(scale).toBeLessThanOrEqual(1.4);
    }
    const [step] = CONTRAST.plan(0, study('S', [[], []]), []);
    expect(step.score(outcome({ gap: 0.031 })).error).toBeCloseTo(3.1);
  });

  it('finds each lesion once per session, with techniques that swap between sessions', () => {
    const studies = [study('A', [[10], [20, 30]]), study('B', [[40], []])];
    const lesions = (session: number, id: string) =>
      DEPTH.plan(session, studies[0], studies)
        .filter((s) => s.condition.id === id)
        .map((s) => `${s.study.id}${s.trial.view}${s.score(outcome({})).details['lesionFrame']}`)
        .sort();
    const [rail, tap] = [lesions(0, 'rail'), lesions(0, 'tap')];
    expect([...rail, ...tap].sort()).toEqual(['A010', 'A120', 'A130', 'B040']);
    expect(lesions(1, 'tap')).toEqual(rail);
    expect(lesions(1, 'rail')).toEqual(tap);
  });

  it('scores depth in frames from the annotated one', () => {
    const studies = [study('A', [[10]])];
    const [step] = DEPTH.plan(0, studies[0], studies);
    expect(step.score(outcome({ frame: 13 })).error).toBe(3);
  });
});
