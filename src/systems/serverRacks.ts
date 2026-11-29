import { BAL } from '../content/balance';
import { log, type Ctx } from '../core/ctx';
import { processorOps } from '../core/formulas';
import type { GameState } from '../core/state';
import { bookCash } from './workshopStats';

/** Server racks (Research tab): money bought into compute speed. Each rack adds BAL.rackProcessors of a processor's
 *  compute growth (opsBaseRate in core/formulas.ts), so research and patents that speed up compute apply to it too;
 *  memory still caps compute. In the mid game (goals 9-13) research waits on compute while money piles up with little
 *  else worth buying: racks turn that money into faster research, at a price that grows with every rack.
 *  Bought in the garage phase only (money stops mattering after liftoff); the racks keep computing afterwards.
 *  The count is `racks`. */

/** Offered once the first automation goal is done, until liftoff. */
export const racksUnlocked = (s: GameState) => s.ph === 1 && !s.end && s.goal >= BAL.rackFromGoal;

export const rackCost = (s: GameState) => BAL.rackCost * BAL.rackCostGrowth ** s.racks;

/** Compute per second that `n` racks add (all owned racks by default). */
export const rackOpsRate = (s: GameState, n = s.racks) => n * BAL.rackProcessors * processorOps(s);

export function buyRack(s: GameState, ctx: Ctx): boolean {
  const cost = rackCost(s);
  if (!racksUnlocked(s) || s.zl < cost) return false;
  bookCash(s, 'equipment', cost);
  s.racks++;
  log(s, ctx, 'rack', s.racks);
  return true;
}

/** Save validation: a whole number of racks. */
export const validRacks = (s: GameState) => Number.isSafeInteger(s.racks) && s.racks >= 0;
