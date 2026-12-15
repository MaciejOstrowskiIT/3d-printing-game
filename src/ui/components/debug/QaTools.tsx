import { useEffect, useState } from 'preact/hooks';
import { serialize } from '../../../core/save';
import { storageGet, storageSet } from '../../../platform/Platform';
import { CommandError } from '../../debug/commands';
import { diagnosticsJson, fps, OVERLAY_KEY, overlayLines, qaOverlayOn, saveBytes, type Readout } from '../../debug/qa';
import { debugSpeed, game, lastTickTime, portableSave, setTickTiming } from '../../store';
import { Card, Command, useCommand } from './Command';

const COPY = {
  diagnostics: 'Diagnostics',
  showQaOverlay: 'Show QA overlay',
  diagnosticsHint: 'Copy build, display, and browser details together with the current game state.',
  qaOverlay: 'QA overlay',
};

qaOverlayOn.value = storageGet(OVERLAY_KEY) === '1';

const env = () => ({
  build: __BUILD__,
  mode: import.meta.env.MODE,
  viewport: `${innerWidth}x${innerHeight} @${devicePixelRatio}x`,
  userAgent: navigator.userAgent,
  language: navigator.language,
  at: new Date().toISOString(),
});

const qa = { view: 'qa', category: 'Diagnostics' } as const;

export function QaTools() {
  const [status, setStatus] = useState('');
  const [fallback, setFallback] = useState('');
  const toggle = useCommand({
    ...qa, id: 'qa.overlay', label: 'Toggle QA overlay', keywords: 'show hide performance fps',
    execute: () => {
      const on = !qaOverlayOn.peek();
      qaOverlayOn.value = on;
      storageSet(OVERLAY_KEY, on ? '1' : '0');
      return on ? 'QA overlay enabled.' : 'QA overlay disabled.';
    },
  });

  const copy = async () => {
    const json = diagnosticsJson(game.s, env());
    setFallback('');
    try {
      await navigator.clipboard.writeText(json);
      setStatus('Diagnostics copied.');
      return 'Diagnostics copied.';
    } catch {
      setFallback(json);
      setStatus('Copy the diagnostics from the field below.');
      throw new CommandError('Clipboard access failed. Diagnostics are available to copy manually.');
    }
  };

  return <div class="debug-cols"><Card title={COPY.diagnostics}>
    <label class="debug-row">
      <input type="checkbox" checked={qaOverlayOn.value} onChange={() => toggle()} />{COPY.showQaOverlay} </label>
    <div class="debug-row">
      <Command {...qa} id="qa.diagnostics" label="Copy diagnostics" primary execute={copy} />
    </div>
    <p class="debug-hint">{COPY.diagnosticsHint}</p>
    {status && <p class="debug-hint" role="status">{status}</p>}
    {fallback && <textarea aria-label={COPY.diagnostics} readOnly value={fallback} />}
  </Card></div>;
}

/** Mounted outside the dialog. Off: renders nothing and runs nothing. On: fixed in a corner, ignores the pointer. */
export function QaOverlay() {
  return qaOverlayOn.value ? <Overlay /> : null;
}

function Overlay() {
  const [r, setR] = useState<Readout | null>(null);

  useEffect(() => {
    setTickTiming(true);
    const frames: number[] = [];
    let worst = 0, last = 0, raf = 0, shifts = 0;
    const frame = (t: number) => {
      if (last) worst = Math.max(worst, t - last);
      last = t;
      frames.push(t);
      while (frames.length && t - frames[0] > 1000) frames.shift();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    let observer: PerformanceObserver | undefined;
    try {
      observer = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) if (!(entry as PerformanceEntry & { hadRecentInput?: boolean }).hadRecentInput) shifts++;
      });
      observer.observe({ type: 'layout-shift', buffered: true });
    } catch { /* no layout-shift entries in this browser */ }
    const timer = setInterval(() => {
      const s = game.s;
      setR({
        fps: fps(frames, performance.now()), frame: worst, tick: lastTickTime(), speed: debugSpeed.peek(), shifts,
        save: saveBytes(serialize(s)), blocked: portableSave() === null, goal: s.goal, phase: s.ph,
      });
      worst = 0;
    }, 500);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(timer);
      observer?.disconnect();
      setTickTiming(false);
    };
  }, []);

  return (
    <div class="debug-qa-overlay" role="status" aria-label={COPY.qaOverlay} aria-live="off">
      {r && overlayLines(r).map(line => <span key={line.slice(0, 4)}>{line}</span>)}
    </div>
  );
}
