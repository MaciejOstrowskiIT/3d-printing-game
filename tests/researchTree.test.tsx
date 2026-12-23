// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { beforeAll, describe, expect, it } from 'vitest';
import { BRANCHES, NODE, prereqs, TREE } from '../src/content/tree';
import { createState } from '../src/core/state';
import { NODE_ICON } from '../src/ui/components/research/nodeIcons';
import { BRANCH_LAYOUT, elbow, planBranches } from '../src/ui/components/research/treeLayout';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();
beforeAll(() => { window.scrollTo = () => {}; });

const all = BRANCHES.map((_, c) => c);

describe('research tree layout', () => {
  it('places every node once, below its parent, with an icon', () => {
    for (const n of TREE) {
      const l = BRANCH_LAYOUT[n.col], parent = l.parent[n.id];
      expect(l.x[n.id], n.id).toBeGreaterThanOrEqual(0);
      if (parent) {
        expect(prereqs(n)).toContain(parent);
        expect(l.depth[n.id]).toBe(l.depth[parent] + 1);
      } else expect(l.depth[n.id]).toBe(1);
      expect(NODE_ICON[n.id], `icon of ${n.id}`).toBeTruthy();
    }
    expect(Object.keys(NODE_ICON).sort()).toEqual(TREE.map(n => n.id).sort());
  });

  const sets: [string, number[]][] = [['all branches', all], ['before liftoff', all.filter(c => c !== 3 && c !== 8)], ...all.map((c): [string, number[]] => [BRANCHES[c][1][0], [c]])];
  it.each(sets)('keeps nodes a full column apart: %s', (_name, cols) => {
    const plan = planBranches(cols);
    const rows = new Map<number, number[]>();
    for (const n of TREE.filter(x => cols.includes(x.col))) {
      const l = BRANCH_LAYOUT[n.col], x = plan.offset[n.col] + l.x[n.id];
      expect(x).toBeGreaterThanOrEqual(-1e-9);
      expect(x).toBeLessThanOrEqual(plan.span + 1e-9);
      rows.set(l.depth[n.id], [...(rows.get(l.depth[n.id]) ?? []), x]);
    }
    for (const xs of rows.values()) {
      xs.sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(1 - 1e-9);
    }
  });

  it('draws a straight connector under the parent and an elbow otherwise', () => {
    expect(elbow(10, 0, 10, 50)).toBe('M10 0V50');
    expect(elbow(10, 0, 60, 50)).toMatch(/^M10 0V26q.*V50$/);
  });
});

describe('research tree', () => {
  const state = (over = {}) => ({ ...createState(), goal: 8, tab: 'r' as const, total: 200, sold: 60, auto: 5, ops: 1000, zl: 100, done: ['profil', 'dysza', 'fw'], ...over });

  it('a press on a node only selects it; Unlock buys it', async () => {
    const c = renderHealthyApp(state(), 'en');
    const node = c.querySelector<HTMLButtonElement>('#n-autobuy')!;
    fireEvent.click(node, { detail: 1 });
    await waitFor(() => expect(node.getAttribute('aria-pressed')).toBe('true'));
    expect(node.classList.contains('ready')).toBe(true);
    expect(c.querySelector('.tree-detail')?.textContent).toContain(NODE.autobuy.d[1]);
    fireEvent.click(c.querySelector<HTMLButtonElement>('.tree-unlock')!);
    await waitFor(() => expect(c.querySelector('#n-autobuy.done')).not.toBeNull());
    expect(c.querySelector<HTMLElement>('.tree-detail')!.dataset.node).toBe('autobuy');
  });

  it('Unlock does nothing for a node that cannot be bought', async () => {
    const c = renderHealthyApp(state(), 'en');
    fireEvent.click(c.querySelector<HTMLButtonElement>('#n-hurt')!);
    await waitFor(() => expect(c.querySelector('.tree-detail.avail[data-node=hurt]')).not.toBeNull());
    fireEvent.click(c.querySelector<HTMLButtonElement>('.tree-unlock')!);
    expect(c.querySelector('#n-hurt.done')).toBeNull();
  });

  it('undiscovered nodes are locks: no name on screen, for screen readers or through the search', async () => {
    const c = renderHealthyApp(state(), 'en');
    const locked = c.querySelector<HTMLButtonElement>('#n-replik')!;
    const [name, effect] = [NODE.replik.n[1], NODE.replik.d[1]];
    expect(locked.classList.contains('locked')).toBe(true);
    fireEvent.click(locked);
    await waitFor(() => expect(c.querySelector('.tree-detail.locked')).not.toBeNull());
    expect(c.querySelector('.tree-card')!.textContent).not.toContain(name);
    expect(c.querySelector('.tree-card')!.textContent).not.toContain(effect);
    fireEvent.input(c.querySelector<HTMLInputElement>('.tsearch')!, { target: { value: name } });
    await waitFor(() => expect(c.querySelector('.tree #n-replik')).toBeNull());
  });

  it('a requirement chip selects that research, also in another branch', async () => {
    const c = renderHealthyApp(state(), 'en');
    fireEvent.click(c.querySelector<HTMLButtonElement>('#n-autobuy')!);
    const chip = await waitFor(() => { const el = c.querySelector<HTMLButtonElement>('.td-reqs .rqchip.met'); expect(el).not.toBeNull(); return el!; });
    fireEvent.click(chip);
    await waitFor(() => expect(c.querySelector<HTMLElement>('.tree-detail')!.dataset.node).toBe('dysza'));
    expect(c.querySelector('.brsel button[aria-pressed=true]')?.textContent).toMatch(/^Production/);
  });

  it('a requirement chip clears a filter that hides its research', async () => {
    const c = renderHealthyApp(state(), 'en');
    const filter = (name: string) => [...c.querySelectorAll<HTMLButtonElement>('.tfilter .seg button')].find(b => b.textContent === name)!;
    fireEvent.click(c.querySelector<HTMLButtonElement>('#n-autobuy')!);
    fireEvent.click(filter('Available now'));
    await waitFor(() => expect(c.querySelector('#n-dysza')).toBeNull());
    fireEvent.click(c.querySelector<HTMLButtonElement>('.td-reqs .rqchip')!);
    await waitFor(() => expect(c.querySelector('#n-dysza')?.getAttribute('aria-pressed')).toBe('true'));
    expect(filter('All').getAttribute('aria-pressed')).toBe('true');
  });

  it('nodes outside the filter leave a dot, so the tree keeps its shape', async () => {
    const c = renderHealthyApp(state(), 'en');
    const cells = c.querySelectorAll('.tree .ncell').length;
    fireEvent.click([...c.querySelectorAll<HTMLButtonElement>('.tfilter .seg button')].find(b => b.textContent === 'Unlocked')!);
    await waitFor(() => expect(c.querySelectorAll('.tree .node:not(.done)').length).toBe(0));
    expect(c.querySelectorAll('.tree .ncell').length).toBe(cells);
    expect(c.querySelectorAll('.tree .ncell.off .ghost').length).toBeGreaterThan(0);
  });
});
