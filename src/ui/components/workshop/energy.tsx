import { drawP, eff, farmDraw, garageSupply, panelCost, panelOutput, quantumDraw, supply, typeDraw } from '../../../core/formulas';
import { useS } from '../../store';
import { fmt, money, t } from '../../i18n';
import { BuyButton, CardHead, Item, Meter, Tile } from '../common';

const kw = (n: number) => fmt(n, 2) + ' kW';

export function Energy() {
  const v = useS(s => ({
    sup: supply(s), drw: drawP(s), pan: s.panels, e: eff(s), cost: panelCost(s), zl: s.zl,
    garage: garageSupply(s), panelOutput: panelOutput(s), farm: farmDraw(s), industrial: typeDraw(s), quantum: quantumDraw(s),
  }));
  const low = v.e < 1;
  return (
    <section class="card" data-note-destination="power" tabIndex={-1}>
      <CardHead title={t('power')} aside={t('effT', fmt(v.e * 100, 1))} />
      <div class="tiles">
        <Tile label={t('supplyS')} value={kw(v.sup)} />
        <Tile label={t('drawS')} value={kw(v.drw)} />
        <Tile label={t('panelsS')} value={fmt(v.pan)} />
      </div>
      <Meter pct={100 * v.e} tone={low ? 'bad' : undefined} />
      <p class={'hint' + (low ? ' bad' : '')}>{low ? t('enLow') : t('enOk')}</p>
      <p class="hint">{t('enSupplyBreakdown', kw(v.garage), kw(v.pan * v.panelOutput))}</p>
      <p class="hint">{t('enDrawBreakdown', kw(v.farm), kw(v.industrial), kw(v.quantum))}</p>
      <Item name={t('panelItem')} sub={t('panelSub', kw(v.panelOutput))}>
        <BuyButton action="panel" cost={v.cost} have={v.zl} label={money(v.cost)} />
      </Item>
    </section>
  );
}
