import { RewardedRows as SlotRows } from '../RewardedOffer';

/** Overtime, "Instant delivery", "Skip breakdown" and every other placement registered with `slot: 'workshop'`
 *  (systems/rewarded/*.ts), in registry order. A row shows only while it is useful or cooling down, and only where the
 *  platform can serve rewarded ads. Rendered in Investments (phase 1) and Space (phase 2). */
export function RewardedRows() {
  return <SlotRows slot="workshop" />;
}
