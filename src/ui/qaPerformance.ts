import { options, type VNode } from 'preact';

const enabled = import.meta.env.MODE === 'qa' && new URLSearchParams(location.search).has('perf');
let started = 0;
let ticks: number[] = [];

export function startTickSample() {
  return enabled && started ? performance.now() : 0;
}

export function finishTickSample(start: number) {
  if (start) ticks.push(performance.now() - start);
}

declare global {
  interface Window {
    __perf?: {
      start(): void;
      finish(): { ticks: number[]; renders: Record<string, number>; seconds: number; longTasks: number[] };
    };
  }
}

/** Opt-in instrumentation for the QA build. Preact's bundled before-render hook counts actual component renders. */
export function installPerformanceRecorder() {
  if (!enabled) return;
  const hooks = options as typeof options & { __r?: (vnode: VNode) => void };
  const beforeRender = hooks.__r;
  let renders: Record<string, number> = Object.create(null);
  hooks.__r = vnode => {
    beforeRender?.(vnode);
    if (started && typeof vnode.type === 'function') {
      const name = vnode.type.name || '(anonymous)';
      renders[name] = (renders[name] ?? 0) + 1;
    }
  };

  let longTasks: number[] = [];
  const recordLongTasks = (entries: PerformanceEntry[]) => {
    for (const entry of entries) {
      if (started && entry.startTime >= started) longTasks.push(entry.duration);
    }
  };
  const observer = globalThis.PerformanceObserver?.supportedEntryTypes.includes('longtask')
    ? new PerformanceObserver(list => recordLongTasks(list.getEntries()))
    : undefined;
  observer?.observe({ type: 'longtask' });

  window.__perf = {
    start() {
      ticks = [];
      renders = Object.create(null);
      longTasks = [];
      started = performance.now();
    },
    finish() {
      if (observer) recordLongTasks(observer.takeRecords());
      const seconds = (performance.now() - started) / 1000;
      started = 0;
      return { ticks, renders, seconds, longTasks };
    },
  };
}
