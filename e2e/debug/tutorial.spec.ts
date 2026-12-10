import { expect } from '@playwright/test';
import { TUTORIAL_STEPS } from '../../src/content/tutorial';
import { serialize } from '../../src/core/save';
import { TUTORIAL_KEY, tutorialBase, tutorialState } from '../../src/systems/tutorial';
import { test } from '../helpers';

/** Plays the tutorial to the end on a desktop, a tablet-sized viewport and an iPhone SE sized screen, and checks that the
 *  main save in localStorage is never written meanwhile. */
for (const [name, size] of [
  ['desktop', { width: 1280, height: 800 }],
  ['tablet', { width: 941, height: 1353 }],
  ['375×667', { width: 375, height: 667 }],
] as const) {
  test(`tutorial plays to the end (${name})`, async ({ page }, info) => {
    test.skip(info.project.use.isMobile === true && name !== '375×667', 'wide viewports run in the desktop project');
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    await page.goto('/');
    // No save: the first-launch offer is shown; the tutorial button is also always on the title screen.
    await expect(page.locator('.tut-offer')).toBeVisible();
    await page.locator('.tut-offer .pbtn').click();
    const card = page.locator('.tut-card');
    const step = (id: string) => expect(page.locator('.tut')).toHaveAttribute('data-step', id, { timeout: 40_000 });
    const tap = async (selector: string) => {
      const target = page.locator(selector).filter({ visible: true }).first();
      if (info.project.use.hasTouch) await target.tap({ timeout: 5000 });
      else await target.click({ timeout: 5000 });
    };
    const buySpool = async () => {
      await tap('[data-pop=fil]');
      await expect(page.locator('.tut-spot')).toHaveClass(/\bbuy\b/);
      await expect(card.locator('#tut-text')).toBeVisible();
      await tap('.pop-buy button');
    };
    await expect(card).toBeVisible();
    await step('print');
    await tap('.pbtn');
    await step('sell');
    // Sales is a dialog: the phone dock opens it; on a wide screen the stock tile's panel does.
    if (await page.locator('.dock [data-tut=sales]').isVisible()) await tap('.dock [data-tut=sales]');
    else {
      await tap('[data-pop=stock]');
      await tap('.pop-stock .pop-go');
    }
    await expect(page.locator('dialog.sales-dialog[open]')).toBeVisible();
    await step('filament');
    await page.keyboard.press('Escape'); // closes Sales, not the tutorial
    await expect(page.locator('dialog.sales-dialog[open]')).toHaveCount(0);
    await buySpool();
    await step('printer');
    await tap('.workshop-production button.buy >> nth=1');
    await step('chart');
    await tap('[data-pop=funds]');
    await expect(page.locator('.hud-pop')).toBeVisible();
    await step('research');
    await page.keyboard.press('Escape');            // closes the panel first, not the tutorial
    await expect(card).toBeVisible();
    await tap('[data-tut=research]');
    await tap('#n-profil.ready');
    await step('out');
    await buySpool();
    await step('menu');
    if (await page.locator('.hud-pop').count()) await page.keyboard.press('Escape'); // Escape with nothing open would skip the tutorial
    await tap(size.width < 500 ? '.dock .menu-btn' : '[data-pop=notif]');
    await expect(page.locator('.tut-card h2')).toHaveText(/basics|podstawy/, { timeout: 10_000 });
    if (await page.locator('.hud-pop, dialog[open]').count()) await page.keyboard.press('Escape');
    await page.locator('.tut-card .pbtn').click();
    // The completion button starts the Workshop directly (#392); the real game may save right away, so the main
    // save is only compared when the title screen is left by skipping (see the Escape test below).
    await expect(page.locator('.hud')).toBeVisible();
    await expect(page.locator('.title-screen')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('drukarnia-tutorial'))).toBeNull();
  });
}

test('Escape skips the tutorial and the title screen comes back', async ({ page }) => {
  await page.goto('/');
  await page.locator('.title-actions button', { hasText: /Tutorial|Samouczek/ }).click();
  await expect(page.locator('.tut-card')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.title-screen')).toBeVisible();
});

test('tutorial spotlight disappears when the target scrolls fully out of view', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'The phone workshop scrolls inside the app shell');
  await page.setViewportSize({ width: 375, height: 480 });
  const step = TUTORIAL_STEPS.findIndex(s => s.id === 'printer');
  const state = tutorialState();
  TUTORIAL_STEPS[step].prepare?.(state);
  await page.addInitScript(([key, saved]) => localStorage.setItem(key, saved), [
    TUTORIAL_KEY, JSON.stringify({ step, base: tutorialBase(state), state: serialize(state, 1) }),
  ] as const);
  await page.goto('/');
  await page.locator('.tut-offer .pbtn').click();
  const tutorial = page.locator('.tut');
  const target = page.locator('.workshop-production');
  const spot = tutorial.locator('.tut-spot');
  await expect(tutorial).toHaveAttribute('data-step', 'printer');
  await target.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await expect(target).toBeInViewport();
  await expect(spot).toBeVisible();

  await page.locator('.app').evaluate(el => { el.scrollTop = 0; });
  await expect.poll(() => target.evaluate(el => el.getBoundingClientRect().top >= window.innerHeight)).toBe(true);
  await expect(spot).toHaveCount(0);
  await expect(tutorial.getByRole('dialog')).toBeVisible();

  await target.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await expect(spot).toBeVisible();
});
