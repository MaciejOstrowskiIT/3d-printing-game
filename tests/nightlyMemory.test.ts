import { describe, expect, it } from 'vitest';
import { analyzeMemory, type MemSample } from '../e2e-nightly/memory';
import { compareSnapshots } from '../e2e-nightly/layout';

const series = (n: number, f: (i: number) => Partial<MemSample>): MemSample[] =>
  Array.from({ length: n }, (_, i) => ({ tMin: i * 0.5, heapMB: 40, stateKB: 100, nodes: 1500, ...f(i) }));

describe('nightly memory verdict', () => {
  it('gives no verdict for a short run', () => {
    expect(analyzeMemory(series(10, i => ({ tMin: i * 0.1, heapMB: 40 + i * 20 }))).leak).toBe(false);
  });
  it('ignores a garbage-collection sawtooth around a flat level', () => {
    const v = analyzeMemory(series(40, i => ({ heapMB: 40 + (i % 5) * 6 })));
    expect(v.leak).toBe(false);
  });
  it('credits growth to a growing game state and DOM', () => {
    const v = analyzeMemory(series(40, i => ({ heapMB: 40 + i * 0.6, stateKB: 100 + i * 150, nodes: 1500 + i * 40 })));
    expect(v.leak).toBe(false);
  });
  it('flags steady growth that nothing explains', () => {
    const v = analyzeMemory(series(40, i => ({ heapMB: 40 + i * 1.2 + (i % 3) })));
    expect(v.leak).toBe(true);
    expect(v.unexplainedMBperMin).toBeGreaterThan(1);
  });
  it('ignores a one-time step up after warmup', () => {
    expect(analyzeMemory(series(40, i => ({ heapMB: i < 6 ? 40 + i * 5 : 70 + (i % 3) }))).leak).toBe(false);
  });
});

describe('stable control movement', () => {
  const box = (x: number, y: number, nav = false) => ({ x, y, vx: x, vy: y, w: 80, h: 40, nav });
  it('flags navigation that moved a pixel or two, but not content within tolerance', () => {
    const moves = compareSnapshots({ 'tab:A#1': box(0, 0, true), 'button:B#1': box(0, 100) }, { 'tab:A#1': box(0, 3, true), 'button:B#1': box(0, 108) });
    expect(moves.map(m => m.key)).toEqual(['tab:A#1']);
  });
  it('ignores elements that appear or disappear', () => {
    expect(compareSnapshots({ 'button:A#1': box(0, 0) }, { 'button:Z#1': box(0, 50) })).toEqual([]);
  });
});
