import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { createGame } from '../src/core/game';
import { migrate, serialize } from '../src/core/save';
import { createState, type GameState } from '../src/core/state';
import { canTakeLoan, isStuck, suggestedLoan } from '../src/systems/loan';
import { bookCash } from '../src/systems/workshopStats';

const stuck = (over: Partial<GameState> = {}): GameState =>
  ({ ...createState(), total: 500, goal: 2, zl: 0, fil: 0, inv: 0, brkT: 1e9, mevT: 1e9, ordT: 1e9, msgT: -1e9, ...over });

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
