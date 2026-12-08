import { expect } from '@playwright/test';
import { createState } from '../../src/core/state';
import { test } from '../helpers';

// #458: the ALPHA badge (normal and ?debug) must not overlap the HUD tabs, their .dot or any sidebar control.
const VIEWPORTS = [
  [834, 1194], [1024, 768], [1180, 700], [1280, 800], [1920, 1080], [3840, 2160],
] as const;



type Box = { l: number; t: number; r: number; b: number };

function overlap(a: Box, b: Box) {
  const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
  const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
  return w > 0 && h > 0 ? w * h : 0;
}

for (const [width, height] of VIEWPORTS) {
  for (const debug of [false, true]) {
    test(`ALPHA badge overlaps no HUD tab or sidebar control at ${width}x${height}${debug ? ' (?debug)' : ''}`, async ({ page }, info) => {
      test.skip(info.project.use.isMobile === true, 'tablet/desktop layout runs in the desktop project');
      await page.setViewportSize({ width, height });
      await page.goto(debug ? '/?debug#debug' : '/#debug');
      await page.waitForFunction(() => Boolean(window.__drk));
      await page.evaluate(save => window.__drk!.load(JSON.stringify(save)), {
        ...createState(), goal: 1, total: 15, zl: 500, fil: 1000, brkT: 9999, ordT: 9999, tab: 'w',
      });
      const badge = page.locator('.alpha-badge');
      await expect(badge).toBeVisible();

      for (const scroll of [0, 400]) {
        await page.evaluate(y => window.scrollTo(0, y), scroll);
        const result = await page.evaluate(() => {
          const box = (e: Element) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
          const badgeEl = document.querySelector('.alpha-badge')!;
          const b = box(badgeEl);
          const targets = [...document.querySelectorAll('.hud .tabs, .tab .dot, .side button, .side a, .side input, .side select')]
            .filter(e => e.getBoundingClientRect().width > 0)
            .map(e => ({ name: e.className || e.tagName, box: box(e) }));
          return { b, targets };
        });
        for (const t of result.targets) {
          expect(overlap(result.b, t.box), `${t.name} at scrollTop ${scroll}`).toBe(0);
        }
      }
    });
  }
}
