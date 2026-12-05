import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173';
const qaBaseURL = 'http://127.0.0.1:4174';
const debugSpecs = ['**/debug/*.spec.ts', '**/e2e/layout.spec.ts'];
const playthroughSpec = '**/playthrough.spec.ts';
const walkthroughSpec = '**/iphone-se-walkthrough.spec.ts';
const desktopWalkSpec = '**/desktop-walkthrough.spec.ts';
const qaSpecs = [...debugSpecs, playthroughSpec];
// The desktop walkthrough is opt-in (DESKTOP_WALK=1): it takes minutes and is a report more than a guard.
const skipWalks = [walkthroughSpec, desktopWalkSpec];
const desktop = devices['Desktop Chrome'];
const mobile = { ...desktop, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const ci = Boolean(process.env.CI);
// Deploy shards download both builds. Local runs and the standalone nightly workflow build their own copies.
const prebuilt = process.env.PLAYWRIGHT_PREBUILT === '1';

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/out',
  forbidOnly: ci,
  // A known flaky spec (#322) must not block the release deploy at random: CI retries a failed test twice.
  retries: ci ? 2 : 0,
  // CI prints failures inline on the PR and keeps an HTML report for the uploaded artifact.
  reporter: ci ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL, locale: 'en-US', trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium-desktop', testIgnore: qaSpecs, use: desktop },
    { name: 'chromium-mobile', testIgnore: qaSpecs, use: mobile },
    { name: 'chromium-qa-desktop', testMatch: qaSpecs, testIgnore: skipWalks, use: { ...desktop, baseURL: qaBaseURL } },
    { name: 'chromium-qa-mobile', testMatch: debugSpecs, testIgnore: skipWalks, use: { ...mobile, baseURL: qaBaseURL } },
    // The iPhone SE walkthrough (#233) runs in WebKit and Chromium at the SE size; run it with
    // `WEBKIT=1 npx playwright test --project=webkit-qa-iphone-se --project=chromium-qa-iphone-se`.
    // WebKit is not installed in CI (`npx playwright install webkit` to run it locally): opt in with WEBKIT=1.
    ...(process.env.WEBKIT ? [{ name: 'webkit-qa-iphone-se', testMatch: walkthroughSpec, use: { ...devices['iPhone SE (3rd gen)'], baseURL: qaBaseURL } }] : []),
    ...(process.env.DESKTOP_WALK ? [{ name: 'chromium-qa-desktop-walk', testMatch: desktopWalkSpec, use: { ...desktop, baseURL: qaBaseURL } }] : []),
    { name: 'chromium-qa-iphone-se', testMatch: walkthroughSpec, use: { ...desktop, viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL: qaBaseURL } },
  ],
  webServer: [
    {
      command: `${prebuilt ? '' : 'npm run build && '}npm run preview -- ${prebuilt ? '--outDir dist-e2e ' : ''}--host 127.0.0.1 --port 4173 --strictPort`,
      url: baseURL,
      stdout: 'pipe',
    },
    {
      command: `${prebuilt ? '' : 'npm run build:qa && '}npm run preview -- --mode qa --outDir dist-qa --host 127.0.0.1 --port 4174 --strictPort`,
      url: qaBaseURL,
      stdout: 'pipe',
    },
  ],
});
