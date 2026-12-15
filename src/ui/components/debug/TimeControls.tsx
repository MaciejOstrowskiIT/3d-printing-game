import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import { BAL } from '../../../content/balance';
import { mod } from '../../../core/mods';
import { CommandError } from '../../debug/commands';
import { nextTimer, positiveDuration, runUntil, RUN_LIMIT_SECONDS, TICK_SECONDS, type RunTarget } from '../../debug/time';
import { dur, playtime } from '../../i18n';
import {
  debugEdit, debugSimulateAway, debugSpeed, debugStep, game, localDay, setDebugSpeed, useS, type DebugSpeed,
} from '../../store';
import { Card, Command, CommandContext } from './Command';

const COPY = {
  speed: 'Speed',
  nextTimer: 'Next timer',
  simulationStatus: 'Simulation status',
  playTime: 'Play time',
  playback: 'Playback',
  manualStepping: 'Manual stepping',
  secondsToStep: 'Seconds to step',
  seconds: 'seconds',
  offlineSimulation: 'Offline simulation',
  offlineLimit: 'Offline progress is capped at',
  forCurrentState: 'for this state.',
  awayHours: 'Away (hours)',
  hours: 'hours',
  fastForward: 'Fast forward',
  runUntil: 'Run until',
};

const timers = {
  orderOffer: 'order offer', orderExpiry: 'order offer expires', orderDeadline: 'order deadline',
  marketEvent: 'market event', marketExpiry: 'market offer expires', marketEffect: 'market effect ends', weeklyReset: 'weekly reset',
};
const speedOptions = [[1, '×1'], [5, '×5'], [20, '×20']] as const;
const targets: Record<RunTarget, string> = { goal: 'next goal', phase: 'next phase', end: 'the end' };
const results = {
  reached: 'Reached.', ended: 'The game ended first.', limit: 'Stopped at the 4 h game-time cap.', stopped: 'Stopped.',
};
const playback = { view: 'simulation', category: 'Playback' } as const;

export function Playback({ register = false }: { register?: boolean }) {
  const { registry } = useContext(CommandContext);
  const speed = debugSpeed.value;
  const previous = useRef<DebugSpeed>(1);
  if (speed) previous.current = speed;
  const commandId = speed ? 'simulation.pause' : 'simulation.resume';

  return <div class="debug-row" role="group" aria-label={COPY.speed}>
    {register
      ? <>
        <Command {...playback} id="simulation.pause" label="Pause" primary pressed={speed === 0}
          execute={() => setDebugSpeed(0)} />
        <span hidden={speed !== 0}>
          <Command {...playback} id="simulation.resume" label="Resume" primary
            unavailableReason={speed ? 'Playback is already running.' : undefined} execute={() => setDebugSpeed(previous.current)} />
        </span>
      </>
      : <button type="button" class="debug-primary" onClick={() => void registry.run(commandId)}>{speed ? 'Pause' : 'Resume'}</button>}
    {speedOptions.map(([value, label]) => {
      const id = `simulation.speed.${value}`;
      return register
        ? <Command {...playback} key={id} id={id} label={label} keywords={`speed ${value}x`} pressed={speed === value}
          execute={() => setDebugSpeed(value)} />
        : <button type="button" key={id} aria-pressed={speed === value}
          onClick={() => void registry.run(id)}>{label}</button>;
    })}
  </div>;
}

export function TimerReadout() {
  const speed = debugSpeed.value;
  const timer = useS(s => {
    const next = nextTimer(s, new Date(), localDay(), speed);
    return next && { kind: next.kind, seconds: Math.ceil(next.seconds) };
  });
  return <div class="debug-row debug-spread"><span class="debug-hint">{COPY.nextTimer}</span>
    <span class="debug-mono">{timer ? `${timers[timer.kind]} · ${dur(timer.seconds)}` : 'None'}</span>
  </div>;
}

export function TimeControls() {
  const play = useS(s => Math.floor(s.play));
  const awayCap = useS(s => (s.slow > 1 ? BAL.realisticOfflineMax : BAL.offlineMaxSeconds) * mod(s, 'offline'));
  const [seconds, setSeconds] = useState('');
  const [hours, setHours] = useState('8');
  const [target, setTarget] = useState<RunTarget>('goal');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const run = useRef<AbortController | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => () => run.current?.abort(), []);

  const report = (action: () => void) => {
    setError('');
    try {
      action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      throw reason;
    }
  };

  const duration = (raw: string, unit: 'seconds' | 'hours') => {
    const value = positiveDuration(raw, unit === 'hours' ? 3600 : 1);
    if (value === undefined) throw new CommandError(`Enter a positive number of ${unit}.`);
    return value;
  };

  const runUntilTarget = async () => {
    const controller = new AbortController();
    run.current = controller;
    setRunning(true);
    setStatus('');
    setError('');
    const bot = import.meta.env.MODE === 'qa' ? window.__drk?.advanceBot : undefined;
    try {
      debugEdit(() => undefined);
      const result = await runUntil(target, {
        read: () => ({ goal: game.s.goal, phase: game.s.ph, end: game.s.end }),
        step: debugStep,
        bot: bot && (n => bot(n)),
        yieldToUi: () => new Promise(resolve => setTimeout(resolve, 0)),
        signal: controller.signal,
      });
      setStatus(results[result]);
      return results[result];
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      throw reason;
    } finally {
      run.current = null;
      setRunning(false);
    }
  };

  const manual = { view: 'simulation', category: 'Manual stepping' } as const;
  const fastForward = { view: 'simulation', category: 'Fast forward' } as const;
  return <div class="debug-cols">
    <div class="debug-stack">
      <Card title={COPY.simulationStatus}>
        <div><span class="debug-hint">{COPY.playTime}</span><div class="debug-goal"><b>{playtime(play)}</b></div></div>
        <TimerReadout />
      </Card>
      <Card title={COPY.playback}><Playback register /></Card>
      <Card title={COPY.manualStepping}>
        <div class="debug-row">
          <Command {...manual} id="simulation.tick" label="1 tick" execute={() => report(() => debugStep(TICK_SECONDS))} />
          <Command {...manual} id="simulation.second" label="1 s" keywords="one second"
            execute={() => report(() => debugStep(1))} />
        </div>
        <div class="debug-row">
          <input id="debug-step-seconds" type="number" min="0" step="any" inputMode="decimal" aria-label={COPY.secondsToStep}
            value={seconds} onInput={e => setSeconds(e.currentTarget.value)} />
          <span class="debug-hint">{COPY.seconds}</span>
          <Command {...manual} id="simulation.step" label="Step" primary field="debug-step-seconds"
            execute={() => report(() => debugStep(duration(seconds, 'seconds')))} />
        </div>
      </Card>
    </div>
    <div class="debug-stack">
      <Card title={COPY.offlineSimulation}>
        <p class="debug-hint">{COPY.offlineLimit} {dur(awayCap)} {COPY.forCurrentState}</p>
        <div class="debug-row">
          <input id="debug-away-hours" type="number" min="0" step="any" inputMode="decimal" aria-label={COPY.awayHours}
            value={hours} onInput={e => setHours(e.currentTarget.value)} />
          <span class="debug-hint">{COPY.hours}</span>
          <Command view="simulation" category="Offline simulation" id="simulation.away" label="Simulate away" primary
            field="debug-away-hours" execute={() => report(() => { debugSimulateAway(duration(hours, 'hours')); })} />
        </div>
      </Card>
      <Card title={COPY.fastForward}>
        <p class="debug-hint">{import.meta.env.MODE === 'qa' && window.__drk?.advanceBot
          ? 'The QA bot runs until the selected milestone or until you stop it.'
          : `Runs for up to ${dur(RUN_LIMIT_SECONDS)} of game time.`}</p>
        <div class="debug-row">
          <select id="debug-run-target" aria-label={COPY.runUntil} value={target} disabled={running}
            onChange={e => setTarget(e.currentTarget.value as RunTarget)}>
            {(Object.keys(targets) as RunTarget[]).map(t => <option key={t} value={t}>{targets[t]}</option>)}
          </select>
          <span hidden={running}>
            <Command {...fastForward} id="simulation.run" label="Run" primary field="debug-run-target"
              unavailableReason={running ? 'A run is already in progress.' : undefined} execute={runUntilTarget} />
          </span>
          <span hidden={!running}>
            <Command {...fastForward} id="simulation.stop" label="Stop"
              unavailableReason={running ? undefined : 'No run is in progress.'}
              execute={() => { run.current?.abort(); return 'Stop requested.'; }} />
          </span>
        </div>
        {status && <p class="debug-hint" role="status">{status}</p>}
      </Card>
      {error && <p class="debug-error" role="alert">{error}</p>}
    </div>
  </div>;
}
