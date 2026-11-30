import { signal } from '@preact/signals';
import { readConsent, writeConsent, type Consent } from '../platform/consent';
import { analytics, startAnalytics } from './analytics';

/** The player's answer about anonymous statistics (platform/consent.ts has the storage). Opt-in. */
export const consent = signal<Consent>(readConsent());

/** Whether this build has statistics at all (a Umami host is configured). Portal builds and dev builds do not, and
 *  then nobody is asked. */
export const statsAvailable = () => analytics.enabled;

export function setConsent(value: 'on' | 'off') {
  writeConsent(value);
  consent.value = value;
  if (value === 'on') startAnalytics();
}

/** `#notrack` and `#track=on` in the address still work (for the developer and for support). */
export function applyConsentHash() {
  try {
    if (location.hash.includes('notrack')) setConsent('off');
    else if (location.hash.includes('track=on')) setConsent('on');
  } catch { /* no location */ }
}
