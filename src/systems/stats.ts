import { MATERIAL } from '../content/materials';
import { MODEL } from '../content/models';
import type { GameState } from '../core/state';

/** Statistics screen data. The current line is tracked in `madeBy`, `filUsed` and `spaceAt`; each finished line is
 *  archived in `history` when the next one starts (core/prestige.ts), so all-time numbers survive prestige. */

/** One finished production line, archived when the player starts the next one. */
export interface LineRecord { play: number; spaceAt: number; earned: number; prints: number; orders: number; fails: number; research: number; realistic: boolean }

export const HISTORY_MAX = 30;

export function statsSystem(s: GameState) {
  if (s.ph === 2 && s.spaceAt < 0) s.spaceAt = s.play;
}

/** The history with the line that just ended added (capped to the latest HISTORY_MAX). */
export function archiveLine(s: GameState): LineRecord[] {
  const record: LineRecord = {
    play: Math.round(s.play), spaceAt: s.spaceAt < 0 ? -1 : Math.round(s.spaceAt), earned: s.runEarned, prints: s.total,
    orders: s.ordDone, fails: s.fails, research: s.done.length, realistic: s.slow > 1,
  };
  return [...s.history, record].slice(-HISTORY_MAX);
}

export interface AllTimeStats {
  /** Lines played, the current one included. */
  lines: number;
  play: number;
  earned: number;
  prints: number;
  orders: number;
  fails: number;
  /** Records over all lines (finished and current); null when there is nothing to compare yet. */
  fastestSpace: number | null;
  mostEarned: number;
  mostPrints: number;
}

/** All lines, the current one last. */
export const allLines = (s: GameState): LineRecord[] => [...s.history, {
  play: Math.round(s.play), spaceAt: s.spaceAt < 0 ? -1 : Math.round(s.spaceAt), earned: s.runEarned, prints: s.total,
  orders: s.ordDone, fails: s.fails, research: s.done.length, realistic: s.slow > 1,
}];

export function allTimeStats(s: GameState): AllTimeStats {
  const lines = allLines(s);
  const sum = (pick: (r: LineRecord) => number) => lines.reduce((a, r) => a + pick(r), 0);
  const spaces = lines.map(r => r.spaceAt).filter(n => n >= 0);
  return {
    lines: lines.length, play: s.priorPlay + s.play, earned: sum(r => r.earned), prints: sum(r => r.prints),
    orders: sum(r => r.orders), fails: sum(r => r.fails),
    fastestSpace: spaces.length ? Math.min(...spaces) : null,
    mostEarned: Math.max(...lines.map(r => r.earned)), mostPrints: Math.max(...lines.map(r => r.prints)),
  };
}

export function validStats(s: GameState): boolean {
  const num = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  const rec = (o: unknown) => !!o && typeof o === 'object' && !Array.isArray(o);
  const map = (o: unknown, known: (id: string) => boolean) => rec(o) && Object.entries(o as object).every(([id, n]) => known(id) && num(n));
  if (!map(s.madeBy, id => Object.hasOwn(MODEL, id)) || !map(s.filUsed, id => Object.hasOwn(MATERIAL, id))) return false;
  if (!Number.isFinite(s.spaceAt) || s.spaceAt < -1) return false;
  return Array.isArray(s.history) && s.history.length <= HISTORY_MAX && s.history.every(r => rec(r) &&
    [r.play, r.earned, r.prints, r.orders, r.fails, r.research].every(num) && Number.isFinite(r.spaceAt) && r.spaceAt >= -1 &&
    typeof r.realistic === 'boolean');
}
