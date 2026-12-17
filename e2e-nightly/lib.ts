import { expect, test as base, type Locator, type Page, type CDPSession } from '@playwright/test';

/** Deterministic RNG (mulberry32): a failing night is reproduced by its seed alone. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const seedFromEnv = () => Number(process.env.NIGHTLY_SEED ?? new Date().toISOString().slice(0, 10).replace(/-/g, ''));
export const profileFromEnv = () => (process.env.NIGHTLY_PROFILE ?? 'beginner') as 'beginner' | 'experienced' | 'chaos';
/** Execution presets (NIGHTLY_PRESET; NIGHTLY_MINUTES overrides the length). Endurance is meant for a self-hosted runner. */
export const PRESETS = {
  smoke: { minutes: 2, heapEverySec: 10, sliceScale: 1 },
  nightly: { minutes: 20, heapEverySec: 20, sliceScale: 1 },
  endurance: { minutes: 420, heapEverySec: 60, sliceScale: 1 },
} as const;
export type PresetName = keyof typeof PRESETS;
export const presetName = (): PresetName => (process.env.NIGHTLY_PRESET && process.env.NIGHTLY_PRESET in PRESETS ? process.env.NIGHTLY_PRESET : 'smoke') as PresetName;
export const preset = () => PRESETS[presetName()];
export const budgetMinutes = () => Number(process.env.NIGHTLY_MINUTES || preset().minutes);
export const budgetMs = () => budgetMinutes() * 60_000;
/** Fixed step count (reproduction): the run ends after exactly this many steps regardless of the clock. */
export const stepsFromEnv = () => (process.env.NIGHTLY_STEPS ? Number(process.env.NIGHTLY_STEPS) : null);

/** Registers browser-error listeners before navigation; layout-shift observer is installed in the page. */
export const test = base.extend<{ errors: string[] }>({
  errors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(`console.error: ${m.text().slice(0, 300)}`); });
    page.on('pageerror', e => errors.push(`pageerror: ${(e.stack ?? e.message).slice(0, 400)}`));
    page.on('requestfailed', r => { if (!/_clock|analytics|plausible/.test(r.url())) errors.push(`requestfailed: ${r.url().slice(0, 120)}`); });
    // The suite is isolated: only the local preview servers may be reached, never the live game or an analytics host.
    await page.context().route(url => !/^(http:\/\/127\.0\.0\.1[:/]|data:|blob:|about:)/.test(url.href), route => {
      errors.push(`external-request: blocked ${new URL(route.request().url()).host}`);
      return route.abort();
    });
    await page.addInitScript(() => {
      const w = window as unknown as { __cls: { v: number; t: number; s: string }[] };
      w.__cls = [];
      // The node that moved the most, as `tag.class "text"`: names the culprit in the report and in known-anomalies.json.
      const describe = (n: Node | null) => {
        const el = n instanceof Element ? n : n?.parentElement;
        if (!el) return '?';
        const cls = [...el.classList].slice(0, 2).map(c => '.' + c).join('');
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30);
        return `${el.tagName.toLowerCase()}${cls}${text ? ` "${text}"` : ''}`;
      };
      try {
        new PerformanceObserver(list => {
          type Src = { node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly };
          for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean; startTime: number; sources?: Src[] }[]) {
            if (e.hadRecentInput) continue;
            const area = (r: Src) => r.previousRect.width * r.previousRect.height + r.currentRect.width * r.currentRect.height;
            const top = [...(e.sources ?? [])].sort((a, b) => area(b) - area(a))[0];
            w.__cls.push({ v: e.value, t: Math.round(e.startTime), s: top ? describe(top.node) : '?' });
          }
        }).observe({ type: 'layout-shift', buffered: true });
      } catch { /* layout-shift unsupported */ }
      localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true, hints: false }));
    });
    await use(errors);
  },
});

/** Finds NaN / Infinity / negative-impossible values anywhere in the game state. */
export function badNumbers(value: unknown, path = 's', out: string[] = [], depth = 0): string[] {
  if (out.length > 10 || depth > 8) return out;
  if (typeof value === 'number') { if (!Number.isFinite(value)) out.push(`${path}=${value}`); }
  else if (Array.isArray(value)) value.slice(0, 200).forEach((v, i) => badNumbers(v, `${path}[${i}]`, out, depth + 1));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) badNumbers(v, `${path}.${k}`, out, depth + 1);
  return out;
}

/** UI checks that run after every bot step. Returns problems; the caller decides how to fail. */
export async function uiProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const text = document.body.innerText;
    const bad = text.match(/NaN|undefined|Infinity|\[object/);
    if (bad) out.push(`invalid text on screen: ${bad[0]}`);
    const de = document.documentElement;
    if (de.scrollWidth > innerWidth + 1) out.push(`horizontal overflow ${de.scrollWidth}>${innerWidth}`);
    const dialogs = document.querySelectorAll('dialog[open]').length;
    if (dialogs > 1) out.push(`${dialogs} dialogs open at once`);
    const vis = [...document.querySelectorAll<HTMLElement>('button,[role=button],[role=tab]')].filter(b => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(b).visibility !== 'hidden';
    });
    for (const b of vis) {
      const r = b.getBoundingClientRect();
      // A button inside a horizontally scrollable strip (tabs, chips) is reachable by scrolling: not a defect.
      let scroller: HTMLElement | null = b.parentElement, inScroller = false;
      while (scroller) { const o = getComputedStyle(scroller).overflowX; if ((o === 'auto' || o === 'scroll') && scroller.scrollWidth > scroller.clientWidth) { inScroller = true; break; } scroller = scroller.parentElement; }
      if (!inScroller && (r.right > innerWidth + 1 || r.left < -1)) { out.push(`button off screen: ${(b.textContent ?? '').trim().slice(0, 30)}`); break; }
    }
    for (const b of vis) {
      if (!(b.getAttribute('aria-label') || (b.textContent ?? '').trim() || b.getAttribute('title'))) { out.push(`button without a name: ${b.className}`); break; }
    }
    return out;
  });
}

export const clsTotal = (page: Page) =>
  page.evaluate(() => (window as unknown as { __cls: { v: number }[] }).__cls.reduce((s, x) => s + x.v, 0));

/** The element behind the largest layout shift recorded after entry `from` (see the observer above). */
export const clsCulprit = (page: Page, from: number) =>
  page.evaluate(i => {
    const all = (window as unknown as { __cls: { v: number; s: string }[] }).__cls.slice(i);
    return { culprit: all.sort((a, b) => b.v - a.v)[0]?.s ?? '?', count: i + all.length };
  }, from);

/** Used JS heap in MB after a forced GC (Chromium via CDP, so the sawtooth of collection is mostly gone). null elsewhere. */
export async function heapMB(page: Page, cdp: CDPSession | null) {
  if (cdp) {
    await cdp.send('HeapProfiler.collectGarbage').catch(() => undefined);
    const usage = await cdp.send('Runtime.getHeapUsage').catch(() => null);
    if (usage && Number.isFinite(usage.usedSize)) return Math.round(usage.usedSize / 1048576 * 10) / 10;
  }
  const used = await page.evaluate(() => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize);
  return Number.isFinite(used) ? Math.round(used! / 1048576 * 10) / 10 : null;
}

/** What the seeded hand may tap. A modal (the phone HUD sheet, a <dialog> opened with showModal, a confirm) blocks the
 *  page for a player, so only its own controls count. Tapping behind it made Playwright scroll the page under the sheet
 *  (it scrolls a target into view before the hit test fails), the HUD moved and the sheet shrank: a shift no player can
 *  cause (#575). */
export async function tapTargets(page: Page): Promise<Locator> {
  const controls = 'button:visible:not([disabled]), [role=tab]:visible';
  const modal = page.locator('dialog:modal, [aria-modal="true"]:visible');
  return (await modal.count()) ? modal.last().locator(controls) : page.locator(controls);
}

export { expect };
