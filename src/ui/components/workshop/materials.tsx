import { useEffect, useRef } from 'preact/hooks';
import { MATERIAL, MATERIALS, materialDemand } from '../../../content/materials';
import { spoolPrice } from '../../../core/formulas';
import { canTakeLoan } from '../../../systems/loan';
import { act, useS } from '../../store';
import { li, mass, money, t } from '../../i18n';
import { markMaterialSeen, newContent } from '../../newContent';
import { Item, WalletBuyButton } from '../common';
import { Fold } from './fold';
import { LoanOffer } from './loan';
import { NewContentDot } from '../hud/newContentDot';
import { filamentNotice } from './events';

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
  const { rows, grams, priceChange, funds, filament, active, low, loan } = useS(s => ({
    grams: s.spoolG,
    funds: s.zl, filament: s.fil, active: s.materialId,
    low: !!filamentNotice(s), loan: canTakeLoan(s),
    priceChange: Math.round(s.spoolD * 100),
    rows: MATERIALS.filter(m => s.total >= m.unlockAt).map(m => ({
      id: m.id, selected: s.materialId === m.id,
      cost: spoolPrice(s, m), bonus: materialDemand(m, s.mdl),
      cost10: spoolPrice(s, m, 10_000), cost100: spoolPrice(s, m, 100_000),
    })),
  }));
  const canSwitch = rows.length > 1;
  const section = useRef<HTMLElement>(null);
  const pending = newContent.value.materials;
  useEffect(() => {
    if (!pending.length || !section.current || typeof IntersectionObserver !== 'function') return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.intersectionRatio >= 0.5) markMaterialSeen((entry.target as HTMLElement).dataset.material!);
      }
    }, { threshold: 0.5 });
    const actions = section.current.querySelectorAll<HTMLElement>('[data-material]');
    for (const row of actions) if (pending.includes(row.dataset.material!)) observer.observe(row);
    return () => observer.disconnect();
  }, [pending]);

  const stock = `${MATERIAL[active].name[li()]} · ${mass(filament)}`;
  const affordableNew = rows.some(row => pending.includes(row.id) && row.cost <= funds);
  return (
    <Fold id="materials" class="wide v-p materials" sectionRef={section} title={t('materialsTitle')}
      startOpen={low || loan || affordableNew} alert={low || loan}
      summary={low ? t('foldFilamentLow', stock) : stock} badge={pending.length > 0 && <NewContentDot />}>
      <p class="hint material-shortcuts">{t('materialBuyShortcuts', mass(grams))}</p>
      <p class="hint">{priceChange ? t(priceChange > 0 ? 'spoolUp' : 'spoolDn', Math.abs(priceChange)) : t('spoolSub')}</p>
      {canSwitch && <AutoMaterialToggle />}
      {rows.map(({ id, selected, cost, cost10, cost100, bonus }) => {
        const m = MATERIAL[id];
        return (
          <Item key={m.id} name={m.name[li()]} sub={[
            t('materialPrice', money(cost * 1000 / grams)),
            ...(canSwitch ? [t('materialMatch', Math.round((bonus - 1) * 100))] : []),
          ].join(' · ')}>
            <div class="material-actions" data-material={m.id} role="group" aria-label={m.name[li()]}>
              <WalletBuyButton wallet="zl" action={`spool:${m.id}`} cost={cost} label={t('materialBuy', mass(grams), money(cost))}
                modifiedAction={e => e.shiftKey ? `spool:${m.id}:100` : (e.ctrlKey || e.metaKey) ? `spool:${m.id}:10` : undefined} />
              <WalletBuyButton wallet="zl" action={`spool:${m.id}:10`} cost={cost10} label={t('materialBuy', mass(10_000), money(cost10))} />
              <WalletBuyButton wallet="zl" action={`spool:${m.id}:100`} cost={cost100} label={t('materialBuy', mass(100_000), money(cost100))} />
              {canSwitch && <button aria-pressed={selected} disabled={selected} onClick={() => act(`material:${m.id}`)}>
                {t(selected ? 'mdlOn' : 'materialUse')}
              </button>}
            </div>
          </Item>
        );
      })}
      <LoanOffer />
    </Fold>
  );
}
