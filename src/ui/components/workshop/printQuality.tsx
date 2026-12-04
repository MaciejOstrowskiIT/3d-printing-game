import { BAL } from '../../../content/balance';
import { qualityUnlocked } from '../../../systems/printQuality';
import { act, useS } from '../../store';
import { money, t } from '../../i18n';
import { BuyButton, Item } from '../common';
import { Fold } from './fold';
import { RewardedRow } from '../RewardedOffer';

export function PrintQuality() {
  const v = useS(s => ({ unlocked: qualityUnlocked(s), precision: s.precision, bed: s.bedCalibrated, dryer: s.dryerInstalled, money: s.zl }));
  if (!v.unlocked) return null;
  const affordable = (!v.bed && v.money >= BAL.bedCalibrationCost) || (!v.dryer && v.money >= BAL.filamentDryerCost);
  return (
    <Fold id="quality" class="wide" title={t('qualityTitle')} startOpen={affordable}
      summary={t('foldQuality', Number(v.bed) + Number(v.dryer), t(v.precision ? 'qualityOn' : 'qualityOff'))}>
      <Item name={t('calibrateBed')} sub={t('calibrateHint')}>
        {v.bed ? t('qualityInstalled') : <BuyButton action="calibrate" cost={BAL.bedCalibrationCost} have={v.money} label={money(BAL.bedCalibrationCost)} />}
      </Item>
      <Item name={t('filamentDryer')} sub={t('dryerHint')}>
        {v.dryer ? t('qualityInstalled') : <BuyButton action="dryer" cost={BAL.filamentDryerCost} have={v.money} label={money(BAL.filamentDryerCost)} />}
      </Item>
      <Item name={t('precisionTitle')} sub={t('precisionHint', Math.round((1 - BAL.precisionSpeed) * 100), Math.round(BAL.precisionPremium * 100))}>
        <button aria-pressed={v.precision} onClick={() => act('precision')}>
          <span class="sr-only">{t('precisionTitle')}: </span>{t(v.precision ? 'qualityOn' : 'qualityOff')}
        </button>
      </Item>
      <RewardedRow id="polish" />
    </Fold>
  );
}
