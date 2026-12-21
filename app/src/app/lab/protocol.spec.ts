import { CaseView } from '../dataset';
import { CONDITIONS, order, Result, shuffle, summary, targets, toCsv } from './protocol';

const view = (laterality: 'L' | 'R'): CaseView =>
  ({
    laterality,
    crop: { x: laterality === 'R' ? 1000 : 0, y: 0, width: 1000, height: 2000 },
    nipple: { x: laterality === 'R' ? 1000 : 1000, y: 1000 },
  }) as CaseView;

describe('protocol', () => {
  it('puts each condition at each place once over as many sessions', () => {
    const firsts = [0, 1, 2].map((s) => order(s)[0].id);
    expect(new Set(firsts).size).toBe(CONDITIONS.length);
    expect(new Set(order(5).map((c) => c.id)).size).toBe(CONDITIONS.length);
  });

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

  it('shuffles without losing items', () => {
    expect(shuffle([1, 2, 3, 4, 5], 7).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('summarises error and time per condition and writes CSV', () => {
    const result = (condition: string, error: number, seconds: number): Result => ({
      session: 1,
      study: 'S',
      condition,
      trial: 0,
      view: 'rcc',
      targetX: 0,
      targetY: 0,
      aimedX: 0,
      aimedY: 0,
      error,
      seconds,
    });
    const results = [result('loupe', 2, 3), result('loupe', 4, 5), result('direct', 9, 1)];
    expect(summary(results).map((s) => [s.condition.id, s.error, s.seconds])).toEqual([
      ['direct', 9, 1],
      ['loupe', 3, 4],
    ]);
    expect(toCsv(results).split('\n')[0]).toBe(
      'session,study,condition,trial,view,targetX,targetY,aimedX,aimedY,error,seconds',
    );
  });
});
