// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MODEL } from '../src/content/models';
import { createState, type GameState } from '../src/core/state';
import { activeFilter, filterModels, modelFilter, typeChips } from '../src/ui/components/workshop/modelFilter';
import { openSales, salesPick } from '../src/ui/components/workshop/salesPick';
import { dialog, game } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();
beforeAll(() => { window.scrollTo = () => {}; }); // jsdom has no scrolling; the dock scrolls to the top

// jsdom has no modal dialogs: open them like a browser does (focus on [autofocus]) and drop focus when they close.
let restoreDialog: (() => void) | undefined;
beforeEach(() => {
  const proto = HTMLDialogElement.prototype;
  const { showModal, close } = proto;
  proto.showModal = function () {
    this.setAttribute('open', '');
    (this.querySelector<HTMLElement>('[autofocus]') ?? this).focus();
  };
  proto.close = function () {
    const hadFocus = document.activeElement instanceof Node && this.contains(document.activeElement);
    this.removeAttribute('open');
    if (hadFocus && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  restoreDialog = () => { proto.showModal = showModal; proto.close = close; };
});
afterEach(() => {
  dialog.value = null;
  modelFilter.value = null;
  salesPick.value = null;
  restoreDialog?.();
});

const models = (...ids: string[]) => ids.map(id => MODEL[id]);

describe('model filter logic', () => {
  it('offers one chip per printer type that has a model, in printer type order, with counts', () => {
    const chips = typeChips(models('miniature', 'fig', 'gardenStatue', 'keychain'));
    expect(chips.map(({ type, count }) => [type.id, count])).toEqual([['fdm', 2], ['resin', 1], ['industrial', 1]]);
  });

  it('shows every model under All and keeps the given order inside a type', () => {
    const list = models('fig', 'miniature', 'keychain', 'diceTower');
    expect(filterModels(list, null)).toEqual(list);
    expect(filterModels(list, 'fdm')).toEqual(models('fig', 'keychain'));
    expect(filterModels(list, 'resin')).toEqual(models('miniature', 'diceTower'));
  });

  it('falls back to all models when no shown model has the chosen type, so nothing gets lost', () => {
    const list = models('fig', 'keychain');
    expect(activeFilter(list, 'resin')).toBeNull();
    expect(filterModels(list, 'resin')).toEqual(list);
    expect(activeFilter(list, 'fdm')).toBe('fdm');
    expect(typeChips([])).toEqual([]);
  });
});

/** Figurine (main) and the resin miniature owned; keychain, bust and dragon visible as designs to buy. */
const shop = (over: Partial<GameState> = {}): GameState => ({
  ...createState(), goal: 5, total: 25_000, mdls: ['fig', 'miniature'], fil: 1e6, zl: 1e5, ...over,
});
const chip = (c: Element, label: string) =>
  [...c.querySelectorAll<HTMLButtonElement>('.model-filter button')].find(b => b.textContent?.startsWith(label + ' '))!;
const tileNames = (c: Element) => [...c.querySelectorAll('.mtile .mt-head b')].map(b => b.childNodes[0]?.textContent);
const tile = (c: Element, name: string) =>
  [...c.querySelectorAll<HTMLButtonElement>('.mtile .mt-head')].find(b => b.querySelector('b')?.childNodes[0]?.textContent === name)!;
const salesDialog = (c: Element) => c.querySelector<HTMLDialogElement>('dialog.sales-dialog')!;

describe('Production line filter', () => {
  it('starts on All with counts and narrows the tiles to one printer type', async () => {
    const c = renderHealthyApp(shop(), 'en');
    const group = c.querySelector('.model-filter')!;
    expect(group.getAttribute('role')).toBe('group');
    expect(group.getAttribute('aria-label')).toBe('Filter models by printer type');
    expect([...group.querySelectorAll('button')].map(b => b.textContent)).toEqual(['All 5', 'FDM 4', 'Resin 1']);
    expect(chip(c, 'All').getAttribute('aria-pressed')).toBe('true');
    expect(tileNames(c)).toEqual(['Figurine', 'Tabletop miniature', 'Keychain', 'Bust', 'Articulated dragon']);
    expect(c.querySelector('.mtile.next')).not.toBeNull();

    fireEvent.click(chip(c, 'Resin'));
    await waitFor(() => expect(tileNames(c)).toEqual(['Tabletop miniature']));
    expect(chip(c, 'Resin').getAttribute('aria-pressed')).toBe('true');
    expect(chip(c, 'All').getAttribute('aria-pressed')).toBe('false');
    // The "new design" placeholder belongs to the full list only.
    expect(c.querySelector('.mtile.next')).toBeNull();
    // The chip row itself never changes: every type keeps its chip and count while filtered.
    expect([...c.querySelectorAll('.model-filter button')].map(b => b.textContent)).toEqual(['All 5', 'FDM 4', 'Resin 1']);

    fireEvent.click(chip(c, 'FDM'));
    await waitFor(() => expect(tileNames(c)).toEqual(['Figurine', 'Keychain', 'Bust', 'Articulated dragon']));
    fireEvent.click(chip(c, 'All'));
    await waitFor(() => expect(tileNames(c)).toHaveLength(5));
  });
});

describe('Sales dialog', () => {
  it('is not in the page before Sales unlocks, and cannot be opened then', () => {
    const c = renderHealthyApp(shop({ goal: 0, total: 5, mdls: ['fig'] }), 'en');
    expect(c.querySelector('.sales-dialog')).toBeNull();
    openSales();
    expect(dialog.value).toBeNull();
  });

  it('replaces the inline Sales card: the Workshop board holds no Sales section', () => {
    const c = renderHealthyApp(shop(), 'en');
    expect(c.querySelector('.workshop-board .workshop-sales')).toBeNull();
    expect(salesDialog(c).hasAttribute('open')).toBe(false);
    expect(salesDialog(c).querySelector('.workshop-sales')).toBeNull();
  });

  it('opens for the clicked owned model, traps focus on its close button and gives it back on Escape', async () => {
    const c = renderHealthyApp(shop(), 'en');
    const trigger = tile(c, 'Tabletop miniature');
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(tile(c, 'Keychain').disabled).toBe(true); // a design not bought yet has no Sales
    trigger.focus();
    fireEvent.click(trigger);

    const dlg = salesDialog(c);
    await waitFor(() => expect(dlg.hasAttribute('open')).toBe(true));
    expect(dialog.value).toBe('sales');
    expect(dlg.getAttribute('aria-labelledby')).toBe('sales-title');
    expect(dlg.querySelector('#sales-title')?.textContent).toBe('Sales: Tabletop miniature');
    const close = dlg.querySelector<HTMLButtonElement>('.x')!;
    expect(close.getAttribute('aria-label')).toBe('Close Sales');
    expect(document.activeElement).toBe(close);
    // One model per dialog: no per-model picker inside.
    expect(dlg.querySelector('.seg')).toBeNull();
    expect(dlg.querySelector('.price-form input, .sales-auto-price')).not.toBeNull();

    fireEvent(dlg, new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(dlg.hasAttribute('open')).toBe(false));
    expect(dialog.value).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('closes with the close button and with a click on the backdrop, but not with a click inside', async () => {
    const c = renderHealthyApp(shop(), 'en');
    const trigger = tile(c, 'Figurine');
    const dlg = salesDialog(c);

    trigger.focus();
    fireEvent.click(trigger);
    await waitFor(() => expect(dlg.hasAttribute('open')).toBe(true));
    fireEvent.click(dlg.querySelector('.x')!);
    await waitFor(() => expect(dlg.hasAttribute('open')).toBe(false));
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    await waitFor(() => expect(dlg.hasAttribute('open')).toBe(true));
    fireEvent.click(dlg.querySelector('.modal-box')!);
    expect(dlg.hasAttribute('open')).toBe(true);
    fireEvent.click(dlg);
    await waitFor(() => expect(dlg.hasAttribute('open')).toBe(false));
    expect(dialog.value).toBeNull();
  });

  it('opens for the main model from the phone dock, switching to the Workshop', async () => {
    const c = renderHealthyApp(shop({ tab: 'a' }), 'en');
    salesPick.value = 'miniature'; // an earlier tile pick does not stick to the dock button
    const dock = [...c.querySelectorAll<HTMLButtonElement>('.dock button')].find(b => b.textContent === 'Sales')!;
    expect(dock.getAttribute('aria-haspopup')).toBe('dialog');
    expect(dock.hasAttribute('aria-current')).toBe(false);
    fireEvent.click(dock);
    await waitFor(() => expect(c.querySelector('dialog.sales-dialog[open] #sales-title')?.textContent).toBe('Sales: Figurine'));
    expect(game.s.tab).toBe('w');
  });

  it('ignores a request for a model the player does not own', () => {
    renderHealthyApp(shop(), 'en');
    openSales('keychain');
    expect(dialog.value).toBeNull();
  });

  it('uses Polish texts', async () => {
    const c = renderHealthyApp(shop(), 'pl');
    expect(chip(c, 'Wszystkie').textContent).toBe('Wszystkie 5');
    expect(c.querySelector('.model-filter')?.getAttribute('aria-label')).toBe('Filtruj modele według typu drukarki');
    fireEvent.click(tile(c, 'Figurka bitewna'));
    const dlg = salesDialog(c);
    await waitFor(() => expect(dlg.hasAttribute('open')).toBe(true));
    expect(dlg.querySelector('#sales-title')?.textContent).toBe('Sprzedaż: Figurka bitewna');
    expect(dlg.querySelector('.x')?.getAttribute('aria-label')).toBe('Zamknij sprzedaż');
  });
});
