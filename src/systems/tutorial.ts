import { TUTORIAL_STEPS, type TutorialBase, type TutorialUi } from '../content/tutorial';
import { BAL } from '../content/balance';
import { createState, type GameState } from '../core/state';

/** The guided tutorial: a short game on its own state. The steps are data (content/tutorial.ts); this file is the pure
 *  logic (start state, baseline, completion). The UI keeps the current step and the main save apart (ui/store.ts). */

/** Time runs this many times faster inside the tutorial, so the whole thing takes a few minutes. */
export const TUTORIAL_PACE = 4;

/** Pushes the random events (breakdowns, orders, market offers) as far away as the save format allows. */
export function quiet(s: GameState) {
  s.brkT = 1e6; s.mevT = BAL.marketEventEvery[1]; s.ordT = 1e6;
}

/** A small workshop at the point where the Sales, Production and Research views are all open. Nothing random interrupts. */
export function tutorialState(): GameState {
  const s = createState();
  s.goal = 5;
  s.total = 30;
  s.sold = 10;
  s.zl = 40;
  s.fil = 500;
  quiet(s);
  s.hints = { seen: [], active: null, retired: true };
  return s;
}

export const tutorialBase = (s: GameState): TutorialBase => ({
  total: s.total, sold: s.sold, auto: s.auto, fil: s.fil, materialId: s.materialId, manualWork: s.manualWork, research: s.done.length,
});

export const stepDone = (index: number, s: GameState, base: TutorialBase, ui: TutorialUi) =>
  index < TUTORIAL_STEPS.length && TUTORIAL_STEPS[index].done(s, base, ui);

export const TUTORIAL_KEY = 'drukarnia-tutorial';
