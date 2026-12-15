// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen as dom, within } from '@testing-library/preact';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { exportSave, serialize } from '../src/core/save';
import { createState, SAVE_VERSION } from '../src/core/state';
import { GAME_KEY } from '../src/platform/Platform';
import { SaveConflictDialog } from '../src/ui/components/SaveConflictDialog';
import { SaveDialog } from '../src/ui/components/SaveDialog';
import { SaveLoadedNotice } from '../src/ui/components/SaveLoadedNotice';
import { prefs } from '../src/ui/i18n';
import { closeSaveLoadedNotice, saveLoadedNotice } from '../src/ui/saveLoadedNotice';
import { dialog, game, loadSavedGame, saveConflict, screen } from '../src/ui/store';
import { serverTime } from '../src/ui/workshopClock';

const { transfer } = vi.hoisted(() => ({
  transfer: {
    enabled: false,
    create: vi.fn(),
    redeem: vi.fn<(_code: string) => Promise<{ ok: true; value: string } | { ok: false; error: 'notFound' }>>(),
  },
}));
vi.mock(import('../src/ui/transfer'), () => ({ transfer }));
vi.mock(import('../src/ui/workshopClock'), async importOriginal => ({
  ...await importOriginal(),
  serverTime: vi.fn(async () => null),
}));

const initialState = { ...createState(), goal: 1, total: 40, ts: Date.UTC(2026, 0, 1) };
const importedState = { ...createState(), goal: 4, total: 350, ts: Date.UTC(2026, 0, 2) };

beforeEach(() => {
  transfer.enabled = false;
  transfer.redeem.mockReset();
  vi.mocked(serverTime).mockResolvedValue(null);
  localStorage.clear();
  localStorage.setItem(GAME_KEY, serialize(initialState));
  closeSaveLoadedNotice();
  saveConflict.value = null;
  dialog.value = 'save';
  screen.value = 'title';
  prefs.value = { lang: 'en', mute: true };
  loadSavedGame();
});

afterEach(() => {
  cleanup();
  closeSaveLoadedNotice();
  dialog.value = null;
  saveConflict.value = null;
});

it.each([
  ['en', 'Save & load', 'Import save', 'Load', { v: SAVE_VERSION + 1 },
    'This version of the game cannot load that save.'],
  ['pl', 'Zapis i wczytywanie', 'Importuj zapis', 'Wczytaj', { inv: -20 },
    'Gra nie może odczytać danych postępu z tego zapisu.'],
] as const)('explains why a save file was refused in %s and keeps the dialog open', async (lang, title, label, load, fields, message) => {
  prefs.value = { lang, mute: true };
  render(<><SaveDialog /><SaveLoadedNotice /></>);
  const modal = within(dom.getByRole('dialog', { name: title }));
  const code = exportSave({ ...createState(), ...fields });
  const file = { text: async () => code };
  fireEvent.change(modal.getByLabelText(lang === 'pl' ? 'Z pliku' : 'From file'), { target: { files: [file] } });
  await modal.findByDisplayValue(code);
  expect((modal.getByRole('textbox', { name: label }) as HTMLTextAreaElement).value).toBe(code);
  fireEvent.click(modal.getAllByRole('button', { name: load }).at(-1)!);
  expect(modal.getByRole('status').textContent).toContain(message);
  expect(dialog.value).toBe('save');
  expect(saveLoadedNotice.value).toBe(false);
  expect(screen.value).toBe('title');
});

it('closes the Save dialog and opens the confirmation without leaving the title screen when importing an identical save', async () => {
  render(<><SaveDialog /><SaveConflictDialog /><SaveLoadedNotice /></>);
  const modal = within(dom.getByRole('dialog', { name: 'Save & load' }));
  const code = exportSave(initialState);
  const file = { text: async () => code };
  fireEvent.change(modal.getByLabelText('From file'), { target: { files: [file] } });
  await modal.findByDisplayValue(code);
  fireEvent.click(modal.getAllByRole('button', { name: 'Load' }).at(-1)!);

  expect(dialog.value).toBeNull();
  expect(dom.queryByRole('dialog', { name: 'Save & load' })).toBeNull();
  expect(saveLoadedNotice.value).toBe(true);
  const notice = within(dom.getByRole('dialog', { name: 'Save loaded' }));
  expect(notice.getByRole('status').textContent).toBe('Save loaded. Click Continue to play.');
  expect(screen.value).toBe('title');
});

it('closes the Save dialog and shows the confirmation after confirming in the compare dialog', async () => {
  render(<><SaveDialog /><SaveConflictDialog /><SaveLoadedNotice /></>);
  const modal = within(dom.getByRole('dialog', { name: 'Save & load' }));
  fireEvent.input(modal.getByRole('textbox', { name: 'Import save' }), { target: { value: exportSave(importedState) } });
  fireEvent.click(modal.getAllByRole('button', { name: 'Load' }).at(-1)!);

  const compare = within(await dom.findByRole('dialog', { name: 'Compare saves' }));
  expect(dialog.value).toBe('save');
  expect(saveLoadedNotice.value).toBe(false);

  fireEvent.click(compare.getByRole('button', { name: 'Use imported save' }));
  expect(game.s.goal).toBe(importedState.goal);
  expect(dialog.value).toBeNull();
  expect(dom.queryByRole('dialog', { name: 'Save & load' })).toBeNull();
  expect(dom.queryByRole('dialog', { name: 'Compare saves' })).toBeNull();
  expect(saveLoadedNotice.value).toBe(true);
  expect(dom.getByRole('dialog', { name: 'Save loaded' })).toBeTruthy();
  expect(screen.value).toBe('title');
});

it('closes the Save dialog and shows the confirmation for a short transfer code typed in the import field', async () => {
  transfer.enabled = true;
  transfer.redeem.mockResolvedValue({ ok: true, value: serialize(importedState) });
  render(<><SaveDialog /><SaveConflictDialog /><SaveLoadedNotice /></>);
  const modal = within(dom.getByRole('dialog', { name: 'Save & load' }));
  fireEvent.input(modal.getByRole('textbox', { name: 'Import save' }), { target: { value: '5BC-ETC' } });
  fireEvent.click(modal.getAllByRole('button', { name: 'Load' }).at(-1)!);

  const compare = within(await dom.findByRole('dialog', { name: 'Compare saves' }));
  fireEvent.click(compare.getByRole('button', { name: 'Use imported save' }));

  expect(transfer.redeem).toHaveBeenCalledWith('5BC-ETC');
  expect(game.s.goal).toBe(importedState.goal);
  expect(dialog.value).toBeNull();
  expect(saveLoadedNotice.value).toBe(true);
  expect(dom.getByRole('dialog', { name: 'Save loaded' })).toBeTruthy();
  expect(screen.value).toBe('title');
});
