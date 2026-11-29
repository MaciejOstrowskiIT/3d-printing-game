import { BAL } from '../content/balance';
import { log, sfx, type Ctx } from '../core/ctx';
import { opsCap } from '../core/formulas';
import type { GameState } from '../core/state';
import { researchUnlocked } from './research';

/** "Compute surge" (rewarded ad in the Research tab): compute grows BAL.adSurgeMultiplier× for BAL.adSurgeSeconds.
 *  Overtime does not speed up research, so this gives an ad a use when money piles up but compute is short.
 *  The ad-watching bot's time barely changes between 1.5x and 2x (about 0.90 of the plain bot's either way), so 2x
 *  stays well within the 25% budget (tests/balance.sim.test.ts).
 *  The timer is `surgeT` (counted down in computeSystem, systems/research.ts); the cooldown is `adCd.surge`. */

/** Offered from the Research tab on (goal 5). */
export const surgeUnlocked = (s: GameState) => researchUnlocked(s);

/** Worth an ad right now: no surge running and memory not already full. */
export const surgeReady = (s: GameState) => surgeUnlocked(s) && s.surgeT <= 0 && s.ops < opsCap(s);

/** Grants the reward. Called only after the platform reports a completed rewarded ad. */
export function activateSurge(s: GameState, ctx: Ctx): boolean {
  if (!surgeReady(s)) return false;
  s.surgeT = BAL.adSurgeSeconds;
  log(s, ctx, 'surgeOn');
  sfx(ctx, 'goal');
  return true;
}

/** Save validation: the timer lies between 0 and the surge length, and a running surge has its cooldown running
 *  (the cooldown starts with it and lasts longer). */
export const validSurge = (s: GameState) =>
  typeof s.surgeT === 'number' && Number.isFinite(s.surgeT) && s.surgeT >= 0 && s.surgeT <= BAL.adSurgeSeconds &&
  s.surgeT <= (s.adCd.surge ?? 0);
