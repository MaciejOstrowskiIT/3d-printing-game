import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { GOALS } from '../src/content/goals';
import { NODE } from '../src/content/tree';
import { seededRng } from '../src/core/ctx';
import { createGame } from '../src/core/game';
import { migrate } from '../src/core/save';
import { opsCap } from '../src/core/formulas';
import { createState } from '../src/core/state';
import { goalPath } from '../src/systems/pointPlan';
import { playthrough } from './bot';
import midFarm from './fixtures/saves/v7-mid-farm.json';
import afterFarm from './fixtures/saves/v7-after-farm.json';

/** English goal titles of save version 7, before the old goal index 10 ("First printer farm") was split. */
const V7_GOALS = [
  'Print 10 figurines', 'Sell 30 figurines', 'Buy an extra printer', 'Deliver your first order', 'Earn a reputation point',
  'Unlock your first node', 'Grow to 5 printers', 'First automation', 'Print 10K figurines', 'Pricing algorithm',
  'First printer farm', 'Power the farms: 3 panels', 'Autonomous board', 'Leave Earth', 'Self-replication',
  'Process 1% of the belt', 'Process the whole belt',
];
/** Minutes (at pace 1) a split goal must take: a beat of its own, not the same moment as the one before. With cheaper server
 *  racks (#276) the compute-bound goals pass faster, and the last one is only about 0.2 min long (a minute at the shipped pace). */
const MIN_BEAT = 0.1;
const SPLIT = ['Server room: 50 racks', 'Input shaping', 'Memory for the farm design', 'First printer farm'];
const FIRST = V7_GOALS.indexOf('First printer farm');
const title = (k: number) => GOALS[k]?.t[1];
const at = (title: string) => GOALS.findIndex(g => g.t[1] === title);

describe('goal 11 split into smaller goals (save v8)', () => {
  it('the old farm goal became four goals and every other goal kept its title and order', () => {
    expect(GOALS.map(g => g.t[1])).toEqual([...V7_GOALS.slice(0, FIRST), ...SPLIT, ...V7_GOALS.slice(FIRST + 1)]);
    for (const g of GOALS.slice(FIRST, FIRST + SPLIT.length)) for (const text of [...g.t, ...g.h]) expect(text.trim()).not.toBe('');
  });

  it('the memory goal asks for the farm design cost the hint names', () => {
    const g = GOALS[at('Memory for the farm design')];
    expect(NODE.farma.ops).toBe(13500);
    expect(g.h[0]).toContain('13,5 tys.');
    expect(g.h[1]).toContain('13.5K');
    const s = createState();
    s.mem = 9; s.done = ['chmura']; // memory +50%
    expect(g.p(s)).toEqual([13500, 13500]);
  });

  it('an old goal index past the farm moves up by three, with its time stamps', () => {
    for (let old = 0; old < V7_GOALS.length; old++) {
      if (old === FIRST) continue;
      const s = migrate({ ...createState(), v: 7, goal: old, goalAt: [] });
      expect(title(s.goal), `old goal ${old}`).toBe(V7_GOALS[old]);
    }
    const s = migrate(structuredClone(afterFarm));
    expect(title(s.goal)).toBe('Autonomous board');
    expect(s.goalAt).toEqual([...afterFarm.goalAt.slice(0, FIRST), -1, -1, -1, ...afterFarm.goalAt.slice(FIRST)]);
    expect(s.goalAt[at('First printer farm')]).toBe(afterFarm.goalAt[FIRST]);
  });

  it('a save in the middle of the old farm goal lands on the first new goal it has not met', () => {
    const withReqs = (ids: string[]): string[] => {
      const out = new Set<string>();
      const visit = (id: string) => { if (!out.has(id)) { for (const r of NODE[id].req ?? []) visit(r); out.add(id); } };
      ids.forEach(visit);
      return [...out];
    };
    const old = (racks: number, done: string[], mem: number) =>
      title(migrate({ ...createState(), v: 7, goal: FIRST, goalAt: Array(FIRST).fill(5), auto: 25, rep: 40, racks, done: withReqs(done), mem }).goal);
    const cap = (done: string[], mem: number) => opsCap({ ...createState(), done: withReqs(done), mem });
    expect(cap(['shaping'], 6)).toBeLessThan(NODE.farma.ops);
    expect(cap(['shaping'], 14)).toBeGreaterThanOrEqual(NODE.farma.ops);
    expect(old(12, [], 1)).toBe('Server room: 50 racks');
    expect(old(12, ['shaping'], 20)).toBe('Server room: 50 racks'); // goals stay in order
    expect(old(30, [], 20)).toBe('Input shaping');
    expect(old(30, ['shaping'], 6)).toBe('Memory for the farm design');
    expect(old(30, ['shaping'], 14)).toBe('First printer farm');
    expect(old(45, ['shaping', 'chmura'], 9)).toBe('First printer farm'); // research that raises memory counts too

    const s = migrate(structuredClone(midFarm));
    expect(title(s.goal)).toBe('Memory for the farm design');
    expect(s.goalAt).toEqual(midFarm.goalAt);
    // Loading reports no goal: the one it lands on is not met yet.
    const game = createGame({ state: s, rng: seededRng(1) });
    const goals: number[] = [];
    game.on(e => { if (e.type === 'goal') goals.push(e.index); });
    game.tick(0.25);
    expect(goals).toEqual([]);
  });

  it('index-based gates keep their meaning', () => {
    // Numeric gates count goals done: `s.goal >= n` opens once goal n - 1 is reached.
    expect(title(BAL.rackFromGoal - 1)).toBe('First automation');
    expect(title(BAL.qualityUnlockGoal - 1)).toBe('Earn a reputation point');
    expect(title(BAL.dailyFromGoal - 1)).toBe('Buy an extra printer');
    // The point plan aims memory at the node each goal waits for.
    const nodeFor = (goal: number) => {
      const s = createState(); s.goal = goal;
      return [...goalPath(s)][0];
    };
    expect(nodeFor(at('First automation'))).toBe('autobuy');
    expect(nodeFor(at('Pricing algorithm'))).toBe('autocena');
    for (const t of SPLIT) expect(nodeFor(at(t)), t).toBe('farma');
    expect(nodeFor(at('Power the farms: 3 panels'))).toBeUndefined();
    expect(nodeFor(at('Autonomous board'))).toBe('zarzad');
    expect(nodeFor(at('Leave Earth'))).toBe('replik');
  });

  it('the bot meets the new goals one after another, none of them instantly', () => {
    const r = playthrough(1);
    expect(r.ended).toBe(true);
    const from = at(SPLIT[0]);
    for (let k = from; k < from + SPLIT.length; k++) expect(r.goalMinutes[k] - r.goalMinutes[k - 1], title(k)).toBeGreaterThan(MIN_BEAT);
  }, 120_000);
});
