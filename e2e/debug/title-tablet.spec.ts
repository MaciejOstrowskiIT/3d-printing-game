import { expect } from '@playwright/test';
import { createState } from '../../src/core/state';
import { serialize } from '../../src/core/save';
import { GAME_KEY } from '../../src/platform/Platform';
import { test } from '../helpers';

const LANDSCAPE_TABLETS = [
  ['1280×800', { width: 1280, height: 800 }],
  ['1180×820', { width: 1180, height: 820 }],
  ['Pad 7 (1067×620)', { width: 1067, height: 620 }],
] as const;

for (const lang of ['pl', 'en'] as const) {
  for (const [label, viewport] of LANDSCAPE_TABLETS) {
    test(`first-launch title fits without scrolling on ${label} (${lang})`, async ({ page, isMobile }) => {
      test.skip(isMobile, 'Landscape tablet checks run in the desktop project');
      await page.setViewportSize(viewport);
      await page.addInitScript(l => {
        localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: l, mute: true }));
      }, lang);
      await page.goto('/#debug');
      await expect(page.locator('.title-screen')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);

      const m = await page.evaluate(() => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const rect = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
        const brand = rect('.title-brand');
        const menu = rect('.title-menu');
        const h1 = rect('.title-box h1');
        const tagline = rect('.tagline');
        const offer = rect('.tut-offer');
        const actions = rect('.title-actions');
        const play = rect('.title-actions .pbtn');
        const settings = rect('.title-settings');
        const badge = rect('.alpha-badge');
        const overlaps = (a: DOMRect, b: DOMRect) =>
          a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        const offerStyle = getComputedStyle(document.querySelector('.tut-offer')!);
        return {
          vw,
          vh,
          scrollW: document.documentElement.scrollWidth,
          clientW: document.documentElement.clientWidth,
          scrollH: document.documentElement.scrollHeight,
          clientH: document.documentElement.clientHeight,
          sideBySide: menu.left >= brand.right - 1,
          h1InView: h1.top >= 0 && h1.bottom <= vh,
          taglineInView: tagline.top >= 0 && tagline.bottom <= vh,
          offerInView: offer.top >= 0 && offer.bottom <= vh,
          playInView: play.top >= 0 && play.bottom <= vh,
          settingsInView: settings.top >= 0 && settings.bottom <= vh,
          badgeClear: !overlaps(badge, h1) && !overlaps(badge, tagline) && !overlaps(badge, menu),
          offerWidthDiff: Math.abs(offer.width - actions.width),
          offerBorder: offerStyle.borderTopStyle,
        };
      });

      expect(m.sideBySide, 'brand and menu should sit side by side').toBe(true);
      expect(m.scrollW, 'no horizontal scroll').toBeLessThanOrEqual(m.clientW + 1);
      expect(m.scrollH, 'no vertical scroll').toBeLessThanOrEqual(m.clientH + 1);
      expect(m.h1InView, 'game title visible above the fold').toBe(true);
      expect(m.taglineInView, 'tagline visible above the fold').toBe(true);
      expect(m.offerInView, 'tutorial offer visible above the fold').toBe(true);
      expect(m.playInView, 'Play button visible above the fold').toBe(true);
      expect(m.settingsInView, 'settings row visible above the fold').toBe(true);
      expect(m.badgeClear, 'ALPHA badge does not overlap title or menu').toBe(true);
      expect(m.offerWidthDiff, 'tutorial offer matches menu width').toBeLessThanOrEqual(1);
      expect(m.offerBorder, 'tutorial offer uses solid border').toBe('solid');
    });
  }
}

test('returning players and portrait phones keep the single-column title layout', async ({ page, isMobile }) => {
  if (!isMobile) {
    await page.setViewportSize({ width: 1280, height: 800 });
    const saved = serialize({ ...createState(), total: 25 }, 1);
    await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [GAME_KEY, saved]);
  }
  await page.goto('/#debug');
  await expect(page.locator('.title-screen')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  const stacked = await page.evaluate(() => {
    const brand = document.querySelector('.title-brand')!.getBoundingClientRect();
    const menu = document.querySelector('.title-menu')!.getBoundingClientRect();
    return menu.top >= brand.bottom - 1;
  });
  expect(stacked).toBe(true);
});
