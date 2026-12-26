import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { GOALS } from '../src/content/goals';
import { compareSnapshots, snapshotStable, type Move } from './layout';
import { analyzeMemory, type MemSample } from './memory';
import { contentUnlocked, SimPace, stallLimitMinutes } from './progress';
import { createTelemetry, type Anomaly } from './telemetry';
import { badNumbers, budgetMinutes, budgetMs, clsCulprit, clsTotal, expect, heapMB, preset, presetName, profileFromEnv, rng, seedFromEnv, stepsFromEnv, tapTargets, test, uiProblems } from './lib';

// Nightly gameplay bot (no AI): the game's own scripted bot (window.__drk.advanceBot, QA build) plays in slices while a
// seeded "hand" opens panels and presses visible buttons. After every step: game invariants, UI health, layout shift,
// movement of stable controls, tick time; over the run: heap and DOM trend. Same profile + seed + build => same actions.
// Profiles: beginner = bot only, few clicks · experienced = bot + regular clicks · chaos = many clicks, Escape, resizes.
const PROFILES = {
  beginner: { clicks: 1, slice: 30 },
  experienced: { clicks: 4, slice: 20 },
  chaos: { clicks: 12, slice: 10 },
} as const;
// Never press these: they end or reset a run, or leave the page.
const FORBIDDEN = /new game|nowa gra|sure\?|na pewno|reset|delete|usu[nń]|clear|wyczy[sś][cć]|prestige|import|load|wczytaj|export|eksport|report|zg[lł]o[sś]|link|discord|http/i;
// Findings already known and triaged: still listed in every report, but they no longer fail the night (severity becomes low).
const KNOWN: { category: string; match: string; note: string }[] = JSON.parse(readFileSync(new URL('./known-anomalies.json', import.meta.url), 'utf8'));
const TICKS_PER_MINUTE = 240; // the game runs 4 ticks per second
const MAX_MS_PER_GAME_SECOND = 40;
const CLS_BUDGET = 0.1; // per step: layout shift accumulated since the previous step (the browser's CLS only ever grows)
const REPEAT_CAP = 3;   // the same problem is listed this many times per run, then only counted
const SEVERITY: Record<string, Anomaly['severity']> = {
  'js-error': 'high', 'state-invalid': 'high', 'ui-text-invalid': 'high', 'external-request': 'high', 'goal-regressed': 'high',
  'layout-jump-nav': 'medium', 'layout-jump-late': 'medium', 'layout-shift': 'medium', 'overflow': 'medium', 'offscreen': 'medium',
  'dialogs-stacked': 'medium', 'slow-sim': 'medium', 'memory-leak': 'medium', 'dom-growth': 'medium', 'no-progress': 'medium',
  // Reaching a goal (or space) adds cards and HUD tiles by design, at most once per goal: listed in the report, never failing.
  'unlock-shift': 'low',
  'no-name': 'low', 'layout-jump-content': 'low', 'layout-jump-click': 'low',
};

test('bot plays and the UI, state and performance stay healthy', async ({ page, context, errors, browserName }, testInfo) => {
  const profile = profileFromEnv(), seed = seedFromEnv(), cfg = PROFILES[profile];
  const rand = rng(seed);
  const maxSteps = stepsFromEnv();
  const log: string[] = [];
  const found: Anomaly[] = [];
  const memSamples: MemSample[] = [];
  let step = 0;
  test.setTimeout(budgetMs() + 180_000);

  await page.addInitScript(`Math.random = (${rng.toString()})(${seed});`);
  await page.clock.setFixedTime(new Date('2026-02-03T12:00:00Z'));
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk?.advanceBot));
  const tel = await createTelemetry(page, { profile, seed, project: testInfo.project.name, viewport: page.viewportSize(), preset: presetName(), budgetMin: budgetMinutes() });
  const note = (m: string) => { log.push(m); if (log.length > 5000) log.shift(); };
  const repeats = new Map<string, number>();
  const flag = (category: string, message: string) => {
    const key = `${category}|${message.replace(/\d+(\.\d+)?/g, '#')}`;
    const n = (repeats.get(key) ?? 0) + 1;
    repeats.set(key, n);
    if (n > REPEAT_CAP) return;
    const known = KNOWN.find(k => k.category === category && message.includes(k.match));
    const a: Anomaly = { category, severity: known ? 'low' : SEVERITY[category] ?? 'medium', step, message: known ? `(known) ${message}` : message };
    found.push(a); tel.anomaly(a); note(`ANOMALY [${category}/${a.severity}] ${message}`);
  };
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const cdp = browserName === 'chromium' ? await context.newCDPSession(page) : null;
  const started = Date.now();
  tel.update({ state: 'running' });

  const sampleMemory = async () => {
    const heap = await heapMB(page, cdp);
    const { nodes, stateKB } = await page.evaluate(() => ({ nodes: document.getElementsByTagName('*').length, stateKB: Math.round(JSON.stringify(window.__drk!.state()).length / 1024) }));
    if (heap !== null) memSamples.push({ tMin: (Date.now() - started) / 60000, heapMB: heap, stateKB, nodes });
    tel.update({ memory: { heapMB: heap, stateKB, nodes, verdict: analyzeMemory(memSamples).reason } });
  };
  await sampleMemory();
  let lastCls = 0, lastClsEntries = 0, lastHeapAt = Date.now(), lastGoal = 0, lastGoalStep = 0, lastGoalTick = 0, tick = 0, maxSliceMs = 0, lastPhase = 1, lastDone = 0, lastTotal = 0;
  const pace = new SimPace();
  const nodes0 = memSamples[0]?.nodes ?? 0;
  /** One anomaly per incident, not per control: the trigger comes first (it is what the fingerprint uses), details after " | ". */
  const reportMoves = (moves: Move[], trigger: string, forced?: string) => {
    for (const nav of [true, false]) {
      const group = moves.filter(m => m.nav === nav);
      if (!group.length) continue;
      const category = forced ?? (nav ? 'layout-jump-nav' : 'layout-jump-content');
      const detail = group.slice(0, 3).map(m => `${m.key} ${m.dx},${m.dy}`).join('; ');
      flag(forced === 'layout-jump-late' && nav ? 'layout-jump-nav' : category, `${trigger} | ${group.length} ${nav ? 'pinned' : 'flowing'} control(s) moved: ${detail}`);
    }
  };
  const stop = () => found.some(a => a.severity === 'high') && found.length > 6;

  while (!stop() && (maxSteps ? step < maxSteps : Date.now() - started < budgetMs())) {
    step++;
    tel.update({ steps: step });
    // 1. Async game update with no user input: nothing the player is pointing at may move.
    const beforeAsync = await snapshotStable(page);
    tel.update({ action: `simulate ${cfg.slice}s` });
    const clsBeforeGame = await clsTotal(page);
    const t0 = Date.now();
    const cp = await page.evaluate(s => window.__drk!.advanceBot!(s), cfg.slice);
    const dt = Date.now() - t0;
    const sim = Math.max(1, (cp.tick - tick) / 4);
    tick = cp.tick;
    maxSliceMs = Math.max(maxSliceMs, dt / sim);
    note(`step ${step}: tick ${cp.tick} goal ${cp.goal} phase ${cp.phase}`);
    tel.update({ goal: cp.goal, tick: cp.tick });
    const msPerGameSecond = pace.add(dt, sim);
    if (msPerGameSecond > MAX_MS_PER_GAME_SECOND) flag('slow-sim', `${Math.round(msPerGameSecond)} ms per game second`);
    if (cp.goal < lastGoal) flag('goal-regressed', `goal ${lastGoal} -> ${cp.goal}`);
    // The move to space replaces the whole Workshop, once per run: an unlock too.
    const unlocked = cp.goal > lastGoal || cp.phase !== lastPhase;
    lastPhase = cp.phase;
    if (cp.goal > lastGoal) { lastGoal = cp.goal; lastGoalStep = step; lastGoalTick = cp.tick; }
    await page.waitForTimeout(80);
    reportMoves(compareSnapshots(beforeAsync, await snapshotStable(page)), 'after game update', unlocked ? 'unlock-shift' : undefined);
    if (cp.end) { note('ending reached'); break; }
    const state = await page.evaluate(() => window.__drk!.state());
    // Only a player buys research (no automation does), and a tap is excluded from CLS. The scripted bot buys without a
    // tap: with the tree open, new nodes push the cards below it. Listed in the report, not held against the step.
    if (state.done.length > lastDone && state.tab === 'r') {
      const shift = await clsTotal(page) - clsBeforeGame;
      if (shift > CLS_BUDGET) flag('unlock-shift', `layout shift +${shift.toFixed(3)} when the bot bought research`);
      lastCls += shift;
    }
    // A new material, model or printer type adds its row to a Workshop card, once per run, at a number of pieces that is
    // not a goal. Only the shift of this game update is excused: what the taps below cause still counts.
    else if (state.ph === 1 && contentUnlocked(lastTotal, state.total)) {
      const shift = await clsTotal(page) - clsBeforeGame;
      if (shift > CLS_BUDGET) flag('unlock-shift', `layout shift +${shift.toFixed(3)} when new Workshop content unlocked`);
      lastCls += shift;
    }
    lastDone = state.done.length; lastTotal = state.total;
    const nan = badNumbers(state);
    if (nan.length) flag('state-invalid', `non-finite values: ${nan.join(', ')}`);

    // 2. The seeded hand.
    for (let i = 0; i < cfg.clicks; i++) {
      const r = rand();
      if (profile === 'chaos' && r < 0.1) { tel.action('Escape'); note('Escape'); await page.keyboard.press('Escape'); continue; }
      if (profile === 'chaos' && r < 0.15) {
        const w = [360, 390, 768, 1024, 1366][Math.floor(rand() * 5)];
        tel.action(`resize ${w}`); note(`resize ${w}`);
        await page.setViewportSize({ width: w, height: Math.round(w * (w < 700 ? 2.1 : 0.6)) });
        tel.update({ viewport: page.viewportSize() });
        await page.waitForTimeout(150);
        continue;
      }
      const buttons = await tapTargets(page);
      const n = await buttons.count();
      if (!n) continue;
      const b = buttons.nth(Math.floor(rand() * n));
      // The button can go away after the count (a toast closes): without a limit this waits until the whole test times out.
      const label = ((await b.getAttribute('aria-label', { timeout: 500 }).catch(() => null)) ?? (await b.innerText({ timeout: 500 }).catch(() => ''))).trim().replace(/\s+/g, ' ').slice(0, 40);
      if (FORBIDDEN.test(label)) continue;
      tel.action(`click "${label}"`); note(`click "${label}"`);
      const before = await snapshotStable(page);
      const clsBefore = await clsTotal(page);
      const vp = page.viewportSize();
      await b.click({ timeout: 2000 }).catch(() => note('  click skipped (moved or covered)'));
      await page.waitForTimeout(150);
      // A dialog or panel that animates in after the click is not a late shift: wait for the finite animations the
      // click started (at most 1 s; endless ones such as spinners are ignored), then take the settled snapshot. A slow
      // runner otherwise caught dialogs mid-animation (#575: Settings, Sales).
      await page.evaluate(() => Promise.race([
        Promise.all(document.getAnimations()
          .filter(a => Number.isFinite(Number(a.effect?.getComputedTiming().endTime)))
          .map(a => a.finished.catch(() => undefined))),
        new Promise(r => setTimeout(r, 1000)),
      ])).catch(() => undefined);
      // Changing the text size resizes everything, as asked: its shifts do not count against the step.
      if (/^\d+%$/.test(label)) lastCls += await clsTotal(page) - clsBefore;
      const settled = await snapshotStable(page);
      await page.waitForTimeout(450);
      const later = await snapshotStable(page);
      if (vp && page.viewportSize()?.width === vp.width) {
        // Controls that were not the target must not travel because of a click; navigation chrome never.
        // User-initiated reflow (an accordion opens, a text-size change) is often by design: reported as low, never failing.
        if (!/^\d+%$/.test(label)) reportMoves(compareSnapshots(before, settled).filter(x => x.nav), `after click "${label}"`, 'layout-jump-click');
        // Anything still moving 150 ms after the click settled is a late shift (async content landing under the finger).
        reportMoves(compareSnapshots(settled, later, 1.5, 6), `0.5 s after click "${label}"`, 'layout-jump-late');
      }
    }
    await page.waitForTimeout(100);
    for (const p of await uiProblems(page)) {
      const m = p.match(/^(invalid text|horizontal overflow|button off screen|button without a name|\d+ dialogs)/)?.[1] ?? '';
      flag(m.startsWith('invalid') ? 'ui-text-invalid' : m.startsWith('horizontal') ? 'overflow' : m.startsWith('button off') ? 'offscreen' : m.startsWith('button without') ? 'no-name' : 'dialogs-stacked', p);
    }
    for (const e of errors.splice(0)) flag(e.startsWith('external-request') ? 'external-request' : 'js-error', e);
    const cls = await clsTotal(page);
    const { culprit, count } = await clsCulprit(page, lastClsEntries);
    if (cls - lastCls > CLS_BUDGET) flag(unlocked ? 'unlock-shift' : 'layout-shift', `layout shift +${(cls - lastCls).toFixed(3)} in one step (> ${CLS_BUDGET}), total ${cls.toFixed(3)} | largest: ${culprit}`);
    lastCls = cls; lastClsEntries = count;
    if (step % 8 === 0) await page.keyboard.press('Escape');
    if (Date.now() - lastHeapAt > preset().heapEverySec * 1000) { lastHeapAt = Date.now(); await sampleMemory(); }
  }

  await sampleMemory();
  const verdict = analyzeMemory(memSamples);
  if (verdict.leak) flag('memory-leak', verdict.reason);
  const nodes1 = memSamples.at(-1)?.nodes ?? 0;
  if (nodes1 > Math.max(nodes0 * 4, nodes0 + 3000)) flag('dom-growth', `DOM grew ${nodes0} -> ${nodes1} nodes`);
  const stalledMinutes = (tick - lastGoalTick) / TICKS_PER_MINUTE;
  if (stalledMinutes > stallLimitMinutes(lastGoal) && lastGoal < GOALS.length && !maxSteps) flag('no-progress', `no new goal in ${Math.round(stalledMinutes)} game minutes (goal ${lastGoal})`);

  const failing = found.filter(a => a.severity !== 'low');
  const summary = { profile, seed, project: testInfo.project.name, preset: presetName(), minutes: budgetMinutes(), viewport: page.viewportSize(), steps: step, actions: tel.status.actions,
    goal: lastGoal, goals: GOALS.length, tick, stalledSteps: step - lastGoalStep, maxMsPerGameSecond: Math.round(maxSliceMs), memory: verdict, memorySamples: memSamples.length, memorySeries: memSamples.map(m => [Math.round(m.tMin * 100) / 100, m.heapMB, m.stateKB, m.nodes]), anomalies: found, repeatsSuppressed: [...repeats.values()].reduce((a, n) => a + Math.max(0, n - REPEAT_CAP), 0) };
  mkdirSync(testInfo.outputDir, { recursive: true });
  writeFileSync(testInfo.outputPath('bot-summary.json'), JSON.stringify(summary, null, 1));
  writeFileSync(testInfo.outputPath('action-log.txt'), log.join('\n'));
  await testInfo.attach('bot-summary', { path: testInfo.outputPath('bot-summary.json') });
  await testInfo.attach('action-log', { path: testInfo.outputPath('action-log.txt') });
  if (failing.length) await page.screenshot({ path: testInfo.outputPath('failure.png') }).then(() => testInfo.attach('failure', { path: testInfo.outputPath('failure.png') }));
  await tel.finish(failing.length ? 'failed' : 'passed');
  // One line per anomaly in a fixed format: scripts/nightly-summary.mjs groups failures from the JSON report by it.
  const report = failing.map(a => `[${a.category}/${a.severity}] step ${a.step}: ${a.message}`);
  expect(report, `nightly-run seed=${seed} profile=${profile} project=${testInfo.project.name} steps=${step}`).toEqual([]);
  if (!maxSteps) expect(lastGoal, 'bot made no progress at all').toBeGreaterThan(0);
});
