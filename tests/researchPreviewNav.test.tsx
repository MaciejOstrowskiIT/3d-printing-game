// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createState } from '../src/core/state';
import { game } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();

const state = () => ({ ...createState(), goal: 8, tab: 'w' as const, total: 1e6, ops: 1e6, zl: 1e6, done: [] });

describe('workshop research preview navigation (#396)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('opens Research and scrolls window to top on desktop', async () => {
    const scrollTo = vi.fn();
    vi.spyOn(window, 'scrollTo').mockImplementation(scrollTo);

    const c = renderHealthyApp(state(), 'en');
    const link = c.querySelector<HTMLButtonElement>('.rprev .rp-all');
    expect(link).not.toBeNull();

    fireEvent.click(link!);
    await waitFor(() => expect(game.s.tab).toBe('r'));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
  });

  it('opens Research and resets .app scrollTop on phone layout', async () => {
    const scrollTo = vi.fn();
    vi.spyOn(window, 'scrollTo').mockImplementation(scrollTo);

    const c = renderHealthyApp(state(), 'en');
    const app = c.querySelector<HTMLElement>('.app')!;
    app.style.overflowY = 'auto';
    app.scrollTop = 420;

    const link = c.querySelector<HTMLButtonElement>('.rprev .rp-all');
    expect(link).not.toBeNull();

    fireEvent.click(link!);
    await waitFor(() => expect(game.s.tab).toBe('r'));
    expect(app.scrollTop).toBe(0);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
