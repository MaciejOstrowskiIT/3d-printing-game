import { BAL } from '../../content/balance';
import type { RewardedPlacement } from '../rewarded';
import { repair as repairAll } from '../breakdowns';

/** "Skip breakdown": repairs every printer at once. */
const repair: RewardedPlacement = {
  id: 'repair',
  slot: 'workshop',
  order: 30,
  text: 'adRepair',
  cooldown: { key: 'repair', seconds: () => BAL.adRepairCooldown },
  ready: s => s.ph === 1 && s.brk > 0,
  grant: (s, ctx) => { repairAll(s, ctx); return true; },
};
export default repair;
