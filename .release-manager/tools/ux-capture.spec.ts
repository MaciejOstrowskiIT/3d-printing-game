import AxeBuilder from '@axe-core/playwright';
import { test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
import { loadStage, type Stage } from '../../e2e/fixtures';

const OUT = path.resolve(__dirname, '../reports/raw/ux');
const PROBE = path.resolve(__dirname, '../../.claude/skills/rm/templates/layout-probe.js');
const VIEWPORTS = { '360x800': [360, 800], '390x844': [390, 844], '768x1024': [768, 1024], '1366x768': [1366, 768], '1920x1080': [1920, 1080] } as const;
const STAGES: Stage[] = ['garage', 'workshop', 'factory', 'research', 'space'];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
fs.mkdirSync(OUT, { recursive: true });

function wire(page: Page) {
  const errors: string[] = [], failed: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message.slice(0, 300)));
  page.on('requestfailed', r => failed.push(r.url().slice(0, 150) + ' ' + (r.failure()?.errorText ?? '')));
  page.on('response', r => { if (r.status() >= 400) failed.push(r.status() + ' ' + r.url().slice(0, 150)); });
  return { errors, failed };
}
const SEL = ['.hud', '.dock', '.tabs', '.chips', 'main', '.count', '.pbtn', 'dialog[open]'];
const probe = {
  inv: (p: Page) => p.evaluate(() => (window as any).__rmProbe.invariants({ minTarget: 24 })),
  snap: (p: Page) => p.evaluate(s => (window as any).__rmProbe.snapshot(s), SEL),
  diff: (p: Page, a: unknown, b: unknown) => p.evaluate(([x, y]) => (window as any).__rmProbe.diff(x, y, { tolerancePx: 2 }), [a, b]),
  shifts: (p: Page) => p.evaluate(() => (window as any).__rmProbe.shifts()),
};
const trim = (v: any, n = 12) => (Array.isArray(v) ? { count: v.length, sample: v.slice(0, n) } : v);
async function axe(p: Page) {
  const r = await new AxeBuilder({ page: p }).withTags(TAGS).exclude('.alpha-badge').exclude('.gain-float').exclude('.note-toast').analyze();
  return r.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, first: v.nodes[0]?.target.join(' ').slice(0, 120), msg: (v.nodes[0]?.any[0]?.message ?? '').slice(0, 140) }));
}
/** One screen state: screenshot, invariants, axe. Optionally passive 10 s ticking and a movement-after-input diff. */
async function capture(page: Page, tag: string, rec: any, o: { passive?: boolean; shot?: boolean } = {}) {
  await page.waitForTimeout(700);
  const entry: any = { tag };
  entry.invariants = await probe.inv(page).then(trim).catch(e => String(e));
  entry.axe = await axe(page).catch(e => String(e));
  if (o.passive) {
    const a = await probe.snap(page);
    await page.waitForTimeout(10_000);
    const b = await probe.snap(page);
    entry.passiveMoved = await probe.diff(page, a, b);
    entry.invariantsAfter = await probe.inv(page).then(trim).catch(e => String(e));
  }
  if (o.shot !== false) await page.screenshot({ path: path.join(OUT, `${rec.id}__${tag}.png`) });
  rec.states.push(entry);
}
async function visible(page: Page, sel: string) { return page.locator(sel).filter({ visible: true }).first(); }
async function closeAll(page: Page) {
  for (let i = 0; i < 3; i++) {
    const open = await page.locator('dialog[open], .hud-pop').count();
    if (!open) return;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    const x = page.locator('dialog[open] button.x, .hud-pop button[aria-label]').first();
    if (await x.count() && await x.isVisible().catch(() => false)) await x.click({ timeout: 1000 }).catch(() => undefined);
  }
}

for (const [vpName, [w, h]] of Object.entries(VIEWPORTS)) {
  for (const stage of STAGES) {
    test(`screens ${stage} @${vpName}`, async ({ page }) => {
      const rec: any = { id: `${stage}-${vpName}`, stage, viewport: vpName, states: [], steps: [] };
      const { errors, failed } = wire(page);
      await page.setViewportSize({ width: w, height: h });
      await page.addInitScript({ path: PROBE });
      await page.addInitScript(() => localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true, hints: false })));
      await page.goto('/#debug');
      await page.waitForFunction(() => Boolean((window as any).__drk));
      await page.evaluate(() => (window as any).__rmProbe.start());
      await capture(page, 'title', rec, { shot: stage === 'garage' });
      await loadStage(page, stage);
      await page.waitForTimeout(800);
      await capture(page, 'main', rec, { passive: true });
      try {
        // Input movement: click Print/ first visible tab and compare anchors.
        const before = await probe.snap(page);
        const print = await visible(page, 'button:has-text("Print")');
        if (await print.count()) { await print.click({ timeout: 2000 }).catch(() => undefined); await page.waitForTimeout(700); }
        rec.afterPrintMoved = await probe.diff(page, before, await probe.snap(page));
      } catch (e) { rec.steps.push('print: ' + e); }
      // Tabs (desktop/tablet tablist or phone dock).
      for (const name of ['Research', 'Achievements']) {
        try {
          const b = page.getByRole('tab', { name: new RegExp('^' + name) }).filter({ visible: true }).first();
          const dock = page.locator('.dock button', { hasText: new RegExp('^' + name) }).filter({ visible: true }).first();
          const target = (await b.count()) ? b : dock;
          if (!(await target.count()) || (await target.isDisabled())) { rec.steps.push(`${name}: not reachable`); continue; }
          await target.click({ timeout: 2000 });
          await capture(page, `tab-${name}`, rec);
        } catch (e) { rec.steps.push(`${name}: ${String(e).slice(0, 100)}`); }
      }
      await page.evaluate(() => (window as any).__drk.act?.('tab', 'w')).catch(() => undefined);
      const wtab = page.getByRole('tab', { name: /^(Workshop|Production)/ }).filter({ visible: true }).first();
      if (await wtab.count()) await wtab.click().catch(() => undefined);
      // HUD pops, menu sheet, dialogs.
      for (const [name, sel] of [['pop-funds', '.chips .chip.has-pop'], ['pop-stock', '[data-pop=stock]'], ['pop-notif', '.chip.notif']] as const) {
        try {
          const el = await visible(page, sel);
          if (!(await el.count())) { rec.steps.push(name + ': absent'); continue; }
          await el.click({ timeout: 2000 });
          await capture(page, name, rec);
          await closeAll(page);
        } catch (e) { rec.steps.push(`${name}: ${String(e).slice(0, 100)}`); await closeAll(page); }
      }
      for (const [name, open, dialogName] of [['menu', '.menu-btn:visible, button:has-text("Menu"):visible', 'menu'], ['settings', null, 'Settings']] as const) {
        try {
          if (name === 'menu') {
            const m = await visible(page, '.menu-btn, button[aria-haspopup=dialog]:has-text("Menu"), .hud button:has-text("Menu")');
            if (!(await m.count())) { rec.steps.push('menu: absent'); continue; }
            await m.click({ timeout: 2000 });
            await capture(page, 'menu', rec);
            const s = page.locator('dialog[open] .menu-list button', { hasText: /Settings/ }).first();
            if (await s.count()) { await s.click(); await capture(page, 'settings', rec); }
            const t0 = Date.now();
            await page.keyboard.press('Escape');
            await page.waitForTimeout(400);
            rec.escClosesDialog = (await page.locator('dialog[open]').count()) === 0;
            void t0;
            await closeAll(page);
          }
        } catch (e) { rec.steps.push(`${name}: ${String(e).slice(0, 100)}`); await closeAll(page); }
      }
      rec.shifts = trim(await probe.shifts(page).catch(() => []), 15);
      rec.bigShifts = (await probe.shifts(page).catch(() => [])).filter((s: any) => s.value > 0.01).length;
      rec.errors = errors; rec.failed = failed;
      rec.bodyBad = /NaN|undefined|Infinity|\[object/.test(await page.locator('body').innerText());
      fs.writeFileSync(path.join(OUT, `${rec.id}.json`), JSON.stringify(rec, null, 1));
    });
  }
}

for (const [vpName, [w, h]] of [['360x800', [360, 800]], ['1366x768', [1366, 768]], ['390x844', [390, 844]]] as const) {
  test(`fresh first run @${vpName}`, async ({ page }) => {
    const rec: any = { id: `fresh-${vpName}`, viewport: vpName, marks: {}, states: [], clicks: 0 };
    const { errors, failed } = wire(page);
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript({ path: PROBE });
    await page.addInitScript(() => localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true })));
    const t0 = Date.now();
    const mark = (k: string) => { if (!(k in rec.marks)) rec.marks[k] = Date.now() - t0; };
    await page.goto('/#debug');
    await page.getByRole('button', { name: /^(Play|Continue)$/ }).waitFor();
    mark('titleVisibleMs');
    rec.tutOffer = await page.locator('.tut-offer').isVisible();
    await page.screenshot({ path: path.join(OUT, `${rec.id}__title.png`) });
    await page.evaluate(() => (window as any).__rmProbe.start());
    await page.getByRole('button', { name: /^(Play|Continue)$/ }).click(); rec.clicks++;
    mark('playClickedMs');
    const first = await page.locator('.onboarding-hint, .tut-card').first().waitFor({ timeout: 4000 }).then(() => true).catch(() => false);
    if (first) { mark('hintVisibleMs'); rec.hintText = (await page.locator('.onboarding-hint, .tut-card').first().innerText()).slice(0, 200); }
    await page.screenshot({ path: path.join(OUT, `${rec.id}__first-screen.png`) });
    rec.firstScreenInv = await probe.inv(page).then(trim);
    const log: any[] = [];
    for (let i = 0; i < 160; i++) {
      const s = await page.evaluate(() => { const d = (window as any).__drk.state(); return { total: d.total, sold: d.sold, zl: d.zl, goal: d.goal, auto: d.auto, inv: d.inv, fil: d.fil }; });
      if (i % 10 === 0) log.push({ t: Date.now() - t0, ...s });
      if (s.total >= 1) mark('firstPrintedMs');
      if (s.sold >= 1) mark('firstSaleMs');
      if (s.zl > 0 && s.sold >= 1) mark('firstMoneyMs');
      if (s.goal >= 1) { mark('goal1Ms'); if (!rec.shotGoal1) { rec.shotGoal1 = true; await page.screenshot({ path: path.join(OUT, `${rec.id}__goal1.png`) }); } }
      if (s.goal >= 2) mark('goal2Ms');
      if (s.goal >= 3) mark('goal3Ms');
      if (rec.marks.goal3Ms) break;
      const print = page.locator('button:has-text("Print")').filter({ visible: true }).first();
      if (await print.count() && i % 4 === 0 && i < 40) { await print.click({ timeout: 1000 }).catch(() => undefined); rec.clicks++; }
      await page.waitForTimeout(500);
    }
    rec.progress = log;
    await capture(page, 'after-run', rec);
    rec.hintsNow = await page.locator('.onboarding-hint').allInnerTexts();
    rec.shifts = trim(await probe.shifts(page).catch(() => []), 10);
    rec.errors = errors; rec.failed = failed;
    fs.writeFileSync(path.join(OUT, `${rec.id}.json`), JSON.stringify(rec, null, 1));
  });
}
