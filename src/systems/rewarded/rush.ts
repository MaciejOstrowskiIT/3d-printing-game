import { BAL } from '../../content/balance';
import { log, sfx } from '../../core/ctx';
import { rushLeft } from '../../core/formulas';
import { has, type GameState } from '../../core/state';
import { piecesInStock } from '../inventory';
import type { RewardedPlacement } from '../rewarded';

/** "Rush of customers": demand ×BAL.adRushDemand for BAL.adRushSeconds (rushMul in core/formulas.ts, inside the
 *  marketMul clamp shared with market events and the calendar; campaigns and trends multiply on top as usual).
 *  The effect is the first part of the cooldown `adCd.rush`, so it needs no state of its own.
 *
 *  Offered only when more customers would help: when demand already takes every piece the printers make, more of
 *  it sells nothing. That is the case while stock is empty, unless dynamic pricing is on, which turns extra demand
 *  into a higher price. */
const helps = (s: GameState) =>
  (has(s, 'autocena') && !!s.amOn.autocena) || s.mdls.some(id => piecesInStock(s, id) >= BAL.adRushMinStock);

const ready = (s: GameState) => s.ph === 1 && !s.end && s.sold > 0 && rushLeft(s) <= 0 && helps(s);

export default {
  id: 'rush',
  slot: 'workshop',
  order: 15,
  text: 'adRush',
  cooldown: { key: 'rush', seconds: () => BAL.adRushCooldown },
  ready,
  // Stays visible while it runs or cools down, even if stock runs out meanwhile.
  shown: s => s.ph === 1 && !s.end && (ready(s) || (s.adCd.rush ?? 0) > 0),
  active: rushLeft,
  grant: (s, ctx) => {
    log(s, ctx, 'rushOn');
    sfx(ctx, 'goal');
    return true;
  },
} satisfies RewardedPlacement;
