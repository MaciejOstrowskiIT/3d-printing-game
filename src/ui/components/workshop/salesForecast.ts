import { BAL } from '../../../content/balance';
import { MODEL } from '../../../content/models';
import { demand } from '../../../core/formulas';
import type { GameState } from '../../../core/state';
import { rateOn } from '../../../systems/fleet';
import { piecesInStock, premiumFor, stockPrice } from '../../../systems/inventory';

/** What the Sales dialog needs to forecast one model at any price, per piece and per minute. Presentation only: it
 *  reads the same formulas the sales system uses (demand ∝ price^-elasticity) and changes nothing. */
export interface Market {
  /** Price per piece the player has set now (stockPrice, before the quality premium). */
  price: number;
  /** Pieces per minute buyers want at that price. */
  demand: number;
  /** Pieces per minute the printers make. */
  production: number;
  /** Pieces in stock. */
  stock: number;
  /** Quality premium on top of the price (0.1 = +10%). */
  premium: number;
}

export function marketOf(s: GameState, id: string): Market {
  const m = MODEL[id];
  const price = stockPrice(s, id);
  return {
    price: price * m.seconds,
    demand: 60 * demand(s, m, price) / m.seconds,
    production: 60 * rateOn(s, id) / m.seconds,
    stock: piecesInStock(s, id),
    premium: premiumFor(s, id),
  };
}

/** Pieces per minute buyers want at a price. Demand ∝ price^-elasticity and nothing else in it depends on the price,
 *  so scaling the demand at the current price is exact. */
export function demandAt(market: Market, price: number): number {
  if (!(price > 0) || !(market.price > 0)) return 0;
  return market.demand * (market.price / price) ** BAL.demandElasticity;
}

/** Pieces per minute that sell at a price in the long run: what buyers want, but no more than the printers make. A
 *  model nobody prints sells from its stock only. */
export function salesAt(market: Market, price: number): number {
  const wanted = demandAt(market, price);
  if (market.production > 0) return Math.min(wanted, market.production);
  return market.stock >= 1 ? wanted : 0;
}

/** Income per minute at a price, quality premium included. */
export const incomeAt = (market: Market, price: number) => salesAt(market, price) * price * (1 + market.premium);

const cents = (price: number) => Math.max(0.01, Math.round(price * 100) / 100);

/** The price per piece with the highest lasting income: buyers take exactly what the printers make. Below it every
 *  piece still sells but for less; above it pieces pile up (demand is elastic, so income falls). Rounded to cents.
 *  Null when nothing is printing this model or nobody buys it. */
export function bestPrice(market: Market): number | null {
  if (!(market.production > 0) || !(market.demand > 0) || !(market.price > 0)) return null;
  return cents(market.price * (market.demand / market.production) ** (1 / BAL.demandElasticity));
}

/** Quick prices around the best one. Cheap clears extra stock (buyers want ~1.4× production), premium earns more per
 *  piece while stock grows (~0.7× production). */
export const PRESETS = [
  { id: 'cheap', factor: 0.8 },
  { id: 'best', factor: 1 },
  { id: 'premium', factor: 1.25 },
] as const;
export type PresetId = typeof PRESETS[number]['id'];

export function presetPrices(best: number): { id: PresetId; price: number }[] {
  return PRESETS.map(({ id, factor }) => ({ id, price: cents(best * factor) }));
}

/** The closest preset within half a slider step, preferring Best if rounded presets coincide. */
export function presetOf(price: number, best: number | null): PresetId | null {
  if (best === null || !(price > 0)) return null;
  let match: PresetId | null = null;
  let nearest = sliderStep(best) / 2;
  for (const preset of presetPrices(best)) {
    const distance = Math.abs(Math.log2(price / preset.price) * SLIDER_RANGE);
    if (distance > nearest || (distance === nearest && match !== null && preset.id !== 'best')) continue;
    nearest = distance;
    match = preset.id;
  }
  return match;
}

/** The price slider spans half to double the best price on a log scale. */
export const SLIDER_RANGE = 100;

/** Use wider steps for cheap models so adjacent prices are at least a cent apart, even at the low end. */
export function sliderStep(best: number): number {
  return [5, 10, 20, 25, 50].find(step => best / 2 * (2 ** (step / SLIDER_RANGE) - 1) >= 0.01) ?? SLIDER_RANGE;
}

/** At the one-cent price floor only the upper half has a distinct price. */
export const sliderMinimum = (best: number) => best <= 0.01 ? 0 : -SLIDER_RANGE;

export function sliderPosition(price: number, best: number): number {
  if (!(price > 0) || !(best > 0)) return 0;
  const position = Math.log2(price / best) * SLIDER_RANGE;
  const clamped = Math.max(sliderMinimum(best), Math.min(SLIDER_RANGE, position));
  const step = sliderStep(best);
  const lower = Math.floor(clamped / step) * step;
  const upper = Math.ceil(clamped / step) * step;
  return price - priceAtPosition(lower, best) < priceAtPosition(upper, best) - price ? lower : upper;
}

export function priceAtPosition(position: number, best: number): number {
  const clamped = Math.max(-SLIDER_RANGE, Math.min(SLIDER_RANGE, position));
  return cents(best * 2 ** (clamped / SLIDER_RANGE));
}
