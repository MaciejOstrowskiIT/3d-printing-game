import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { HINTS } from '../../../content/hints';
import { li, prefs, t } from '../../i18n';
import { act, dialog, hudPop, pageVisible, useS } from '../../store';
import { uiZoomFactor } from '../../uiScale';

type Side = 'right' | 'below' | 'above';
interface Place { ring: { left: number; top: number; width: number; height: number } | null; side: Side | null; left: number; top: number; arrow: number }

const GAP = 14;
const EDGE = 8;

/** The first target that is on screen (the phone dock and the desktop side column have different elements). */
function findTarget(selectors: readonly string[]): HTMLElement | null {
  for (const sel of selectors) {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight) return el;
    }
  }
  return null;
}

/** The free band for the card: below the HUD when it sticks to the top, above the phone dock (and its raised Print). */
function band(z: number, bottom: number) {
  const hud = document.querySelector<HTMLElement>('.hud');
  const sticky = hud && ['sticky', 'fixed'].includes(getComputedStyle(hud).position);
  const top = sticky ? Math.max(0, hud.getBoundingClientRect().bottom / z) : 0;
  for (const el of document.querySelectorAll<HTMLElement>('.dock, .dock .pbtn')) {
    const r = el.getBoundingClientRect();
    if (r.height > 0) bottom = Math.min(bottom, r.top / z);
  }
  return { top, bottom };
}

/** Puts the card next to the target: to its right when there is room (the desktop side column), else below or
 *  above it (the phone dock), always inside the free band. Null side: no room, the card docks without an arrow. */
function place(el: HTMLElement | null, card: HTMLElement | null): Place {
  const z = uiZoomFactor();
  const vw = window.innerWidth / z, vh = window.innerHeight / z;
  const docked: Place = { ring: null, side: null, left: 0, top: 0, arrow: 0 };
  if (!el || !card) return docked;
  const r = el.getBoundingClientRect();
  const left = r.left / z, right = r.right / z, top = Math.max(0, r.top / z), bottom = Math.min(vh, r.bottom / z);
  const cw = card.offsetWidth, ch = card.offsetHeight;
  // The coach container ends above the reserved phone achievement toast strip.
  const free = band(z, card.parentElement!.getBoundingClientRect().bottom / z);
  const ring = { left: left - 6, top: top - 6, width: right - left + 12, height: bottom - top + 12 };
  // Wide screens show notifications right below the HUD. A hint about a HUD tile docks at the bottom from the start, so
  // it never covers them and does not move when one appears (#616). The ring still marks the tile.
  if (window.innerWidth > 820 && el.closest('.hud')) return { ...docked, ring };
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const midX = (left + right) / 2;
  const midY = (Math.max(top, free.top) + Math.min(bottom, free.bottom)) / 2;
  const need = ch + GAP + EDGE + 6;
  if (vw - right >= cw + GAP + EDGE + 6 && free.bottom - free.top >= ch + 2 * EDGE) {
    const y = clamp(midY - ch / 2, free.top + EDGE, free.bottom - ch - EDGE);
    return { ring, side: 'right', left: right + GAP + 6, top: y, arrow: clamp(midY - y, 18, ch - 18) };
  }
  const x = clamp(midX - cw / 2, EDGE, vw - cw - EDGE);
  const arrow = clamp(midX - x, 18, cw - 18);
  // A target in the sticky HUD ends at the band's top edge at most, so the card still hangs just below it.
  if (free.bottom - Math.max(bottom, free.top) >= need) {
    return { ring, side: 'below', left: x, top: Math.max(bottom, free.top) + GAP + 6, arrow };
  }
  if (Math.min(top, free.bottom) - free.top >= need) {
    return { ring, side: 'above', left: x, top: Math.min(top, free.bottom) - GAP - 6 - ch, arrow };
  }
  return { ...docked, ring };
}

/** The first-run hint (systems/hints.ts) as a coach mark: a card in the tutorial's style with an arrow to the control
 *  it talks about, and the tutorial's orange ring around that control. It never dims or blocks the game. */
export function HintCoach() {
  const active = useS(s => s.hints.active);
  const hint = HINTS.find(item => item.id === active);
  const hidden = !hint || prefs.value.hints === false || !!dialog.value || !!hudPop.value || !pageVisible.value;
  const card = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Place | null>(null);

  useLayoutEffect(() => {
    if (hidden) { setPos(null); return; }
    let last = '';
    const measure = () => {
      const next = place(findTarget(hint.targets), card.current);
      const key = JSON.stringify(next);
      if (key !== last) { last = key; setPos(next); }
    };
    measure();
    const id = setInterval(measure, 250);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { clearInterval(id); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [hint, hidden]);

  if (hidden) return null;
  const ring = pos?.ring && !('ring' in hint && hint.ring === false) ? pos.ring : null;
  const side = pos?.side ?? null;
  const style = side
    ? { left: pos!.left + 'px', top: pos!.top + 'px', '--coach-arrow': pos!.arrow + 'px' }
    : undefined;
  return (
    <div class="coach" data-hint={hint.id}>
      {ring && <div class="coach-ring" style={{ left: ring.left + 'px', top: ring.top + 'px', width: ring.width + 'px', height: ring.height + 'px' }} />}
      <div ref={card} class={'coach-card ' + (side ? 'at-' + side : 'docked') + (pos ? '' : ' measuring')} style={style}>
        <div class="coach-body">
          <small class="coach-title">{t('hintTitle')}</small>
          <p role="status">{hint.text[li()]}</p>
        </div>
        <button class="ghost" aria-label={t('dismissHint')} onClick={() => act('hint-dismiss')}>×</button>
      </div>
    </div>
  );
}
