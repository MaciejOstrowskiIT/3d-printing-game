/** In-game bug reports go to the configured endpoint or, with statistics consent, to Umami. */
import type { Analytics, EventData } from './analytics';
import { readConsent, type Consent } from './consent';
import { storageGet, storageSet } from './Platform';

export const REPORT_COOLDOWN_MS = 15_000;
export const REPORT_MIN = 10;
export const REPORT_MAX = 600;
const KEY = 'drukarnia-report-at';

export type ReportImageMime = 'image/webp' | 'image/jpeg';

export interface ReportImage {
  readonly blob: Blob;
  readonly mime: ReportImageMime;
}

export type ReportResult =
  | { ok: true }
  | { ok: false; reason: 'cooldown'; waitMs: number }
  | { ok: false; reason: 'short' | 'unavailable' | 'failed' | 'busy' };

export interface Reporter {
  readonly enabled: boolean;
  readonly available: boolean;
  readonly viaAnalytics: boolean;
  /** True when reports go to the dedicated report worker endpoint (which accepts screenshot attachments). */
  readonly attachments: boolean;
  /** Milliseconds until the next report is allowed; 0 when the player can send now. */
  wait(): number;
  send(description: string, context?: EventData, image?: ReportImage | null): Promise<ReportResult>;
}

export interface ReporterDeps {
  endpoint?: string;
  analytics: Analytics;
  consent?: () => Consent;
  now?: () => number;
}

export function createReporter({ endpoint, analytics, consent = readConsent, now = Date.now }: ReporterDeps): Reporter {
  const available = () => !!endpoint || (analytics.enabled && consent() === 'on');
  let pending = false;
  let lastSent = -Infinity;
  const wait = () => {
    const stored = storageGet(KEY);
    const last = Math.max(lastSent, stored === null ? -Infinity : Number(stored) || 0);
    return Math.max(0, last + REPORT_COOLDOWN_MS - now());
  };
  return {
    get enabled() { return !!endpoint || analytics.enabled; },
    get available() { return available(); },
    get viaAnalytics() { return !endpoint && analytics.enabled; },
    get attachments() { return !!endpoint; },
    wait,
    async send(description, context = {}, image = null) {
      const text = description.trim().slice(0, REPORT_MAX);
      if (!available()) return { ok: false, reason: 'unavailable' };
      if (text.length < REPORT_MIN) return { ok: false, reason: 'short' };
      if (pending) return { ok: false, reason: 'busy' };
      const waitMs = wait();
      if (waitMs > 0) return { ok: false, reason: 'cooldown', waitMs };
      pending = true;
      try {
        let accepted: boolean;
        if (endpoint) {
          const payload = JSON.stringify({ ...context, type: 'bug_report', description: text, at: new Date(now()).toISOString() });
          let response: Response;
          if (image) {
            const form = new FormData();
            form.set('report', payload);
            form.set('image', image.blob, image.mime === 'image/webp' ? 'screenshot.webp' : 'screenshot.jpg');
            response = await fetch(endpoint, { method: 'POST', body: form });
          } else {
            response = await fetch(endpoint, { method: 'POST', body: payload, keepalive: true, headers: { 'Content-Type': 'application/json' } });
          }
          accepted = response.ok;
        } else {
          accepted = await analytics.event('bug_report', { ...context, d1: text.slice(0, 200), d2: text.slice(200, 400), d3: text.slice(400, 600) });
        }
        if (!accepted) return { ok: false, reason: 'failed' };
        lastSent = now();
        storageSet(KEY, String(lastSent));
        return { ok: true };
      } catch {
        return { ok: false, reason: 'failed' };
      } finally {
        pending = false;
      }
    },
  };
}
