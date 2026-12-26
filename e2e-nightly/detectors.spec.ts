import { expect, test } from '@playwright/test';
import { compareSnapshots, snapshotStable } from './layout';
import { badNumbers, tapTargets } from './lib';

// The detectors must see a fault when one is injected, otherwise a green night proves nothing.
const page1 = (script: string) => `<!DOCTYPE html><style>body{margin:0;height:3000px}#bar{position:fixed;top:0;left:0;right:0;height:48px}#c{margin-top:200px}</style>
<div id="bar"><button id="tab">Workshop</button></div><div id="c"><button>Buy</button></div><script>${script}</script>`;

test('a fixed tab bar that slides after an async update is flagged', async ({ page }) => {
  await page.setContent(page1(`setTimeout(() => { document.getElementById('bar').style.top = '9px'; }, 200)`));
  const a = await snapshotStable(page);
  await page.waitForTimeout(400);
  const moves = compareSnapshots(a, await snapshotStable(page));
  expect(moves.map(m => m.key)).toEqual(['button:Workshop (pinned)#1']);
});

test('a HUD button is not mistaken for a button of the same name on the page', async ({ page }) => {
  await page.setContent(`<!DOCTYPE html><style>body{margin:0;height:3000px}#pop{position:fixed;top:0;height:48px}#c{margin-top:200px}</style>
<div id="pop"><button id="x">Buy 1 kg short</button></div><div id="c"><button>Buy 1 kg short</button></div>`);
  const a = await snapshotStable(page);
  await page.evaluate(() => { document.getElementById('x')!.textContent = 'Buy 1 kg'; document.getElementById('c')!.style.marginTop = '260px'; });
  expect(compareSnapshots(a, await snapshotStable(page)).filter(m => m.nav)).toEqual([]);
});

test('scrolling and a stuck bar are not movement', async ({ page }) => {
  await page.setContent(page1(''));
  const a = await snapshotStable(page);
  await page.evaluate(() => window.scrollTo(0, 600));
  expect(compareSnapshots(a, await snapshotStable(page))).toEqual([]);
});

test('a window scroll that keeps content on screen is not movement', async ({ page }) => {
  await page.setContent(page1(''));
  const a = await snapshotStable(page);
  await page.evaluate(() => window.scrollTo(0, 120));
  const b = await snapshotStable(page);
  expect(b['button:Buy#1']).toBeDefined();
  expect(compareSnapshots(a, b)).toEqual([]);
});

test('equal buttons that scroll in and out are not mistaken for each other', async ({ page }) => {
  const rows = Array.from({ length: 30 }, () => '<p style="margin:0;height:90px"><button>Buy 1 kg</button></p>').join('');
  await page.setContent(`<!DOCTYPE html><style>body{margin:0}</style><div id="top"></div>${rows}`);
  const a = await snapshotStable(page);
  await page.evaluate(() => window.scrollTo(0, 230));
  const b = await snapshotStable(page);
  expect(compareSnapshots(a, b)).toEqual([]);
  // A push is still seen in the middle of a scroll.
  await page.evaluate(() => { document.getElementById('top')!.style.height = '60px'; window.scrollTo(0, 400); });
  expect(compareSnapshots(b, await snapshotStable(page)).length).toBeGreaterThan(3);
});

test('form fields are named by their label, not by their order on the page', async ({ page }) => {
  await page.setContent(`<!DOCTYPE html><div id="top"></div><label for="p">Price</label><input id="p">
<script>setTimeout(() => { document.getElementById('top').innerHTML = '<label><input type="checkbox">Auto</label>'; }, 100)</script>`);
  const a = await snapshotStable(page);
  await page.waitForTimeout(300);
  const b = await snapshotStable(page);
  expect(Object.keys(b).sort()).toEqual(['input:Auto#1', 'input:Price#1']);
  expect(compareSnapshots(a, b).filter(m => m.key !== 'input:Price#1')).toEqual([]);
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
