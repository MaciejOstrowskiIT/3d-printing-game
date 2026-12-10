import { useLayoutEffect } from 'preact/hooks';
import { uiScale, uiZoomFactor } from '../../uiScale';

/** Phone toasts sit near the top (#316), moving below the HUD while it passes through that strip. */
const TOP = 116, GAP = 6;

export function toastTop(hud: { top: number; bottom: number }, height: number): number {
  return hud.top < TOP + height + GAP && hud.bottom > TOP ? Math.round(hud.bottom + GAP) : TOP;
}

export function useToastAnchor(count: number) {
  const scale = uiScale.value;
  useLayoutEffect(() => {
    if (!count) return;
    const hud = document.querySelector('.hud');
    const toasts = document.querySelector<HTMLElement>('.note-toasts');
    const dock = document.querySelector('.dock');
    if (!hud || !toasts || !dock) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const dockRect = dock.getBoundingClientRect();
      if (!dockRect.height) return;
      const printRect = dock.querySelector('.pbtn')?.getBoundingClientRect();
      const dockTop = printRect?.height ? Math.min(dockRect.top, printRect.top) : dockRect.top;
      const z = uiZoomFactor();
      const rect = hud.getBoundingClientRect();
      const top = toastTop({ top: rect.top / z, bottom: rect.bottom / z }, toasts.scrollHeight);
      const maxHeight = Math.max(0, Math.floor(dockTop / z - top - GAP));
      toasts.style.setProperty('--toast-top', top + 'px');
      toasts.style.setProperty('--toast-max-h', maxHeight + 'px');
      toasts.toggleAttribute('data-no-room', maxHeight === 0);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    observer?.observe(hud);
    observer?.observe(dock);
    observer?.observe(toasts);
    document.addEventListener('scroll', schedule, { passive: true, capture: true });
    addEventListener('resize', schedule);
    return () => {
      observer?.disconnect();
      document.removeEventListener('scroll', schedule, true);
      removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [count, scale]);
}
