import { signal } from '@preact/signals';
import { GOALS } from '../content/goals';
import { li, reducedMotion, t } from './i18n';
import { game, pushNote } from './store';

/** How long the goal card shows what the last goal opened. */
export const UNLOCK_SHOW_MS = 45_000;

/** The last finished goal that opened something, while the goal card still shows it. */
export const recentUnlock = signal<number | null>(null);
export const celebratingGoal = signal<number | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;
let celebrationTimer: ReturnType<typeof setTimeout> | undefined;

/** Celebrate goals completed during play and tell the player what they unlocked. */
export function installGoalUnlocks() {
  return game.on(e => {
    if (e.type !== 'goal') return;
    const goal = GOALS[e.index];
    if (!goal) return;
    const celebrate = !e.offline && !reducedMotion();
    if (celebrate) {
      celebratingGoal.value = e.index;
      clearTimeout(celebrationTimer);
      celebrationTimer = setTimeout(() => { celebratingGoal.value = null; }, 900);
    }
    if (goal.u) {
      pushNote({ icon: '🔓', title: t('goalUnlockNote', goal.t[li()]), body: goal.u[li()], goalCelebration: celebrate, target: goal.go });
      recentUnlock.value = e.index;
      clearTimeout(timer);
      timer = setTimeout(() => { recentUnlock.value = null; }, UNLOCK_SHOW_MS);
    } else if (celebrate) {
      pushNote({ icon: '✓', title: t('goalCelebration'), body: goal.t[li()], goalCelebration: true });
    }
  });
}
