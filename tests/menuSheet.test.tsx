// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { computeAccessibleName } from 'dom-accessibility-api';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ACHIEVEMENTS } from '../src/content/achievements';
import { createState, type GameState } from '../src/core/state';
import { newContent } from '../src/ui/newContent';
import { reporter } from '../src/ui/report';
import { dialog, game } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();
beforeAll(() => { window.scrollTo = () => {}; });
// jsdom has no modal dialogs: open/close just toggle the attribute.
HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
afterEach(() => { dialog.value = null; newContent.value = { materials: [], research: false, achievements: false }; });

const workshop = (): GameState => ({ ...createState(), goal: 5, total: 5000, zl: 100, ach: ['first'] });
const space = (): GameState => ({ ...workshop(), ph: 2 });

const rows = (c: Element) => [...c.querySelectorAll<HTMLButtonElement>('.menu-sheet .menu-list button')];
const row = (c: Element, label: string) => rows(c).find(b => b.textContent?.startsWith(label))!;

it('gives the Report a bug row its own style in the phone Menu', () => {
  const enabled = vi.spyOn(reporter, 'enabled', 'get').mockReturnValue(true);
  try {
    const c = renderHealthyApp(workshop(), 'en');
    fireEvent.click(c.querySelector('.dock .menu-btn')!);
    expect(row(c, 'Report a bug').classList.contains('report-btn')).toBe(true);
  } finally {
    enabled.mockRestore();
  }
});

for (const [name, state] of [['workshop', workshop], ['space', space]] as const) {
  describe(`phone dock Menu (${name})`, () => {
    it('takes the last slot instead of Achievements and opens the sheet', () => {
      const c = renderHealthyApp(state(), 'en');
      const dock = c.querySelector('.dock')!;
      const buttons = [...dock.querySelectorAll<HTMLButtonElement>('button.tab')];
      expect(buttons.at(-1)!.textContent).toBe('Menu');
      expect(buttons.some(b => b.textContent?.startsWith('Achievements'))).toBe(false);
      const menu = dock.querySelector<HTMLButtonElement>('.menu-btn')!;
      expect(menu.getAttribute('aria-haspopup')).toBe('dialog');
      expect(menu.getAttribute('aria-expanded')).toBe('false');
      fireEvent.click(menu);
      expect(dialog.value).toBe('menu');
      const sheet = c.querySelector<HTMLDialogElement>('.menu-sheet')!;
      expect(sheet.open).toBe(true);
      expect(computeAccessibleName(sheet)).toBe('Menu');
      expect(menu.getAttribute('aria-expanded')).toBe('true');
      expect(rows(c).map(b => b.textContent)).toEqual([`Achievements1 / ${ACHIEVEMENTS.length}`, 'Statistics', 'Settings', 'SaveExport or import your game']);
    });

    it('rows open Settings, Save and the Achievements view', async () => {
      const c = renderHealthyApp(state(), 'en');
      const menu = c.querySelector<HTMLButtonElement>('.dock .menu-btn')!;
      for (const [label, next] of [['Settings', 'settings'], ['Save', 'save']] as const) {
        fireEvent.click(menu);
        fireEvent.click(row(c, label));
        expect(dialog.value).toBe(next);
        expect(c.querySelector<HTMLDialogElement>('.menu-sheet')!.open).toBe(false);
        dialog.value = null;
      }
      fireEvent.click(menu);
      fireEvent.click(row(c, 'Achievements'));
      await waitFor(() => expect(game.s.tab).toBe('a'));
      expect(dialog.value).toBeNull();
      await waitFor(() => expect(c.querySelector('.dock .menu-btn')!.getAttribute('aria-current')).toBe('page'));
    });

    it('closes on × and Escape, and on a tap outside the box', () => {
      const c = renderHealthyApp(state(), 'en');
      const menu = c.querySelector<HTMLButtonElement>('.dock .menu-btn')!;
      const sheet = () => c.querySelector<HTMLDialogElement>('.menu-sheet')!;
      fireEvent.click(menu);
      fireEvent.click(sheet().querySelector('.x')!);
      expect(dialog.value).toBeNull();
      fireEvent.click(menu);
      fireEvent(sheet(), new Event('cancel', { cancelable: true }));
      expect(dialog.value).toBeNull();
      fireEvent.click(menu);
      fireEvent.click(sheet());
      expect(dialog.value).toBeNull();
    });

    it('carries the new-achievement dot on Menu and on the Achievements row', () => {
      const c = renderHealthyApp(state(), 'en');
      newContent.value = { ...newContent.value, achievements: true };
      return waitFor(() => {
        const menu = c.querySelector<HTMLButtonElement>('.dock .menu-btn')!;
        expect(menu.querySelector('.new-content-dot')).not.toBeNull();
        expect(computeAccessibleName(menu)).toBe('Menu (new content)');
        fireEvent.click(menu);
        expect(row(c, 'Achievements').querySelector('.new-content-dot')).not.toBeNull();
      });
    });
  });
}
