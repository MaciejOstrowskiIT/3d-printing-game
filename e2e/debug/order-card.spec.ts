import { expect, type Page } from '@playwright/test';
import { BAL } from '../../src/content/balance';
import { createState, type GameState } from '../../src/core/state';
import { test } from '../helpers';

const offer = { n: 1250, got: 0, time: 90, left: 90, offer: BAL.orderOffer, acc: false, c: 6, pay: 25000 };
/** A day far in the future: the page reports today's date every 30 s, and an earlier day never replaces the order. */
const DAY = 99_999;
const dord = { day: DAY, n: 120, pay: 500, c: 1, done: false };
const shop = (over: Partial<GameState>): GameState => ({ ...createState(), goal: 4, fil: 1e6, total: 1000, today: DAY, dday: DAY, dstreak: 2, dbest: 2, dord, ...over });

/** Every state of both rows: the card must keep one height through all of them. */
const STATES: [string, Partial<GameState>][] = [
  ['offer, daily to do', { ord: offer }],
  ['urgent offer', { ord: { ...offer, offer: 8 } }],
  ['accepted, daily ready', { ord: { ...offer, acc: true, got: 400, left: 70 }, inv: 1e4 }],
  ['empty, daily done', { ord: null, ordT: 50, dstreak: 3, dbest: 3, dord: { ...dord, done: true } }],
  ['empty, no daily yet', { ord: null, ordT: 0, dord: null, dday: 0 }],
  ['streak rescue offered', { ord: null, dstreak: 0, dbest: 4, dord: { ...dord, rescueStreak: 4 } }],
];

async function load(page: Page, state: GameState) {
  await page.evaluate(save => window.__drk!.load(save), state);
}

/** The card's height. Its position is not compared: loading a save can change the phone side panel above it. */
const box = (page: Page) => page.locator('.orders-card').evaluate(e => ({ height: Math.round(e.getBoundingClientRect().height) }));

for (const { locale, accept, hint } of [
  { locale: 'pl-PL', accept: 'Przyjmij', hint: 'Nowe figurki trafiają najpierw do zamówienia' },
  { locale: 'en-US', accept: 'Accept', hint: 'New figurines go to the order first' },
]) {
  test.describe(locale, () => {
    test.use({ locale });

    test('the Orders card is first in the Workshop, on screen, and keeps one height in every state', async ({ page, isMobile }) => {
      await page.goto('/#debug');
      await page.waitForFunction(() => Boolean(window.__drk));
      await page.evaluate(() => document.fonts.ready);
      await load(page, shop({ ord: offer }));
      const card = page.locator('.orders-card');
      await expect(card).toBeVisible();
      await expect(card).toBeInViewport({ ratio: 1 });
      await expect(card).toHaveCount(1);
      if (isMobile) {
        // On a phone it is the first content of the page, above the side panel and the HUD chips.
        const top = await card.evaluate(e => e.getBoundingClientRect().top);
        expect(top).toBeLessThan(120);
        const firstCard = await page.evaluate(() => [...document.querySelectorAll('.card, .side, .hud')]
          .filter(e => e.getClientRects().length > 0)
          .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0]?.classList.contains('orders-card'));
        expect(firstCard).toBe(true);
        // Sales is a dialog over the page: the card stays where it is underneath and after it closes.
        await page.locator('.dock').getByRole('button', { name: locale === 'pl-PL' ? 'Sprzedaż' : 'Sales', exact: true }).click();
        await expect(page.locator('dialog.sales-dialog[open]')).toBeVisible();
        await expect(card).toHaveCount(1);
        await page.keyboard.press('Escape');
        await expect(page.locator('dialog.sales-dialog[open]')).toHaveCount(0);
        await expect(card).toBeInViewport({ ratio: 1 });
      } else {
        expect(await page.locator('.workshop-layout').evaluate(e => e.firstElementChild?.classList.contains('orders-card'))).toBe(true);
      }
      const first = await box(page);

      for (const [name, state] of STATES) {
        await load(page, shop(state));
        await expect(card.locator('.ord-row').first(), name).toBeVisible();
        expect(await box(page), name).toEqual(first);
      }
    });

    test('accepting an offer keeps the card height', async ({ page }) => {
      await page.goto('/#debug');
      await page.waitForFunction(() => Boolean(window.__drk));
      await load(page, shop({ ord: offer }));
      const card = page.locator('.orders-card');
      const acceptButton = card.getByRole('button', { name: accept, exact: true });
      await expect(acceptButton).toBeVisible();
      const height = () => card.evaluate(element => element.getBoundingClientRect().height);
      const before = await height();

      await acceptButton.click();
      await expect(card.locator('.ord-row.accepted')).toBeVisible();
      await expect(acceptButton).toHaveCount(0);
      expect(await card.locator('.ord-row.accepted').textContent()).toContain(hint);
      expect(await height()).toBe(before);
    });

    test('completing an order moves the client note to the notification panel without changing card height', async ({ page }) => {
      await page.goto('/#debug');
      await page.waitForFunction(() => Boolean(window.__drk));
      await load(page, shop({ ord: { ...offer, n: 100, c: 2 }, inv: 500, clients: {}, clientNote: null }));
      const card = page.locator('.orders-card');
      const acceptButton = card.getByRole('button', { name: accept, exact: true });
      await expect(acceptButton).toBeVisible();
      const before = await box(page);

      await acceptButton.click();
      await expect(card.locator('.ord-row.empty')).toBeVisible();
      await expect(card.locator('.story')).toHaveCount(0);
      expect(await box(page)).toEqual(before);

      await page.locator('.hud-notif .chip').click();
      // The game keeps running, so another client's note may have arrived meanwhile: any story note will do.
      await expect(page.locator('.hud-pop.pop-notif .ev.story').first()).toBeVisible();
    });
  });
}

for (const width of [360, 393]) {
  test(`phone ${width}px shows all special order details without overflow and keeps one height`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/#debug');
    await page.waitForFunction(() => Boolean(window.__drk));
    await page.evaluate(() => document.fonts.ready);
    const base = { mdls: ['fig', 'bust'], clients: { dentist: { rep: 2, done: 2, maxed: false } } };
    await load(page, shop({ ...base, ord: { ...offer, c: 2 } }));

    const card = page.locator('.orders-card');
    const special = card.locator('.ord-row.special');
    await expect(special.locator('.ord-l1 b')).toBeVisible();
    await expect(special.locator('.ord-rep')).toBeVisible();
    await expect(special.locator('.ord-sum')).toBeVisible();
    await expect(special.locator('.ord-models')).toBeVisible();
    await expect(special.locator('.countdown')).toBeVisible();
    expect(await special.locator('.ord-sum').textContent()).toContain('fig.');
    expect(await special.locator('.ord-sum').textContent()).toContain('90 s');
    const offerBox = await box(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    await load(page, shop({ ...base, ord: { ...offer, c: 2, acc: true, got: 300, left: 60 } }));
    await expect(special.locator('.ord-sum')).toBeVisible();
    expect(await special.locator('.ord-sum').textContent()).toContain('fig.');
    expect(await box(page)).toEqual(offerBox);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

test('a click on the New order toast scrolls to the Orders card instead of opening the panel', async ({ page }) => {
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  // The offer arrives while the player is on another tab (Achievements).
  await load(page, shop({ ord: null, ordT: 0.2, tab: 'a' }));
  await expect(page.locator('.orders-card')).toHaveCount(0);
  await page.evaluate(() => window.__drk!.step(0.5));
  const toast = page.locator('.note-toast', { hasText: /New order/ });
  await expect(toast).toBeVisible();
  // Let it finish sliding in: a click on a moving toast is retried with the page scrolled to other spots, which can bring
  // the HUD into the toast's strip on a phone, where the toast hides until the bar moves on (#540).
  await toast.evaluate(e => Promise.all(e.getAnimations().map(a => a.finished)));
  await toast.click();
  await expect(page.locator('.orders-card')).toBeInViewport();
  await expect(page.locator('.hud-pop.pop-notif')).toHaveCount(0);
});
