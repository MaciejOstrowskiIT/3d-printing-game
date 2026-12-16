import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Action } from '../../core/game';
import { act, game, pageVisible, useDisplayS, useS } from '../store';
import { money, reducedMotion, t } from '../i18n';
import { useShown } from '../uiClock';

/** Holding the button repeats the action (printing, price changes). Keyboard activation works as a plain click. */
export function useHold(action: Action) {
  const timers = useRef<{ t?: number; i?: number }>({});
  const stop = () => { clearTimeout(timers.current.t); clearInterval(timers.current.i); timers.current = {}; };
  useEffect(() => {
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('blur', stop);
    return () => { stop(); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); window.removeEventListener('blur', stop); };
  }, []);
  return {
    'data-hold': true,
    onPointerDown: (e: PointerEvent) => {
      if (!pageVisible.peek() || e.button > 0 || (e.currentTarget as HTMLButtonElement).disabled) return;
      act(action);
      stop();
      timers.current.t = window.setTimeout(() => {
        if (!pageVisible.peek()) return;
        timers.current.i = window.setInterval(() => { if (!pageVisible.peek() || !act(action)) stop(); }, 170);
      }, 380);
    },
    onClick: (e: MouseEvent) => { if (e.detail === 0) act(action); },
    onContextMenu: (e: Event) => e.preventDefault(),
  };
}

/** Purchase button: an outline that fills up as you save, with how much is missing; solid once you can afford it.
 *  `unit` formats the missing amount (money by default, figurines in space). */
interface BuyButtonProps {
  cost: number; have: number; label: string; action: Action; unit?: (n: number) => string;
  modifiedAction?: (event: MouseEvent) => Action | undefined;
}

export function BuyButton({ cost, have, label, action, unit = money, modifiedAction }: BuyButtonProps) {
  const [flash, setFlash] = useState(0);
  const ok = have >= cost;
  // Enabled on the very tick it becomes affordable; the fill and the missing amount follow the display clock (a
  // stale shown amount that is already enough would read "missing $0", so the live one is used then).
  const shown = useShown(have);
  const fill = shown >= cost ? have : shown;
  const pct = (Math.round(Math.max(0, Math.min(100, (100 * fill) / cost)) * 10) / 10) + '%';
  const buy = (event: MouseEvent) => {
    const selected = modifiedAction?.(event) ?? action;
    if (reducedMotion()) { act(selected); return; }
    // The purchase sound is synchronous. Listen only while this button dispatches its action.
    const off = game.on(event => {
      if (event.type === 'sfx' && event.name === 'buy') setFlash(n => n + 1);
    });
    try { act(selected); } finally { off(); }
  };
  return (
    <button class={'buy' + (ok ? ' ok' : '')} disabled={!ok} style={{ '--pp': pct }} onClick={buy}>
      <span>{label}</span>
      {!ok && <small>{t('missing', unit(cost - Math.max(0, fill)))}</small>}
      {flash > 0 && <span key={flash} class="buy-flash" aria-hidden="true" />}
    </button>
  );
}

/** The parent can stay stable while only its purchase buttons react to changing balances. */
export function WalletBuyButton({ wallet, ...props }: Omit<BuyButtonProps, 'have'> & { wallet: 'zl' | 'inv' }) {
  useS(s => s[wallet] >= props.cost);
  const shown = useDisplayS(s => Math.min(s[wallet], props.cost));
  const live = game.s[wallet];
  // A threshold crossing takes effect immediately, even if the displayed balance is still stale.
  const have = (live >= props.cost) === (shown >= props.cost) ? shown : live;
  return <BuyButton {...props} have={have} />;
}

export const Tile = ({ label, value, warn }: { label: string; value: string; warn?: boolean }) => (
  <div class={'tile' + (warn ? ' warn' : '')}><small>{label}</small><b>{value}</b></div>
);

export const Item = ({ name, sub, children, className, tabIndex }: {
  name: string; sub: string; children: ComponentChildren; className?: string; tabIndex?: number;
}) => (
  <div class={className ? 'item ' + className : 'item'} tabIndex={tabIndex}><div class="it"><b>{name}</b><small>{sub}</small></div>{children}</div>
);

/** A piece every this many seconds or faster: a per-piece progress bar would only flicker (the display refreshes every
 *  DISPLAY_MS, 250 ms), so tiles show a streaming bar instead. */
export const FLOW_CYCLE_S = 1;

/** Progress bar. The fill is scaled, not resized: its slide then runs on the compositor instead of laying out and
 *  repainting the page every frame (meters move several times a second). */
export function Meter({ pct, tone, style, flow }: { pct: number; tone?: 'or' | 'bad'; style?: Record<string, string>; flow?: boolean }) {
  // The fill moves on the display clock; its linear slide is as long as the display interval, so a steady fill never
  // pauses. The shown value trails the game by up to one interval, so a restarted fill (a print finished) would
  // otherwise appear a few percent in: it is put at 0 without a transition first, then slides to the shown value.
  // `flow`: work completes faster than the display can follow (see FLOW_CYCLE_S), so the bar shows a steady full,
  // streaming fill instead of a sawtooth of random phases that keeps restarting from 0.
  const shown = flow ? 100 : Math.max(0, Math.min(100, useShown(pct) || 0));
  const fill = useRef<HTMLElement>(null);
  const last = useRef(shown);
  useLayoutEffect(() => {
    const el = fill.current;
    const restart = shown < last.current - 1;
    last.current = shown;
    if (!el || !restart) return;
    el.style.transition = 'none';
    el.style.transform = 'scaleX(0)';
    void el.offsetWidth;
    el.style.transition = '';
    el.style.transform = `scaleX(${shown / 100})`;
  }, [shown]);
  return <div class={'meter' + (tone ? ' ' + tone : '') + (flow ? ' flow' : '')} style={style}><i ref={fill as never} style={{ transform: `scaleX(${shown / 100})` }} /></div>;
}

export const CardHead = ({ title, aside }: { title: string; aside?: ComponentChildren }) => (
  <div class="ch"><h2>{title}</h2>{aside !== undefined && <span>{aside}</span>}</div>
);

/** A patent's shown value: plain text or an amount of money. */
export const showValue = (v: string | { money: number }) => (typeof v === 'string' ? v : money(v.money));

/** Remembers each modal's return-focus target so modal replacement or stacked closes can find a visible trigger. */
const modalReturnFocus = new WeakMap<HTMLDialogElement, HTMLElement | null>();

function resolveReturnTarget(el: HTMLElement | null): HTMLElement | null {
  let cur = el;
  const seen = new Set<HTMLElement>();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const host = cur.closest('dialog');
    if (!host || host.open) return cur.isConnected ? cur : null;
    cur = modalReturnFocus.get(host) ?? null;
  }
  return null;
}

/** The first of the selectors (in priority order) that matches a shown, enabled element. */
function firstVisible(selectors: readonly string[] = []): HTMLElement | null {
  for (const sel of selectors) {
    const el = [...document.querySelectorAll<HTMLElement>(sel)].find(e => e.getClientRects().length > 0);
    if (el) return el;
  }
  return null;
}

function restoreFocus(target: HTMLElement | null, fallback?: readonly string[]) {
  const activeDialog = document.activeElement instanceof HTMLElement ? document.activeElement.closest('dialog[open]') : null;
  // A dialog that opens by itself (the away summary on load) has no opener: land on a game control, not on <body>.
  const opener = resolveReturnTarget(target);
  const next = opener && opener !== document.body ? opener : firstVisible(fallback) ?? opener;
  if (!next) return;
  if (activeDialog && !activeDialog.contains(next)) return;
  next.focus({ preventScroll: true });
}

/** Opens a native modal dialog, traps focus inside it, and restores focus to the trigger when closed.
 *  Returns a helper to close this dialog and restore its trigger before replacing it with another modal. */
export function useModalDialog(ref: { current: HTMLDialogElement | null }, open: boolean, onOpen?: () => void, onClose?: () => void, fallbackFocus?: readonly string[]) {
  const prevRef = useRef<HTMLElement | null>(null);
  const restoredRef = useRef(false);

  useLayoutEffect(() => {
    const modal = ref.current;
    if (!open || !modal) return;
    const prev = resolveReturnTarget(document.activeElement instanceof HTMLElement ? document.activeElement : null);
    prevRef.current = prev;
    restoredRef.current = false;
    modalReturnFocus.set(modal, prev);
    onOpen?.();
    if (!modal.open) {
      if (typeof modal.showModal === 'function') modal.showModal();
      else modal.setAttribute('open', '');
    }
    return () => {
      onClose?.();
      if (modal.open) {
        if (typeof modal.close === 'function') modal.close();
        else modal.removeAttribute('open');
      }
      if (!restoredRef.current) restoreFocus(prevRef.current, fallbackFocus);
    };
  }, [open]);

  return (next: () => void) => {
    const modal = ref.current;
    if (modal?.open) {
      if (typeof modal.close === 'function') modal.close();
      else modal.removeAttribute('open');
      restoredRef.current = true;
      restoreFocus(prevRef.current, fallbackFocus);
    }
    next();
  };
}
