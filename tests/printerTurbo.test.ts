// @vitest-environment jsdom
import { signal } from '@preact/signals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createState, type GameState } from '../src/core/state';
import { prefs, setPrefs } from '../src/ui/i18n';
import { mountPrinter } from '../src/ui/scene/printer';
import { STACK_MAX, spoolSpin, stackSize, TURBO_DRAIN, TURBO_PER_PRESS, turboPress, turboStep } from '../src/ui/scene/printerTurbo';
import { animateRoom } from '../src/ui/scene/roomMotion';

describe('printer turbo pacing', () => {
  it('fills while held (a press every 170 ms) and drains when released', () => {
    const t = { charge: 0 };
    for (let i = 0; i < 20; i++) { turboPress(t); turboStep(t, 0.17); }
    turboPress(t);
    expect(t.charge).toBe(1);
    for (let i = 0; i < 10; i++) turboStep(t, 0.5);
    expect(t.charge).toBe(0);
  });

  it('barely moves with slow taps', () => {
    const t = { charge: 0 };
    for (let i = 0; i < 20; i++) { turboPress(t); turboStep(t, 0.5); }
    expect(t.charge).toBeLessThanOrEqual(TURBO_PER_PRESS);
    expect(TURBO_PER_PRESS / 0.5).toBeLessThan(TURBO_DRAIN);
  });

  it('spins the spool up with the charge', () => {
    expect(spoolSpin(0)).toBe(1);
    expect(spoolSpin(1)).toBeGreaterThan(spoolSpin(0.5));
    expect(spoolSpin(5)).toBe(spoolSpin(1));
  });

  it('shows a stack only at high rates, growing with the rate', () => {
    expect(stackSize(0)).toBe(0);
    expect(stackSize(0.9)).toBe(0);
    expect(stackSize(NaN)).toBe(0);
    expect(stackSize(1)).toBe(2);
    expect(stackSize(4)).toBe(3);
    expect(stackSize(1e9)).toBe(STACK_MAX);
    expect(stackSize(Infinity)).toBe(STACK_MAX);
  });
});

describe('printer scenes', () => {
  let frames: FrameRequestCallback[] = [];
  let now = 0;
  const cleanups: (() => void)[] = [];
  const run = (seconds: number) => {
    for (let k = 0; k < seconds * 20; k++) {
      now += 50;
      const due = frames; frames = [];
      due.forEach(fn => fn(now));
    }
  };
  const motion = prefs.value.motion;

  beforeEach(() => {
    frames = []; now = 0;
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { frames.push(fn); return frames.length; });
    vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
    vi.spyOn(performance, 'now').mockImplementation(() => now);
  });
  afterEach(() => {
    cleanups.splice(0).forEach(cleanup => cleanup());
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    setPrefs({ motion });
  });

  const createSvg = () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    document.body.append(svg);
    cleanups.push(() => svg.remove());
    return svg;
  };
  const mount = (s: GameState, getState = () => s) => {
    const svg = createSvg();
    const p = mountPrinter(svg, getState);
    cleanups.push(() => p.destroy());
    return { svg, p };
  };
  const mockSystemMotion = (matches: boolean) => {
    const query = Object.assign(new EventTarget(), { matches });
    const removeListener = vi.spyOn(query, 'removeEventListener');
    vi.stubGlobal('matchMedia', () => query);
    return {
      set(matches: boolean) {
        query.matches = matches;
        query.dispatchEvent(Object.assign(new Event('change'), { matches }));
      },
      removeListener,
    };
  };
  const width = (svg: SVGSVGElement) => Number(svg.querySelector('[data-p="turbofill"]')!.getAttribute('width'));
  const shownMinis = (svg: SVGSVGElement) =>
    [...svg.querySelector('[data-p="stack"]')!.children].filter(el => el.getAttribute('opacity') === '1').length;

  it('builds the turbo bar while presses keep coming and hides it again', () => {
    setPrefs({ motion: false });
    const { svg, p } = mount(createState());
    run(0.2);
    expect(width(svg)).toBe(0);
    for (let i = 0; i < 20; i++) { p.feed(0.1); run(0.17); }
    expect(p.turbo()).toBeGreaterThan(0.9);
    expect(width(svg)).toBeGreaterThan(140);
    run(5);
    expect(width(svg)).toBe(0);
    expect(svg.querySelector('[data-p="turbo"]')!.getAttribute('opacity')).toBe('0.00');
    p.destroy();
  });

  it('piles finished prints at high rates', () => {
    setPrefs({ motion: false });
    const fast = { ...createState(), auto: 2000, fil: 1e9 };
    const { svg, p } = mount(fast);
    let most = 0;
    for (let i = 0; i < 100; i++) { run(0.1); most = Math.max(most, shownMinis(svg)); }
    expect(most).toBeGreaterThan(1);
    p.destroy();
  });

  it('keeps one figurine at low rates', () => {
    setPrefs({ motion: false });
    // Tests run at pace 1 (tests/setup.ts), where the starting printer makes exactly one figurine a second: the
    // threshold of the stack (stackSize(1) = 2), not a low rate. A 5-second bust on the same printer is 0.2 a second.
    const slow = { ...createState(), mdl: 'bust', mdls: ['fig', 'bust'] };
    const { svg, p } = mount(slow);
    for (let i = 0; i < 40; i++) { p.feed(1); run(0.25); expect(shownMinis(svg)).toBe(0); }
    expect(shownMinis(svg)).toBe(0);
    p.destroy();
  });

  it('stays static with reduced motion: no turbo bar, a still stack', () => {
    setPrefs({ motion: true });
    const fast = { ...createState(), auto: 2000, fil: 1e9 };
    const { svg, p } = mount(fast);
    expect(shownMinis(svg)).toBeGreaterThan(0);
    for (let i = 0; i < 10; i++) { p.feed(1); run(0.1); }
    expect(width(svg)).toBe(0);
    expect(svg.querySelector('[data-p="stack"]')!.getAttribute('transform')).toBeNull();
    const still = shownMinis(svg);
    run(2);
    expect(shownMinis(svg)).toBe(still);
    expect(frames).toHaveLength(0);
    expect(p.isBusy()).toBe(false);
  });

  it('updates the visible static printer from state changes without scheduling frames', () => {
    setPrefs({ motion: true });
    const state = signal(createState());
    const { svg } = mount(state.peek(), () => state.value);
    const led = svg.querySelector('[data-p="led"]')!;
    expect(led.getAttribute('fill')).toBe('#3cc8e4');
    expect(shownMinis(svg)).toBeLessThan(STACK_MAX);
    state.value = { ...state.peek(), brk: 1, ph: 2 };
    expect(led.getAttribute('fill')).toBe('#ff4d3d');
    expect(shownMinis(svg)).toBe(STACK_MAX);
    expect(frames).toHaveLength(0);
  });

  it('pauses offscreen and resumes only when visible with full motion', () => {
    setPrefs({ motion: false });
    const disconnect = vi.fn();
    let report = (_visible: boolean) => {};
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: IntersectionObserverCallback) {
        report = visible => callback([{ isIntersecting: visible } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
      }
      observe() {}
      disconnect = disconnect;
    });
    const { svg, p } = mount({ ...createState(), auto: 2000, fil: 1e9 });
    const angle = () => svg.querySelector('[data-p="spool"]')!.getAttribute('transform');
    expect(frames).toHaveLength(0);
    report(true);
    report(true);
    expect(frames).toHaveLength(1);
    // Advance past the initial nozzle approach so the printer is extruding and turning the spool.
    run(0.35);
    const before = angle();
    report(false);
    expect(frames).toHaveLength(0);
    run(10);
    expect(angle()).toBe(before);
    report(true);
    run(0.05);
    expect(angle()).not.toBe(before);

    report(false);
    setPrefs({ motion: true });
    report(true);
    expect(svg.querySelector('[data-p="gantry"]')!.getAttribute('transform')).toBe('translate(0 0)');
    expect(frames).toHaveLength(0);
    report(false);
    setPrefs({ motion: false });
    expect(frames).toHaveLength(0);
    report(true);
    expect(frames).toHaveLength(1);

    p.destroy();
    expect(disconnect).toHaveBeenCalledOnce();
    report(false);
    report(true);
    setPrefs({ motion: true });
    setPrefs({ motion: false });
    expect(frames).toHaveLength(0);
  });

  it('reacts to live system motion changes and respects the game preference override', () => {
    const media = mockSystemMotion(false);
    setPrefs({ motion: undefined });
    const { p } = mount(createState());
    expect(frames).toHaveLength(1);
    media.set(true);
    expect(frames).toHaveLength(0);
    setPrefs({ motion: false });
    expect(frames).toHaveLength(1);
    media.set(false);
    media.set(true);
    expect(frames).toHaveLength(1);
    setPrefs({ motion: undefined });
    expect(frames).toHaveLength(0);
    media.set(false);
    expect(frames).toHaveLength(1);

    p.destroy();
    expect(media.removeListener).toHaveBeenCalledWith('change', expect.any(Function));
    media.set(true);
    media.set(false);
    expect(frames).toHaveLength(0);
  });

  it('pauses room motion while offscreen and redraws statically when system motion is reduced', () => {
    const media = mockSystemMotion(true);
    setPrefs({ motion: undefined });
    const svg = createSvg();
    svg.innerHTML = '<g class="hd" data-dx="30" data-t="0.55"></g>';
    const room = animateRoom(svg);
    cleanups.push(() => room.destroy());
    const activity = { fdm: true, resin: false, industrial: false, cure: false };
    const transform = () => svg.firstElementChild!.getAttribute('transform');
    room.rescan();
    room.set({ activity, onScreen: true });
    expect(transform()).toBe('translate(0 0)');
    expect(frames).toHaveLength(0);
    media.set(false);
    run(0.1);
    const before = transform();
    expect(before).not.toBe('translate(0 0)');
    room.set({ activity, onScreen: false });
    expect(frames).toHaveLength(0);
    run(1);
    expect(transform()).toBe(before);
    media.set(true);
    expect(transform()).toBe('translate(0 0)');
    media.set(false);
    expect(frames).toHaveLength(0);
    room.set({ activity, onScreen: true });
    expect(frames).toHaveLength(1);

    room.destroy();
    expect(media.removeListener).toHaveBeenCalledWith('change', expect.any(Function));
    media.set(true);
    media.set(false);
    expect(frames).toHaveLength(0);
  });
});
