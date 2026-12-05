import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const html = readFileSync('dist/index.html', 'utf8');
const javascript = [...html.matchAll(/<script\b[^>]*\stype="module"[^>]*>([\s\S]*?)<\/script>/g)]
  .map(match => match[1])
  .join('\n');

if (!javascript.trim()) {
  throw new Error('No inline module JavaScript found in dist/index.html');
}

const rawBytes = Buffer.byteLength(javascript);
const gzipBytes = gzipSync(javascript).byteLength;
const rawLimit = 468 * 1024;
const gzipLimit = 166 * 1024;

console.log(`Pages JavaScript raw: ${rawBytes} bytes (limit ${rawLimit} bytes, 468 KiB)`);
console.log(`Pages JavaScript gzip: ${gzipBytes} bytes (limit ${gzipLimit} bytes, 166 KiB)`);

if (rawBytes > rawLimit || gzipBytes > gzipLimit) {
  console.error('Pages JavaScript exceeds the bundle budget.');
  process.exitCode = 1;
}
