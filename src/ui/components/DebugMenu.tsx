import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { formatResourceTile } from '../debug/inspector';
import { GOALS } from '../../content/goals';
import { fleetSize } from '../../systems/fleet';
import styles from '../../styles/13-debug-menu.css?inline';
import { DebugCommandRegistry, type DebugCommand, type DebugView } from '../debug/commands';
import { hasDeepLink, parseDeepLink } from '../debug/deepLink';
import { loadPreset } from '../debug/presets';
import { DEBUG_TABS, TEXT, jumpToGoal } from '../debugMenu';
import { debugChangesSaved, debugEdit, debugLoad, debugSpeed, dialog, screen, setDebugSpeed, useDisplayS } from '../store';
import { useModalDialog } from './common';
import { ActivityLog } from './debug/ActivityLog';
import { CommandContext } from './debug/Command';
import { Overview } from './debug/Overview';
import { Inspector } from './debug/Inspector';
import { Presets } from './debug/Presets';
import { QaOverlay, QaTools } from './debug/QaTools';
import { TimeControls } from './debug/TimeControls';
import { Triggers } from './debug/Triggers';
import { Unlocks } from './debug/Unlocks';

const COPY = {
  brand: 'PrintEmpire',
  devtools: 'DevTools',
  subtitle: 'Game development & QA console',
  debugSections: 'Debug sections',
  workspace: 'Workspace',
  testing: 'Testing',
  breadcrumb: 'DevTools /',
  cancel: 'Cancel',
  confirm: 'Confirm',
  searchCommands: 'Search commands',
  searchHint: 'Search commands…',
  searchShortcut: 'Ctrl K',
  commands: 'Commands',
  noMatchingCommands: 'No matching commands.',
};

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

const sessionSlot = debugChangesSaved ? 'Staging save slot' : 'Game save slot';
const environment = debugChangesSaved ? 'STAGING' : import.meta.env.MODE === 'qa' ? 'QA'
  : import.meta.env.DEV ? 'DEV' : 'LIVE';

function ResourceBar() {
  const s = useDisplayS(state => ({
    balance: state.zl, printers: fleetSize(state), inventory: state.inv, compute: state.ops, rep: state.rep, goal: state.goal,
  }));
  const stats = [
    ['Balance', `${formatResourceTile(s.balance)} zł`],
    ['Printers (total)', formatResourceTile(s.printers)],
    ['Inventory', formatResourceTile(s.inventory)],
    ['Compute', formatResourceTile(s.compute)],
    ['Reputation', formatResourceTile(s.rep)],
    ['Current goal', s.goal < GOALS.length ? `#${s.goal} / ${GOALS.length}` : `Complete · ${GOALS.length}`],
  ];
  return <dl class="debug-stats">{stats.map(([label, value]) => <div key={label}>
    <dt>{label}</dt><dd>{value}</dd>
  </div>)}</dl>;
}

interface Confirmation { command: DebugCommand; accept: () => void; origin: HTMLElement | null }

function DebugBody() {
  const [registry] = useState(() => new DebugCommandRegistry());
  const [view, setView] = useState<DebugView>('overview');
  const [target, setTarget] = useState<string>();
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const content = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const speed = debugSpeed.value;
  const playback = speed ? `Running ×${speed}` : 'Paused';
  const confirm = (command: DebugCommand, accept: () => void) => {
    const origin = document.activeElement;
    setConfirmation({ command, accept, origin: origin instanceof HTMLElement ? origin : null });
  };
  const dismiss = (accept: boolean) => {
    if (!confirmation) return;
    setConfirmation(undefined);
    // Restore the invoking control after the background becomes interactive again.
    const { origin } = confirmation;
    requestAnimationFrame(() => { if (origin?.isConnected && !document.querySelector('.debug-confirm')) origin.focus(); });
    if (accept) confirmation.accept();
  };

  const navigate = (next: DebugView, field?: string) => {
    if (!field && content.current) content.current.scrollTop = 0;
    setView(next);
    setTarget(field);
  };

  useLayoutEffect(() => {
    if (!target) return;
    document.getElementById(target)?.focus();
    setTarget(undefined);
  }, [target, view]);
  useLayoutEffect(() => { if (confirmation) cancel.current?.focus(); }, [confirmation]);

  const activate = (command: DebugCommand) => {
    if (command.field) {
      command.reveal?.();
      navigate(command.view, command.field);
    } else if (command.risk === 'destructive') {
      confirm(command, () => { void registry.run(command.id, true); });
    } else {
      void registry.run(command.id);
    }
  };

  return <CommandContext.Provider value={{ registry, confirm }}>
    <div class="modal-box debug-shell" onKeyDown={e => {
      if (e.key === 'Escape' && confirmation) {
        e.preventDefault();
        e.stopPropagation();
        dismiss(false);
      }
    }}>
      <div class="debug-layout" inert={!!confirmation}>
        <header class="debug-header">
          <span class="debug-mark" aria-hidden="true">›_</span>
          <div class="debug-brand">
            <h2 id="debug-title">{COPY.brand} <span class="debug-accent">{COPY.devtools}</span></h2>
            <span class="debug-hint">{COPY.subtitle}</span>
          </div>
          <span class="debug-tag">{environment}</span>
          <CommandSearch registry={registry} input={search} activate={activate} />
          <button type="button" class="debug-close" autofocus aria-label={TEXT.close} onClick={close}>×</button>
        </header>
        <ResourceBar />
        <div class="debug-work">
          <nav class="debug-tabs" role="tablist" aria-label={COPY.debugSections}>
            <span class="debug-eyebrow" aria-hidden="true">{COPY.workspace}</span>
            {DEBUG_TABS.map(([id, label, icon], index) => <div class="debug-tab-item" key={id} role="presentation">
              {id === 'qa' && <span class="debug-eyebrow" aria-hidden="true">{COPY.testing}</span>}
              <button type="button" role="tab" id={`debug-tabbtn-${id}`} aria-controls={`debug-tab-${id}`}
                aria-selected={view === id} tabIndex={view === id ? 0 : -1} class="debug-tab" onClick={() => navigate(id)}
                onKeyDown={e => {
                  const direction = ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : 0;
                  if (!direction && e.key !== 'Home' && e.key !== 'End') return;
                  e.preventDefault();
                  const next = DEBUG_TABS[e.key === 'Home' ? 0 : e.key === 'End' ? DEBUG_TABS.length - 1
                    : (index + direction + DEBUG_TABS.length) % DEBUG_TABS.length][0];
                  navigate(next);
                  document.getElementById(`debug-tabbtn-${next}`)?.focus();
                }}><i aria-hidden="true">{icon}</i>{label}</button>
            </div>)}
            <div class="debug-sidebar-status"><span class="debug-dot" />{playback}<br />{sessionSlot}</div>
          </nav>
          <div class="debug-main" ref={content}>
            {DEBUG_TABS.map(([id, label, , description]) => <div key={id} role="tabpanel" id={`debug-tab-${id}`}
              aria-labelledby={`debug-tabbtn-${id}`} hidden={view !== id}>
              <div class="debug-heading">
                <div class="debug-crumb">{COPY.breadcrumb} {label}</div>
                <h2 id={`debug-tab-${id}-heading`} tabIndex={-1}>{label}</h2><p>{description}</p>
              </div>
              {id === 'overview' && <Overview openState={() => navigate('state', 'debug-tab-state-heading')} openQa={() => navigate('qa', 'debug-tab-qa-heading')} />}
              {id === 'state' && <div class="debug-cols"><Inspector><Presets /></Inspector></div>}
              {id === 'events' && <Triggers />}
              {id === 'simulation' && <TimeControls />}
              {id === 'unlocks' && <Unlocks />}
              {id === 'qa' && <QaTools />}
            </div>)}
          </div>
        </div>
        <ActivityLog />
        <footer class="debug-footer"><span><span class="debug-dot" />{sessionSlot}</span><span>{playback}</span></footer>
      </div>
      {confirmation && <div class="debug-confirm" role="alertdialog" aria-modal="true" aria-labelledby="debug-confirm-title">
        <div>
          <h3 id="debug-confirm-title">{confirmation.command.label}?</h3>
          <p>{confirmation.command.confirmation ?? 'This action changes game progress.'}</p>
          <div class="debug-row">
            <button type="button" ref={cancel} onClick={() => dismiss(false)}>{COPY.cancel}</button>
            <button type="button" class="debug-danger" onClick={() => dismiss(true)}>{COPY.confirm}</button>
          </div>
        </div>
      </div>}
    </div>
  </CommandContext.Provider>;
}

function CommandSearch({ registry, input, activate }: {
  registry: DebugCommandRegistry;
  input: { current: HTMLInputElement | null };
  activate: (command: DebugCommand) => void;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const field = input.current;
    const modal = field?.closest('dialog');
    const onShortcut = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'k' || field?.closest('[inert]')) return;
      e.preventDefault();
      e.stopPropagation();
      field?.focus();
      field?.select();
      setOpen(true);
      setIndex(0);
    };
    modal?.addEventListener('keydown', onShortcut);
    return () => modal?.removeEventListener('keydown', onShortcut);
  }, [input]);
  const results = open ? registry.search(query) : [];
  const selected = Math.min(index, results.length - 1);
  const choose = (command: DebugCommand) => {
    if (command.unavailableReason && !command.field) return;
    setOpen(false);
    setQuery('');
    activate(command);
  };
  const move = (offset: number) => {
    if (!results.length) return;
    const next = (selected + offset + results.length) % results.length;
    setIndex(next);
    document.getElementById(`debug-result-${next}`)?.scrollIntoView?.({ block: 'nearest' });
  };

  return <div class="debug-command-search" onBlur={e => {
    if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
  }}>
    <input ref={input} type="search" role="combobox" aria-label={COPY.searchCommands} placeholder={COPY.searchHint}
      autocomplete="off" aria-expanded={open} aria-controls="debug-search-results"
      aria-activedescendant={selected >= 0 ? `debug-result-${selected}` : undefined} value={query}
      onFocus={() => { setOpen(true); setIndex(0); }}
      onInput={e => { setQuery(e.currentTarget.value); setIndex(0); setOpen(true); }}
      onKeyDown={e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (!open) { setOpen(true); setIndex(0); }
          else move(e.key === 'ArrowDown' ? 1 : -1);
        } else if (e.key === 'Enter' && results[selected]) {
          e.preventDefault();
          choose(results[selected]);
        }
      }} />
    <kbd aria-hidden="true">{COPY.searchShortcut}</kbd>
    <div class="debug-search-results" id="debug-search-results" role="listbox" aria-label={COPY.commands} hidden={!open}>
      {results.map((command, i) => <div key={command.id} id={`debug-result-${i}`} role="option"
        aria-selected={i === selected} aria-disabled={!!command.unavailableReason && !command.field}
        onMouseDown={e => e.preventDefault()} onClick={() => choose(command)}>
        <strong>{command.label}</strong><small>{DEBUG_TABS.find(([id]) => id === command.view)?.[1]} · {command.category}</small>
        {command.unavailableReason && <small>{command.unavailableReason}</small>}
      </div>)}
      {!results.length && <p role="status">{COPY.noMatchingCommands}</p>}
    </div>
  </div>;
}
