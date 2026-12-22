import type { Page } from '@playwright/test';
import { SAVE_VERSION } from '../src/core/state';
import garage from '../promo/states/garage.json' with { type: 'json' };
import workshop from '../promo/states/workshop.json' with { type: 'json' };
import factory from '../promo/states/factory.json' with { type: 'json' };
import research from '../promo/states/research.json' with { type: 'json' };
import space from '../promo/states/space.json' with { type: 'json' };

const saves = { garage, workshop, factory, research, space };
export type Stage = keyof typeof saves;

/** The stage saves predate `manualWork`. A player this far has pressed Print, so the first-run cue on the button
 *  (systems/hints.ts printCue) must not show. */
export async function loadStage(page: Page, stage: Stage) {
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(save => window.__drk!.load(save), JSON.stringify({ manualWork: 1, ...saves[stage] }));
}

export const printerSceneSave = {
  ...factory,
  v: SAVE_VERSION,
  mdls: ['fig', 'miniature', 'gardenStatue'],
  printers: { resin: 2, industrial: 3 },
  fleet: { miniature: 2, gardenStatue: 2 },
  materialStock: { resin: 50_000, petg: 50_000 },
  techs: ['industrial'],
  curing: [{ id: 'miniature', w: 6, t: 30, p: 0, c: null }],
};

/** Resume through the real verified clock with an accepted order and limited filament. */
export async function openAwaySummary(page: Page) {
  const now = new Date('2026-02-03T12:00:00Z');
  // Freeze the page timers until the summary is open: the game loop would otherwise tick live while the first server
  // time sample is still in flight, and a goal or reputation point reached then is not part of the offline summary.
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(+now + 1000));
  await page.route(url => url.searchParams.has('_clock'), route => route.fulfill({ status: 200, headers: { Date: now.toUTCString() } }));
  await page.addInitScript(save => {
    localStorage.setItem('drukarnia-v3', JSON.stringify(save));
    localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true }));
  }, {
    v: SAVE_VERSION,
    goal: 6, total: 750, auto: 9, fil: 8000, inv: 20, zl: 1500, dem: 8, serverThrough: +now - 12 * 60_000,
    ord: { n: 2, got: 0, time: 60, left: 1, offer: 0, acc: true, c: 0, pay: 123 },
  });
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(() => history.replaceState(null, '', '#debug&mockads'));
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Welcome back' });
  await dialog.waitFor();
  await page.clock.resume();
  return dialog;
}
