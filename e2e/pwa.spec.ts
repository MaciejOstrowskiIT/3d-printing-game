import { expect, test } from '@playwright/test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { SAVE_VERSION } from '../src/core/state';

test('Pages app has an installable manifest and starts a game with the network off', async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));

  const cdp = await context.newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  expect(installabilityErrors).toEqual([]);
  await cdp.detach();

  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'Printworks');
  await expect(page.locator('meta[name="mobile-web-app-capable"]')).toHaveAttribute('content', 'yes');

  await context.setOffline(true);
  await page.reload();
  // First visits to these chunks happen after disconnecting. The worker must have cached them at install.
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: 'Polski' }).click();
  await expect(page.getByRole('dialog', { name: 'Ustawienia' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'pl');
  await page.reload();
  await page.getByRole('button', { name: 'Ustawienia', exact: true }).click();
  await page.getByRole('button', { name: 'English' }).click();
  await settings.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Save & load', exact: true }).click();
  await page.getByRole('dialog', { name: 'Save & load' }).getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const dock = page.locator('.dock');
  const print = dock.getByRole('button', { name: 'Print by hand', exact: true });
  await print.click();
  await expect(page.locator('.count .num')).toHaveText(/^[1-9]\d*$/);
  const bounds = await dock.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(667);
});

test('Pages activates a fully precached update offline at the live and staging paths', async ({ context, page, request }) => {
  const worker = await (await request.get('/sw.js')).text();
  const files: string[] = JSON.parse(worker.match(/^const files = (.+);$/m)![1]);
  // Mirror the real build under the deployment paths. Version 2 moves the assets so every URL is new.
  const contents = new Map(await Promise.all(files.map(async file => {
    const response = await request.get('/' + file);
    expect(response.ok(), file).toBe(true);
    return [file, { body: await response.body(), type: response.headers()['content-type'] }] as const;
  })));
  const live = '/3d-printing-game/';
  const staging = live + 'staging/';
  const updated = new Set<string>();
  const server = createServer((req, res) => {
    const path = new URL(req.url!, 'http://localhost').pathname;
    const scope = path.startsWith(staging) ? staging : live;
    const v2 = updated.has(scope);
    const file = path.slice(scope.length) || 'index.html';
    res.setHeader('Cache-Control', 'no-store');
    if (file === 'sw.js') {
      res.setHeader('Content-Type', 'text/javascript');
      res.end(v2 ? worker.replace(/const revision = '[^']+'/, "const revision = 'e2e-update'")
        .replaceAll('"assets/', '"assets/v2/') : worker);
      return;
    }
    const asset = contents.get(v2 ? file.replace(/^assets\/v2\//, 'assets/') : file);
    if (!asset) { res.writeHead(404).end(); return; }
    res.setHeader('Content-Type', asset.type);
    if (v2 && file === 'index.html') {
      res.end(asset.body.toString().replaceAll('./assets/', './assets/v2/')
        .replace('<html ', '<html data-e2e-revision="2" '));
      return;
    }
    res.end(asset.body);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing fixture server port');
    const origin = 'http://127.0.0.1:' + address.port;
    const preview = await context.newPage();
    for (const [tab, scope] of [[page, live], [preview, staging]] as const) {
      await tab.goto(origin + scope);
      await tab.waitForFunction(path => navigator.serviceWorker.controller?.scriptURL.endsWith(path + 'sw.js'), scope);
      await expect(tab.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    }
    await expect(preview).toHaveTitle(/^STAGING/);

    for (const [tab, scope] of [[preview, staging], [page, live]] as const) {
      updated.add(scope);
      await tab.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())?.update(); });
      const reload = tab.getByRole('button', { name: 'New version – reload' });
      await expect(reload).toBeVisible();
      await context.setOffline(true);
      const navigation = tab.waitForEvent('framenavigated');
      await reload.click();
      await navigation;
      await expect(tab.locator('html')).toHaveAttribute('data-e2e-revision', '2');
      await expect(tab.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
      await tab.getByRole('button', { name: 'Statistics', exact: true }).click();
      await expect(tab.getByRole('dialog', { name: 'Statistics' })).toBeVisible();
      if (scope === staging) {
        await page.reload();
        await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
        await expect(page.locator('html')).not.toHaveAttribute('data-e2e-revision');
      }
      await context.setOffline(false);
    }
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test('Pages displays a styled reload button when an update is waiting', async ({ page, isMobile }) => {
  await page.addInitScript(() => {
    const workers = new EventTarget();
    const registration = new EventTarget();
    Object.defineProperty(navigator, 'serviceWorker', {
      value: Object.assign(workers, {
        controller: {},
        register: async () => Object.assign(registration, {
          update: async () => {},
          waiting: {
            postMessage: (message: string) => { document.documentElement.dataset.workerMessage = message; },
          },
        }),
      }),
    });
  });
  await page.goto('/');
  const banner = page.locator('.pages-update');
  const reload = banner.getByRole('button', { name: 'New version – reload' });
  await expect(reload).toBeVisible();
  await expect(reload).toHaveCSS('min-height', '44px');
  await expect(banner).toHaveCSS('position', 'fixed');
  await expect(banner).toHaveCSS('bottom', isMobile ? '94px' : '16px');
  await reload.click();
  await expect(page.locator('html')).toHaveAttribute('data-worker-message', 'activate-update');
});

for (const viewport of [null, { width: 844, height: 390 }]) {
  test(`Pages title install hint appears without moving the title menu${viewport ? ' (short landscape)' : ''}`, async ({ page }) => {
    if (viewport) await page.setViewportSize(viewport);
    await page.addInitScript(save => {
      localStorage.setItem('drukarnia-v3', JSON.stringify(save));
      localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true }));
    }, { v: SAVE_VERSION, goal: 2, total: 120 });
    await page.goto('/');
    const continueButton = page.getByRole('button', { name: 'Continue', exact: true });
    await expect(continueButton).toBeFocused();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const hint = page.getByRole('button', { name: 'Install the game: works offline, starts in one tap' });
    // Headless Chromium may never fire the real event; a synthetic one goes through the same listener.
    if (!await hint.isVisible()) {
      const before = await continueButton.boundingBox();
      await page.evaluate(() => {
        const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
          prompt: async () => {},
          userChoice: Promise.resolve({ outcome: 'dismissed' }),
        });
        window.dispatchEvent(event);
      });
      await expect(hint).toBeVisible();
      expect(await continueButton.boundingBox()).toEqual(before);
    }
    await expect(continueButton).toBeFocused();
    // Dismissing hands focus back to Continue instead of dropping it on the body.
    await page.getByRole('button', { name: 'Dismiss install offer' }).click();
    await expect(hint).toBeHidden();
    await expect(continueButton).toBeFocused();
  });
}

test('Pages manifest ships maskable icon, description, screenshots and precaches them', async ({ request }) => {
  const manifestRes = await request.get('/manifest.webmanifest');
  expect(manifestRes.status()).toBe(200);
  const manifest = await manifestRes.json() as {
    description?: string;
    orientation?: string;
    icons: { src: string; sizes: string; type: string; purpose?: string }[];
    screenshots: { src: string; sizes: string; type: string; form_factor?: string }[];
  };

  expect(manifest.description?.trim().length).toBeGreaterThan(20);
  expect(manifest.orientation).toBe('any');
  expect(manifest.icons.some(i => i.purpose === 'maskable')).toBe(true);
  expect(manifest.icons.some(i => i.purpose === 'any')).toBe(true);

  const formFactors = new Set(manifest.screenshots.map(s => s.form_factor));
  expect(formFactors.has('narrow')).toBe(true);
  expect(formFactors.has('wide')).toBe(true);

  const listedAssets = [...manifest.icons, ...manifest.screenshots];
  for (const asset of listedAssets) {
    const res = await request.get('/' + asset.src);
    expect(res.status(), asset.src).toBe(200);
    expect(res.headers()['content-type']?.split(';')[0].trim(), asset.src).toBe(asset.type);
  }

  const worker = await (await request.get('/sw.js')).text();
  const precache: string[] = JSON.parse(worker.match(/^const files = (.+);$/m)![1]);
  for (const asset of listedAssets) {
    expect(precache, asset.src).toContain(asset.src);
  }
});
