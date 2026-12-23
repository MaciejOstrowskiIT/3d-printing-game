import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { BRANCHES, NODE, prereqs, TREE, TREE_PAGES, type TreeNode } from '../../../content/tree';
import { nodeShown, nodeStatus, nodeZl } from '../../../systems/research';
import { has } from '../../../core/state';
import { opsCap } from '../../../core/formulas';
import { count, dur, fmt, li, money, prefs, reducedMotion, t } from '../../i18n';
import { nextResearch } from './nextResearch';
import { nodeProgress } from './nodeProgress';
import { act, game, ui, useDisplayS, useS } from '../../store';
import { CardHead, Meter } from '../common';
import { onTablistKey } from '../../tablist';
import { useWide } from '../workshop/orders';
import { uiScale, uiZoomFactor } from '../../uiScale';

export function costText(n: TreeNode) {
  const c = n.ops ? [t('cOps', fmt(n.ops))] : [];
  if (n.qp) c.push(t('cQp', fmt(n.qp)));
  if (n.zl) c.push(money(nodeZl(game.s, n)));
  if (n.wyd) c.push(t('cFig', count('figurines', n.wyd)));
  return c.join(' · ');
}

/** Everything a node depends on, transitively (alternatives included), plus the node itself. */
function pathOf(id: string): Set<string> {
  const out = new Set<string>();
  const walk = (x: string) => { if (out.has(x)) return; out.add(x); prereqs(NODE[x]).forEach(walk); };
  walk(id);
  return out;
}

interface NodeProps {
  n: TreeNode; hidden: boolean; col: number; row: number;
  /** Highlight state: this node is the focus, is on its prerequisite path, or something else is focused. */
  mark: 'focus' | 'path' | 'dim' | '';
  onFocusNode: (id: string | null) => void;
  onPin: (id: string) => void;
  onJump: (id: string) => void;
}

function Node({ n, hidden, col, row, mark, onFocusNode, onPin, onJump }: NodeProps) {
  const st = useS(s => nodeStatus(s, n));
  const needVal = useS(s => (n.need ? Math.floor(n.need.value(s)) : 0));
  const prog = useDisplayS(s => (st === 'avail' ? nodeProgress(s, n) : null));
  const requirement = st === 'need' && n.need
    ? t('needs', n.need.label[li()], fmt(needVal), fmt(n.need.target))
    : '';
  // Prerequisites that live in another branch are not always on screen (other page, narrow layout): name them here.
  const links = st === 'done' ? [] : [...(n.req ?? []).map(id => ({ id, alt: false })), ...(n.reqAny ?? []).map(id => ({ id, alt: true }))]
    .filter(l => NODE[l.id].col !== n.col);
  const ready = st === 'ready';
  return (
    <div class={'ncell' + (hidden ? ' off' : '') + (mark ? ' ' + mark : '')} style={{ gridColumn: col + 1, gridRow: row }}
      onPointerEnter={e => { if (e.pointerType === 'mouse') onFocusNode(n.id); }} onPointerLeave={e => { if (e.pointerType === 'mouse') onFocusNode(null); }}
      onFocusIn={() => onFocusNode(n.id)} onFocusOut={() => onFocusNode(null)} onClick={e => { if ((e as unknown as PointerEvent).pointerType !== 'mouse') onPin(n.id); }}>
      <button type="button" id={'n-' + n.id} class={'node ' + st + (prog?.memoryShort ? ' mem-short' : '')}
        aria-disabled={ready ? undefined : 'true'} onClick={ready ? () => act(`t:${n.id}`) : undefined}>
        <b>{n.n[li()]}</b><small>{n.d[li()]}</small>
        <em class="rq">{requirement}</em>
        <em class="cs">{st === 'done' ? t('done') : costText(n)}</em>
        {prog && (
          <div class="node-prog">
            <Meter pct={prog.pct} />
            <small class={'node-miss' + (prog.memoryShort ? ' bad' : '')}>{prog.text}</small>
          </div>
        )}
      </button>
      {links.length > 0 && (
        <div class="rqlinks">
          {links.map(l => {
            const p = NODE[l.id];
            const text = t(l.alt ? 'rqAlt' : 'rqChip', p.n[li()], BRANCHES[p.col][li()][0]);
            const known = has(game.s, p.id) || nodeStatus(game.s, p) !== 'locked';
            return known
              ? <button key={l.id} type="button" class={'rqchip' + (l.alt ? ' alt' : '') + (has(game.s, p.id) ? ' met' : '')} aria-label={t('rqGo', p.n[li()])}
                  onClick={e => { e.stopPropagation(); onJump(p.id); }}>{text}</button>
              : <span key={l.id} class={'rqchip' + (l.alt ? ' alt' : '')}>{text}</span>;
          })}
        </div>
      )}
    </div>
  );
}

/** Connector lines between nodes, computed from DOM positions after every layout change. */
function useTreeLines(treeRef: { current: HTMLDivElement | null }, svgRef: { current: SVGSVGElement | null }, key: string, path: Set<string> | null) {
  const draw = () => {
    const tree = treeRef.current, svg = svgRef.current;
    if (!tree || !svg || !tree.offsetParent) return;
    const z = uiZoomFactor();
    const tr = tree.getBoundingClientRect();
    svg.setAttribute('width', String(tr.width / z));
    svg.setAttribute('height', String(tr.height / z));
    let h = '';
    for (const n of TREE) for (const r of [...(n.req ?? []), ...(n.reqAny ?? [])]) {
      if (n.col === 3 && r === 'replik') continue;
      const A = tree.querySelector<HTMLElement>('#n-' + r), B = tree.querySelector<HTMLElement>('#n-' + n.id);
      if (!A?.offsetParent || !B?.offsetParent) continue;
      const a = A.getBoundingClientRect(), b = B.getBoundingClientRect();
      const x1 = (a.left + a.width / 2 - tr.left) / z, y1 = (a.bottom - tr.top) / z, x2 = (b.left + b.width / 2 - tr.left) / z, y2 = (b.top - tr.top) / z, m = (y1 + y2) / 2;
      h += `<path class="${(A.classList.contains('done') ? 'on' : '') + (n.reqAny?.includes(r) ? ' alt' : '') + (path?.has(n.id) && path.has(r) ? ' hl' : '')}" d="M${x1} ${y1} C${x1} ${m} ${x2} ${m} ${x2} ${y2}"/>`;
    }
    svg.innerHTML = h;
  };
  useLayoutEffect(draw, [key]);
  useEffect(() => {
    const ro = new ResizeObserver(draw);
    if (treeRef.current) ro.observe(treeRef.current);
    return () => ro.disconnect();
  }, []);
}

type TreeFilter = 'now' | 'all' | 'done';
/** Phones show the tree search from this many visible nodes on. */
const SEARCH_FROM = 15;
const FILTERS: [TreeFilter, 'trfNow' | 'trfAll' | 'trfDone'][] = [['now', 'trfNow'], ['all', 'trfAll'], ['done', 'trfDone']];
// Match the single-branch rules in 05-responsive.css and 31-tablet-layout.css.
const SINGLE_BRANCH = '(max-width: 820px), (min-width: 821px) and (max-width: 959px)';

function useSingleBranch() {
  const [single, setSingle] = useState(() => typeof matchMedia === 'function' && matchMedia(SINGLE_BRANCH).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const list = matchMedia(SINGLE_BRANCH);
    const update = () => setSingle(list.matches);
    update();
    list.addEventListener?.('change', update);
    return () => list.removeEventListener?.('change', update);
  }, []);
  return single;
}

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

export function Tree() {
  const isWide = useWide();
  const singleBranch = useSingleBranch();
  // Phones start on what can be bought now, or on everything while nothing can be bought yet (early game), so the
  // tab never opens on an empty list (#318). Wide screens show everything, as before.
  const [filterPick, setFilter] = useState<TreeFilter | null>(null);
  const [phoneDefault] = useState<TreeFilter>(() => (TREE.some(n => nodeShown(game.s, n) && nodeStatus(game.s, n) === 'ready') ? 'now' : 'all'));
  const filter = filterPick ?? (isWide ? 'all' : phoneDefault);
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
  const doneKey = useS(s => s.done.join(','));
  const ready = useS(s => BRANCHES.map((_, c) => TREE.filter(n => n.col === c && nodeStatus(s, n) === 'ready').length).join(','));
  const counts = ready.split(',').map(Number);
  const readyTotal = counts.reduce((a, b) => a + b, 0);
  const allVisible = TREE.filter(n => nodeStatus(game.s, n) !== 'locked' && nodeShown(game.s, n));
  // Pages group branches (4 per page); a page shows up once one of its nodes is visible.
  const pages = TREE_PAGES.map((cols, i) => ({ i, cols: cols.filter(c => allVisible.some(n => n.col === c)) })).filter(p => p.cols.length);
  const page = pages.find(p => p.cols.includes(selectedBranch)) ?? pages[0];
  const branches = page?.cols ?? [];
  const allBranches = pages.flatMap(p => p.cols);
  // On opening the phone tree, use the first branch with ready research if the current page has none.
  useLayoutEffect(() => {
    if (isWide || filter !== 'now' || branches.some(c => counts[c] > 0)) return;
    const firstReadyBranch = allBranches.find(c => counts[c] > 0);
    if (firstReadyBranch !== undefined) ui(s => { s.br = firstReadyBranch; });
  }, []);
  const activeBranches = isWide ? branches : allBranches;
  const scopeNodes = isWide ? allVisible.filter(n => branches.includes(n.col)) : allVisible;
  const lang = li();
  const matches = (n: TreeNode) => treeMatch(nodeStatus(game.s, n), n, filter, query, lang);
  const allMatched = scopeNodes.filter(matches);
  const visibleNodes = isWide ? allMatched : allMatched.filter(n => branches.includes(n.col));
  const matchCount = (c: number) => allMatched.filter(n => n.col === c).length;
  const br = activeBranches.includes(selectedBranch) ? selectedBranch : activeBranches[0];
  const empty = singleBranch ? matchCount(br) === 0 : visibleNodes.length === 0;
  // When the filter, search query, or unlocked set changes and the open branch has no match, jump to the first branch that has one.
  // Do not depend on `br` so manually tapping an empty branch chip stays on that branch instead of snapping back.
  const firstWithMatch = activeBranches.find(c => matchCount(c) > 0);
  useEffect(() => {
    if (firstWithMatch !== undefined && matchCount(br) === 0) ui(s => { s.br = firstWithMatch; });
  }, [filter, query, doneKey]);
  // Rows with nothing visible yet collapse, so the tree has no empty gaps (row 1 holds the branch headers).
  const rows = [...new Set(visibleNodes.map(n => n.row))].sort((a, b) => a - b);
  const treeRef = useRef<HTMLDivElement>(null), svgRef = useRef<SVGSVGElement>(null);
  // Highlight: hover or keyboard focus shows a node's whole prerequisite path; a tap pins it (touch has no hover).
  const [hover, setHover] = useState<string | null>(null);
  const [pin, setPin] = useState<string | null>(null);
  const [jump, setJump] = useState<string | null>(null);
  const active = pin ?? hover;
  const path = active ? pathOf(active) : null;
  useTreeLines(treeRef, svgRef, doneKey + '|' + br + '|' + (page?.i ?? 0) + '|' + prefs.value.lang + '|' + uiScale.value + '|' + (active ?? ''), path);
  const jumpTo = (id: string) => { ui(s => { s.br = NODE[id].col; }); setPin(id); setJump(id); };
  useEffect(() => {
    if (!jump) return;
    const el = document.getElementById('n-' + jump) as HTMLButtonElement | null;
    if (!el?.offsetParent) return;
    el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    el.focus({ preventScroll: true });
    setJump(null);
  }, [jump, selectedBranch, doneKey]);
  const legend = (
    <div class="legend">
      <span><i style={{ borderColor: 'var(--or)', background: 'var(--orS)' }} />{t('lgReady')}</span>
      <span><i style={{ borderColor: 'var(--acc)' }} />{t('lgAvail')}</span>
      <span><i style={{ borderColor: 'var(--line)', borderStyle: 'dashed' }} />{t('lgNeed')}</span>
      <span><i style={{ borderColor: 'var(--acc)', background: 'var(--accS)' }} />{t('lgDone')}</span>
      <span><i class="lg-alt" />{t('lgAlt')}</span>
    </div>
  );
  const phoneFilterActive = query.trim().length > 0 || filter !== phoneDefault;
  const showSearch = isWide || query.length > 0 || allVisible.length >= SEARCH_FROM;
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
    <ReadyLine readyTotal={readyTotal} onGo={id => {
      if (!treeMatch(nodeStatus(game.s, NODE[id]), NODE[id], filter, query, lang)) { setFilter('all'); setQuery(''); }
      jumpTo(id);
    }} />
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
      {/* Wide screens: pages, status filter and search share one row above the tree. */}
      <div class="tree-bar">
      {isWide && pages.length > 1 && (
        <div class="tpages" role="tablist" aria-label={t('tree')} onKeyDown={onTablistKey}>
          {pages.map(p => {
            const n = p.cols.reduce((a, c) => a + counts[c], 0);
            return (
              <button key={p.i} role="tab" aria-selected={p.i === page.i} tabIndex={p.i === page.i ? 0 : -1} onClick={() => ui(s => { s.br = p.cols[0]; })}>
                {t((['tpMain', 'tpBack', 'tpQuantum'] as const)[p.i])}{n ? <span class="dot-in">{n}</span> : null}
              </button>
            );
          })}
        </div>
      )}
      {isWide && filterControls}
      </div>
      <div class="brsel">
        {(isWide ? branches : allBranches).map(i => (
          <button key={i} aria-pressed={i === br} onClick={() => ui(s => { s.br = i; })}>{BRANCHES[i][li()][0]}{counts[i] ? ` (${counts[i]})` : ''}</button>
        ))}
      </div>
      {empty && <p class="hint tree-none">{t('trfNone')}</p>}
      <div class="tscroll">
        <div class="tree" ref={treeRef} style={{ '--branch-count': branches.length }} onKeyDown={e => { if (e.key === 'Escape') setPin(null); }}>
          <svg ref={svgRef} />
          {/* A branch header only over nodes: an empty one reads as a branch with nothing in it. */}
          {branches.filter(i => matchCount(i) > 0).map(i => (
            <div key={'h' + i} class={'bh' + (i !== br ? ' off' : '')} style={{ gridColumn: branches.indexOf(i) + 1, gridRow: 1 }}>
              {BRANCHES[i][li()][0]}<small>{BRANCHES[i][li()][1]}</small>
            </div>
          ))}
          {visibleNodes.map(n => <Node key={n.id} n={n} hidden={n.col !== br} col={branches.indexOf(n.col)} row={rows.indexOf(n.row) + 2}
            mark={!path ? '' : n.id === active ? 'focus' : path.has(n.id) ? 'path' : 'dim'}
            onFocusNode={setHover} onPin={id => setPin(p => (p === id ? null : id))} onJump={jumpTo} />)}
        </div>
      </div>
    </section>
  );
}
