import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { seededRng } from '../src/core/ctx';
import { createGame } from '../src/core/game';
import { migrate, serialize } from '../src/core/save';
import { createState, type GameState } from '../src/core/state';
import { canRecoverFilament, canTakeLoan, cheapestSpool, isStuck, RECOVERY_FILAMENT_GRAMS, suggestedLoan } from '../src/systems/loan';
import { bookCash } from '../src/systems/workshopStats';

const stuck = (over: Partial<GameState> = {}): GameState =>
  ({ ...createState(), total: 500, goal: 2, zl: 0, fil: 0, inv: 0, brkT: 3600, mevT: BAL.marketEventEvery[1], ordT: 1e9, msgT: -1e9, ...over });

describe('workshop loan', () => {
  it('detects a stuck player and only then offers a loan', () => {
    expect(isStuck(stuck())).toBe(true);
    expect(isStuck(stuck({ zl: 1000 }))).toBe(false);
    expect(isStuck(stuck({ fil: 1000 }))).toBe(false);
    expect(isStuck(stuck({ inv: 5 }))).toBe(false);
    expect(isStuck(stuck({ total: 0 }))).toBe(false);
    expect(createGame({ state: stuck({ zl: 1000 }) }).act(`loan:100`)).toBe(false);
  });

  it('lends money with a fee, one loan at a time, never above the maximum', () => {
    const g = createGame({ state: stuck() });
    expect(g.act(`loan:${BAL.loanMax + 1}`)).toBe(false);
    expect(suggestedLoan(g.s)).toBeLessThanOrEqual(BAL.loanMax);
    expect(g.act('loan:200')).toBe(true);
    expect(g.s.zl).toBe(200);
    expect(g.s.loan).toBe(Math.ceil(200 * (1 + BAL.loanFee)));
    expect(canTakeLoan(g.s)).toBe(false);
    expect(g.act('loan:100')).toBe(false);
  });

  it('offers the loan on a live tick and funds a spool without taking inadequate credit', () => {
    const g = createGame({ state: stuck({ fil: 1 }) });
    g.tick(1);
    expect(g.s.fil).toBe(0);
    expect(g.s.zl).toBe(0);
    expect(canTakeLoan(g.s)).toBe(true);
    expect(g.act('recover-filament')).toBe(false);
    expect(g.act('loan:1')).toBe(false);
    expect(g.act(`loan:${suggestedLoan(g.s)}`)).toBe(true);
    expect(g.act('spool')).toBe(true);
    const before = g.s.total;
    for (let second = 0; second < 10; second++) g.tick(1);
    expect(g.s.total).toBeGreaterThan(before);
  });

  it('finances the cheapest available spool from a legacy negative balance', () => {
    const legacy = stuck({ zl: -100, materialId: 'petg', materialStock: { pla: 0 } });
    const g = createGame({ state: migrate(JSON.parse(serialize(legacy))), rng: seededRng(1) });
    g.tick(1);
    const amount = suggestedLoan(g.s);
    expect(amount).toBe(Math.ceil((cheapestSpool(g.s) + 100) / 10) * 10);
    expect(g.act(`loan:${amount}`)).toBe(true);
    expect(g.act('spool:pla')).toBe(true);
    expect(g.act('material:pla')).toBe(true);
    expect(g.s.fil).toBe(g.s.spoolG);
  });

  it.each([
    { reason: 'an advance would cover the shortfall', balance: (price: number) => price - 1 },
    { reason: 'the shortfall equals the loan cap', balance: (price: number) => price - BAL.loanMax },
    { reason: 'cash already covers the spool', balance: (price: number) => price },
  ])('refuses free filament with an open loan when $reason', ({ balance }) => {
    const g = createGame({ state: stuck({ loan: 100, loanTaken: 100 }) });
    g.s.zl = balance(cheapestSpool(g.s));
    expect(canTakeLoan(g.s)).toBe(false);
    expect(canRecoverFilament(g.s)).toBe(false);
    expect(g.act('recover-filament')).toBe(false);
    expect(g.s.fil).toBe(0);
  });

  it.each([
    { reason: 'shortfall above the loan cap', zl: -BAL.loanMax, loan: 0 },
    { reason: 'outstanding loan and shortfall above the cap', zl: -BAL.loanMax, loan: 10 },
  ])('restores sales and ordinary purchasing without ads with $reason', ({ zl, loan }) => {
    const legacy = stuck({ zl, loan, loanTaken: loan, auto: 10 });
    const g = createGame({ state: migrate(JSON.parse(serialize(legacy))), rng: seededRng(1) });
    g.tick(1);
    expect(canTakeLoan(g.s)).toBe(false);
    expect(g.act(`loan:${BAL.loanMax}`)).toBe(false);
    expect(canRecoverFilament(g.s)).toBe(true);
    expect(g.act('recover-filament')).toBe(true);
    expect(g.s.fil).toBe(RECOVERY_FILAMENT_GRAMS);
    expect(g.s.zl).toBe(zl);
    expect(g.s.loan).toBe(loan);
    expect(g.act('recover-filament')).toBe(false);

    for (let second = 0; second < 3600 && g.s.zl < cheapestSpool(g.s); second++) {
      if (canRecoverFilament(g.s)) expect(g.act('recover-filament')).toBe(true);
      if (canTakeLoan(g.s)) expect(g.act(`loan:${suggestedLoan(g.s)}`)).toBe(true);
      g.tick(1);
    }

    expect(g.s.sold).toBeGreaterThan(0);
    expect(g.act('spool')).toBe(true);
  });

  it('credits the cheapest unlocked material when the selected material is locked', () => {
    const g = createGame({ state: stuck({ materialId: 'tpu', materialStock: { pla: 5 }, zl: -BAL.loanMax }) });
    expect(g.act('recover-filament')).toBe(true);
    expect(g.s.fil).toBe(0);
    expect(g.s.materialStock).toEqual({ pla: 5 + RECOVERY_FILAMENT_GRAMS });
    expect(g.act('recover-filament')).toBe(false);
    expect(g.act('material:pla')).toBe(true);
    expect(g.s.fil).toBe(5 + RECOVERY_FILAMENT_GRAMS);
  });

  it('books no supplier-credit cash when production runs out of filament', () => {
    const g = createGame({ state: stuck({ auto: 1, done: ['autobuy'], amOn: { autobuy: true } }), rng: seededRng(1) });
    g.tick(1);
    expect(isStuck(g.s)).toBe(true);
    expect(g.s.fil).toBe(0);
    expect(g.s.zl).toBe(0);
    expect(g.s.finance.reduce((sum, period) => sum + period.cash.filament, 0)).toBe(0);
    expect(g.s.log.some(entry => entry.k === 'credit')).toBe(false);
  });

  it('takes its share of every payment and never makes funds negative', () => {
    const s = stuck({ loan: 100, loanTaken: 100 });
    bookCash(s, 'sales', 100, { modelId: 'fig', pieces: 1 });
    expect(s.zl).toBeCloseTo(100 - 100 * BAL.loanRepayShare);
    expect(s.loan).toBeCloseTo(100 - 100 * BAL.loanRepayShare);
    bookCash(s, 'orders', 40);
    bookCash(s, 'bonus', 40);
    expect(s.loan).toBeCloseTo(100 - 180 * BAL.loanRepayShare);
    expect(s.zl).toBeGreaterThanOrEqual(0);
    expect(s.runEarned).toBe(180);
  });

  it('pays the loan off, logs it once and returns the full income', () => {
    const g = createGame({ state: stuck({ loan: 10, loanTaken: 10 }) });
    bookCash(g.s, 'sales', 100);
    g.tick(1);
    g.tick(1);
    expect(g.s.loan).toBe(0);
    expect(g.s.loanTaken).toBe(0);
    expect(g.s.log.filter(l => l.k === 'loanPaid')).toHaveLength(1);
    const before = g.s.zl;
    bookCash(g.s, 'sales', 100);
    expect(g.s.zl).toBe(before + 100);
  });

  it('repays early in one click, as far as the balance allows', () => {
    const g = createGame({ state: stuck({ zl: 30, loan: 100, loanTaken: 100 }) });
    expect(g.act('repay')).toBe(true);
    expect(g.s.zl).toBe(0);
    expect(g.s.loan).toBe(70);
    expect(g.act('repay')).toBe(false);
    g.s.zl = 500;
    expect(g.act('repay')).toBe(true);
    expect(g.s.loan).toBe(0);
    expect(g.s.zl).toBe(430);
  });

  it('takes its share of offline earnings too', () => {
    const g = createGame({ state: stuck({ auto: 20, goal: 4, zl: 0, fil: 1e6, inv: 100, loan: 5000, loanTaken: 5000 }) });
    g.catchUp(600);
    expect(g.s.loan).toBeLessThan(5000);
    expect(g.s.zl).toBeGreaterThanOrEqual(0);
  });

  it('survives a save/load round trip and rejects a broken loan', () => {
    const s = { ...createState(), loan: 55, loanTaken: 110 };
    const back = migrate(JSON.parse(serialize(s)));
    expect(back.loan).toBe(55);
    expect(back.loanTaken).toBe(110);
    expect(() => migrate(JSON.parse(serialize({ ...s, loan: 200, loanTaken: 110 })))).toThrow();
    const old = JSON.parse(serialize(createState()));
    delete old.loan; delete old.loanTaken;
    expect(migrate(old).loan).toBe(0);
  });
});
