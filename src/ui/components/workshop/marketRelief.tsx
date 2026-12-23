import { t } from '../../i18n';
import { RewardedButton } from '../RewardedOffer';

export function MarketReliefButton() {
  return <RewardedButton id="marketRelief" class="" passLabel={t('mevPassShorten')}>{t('mevAdShorten')}</RewardedButton>;
}
