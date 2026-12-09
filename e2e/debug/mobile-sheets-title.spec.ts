import { expect, type Page } from '@playwright/test';
import workshop from '../../promo/states/workshop.json' with { type: 'json' };
import { consentTexts as consentEn } from '../../src/content/i18n/en/consent';
import { consentTexts as consentPl } from '../../src/content/i18n/pl/consent';
import { createState } from '../../src/core/state';
import { serialize } from '../../src/core/save';
import { GAME_KEY } from '../../src/platform/Platform';
import { expectHealthy, test } from '../helpers';

const PANELS = ['funds', 'fil', 'stock', 'notif'] as const;
const CONSENT_TEXTS = { pl: consentPl, en: consentEn } as const;

async function waitForLayout(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  });
}

async function loadWorkshop(page: Page) {
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(s => window.__drk!.load(s), JSON.stringify({ ...workshop, brk: 1, fails: workshop.fails + 1 }));
  await waitForLayout(page);
}

async function scrollAppTo(page: Page, top: number | 'stick-hud') {
  await page.evaluate(target => {
    const app = document.querySelector<HTMLElement>('.app')!;
    if (target === 'stick-hud') {
      const hud = document.querySelector('.hud')!;
      const z = Number(document.documentElement.style.getPropertyValue('--ui-scale') || '1');
      app.scrollTop += (hud.getBoundingClientRect().top - app.getBoundingClientRect().top) / z;
    } else {
      app.scrollTop = target;
    }
  }, top);
  await waitForLayout(page);
}

async function expectSheetClear(page: Page, id: (typeof PANELS)[number]) {
  const panel = page.locator(`.hud-pop.pop-${id}`);
  await expect(panel).toBeVisible();
  await waitForLayout(page);

  const m = await page.evaluate(sel => {
    const p = document.querySelector(sel)!.getBoundingClientRect();
    const hud = document.querySelector('.hud')!.getBoundingClientRect();
    const dock = document.querySelector('.dock')!.getBoundingClientRect();
    const pbtn = document.querySelector('.dock .pbtn')?.getBoundingClientRect() ?? null;
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      pTop: p.top,
      pBottom: p.bottom,
      pLeft: p.left,
      pRight: p.right,
      hudBottom: hud.bottom,
      dockTop: dock.top,
      pbtnTop: pbtn?.top ?? dock.top,
    };
  }, `.hud-pop.pop-${id}`);

  expect(m.pLeft, `${id}: left inside viewport`).toBeGreaterThanOrEqual(-1);
  expect(m.pRight, `${id}: right inside viewport`).toBeLessThanOrEqual(m.vw + 1);
  expect(m.pTop, `${id}: never overlaps .hud`).toBeGreaterThanOrEqual(m.hudBottom - 0.5);
  expect(m.pBottom, `${id}: never overlaps .dock`).toBeLessThanOrEqual(m.dockTop + 0.5);
  expect(m.pBottom, `${id}: clears raised Print! button`).toBeLessThanOrEqual(m.pbtnTop + 1);
  expect(m.dockTop - m.pBottom, `${id}: sits close above .dock without excess gap`).toBeLessThanOrEqual(40);
  await expect(panel.getByRole('button', { name: 'Close panel', exact: true })).toBeInViewport();
}

const HUD_CASES = [
  ['360×640 at 100%', { width: 360, height: 640 }, 100],
  ['375×667 at 100%', { width: 375, height: 667 }, 100],
  ['375×667 at 120%', { width: 375, height: 667 }, 120],
  ['768×1024 at 100%', { width: 768, height: 1024 }, 100],
] as const;

for (const [label, viewport, scale] of HUD_CASES) {
  test(`mobile HUD sheets never overlap .hud or .dock on ${label}`, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Mobile HUD sheet layout check');
    await page.setViewportSize(viewport);
    await page.addInitScript(s => {
      if (s === 100) localStorage.removeItem('drukarnia-ui-scale');
      else localStorage.setItem('drukarnia-ui-scale', String(s));
      localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true }));
    }, scale);
    await loadWorkshop(page);

    for (const mode of ['top', 'scrolled'] as const) {
      for (const id of PANELS) {
        await scrollAppTo(page, mode === 'top' ? 0 : 'stick-hud');
        await page.locator(`.hud [data-pop="${id}"]`).click();
        await expectSheetClear(page, id);
        await page.locator(`.hud-pop.pop-${id} .pop-x`).click();
        await expect(page.locator('.hud-pop')).toHaveCount(0);
      }
    }
    await expectHealthy(page);
  });
}

const PORTRAIT_PHONES = [
  ['360×640', { width: 360, height: 640 }],
  ['375×667', { width: 375, height: 667 }],
] as const;

for (const lang of ['pl', 'en'] as const) {
  for (const [label, viewport] of PORTRAIT_PHONES) {
    for (const variant of ['tut-offer', 'consent'] as const) {
      test(`first-launch title fits above the fold on ${label} (${lang}, ${variant})`, async ({ page, isMobile }) => {
        test.skip(!isMobile, 'Portrait phone title layout check');
        await page.setViewportSize(viewport);
        await page.addInitScript(l => {
          localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: l, mute: true }));
        }, lang);
        await page.goto('/#debug');
        await expect(page.locator('.title-screen')).toBeVisible();

        if (variant === 'tut-offer') {
          await expect(page.locator('.tut-offer')).toBeVisible();
        } else {
          // QA builds have no Umami host configured, so render the exact ConsentNotice structure
          // in place of .tut-offer to measure the real first-launch consent layout.
          const txt = CONSENT_TEXTS[lang];
          await page.evaluate(t => {
            const offer = document.querySelector('.tut-offer');
            const section = document.createElement('section');
            section.className = 'consent';
            section.setAttribute('role', 'region');
            section.innerHTML =
              `<h2>${t.consentTitle}</h2>` +
              `<p>${t.consentText}</p>` +
              `<div class="consent-actions">` +
              `<button type="button" class="consent-btn">${t.consentAllow}</button>` +
              `<button type="button" class="consent-btn">${t.consentDeny}</button>` +
              `</div>` +
              `<p class="hint">${t.consentLater}</p>`;
            offer?.replaceWith(section);
          }, txt);
          await expect(page.locator('.consent')).toBeVisible();
        }
        await waitForLayout(page);

        const m = await page.evaluate(() => {
          const vh = window.innerHeight;
          const rect = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
          const box = rect('.title-box');
          const h1 = rect('.title-box h1');
          const play = rect('.title-actions .pbtn');
          const badge = rect('.alpha-badge');
          const overlaps = (a: DOMRect, b: DOMRect) =>
            a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          return {
            scrollY: window.scrollY,
            scrollW: document.documentElement.scrollWidth,
            clientW: document.documentElement.clientWidth,
            h1InView: h1.top >= 0 && h1.bottom <= vh,
            playInView: play.top >= 0 && play.bottom <= vh,
            badgeOverlapsBox: overlaps(badge, box),
          };
        });

        expect(m.scrollY, 'page is not scrolled').toBe(0);
        expect(m.scrollW, 'no horizontal overflow').toBeLessThanOrEqual(m.clientW + 1);
        expect(m.h1InView, 'h1 fits inside viewport').toBe(true);
        expect(m.playInView, 'Play / Graj button fits inside viewport').toBe(true);
        expect(m.badgeOverlapsBox, '.alpha-badge does not overlap .title-box').toBe(false);
        await expectHealthy(page);
      });
    }
  }
}

test('returning-player portrait title keeps the standard portrait layout', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Portrait phone returning-player check');
  await page.setViewportSize({ width: 375, height: 667 });
  const saved = serialize({ ...createState(), total: 25 }, 1);
  await page.addInitScript(([k, v]) => {
    localStorage.setItem(k, v);
    localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true }));
  }, [GAME_KEY, saved]);
  await page.goto('/#debug');
  await expect(page.locator('.title-screen')).toBeVisible();
  await waitForLayout(page);

  const m = await page.evaluate(() => {
    const box = document.querySelector('.title-box')!;
    const pic = document.querySelector('.title-pic')!.getBoundingClientRect();
    const brand = document.querySelector('.title-brand')!.getBoundingClientRect();
    const menu = document.querySelector('.title-menu')!.getBoundingClientRect();
    return {
      isFirst: box.classList.contains('title-first'),
      picWidth: pic.width,
      stacked: menu.top >= brand.bottom - 1,
    };
  });

  expect(m.isFirst, 'returning player does not get .title-first').toBe(false);
  expect(m.picWidth, 'returning player keeps full-size title graphic').toBeGreaterThan(200);
  expect(m.stacked, 'returning player stays single-column').toBe(true);
  await expectHealthy(page);
});

test('landscape tablet first-launch title keeps two-column layout (#447)', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Landscape tablet check runs in desktop project');
  await page.setViewportSize({ width: 1067, height: 620 });
  await page.addInitScript(() => {
    localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true }));
  });
  await page.goto('/#debug');
  await expect(page.locator('.title-screen')).toBeVisible();
  await waitForLayout(page);

  const m = await page.evaluate(() => {
    const brand = document.querySelector('.title-brand')!.getBoundingClientRect();
    const menu = document.querySelector('.title-menu')!.getBoundingClientRect();
    return {
      sideBySide: menu.left >= brand.right - 1,
      scrollH: document.documentElement.scrollHeight,
      clientH: document.documentElement.clientHeight,
    };
  });

  expect(m.sideBySide, 'landscape tablet keeps two columns').toBe(true);
  expect(m.scrollH, 'landscape tablet fits without scrolling').toBeLessThanOrEqual(m.clientH + 1);
  await expectHealthy(page);
});
