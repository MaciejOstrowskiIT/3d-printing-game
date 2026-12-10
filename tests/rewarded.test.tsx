// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { BAL } from '../src/content/balance';
import { createGame } from '../src/core/game';
import { migrate, serialize } from '../src/core/save';
import { createState, type GameState } from '../src/core/state';
import { en } from '../src/content/i18n/en';
import { pl } from '../src/content/i18n/pl';
import { adGateLeft, PLACEMENT, PLACEMENTS, placementReady, validRewarded } from '../src/systems/rewarded';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();

const order = { n: 20, got: 5, time: 100, left: 80, offer: 0, acc: true, c: 1, pay: 123.5 };
const shop = (over: Partial<GameState> = {}) => createGame({ state: { ...createState(), goal: 4, auto: 3, fil: 1e6, ...over } });

describe('Instant delivery', () => {
  it('finishes the accepted order, pays it, and starts its cooldown', () => {
    const g = shop({ ord: { ...order } });
    const zl = g.s.zl;
    expect(g.act('adorder')).toBe(true);
    expect(g.s.ord).toBeNull();
    expect(g.s.ordDone).toBe(1);
    expect(g.s.zl).toBeCloseTo(zl + order.pay);
    expect(g.s.adCd.order).toBe(BAL.adOrderCooldown);
    expect(g.s.adCd.repair).toBe(0);
  });

  it('needs an accepted order and no cooldown', () => {
    expect(shop().act('adorder')).toBe(false);
    expect(shop({ ord: { ...order, acc: false } }).act('adorder')).toBe(false);
    const g = shop({ ord: { ...order } });
    g.act('adorder');
    g.s.ord = { ...order };
    expect(g.act('adorder')).toBe(false); // cooling down
    g.tick(BAL.adOrderCooldown);
    expect(g.s.adCd.order).toBe(0);
    g.s.ord = { ...order }; // the old one timed out while we waited
    expect(g.act('adorder')).toBe(true);
  });
});

describe('Order deadline extension', () => {
  it('adds half the remaining time and blocks Instant delivery on the shared cooldown', () => {
    const g = shop({ ord: { ...order } });
    const time = order.left * BAL.adOrderExtension;
    expect(g.act('ad:orderExtension')).toBe(true);
    expect(g.s.ord).toEqual({ ...order, left: order.left + time, time: order.time + time });
    expect(g.s.adCd.order).toBe(BAL.adOrderCooldown);
    g.tick(BAL.adMinGap);
    g.s.ord = { ...order };
    expect(g.act('ad:order')).toBe(false);
    expect(g.act('ad:orderExtension')).toBe(false);
  });

  it('needs a live accepted order and also observes the cooldown started by Instant delivery', () => {
    expect(shop().act('ad:orderExtension')).toBe(false);
    expect(shop({ ord: { ...order, acc: false } }).act('ad:orderExtension')).toBe(false);
    expect(shop({ ord: { ...order, left: 0 } }).act('ad:orderExtension')).toBe(false);
    const g = shop({ ord: { ...order } });
    expect(g.act('ad:order')).toBe(true);
    g.tick(BAL.adMinGap);
    g.s.ord = { ...order };
    expect(g.act('ad:orderExtension')).toBe(false);
    g.tick(BAL.adOrderCooldown - BAL.adMinGap);
    g.s.ord = { ...order };
    expect(g.act('ad:orderExtension')).toBe(true);
  });
});

describe('Skip breakdown', () => {
  it('repairs every printer at once and starts its own cooldown', () => {
    const g = shop({ brk: 0.3, brkC: 1 });
    expect(g.act('adrepair')).toBe(true);
    expect(g.s.brk).toBe(0);
    expect(g.s.adCd.repair).toBe(BAL.adRepairCooldown);
    expect(g.s.adCd.order).toBe(0);
    g.s.brk = 0.2;
    expect(g.act('adrepair')).toBe(false);
  });

  it('does nothing without a breakdown', () => {
    expect(shop().act('adrepair')).toBe(false);
  });
});

describe('cooldowns and cheating', () => {
  it('survive save and load, and old saves start at zero', () => {
    const g = shop({ ord: { ...order } });
    g.act('adorder');
    expect(migrate(JSON.parse(serialize(g.s))).adCd.order).toBe(BAL.adOrderCooldown);
    const old = JSON.parse(serialize(createState())) as Record<string, unknown>;
    delete old.adCd;
    expect(migrate(old).adCd).toEqual({ order: 0, repair: 0 });
  });

  it('reject impossible cooldowns in a save', () => {
    for (const bad of [{ order: -1, repair: 0 }, { order: BAL.adOrderCooldown + 1, repair: 0 }, { order: 0, repair: Infinity }, { order: 'x', repair: 0 }, null]) {
      expect(() => migrate({ ...JSON.parse(serialize(createState())), adCd: bad })).toThrow();
    }
  });

  it('count game time, not the device clock', () => {
    vi.useFakeTimers();
    try {
      const g = shop({ ord: { ...order } });
      g.act('adorder');
      vi.setSystemTime(Date.now() + 24 * 3600 * 1000); // wind the clock forward a day
      expect(g.s.adCd.order).toBe(BAL.adOrderCooldown);
      g.tick(60);
      expect(g.s.adCd.order).toBe(BAL.adOrderCooldown - 60);
    } finally { vi.useRealTimers(); }
  });
});

describe('Workshop rows', () => {
  it('show only while useful, next to Overtime', () => {
    const none = renderHealthyApp({ ...createState(), goal: 4, auto: 3 }, 'en');
    expect(none.textContent).not.toContain('Instant delivery');
    expect(none.querySelector('.item[data-ad="repair"][data-reserved="false"]')).toBeNull();
  });

  it('appear for an accepted order and a breakdown, and show the cooldown', () => {
    const c = renderHealthyApp({ ...createState(), goal: 4, auto: 3, ord: { ...order }, brk: 0.3, adCd: { order: 120, repair: 0 } }, 'en');
    expect(c.textContent).toContain('Instant delivery');
    expect(c.textContent).toContain('Skip breakdown');
    const rows = [...c.querySelectorAll('.item.boost')].map(r => r.textContent ?? '');
    expect(rows.some(r => r.includes('Instant delivery') && r.includes('again in'))).toBe(true);
    const skip = [...c.querySelectorAll('.item.boost')].find(r => r.textContent?.includes('Skip breakdown'))!;
    expect(skip.querySelector<HTMLButtonElement>('button')!.disabled).toBe(false);
  });
});

describe('global limit in the UI', () => {
  it('rows say when the next ad is allowed and stay disabled until then', () => {
    const c = renderHealthyApp({ ...createState(), goal: 4, auto: 3, ord: { ...order }, adWin: [BAL.adWindow - 30] }, 'en');
    const row = [...c.querySelectorAll('.item.boost')].find(r => r.textContent?.includes('Instant delivery'))!;
    expect(row.textContent).toContain('next ad in 2:30');
    expect(row.querySelector<HTMLButtonElement>('button')!.disabled).toBe(true);
  });
});

describe('placement registry', () => {
  it('collects the built-in placements, Overtime first in the workshop rows', () => {
    expect(PLACEMENTS.map(p => p.id)).toEqual(expect.arrayContaining(['boost', 'order', 'repair', 'offline']));
    expect(new Set(PLACEMENTS.map(p => p.id)).size).toBe(PLACEMENTS.length);
    expect(PLACEMENTS.filter(p => p.slot === 'workshop')[0].id).toBe('boost');
  });

  it('every slot row has PL and EN texts', () => {
    for (const p of PLACEMENTS.filter(p => p.slot)) {
      const keys = [`${p.text}Item`, `${p.text}Sub`, ...(p.active ? [`${p.text}On`] : [])];
      for (const k of keys) {
        expect(pl, `${p.id}: ${k}`).toHaveProperty(k);
        expect(en, `${p.id}: ${k}`).toHaveProperty(k);
      }
    }
  });

  it('older action names and ad:<id> grant the same placement', () => {
    const a = shop({ ord: { ...order } });
    expect(a.act('ad:order')).toBe(true);
    expect(a.s.ord).toBeNull();
    const b = shop({ brk: 0.3, brkC: 1 });
    expect(b.act('ad:repair')).toBe(true);
    expect(shop().act('ad:nope')).toBe(false);
  });

  it('cooldown keys missing from a save count as no cooldown', () => {
    const g = shop({ ord: { ...order }, adCd: {} });
    expect(placementReady(g.s, PLACEMENT.order)).toBe(true);
    g.tick(1);
    expect(g.act('adorder')).toBe(true);
    expect(g.s.adCd.order).toBe(BAL.adOrderCooldown);
  });
});

describe('global ad limit', () => {
  it('allows one ad per adMinGap seconds across placements', () => {
    const g = shop({ ord: { ...order }, brk: 0.3, brkC: 1 });
    expect(g.act('adorder')).toBe(true);
    expect(adGateLeft(g.s)).toBe(BAL.adMinGap);
    expect(g.act('adrepair')).toBe(false); // its own cooldown is free, the shared gap is not
    expect(g.act('boost')).toBe(false);
    g.tick(BAL.adMinGap - 1);
    expect(g.act('adrepair')).toBe(false);
    g.tick(1);
    expect(adGateLeft(g.s)).toBe(0);
    expect(g.act('adrepair')).toBe(true);
  });

  it('allows at most adPerWindow ads in any adWindow seconds', () => {
    const g = shop();
    for (let i = 0; i < BAL.adPerWindow; i++) {
      g.s.brk = 0.3; g.s.adCd.repair = 0;
      expect(g.act('adrepair')).toBe(true);
      g.tick(BAL.adMinGap);
    }
    expect(g.s.adWin).toHaveLength(BAL.adPerWindow);
    g.s.brk = 0.3; g.s.adCd.repair = 0;
    const wait = BAL.adWindow - BAL.adPerWindow * BAL.adMinGap;
    expect(adGateLeft(g.s)).toBe(wait);
    expect(g.act('adrepair')).toBe(false);
    g.tick(wait);
    expect(g.act('adrepair')).toBe(true);
  });

  it('the away report ×2 skips the gap but not the hourly cap, and still counts', () => {
    const g = shop({ ord: { ...order }, offB: 500, offBT: 300 });
    expect(g.act('adorder')).toBe(true); // an ad just before the away report
    g.tick(10);
    expect(adGateLeft(g.s)).toBe(BAL.adMinGap - 10);
    expect(placementReady(g.s, PLACEMENT.offline)).toBe(true);
    expect(g.act('offx2')).toBe(true);
    expect(g.s.adWin).toEqual([BAL.adWindow - 10, BAL.adWindow]);

    const full = shop({ adWin: [20, 30, 40, 50, 60, BAL.adWindow - 10], offB: 500, offBT: 300 });
    expect(placementReady(full.s, PLACEMENT.offline)).toBe(false);
    full.tick(20);
    expect(placementReady(full.s, PLACEMENT.offline)).toBe(true);
    expect(placementReady(full.s, PLACEMENT.repair)).toBe(false);
  });

  it('a refused grant does not count', () => {
    const g = shop();
    expect(g.act('adorder')).toBe(false);
    expect(g.s.adWin).toEqual([]);
  });

  it('survives save and load; old saves start with an empty window', () => {
    const g = shop({ ord: { ...order } });
    g.act('adorder');
    g.tick(10);
    expect(migrate(JSON.parse(serialize(g.s))).adWin).toEqual([BAL.adWindow - 10]);
    const old = JSON.parse(serialize(createState())) as Record<string, unknown>;
    delete old.adWin;
    expect(migrate(old).adWin).toEqual([]);
  });

  it('save validation rejects a tampered window or unknown cooldowns', () => {
    const base = createState();
    expect(validRewarded({ ...base, adWin: [100, 3000] })).toBe(true);
    for (const adWin of [[-1], [BAL.adWindow + 1], [3000, 100], Array(BAL.adPerWindow + 1).fill(10), [NaN], 'x'] as unknown[]) {
      expect(validRewarded({ ...base, adWin: adWin as number[] }), JSON.stringify(adWin)).toBe(false);
    }
    expect(validRewarded({ ...base, adCd: { order: 0, repair: 0, nope: 1 } })).toBe(false);
  });
});

describe('ad-watching bot option', () => {
  it('watches the ready placements within the limit', async () => {
    const { botDecision } = await import('./bot');
    const g = shop({ ord: { ...order }, brk: 0.3, brkC: 1 });
    botDecision(g, 0, { ads: true });
    expect(g.s.boostT).toBe(BAL.boostSeconds); // Overtime comes first in the registry
    expect(g.s.adWin).toHaveLength(1);
    botDecision(g, 1, {});
    expect(g.s.adWin).toHaveLength(1);
  });
});
