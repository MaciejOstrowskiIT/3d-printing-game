import { MATERIAL, MATERIALS } from '../../../content/materials';
import { NODE } from '../../../content/tree';
import { spoolPrice } from '../../../core/formulas';
import { has } from '../../../core/state';
import { autobuyOn, filamentRunway } from '../../../systems/filament';
import { materialStock } from '../../../systems/materials';
import { dur, li, mass, money, t } from '../../i18n';
import { act, useS } from '../../store';
import { BuyButton } from '../common';
import { LoanOffer } from '../workshop/loan';
import { FreeFilament } from './freeFilament';

/** What is in the printer and how long it lasts, with the same purchases as the Materials card (one spool, 10 kg,
 *  100 kg of the active material), the auto-buy switch, the other materials to switch to and the free delivery offer. */
export function FilamentPanel() {
  const v = useS(s => {
    const m = MATERIAL[s.materialId];
    return {
      id: m.id, grams: s.spoolG, funds: s.zl, fil: s.fil, run: filamentRunway(s),
      cost: spoolPrice(s, m), cost10: spoolPrice(s, m, 10_000), cost100: spoolPrice(s, m, 100_000),
      hasAuto: has(s, 'autobuy'), auto: autobuyOn(s),
      rows: MATERIALS.filter(x => x.id === s.materialId || materialStock(s, x.id) > 0).map(x => x.id + ':' + materialStock(s, x.id)).join(','),
    };
  });
  const list = v.rows.split(',').filter(Boolean).map(r => r.split(':')).map(([id, g]) => ({ m: MATERIAL[id], g: Number(g) }));
  const runway = v.auto ? t('popFilAuto') : Number.isFinite(v.run) ? t('popFilRunway', dur(Math.round(v.run))) : t('popFilIdle');
  return (
    <section class="pop-body pop-fil-body">
      <h2>{t('popFilNow')}</h2>
      <p class="pop-fil-now"><b>{MATERIAL[v.id].name[li()]}</b><span>{mass(v.fil)}</span><small>{runway}</small></p>
      <div class="pop-buy" role="group" aria-label={t('popFilBuy')} tabIndex={-1}>
        <BuyButton action={`spool:${v.id}`} cost={v.cost} have={v.funds} label={t('materialBuy', mass(v.grams), money(v.cost))} />
        <BuyButton action={`spool:${v.id}:10`} cost={v.cost10} have={v.funds} label={t('materialBuy', mass(10_000), money(v.cost10))} />
        <BuyButton action={`spool:${v.id}:100`} cost={v.cost100} have={v.funds} label={t('materialBuy', mass(100_000), money(v.cost100))} />
      </div>
      {v.hasAuto && (
        <label class="am pop-autobuy">
          <input type="checkbox" checked={v.auto} onChange={e => act(`am:autobuy:${(e.currentTarget as HTMLInputElement).checked ? 1 : 0}`)} />
          <span><b>{NODE.autobuy.n[li()]}</b><small>{t(v.auto ? 'popAutoOn' : 'popAutoOff')}</small></span>
        </label>
      )}
      {list.length > 1 && <>
        <h3 class="pop-sub">{t('popFil')}</h3>
        <ul class="pop-list pop-materials">
          {list.map(({ m, g }) => <li key={m.id}>
            <button type="button" aria-pressed={m.id === v.id} onClick={() => act(`material:${m.id}`)}>
              <span>{m.name[li()]}{m.id === v.id && <small>{t('popFilActive')}</small>}</span><b>{mass(g)}</b>
            </button>
          </li>)}
        </ul>
      </>}
      <LoanOffer />
      <FreeFilament />
    </section>
  );
}
