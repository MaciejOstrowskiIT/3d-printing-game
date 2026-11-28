import { describe, expect, it } from 'vitest';
import { TREE } from '../src/content/tree';
import { freePts, opsCap } from '../src/core/formulas';
import { createState } from '../src/core/state';
import { nodeStatus } from '../src/systems/research';
import { automationSystem } from '../src/systems/automation';
import { assignPlannedPoints, memoryPoints } from '../src/systems/pointPlan';
import type { Ctx } from '../src/core/ctx';

const ctx = { emit: () => {}, rng: () => 0.5 } as unknown as Ctx;

/** A workshop past the Research unlock with free reputation points. */
function midGame() {
  const s = createState();
  s.goal = 6; s.total = 5e4; s.rep = 12; s.proc = 1; s.mem = 1;
  return s;
}

describe('reputation point plan', () => {
  it('puts memory only as far as the next wanted node needs, the rest into processors', () => {
    const s = midGame();
    const open = TREE.filter(n => ['avail', 'ready'].includes(nodeStatus(s, n)));
    const cheapest = Math.min(...open.map(n => n.ops));
    const m = memoryPoints(s, 10);
    expect(m).toBeGreaterThanOrEqual(0);
    expect(m).toBeLessThanOrEqual(10);
    s.mem += m;
    expect(opsCap(s)).toBeGreaterThanOrEqual(Math.min(cheapest, opsCap({ ...s, mem: s.mem - m + 10 })));
    if (m > 0) expect(opsCap({ ...s, mem: s.mem - 1 })).toBeLessThan(cheapest); // not one point more than needed
  });

  it('never assigns more points than are free and spends all of them', () => {
    const s = midGame();
    assignPlannedPoints(s, 10);
    expect(s.proc + s.mem).toBe(2 + 10);
    expect(memoryPoints(s, 0)).toBe(0);
  });

  it('the in-game advisor (autopkt) follows the same plan', () => {
    const s = midGame();
    s.done.push('autopkt'); s.amOn.autopkt = true;
    const free = freePts(s);
    const expected = memoryPoints(s, free);
    automationSystem(s, 0.1, ctx);
    expect(freePts(s)).toBe(0);
    expect(s.mem).toBe(1 + expected);
    expect(s.proc).toBe(1 + free - expected);
  });
});
