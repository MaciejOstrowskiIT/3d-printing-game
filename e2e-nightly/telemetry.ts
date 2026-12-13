import { appendFileSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from '@playwright/test';

// Structured bot telemetry. Entirely optional: with neither variable set nothing is written and the tests behave the
// same. NIGHTLY_TELEMETRY_DIR writes plain files (status.json, events.jsonl, latest.jpg) any dashboard can read.
// NIGHTLY_MONITOR_MODULE names a local ES module (not part of this repository) that may export
// `attach({ page, info })` -> { stop() } and `event(kind, data)`; it is how a private dashboard hooks in.
export interface BotInfo { profile: string; seed: number; project: string; viewport: { width: number; height: number } | null; preset: string; budgetMin: number }
export interface Anomaly { category: string; severity: 'high' | 'medium' | 'low'; step: number; message: string }
export interface BotStatus extends BotInfo {
  state: 'starting' | 'running' | 'passed' | 'failed';
  action: string; startedAt: string; runtimeSec: number; steps: number; actions: number; goal: number; tick: number;
  anomalies: { total: number; high: number; medium: number; low: number; recent: Anomaly[] };
  memory: { heapMB: number | null; stateKB: number; nodes: number; verdict: string };
}

export async function createTelemetry(page: Page, info: BotInfo) {
  const dir = process.env.NIGHTLY_TELEMETRY_DIR;
  if (dir) mkdirSync(dir, { recursive: true });
  const started = Date.now();
  const status: BotStatus = {
    ...info, state: 'starting', action: 'starting', startedAt: new Date(started).toISOString(), runtimeSec: 0, steps: 0, actions: 0, goal: 0, tick: 0,
    anomalies: { total: 0, high: 0, medium: 0, low: 0, recent: [] }, memory: { heapMB: null, stateKB: 0, nodes: 0, verdict: 'no verdict yet' },
  };
  let hook: { event?: (kind: string, data: unknown) => void; stop?: () => Promise<void> } | null = null;
  const modulePath = process.env.NIGHTLY_MONITOR_MODULE;
  if (modulePath) {
    try {
      const mod = await import(pathToFileURL(modulePath).href);
      const h = await mod.attach?.({ page, info });
      hook = { event: mod.event, stop: h?.stop };
    } catch (e) { process.stderr.write(`[nightly] monitor module failed (ignored): ${(e as Error).message}\n`); }
  }
  let lastFrame = 0, frameBusy = false;
  const write = () => {
    status.runtimeSec = Math.round((Date.now() - started) / 1000);
    if (!dir) return;
    try { writeFileSync(join(dir, 'status.tmp'), JSON.stringify(status, null, 1)); renameSync(join(dir, 'status.tmp'), join(dir, 'status.json')); } catch { /* telemetry never fails a test */ }
  };
  const event = (kind: string, data: Record<string, unknown> = {}) => {
    if (dir) try { appendFileSync(join(dir, 'events.jsonl'), JSON.stringify({ ts: new Date().toISOString(), kind, ...data }) + '\n'); } catch { /* ignore */ }
    try { hook?.event?.(kind, data); } catch { /* ignore */ }
  };
  const frame = async () => {
    if (!dir || frameBusy || Date.now() - lastFrame < 5000) return;
    frameBusy = true; lastFrame = Date.now();
    await page.screenshot({ path: join(dir, 'latest.jpg'), type: 'jpeg', quality: 45, timeout: 3000 }).catch(() => undefined);
    frameBusy = false;
  };
  write();
  return {
    status,
    action(text: string) { status.action = text.slice(0, 120); status.actions++; event('action', { text: status.action, step: status.steps }); },
    anomaly(a: Anomaly) {
      const s = status.anomalies; s.total++; s[a.severity]++; s.recent = [...s.recent.slice(-9), a];
      event('anomaly', { ...a });
    },
    update(patch: Partial<BotStatus>) { Object.assign(status, patch); write(); void frame(); },
    async finish(state: 'passed' | 'failed') { status.state = state; status.action = state; write(); event('finished', { state }); await hook?.stop?.().catch(() => undefined); },
  };
}
