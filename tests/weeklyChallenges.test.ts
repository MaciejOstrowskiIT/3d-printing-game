import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { createGame } from '../src/core/game';
import { migrate, serialize } from '../src/core/save';
import { createState, type GameState } from '../src/core/state';
import { validWeeklyState, WEEKLY_COUNT, weekOf, weeklyAllDoneBonus } from '../src/systems/weeklyChallenges';

const DAY = 20500;
const shop = (over: Partial<GameState> = {}): GameState => ({
  ...createState(),
  goal: BAL.dailyFromGoal,
  auto: 10,
  fil: 1e6,
  inv: 1e5,
  ...over,
});

describe('weekly challenges', () => {
  it('rolls 3 challenges on the verified clock and rolls over at the week boundary', () => {
    const g = createGame({ state: shop(), rng: () => 0.25 });
    expect(g.s.wchal).toHaveLength(0);

    g.act(`day:${DAY}`);
    expect(g.s.wchal).toHaveLength(WEEKLY_COUNT);
    const firstWeek = weekOf(DAY);
    expect(g.s.wweek).toBe(firstWeek);

    // Same week or rewind does not reroll
    g.act(`day:${DAY + 1}`);
    expect(g.s.wweek).toBe(firstWeek);
    g.act(`day:${DAY - 7}`);
    expect(g.s.wweek).toBe(firstWeek);

    // Next week rolls over
    g.act(`day:${DAY + 7}`);
    expect(g.s.wweek).toBe(firstWeek + 1);
    expect(g.s.wchal).toHaveLength(WEEKLY_COUNT);
    expect(g.s.wbonus).toBe(false);
  });

  it('tracks progress online and offline, and pays each reward and all-3 bonus once', () => {
    const g = createGame({ state: shop(), rng: () => 0 });
    g.act(`day:${DAY}`);
    expect(g.s.wchal).toHaveLength(WEEKLY_COUNT);

    // Force small targets so catchUp completes all 3
    for (const c of g.s.wchal) {
      c.target = 1;
      c.reward = 100;
    }
    const beforeZl = g.s.zl;
    const expectedBonus = weeklyAllDoneBonus(g.s);
    g.catchUp(10);

    // Complete any remaining metric manually (e.g. ordDone or manual)
    g.s.ordDone += 5;
    g.s.manualWork += 5;
    g.tick(1);

    expect(g.s.wchal.every(c => c.claimed)).toBe(true);
    expect(g.s.wbonus).toBe(true);
    expect(g.s.zl).toBeGreaterThanOrEqual(beforeZl + 300 + expectedBonus);

    // Next tick does not pay again
    const afterPaid = g.s.zl;
    g.s.ordDone += 1;
    g.tick(1);
    expect(g.s.zl - afterPaid).toBeLessThan(100);
  });

  it('save/load round trip preserves weekly state and rejects tampered state', () => {
    const g = createGame({ state: shop() });
    g.act(`day:${DAY}`);
    const loaded = migrate(JSON.parse(serialize(g.s)));
    expect(loaded.wweek).toBe(g.s.wweek);
    expect(loaded.wchal).toEqual(g.s.wchal);

    expect(validWeeklyState({ ...g.s, wweek: -1 })).toBe(false);
    expect(validWeeklyState({ ...g.s, wchal: [{ id: 'nope', target: 10, progress: 0, reward: 10, claimed: false }] })).toBe(false);
    expect(validWeeklyState({ ...g.s, wchal: [{ id: 'wPrint', target: 10, progress: 20, reward: 10, claimed: false }] })).toBe(false);
  });
});
