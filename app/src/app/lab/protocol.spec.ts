import { order, Result, shuffle, summary, toCsv } from './protocol';
import { AIMING } from './tasks';

describe('protocol', () => {
  it('puts each item at each place once over as many sessions', () => {
    const items = ['a', 'b', 'c'];
    expect(new Set([0, 1, 2].map((s) => order(items, s)[0])).size).toBe(3);
    expect(new Set(order(items, 5)).size).toBe(3);
  });

  it('shuffles without losing items', () => {
    expect(shuffle([1, 2, 3, 4, 5], 7).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('summarises error and time per condition and writes details as columns', () => {
    const result = (condition: string, error: number, seconds: number): Result => ({
      session: 1,
      study: 'S',
      condition,
      trial: 0,
      view: 'rcc',
      error,
      seconds,
      details: { targetX: 1, targetY: 2 },
    });
    const results = [result('loupe', 2, 3), result('loupe', 4, 5), result('direct', 9, 1)];
    expect(
      summary(AIMING.conditions, results).map((s) => [s.condition.id, s.error, s.seconds]),
    ).toEqual([
      ['direct', 9, 1],
      ['loupe', 3, 4],
    ]);
    const [head, first] = toCsv(results).split('\n');
    expect(head).toBe('session,study,condition,trial,view,error,seconds,targetX,targetY');
    expect(first).toBe('1,S,loupe,0,rcc,2,3,1,2');
  });
});
