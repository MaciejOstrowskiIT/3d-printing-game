// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { demand, marketMul, rushLeft, rushMul } from '../src/core/formulas';
import { createGame } from '../src/core/game';
import { migrate, serialize } from '../src/core/save';
import { createState, type GameState } from '../src/core/state';
import { adGateLeft, PLACEMENT, placementReady } from '../src/systems/rewarded';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();

/** A garage with unsold figurines piling up. */
const shop = (over: Partial<GameState> = {}) =>
  createGame({ state: { ...createState(), goal: 4, auto: 3, fil: 1e6, sold: 40, inv: 30, ...over } });

describe('Rush of customers', () => {
  it('raises demand only while it runs', () => {
    const g = shop();
    const base = demand(g.s);
    expect(g.act('ad:rush')).toBe(true);
    expect(g.s.adCd.rush).toBe(BAL.adRushCooldown);
    expect(rushLeft(g.s)).toBe(BAL.adRushSeconds);
    expect(demand(g.s)).toBeCloseTo(base * BAL.adRushDemand);
    g.tick(BAL.adRushSeconds - 1);
    expect(rushLeft(g.s)).toBeCloseTo(1);
    expect(rushLeft(migrate(JSON.parse(serialize(g.s))))).toBeCloseTo(1); // survives a reload
    g.tick(2);
    expect(rushLeft(g.s)).toBe(0);
    expect(rushMul(g.s)).toBe(1); // market events may have started meanwhile, so check the rush part alone
  });

  it('stacks with campaigns and market events, inside the market clamp', () => {
    const g = shop({ mkt: 4 });
    const base = demand(g.s);
    g.s.mfx = [{ id: 'holiday', t: 60 }];
    const holiday = demand(g.s);
    expect(holiday).toBeCloseTo(base * 2);
    expect(g.act('ad:rush')).toBe(true);
    expect(demand(g.s)).toBeCloseTo(holiday * BAL.adRushDemand);
    // Viral (×3) with the rush would be ×4.5: the shared clamp holds it at the top of the range.
    g.s.mfx = [{ id: 'viral', t: 20 }];
    expect(marketMul(g.s, 'demand')).toBe(BAL.marketMulRange[1]);
    // A campaign still multiplies on top of the clamped market effects.
    const before = demand(g.s);
    g.s.mkt++;
    expect(demand(g.s)).toBeCloseTo(before * BAL.marketingGrowth);
  });

  it('has a cooldown from activation and respects the global limit', () => {
    const g = shop();
    expect(g.act('ad:rush')).toBe(true);
    g.tick(BAL.adRushSeconds + 1);
    expect(g.act('ad:rush')).toBe(false); // cooling down
    g.tick(BAL.adRushCooldown - BAL.adRushSeconds);
    expect(g.s.adCd.rush).toBe(0);
    g.s.inv = 30; // customers bought the stock meanwhile
    expect(g.act('ad:rush')).toBe(true);

    const h = shop();
    h.s.adWin = [BAL.adWindow - 10]; // another ad 10 s ago
    expect(adGateLeft(h.s)).toBeGreaterThan(0);
    expect(placementReady(h.s, PLACEMENT.rush)).toBe(false);
    expect(h.act('ad:rush')).toBe(false);
    expect(h.s.adCd.rush).toBeUndefined();
  });

  it('is offered only when more customers would sell something', () => {
    expect(shop({ inv: 0 }).act('ad:rush')).toBe(false); // demand already takes everything
    expect(shop({ inv: BAL.adRushMinStock - 1 }).act('ad:rush')).toBe(false);
    expect(shop({ inv: BAL.adRushMinStock }).act('ad:rush')).toBe(true);
    // Dynamic pricing turns extra demand into a higher price, even with no stock.
    const auto = shop({ inv: 0, done: ['autocena'], amOn: { autocena: true } });
    expect(placementReady(auto.s, PLACEMENT.rush)).toBe(true);
    expect(shop({ sold: 0 }).act('ad:rush')).toBe(false); // nothing sold yet
    expect(shop({ ph: 2 }).act('ad:rush')).toBe(false); // no customers in space
  });

  it('loads old saves without a rush and rejects impossible timers', () => {
    const old = JSON.parse(serialize(createState()));
    delete old.adCd.rush;
    expect(rushLeft(migrate(old))).toBe(0);
    const bad = { ...JSON.parse(serialize(createState())), adCd: { order: 0, repair: 0, rush: BAL.adRushCooldown + 1 } };
    expect(() => migrate(bad)).toThrow();
    const neg = { ...JSON.parse(serialize(createState())), adCd: { order: 0, repair: 0, rush: -5 } };
    expect(() => migrate(neg)).toThrow();
  });
});

describe('Rush of customers in the Workshop', () => {
  it('shows the offer, then the time left while it runs', () => {
    const c = renderHealthyApp({ ...createState(), goal: 4, auto: 3, sold: 40, inv: 30 }, 'en');
    const row = c.querySelector('[data-ad="rush"]')!;
    expect(row.textContent).toContain('Rush of customers');
    expect(row.querySelector<HTMLButtonElement>('button')!.disabled).toBe(false);
    const left = 65;
    const on = renderHealthyApp({ ...createState(), goal: 4, auto: 3, sold: 40, inv: 30,
      adCd: { order: 0, repair: 0, rush: BAL.adRushCooldown - BAL.adRushSeconds + left } }, 'pl');
    const active = on.querySelector('[data-ad="rush"]')!;
    expect(active.classList.contains('active')).toBe(true);
    expect(active.textContent).toContain('1:05');
    expect(active.textContent).toContain('popytu');
  });

  it('is hidden when stock is empty and nothing is cooling down', () => {
    const c = renderHealthyApp({ ...createState(), goal: 4, auto: 3, sold: 40, inv: 0 }, 'en');
    expect(c.querySelector('[data-ad="rush"]')).toBeNull();
  });
});
