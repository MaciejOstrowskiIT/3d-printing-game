// @vitest-environment jsdom
import { fireEvent } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { seededRng, type Ctx } from '../src/core/ctx';
import { createGame } from '../src/core/game';
import { createState, type GameState } from '../src/core/state';
import { pickTrendCooldown } from '../src/systems/market';
import { pickOrderCooldown } from '../src/systems/orders';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

/** #517: the next client and the next colour trend come after a random wait drawn with the seeded RNG, and the UI does
 *  not show how long that wait is. An accepted order keeps its deadline on screen. */

setupAppRenderTests();

const ctxOf = (rng: () => number): Ctx => ({ rng, offline: false, emit: () => {} });
const draws = (pickFn: (ctx: Ctx) => number, seed: number, n: number) => {
  const ctx = ctxOf(seededRng(seed));
  return Array.from({ length: n }, () => pickFn(ctx));
};

describe.each([
  ['order arrival', pickOrderCooldown, BAL.orderEvery],
  ['trend change', pickTrendCooldown, BAL.trendEvery],
] as const)('%s interval', (_name, pickFn, range) => {
  const [lo, hi] = range;

  it('is a real range, not a fixed interval', () => {
    expect(hi).toBeGreaterThan(lo);
    expect(pickFn(ctxOf(() => 0))).toBe(lo);
    expect(pickFn(ctxOf(() => 0.999999))).toBeLessThan(hi);
    expect(pickFn(ctxOf(() => 0.999999))).toBeGreaterThan(hi - 0.01);
  });

  it('stays inside its bounds and averages the middle of the range', () => {
    const xs = draws(pickFn, 11, 5000);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(lo);
    expect(Math.max(...xs)).toBeLessThan(hi);
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(Math.abs(mean - (lo + hi) / 2)).toBeLessThan((hi - lo) * 0.03);
    expect(new Set(xs.map(x => Math.round(x))).size).toBeGreaterThan(10);
  });

  it('is the same for the same seed and differs for another one', () => {
    expect(draws(pickFn, 42, 20)).toEqual(draws(pickFn, 42, 20));
    expect(draws(pickFn, 42, 20)).not.toEqual(draws(pickFn, 43, 20));
  });
});

describe('order and trend scheduling in the game', () => {
  /** Runs a seeded game and records the waits drawn after each declined order and each trend change. */
  function run(seed: number) {
    const g = createGame({ rng: seededRng(seed), state: { ...createState(), goal: 3, ordT: 0.01, trendT: 0.01, brkT: 1e9, mevT: 1e9 } });
    const orderWaits: number[] = [];
    const trendWaits: number[] = [];
    for (let i = 0; i < 400 && orderWaits.length < 5; i++) {
      const trendBefore = g.s.trend;
      g.tick(1);
      if (g.s.trend !== trendBefore) trendWaits.push(g.s.trendT);
      if (g.s.ord && !g.s.ord.acc) {
        g.act('odec');
        orderWaits.push(g.s.ordT);
      }
    }
    return { orderWaits, trendWaits };
  }

  it('draws every wait from its range, deterministically for a seed', () => {
    const a = run(5);
    expect(a.orderWaits.length).toBeGreaterThan(1);
    expect(a.trendWaits.length).toBeGreaterThan(0);
    for (const w of a.orderWaits) {
      expect(w).toBeGreaterThanOrEqual(BAL.orderEvery[0]);
      expect(w).toBeLessThan(BAL.orderEvery[1]);
    }
    // A trend change is noticed after the tick that drew it, so up to one second has already elapsed.
    for (const w of a.trendWaits) {
      expect(w).toBeGreaterThanOrEqual(BAL.trendEvery[0] - 1);
      expect(w).toBeLessThan(BAL.trendEvery[1]);
    }
    expect(new Set(a.orderWaits).size).toBe(a.orderWaits.length);
    expect(run(5)).toEqual(a);
  });
});

describe.each(['en', 'pl'] as const)('no countdowns to the next thing (%s)', lang => {
  const shop = (over: Partial<GameState> = {}): GameState => ({
    ...createState(), goal: 4, auto: 3, fil: 1e6, total: 1000, brkT: 1e9, mevT: 1e9, col: 0, trend: 2, trendT: 125, ordT: 45, ord: null, ...over,
  });
  const durations = /\d+\s*(?:s|min|h)\b|\d+:\d\d/;

  it('does not say when the next client calls', () => {
    const c = renderHealthyApp(shop(), lang);
    const special = c.querySelector<HTMLElement>('.orders-card .ord-row')!;
    expect(special.dataset.state).toBe('empty');
    expect(special.textContent).not.toMatch(durations);
    expect(special.textContent).toContain(lang === 'en' ? 'A client will call soon.' : 'Klient wkrótce się odezwie.');
  });

  it('does not say when the colour trend changes', () => {
    const c = renderHealthyApp(shop(), lang);
    fireEvent.click(c.querySelector<HTMLElement>('.workshop-sales-button[data-tut=sales]')!);
    const colours = c.querySelector('.sales-dialog[open] .sales-colour')!;
    expect(colours.querySelector('.sw .hot .sw-name')?.textContent).toBe(lang === 'en' ? 'red' : 'czerwony');
    expect(colours.textContent).not.toMatch(durations);
  });

  it('keeps the time left on an accepted order', () => {
    const ord = { n: 1250, got: 0, time: 90, left: 75, offer: BAL.orderOffer, acc: true, c: 2, pay: 25000 };
    const c = renderHealthyApp(shop({ ord }), lang);
    expect(c.querySelector('.orders-card .ord-row [role=timer]')?.textContent).toContain('1:15');
  });
});
