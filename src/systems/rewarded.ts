import { BAL } from '../content/balance';
import type { Ctx } from '../core/ctx';
import type { GameState } from '../core/state';

/** Rewarded ads: the placement registry and the global limit shared by every placement.
 *
 *  A placement is one file in `systems/rewarded/` that default-exports a `RewardedPlacement`; this module collects them
 *  all, so adding a placement never edits a shared list. The UI shows a placement only where the platform can serve
 *  rewarded ads and calls `act('ad:<id>')` only after the platform reports a completed ad (`watchRewarded` in
 *  ui/store.ts). Every cooldown counts game time (ticks and verified offline catch-up), never the device clock.
 *
 *  Global limit: at most one ad per BAL.adMinGap seconds and BAL.adPerWindow ads per BAL.adWindow seconds, across all
 *  placements, so they cannot be chained. */

export interface RewardedPlacement {
  /** Registry key, the action `ad:<id>` and the analytics placement name. Never rename one (analytics). */
  id: string;
  /** Rows in the main production card next to Overtime (Investments in phase 1, Space in phase 2). Placements shown
   *  anywhere else leave this out and render `<RewardedButton id>` (ui/components/RewardedOffer.tsx) themselves. */
  slot?: 'workshop';
  /** Order among the rows of its slot (lower first). */
  order?: number;
  /** i18n key prefix for slot rows: `<text>Item` (title), `<text>Sub` (what it gives) and, with `active`, `<text>On`
   *  (the running effect, `{0}` = time left), in PL and EN. */
  text?: string;
  /** Own cooldown kept in `s.adCd[key]`; placements that share a key share the cooldown. The save validator accepts
   *  values up to the largest `seconds` registered for a key. */
  cooldown?: { key: string; seconds: () => number };
  /** The reward could be granted right now, not counting `cooldown` and the global limit. */
  ready(s: GameState): boolean;
  /** Seconds left on a cooldown the placement keeps in its own state (Overtime: `boostCd`), instead of `cooldown`. */
  ownCooldown?(s: GameState): number;
  /** Seconds left of a running effect (the row then shows `<text>On`, e.g. "2× active · 4:12"); 0 when nothing runs. */
  active?(s: GameState): number;
  /** `active` is a count (pieces left), shown as a number instead of m:ss. */
  count?: true;
  /** Whether the offer is shown; default: while ready or cooling down. */
  shown?(s: GameState): boolean;
  /** A refused or failed ad logs nothing (e.g. inside a dialog). Default: logs "no ad was available". */
  quietFail?: boolean;
  /** How the global limit holds this placement back (the ad always counts against it). Default: fully.
   *  `false`: not at all. Only for a reward that cannot be chained and is offered where game time stands still, like
   *  the once-per-line patent bonus on the end screen; otherwise an ad watched just before would keep it locked there.
   *  `'cap'`: only the hourly cap, not the BAL.adMinGap gap. For a reward offered at a moment the player cannot wait
   *  for, like the away report on return, which an ad watched just before leaving would otherwise grey out. */
  limit?: false | 'cap';
  /** Grants the reward. Returns false when nothing happened (then no cooldown starts and the ad does not count). */
  grant(s: GameState, ctx: Ctx): boolean;
}

// Like the slice registry, use an empty registry when QA helpers import this module in plain Node.
let modules: Record<string, { default: RewardedPlacement }> = {};
try { modules = import.meta.glob<{ default: RewardedPlacement }>('./rewarded/*.ts', { eager: true }); } catch { /* not running under Vite */ }

/** Every placement, by slot order and then id. */
export const PLACEMENTS: readonly RewardedPlacement[] = Object.values(modules).map(m => m.default)
  .sort((a, b) => (a.order ?? 100) - (b.order ?? 100) || a.id.localeCompare(b.id));
export const PLACEMENT: Readonly<Record<string, RewardedPlacement>> = Object.fromEntries(PLACEMENTS.map(p => [p.id, p]));

/** Seconds until the global limit allows another rewarded ad (0: allowed now). `gap: false` checks only the hourly
 *  cap, not the BAL.adMinGap gap since the last ad. */
export function adGateLeft(s: GameState, gap = true): number {
  const w = s.adWin;
  if (!w.length) return 0;
  const wait = gap ? Math.max(0, w[w.length - 1] - (BAL.adWindow - BAL.adMinGap)) : 0;
  const full = w.length >= BAL.adPerWindow ? w[w.length - BAL.adPerWindow] : 0;
  return Math.max(wait, full);
}

/** Seconds until the global limit allows this placement (0 for placements with `limit: false`). */
export const placementGateLeft = (s: GameState, p: RewardedPlacement) =>
  (p.limit === false ? 0 : adGateLeft(s, p.limit !== 'cap'));

/** Seconds until the placement's own cooldown ends. */
export const cooldownLeft = (s: GameState, p: RewardedPlacement) =>
  p.ownCooldown ? p.ownCooldown(s) : p.cooldown ? s.adCd[p.cooldown.key] ?? 0 : 0;

/** The placement can be watched now: useful, off cooldown, and allowed by the global limit. */
export const placementReady = (s: GameState, p: RewardedPlacement) =>
  p.ready(s) && cooldownLeft(s, p) <= 0 && placementGateLeft(s, p) <= 0;

export const placementShown = (s: GameState, p: RewardedPlacement) =>
  p.shown ? p.shown(s) : p.ready(s) || cooldownLeft(s, p) > 0;

/** Grants a placement after a completed ad: starts its cooldown and counts the ad against the global limit. */
export function grantRewarded(s: GameState, ctx: Ctx, id: string): boolean {
  const p = PLACEMENT[id];
  if (!p || !placementReady(s, p) || !p.grant(s, ctx)) return false;
  if (p.cooldown) s.adCd[p.cooldown.key] = p.cooldown.seconds();
  s.adWin.push(BAL.adWindow);
  if (s.adWin.length > BAL.adPerWindow) s.adWin.shift(); // only after a placement that skips the cap (`limit: false`)
  return true;
}

export function rewardedSystem(s: GameState, dt: number) {
  for (const k of Object.keys(s.adCd)) s.adCd[k] = Math.max(0, s.adCd[k] - dt);
  if (s.adWin.length) s.adWin = s.adWin.map(t => t - dt).filter(t => t > 0);
}

/** Longest cooldown registered for a key, or undefined for a key no placement uses. */
const maxCooldown = (key: string) => PLACEMENTS.reduce<number | undefined>(
  (m, p) => (p.cooldown?.key === key ? Math.max(m ?? 0, p.cooldown.seconds()) : m), undefined);

/** Save validation: cooldowns only for known keys and within what the game can set; the limit window holds at most
 *  BAL.adPerWindow ads, oldest first, each inside the window. */
export function validRewarded(s: GameState): boolean {
  const c = s.adCd as unknown;
  if (!c || typeof c !== 'object' || Array.isArray(c)) return false;
  const num = (v: unknown, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
  if (!Object.entries(c as Record<string, unknown>).every(([k, v]) => { const max = maxCooldown(k); return max !== undefined && num(v, max); })) return false;
  const w = s.adWin as unknown;
  return Array.isArray(w) && w.length <= BAL.adPerWindow &&
    w.every((v, i) => num(v, BAL.adWindow) && (i === 0 || v >= w[i - 1]));
}
