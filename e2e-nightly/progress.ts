import baseline from '../tests/balance.baseline.json' with { type: 'json' };

/** Minutes of game time the balance bot needs for each goal, in goal order (tests/balance.baseline.json). */
const REACHED = Object.values(baseline.goals);
const MIN_STALL_MINUTES = 30;
/** The nightly hand presses random buttons (prices, automation), so it is slower than the balance bot. */
const SLACK = 2;

/** Game minutes without a new goal after which the run counts as stuck. `goal` = goals reached so far. Goals differ a
 *  lot (seconds to over an hour), so a fixed limit reported normal play on the long ones as a stall. */
export function stallLimitMinutes(goal: number): number {
  const gap = (REACHED[goal] ?? 0) - (goal > 0 ? REACHED[goal - 1] ?? 0 : 0);
  return Math.max(MIN_STALL_MINUTES, gap * SLACK);
}
