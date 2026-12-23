import { MATERIAL } from '../../../content/materials';
import { freeFilamentWarning } from '../../../systems/filament';
import { clock, li, mass, t } from '../../i18n';
import { rewardSource, useS } from '../../store';
import { Item } from '../common';
import { RewardedButton } from '../RewardedOffer';

export function FreeFilament() {
  const v = useS(s => ({
    warning: freeFilamentWarning(s), material: s.materialId, grams: s.spoolG,
    cooldown: Math.ceil(s.adCd.filament ?? 0),
  }));
  if (!rewardSource() || !v.warning) return null;
  const warning = t(v.warning === 'out' ? 'toastFilOut' : 'toastFilLow');
  const pack = t('popFreeFilamentPack', mass(v.grams), MATERIAL[v.material].name[li()]);
  return (
    <Item name={t('popFreeFilament')} sub={warning + ' · ' + pack} className="boost">
      <RewardedButton id="filament" class="buy ok" passLabel={v.cooldown > 0 ? undefined : t('claimBtn')}>
        {v.cooldown > 0 ? t('boostCd', clock(v.cooldown)) : t('boostBtn')}
      </RewardedButton>
    </Item>
  );
}
