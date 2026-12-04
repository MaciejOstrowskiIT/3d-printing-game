import { rackOpsRate, rackCost, racksUnlocked } from '../../../systems/serverRacks';
import { opsCap } from '../../../core/formulas';
import { count, fmt, money, t } from '../../i18n';
import { useS } from '../../store';
import { BuyButton, CardHead, Item } from '../common';

/** Server racks (systems/serverRacks.ts): money into compute speed. Shown from goal 9 on, in the garage phase. */
export function ServerRacks() {
  const v = useS(s => ({
    show: racksUnlocked(s), n: s.racks, cost: rackCost(s), zl: s.zl, each: rackOpsRate(s, 1), all: rackOpsRate(s),
    full: s.ops >= opsCap(s),
  }));
  if (!v.show) return null;
  return (
    <section class="card racks" tabIndex={-1}>
      <CardHead title={t('rackTitle')} aside={v.n ? t('opsRate', fmt(v.all, 2)) : undefined} />
      <Item name={t('rackItem')} sub={t('rackSub', count('racks', v.n), fmt(v.each, 2))}>
        <BuyButton action="rack" cost={v.cost} have={v.zl} label={money(v.cost)} />
      </Item>
      <p class={'hint' + (v.full ? ' bad' : '')}>{t(v.full ? 'rackFull' : 'rackHint')}</p>
    </section>
  );
}
