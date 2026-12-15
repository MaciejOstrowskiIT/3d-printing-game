// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen as dom, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createState, SAVE_VERSION } from '../src/core/state';
import { GAME_KEY } from '../src/platform/Platform';
import { DebugMenu } from '../src/ui/components/DebugMenu';
import { exportDebugJson, SNAPSHOT_KEY } from '../src/ui/debug/presets';
import { debugLoad, dialog, game } from '../src/ui/store';

const initialState = { ...createState(), goal: 2, ts: 123 };
const mainSave = exportDebugJson(initialState);

const button = (name: string) => dom.getByRole('button', { name, exact: true });
// The menu opens on its first tab (#564); presets live in the State tab.
const showStateTab = () => { const tab = dom.queryByRole('tab', { name: 'State' }); if (tab) fireEvent.click(tab); };
const openMenu = () => { act(() => { dialog.value = 'debug'; }); showStateTab(); };
const closeMenu = () => act(() => { dialog.value = null; });

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(GAME_KEY, mainSave);
  debugLoad(structuredClone(initialState));
  act(() => { dialog.value = 'debug'; });
  render(<DebugMenu />);
  showStateTab();
});

afterEach(() => {
  cleanup();
  closeMenu();
  vi.unstubAllGlobals();
});

it('loads a scenario from the debug menu and shows its current goal when reopened', async () => {
  fireEvent.change(dom.getByRole('combobox', { name: 'Scenario preset' }), { target: { value: 'space' } });
  fireEvent.click(button('Load preset'));

  await waitFor(() => expect(dialog.value).toBeNull());
  expect(game.s).toMatchObject({ goal: 18, ph: 2 });
  openMenu();
  expect(dom.getByText('Now: goal 18.')).toBeTruthy();
  expect(localStorage.getItem(GAME_KEY)).toBe(mainSave);
});

it('keeps snapshots through a menu remount and restores and deletes them from the menu', () => {
  fireEvent.input(dom.getByRole('textbox', { name: 'Snapshot name' }), { target: { value: 'Before launch' } });
  fireEvent.click(button('Save snapshot'));
  expect(JSON.parse(localStorage.getItem(SNAPSHOT_KEY)!)).toEqual([
    { name: 'Before launch', at: expect.any(Number), goal: 2, state: initialState },
  ]);

  act(() => { debugLoad({ ...createState(), goal: 9 }); });
  openMenu();
  fireEvent.click(button('Restore'));
  expect(game.s).toEqual(initialState);

  openMenu();
  fireEvent.click(button('Delete'));
  expect(dom.queryByText('Before launch')).toBeNull();
  expect(localStorage.getItem(SNAPSHOT_KEY)).toBe('[]');
  expect(localStorage.getItem(GAME_KEY)).toBe(mainSave);
});

it('copies the current state to the clipboard', async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal('navigator', { clipboard: { writeText } });

  fireEvent.click(button('Export JSON'));
  expect((await dom.findByRole('status')).textContent).toBe('JSON copied to clipboard.');
  expect(writeText).toHaveBeenCalledWith(mainSave);
});

it('shows a visible JSON field when clipboard access fails and imports pasted JSON', async () => {
  const writeText = vi.fn(async () => { throw new Error('Clipboard access denied'); });
  vi.stubGlobal('navigator', { clipboard: { writeText } });

  fireEvent.click(button('Export JSON'));
  const output = await dom.findByRole<HTMLTextAreaElement>('textbox', { name: 'Exported JSON' });
  expect(output.value).toBe(mainSave);
  expect(output.readOnly).toBe(true);

  const imported = { ...initialState, goal: 7 };
  fireEvent.input(dom.getByRole('textbox', { name: 'JSON to import' }), { target: { value: exportDebugJson(imported) } });
  fireEvent.click(button('Import JSON'));
  expect(game.s).toEqual(imported);
  expect(localStorage.getItem(GAME_KEY)).toBe(mainSave);
});

it.each([
  ['{', 'Invalid JSON:'],
  [JSON.stringify({ ...initialState, v: SAVE_VERSION + 1 }), 'Unsupported save version'],
])('shows an import error and keeps the current state', (input, message) => {
  fireEvent.input(dom.getByRole('textbox', { name: 'JSON to import' }), { target: { value: input } });
  fireEvent.click(button('Import JSON'));
  expect(dom.getByRole('alert').textContent).toContain(message);
  expect(game.s).toEqual(initialState);
});
