import { analyticsFromEnv, type EventData } from '../platform/analytics';
import { FIRST_VISIT_KEY, readConsent } from '../platform/consent';
import { storageGet, storageSet } from '../platform/Platform';
import { prefs } from './i18n';
import { platform } from './platform';

/** Game-level tracking: every event goes to the platform (portal SDK) and to Umami, if configured.
 *  Each event carries context for funnels: minutes played this line, line number, platform and build. */
/** Consent is read from storage at every send (cheap), so a change in Settings takes effect at once. */
export const analytics = analyticsFromEnv(() => readConsent() === 'on');

let context: () => EventData = () => ({});
export function setTrackContext(fn: () => EventData) { context = fn; }

/** The tutorial counts for nothing: no events while it runs. */
let paused = false;
export const pauseTracking = (on: boolean) => { paused = on; };

export function track(event: string, data: EventData = {}) {
  if (paused) return;
  const full = { ...context(), ...data };
  platform.track(event, full);
  analytics.event(event, full);
}

/** Whole days since this browser first opened the game: day 1 / day 7 retention without any user id. */
export function daysSinceFirstVisit(now = Date.now()): number {
  const key = FIRST_VISIT_KEY;
  let first = Number(storageGet(key));
  if (!first) { first = now; storageSet(key, String(now)); }
  return Math.floor((now - first) / 86_400_000);
}

let started = false;
/** Pageview plus uncaught error reporting. Runs only once the player has allowed statistics (ui/consent.ts calls it
 *  at boot and again when they say yes); nothing is sent and the first-visit date is not stored before that. */
export function startAnalytics() {
  if (started) return;
  if (!analytics.enabled) {
    // No Umami in this build (a portal or a dev build): only the portal SDK hears about it, as before.
    started = true;
    track('open', { day: daysSinceFirstVisit(), lang: prefs.value.lang });
    return;
  }
  if (readConsent() !== 'on') return;
  started = true;
  analytics.pageview();
  track('open', { day: daysSinceFirstVisit(), lang: prefs.value.lang });
  let errors = 0;
  // Only the message, clipped: no file names or paths.
  const report = (msg: string) => { if (errors++ < 3) analytics.event('error', { msg: msg.slice(0, 120), build: __BUILD__ }); };
  window.addEventListener('error', e => report(String(e.message)));
  window.addEventListener('unhandledrejection', e => report(String(e.reason)));
}

/** Boot hook, kept under its old name. */
export const initAnalytics = startAnalytics;
