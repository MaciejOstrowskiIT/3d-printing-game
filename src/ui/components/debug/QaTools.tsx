import { useEffect, useRef, useState } from 'preact/hooks';
import { serialize } from '../../../core/save';
import { storageGet, storageSet } from '../../../platform/Platform';
import {
  debugLog, describeMenuClick, diagnosticsJson, fps, logTime, OVERLAY_KEY, overlayLines, qaOverlayOn, recordDebugChange,
  saveBytes, type Readout,
} from '../../debug/qa';
import { debugSpeed, game, lastTickTime, portableSave, setTickTiming } from '../../store';
import styles from './QaTools.css?inline';

/** Debug menu v2 (#557): QA overlay (QaOverlay, outside the dialog), debug log and copy diagnostics (QaTools) (#563).
 *  Section texts stay in this file (English only, developer tool behind `?debug`). */
const TEXT = {
  title: 'QA tools',
  overlay: 'Show QA overlay',
  log: 'Debug log',
  empty: 'No changes from the menu yet.',
  copy: 'Copy diagnostics',
  copied: 'Diagnostics copied.',
  copyHere: 'Copy the diagnostics from the field below.',
  diagnostics: 'Diagnostics',
  overlayLabel: 'QA overlay',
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

export function QaTools() {
  const ref = useRef<HTMLElement>(null);
  const [status, setStatus] = useState('');
  const [fallback, setFallback] = useState('');
  const log = debugLog.value;

  useEffect(() => {
    const menu = ref.current?.closest('dialog');
    if (!menu) return;
    const onClick = (e: Event) => {
      const what = e.target instanceof Element ? describeMenuClick(e.target) : null;
      if (what) recordDebugChange(what);
    };
    menu.addEventListener('click', onClick);
    return () => menu.removeEventListener('click', onClick);
  }, []);

  const toggle = (on: boolean) => {
    qaOverlayOn.value = on;
    storageSet(OVERLAY_KEY, on ? '1' : '0');
  };

  const copy = async () => {
    const json = diagnosticsJson(game.s, env());
    setFallback('');
    try {
      await navigator.clipboard.writeText(json);
      setStatus(TEXT.copied);
    } catch {
      setFallback(json);
      setStatus(TEXT.copyHere);
    }
  };

  return (
    <section class="debug-qa" aria-label={TEXT.title} ref={ref} data-debug-log-skip>
      <style>{styles}</style>
      <h3>{TEXT.title}</h3>
      <label class="debug-row">
        <input type="checkbox" checked={qaOverlayOn.value} onChange={e => toggle(e.currentTarget.checked)} />
        {TEXT.overlay}
      </label>
      <div class="debug-row">
        <button type="button" class="pbtn" onClick={() => void copy()}>{TEXT.copy}</button>
      </div>
      {status && <p class="hint" role="status">{status}</p>}
      {fallback && <textarea aria-label={TEXT.diagnostics} readOnly value={fallback} />}
      <h3>{TEXT.log}</h3>
      {log.length
        ? <ol class="debug-qa-log">{[...log].reverse().map(e => <li key={`${e.at}-${e.what}`}><time>{logTime(e.at)}</time> {e.what}</li>)}</ol>
        : <p class="hint">{TEXT.empty}</p>}
    </section>
  );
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
    <div class="debug-qa-overlay" role="status" aria-label={TEXT.overlayLabel} aria-live="off">
      <style>{styles}</style>
      {r && overlayLines(r).map(line => <span key={line.slice(0, 4)}>{line}</span>)}
    </div>
  );
}
