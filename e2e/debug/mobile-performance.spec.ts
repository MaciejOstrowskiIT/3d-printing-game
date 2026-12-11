import { expect, test } from '@playwright/test';
import { seededRng } from '../../src/core/ctx';
import workshop from '../../promo/states/workshop.json' with { type: 'json' };
import space from '../../promo/states/space.json' with { type: 'json' };

const sampleMs = 4000;
// Leave headroom for runner variance and another few cards, while catching a return to per-tick rendering.
const renderBudget = { workshop: 850, space: 500 };
// The p95 of ~40 ticks is the second slowest one, so a shared CI runner can trip a tight limit with one stall (8.1 ms
// seen on CI where the same build measures ~1.3 ms locally at 6x). 12 ms still catches a real per-tick cost regression.
const tickBudgetMs = 12;

// @perf: timing budgets need the runner to itself, so CI runs this spec in its own job with one worker (deploy.yml).
test.describe('mobile performance', { tag: '@perf' }, () => {
  // Both QA projects share Chromium. Use the mobile project with the requested iPhone SE dimensions.
  test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || !isMobile, 'CDP on mobile Chromium only');
  test.use({ viewport: { width: 375, height: 667 } });

  for (const [phase, save] of [['workshop', workshop], ['space', space]] as const) {
    for (const cpu of [4, 6]) {
      test(`${phase} at ${cpu}× CPU throttling`, async ({ page, context }, testInfo) => {
        const cdp = await context.newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
        await page.route(url => url.searchParams.has('_clock'), route => route.fulfill({ status: 200 }));
        await page.addInitScript({ content: `Math.random = (${seededRng.toString()})(1);` });
        await page.addInitScript(save => {
          localStorage.setItem('drukarnia-v3', JSON.stringify({ ...save, ts: 0, serverThrough: 0 }));
          localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true }));
          // Resume immediately when the game's actual title button is mounted. Measure the first
          // game frame rather than Playwright's actionability waits or the time a player takes to tap.
          const resume = new MutationObserver(() => {
            const play = document.querySelector<HTMLButtonElement>('.title-actions .pbtn');
            if (!play || play.disabled) return;
            resume.disconnect();
            play.click();
            requestAnimationFrame(() => requestAnimationFrame(() => {
              if (document.querySelector('.app .hud')) performance.mark('game-interactive');
            }));
          });
          resume.observe(document, { childList: true, subtree: true });
        }, save);
        await page.goto('/?perf=1#debug');
        const interactiveMs = await page.waitForFunction(() => performance.getEntriesByName('game-interactive')[0]?.startTime);
        const ttiMs: number = await interactiveMs.jsonValue();
        const result = await page.evaluate(async duration => {
          window.__perf!.start();
          await new Promise(resolve => setTimeout(resolve, duration));
          return window.__perf!.finish();
        }, sampleMs);
        const ticks = result.ticks.sort((a, b) => a - b);
        const renderCount = Object.values(result.renders).reduce((total, count) => total + count, 0);
        const metrics = {
          phase, cpu,
          tickP95Ms: ticks[Math.ceil(ticks.length * 0.95) - 1],
          tickMaxMs: ticks.at(-1),
          ticks: ticks.length,
          rendersPerSecond: Math.round(renderCount / result.seconds),
          longTasks: result.longTasks.length,
          ttiMs: Math.round(ttiMs),
          busiestComponents: Object.entries(result.renders).sort((a, b) => b[1] - a[1]).slice(0, 10),
        };
        console.log(JSON.stringify(metrics));
        await testInfo.attach('performance.json', { body: JSON.stringify(metrics, null, 2), contentType: 'application/json' });

        expect(ticks.length).toBeGreaterThanOrEqual(20);
        expect(renderCount, 'Preact render hook is active').toBeGreaterThan(0);
        expect(metrics.tickP95Ms, '95th-percentile simulation tick (ms)').toBeLessThanOrEqual(tickBudgetMs);
        expect(metrics.rendersPerSecond, 'component renders per second').toBeLessThanOrEqual(renderBudget[phase]);
      });
    }
  }
});
