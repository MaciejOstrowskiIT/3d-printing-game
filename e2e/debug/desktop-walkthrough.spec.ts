import { expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadStage, type Stage } from '../fixtures';
import { audit } from '../walkthroughAudit';
import { test } from '../helpers';

/** Walks through every screen on a desktop (1280×800 and 1920×1080, light and dark): a screenshot of each in
 *  e2e/out/desktop/<size>-<theme>/ and an audit in findings.json next to them. Asserts only the hard rules (no
 *  horizontal scroll, nothing wider than the screen, no layout shift while idle); the rest is reported.
 *  Opt in: `DESKTOP_WALK=1 npx playwright test --project=chromium-qa-desktop-walk` (it takes a few minutes). */

interface Finding { screen: string; kind: string; detail: string }

for (const size of [{ width: 1280, height: 800 }, { width: 1920, height: 1080 }]) {
  for (const dark of [false, true]) {
    test(`every screen at ${size.width}×${size.height}, ${dark ? 'dark' : 'light'} theme`, async ({ page }, info) => {
      test.setTimeout(240_000);
      await page.setViewportSize(size);
      const dir = `e2e/out/desktop/${size.width}-${dark ? 'dark' : 'light'}`;
      mkdirSync(dir, { recursive: true });
      const findings: Finding[] = [];
      let n = 0;
      const shot = async (screen: string) => {
        n++;
        const label = `${String(n).padStart(2, '0')}-${screen}`;
        await page.waitForTimeout(250);
        await page.screenshot({ path: `${dir}/${label}.png`, fullPage: !(await page.locator('dialog[open]').count()) });
        for (const f of await page.evaluate(audit, { taps: false })) findings.push({ screen: label, ...f });
        const before = await page.evaluate(() => document.documentElement.scrollHeight);
        await page.waitForTimeout(1500);
        const after = await page.evaluate(() => document.documentElement.scrollHeight);
        if (Math.abs(after - before) > 2) findings.push({ screen: label, kind: 'layout-shift', detail: `page height ${before} → ${after} within 1.5 s` });
      };
      const step = async (screen: string, run: () => Promise<void>) => {
        try { await run(); await shot(screen); } catch (e) { findings.push({ screen, kind: 'could-not-open', detail: String((e as Error).message).split('\n')[0] }); }
      };
      const click = (selector: string) => page.locator(selector).filter({ visible: true }).first().click({ timeout: 4000 });
      const closeAll = async () => { await page.keyboard.press('Escape'); await page.mouse.move(size.width - 5, size.height - 5); await page.waitForTimeout(250); };
      const open = async (stage: Stage, extra: Record<string, unknown> = {}) => {
        await page.goto('about:blank');
        await page.goto('/#debug');
        await page.waitForFunction(() => Boolean(window.__drk));
        await loadStage(page, stage);
        if (Object.keys(extra).length) await page.evaluate(x => { window.__drk!.load(JSON.stringify({ ...window.__drk!.state(), ...x })); }, extra);
        await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' });
        await page.waitForTimeout(400);
      };

      await step('title', async () => { await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' }); await page.goto('/'); await expect(page.locator('.title-screen, .hud').first()).toBeVisible(); });
      for (const stage of ['garage', 'workshop', 'factory'] as const) {
        await open(stage);
        await step(`${stage}-workshop`, async () => {});
        for (const [pop, name] of [['funds', 'funds'], ['fil', 'filament'], ['stock', 'stock'], ['notif', 'notifications']] as const) {
          await step(`${stage}-hud-${name}`, async () => { await click(`[data-pop=${pop}]`); await expect(page.locator('.hud-pop')).toBeVisible(); });
          await closeAll();
        }
      }
      await open('research');
      await step('research-tree', async () => { await click('.tabR'); });
      await step('achievements', async () => { await click('.tabA'); });
      await open('workshop');
      await step('stats-dialog', async () => { await click('.side .settings button >> text=/Statistics|Statystyki/'); });
      await closeAll();
      await step('settings-dialog', async () => { await click('.side .settings button >> text=/Settings|Ustawienia/'); });
      await closeAll();
      await open('space');
      await step('space', async () => {});
      await open('space', { end: true });
      await step('end-screen', async () => { await expect(page.locator('.end, .run-summary, .end-screen').first()).toBeVisible(); });

      writeFileSync(`${dir}/findings.json`, JSON.stringify(findings, null, 2));
      await info.attach('findings', { body: JSON.stringify(findings, null, 2), contentType: 'application/json' });
      const hard = findings.filter(f => f.kind === 'horizontal-scroll' || f.kind === 'beyond-screen' || f.kind === 'layout-shift');
      expect(hard, 'horizontal overflow or layout shift on a screen').toEqual([]);
    });
  }
}
