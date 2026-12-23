import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { BRANCHES, NODE, prereqs, TREE, type TreeNode } from '../../../content/tree';
import { nodeShown, nodeStatus, type NodeStatus } from '../../../systems/research';
import { opsCap } from '../../../core/formulas';
import type { GameState } from '../../../core/state';
import { count, dur, fmt, li, money, prefs, reducedMotion, t } from '../../i18n';
import { nextResearch } from './nextResearch';
import { game, ui, useS } from '../../store';
import { CardHead } from '../common';
import { useWide } from '../workshop/orders';
import { BRANCH_LAYOUT, elbow, planBranches } from './treeLayout';
import { TreeDetail } from './treeDetail';
import { Node } from './treeNode';

/** Everything a node depends on, transitively (alternatives included), plus the node itself. */
function pathOf(id: string): Set<string> {
  const out = new Set<string>();
  const walk = (x: string) => { if (out.has(x)) return; out.add(x); prereqs(NODE[x]).forEach(walk); };
  walk(id);
  return out;
}

type TreeFilter = 'now' | 'all' | 'done';
/** Phones show the tree search from this many visible nodes on. */
const SEARCH_FROM = 15;
const FILTERS: [TreeFilter, 'trfNow' | 'trfAll' | 'trfDone'][] = [['now', 'trfNow'], ['all', 'trfAll'], ['done', 'trfDone']];
/** Does a node pass the filter ("now" = can buy now, "done" = unlocked) and the search (name or effect, current language)? */
export function treeMatch(status: string, n: TreeNode, filter: TreeFilter, query: string, lang: 0 | 1) {
  if (filter === 'now' && status !== 'ready') return false;
  if (filter === 'done' && status !== 'done') return false;
  const q = query.trim().toLowerCase();
  return !q || (n.n[lang] + ' ' + n.d[lang]).toLowerCase().includes(q);
}

/** The line above the tree: how many nodes are ready, or else the one to save up for and what it still needs.
 *  A tap on the latter shows that node (#318). */
function ReadyLine({ readyTotal, onGo }: { readyTotal: number; onGo: (id: string) => void }) {
  const next = useS(s => {
    const x = readyTotal ? null : nextResearch(s, TREE.filter(n => nodeShown(s, n)));
    return x && { id: x.node.id, ops: x.ops, zl: Math.ceil(x.zl), qp: x.qp, wyd: x.wyd, overCap: x.overCap, cap: opsCap(s), eta: x.eta === null ? null : Math.ceil(x.eta) };
  });
  if (readyTotal) return <p class="hint tree-ready">{t('treeReady', fmt(readyTotal))}</p>;
  if (!next) return <p class="hint tree-ready empty-hint">{t('treeNoneReady')}</p>;
  const missing = [
    next.ops ? t('cOps', fmt(next.ops)) : '',
    next.zl ? money(next.zl) : '',
    next.qp ? t('cQp', fmt(next.qp)) : '',
    next.wyd ? t('cFig', count('figurines', next.wyd)) : '',
  ].filter(Boolean).join(' · ');
  const detail = next.overCap ? t('trfOverCap', fmt(NODE[next.id].ops), fmt(next.cap))
    : t('trfShort', missing) + (next.eta === null ? '' : ' · ' + t('trfEta', dur(next.eta)));
  return (
    <button type="button" class="tree-ready tree-next" onClick={() => onGo(next.id)}>
      <b>{t('trfNext', NODE[next.id].n[li()])}</b><small>{detail}</small>
    </button>
  );
}

/** Sizes in px at the 100 % text size; the page uses them as rem, so the tree grows with the text. */
const ROW = 114, ROW_NARROW = 142, HEAD_ROW = 72, NODE_ROOM = 118, ROOT_ROOM = 80;
/** Node spacing: narrower cuts the names, wider only adds empty space. */
const FOREST_COL = 78, ONE_COL_MIN = 64, ONE_COL_MAX = 118;
/** From this card width on (px at 100 % text size) all branches are drawn side by side; below, one at a time. */
const FOREST_FROM = 600;

/** Width of the element in px at the 100 % text size. */
function useRemWidth(ref: { current: HTMLElement | null }, fallback: number): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const root = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setWidth(Math.floor((el.clientWidth * 16) / root));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [prefs.value.textScale]);
  return width || fallback;
}

/** The research of a branch worth showing first: what can be bought, else the first one still to do. */
function firstOf(s: GameState, col: number): string {
  const nodes = TREE.filter(n => n.col === col && nodeShown(s, n)).sort((a, b) => a.row - b.row);
  const by = (st: NodeStatus) => nodes.find(n => nodeStatus(s, n) === st);
  return (by('ready') ?? by('avail') ?? by('need') ?? nodes[nodes.length - 1] ?? TREE[0]).id;
}

export function Tree() {
  const isWide = useWide();
  const [filter, setFilter] = useState<TreeFilter>('all');
  const [query, setQuery] = useState('');
  const [openPop, setOpenPop] = useState<'help' | 'filter' | null>(null);
  const helpBtn = useRef<HTMLButtonElement>(null), filterBtn = useRef<HTMLButtonElement>(null);
  const closePop = (restoreFocus = false) => {
    const opener = openPop === 'help' ? helpBtn.current : openPop === 'filter' ? filterBtn.current : null;
    setOpenPop(null);
    if (restoreFocus) opener?.focus();
  };
  useEffect(() => {
    if (isWide) setOpenPop(null);
  }, [isWide]);
  useLayoutEffect(() => {
    if (!openPop) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') closePop(true); };
    const away = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('.tree-pop, .tree-head-acts')) closePop(false); };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', away);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('pointerdown', away); };
  }, [openPop]);
  const selectedBranch = useS(s => s.br);
  const statusKey = useS(s => TREE.map(n => (nodeShown(s, n) ? nodeStatus(s, n) : '')).join(','));
  const status = useMemo(() => {
    const list = statusKey.split(',');
    return Object.fromEntries(TREE.map((n, i) => [n.id, list[i]])) as Record<string, NodeStatus | ''>;
  }, [statusKey]);
  // A branch shows up once one of its nodes can be seen; its undiscovered nodes are drawn as locks, without names.
  const branches = BRANCHES.map((_, c) => c).filter(c => TREE.some(n => n.col === c && status[n.id] && status[n.id] !== 'locked'));
  const inBranch = (c: number) => TREE.filter(n => n.col === c);
  const readyIn = (c: number) => inBranch(c).filter(n => status[n.id] === 'ready').length;
  const readyTotal = branches.reduce((a, c) => a + readyIn(c), 0);
  const br = branches.includes(selectedBranch) ? selectedBranch : branches[0] ?? 0;

  const scroller = useRef<HTMLDivElement>(null);
  const width = useRemWidth(scroller, isWide ? 1000 : 358);
  const one = width < FOREST_FROM;

  // Open on something that can be bought: in the current branch, or else in the first branch that has it.
  const [picked, setPicked] = useState(() => {
    const c = readyIn(br) ? br : branches.find(b => readyIn(b)) ?? br;
    return firstOf(game.s, c);
  });
  useLayoutEffect(() => { if (NODE[picked].col !== game.s.br) ui(s => { s.br = NODE[picked].col; }); }, []);
  // The branch can also change from outside (a loaded save): the panel then follows it. Only a branch change resets the
  // choice: the store may report the new branch a render later than the choice itself.
  const sel = status[picked] && NODE[picked].col === br ? picked : firstOf(game.s, br);
  useEffect(() => { if (sel !== picked) setPicked(sel); }, [br]);
  const path = useMemo(() => pathOf(sel), [sel]);
  const select = (id: string) => { setPicked(id); if (NODE[id].col !== game.s.br) ui(s => { s.br = NODE[id].col; }); };
  const openBranch = (c: number) => { select(firstOf(game.s, c)); };

  const lang = li();
  // An undiscovered node has no name on screen, so a search must not give it away.
  const matches = (n: TreeNode) => !!status[n.id] && !(status[n.id] === 'locked' && query.trim())
    && treeMatch(status[n.id], n, filter, query, lang);
  const matchCount = (c: number) => inBranch(c).filter(matches).length;
  const shown = one ? [br] : branches;
  const empty = shown.every(c => matchCount(c) === 0);
  // When the filter or the search leaves the open branch empty, go to the first branch with a match. Not on a branch
  // change: a tap on an empty branch stays there.
  useEffect(() => {
    const first = branches.find(c => matchCount(c) > 0);
    if (one && first !== undefined && matchCount(br) === 0) select(inBranch(first).filter(matches).sort((a, b) => a.row - b.row)[0].id);
  }, [filter, query]);

  // Geometry.
  const plan = useMemo(() => planBranches(shown), [shown.join()]);
  const col = one ? Math.max(ONE_COL_MIN, Math.min(ONE_COL_MAX, width / (plan.span + 1))) : Math.max(FOREST_COL, Math.min(96, width / (plan.span + 1)));
  // The narrowest columns (a small phone with large text) wrap names into four lines.
  const row = col < 68 ? ROW_NARROW : ROW;
  const W = Math.max(one ? width : 0, (plan.span + 1) * col);
  const pad = (W - plan.span * col) / 2;
  const top = one ? 8 : ROOT_ROOM;
  const H = top + HEAD_ROW + (plan.rows - 1) * row + NODE_ROOM;
  const at = (id: string) => {
    const l = BRANCH_LAYOUT[NODE[id].col];
    return { x: Math.round(pad + (plan.offset[NODE[id].col] + l.x[id]) * col), y: top + HEAD_ROW + (l.depth[id] - 1) * row };
  };
  const headX = (c: number) => Math.round(pad + (plan.offset[c] + BRANCH_LAYOUT[c].headX) * col);
  const headWidth = (c: number) => (one ? Math.min(200, 2 * headX(c), 2 * (W - headX(c))) : col * 1.5);
  const drawn = shown.flatMap(c => inBranch(c).filter(n => status[n.id]));

  const edges = drawn.map(n => {
    const from = BRANCH_LAYOUT[n.col].parent[n.id], a = from ? at(from) : { x: headX(n.col), y: top + 16 }, b = at(n.id);
    return { id: n.id, st: status[n.id], col: n.col, d: elbow(a.x, a.y + 24, b.x, b.y + 8) };
  }).sort((a, b) => Number(b.st === 'locked') - Number(a.st === 'locked'));
  // Requirements outside the tree lines (another branch, a second one in the same branch), only for the selected path.
  const links = [...path].flatMap(id => prereqs(NODE[id])
    .filter(r => BRANCH_LAYOUT[NODE[id].col].parent[id] !== r && shown.includes(NODE[id].col) && shown.includes(NODE[r].col))
    .map(r => {
      const a = at(r), b = at(id), bend = Math.max(40, Math.abs(b.y - a.y) / 2);
      return { key: r + '>' + id, d: `M${a.x} ${a.y + 24}C${a.x} ${a.y + 24 + bend} ${b.x} ${b.y - bend} ${b.x} ${b.y}` };
    }));

  // Bring a node into view: sideways when the selection changes (the page itself must not scroll), fully on a jump.
  const [jump, setJump] = useState<string | null>(null);
  const jumpTo = (id: string) => {
    // A filter or a search may hide the target.
    if (!matches(NODE[id])) { setFilter('all'); setQuery(''); }
    select(id);
    setJump(id);
  };
  const selX = at(sel).x;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || one) return;
    const x = (selX / W) * el.scrollWidth, room = el.clientWidth / 6;
    if (x < el.scrollLeft + room || x > el.scrollLeft + el.clientWidth - room) el.scrollLeft = x - el.clientWidth / 2;
  }, [sel, one, W]);
  useEffect(() => {
    if (!jump) return;
    const el = document.getElementById('n-' + jump) as HTMLButtonElement | null;
    if (!el?.offsetParent) return;
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
    el.focus({ preventScroll: true });
    setJump(null);
  }, [jump, br, statusKey]);
  // Keyboard: choosing something that can be bought moves on to Unlock, so a purchase is Enter, Enter.
  const detail = useRef<HTMLDivElement>(null);
  const [toUnlock, setToUnlock] = useState<string | null>(null);
  const onNode = (id: string, keyboard: boolean) => { select(id); if (keyboard && status[id] === 'ready') setToUnlock(id); };
  useLayoutEffect(() => {
    if (!toUnlock || toUnlock !== sel) return;
    detail.current?.querySelector<HTMLButtonElement>('.tree-unlock')?.focus({ preventScroll: true });
    setToUnlock(null);
  }, [toUnlock, sel]);

  const legend = (
    <div class="legend tree-legend">
      {([['ready', 'lgReady'], ['avail', 'lgAvail'], ['need', 'lgNeed'], ['done', 'lgDone'], ['locked', 'lgLocked']] as const).map(([st, key]) => (
        <span key={st}><i class={'lg ' + st} />{t(key)}</span>
      ))}
      <span><i class="lg cross" />{t('lgCross')}</span>
    </div>
  );
  const phoneFilterActive = query.trim().length > 0 || filter !== 'all';
  const showSearch = isWide || query.length > 0 || TREE.filter(n => status[n.id] && status[n.id] !== 'locked').length >= SEARCH_FROM;
  const filterControls = (
    <div class="tfilter">
      <div class="seg" role="group" aria-label={t('trfLabel')}>
        {FILTERS.map(([id, key]) => <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{t(key)}</button>)}
      </div>
      {showSearch && <input type="search" class="tsearch" value={query} placeholder={t('trfSearchHint')} aria-label={t('trfSearch')}
        onInput={e => setQuery(e.currentTarget.value)} />}
    </div>
  );
  // Always the same height (any of its texts), so the tree below never moves when something becomes ready.
  const readyLine = (
    <ReadyLine readyTotal={readyTotal} onGo={jumpTo} />
  );
  return (
    <section class="card tree-card" data-note-destination="research" tabIndex={-1} style={{ marginTop: '14px' }}>
      <CardHead title={t('tree')} aside={isWide ? undefined : (
        <div class="tree-head-acts">
          <button ref={filterBtn} type="button" class={'tree-filter-btn' + (phoneFilterActive ? ' active' : '')}
            aria-expanded={openPop === 'filter'} aria-controls="tree-filter-pop"
            onClick={() => setOpenPop(p => (p === 'filter' ? null : 'filter'))}>
            <span>{t('trfBtn')}</span>
            {phoneFilterActive && <span class="tree-filter-dot" aria-hidden="true" />}
          </button>
          <button ref={helpBtn} type="button" class="tree-info-btn" aria-label={t('treeHelp')}
            aria-expanded={openPop === 'help'} aria-controls="tree-help-pop"
            onClick={() => setOpenPop(p => (p === 'help' ? null : 'help'))}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg>
          </button>
        </div>
      )} />
      {isWide && <div class="tree-guide"><div>{legend}<p class="hint tree-hint">{t('tHint')}</p></div>{readyLine}</div>}
      {!isWide && openPop === 'help' && (
        <div id="tree-help-pop" class="tree-pop" role="region" aria-label={t('treeHelp')}>
          {legend}
          <p class="hint tree-hint">{t('tHintTouch')}</p>
        </div>
      )}
      {!isWide && openPop === 'filter' && (
        <div id="tree-filter-pop" class="tree-pop" role="region" aria-label={t('trfLabel')}>
          {filterControls}
        </div>
      )}
      {/* Keep an active search visible and clearable on phones even when the Filter popover is closed. */}
      {!isWide && openPop !== 'filter' && query.length > 0 && (
        <div class="tfilter tfilter-active-search">
          <input type="search" class="tsearch" value={query} placeholder={t('trfSearchHint')} aria-label={t('trfSearch')}
            onInput={e => setQuery(e.currentTarget.value)} />
        </div>
      )}
      {!isWide && readyLine}
      {isWide && <div class="tree-bar">{filterControls}</div>}
      <div class="brsel">
        {branches.map(c => (
          <button key={c} aria-pressed={c === br} style={{ '--bc': `var(--br${c})` }} onClick={() => openBranch(c)}><i aria-hidden="true" />{BRANCHES[c][lang][0]}{readyIn(c) ? <b> ({readyIn(c)})</b> : ''}</button>
        ))}
      </div>
      {empty && <p class="hint tree-none" role="status">{t('trfNone')}</p>}
      {/* The panel sticks within this box only: it shows up together with the tree, not over the cards above it. */}
      <div>
      <div class={'tscroll' + (one ? ' one' : '')} ref={scroller}>
        <div class="tree" style={{ width: W / 16 + 'rem', height: H / 16 + 'rem', '--node-w': (col - 4) / 16 + 'rem' }}>
          <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
            {!one && branches.map(c => <path key={'r' + c} class="trunk" d={elbow(W / 2, 40, headX(c), top)} />)}
            {edges.map(e => <path key={e.id} class={'edge ' + e.st} style={{ '--bc': `var(--br${e.col})` }} d={e.d} />)}
            {links.map(l => <path key={l.key} class="link" d={l.d} />)}
          </svg>
          {!one && <div class="tree-root" style={{ left: W / 32 + 'rem' }}>{t('treeRoot')}</div>}
          {shown.map(c => (
            <div key={'h' + c} class="bh" style={{ left: headX(c) / 16 + 'rem', top: top / 16 + 'rem', width: headWidth(c) / 16 + 'rem', '--bc': `var(--br${c})` }}>
              {BRANCHES[c][lang][0]}<small>{inBranch(c).filter(n => status[n.id] === 'done').length} / {inBranch(c).length}</small>
            </div>
          ))}
          {drawn.map(n => {
            const p = at(n.id);
            return <Node key={n.id} n={n} x={p.x / 16} y={p.y / 16} off={!matches(n)} mark={n.id === sel ? 'focus' : path.has(n.id) ? 'path' : ''} onSelect={onNode} />;
          })}
        </div>
      </div>
      <div ref={detail} class="tree-detail-wrap"><TreeDetail key={sel} id={sel} onJump={jumpTo} /></div>
      </div>
    </section>
  );
}
