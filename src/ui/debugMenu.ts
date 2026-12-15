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
  { id: 'inv', label: '+10K figurines', give: s => { s.inv += 1e4; s.total += 1e4; } },
  { id: 'auto', label: '+10 printers', give: s => { s.auto += 10; } },
  { id: 'rep', label: '+5 reputation', give: s => { s.rep += 5; } },
  { id: 'ops', label: 'Compute to cap', give: s => { s.ops = Math.max(s.ops, opsCap(s)); } },
  { id: 'farm', label: '+1 farm', give: s => { s.farm += 1; } },
];

/** Developer-only text. The ALPHA badge also uses the menu label. */
export const TEXT = { menu: 'Debug menu', close: 'Close' };

export const DEBUG_TABS = [
  ['overview', 'Overview', '▦', 'Quick actions, game progression and resource controls.'],
  ['state', 'State inspector', '▤', 'Inspect, edit and export the current game state.'],
  ['events', 'Events', 'ϟ', 'Trigger gameplay events, notifications and edge cases.'],
  ['simulation', 'Simulation', '◷', 'Control playback, manual steps and offline progression.'],
  ['unlocks', 'Unlocks', '◇', 'Manage research, equipment, products and milestones.'],
  ['qa', 'Quality assurance', '⚗', 'Collect diagnostics and monitor the game with the QA overlay.'],
] as const;
