import { describe, expect, it } from 'vitest';
import { contentUnlocked, SimPace, stallLimitMinutes } from '../e2e-nightly/progress';
import { GOALS } from '../src/content/goals';
import baseline from './balance.baseline.json' with { type: 'json' };

describe('nightly stall limit', () => {
  const reached = Object.values(baseline.goals);

  it('has a baseline time for every goal, in goal order', () => {
    expect(Object.keys(baseline.goals)).toEqual(GOALS.map(goal => goal.t[1]));
  });
  it('is always longer than the balance bot needs for the goal', () => {
    reached.forEach((minutes, goal) => {
      expect(stallLimitMinutes(goal)).toBeGreaterThan(minutes - (reached[goal - 1] ?? 0));
    });
  });
  it('still reports a run stuck on a short goal after half an hour', () => {
    expect(stallLimitMinutes(0)).toBe(30);
  });
});

describe('nightly content unlocks', () => {
  it('sees a material, a printer type and nothing in between', () => {
    expect(contentUnlocked(1465.5, 1545.5)).toBe(true); // TPU and resin
    expect(contentUnlocked(95_434, 100_517)).toBe(true); // industrial printer
    expect(contentUnlocked(1545.5, 1600)).toBe(false);
    expect(contentUnlocked(1500, 1500)).toBe(false);
  });
});

describe('nightly simulation pace', () => {
  it('does not report one short slice or a slow first slice', () => {
    const pace = new SimPace();
    expect(pace.add(490, 10)).toBe(0);
    for (let i = 0; i < 6; i++) pace.add(100, 10);
    expect(pace.add(106, 0.75)).toBeLessThan(40);
  });
  it('reports a simulation that stays slow, within a minute of game time', () => {
    const pace = new SimPace();
    for (let i = 0; i < 20; i++) pace.add(100, 10);
    let worst = 0;
    for (let i = 0; i < 6; i++) worst = Math.max(worst, pace.add(500, 10));
    expect(worst).toBeGreaterThan(40);
  });
});
