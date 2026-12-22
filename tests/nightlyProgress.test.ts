import { describe, expect, it } from 'vitest';
import { stallLimitMinutes } from '../e2e-nightly/progress';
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
