import { BAL } from '../../content/balance';
import type { GameState } from '../../core/state';
import { freeFilamentWarning, grantFreeFilament } from '../filament';
import type { RewardedPlacement } from '../rewarded';

const ready = (s: GameState) => freeFilamentWarning(s) !== null;

export default {
  id: 'filament',
  cooldown: { key: 'filament', seconds: () => BAL.adFilamentCooldown },
  ready,
  shown: ready,
  grant: grantFreeFilament,
} satisfies RewardedPlacement;
