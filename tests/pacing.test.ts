import { describe, expect, it } from 'vitest';
import { createState } from '../src/core/state';
import { GOALS } from '../src/content/goals';
import { deadZones, goalIndexAt, incomeWindows, LIFTOFF, purchaseCounters, purchaseGaps, spaceDecisionCounters, spaceGoalStats } from './pacing';

describe('pacing report helpers', () => {
  it('finds the gaps between purchases up to the cut-off, including the stretch before the first and after the last', () => {
    const goal = goalIndexAt([1, 5]);
    expect(purchaseGaps([2, 2.5, 7, 20], 10, goal)).toEqual([
      { from: 0, to: 2, len: 2, goal: 0 },
      { from: 2, to: 2.5, len: 0.5, goal: 1 },
      { from: 2.5, to: 7, len: 4.5, goal: 1 },
      { from: 7, to: 10, len: 3, goal: 2 },
    ]);
  });

  it('flags only gaps longer than the threshold as dead zones', () => {
    const gaps = purchaseGaps([2, 2.5, 7], 10, () => 0);
    expect(deadZones(gaps, 3).map(g => g.from)).toEqual([2.5]);
  });

  it('tells which goal is in progress at a minute', () => {
    const at = goalIndexAt([0.5, 2]);
    expect([0, 0.5, 1, 2, 9].map(at)).toEqual([0, 1, 1, 2, 2]);
  });

  it('averages money per second over fixed windows', () => {
    const samples: [number, number][] = Array.from({ length: 41 }, (_, i) => [i, i * 60]);
    // 1 money per second throughout, in two complete 20-minute windows.
    expect(incomeWindows(samples, 20).map(v => Math.round(v * 100) / 100)).toEqual([1, 1]);
  });

  it('counts a bought printer or node as a purchase, but not a spool', () => {
    const s = createState();
    const before = purchaseCounters(s);
    s.fil += 1000; s.zl -= 60;
    expect(purchaseCounters(s)).toEqual(before);
    s.auto++;
    expect(purchaseCounters(s).some((n, i) => n > before[i])).toBe(true);
  });

  it('starts the gaps at a given minute when asked', () => {
    expect(purchaseGaps([1, 6], 10, () => 0, 5)).toEqual([{ from: 5, to: 6, len: 1, goal: 0 }, { from: 6, to: 10, len: 4, goal: 0 }]);
  });

  it('counts drones and factories as own choices only until Self-replication builds them', () => {
    const s = createState();
    s.ph = 2;
    const before = spaceDecisionCounters(s);
    s.drones++;
    expect(spaceDecisionCounters(s).some((n, i) => n > before[i])).toBe(true);
    s.done.push('autobud');
    const auto = spaceDecisionCounters(s);
    s.drones++; s.fabs++;
    expect(spaceDecisionCounters(s)).toEqual(auto);
    s.svDone++;
    expect(spaceDecisionCounters(s).some((n, i) => n > auto[i])).toBe(true);
  });

  it('reports each space goal with its own dead time, cut at the goal boundaries', () => {
    // Liftoff at 10, then one goal per 10 minutes; purchases every minute in the first space goal, none in the last.
    const goalMinutes = GOALS.map((_, k) => (k <= LIFTOFF ? 10 : 10 + 10 * (k - LIFTOFF)));
    const purchases = Array.from({ length: 10 }, (_, i) => 10.5 + i);
    const run = { seed: 1, ended: true, minutes: goalMinutes[GOALS.length - 1], goalMinutes, purchases, decisions: [], income: [] };
    const stats = spaceGoalStats(run);
    expect(stats.map(x => x.goal)).toEqual(GOALS.map((_, k) => k).filter(k => k > LIFTOFF));
    expect(stats[0]).toMatchObject({ length: 10, purchases: 10, deadShare: 0, choiceDeadShare: 1 });
    expect(stats[stats.length - 1]).toMatchObject({ purchases: 0, deadShare: 1, longest: 10 });
  });
});
