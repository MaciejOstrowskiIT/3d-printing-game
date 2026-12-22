import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { BAL } from '../../content/balance';
import { autobuyOn, filamentRunway } from '../../systems/filament';
import { MODELS } from '../../content/models';
import { piecesInStock } from '../../systems/inventory';
import { gpu, opsCap } from '../../core/formulas';
import { dur, fmt, li, mass, money, t } from '../i18n';
import { NOTE_TARGETS } from '../noteTargets';
import { weakPower } from '../notifications';
import { hudOpenRequest, hudPop, useDisplayS, useS } from '../store';
import { uiScale, uiZoomFactor } from '../uiScale';
import { appScrollContainer } from '../scroll';
import { WorkshopStats } from './WorkshopStats';
import { Chip, PopControl, PopId } from './hud/chip';
import { CountUp, GainFloats, countText } from './hud/countUp';
import { FundsSparkline } from './hud/fundsSparkline';
import { NoteToasts, NotificationPanel, NotificationsButton } from './hud/notifications';
import { StockPanel } from './hud/panels';
import { FilamentPanel } from './hud/filamentPanel';
import { goToResearch } from './hud/goTo';
import { PlaytimeChip } from './hud/playtime';
import { useHudRates } from './hud/rates';
import { Tabs, useResearchUnlocked } from './hud/tabs';
import { onTablistKey } from '../tablist';
import { ordersFocus } from './workshop/orders';
import { WeeklyChallenges, WeeklyChallengesButton } from './workshop/weekly';

const rateText = (n: number) => fmt(n, Number.isInteger(n) ? 0 : 1);

export function Hud() {
  const v = useS(s => ({
    sp: s.ph === 2, g: s.goal,
    filWarn: s.ph === 1 && (s.fil < gpu(s) || (filamentRunway(s) < BAL.filamentWarnSeconds && !autobuyOn(s) && s.total > 0)),
    auto: autobuyOn(s), real: (s.slow || 1) > 1, farmOn: s.farmOn, weakPower: weakPower(s),
  }));
  // Keep warnings and chip availability live. Counters only need the display clock.
  const d = useDisplayS(s => ({
    zl: s.zl, inv: s.ph === 2 ? Math.floor(s.inv) : MODELS.reduce((sum, m) => sum + piecesInStock(s, m.id), 0),
    fil: mass(s.fil), run: s.ph === 1 ? filamentRunway(s) : Infinity,
    ops: fmt(Math.floor(s.ops)), cap: fmt(opsCap(s)), mat: fmt(s.mat) + ' t',
  }));
  const rates = useHudRates();
  const incomeRate = (rates.income > 0 ? '+' : '') + t('moneyRate', money(rates.income));
  const stockRate = Math.round(Math.abs(rates.stock) * 10) / 10;
  const stockSign = stockRate === 0 ? '' : rates.stock > 0 ? '+' : '−';
  const stockRateText = t('stockRate', stockSign + rateText(stockRate));
  const supply = rateText(rates.power?.supply ?? 0);
  const draw = rateText(rates.power?.draw ?? 0);
  const powerFlowLabel = t('powerFlowLabel', supply, draw);
  const unlocked = useResearchUnlocked();
  const compute = <Chip show={unlocked} class="compute-chip" icon="compute" label={t('compute')}
    value={<>{d.ops}{' '}</>} sub={'/ ' + d.cap} onAct={goToResearch} actHint={t('hudGoResearch')} />;
  const hud = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pop, setPop] = useState<{ id: PopId; left: number; focus: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  // The chip that opened the panel: focus goes back to it when the panel closes from inside (Escape, the × button, or the phone scrim).
  const opener = useRef<HTMLElement | null>(null);
  const close = (restoreFocus = false) => {
    clearTimeout(timer.current);
    if (restoreFocus || document.activeElement?.closest('.hud-pop')) {
      opener.current?.focus({ preventScroll: true });
    }
    setPop(null);
  };
  const isMobileSheet = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 820px)').matches);
  const [mobileSheet, setMobileSheet] = useState(isMobileSheet);
  useEffect(() => {
    const mq = typeof window !== 'undefined' ? window.matchMedia?.('(max-width: 820px)') : null;
    if (!mq) return;
    const sync = () => setMobileSheet(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);
  const show = (id: PopId, el: HTMLElement, focus = false) => {
    clearTimeout(timer.current);
    opener.current = el;
    const mobile = isMobileSheet();
    if (mobile && hud.current) {
      const app = appScrollContainer();
      if (app) {
        const z = uiZoomFactor();
        const delta = (hud.current.getBoundingClientRect().top - app.getBoundingClientRect().top) / z;
        if (delta > 1) app.scrollTop += delta;
      }
    }
    const bar = hud.current?.getBoundingClientRect(), chip = el.getBoundingClientRect();
    if (!bar) return;
    const z = uiZoomFactor();
    const barW = bar.width / z;
    const width = Math.min(id === 'funds' ? 640 : id === 'notif' ? 440 : id === 'weekly' ? 420 : id === 'fil' ? 380 : 320, barW - 16);
    setPop({ id, left: Math.max(8, Math.min((chip.left - bar.left) / z, barW - width - 8)), focus: focus || mobile });
  };
  const control: PopControl = {
    open: pop?.id ?? null, show,
    toggle: (id, el) => (pop?.id === id ? close() : show(id, el)),
    hideSoon: () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (pop?.focus && panel.current?.contains(document.activeElement)) return;
        setPop(null);
      }, 200);
    },
  };
  // The tutorial waits for the player to open a panel.
  useEffect(() => { hudPop.value = pop?.id ?? null; }, [pop?.id]);
  // Register before the opening panel takes focus so the first Escape always closes it.
  useLayoutEffect(() => {
    if (!pop) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(isMobileSheet());
        return;
      }
      if (e.key === 'Tab' && isMobileSheet() && panel.current) {
        const focusable = [...panel.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        )].filter(el => el.offsetParent !== null || el.getClientRects().length > 0);
        if (!focusable.length) {
          e.preventDefault();
          panel.current.focus();
          return;
        }
        const first = focusable[0], last = focusable[focusable.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || active === first || !panel.current.contains(active) || active === panel.current) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !panel.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    const away = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('.hud-pop, .hud-pop-scrim, .chip.has-pop')) return;
      close();
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', away);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('pointerdown', away); };
  }, [pop?.id]);
  useEffect(() => { if ((v.sp && pop?.id !== 'notif') || (v.g < 1 && pop?.id !== 'notif')) close(); }, [v.sp, v.g < 1]);
  const request = hudOpenRequest.value;
  useLayoutEffect(() => {
    if (!request) return;
    hudOpenRequest.value = null;
    const el = hud.current?.querySelector<HTMLElement>(`[data-pop="${request.id}"]`);
    if (el) show(request.id, el, true);
  }, [request]);
  // Focus the destination after the previous panel has been replaced.
  useLayoutEffect(() => {
    if (!pop?.focus || !panel.current) return;
    const buyGroup = pop.id === 'fil'
      ? panel.current.querySelector<HTMLElement>('.pop-buy')
      : null;
    const buy = buyGroup?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    (buy ?? buyGroup ?? panel.current).focus();
  }, [pop]);
  // Use the gap below the HUD when it fits a close button and some content.
  const scale = uiScale.value;
  useLayoutEffect(() => {
    const el = panel.current, bar = hud.current;
    if (!pop || !el || !bar) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (!isMobileSheet()) {
        el.style.removeProperty('--pop-max-h');
        el.removeAttribute('data-short-gap');
        return;
      }
      const sheetBottom = el.getBoundingClientRect().bottom;
      if (sheetBottom <= 0) return;
      const z = uiZoomFactor();
      const hudBottom = Math.max(0, bar.getBoundingClientRect().bottom);
      const maxH = Math.max(0, Math.floor((sheetBottom - hudBottom - 8 * z) / z));
      el.style.setProperty('--pop-max-h', maxH + 'px');
      el.toggleAttribute('data-short-gap', maxH < 96);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    observer?.observe(bar);
    document.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule);
    return () => {
      observer?.disconnect();
      document.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [pop?.id, scale]);
  // Going to the Orders card (a panel entry was clicked): close the panel so it does not cover the card.
  const toOrders = ordersFocus.value;
  useEffect(() => { if (toOrders > 0 && pop?.id === 'notif') close(); }, [toOrders]);
  return (
    <>
    <nav class="hud" ref={hud} aria-label={t('hudNav')}>
      <div class="chips">
        {/* Main tiles: one row of up to three on a phone. Secondary values sit in the slim line below them there;
            on a wide screen both groups flow in one row. */}
        <div class="chips-main">
          <Chip show={!v.sp && v.g >= 1} big class="funds-chip" icon="funds" label={t('funds')} value={<CountUp value={d.zl} format={money} />} pop={control} popId="funds"
            sub={<><span class="funds-rate" title={incomeRate}>{incomeRate}</span><FundsSparkline /></>}><GainFloats /></Chip>
          <Chip show={!v.sp} class="filament-chip" icon="filament" label={t('filament')} value={d.fil} warn={v.filWarn} pop={control} popId="fil"
            sub={Number.isFinite(d.run) && !v.auto ? t('filLeft', dur(Math.round(d.run))) : v.auto ? t('filAuto') : undefined}
            meter={Number.isFinite(d.run) && !v.auto ? (100 * d.run) / 600 : undefined} />
          <Chip show={v.g >= 1} class={v.sp ? 'space-stock-chip' : 'stock-chip'} icon="stock" label={t('stock')} value={<CountUp value={d.inv} format={countText} />} pop={v.sp ? undefined : control} popId="stock"
            sub={v.sp ? undefined : <span title={stockRateText}>{stockRateText}</span>} />
          <Chip show={v.sp} class="matter-chip" icon="matter" label={t('matter')} value={d.mat} />
          {v.sp && compute}
        </div>
        <div class="chips-more">
          {!v.sp && compute}
          <Chip show={!v.sp && v.farmOn} class="power-chip" icon="power" label={t('power')} value={fmt(rates.power?.percent ?? 100) + '%'} warn={v.weakPower}
            sub={<><span aria-hidden="true" title={powerFlowLabel}>{t('powerFlow', supply, draw)}</span><span class="sr-only">{powerFlowLabel}</span></>}
            onAct={NOTE_TARGETS.power.go} actHint={NOTE_TARGETS.power.label[li()]} />
          <Chip show={v.real} icon="real" label={t('realBadge')} value={t('realBadgeV')} />
          <PlaytimeChip />
        </div>
      </div>
      <div class="hud-notif"><WeeklyChallengesButton pop={control} /><NotificationsButton pop={control} /></div>
      <div class="hud-tabs"><div class="tabs" role="tablist" aria-label={t('tabsNav')} onKeyDown={onTablistKey}><Tabs /></div></div>
      <NoteToasts hidden={pop?.id === 'notif'} />
      {pop && mobileSheet && (
        <div
          class="hud-pop-scrim"
          aria-hidden="true"
          onPointerDown={e => { e.preventDefault(); e.stopPropagation(); }}
          onClick={e => { e.stopPropagation(); close(true); }}
        />
      )}
      {pop && (
        <div key={pop.id} ref={panel} class={'hud-pop pop-' + pop.id} role="dialog" aria-modal={mobileSheet ? 'true' : undefined} tabIndex={-1} aria-label={t(pop.id === 'funds' ? 'statsTitle' : pop.id === 'stock' ? 'popStock' : pop.id === 'notif' ? 'notifTitle' : pop.id === 'weekly' ? 'weeklyTitle' : 'popFil')}
          style={{ '--pop-left': pop.left + 'px' }} onPointerEnter={() => clearTimeout(timer.current)} onPointerLeave={e => { if (!mobileSheet && e.pointerType === 'mouse') control.hideSoon(); }}
          onFocusOut={e => { if (mobileSheet) return; const to = e.relatedTarget as HTMLElement | null; if (to && !to.closest('.hud-pop, .chip.has-pop')) close(); }}>
          <button class="pop-x" aria-label={t('popClose')} onClick={() => close(mobileSheet)}>×</button>
          <div class="hud-pop-scroll">
            {pop.id === 'funds' ? <WorkshopStats /> : pop.id === 'stock' ? <StockPanel close={() => close()} /> : pop.id === 'notif' ? <NotificationPanel close={() => close()} /> : pop.id === 'weekly' ? <WeeklyChallenges /> : <FilamentPanel />}
          </div>
        </div>
      )}
    </nav>
    </>
  );
}
