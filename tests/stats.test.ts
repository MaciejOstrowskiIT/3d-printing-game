import { describe, expect, it } from 'vitest';
import { createGame } from '../src/core/game';
import { migrate, serialize } from '../src/core/save';
import { createState } from '../src/core/state';
import { allTimeStats, HISTORY_MAX, validStats } from '../src/systems/stats';

const shop = () => ({ ...createState(), auto: 10, goal: 6, total: 5000, zl: 1e6, fil: 1e6, brkT: 1e9, mevT: 1e9, ordT: 1e9, msgT: -1e9 });

describe('statistics', () => {
  it('counts pieces per model and filament per material while printing', () => {
    const g = createGame({ state: shop() });
    for (let i = 0; i < 30; i++) g.tick(1);
    expect(g.s.madeBy.fig).toBeGreaterThan(0);
    expect(g.s.filUsed.pla).toBeGreaterThan(0);
  });

  it('notes the play time at which space was reached, once', () => {
    const g = createGame({ state: { ...shop(), play: 100 } });
    g.tick(1);
    expect(g.s.spaceAt).toBe(-1);
    g.s.ph = 2;
    g.tick(1);
    const at = g.s.spaceAt;
    expect(at).toBeGreaterThanOrEqual(100);
    g.tick(5);
    expect(g.s.spaceAt).toBe(at);
  });

  it('archives a finished line at prestige and keeps all-time numbers', () => {
    const g = createGame({ state: { ...shop(), ph: 2, total: 4e6, runEarned: 1234, ordDone: 3, fails: 2, play: 600, spaceAt: 400 } });
    expect(g.act('prestige')).toBe(true);
    expect(g.s.history).toHaveLength(1);
    expect(g.s.history[0]).toMatchObject({ play: 600, spaceAt: 400, earned: 1234, prints: 4e6, orders: 3, fails: 2 });
    expect(g.s.madeBy).toEqual({});
    expect(g.s.spaceAt).toBe(-1);
    g.s.runEarned = 100;
    const all = allTimeStats(g.s);
    expect(all.lines).toBe(2);
    expect(all.earned).toBe(1334);
    expect(all.fastestSpace).toBe(400);
    expect(all.mostEarned).toBe(1234);
  });

  it('keeps only the latest lines', () => {
    const s = createState();
    s.history = Array.from({ length: HISTORY_MAX }, (_, i) => ({ play: i, spaceAt: -1, earned: 0, prints: 0, orders: 0, fails: 0, research: 0, realistic: false }));
    s.ph = 2;
    s.total = 4e6;
    const g = createGame({ state: s });
    g.act('prestige');
    expect(g.s.history).toHaveLength(HISTORY_MAX);
    expect(g.s.history[0].play).toBe(1);
  });

  it('survives a save/load round trip and rejects broken data', () => {
    const s = { ...createState(), madeBy: { fig: 12.5 }, filUsed: { pla: 300 }, spaceAt: 42,
      history: [{ play: 10, spaceAt: 5, earned: 9, prints: 8, orders: 1, fails: 0, research: 3, realistic: false }] };
    const back = migrate(JSON.parse(serialize(s)));
    expect(back.madeBy).toEqual({ fig: 12.5 });
    expect(back.history).toEqual(s.history);
    expect(back.spaceAt).toBe(42);
    expect(validStats({ ...s, madeBy: { nope: 1 } })).toBe(false);
    expect(validStats({ ...s, history: [{ ...s.history[0], earned: -1 }] })).toBe(false);
    const old = JSON.parse(serialize(createState()));
    delete old.history; delete old.madeBy; delete old.filUsed; delete old.spaceAt;
    expect(migrate(old).history).toEqual([]);
  });
});
