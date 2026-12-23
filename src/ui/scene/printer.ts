import { effect, signal } from '@preact/signals';
import { COLORS } from '../../content/colors';
import { resolvePrinterSkin, type PrinterSkin } from '../../content/printerSkins';
import { gpu, model, rate1 } from '../../core/formulas';
import type { GameState } from '../../core/state';
import { rateOn } from '../../systems/fleet';
import { frameGate, steadyGate } from '../frameCap';
import { motionEffect, prefs, t } from '../i18n';
import { owned } from '../shop';
import { headStateAt, layerSpeed, PARK_DELAY, spoolSpeed, stepHeadPrint } from './printerMotion';
import { STACK_MAX, spoolSpin, stackSize, turboPress, turboStep, type Turbo } from './printerTurbo';

/** Printer close-up SVG. Elements tagged with data-p are driven by the animation. */
export const PRINTER_SVG = `<rect x="18" y="224" width="284" height="10" rx="4" fill="#0003"/>
<rect x="40" y="20" width="16" height="204" rx="3" fill="var(--frame)"/>
<rect x="264" y="20" width="16" height="204" rx="3" fill="var(--frame)"/>
<rect x="40" y="14" width="240" height="18" rx="4" fill="var(--frame)"/>
<rect x="44" y="16" width="232" height="3" rx="1.5" fill="#ffffff22"/>
<g data-p="turbo" opacity="0"><text data-p="turbotxt" x="58" y="26.6" font-size="7" font-weight="700" letter-spacing=".4" fill="#ffd27a">TURBO</text>
<rect x="90" y="20.5" width="160" height="6" rx="3" fill="#0006"/><rect data-p="turbofill" x="90" y="20.5" width="0" height="6" rx="3" fill="#ff8a2a"/></g>
<rect x="30" y="206" width="260" height="20" rx="5" fill="var(--frame)"/>
<rect x="66" y="196" width="188" height="12" rx="3" fill="#c9b37a"/>
<rect x="66" y="196" width="188" height="3" rx="1.5" fill="#fff6"/>
<circle cx="270" cy="216" r="4" data-p="led" fill="#3cc8e4"/>
<g data-p="vase"></g>
<g data-p="stack"></g>
<g data-p="gantry">
<rect x="56" y="70" width="208" height="8" rx="3" fill="#3a3c45"/>
<rect x="56" y="70" width="208" height="2" fill="#ffffff26"/>
<g data-p="head">
<rect x="140" y="58" width="40" height="34" rx="5" fill="#2f3039"/>
<rect x="140" y="58" width="40" height="5" rx="2" fill="#ffffff2a"/>
<circle cx="160" cy="75" r="7" fill="#4a4c57"/><circle cx="160" cy="75" r="3" fill="#2f3039"/>
<path d="M154 92h12l-3 10h-6z" fill="#b8a46b"/>
<circle data-p="glow" cx="160" cy="104" r="5" fill="#ffb347" opacity="0"/>
<circle cx="160" cy="104" r="2" fill="#ff6a1f"/>
</g>
</g>
<path data-p="filpath" d="M270 32 C 300 40, 300 70, 160 58" stroke="#fff" stroke-width="2.5" fill="none" opacity=".9"/>
<circle cx="292" cy="40" r="20" fill="#f4efe9" stroke="var(--frame)" stroke-width="5"/>
<g data-p="spool"><circle cx="292" cy="40" r="6" fill="var(--frame)"/><rect x="290.5" y="22" width="3" height="10" rx="1.5" fill="var(--frame)" opacity=".55"/><rect x="290.5" y="48" width="3" height="10" rx="1.5" fill="var(--frame)" opacity=".55"/></g>`;




/** Writes an attribute only when its value changes: an unchanged write still invalidates style and paint. */
const put = (el: Element, name: string, value: string) => { if (el.getAttribute(name) !== value) el.setAttribute(name, value); };
const unset = (el: Element, name: string) => { if (el.hasAttribute(name)) el.removeAttribute(name); };
const pageHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

export interface PrinterOptions {
  /** Own frame rate, for a printer that animates alone (the title screen). Omitted: the shared 20 fps slots of
   *  ui/frameCap.ts, so the in-game close-up redraws in the same display frames as the counters. */
  fps?: number;
}

/** The skin only sets the frame colour variable on the SVG; without one the markup is untouched. */
const applySkin = (svgEl: SVGSVGElement, skin: PrinterSkin | undefined) => {
  if (skin) {
    if (svgEl.style.getPropertyValue('--frame') !== skin.frame) svgEl.style.setProperty('--frame', skin.frame);
  } else if (svgEl.style.getPropertyValue('--frame')) {
    svgEl.style.removeProperty('--frame');
  }
};

/** Layer-by-layer print animation. Reactive reads in getState refresh the static scene when motion is reduced.
 *  Motion is time-based (scene/printerMotion.ts): positions come from the elapsed time, not from a step per frame, and
 *  only transforms change per frame, apart from the filament line. */
export function mountPrinter(svg: SVGSVGElement, getState: () => GameState, opts: PrinterOptions = {}) {
  svg.innerHTML = PRINTER_SVG;
  const disposeSkin = effect(() => {
    applySkin(svg, resolvePrinterSkin(prefs.value.printerSkin, owned.value));
  });
  const q = (k: string) => svg.querySelector(`[data-p="${k}"]`) as SVGElement;
  const vase = q('vase'), gantry = q('gantry'), head = q('head'), filpath = q('filpath'), glow = q('glow'), spool = q('spool'), led = q('led');
  const turbo = q('turbo'), turboFill = q('turbofill'), turboTxt = q('turbotxt'), stack = q('stack');
  const spoolBody = spool.previousElementSibling as SVGElement;
  // The piece being printed takes its layer widths from the selected model (content/models.ts).
  let VW: number[] = [], NL = 0, layers: SVGElement[] = [], minis: SVGElement[] = [], miniLayers: SVGElement[] = [], mdl = '';
  // stack: finished prints piled beside the machine at high rates; leave: seconds left of the pile sliding away.
  const A = { layer: 0, x: 0, work: 0, eject: 0, rot: 0, last: performance.now(), col: -1, stack: 0, leave: 0 };
  // The nozzle position eases out jumps (new layer, approach, parking) and follows steady motion exactly.
  const H = headStateAt(210, 40);
  const T: Turbo = { charge: 0 };
  const applyShape = (id: string, shape: number[]) => {
    mdl = id; VW = shape; NL = shape.length;
    // Full-size layers, hidden until printed; the layer in progress grows with a horizontal scale from its start edge.
    vase.innerHTML = VW.map((w, i) => `<rect x="${(160 - w / 2).toFixed(1)}" y="${188 - i * 8}" width="${w.toFixed(1)}" height="8.4" rx="2.5" stroke-width=".6" visibility="hidden"/>`).join('');
    layers = [...vase.children] as SVGElement[];
    // Small copies of the piece for the stack, in the free corner right of the machine (x 290..318).
    const sc = Math.min(0.26, 26 / Math.max(...VW)), hm = NL * 8 * sc;
    let m = '';
    for (let k = 0; k < STACK_MAX; k++) {
      const bottom = 231 - k * (hm + 0.8);
      m += `<g opacity="0">${VW.map((w, i) => `<rect x="${(304 - (w * sc) / 2).toFixed(1)}" y="${(bottom - (i + 1) * 8 * sc).toFixed(1)}" width="${(w * sc).toFixed(1)}" height="${(8 * sc + 0.3).toFixed(1)}" rx=".8"/>`).join('')}</g>`;
    }
    stack.innerHTML = m;
    minis = [...stack.children] as SVGElement[];
    miniLayers = [...stack.querySelectorAll('rect')] as SVGElement[];
    A.layer = 0; A.x = 0; A.work = Math.min(A.work, NL); A.col = -1; A.stack = 0; A.leave = 0; A.eject = 0;
    H.parked = true; H.approaching = false; H.idle = PARK_DELAY;
  };
  const applyColor = (i: number) => {
    const C = COLORS[i] ?? COLORS[0];
    layers.forEach((l, k) => { put(l, 'fill', k % 2 ? C.c2 : C.c); put(l, 'stroke', C.st); });
    miniLayers.forEach((l, k) => { put(l, 'fill', (k % NL) % 2 ? C.c2 : C.c); });
    put(spoolBody, 'fill', C.c);
    put(filpath, 'stroke', C.c);
  };
  /** Shows layer i at share k of its width (0 hidden, 1 whole); odd layers grow from the right, like the nozzle. */
  const drawLayer = (i: number, k: number) => {
    const l = layers[i];
    if (!(k > 0)) { put(l, 'visibility', 'hidden'); return; }
    put(l, 'visibility', 'visible');
    if (k >= 1) { unset(l, 'transform'); return; }
    const w = VW[i], edge = i % 2 ? 160 + w / 2 : 160 - w / 2;
    put(l, 'transform', `matrix(${k.toFixed(3)} 0 0 1 ${(edge * (1 - k)).toFixed(2)} 0)`);
  };
  const drawHead = (hx: number, hy: number) => {
    put(gantry, 'transform', `translate(0 ${hy.toFixed(1)})`);
    put(head, 'transform', `translate(${(hx - 160).toFixed(1)} 0)`);
    put(filpath, 'd', `M270 32 C 300 40, 300 ${(70 + hy).toFixed(1)}, ${hx.toFixed(1)} ${(58 + hy).toFixed(1)}`);
  };

  const prepare = (s: GameState) => {
    const m = model(s);
    if (m.id !== mdl) applyShape(m.id, m.shape);
    if (A.col !== s.col) { A.col = s.col; applyColor(s.col); }
    put(led, 'fill', s.brk > 0 ? '#ff4d3d' : '#3cc8e4');
    const label = t('turbo');
    if (turboTxt.textContent !== label) turboTxt.textContent = label;
    // Pieces a second on this machine's model decide how big a stack of finished prints is shown (0 = one figurine).
    return stackSize(s.ph === 2 ? Infinity : rateOn(s, s.mdl) / Math.max(m.seconds, 1e-6));
  };

  const drawStatic = () => {
    const cap = prepare(getState());
    // Static printer: finished piece, head parked, nothing moving.
    A.eject = 0; A.layer = NL; A.x = 0;
    unset(vase, 'transform'); put(vase, 'opacity', '1');
    for (let i = 0; i < NL; i++) drawLayer(i, 1);
    Object.assign(H, headStateAt(210, 0));
    H.layer = NL;
    put(gantry, 'transform', 'translate(0 0)');
    put(head, 'transform', 'translate(50.0 0)');
    put(filpath, 'd', 'M270 32 C 300 40, 300 70, 210.0 58');
    put(glow, 'opacity', '0');
    // No turbo bar; the stack stands still at its full size.
    A.leave = 0; A.stack = cap;
    put(turbo, 'opacity', '0');
    unset(stack, 'transform'); put(stack, 'opacity', '1');
    minis.forEach((el, k) => put(el, 'opacity', k < A.stack ? '1' : '0'));
  };

  let raf: number | undefined;
  const gate = opts.fps ? steadyGate(opts.fps) : frameGate();
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    // Skipped frames leave A.last alone, so the next step covers the whole gap. A long gap (a stalled tab) is cut
    // to 0.1 s, so nothing jumps ahead when the page comes back.
    if (!gate(now)) return;
    const s = getState();
    const dt = Math.min(0.1, Math.max(0, (now - A.last) / 1000));
    A.last = now;
    const cap = prepare(s);
    const sp = s.ph === 2;
    const auto = sp || (s.ph === 1 && rate1(s) > 0 && s.fil >= gpu(s));
    if (auto && A.work < NL) A.work = NL;
    const r = sp ? 1e6 : rate1(s);
    // Print speed follows the production rate; it only changes the speed, never the position reached so far.
    const speed = (w: number) => layerSpeed(r, A.work, w);
    let ejecting = false;
    if (A.eject > 0) {
      ejecting = true;
      A.eject -= dt;
      const k = Math.max(0, A.eject / 0.4);
      put(vase, 'transform', `translate(${((1 - k) * 70).toFixed(1)} 0)`);
      put(vase, 'opacity', k.toFixed(2));
      if (A.eject <= 0) {
        A.layer = 0; A.x = 0; unset(vase, 'transform'); put(vase, 'opacity', '1');
        // At high rates the finished piece lands on the stack; a full stack leaves the machine.
        if (cap > 0 && A.leave <= 0 && ++A.stack >= cap) A.leave = 0.5;
      }
    } else if (A.layer >= NL) {
      ejecting = true;
      // A finished piece left standing (after reduced motion) goes once there is new work.
      if (A.work > 0) A.eject = 0.4;
    }
    const v = !ejecting && A.work > 0 && A.layer < NL ? speed(VW[A.layer]) : 0;
    const step = stepHeadPrint(A, H, VW, dt, speed, ejecting);
    if (step.finished) { A.eject = 0.4; A.x = 0; }
    for (let i = 0; i < NL; i++) drawLayer(i, i < A.layer ? 1 : i === A.layer && A.eject <= 0 ? A.x : 0);
    drawHead(step.hx, step.hy);
    put(glow, 'opacity', step.extruding ? (0.5 + 0.3 * Math.sin(now / 60)).toFixed(2) : '0');
    turboStep(T, dt);
    if (step.extruding) A.rot = (A.rot + spoolSpeed(v, spoolSpin(T.charge)) * step.extrudeDt) % 360;
    put(spool, 'transform', `rotate(${A.rot.toFixed(1)} 292 40)`);
    put(turbo, 'opacity', Math.min(1, T.charge * 5).toFixed(2));
    put(turboFill, 'width', (160 * T.charge).toFixed(1));
    put(turboFill, 'fill', T.charge >= 0.99 ? '#ffd23a' : '#ff8a2a');

    if (cap === 0 && A.leave <= 0) A.stack = 0;
    if (A.leave > 0) {
      A.leave -= dt;
      const k = Math.max(0, A.leave / 0.5);
      put(stack, 'transform', `translate(${((1 - k) * 30).toFixed(1)} 0)`);
      put(stack, 'opacity', k.toFixed(2));
      if (A.leave <= 0) { A.stack = 0; unset(stack, 'transform'); put(stack, 'opacity', '1'); }
    }
    minis.forEach((el, k) => put(el, 'opacity', k < A.stack ? '1' : '0'));
  };

  const canObserve = typeof IntersectionObserver === 'function';
  const onScreen = signal(!canObserve);
  const io = canObserve ? new IntersectionObserver(entries => {
    onScreen.value = entries[entries.length - 1].isIntersecting;
  }) : null;
  // A hidden tab stops the loop outright (browsers only slow requestAnimationFrame down in some cases).
  const pageShown = signal(!pageHidden());
  const onVisibility = () => { pageShown.value = !pageHidden(); };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
  let reduced = false;
  const stop = () => {
    if (raf === undefined) return;
    cancelAnimationFrame(raf);
    raf = undefined;
  };
  const dispose = motionEffect(value => {
    reduced = value;
    const visible = onScreen.value && pageShown.value;
    if (!visible || reduced) stop();
    if (reduced) {
      A.work = 0;
      T.charge = 0;
      if (visible) drawStatic();
    } else if (visible && raf === undefined) {
      // Resume where it paused: only the clock restarts, so the first step after a pause is a short one.
      A.last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  });
  io?.observe(svg);

  return {
    /** A click queues its share of a piece (1 = a whole piece) in the animation. */
    feed(share = 1) {
      if (reduced) return;
      A.work = Math.min(A.work + NL * share, NL * 3);
      turboPress(T);
    },
    /** Turbo bar charge, 0..1 (for tests). */
    turbo() { return T.charge; },
    isBusy() { return A.work > 0; },
    destroy() {
      disposeSkin(); dispose(); stop(); io?.disconnect();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
