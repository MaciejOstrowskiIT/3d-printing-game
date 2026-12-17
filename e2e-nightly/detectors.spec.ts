import { expect, test } from '@playwright/test';
import { compareSnapshots, snapshotStable } from './layout';
import { badNumbers, tapTargets } from './lib';

// The detectors must see a fault when one is injected, otherwise a green night proves nothing.
const page1 = (script: string) => `<style>body{margin:0;height:3000px}#bar{position:fixed;top:0;left:0;right:0;height:48px}#c{margin-top:200px}</style>
<div id="bar"><button id="tab">Workshop</button></div><div id="c"><button>Buy</button></div><script>${script}</script>`;

test('a fixed tab bar that slides after an async update is flagged', async ({ page }) => {
  await page.setContent(page1(`setTimeout(() => { document.getElementById('bar').style.top = '9px'; }, 200)`));
  const a = await snapshotStable(page);
  await page.waitForTimeout(400);
  const moves = compareSnapshots(a, await snapshotStable(page));
  expect(moves.map(m => m.key)).toEqual(['button:Workshop#1']);
});

test('scrolling and a stuck bar are not movement', async ({ page }) => {
  await page.setContent(page1(''));
  const a = await snapshotStable(page);
  await page.evaluate(() => window.scrollTo(0, 600));
  expect(compareSnapshots(a, await snapshotStable(page))).toEqual([]);
});

test('content pushed down by late-arriving content is flagged', async ({ page }) => {
  await page.setContent(page1(`setTimeout(() => { document.getElementById('c').style.marginTop = '260px'; }, 100)`));
  const a = await snapshotStable(page);
  await page.waitForTimeout(300);
  expect(compareSnapshots(a, await snapshotStable(page)).map(m => m.key)).toEqual(['button:Buy#1']);
});

test('non-finite numbers in state are found', () => {
  expect(badNumbers({ a: 1, b: { c: [1, NaN] }, d: Infinity })).toEqual(['s.b.c[1]=NaN', 's.d=Infinity']);
});

test('the hand taps only inside an open modal: a phone sheet or a dialog', async ({ page }) => {
  const labels = async () => (await (await tapTargets(page)).allInnerTexts()).sort();
  await page.setContent(`<!DOCTYPE html><button>Page</button><div id="sheet" role="dialog" aria-modal="true" hidden><button>Close</button></div>
<dialog id="d"><button>OK</button></dialog>`);
  expect(await labels()).toEqual(['Page']);
  await page.evaluate(() => { document.getElementById('sheet')!.hidden = false; });
  expect(await labels()).toEqual(['Close']);
  await page.evaluate(() => { document.getElementById('sheet')!.hidden = true; (document.getElementById('d') as HTMLDialogElement).showModal(); });
  expect(await labels()).toEqual(['OK']);
});
