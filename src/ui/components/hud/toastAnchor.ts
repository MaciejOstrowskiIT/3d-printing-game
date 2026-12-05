import { useEffect } from 'preact/hooks';
import { uiScale, uiZoomFactor } from '../../uiScale';

/** Phone toasts sit at the top of the screen (#316). While the HUD scrolls up through that strip they would cover its
 *  tiles, so they move down to hang under the HUD's bottom edge until it is stuck at the top. Sets `--toast-top`. */
const TOP = 116, GAP = 6;

export function toastTop(hud: { top: number; bottom: number }, height: number): number {
  return hud.top < TOP + height + GAP && hud.bottom > TOP ? Math.round(hud.bottom + GAP) : TOP;
}

export function useToastAnchor(count: number) {
  const scale = uiScale.value;
  useEffect(() => {
    if (!count) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const hud = document.querySelector('.hud'), toasts = document.querySelector<HTMLElement>('.note-toasts');
      if (!hud || !toasts) return;
      const z = uiZoomFactor();
      const rect = hud.getBoundingClientRect();
      toasts.style.setProperty('--toast-top', toastTop({ top: rect.top / z, bottom: rect.bottom / z }, toasts.offsetHeight) + 'px');
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    document.addEventListener('scroll', schedule, { passive: true, capture: true });
    addEventListener('resize', schedule);
    return () => { document.removeEventListener('scroll', schedule, true); removeEventListener('resize', schedule); if (frame) cancelAnimationFrame(frame); };
  }, [count, scale]);
}
