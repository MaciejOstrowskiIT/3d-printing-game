import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CLIENT } from '../../../content/clients';
import { STORY_MSG } from '../../../content/story';
import { MARKET_EVENT } from '../../../content/events';
import { autobuyOn } from '../../../systems/filament';
import { clearAllNotes, clearNote, game, hideNoteToast, inbox, noteToasts, pushNote, useS, type Note } from '../../store';
import { dict, fmt, li, localTime, t } from '../../i18n';
import { NOTE_TARGETS } from '../../noteTargets';
import { NOTIFICATION_KINDS, notifications, powerPercent, weakPower, type NotificationKind } from '../../notifications';
import { AttentionCards, HoldContext, type HoldControl } from './attention';
import { popHandlers, type PopControl } from './chip';
import { openHudPanel } from './goTo';
import { HudIcon } from './icons';
import { uiZoomFactor } from '../../uiScale';

function openNote(note: Note) {
  hideNoteToast(note.key);
  if (!note.target) {
    openHudPanel('notif');
    return;
  }
  NOTE_TARGETS[note.target].go();
}

/** The HUD button between the resource chips and the tabs: a count of open notifications; hover or tap opens the panel. */
export function NotificationsButton({ pop }: { pop: PopControl }) {
  const urgent = useS(s => notifications(s).some(n => n.urgent));
  const count = inbox.value.length;
  return (
    <div data-pop="notif" class={'chip has-pop notif' + (urgent ? ' urgent' : '') + (count ? ' some' : '')} {...popHandlers(pop, 'notif')}>
      <small>{t('notifTitle')}</small>
      <b><span aria-hidden="true">🔔</span> <span class="notif-count">{fmt(count)}</span></b>
    </div>
  );
}

/** Content of the panel: what needs a decision right now (order, message, offer, breakdown, filament), and below it the
 *  notifications received so far. Those stay until the player clears them here. */
export function NotificationPanel({ close }: { close: () => void }) {
  const live = useS(s => notifications(s).some(n => n.kind !== 'power'));
  const weak = useS(s => weakPower(s));
  const list = inbox.value;
  // Rows already on screen stay put while the panel is open: a notification that arrives meanwhile would push every row
  // down under the pointer (#575). It waits behind the "New" button in the header row instead, which takes no new space.
  const [shown, setShown] = useState(() => new Set(list.map(n => n.key)));
  const rows = list.filter(n => shown.has(n.key));
  const waiting = list.length - rows.length;
  const showAll = () => setShown(new Set(list.map(n => n.key)));
  // Nothing on screen to push: show what arrived right away.
  useEffect(() => { if (!rows.length && waiting) showAll(); });
  // "Needs attention" holds still in the same way: its cards keep their slots, new ones wait behind their own button.
  const anyNow = live || weak;
  const [nowShown, setNowShown] = useState(anyNow);
  const [epoch, setEpoch] = useState(0);
  const [waitingNow, setWaitingNow] = useState<string[]>([]);
  const hold = useMemo<HoldControl>(() => ({
    epoch,
    report: (id, on) => setWaitingNow(ids => (on === ids.includes(id) ? ids : on ? [...ids, id] : ids.filter(x => x !== id))),
  }), [epoch]);
  const showNow = () => { setNowShown(anyNow); setEpoch(e => e + 1); };
  // Always waits, even with nothing below: on phones the panel sits on the bottom edge, so a taller panel moves its top.
  const nowButton = waitingNow.length > 0 && <button type="button" class="notif-show-new" title={t('notifShowNewNow', fmt(waitingNow.length))}
    aria-label={`${t('notifNew', fmt(waitingNow.length))} · ${t('notifNow')}`} onClick={showNow}>
    {t('notifNew', fmt(waitingNow.length))}
  </button>;
  return (
    <section class="pop-body notif-panel">
      <h2>{t('notifTitle')}</h2>
      {nowShown && <div class="notif-head notif-now-head">
        <h3 class="notif-sub">{t('notifNow')}</h3>
        {nowButton}
      </div>}
      <HoldContext.Provider value={hold}>
        <AttentionCards close={close} hidden={!nowShown} />
      </HoldContext.Provider>
      <div class="notif-head">
        <h3 class="notif-sub">{t('notifReceived')}</h3>
        {!nowShown && nowButton}
        {waiting > 0 && rows.length > 0 && <button type="button" class="notif-show-new" title={t('notifShowNew', fmt(waiting))} onClick={showAll}>
          {t('notifNew', fmt(waiting))}
        </button>}
        {list.length > 0 && <button type="button" class="notif-clear-all" onClick={clearAllNotes}>{t('notifClearAll')}</button>}
      </div>
      {list.length === 0
        ? <p class="hint empty-hint">{t('notifNone')}</p>
        : <ul class="notif-list">
            {(rows.length ? rows : list).map(n => {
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
    case 'story': {
      if (id.startsWith('story:client:')) {
        const c = CLIENT[s.clientNote?.id ?? id.split(':')[2]];
        return { title: t('toastStory'), body: c ? c.name[li()] : '' };
      }
      const m = STORY_MSG[s.msg ?? ''];
      return { title: t('toastStory'), body: m ? m.from[li()] : '' };
    }
    case 'order': return { title: t('toastOrder'), body: s.ord ? t('oFrom', dict().clients[s.ord.c]) : '' };
    case 'daily': return { title: t('toastDaily'), body: t('dTitle') };
    case 'market': return { title: t('toastMarket'), body: s.mev ? MARKET_EVENT[s.mev.id]?.name[li()] ?? '' : '' };
    case 'breakdown': return { title: t('toastBreakdown'), body: t('toastBreakdownRate', Math.round(s.brk * 100)) };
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

function toastAnnouncement(note: Note): string {
  const title = note.title.trim();
  const body = note.body.trim();
  if (title && body && title !== body) return `${title}: ${body}`;
  return body || title;
}

/** Dismiss with the close button or optional sideways swipe, or activate to open its destination. Hiding it keeps the inbox entry. */
function NoteToast({ note }: { note: Note }) {
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; id: number } | null>(null);
  const moved = useRef(false);
  const out = Math.abs(dx) > 90;
  const target = note.target ? NOTE_TARGETS[note.target] : null;
  const goLabel = target ? target.label[li()] : null;
  const goShort = target ? target.short[li()] : null;
  const descriptionId = goLabel ? `note-toast-action-${note.key}` : undefined;
  return (
    <div class={'note-toast' + (note.goalCelebration ? ' goal-celebration-toast' : '') + (note.target ? ' has-target' : '')}
      style={{ transform: `translateX(${dx}px)`, opacity: out ? 0.3 : Math.max(0.35, 1 - Math.abs(dx) / 220), transition: start.current ? 'none' : 'transform .2s, opacity .2s' }}
      onPointerDown={e => {
        if ((e.target as HTMLElement | null)?.closest('.note-toast-dismiss')) return;
        start.current = { x: e.clientX, id: e.pointerId };
        moved.current = false;
      }}
      onPointerMove={e => {
        if (!start.current) return;
        const d = (e.clientX - start.current.x) / uiZoomFactor();
        if (Math.abs(d) > 8) {
          if (!moved.current) (e.currentTarget as HTMLElement).setPointerCapture?.(start.current.id);
          moved.current = true;
        }
        setDx(d);
      }}
      onPointerUp={() => { const d = dx; start.current = null; if (Math.abs(d) > 90) hideNoteToast(note.key); else setDx(0); }}
      onPointerCancel={() => { start.current = null; moved.current = false; setDx(0); }}>
      <button type="button" class="note-toast-open" title={goLabel ?? undefined} aria-describedby={descriptionId}
        onClick={e => { if (e.detail !== 0 && moved.current) { moved.current = false; return; } moved.current = false; openNote(note); }}>
        <span class="ach-ico" aria-hidden="true">{note.icon}</span>
        <span class="note-toast-main">
          <span class="note-toast-text"><small>{note.title}</small><b>{note.body}</b></span>
          {goShort && (
            <span class="note-toast-go">
              <span>{goShort}</span>
              <HudIcon name="go" />
            </span>
          )}
        </span>
      </button>
      {descriptionId && <span id={descriptionId} hidden>{goLabel}</span>}
      <button type="button" class="note-toast-dismiss" aria-label={t('toastDismiss')} onClick={() => hideNoteToast(note.key)}>×</button>
    </div>
  );
}

/** New notifications, centred under the HUD bell. Hidden while the panel is open (it shows them already).
 *  The live region stays mounted so the first toast is announced cleanly and only meaningful messages are read. */
export function NoteToasts({ hidden }: { hidden: boolean }) {
  const list = noteToasts.value;
  const lastKey = useRef(0);
  const [announcement, setAnnouncement] = useState({ n: 0, text: '' });
  useEffect(() => {
    const fresh = list.filter(n => n.key > lastKey.current);
    if (!fresh.length) return;
    lastKey.current = Math.max(lastKey.current, ...fresh.map(n => n.key));
    const text = fresh.map(toastAnnouncement).filter(Boolean).join('. ');
    if (text) setAnnouncement(prev => ({ n: prev.n + 1, text }));
  }, [list]);
  return (
    <>
      <div class="sr-only note-toast-announcer" role="status" aria-live="polite" aria-atomic="true">
        {announcement.text && <span key={announcement.n}>{announcement.text}</span>}
      </div>
      {!hidden && list.length > 0 && (
        <div class="note-toasts">{list.map(n => <NoteToast key={n.key} note={n} />)}</div>
      )}
    </>
  );
}
