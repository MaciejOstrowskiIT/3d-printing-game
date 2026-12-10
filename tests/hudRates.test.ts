import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { MODEL } from '../src/content/models';
import { PRINTER_TYPE } from '../src/content/printerTypes';
import { demand, eff } from '../src/core/formulas';
import { createGame } from '../src/core/game';
import { exportSave, importSave } from '../src/core/save';
import { createState } from '../src/core/state';
import { powerFlow } from '../src/systems/energy';
import { rateOn } from '../src/systems/fleet';
import { putPieces, stockPrice } from '../src/systems/inventory';
import { stockNetPerMinute } from '../src/systems/sales';
import { averageIncomePerSecond, bookCash, recentIncomePerSecond } from '../src/systems/workshopStats';

describe('HUD income rate', () => {
  it('counts receipts after the start of the 12-second window and up to the sample time', () => {
    expect(averageIncomePerSecond([
      { time: 8.25, amount: 120 },
      { time: 8.5, amount: 36 },
      { time: 20.25, amount: 24 },
      { time: 20.5, amount: 120 },
    ], 20.25)).toBe(5);
    expect(averageIncomePerSecond([], 20.25)).toBe(0);
  });

  it('spreads a large sale over the full window at startup and keeps it through idle seconds', () => {
    const s = createState();
    s.financeTime = 0.25;
    bookCash(s, 'sales', 1200);
    bookCash(s, 'equipment', 500);
    expect(recentIncomePerSecond(s)).toBe(100);
    s.financeTime = 12;
    expect(recentIncomePerSecond(s)).toBe(100);
    s.financeTime = 12.25;
    expect(recentIncomePerSecond(s)).toBe(0);
  });

  it('clears live income on load, in space and after prestige', () => {
    const g = createGame();
    bookCash(g.s, 'sales', 1200);
    const loaded = importSave(exportSave(g.s))!;
    expect(loaded.finance[0].cash.sales).toBe(1200);
    expect(recentIncomePerSecond(loaded)).toBe(0);
    bookCash(loaded, 'bonus', 12);
    expect(recentIncomePerSecond(loaded)).toBe(1);

    g.s.ph = 2;
    g.s.total = BAL.prestigeBase * 100;
    expect(recentIncomePerSecond(g.s)).toBe(0);
    expect(g.act('prestige')).toBe(true);
    expect(recentIncomePerSecond(g.s)).toBe(0);
  });

  it('keeps the sample during a pause and excludes catch-up receipts from the live window', () => {
    const g = createGame({ state: { ...createState(), fil: 0, price: 1 } });
    bookCash(g.s, 'bonus', 12);
    putPieces(g.s, 'fig', 4, 0);
    const time = g.s.financeTime;
    g.catchUp(0);
    expect(g.s.financeTime).toBe(time);
    expect(recentIncomePerSecond(g.s)).toBe(1);

    g.catchUp(1);
    expect(g.s.finance[0].cash.sales).toBeGreaterThan(0);
    expect(recentIncomePerSecond(g.s)).toBe(0);
    bookCash(g.s, 'sales', 24);
    expect(recentIncomePerSecond(g.s)).toBe(2);
  });
});

describe('HUD net stock rate', () => {
  it('adds each model’s Production tile rate and subtracts demand at its shop price', () => {
    const s = createState();
    s.auto = 5;
    s.mdls.push('keychain');
    s.fleet.keychain = 2;
    putPieces(s, 'fig', 10, 0);
    putPieces(s, 'keychain', 10, 0);
    const fig = MODEL.fig, keychain = MODEL.keychain;
    const printed = 60 * rateOn(s, fig.id) / fig.seconds + 60 * rateOn(s, keychain.id) / keychain.seconds;
    const sold = 60 * demand(s, fig, stockPrice(s, fig.id)) / fig.seconds
      + 60 * demand(s, keychain, stockPrice(s, keychain.id)) / keychain.seconds;
    expect(stockNetPerMinute(s)).toBeCloseTo(printed - sold);
  });

  it('shows stock draining when sales exceed production and only while there is stock to sell', () => {
    const s = createState();
    s.price = 1;
    expect(stockNetPerMinute(s)).toBe(0);
    putPieces(s, 'fig', 10, 0);
    expect(stockNetPerMinute(s)).toBeLessThan(0);
    s.price = 100;
    expect(stockNetPerMinute(s)).toBeGreaterThan(0);
    s.ph = 2;
    expect(stockNetPerMinute(s)).toBe(0);
  });
});

describe('HUD power flow', () => {
  it('reports the live supply and full requested draw, including every power consumer', () => {
    const s = createState();
    expect(powerFlow(s)).toEqual({ supply: BAL.garagePower, draw: 0 });
    s.panels = 1;
    s.farm = 4;
    s.qOn = true;
    s.qLvl = 2;
    s.printers.industrial = 3;
    const flow = powerFlow(s);
    expect(flow).toEqual({
      supply: BAL.garagePower + BAL.panelPower,
      draw: 4 * BAL.farmDraw + 2 * BAL.quantumDraw + 3 * PRINTER_TYPE.industrial.power,
    });
    expect(eff(s)).toBeCloseTo(flow.supply / flow.draw);
  });
});
