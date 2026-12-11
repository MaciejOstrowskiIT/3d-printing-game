import { bookCash } from './workshopStats';
import { takeStockWork } from './inventory';
import { BAL, SPEED } from '../content/balance';
import { CLIENTS } from '../content/clients';
import { log, sfx, type Ctx } from '../core/ctx';
import { boostMul, rateBase } from '../core/formulas';
import { calendarOn } from '../content/calendar';
import type { GameState } from '../core/state';
import { mod } from '../core/mods';
import { rollWeeklyChallenges } from './weeklyChallenges';

/** Order of the day: one special order per calendar day, delivered from stock any time that day.
 *  Days in a row build a streak that raises the pay. The core never reads the clock: the UI reports the local
 *  day number with the `day:<n>` action; a day earlier than the last one seen is ignored (no date-rewind farming). */

export interface DailyOrder {
  day: number;
  n: number;
  pay: number;
  c: number;
  done: boolean;
  /** Previous streak available to restore on the day after one missed order. */
  rescueStreak?: number;
}

export const dailyUnlocked = (s: GameState) => s.ph === 1 && s.goal >= BAL.dailyFromGoal;
export const streakMul = (streak: number) => 1 + BAL.dailyStreakStep * Math.min(Math.max(streak - 1, 0), BAL.dailyStreakMax - 1);

/** Called when the UI reports today's day number (on start and every minute). Creates today's order once. */
export function newDay(s: GameState, ctx: Ctx, day: number): boolean {
  if (!Number.isInteger(day) || day < 1) return false;
  if (day > s.today) {
    // Calendar events (content/calendar.ts) follow s.today; announce the ones that were not running on the last day seen.
    const before = new Set(calendarOn(s.today).map(e => e.id));
    for (const e of calendarOn(day)) if (!before.has(e.id) && s.ph === 1) log(s, ctx, 'calOn', '+' + e.id);
    s.today = day;
  }
  rollWeeklyChallenges(s, ctx, day);
  if (day <= s.dday || !dailyUnlocked(s)) return false;
  let rescueStreak = 0;
  const previous = s.dord;
  if (!(previous?.done && previous.day === day - 1)) {
    // An unshipped order is already one missed day. A shipped order can be two dates back.
    if (previous && day - previous.day === (previous.done ? 2 : 1)) rescueStreak = s.dstreak;
    s.dstreak = 0;
  }
  s.dday = day;
  const rate = Math.max(SPEED, rateBase(s) / boostMul(s));
  const unit = Math.max(1, Math.round(10 * SPEED));
  const n = Math.max(BAL.dailyMinSize / 10 * unit, Math.round((rate * BAL.dailySeconds) / unit) * unit);
  const c = Math.floor(ctx.rng() * CLIENTS.length);
  const streak = s.dstreak + 1;
  s.dord = { day, n, c, done: false, pay: Math.round(n * s.price * BAL.dailyPayMultiplier * streakMul(streak) * mod(s, 'dailyPay') * 100) / 100 };
  if (rescueStreak > 0) s.dord.rescueStreak = rescueStreak;
  log(s, ctx, 'dNew', '#' + c);
  ctx.emit({ type: 'daily', result: 'offered', streak });
  sfx(ctx, 'alert');
  return true;
}

export function deliverDaily(s: GameState, ctx: Ctx): boolean {
  const o = s.dord;
  if (!o || o.done || o.day !== s.dday || !dailyUnlocked(s) || s.inv < o.n) return false;
  takeStockWork(s, o.n);
  bookCash(s, 'orders', o.pay);
  o.done = true;
  s.dstreak += 1;
  s.dbest = Math.max(s.dbest, s.dstreak);
  log(s, ctx, 'dDone', '$' + o.pay, s.dstreak);
  ctx.emit({ type: 'daily', result: 'delivered', streak: s.dstreak });
  sfx(ctx, 'goal', 'daily');
  return true;
}

export const dailyRescueReady = (s: GameState) =>
  dailyUnlocked(s) && s.dord?.day === s.today && (s.dord.rescueStreak ?? 0) > 0;

export function rescueDailyStreak(s: GameState): boolean {
  const order = s.dord;
  if (!order?.rescueStreak || !dailyRescueReady(s)) return false;
  s.dstreak += order.rescueStreak;
  delete order.rescueStreak;
  s.dbest = Math.max(s.dbest, s.dstreak);
  // Keep the original order quote as the base and apply the restored streak bonus.
  const base = order.pay;
  const streak = s.dstreak + (order.done ? 0 : 1);
  order.pay = Math.round(base * streakMul(streak) * 100) / 100;
  if (order.done) bookCash(s, 'orders', order.pay - base);
  return true;
}

export function validDailyState(s: GameState): boolean {
  const int = (v: unknown, min: number) => Number.isInteger(v) && (v as number) >= min;
  if (!int(s.today, 0) || s.dday > s.today || !int(s.dday, 0) || !int(s.dstreak, 0) || !int(s.dbest, 0) || s.dstreak > s.dbest + 1) return false;
  if (s.dord === null) return true;
  const o = s.dord;
  return !!o && int(o.day, 0) && o.day <= s.dday && int(o.n, 1) && int(o.c, 0) && o.c < CLIENTS.length &&
    typeof o.done === 'boolean' && typeof o.pay === 'number' && Number.isFinite(o.pay) && o.pay > 0 &&
    (o.rescueStreak === undefined || (Number.isSafeInteger(o.rescueStreak) && o.rescueStreak > 0 &&
      o.rescueStreak <= s.dbest && o.day === s.dday && s.dstreak === Number(o.done)));
}
