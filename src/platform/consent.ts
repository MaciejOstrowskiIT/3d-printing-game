import { storageDelete, storageGet, storageSet } from './Platform';

/** Consent for anonymous statistics. Opt-in: nothing is sent, and nothing is stored in the browser for statistics,
 *  until the player says yes. 'unset' = not asked yet (treated as no). */
export type Consent = 'unset' | 'on' | 'off';

export const CONSENT_KEY = 'drukarnia-stats';
/** Written only for statistics (day-1 / day-7 return rate): it is removed when consent is off. */
export const FIRST_VISIT_KEY = 'drukarnia-first';
const LEGACY_OPT_OUT_KEY = 'drukarnia-notrack';

export function readConsent(): Consent {
  const stored = storageGet(CONSENT_KEY);
  if (stored === '1') return 'on';
  if (stored === '0') return 'off';
  // The old opt-out (#notrack) and the browser's Do Not Track both mean no, and are not asked again.
  if (storageGet(LEGACY_OPT_OUT_KEY) === '1') return 'off';
  try { if (navigator.doNotTrack === '1') return 'off'; } catch { /* no navigator */ }
  return 'unset';
}

export function writeConsent(value: 'on' | 'off') {
  storageSet(CONSENT_KEY, value === 'on' ? '1' : '0');
  storageDelete(LEGACY_OPT_OUT_KEY);
  if (value === 'off') storageDelete(FIRST_VISIT_KEY);
}
