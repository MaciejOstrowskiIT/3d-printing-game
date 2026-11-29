// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { createGame } from '../src/core/game';
import { exportSave, importSave, migrate, serialize } from '../src/core/save';
import { createState, type GameState } from '../src/core/state';
import { printWork } from '../src/systems/production';
import { piecesPerSecond, polishSize } from '../src/systems/qualityPolish';
import { adGateLeft, PLACEMENT, placementReady } from '../src/systems/rewarded';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();

const ctx = { rng: () => 0.5, offline: false, emit: () => {} };
const P = BAL.precisionPremium;

/** A workshop with the quality controls unlocked and plenty of filament. */
const shop = (over: Partial<GameState> = {}) =>
  createGame({ state: { ...createState(), goal: BAL.qualityUnlockGoal, auto: 3, fil: 1e6, zl: 1000, ...over } });

describe('Quality polish', () => {
  it('polishes about BAL.adPolishSeconds of output, at least BAL.adPolishMinPieces', () => {
    const g = shop({ auto: 40 });
    const rate = piecesPerSecond(g.s);
    expect(rate).toBeGreaterThan(0);
    expect(polishSize(g.s)).toBe(Math.max(BAL.adPolishMinPieces, Math.ceil(rate * BAL.adPolishSeconds)));
    expect(polishSize(g.s)).toBeGreaterThan(polishSize(shop({ auto: 3 }).s)); // more printers, more pieces
    expect(polishSize(shop({ auto: 0, spd: 0.01 }).s)).toBe(BAL.adPolishMinPieces);
    expect(g.act('ad:polish')).toBe(true);
    expect(g.s.polish).toBe(Math.max(BAL.adPolishMinPieces, Math.ceil(rate * BAL.adPolishSeconds)));
    expect(g.s.log[0]).toEqual({ k: 'polishOn', a: [g.s.polish] });
  });

  it('gives the precision premium to exactly the next N pieces, at full speed', () => {
    const g = shop();
    const N = polishSize(g.s);
    expect(g.act('ad:polish')).toBe(true);
    expect(g.s.polish).toBe(N);
    expect(g.s.adCd.polish).toBe(BAL.adPolishCooldown);
    expect(g.s.precision).toBe(false); // no slowdown
    printWork(g.s, ctx, N - 1);
    expect(g.s.polish).toBe(1);
    expect(g.s.stockPremium).toBeCloseTo(P);
    printWork(g.s, ctx, 3); // the last polished piece and two plain ones
    expect(g.s.polish).toBe(0);
    expect(g.s.inv).toBe(N + 2);
    expect(g.s.stockPremium).toBeCloseTo((N * P) / (N + 2));
  });

  it('splits a larger batch between polished and plain pieces', () => {
    const g = shop();
    g.act('ad:polish');
    printWork(g.s, ctx, g.s.polish * 2);
    expect(g.s.polish).toBe(0);
    expect(g.s.stockPremium).toBeCloseTo(P / 2);
  });

  it('never stacks above the precision premium and waits while precision mode is on', () => {
    const g = shop();
    g.act('ad:polish');
    const N = g.s.polish;
    g.act('precision');
    printWork(g.s, ctx, 10);
    expect(g.s.stockPremium).toBeCloseTo(P);
    expect(g.s.polish).toBe(N); // not used up while precision pays the premium anyway
    g.act('precision');
    printWork(g.s, ctx, 10);
    expect(g.s.stockPremium).toBeCloseTo(P);
    expect(g.s.polish).toBe(N - 10);
  });

  it('pieces that fill an accepted special order do not use up polished pieces', () => {
    const g = shop({ ord: { n: 20, got: 0, time: 300, left: 300, offer: 0, acc: true, c: 1, pay: 100 }, ordT: 1e9 });
    g.act('ad:polish');
    const N = g.s.polish;
    printWork(g.s, ctx, 15); // all into the order
    expect(g.s.ord!.got).toBe(15);
    expect(g.s.polish).toBe(N);
    expect(g.s.inv).toBe(0);
    printWork(g.s, ctx, 10); // 5 finish the order, 5 go to stock polished
    expect(g.s.ordDone).toBe(1);
    expect(g.s.polish).toBe(N - 5);
    expect(g.s.inv).toBe(5);
    expect(g.s.stockPremium).toBeCloseTo(P);
  });

  it('is offered only when quality matters', () => {
    expect(shop({ goal: BAL.qualityUnlockGoal - 1 }).act('ad:polish')).toBe(false); // quality not unlocked yet
    expect(shop({ precision: true }).act('ad:polish')).toBe(false); // already at full precision
    expect(shop({ ph: 2 }).act('ad:polish')).toBe(false);
    expect(shop({ polish: 5 }).act('ad:polish')).toBe(false); // pieces still left: no refill
  });

  it('has a cooldown from activation and respects the global limit', () => {
    const g = shop();
    expect(g.act('ad:polish')).toBe(true);
    printWork(g.s, ctx, g.s.polish);
    g.tick(1);
    expect(g.act('ad:polish')).toBe(false); // cooling down
    g.tick(BAL.adPolishCooldown);
    expect(g.s.adCd.polish).toBe(0);
    expect(g.act('ad:polish')).toBe(true);

    const h = shop();
    h.s.adWin = [BAL.adWindow - 10]; // another ad 10 s ago
    expect(adGateLeft(h.s)).toBeGreaterThan(0);
    expect(placementReady(h.s, PLACEMENT.polish)).toBe(false);
    expect(h.act('ad:polish')).toBe(false);
    expect(h.s.adCd.polish).toBeUndefined();
  });

  it('keeps the pieces left in the save, loads old saves and rejects impossible values', () => {
    const g = shop();
    g.act('ad:polish');
    const N = g.s.polish;
    printWork(g.s, ctx, 30);
    expect(importSave(exportSave(g.s))!.polish).toBe(N - 30);
    const old = JSON.parse(serialize(createState()));
    delete old.polish;
    expect(migrate(old).polish).toBe(0);
    for (const polish of [-1, BAL.adPolishMaxPieces + 1, 2.5]) {
      expect(() => migrate({ ...JSON.parse(serialize(createState())), polish })).toThrow();
    }
    const cd = { ...JSON.parse(serialize(createState())), adCd: { order: 0, repair: 0, polish: BAL.adPolishCooldown + 1 } };
    expect(() => migrate(cd)).toThrow();
  });
});

describe('Quality polish in the Print quality card', () => {
  const base = { ...createState(), goal: BAL.qualityUnlockGoal, auto: 3 };

  it('shows the offer, then the pieces left', () => {
    const c = renderHealthyApp(base, 'en');
    const row = c.querySelector('[data-ad="polish"]')!;
    expect(row.textContent).toContain('Quality polish');
    expect(row.querySelector<HTMLButtonElement>('button')!.disabled).toBe(false);
    const on = renderHealthyApp({ ...base, polish: 42, adCd: { order: 0, repair: 0, polish: 500 } }, 'pl');
    const active = on.querySelector('[data-ad="polish"]')!;
    expect(active.classList.contains('active')).toBe(true);
    expect(active.textContent).toContain('zostało 42 szt.');
  });

  it('is hidden at full precision and before quality is unlocked', () => {
    expect(renderHealthyApp({ ...base, precision: true }, 'en').querySelector('[data-ad="polish"]')).toBeNull();
    expect(renderHealthyApp({ ...base, goal: BAL.qualityUnlockGoal - 1 }, 'en').querySelector('[data-ad="polish"]')).toBeNull();
  });
});
