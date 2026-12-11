/** Product analytics: sends game events to a self-hosted Umami instance (https://umami.is).
 *  Cookieless and anonymous: Umami derives a daily-rotating visitor hash server-side, the game sends no ids.
 *  Disabled unless VITE_UMAMI_HOST and VITE_UMAMI_WEBSITE_ID are set at build time. */

import { STAGING } from './Platform';

export type EventData = Record<string, string | number | boolean>;

export interface Analytics {
  readonly enabled: boolean;
  pageview(): void;
  /** Resolves to true when the collector accepts the event. */
  event(name: string, data?: EventData): Promise<boolean>;
}

export interface UmamiConfig {
  /** Base URL of the Umami instance, e.g. https://stats.example.com */
  host: string;
  /** Website id from Umami settings. */
  website: string;
  /** Collect path; Umami lets you rename it (COLLECT_API_ENDPOINT) to get past ad blockers. */
  endpoint?: string;
}

/** Page context Umami expects with every hit. Injected so the sender can be tested outside a browser. */
export interface PageContext {
  hostname: string;
  url: string;
  title: string;
  referrer: string;
  language: string;
  screen: string;
}

export type Send = (url: string, body: string) => boolean | Promise<boolean>;

const browserPage = (): PageContext => ({
  hostname: location.hostname,
  url: location.pathname,
  title: document.title,
  referrer: document.referrer,
  language: navigator.language,
  screen: `${screen.width}x${screen.height}`,
});

const browserSend: Send = async (url, body) => {
  // keepalive lets the last event (e.g. on pagehide) finish after the tab closes.
  const response = await fetch(url, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'application/json' } });
  return response.ok;
};

export const noAnalytics: Analytics = { enabled: false, pageview() {}, async event() { return false; } };

/** Umami event names are limited to 50 characters; keep data values short too. */
const clip = (v: string | number | boolean) => (typeof v === 'string' ? v.slice(0, 200) : v);

export function createUmami(cfg: UmamiConfig, page: () => PageContext = browserPage, send: Send = browserSend, allowed: () => boolean = () => true): Analytics {
  const url = cfg.host.replace(/\/+$/, '') + (cfg.endpoint || '/api/send');
  const hit = async (extra: { name?: string; data?: EventData }) => {
    try {
      if (!allowed()) return false;
      const payload = { website: cfg.website, ...page(), ...extra };
      return await send(url, JSON.stringify({ type: 'event', payload }));
    } catch { return false; }
  };
  return {
    enabled: true,
    pageview: () => { void hit({}); },
    event: (name, data) => {
      const clean = data && Object.fromEntries(Object.entries(data).map(([k, v]) => [k, clip(v)]));
      return hit({ name: name.slice(0, 50), data: clean });
    },
  };
}

/** Analytics for this build, chosen from env at build time. Dev builds stay silent unless VITE_UMAMI_DEV is set. */
/** `allowed` is asked before every send: statistics only go out while the player has said yes (platform/consent.ts). */
export function analyticsFromEnv(allowed: () => boolean = () => true): Analytics {
  const env = import.meta.env;
  // Let QA exercise the consent flow with an in-memory collector.
  if (env.MODE === 'qa' && typeof location !== 'undefined' && new URLSearchParams(location.search).has('mockstats')) {
    return createUmami({ host: location.origin, website: 'qa' }, undefined, () => true, allowed);
  }
  const host = env.VITE_UMAMI_HOST as string | undefined;
  const website = env.VITE_UMAMI_WEBSITE_ID as string | undefined;
  if (!host || !website || STAGING) return noAnalytics;
  if (env.DEV && !env.VITE_UMAMI_DEV) return noAnalytics;
  return createUmami({ host, website, endpoint: env.VITE_UMAMI_ENDPOINT as string | undefined }, undefined, undefined, allowed);
}
