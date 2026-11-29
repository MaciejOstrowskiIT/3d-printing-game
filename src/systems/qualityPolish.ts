import { BAL } from '../content/balance';
import { EXTRA_PRINTER_TYPES } from '../content/printerTypes';
import { log, sfx, type Ctx } from '../core/ctx';
import { rate1 } from '../core/formulas';
import type { GameState } from '../core/state';
import { printing } from './fleet';
import { qualityUnlocked } from './printQuality';

/** "Quality polish" (rewarded ad in the Print quality card): the next finished pieces earn the precision premium
 *  (BAL.precisionPremium) without precision mode's slowdown. How many is fixed when the ad is watched: what the
 *  workshop makes in BAL.adPolishSeconds at its current pace (all printer types), at least BAL.adPolishMinPieces.
 *  A fixed count would be worth minutes early on and seconds late in the game, when the printers make dozens of
 *  pieces a second.
 *
 *  Precision mode itself already gives every new piece the full premium, and the premium never goes above it, so
 *  the offer is made only while precision mode is off; while it is on, the pieces left wait (they are not used up).
 *  The pieces left are `polish`; the cooldown is `adCd.polish`, counted in game time. */

/** Worth an ad right now: the quality controls are unlocked, precision mode is off and no polished pieces are left. */
export const polishReady = (s: GameState) => qualityUnlocked(s) && !s.end && !s.precision && s.polish <= 0;

/** The row is shown while there are pieces left, or while it could be offered or is cooling down. */
export const polishShown = (s: GameState) =>
  qualityUnlocked(s) && !s.end && (s.polish > 0 || (!s.precision && (polishReady(s) || (s.adCd.polish ?? 0) > 0)));

/** Finished pieces per second the workshop makes now, across every printer type. */
export const piecesPerSecond = (s: GameState) =>
  [...printing(s, rate1(s)), ...EXTRA_PRINTER_TYPES.flatMap(type => printing(s, undefined, type))]
    .reduce((sum, { m, rate }) => sum + rate / m.seconds, 0);

/** Pieces one ad polishes now. */
export const polishSize = (s: GameState) =>
  Math.min(BAL.adPolishMaxPieces, Math.max(BAL.adPolishMinPieces, Math.ceil(piecesPerSecond(s) * BAL.adPolishSeconds)));

/** Grants the reward. Called only after the platform reports a completed rewarded ad. */
export function activatePolish(s: GameState, ctx: Ctx): boolean {
  if (!polishReady(s)) return false;
  s.polish = polishSize(s);
  log(s, ctx, 'polishOn', s.polish);
  sfx(ctx, 'goal');
  return true;
}

/** Premium for `pieces` finished pieces with `premium` going to stock (systems/production.ts deliver; pieces that fill
 *  a special order never get here): up to `polish` of them get the precision premium instead, and are used up. Never
 *  more than the precision premium; pieces that already have it (printed in precision mode) use up nothing. */
export function polishPremium(s: GameState, pieces: number, premium: number): number {
  if (s.precision || s.polish <= 0 || pieces <= 0 || premium >= BAL.precisionPremium) return premium;
  const n = Math.min(pieces, s.polish);
  s.polish -= n;
  return Math.min(BAL.precisionPremium, (premium * (pieces - n) + BAL.precisionPremium * n) / pieces);
}

/** Save validation: a whole number of pieces, at most the ceiling one ad can grant. */
export const validPolish = (s: GameState) =>
  Number.isSafeInteger(s.polish) && s.polish >= 0 && s.polish <= BAL.adPolishMaxPieces;
