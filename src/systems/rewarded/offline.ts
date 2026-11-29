import { sfx } from '../../core/ctx';
import type { RewardedPlacement } from '../rewarded';
import { claimOfflineBonus, offlineBonusReady } from '../offlineBonus';

/** "×2" on the away report (ui/components/AwayDialog.tsx): doubles what the shop earned while the player was away.
 *  The offer itself expires (systems/offlineBonus.ts), so it needs no cooldown of its own. It skips the 3-minute gap of
 *  the global limit (the player has just come back; an ad watched before leaving would grey it out) but not the hourly
 *  cap, and it still counts against both. */
const offline: RewardedPlacement = {
  id: 'offline',
  limit: 'cap',
  ready: offlineBonusReady,
  quietFail: true,
  grant: (s, ctx) => { const ok = claimOfflineBonus(s, ctx); if (ok) sfx(ctx, 'buy'); return ok; },
};
export default offline;
