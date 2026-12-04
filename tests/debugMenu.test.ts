import { describe, expect, it } from 'vitest';
import { GOALS } from '../src/content/goals';
import { NODE, TREE } from '../src/content/tree';
import { createGame } from '../src/core/game';
import { has } from '../src/core/state';
import { GIFTS, jumpToGoal, unlockResearch } from '../src/ui/debugMenu';

describe('debug menu actions', () => {
  it('jumps to a goal and stays inside the list', () => {
    const { s } = createGame();
    jumpToGoal(s, 7);
    expect(s.goal).toBe(7);
    jumpToGoal(s, 999);
    expect(s.goal).toBe(GOALS.length);
    jumpToGoal(s, -3);
    expect(s.goal).toBe(0);
  });

  it('unlocks the Earth research without the space phase', () => {
    const g = createGame();
    unlockResearch(g.s, false);
    expect(g.s.ph).toBe(1);
    expect(has(g.s, 'slicer')).toBe(true);
    expect(has(g.s, 'replik')).toBe(false);
    expect(g.s.done.every(id => !NODE[id].liftoff && NODE[id].col !== 3 && NODE[id].col !== 8)).toBe(true);
    expect(() => g.tick(1)).not.toThrow();
  });

  it('launches into space and keeps running', () => {
    const g = createGame();
    unlockResearch(g.s, true);
    expect(g.s.ph).toBe(2);
    expect(TREE.filter(n => n.col !== 8 && !has(g.s, n.id))).toEqual([]);
    for (let i = 0; i < 40; i++) g.tick(0.25);
    expect(g.s.ph).toBe(2);
  });

  it('does not buy a node twice', () => {
    const g = createGame();
    unlockResearch(g.s, true);
    const count = g.s.done.length;
    unlockResearch(g.s, true);
    expect(g.s.done.length).toBe(count);
  });

  it('every gift changes the state and the game keeps ticking', () => {
    for (const gift of GIFTS) {
      const g = createGame();
      const before = JSON.stringify(g.s);
      gift.give(g.s);
      expect(JSON.stringify(g.s), gift.id).not.toBe(before);
      expect(() => { for (let i = 0; i < 8; i++) g.tick(0.25); }).not.toThrow();
    }
  });
});
