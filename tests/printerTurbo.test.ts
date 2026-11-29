// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createState, type GameState } from '../src/core/state';
import { prefs, setPrefs } from '../src/ui/i18n';
import { mountPrinter } from '../src/ui/scene/printer';
import { STACK_MAX, spoolSpin, stackSize, TURBO_DRAIN, TURBO_PER_PRESS, turboPress, turboStep } from '../src/ui/scene/printerTurbo';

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

describe('printer close-up', () => {
  let frames: FrameRequestCallback[] = [];
  let now = 0;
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
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); setPrefs({ motion }); });

  const mount = (s: GameState) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    document.body.append(svg);
    return { svg, p: mountPrinter(svg, () => s) };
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
    const { svg, p } = mount(createState());
    for (let i = 0; i < 40; i++) { p.feed(1); run(0.25); }
    expect(shownMinis(svg)).toBe(0);
    p.destroy();
  });

  it('stays static with reduced motion: no turbo bar, a still stack', () => {
    setPrefs({ motion: true });
    const fast = { ...createState(), auto: 2000, fil: 1e9 };
    const { svg, p } = mount(fast);
    for (let i = 0; i < 10; i++) { p.feed(1); run(0.1); }
    expect(width(svg)).toBe(0);
    expect(svg.querySelector('[data-p="stack"]')!.getAttribute('transform')).toBeNull();
    const still = shownMinis(svg);
    run(2);
    expect(shownMinis(svg)).toBe(still);
    p.destroy();
  });
});
