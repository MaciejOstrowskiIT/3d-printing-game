import type { FeedbackCue } from '../core/ctx';

const patterns: Record<FeedbackCue, number | number[]> = {
  goal: 35,
  research: 35,
  achievement: 35,
  order: 35,
  daily: 35,
  prestige: 35,
  phase: 35,
  breakdown: [35, 65, 35],
  filament: [35, 65, 35],
};
const cooldownMs = 3000;
let last = -Infinity;

/** Desktop browsers may expose the method even on devices without a vibration motor. */
export const supportsHaptics = () => typeof navigator !== 'undefined'
  && navigator.maxTouchPoints > 0 && typeof navigator.vibrate === 'function';

export function haptic(kind: FeedbackCue) {
  if (!supportsHaptics() || navigator.userActivation?.hasBeenActive === false) return;
  const now = performance.now();
  if (now - last < cooldownMs) return;
  if (navigator.vibrate(patterns[kind])) last = now;
}
