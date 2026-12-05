import { drawP, eff, panelCost, supply } from '../../../core/formulas';
import { useS } from '../../store';
import { fmt, money, t } from '../../i18n';
import { BuyButton, Item, Meter, Tile } from '../common';
import { Fold } from './fold';

export function Energy() {
  const v = useS(s => ({ sup: supply(s), drw: drawP(s), pan: s.panels, e: eff(s), cost: panelCost(s), zl: s.zl }));
  const low = v.e < 1;
  return (
    <Fold id="energy" note="power" title={t('power')} summary={t('foldPower', v.pan, Math.round(v.e * 100))}
      alert={low} startOpen={low || (v.pan === 0 && v.zl >= v.cost)}>
      <div class="tiles">
        <Tile label={t('supplyS')} value={fmt(v.sup) + ' kW'} />
        <Tile label={t('drawS')} value={fmt(v.drw) + ' kW'} />
        <Tile label={t('panelsS')} value={fmt(v.pan)} />
      </div>
      <Meter pct={100 * v.e} tone={low ? 'bad' : undefined} />
      <p class={'hint' + (low ? ' bad' : '')}>{low ? t('enLow', Math.round(v.e * 100)) : t('enOk')}</p>
      <Item name={t('panelItem')} sub={t('panelSub')}>
        <BuyButton action="panel" cost={v.cost} have={v.zl} label={money(v.cost)} />
      </Item>
      <p class="hint">{t('enInfo')}</p>
    </Fold>
  );
}
