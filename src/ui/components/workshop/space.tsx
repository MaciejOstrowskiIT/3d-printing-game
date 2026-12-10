import { droneCost, droneRate, fabCost, factoryRate, spaceOutput } from '../../../core/formulas';
import { useDisplayS, useS } from '../../store';
import { count, fmt, t } from '../../i18n';
import { CardHead, Item, Meter, Tile, WalletBuyButton } from '../common';
import { RewardedRows } from './rewarded';

const figures = (n: number) => t('figs', fmt(n));
const tonsPerSecond = (n: number) => fmt(n, 3) + ' t/s';
const limits = {
  mining: 'spaceMiningLimit',
  fabrication: 'spaceFabricationLimit',
  balanced: 'spaceBalanced',
  matter: 'spaceEmpty',
} as const;

export function Space() {
  const v = useS(s => ({
    drones: s.drones, fabs: s.fabs, dCost: droneCost(s), fCost: fabCost(s),
  }));
  // Belt numbers follow the display clock; the buy buttons get the live figurine count.
  const d = useDisplayS(s => ({
    mat: s.mat, mat0: s.mat0, ft: s.ft, ...spaceOutput(s),
    droneRate: droneRate(s), factoryRate: factoryRate(s),
  }));
  const pct = 100 * (1 - d.mat / d.mat0);
  return (
    <section class="card space-belt" tabIndex={-1}>
      <CardHead title={t('belt')} aside={t('pct', fmt(pct, pct < 1 ? 3 : 1))} />
      <Meter tone="or" pct={pct} style={{ margin: '0 0 10px' }} />
      <div class="tiles">
        <Tile label={t('matLeft')} value={fmt(d.mat, 1) + ' t'} />
        <Tile label={t('storage')} value={fmt(d.ft, 2) + ' t'} />
        <Tile label={t('spacePrinting')} value={t('spaceFigPerSecond', fmt(d.rate, 1))} />
        <Tile label={t('spaceMiningCapacity')} value={tonsPerSecond(d.miningCapacity)} />
        <Tile label={t('spaceFabricationCapacity')} value={tonsPerSecond(d.fabricationCapacity)} />
        <Tile label={t('spaceLimit')} value={t(limits[d.limit])} />
      </div>
      <RewardedRows />
      <Item name={t('droneItem')} sub={t('droneSub', count('drones', v.drones), tonsPerSecond(d.droneRate))}>
        <WalletBuyButton wallet="inv" action="drone" cost={v.dCost} label={t('figs', fmt(v.dCost))} unit={figures} />
      </Item>
      <Item name={t('fabItem')} sub={t('fabSub', count('factories', v.fabs), tonsPerSecond(d.factoryRate))}>
        <WalletBuyButton wallet="inv" action="fab" cost={v.fCost} label={t('figs', fmt(v.fCost))} unit={figures} />
      </Item>
      <p class="hint">{t('spaceHint')}</p>
    </section>
  );
}
