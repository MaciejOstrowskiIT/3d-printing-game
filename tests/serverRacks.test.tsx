// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { createGame } from '../src/core/game';
import { opsBaseRate, processorOps } from '../src/core/formulas';
import { migrate, serialize } from '../src/core/save';
import { createState, type GameState } from '../src/core/state';
import { rackCost, rackOpsRate, racksUnlocked, validRacks } from '../src/systems/serverRacks';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();

/** A shop that has just finished the first automation goal, with money to spend. */
const shop = (over: Partial<GameState> = {}) =>
  createGame({ state: { ...createState(), goal: BAL.rackFromGoal, rep: 6, proc: 4, mem: 4, auto: 6, zl: 1e6, fil: 1e6, ...over } });

describe('Server racks', () => {
  it('turn money into compute speed, a share of a processor each, at a growing price', () => {
    const g = shop();
    const base = opsBaseRate(g.s);
    expect(rackCost(g.s)).toBe(BAL.rackCost);
    expect(g.act('rack')).toBe(true);
    expect(g.s.racks).toBe(1);
    expect(g.s.zl).toBe(1e6 - BAL.rackCost);
    expect(opsBaseRate(g.s) - base).toBeCloseTo(BAL.rackProcessors * processorOps(g.s));
    expect(rackOpsRate(g.s)).toBeCloseTo(BAL.rackProcessors * processorOps(g.s));
    expect(rackCost(g.s)).toBeCloseTo(BAL.rackCost * BAL.rackCostGrowth);
    g.act('rack');
    g.s.ops = 0;
    g.tick(10);
    expect(g.s.ops).toBeCloseTo(opsBaseRate(g.s) * 10);
    expect(rackOpsRate(g.s)).toBeCloseTo(2 * rackOpsRate(g.s, 1));
  });

  it('are offered only after the first automation goal, in the garage phase, and only with the money', () => {
    expect(racksUnlocked(shop({ goal: BAL.rackFromGoal - 1 }).s)).toBe(false);
    expect(shop({ goal: BAL.rackFromGoal - 1 }).act('rack')).toBe(false);
    expect(shop({ ph: 2 }).act('rack')).toBe(false);
    const poor = shop({ zl: BAL.rackCost - 1 });
    expect(poor.act('rack')).toBe(false);
    expect(poor.s.racks).toBe(0);
  });

  it('keep computing after liftoff', () => {
    const g = shop({ racks: 5 });
    const before = opsBaseRate(g.s);
    g.s.ph = 2;
    expect(opsBaseRate(g.s)).toBe(before);
  });

  it('survive save and load; old saves start with none; impossible counts are rejected', () => {
    const g = shop();
    g.act('rack');
    expect(migrate(JSON.parse(serialize(g.s))).racks).toBe(1);
    const old = JSON.parse(serialize(createState())) as Record<string, unknown>;
    delete old.racks;
    expect(migrate(old).racks).toBe(0);
    for (const racks of [-1, 1.5, NaN]) expect(validRacks({ ...createState(), racks }), String(racks)).toBe(false);
    expect(() => migrate({ ...JSON.parse(serialize(createState())), racks: -3 })).toThrow();
  });
});

describe('Server racks in the Research tab', () => {
  it('shows the rack card with its price once unlocked, in both languages', () => {
    const en = renderHealthyApp({ ...createState(), goal: BAL.rackFromGoal, rep: 6, proc: 4, mem: 4, tab: 'r', zl: 1e5 }, 'en');
    const card = en.querySelector('.racks')!;
    expect(card.textContent).toContain('Server racks');
    expect(card.querySelector<HTMLButtonElement>('button.buy')!.disabled).toBe(false);
    const pl = renderHealthyApp({ ...createState(), goal: BAL.rackFromGoal, rep: 6, proc: 4, mem: 4, tab: 'r', racks: 3 }, 'pl');
    expect(pl.querySelector('.racks')!.textContent).toContain('Szafy serwerowe');
  });

  it('is hidden before the first automation goal', () => {
    const c = renderHealthyApp({ ...createState(), goal: BAL.rackFromGoal - 1, rep: 6, proc: 4, mem: 4, tab: 'r' }, 'en');
    expect(c.querySelector('.racks')).toBeNull();
  });
});
