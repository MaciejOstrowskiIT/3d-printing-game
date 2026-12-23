import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module used by the GitHub workflow
import { CHECKS, differences, manifestOf, runChecks } from '../scripts/prod-monitor.mjs';

describe('production monitor', () => {
  it('records every built file, hidden folders included, with forward-slash paths', () => {
    const dir = mkdtempSync(join(tmpdir(), 'monitor-'));
    mkdirSync(join(dir, 'assets'));
    mkdirSync(join(dir, '.vite'));
    writeFileSync(join(dir, 'index.html'), '<html>');
    writeFileSync(join(dir, 'assets', 'index-abc.js'), 'game()');
    writeFileSync(join(dir, '.vite', 'manifest.json'), '{}');
    const m = manifestOf(dir);
    expect(Object.keys(m)).toEqual(['.vite/manifest.json', 'assets/index-abc.js', 'index.html']);
    expect(m['index.html']).toMatch(/^[0-9a-f]{64}$/);
  });

  it('reports a changed file and a missing file, and nothing when production equals the build', () => {
    const built = { 'index.html': 'a', 'assets/x.js': 'b', 'sw.js': 'c' };
    expect(differences(built, { ...built })).toEqual([]);
    expect(differences(built, { 'index.html': 'a', 'assets/x.js': 'tampered', 'sw.js': null })).toEqual(['assets/x.js', 'sw.js']);
  });

  it('fails a check only after every attempt failed, and names it', async () => {
    let flaky = 0;
    const problems = await runChecks([
      { name: 'flaky', run: async () => (++flaky < 3 ? 'HTTP 503' : null) },
      { name: 'down', run: async () => 'HTTP 502' },
      { name: 'dns', run: async () => { throw new Error('getaddrinfo ENOTFOUND'); } },
      { name: 'fine', run: async () => null },
    ], 3, 0);
    expect(flaky).toBe(3);
    expect(problems).toEqual(['down: HTTP 502', 'dns: getaddrinfo ENOTFOUND']);
  });

  it('watches the game, its redirects, staging, both workers, stats and certificates', () => {
    expect(CHECKS.map((c: { name: string }) => c.name)).toEqual([
      'game', 'www redirect', 'http redirect', 'staging', 'report worker', 'transfer worker', 'stats',
      'certificate printempire.eu', 'certificate staging',
    ]);
  });
});
