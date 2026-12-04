import { expect, test } from '@playwright/test';

test('checks the size budget of the release JavaScript bundle', async ({ request, isMobile }, testInfo) => {
  test.skip(isMobile, 'one release build for both viewports');
  const response = await request.get('/');
  expect(response.ok()).toBe(true);
  const html = await response.text();
  const js = [...html.matchAll(/<script\b[^>]*type="module"[^>]*>([\s\S]*?)<\/script>/g)].map(match => match[1]).join('\n');
  expect(js.length).toBeGreaterThan(0);
  const rawBytes = new TextEncoder().encode(js).byteLength;
  const gzip = new Blob([js]).stream().pipeThrough(new CompressionStream('gzip'));
  const gzipBytes = (await new Response(gzip).arrayBuffer()).byteLength;
  const metrics = { rawBytes, gzipBytes };
  console.log(JSON.stringify(metrics));
  await testInfo.attach('bundle-size.json', { body: JSON.stringify(metrics, null, 2), contentType: 'application/json' });
  expect(rawBytes, 'release JavaScript (bytes)').toBeLessThanOrEqual(384 * 1024);
  expect(gzipBytes, 'gzip release JavaScript (bytes)').toBeLessThanOrEqual(136 * 1024);
});
