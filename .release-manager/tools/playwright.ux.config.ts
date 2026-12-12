import { defineConfig, devices } from '@playwright/test';

// Release Manager UX capture harness. Local QA build only (port 4190, own webServer managed by Playwright).
// Run: npx playwright test -c .release-manager/tools/playwright.ux.config.ts
const baseURL = 'http://127.0.0.1:4190';
export default defineConfig({
  testDir: '.',
  testMatch: /ux-.*\.spec\.ts/,
  outputDir: '../reports/raw/ux/pw-out',
  workers: 4,
  fullyParallel: true,
  retries: 0,
  timeout: 150_000,
  reporter: [['list']],
  use: { baseURL, locale: 'en-US', trace: 'retain-on-failure', ...devices['Desktop Chrome'] },
  webServer: {
    command: 'npm run build:qa && npm run preview -- --mode qa --outDir dist-qa --host 127.0.0.1 --port 4190 --strictPort',
    url: baseURL,
    cwd: '../..',
    timeout: 240_000,
    reuseExistingServer: false,
  },
});
