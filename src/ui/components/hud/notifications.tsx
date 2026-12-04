import { useEffect, useRef, useState } from 'preact/hooks';
import { STORY_MSG } from '../../../content/story';
import { MARKET_EVENT } from '../../../content/events';
import { autobuyOn } from '../../../systems/filament';
import { clearAllNotes, clearNote, game, hideNoteToast, inbox, noteToasts, pushNote, useS, type Note } from '../../store';
import { dict, fmt, li, localTime, t } from '../../i18n';
import { NOTE_TARGETS } from '../../noteTargets';
import { NOTIFICATION_KINDS, notifications, powerPercent, weakPower, type NotificationKind } from '../../notifications';
import { Events } from '../workshop/events';
import { popHandlers, type PopControl } from './chip';
import { openHudPanel } from './goTo';
import { HudIcon } from './icons';
import { useToastAnchor } from './toastAnchor';

function openNote(note: Note) {
  if (!note.target) {
    openHudPanel('notif');
    return;
  }
  NOTE_TARGETS[note.target].go();
  hideNoteToast(note.key);
}

/** The HUD button between the resource chips and the tabs: a count of open notifications; hover or tap opens the panel. */
export function NotificationsButton({ pop }: { pop: PopControl }) {
  const urgent = useS(s => notifications(s).some(n => n.urgent));
  const count = inbox.value.length;
  return (
    <div data-pop="notif" class={'chip has-pop notif' + (urgent ? ' urgent' : '') + (count ? ' some' : '')} {...popHandlers(pop, 'notif')}>
      <small>{t('notifTitle')}</small>
      <b><span aria-hidden="true">🔔</span> {fmt(count)}</b>
    </div>
  );
}

/** Content of the panel: what needs a decision right now (order, message, offer, breakdown, filament), and below it the
 *  notifications received so far. Those stay until the player clears them here. */
export function NotificationPanel({ close }: { close: () => void }) {
  const live = useS(s => notifications(s).some(n => n.kind !== 'power'));
  const power = useS(s => weakPower(s) ? powerPercent(s) : null);
  const list = inbox.value;
  return (
    <section class="pop-body notif-panel">
      <h2>{t('notifTitle')}</h2>
      {(live || power !== null) && <h3 class="notif-sub">{t('notifNow')}</h3>}
      {live && <Events panel />}
      {power !== null && <div class="ev bad">
        <div class="evt"><b>{t('power')}</b><p>{t('enLow', power)}</p></div>
        <div class="evb"><button onClick={() => { close(); NOTE_TARGETS.power.go(); }}>{t('notifOpenPower')}</button></div>
      </div>}
      <div class="notif-head">
        <h3 class="notif-sub">{t('notifReceived')}</h3>
        {list.length > 0 && <button type="button" class="notif-clear-all" onClick={clearAllNotes}>{t('notifClearAll')}</button>}
      </div>
      {list.length === 0
        ? <p class="hint empty-hint">{t('notifNone')}</p>
        : <ul class="notif-list">
            {list.map(n => {
              const content = <>
                <span class="ach-ico" aria-hidden="true">{n.icon}</span>
                <span class="notif-text" id={n.target ? `notif-text-${n.key}` : undefined}><b>{n.body || n.title}</b><small>{n.title} · {localTime(n.at)}</small></span>
              </>;
              return (
                <li key={n.key}>
                  {n.target
                    ? <button type="button" class="notif-go" aria-label={NOTE_TARGETS[n.target].label[li()]}
                        aria-describedby={`notif-text-${n.key}`} onClick={() => { close(); openNote(n); }}>
                        {content}<HudIcon name="go" />
                      </button>
                    : content}
                  <button type="button" class="notif-clear" aria-label={t('notifDismiss')} onClick={() => clearNote(n.key)}>×</button>
                </li>
              );
            })}
          </ul>}
    </section>
  );
}

/** What a toast says for a notification that just arrived. */
function describe(kind: NotificationKind, id: string): { title: string; body: string } {
  const s = game.s;
  switch (kind) {
    case 'story': { const m = STORY_MSG[s.msg ?? '']; return { title: t('toastStory'), body: m ? m.from[li()] : '' }; }
    case 'order': return { title: t('toastOrder'), body: s.ord ? t('oFrom', dict().clients[s.ord.c]) : '' };
    case 'daily': return { title: t('toastDaily'), body: t('dTitle') };
    case 'market': return { title: t('toastMarket'), body: s.mev ? MARKET_EVENT[s.mev.id]?.name[li()] ?? '' : '' };
    case 'breakdown': return { title: t('toastBreakdown'), body: t('brkTitle') };
    case 'filament': return {
      title: t('toastFilament'),
      body: t(autobuyOn(s) ? 'toastFilAuto' : id.endsWith(':out') ? 'toastFilOut' : 'toastFilLow'),
    };
    case 'power': return { title: t('power'), body: t('enLow', powerPercent(s)) };
  }
}

/** Shows a toast when a new notification arrives, so the page itself never has to move. What was already open when
 *  the game loaded is not news. Renders nothing. */
export function NotificationToasts() {
  const items = useS(notifications);
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    // Already open when the game loaded: kept in the panel, but not announced.
    const silent = seen.current === null;
    for (const { kind, id, target } of items) {
      if (seen.current?.has(id)) continue;
      pushNote({ icon: NOTIFICATION_KINDS[kind].icon, target, ...describe(kind, id) }, silent);
    }
    seen.current = new Set(items.map(i => i.id)); // a notification that goes away and comes back is news again
  }, [items]);
  return null;
}

/** Swipe sideways to hide a toast, or activate it to open its destination. Hiding it keeps the inbox entry. */
function NoteToast({ note }: { note: Note }) {
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; id: number } | null>(null);
  const moved = useRef(false);
  const out = Math.abs(dx) > 90;
  const goLabel = note.target ? NOTE_TARGETS[note.target].label[li()] : null;
  return (
    <div class={'note-toast' + (note.goalCelebration ? ' goal-celebration-toast' : '') + (note.target ? ' has-target' : '')} role="button" tabIndex={0}
      style={{ transform: `translateX(${dx}px)`, opacity: out ? 0.3 : Math.max(0.35, 1 - Math.abs(dx) / 220), transition: start.current ? 'none' : 'transform .2s, opacity .2s' }}
      onPointerDown={e => { start.current = { x: e.clientX, id: e.pointerId }; moved.current = false; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); }}
      onPointerMove={e => { if (!start.current) return; const d = e.clientX - start.current.x; if (Math.abs(d) > 8) moved.current = true; setDx(d); }}
      onPointerUp={() => { const d = dx; start.current = null; if (Math.abs(d) > 90) hideNoteToast(note.key); else setDx(0); }}
      onPointerCancel={() => { start.current = null; setDx(0); }}
      onClick={() => { if (!moved.current) openNote(note); }}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openNote(note); } }}>
      <span class="ach-ico" aria-hidden="true">{note.icon}</span>
      <span class="note-toast-text"><small>{note.title}</small><b>{note.body}</b></span>
      {goLabel && <span class="note-toast-go"><span>{goLabel}</span><HudIcon name="go" /></span>}
    </div>
  );
}

/** New notifications, centred under the HUD bell. Hidden while the panel is open (it shows them already). */
export function NoteToasts({ hidden }: { hidden: boolean }) {
  const list = noteToasts.value;
  useToastAnchor(hidden ? 0 : list.length);
  if (hidden || !list.length) return null;
  return <div class="note-toasts" aria-live="polite">{list.map(n => <NoteToast key={n.key} note={n} />)}</div>;
}
