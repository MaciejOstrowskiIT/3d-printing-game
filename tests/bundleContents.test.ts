import { build } from 'vite';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => vi.unstubAllEnvs());

it.each([
  { mode: 'production', pages: true, menu: true, hook: false },
  { mode: 'crazygames', pages: false, menu: false, hook: false },
  { mode: 'poki', pages: false, menu: false, hook: false },
  { mode: 'qa', pages: false, menu: true, hook: true },
])('ships the expected PWA and debug features in $mode', async ({ mode, pages, menu, hook }) => {
  vi.stubEnv('NODE_ENV', 'production');
  const result = await build({ mode, logLevel: 'silent', build: { write: false } });
  if (!('output' in result)) throw new Error('Expected a single build output');
  const entry = result.output.find(file => file.fileName === 'index.html');
  if (entry?.type !== 'asset' || typeof entry.source !== 'string') throw new Error('Missing built index.html');
  const html = entry.source;

  const css = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(match => match[1]).join('\n');
  expect(css.match(/\.pages-update\s*button\s*\{/g) ?? []).toHaveLength(pages ? 1 : 0);
  expect(result.output.some(file => file.fileName === 'manifest.webmanifest')).toBe(pages);
  expect(result.output.some(file => file.fileName === 'sw.js')).toBe(pages);
  expect(html.includes('activate-update')).toBe(pages);
  expect(html.includes('Unlock all + liftoff')).toBe(menu);
  expect(html.includes('.debug-row')).toBe(menu);
  expect(html.includes('__drk')).toBe(hook);
  expect(html.includes('advanceBot')).toBe(hook);
}, 20_000);
