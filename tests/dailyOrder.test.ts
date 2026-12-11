import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { createGame } from '../src/core/game';
import { migrate } from '../src/core/save';
import { createState, type GameState } from '../src/core/state';
import { streakMul, validDailyState } from '../src/systems/dailyOrder';

const shop = (over: Partial<GameState> = {}): GameState => ({ ...createState(), goal: 5, auto: 10, inv: 1e6, ...over });
const DAY = 20500;

/** Runs the order of the day for `days`, shipping on the days listed in `ship`. Returns the game. */
function run(days: number[], ship: number[]) {
  const g = createGame({ state: shop(), rng: () => 0.3 });
  for (const d of days) {
    g.act(`day:${d}`);
    if (ship.includes(d)) expect(g.act('daily')).toBe(true);
  }
  return g;
}

describe('order of the day', () => {
  it('appears once per day, after the orders goal, not in space', () => {
    expect(createGame({ state: shop({ goal: BAL.dailyFromGoal - 1 }) }).act(`day:${DAY}`)).toBe(false);
    expect(createGame({ state: shop({ ph: 2 }) }).act(`day:${DAY}`)).toBe(false);
    const g = createGame({ state: shop() });
    expect(g.act(`day:${DAY}`)).toBe(true);
    expect(g.act(`day:${DAY}`)).toBe(false);
    expect(g.s.dord?.n).toBeGreaterThanOrEqual(BAL.dailyMinSize);
  });

  it('ships from stock and pays', () => {
    const g = createGame({ state: shop({ inv: 0 }) });
    g.act(`day:${DAY}`);
    expect(g.act('daily')).toBe(false); // not enough stock
    g.s.inv = g.s.dord!.n;
    const zl = g.s.zl, pay = g.s.dord!.pay;
    expect(pay).toBeCloseTo(g.s.dord!.n * g.s.price * BAL.dailyPayMultiplier, 1);
    expect(g.act('daily')).toBe(true);
    expect(g.s.zl).toBeCloseTo(zl + pay);
    expect(g.s.inv).toBe(0);
    expect(g.act('daily')).toBe(false); // once a day
  });

  it('days in a row build a streak that raises pay; a missed day resets it', () => {
    const g = run([DAY, DAY + 1, DAY + 2], [DAY, DAY + 1]);
    expect(g.s.dstreak).toBe(2);
    const base = g.s.dord!.n * g.s.price * BAL.dailyPayMultiplier;
    expect(g.s.dord!.pay).toBeCloseTo(base * streakMul(3), 1);

    const broken = run([DAY, DAY + 1, DAY + 3], [DAY, DAY + 1]);
    expect(broken.s.dstreak).toBe(0);
    expect(broken.s.dbest).toBe(2);

    const lazy = run([DAY, DAY + 1, DAY + 2], [DAY, DAY + 2]); // skipped shipping on day 2
    expect(lazy.s.dstreak).toBe(1);
  });

  it('pay bonus stops growing after a week', () => {
    expect(streakMul(1)).toBe(1);
    expect(streakMul(BAL.dailyStreakMax)).toBeCloseTo(1 + BAL.dailyStreakStep * (BAL.dailyStreakMax - 1));
    expect(streakMul(30)).toBe(streakMul(BAL.dailyStreakMax));
  });

  it.each([false, true])('rescues exactly one missed order, whether the shop opened that day (%s)', opened => {
    const g = run(opened ? [DAY, DAY + 1, DAY + 2] : [DAY, DAY + 2], [DAY]);
    const basePay = g.s.dord!.pay;
    expect(g.s.dstreak).toBe(0);
    expect(migrate(JSON.parse(JSON.stringify(g.s))).dord?.rescueStreak).toBe(1);
    expect(g.act('ad:dailyRescue')).toBe(true);
    expect(g.s.dstreak).toBe(1);
    expect(g.s.dord!.pay).toBeCloseTo(basePay * streakMul(2), 2);
    expect(g.act('daily')).toBe(true);
    expect(g.s.dstreak).toBe(2);
  });

  it('cannot restore two missed orders or claim an expired rescue', () => {
    const missedTwice = run([DAY, DAY + 1, DAY + 3], [DAY]);
    expect(missedTwice.act('ad:dailyRescue')).toBe(false);
    const expired = run([DAY, DAY + 2, DAY + 3], [DAY]);
    expect(expired.act('ad:dailyRescue')).toBe(false);
  });

  it('can restore the streak after shipping today and credits the same bonus', () => {
    const before = run([DAY, DAY + 2], [DAY]);
    expect(before.act('ad:dailyRescue')).toBe(true);
    expect(before.act('daily')).toBe(true);

    const after = run([DAY, DAY + 2], [DAY, DAY + 2]);
    expect(after.act('ad:dailyRescue')).toBe(true);
    expect(after.s.dstreak).toBe(before.s.dstreak);
    expect(after.s.dbest).toBe(before.s.dbest);
    expect(after.s.zl).toBeCloseTo(before.s.zl);
    expect(after.act('ad:dailyRescue')).toBe(false);
  });

  it('waits seven simulated days between rescues even if the calendar advances', () => {
    const g = run([DAY, DAY + 2], [DAY]);
    expect(g.act('ad:dailyRescue')).toBe(true);
    expect(g.act('daily')).toBe(true);
    expect(g.s.adCd.dailyRescue).toBe(BAL.adDailyRescueCooldown);
    g.act(`day:${DAY + 4}`);
    g.tick(BAL.adDailyRescueCooldown - 1);
    expect(g.act('ad:dailyRescue')).toBe(false);
    g.tick(1);
    expect(g.act('ad:dailyRescue')).toBe(true);
  });

  it('turning the date back gives nothing', () => {
    const g = run([DAY], [DAY]);
    expect(g.act(`day:${DAY - 5}`)).toBe(false);
    expect(g.act('daily')).toBe(false);
  });

  it('preserves daily order state and streak across prestige on same-day and next-day turns', () => {
    const g = run([DAY, DAY + 1], [DAY, DAY + 1]);
    expect(g.s.dstreak).toBe(2);
    expect(g.s.dbest).toBe(2);
    Object.assign(g.s, { ph: 2, total: 1e9 });

    expect(g.act('prestige')).toBe(true);
    expect(g.s.today).toBe(DAY + 1);
    expect(g.s.dday).toBe(DAY + 1);
    expect(g.s.dstreak).toBe(2);
    expect(g.s.dbest).toBe(2);
    expect(g.s.dord?.done).toBe(true);

    // Same day after unlocking orders: no duplicate order is issued.
    g.s.goal = BAL.dailyFromGoal;
    g.s.inv = 1e6;
    expect(g.act(`day:${DAY + 1}`)).toBe(false);
    expect(g.act('daily')).toBe(false);

    // Next day: streak continues seamlessly.
    expect(g.act(`day:${DAY + 2}`)).toBe(true);
    expect(g.s.dstreak).toBe(2);
    expect(g.act('daily')).toBe(true);
    expect(g.s.dstreak).toBe(3);
    expect(g.s.dbest).toBe(3);
  });

  it('gates an unshipped carried-over daily order until the new line unlocks orders', () => {
    const g = run([DAY], []);
    const carried = { ...g.s.dord! };
    Object.assign(g.s, { ph: 2, total: 1e9 });

    expect(g.act('prestige')).toBe(true);
    g.s.inv = carried.n * 10;
    expect(g.s.goal).toBeLessThan(BAL.dailyFromGoal);
    expect(g.act('daily')).toBe(false);
    expect(g.act(`day:${DAY}`)).toBe(false);

    g.s.goal = BAL.dailyFromGoal;
    expect(g.act(`day:${DAY}`)).toBe(false);
    expect(g.act('daily')).toBe(true);
    expect(g.s.dord?.done).toBe(true);
    expect(g.s.dstreak).toBe(1);
    expect(migrate(JSON.parse(JSON.stringify(g.s))).dord?.done).toBe(true);
  });

  it('save validation', () => {
    const g = run([DAY], []);
    expect(validDailyState(g.s)).toBe(true);
    expect(validDailyState({ ...g.s, dord: { ...g.s.dord!, pay: -5 } })).toBe(false);
    expect(validDailyState({ ...g.s, dord: { ...g.s.dord!, day: DAY + 9 } })).toBe(false);
    expect(validDailyState({ ...g.s, dord: { ...g.s.dord!, rescueStreak: 1 } })).toBe(false);
    expect(validDailyState({ ...g.s, dstreak: 50, dbest: 2 })).toBe(false);
    expect(() => migrate(JSON.parse(JSON.stringify({ ...g.s, dord: { ...g.s.dord, pay: -5 } })))).toThrow();
    const old = JSON.parse(JSON.stringify(createState())) as Record<string, unknown>;
    delete old.dday; delete old.dord; delete old.dstreak; delete old.dbest;
    expect(migrate(old).dord).toBeNull();
  });
});
