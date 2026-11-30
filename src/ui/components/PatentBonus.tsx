import { BAL } from '../../content/balance';
import { canPrestige, patentBonus } from '../../core/prestige';
import { PLACEMENT, placementShown } from '../../systems/rewarded';
import { count, fmt, t } from '../i18n';
import { platform } from '../platform';
import { useS } from '../store';
import { RewardedButton } from './RewardedOffer';

/** The patent bonus offer (systems/patentBonus.ts) next to the new-line buttons: "watch an ad for +N patents" until
 *  it is claimed, then what it adds. The offer hides where rewarded ads are not available. */
export function PatentBonusOffer() {
  const v = useS(s => ({ can: canPrestige(s), claimed: s.patB, bonus: patentBonus(s), shown: placementShown(s, PLACEMENT.patents) }));
  const pct = Math.round(BAL.adPatentBonus * 100);
  if (!v.can) return null;
  if (v.claimed) return <p class="pat-bonus on" role="status">{t('patBonusOn', count('patents', v.bonus))}</p>;
  if (!platform.rewardedAvailable || !v.shown) return null;
  return (
    <div class="pat-bonus">
      <RewardedButton id="patents">{t('patBonusBtn', count('patents', v.bonus), fmt(pct))}</RewardedButton>
      <small class="hint">{t('patBonusSub', pct)}</small>
    </div>
  );
}
