import { clock, t } from '../../i18n';
import { rewardSource, useS } from '../../store';
import { RewardedButton } from '../RewardedOffer';

export function ResinCureButton() {
  const cooldown = useS(s => Math.ceil(s.adCd.cure ?? 0));
  const pass = rewardSource() === 'pass';
  return (
    <RewardedButton id="cure" class="buy ok">
      <span>{t('ptInstantCure')}</span>
      <small>{cooldown > 0 ? t('boostCd', clock(cooldown)) : t(pass ? 'claimBtn' : 'boostBtn')}</small>
    </RewardedButton>
  );
}
