/** Pure helpers for the effects layer (components/fx): how many particles an event gets, and the caps that keep
 *  idle play with many sales from piling up animations. No DOM, so they are easy to test. */

export const FX_MAX_ACTIVE = 12;      // particles in flight at once, all effects together
export const COIN_GAP_MS = 450;       // at most one coin shower this often
export const BURST_GAP_MS = 1200;     // at most one milestone burst this often

/** Coins for a payment: 1 for small amounts, up to 4 for large ones relative to the funds. */
export function coinCount(amount: number, funds: number): number {
  if (!(amount > 0)) return 0;
  const share = amount / Math.max(1, funds + amount);
  return share > 0.5 ? 4 : share > 0.15 ? 3 : share > 0.03 ? 2 : 1;
}

/** Particles for a milestone: more for the bigger ones. */
export const BURST_SIZE = { goal: 14, achievement: 10, phase: 28, prestige: 28 } as const;
export type BurstKind = keyof typeof BURST_SIZE;

/** How many of `want` particles may start now given `active` in flight. */
export const allowed = (want: number, active: number): number => Math.max(0, Math.min(want, FX_MAX_ACTIVE - active));
