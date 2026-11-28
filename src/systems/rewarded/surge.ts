import { BAL } from '../../content/balance';
import type { RewardedPlacement } from '../rewarded';
import { activateSurge, surgeReady, surgeUnlocked } from '../computeSurge';

/** "Compute surge": faster compute growth for a while, offered in the Research tab's computer card
 *  (ui/components/research/computeSurge.tsx). The row is styled like Overtime (`<text>Item/Sub/On`). */
const surge: RewardedPlacement = {
  id: 'surge',
  text: 'surge',
  cooldown: { key: 'surge', seconds: () => BAL.adSurgeCooldown },
  ready: surgeReady,
  active: s => s.surgeT,
  shown: surgeUnlocked,
  grant: activateSurge,
};
export default surge;
