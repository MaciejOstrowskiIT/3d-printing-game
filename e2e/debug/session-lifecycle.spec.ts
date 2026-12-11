import { expect, type Page } from '@playwright/test';
import { seededRng } from '../../src/core/ctx';
import { FX_MAX_ACTIVE } from '../../src/ui/fxPlan';
import workshop from '../../promo/states/workshop.json' with { type: 'json' };
import { expectHealthy, test } from '../helpers';

const clockStart = new Date('2026-02-03T12:00:00Z');

async function start(page: Page, url = '/#debug') {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: clockStart });
  await page.clock.pauseAt(new Date(+clockStart + 1000));
  await page.route(url => url.searchParams.has('_clock'), route => route.fulfill({ status: 200 }));
  await page.addInitScript({ content: `Math.random = (${seededRng.toString()})(1);` });
  await page.goto(url);
  await expect.poll(() => page.evaluate(() => Boolean(window.__drk))).toBe(true);
}

async function loadWorkshop(page: Page) {
  await page.evaluate(save => window.__drk!.load(save), { ...workshop, ord: null, ordT: 1, fil: 1_000_000 });
  await page.clock.runFor(200);
}

const play = (page: Page) => page.evaluate(() => window.__drk!.state().play);

async function setHidden(page: Page, hidden: boolean) {
  // Keep the browser foregrounded so Chromium cannot hide a leak by throttling background timers.
  await page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

function trackIntervals() {
  const browserWindow: Window = window;
  const active = new Set<number>();
  const start = browserWindow.setInterval.bind(browserWindow);
  const stop = browserWindow.clearInterval.bind(browserWindow);
  const publish = () => { document.documentElement.dataset.activeIntervals = String(active.size); };
  browserWindow.setInterval = (...args) => {
    const id = start(...args);
    active.add(id);
    publish();
    return id;
  };
  browserWindow.clearInterval = id => { active.delete(id ?? 0); publish(); stop(id); };
}

test.describe('session lifecycle', () => {
  test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || !isMobile, 'Mobile Chromium QA');
  test.use({ viewport: { width: 375, height: 667 } });

  test('keeps DOM nodes and listeners bounded in ten simulated minutes of idle play', async ({ context, page }, testInfo) => {
    test.slow();
    await start(page);
    await loadWorkshop(page);
    const cdp = await context.newCDPSession(page);
    await page.evaluate(() => {
      const counts = document.documentElement.dataset;
      counts.fxSpawned = counts.toastsShown = '0';
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        const animation = animate.call(this, frames, options);
        // Playwright advances JS time but not the native Web Animations timeline.
        // Shorten the native animation so coins continue to finish during accelerated play.
        if (this.matches('.fx-p')) animation.playbackRate = 40;
        return animation;
      };
      new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches('.fx-p')) counts.fxSpawned = String(Number(counts.fxSpawned) + 1);
          if (node.matches('.note-toast') || node.querySelector('.note-toast')) {
            counts.toastsShown = String(Number(counts.toastsShown) + 1);
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
    });
    const before = await play(page);
    const samples = [];
    for (let minute = 1; minute <= 10; minute++) {
      // Advance in one-second steps so the ordinary ticker, rendering and toast timers
      // all run, without replaying every animation frame or triggering offline catch-up.
      for (let second = 0; second < 60; second++) await page.clock.fastForward(1000);
      await cdp.send('HeapProfiler.collectGarbage');
      const dom = await cdp.send('Memory.getDOMCounters');
      const visual = await page.evaluate(() => ({
        particles: document.querySelectorAll('.fx-p').length,
        visibleToasts: document.querySelectorAll('.note-toast').length,
        fxSpawned: Number(document.documentElement.dataset.fxSpawned),
        toastsShown: Number(document.documentElement.dataset.toastsShown),
      }));
      samples.push({ minute, ...dom, ...visual });
      expect(visual.particles).toBeLessThanOrEqual(FX_MAX_ACTIVE);
      expect(visual.visibleToasts).toBeLessThanOrEqual(3);
    }
    await testInfo.attach('session-counters.json', { body: JSON.stringify(samples, null, 2), contentType: 'application/json' });
    const first = samples[0], last = samples[samples.length - 1];
    console.log(JSON.stringify({
      first, last,
      peakNodes: Math.max(...samples.map(sample => sample.nodes)),
      peakListeners: Math.max(...samples.map(sample => sample.jsEventListeners)),
    }));
    expect(await play(page) - before).toBeCloseTo(600, 0);
    expect(last.fxSpawned - first.fxSpawned, 'coin effects stay active after warming up').toBeGreaterThan(FX_MAX_ACTIVE);
    expect(last.toastsShown - first.toastsShown, 'new notifications arrive after warming up').toBeGreaterThanOrEqual(3);
    for (const sample of samples.slice(1)) {
      expect(sample.documents).toBe(first.documents);
      // Allow story/card/toast changes in the same workshop view. Count nodes retained after GC,
      // so removed UI that remains held by a listener still counts against the budget.
      expect(sample.nodes).toBeLessThanOrEqual(first.nodes + 100);
      expect(sample.jsEventListeners).toBeLessThanOrEqual(first.jsEventListeners + 24);
    }
    await expectHealthy(page);
  });

  test('stops the simulation and clears active effects while hidden', async ({ page }) => {
    // Install after Playwright's virtual clock and before the application schedules its timers.
    await page.route(url => url.searchParams.has('perf'), async route => {
      const response = await route.fetch();
      const html = (await response.text()).replace('<head>', `<head><script>(${trackIntervals.toString()})();</script>`);
      await route.fulfill({ response, body: html });
    });
    await start(page, '/?perf=1#debug');
    await loadWorkshop(page);
    await page.clock.runFor(450);
    const particles = page.locator('.fx-p');
    expect(await particles.count()).toBeGreaterThan(0);
    const intervals = () => page.evaluate(() => Number(document.documentElement.dataset.activeIntervals));
    expect(await intervals()).toBeGreaterThan(0);
    await setHidden(page, true);
    await page.clock.runFor(100);
    const hiddenAt = await play(page);
    const printedAtHide = await page.evaluate(() => window.__drk!.state().total);
    await page.evaluate(() => window.__perf!.start());
    await page.clock.runFor(3000);
    expect(await play(page)).toBe(hiddenAt);
    expect(await page.evaluate(() => window.__drk!.state().total)).toBe(printedAtHide);
    expect(await particles.count()).toBe(0);
    expect(await intervals()).toBe(0);
    expect(await page.evaluate(() => window.__perf!.finish().ticks)).toEqual([]);

    await setHidden(page, false);
    // Catch-up advances production on return; active playtime only advances on visible ticks.
    expect(await page.evaluate(() => window.__drk!.state().total)).toBeGreaterThan(printedAtHide);
    expect(await play(page)).toBe(hiddenAt);
    await page.clock.runFor(500);
    expect(await play(page)).toBeGreaterThan(hiddenAt);
    expect(await intervals()).toBeGreaterThan(0);
    await expectHealthy(page);
  });

  test('pauses tutorial step advance and spotlight polling while hidden', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Tutorial', exact: true }).evaluate(button => (button as HTMLElement).click());
    await page.clock.runFor(100);
    const step = page.locator('.tut');
    await expect(step).toHaveAttribute('data-step', 'print');
    const targetMeasures = () => page.evaluate(() => Number(document.documentElement.dataset.tutorialMeasures));
    await page.locator('.dock .pbtn').evaluate(button => {
      const data = document.documentElement.dataset;
      data.tutorialMeasures = '0';
      const measure = button.getBoundingClientRect.bind(button);
      button.getBoundingClientRect = () => {
        data.tutorialMeasures = String(Number(data.tutorialMeasures) + 1);
        return measure();
      };
    });
    await page.clock.runFor(300);
    expect(await targetMeasures()).toBeGreaterThan(0);
    await page.evaluate(() => window.__drk!.act('print'));
    await page.clock.runFor(150); // The completed step has scheduled its 700 ms advance.
    await expect(page.locator('.tut-spot')).toHaveClass(/\bok\b/);
    await setHidden(page, true);
    await page.clock.runFor(100);
    const before = await targetMeasures();
    const playBefore = await play(page);
    await page.clock.runFor(3000);
    await expect(step).toHaveAttribute('data-step', 'print');
    expect(await targetMeasures()).toBe(before);
    expect(await play(page)).toBe(playBefore);

    await setHidden(page, false);
    expect(await play(page)).toBe(playBefore); // No offline production during a paused lesson.
    await page.clock.runFor(950);
    await expect(step).toHaveAttribute('data-step', 'sell');
    await expectHealthy(page);
  });
});
