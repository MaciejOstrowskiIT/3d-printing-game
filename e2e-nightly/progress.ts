import baseline from '../tests/balance.baseline.json' with { type: 'json' };
import { MATERIALS } from '../src/content/materials';
import { MODELS } from '../src/content/models';
import { PRINTER_TYPES } from '../src/content/printerTypes';

const UNLOCKS = [...MATERIALS, ...MODELS, ...PRINTER_TYPES].map(x => x.unlockAt);
/** Did a material, model or printer type unlock while the number of pieces made went from `before` to `after`? */
export const contentUnlocked = (before: number, after: number) => UNLOCKS.some(at => before < at && after >= at);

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

/** Simulation cost over the last minute of game time. A single slice misleads: `advanceBot` stops at a goal, so a slice of
 *  one tick is all fixed overhead (82 ms counted as 82 ms per game second), and the first slice pays for the warm-up. */
export class SimPace {
  private slices: { ms: number; seconds: number }[] = [];

  /** Adds a slice; returns ms per game second, or 0 while there is less than a minute of game time to judge by. */
  add(ms: number, seconds: number): number {
    this.slices.push({ ms, seconds });
    const total = () => this.slices.reduce((sum, slice) => sum + slice.seconds, 0);
    while (this.slices.length > 1 && total() - this.slices[0].seconds >= 60) this.slices.shift();
    return total() < 60 ? 0 : this.slices.reduce((sum, slice) => sum + slice.ms, 0) / total();
  }
}
