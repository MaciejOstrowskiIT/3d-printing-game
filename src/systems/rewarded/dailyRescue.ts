import { BAL } from '../../content/balance';
import { dailyRescueReady, rescueDailyStreak } from '../dailyOrder';
import type { RewardedPlacement } from '../rewarded';

export const dailyRescueOffered: RewardedPlacement['ready'] = s =>
  dailyRescueReady(s) && (s.adCd.dailyRescue ?? 0) <= 0;

export default {
  id: 'dailyRescue',
  cooldown: { key: 'dailyRescue', seconds: () => BAL.adDailyRescueCooldown },
  ready: dailyRescueReady,
  shown: dailyRescueOffered,
  grant: rescueDailyStreak,
} satisfies RewardedPlacement;
