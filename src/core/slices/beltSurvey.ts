import { BAL } from '../../content/balance';
import type { GameState } from '../state';

declare module '../slices' {
  interface SliceState { svBoost: number }
}

export const defaults = () => ({ svBoost: 0 });

export const validate = (s: GameState): boolean =>
  Number.isSafeInteger(s.svBoost) && s.svBoost >= 0 && s.svBoost <= s.svDone;

type BeltMultipliers = Pick<GameState, 'dMul' | 'fMul'>;

function recoverBoostCount(s: GameState, researched: BeltMultipliers): number {
  const miningRatio = s.dMul / researched.dMul;
  const fabRatio = s.fMul / researched.fMul;
  for (let count = 1; count <= s.svDone; count++) {
    const boost = BAL.surveyBoost ** count;
    // Legacy saves accumulated the factor with repeated multiplication.
    const tolerance = boost * 1e-9;
    if (Math.abs(miningRatio - boost) <= tolerance && Math.abs(fabRatio - boost) <= tolerance) return count;
  }
  return 0;
}

/** Rebuild the effective belt multipliers after replaying research on a scratch state. */
export function restoreBeltMultipliers(s: GameState, researched: BeltMultipliers, hasBoostCount: boolean) {
  if (!hasBoostCount) s.svBoost = recoverBoostCount(s, researched);
  const boost = BAL.surveyBoost ** s.svBoost;
  s.dMul = researched.dMul * boost;
  s.fMul = researched.fMul * boost;
}
