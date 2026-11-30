import { expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadStage, type Stage } from '../fixtures';
import { test } from '../helpers';

/** Walks through every screen on an iPhone SE (375×667): saves a screenshot of each to e2e/out/iphone-se/<browser>/
 *  and an audit of what looks broken to e2e/out/iphone-se/<browser>/findings.json. Asserts only the hard rules
 *  (no horizontal scroll, nothing wider than the screen); tap targets and clipped text are reported. */

interface Finding { screen: string; kind: string; detail: string }

/** Runs in the page: the things the issue asks to check, found by measuring. */
function audit() {
  const out: { kind: string; detail: string }[] = [];
  const W = window.innerWidth;
  const doc = document.documentElement;
  if (doc.scrollWidth > W + 1) out.push({ kind: 'horizontal-scroll', detail: `scrollWidth ${doc.scrollWidth} > ${W}` });
  const name = (e: Element) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '') +
    ' "' + (e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 24) + '"';
  const visible = (e: Element) => {
    const r = e.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const cs = getComputedStyle(e);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0';
  };
  const modal = document.querySelector('dialog[open]');
  const scope: ParentNode = modal ?? document;
  for (const e of scope.querySelectorAll('button, a[href], input, select, summary, [role=button], [role=tab]')) {
    if (!visible(e) || (e as HTMLButtonElement).disabled) continue;
    if (e.closest('[inert]') || (!modal && document.querySelector('dialog[open]')?.contains(e) === false && false)) continue;
    const r = e.getBoundingClientRect();
    if (r.right < 0 || r.left > W) continue;
    if (e instanceof HTMLInputElement && (e.type === 'checkbox' || e.type === 'radio') && e.closest('label')) continue; // the label is the target
    if (Math.max(r.width, r.height) < 24 || Math.min(r.width, r.height) < 44 && Math.max(r.width, r.height) < 44) out.push({ kind: 'small-target', detail: `${name(e)} ${Math.round(r.width)}×${Math.round(r.height)}` });
    else if (r.height < 44 && r.width < 44) out.push({ kind: 'small-target', detail: `${name(e)} ${Math.round(r.width)}×${Math.round(r.height)}` });
    else if (r.height < 40) out.push({ kind: 'short-target', detail: `${name(e)} ${Math.round(r.width)}×${Math.round(r.height)}` });
  }
  for (const e of scope.querySelectorAll('*')) {
    if (!(e instanceof HTMLElement) || !visible(e) || e.closest('svg') || e.matches('.sr-only')) continue;
    const r = e.getBoundingClientRect();
    // Chip rows that scroll sideways on purpose (research branches) may extend past the screen.
    const scrolls = (() => { for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth) return true; return false; })();
    if (r.right > W + 1 && r.left < W && !scrolls) out.push({ kind: 'beyond-screen', detail: `${name(e)} right ${Math.round(r.right)}` });
    const cs = getComputedStyle(e);
    if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && /hidden|clip/.test(cs.overflowX) && cs.textOverflow !== 'ellipsis' && !e.matches('.meter, .meter *')) {
      out.push({ kind: 'clipped-text', detail: `${name(e)} content ${e.scrollWidth} > box ${e.clientWidth}` });
    }
  }
  // Fixed bars covering the content: the HUD and the dock must not overlap each other.
  const hud = document.querySelector('.hud')?.getBoundingClientRect(), dock = document.querySelector('.dock')?.getBoundingClientRect();
  if (hud && dock && hud.bottom > dock.top) out.push({ kind: 'hud-over-dock', detail: `hud bottom ${Math.round(hud.bottom)} > dock top ${Math.round(dock.top)}` });
  return out;
}

test.describe('iPhone SE walkthrough', () => {
  test.skip(({ viewport }) => viewport?.width !== 375, 'iPhone SE projects only');
  test.setTimeout(180_000);

  for (const dark of [false, true]) {
    test(`every screen, ${dark ? 'dark' : 'light'} theme`, async ({ page, browserName }, info) => {
      const dir = `e2e/out/iphone-se/${browserName}-${dark ? 'dark' : 'light'}`;
      mkdirSync(dir, { recursive: true });
      const findings: Finding[] = [];
      let n = 0;
      const shot = async (screen: string) => {
        n++;
        const label = `${String(n).padStart(2, '0')}-${screen}`;
        await page.waitForTimeout(250);
        await page.screenshot({ path: `${dir}/${label}.png`, fullPage: !(await page.locator('dialog[open]').count()) });
        for (const f of await page.evaluate(audit)) findings.push({ screen: label, ...f });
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
      await step('garage-settings', async () => { await tap('.menu-list button >> nth=1'); });
      await closeDialog();
      await open('workshop');
      await step('workshop-production', async () => { await tap('.dock .tab >> nth=0'); });
      await step('workshop-sales', async () => { await tap('.dock .tab >> nth=1'); });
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
      await step('factory-sales', async () => { await tap('.dock .tab >> nth=1'); });
      await open('research');
      await step('research-workshop', async () => { await tap('.dock .tab >> nth=0'); });
      await step('research-tree', async () => { await tap('.dock .tab >> nth=2'); }); // the Print button is not a .tab
      await step('achievements', async () => { await tap('.dock .menu-btn'); await tap('.menu-list button >> nth=0'); });
      await step('save-dialog', async () => { await tap('.dock .menu-btn'); await tap('.menu-list button >> nth=2'); });
      await closeDialog();
      // The report button only exists where a bug reporter is configured; skip it elsewhere.
      await step('report-dialog', async () => { await tap('.dock .menu-btn'); await expect(page.locator('.menu-list button')).toHaveCount(4, { timeout: 1000 }); await tap('.menu-list button >> nth=3'); });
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
