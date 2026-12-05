import { describe, expect, it } from 'vitest';
import { BAL, SPEED } from '../src/content/balance';
import { MODEL } from '../src/content/models';
import { PRINTER_TYPE } from '../src/content/printerTypes';
import { WEEKLY_CHALLENGE } from '../src/content/weekly';
import { demand } from '../src/core/formulas';
import { createGame } from '../src/core/game';
import { migrate, serialize } from '../src/core/save';
import { createState, type GameState } from '../src/core/state';
import { setStockPrice } from '../src/systems/inventory';
import { validWeeklyState, WEEKLY_COUNT, weekOf, weeklyAllDoneBonus } from '../src/systems/weeklyChallenges';

const DAY = 20500;
const shop = (over: Partial<GameState> = {}): GameState => ({
  ...createState(),
  goal: BAL.dailyFromGoal,
  auto: 10,
  fil: 1e6,
  inv: 1e5,
  ...over,
});

describe('weekly challenges', () => {
  it('rolls 3 challenges on the verified clock and rolls over at the week boundary', () => {
    const g = createGame({ state: shop(), rng: () => 0.25 });
    expect(g.s.wchal).toHaveLength(0);

    g.act(`day:${DAY}`);
    expect(g.s.wchal).toHaveLength(WEEKLY_COUNT);
    const firstWeek = weekOf(DAY);
    expect(g.s.wweek).toBe(firstWeek);

    // Same week or rewind does not reroll
    g.act(`day:${DAY + 1}`);
    expect(g.s.wweek).toBe(firstWeek);
    g.act(`day:${DAY - 7}`);
    expect(g.s.wweek).toBe(firstWeek);

    // Next week rolls over
    g.act(`day:${DAY + 7}`);
    expect(g.s.wweek).toBe(firstWeek + 1);
    expect(g.s.wchal).toHaveLength(WEEKLY_COUNT);
    expect(g.s.wbonus).toBe(false);
  });

  describe('sales targets', () => {
    const scale = WEEKLY_CHALLENGE.wSell.scale;

    function rollSalesTarget(s: GameState) {
      const g = createGame({ state: s, rng: () => 0 });
      g.act(`day:${DAY}`);
      return g.s.wchal.find(c => c.id === 'wSell')?.target;
    }

    it.each(['keychain', 'helmet'])('converts printing work to pieces for %s', id => {
      const s = shop({ mdl: id, mdls: ['fig', id], auto: 39, price: 0.1 });
      const piecesPerSecond = (BAL.basePrinters + s.auto) * SPEED / MODEL[id].seconds;
      expect(rollSalesTarget(s)).toBe(Math.round(piecesPerSecond * scale));
    });

    it('sets a low whole-piece minimum for very slow builds', () => {
      const s = shop({ mdl: 'kineticSculpture', mdls: ['fig', 'kineticSculpture'], auto: 0, price: 0.1 });
      expect(rollSalesTarget(s)).toBe(5);
    });

    it('adds unboosted pieces from the main line, dedicated FDM printers and resin printers', () => {
      const s = shop({
        mdl: 'helmet', mdls: ['fig', 'helmet', 'keychain', 'miniature'],
        auto: 9, fleet: { keychain: 4, miniature: 8 }, printers: { resin: 8 },
        price: 0.1, boostT: 60, brk: 0.25,
      });
      const main = (BAL.basePrinters + s.auto - s.fleet.keychain) * SPEED / MODEL.helmet.seconds;
      const dedicated = s.fleet.keychain * SPEED / MODEL.keychain.seconds;
      const resin = s.fleet.miniature * PRINTER_TYPE.resin.speed * SPEED / MODEL.miniature.seconds;
      expect(rollSalesTarget(s)).toBe(Math.round((main + dedicated + resin) * scale));
    });

    it('caps each model at its own demand and price even during a market boost', () => {
      const s = shop({
        mdl: 'keychain', mdls: ['fig', 'keychain', 'helmet'], auto: 81,
        fleet: { helmet: 80 }, price: 0.1,
      });
      setStockPrice(s, 'helmet', 5);
      const keychains = (BAL.basePrinters + s.auto - s.fleet.helmet) * SPEED / MODEL.keychain.seconds;
      const helmetDemand = demand(s, MODEL.helmet, 5) / MODEL.helmet.seconds;
      const expected = Math.round((keychains + helmetDemand) * scale);

      expect(rollSalesTarget({ ...s })).toBe(expected);
      expect(rollSalesTarget({ ...s, mfx: [{ id: 'viral', t: 30 }] })).toBe(expected);
    });
  });

  it('tracks progress online and offline, and pays each reward and all-3 bonus once', () => {
    const g = createGame({ state: shop(), rng: () => 0 });
    g.act(`day:${DAY}`);
    expect(g.s.wchal).toHaveLength(WEEKLY_COUNT);

    // Force small targets so catchUp completes all 3
    for (const c of g.s.wchal) {
      c.target = 1;
      c.reward = 100;
    }
    const beforeZl = g.s.zl;
    const expectedBonus = weeklyAllDoneBonus(g.s);
    g.catchUp(10);

    // Complete any remaining metric manually (e.g. ordDone or manual)
    g.s.ordDone += 5;
    g.s.manualWork += 5;
    g.tick(1);

    expect(g.s.wchal.every(c => c.claimed)).toBe(true);
    expect(g.s.wbonus).toBe(true);
    expect(g.s.zl).toBeGreaterThanOrEqual(beforeZl + 300 + expectedBonus);

    // Next tick does not pay again
    const afterPaid = g.s.zl;
    g.s.ordDone += 1;
    g.tick(1);
    expect(g.s.zl - afterPaid).toBeLessThan(100);
  });

  it('save/load round trip preserves weekly state and rejects tampered state', () => {
    const g = createGame({ state: shop() });
    g.act(`day:${DAY}`);
    const loaded = migrate(JSON.parse(serialize(g.s)));
    expect(loaded.wweek).toBe(g.s.wweek);
    expect(loaded.wchal).toEqual(g.s.wchal);

    expect(validWeeklyState({ ...g.s, wweek: -1 })).toBe(false);
    expect(validWeeklyState({ ...g.s, wchal: [{ id: 'nope', target: 10, progress: 0, reward: 10, claimed: false }] })).toBe(false);
    expect(validWeeklyState({ ...g.s, wchal: [{ id: 'wPrint', target: 10, progress: 20, reward: 10, claimed: false }] })).toBe(false);
  });
});
