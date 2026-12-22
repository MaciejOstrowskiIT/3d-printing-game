import { useEffect, useRef } from 'preact/hooks';
import { MATERIAL, MATERIALS, materialDemand } from '../../../content/materials';
import { material, spoolPrice } from '../../../core/formulas';
import { act, useS } from '../../store';
import { li, mass, money, t, workshopAccordionEnabled } from '../../i18n';
import { markMaterialSeen, newContent } from '../../newContent';
import { Item, WalletBuyButton } from '../common';
import { Fold } from './fold';
import { filamentNotice } from './events';
import { LoanOffer } from './loan';
import { NewContentDot } from '../hud/newContentDot';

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
  const accordion = workshopAccordionEnabled();
  const { rows, grams, priceChange, materialId, stock, early, low } = useS(s => ({
    grams: s.spoolG,
    materialId: material(s).id,
    stock: workshopAccordionEnabled() ? s.fil : 0,
    early: s.goal < 3,
    low: workshopAccordionEnabled() && !!filamentNotice(s),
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
  }, [pending, accordion]);

  return (
    <Fold id="materials" class="wide v-p materials" sectionRef={section} title={t('materialsTitle')}
      aside={pending.length > 0 ? <NewContentDot /> : undefined} alert={low} startOpen={early || low || pending.length > 0}
      summary={MATERIAL[materialId].name[li()] + ' · ' + mass(stock)}>
      <p class="hint material-shortcuts">{t('materialBuyShortcuts', mass(grams))}</p>
      <p class="hint">{priceChange ? t(priceChange > 0 ? 'spoolUp' : 'spoolDn', Math.abs(priceChange)) : t('spoolSub')}</p>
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
      {/* Below the purchases: it appears with the second material and must not push the Buy buttons down (#575). */}
      {canSwitch && <AutoMaterialToggle />}
      <LoanOffer />
    </Fold>
  );
}
