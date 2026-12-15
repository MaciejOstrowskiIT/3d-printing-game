import { BAL } from '../../content/balance';
import { dayToDate, type CalendarEvent } from '../../content/calendar';
import { MARKET_EVENT, type MarketEvent } from '../../content/events';
import { MODELS } from '../../content/models';
import type { StoryMessage } from '../../content/story';
import { log, pick, type Ctx } from '../../core/ctx';
import { gpu } from '../../core/formulas';
import type { GameState } from '../../core/state';
import { nextSurveyAt } from '../../systems/beltSurvey';
import { breakdownsSystem } from '../../systems/breakdowns';
import { newDay } from '../../systems/dailyOrder';
import { filamentSystem } from '../../systems/filament';
import { fleetFilamentPerSecond } from '../../systems/fleet';
import { piecesInStock, takePieces } from '../../systems/inventory';
import { cheapestSpool } from '../../systems/loan';
import { offerCost } from '../../systems/marketEvents';
import { declineOrder, ordersSystem } from '../../systems/orders';
import { productionSystem } from '../../systems/production';
import { dismissMessage } from '../../systems/story';
import { rollWeeklyChallenges, weekOf, weeklyChallengesSystem } from '../../systems/weeklyChallenges';

const DAY_MS = 86_400_000;
// State-derived notifications still use their usual UI path.
const context = (rng = Math.random): Ctx => ({ rng, offline: false, emit() {} });

export function triggerMarket(s: GameState, event: MarketEvent) {
  const ctx = context();
  // The random system's spawner is private. Use the same offer and effect fields for an explicit pick.
  s.mfx = s.mfx.filter(effect => effect.id !== event.id);
  if (event.seconds > 0 && (!event.offer || event.counter)) {
    s.mfx.push({ id: event.id, t: event.seconds });
  }
  s.mev = event.offer ? { id: event.id, offer: BAL.marketEventOffer, cost: offerCost(s, event) } : null;
  s.mevT = pick(ctx, BAL.marketEventEvery);
  log(s, ctx, 'mev', '^' + event.id);
}

export function clearMarketEffects(s: GameState) {
  s.mfx = [];
  if (s.mev && MARKET_EVENT[s.mev.id]?.counter) s.mev = null;
}

export function triggerStory(s: GameState, message: StoryMessage) {
  if (!s.story.includes(message.id)) s.story = [...s.story, message.id];
  s.msg = message.id;
  s.msgT = 0;
  log(s, context(), 'msgNew', '=' + message.id);
}

export function resetStory(s: GameState) {
  dismissMessage(s);
  s.story = [];
  s.msgT = 0;
}

export function triggerOrder(s: GameState, rng?: Ctx['rng']) {
  const ctx = context(rng);
  if (s.ord) declineOrder(s, ctx);
  s.ordT = 0;
  ordersSystem(s, 0, ctx);
}

export function triggerDailyOrder(s: GameState, realDay: number, rng?: Ctx['rng']) {
  const day = s.today || realDay;
  // A same-day replacement should carry forward the streak, like a completed order from yesterday.
  const previous = s.dord;
  if (previous?.day === day) {
    s.dord = { ...previous, day: day - 1, done: true };
  }
  s.dday = 0;
  newDay(s, context(rng), day);
}

export function setDailyStreak(s: GameState, streak: number) {
  if (!Number.isSafeInteger(streak) || streak < 0) return;
  s.dstreak = streak;
  s.dbest = Math.max(s.dbest, streak);
  if (s.dord && streak !== Number(s.dord.done)) delete s.dord.rescueStreak;
}

export function rerollWeekly(s: GameState, realDay: number, rng?: Ctx['rng']) {
  const ctx = context(rng);
  if (!s.today) {
    newDay(s, ctx, realDay);
    return;
  }
  s.wweek = weekOf(s.today) - 1;
  rollWeeklyChallenges(s, ctx, s.today);
}

export function completeWeekly(s: GameState, id: string) {
  const challenge = s.wchal.find(c => c.id === id && !c.claimed);
  if (!challenge) return;
  challenge.progress = challenge.target;
  weeklyChallengesSystem(s, 0, context());
}

export function parseCalendarDay(date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const day = Date.parse(date) / DAY_MS;
  return Number.isInteger(day) && day > 0 && formatCalendarDay(day) === date ? day : null;
}

export const formatCalendarDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

export function nextCalendarDay(event: CalendarEvent, from: number): number {
  for (let day = from; day < from + 366; day++) {
    if (event.active(dayToDate(day))) return day;
  }
  return from;
}

export function overrideToday(s: GameState, day: number) {
  if (day < s.today) {
    // Let newDay announce seasonal events even when the test date moves backwards.
    s.today = 0;
    if (s.dday > day) {
      s.dday = 0;
      s.dord = null;
    }
    if (s.wweek > weekOf(day)) {
      s.wweek = 0;
      s.wchal = [];
      s.wbonus = false;
      s.wsnap = null;
    }
  }
  newDay(s, context(), day);
}

export function triggerBreakdown(s: GameState) {
  if (s.brk > 0) return;
  // The first cause is available even with bed calibration and a dryer installed.
  s.brkT = 0;
  breakdownsSystem(s, 0, context(() => 0));
}

export function emptyFilament(s: GameState) {
  s.amOn.autobuy = false;
  s.autoMat = false;
  s.fil = 0;
  s.lowFil = false;
  const ctx = context();
  productionSystem(s, 0, ctx);
  filamentSystem(s, 0, ctx);
}

const warningGrams = (s: GameState) => fleetFilamentPerSecond(s) * BAL.filamentWarnSeconds;

export const canTriggerLowFilament = (s: GameState) => gpu(s) < warningGrams(s);

export function triggerLowFilament(s: GameState) {
  s.amOn.autobuy = false;
  s.fil = Math.max(gpu(s), warningGrams(s) / 2);
  s.warn = false;
  s.lowFil = false;
  s.matHint = false;
  filamentSystem(s, 0, context());
}

export function triggerLoan(s: GameState) {
  const price = cheapestSpool(s);
  s.zl = Math.max(price - BAL.loanMax / 2, Math.min(s.zl, price * 0.99), 0);
  for (const id of Object.keys(s.materialStock)) s.materialStock[id] = 0;
  for (const { id } of MODELS) {
    const count = piecesInStock(s, id);
    if (count > 0) takePieces(s, id, count);
  }
  s.curing = [];
  emptyFilament(s);
}

export function triggerBeltSurvey(s: GameState) {
  const next = nextSurveyAt(s);
  if (next === null) return;
  const remaining = s.mat0 * (1 - next);
  s.ft += s.mat - remaining;
  s.mat = remaining;
}
