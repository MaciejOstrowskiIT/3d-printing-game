import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { droneBurstLeft, droneCost, mining } from '../src/core/formulas';
import { createGame } from '../src/core/game';
import { migrate, serialize } from '../src/core/save';
import { createState } from '../src/core/state';

describe('rewarded drone burst', () => {
  it('adds temporary mining for exactly five minutes without changing owned drones or costs', () => {
    const game = createGame({ state: { ...createState(), ph: 2, drones: 4 } });
    const { s } = game;
    const baseRate = mining(s), baseCost = droneCost(s), startMatter = s.mat;

    expect(game.act('ad:droneBurst')).toBe(true);
    const boostedRate = mining(s);
    expect(boostedRate).toBeCloseTo(baseRate * (4 + BAL.adDroneCount) / 4);
    expect(s.drones).toBe(4);
    expect(droneCost(s)).toBe(baseCost);

    game.tick(BAL.adDroneSeconds - 1);
    expect(droneBurstLeft(s)).toBe(1);
    expect(droneBurstLeft(migrate(JSON.parse(serialize(s))))).toBe(1);
    game.tick(6);
    expect(droneBurstLeft(s)).toBe(0);
    expect(mining(s)).toBe(baseRate);
    expect(startMatter - s.mat).toBeCloseTo(boostedRate * BAL.adDroneSeconds + baseRate * 5);
    expect(game.act('ad:droneBurst')).toBe(false);
    game.tick(BAL.adDroneCooldown - BAL.adDroneSeconds - 5);
    expect(game.act('ad:droneBurst')).toBe(true);
  });

  it('is limited to active asteroid mining and rejects invalid saved timers', () => {
    expect(createGame().act('ad:droneBurst')).toBe(false);
    const state = { ...createState(), ph: 2 as const, mat: 0 };
    expect(createGame({ state }).act('ad:droneBurst')).toBe(false);
    expect(() => migrate({ ...state, adCd: { ...state.adCd, droneBurst: BAL.adDroneCooldown + 1 } })).toThrow();
  });
});
