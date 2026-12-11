// @vitest-environment jsdom
import { beforeAll, expect, it } from 'vitest';
import { createState, type GameState } from '../src/core/state';
import { TREE } from '../src/content/tree';
import { nodeStatus, researchUnlocked } from '../src/systems/research';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();
beforeAll(() => { window.scrollTo = () => {}; });

// Enough money, compute and quality points that some Research nodes are ready to buy.
const rich = (goal: number): GameState => ({ ...createState(), goal, total: 5e6, zl: 1e9, ops: 1e9, qp: 1e6 });
const ready = (s: GameState) => TREE.filter(n => nodeStatus(s, n) === 'ready').length;
const badge = (c: Element) => c.querySelector('.dock [data-tut=research] .ready-count');

it('shows no ready count on the locked Research button of the phone dock', () => {
  const s = rich(1);
  expect(researchUnlocked(s)).toBe(false);
  expect(ready(s)).toBeGreaterThan(0);
  const c = renderHealthyApp(s, 'en');
  expect(c.querySelector<HTMLButtonElement>('.dock [data-tut=research]')!.disabled).toBe(true);
  expect(badge(c)).toBeNull();
});

it('shows the ready count once Research is unlocked', () => {
  const s = rich(5);
  expect(researchUnlocked(s)).toBe(true);
  expect(ready(s)).toBeGreaterThan(0);
  const c = renderHealthyApp(s, 'en');
  expect(badge(c)).not.toBeNull();
});
