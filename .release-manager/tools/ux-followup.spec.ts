import { test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadStage, type Stage } from '../../e2e/fixtures';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '../reports/raw/ux/followup');
const PROBE = path.resolve(__dirname, '../../.claude/skills/rm/templates/layout-probe.js');
fs.mkdirSync(OUT, { recursive: true });
const save = (n: string, o: unknown) => fs.writeFileSync(path.join(OUT, n + '.json'), JSON.stringify(o, null, 1));
async function open(page: Page, w: number, h: number, stage: Stage) {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript({ path: PROBE });
  await page.addInitScript(() => localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true, hints: false })));
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean((window as any).__drk));
  await page.evaluate(() => (window as any).__rmProbe.start());
  await loadStage(page, stage);
  await page.waitForTimeout(1500);
}
const RECTS = ['.hud', '.dock', '.dock .pbtn', 'aside.side .goal', '.chips', '.tabs', 'aside.side'];
const rects = (page: Page) => page.evaluate(sels => Object.fromEntries(sels.map(s => { const e = document.querySelector(s); if (!e) return [s, null]; const r = e.getBoundingClientRect(); return [s, [Math.round(r.x * 10) / 10, Math.round(r.y * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]]; })), RECTS);

for (const [w, h] of [[360, 800], [390, 844]] as const) {
  for (const stage of ['garage', 'factory', 'research'] as Stage[]) {
    test(`intercept ${stage} @${w}`, async ({ page }) => {
      await open(page, w, h, stage);
      const out: any = { stage, w, targets: {} };
      const targets: Record<string, string> = { fundsChip: '.chips .chip.has-pop', dockResearch: '.dock button:has-text("Research")', dockPrint: '.dock .pbtn', dockSales: '.dock button:has-text("Sales")', menu: '.menu-btn' };
      for (const [k, sel] of Object.entries(targets)) {
        const loc = page.locator(sel).filter({ visible: true }).first();
        const n = await loc.count();
        if (!n) { out.targets[k] = 'absent'; continue; }
        const box = await loc.boundingBox();
        const top = await loc.evaluate(el => { const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { disabled: (el as HTMLButtonElement).disabled, topIsSelf: !!t && (el === t || el.contains(t)), top: t ? t.tagName + '.' + t.className : null }; });
        const trial = await loc.click({ trial: true, timeout: 2500 }).then(() => 'ok').catch(e => String(e).split('\n').filter(l => /intercepts|disabled|not visible|outside/.test(l)).slice(0, 2).join(' | ') || String(e).slice(0, 160));
        out.targets[k] = { box, ...top, trial };
      }
      out.toasts = await page.locator('.note-toast, .toast').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [e.className, Math.round(r.y), Math.round(r.height)]; }));
      await page.screenshot({ path: path.join(OUT, `intercept-${stage}-${w}.png`) });
      save(`intercept-${stage}-${w}`, out);
    });
  }
}

for (const [w, h, stage] of [[360, 800, 'space'], [360, 800, 'research'], [768, 1024, 'space'], [1366, 768, 'factory']] as [number, number, Stage][]) {
  test(`passive 30s ${stage} @${w}`, async ({ page }) => {
    await open(page, w, h, stage);
    const a = await rects(page);
    await page.evaluate(() => { (window as any).__before = (window as any).__rmProbe.shifts().length; });
    await page.waitForTimeout(30_000);
    const b = await rects(page);
    const all = await page.evaluate(() => (window as any).__rmProbe.shifts());
    const since = all.slice(await page.evaluate(() => (window as any).__before));
    const big = since.filter((s: any) => s.value > 0.005).map((s: any) => ({ v: s.value, t: s.time, recent: s.hadRecentInput, src: s.sources.slice(0, 3).map((x: any) => (x.node ?? '?').slice(-70) + ' ' + JSON.stringify(x.from) + '->' + JSON.stringify(x.to)) }));
    const drift: any = {};
    for (const k of RECTS) if (a[k] && b[k]) { const d = a[k].map((v: number, i: number) => Math.round((b[k][i] - v) * 10) / 10); if (d.some((x: number) => Math.abs(x) > 1)) drift[k] = d; }
    const cls = since.reduce((t: number, s: any) => t + s.value, 0);
    await page.screenshot({ path: path.join(OUT, `passive-${stage}-${w}.png`) });
    save(`passive-${stage}-${w}`, { stage, w, entries: since.length, clsSum: cls, big, drift });
  });
}

test('keyboard pass title+game @1366', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.addInitScript(() => localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true })));
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean((window as any).__drk));
  const desc = () => page.evaluate(() => { const e = document.activeElement as HTMLElement; if (!e || e === document.body) return { el: 'body' }; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return { el: e.tagName.toLowerCase() + (e.className ? '.' + String(e.className).split(' ')[0] : ''), name: (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30), ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 ? 'outline ' + cs.outlineWidth : (cs.boxShadow !== 'none' ? 'shadow' : 'NONE'), inView: r.bottom > 0 && r.top < innerHeight }; });
  const title: any[] = [];
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); title.push(await desc()); }
  await page.getByRole('button', { name: /^(Play|Continue)$/ }).focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1200);
  const game: any[] = [];
  for (let i = 0; i < 22; i++) { await page.keyboard.press('Tab'); game.push(await desc()); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const afterEsc = await page.evaluate(() => ({ dialogs: document.querySelectorAll('dialog[open]').length, title: !!document.querySelector('.title-screen') }));
  save('keyboard', { title, game, afterEsc });
});

test('label hit areas @1366 factory', async ({ page }) => {
  await open(page, 1366, 768, 'factory');
  const res = await page.evaluate(() => [...document.querySelectorAll('label.am')].slice(0, 4).map(l => { const r = l.getBoundingClientRect(); const i = l.querySelector('input')!.getBoundingClientRect(); return { label: [Math.round(r.width), Math.round(r.height)], input: [Math.round(i.width), Math.round(i.height)], text: (l.textContent || '').trim().slice(0, 40) }; }));
  const chip = await page.evaluate(() => [...document.querySelectorAll('.rqchip')].slice(0, 3).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), (e.textContent || '').trim().slice(0, 40)]; }));
  save('hitareas', { res, chip });
});
