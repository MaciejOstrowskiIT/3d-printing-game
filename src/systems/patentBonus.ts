import { BAL } from '../content/balance';
import { log, sfx, type Ctx } from '../core/ctx';
import { canPrestige, patentBonus } from '../core/prestige';
import type { GameState } from '../core/state';

/** "Patent bonus" (rewarded ad on the end screen and in the prestige card): the next line pays BAL.adPatentBonus more
 *  patents. Patents compound across lines, so the bonus stays well under 2× (multi-line simulation for issue #177: +25% fills
 *  the patent tree one line, about 14% of play time, sooner; +100% would make it three lines and 40%).
 *
 *  Claiming only sets `patB` on the current line; `patentsFor` (core/prestige.ts) adds the bonus when the line ends,
 *  so it follows what the line finally pays. The flag is saved with the line and a new line starts without it, so the
 *  bonus is granted at most once per line ending and reloading a save cannot claim it again. */

/** Worth an ad right now: a new line can be started, the bonus is not claimed yet and adds at least one patent. */
export const patentBonusReady = (s: GameState) => canPrestige(s) && !s.patB && patentBonus(s) >= 1;

/** Grants the reward. Called only after the platform reports a completed rewarded ad. */
export function claimPatentBonus(s: GameState, ctx: Ctx): boolean {
  if (!patentBonusReady(s)) return false;
  s.patB = true;
  log(s, ctx, 'patBonus', Math.round(BAL.adPatentBonus * 100));
  sfx(ctx, 'goal');
  return true;
}

/** Save validation: the bonus can only have been claimed in the space phase, where a new line is possible. */
export const validPatentBonus = (s: GameState) => typeof s.patB === 'boolean' && (!s.patB || s.ph === 2);
