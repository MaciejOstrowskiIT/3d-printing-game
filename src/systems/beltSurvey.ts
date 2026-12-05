import { BAL } from '../content/balance';
import { GOALS } from '../content/goals';
import { log, type Ctx } from '../core/ctx';
import type { GameState } from '../core/state';
import { make } from './production';

/** Belt surveys (Space workshop card): the choices of the last goal. By then the Space branch is done and
 *  Self-replication builds drones and factories at prices that grow faster than they pay back, so the belt would
 *  just run down. Instead, every BAL.surveyEvery of the belt processed (mined), the drones bring back a survey and
 *  the player picks one of two rewards:
 *  - `boost`: drones and factories BAL.surveyBoost× better for the rest of the belt (worth more early on);
 *  - `haul`: a pre-fractured asteroid, BAL.surveyHaul of the belt processed at once (worth more near the end).
 *  A survey waits until it is picked; several can wait. The count of picked surveys is `svDone`. */

export type SurveyPick = 'boost' | 'haul';

/** Index of the goal whose surveys these are ("Process the whole belt"): the card shows from then on. */
const SURVEY_GOAL = GOALS.findIndex(g => g.t[1] === 'Process the whole belt');

/** Surveys in a whole belt: one every BAL.surveyEvery, the last one before the belt runs out. */
export const surveyCount = () => Math.floor(1 / BAL.surveyEvery - 1e-9);

export const surveysUnlocked = (s: GameState) => s.ph === 2 && s.goal >= SURVEY_GOAL;

/** Share of the belt processed (mined, whether or not the factories have used it yet). */
const processed = (s: GameState) => (s.mat0 > 0 ? 1 - s.mat / s.mat0 : 0);

/** Surveys the belt has given so far, picked or not. */
export const surveysReached = (s: GameState) =>
  s.ph === 2 ? Math.min(surveyCount(), Math.floor(processed(s) / BAL.surveyEvery + 1e-9)) : 0;

/** Surveys waiting for a pick (none once the belt is done). */
export const surveysWaiting = (s: GameState) => (s.end ? 0 : Math.max(0, surveysReached(s) - s.svDone));

/** Share of the belt at which the next survey comes, or null after the last one. */
export const nextSurveyAt = (s: GameState) => (surveysReached(s) >= surveyCount() ? null : (surveysReached(s) + 1) * BAL.surveyEvery);

/** Matter (t) a haul would process now. */
export const haulTons = (s: GameState) => Math.min(s.mat, s.mat0 * BAL.surveyHaul);

export function pickSurvey(s: GameState, ctx: Ctx, pick: string): boolean {
  if (surveysWaiting(s) <= 0 || (pick !== 'boost' && pick !== 'haul')) return false;
  if (pick === 'boost') {
    s.svBoost = (s.svBoost ?? 0) + 1;
    s.dMul *= BAL.surveyBoost;
    s.fMul *= BAL.surveyBoost;
  } else {
    const tons = haulTons(s);
    s.mat -= tons;
    make(s, ctx, tons * BAL.figurinesPerTon);
  }
  s.svDone++;
  log(s, ctx, pick === 'boost' ? 'surveyBoost' : 'surveyHaul', s.svDone);
  return true;
}

/** Save validation: a whole number of picks, no more than the belt has given. */
export const validSurveys = (s: GameState) => Number.isSafeInteger(s.svDone) && s.svDone >= 0 && s.svDone <= surveysReached(s);
