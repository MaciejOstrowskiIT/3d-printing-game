import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

/** @typedef {{ file: string, imports?: string[], dynamicImports?: string[], css?: string[], assets?: string[] }} Chunk */

const dir = process.argv[2] ?? 'dist';
/** @type {Record<string, Chunk>} */
const manifest = JSON.parse(readFileSync(join(dir, '.vite/manifest.json'), 'utf8'));
const entry = 'index.html';
const locales = { en: 'src/content/i18n/en.ts', pl: 'src/content/i18n/pl.ts' };
const rawLimit = 468 * 1024;
const gzipLimit = 166 * 1024;

/** @param {string[]} roots @param {boolean} [includeDynamic] */
function graph(roots, includeDynamic = false) {
  const pending = [...roots];
  const visited = new Set();
  const files = new Set();
  for (const key of pending) {
    if (visited.has(key)) continue;
    visited.add(key);
    const chunk = manifest[key];
    if (!chunk) throw new Error(`Missing Pages manifest entry: ${key}`);
    for (const file of [chunk.file, ...(chunk.css ?? []), ...(chunk.assets ?? [])]) files.add(file);
    pending.push(...(chunk.imports ?? []));
    if (includeDynamic) pending.push(...(chunk.dynamicImports ?? []));
  }
  return files;
}

/** @param {Iterable<string>} files */
function sizes(files) {
  let raw = 0;
  let gzip = 0;
  for (const file of files) {
    const bytes = readFileSync(join(dir, file));
    raw += bytes.byteLength;
    // Each asset is its own HTTP response. Fonts are already compressed.
    gzip += file.endsWith('.woff2') ? bytes.byteLength : gzipSync(bytes).byteLength;
  }
  return { raw, gzip };
}

const shell = graph([entry]);
console.log(`Pages JavaScript limits: ${rawLimit} bytes raw (468 KiB), ${gzipLimit} bytes gzip (166 KiB)`);
const initial = new Set(shell);
for (const [lang, locale] of Object.entries(locales)) {
  const files = graph([entry, locale]);
  const javascript = [...files].filter(file => file.endsWith('.js'));
  if (!javascript.length) throw new Error('No initial Pages JavaScript found');
  const { raw, gzip } = sizes(javascript);
  console.log(`Pages JavaScript (${lang}): ${raw} bytes raw, ${gzip} bytes gzip`);
  if (raw > rawLimit || gzip > gzipLimit) {
    console.error(`Pages JavaScript exceeds the bundle budget (${lang}).`);
    process.exitCode = 1;
  }
  const total = sizes([entry, ...files]);
  console.log(`Pages initial graph (${lang}, all CSS-referenced fonts): ${total.raw} bytes raw, ${total.gzip} bytes gzip + WOFF2`);
  for (const file of files) initial.add(file);
}

for (const file of [...graph([entry], true)].sort()) {
  if (shell.has(file)) continue;
  const { raw, gzip } = sizes([file]);
  const label = initial.has(file) ? 'startup by locale' : 'on demand';
  console.log(`Pages chunk (${label}) ${file}: ${raw} bytes raw, ${gzip} bytes gzip`);
}
