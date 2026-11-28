import { BAL } from '../../content/balance';
import type { RewardedPlacement } from '../rewarded';
import { activatePolish, polishReady, polishShown } from '../qualityPolish';

/** "Quality polish": the next pieces (about BAL.adPolishSeconds of output, systems/qualityPolish.ts) earn the
 *  precision premium at full speed, offered in the Print quality card (ui/components/workshop/printQuality.tsx).
 *  The row is styled like Overtime (`<text>Item/Sub/On`); while pieces are left it shows how many instead of a time. */
const polish: RewardedPlacement = {
  id: 'polish',
  text: 'adPolish',
  cooldown: { key: 'polish', seconds: () => BAL.adPolishCooldown },
  ready: polishReady,
  active: s => s.polish,
  count: true,
  shown: polishShown,
  grant: activatePolish,
};
export default polish;
