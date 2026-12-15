import { expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { CALENDAR, calendarOn } from '../src/content/calendar';
import { MARKET_EVENTS } from '../src/content/events';
import { GOALS } from '../src/content/goals';
import { STORY } from '../src/content/story';
import { migrate, serialize } from '../src/core/save';
import { createState, type GameState } from '../src/core/state';
import { surveysReached, surveysWaiting } from '../src/systems/beltSurvey';
import { filamentWarning } from '../src/systems/filament';
import { piecesInStock, putPieces } from '../src/systems/inventory';
import { canTakeLoan } from '../src/systems/loan';
import { canAfford, marketCounterEffect } from '../src/systems/marketEvents';
import { weeklyAllDoneBonus, weekOf } from '../src/systems/weeklyChallenges';
import {
  clearMarketEffects, completeWeekly, emptyFilament, formatCalendarDay, nextCalendarDay,
  overrideToday, parseCalendarDay, rerollWeekly, resetStory, setDailyStreak, triggerBeltSurvey,
  triggerBreakdown, triggerDailyOrder, triggerLoan, triggerLowFilament, triggerMarket, triggerOrder, triggerStory,
} from '../src/ui/debug/triggers';

const TODAY = 20_800;
const workshop = () => ({ ...createState(), goal: BAL.dailyFromGoal, auto: 3, total: 10, today: TODAY });
const roundTrip = (s: GameState) => migrate(JSON.parse(serialize(s)));

it.each(MARKET_EVENTS)('triggers the $id market event', event => {
  const s = workshop();
  triggerMarket(s, event);
  s.zl = s.mev?.cost ?? 0;
  const saved = roundTrip(s);
  if (event.offer) {
    expect(saved.mev).toMatchObject({ id: event.id, offer: BAL.marketEventOffer });
    expect(canAfford(saved)).toBe(true);
  } else {
    expect(saved.mev).toBeNull();
  }
  expect(saved.mfx).toEqual(!event.offer || event.counter ? [{ id: event.id, t: event.seconds }] : []);
  if (event.counter) expect(marketCounterEffect(saved)?.id).toBe(event.id);
  expect(saved.log[0]).toEqual({ k: 'mev', a: ['^' + event.id] });
});

it('clears running market effects and their counter offer', () => {
  const s = workshop();
  triggerMarket(s, MARKET_EVENTS.find(event => event.counter)!);
  clearMarketEffects(s);
  expect(roundTrip(s)).toMatchObject({ mfx: [], mev: null });
});

it('shows a selected story immediately, including when it was already seen', () => {
  const s = createState();
  const message = STORY.find(entry => !entry.when(s))!;
  triggerStory(s, message);
  triggerStory(s, message);
  expect(roundTrip(s)).toMatchObject({ msg: message.id, story: [message.id] });
});

it('marks all story messages unseen', () => {
  const s = createState();
  triggerStory(s, STORY[0]);
  resetStory(s);
  expect(roundTrip(s)).toMatchObject({ story: [], msg: null });
});

it('replaces a special order and releases reserved stock', () => {
  const s = workshop();
  triggerOrder(s, () => 0);
  Object.assign(s.ord!, { got: 1, acc: true });
  triggerOrder(s, () => 0.5);
  const saved = roundTrip(s);
  expect(saved.ord).toMatchObject({ acc: false, offer: BAL.orderOffer, got: 0 });
  expect(saved.inv).toBe(1);
});

it('regenerates a daily order on the same day and retains the streak', () => {
  const s = workshop();
  triggerDailyOrder(s, TODAY, () => 0);
  s.dord!.done = true;
  setDailyStreak(s, 4);
  triggerDailyOrder(s, TODAY, () => 0.5);
  const saved = roundTrip(s);
  expect(saved).toMatchObject({ today: TODAY, dday: TODAY, dstreak: 4, dord: { day: TODAY, done: false } });
  expect(saved.dord?.c).not.toBe(0);
});

it('sets the daily streak, keeps the best, and clears an incompatible rescue', () => {
  const s = workshop();
  triggerDailyOrder(s, TODAY);
  s.dord!.rescueStreak = s.dbest = 3;
  setDailyStreak(s, 5);
  expect(roundTrip(s)).toMatchObject({ dstreak: 5, dbest: 5 });
  expect(s.dord?.rescueStreak).toBeUndefined();
  setDailyStreak(s, 2);
  expect(roundTrip(s)).toMatchObject({ dstreak: 2, dbest: 5 });
});

it('rerolls challenges within the same week', () => {
  const s = workshop();
  rerollWeekly(s, TODAY, () => 0);
  const first = s.wchal.map(c => c.id);
  rerollWeekly(s, TODAY, () => 0.99);
  const saved = roundTrip(s);
  expect(saved.wweek).toBe(weekOf(TODAY));
  expect(saved.wchal).toHaveLength(3);
  expect(saved.wchal.map(c => c.id)).not.toEqual(first);
  expect(saved.wchal.every(c => c.progress === 0)).toBe(true);
});

it('completes one challenge at a time and pays the last completion bonus once', () => {
  const s = workshop();
  rerollWeekly(s, TODAY);
  const [first, second, third] = s.wchal;
  const cash = s.zl;
  completeWeekly(s, first.id);
  expect(roundTrip(s).wchal.map(c => c.claimed)).toEqual([true, false, false]);
  completeWeekly(s, second.id);
  completeWeekly(s, third.id);
  completeWeekly(s, third.id);
  const saved = roundTrip(s);
  expect(saved.wbonus).toBe(true);
  expect(saved.zl).toBe(cash + first.reward + second.reward + third.reward + weeklyAllDoneBonus(s));
});

it('overrides today backwards, shows the seasonal event, and replaces future orders', () => {
  const s = workshop();
  triggerDailyOrder(s, TODAY);
  const day = parseCalendarDay('2026-10-25')!;
  expect(day).toBeLessThan(s.today);
  overrideToday(s, day);
  const saved = roundTrip(s);
  expect(saved).toMatchObject({ today: day, dday: day, dord: { day }, wweek: weekOf(day) });
  expect(saved.log).toContainEqual({ k: 'calOn', a: ['+halloween'] });
  expect(calendarOn(saved.today).map(event => event.id)).toContain('halloween');
});

it('finds an upcoming date for every calendar event and rejects invalid input', () => {
  for (const event of CALENDAR) {
    const day = nextCalendarDay(event, TODAY);
    expect(day).toBeGreaterThanOrEqual(TODAY);
    expect(calendarOn(day)).toContain(event);
    expect(parseCalendarDay(formatCalendarDay(day))).toBe(day);
  }
  expect(parseCalendarDay('2026-02-29')).toBeNull();
  expect(parseCalendarDay('')).toBeNull();
});

it('starts a breakdown through the breakdown system', () => {
  const s = workshop();
  s.bedCalibrated = true;
  s.dryerInstalled = true;
  triggerBreakdown(s);
  const saved = roundTrip(s);
  expect(saved).toMatchObject({ fails: 1, brkC: 0 });
  expect(saved.brk).toBeGreaterThan(0);
  expect(saved.fixT).toBeGreaterThan(0);
});

it('empties the spool and logs the usual run-out', () => {
  const s = workshop();
  s.autoMat = s.amOn.autobuy = true;
  emptyFilament(s);
  const saved = roundTrip(s);
  expect(filamentWarning(saved)).toBe('out');
  expect(saved).toMatchObject({ fil: 0, warn: true, autoMat: false, amOn: { autobuy: false } });
  expect(saved.log[0]?.k).toBe('noFil');
});

it('sets a low spool runway and raises the usual low-filament warning', () => {
  const s = workshop();
  s.amOn.autobuy = true;
  triggerLowFilament(s);
  const saved = roundTrip(s);
  expect(saved.lowFil).toBe(true);
  expect(saved.log[0]?.k).toBe('lowFil');
  expect(filamentWarning(saved)).toBe('low');
});

it('makes a loan available without taking it', () => {
  const s = workshop();
  s.mdls.push('keychain');
  putPieces(s, 'keychain', 3, 0, 10);
  putPieces(s, 'fig', 5, 0);
  s.zl = 50_000;
  triggerLoan(s);
  const saved = roundTrip(s);
  expect(piecesInStock(saved, 'keychain')).toBe(0);
  expect(canTakeLoan(saved)).toBe(true);
  expect(saved.loan).toBe(0);
});

it('moves belt matter to the next survey threshold without picking a reward', () => {
  const s = { ...createState(), ph: 2, goal: GOALS.length - 1 } as GameState;
  const remaining = s.mat;
  triggerBeltSurvey(s);
  const saved = roundTrip(s);
  expect(surveysReached(saved)).toBe(1);
  expect(surveysWaiting(saved)).toBe(1);
  expect(saved.svDone).toBe(0);
  expect(saved.mat + saved.ft).toBe(remaining);
});
