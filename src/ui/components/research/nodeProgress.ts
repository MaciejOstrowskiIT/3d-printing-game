import type { TreeNode } from '../../../content/tree';
import { opsCap } from '../../../core/formulas';
import type { GameState } from '../../../core/state';
import { nodeZl } from '../../../systems/research';
import { count, fmt, money, t } from '../../i18n';

export interface NodeProgress {
  /** 0..100 progress across all required resources (bottleneck resource). */
  pct: number;
  /** True when the node's compute cost exceeds current memory capacity. */
  memoryShort: boolean;
  /** Human-readable missing resources, or the memory-cap warning when memoryShort is true. */
  text: string;
}

/** Progress and missing-resource summary for an `avail` research node (shared by Workshop preview and Research tree). */
export function nodeProgress(s: GameState, n: TreeNode): NodeProgress {
  const zlCost = n.zl ? nodeZl(s, n) : 0;
  const qpCost = n.qp ?? 0;
  const wydCost = n.wyd ?? 0;
  const memoryShort = n.ops > opsCap(s);

  const ratios: number[] = [];
  const missing: string[] = [];
  if (n.ops) {
    ratios.push(Math.min(1, Math.max(0, s.ops) / n.ops));
    if (s.ops < n.ops) missing.push(t('cOps', fmt(Math.ceil(n.ops - s.ops))));
  }
  if (zlCost) {
    ratios.push(Math.min(1, Math.max(0, s.zl) / zlCost));
    if (s.zl < zlCost) missing.push(money(zlCost - s.zl));
  }
  if (qpCost) {
    ratios.push(Math.min(1, Math.max(0, s.qp) / qpCost));
    if (s.qp < qpCost) missing.push(t('cQp', fmt(Math.ceil(qpCost - s.qp))));
  }
  if (wydCost) {
    ratios.push(Math.min(1, Math.max(0, s.inv) / wydCost));
    if (s.inv < wydCost) missing.push(t('cFig', count('figurines', Math.ceil(wydCost - s.inv))));
  }

  const pct = ratios.length ? 100 * Math.min(...ratios) : 100;
  const text = memoryShort ? t('rpMem', fmt(n.ops)) : missing.length ? t('rpMissing', missing.join(' · ')) : '';
  return { pct, memoryShort, text };
}
