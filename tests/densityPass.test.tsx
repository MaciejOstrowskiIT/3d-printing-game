// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createState, type GameState } from '../src/core/state';
import { dialog } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();
HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
const scrollTo = vi.fn();
beforeEach(() => { scrollTo.mockClear(); window.scrollTo = scrollTo as unknown as typeof window.scrollTo; });
afterEach(() => { dialog.value = null; });

const shop = (over: Partial<GameState> = {}): GameState => ({
  ...createState(), goal: 12, total: 177_500, auto: 60, fil: 1e6, zl: 1000, rep: 5, ...over,
});
const mainTile = (c: Element) => c.querySelector<HTMLElement>('.mtile.main')!;

describe('Production line', () => {
  it('shows an owned main model even below its unlock count', () => {
    const c = renderHealthyApp(shop({ mdl: 'cableComb', mdls: ['fig', 'cableComb'] }), 'en');
    expect(mainTile(c).textContent).toContain('Cable comb');
  });

  it('shows the best price on the main tile only when the price is off, and opens Sales', async () => {
    const c = renderHealthyApp(shop({ price: 500, mdls: ['fig', 'keychain'] }), 'en');
    const price = mainTile(c).querySelector<HTMLButtonElement>('.mt-price')!;
    expect(price.textContent).toContain('Price $500.00');
    expect(price.textContent).toMatch(/best \$/);
    fireEvent.click(price);
    await waitFor(() => expect(dialog.value).toBe('sales'));
  });
});

describe('Order of the day', () => {
  const dord = { day: 20, n: 120, pay: 500, c: 1, done: false };
  const day = { ordT: 45, today: 20, dday: 20, dord };
  const detail = (c: Element) => c.querySelector('.ord-row.daily .ord-long')!.textContent;

  it('explains the unit when one piece is not one figurine of work', () => {
    const c = renderHealthyApp(shop({ ...day, mdl: 'cableComb', mdls: ['fig', 'cableComb'] }), 'en');
    expect(detail(c)).toMatch(/print work: 1 × Cable comb = 2 figurines/);
  });

  it('says nothing about units for the plain figurine', () => {
    expect(detail(renderHealthyApp(shop(day), 'en'))).not.toContain('print work');
  });
});

it('opens every tab at its top', async () => {
  const c = renderHealthyApp(shop(), 'en');
  scrollTo.mockClear();
  fireEvent.click(c.querySelector('.hud .tabA')!);
  await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ top: 0 }));
});
