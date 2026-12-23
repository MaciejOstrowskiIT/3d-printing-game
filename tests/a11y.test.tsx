// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { computeAccessibleName } from 'dom-accessibility-api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createState } from '../src/core/state';
import { createAnnouncer } from '../src/ui/announce';
import { act, game, loadDebugState } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();

const researchState = () => ({ ...createState(), goal: 5, total: 5000, zl: 100 });

describe('main tabs', () => {
  it('are a tablist with one tab in the Tab order and a labelled tab panel', () => {
    const c = renderHealthyApp(researchState(), 'en');
    const list = c.querySelector('.hud [role="tablist"]')!;
    expect(computeAccessibleName(list)).toBe('Game views');
    const tabs = [...list.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(tabs.map(tab => tab.textContent)).toEqual(['Workshop', 'Research', 'Achievements']);
    expect(tabs.map(tab => tab.tabIndex)).toEqual([0, -1, -1]);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    const panel = c.querySelector('[role="tabpanel"]')!;
    expect(tabs[0].getAttribute('aria-controls')).toBe(panel.id);
    expect(computeAccessibleName(panel)).toBe('Workshop');
  });

  it('move with the arrow keys, Home and End', () => {
    const c = renderHealthyApp(researchState(), 'en');
    const list = c.querySelector<HTMLElement>('.hud [role="tablist"]')!;
    const tab = (name: string) => [...list.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(b => b.textContent === name)!;
    tab('Workshop').focus();
    fireEvent.keyDown(tab('Workshop'), { key: 'ArrowRight' });
    expect(game.s.tab).toBe('r');
    expect(document.activeElement).toBe(tab('Research'));
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(game.s.tab).toBe('a');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(game.s.tab).toBe('w');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    expect(game.s.tab).toBe('a');
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(game.s.tab).toBe('w');
  });

  it('on the phone dock are navigation buttons with aria-current, not tabs', () => {
    const c = renderHealthyApp(researchState(), 'en');
    const dock = c.ownerDocument.querySelector('.dock')!;
    expect(dock.tagName).toBe('NAV');
    expect(dock.querySelector('[role="tab"], [role="tablist"]')).toBeNull();
    const current = [...dock.querySelectorAll('[aria-current="page"]')];
    expect(current.map(b => computeAccessibleName(b))).toEqual(['Production']);
  });

  it('read badges as text instead of a bare "!" or number', () => {
    const c = renderHealthyApp({ ...researchState(), ops: 1e9 }, 'en');
    const dots = [...c.ownerDocument.querySelectorAll('.tab .dot')];
    expect(dots.length).toBeGreaterThan(0);
    for (const dot of dots) expect(dot.getAttribute('aria-hidden')).toBe('true');
    const research = c.querySelector('.hud [role="tab"].tabR')!;
    expect(computeAccessibleName(research)).toMatch(/^Research \(\d+ ready\)$/);
  });
});

describe('HUD chips', () => {
  it('open their panel with Enter or Space', () => {
    const c = renderHealthyApp({ ...researchState(), zl: 50 }, 'en');
    const funds = c.querySelector<HTMLElement>('.chips .chip.has-pop')!;
    expect(funds.getAttribute('role')).toBe('button');
    expect(funds.tabIndex).toBe(0);
    fireEvent.keyDown(funds, { key: ' ' });
    expect(funds.getAttribute('aria-expanded')).toBe('true');
    expect(c.querySelector('.hud-pop[role="dialog"]')).not.toBeNull();
    fireEvent.keyDown(funds, { key: 'Enter' });
    expect(c.querySelector('.hud-pop')).toBeNull();
  });
});

describe('goal announcements', () => {
  it('keeps ticking goal progress out of the live region and announces goal changes', async () => {
    const c = renderHealthyApp({ ...createState(), goal: 0, total: 0, fil: 1000 }, 'en');
    const goal = c.querySelector('.goal')!;
    expect(goal.getAttribute('aria-live')).toBeNull();
    const counter = goal.querySelector('.gt span:last-child')!;
    expect(counter.closest('[aria-live]')).toBeNull();
    const live = goal.querySelector('.goal-live[aria-live="polite"]')!;
    expect(live).not.toBeNull();
    expect(live.textContent).toBe('');

    act('print');
    await waitFor(() => expect(counter.textContent).toBe('1 / 10'));
    expect(live.textContent).toBe('');

    loadDebugState({ ...createState(), goal: 1, total: 10, fil: 1000 });
    await waitFor(() => expect(live.textContent).toContain('Goal 2 of '));
  });
});

describe('log announcements', () => {
  it('has a polite live region', () => {
    const c = renderHealthyApp(researchState(), 'en');
    const region = c.ownerDocument.querySelector('[role="log"][aria-live="polite"]');
    expect(region).not.toBeNull();
  });
});

describe('createAnnouncer', () => {
  afterEach(() => vi.useRealTimers());

  it('says the first message at once and batches the rest, at most every interval', () => {
    vi.useFakeTimers();
    const said: string[] = [];
    const a = createAnnouncer(text => said.push(text), { interval: 4000, max: 2 });
    a.push('one');
    expect(said).toEqual(['one']);
    a.push('two'); a.push('three'); a.push('four');
    expect(said).toEqual(['one']);
    vi.advanceTimersByTime(3999);
    expect(said).toEqual(['one']);
    vi.advanceTimersByTime(1);
    expect(said).toEqual(['one', 'three four']);
    vi.advanceTimersByTime(10_000);
    a.push('five');
    expect(said).toEqual(['one', 'three four', 'five']);
    a.push('six');
    a.dispose();
    vi.advanceTimersByTime(10_000);
    expect(said).toHaveLength(3);
  });

  it('ignores empty text', () => {
    const said: string[] = [];
    createAnnouncer(text => said.push(text)).push('');
    expect(said).toEqual([]);
  });
});

describe('research tree semantics', () => {
  const treeState = () => ({
    ...createState(), goal: 8, tab: 'r' as const, total: 200, sold: 60, fails: 0, auto: 5,
    ops: 1000, zl: 100, done: ['profil', 'dysza', 'fw'],
  });

  it('keeps ready, unavailable, locked and completed nodes focusable with full accessible names and blocks unavailable activation', async () => {
    const c = renderHealthyApp(treeState(), 'en');
    for (const cell of c.querySelectorAll('.tree .ncell')) {
      expect(cell.getAttribute('tabindex')).toBeNull();
      expect(cell.getAttribute('aria-label')).toBeNull();
    }

    const ready = c.querySelector<HTMLButtonElement>('#n-autobuy')!;
    const avail = c.querySelector<HTMLButtonElement>('#n-hurt')!;
    const need = c.querySelector<HTMLButtonElement>('#n-kamera')!;
    const done = c.querySelector<HTMLButtonElement>('#n-profil')!;

    for (const el of [ready, avail, need, done]) {
      expect(el.tagName).toBe('BUTTON');
      expect(el.disabled).toBe(false);
      expect(el.tabIndex).toBe(0);
    }

    // Every node can be selected; what cannot be bought is said by the Unlock button.
    for (const el of [ready, avail, need, done]) expect(el.getAttribute('aria-disabled')).toBeNull();

    expect(computeAccessibleName(ready)).toContain('Filament auto-buy');
    expect(computeAccessibleName(ready)).toContain('Orders filament when it runs low.');
    expect(computeAccessibleName(ready)).toContain('1,000');

    expect(computeAccessibleName(avail)).toContain('Wholesale deal');
    expect(computeAccessibleName(avail)).toContain('Filament in 5 kg packs, 15% cheaper.');
    expect(computeAccessibleName(avail)).toContain('4,200');

    expect(computeAccessibleName(need)).toContain('Printer camera');
    expect(computeAccessibleName(need)).toContain('Breakdowns fix themselves in 5 s.');
    expect(computeAccessibleName(need)).toContain('1 breakdown');
    expect(computeAccessibleName(need)).toContain('800');

    expect(computeAccessibleName(done)).toContain('Seller profile');
    expect(computeAccessibleName(done)).toContain('Reviews and photos: demand +30%.');
    expect(computeAccessibleName(done)).toContain('Done');

    const unlock = () => c.querySelector<HTMLButtonElement>('.tree-unlock')!;
    const beforeDone = [...game.s.done];
    for (const el of [avail, need, done]) {
      fireEvent.click(el);
      await waitFor(() => expect(el.getAttribute('aria-pressed')).toBe('true'));
      expect(unlock().getAttribute('aria-disabled')).toBe('true');
      fireEvent.click(unlock());
    }
    expect(game.s.done).toEqual(beforeDone);

    // Keyboard (a click without a pointer): choosing a ready node moves on to Unlock.
    fireEvent.click(ready, { detail: 0 });
    await waitFor(() => expect(document.activeElement).toBe(unlock()));
    await waitFor(() => expect(unlock().getAttribute('aria-disabled')).toBeNull());
    fireEvent.click(unlock());
    expect(game.s.done).toContain('autobuy');
  });
});

describe('workshop market effects', () => {
  it('exposes active effects as a named group', () => {
    const c = renderHealthyApp({ ...researchState(), brk: 0.2, mfx: [{ id: 'holiday', t: 60 }] }, 'en');
    fireEvent.click(c.querySelector<HTMLElement>('.chip.notif')!);
    const mfx = c.querySelector('.hud-pop .mfx')!;
    expect(mfx).not.toBeNull();
    expect(mfx.getAttribute('role')).toBe('group');
    expect(computeAccessibleName(mfx)).toBe('Market');
  });
});

describe('space HUD', () => {
  it('does not add a redundant tab stop on the chips strip', () => {
    const c = renderHealthyApp({ ...createState(), ph: 2, goal: 12, done: ['replik'], mat: 1000, inv: 500, ops: 100 }, 'en');
    const chips = c.querySelector('.hud .chips')!;
    expect(chips.getAttribute('tabindex')).toBeNull();
    expect(chips.getAttribute('role')).toBeNull();
    expect(chips.getAttribute('aria-label')).toBeNull();
  });
});
