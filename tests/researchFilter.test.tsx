// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { beforeAll, describe, expect, it } from 'vitest';
import { NODE } from '../src/content/tree';
import { createState } from '../src/core/state';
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
});
