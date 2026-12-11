import { RewardedRows as SlotRows } from '../RewardedOffer';

/** Overtime, "Instant delivery", "Skip breakdown" and every other placement registered with `slot: 'workshop'`
 *  (systems/rewarded/*.ts), in registry order. Rendered in Investments (phase 1) and Space (phase 2). */
export function RewardedRows() {
  return <SlotRows slot="workshop" />;
}
