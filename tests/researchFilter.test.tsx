// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NODE, TREE } from '../src/content/tree';
import { opsBaseRate, opsCap, opsRate } from '../src/core/formulas';
import { createState } from '../src/core/state';
import { nodeStatus } from '../src/systems/research';
import { nextResearch } from '../src/ui/components/research/nextResearch';
import { nodeProgress } from '../src/ui/components/research/nodeProgress';
import { treeMatch } from '../src/ui/components/research/tree';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();
beforeAll(() => { window.scrollTo = () => {}; });

describe('treeMatch', () => {
  const n = NODE.dysza;
  it('filters by status', () => {
    expect(treeMatch('ready', n, 'now', '', 1)).toBe(true);
    expect(treeMatch('avail', n, 'now', '', 1)).toBe(false);
    expect(treeMatch('done', n, 'done', '', 1)).toBe(true);
    expect(treeMatch('ready', n, 'done', '', 1)).toBe(false);
    expect(treeMatch('locked', n, 'all', '', 1)).toBe(true);
  });
  it('searches the name and the effect, in the given language', () => {
    expect(treeMatch('ready', n, 'all', n.n[1].slice(0, 4).toUpperCase(), 1)).toBe(true);
    expect(treeMatch('ready', n, 'all', n.d[0].slice(0, 5), 0)).toBe(true);
    expect(treeMatch('ready', n, 'all', 'zzzz-no-such-thing', 1)).toBe(false);
  });
});

describe('research tree filters', () => {
  const state = () => ({ ...createState(), goal: 8, tab: 'r' as const, total: 1e6, ops: 1e9, zl: 1e9, done: [] });
  afterEach(() => vi.restoreAllMocks());

  it('the filter and the search narrow the nodes', async () => {
    const c = renderHealthyApp(state(), 'en');
    await waitFor(() => expect(c.querySelector('.tree')).not.toBeNull());
    const count = () => c.querySelectorAll('.tree .node').length;
    const all = count();
    expect(all).toBeGreaterThan(1);
    fireEvent.click([...c.querySelectorAll<HTMLButtonElement>('.tfilter .seg button')].find(b => b.textContent === 'Available now')!);
    await waitFor(() => expect(c.querySelectorAll('.tree .node:not(.ready)').length).toBe(0));
    const ready = count();
    expect(ready).toBeGreaterThan(0);
    expect(ready).toBeLessThanOrEqual(all);
    const input = c.querySelector<HTMLInputElement>('.tsearch')!;
    fireEvent.input(input, { target: { value: 'zzzz-no-such-thing' } });
    await waitFor(() => expect(count()).toBe(0));
    expect(c.querySelector('.tree-none')).not.toBeNull();
  });

  it('keeps an active search visible and clearable after resizing to a phone', async () => {
    const wide = Object.assign(new EventTarget(), { media: '(min-width: 821px)', matches: true });
    const matchMedia = window.matchMedia;
    vi.spyOn(window, 'matchMedia').mockImplementation(media => media === wide.media ? wide as MediaQueryList : matchMedia(media));

    const c = renderHealthyApp({ ...state(), ops: 0, zl: 0 }, 'en');
    const search = () => c.querySelector<HTMLInputElement>('.tsearch');
    const query = 'zzzz-no-such-thing';
    expect(c.querySelectorAll('.tree .node').length).toBeGreaterThan(0);
    fireEvent.input(search()!, { target: { value: query } });
    await waitFor(() => expect(c.querySelector('.tree-none')).not.toBeNull());

    wide.matches = false;
    wide.dispatchEvent(new Event('change'));
    await waitFor(() => expect(c.querySelector('.tree-info-btn')).not.toBeNull());
    expect(search()?.value).toBe(query);

    fireEvent.input(search()!, { target: { value: '' } });
    await waitFor(() => expect(c.querySelectorAll('.tree .node').length).toBeGreaterThan(0));
    expect(search()).toBeNull();
  });
});

describe('nextResearch (#318)', () => {
  const early = () => ({ ...createState(), goal: 8, ops: 0, zl: 0, done: [] });

  it('picks the cheapest node that is only waiting for resources, with what is missing and when', () => {
    const s = early();
    const x = nextResearch(s, TREE)!;
    expect(x).not.toBeNull();
    expect(nodeStatus(s, x.node)).toBe('avail');
    const cheaper = TREE.filter(n => nodeStatus(s, n) === 'avail' && n.ops < x.node.ops);
    expect(cheaper).toEqual([]);
    expect(x.ops).toBe(x.node.ops);
    expect(x.overCap).toBe(x.node.ops > opsCap(s));
    if (!x.overCap && !x.zl) expect(x.eta).toBeCloseTo(x.node.ops / opsRate(s));
  });

  it('flags a node whose power cost is above the memory limit, with no time estimate', () => {
    const s = { ...early(), mem: 0 };
    const x = nextResearch(s, TREE)!;
    expect(x.overCap).toBe(true);
    expect(x.eta).toBeNull();
  });

  it('uses the base compute rate after the surge expires', () => {
    const node = NODE.chlodzenie;
    const s = { ...early(), surgeT: 1 };
    const computeAfterSurge = node.ops - s.surgeT * opsRate(s);
    expect(nextResearch(s, [node])?.eta).toBeCloseTo(s.surgeT + computeAfterSurge / opsBaseRate(s));
  });

  it('uses the boosted rate if the node will be affordable during the surge', () => {
    const node = NODE.chlodzenie;
    const s = { ...early(), ops: node.ops - 1, surgeT: 1 };
    expect(nextResearch(s, [node])?.eta).toBeCloseTo(1 / opsRate(s));
  });

  it('is null when everything is affordable', () => {
    expect(nextResearch({ ...early(), ops: 1e9, zl: 1e9 }, TREE)).toBeNull();
  });
});

describe('research tree on a phone (#318)', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: media === '(prefers-reduced-motion: reduce)', addEventListener() {}, removeEventListener() {} }));
  });
  // Back to the harness's wide screen for the other tests.
  afterEach(() => {
    vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: media === '(prefers-reduced-motion: reduce)' || media.startsWith('(min-width:'), addEventListener() {}, removeEventListener() {} }));
  });

  it('opens on all nodes and names the next one to save up for', async () => {
    const c = renderHealthyApp({ ...createState(), goal: 8, tab: 'r' as const, total: 1e6, ops: 0, zl: 0, done: [] }, 'en');
    await waitFor(() => expect(c.querySelector('.tree-next')).not.toBeNull());
    fireEvent.click(c.querySelector<HTMLButtonElement>('.tree-filter-btn')!);
    const pressed = c.querySelector('#tree-filter-pop .tfilter .seg button[aria-pressed="true"]');
    expect(pressed?.textContent).toBe('All');
    expect(c.querySelectorAll('.tree .node').length).toBeGreaterThan(0);
    expect(c.querySelector('.tree-none')).toBeNull();
    const next = c.querySelector<HTMLButtonElement>('.tree-next')!;
    expect(next.textContent).toMatch(/^Next: .+ short/);
    fireEvent.click(next);
    await waitFor(() => expect(c.querySelector('.ncell.focus')).not.toBeNull());
  });

  it('opens with a research that can be bought selected, so it is one tap away', async () => {
    const c = renderHealthyApp({ ...createState(), goal: 8, tab: 'r' as const, total: 1e6, ops: 1e9, zl: 1e9, done: [] }, 'en');
    await waitFor(() => expect(c.querySelector('.tree')).not.toBeNull());
    expect(c.querySelector('.ncell.focus .node')?.classList.contains('ready')).toBe(true);
    const id = c.querySelector<HTMLElement>('.tree-detail')!.dataset.node!;
    fireEvent.click(c.querySelector<HTMLButtonElement>('.tree-unlock')!);
    await waitFor(() => expect(c.querySelector(`#n-${id}.done`)).not.toBeNull());
    expect(c.querySelector('.tree-next')).toBeNull();
  });

  it('opens the branch with ready research across pages in one chip row (#318, #348)', async () => {
    const c = renderHealthyApp({ ...createState(), goal: 8, tab: 'r', br: 0, ops: NODE.chlodzenie.ops }, 'en');
    await waitFor(() => expect(c.querySelector('.ncell:not(.off) #n-chlodzenie.ready')).not.toBeNull());
    expect(c.querySelector('.brsel button[aria-pressed="true"]')?.textContent).toMatch(/\(1\)$/);
    expect(c.querySelector('.tree-none')).toBeNull();

    const other = [...c.querySelectorAll<HTMLButtonElement>('.brsel button')].find(b => b.getAttribute('aria-pressed') === 'false')!;
    fireEvent.click(other);
    await waitFor(() => expect(other.getAttribute('aria-pressed')).toBe('true'));
  });

  it('toggles legend and filter popovers and closes them on Escape (#348)', async () => {
    const c = renderHealthyApp({ ...createState(), goal: 8, tab: 'r', total: 1e6, ops: 1e9, zl: 1e9, done: [] }, 'en');
    const infoBtn = c.querySelector<HTMLButtonElement>('.tree-info-btn')!;
    const filterBtn = c.querySelector<HTMLButtonElement>('.tree-filter-btn')!;
    expect(c.querySelector('#tree-help-pop')).toBeNull();
    expect(c.querySelector('#tree-filter-pop')).toBeNull();

    fireEvent.click(infoBtn);
    await waitFor(() => expect(c.querySelector('#tree-help-pop .legend')).not.toBeNull());
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(c.querySelector('#tree-help-pop')).toBeNull());

    fireEvent.click(filterBtn);
    await waitFor(() => expect(c.querySelector('#tree-filter-pop .tfilter')).not.toBeNull());
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(c.querySelector('#tree-filter-pop')).toBeNull());
  });

  it('searches across all unlocked branches on phones even when the match is on another page (#348)', async () => {
    const done = ['profil', 'dysza', 'chlodzenie', 'sklep', 'reklama', 'b2b', 'kolejka', 'autokup', 'monitoring'];
    const c = renderHealthyApp({ ...createState(), goal: 12, tab: 'r', br: 0, total: 1e6, ops: 1e9, zl: 1e9, done }, 'en');
    fireEvent.click(c.querySelector<HTMLButtonElement>('.tree-filter-btn')!);
    fireEvent.click([...c.querySelectorAll<HTMLButtonElement>('#tree-filter-pop .tfilter .seg button')].find(b => b.textContent === 'All')!);
    const input = await waitFor(() => {
      const el = c.querySelector<HTMLInputElement>('#tree-filter-pop .tsearch');
      expect(el).not.toBeNull();
      return el!;
    });
    fireEvent.input(input, { target: { value: NODE.chlodzenie.n[1] } });
    await waitFor(() => expect(c.querySelector('.ncell:not(.off) #n-chlodzenie')).not.toBeNull());
    expect(c.querySelector('.tree-none')).toBeNull();
  });
});

describe('nodeProgress and tree node progress (#347)', () => {
  it('computes bottleneck progress and missing resources across ops and funds', () => {
    const node = NODE.dysza;
    const s = { ...createState(), mem: 10, ops: Math.floor(node.ops / 2), zl: 0 };
    const p = nodeProgress(s, node);
    expect(p.memoryShort).toBe(false);
    expect(p.pct).toBeCloseTo(node.zl ? 0 : 50, 0);
    expect(p.text).toMatch(/missing:/i);
  });

  it('flags memoryShort when compute cost exceeds memory capacity', () => {
    const node = NODE.dysza;
    const s = { ...createState(), mem: 0, ops: 0, zl: 1e9 };
    const p = nodeProgress(s, node);
    expect(p.memoryShort).toBe(true);
    expect(p.text).toMatch(/add memory/i);
  });

  it('shows costs as meters and the missing resources of the selected node, and warns on memory cap', async () => {
    const c = renderHealthyApp({ ...createState(), goal: 8, tab: 'r', total: 1e6, mem: 0, ops: 10, zl: 0, done: [] }, 'en');
    await waitFor(() => expect(c.querySelector('.tree .node.avail')).not.toBeNull());
    const avail = c.querySelector<HTMLButtonElement>('.tree .node.avail')!;
    fireEvent.click(avail);
    await waitFor(() => expect(c.querySelector('.tree-detail.avail .td-row .meter')).not.toBeNull());
    expect(c.querySelector('.td-line.bad')?.textContent).toMatch(/add memory/i);
    expect(avail.classList.contains('mem-short')).toBe(true);
  });

  it('shows no costs for a finished node', async () => {
    const c = renderHealthyApp({ ...createState(), goal: 8, tab: 'r', total: 1e6, ops: 1e9, zl: 1e9, done: ['profil'] }, 'en');
    await waitFor(() => expect(c.querySelector('#n-profil.done')).not.toBeNull());
    fireEvent.click(c.querySelector<HTMLButtonElement>('#n-profil')!);
    await waitFor(() => expect(c.querySelector('.tree-detail.done')).not.toBeNull());
    expect(c.querySelector('.td-row')).toBeNull();
    expect(c.querySelector('.tree-unlock')?.getAttribute('aria-disabled')).toBe('true');
  });
});
