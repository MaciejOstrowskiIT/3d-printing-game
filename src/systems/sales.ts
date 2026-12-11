import { bookCash } from './workshopStats';
import { MODEL, MODELS } from '../content/models';
import type { Ctx } from '../core/ctx';
import { demand, rate1, realizedPrice } from '../core/formulas';
import type { GameState } from '../core/state';
import { rateOn } from './fleet';
import { modelStock, piecesInStock, setStockPrice, stockPrice, takePieces } from './inventory';

/** Models/min going into stock, the sum of the Production tiles' rates. Not net of sales: with demand above
 *  production the stock flips between 0 and 1 piece every tick, and a net figure would flip with it. */
export function stockPrintedPerMinute(s: GameState): number {
  if (s.ph !== 1) return 0;
  const totalRate = rate1(s);
  return s.mdls.reduce((sum, id) => sum + 60 * rateOn(s, id, totalRate) / MODEL[id].seconds, 0);
}

export function salesSystem(s: GameState, dt: number, ctx?: Ctx) {
  if (s.pen > 0) s.pen -= dt;
  if (s.ph !== 1) return;

  for (const m of MODELS) {
    const stock = piecesInStock(s, m.id);
    if (!stock && m.id !== s.mdl) continue;
    const lot = modelStock(s, m.id);
    lot.price ||= stockPrice(s, m.id);
    const carry = m.id === 'fig' ? s.sacc : lot.saleCarry;
    const demandPieces = carry + demand(s, m, stockPrice(s, m.id)) * dt / m.seconds;
    const wanted = Math.floor(demandPieces);
    const next = demandPieces - wanted;
    if (m.id === 'fig') s.sacc = next;
    else lot.saleCarry = next;

    const count = Math.min(wanted, stock);
    if (!count) continue;
    const revenue = count * m.seconds * realizedPrice(s, m.id);
    s.sold += count;
    const cost = takePieces(s, m.id, count);
    bookCash(s, 'sales', revenue, { modelId: m.id, pieces: count, cost });
    if (ctx?.tally) ctx.tally.revenue += revenue;
  }
}

export function changePrice(s: GameState, delta: number, id = s.mdl) {
  if (s.ph !== 1 || !Object.hasOwn(MODEL, id) || !s.mdls.includes(id)) return false;
  const price = Math.max(0.01, Math.round((stockPrice(s, id) + delta / MODEL[id].seconds) * 1000) / 1000);
  setStockPrice(s, id, price);
  return true;
}

export type PriceEdit = 'set' | 'delta' | 'percent';

/** Edit the price per piece in cents while keeping the stored price per unit of work. */
export function editPiecePrice(s: GameState, id: string, mode: string, amount: number): boolean {
  if (s.ph !== 1 || !Object.hasOwn(MODEL, id) || !s.mdls.includes(id) || !Number.isFinite(amount)) return false;
  const seconds = MODEL[id].seconds;
  const current = Math.round(stockPrice(s, id) * seconds * 100);
  let cents: number;
  switch (mode) {
    case 'set': cents = amount; break;
    case 'delta': cents = Math.max(1, current + amount); break;
    case 'percent': cents = Math.max(1, Math.round(current * (100 + amount) / 100)); break;
    default: return false;
  }
  if (!Number.isSafeInteger(cents) || cents < 1) return false;
  setStockPrice(s, id, cents / 100 / seconds);
  return true;
}
