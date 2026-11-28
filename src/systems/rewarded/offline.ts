import { sfx } from '../../core/ctx';
import type { RewardedPlacement } from '../rewarded';
import { claimOfflineBonus, offlineBonusReady } from '../offlineBonus';

/** "×2" on the away report (ui/components/AwayDialog.tsx): doubles what the shop earned while the player was away.
 *  The offer itself expires (systems/offlineBonus.ts), so it needs no cooldown of its own. */
const offline: RewardedPlacement = {
  id: 'offline',
  ready: offlineBonusReady,
  quietFail: true,
  grant: (s, ctx) => { const ok = claimOfflineBonus(s, ctx); if (ok) sfx(ctx, 'buy'); return ok; },
};
export default offline;
