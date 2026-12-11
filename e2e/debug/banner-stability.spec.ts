import { expect, type Page } from '@playwright/test';
import { createState } from '../../src/core/state';
import { expectHealthy, test } from '../helpers';

function baseSave(overrides: Record<string, unknown> = {}) {
  return {
    ...createState(),
    goal: 1,
    total: 15,
    inv: 5,
    zl: 500,
    fil: 1000,
    brkT: 9999,
    ordT: 9999,
    tab: 'w',
    ...overrides,
  };
}

async function installClsObserver(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver(list => {
      for (const entry of list.getEntries() as Array<PerformanceEntry & { value: number; hadRecentInput: boolean }>) {
        if (!entry.hadRecentInput) (window as unknown as { __cls: number }).__cls += entry.value;
      }
    }).observe({ type: 'layout-shift', buffered: false });
  });
}

async function readCls(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __cls: number }).__cls ?? 0);
}

async function cardTops(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.content .card')]
      .filter(el => el.getBoundingClientRect().height > 0)
      .map(el => ({ cls: el.className, top: el.getBoundingClientRect().top })),
  );
}

for (const [label, viewport] of [
  ['mobile 390x844', { width: 390, height: 844 }],
  ['desktop 1280x800', { width: 1280, height: 800 }],
] as const) {
  test(`onboarding hint show and dismiss cause 0 px shift on .content .card (${label})`, async ({ page }, info) => {
    const mobile = viewport.width <= 820;
    test.skip(info.project.use.isMobile === true && !mobile, 'desktop viewport runs in desktop project');
    test.skip(info.project.use.isMobile !== true && mobile, 'mobile viewport runs in mobile project');

    await page.setViewportSize(viewport);
    await page.goto('/#debug');
    await page.waitForFunction(() => Boolean(window.__drk));

    // Start with hints already seen so no hint is active yet.
    await page.evaluate(save => window.__drk!.load(JSON.stringify(save)), baseSave({
      hints: { active: null, seen: ['print', 'sell', 'spool', 'printer', 'research'], retired: false },
    }));
    await expect(page.locator('.content .card:visible').first()).toBeVisible();
    await expect(page.locator('.onboarding-hint')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);

    await installClsObserver(page);
    const before = await cardTops(page);
    expect(before.length).toBeGreaterThan(0);

    // Trigger an onboarding hint mid-play (sell hint stays active while goal === 1).
    await page.evaluate(save => window.__drk!.load(JSON.stringify(save)), baseSave({
      hints: { active: 'sell', seen: ['print', 'sell'], retired: false },
    }));
    const hint = page.locator('.onboarding-hint');
    await expect(hint).toBeVisible();

    const whileShown = await cardTops(page);
    expect(whileShown.length).toBe(before.length);
    for (let i = 0; i < before.length; i++) {
      expect(Math.abs(whileShown[i].top - before[i].top), `card ${before[i].cls} while hint shown`).toBeLessThanOrEqual(0.5);
    }

    // Verify hint clears .hud, .dock (on mobile), and stays inside viewport.
    const geometry = await page.evaluate(() => {
      const h = document.querySelector<HTMLElement>('.onboarding-hint')!.getBoundingClientRect();
      const hud = document.querySelector<HTMLElement>('.hud')!.getBoundingClientRect();
      const dock = document.querySelector<HTMLElement>('.dock')?.getBoundingClientRect();
      const pbtn = document.querySelector<HTMLElement>('.dock .pbtn')?.getBoundingClientRect();
      return {
        hint: { top: h.top, bottom: h.bottom, left: h.left, right: h.right },
        hudBottom: hud.bottom,
        dockTop: dock && dock.height > 0 ? Math.min(dock.top, pbtn && pbtn.height > 0 ? pbtn.top : dock.top) : null,
        vw: window.innerWidth,
        vh: window.innerHeight,
      };
    });
    expect(geometry.hint.top).toBeGreaterThanOrEqual(geometry.hudBottom);
    expect(geometry.hint.left).toBeGreaterThanOrEqual(0);
    expect(geometry.hint.right).toBeLessThanOrEqual(geometry.vw);
    expect(geometry.hint.bottom).toBeLessThanOrEqual(geometry.vh);
    if (geometry.dockTop !== null) {
      expect(geometry.hint.bottom).toBeLessThanOrEqual(geometry.dockTop + 0.5);
    }

    // Dismiss the hint and verify cards still do not move.
    await hint.locator('button').click();
    await expect(hint).toHaveCount(0);
    const afterDismiss = await cardTops(page);
    expect(afterDismiss.length).toBe(before.length);
    for (let i = 0; i < before.length; i++) {
      expect(Math.abs(afterDismiss[i].top - before[i].top), `card ${before[i].cls} after hint dismiss`).toBeLessThanOrEqual(0.5);
    }

    expect(await readCls(page), 'CLS during hint show/dismiss').toBeLessThan(0.02);
    await expectHealthy(page);
  });
}

test('completing a goal with unlock causes 0 px shift on mobile while showing toast', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'mobile-only check');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));

  // Goal 0 ("Print 10 figurines") has goal.u; start at 9 figurines so auto-printing finishes it in ~1 s.
  await page.evaluate(save => window.__drk!.load(JSON.stringify(save)), {
    ...createState(),
    goal: 0,
    total: 9,
    inv: 9,
    fil: 1000,
    brkT: 9999,
    ordT: 9999,
    hints: { active: null, seen: ['print', 'sell', 'spool', 'printer', 'research'], retired: false },
  });
  await expect(page.locator('.hud')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  await installClsObserver(page);
  const beforeHudTop = await page.locator('.hud').evaluate(el => el.getBoundingClientRect().top);
  const beforeCards = await cardTops(page);
  expect(beforeCards.length).toBeGreaterThan(0);

  // Wait for Goal 0 to finish and trigger the goal unlock notification toast.
  await expect(page.locator('.note-toast')).toBeVisible({ timeout: 10_000 });
  // In-flow .goal-unlock stays hidden on phones.
  await expect(page.locator('.side .goal .goal-unlock')).toBeHidden();

  const afterHudTop = await page.locator('.hud').evaluate(el => el.getBoundingClientRect().top);
  const afterCards = await cardTops(page);

  expect(Math.abs(afterHudTop - beforeHudTop), '.hud vertical shift on goal unlock').toBeLessThanOrEqual(0.5);
  expect(afterCards.length).toBe(beforeCards.length);
  for (let i = 0; i < beforeCards.length; i++) {
    expect(Math.abs(afterCards[i].top - beforeCards[i].top), `card ${beforeCards[i].cls} shift on goal unlock`).toBeLessThanOrEqual(0.5);
  }
  expect(await readCls(page), 'CLS on mobile goal unlock').toBeLessThan(0.02);
  await expectHealthy(page);
});

test('desktop sidebar still renders .side .goal .goal-unlock', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop-only check');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));

  await page.evaluate(save => window.__drk!.load(JSON.stringify(save)), {
    ...createState(),
    goal: 0,
    total: 9,
    inv: 9,
    fil: 1000,
    brkT: 9999,
    ordT: 9999,
    hints: { active: null, seen: ['print', 'sell', 'spool', 'printer', 'research'], retired: false },
  });
  await expect(page.locator('.side .goal .goal-unlock')).toBeVisible({ timeout: 10_000 });
  await expectHealthy(page);
});

test('becoming eligible for a loan does not shift spool buy buttons in .materials', async ({ page }) => {
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));

  // Start with enough filament so canTakeLoan is false.
  await page.evaluate(save => window.__drk!.load(JSON.stringify(save)), baseSave({
    zl: 0,
    inv: 0,
    fil: 1000,
    hints: { active: null, seen: ['print', 'sell', 'spool', 'printer', 'research'], retired: false },
  }));
  await expect(page.locator('.materials .material-actions .buy').first()).toBeVisible();
  await expect(page.locator('.materials .loan-offer')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);

  await installClsObserver(page);
  const before = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.materials .material-actions .buy')].map(el => el.getBoundingClientRect().top),
  );
  expect(before.length).toBeGreaterThan(0);

  // Drain filament to 0 with 0 funds and 0 stock -> canTakeLoan becomes true.
  await page.evaluate(save => window.__drk!.load(JSON.stringify(save)), baseSave({
    zl: 0,
    inv: 0,
    fil: 0,
    hints: { active: null, seen: ['print', 'sell', 'spool', 'printer', 'research'], retired: false },
  }));
  await expect(page.locator('.materials .loan-offer')).toBeVisible();

  const after = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.materials .material-actions .buy')].map(el => el.getBoundingClientRect().top),
  );
  const loanTop = await page.locator('.materials .loan-offer').evaluate(el => el.getBoundingClientRect().top);
  const lastSpoolBottom = await page.evaluate(() => {
    const btns = [...document.querySelectorAll<HTMLElement>('.materials .material-actions .buy')];
    return Math.max(...btns.map(b => b.getBoundingClientRect().bottom));
  });

  expect(after.length).toBe(before.length);
  for (let i = 0; i < before.length; i++) {
    expect(Math.abs(after[i] - before[i]), `spool buy button #${i} vertical shift`).toBeLessThanOrEqual(0.5);
  }
  expect(loanTop, '.loan-offer sits below spool buttons').toBeGreaterThanOrEqual(lastSpoolBottom - 1);
  expect(await readCls(page), 'CLS when loan offer appears').toBeLessThan(0.02);
  await expectHealthy(page);
});

for (const scale of ['100', '130'] as const) {
  test(`tutorial spotlight stays in-viewport, aligned and clear of .tut-card at 360x640 (${scale}% text scale)`, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'mobile 360x640 tutorial check');
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/');
    if (scale !== '100') {
      await page.evaluate(s => { document.documentElement.dataset.textScale = s; }, scale);
    }
    await expect(page.locator('.tut-offer')).toBeVisible();
    await page.locator('.tut-offer .pbtn').click();
    await expect(page.locator('.tut-card')).toBeVisible();

    const stepIds = ['print', 'sell', 'filament', 'printer', 'chart', 'research', 'out', 'menu'];
    for (const id of stepIds) {
      await expect(page.locator('.tut')).toHaveAttribute('data-step', id, { timeout: 10_000 });
      await expect(page.locator('.tut-spot')).toBeVisible({ timeout: 5_000 });

      // Check immediately (no waiting for the 250ms polling interval) after the step mounts.
      const check = await page.evaluate(() => {
        const spot = document.querySelector<HTMLElement>('.tut-spot')!.getBoundingClientRect();
        const card = document.querySelector<HTMLElement>('.tut-card')!.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const overlapX = Math.min(spot.right, card.right) - Math.max(spot.left, card.left);
        const overlapY = Math.min(spot.bottom, card.bottom) - Math.max(spot.top, card.top);
        return {
          spot: { left: spot.left, top: spot.top, right: spot.right, bottom: spot.bottom, width: spot.width, height: spot.height },
          card: { left: card.left, top: card.top, right: card.right, bottom: card.bottom },
          vw,
          vh,
          overlap: overlapX > 0 && overlapY > 0,
        };
      });

      expect(check.spot.top, `step "${id}" (${scale}%) spot.top >= -8`).toBeGreaterThanOrEqual(-8);
      expect(check.spot.bottom, `step "${id}" (${scale}%) spot.bottom <= vh + 8`).toBeLessThanOrEqual(check.vh + 8);
      expect(check.spot.left, `step "${id}" (${scale}%) spot.left >= -8`).toBeGreaterThanOrEqual(-8);
      expect(check.spot.right, `step "${id}" (${scale}%) spot.right <= vw + 8`).toBeLessThanOrEqual(check.vw + 8);
      expect(check.overlap, `step "${id}" (${scale}%) spot (${JSON.stringify(check.spot)}) overlaps card (${JSON.stringify(check.card)})`).toBe(false);

      // Skip to the next step via the tutorial's "Skip step" button.
      await page.locator('.tut-actions button').first().click();
    }

    await expectHealthy(page);
  });
}
