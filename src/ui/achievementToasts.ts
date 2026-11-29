/** Achievement toasts (shown by `Toasts` in components/Achievements.tsx, fed from ui/store.ts). Achievements that arrive
 *  within ACH_GROUP_MS of the newest toast join it, so a burst (a big purchase, an offline catch-up) shows one grouped
 *  toast ("Achievements unlocked: 3") instead of a stack that covers half a phone screen. Plain functions of the list
 *  and the time, so they can be tested without timers. */

export interface AchToast {
  key: number;
  /** Achievement ids, in the order they arrived. */
  ids: string[];
  /** When the toast was shown (ms); later achievements join it only within ACH_GROUP_MS of this. */
  at: number;
  /** When the last achievement joined (ms); the toast stays ACH_TOAST_MS after that. */
  last: number;
}

/** How soon after a toast appears another achievement still joins it. */
export const ACH_GROUP_MS = 1500;
/** How long a toast stays after its last achievement. */
export const ACH_TOAST_MS = 4200;
/** At most this many toasts on screen; older ones go first. */
export const ACH_TOAST_MAX = 3;

/** The list after achievement `id` arrives at `now`; `key` gives a fresh key when a new toast is needed. */
export function addAchievementToast(list: readonly AchToast[], id: string, now: number, key: () => number): AchToast[] {
  const newest = list[list.length - 1];
  if (newest && now - newest.at <= ACH_GROUP_MS) {
    return [...list.slice(0, -1), { ...newest, ids: newest.ids.includes(id) ? newest.ids : [...newest.ids, id], last: now }];
  }
  return [...list, { key: key(), ids: [id], at: now, last: now }].slice(-ACH_TOAST_MAX);
}

/** The list without the toasts whose time is up at `now`. */
export const expireAchievementToasts = (list: readonly AchToast[], now: number): AchToast[] =>
  list.filter(x => now - x.last < ACH_TOAST_MS);
