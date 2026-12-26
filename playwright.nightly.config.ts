import { defineConfig, devices } from '@playwright/test';

// Nightly bot suite (no AI). Separate from playwright.config.ts so `npm run e2e` never picks it up.
//   npm run e2e:nightly                    # local, 4 min per bot
//   NIGHTLY_MINUTES=20 NIGHTLY_PROFILE=chaos NIGHTLY_SEED=20261213 npm run e2e:nightly
// Bots run on the QA build (debug hook, port 4374); save checks run on the release build (port 4373).
const prebuilt = process.env.PW_PREBUILT === '1';
const desktop = devices['Desktop Chrome'];
const mobile = { ...desktop, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const qa = 'http://127.0.0.1:4374';
const prod = 'http://127.0.0.1:4373';

export default defineConfig({
  testDir: './e2e-nightly',
  outputDir: process.env.NIGHTLY_OUT ?? './e2e-nightly/out',
  workers: 2,
  retries: 0,
  // The bot sets its own limit. This one also covers writing the trace after a failure, which does not fit in 30 s.
  timeout: 120_000,
  reporter: [['list'], ['json', { outputFile: process.env.PLAYWRIGHT_JSON_OUTPUT_NAME ?? 'e2e-nightly/out/results.json' }]],
  use: {
    locale: 'en-US',
    // No film strip: over 20 minutes it is 15,000 pictures (700 MB) and the trace was cut off. The DOM snapshots stay.
    trace: { mode: 'retain-on-failure', screenshots: false, snapshots: true, sources: true },
  },
  projects: [
    { name: 'bot-desktop', testMatch: 'bot.spec.ts', use: { ...desktop, baseURL: qa } },
    { name: 'bot-mobile', testMatch: 'bot.spec.ts', use: { ...mobile, baseURL: qa } },
    { name: 'detectors', testMatch: 'detectors.spec.ts', use: { ...desktop } },
    { name: 'save-desktop', testMatch: 'save.spec.ts', use: { ...desktop, baseURL: prod } },
    { name: 'save-mobile', testMatch: 'save.spec.ts', use: { ...mobile, baseURL: prod } },
  ],
  webServer: [
    { command: `${prebuilt ? '' : 'npm run build && '}npm run preview -- --host 127.0.0.1 --port 4373 --strictPort`, url: prod, stdout: 'pipe', timeout: 240_000 },
    { command: `${prebuilt ? '' : 'npm run build:qa && '}npm run preview -- --mode qa --outDir dist-qa --host 127.0.0.1 --port 4374 --strictPort`, url: qa, stdout: 'pipe', timeout: 240_000 },
  ],
});
