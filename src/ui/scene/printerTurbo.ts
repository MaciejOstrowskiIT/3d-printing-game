/** Display-only pacing for the printer close-up (scene/printer.ts): the turbo bar that builds while Speed up printing
 *  is held, the spool spin-up that goes with it, and the stack of finished prints shown at high production rates.
 *  None of this changes the game rules: a press still adds its fixed share of work (systems/models.ts). */

/** Charge one press adds, and how fast the bar drains per second. Holding repeats a press every 170 ms
 *  (ui/components/common.tsx), about +0.7/s against the drain: the bar fills in roughly 2.5 s of holding,
 *  while slow single taps barely move it. */
export const TURBO_PER_PRESS = 0.12;
export const TURBO_DRAIN = 0.3;
/** Spool speed at a full bar, as a multiple of its normal speed. */
export const TURBO_SPIN = 4;

export interface Turbo { charge: number }

export const turboPress = (t: Turbo) => { t.charge = Math.min(1, t.charge + TURBO_PER_PRESS); };
export const turboStep = (t: Turbo, dt: number) => { t.charge = Math.max(0, t.charge - TURBO_DRAIN * dt); };
export const spoolSpin = (charge: number) => 1 + (TURBO_SPIN - 1) * Math.max(0, Math.min(1, charge));

/** Most finished prints the stack holds before it leaves the machine. */
export const STACK_MAX = 4;

/** Size of the stack of finished prints at a production rate in pieces per second: 0 below one piece a second
 *  (a single figurine, as before), then 2 and one more for every 4× the rate, up to STACK_MAX. */
export function stackSize(piecesPerSecond: number): number {
  if (!(piecesPerSecond >= 1)) return 0;
  return Math.min(STACK_MAX, 2 + Math.floor(Math.log(piecesPerSecond) / Math.log(4)));
}
