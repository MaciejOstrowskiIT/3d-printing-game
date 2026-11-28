import { MATERIALS, materialDemand } from '../../../content/materials';
import { spoolPrice } from '../../../core/formulas';
import { act, useS } from '../../store';
import { li, mass, money, t } from '../../i18n';
import { BuyButton, CardHead, Item } from '../common';

function AutoMaterialToggle() {
  const on = useS(s => s.autoMat);
  return (
    <label class="am auto-mat">
      <input type="checkbox" checked={on} onChange={() => act('automat')} />
      <span>{t('autoMatL')}</span>
    </label>
  );
}

export function Materials() {
  const { rows, grams, funds, priceChange } = useS(s => ({
    grams: s.spoolG,
    funds: s.zl,
    priceChange: Math.round(s.spoolD * 100),
    rows: MATERIALS.filter(m => s.total >= m.unlockAt).map(m => ({
      material: m, selected: s.materialId === m.id,
      cost: spoolPrice(s, m), bonus: materialDemand(m, s.mdl),
      cost10: spoolPrice(s, m, 10_000), cost100: spoolPrice(s, m, 100_000),
    })),
  }));
  const canSwitch = rows.length > 1;

  return (
    <section class="card wide v-p materials">
      <CardHead title={t('materialsTitle')} />
      <p class="hint">{t('materialBuyShortcuts', mass(grams))}</p>
      <p class="hint">{priceChange ? t(priceChange > 0 ? 'spoolUp' : 'spoolDn', Math.abs(priceChange)) : t('spoolSub')}</p>
      {canSwitch && <AutoMaterialToggle />}
      {rows.map(({ material: m, selected, cost, cost10, cost100, bonus }) => (
        <Item key={m.id} name={m.name[li()]} sub={[
          t('materialPrice', money(cost * 1000 / grams)),
          ...(canSwitch ? [t('materialMatch', Math.round((bonus - 1) * 100))] : []),
        ].join(' · ')}>
          <div class="material-actions" role="group" aria-label={m.name[li()]}>
            <BuyButton action={`spool:${m.id}`} cost={cost} have={funds} label={t('materialBuy', mass(grams), money(cost))}
              modifiedAction={e => e.shiftKey ? `spool:${m.id}:100` : e.ctrlKey ? `spool:${m.id}:10` : undefined} />
            <BuyButton action={`spool:${m.id}:10`} cost={cost10} have={funds} label={t('materialBuy', mass(10_000), money(cost10))} />
            <BuyButton action={`spool:${m.id}:100`} cost={cost100} have={funds} label={t('materialBuy', mass(100_000), money(cost100))} />
            {canSwitch && <button aria-pressed={selected} disabled={selected} onClick={() => act(`material:${m.id}`)}>
              {t(selected ? 'mdlOn' : 'materialUse')}
            </button>}
          </div>
        </Item>
      ))}
    </section>
  );
}
