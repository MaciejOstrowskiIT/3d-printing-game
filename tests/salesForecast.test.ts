import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { MODEL } from '../src/content/models';
import { demand } from '../src/core/formulas';
import { createState } from '../src/core/state';
import {
  bestPrice, demandAt, incomeAt, marketOf, presetOf, presetPrices, priceAtPosition, salesAt, sliderPosition,
  sliderMinimum, sliderStep, SLIDER_RANGE, type Market,
} from '../src/ui/components/workshop/salesForecast';

const market = (over: Partial<Market> = {}): Market => ({ price: 10, demand: 30, production: 20, stock: 0, premium: 0, ...over });

describe('sales forecast', () => {
  it('reads the market of a model per piece and per minute from the same formulas as the sales system', () => {
    const s = { ...createState(), goal: 1, total: 10 };
    const m = MODEL[s.mdl];
    const read = marketOf(s, s.mdl);
    expect(read.price).toBeCloseTo(s.price * m.seconds, 10);
    expect(read.demand).toBeCloseTo(60 * demand(s, m, s.price) / m.seconds, 10);
    expect(read.production).toBeGreaterThan(0); // the garage printer always runs
    // Demand at another price matches the game formula exactly.
    for (const factor of [0.5, 0.8, 1.3, 2]) {
      expect(demandAt(read, read.price * factor)).toBeCloseTo(60 * demand(s, m, s.price * factor) / m.seconds, 8);
    }
  });

  it('scales demand with price^-elasticity and treats a zero price as no sale', () => {
    const m = market();
    expect(demandAt(m, 10)).toBe(30);
    expect(demandAt(m, 20)).toBeCloseTo(30 * 2 ** -BAL.demandElasticity, 10);
    expect(demandAt(m, 0)).toBe(0);
  });

  it('sells what buyers want, capped by production; with no printing it sells from stock only', () => {
    expect(salesAt(market(), 10)).toBe(20); // buyers want 30, printers make 20
    expect(salesAt(market(), 20)).toBeCloseTo(30 * 2 ** -BAL.demandElasticity, 10);
    expect(salesAt(market({ production: 0, stock: 0 }), 10)).toBe(0);
    expect(salesAt(market({ production: 0, stock: 5 }), 10)).toBe(30);
  });

  it('counts the quality premium in income', () => {
    expect(incomeAt(market(), 10)).toBe(200);
    expect(incomeAt(market({ premium: 0.1 }), 10)).toBeCloseTo(220, 10);
  });

  it('puts the best price where buyers take exactly the production, and no price earns more', () => {
    const m = market();
    const best = bestPrice(m)!;
    expect(Math.abs(best - 10 * 1.5 ** (1 / BAL.demandElasticity))).toBeLessThanOrEqual(0.005 + 1e-9);
    expect(Math.round(best * 100)).toBe(best * 100); // whole cents
    expect(demandAt(m, best)).toBeCloseTo(20, 1);
    const top = incomeAt(m, best);
    for (let price = 1; price <= 40; price += 0.25) expect(incomeAt(m, price)).toBeLessThanOrEqual(top * 1.001);
    // Fewer buyers than production: the best price is lower than now.
    expect(bestPrice(market({ demand: 10 }))!).toBeLessThan(10);
  });

  it('has no best price while nothing prints the model or nobody buys it', () => {
    expect(bestPrice(market({ production: 0 }))).toBeNull();
    expect(bestPrice(market({ demand: 0 }))).toBeNull();
    expect(bestPrice(market({ price: 0 }))).toBeNull();
  });

  it('offers cheap, best and premium around the best price and recognises them', () => {
    const presets = presetPrices(12.5);
    expect(presets).toEqual([{ id: 'cheap', price: 10 }, { id: 'best', price: 12.5 }, { id: 'premium', price: 15.63 }]);
    expect(presetOf(12.5, 12.5)).toBe('best');
    expect(presetOf(12.51, 12.5)).toBe('best');
    expect(presetOf(15.63, 12.5)).toBe('premium');
    expect(presetOf(11, 12.5)).toBeNull();
    expect(presetOf(12.5, null)).toBeNull();
    expect(presetPrices(0.01).every(p => p.price >= 0.01)).toBe(true);
  });

  it('keeps Best selected through small market changes and clears it beyond half a step', () => {
    expect(presetOf(50, 49.4)).toBe('best');
    expect(presetOf(50, 50.6)).toBe('best');
    expect(presetOf(50, 51)).toBeNull();
    expect(presetOf(0.2, 0.19)).toBe('best');
    expect(presetOf(0.2, 0.21)).toBe('best');
    expect(presetOf(0.01, 0.01)).toBe('best');
  });

  it('maps the slider to half … double the best price with the best price in the middle', () => {
    expect(sliderPosition(12.5, 12.5)).toBe(0);
    expect(sliderPosition(25, 12.5)).toBe(SLIDER_RANGE);
    expect(sliderPosition(6.25, 12.5)).toBe(-SLIDER_RANGE);
    expect(sliderPosition(100, 12.5)).toBe(SLIDER_RANGE); // clamped
    expect(sliderPosition(0, 12.5)).toBe(0);
    expect(priceAtPosition(0, 12.5)).toBe(12.5);
    expect(priceAtPosition(SLIDER_RANGE, 12.5)).toBe(25);
    expect(priceAtPosition(-SLIDER_RANGE * 3, 12.5)).toBe(6.25);
    for (const position of [-100, -55, -5, 5, 40, 95]) {
      expect(Math.abs(sliderPosition(priceAtPosition(position, 12.5), 12.5) - position)).toBeLessThanOrEqual(1);
    }
  });

  it.each([0.01, 0.05, 0.2, 50])('moves by at least a cent at every step with best = %s', best => {
    const min = sliderMinimum(best);
    const step = sliderStep(best);
    let previousCents = 0;
    for (let position = min; position <= SLIDER_RANGE; position += step) {
      const price = priceAtPosition(position, best);
      const cents = Math.round(price * 100);
      expect(cents - previousCents).toBeGreaterThanOrEqual(1);
      expect(sliderPosition(price, best)).toBe(position);
      previousCents = cents;
    }
    expect(priceAtPosition(0, best)).toBe(best);
    expect(priceAtPosition(SLIDER_RANGE, best)).toBe(best * 2);
  });
});
