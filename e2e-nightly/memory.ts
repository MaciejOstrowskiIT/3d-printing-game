// Memory-leak verdict from heap samples (taken after a forced GC where the browser allows it). Pure, so it is unit
// tested (tests/nightlyMemory.test.ts). The question is not "did the heap grow" but "did it grow with nothing to
// explain it": garbage collection makes the raw heap a sawtooth, and a longer game legitimately holds more state
// (more log lines, notes, models) and more DOM, so growth is first credited to those.
export interface MemSample { tMin: number; heapMB: number; stateKB: number; nodes: number }
export interface MemVerdict {
  leak: boolean;
  samples: number;
  slopeMBperMin: number;
  explainedMBperMin: number;
  unexplainedMBperMin: number;
  r2: number;
  risingShare: number;
  reason: string;
}
export interface MemOptions {
  warmupShare?: number;      // leading share of the run ignored (JIT, caches, first render)
  minSamples?: number;
  minMinutes?: number;       // shorter runs give no verdict
  thresholdMBperMin?: number;
  stateOverhead?: number;    // heap bytes the engine keeps per byte of serialized state (objects, clones, signals)
  bytesPerNode?: number;
}

function regress(xs: number[], ys: number[]) {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); syy += (ys[i] - my) ** 2; }
  const slope = sxx ? sxy / sxx : 0;
  return { slope, r2: sxx && syy ? (sxy * sxy) / (sxx * syy) : 0 };
}

export function analyzeMemory(all: MemSample[], o: MemOptions = {}): MemVerdict {
  const { warmupShare = 0.25, minSamples = 8, minMinutes = 3, thresholdMBperMin = 1.0, stateOverhead = 5, bytesPerNode = 600 } = o;
  const none = (reason: string, n = all.length): MemVerdict => ({ leak: false, samples: n, slopeMBperMin: 0, explainedMBperMin: 0, unexplainedMBperMin: 0, r2: 0, risingShare: 0, reason });
  if (all.length < minSamples) return none(`only ${all.length} samples (need ${minSamples})`);
  const span = all.at(-1)!.tMin - all[0].tMin;
  if (span < minMinutes) return none(`run spans ${span.toFixed(1)} min (need ${minMinutes})`);
  const s = all.slice(Math.floor(all.length * warmupShare));
  if (s.length < Math.max(5, minSamples / 2)) return none('too few samples after warmup', s.length);
  const t = s.map(x => x.tMin);
  const heap = regress(t, s.map(x => x.heapMB));
  const state = regress(t, s.map(x => x.stateKB / 1024));
  const nodes = regress(t, s.map(x => x.nodes));
  const explained = Math.max(0, state.slope) * stateOverhead + Math.max(0, nodes.slope) * bytesPerNode / 1048576;
  const unexplained = heap.slope - explained;
  let up = 0;
  for (let i = 1; i < s.length; i++) if (s[i].heapMB > s[i - 1].heapMB) up++;
  const risingShare = up / (s.length - 1);
  const leak = unexplained > thresholdMBperMin && heap.r2 >= 0.6 && risingShare >= 0.65;
  const f = (n: number) => Math.round(n * 100) / 100;
  return {
    leak, samples: s.length, slopeMBperMin: f(heap.slope), explainedMBperMin: f(explained), unexplainedMBperMin: f(unexplained),
    r2: f(heap.r2), risingShare: f(risingShare),
    reason: leak ? `heap +${f(heap.slope)} MB/min, only ${f(explained)} explained by state/DOM growth (r2 ${f(heap.r2)})`
      : unexplained <= thresholdMBperMin ? 'growth within what state and DOM growth explain' : 'growth is noisy or not sustained (GC sawtooth)',
  };
}
