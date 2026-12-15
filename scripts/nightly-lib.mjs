// @ts-nocheck
// Shared by the nightly summary and issue scripts. No side effects on import.
import { createHash } from 'node:crypto';

/** Fingerprint of a problem: category + message with numbers and counters masked, so one fault seen on several
 *  projects, profiles, seeds and nights has one id. */
export const fingerprint = (category, message) => createHash('sha1')
  .update(category + '|' + message.split(' | ')[0].replace(/#\d+\b/g, '#n').replace(/-?\d+(?:\.\d+)?/g, '<n>').replace(/\s+/g, ' ').slice(0, 110))
  .digest('hex').slice(0, 10);

export const reproCommand = o => `NIGHTLY_PRESET=smoke NIGHTLY_PROFILE=${o.profile} NIGHTLY_SEED=${o.seed} NIGHTLY_STEPS=${o.steps} npm run e2e:nightly -- --project=${o.project?.startsWith('bot') || o.project?.startsWith('save') ? o.project : 'bot-desktop'}`;
