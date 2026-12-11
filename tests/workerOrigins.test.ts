import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { originAllowed as reportOriginAllowed } from '../infra/report-worker/src/handler';
import { originAllowed as transferOriginAllowed } from '../infra/transfer-worker/src/handler';

/** The ALLOWED_ORIGINS that `wrangler deploy` ships, read from the real config so the test and the config cannot drift. */
function configuredOrigins(worker: string): string {
  const toml = readFileSync(new URL(`../infra/${worker}/wrangler.toml`, import.meta.url), 'utf8');
  const m = toml.match(/^ALLOWED_ORIGINS\s*=\s*"([^"]*)"/m);
  if (!m) throw new Error(`no ALLOWED_ORIGINS in infra/${worker}/wrangler.toml`);
  return m[1];
}

const workers = [
  { worker: 'report-worker', allowed: reportOriginAllowed },
  { worker: 'transfer-worker', allowed: transferOriginAllowed },
];

describe.each(workers)('$worker ALLOWED_ORIGINS (wrangler.toml)', ({ worker, allowed }) => {
  const list = configuredOrigins(worker);

  it('is not empty (an empty list allows any origin)', () => {
    expect(list.trim()).not.toBe('');
  });

  it('allows the production domain and the portals', () => {
    for (const o of ['https://printempire.eu', 'https://www.printempire.eu', 'https://games.crazygames.com', 'https://game-cdn.poki.com', 'https://x.poki-gdn.com']) {
      expect(allowed(o, list), o).toBe(true);
    }
  });

  it('rejects look-alikes, other schemes and hosts that are not ours', () => {
    for (const o of [
      'https://printempire.eu.evil.com', 'https://evilprintempire.eu', 'https://staging.printempire.eu',
      'http://printempire.eu', 'https://printempire.eu:8443', 'https://crazygames.com.evil.io',
      'https://maciejostrowskiit.github.io', 'null',
    ]) {
      expect(allowed(o, list), o).toBe(false);
    }
    expect(allowed(null, list)).toBe(false);
  });

  it('lists our own domain explicitly, without a wildcard', () => {
    expect(list.split(',').map(s => s.trim())).not.toContain('*.printempire.eu');
  });
});
