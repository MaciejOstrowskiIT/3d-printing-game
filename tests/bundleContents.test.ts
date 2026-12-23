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

  const contents = [html, ...result.output.flatMap(file => file.type === 'chunk' ? [file.code] : [])].join('\n');
  const css = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(match => match[1]).join('\n');
  expect(css.match(/\.pages-update\s*button\s*\{/g) ?? []).toHaveLength(pages ? 1 : 0);
  expect(result.output.some(file => file.fileName === 'manifest.webmanifest')).toBe(pages);
  expect(result.output.some(file => file.fileName === 'sw.js')).toBe(pages);
  expect(contents.includes('activate-update')).toBe(pages);
  expect(contents.includes('Unlock all + liftoff')).toBe(menu);
  expect(contents.includes('.debug-row')).toBe(menu);
  expect(contents.includes('__drk')).toBe(hook);
  expect(contents.includes('advanceBot')).toBe(hook);

  if (!pages) {
    expect(result.output.map(file => file.fileName)).toEqual(['index.html']);
    expect(html).toContain('data:font/woff2;base64,');
    return;
  }

  expect(html).toMatch(/<script[^>]+src="\.\/assets\/index-[\w-]+\.js"/);
  expect(html).not.toContain('data:font/woff2;base64,');
  const chunks = result.output.filter(file => file.type === 'chunk');
  expect(chunks.filter(file => file.isDynamicEntry).map(file => file.name).sort()).toEqual(['PlayerDialogs', 'ShopDialog', 'en', 'pl', 'presetData', 'tree']);
  const worker = result.output.find(file => file.fileName === 'sw.js');
  const precache = String(worker?.type === 'asset' ? worker.source : '').match(/^const files = (.+);$/m);
  expect(JSON.parse(precache?.[1] ?? '[]').sort()).toEqual(result.output.map(file => file.fileName)
    .filter(file => file !== 'sw.js' && file !== '.vite/manifest.json').sort());
  expect(result.output.filter(file => file.fileName.endsWith('.woff2'))).toHaveLength(10);
}, 20_000);
