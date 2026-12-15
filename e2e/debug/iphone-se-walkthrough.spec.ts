import { expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadStage, type Stage } from '../fixtures';
import { audit } from '../walkthroughAudit';
import { test } from '../helpers';

/** Walks through every screen on an iPhone SE (375×667): saves a screenshot of each to e2e/out/iphone-se/<browser>/
 *  and an audit of what looks broken to e2e/out/iphone-se/<browser>/findings.json. Asserts only the hard rules
 *  (no horizontal scroll, nothing wider than the screen); tap targets and clipped text are reported. */

interface Finding { screen: string; kind: string; detail: string }


test.describe('iPhone SE walkthrough', () => {
  test.skip(({ viewport }) => viewport?.width !== 375, 'iPhone SE projects only');
  test.setTimeout(180_000);

  for (const dark of [false, true]) {
    // @journey: ~45 s each, run in their own CI jobs (deploy.yml) so the regular shards stay short.
    test(`every screen, ${dark ? 'dark' : 'light'} theme`, { tag: '@journey' }, async ({ page, browserName }, info) => {
      const dir = `e2e/out/iphone-se/${browserName}-${dark ? 'dark' : 'light'}`;
      mkdirSync(dir, { recursive: true });
      const findings: Finding[] = [];
      let n = 0;
      const shot = async (screen: string) => {
        n++;
        const label = `${String(n).padStart(2, '0')}-${screen}`;
        await page.waitForTimeout(250);
        await page.screenshot({ path: `${dir}/${label}.png`, fullPage: !(await page.locator('dialog[open]').count()) });
        for (const f of await page.evaluate(audit, { taps: true })) findings.push({ screen: label, ...f });
        // Layout shift while idle: the main column must not move on its own.
        const before = await page.evaluate(() => document.documentElement.scrollHeight);
        await page.waitForTimeout(1500);
        const after = await page.evaluate(() => document.documentElement.scrollHeight);
        if (Math.abs(after - before) > 2) findings.push({ screen: label, kind: 'layout-shift', detail: `page height ${before} → ${after} within 1.5 s` });
      };
      const step = async (screen: string, run: () => Promise<void>) => {
        try { await run(); await shot(screen); } catch (e) { findings.push({ screen, kind: 'could-not-open', detail: String((e as Error).message).split('\n')[0] }); }
      };
      const tap = (selector: string) => page.locator(selector).first().click({ timeout: 4000 });
      const closeDialog = async () => { if (await page.locator('dialog[open]').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(200); } };
      const open = async (stage: Stage, extra: Record<string, unknown> = {}) => {
        await page.goto('about:blank'); // a hash-only change would keep the old page, without the debug hook
        await page.goto('/#debug');
        await page.waitForFunction(() => Boolean(window.__drk));
        await loadStage(page, stage);
        if (Object.keys(extra).length) await page.evaluate(x => { window.__drk!.load(JSON.stringify({ ...window.__drk!.state(), ...x })); }, extra);
        await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' });
        await page.waitForTimeout(400);
      };

      await step('title', async () => { await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' }); await page.goto('/'); await expect(page.locator('.title-screen, .hud').first()).toBeVisible(); });
      await open('garage');
      await step('garage', async () => {});
      await step('garage-menu', async () => { await tap('.dock .menu-btn'); });
      await step('garage-settings', async () => { await tap('.menu-list button >> nth=2'); });
      await closeDialog();
      await open('workshop');
      await step('workshop-production', async () => { await tap('.dock .tab >> nth=0'); });
      await step('workshop-sales', async () => {
        await tap('.dock [data-tut=sales]');
        await expect(page.locator('dialog.sales-dialog[open]')).toBeVisible();
      });
      await closeDialog();
      for (const [id, name] of [['funds', 'funds'], ['fil', 'filament'], ['stock', 'stock'], ['notif', 'notifications']] as const) {
        await step(`hud-${name}`, async () => {
          const chip = id === 'notif' ? '.chip.notif:visible' : `.chips .chip.has-pop >> nth=${id === 'funds' ? 0 : id === 'fil' ? 1 : 2}`;
          await tap(chip);
          await expect(page.locator('.hud-pop')).toBeVisible();
        });
        await page.keyboard.press('Escape');
        await page.mouse.click(5, 300);
      }
      await open('factory');
      await step('factory-production', async () => { await tap('.dock .tab >> nth=0'); });
      await step('factory-sales', async () => {
        await tap('.dock [data-tut=sales]');
        await expect(page.locator('dialog.sales-dialog[open]')).toBeVisible();
      });
      await closeDialog();
      await open('research');
      await step('research-workshop', async () => { await tap('.dock .tab >> nth=0'); });
      await step('research-tree', async () => { await tap('.dock .tab >> nth=2'); }); // the Print button is not a .tab
      await step('achievements', async () => { await tap('.dock .menu-btn'); await tap('.menu-list button >> nth=0'); });
      await step('save-dialog', async () => { await tap('.dock .menu-btn'); await tap('.menu-list button >> nth=3'); });
      await closeDialog();
      // The report button only exists where a bug reporter is configured; skip it elsewhere.
      await step('report-dialog', async () => { await tap('.dock .menu-btn'); await expect(page.locator('.menu-list button')).toHaveCount(5, { timeout: 1000 }); await tap('.menu-list button >> nth=4'); });
      await closeDialog();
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
});
