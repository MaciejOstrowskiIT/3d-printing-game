import { BAL } from '../../../content/balance';
import { droneCost, fabCost, spaceRate } from '../../../core/formulas';
import { useDisplayS, useS } from '../../store';
import { count, fmt, t } from '../../i18n';
import { CardHead, Item, Meter, Tile, WalletBuyButton } from '../common';
import { RewardedRows } from './rewarded';

const figures = (n: number) => t('figs', fmt(n));

export function Space() {
  const v = useS(s => ({
    drones: s.drones, fabs: s.fabs,
    dRate: BAL.droneMining * s.dMul, fRate: BAL.fabThroughput * s.fMul, dCost: droneCost(s), fCost: fabCost(s),
  }));
  // Belt numbers follow the display clock; the buy buttons get the live figurine count.
  const d = useDisplayS(s => ({ mat: s.mat, mat0: s.mat0, ft: s.ft, rate: spaceRate(s) }));
  const pct = 100 * (1 - d.mat / d.mat0);
  return (
    <section class="card space-belt" tabIndex={-1}>
      <CardHead title={t('belt')} aside={t('pct', fmt(pct, pct < 1 ? 3 : 1))} />
      <Meter tone="or" pct={pct} style={{ margin: '0 0 10px' }} />
      <div class="tiles">
        <Tile label={t('matLeft')} value={fmt(d.mat, 1) + ' t'} />
        <Tile label={t('storage')} value={fmt(d.ft, 2) + ' t'} />
        <Tile label={t('mining')} value={t('perS', fmt(d.rate))} />
      </div>
      <RewardedRows />
      <Item name={t('droneItem')} sub={t('droneSub', count('drones', v.drones), fmt(v.dRate, 1))}>
        <WalletBuyButton wallet="inv" action="drone" cost={v.dCost} label={t('figs', fmt(v.dCost))} unit={figures} />
      </Item>
      <Item name={t('fabItem')} sub={t('fabSub', count('factories', v.fabs), fmt(v.fRate, 1))}>
        <WalletBuyButton wallet="inv" action="fab" cost={v.fCost} label={t('figs', fmt(v.fCost))} unit={figures} />
      </Item>
      <p class="hint">{t('spaceHint')}</p>
    </section>
  );
}
