import { BAL } from '../../content/balance';
import { canPrestige, patentBonus } from '../../core/prestige';
import { PLACEMENT, placementShown } from '../../systems/rewarded';
import { count, fmt, t } from '../i18n';
import { rewardSource, useS } from '../store';
import { RewardedButton } from './RewardedOffer';

/** Show the patent bonus offer next to the new-line buttons, then the amount claimed. */
export function PatentBonusOffer() {
  const v = useS(s => ({ can: canPrestige(s), claimed: s.patB, bonus: patentBonus(s), shown: placementShown(s, PLACEMENT.patents) }));
  const pct = Math.round(BAL.adPatentBonus * 100);
  if (!v.can) return null;
  if (v.claimed) return <p class="pat-bonus on" role="status">{t('patBonusOn', count('patents', v.bonus))}</p>;
  if (!rewardSource() || !v.shown) return null;
  const bonus = count('patents', v.bonus), pctText = fmt(pct);
  return (
    <div class="pat-bonus">
      <RewardedButton id="patents" passLabel={t('patBonusPassBtn', bonus, pctText)}>{t('patBonusBtn', bonus, pctText)}</RewardedButton>
      <small class="hint">{t('patBonusSub', pct)}</small>
    </div>
  );
}
