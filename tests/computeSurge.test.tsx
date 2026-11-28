// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { createGame } from '../src/core/game';
import { opsBaseRate, opsCap, opsRate } from '../src/core/formulas';
import { migrate, serialize } from '../src/core/save';
import { createState, type GameState } from '../src/core/state';
import { validSurge } from '../src/systems/computeSurge';
import { adGateLeft, PLACEMENT, placementReady } from '../src/systems/rewarded';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();

/** A shop at goal 5 (Research open) with room in memory and a few processors. */
const lab = (over: Partial<GameState> = {}) =>
  createGame({ state: { ...createState(), goal: 5, rep: 6, proc: 4, mem: 4, auto: 3, fil: 1e6, ...over } });

describe('Compute surge', () => {
  it('speeds up compute growth only while it runs', () => {
    const g = lab();
    const base = opsBaseRate(g.s);
    expect(g.act('ad:surge')).toBe(true);
    expect(g.s.surgeT).toBe(BAL.adSurgeSeconds);
    expect(g.s.adCd.surge).toBe(BAL.adSurgeCooldown);
    expect(opsRate(g.s)).toBeCloseTo(base * BAL.adSurgeMultiplier);
    g.tick(10);
    expect(g.s.ops).toBeCloseTo(base * 10 * BAL.adSurgeMultiplier);
    g.s.ops = 0;
    g.tick(BAL.adSurgeSeconds - 10);
    expect(g.s.surgeT).toBe(0);
    expect(opsRate(g.s)).toBeCloseTo(base);
    g.s.ops = 0;
    g.tick(10);
    expect(g.s.ops).toBeCloseTo(base * 10);
  });

  it('a long step only counts the part the surge still runs', () => {
    const g = lab({ mem: 1000 });
    const base = opsBaseRate(g.s);
    g.act('ad:surge');
    g.tick(BAL.adSurgeSeconds + 100);
    expect(g.s.ops).toBeCloseTo(base * (BAL.adSurgeSeconds * BAL.adSurgeMultiplier + 100));
  });

  it('respects the compute cap', () => {
    const g = lab();
    g.act('ad:surge');
    g.tick(BAL.adSurgeSeconds);
    expect(g.s.ops).toBe(opsCap(g.s));
  });

  it('is not offered before Research opens or while memory is full', () => {
    expect(lab({ goal: 4, rep: 0, proc: 1, mem: 1 }).act('ad:surge')).toBe(false);
    const full = lab();
    full.s.ops = opsCap(full.s);
    expect(full.act('ad:surge')).toBe(false);
    expect(full.s.adWin).toEqual([]);
  });

  it('has a cooldown in game time from activation', () => {
    const h = lab();
    h.act('ad:surge');
    h.tick(BAL.adSurgeSeconds + 1);
    h.s.ops = 0;
    expect(placementReady(h.s, PLACEMENT.surge)).toBe(false);
    expect(h.act('ad:surge')).toBe(false);
    h.tick(BAL.adSurgeCooldown - BAL.adSurgeSeconds - 1);
    h.s.ops = 0;
    expect(h.act('ad:surge')).toBe(true);
  });

  it('counts against the global ad limit', () => {
    const g = lab({ adWin: [BAL.adWindow - 30] });
    expect(adGateLeft(g.s)).toBeGreaterThan(0);
    expect(g.act('ad:surge')).toBe(false);
    const h = lab({ brk: 0.3, brkC: 1 });
    expect(h.act('ad:surge')).toBe(true);
    expect(h.act('adrepair')).toBe(false); // the shared gap holds
  });

  it('survives save and load; old saves start without a surge', () => {
    const g = lab();
    g.act('ad:surge');
    g.tick(30);
    const back = migrate(JSON.parse(serialize(g.s)));
    expect(back.surgeT).toBe(BAL.adSurgeSeconds - 30);
    expect(back.adCd.surge).toBe(BAL.adSurgeCooldown - 30);
    const old = JSON.parse(serialize(createState())) as Record<string, unknown>;
    delete old.surgeT;
    expect(migrate(old).surgeT).toBe(0);
  });

  it('save validation rejects an impossible surge', () => {
    const base = createState();
    expect(validSurge({ ...base, surgeT: 60, adCd: { surge: 600 } })).toBe(true);
    for (const surgeT of [-1, BAL.adSurgeSeconds + 1, NaN, 'x']) {
      expect(validSurge({ ...base, surgeT: surgeT as number, adCd: { surge: BAL.adSurgeCooldown } }), String(surgeT)).toBe(false);
    }
    expect(validSurge({ ...base, surgeT: 60, adCd: {} })).toBe(false); // a surge without its cooldown
    const bad = { ...JSON.parse(serialize(createState())), surgeT: BAL.adSurgeSeconds * 2 };
    expect(() => migrate(bad)).toThrow();
  });
});

describe('Compute surge in the Research tab', () => {
  it('shows the offer, then the time left while it runs', () => {
    const c = renderHealthyApp({ ...createState(), goal: 5, rep: 6, proc: 4, mem: 4, tab: 'r' }, 'en');
    const row = c.querySelector('[data-ad="surge"]')!;
    expect(row.textContent).toContain('Compute surge');
    expect(row.querySelector<HTMLButtonElement>('button')!.disabled).toBe(false);
    const on = renderHealthyApp({ ...createState(), goal: 5, rep: 6, proc: 4, mem: 4, tab: 'r', surgeT: 125, adCd: { order: 0, repair: 0, surge: 845 } }, 'pl');
    const active = on.querySelector('[data-ad="surge"]')!;
    expect(active.classList.contains('active')).toBe(true);
    expect(active.textContent).toContain('2:05');
  });

  it('is hidden before Research opens', () => {
    const c = renderHealthyApp({ ...createState(), goal: 4, auto: 3 }, 'en');
    expect(c.querySelector('[data-ad="surge"]')).toBeNull();
  });
});
