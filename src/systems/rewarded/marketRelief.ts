import { BAL } from '../../content/balance';
import { marketCounterEffect, shortenMarketEffect } from '../marketEvents';
import type { RewardedPlacement } from '../rewarded';

const ready: RewardedPlacement['ready'] = s => !!marketCounterEffect(s);

export default {
  id: 'marketRelief',
  cooldown: { key: 'marketRelief', seconds: () => BAL.adMarketCooldown },
  ready,
  shown: s => ready(s) && (s.adCd.marketRelief ?? 0) <= 0,
  grant: shortenMarketEffect,
} satisfies RewardedPlacement;
