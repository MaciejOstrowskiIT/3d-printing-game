import type { TreeNode } from '../../../content/tree';
import { opsBaseRate, opsCap, opsRate } from '../../../core/formulas';
import type { GameState } from '../../../core/state';
import { nodeStatus, nodeZl } from '../../../systems/research';

/** The research to save up for while nothing can be bought, and what is still missing for it (#318). */
export interface NextResearch {
  node: TreeNode;
  /** Missing amounts (0 when there is enough). */
  ops: number; zl: number; qp: number; wyd: number;
  /** Its power cost is above the memory limit: power alone will never get there. */
  overCap: boolean;
  /** Seconds until the power is there, when power is the only thing missing and it is growing. */
  eta: number | null;
}

/** The cheapest node (power first, then money) whose prerequisites and requirement are met but which is not
 *  affordable yet; null when there is none. */
export function nextResearch(s: GameState, nodes: readonly TreeNode[]): NextResearch | null {
  const byCost = (a: TreeNode, b: TreeNode) => a.ops - b.ops || nodeZl(s, a) - nodeZl(s, b);
  const avail = nodes.filter(n => nodeStatus(s, n) === 'avail').sort(byCost);
  const node = avail[0];
  if (!node) return null;
  const ops = Math.max(0, Math.ceil(node.ops - s.ops));
  const zl = Math.max(0, nodeZl(s, node) - s.zl);
  const qp = Math.max(0, (node.qp ?? 0) - s.qp);
  const wyd = Math.max(0, (node.wyd ?? 0) - s.inv);
  const overCap = node.ops > opsCap(s);
  const rate = opsRate(s);
  let eta = null;
  if (!overCap && ops > 0 && !zl && !qp && !wyd && rate > 0) {
    const boostedEta = ops / rate;
    eta = boostedEta <= s.surgeT ? boostedEta : s.surgeT + (ops - s.surgeT * rate) / opsBaseRate(s);
  }
  return { node, ops, zl, qp, wyd, overCap, eta };
}
