import { BAL } from '../../content/balance';
import type { RewardedPlacement } from '../rewarded';

const ready: RewardedPlacement['ready'] = s => s.ph === 1 && !!s.ord?.acc && s.ord.left > 0;

export default {
  id: 'orderExtension',
  slot: 'workshop',
  order: 21,
  text: 'adOrderExtension',
  cooldown: { key: 'order', seconds: () => BAL.adOrderCooldown },
  ready,
  shown: ready,
  grant: s => {
    const order = s.ord!;
    const added = order.left * BAL.adOrderExtension;
    order.left += added;
    order.time += added;
    return true;
  },
} satisfies RewardedPlacement;
