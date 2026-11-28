import type { RewardedPlacement } from '../rewarded';
import { claimPatentBonus, patentBonusReady } from '../patentBonus';

/** "Patent bonus": +BAL.adPatentBonus patents for the new line, offered on the end screen and in the prestige card
 *  (ui/components/PatentBonus.tsx). Once per line through `patB`, so it needs no cooldown of its own, and it skips the
 *  global limit: game time stands still on the end screen, so an ad watched just before the end would lock it there. */
const patents: RewardedPlacement = {
  id: 'patents',
  limit: false,
  ready: patentBonusReady,
  grant: claimPatentBonus,
};
export default patents;
