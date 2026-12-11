import { useLayoutEffect } from 'preact/hooks';
import { uiScale, uiZoomFactor } from '../../uiScale';

/** Phone toasts sit at a fixed spot near the top of the screen (#316): just under where the sticky HUD bar ends once it
 *  is stuck (109 px on every stage, so 116), never lower than that. The spot depends only on the layout, never on the
 *  scroll, so the toast does not move while the page scrolls (#540): repositioning it from scroll events lagged the
 *  compositor's scroll and made it jump between two anchors. */
const TOP = 116, GAP = 6;

/** Where the toast stack starts: under the stuck HUD bar (its height measured from the top of the scroll area). */
export function toastTop(stuckHudBottom: number): number {
  return Math.max(TOP, Math.round(stuckHudBottom + GAP));
}

/** Room for the stack between its top and the dock (or the raised Print button). */
export function toastMaxHeight(dockTop: number, top: number): number {
  return Math.max(0, Math.floor(dockTop - top - GAP));
}

/** While the HUD scrolls up through the strip where the toast sits, the toast would cover its tiles: it is hidden
 *  (faded out in place) instead of being moved. Screen coordinates, any unit as long as both use the same. */
export function hudCoversToast(hud: { top: number; bottom: number }, toast: { top: number; bottom: number }, gap = GAP): boolean {
  return hud.top < toast.bottom + gap && hud.bottom > toast.top;
}

export function useToastAnchor(count: number) {
  const scale = uiScale.value;
  useLayoutEffect(() => {
    if (!count) return;
    const hud = document.querySelector<HTMLElement>('.hud');
    const toasts = document.querySelector<HTMLElement>('.note-toasts');
    const dock = document.querySelector('.dock');
    if (!hud || !toasts || !dock) return;
    const scroller = hud.closest('.app') ?? document.documentElement;
    let frame = 0;
    // Only on a scroll: a read of two rects and an attribute toggle, no movement, so it can run right in the event.
    const cover = () => {
      const z = uiZoomFactor();
      toasts.toggleAttribute('data-under-hud', hudCoversToast(hud.getBoundingClientRect(), toasts.getBoundingClientRect(), GAP * z));
    };
    // Only when the layout changes (size of the HUD, dock, stack or window), never on a scroll.
    const layout = () => {
      frame = 0;
      const dockRect = dock.getBoundingClientRect();
      if (!dockRect.height) return;
      const printRect = dock.querySelector('.pbtn')?.getBoundingClientRect();
      const dockTop = printRect?.height ? Math.min(dockRect.top, printRect.top) : dockRect.top;
      const z = uiZoomFactor();
      const areaTop = Math.max(0, scroller.getBoundingClientRect().top);
      const top = toastTop((areaTop + hud.getBoundingClientRect().height) / z);
      const maxHeight = toastMaxHeight(dockTop / z, top);
      toasts.style.setProperty('--toast-top', top + 'px');
      toasts.style.setProperty('--toast-max-h', maxHeight + 'px');
      toasts.toggleAttribute('data-no-room', maxHeight === 0);
      cover();
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(layout); };
    layout();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    observer?.observe(hud);
    observer?.observe(dock);
    observer?.observe(toasts);
    document.addEventListener('scroll', cover, { passive: true, capture: true });
    addEventListener('resize', schedule);
    return () => {
      observer?.disconnect();
      document.removeEventListener('scroll', cover, true);
      removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [count, scale]);
}
