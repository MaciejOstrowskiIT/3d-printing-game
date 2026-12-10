import { useEffect, useRef } from 'preact/hooks';
import { stockGrowth } from '../../../systems/workshopStats';
import { premiumFor } from '../../../systems/inventory';
import { realizedPrice, unitCost } from '../../../core/formulas';
import { has } from '../../../core/state';
import { MODEL } from '../../../content/models';
import { dialog, game, useS } from '../../store';
import { useShown } from '../../uiClock';
import { fmt, li, money, t } from '../../i18n';
import { Tile, useModalDialog } from '../common';
import { PriceEditor } from '../PriceEditor';
import { bestPrice, marketOf } from './salesForecast';
import { salesPick } from './salesPick';
import { SalesColour } from './salesColour';
import { TrendArrow, useDemandTrend } from './salesTrends';

/** Sales of one model (price, demand, stock, colours) in a modal dialog. It opens from a model tile, the phone dock, the
 *  stock panel or a notification (openSales in salesPick.tsx), outside the page flow, so the Workshop never moves. */
export function SalesDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const open = dialog.value === 'sales';
  const close = () => { if (dialog.peek() === 'sales') dialog.value = null; };
  useModalDialog(ref, open);
  // The Workshop board unmounts when the game moves to space: no stale open request may stay behind.
  useEffect(() => close, []);
  return (
    <dialog ref={ref} class="modal sales-dialog" aria-labelledby="sales-title"
      onCancel={e => { e.preventDefault(); close(); }}
      onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <Sales open={open} close={close} />
    </dialog>
  );
}

/** The dialog's content, one layout for the desktop dialog and the phone sheet: a header (model, sold count), three
 *  tiles (stock, printing, buyers), the price with its forecast, the filament colour, then one hint. It stays mounted
 *  while the dialog is closed, so the demand trend keeps its minute of history and shows at once when Sales opens. */
function Sales({ open, close }: { open: boolean; close: () => void }) {
  const selected = salesPick.value;
  const shop = useS(s => ({
    main: s.mdl, owned: s.mdls, sold: s.sold,
    autoOwned: has(s, 'autocena'), auto: has(s, 'autocena') && !!s.amOn.autocena,
    second: Math.floor(s.financeTime),
    channels: Object.fromEntries(s.mdls.map(id => {
      const m = MODEL[id];
      const market = marketOf(s, id);
      return [id, {
        market, piecesPerSecond: market.demand / 60,
        uc: unitCost(s, m) * m.seconds, price: realizedPrice(s, id) * m.seconds,
        premium: premiumFor(s, id), growth: market.stock > 0 ? stockGrowth(s, id) : null,
        fast: market.stock < 1 && s.sold > 0,
      }];
    })),
  }));
  const id = selected && shop.owned.includes(selected) ? selected : shop.main;
  const live = { ...shop, ...shop.channels[id] };
  // Numbers follow the display clock; picking another model shows its numbers at once.
  const v = useShown(live, id);
  const demandTrend = useDemandTrend(game.s, live.second, live.channels, id);
  if (!open) return null;
  const { market } = v;
  const raisePrice = v.fast && market.production > 0 && market.demand >= market.production;
  const priceAdvice = v.growth
    ? <TrendArrow direction="down" label={t('salesPriceLower')} />
    : raisePrice && <TrendArrow direction="up" label={t('salesPriceRaise')} />;
  const loss = v.price < v.uc;
  const hint = loss ? t('hLoss')
    : v.premium > 0 ? t('qualityPrice', money(v.price))
    : v.auto ? t('priceAutoOn')
    : bestPrice(market) === null ? t('salesNoBestHint')
    : t('salesBestHint');
  return (
    <div class="modal-box workshop-sales">
      <div class="ch">
        <h2 id="sales-title">{t('salesOf', MODEL[id].name[li()])}</h2>
        <span class="sales-sold">{t('soldT', fmt(v.sold))}</span>
        <button autofocus class="x" onClick={close} aria-label={t('salesClose')}>×</button>
      </div>
      <div class="tiles">
        <Tile label={t('stock')} value={t('statsPiecesSold', fmt(market.stock))} />
        <Tile label={t('salesPrinting')} value={t('salesPerMin', fmt(market.production, 1))} />
        <div class="tile">
          <small class="sales-trend-label">
            {t('buyRateS')}
            {demandTrend && <TrendArrow direction={demandTrend} label={t(demandTrend === 'up' ? 'salesDemandUp' : 'salesDemandDown')} />}
          </small>
          <b>{t('salesPerMin', fmt(market.demand, 1))}</b>
        </div>
      </div>
      <PriceEditor id={id} key={id} market={market} autoOwned={v.autoOwned} auto={v.auto} cost={v.uc} advice={priceAdvice} />
      <SalesColour />
      <div class="sales-notes">
        <p class={'hint' + (loss ? ' bad' : '')}>{hint}</p>
        {/* Last, so the room kept for its advice (the card never changes height) is blank space at the end of the card,
            not a gap in the middle of the text. */}
        <div class="sales-flow">
          {v.growth
            ? <p class="stock-growth">{t('statsStockGrowth', fmt(v.growth.stocked), fmt(v.growth.sold))}</p>
            : v.fast && <p class="hint">{t('hFast')}</p>}
        </div>
      </div>
    </div>
  );
}
