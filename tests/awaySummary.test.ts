import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { MODEL } from '../src/content/models';
import { realizedPrice } from '../src/core/formulas';
import { createGame } from '../src/core/game';
import { createState } from '../src/core/state';
import { AWAY_REVENUE_INTERVALS } from '../src/systems/awaySummary';
import { putPieces, setStockPrice } from '../src/systems/inventory';
import { bookCash } from '../src/systems/workshopStats';

describe('offline sales history', () => {
  it('groups realized sales by their simulation time and excludes previous earnings', () => {
    const state = { ...createState(), goal: 2, fil: 0, dem: 100, mdls: ['fig', 'keychain'] };
    bookCash(state, 'sales', 99);
    putPieces(state, 'fig', 2, 0);
    putPieces(state, 'keychain', 2, BAL.precisionPremium);
    setStockPrice(state, 'keychain', 14.75);
    const total = 2 * (state.price + MODEL.keychain.seconds * realizedPrice(state, 'keychain'));

    const summary = createGame({ state }).catchUp(121.5)?.summary;
    expect(summary).toMatchObject({ sold: 4, simulated: 121.5 });
    expect(summary!.revenue).toBeCloseTo(total);
    expect(summary!.revenueHistory).toHaveLength(AWAY_REVENUE_INTERVALS);
    expect(summary!.revenueHistory[0].revenue).toBeCloseTo(total);
    expect(summary!.revenueHistory.slice(1).every(interval => interval.revenue === 0)).toBe(true);
    expect(summary!.revenueHistory.map(interval => interval.end)).toEqual([11, 21, 31, 41, 51, 61, 71, 81, 92, 102, 112, 121.5]);
  });

  it('leaves the chart empty in space', () => {
    const state = { ...createState(), ph: 2 as const, drones: 20, fabs: 5 };
    const summary = createGame({ state }).catchUp(600)?.summary;
    expect(summary).toMatchObject({ ph: 2, revenue: 0, revenueHistory: [] });
    expect(summary!.made).toBeGreaterThan(0);
  });
});
