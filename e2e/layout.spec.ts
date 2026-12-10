import { expect, type Page } from '@playwright/test';
import { seededRng } from '../src/core/ctx';
import { loadStage, type Stage } from './fixtures';
import { test } from './helpers';

const stages: Stage[] = ['garage', 'workshop', 'factory', 'research', 'space'];
const IDLE_SECONDS = 20;
const MAX_CLS = 0.02;
const MAX_VERTICAL_SHIFT = 2;
const WATCHED = '.content .card, .content .buy, .hud, .hud .tabs, .dock, .side > .pbtn, .dock .pbtn';

async function measureIdleLayout(page: Page, seconds = IDLE_SECONDS) {
  return page.evaluate(async ({ seconds, watched }) => {
    type ShiftEntry = PerformanceEntry & {
      value: number;
      hadRecentInput: boolean;
      sources?: { node: Node | null }[];
    };

    const root = document.documentElement;
    const ids = new WeakMap<Element, number>();
    let nextId = 0;
    const measure = (element: Element) => element.getBoundingClientRect();
    const label = (element: Element) => {
      const name = element.matches('.buy')
        ? element.closest('.item')?.querySelector('.it > *')?.textContent
        : element.querySelector('h2')?.textContent;
      return name?.trim() || element.id || element.getAttribute('class') || element.localName;
    };
    const rendered = (element: Element) =>
      element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible';

    function overflow(element: Element) {
      let { left, right } = measure(element);
      if (left >= -0.5 && right <= root.clientWidth + 0.5) return false;

      // A scroller can contain wider content without letting it escape into the page.
      for (let parent = element.parentElement; parent && parent !== document.body && parent !== root; parent = parent.parentElement) {
        if (getComputedStyle(parent).overflowX === 'visible') continue;
        const edge = measure(parent).left + parent.clientLeft;
        left = Math.max(left, edge);
        right = Math.min(right, edge + parent.clientWidth);
      }
      return right > left && (left < -0.5 || right > root.clientWidth + 0.5);
    }

    function sample() {
      const state = window.__drk!.state();
      const boxes = Array.from(document.querySelectorAll(watched)).filter(rendered).map(element => {
        let id = ids.get(element);
        if (id === undefined) ids.set(element, id = nextId++);
        const { x, y, width, height } = measure(element);
        return { id, name: label(element), x, y, width, height };
      });
      const offenders = Array.from(document.body.querySelectorAll('*'))
        .filter(element => (element instanceof HTMLElement || element instanceof SVGSVGElement) && rendered(element) && overflow(element))
        .map(label);
      return {
        play: state.play,
        progression: {
          goal: state.goal, phase: state.ph, research: state.done.length, models: state.mdls.length,
          printers: state.auto, farms: state.farm, panels: state.panels, drones: state.drones, factories: state.fabs,
        },
        boxes,
        clientWidth: root.clientWidth,
        scrollWidth: root.scrollWidth,
        offenders,
      };
    }

    const shifts: { time: number; value: number; sources: string[] }[] = [];
    function collect(entries: PerformanceEntry[]) {
      for (const entry of entries as ShiftEntry[]) {
        if (entry.hadRecentInput) continue;
        shifts.push({
          time: entry.startTime,
          value: entry.value,
          sources: entry.sources?.flatMap(({ node }) => node instanceof Element ? [label(node)] : []) ?? [],
        });
      }
    }
    if (!PerformanceObserver.supportedEntryTypes.includes('layout-shift')) throw new Error('Chromium layout-shift entries are unavailable');
    const observer = new PerformanceObserver(list => collect(list.getEntries()));
    observer.observe({ type: 'layout-shift' });

    try {
      const samples = [sample()];
      const start = performance.now();
      for (let second = 1; second <= seconds; second++) {
        await new Promise<void>(resolve => setTimeout(resolve, Math.max(0, start + second * 1000 - performance.now())));
        samples.push(sample());
      }
      collect(observer.takeRecords());
      return { samples, shifts };
    } finally {
      observer.disconnect();
    }
  }, { seconds, watched: WATCHED });
}

function clsScore(shifts: { time: number; value: number }[]) {
  let score = 0, session = 0, start = -Infinity, previous = -Infinity;
  for (const { time, value } of shifts) {
    if (time - previous >= 1000 || time - start >= 5000) {
      start = time;
      session = 0;
    }
    session += value;
    score = Math.max(score, session);
    previous = time;
  }
  return score;
}

test.describe.configure({ mode: 'parallel' });

test('Workshop tools fill the board until the production line appears; Sales never joins the board', async ({ page, isMobile }) => {
  const widths = isMobile ? [390] : [1170, 960, 1440, 1740];
  const setWidth = (width: number) => page.setViewportSize({ width, height: 800 });
  await setWidth(widths[0]);
  await page.goto('/#debug');
  await page.getByRole('button', { name: 'Play', exact: true }).click();

  const board = page.locator('.workshop-board');
  const core = board.locator('.workshop-core');
  const tools = board.locator('.workshop-tools');
  const materials = tools.locator('.materials');
  const line = core.locator('.line');
  const fillsBoard = async () => {
    for (const width of widths) {
      await setWidth(width);
      const boardBox = (await board.boundingBox())!;
      const materialsBox = (await materials.boundingBox())!;
      expect(materialsBox.width).toBeCloseTo(boardBox.width);
      if (!isMobile) expect(materialsBox.y).toBeCloseTo(boardBox.y);
    }
  };
  const load = (over: Record<string, number>) => page.evaluate(over => {
    const debug = window.__drk!;
    debug.load({ ...debug.state(), ...over });
  }, over);

  await expect(materials).toBeVisible();
  await expect(line).toHaveCount(0);
  await fillsBoard();

  // Sales unlocks as a dialog outside the board, so the board keeps its shape.
  await load({ goal: 1, total: 10 });
  await expect(page.locator('dialog.sales-dialog')).toHaveCount(1);
  await expect(board.locator('.workshop-sales')).toHaveCount(0);
  await fillsBoard();

  // A second visible model brings the production line into the main column.
  await load({ goal: 1, total: 150 });
  await expect(line).toBeVisible();
  if (isMobile) {
    const investments = tools.locator('.workshop-production');
    await expect(investments).toBeVisible();
    expect((await investments.boundingBox())!.y).toBeGreaterThan((await materials.boundingBox())!.y);
    expect((await tools.boundingBox())!.y).toBeGreaterThan((await line.boundingBox())!.y);
  } else {
    for (const width of widths) {
      await setWidth(width);
      const { x, y, width: coreWidth } = (await core.boundingBox())!;
      const toolsBox = (await tools.boundingBox())!;
      if (width < 1020) {
        expect(toolsBox.x).toBeCloseTo(x);
        expect(toolsBox.y).toBeGreaterThan(y);
      } else {
        expect(toolsBox.x).toBeGreaterThan(x + coreWidth);
        expect(toolsBox.y).toBeCloseTo(y);
        expect(coreWidth / toolsBox.width).toBeCloseTo(width === 1440 ? 2 : 1);
      }
    }
  }
});

for (const stage of stages) {
  // Tagged @layout: about 20 s of live play per case, so the deploy skips it and .github/workflows/layout.yml runs it
  // nightly and on demand.
  test(`${stage} stays stable during 20 seconds of live play`, { tag: '@layout' }, async ({ page, isMobile }, testInfo) => {
    test.setTimeout(45_000);
    await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1280, height: 800 });
    await page.addInitScript({ content: `Math.random = (${seededRng.toString()})(1);` });
    await page.clock.setFixedTime(new Date('2026-02-03T12:00:00Z'));
    await page.goto('/#debug');
    await expect(page.locator('.title-screen')).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await loadStage(page, stage);
    await expect(page.locator('.app')).toBeVisible();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });

    const { samples, shifts } = await measureIdleLayout(page);
    const first = samples[0];
    const last = samples[samples.length - 1];
    const cls = clsScore(shifts);
    const baseline = new Map(first.boxes.map(box => [box.id, box.y]));
    const movements = new Map<number, { name: string; px: number; second: number }>();
    const unlocksAndPurchases: { second: number; changes: string[] }[] = [];
    const progressionKeys = Object.keys(first.progression) as (keyof typeof first.progression)[];
    for (const [second, sample] of samples.entries()) {
      // Compare each control to its position since the last explicit unlock or purchase.
      // The full idle window still counts toward CLS and overflow.
      const before = samples[second - 1]?.progression;
      const changes = before ? progressionKeys.filter(key => before[key] !== sample.progression[key]) : [];
      if (changes.length) {
        unlocksAndPurchases.push({ second, changes });
        baseline.clear();
      }
      for (const { id, name, y } of sample.boxes) {
        if (!baseline.has(id)) baseline.set(id, y);
        const px = Math.abs(y - baseline.get(id)!);
        if (px > MAX_VERTICAL_SHIFT && px > (movements.get(id)?.px ?? 0)) movements.set(id, { name, px, second });
      }
    }
    const overflows = new Map<string, number>();
    for (const [second, sample] of samples.entries()) {
      if (sample.scrollWidth > sample.clientWidth) overflows.set(`document ${sample.scrollWidth}px > ${sample.clientWidth}px`, second);
      for (const element of sample.offenders) if (!overflows.has(element)) overflows.set(element, second);
    }
    const violations = [...movements.values()].sort((a, b) => b.px - a.px);
    await testInfo.attach('layout measurements', {
      body: JSON.stringify({ cls, shifts, samples, unlocksAndPurchases, violations, overflows: [...overflows] }, null, 2),
      contentType: 'application/json',
    });

    expect.soft(last.play - first.play, 'The game must actually tick during the idle window').toBeGreaterThanOrEqual(19);
    expect.soft(first.boxes.length, 'Expected visible layout targets').toBeGreaterThan(0);
    expect.soft(cls, `CLS sources: ${[...new Set(shifts.flatMap(shift => shift.sources))].join(', ')}`).toBeLessThan(MAX_CLS);
    expect.soft(violations.slice(0, 8), 'Visible controls and cards moved by more than 2px').toEqual([]);
    expect.soft([...overflows].slice(0, 8), 'Horizontal overflow (element and sample second)').toEqual([]);
  });
}

test('the station shows a breakdown and recovers without moving controls', { tag: '@layout' }, async ({ page, isMobile }) => {
  const lang = isMobile ? 'pl' : 'en';
  await page.setViewportSize(isMobile ? { width: 360, height: 800 } : { width: 1163, height: 728 });
  await page.addInitScript(lang => {
    localStorage.setItem('drukarnia-pref', JSON.stringify({ lang, textScale: 130, mute: true }));
    Math.random = () => 0.5;
  }, lang);
  await page.goto('/#debug');
  await expect(page.locator('.title-screen')).toBeVisible();
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(() => {
    const debug = window.__drk!;
    debug.advanceBot!(0);
    // At 0.6 pieces/s before the fault, the main model would cross the progress-meter cutoff.
    debug.load({
      v: debug.state().v, goal: 6, auto: 3, total: 500, fil: 1e5,
      mdls: ['fig', 'keychain'], fleet: { keychain: 1 }, brkT: 0.1, ordT: 100, mevT: 100,
    });
  });
  const rate = page.locator('.station-rate strong');
  await expect(rate).toBeVisible();

  const result = await page.evaluate(async () => {
    const debug = window.__drk!;
    const painted = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await document.fonts.ready;
    await painted();
    const shifts: { time: number; value: number }[] = [];
    const collect = (entries: PerformanceEntry[]) => {
      for (const entry of entries as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
        if (!entry.hadRecentInput) shifts.push({ time: entry.startTime, value: entry.value });
      }
    };
    const observer = new PerformanceObserver(list => collect(list.getEntries()));
    observer.observe({ type: 'layout-shift' });
    const sample = () => {
      const { y, height } = document.querySelector('.station-readout')!.getBoundingClientRect();
      return {
        y, height,
        hudY: document.querySelector('.hud')!.getBoundingClientRect().y,
        rate: document.querySelector('.station-rate strong')!.textContent!,
      };
    };
    const healthy = sample();
    debug.step(0.25);
    await painted();
    const fault = document.querySelector('.station-state')!.textContent;
    const toasts = [...document.querySelectorAll('.note-toast-text b')].map(toast => toast.textContent);
    const broken = sample();
    debug.act('fix');
    await painted();
    const repaired = sample();
    collect(observer.takeRecords());
    observer.disconnect();
    return { healthy, broken, repaired, fault, toasts, shifts };
  });

  expect(result.fault).toBe(isMobile ? 'Awaria (−28%)' : 'Breakdown (−28%)');
  expect(result.toasts).toContain(isMobile ? 'Tempo druku automatycznego −28%' : 'Automatic output −28%');
  expect(parseFloat(result.broken.rate.replace(',', '.'))).toBeLessThan(parseFloat(result.healthy.rate.replace(',', '.')));
  expect(result.broken).toEqual({ ...result.healthy, rate: result.broken.rate });
  expect(result.repaired).toEqual(result.healthy);
  expect(clsScore(result.shifts)).toBeLessThan(MAX_CLS);
});

test('completing a special order stays stable during live play', { tag: '@layout' }, async ({ page, isMobile }) => {
  test.setTimeout(30_000);
  await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1280, height: 800 });
  await page.addInitScript({ content: `Math.random = (${seededRng.toString()})(1);` });
  await page.clock.setFixedTime(new Date('2026-02-03T12:00:00Z'));
  await page.goto('/#debug');
  await expect(page.locator('.title-screen')).toBeVisible();
  await loadStage(page, 'workshop');
  await page.evaluate(() => {
    const s = window.__drk!.state();
    window.__drk!.load({
      ...s,
      goal: Math.max(s.goal, 4),
      auto: Math.max(s.auto, 20),
      mdl: 'fig',
      fleet: {},
      fil: 1e6,
      clients: {},
      clientNote: null,
      ord: { n: 20, got: 15, time: 90, left: 60, offer: 0, acc: true, c: 2, pay: 500 },
    });
  });
  await expect(page.locator('.orders-card')).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  const heightBefore = await page.locator('.orders-card').evaluate(e => Math.round(e.getBoundingClientRect().height));

  const { samples, shifts } = await measureIdleLayout(page, 5);
  const cls = clsScore(shifts);
  const baseline = new Map(samples[0].boxes.map(box => [box.id, box.y]));
  const violations: { name: string; px: number; second: number }[] = [];
  for (const [second, sample] of samples.entries()) {
    for (const { id, name, y } of sample.boxes) {
      if (!baseline.has(id)) baseline.set(id, y);
      const px = Math.abs(y - baseline.get(id)!);
      if (px > MAX_VERTICAL_SHIFT) violations.push({ name, px, second });
    }
  }
  const note = await page.evaluate(() => window.__drk!.state().clientNote);
  const heightAfter = await page.locator('.orders-card').evaluate(e => Math.round(e.getBoundingClientRect().height));

  expect(note).not.toBeNull();
  expect(heightAfter).toBe(heightBefore);
  expect(cls, `CLS sources: ${[...new Set(shifts.flatMap(shift => shift.sources))].join(', ')}`).toBeLessThan(MAX_CLS);
  expect(violations).toEqual([]);
});

test('360 px at 130% text scale stays stable without horizontal overflow', { tag: '@layout' }, async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Narrow phone viewport check');
  test.setTimeout(30_000);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(() => {
    localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', textScale: 130, mute: true }));
  });
  await page.addInitScript({ content: `Math.random = (${seededRng.toString()})(1);` });
  await page.clock.setFixedTime(new Date('2026-02-03T12:00:00Z'));
  await page.goto('/#debug');
  await expect(page.locator('.title-screen')).toBeVisible();
  await loadStage(page, 'workshop');
  await expect(page.locator('html')).toHaveAttribute('data-text-scale', '130');
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });

  const { samples, shifts } = await measureIdleLayout(page, 5);
  const cls = clsScore(shifts);
  const overflows = new Map<string, number>();
  for (const [second, sample] of samples.entries()) {
    if (sample.scrollWidth > sample.clientWidth) overflows.set(`document ${sample.scrollWidth}px > ${sample.clientWidth}px`, second);
    for (const element of sample.offenders) if (!overflows.has(element)) overflows.set(element, second);
  }
  expect(cls, `CLS sources: ${[...new Set(shifts.flatMap(shift => shift.sources))].join(', ')}`).toBeLessThan(MAX_CLS);
  expect([...overflows], 'Horizontal overflow at 360 px / 130%').toEqual([]);
});
