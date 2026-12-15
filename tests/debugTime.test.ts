// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { migrate, serialize } from '../src/core/save';
import { createState, type GameState } from '../src/core/state';
import { nextTimer, positiveDuration, runUntil, RUN_LIMIT_SECONDS, TICK_SECONDS } from '../src/ui/debug/time';
import { weekOf } from '../src/systems/weeklyChallenges';
import midSpace from './fixtures/saves/mid-space.json';

const fixture = () => migrate(structuredClone(midSpace)) as GameState;
const noYield = () => Promise.resolve();

/** A fake game whose goal changes at an exact game time, stepped in 0.25 s ticks like stepDebugState. */
function fakeGame(goalAt: number) {
  const g = { t: 0, goal: 0, ph: 1 as GameState['ph'], end: false, ticks: 0 };
  return {
    g,
    read: () => ({ goal: g.goal, phase: g.ph, end: g.end }),
    step(seconds: number, shouldStop: () => boolean) {
      for (let left = seconds; left > 0; left -= TICK_SECONDS) {
        g.t += TICK_SECONDS;
        g.ticks++;
        if (g.t >= goalAt) g.goal = 1;
        if (shouldStop()) break;
      }
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('debug time: away simulation', () => {
  it('gives the same state and summary as calling the offline catch-up directly', async () => {
    // Each store loads its own game, which captures Math.random: make both runs use the same numbers.
    vi.spyOn(Math, 'random').mockReturnValue(0.37);
    vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
    const seconds = 3 * 3600;
    const freshStore = async () => { vi.resetModules(); const store = await import('../src/ui/store'); store.loadDebugState(fixture()); return store; };

    const viaMenu = await freshStore();
    const report = viaMenu.debugSimulateAway(seconds);
    const menuSave = serialize(viaMenu.game.s, 0);

    // The resume path: the same store wiring, catch-up called directly.
    const direct = await freshStore();
    const expected = direct.game.catchUp(seconds);

    expect(report?.summary).toBeDefined();
    expect(report?.summary).toEqual(expected?.summary);
    expect(viaMenu.awayReport.value).toBe(report);
    expect(menuSave).toBe(serialize(direct.game.s, 0));
  });
});

describe('debug time: run until', () => {
  it('stops on the exact tick the goal changes', async () => {
    const fake = fakeGame(7.5);
    const result = await runUntil('goal', { read: fake.read, step: fake.step, yieldToUi: noYield, signal: new AbortController().signal });
    expect(result).toBe('reached');
    expect(fake.g.t).toBe(7.5);
    expect(fake.g.ticks).toBe(30);
  });

  it('stops at the 4 h game-time cap when the goal never changes', async () => {
    const fake = fakeGame(Infinity);
    const result = await runUntil('goal', { read: fake.read, step: fake.step, yieldToUi: noYield, signal: new AbortController().signal });
    expect(result).toBe('limit');
    expect(fake.g.t).toBe(RUN_LIMIT_SECONDS);
  });

  it('uses the QA bot checkpoint when the build has one', async () => {
    let goal = 0, calls = 0;
    const step = vi.fn();
    const result = await runUntil('goal', {
      read: () => ({ goal, phase: 1, end: false }),
      step,
      bot: () => { calls++; if (calls === 3) goal = 1; return { goal, phase: 1, end: false }; },
      yieldToUi: noYield,
      signal: new AbortController().signal,
    });
    expect(result).toBe('reached');
    expect(calls).toBe(3);
    expect(step).not.toHaveBeenCalled();
  });

  it('returns stopped when the Stop button aborts the run', async () => {
    const fake = fakeGame(Infinity);
    const controller = new AbortController();
    let batches = 0;
    const result = await runUntil('goal', {
      read: fake.read,
      step: (s, stop) => { fake.step(s, stop); if (++batches === 2) controller.abort(); },
      yieldToUi: noYield,
      signal: controller.signal,
    });
    expect(result).toBe('stopped');
    expect(batches).toBe(2);
  });

  it('stops exactly at a real goal change on the live store', async () => {
    vi.resetModules();
    const store = await import('../src/ui/store');
    store.loadDebugState(createState());
    const start = store.game.s.goal;
    const result = await runUntil('goal', {
      read: () => ({ goal: store.game.s.goal, phase: store.game.s.ph, end: store.game.s.end }),
      step: (s, stop) => store.debugStep(s, stop),
      yieldToUi: noYield,
      signal: new AbortController().signal,
    });
    // A fresh game may not reach its first goal on its own within the cap; both outcomes must be exact.
    if (result === 'reached') expect(store.game.s.goal).toBe(start + 1);
    else expect(result).toBe('limit');
  });
});

describe('debug time: speed', () => {
  it('is x1 on a new store and resets after a reload', async () => {
    vi.resetModules();
    let store = await import('../src/ui/store');
    expect(store.debugSpeed.value).toBe(1);
    store.setDebugSpeed(20);
    expect(store.debugSpeed.value).toBe(20);
    vi.resetModules();
    store = await import('../src/ui/store');
    expect(store.debugSpeed.value).toBe(1);
  });

  it('parses positive durations only', () => {
    expect(positiveDuration('2', 3600)).toBe(7200);
    expect(positiveDuration('0')).toBeUndefined();
    expect(positiveDuration('-1')).toBeUndefined();
    expect(positiveDuration('abc')).toBeUndefined();
  });
});

describe('next timer: weekly reset', () => {
  // Wednesday 2026-12-16, 15:00 local time; localDay is any day number, only its week matters.
  const now = new Date(2026, 11, 16, 15, 0, 0);
  const localDay = 7 * 3000 + 2;
  const weekly = (wweek: number) => nextTimer({ ...createState(), ph: 1, goal: 3, wweek, mfx: [], ord: null, ordT: 1e9, mev: null, mevT: 1e9 } as GameState, now, localDay, 1);

  it('counts to next Monday when the current week is rolled', () => {
    expect(weekly(weekOf(localDay))).toEqual({ kind: 'weeklyReset', seconds: (4 * 24 + 9) * 3600 });
  });

  it('counts to midnight, not 0 s, when the state is behind the calendar (e.g. a loaded preset)', () => {
    expect(weekly(0)).toEqual({ kind: 'weeklyReset', seconds: 9 * 3600 });
  });
});
