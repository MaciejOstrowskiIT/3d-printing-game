import { NODE, TREE } from '../content/tree';
import { opsCap } from '../core/formulas';
import { has, type GameState } from '../core/state';
import { nodeStatus } from './research';

/** Research node each goal waits for (index into GOALS → node id). Goals 11-13 (server racks, Input shaping, first
 *  farm) all work toward the farm design: Input shaping is on its path, and the racks are there to pay for it. */
const GOAL_NODES: Record<number, string> = { 7: 'autobuy', 9: 'autocena', 10: 'farma', 11: 'farma', 12: 'farma', 14: 'zarzad', 15: 'replik' };

/** The current goal's node and every prerequisite not researched yet: what a player reading the goal works toward. */
export function goalPath(s: GameState): Set<string> {
  const out = new Set<string>();
  const visit = (id: string) => {
    if (out.has(id) || has(s, id) || !NODE[id]) return;
    out.add(id);
    for (const r of NODE[id].req ?? []) visit(r);
  };
  if (GOAL_NODES[s.goal]) visit(GOAL_NODES[s.goal]);
  return out;
}

/** How many of `free` reputation points go to memory, like a player with a plan: memory only as far as the next node
 *  it works toward needs (the cheapest open one, one on the way to the current goal, or the liftoff node once it is open;
 *  in space, the priciest open one), counting the memory research;
 *  the rest go to processors. Used by the point advisor (`autopkt`) and the balance bot. */
export function memoryPoints(s: GameState, free: number): number {
  if (free <= 0) return 0;
  const open = TREE.filter(n => ['avail', 'ready'].includes(nodeStatus(s, n)));
  const path = goalPath(s);
  // In space no goal names a node: aim at the priciest open one, as a player clearing the tree would.
  const target = s.ph === 2 ? open : open.filter(n => path.has(n.id) || n.liftoff);
  const want = [Math.min(...open.map(n => n.ops)), ...target.map(n => n.ops)].filter(Number.isFinite);
  const need = want.length ? Math.max(...want) : 0;
  const cap = opsCap(s);
  if (need <= cap) return 0;
  const perMem = cap / Math.max(1, s.mem);
  return Math.min(free, Math.ceil((need - cap) / perMem));
}

/** Spends every free point by the plan above. */
export function assignPlannedPoints(s: GameState, free: number) {
  const m = memoryPoints(s, free);
  s.mem += m;
  s.proc += free - m;
}
