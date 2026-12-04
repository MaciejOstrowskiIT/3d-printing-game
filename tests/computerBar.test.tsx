// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createState } from '../src/core/state';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

// #317: on a phone the Computer card is a one-line power bar above the research tree; it opens into the upgrades.

setupAppRenderTests();
beforeAll(() => { window.scrollTo = () => {}; });
const media = (wide: boolean) => (query: string) => ({
  media: query, matches: query === '(prefers-reduced-motion: reduce)' || (wide && query.startsWith('(min-width:')),
  addEventListener() {}, removeEventListener() {},
});
beforeEach(() => { vi.stubGlobal('matchMedia', media(false)); });
afterEach(() => { vi.stubGlobal('matchMedia', media(true)); });

// Free points are reputation minus the upgrades bought (proc 1 and mem 1 are free): rep 0 leaves none, rep 3 three.
const state = (rep: number) => ({ ...createState(), goal: 8, tab: 'r' as const, total: 1000, rep, ops: 10, done: [] });

describe('Computer bar on a phone', () => {
  it('starts folded with no points to spend, above the tree, and opens on Upgrade', async () => {
    const c = renderHealthyApp(state(0), 'en');
    await waitFor(() => expect(c.querySelector('.comp-card')).not.toBeNull());
    expect(c.querySelector('.comp-card .comp')).toBeNull();
    expect(c.querySelector('.comp-pts')).toBeNull();
    const cards = [...c.querySelectorAll('.research-tab > .card')];
    expect(cards[0].classList.contains('comp-card')).toBe(true);
    expect(cards[1].querySelector('h2')?.textContent).toBe('Research tree');
    const toggle = c.querySelector<HTMLButtonElement>('.comp-toggle')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    await waitFor(() => expect(c.querySelector('.comp-card .comp')).not.toBeNull());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('opens by itself when there are reputation points to spend and restores focus from the points button', async () => {
    const c = renderHealthyApp(state(3), 'en');
    await waitFor(() => expect(c.querySelector('.comp-card .comp')).not.toBeNull());
    expect(c.querySelector('.comp-toggle')?.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(c.querySelector('.comp-toggle')!);
    // Folded again by the player: the points it hides get their own button.
    await waitFor(() => expect(c.querySelector('.comp-pts')?.textContent).toMatch(/points? to spend$/));
    const ptsBtn = c.querySelector<HTMLButtonElement>('.comp-pts')!;
    ptsBtn.focus();
    fireEvent.click(ptsBtn);
    await waitFor(() => expect(document.activeElement).toBe(c.querySelector('#comp-body .pts button')));
  });

  it('keeps the full card on a wide screen', async () => {
    vi.stubGlobal('matchMedia', media(true));
    const c = renderHealthyApp(state(0), 'en');
    await waitFor(() => expect(c.querySelector('.comp')).not.toBeNull());
    expect(c.querySelector('.comp-toggle')).toBeNull();
    expect(c.querySelector('.research-tab')).toBeNull();
  });

  it('shows early-game compute guidance before any research is done and warns when memory is full (#349)', async () => {
    const c = renderHealthyApp(state(0), 'en');
    await waitFor(() => expect(c.querySelector('.comp-guide')?.textContent).toMatch(/Compute unlocks research/i));
    expect(c.querySelector('.comp-guide')?.classList.contains('bad')).toBe(false);

    const full = renderHealthyApp({ ...state(0), ops: 1e6, done: ['profil'] }, 'en');
    await waitFor(() => expect(full.querySelector('.comp-guide.bad')?.textContent).toMatch(/Memory cap full/i));
  });

  it('links to Server racks from the expanded Computer card on phones once unlocked (#349)', async () => {
    const c = renderHealthyApp({ ...state(0), goal: 10, racks: 2, done: ['profil'] }, 'en');
    await waitFor(() => expect(c.querySelector('.comp-toggle')).not.toBeNull());
    fireEvent.click(c.querySelector('.comp-toggle')!);
    const link = await waitFor(() => {
      const btn = c.querySelector<HTMLButtonElement>('.comp-racks-link');
      expect(btn).not.toBeNull();
      return btn!;
    });
    expect(link.textContent).toMatch(/Server racks:/i);
    const racks = c.querySelector<HTMLElement>('.racks')!;
    const scrollIntoView = vi.fn();
    racks.scrollIntoView = scrollIntoView;
    fireEvent.click(link);
    expect(scrollIntoView).toHaveBeenCalled();
    expect(document.activeElement).toBe(racks);
  });
});
