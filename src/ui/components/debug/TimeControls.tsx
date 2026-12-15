import { useEffect, useRef, useState } from 'preact/hooks';
import { dur, playtime } from '../../i18n';
import { nextTimer, positiveDuration, runUntil, TICK_SECONDS, type RunResult, type RunTarget } from '../../debug/time';
import {
  debugEdit, debugSimulateAway, debugSpeed, debugStep, game, localDay, setDebugSpeed, useS, type DebugSpeed,
} from '../../store';
import styles from './TimeControls.css?inline';

/** Debug menu v2 (#557): time controls: speed, pause, step, away simulation, run until (#560).
 *  Section texts stay in this file (English only, developer tool behind `?debug`). */
const TEXT = {
  title: 'Time',
  speed: 'Speed',
  pause: 'Pause',
  step: 'Step',
  tick: '1 tick',
  second: '1 s',
  seconds: 'Seconds to step',
  go: 'Step',
  away: 'Away (hours)',
  awayGo: 'Simulate away',
  run: 'Run until',
  runGo: 'Run',
  stop: 'Stop',
  playTime: 'Play time',
  nextTimer: 'Next timer',
  none: 'none',
  targets: { goal: 'next goal', phase: 'next phase', end: 'the end' } as Record<RunTarget, string>,
  results: {
    reached: 'Reached.', ended: 'The game ended first.', limit: 'Stopped at the 4 h game-time cap.', stopped: 'Stopped.',
  } as Record<RunResult, string>,
  timers: {
    orderOffer: 'order offer', orderExpiry: 'order offer expires', orderDeadline: 'order deadline',
    marketEvent: 'market event', marketExpiry: 'market offer expires', marketEffect: 'market effect ends',
    weeklyReset: 'weekly reset',
  },
};

const SPEEDS: [DebugSpeed, string][] = [[0, TEXT.pause], [1, '×1'], [5, '×5'], [20, '×20']];
const yieldToUi = () => new Promise<void>(resolve => setTimeout(resolve, 0));

export function TimeControls() {
  const speed = debugSpeed.value;
  const play = useS(s => Math.floor(s.play));
  const timer = useS(s => {
    const next = nextTimer(s, new Date(), localDay(), speed);
    return next && { kind: next.kind, seconds: Math.ceil(next.seconds) };
  });
  const [seconds, setSeconds] = useState('');
  const [hours, setHours] = useState('8');
  const [target, setTarget] = useState<RunTarget>('goal');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const run = useRef<AbortController | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => () => run.current?.abort(), []);

  const guard = (action: () => void) => {
    setError('');
    try { action(); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };

  const stepCustom = () => {
    const n = positiveDuration(seconds);
    if (n === undefined) { setError('Enter a positive number of seconds.'); return; }
    guard(() => debugStep(n));
  };

  const away = () => {
    const n = positiveDuration(hours, 3600);
    if (n === undefined) { setError('Enter a positive number of hours.'); return; }
    guard(() => { debugSimulateAway(n); });
  };

  const runUntilTarget = async () => {
    const controller = new AbortController();
    run.current = controller;
    setRunning(true);
    setStatus('');
    setError('');
    // Mark the session as debug-edited before the QA bot steps the state directly.
    debugEdit(() => undefined);
    // Vite drops this branch outside QA builds, so the hook's name never ships in production.
    const bot = import.meta.env.MODE === 'qa' ? window.__drk?.advanceBot : undefined;
    try {
      const result = await runUntil(target, {
        read: () => ({ goal: game.s.goal, phase: game.s.ph, end: game.s.end }),
        step: (n, shouldStop) => debugStep(n, shouldStop),
        bot: bot && (n => bot(n)),
        yieldToUi,
        signal: controller.signal,
      });
      if (run.current === controller) setStatus(TEXT.results[result]);
    } catch (reason) {
      if (run.current === controller) setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (run.current === controller) { run.current = null; setRunning(false); }
    }
  };

  return (
    <section class="debug-time" aria-label={TEXT.title}>
      <style>{styles}</style>
      <h3>{TEXT.title}</h3>
      <dl class="debug-time-facts">
        <dt>{TEXT.playTime}</dt><dd>{playtime(play)}</dd>
        <dt>{TEXT.nextTimer}</dt>
        <dd>{timer ? `${TEXT.timers[timer.kind]} in ${dur(timer.seconds)}` : TEXT.none}</dd>
      </dl>
      <div class="debug-row" role="group" aria-label={TEXT.speed}>
        {SPEEDS.map(([value, label]) => (
          <button key={value} type="button" class="pbtn" aria-pressed={speed === value}
            onClick={() => setDebugSpeed(value)}>{label}</button>
        ))}
      </div>
      <div class="debug-row" role="group" aria-label={TEXT.step}>
        <button type="button" class="pbtn" onClick={() => guard(() => debugStep(TICK_SECONDS))}>{TEXT.tick}</button>
        <button type="button" class="pbtn" onClick={() => guard(() => debugStep(1))}>{TEXT.second}</button>
        <input type="number" min="0" step="any" inputMode="decimal" aria-label={TEXT.seconds} value={seconds}
          onInput={e => setSeconds(e.currentTarget.value)} />
        <button type="button" class="pbtn" onClick={stepCustom}>{TEXT.go}</button>
      </div>
      <div class="debug-row">
        <input type="number" min="0" step="any" inputMode="decimal" aria-label={TEXT.away} value={hours}
          onInput={e => setHours(e.currentTarget.value)} />
        <button type="button" class="pbtn" onClick={away}>{TEXT.awayGo}</button>
      </div>
      <div class="debug-row">
        <select aria-label={TEXT.run} value={target} disabled={running}
          onChange={e => setTarget(e.currentTarget.value as RunTarget)}>
          {(Object.keys(TEXT.targets) as RunTarget[]).map(t => <option key={t} value={t}>{TEXT.targets[t]}</option>)}
        </select>
        {running
          ? <button type="button" class="pbtn" onClick={() => run.current?.abort()}>{TEXT.stop}</button>
          : <button type="button" class="pbtn" onClick={runUntilTarget}>{TEXT.runGo}</button>}
      </div>
      {status && <p class="hint" role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
