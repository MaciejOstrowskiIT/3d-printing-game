import type { TreeNode } from '../../../content/tree';
import { nodeZl } from '../../../systems/research';
import { count, fmt, li, money, t } from '../../i18n';
import { game } from '../../store';

export function costText(n: TreeNode) {
  const c = n.ops ? [t('cOps', fmt(n.ops))] : [];
  if (n.qp) c.push(t('cQp', fmt(n.qp)));
  if (n.zl) c.push(money(nodeZl(game.s, n)));
  if (n.wyd) c.push(t('cFig', count('figurines', n.wyd)));
  return c.join(' · ');
}

export const needText = (n: TreeNode, value: number) => (n.need ? t('needs', n.need.label[li()], fmt(value), fmt(n.need.target)) : '');
