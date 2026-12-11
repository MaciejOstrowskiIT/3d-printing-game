import { expect, type Page } from '@playwright/test';
import { createState } from '../../src/core/state';
import { loadStage } from '../fixtures';
import { expectHealthy, test, MIN_TAP } from '../helpers';

async function waitForLayout(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

test.describe('attached HUD tab strip (#500)', () => {
  test.skip(({ isMobile }) => isMobile, 'Desktop and tablet HUD tab strip checks');

  for (const [label, viewport] of [
    ['desktop (1280×800)', { width: 1280, height: 800 }],
    ['tablet (834×1194)', { width: 834, height: 1194 }],
  ] as const) {
    test(`tabs form an attached navigation strip with icons and merged active state on ${label}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/#debug');
      await loadStage(page, 'research');
      await page.evaluate(() => {
        const s = window.__drk!.state();
        window.__drk!.load({ ...s, tab: 'w', brk: 0, ord: null });
      });
      await expect(page.locator('.hud .tab.tabW')).toHaveAttribute('aria-selected', 'true');
      await waitForLayout(page);

      const snapshot = () => page.evaluate(() => {
        const hud = document.querySelector<HTMLElement>('.hud')!;
        const chips = document.querySelector<HTMLElement>('.hud .chips')!;
        const tabsRow = document.querySelector<HTMLElement>('.hud-tabs')!;
        const content = document.querySelector<HTMLElement>('.content')!;
        const tabs = [...document.querySelectorAll<HTMLButtonElement>('.hud .tab')];
        const hudRect = hud.getBoundingClientRect();
        const chipsRect = chips.getBoundingClientRect();
        const tabsRowRect = tabsRow.getBoundingClientRect();
        const contentRect = content.getBoundingClientRect();
        const bodyBg = getComputedStyle(document.body).backgroundColor;
        return {
          bodyBg,
          hud: { x: Math.round(hudRect.x), y: Math.round(hudRect.y), width: Math.round(hudRect.width), height: Math.round(hudRect.height), bottom: hudRect.bottom },
          chipsBottom: chipsRect.bottom,
          tabsRowTop: tabsRowRect.top,
          content: { x: Math.round(contentRect.x), width: Math.round(contentRect.width), top: contentRect.top },
          docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          tabs: tabs.map(tab => {
            const r = tab.getBoundingClientRect();
            const cs = getComputedStyle(tab);
            const icon = tab.querySelector<SVGSVGElement>('svg.tab-ico');
            return {
              id: tab.id,
              selected: tab.getAttribute('aria-selected') === 'true',
              hasIcon: Boolean(icon && icon.getBoundingClientRect().width >= 16),
              x: Math.round(r.x),
              y: Math.round(r.y),
              width: Math.round(r.width),
              height: Math.round(r.height),
              bottom: r.bottom,
              scrollOverflow: tab.scrollWidth - tab.clientWidth,
              bg: cs.backgroundColor,
              boxShadow: cs.boxShadow,
            };
          }),
        };
      });

      const initial = await snapshot();
      expect(initial.tabs).toHaveLength(3);
      expect(initial.docOverflow, 'no horizontal overflow').toBeLessThanOrEqual(1);
      // Tab strip sits in its own navigation row below the resource chips, attached to the content panel.
      expect(initial.tabsRowTop).toBeGreaterThanOrEqual(initial.chipsBottom - 1);
      expect(Math.abs(initial.hud.bottom - initial.content.top)).toBeLessThanOrEqual(1);

      for (const tab of initial.tabs) {
        expect(tab.hasIcon, `icon on ${tab.id}`).toBe(true);
        expect(tab.height, `touch target height on ${tab.id}`).toBeGreaterThanOrEqual(MIN_TAP);
        expect(tab.scrollOverflow, `no truncation on ${tab.id}`).toBeLessThanOrEqual(1);
      }

      const active = initial.tabs.find(t => t.selected)!;
      const inactive = initial.tabs.find(t => !t.selected)!;
      expect(active.bg, 'active tab merges with page/content background').toBe(initial.bodyBg);
      expect(active.bg, 'active and inactive tabs have distinct surfaces').not.toBe(inactive.bg);
      expect(active.boxShadow, 'active tab has top accent indicator').not.toBe('none');
      expect(Math.abs(active.bottom - initial.hud.bottom), 'active tab sits flush with HUD bottom border').toBeLessThanOrEqual(1);

      // Measure CLS while navigating across all tabs with keyboard (onTablistKey).
      await page.evaluate(() => {
        (window as unknown as { __tabCls?: number }).__tabCls = 0;
        new PerformanceObserver(list => {
          for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
            if (!entry.hadRecentInput) (window as unknown as { __tabCls: number }).__tabCls += entry.value;
          }
        }).observe({ type: 'layout-shift', buffered: false });
      });

      const workshopTab = page.locator('.hud .tab.tabW');
      await workshopTab.focus();
      await page.keyboard.press('ArrowRight');
      await expect(page.locator('.hud .tab.tabR')).toHaveAttribute('aria-selected', 'true');
      await waitForLayout(page);

      const onResearch = await snapshot();
      expect(onResearch.hud).toEqual(initial.hud);
      expect(onResearch.content).toEqual(initial.content);
      expect(onResearch.tabs.map(({ id, x, y, width, height }) => ({ id, x, y, width, height })))
        .toEqual(initial.tabs.map(({ id, x, y, width, height }) => ({ id, x, y, width, height })));

      await page.keyboard.press('End');
      await expect(page.locator('.hud .tab.tabA')).toHaveAttribute('aria-selected', 'true');
      await page.keyboard.press('Home');
      await expect(workshopTab).toHaveAttribute('aria-selected', 'true');

      const cls = await page.evaluate(() => (window as unknown as { __tabCls?: number }).__tabCls ?? 0);
      expect(cls).toBeLessThan(0.02);
      await expectHealthy(page);
    });
  }

  test('new-content dot stays inside its tab without shifting tab geometry', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/#debug');
    await page.waitForFunction(() => Boolean(window.__drk?.advanceBot));
    await page.evaluate(save => {
      const debug = window.__drk!;
      debug.advanceBot!(0);
      debug.load(save);
    }, { ...createState(), tab: 'r', goal: 5, total: 149, auto: 5, ops: 495, ach: ['first'] });
    await waitForLayout(page);

    const achTab = page.locator('.hud .tab.tabA');
    const before = await achTab.boundingBox();
    await expect(achTab.locator('.new-content-dot')).toHaveCount(0);

    await page.evaluate(() => window.__drk!.step(1));
    const dot = achTab.locator('.new-content-dot');
    await expect(dot).toBeVisible();
    await waitForLayout(page);

    const after = await achTab.boundingBox();
    expect(after).toEqual(before);

    const dotBox = (await dot.boundingBox())!;
    expect(dotBox.x).toBeGreaterThanOrEqual(after!.x);
    expect(dotBox.x + dotBox.width).toBeLessThanOrEqual(after!.x + after!.width);
    expect(dotBox.y).toBeGreaterThanOrEqual(after!.y);
    expect(dotBox.y + dotBox.height).toBeLessThanOrEqual(after!.y + after!.height);
    await expectHealthy(page);
  });
});

test.describe('phone dock unchanged (#500)', () => {
  test.skip(({ isMobile }) => !isMobile, 'Phone dock check');

  test('hides HUD tab strip and keeps space dock navigation buttons unchanged', async ({ page }) => {
    await page.goto('/#debug');
    await loadStage(page, 'space');
    await expect(page.locator('.hud-tabs')).toBeHidden();
    await expect(page.locator('.dock')).toBeVisible();
    await expect(page.locator('.dock svg.tab-ico')).toHaveCount(0);
    await expectHealthy(page);
  });
});
