import { GOALS } from '../content/goals';
import { QUANTUM_BRANCH, TREE } from '../content/tree';
import { opsCap } from '../core/formulas';
import type { GameState } from '../core/state';
import { has } from '../core/state';

/** Pages (including staging), local development and QA offer the menu with `?debug`. */
export const debugEnabled = (__PAGES_PWA__ || import.meta.env.DEV || import.meta.env.MODE === 'qa')
  && typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug');

/** Move the goal list to `index` (0..GOALS.length). Goals before it count as done; the unlocks that follow the goal appear. */
export function jumpToGoal(s: GameState, index: number) {
  s.goal = Math.max(0, Math.min(GOALS.length, Math.floor(index)));
  // Goal times are kept for goals passed; a jump back must drop the later ones, or the save no longer loads.
  if (s.goalAt.length > s.goal) s.goalAt = s.goalAt.slice(0, s.goal);
}

/** Research every node of the Earth phase (or all of them, with the liftoff node: the game moves to space) without paying
 *  for it or meeting its conditions. Node effects run as when bought. Quantum nodes are left alone. */
export function unlockResearch(s: GameState, space: boolean) {
  for (const n of TREE) {
    if (has(s, n.id) || n.col === QUANTUM_BRANCH || (n.liftoff && !space) || (n.col === 3 && !space)) continue;
    s.done.push(n.id);
    n.fx?.(s);
  }
}

export interface DebugGift { id: string; label: string; give(s: GameState): void }

/** One-click resources. Plain additions; the game's own limits (memory, spool size) apply on the next tick. */
export const GIFTS: DebugGift[] = [
  { id: 'zl', label: '+1M zł', give: s => { s.zl += 1e6; } },
  { id: 'ops', label: 'Compute to cap', give: s => { s.ops = Math.max(s.ops, opsCap(s)); } },
  { id: 'inv', label: '+10K figurines', give: s => { s.inv += 1e4; s.total += 1e4; } },
  { id: 'rep', label: '+5 reputation', give: s => { s.rep += 5; } },
  { id: 'auto', label: '+10 printers', give: s => { s.auto += 10; } },
  { id: 'farm', label: '+1 farm', give: s => { s.farm += 1; } },
];

/** Menu texts. English only: this is a developer tool behind `?debug`, not player-facing text, so it stays out of the dictionaries. */
export const TEXT = {
  menu: 'Debug menu', title: 'Debug', close: 'Close',
  note: 'Changes are not saved: reload the page to get your real save back.',
  noteStaging: 'Staging: changes are saved to the staging slot (if the state loads back), so a reload continues from here.',
  goal: 'Goal', jump: 'Jump', allDone: 'all done', now: (n: number) => `Now: goal ${n}.`,
  research: 'Research', earth: 'Unlock Earth', space: 'Unlock all + liftoff',
  resources: 'Resources', time: 'Time',
  basics: 'Basics', search: 'Search debug actions', searchHint: 'Search all actions…', noResults: 'No action matches.',
  tabs: 'Debug sections',
};

/** Debug menu tabs (#564): the basics and one tab per debug-menu v2 part. */
export const DEBUG_TABS = [
  ['basics', 'Basics'], ['state', 'State'], ['trigger', 'Trigger'], ['time', 'Time'], ['unlock', 'Unlock'], ['qa', 'QA'],
] as const;
export type DebugTab = typeof DEBUG_TABS[number][0];
