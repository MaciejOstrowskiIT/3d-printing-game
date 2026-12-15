import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { GOALS } from '../../content/goals';
import styles from '../../styles/13-debug-menu.css?inline';
import { hasDeepLink, matchesQuery, parseDeepLink } from '../debug/deepLink';
import { loadPreset } from '../debug/presets';
import { DEBUG_TABS, GIFTS, TEXT, jumpToGoal, unlockResearch, type DebugTab } from '../debugMenu';
import { debugChangesSaved, debugEdit, debugLoad, debugStep, dialog, screen, setDebugSpeed, useS } from '../store';
import { useModalDialog } from './common';
import { Inspector } from './debug/Inspector';
import { Presets } from './debug/Presets';
import { QaOverlay, QaTools } from './debug/QaTools';
import { TimeControls } from './debug/TimeControls';
import { Triggers } from './debug/Triggers';
import { Unlocks } from './debug/Unlocks';

const SKIPS: [string, number][] = [['+1 min', 60], ['+10 min', 600], ['+1 h', 3600]];
const close = () => { dialog.value = null; };

/** `?debug&preset=…&goal=…&speed=…`: applied once, when the workshop first opens. */
let deepLinkApplied = false;
async function applyDeepLink() {
  const link = parseDeepLink(location.search);
  if (deepLinkApplied || !hasDeepLink(link)) return;
  deepLinkApplied = true;
  if (link.preset) debugLoad(await loadPreset(link.preset));
  if (link.goal !== undefined) debugEdit(s => jumpToGoal(s, link.goal!));
  if (link.speed !== undefined) setDebugSpeed(link.speed);
}

const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

/** Developer tool, opened by the ALPHA badge (or the backtick key) when the link has `?debug`. English only. On the
 *  live game nothing it does is saved (a reload brings back the real save); on staging the changes are saved to the
 *  staging slot. */
export function DebugMenu() {
  const open = dialog.value === 'debug';
  const inGame = screen.value === 'game';
  const ref = useRef<HTMLDialogElement>(null);
  useModalDialog(ref, open);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '`' || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if (dialog.value === 'debug') close();
      else if (dialog.value === null && screen.value === 'game') dialog.value = 'debug';
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => { if (inGame) void applyDeepLink(); }, [inGame]);

  return (
    <>
      <style>{styles}</style>
      <dialog ref={ref} class="modal debug-menu" aria-labelledby="debug-title" onCancel={e => { e.preventDefault(); close(); }}
        onClick={e => { if (e.target === e.currentTarget) close(); }}>
        {open && <DebugBody />}
      </dialog>
      <QaOverlay />
    </>
  );
}

/** Rows that search filters: one action (or a few related controls) each. */
const UNIT = '.debug-row, .insp-row, .debug-snapshot-list li';
const textOf = (el: Element) => [
  el.closest('section[aria-label]')?.getAttribute('aria-label') ?? '',
  el.textContent ?? '',
  ...[...el.querySelectorAll('[aria-label], [placeholder]')].flatMap(c => [c.getAttribute('aria-label') ?? '', c.getAttribute('placeholder') ?? '']),
].join(' ');

function DebugBody() {
  const [tab, setTab] = useState<DebugTab>('basics');
  const [query, setQuery] = useState('');
  const [empty, setEmpty] = useState(false);
  const panels = useRef<HTMLDivElement>(null);
  const searching = query.trim() !== '';

  // Search shows every tab and hides the rows (and parts) without a match; clearing it restores the tab view.
  useLayoutEffect(() => {
    const root = panels.current;
    if (!root) return;
    let shown = 0;
    for (const unit of root.querySelectorAll<HTMLElement>(UNIT)) {
      const hit = !searching || matchesQuery(textOf(unit), query);
      unit.hidden = !hit;
      if (hit) shown++;
    }
    for (const part of root.querySelectorAll<HTMLElement>('section[aria-label]')) {
      part.hidden = searching && !part.querySelector(`:is(${UNIT}):not([hidden])`);
    }
    setEmpty(searching && shown === 0);
  });

  const panel = (id: DebugTab) => ({ role: 'tabpanel' as const, id: `debug-tab-${id}`, 'aria-labelledby': `debug-tabbtn-${id}`, hidden: !searching && tab !== id });

  return (
    <div class="modal-box">
      <div class="ch"><h2 id="debug-title">{TEXT.title}</h2><button autofocus class="x" onClick={close} aria-label={TEXT.close}>×</button></div>
      <p class="hint">{debugChangesSaved ? TEXT.noteStaging : TEXT.note}</p>
      <input type="search" class="debug-search" aria-label={TEXT.search} placeholder={TEXT.searchHint} value={query}
        onInput={e => setQuery(e.currentTarget.value)} />
      <div class="debug-tabs" role="tablist" aria-label={TEXT.tabs} hidden={searching}>
        {DEBUG_TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" id={`debug-tabbtn-${id}`} aria-controls={`debug-tab-${id}`}
            aria-selected={tab === id} class="debug-tab" onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {empty && <p class="hint" role="status">{TEXT.noResults}</p>}
      <div ref={panels}>
        <div {...panel('basics')}><Basics /></div>
        <div {...panel('state')}><Presets /><Inspector /></div>
        <div {...panel('trigger')}><Triggers /></div>
        <div {...panel('time')}><TimeControls /></div>
        <div {...panel('unlock')}><Unlocks /></div>
        <div {...panel('qa')}><QaTools /></div>
      </div>
    </div>
  );
}

function Basics() {
  const goal = useS(s => s.goal);
  const [pick, setPick] = useState(goal);
  return (
    <section aria-label={TEXT.basics}>
      <h3>{TEXT.goal}</h3>
      <div class="debug-row">
        <select aria-label={TEXT.goal} value={pick} onChange={e => setPick(+e.currentTarget.value)}>
          {GOALS.map((g, i) => <option key={i} value={i}>{i}. {g.t[1]}</option>)}
          <option value={GOALS.length}>{GOALS.length}. {TEXT.allDone}</option>
        </select>
        <button class="pbtn" onClick={() => debugEdit(s => jumpToGoal(s, pick))}>{TEXT.jump}</button>
      </div>
      <p class="hint">{TEXT.now(goal)}</p>
      <h3>{TEXT.research}</h3>
      <div class="debug-row">
        <button class="pbtn" onClick={() => debugEdit(s => unlockResearch(s, false))}>{TEXT.earth}</button>
        <button class="pbtn" onClick={() => debugEdit(s => unlockResearch(s, true))}>{TEXT.space}</button>
      </div>
      <h3>{TEXT.resources}</h3>
      <div class="debug-row">
        {GIFTS.map(g => <button key={g.id} class="pbtn" onClick={() => debugEdit(g.give)}>{g.label}</button>)}
      </div>
      <h3>{TEXT.time}</h3>
      <div class="debug-row">
        {SKIPS.map(([label, seconds]) => <button key={seconds} class="pbtn" onClick={() => debugStep(seconds)}>{label}</button>)}
      </div>
    </section>
  );
}
