import { expect, type Locator, type Page } from '@playwright/test';
import workshop from '../../promo/states/workshop.json' with { type: 'json' };
import { loadStage } from '../fixtures';
import { expectHealthy, test } from '../helpers';

// #316: on a phone the HUD only reaches the top of the screen once the page scrolls, and toasts used to pop up in the
// middle of the screen. Notification toasts belong at the top, achievement toasts right above the dock.

const box = (l: Locator) => l.evaluate(e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
const height = (page: Page) => page.evaluate(() => innerHeight);

const scrollPhone = (page: Page, y: number | 'end') => page.evaluate(v => {
  const app = document.querySelector<HTMLElement>('.app');
  if (app && /auto|scroll/.test(getComputedStyle(app).overflowY)) {
    app.scrollTop = v === 'end' ? app.scrollHeight : Math.max(0, v);
    return;
  }
  scrollTo(0, v === 'end' ? document.documentElement.scrollHeight : Math.max(0, v));
}, y);

// A breakdown that happens after the save loaded is news, so it gets a toast.
async function showBreakdownToast(page: Page, scroll: 'top' | 'end') {
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(s => window.__drk!.load(s), JSON.stringify(workshop));
  if (scroll === 'end') await scrollPhone(page, 'end');
  await page.evaluate(s => window.__drk!.load(s), JSON.stringify({ ...workshop, brk: 1, fails: workshop.fails + 1 }));
}

test.describe('phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'Toast placement is checked on the phone');
  test.use({ viewport: { width: 393, height: 665 } });

  for (const scrolled of [false, true]) {
    test(`a notification toast shows at the top of the screen${scrolled ? ' under the stuck HUD' : ' before the page scrolls'}`, async ({ page }) => {
      await showBreakdownToast(page, scrolled ? 'end' : 'top');
      const toast = page.locator('.note-toast', { hasText: /breakdown/i });
      await expect(toast).toBeVisible();
      const t = await box(toast);
      expect(t.bottom, 'toast in the top quarter of the screen').toBeLessThan((await height(page)) / 3);
      const hud = await box(page.locator('.hud'));
      // Once the HUD is stuck at the top the toast hangs below it and leaves the tiles readable.
      if (hud.top <= 0) expect(t.top).toBeGreaterThanOrEqual(hud.bottom);
      await expectHealthy(page);
    });
  }

  // #540: the toast used to be moved under the HUD from scroll events, a frame behind the scroll, and jumped between two
  // spots. Once the page is still, wherever the scroll stopped, the toast shows and leaves the HUD tiles readable.
  test('a notification toast shows clear of the HUD wherever the scroll stops', async ({ page }) => {
    await showBreakdownToast(page, 'top');
    const toast = page.locator('.note-toast', { hasText: /breakdown/i });
    await expect(toast).toBeVisible();
    const stack = page.locator('.note-toasts');
    const hudTop = await page.evaluate(() => document.querySelector('.hud')!.getBoundingClientRect().top);
    // From the HUD sitting low on the screen, up to where it sticks at the top.
    for (const y of [0, hudTop - 300, hudTop - 200, hudTop - 150, hudTop - 100, hudTop - 50, hudTop, hudTop + 100]) {
      await scrollPhone(page, y);
      await expect(toast, `toast shown at rest at scroll ${Math.round(y)}`).toBeVisible();
      await expect.poll(async () => {
        const t = await box(stack), hud = await box(page.locator('.hud'));
        return Math.min(t.bottom, hud.bottom) - Math.max(t.top, hud.top);
      }, { message: `toast overlaps the HUD at scroll ${Math.round(y)}` }).toBeLessThanOrEqual(0);
    }
  });

  test('a notification toast does not move during a smooth scroll', async ({ page }) => {
    await showBreakdownToast(page, 'top');
    const toast = page.locator('.note-toast', { hasText: /breakdown/i });
    await expect(toast).toBeVisible();
    // Scroll 12 px a frame from the top to the end and read the toast's top every frame.
    const frames = await page.evaluate(() => new Promise<{ t: number; top: number }[]>(done => {
      const app = document.querySelector<HTMLElement>('.app')!;
      const toast = document.querySelector('.note-toasts')!;
      const seen: { t: number; top: number }[] = [];
      const step = (t: number) => {
        seen.push({ t, top: toast.getBoundingClientRect().top });
        if (app.scrollTop + app.clientHeight >= app.scrollHeight - 1 || seen.length > 200) return done(seen);
        app.scrollTop += 12;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }));
    expect(frames.length).toBeGreaterThan(10);
    // The stack may only be placed again once the scroll has paused (120 ms, a slow frame on CI): never between two
    // frames of a running scroll.
    const moves = frames.slice(1).map((f, i) => ({ dt: f.t - frames[i].t, dy: Math.abs(f.top - frames[i].top) }))
      .filter(m => m.dy > 0.5 && m.dt < 120);
    expect(moves, 'toast moved while the page was scrolling').toEqual([]);
  });

  // A toast that arrives while the page is still is shown and can be tapped, on every tab, with one toast or three.
  for (const [width, h] of [[375, 667], [390, 844]] as const) {
    for (const tab of ['w', 'r', 'a'] as const) {
      for (const n of [1, 3]) {
        test(`${n} toast(s) arriving at rest on tab ${tab} at ${width}x${h} are visible and tappable`, async ({ page }) => {
          await page.setViewportSize({ width, height: h });
          await page.goto('/#debug');
          await page.waitForFunction(() => Boolean(window.__drk));
          await loadStage(page, tab === 'r' ? 'research' : 'workshop');
          await page.evaluate(t => { const d = window.__drk!; d.load({ ...d.state(), tab: t }); }, tab);
          // Toasts the load itself raises come a render later; clear them first so only the test's toasts show.
          await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
          await page.evaluate(count => {
            const d = window.__drk!;
            d.clearNotes!();
            for (let i = 0; i < count; i++) d.pushNote!({ icon: '🔔', title: 'Test', body: `Toast #540 ${i + 1}` });
          }, n);
          // The game keeps running, so a real notification may join (or push one of these out of) the stack of three:
          // what counts is how many toasts show, not whose they are.
          const toasts = page.locator('.note-toast');
          await expect.poll(() => toasts.count()).toBeGreaterThanOrEqual(n);
          await expect(page.locator('.note-toasts')).not.toHaveAttribute('data-under-hud', '');
          await expect(toasts.first()).toBeVisible();
          const stack = await box(page.locator('.note-toasts')), hud = await box(page.locator('.hud'));
          expect(Math.min(stack.bottom, hud.bottom) - Math.max(stack.top, hud.top), 'toast stack clear of the HUD').toBeLessThanOrEqual(0);
          await toasts.first().locator('.note-toast-open').click({ trial: true });
        });
      }
    }
  }

  test('an achievement toast shows right above the dock and the Print button', async ({ page }) => {
    await page.goto('/#debug');
    // Loading the research save unlocks a few achievements, so their toast shows.
    await loadStage(page, 'research');
    const toast = page.locator('.toast').first();
    await expect(toast).toBeVisible();
    const t = await box(toast);
    const dockTop = Math.min(...await page.locator('.dock > *').evaluateAll(els => els.map(e => e.getBoundingClientRect().top)));
    expect(t.bottom, 'clear of the dock and the Print button').toBeLessThanOrEqual(dockTop);
    expect(t.bottom, 'right above the dock, not mid-screen').toBeGreaterThan(dockTop - 24);
    await expectHealthy(page);
  });
});
