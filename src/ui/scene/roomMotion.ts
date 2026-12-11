/** Moving parts of the isometric floor (scene/room.ts): print heads sliding, lights blinking, drones orbiting.
 *  Driven from script at a capped frame rate instead of CSS animations: a CSS animation inside the SVG makes the browser
 *  restyle, lay out and repaint the page on every display frame (60+ a second), which on a phone cost more than the
 *  whole game. The motion matches the old keyframes; it is just sampled less often (ui/frameCap.ts). */
import { frameGate } from '../frameCap';
import { motionEffect } from '../i18n';

const HEAD_S = 1.1, BLINK_S = 1.6;
/** The old `steps(2,end)` blink between 1 and .25 opacity: four equal steps per period. */
const BLINK = ['1', '0.625', '0.25', '0.625'];

/** CSS `ease-in-out` (cubic-bezier(.42,0,.58,1)) at progress x. */
export function easeInOut(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  // Solve bx(u) = x for the curve parameter u (Newton, then bisection as a fallback), then return by(u).
  const bx = (u: number) => 3 * u * (1 - u) ** 2 * 0.42 + 3 * u ** 2 * (1 - u) * 0.58 + u ** 3;
  const by = (u: number) => 3 * u ** 2 * (1 - u) + u ** 3;
  let u = x;
  for (let i = 0; i < 6; i++) {
    const d = 3 * (1 - u) ** 2 * 0.42 + 6 * u * (1 - u) * (0.58 - 0.42) + 3 * u ** 2 * (1 - 0.58);
    if (Math.abs(d) < 1e-6) break;
    u -= (bx(u) - x) / d;
  }
  if (!(u >= 0 && u <= 1) || Math.abs(bx(u) - x) > 1e-4) {
    let lo = 0, hi = 1;
    for (let i = 0; i < 30; i++) { u = (lo + hi) / 2; if (bx(u) < x) lo = u; else hi = u; }
  }
  return by(u);
}

/** Head offset share (0..1) at time t: `alternate`, so it goes there and back. */
export const headAt = (t: number) => {
  const p = (t / HEAD_S) % 2;
  return easeInOut(p < 1 ? p : 2 - p);
};

export const blinkAt = (t: number) => BLINK[Math.floor(((t % BLINK_S) / BLINK_S) * 4) % 4];

interface Head { el: Element; dx: number; dy: number; t: number }
interface Light { el: Element; t: number }
interface Drone { el: Element; dur: number; t: number }

const POOLS = ['fdm', 'resin', 'industrial', 'cure'] as const;
export type RoomPool = typeof POOLS[number];
export type RoomActivity = Record<RoomPool, boolean>;

interface Parts { heads: Head[]; lights: Light[]; time: number }

export interface RoomMotion {
  /** Call after the scene markup was rebuilt. */
  rescan(): void;
  /** Only the active pools move, and all motion pauses off screen or with reduced motion. */
  set(o: { activity: RoomActivity; onScreen: boolean }): void;
  destroy(): void;
}

const put = (el: Element, name: string, value: string) => { if (el.getAttribute(name) !== value) el.setAttribute(name, value); };

function drawParts(parts: Parts, reduced: boolean) {
  for (const h of parts.heads) {
    if (reduced) put(h.el, 'transform', 'translate(0 0)');
    else {
      const k = headAt(parts.time + h.t);
      put(h.el, 'transform', `translate(${(h.dx * k).toFixed(1)} ${(h.dy * k).toFixed(1)})`);
    }
  }
  for (const l of parts.lights) put(l.el, 'opacity', reduced ? '1' : blinkAt(parts.time + l.t));
}

export function animateRoom(svg: SVGSVGElement): RoomMotion {
  const pools = new Map<RoomPool, Parts>(POOLS.map(pool => [pool, { heads: [], lights: [], time: 0 }]));
  let active: Parts[] = [], drones: Drone[] = [];
  let activity: RoomActivity = { fdm: false, resin: false, industrial: false, cure: false };
  let onScreen = true, reduced = false;
  // Each pool resumes where it paused, independently of the others.
  let orbT = 0, last = performance.now(), raf: number | undefined;
  const gate = frameGate();
  const num = (el: Element, k: string) => Number(el.getAttribute(k)) || 0;
  const poolOf = (el: Element) => pools.get(el.getAttribute('data-pool') as RoomPool) ?? pools.get('fdm')!;
  const drawDrones = () => {
    for (const d of drones) {
      const transform = reduced
        ? 'rotate(0 160 120)'
        : `rotate(${((((orbT + d.t) % d.dur) / d.dur) * 360).toFixed(1)} 160 120)`;
      put(d.el, 'transform', transform);
    }
  };

  const redraw = () => {
    for (const parts of pools.values()) drawParts(parts, reduced);
    drawDrones();
  };

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (!gate(now)) return;
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    for (const parts of active) {
      parts.time += dt;
      drawParts(parts, false);
    }
    orbT += dt;
    drawDrones();
  };

  const sync = () => {
    active = [];
    for (const [pool, parts] of pools) {
      if (activity[pool] && (parts.heads.length || parts.lights.length)) active.push(parts);
    }
    if (onScreen && !reduced && (active.length || drones.length)) {
      if (raf === undefined) { last = performance.now(); raf = requestAnimationFrame(frame); }
    } else stop();
  };

  const stop = () => {
    if (raf === undefined) return;
    cancelAnimationFrame(raf);
    raf = undefined;
  };
  const dispose = motionEffect(value => {
    if (value === reduced) return;
    reduced = value;
    redraw();
    sync();
  });

  return {
    rescan() {
      for (const parts of pools.values()) { parts.heads = []; parts.lights = []; }
      for (const el of svg.querySelectorAll('.hd')) poolOf(el).heads.push({
        el, dx: num(el, 'data-dx'), dy: num(el, 'data-dy'), t: num(el, 'data-t'),
      });
      for (const el of svg.querySelectorAll('.bl')) poolOf(el).lights.push({ el, t: num(el, 'data-t') });
      drones = [...svg.querySelectorAll('.orb')].map(el => ({ el, dur: num(el, 'data-dur') || 1, t: num(el, 'data-t') }));
      redraw();
      sync();
    },
    set(o) {
      activity = o.activity; onScreen = o.onScreen;
      sync();
    },
    destroy() { dispose(); stop(); },
  };
}
