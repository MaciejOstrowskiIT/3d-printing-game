import { useLayoutEffect, useRef } from 'preact/hooks';
import { incomeSinceLoad } from '../../../systems/workshopStats';
import { allowed, BURST_GAP_MS, BURST_SIZE, COIN_GAP_MS, coinCount, type BurstKind } from '../../fxPlan';
import { reducedMotion } from '../../i18n';
import { game, pageVisible } from '../../store';
import { uiZoomFactor } from '../../uiScale';

/** Overlay for decorative effects: coins flying from the Stock tile to the Funds tile when sales pay, and a short
 *  confetti burst on a goal, a new phase, a prestige or an achievement. Everything lives in one fixed, click-through
 *  layer and animates only transform and opacity, so nothing in the page moves. Off with reduced motion; capped by
 *  FX_MAX_ACTIVE particles and a minimum gap between showers. Triggered by game state and events, not by systems. */
export function FxLayer() {
  const layer = useRef<HTMLDivElement>(null);
  const visible = pageVisible.value;
  useLayoutEffect(() => {
    const host = layer.current;
    if (!visible || !host || typeof host.animate !== 'function') return;
    const active = new Set<Animation>();
    const spawn = (css: string, from: [number, number], to: [number, number], ms: number, delay = 0, spin = 0) => {
      const el = document.createElement('i');
      el.className = 'fx-p';
      el.style.cssText = css;
      host.appendChild(el);
      const dx = to[0] - from[0], dy = to[1] - from[1];
      const anim = el.animate([
        { transform: `translate(${from[0]}px,${from[1]}px) scale(.6) rotate(0deg)`, opacity: 0 },
        { transform: `translate(${from[0] + dx * 0.15}px,${from[1] + dy * 0.15}px) scale(1) rotate(${spin / 4}deg)`, opacity: 1, offset: 0.15 },
        { transform: `translate(${to[0]}px,${to[1]}px) scale(.7) rotate(${spin}deg)`, opacity: 0 },
      ], { duration: ms, delay, easing: 'cubic-bezier(.3,.1,.4,1)', fill: 'both' });
      active.add(anim);
      const done = () => { active.delete(anim); el.remove(); };
      anim.onfinish = done;
      anim.oncancel = done;
    };
    const center = (el: Element | null | undefined): [number, number] | null => {
      const r = el?.getBoundingClientRect();
      const z = uiZoomFactor();
      return r && r.width > 0 ? [(r.left + r.width / 2) / z - 5, (r.top + r.height / 2) / z - 5] : null;
    };
    const chips = () => [...document.querySelectorAll('.chips .chip.has-pop')].filter(e => e.getClientRects().length > 0);

    // Coins: when income arrives, a few coins fly Stock -> Funds.
    let seen = incomeSinceLoad(game.s), lastCoin = -Infinity;
    const coins = () => {
      const now = performance.now(), s = game.s, total = incomeSinceLoad(s), add = total - seen;
      seen = total;
      if (add <= 0 || reducedMotion() || now - lastCoin < COIN_GAP_MS || document.hidden) return;
      const [funds, , stock] = chips();
      const a = center(stock), b = center(funds);
      if (!a || !b) return;
      lastCoin = now;
      const n = allowed(coinCount(add, s.zl), active.size);
      for (let i = 0; i < n; i++) spawn('background:#f2b731;box-shadow:0 0 0 1.5px #b9851a', [a[0] + i * 3, a[1]], [b[0], b[1]], 650, i * 90);
    };
    const timer = setInterval(coins, 250);

    // Milestones: a burst of confetti from the top middle of the screen.
    let lastBurst = -Infinity;
    const colors = ['#ff8a2a', '#3cc8e4', '#f2b731', '#7bd88f', '#e86fa6'];
    const burst = (kind: BurstKind) => {
      const now = performance.now();
      if (reducedMotion() || now - lastBurst < BURST_GAP_MS || document.hidden) return;
      lastBurst = now;
      const n = allowed(BURST_SIZE[kind], active.size);
      const z = uiZoomFactor();
      const cx = window.innerWidth / (2 * z) - 4, cy = Math.min(220, (window.innerHeight / z) * 0.3);
      for (let i = 0; i < n; i++) {
        const angle = (Math.PI * 2 * i) / n + (i % 2) * 0.3, dist = 70 + (i % 4) * 28;
        spawn(`background:${colors[i % colors.length]};border-radius:2px`, [cx, cy], [cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist + 40], 900 + (i % 3) * 120, 0, 180 + i * 40);
      }
    };
    const off = game.on(e => {
      if (e.type === 'goal' && !e.offline) burst('goal');
      else if (e.type === 'phase') burst('phase');
      else if (e.type === 'prestige') burst('prestige');
      else if (e.type === 'achievement') burst('achievement');
    });
    return () => {
      clearInterval(timer);
      off();
      for (const anim of active) {
        anim.onfinish = anim.oncancel = null;
        anim.cancel();
      }
      active.clear();
      host.replaceChildren();
    };
  }, [visible]);
  return <div class="fx-layer" ref={layer} aria-hidden="true" />;
}
