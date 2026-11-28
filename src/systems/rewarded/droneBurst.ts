import { BAL } from '../../content/balance';
import { droneBurstLeft } from '../../core/formulas';
import type { RewardedPlacement } from '../rewarded';

export default {
  id: 'droneBurst',
  slot: 'workshop',
  order: 40,
  text: 'adDroneBurst',
  cooldown: { key: 'droneBurst', seconds: () => BAL.adDroneCooldown },
  ready: s => s.ph === 2 && !s.end && s.mat > 0,
  shown: s => s.ph === 2 && !s.end && (s.mat > 0 || droneBurstLeft(s) > 0),
  active: droneBurstLeft,
  // The first five minutes of this cooldown provide the temporary drones.
  grant: () => true,
} satisfies RewardedPlacement;
