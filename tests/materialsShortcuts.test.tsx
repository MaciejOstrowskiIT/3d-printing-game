// @vitest-environment jsdom
import { fireEvent } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { createState } from '../src/core/state';
import { materialStock } from '../src/systems/materials';
import { game } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();

const shop = () => ({ ...createState(), goal: 2, total: 150, zl: 1e6, fil: 0, spoolG: 1000 });

describe('Materials bulk-purchase shortcuts', () => {
  it('buys 1 spool on plain click, 10 kg on Ctrl-click or Cmd-click, and 100 kg on Shift-click', () => {
    const c = renderHealthyApp(shop(), 'en');
    const buyButton = c.querySelector<HTMLButtonElement>('[data-material="pla"] button.buy')!;
    expect(buyButton).not.toBeNull();

    fireEvent.click(buyButton);
    expect(materialStock(game.s, 'pla')).toBe(1000);

    fireEvent.click(buyButton, { ctrlKey: true });
    expect(materialStock(game.s, 'pla')).toBe(11_000);

    fireEvent.click(buyButton, { metaKey: true });
    expect(materialStock(game.s, 'pla')).toBe(21_000);

    fireEvent.click(buyButton, { shiftKey: true });
    expect(materialStock(game.s, 'pla')).toBe(121_000);
  });

  it('mentions both Ctrl and Cmd in EN and PL on the shortcut hint', () => {
    for (const lang of ['en', 'pl'] as const) {
      const c = renderHealthyApp(shop(), lang);
      const hint = c.querySelector('.materials .material-shortcuts');
      expect(hint, lang).not.toBeNull();
      expect(hint!.textContent).toContain('Ctrl');
      expect(hint!.textContent).toContain('Cmd');
    }
  });
});
