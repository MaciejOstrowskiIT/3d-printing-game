import { BAL } from '../../../content/balance';
import { droneCost, fabCost, spaceRate } from '../../../core/formulas';
import { useS } from '../../store';
import { useShown } from '../../uiClock';
import { fmt, nf, t } from '../../i18n';
import { BuyButton, CardHead, Item, Meter, Tile } from '../common';
import { RewardedRows } from './rewarded';

export function Space() {
  const v = useS(s => ({
    mat: s.mat, mat0: s.mat0, ft: s.ft, rate: spaceRate(s), inv: s.inv, drones: s.drones, fabs: s.fabs,
    dRate: BAL.droneMining * s.dMul, fRate: BAL.fabThroughput * s.fMul, dCost: droneCost(s), fCost: fabCost(s),
  }));
  // Belt numbers follow the display clock; the buy buttons get the live figurine count.
  const d = useShown(v);
  const pct = 100 * (1 - d.mat / d.mat0);
  return (
    <section class="card space-belt">
      <CardHead title={t('belt')} aside={t('pct', nf(pct, pct < 1 ? 3 : 1))} />
      <Meter tone="or" pct={pct} style={{ margin: '0 0 10px' }} />
      <div class="tiles">
        <Tile label={t('matLeft')} value={fmt(d.mat, 1) + ' t'} />
        <Tile label={t('storage')} value={fmt(d.ft, 2) + ' t'} />
        <Tile label={t('mining')} value={t('perS', fmt(d.rate))} />
      </div>
      <RewardedRows />
      <Item name={t('droneItem')} sub={t('droneSub', fmt(v.drones), fmt(v.dRate, 1))}>
        <BuyButton action="drone" cost={v.dCost} have={v.inv} label={t('figs', fmt(v.dCost))} unit={n => t('figs', fmt(n))} />
      </Item>
      <Item name={t('fabItem')} sub={t('fabSub', fmt(v.fabs), fmt(v.fRate, 1))}>
        <BuyButton action="fab" cost={v.fCost} have={v.inv} label={t('figs', fmt(v.fCost))} unit={n => t('figs', fmt(n))} />
      </Item>
      <p class="hint">{t('spaceHint')}</p>
    </section>
  );
}
