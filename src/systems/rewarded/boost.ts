import type { RewardedPlacement } from '../rewarded';
import { activateBoost, boostReady, boostUnlocked } from '../boost';

/** "Overtime": 2× production for a while (systems/boost.ts keeps its timers in `boostT` and `boostCd`). */
const boost: RewardedPlacement = {
  id: 'boost',
  slot: 'workshop',
  order: 10,
  text: 'boost',
  ready: boostReady,
  ownCooldown: s => s.boostCd,
  active: s => s.boostT,
  shown: boostUnlocked,
  grant: activateBoost,
};
export default boost;
