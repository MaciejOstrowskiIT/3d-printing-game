import { BAL, SPEED } from '../content/balance';
import { PRINTER_TYPES } from '../content/printerTypes';
import { WEEKLY_CHALLENGE, WEEKLY_CHALLENGES } from '../content/weekly';
import { log, sfx, type Ctx } from '../core/ctx';
import { boostMul, demand, marketMul, rate1, rateBase } from '../core/formulas';
import type { GameState } from '../core/state';
import { printing } from './fleet';
import { stockPrice } from './inventory';
import { bookCash } from './workshopStats';

/** Weekly challenges built on the daily order's verified clock (`day:<n>`).
 *  Three challenges roll over each real week; progress tracks deltas in `tick()` (including offline catch-up)
 *  and each reward (plus the all-3 bonus) is paid once. */

/** One active weekly challenge. */
export interface WeeklyChallengeState { id: string; target: number; progress: number; reward: number; claimed: boolean }
export interface WeeklySnapshot { total: number; sold: number; earned: number; ordDone: number; manual: number }

export const WEEKLY_COUNT = 3;
export const WEEKLY_BONUS_MUL = 0.5;

export const weekOf = (day: number) => Math.floor((day + 3) / 7);
export const weeklyUnlocked = (s: GameState) => s.ph === 1 && s.goal >= BAL.dailyFromGoal;

function takeSnapshot(s: GameState): WeeklySnapshot {
  return {
    total: s.total,
    sold: s.sold,
    earned: s.runEarned,
    ordDone: s.ordDone,
    manual: s.manualWork,
  };
}

function salesPiecesPerSecond(s: GameState): number {
  const base = { ...s, boostT: 0, brk: 0 };
  const fdmRate = rate1(base);
  let sales = 0;
  for (const type of PRINTER_TYPES) {
    for (const { m, rate } of printing(base, fdmRate, type)) {
      // Each model can only sell what its own market will buy. Remove temporary market effects.
      const baseDemand = demand(base, m, stockPrice(base, m.id)) / marketMul(base, 'demand', m.id);
      sales += Math.min(rate, baseDemand) / m.seconds;
    }
  }
  return sales;
}

function buildChallenge(s: GameState, defId: string): WeeklyChallengeState {
  const def = WEEKLY_CHALLENGE[defId];
  const rate = Math.max(SPEED, rateBase(s) / boostMul(s));
  const income = Math.max(1, Math.min(demand(s) / Math.max(0.5, marketMul(s, 'demand')), rate) * s.price);
  let target = def.minTarget;
  if (def.metric === 'total') {
    target = Math.max(def.minTarget, Math.round((rate * def.scale) / 10) * 10);
  } else if (def.metric === 'sold') {
    target = Math.max(def.minTarget, Math.round(salesPiecesPerSecond(s) * def.scale));
  } else if (def.metric === 'earned') {
    target = Math.max(def.minTarget, Math.round((income * def.scale) / 50) * 50);
  }
  const reward = Math.max(BAL.marketMinMoney * SPEED, Math.round(income * def.rewardSeconds));
  return { id: def.id, target, progress: 0, reward, claimed: false };
}

/** Called from `newDay()` when the UI reports `day:<n>`. Rolls 3 new challenges at the week boundary. */
export function rollWeeklyChallenges(s: GameState, ctx: Ctx, day: number): boolean {
  if (!Number.isInteger(day) || day < 1 || !weeklyUnlocked(s)) return false;
  const week = weekOf(day);
  if (week <= s.wweek) return false;
  s.wweek = week;
  s.wbonus = false;
  const pool = [...WEEKLY_CHALLENGES];
  const picked: WeeklyChallengeState[] = [];
  while (picked.length < WEEKLY_COUNT && pool.length) {
    const idx = Math.floor(ctx.rng() * pool.length) % pool.length;
    const [def] = pool.splice(idx, 1);
    picked.push(buildChallenge(s, def.id));
  }
  s.wchal = picked;
  s.wsnap = takeSnapshot(s);
  return true;
}

export function weeklyAllDoneBonus(s: GameState): number {
  return Math.round(s.wchal.reduce((sum, c) => sum + c.reward, 0) * WEEKLY_BONUS_MUL);
}

export function weeklyChallengesSystem(s: GameState, _dt: number, ctx: Ctx) {
  if (!weeklyUnlocked(s) || !s.wchal.length) return;
  // First tick after a prestige carried the challenges to a new line (no snapshot yet): the rewards were sized for
  // the old line's income, so cap each unclaimed one at what this line would be offered now. Never raised.
  if (!s.wsnap) {
    for (const c of s.wchal) {
      if (!c.claimed && WEEKLY_CHALLENGE[c.id]) c.reward = Math.min(c.reward, buildChallenge(s, c.id).reward);
    }
  }
  const snap = s.wsnap ?? takeSnapshot(s);
  const cur = takeSnapshot(s);
  const deltas: Record<keyof WeeklySnapshot, number> = {
    total: Math.max(0, cur.total - snap.total),
    sold: Math.max(0, cur.sold - snap.sold),
    earned: Math.max(0, cur.earned - snap.earned),
    ordDone: Math.max(0, cur.ordDone - snap.ordDone),
    manual: Math.max(0, cur.manual - snap.manual),
  };
  s.wsnap = cur;

  for (const c of s.wchal) {
    const def = WEEKLY_CHALLENGE[c.id];
    if (!def) continue;
    if (!c.claimed) {
      c.progress = Math.min(c.target, c.progress + deltas[def.metric]);
      if (c.progress >= c.target) {
        c.claimed = true;
        bookCash(s, 'orders', c.reward);
        log(s, ctx, 'wDone', '$' + c.reward);
        ctx.emit({ type: 'weekly', id: c.id, reward: c.reward });
        sfx(ctx, 'goal');
      }
    }
  }

  if (!s.wbonus && s.wchal.length === WEEKLY_COUNT && s.wchal.every(c => c.claimed)) {
    s.wbonus = true;
    const bonus = weeklyAllDoneBonus(s);
    if (bonus > 0) {
      bookCash(s, 'orders', bonus);
      log(s, ctx, 'wBonus', '$' + bonus);
      ctx.emit({ type: 'weekly', id: 'bonus', reward: bonus });
      sfx(ctx, 'goal');
    }
  }
}

export function validWeeklyState(s: GameState): boolean {
  if (!Number.isInteger(s.wweek) || s.wweek < 0) return false;
  if (typeof s.wbonus !== 'boolean') return false;
  if (!Array.isArray(s.wchal) || s.wchal.length > WEEKLY_COUNT) return false;
  const ids = new Set<string>();
  for (const c of s.wchal) {
    if (!c || typeof c !== 'object' || !WEEKLY_CHALLENGE[c.id] || ids.has(c.id)) return false;
    ids.add(c.id);
    if (!Number.isFinite(c.target) || c.target <= 0) return false;
    if (!Number.isFinite(c.progress) || c.progress < 0 || c.progress > c.target) return false;
    if (!Number.isFinite(c.reward) || c.reward < 0) return false;
    if (typeof c.claimed !== 'boolean') return false;
  }
  if (s.wsnap === null) return true;
  if (typeof s.wsnap !== 'object' || Array.isArray(s.wsnap)) return false;
  return [s.wsnap.total, s.wsnap.sold, s.wsnap.earned, s.wsnap.ordDone, s.wsnap.manual]
    .every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0);
}
