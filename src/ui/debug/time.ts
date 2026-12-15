import type { GameState } from '../../core/state';
import { weekOf, weeklyUnlocked } from '../../systems/weeklyChallenges';

export const TICK_SECONDS = 0.25;
export const RUN_LIMIT_SECONDS = 4 * 60 * 60;
const RUN_BATCH_SECONDS = 30;

export type RunTarget = 'goal' | 'phase' | 'end';
export type RunResult = 'reached' | 'ended' | 'limit' | 'stopped';
type Checkpoint = { goal: number; phase: GameState['ph']; end: boolean };

interface RunOptions {
  read(): Checkpoint;
  step(seconds: number, shouldStop: () => boolean): void;
  /** QA builds only: the bot checkpoint (window hook), which stops on every milestone. */
  bot?(seconds: number): Checkpoint;
  yieldToUi(): Promise<void>;
  signal: AbortSignal;
}

export async function runUntil(target: RunTarget, options: RunOptions): Promise<RunResult> {
  const { read, step, bot, yieldToUi, signal } = options;
  const start = read();
  const reached = (s: Checkpoint) => target === 'end' ? s.end : s[target] !== start[target];
  const finished = (s: Checkpoint) => reached(s) || s.end;
  let checkpoint = start;
  let elapsed = 0;
  while (!finished(checkpoint) && (bot || elapsed < RUN_LIMIT_SECONDS)) {
    await yieldToUi();
    if (signal.aborted) return 'stopped';
    checkpoint = read();
    if (finished(checkpoint)) break;
    if (bot) {
      // The QA hook stops on every milestone. Continue only if this run is waiting for a later one.
      checkpoint = bot(RUN_BATCH_SECONDS);
    } else {
      const seconds = Math.min(RUN_BATCH_SECONDS, RUN_LIMIT_SECONDS - elapsed);
      step(seconds, () => finished(read()));
      elapsed += seconds;
      checkpoint = read();
    }
  }
  if (reached(checkpoint)) return 'reached';
  return checkpoint.end ? 'ended' : 'limit';
}

export function positiveDuration(input: string, units = 1): number | undefined {
  const seconds = Number(input) * units;
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

type TimerKind = 'orderOffer' | 'orderExpiry' | 'orderDeadline' | 'marketEvent' | 'marketExpiry' | 'marketEffect' | 'weeklyReset';
interface Timer { kind: TimerKind; seconds: number }

/** Order and market timers use simulation time. Weekly challenges roll on the local calendar. */
export function nextTimer(s: GameState, now: Date, localDay: number, speed: number): Timer | undefined {
  if (s.end) return;
  const timers: Timer[] = s.mfx.map(effect => ({ kind: 'marketEffect', seconds: effect.t }));
  if (s.ph === 1 && s.goal >= 3) {
    const order = s.ord;
    timers.push(order
      ? order.acc ? { kind: 'orderDeadline', seconds: order.left } : { kind: 'orderExpiry', seconds: order.offer }
      : { kind: 'orderOffer', seconds: s.ordT });
    timers.push(s.mev
      ? { kind: 'marketExpiry', seconds: s.mev.offer }
      : { kind: 'marketEvent', seconds: s.mevT });
  }
  if (weeklyUnlocked(s)) {
    const weeksAhead = s.wweek - weekOf(localDay);
    const daysUntilMonday = (8 - now.getDay()) % 7 || 7;
    // Behind the calendar (e.g. a loaded preset): the game rolls the week at the next day change, i.e. midnight.
    const days = weeksAhead < 0 ? 1 : daysUntilMonday + 7 * weeksAhead;
    const reset = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
    timers.push({ kind: 'weeklyReset', seconds: (reset.getTime() - now.getTime()) / 1000 });
  }
  const wallSeconds = (timer: Timer) =>
    Math.max(0, timer.seconds) / (timer.kind === 'weeklyReset' ? 1 : speed || 1);
  const next = timers.reduce<Timer | undefined>((first, timer) =>
    !first || wallSeconds(timer) < wallSeconds(first) ? timer : first, undefined);
  if (next) return { ...next, seconds: Math.max(0, next.seconds) };
}
