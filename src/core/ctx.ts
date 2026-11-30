import type { GameState, LogArg, LogEntry } from './state';

export type Sfx = 'click' | 'buy' | 'goal' | 'alert' | 'fail';
export type FeedbackCue = 'goal' | 'research' | 'achievement' | 'order' | 'daily' | 'breakdown' | 'filament' | 'prestige' | 'phase';

/** Events emitted by the core. Consumed by the log, sound, animation and (later) analytics and the portal SDK. */
export type GameEvent =
  | { type: 'log'; entry: LogEntry }
  | { type: 'sfx'; name: Sfx | null; cue?: FeedbackCue }
  | { type: 'printed'; manual: boolean; share?: number }
  | { type: 'goal'; index: number; offline?: true }
  | { type: 'node'; id: string }
  | { type: 'phase'; phase: 1 | 2 }
  | { type: 'order'; result: 'offered' | 'delivered' | 'failed' | 'expired' }
  | { type: 'achievement'; id: string }
  | { type: 'prestige'; gain: number; realistic?: boolean }
  | { type: 'story'; id: string }
  | { type: 'daily'; result: 'offered' | 'delivered'; streak: number }
  | { type: 'model'; id: string; action: 'bought' | 'selected' }
  | { type: 'market'; id: string; result: 'started' | 'offered' | 'accepted' | 'declined' | 'expired' }
  | { type: 'weekly'; id: string; reward: number }
  | { type: 'end' };

export interface Ctx {
  /** Randomness goes through the context so tests are deterministic. */
  rng(): number;
  /** Offline catch-up: no random events, no sounds and almost no log entries. */
  offline: boolean;
  emit(e: GameEvent): void;
  /** Offline catch-up only: running totals the summary reads (set by catchUp, cleared afterwards). */
  tally?: { filament: number; revenue: number };
}

export const rnd = (ctx: Ctx, a: number, b: number) => a + ctx.rng() * (b - a);
export const pick = (ctx: Ctx, range: readonly [number, number]) => rnd(ctx, range[0], range[1]);

const OFFLINE_LOGS = new Set(['off', 'off2', 'goal']);

export function log(s: GameState, ctx: Ctx, k: string, ...a: LogArg[]) {
  if (ctx.offline && !OFFLINE_LOGS.has(k)) return;
  const entry = { k, a };
  s.log.unshift(entry);
  s.log = s.log.slice(0, 5);
  ctx.emit({ type: 'log', entry });
}

export function sfx(ctx: Ctx, name: Sfx | null, cue?: FeedbackCue) {
  if (!ctx.offline) ctx.emit({ type: 'sfx', name, cue });
}

/** Simple seeded generator for tests (Park–Miller). */
export function seededRng(seed = 1) {
  let x = seed % 2147483647 || 1;
  return () => (x = (x * 16807) % 2147483647) / 2147483647;
}
