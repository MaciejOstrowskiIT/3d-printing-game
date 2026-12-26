import { describe, expect, it } from 'vitest';
import { compareSnapshots, type Box } from '../e2e-nightly/layout';

const box = (y: number, over: Partial<Box> = {}): Box => ({ x: 100, y, vx: 100, vy: y, w: 80, h: 40, nav: false, ...over });
const keys = (moves: { key: string }[]) => moves.map(m => m.key);

describe('nightly movement detector', () => {
  it('does not take the second of two equal buttons for the first one', () => {
    const a = { 'button:Sure?#1': box(300), 'button:Sure?#2': box(482) };
    expect(compareSnapshots(a, { 'button:Sure?#1': box(482) })).toEqual([]);
    expect(compareSnapshots({ 'button:Sure?#1': box(482) }, a)).toEqual([]);
  });
  it('reports the remaining button when it did move', () => {
    const a = { 'button:Sure?#1': box(300), 'button:Sure?#2': box(482) };
    expect(keys(compareSnapshots(a, { 'button:Sure?#1': box(540) }))).toContain('button:Sure?#2');
  });
  it('reports equal buttons that move together', () => {
    const a = { 'button:Buy#1': box(300), 'button:Buy#2': box(400) };
    expect(compareSnapshots(a, { 'button:Buy#1': box(350), 'button:Buy#2': box(450) })).toHaveLength(2);
  });
  it('ignores a sticky bar that reaches the edge while the page scrolls', () => {
    const a = { 'button:Funds#1': box(552.1, { vy: 2.1, nav: true }) };
    expect(compareSnapshots(a, { 'button:Funds#1': box(576, { vy: 0, nav: true }) })).toEqual([]);
  });
  it('reports a bar that is pushed without a scroll, or further than the scroll explains', () => {
    const a = { 'button:Funds#1': box(552, { vy: 2, nav: true }) };
    expect(compareSnapshots(a, { 'button:Funds#1': box(572, { vy: 22, nav: true }) })).toHaveLength(1);
    expect(compareSnapshots(a, { 'button:Funds#1': box(602, { vy: 12, nav: true }) })).toHaveLength(1);
  });
  it('does not take a button that was scrolled in for one that was scrolled away', () => {
    const off = (id: number) => box(0, { id, off: true });
    // Nightly 2026-12-25: a smooth scroll to the Power card, with "Buy" buttons in two cards.
    const a = { 'button:Buy#1': box(4165, { id: 1 }), 'button:Buy#2': box(4243, { id: 2 }), 'off:3': off(3) };
    const b = { 'off:1': off(1), 'button:Buy#1': box(4243, { id: 2, vy: -12 }), 'button:Buy#2': box(5042, { id: 3, vy: 787 }) };
    expect(compareSnapshots(a, b)).toEqual([]);
  });
  it('still reports the same button when it moves while others scroll away', () => {
    const a = { 'button:Buy#1': box(300, { id: 1 }), 'button:Buy#2': box(400, { id: 2 }) };
    const b = { 'off:1': box(0, { id: 1, off: true }), 'button:Buy#1': box(460, { id: 2 }) };
    expect(compareSnapshots(a, b)).toMatchObject([{ key: 'button:Buy#2', dy: 60 }]);
  });
  it('finds an element that was replaced by its name', () => {
    expect(compareSnapshots({ 'button:Print#1': box(300, { id: 1 }) }, { 'button:Print#1': box(360, { id: 9 }) })).toHaveLength(1);
  });
});
