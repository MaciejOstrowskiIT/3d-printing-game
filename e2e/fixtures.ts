import type { Page } from '@playwright/test';
import { SAVE_VERSION } from '../src/core/state';
import garage from '../promo/states/garage.json' with { type: 'json' };
import workshop from '../promo/states/workshop.json' with { type: 'json' };
import factory from '../promo/states/factory.json' with { type: 'json' };
import research from '../promo/states/research.json' with { type: 'json' };
import space from '../promo/states/space.json' with { type: 'json' };

const saves = { garage, workshop, factory, research, space };
export type Stage = keyof typeof saves;

export async function loadStage(page: Page, stage: Stage) {
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(save => window.__drk!.load(save), JSON.stringify(saves[stage]));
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
