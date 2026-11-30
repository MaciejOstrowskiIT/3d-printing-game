import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { BAL } from '../../../content/balance';
import { CLIENT } from '../../../content/clients';
import { MODEL } from '../../../content/models';
import type { GameState } from '../../../core/state';
import { clientOf, clientRep } from '../../../systems/clients';
import { orderModels } from '../../../systems/orders';
import { dailyRescueOffered } from '../../../systems/rewarded/dailyRescue';
import { count, clock, dict, fmt, li, money, reducedMotion, t } from '../../i18n';
import { notifications } from '../../notifications';
import { platform } from '../../platform';
import { act, game, mobileView, ui, useS } from '../../store';
import { Meter } from '../common';
import { RewardedButton } from '../RewardedOffer';
import { WeeklyChallenges } from './weekly';

/** Special orders start at goal 3 (systems/orders.ts) and the order of the day at `BAL.dailyFromGoal`. */
export const ordersShown = (s: GameState) => s.ph === 1 && s.goal >= Math.min(3, BAL.dailyFromGoal);

/** Wide screens (desktop, tablet) show the card at the top of the Workshop; on a phone it sits above the whole page.
 *  Same breakpoint as the phone rules in the stylesheets (max-width: 820px). */
const WIDE = '(min-width: 821px)';
const wide = () => typeof matchMedia !== 'function' || matchMedia(WIDE).matches;
/** Whether the screen is wide; follows the window as it is resized or rotated. */
export function useWide() {
  const [on, setOn] = useState(wide);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const list = matchMedia(WIDE);
    const update = () => setOn(list.matches);
    update();
    list.addEventListener?.('change', update);
    return () => list.removeEventListener?.('change', update);
  }, []);
  return on;
}

/** An offer this close to running out gets the urgent highlight. */
export const URGENT_SECONDS = 15;

/** Bumped to bring the Orders card into view and highlight it (a toast or a panel entry was clicked); the card
 *  sets it back to 0 once it has done so. */
export const ordersFocus = signal(0);

/** Opens the Workshop (Production view on a phone) and scrolls to the Orders card. */
export function showOrdersCard() {
  ui(s => { s.tab = 'w'; });
  mobileView.value = 'p';
  ordersFocus.value++;
}

/** Stopwatch badge: m:ss left, turns from orange to red as time runs out and pulses in the last seconds. */
function Countdown({ left, total }: { left: number; total: number }) {
  const sec = Math.max(0, Math.ceil(left));
  const frac = total > 0 ? Math.min(1, Math.max(0, left / total)) : 0;
  return (
    <div class={'countdown' + (sec <= URGENT_SECONDS ? ' urgent' : '')} role="timer" aria-label={`${t('timeLeft')}: ${clock(sec)}`} style={{ '--t': Math.round(frac * 1000) / 1000 }}>
      <span aria-hidden="true">⏱</span> <b>{clock(sec)}</b>
    </div>
  );
}

/** A button that shows only its icon in a narrow card; the label stays its accessible name. */
const IconButton = ({ icon, label, main, disabled, onClick }: { icon: string; label: string; main?: boolean; disabled?: boolean; onClick: () => void }) => (
  <button class={main ? 'btn-main' : undefined} disabled={disabled} onClick={onClick}>
    <span class="ord-bi" aria-hidden="true">{icon}</span><span class="ord-bl">{label}</span>
  </button>
);

/** One order row. Every state fills the same slots, and the row has a fixed height, so switching
 *  between offer, progress and empty never moves the page. `detail` is the second line on desktop, `short` the only
 *  summary in a narrow card. */
function Row({ kind, state, icon, title, tag, detail, short, meter, side, children }: {
  kind: string; state: string; icon: string; title: string; tag?: string; detail: string; short: ComponentChildren;
  meter?: number; side?: ComponentChildren; children?: ComponentChildren;
}) {
  return (
    <div class={`ord-row ${kind} ${state}`} role="group" aria-label={title} data-state={state.split(' ')[0]}>
      <span class="ord-ico" aria-hidden="true">{icon}</span>
      <div class="ord-main">
        <p class="ord-l1"><b>{title}</b>{tag && <span class="ord-tag">{tag}</span>}</p>
        <p class="ord-l2 ord-long" title={detail}>{detail}</p>
        <p class="ord-l2 ord-short" title={`${title}\n${detail}`}>{short}</p>
        <div class="ord-meter">{meter !== undefined && <Meter tone="or" pct={meter} />}</div>
      </div>
      <div class="ord-side">{side}</div>
      <div class="ord-act">{children}</div>
    </div>
  );
}

/** Special order: an offer to accept or decline, the accepted order filling up, or the wait for the next client. */
function SpecialOrderRow() {
  const o = useS(s => (s.ord ? { ...s.ord, rep: clientRep(s, clientOf(s.ord.c).id) } : null));
  const next = useS(s => (s.ord ? 0 : Math.max(0, Math.ceil(s.ordT))));
  if (!o) {
    const detail = next > 0 ? t('ordersNextIn', clock(next)) : t('ordersWait');
    return <Row kind="special" state="empty" icon="📦" title={t('ordersSpecial')} tag={t('ordersNext')} detail={detail}
      short={<><b>{t('ordersNext')}</b>{next > 0 && <> · {clock(next)}</>}</>} />;
  }
  const client = clientOf(o.c);
  const title = t('oFrom', dict().clients[o.c] ?? client.name[li()]);
  const repTag = t('clientRep', o.rep, BAL.clientMaxRep);
  const acceptedModels = orderModels(game.s, o).map(id => MODEL[id]?.name[li()] ?? id).join(', ');
  if (!o.acc) {
    const urgent = o.offer <= URGENT_SECONDS;
    return (
      <Row kind="special" state={'offer' + (urgent ? ' urgent' : '')} icon="📦" title={title} tag={`${repTag} · ${t('ordersWaiting')}`}
        detail={`${t('ordersOffer', count('figurines', o.n), fmt(o.time), money(o.pay))} (${acceptedModels})`} short={<b>{t('ordersShort', fmt(o.n), money(o.pay))}</b>}
        meter={(100 * o.offer) / BAL.orderOffer} side={<Countdown left={o.offer} total={BAL.orderOffer} />}>
        <IconButton main icon="✓" label={t('accept')} onClick={() => act('oacc')} />
        <IconButton icon="✕" label={t('decline')} onClick={() => act('odec')} />
      </Row>
    );
  }
  return (
    <Row kind="special" state="accepted" icon="📦" title={title} tag={`${repTag} · ${t('ordersInProgress')}`}
      detail={`${t('oProg', fmt(o.got), fmt(o.n), money(o.pay))} (${acceptedModels}) ${t('oHint')}`}
      short={<b>{t('ordersProgShort', fmt(o.got), fmt(o.n), money(o.pay))}</b>}
      meter={(100 * o.got) / o.n} side={<Countdown left={o.left} total={o.time} />} />
  );
}

function ClientNote() {
  const note = useS(s => s.clientNote);
  const client = note ? CLIENT[note.id] : null;
  const text = client && note ? client.series[note.step]?.[li()] : null;
  if (!client || !text) return null;
  return (
    <div class="ev story" role="status">
      <div class="evt"><b>✉️ {client.name[li()]}</b><p>{text}</p></div>
      <div class="evb"><button onClick={() => act('cnotok')}>{t('clientNoteOk')}</button></div>
    </div>
  );
}

/** Order of the day: ship from stock any time today (with the rewarded streak rescue when it is offered), or done. */
function DailyOrderRow() {
  const d = useS(s => (s.dord && s.dord.day === s.dday ? {
    ...s.dord, inv: Math.floor(s.inv), streak: s.dstreak,
    rescue: platform.rewardedAvailable && dailyRescueOffered(s),
  } : null));
  if (!d) return <Row kind="daily" state="none" icon="📅" title={t('dTitle')} detail={t('ordersDailySoon')} short={t('ordersDailySoon')} />;
  const rescue = d.rescue && <RewardedButton id="dailyRescue" class="ord-rescue">{t('dRescue')}</RewardedButton>;
  if (d.done) {
    return <Row kind="daily" state="done" icon="📅" title={t('dTitle')} tag={t('dStreak', fmt(d.streak))} detail={t('ordersDailyDone')}
      short={<><b>{t('ordersStreakShort', fmt(d.streak))}</b> · {t('ordersDailyDone')}</>}>{rescue}</Row>;
  }
  const ready = d.inv >= d.n;
  const streak = d.streak + 1;
  return (
    <Row kind="daily" state={ready ? 'ready' : 'todo'} icon="📅" title={t('dTitle')} tag={t('dStreak', fmt(streak))}
      detail={t('ordersDailyDesc', dict().clients[d.c] ?? '', count('figurines', d.n), money(d.pay))}
      short={<><b>{t('ordersStreakShort', fmt(streak))}</b> · {t('ordersProgShort', fmt(Math.min(d.inv, d.n)), fmt(d.n), money(d.pay))}</>}
      meter={Math.min(100, (100 * d.inv) / d.n)} side={<span class="ord-stock">{t('dNeed', fmt(Math.min(d.inv, d.n)), fmt(d.n))}</span>}>
      {rescue}
      <IconButton main icon="🚚" label={t('dBtn', fmt(d.n))} disabled={!ready} onClick={() => act('daily')} />
    </Row>
  );
}

/** The Orders card at the very top of the Workshop: the special order and the order of the day, always the same height
 *  from the moment orders exist, so nothing below it ever moves. */
export function Orders() {
  const shown = useS(ordersShown);
  const ref = useRef<HTMLElement>(null);
  const request = ordersFocus.value;
  useEffect(() => {
    if (!request || !ref.current) return;
    const el = ref.current;
    // Wait a frame: the Production view (phone) or the Workshop tab may only just have been switched on.
    const raf = requestAnimationFrame(() => {
      el.scrollIntoView?.({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
      el.focus({ preventScroll: true });
      el.classList.remove('flash');
      void el.offsetWidth; // restart the highlight when asked twice in a row
      el.classList.add('flash');
      ordersFocus.value = 0;
    });
    const off = setTimeout(() => el.classList.remove('flash'), 1800);
    return () => { cancelAnimationFrame(raf); clearTimeout(off); };
  }, [request, shown]);
  if (!shown) return null;
  return (
    <section class="card orders-card v-p" id="orders-card" ref={ref} tabIndex={-1} aria-labelledby="orders-title">
      <div class="ch"><h2 id="orders-title"><span aria-hidden="true">📦 </span>{t('ordersTitle')}</h2></div>
      <div class="ord-rows">
        <SpecialOrderRow />
        <DailyOrderRow />
      </div>
      <WeeklyChallenges />
      <ClientNote />
    </section>
  );
}

/** The card's place: inside the Workshop on a wide screen, or (`top`) above the side panel and the HUD on a phone,
 *  where only the Production view shows it. Exactly one of the two renders, so there is one card in the page. */
export function OrdersSlot({ top = false }: { top?: boolean }) {
  const isWide = useWide();
  const workshop = useS(s => s.tab === 'w' && ordersShown(s));
  if (top) return !isWide && workshop && mobileView.value === 'p' ? <div class="orders-top"><Orders /></div> : null;
  return isWide ? <Orders /> : null;
}

/** Short entries in the notification panel for the open orders; the order itself lives in the Orders card. */
export function OrdersLinks() {
  const v = useS(s => {
    const kinds = new Set(notifications(s).map(n => n.kind));
    return {
      order: kinds.has('order') && s.ord ? { c: s.ord.c, acc: s.ord.acc } : null,
      daily: kinds.has('daily') ? { done: !!s.dord?.done } : null,
    };
  });
  if (!v.order && !v.daily) return null;
  const entry = (icon: string, title: string, sub: string) => (
    <div class="ev orders-link">
      <div class="evt"><b><span aria-hidden="true">{icon} </span>{title}</b><p>{sub}</p></div>
      <div class="evb"><button onClick={showOrdersCard}>{t('ordersShow')}</button></div>
    </div>
  );
  return (
    <>
      {v.order && entry('📦', t('oFrom', dict().clients[v.order.c] ?? clientOf(v.order.c).name[li()]), t(v.order.acc ? 'ordersInProgress' : 'ordersWaiting'))}
      {v.daily && entry('📅', t('dTitle'), t(v.daily.done ? 'dRescue' : 'ordersToShip'))}
    </>
  );
}

/** Whether an offer waits for a decision (the phone dock marks Production while the player is in Sales). */
export const offerWaiting = (s: GameState) => s.ph === 1 && !!s.ord && !s.ord.acc;
