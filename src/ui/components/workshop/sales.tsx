import { useEffect, useRef } from 'preact/hooks';
import { stockGrowth } from '../../../systems/workshopStats';
import { rateOn } from '../../../systems/fleet';
import { piecesInStock, premiumFor, stockPrice } from '../../../systems/inventory';
import { COLORS } from '../../../content/colors';
import { demand, inTrend, realizedPrice, trendOn, unitCost } from '../../../core/formulas';
import { has } from '../../../core/state';
import { MODEL } from '../../../content/models';
import { act, dialog, game, useS } from '../../store';
import { useShown } from '../../uiClock';
import { colorName, dur, fmt, li, money, t } from '../../i18n';
import { Tile, useModalDialog } from '../common';
import { PriceEditor } from '../PriceEditor';
import { salesPick } from './salesPick';
import { TrendArrow, useDemandTrend } from './salesTrends';

function ColorPicker() {
  const v = useS(s => ({ col: s.col, trend: s.trend, trendT: s.trendT, on: trendOn(s), inT: inTrend(s) }));
  return (
    <div class="colors">
      <div class="crow"><b>{t('colL', colorName(v.col))}</b><span>{v.on ? t('trendIn', colorName(v.trend), dur(v.trendT)) : ''}</span></div>
      <div class="sw">
        {COLORS.map((c, i) => (
          <button key={i} style={{ background: c.c }} aria-pressed={i === v.col} aria-label={c.n[li()]} title={c.n[li()]}
            class={v.on && i === v.trend ? 'hot' : ''} onClick={() => act(`col:${i}`)} />
        ))}
      </div>
      {v.on && <p class={'hint' + (v.inT ? ' good' : '')}>{v.inT ? t('trendYes') : t('trendNo', colorName(v.trend))}</p>}
    </div>
  );
}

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

/** The dialog's content. It stays mounted while the dialog is closed, so the demand trend keeps its minute of history
 *  and shows at once when the player opens Sales. */
function Sales({ open, close }: { open: boolean; close: () => void }) {
  const selected = salesPick.value;
  const shop = useS(s => ({
    main: s.mdl, owned: s.mdls, sold: s.sold, auto: has(s, 'autocena') && !!s.amOn.autocena,
    second: Math.floor(s.financeTime),
    channels: Object.fromEntries(s.mdls.map(id => {
      const m = MODEL[id];
      const inv = piecesInStock(s, id);
      const price = stockPrice(s, id);
      return [id, {
        inv, piecesPerSecond: demand(s, m, price) / m.seconds,
        production: rateOn(s, id) / m.seconds,
        uc: unitCost(s, m) * m.seconds, price: realizedPrice(s, id) * m.seconds,
        premium: premiumFor(s, id), growth: inv > 0 ? stockGrowth(s, id) : null,
        fast: inv < 1 && s.sold > 0,
      }];
    })),
  }));
  const id = selected && shop.owned.includes(selected) ? selected : shop.main;
  const live = { ...shop, ...shop.channels[id] };
  // Numbers follow the display clock; picking another model shows its numbers at once.
  const v = useShown(live, id);
  const demandTrend = useDemandTrend(game.s, live.second, live.channels, id);
  if (!open) return null;
  const raisePrice = v.fast && v.production > 0 && v.piecesPerSecond >= v.production;
  const priceAdvice = v.growth
    ? <TrendArrow direction="down" label={t('salesPriceLower')} />
    : raisePrice && <TrendArrow direction="up" label={t('salesPriceRaise')} />;
  const loss = v.price < v.uc;
  const hint = loss ? t('hLoss') : v.premium > 0 ? t('qualityPrice', money(v.price)) : v.auto ? t('hAuto') : t('hBase');
  return (
    <div class="modal-box workshop-sales">
      <div class="ch">
        <h2 id="sales-title">{t('salesOf', MODEL[id].name[li()])}</h2>
        <span class="sales-sold">{t('soldT', fmt(v.sold))}</span>
        <button autofocus class="x" onClick={close} aria-label={t('salesClose')}>×</button>
      </div>
      <div class="tiles">
        <Tile label={t('stock')} value={t('statsPiecesSold', fmt(v.inv))} />
        <div class="tile">
          <small class="sales-trend-label">
            {t('buyRateS')}
            {demandTrend && <TrendArrow direction={demandTrend} label={t(demandTrend === 'up' ? 'salesDemandUp' : 'salesDemandDown')} />}
          </small>
          <b>{t('perS', fmt(v.piecesPerSecond, 1))}</b>
        </div>
        <Tile label={t('unitCostS')} value={money(v.uc)} />
      </div>
      <ColorPicker />
      {v.auto
        ? <p class="hint sales-auto-price">{t('salesCurrentPrice', money(v.price))}{priceAdvice}</p>
        : <PriceEditor id={id} key={id} advice={priceAdvice} />}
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
