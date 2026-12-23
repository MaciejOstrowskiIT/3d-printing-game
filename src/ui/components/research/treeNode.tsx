import { NODE, prereqs, type TreeNode } from '../../../content/tree';
import { nodeStatus, nodeZl } from '../../../systems/research';
import { count, fmt, li, money, t } from '../../i18n';
import { game, useDisplayS, useS } from '../../store';
import { LOCK_ICON, NODE_ICON } from './nodeIcons';
import { nodeProgress } from './nodeProgress';

export function costText(n: TreeNode) {
  const c = n.ops ? [t('cOps', fmt(n.ops))] : [];
  if (n.qp) c.push(t('cQp', fmt(n.qp)));
  if (n.zl) c.push(money(nodeZl(game.s, n)));
  if (n.wyd) c.push(t('cFig', count('figurines', n.wyd)));
  return c.join(' · ');
}

export const needText = (n: TreeNode, value: number) => (n.need ? t('needs', n.need.label[li()], fmt(value), fmt(n.need.target)) : '');

interface NodeProps {
  n: TreeNode;
  /** Centre and top, in rem. */
  x: number; y: number;
  /** Does not match the filter or the search: a dot keeps the shape of the tree. */
  off: boolean;
  /** `focus`: selected; `path`: something the selected node needs. */
  mark: 'focus' | 'path' | '';
  onSelect: (id: string, keyboard: boolean) => void;
}

/** One research in the tree. A press selects it (its details and the Unlock button are in the panel below the tree). */
export function Node({ n, x, y, off, mark, onSelect }: NodeProps) {
  const st = useS(s => nodeStatus(s, n));
  const needVal = useS(s => (n.need && st === 'need' ? Math.floor(n.need.value(s)) : 0));
  const prog = useDisplayS(s => {
    if (st !== 'avail') return null;
    const p = nodeProgress(s, n);
    return { pct: Math.floor(p.pct), memoryShort: p.memoryShort };
  });
  const needPct = n.need && st === 'need' ? Math.floor((100 * needVal) / n.need.target) : 0;
  const others = st === 'done' ? [] : [...new Set(prereqs(n).map(id => NODE[id].col).filter(c => c !== n.col))];
  const sub = st === 'ready' ? t('tnReady') : st === 'avail' ? (prog?.memoryShort ? t('tnMemory') : (prog?.pct ?? 0) + '%')
    : st === 'need' && n.need ? `${fmt(needVal)} / ${fmt(n.need.target)}` : '';
  return (
    <div class={'ncell' + (off ? ' off' : '') + (mark ? ' ' + mark : '')}
      style={{ left: x + 'rem', top: y + 'rem', '--bc': `var(--br${n.col})`, '--p': (st === 'need' ? needPct : prog?.pct ?? 0) + '%' }}>
      {off ? <i class="ghost" /> : (
        <button type="button" id={'n-' + n.id} class={'node ' + st + (prog?.memoryShort ? ' mem-short' : '')} aria-pressed={mark === 'focus'}
          onClick={e => onSelect(n.id, e.detail === 0)}>
          <span class="nd"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={st === 'locked' ? LOCK_ICON : NODE_ICON[n.id]} /></svg>
            {others.length > 0 && <span class="nx" aria-hidden="true">{others.map(c => <i key={c} style={{ background: `var(--br${c})` }} />)}</span>}
          </span>
          {st === 'locked' ? <span class="sr-only">{t('tnLocked')}</span> : (<>
            <b>{n.n[li()]}</b>
            <span class="sr-only">{' '}{n.d[li()]} {st === 'done' ? t('done') : `${st === 'need' ? needText(n, needVal) : ''} ${costText(n)}`}{' '}</span>
            <small>{sub}</small>
          </>)}
        </button>
      )}
    </div>
  );
}
