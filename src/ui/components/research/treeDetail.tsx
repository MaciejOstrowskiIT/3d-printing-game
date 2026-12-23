import { BRANCHES, NODE, prereqs, type TreeNode } from '../../../content/tree';
import { has, type GameState } from '../../../core/state';
import { nodeStatus, nodeZl } from '../../../systems/research';
import { fmt, li, money, t } from '../../i18n';
import { act, useDisplayS, useS } from '../../store';
import { Meter } from '../common';
import { nodeProgress } from './nodeProgress';
import { costText, needText } from './nodeText';

interface Row { label: string; value: string; pct: number }

/** What the node costs or waits for, one row each (three at most). */
function rowsOf(s: GameState, n: TreeNode): Row[] {
  const row = (label: string, have: number, cost: number, text: (v: number) => string): Row[] =>
    (cost ? [{ label, value: `${text(Math.min(Math.max(0, have), cost))} / ${text(cost)}`, pct: Math.floor(Math.min(100, (100 * Math.max(0, have)) / cost)) }] : []);
  return [
    ...(n.need ? row(t('tdGoal'), Math.floor(n.need.value(s)), n.need.target, fmt) : []),
    ...row(t('compute'), s.ops, n.ops, fmt),
    ...row(t('qPoints'), s.qp, n.qp ?? 0, fmt),
    ...row(t('funds'), s.zl, nodeZl(s, n), money),
    ...row(t('tdFigurines'), s.inv, n.wyd ?? 0, fmt),
  ];
}

/** The selected research: effect, cost, what it needs and the Unlock button. It sticks to the bottom of the screen and
 *  reserves room for its longest content, so the button stays in one place while the selection changes. */
export function TreeDetail({ id, onJump }: { id: string; onJump: (id: string) => void }) {
  const n = NODE[id];
  const st = useS(s => nodeStatus(s, n));
  const known = st !== 'locked';
  const rows = JSON.parse(useDisplayS(s => JSON.stringify(known && st !== 'done' ? rowsOf(s, n) : []))) as Row[];
  const line = useDisplayS(s => {
    if (st === 'ready') return { text: costText(n), bad: false };
    if (st === 'need') return { text: needText(n, Math.floor(n.need!.value(s))), bad: false };
    if (st !== 'avail') return { text: '', bad: false };
    const p = nodeProgress(s, n);
    return { text: p.text, bad: p.memoryShort };
  });
  const reqs = useS(s => prereqs(n).map(r => (has(s, r) ? 'met' : nodeStatus(s, NODE[r]) === 'locked' ? 'hidden' : 'open')).join(',')).split(',');
  const status = t(({ ready: 'lgReady', avail: 'lgAvail', need: 'lgNeed', done: 'lgDone', locked: 'lgLocked' } as const)[st]);
  const ready = st === 'ready';
  return (
    <section class={'tree-detail ' + st} data-node={id} aria-labelledby="tree-detail-name">
      <div class="td-head">
        <p class="td-status"><b>{status}</b> <span>{BRANCHES[n.col][li()][0]}</span></p>
        <h3 id="tree-detail-name">{known ? n.n[li()] : t('tnLocked')}</h3>
        <p class="td-desc">{known ? n.d[li()] : t('tdLockedHint')}</p>
      </div>
      <button type="button" class={'buy tree-unlock' + (ready ? ' ok' : '')} aria-disabled={ready ? undefined : 'true'} aria-describedby="tree-detail-line"
        onClick={ready ? () => act(`t:${id}`) : undefined}>{t(st === 'done' ? 'done' : 'rpBuy')}</button>
      <p id="tree-detail-line" class={'td-line' + (line.bad ? ' bad' : '')}>{line.text}</p>
      <div class="td-rows">
        {rows.map(r => <div key={r.label} class="td-row"><span>{r.label}</span><b>{r.value}</b><Meter pct={r.pct} /></div>)}
      </div>
      <div class="td-reqs">
        <span class="td-reqs-t">{t(!prereqs(n).length ? 'tdNoReq' : n.reqAny?.length ? 'tdAnyOf' : 'tdRequires')}</span>
        {prereqs(n).map((r, i) => (
          <button key={r} type="button" class={'rqchip ' + reqs[i]} style={{ '--bc': `var(--br${NODE[r].col})` }} onClick={() => onJump(r)}>
            <i aria-hidden="true" />{reqs[i] === 'hidden' ? t('tnLocked') : NODE[r].n[li()]}
            <span class="sr-only"> ({BRANCHES[NODE[r].col][li()][0]}){reqs[i] === 'met' ? ' ' + t('done') : ''}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
