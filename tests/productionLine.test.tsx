// @vitest-environment jsdom
import { fireEvent, within } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { createState, type GameState } from '../src/core/state';
import { game } from '../src/ui/store';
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

  it('selects a model from its bars and keeps that selection when operating another tile’s controls', () => {
    const c = renderHealthyApp(split({ keychain: 2 }), 'en');
    const tiles = within(c.querySelector<HTMLElement>('.mtiles')!);
    const bust = tiles.getByRole('button', { name: /^Bust\b/ });
    const keychain = tiles.getByRole('button', { name: /^Keychain\b/ });
    const controls = within(keychain.closest<HTMLElement>('.mtile')!);

    expect(bust.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(bust.closest('.mtile')!.querySelector('.mbar i')!);
    expect(bust.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(controls.getByRole('button', { name: 'Fewer printers: Keychain' }));
    expect(game.s.fleet.keychain).toBe(1);
    expect(bust.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(controls.getByRole('button', { name: 'More printers: Keychain' }));
    expect(game.s.fleet.keychain).toBe(2);
    expect(bust.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(controls.getByRole('button', { name: 'Make main' }));
    expect(game.s.mdl).toBe('keychain');
    expect(bust.getAttribute('aria-pressed')).toBe('true');
  });
});
