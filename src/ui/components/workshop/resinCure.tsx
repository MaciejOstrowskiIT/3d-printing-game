import { clock, t } from '../../i18n';
import { useS } from '../../store';
import { RewardedButton } from '../RewardedOffer';

export function ResinCureButton() {
  const cooldown = useS(s => Math.ceil(s.adCd.cure ?? 0));
  return (
    <RewardedButton id="cure" class="buy ok">
      <span>{t('ptInstantCure')}</span>
      <small>{cooldown > 0 ? t('boostCd', clock(cooldown)) : t('boostBtn')}</small>
    </RewardedButton>
  );
}
