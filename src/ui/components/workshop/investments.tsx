import { MATERIAL } from '../../../content/materials';
import { autoCost, clickCost, clickPower, farmCost, mktCost, printerRate } from '../../../core/formulas';
import { act, useS } from '../../store';
import { count, dur, fmt, li, mass, money, t } from '../../i18n';
import { BuyButton, Item } from '../common';
import { Fold } from './fold';
import { filamentNotice } from './events';
import { LoanOffer } from './loan';
import { RewardedRows } from './rewarded';
import { openSales } from './salesPick';

/** Filament about to run out, or out: how long it lasts, and a one-click switch to a material still in stock. */
export function FilamentAlert() {
  const v = useS(filamentNotice);
  if (!v) return null;
  return (
    <div class={'fil-alert' + (v.out ? ' out' : '')} role="status">
      <span>{v.out ? t('filOut', v.mat) : t('filLow', dur(Math.max(1, Math.round(v.runway))))}</span>
      {v.alt && <button onClick={() => act(`material:${v.alt}`)}>{t('filSwitch', MATERIAL[v.alt].name[li()], mass(v.altG))}</button>}
      <LoanOffer />
    </div>
  );
}

export function Investments() {
  const v = useS(s => ({
    clk: s.clk, clickPow: clickPower(s), clickCost: clickCost(s), zl: s.zl,
    goal: s.goal, sales: s.ph === 1 && s.goal >= 1, auto: s.auto, printerRate: printerRate(s), autoCost: autoCost(s), farmOn: s.farmOn, farm: s.farm, farmCost: farmCost(s), mkt: s.mkt, mktCost: mktCost(s),
  }));
  const affordable = (v.goal >= 1 && v.zl >= v.clickCost) || (v.goal >= 2 && v.zl >= v.autoCost)
    || (v.goal >= 4 && v.zl >= v.mktCost) || (v.farmOn && v.zl >= v.farmCost);
  return (
    <Fold id="investments" class="workshop-production v-p" title={t(v.goal >= 2 ? 'investTitle' : 'production')}
      summary={count('printers', v.auto)} startOpen={v.goal < 3 || affordable} aside={v.sales && (
        <button type="button" class="workshop-sales-button" data-tut="sales" aria-haspopup="dialog" onClick={() => openSales()}>
          {t('navSales')}
        </button>
      )}>
      <RewardedRows />
      {v.goal >= 1 && (
        <Item name={t('toolItem')} sub={t('toolSub', fmt(v.clk), count('figurines', v.clickPow, 2))}>
          <BuyButton action="tool" cost={v.clickCost} have={v.zl} label={money(v.clickCost)} />
        </Item>
      )}
      {v.goal >= 2 && (
        <Item className="printer-investment" tabIndex={-1} name={t('autoItem')} sub={t('autoSub', fmt(v.auto), fmt(v.printerRate, 2))}>
          <BuyButton action="auto" cost={v.autoCost} have={v.zl} label={money(v.autoCost)} />
        </Item>
      )}
      {v.goal >= 4 && (
        <Item className="marketing-investment" tabIndex={-1} name={t('mktItem')} sub={t('mktSub', fmt(v.mkt))}>
          <BuyButton action="mkt" cost={v.mktCost} have={v.zl} label={money(v.mktCost)} />
        </Item>
      )}
      {v.farmOn && (
        <Item name={t('farmItem')} sub={t('farmSub', count('farms', v.farm))}>
          <BuyButton action="farm" cost={v.farmCost} have={v.zl} label={money(v.farmCost)} />
        </Item>
      )}
    </Fold>
  );
}
