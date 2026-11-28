import { BAL } from '../../content/balance';
import type { RewardedPlacement } from '../rewarded';
import { completeOrder } from '../orders';

/** "Instant delivery": finishes the accepted special order at once and pays it. */
const order: RewardedPlacement = {
  id: 'order',
  slot: 'workshop',
  order: 20,
  text: 'adOrder',
  cooldown: { key: 'order', seconds: () => BAL.adOrderCooldown },
  ready: s => s.ph === 1 && !!s.ord?.acc,
  grant: (s, ctx) => { completeOrder(s, ctx); return true; },
};
export default order;
