import type { WeeklyChallengeState, WeeklySnapshot } from '../../systems/weeklyChallenges';
import { validWeeklyState, weeklyChallengesSystem } from '../../systems/weeklyChallenges';

/** Weekly challenges (systems/weeklyChallenges.ts): current week index, 3 active challenges, all-3 bonus claimed, and
 *  the delta snapshot. */
declare module '../slices' {
  interface SliceState { wweek: number; wchal: WeeklyChallengeState[]; wbonus: boolean; wsnap: WeeklySnapshot | null }
}

export const defaults = () => ({ wweek: 0, wchal: [] as WeeklyChallengeState[], wbonus: false, wsnap: null as WeeklySnapshot | null });
export const validate = validWeeklyState;
export const system = weeklyChallengesSystem;
