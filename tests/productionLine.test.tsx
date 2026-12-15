// @vitest-environment jsdom
import { fireEvent, within } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { createState, type GameState } from '../src/core/state';
import { salesPick } from '../src/ui/components/workshop/salesPick';
import { dialog, game } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();

const split = (fleet: Record<string, number>): GameState => ({
  ...createState(), goal: 4, auto: 4, total: 5000, fil: 1e6, zl: 1e5,
  mdls: ['fig', 'keychain', 'bust'], fleet,
  modelStock: { keychain: { pieces: 0, price: 0, premium: 0, saleCarry: 0, progress: 0.25, progressPremium: 0, printed: 0 } },
});

describe('Production line tiles', () => {
  it('show a progress bar on every owned model once printers are split, and keep the rate line from resizing the tile', () => {
    for (const fleet of [{} as Record<string, number>, { keychain: 2 }]) {
      const c = renderHealthyApp(split(fleet), 'en');
      const owned = [...c.querySelectorAll('.mtile')].filter(t => !t.classList.contains('locked') && !t.classList.contains('next'));
      expect(owned).toHaveLength(3);
      for (const tile of owned) {
        expect(tile.querySelector('.meter'), 'progress bar').not.toBeNull();
        expect(tile.querySelector('.mt-rate'), 'rate line is always there, so a tile never grows').not.toBeNull();
      }
    }
  });

  it('shows the progress of the piece being printed on a dedicated model', () => {
    const c = renderHealthyApp(split({ keychain: 2 }), 'en');
    const tile = [...c.querySelectorAll('.mtile')].find(t => t.textContent?.includes('Keychain'))!;
    const bar = tile.querySelector<HTMLElement>('.meter i')!;
    expect(parseFloat(bar.style.transform.replace('scaleX(', ''))).toBeGreaterThan(0);
  });

  it('shows a streaming full bar instead of a restarting fill when pieces finish faster than once a second', () => {
    // Keychain prints in 0.5 s: with 2 printers a piece finishes every 0.25 s, as often as the display refreshes.
    const fast = renderHealthyApp(split({ keychain: 2 }), 'en');
    const keychain = [...fast.querySelectorAll('.mtile')].find(t => t.textContent?.includes('Keychain'))!;
    expect(keychain.querySelector('.meter')!.classList.contains('flow')).toBe(true);
    expect(keychain.querySelector<HTMLElement>('.meter i')!.style.transform).toBe('scaleX(1)');
    // Bust prints in 5 s: one printer shows the real per-piece progress.
    const slow = renderHealthyApp(split({ bust: 1 }), 'en');
    const bust = [...slow.querySelectorAll('.mtile')].find(t => t.textContent?.includes('Bust'))!;
    expect(bust.querySelector('.meter')!.classList.contains('flow')).toBe(false);
  });

  it('opens the model’s Sales dialog from its bars and leaves it closed when operating tile controls', () => {
    const c = renderHealthyApp(split({ keychain: 2 }), 'en');
    const tiles = within(c.querySelector<HTMLElement>('.mtiles')!);
    const bust = tiles.getByRole('button', { name: /^Bust\b/ });
    const keychain = tiles.getByRole('button', { name: /^Keychain\b/ });
    const controls = within(keychain.closest<HTMLElement>('.mtile')!);

    fireEvent.click(controls.getByRole('button', { name: 'Fewer printers: Keychain' }));
    expect(game.s.fleet.keychain).toBe(1);
    expect(dialog.value).toBeNull();

    fireEvent.click(controls.getByRole('button', { name: 'More printers: Keychain' }));
    expect(game.s.fleet.keychain).toBe(2);
    expect(dialog.value).toBeNull();

    fireEvent.click(controls.getByRole('button', { name: 'Make main' }));
    expect(game.s.mdl).toBe('keychain');
    expect(dialog.value).toBeNull();

    fireEvent.click(bust.closest('.mtile')!.querySelector<HTMLElement>('.mbar i')!);
    expect(dialog.value).toBe('sales');
    expect(salesPick.value).toBe('bust');
    expect(c.querySelector('.sales-dialog[open] h2')?.textContent).toBe('Sales: Bust');
  });

  it.each([
    { type: 'FDM', name: 'Keychain', id: 'keychain', other: 'bust', state: { ...split({ bust: 15 }), auto: 140 } },
    { type: 'resin', name: 'Tabletop miniature', id: 'miniature', other: 'diceTower', state: {
      ...split({ diceTower: 15 }), total: 150_000, printers: { resin: 140 },
      mdls: ['fig', 'keychain', 'bust', 'miniature', 'diceTower'],
    } },
  ])('moves printers by modifier and clamps to the $type pool or model count', ({ name, id, other, state }) => {
    const c = renderHealthyApp(state, 'en');
    const tiles = within(c.querySelector<HTMLElement>('.mtiles')!);
    const more = tiles.getByRole('button', { name: `More printers: ${name}` });
    const less = tiles.getByRole('button', { name: `Fewer printers: ${name}` });

    fireEvent.click(more, { ctrlKey: true });
    expect(game.s.fleet[id]).toBe(10);
    fireEvent.click(more, { metaKey: true });
    expect(game.s.fleet[id]).toBe(20);
    fireEvent.click(more, { shiftKey: true });
    expect(game.s.fleet[id]).toBe(120);
    fireEvent.click(more, { shiftKey: true });
    expect(game.s.fleet[id]).toBe(125);
    expect(more.hasAttribute('disabled')).toBe(true);

    fireEvent.click(less, { ctrlKey: true });
    expect(game.s.fleet[id]).toBe(115);
    fireEvent.click(less, { shiftKey: true });
    expect(game.s.fleet[id]).toBe(15);
    fireEvent.click(less, { shiftKey: true });
    expect(game.s.fleet[id]).toBeUndefined();
    expect(less.hasAttribute('disabled')).toBe(true);
    expect(game.s.fleet[other]).toBe(15);
  });

  it('keeps owned models in catalog order ahead of designs to buy when changing the main model', () => {
    const c = renderHealthyApp({ ...split({}), mdls: ['bust', 'fig'] }, 'en');
    const tiles = c.querySelector<HTMLElement>('.mtiles')!;
    const order = () => [...tiles.querySelectorAll('.mt-head b')].map(name => name.textContent);
    expect(order()).toEqual(['Figurine', 'Bust', 'Keychain']);

    fireEvent.click(within(tiles).getByRole('button', { name: 'Make main' }));

    expect(game.s.mdl).toBe('bust');
    expect(order()).toEqual(['Figurine', 'Bust', 'Keychain']);
    expect(tiles.querySelector('.mtile.main .mt-head b')?.textContent).toBe('Bust');
  });
});
