import { useLayoutEffect } from 'preact/hooks';
import { uiScale, uiZoomFactor } from '../../uiScale';

/** Phone toasts sit near the top of the screen (#316): at a fixed spot just under where the sticky HUD bar ends once it
 *  is stuck (109 px on every stage, so 116). If the HUD covers that spot, the stack goes under the HUD instead.
 *  The toast never moves while the page scrolls (#540): repositioning it from scroll events lagged the browser's own
 *  scrolling and made it jump. During a scroll it stays where it is and is hidden while the HUD passes over it; once
 *  the scroll has stopped it is placed again (moving at most once) and shown, so it is never left hidden at rest. */
const TOP = 116, GAP = 6;
/** Quiet time after the last scroll event that counts as the end of the scroll (momentum included). */
export const SCROLL_SETTLE_MS = 120;

type Box = { top: number; bottom: number };

/** The fixed spot: under the stuck HUD bar (its height measured from the top of the scroll area). */
export function toastTop(stuckHudBottom: number): number {
  return Math.max(TOP, Math.round(stuckHudBottom + GAP));
}

/** Room for the stack between its top and the dock (or the raised Print button). */
export function toastMaxHeight(dockTop: number, top: number): number {
  return Math.max(0, Math.floor(dockTop - top - GAP));
}

/** The HUD covers a toast (or is closer than the gap under it). Any unit, as long as both boxes use the same. */
export function hudCoversToast(hud: Box, toast: Box, gap = GAP): boolean {
  return hud.top < toast.bottom + gap && hud.bottom > toast.top;
}

/** Where the stack rests once the page is still: the fixed spot, or right under the HUD when the HUD covers it. */
export function restingTop(fixedTop: number, hud: Box, stackHeight: number): number {
  return hudCoversToast(hud, { top: fixedTop, bottom: fixedTop + stackHeight }) ? Math.round(hud.bottom + GAP) : fixedTop;
}

/** Time of the last scroll seen, kept across effect runs: a toast arriving mid-scroll must not settle the stack then. */
let lastScroll = -Infinity;
const scrollQuietFor = () => performance.now() - lastScroll;

export function useToastAnchor(count: number) {
  const scale = uiScale.value;
  useLayoutEffect(() => {
    if (!count) return;
    const hud = document.querySelector<HTMLElement>('.hud');
    const toasts = document.querySelector<HTMLElement>('.note-toasts');
    const dock = document.querySelector('.dock');
    if (!hud || !toasts || !dock) return;
    const scroller = hud.closest('.app') ?? document.documentElement;
    let frame = 0, timer = 0;
    const set = (name: string, value: string) => { if (toasts.style.getPropertyValue(name) !== value) toasts.style.setProperty(name, value); };
    // While a scroll runs: no movement, only hide the stack while the HUD passes over it.
    const cover = () => {
      toasts.toggleAttribute('data-under-hud', hudCoversToast(hud.getBoundingClientRect(), toasts.getBoundingClientRect(), GAP * uiZoomFactor()));
    };
    // At rest (scroll ended, layout changed, a toast arrived): place the stack and show it.
    const settle = () => {
      frame = 0;
      if (scrollQuietFor() < SCROLL_SETTLE_MS) return schedule(); // a scroll started after this frame was asked for
      const dockRect = dock.getBoundingClientRect();
      if (!dockRect.height) return;
      const printRect = dock.querySelector('.pbtn')?.getBoundingClientRect();
      const dockTop = printRect?.height ? Math.min(dockRect.top, printRect.top) : dockRect.top;
      const z = uiZoomFactor();
      const rect = hud.getBoundingClientRect();
      const hudBox = { top: rect.top / z, bottom: rect.bottom / z };
      const fixed = toastTop((Math.max(0, scroller.getBoundingClientRect().top) + rect.height) / z);
      const height = Math.min(toasts.scrollHeight, toastMaxHeight(dockTop / z, fixed));
      const top = restingTop(fixed, hudBox, height);
      const maxHeight = toastMaxHeight(dockTop / z, top);
      set('--toast-top', top + 'px');
      set('--toast-max-h', maxHeight + 'px');
      toasts.toggleAttribute('data-no-room', maxHeight === 0);
      toasts.removeAttribute('data-under-hud');
    };
    // Anything that would place the stack during a scroll (layout change, new toast) waits for the scroll to end,
    // so nothing moves while the page moves.
    const schedule = () => {
      clearTimeout(timer);
      const wait = SCROLL_SETTLE_MS - scrollQuietFor();
      if (wait > 0) timer = window.setTimeout(schedule, wait);
      else if (!frame) frame = requestAnimationFrame(settle);
    };
    const onScroll = () => {
      lastScroll = performance.now();
      cover();
      schedule();
    };
    if (scrollQuietFor() < SCROLL_SETTLE_MS) { cover(); schedule(); } else settle();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    observer?.observe(hud);
    observer?.observe(dock);
    observer?.observe(toasts);
    document.addEventListener('scroll', onScroll, { passive: true, capture: true });
    addEventListener('resize', schedule);
    return () => {
      observer?.disconnect();
      document.removeEventListener('scroll', onScroll, true);
      removeEventListener('resize', schedule);
      clearTimeout(timer);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [count, scale]);
}
