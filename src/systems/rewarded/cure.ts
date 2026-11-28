import { BAL } from '../../content/balance';
import { finishCuring, instantCureReady } from '../printerTypes';
import type { RewardedPlacement } from '../rewarded';

export default {
  id: 'cure',
  cooldown: { key: 'cure', seconds: () => BAL.adCureCooldown },
  ready: instantCureReady,
  shown: instantCureReady,
  grant: finishCuring,
} satisfies RewardedPlacement;
