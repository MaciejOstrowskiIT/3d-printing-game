import { BAL } from '../content/balance';
import { MATERIAL, MATERIALS, type PrintMaterial } from '../content/materials';
import { MODELS } from '../content/models';
import { log, type Ctx } from '../core/ctx';
import { gpu, spoolPrice } from '../core/formulas';
import type { GameState } from '../core/state';
import { stockedAlternative } from './filament';
import { piecesInStock } from './inventory';
import { addMaterial } from './materials';

/** Workshop loan: a way out for a player who has no filament, no money for a spool and nothing to sell.
 *  The debt is the amount plus a fixed fee. It is never taken from the balance directly: a share of every incoming
 *  payment (bookCash in workshopStats.ts) goes to it, so funds never drop below zero because of it. One loan at a time. */

export const loanFee = (s: GameState) => s.slow > 1 ? BAL.loanFeeRealistic : BAL.loanFee;

function cheapestUnlockedMaterial(s: GameState): PrintMaterial | undefined {
  let cheapest: PrintMaterial | undefined;
  for (const material of MATERIALS) {
    if (s.total >= material.unlockAt && (!cheapest || material.price < cheapest.price)) cheapest = material;
  }
  return cheapest;
}

/** Cheapest spool of any unlocked material (the money the player needs to get going again). */
export function cheapestSpool(s: GameState): number {
  const material = cheapestUnlockedMaterial(s);
  return material ? spoolPrice(s, material) : Infinity;
}

/** Stuck: not enough filament for one figurine, none in stock in another material, no money for a spool, nothing to sell. */
export function isStuck(s: GameState): boolean {
  if (s.ph !== 1 || s.total <= 0 || s.fil >= gpu(s) || stockedAlternative(s)) return false;
  if (s.zl >= cheapestSpool(s)) return false;
  if (MODELS.some(m => piecesInStock(s, m.id) >= 1) || s.curing.length > 0) return false;
  return true;
}

const spoolShortfall = (s: GameState) => cheapestSpool(s) - s.zl;

const canFinanceSpool = (s: GameState) => s.loan <= 0 && s.zl + BAL.loanMax >= cheapestSpool(s);

export const canTakeLoan = (s: GameState) => isStuck(s) && canFinanceSpool(s);

/** The amount that buys the cheapest useful spool (rounded up to 10), capped by the maximum. */
export function suggestedLoan(s: GameState): number {
  const need = Math.max(1, Math.ceil(spoolShortfall(s) / 10) * 10);
  return Math.min(BAL.loanMax, need);
}

export function takeLoan(s: GameState, ctx: Ctx, amount: number): boolean {
  if (!canTakeLoan(s) || !Number.isFinite(amount)) return false;
  amount = Math.floor(amount);
  if (amount < 1 || amount > BAL.loanMax || s.zl + amount < cheapestSpool(s)) return false;
  const debt = Math.ceil(amount * (1 + loanFee(s)));
  s.zl += amount;
  s.loan = s.loanTaken = debt;
  log(s, ctx, 'loanTaken', '$' + amount, '$' + debt);
  return true;
}

export const RECOVERY_FILAMENT_GRAMS = 1000;

export const canRecoverFilament = (s: GameState) => isStuck(s) && s.zl + BAL.loanMax < cheapestSpool(s);

/** Restart printing when even a maximum advance would leave a shortfall. */
export function recoverFilament(s: GameState): boolean {
  if (!canRecoverFilament(s)) return false;
  const active = MATERIAL[s.materialId];
  const material = active && s.total >= active.unlockAt ? active : cheapestUnlockedMaterial(s);
  if (!material) return false;
  addMaterial(s, material.id, RECOVERY_FILAMENT_GRAMS);
  s.warn = false;
  return true;
}

/** Takes the loan's share of an incoming payment; returns the part that went to the loan. */
export function loanCut(s: GameState, amount: number): number {
  // `!(x > 0)` also covers a missing field: Playwright specs build states in plain Node, where no slice defaults exist.
  if (!(s.loan > 0) || !(amount > 0)) return 0;
  const cut = Math.min(s.loan, amount * BAL.loanRepayShare);
  s.loan -= cut;
  return cut;
}

/** Repays what the balance allows (the whole rest if it is enough). */
export function repayLoan(s: GameState, ctx: Ctx): boolean {
  if (s.loan <= 0 || s.zl <= 0) return false;
  const pay = Math.min(s.loan, s.zl);
  s.zl -= pay;
  s.loan -= pay;
  return true;
}

/** Closes a paid-off loan and says so once. */
export function loanSystem(s: GameState, _dt: number, ctx: Ctx) {
  if (s.loanTaken > 0 && s.loan <= 1e-9) {
    s.loan = 0;
    log(s, ctx, 'loanPaid', '$' + s.loanTaken);
    s.loanTaken = 0;
  }
}

export function validLoan(s: GameState): boolean {
  const ok = (v: number) => Number.isFinite(v) && v >= 0 && v <= BAL.loanMax * (1 + BAL.loanFeeRealistic) + 1;
  return ok(s.loan) && ok(s.loanTaken) && s.loan <= s.loanTaken + 1e-9 && (s.loan === 0 || s.loanTaken > 0);
}
