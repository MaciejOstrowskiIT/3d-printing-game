// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { GOALS } from '../src/content/goals';
import { createGame } from '../src/core/game';
import { migrate, serialize } from '../src/core/save';
import { createState, type GameState } from '../src/core/state';
import { haulTons, nextSurveyAt, surveyCount, surveysReached, surveysUnlocked, surveysWaiting, validSurveys } from '../src/systems/beltSurvey';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';
import midSpace from './fixtures/saves/mid-space.json';

setupAppRenderTests();

const LAST_GOAL = GOALS.findIndex(g => g.t[1] === 'Process the whole belt');

/** A space-phase line working on the last goal, with `share` of the belt processed. */
const belt = (share: number, over: Partial<GameState> = {}) => {
  const s = createState();
  return { ...s, ph: 2 as const, goal: LAST_GOAL, drones: 10, fabs: 2, done: ['replik'], mat: s.mat0 * (1 - share), tab: 'w' as const, ...over };
};

describe('Belt surveys', () => {
  it('come every BAL.surveyEvery of the belt, the last one before the belt runs out', () => {
    expect(surveyCount()).toBe(Math.floor(1 / BAL.surveyEvery - 1e-9));
    expect(surveyCount() * BAL.surveyEvery).toBeLessThan(1);
    expect(surveysReached(belt(BAL.surveyEvery * 0.99))).toBe(0);
    expect(surveysReached(belt(BAL.surveyEvery))).toBe(1);
    expect(surveysReached(belt(2.5 * BAL.surveyEvery))).toBe(2);
    expect(surveysReached(belt(1))).toBe(surveyCount());
    expect(nextSurveyAt(belt(2.5 * BAL.surveyEvery))).toBeCloseTo(3 * BAL.surveyEvery);
    expect(nextSurveyAt(belt(1))).toBeNull();
    expect(surveysReached({ ...belt(0.5), ph: 1 })).toBe(0);
  });

  it('wait until picked: the lasting boost makes drones and factories better', () => {
    const g = createGame({ state: belt(2 * BAL.surveyEvery) });
    expect(surveysWaiting(g.s)).toBe(2);
    expect(g.act('survey:boost')).toBe(true);
    expect(g.s.dMul).toBeCloseTo(BAL.surveyBoost);
    expect(g.s.fMul).toBeCloseTo(BAL.surveyBoost);
    expect(g.s.svDone).toBe(1);
    expect(surveysWaiting(g.s)).toBe(1);
    expect(g.act('survey:nope')).toBe(false);
    expect(g.s.svDone).toBe(1);
  });

  it('the quick haul processes a share of the belt at once and pays it out in figurines', () => {
    const g = createGame({ state: belt(BAL.surveyEvery) });
    const mat = g.s.mat, inv = g.s.inv, tons = haulTons(g.s);
    expect(tons).toBeCloseTo(g.s.mat0 * BAL.surveyHaul);
    expect(g.act('survey:haul')).toBe(true);
    expect(g.s.mat).toBeCloseTo(mat - tons);
    expect(g.s.inv).toBeCloseTo(inv + tons * BAL.figurinesPerTon);
    expect(g.act('survey:haul')).toBe(false);
  });

  it('a haul never takes more than is left, and nothing is offered once the belt is done', () => {
    const s = belt(1 - BAL.surveyHaul / 2);
    expect(haulTons(s)).toBeCloseTo(s.mat);
    expect(surveysWaiting({ ...belt(0.5), end: true })).toBe(0);
  });

  it('the lasting boost pays more early, the haul near the end (what the goal hint says)', () => {
    const boostGain = (left: number) => left * (1 - 1 / BAL.surveyBoost); // belt-share of work saved
    expect(boostGain(0.97)).toBeGreaterThan(BAL.surveyHaul);
    expect(boostGain(0.1)).toBeLessThan(BAL.surveyHaul);
    const pct = `${Math.round(BAL.surveyEvery * 100)}%`;
    for (const text of [...GOALS[LAST_GOAL].h, ...GOALS[LAST_GOAL - 1].u!]) expect(text).toContain(pct);
  });

  it('survive save and load; old saves start with none; impossible counts are rejected', () => {
    // A real half-processed belt (an older save without the field), so the rest of the save is valid.
    const old = midSpace as unknown as Record<string, unknown>;
    expect(Object.hasOwn(old, 'svDone')).toBe(false);
    const g = createGame({ state: migrate(structuredClone(old)) });
    expect(g.s.svDone).toBe(0);
    expect(surveysWaiting(g.s)).toBe(Math.floor((1 - g.s.mat / g.s.mat0) / BAL.surveyEvery));
    g.act('survey:boost');
    expect(migrate(JSON.parse(serialize(g.s))).svDone).toBe(1);
    expect(() => migrate({ ...JSON.parse(serialize(g.s)), svDone: surveyCount() })).toThrow();
    for (const svDone of [-1, 1.5, NaN]) expect(validSurveys({ ...belt(0.5), svDone }), String(svDone)).toBe(false);
    expect(validSurveys({ ...belt(BAL.surveyEvery), svDone: 2 })).toBe(false);
    expect(validSurveys({ ...createState(), svDone: 1 })).toBe(false);
  });
});

describe('Belt survey card', () => {
  it('shows from the last goal on, with both choices enabled while a survey waits, in both languages', () => {
    const en = renderHealthyApp(belt(BAL.surveyEvery * 1.5), 'en');
    const card = en.querySelector('.belt-survey')!;
    expect(card.textContent).toContain('Belt surveys');
    expect(card.textContent).toContain('Survey ready');
    const buttons = [...card.querySelectorAll<HTMLButtonElement>('button.buy')];
    expect(buttons).toHaveLength(2);
    expect(buttons.every(b => !b.disabled)).toBe(true);
    const pl = renderHealthyApp(belt(BAL.surveyEvery * 1.5), 'pl');
    expect(pl.querySelector('.belt-survey')!.textContent).toContain('Badania pasa');
  });

  it('keeps both rows, disabled, between surveys and tells where the next one comes', () => {
    const c = renderHealthyApp(belt(BAL.surveyEvery * 1.5, { svDone: 1 }), 'en');
    const card = c.querySelector('.belt-survey')!;
    expect(card.textContent).toContain(`Next survey at ${Math.round(200 * BAL.surveyEvery)}% of the belt`);
    const buttons = [...card.querySelectorAll<HTMLButtonElement>('button.buy')];
    expect(buttons).toHaveLength(2);
    expect(buttons.every(b => b.disabled)).toBe(true);
  });

  it('is hidden before the last goal', () => {
    expect(surveysUnlocked(belt(0.005, { goal: LAST_GOAL - 1 }))).toBe(false);
    const c = renderHealthyApp(belt(0.005, { goal: LAST_GOAL - 1 }), 'en');
    expect(c.querySelector('.belt-survey')).toBeNull();
  });
});
