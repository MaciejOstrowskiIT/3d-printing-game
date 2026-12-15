// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen as dom, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createState, SAVE_VERSION } from '../src/core/state';
import { GAME_KEY } from '../src/platform/Platform';
import { DebugMenu } from '../src/ui/components/DebugMenu';
import { exportDebugJson, SNAPSHOT_KEY } from '../src/ui/debug/presets';
import { debugLoad, dialog, game } from '../src/ui/store';

// Keep the full DevTools dialog and its preset actions without mounting every raw state field in this suite.
vi.mock('../src/ui/components/debug/Inspector', () => ({ Inspector: ({ children }: { children: unknown }) => children }));

const initialState = { ...createState(), goal: 2, ts: 123 };
const mainSave = exportDebugJson(initialState);

const presetsPanel = () => dom.getByLabelText('Presets', { selector: 'section' });
const presets = () => within(presetsPanel());
const button = (name: string) => presets().getByRole('button', { name, exact: true });
const showStateTab = () => fireEvent.click(dom.getByRole('tab', { name: 'State inspector' }));
const confirm = () => fireEvent.click(dom.getByRole('button', { name: 'Confirm', exact: true }));
const openMenu = () => act(() => { dialog.value = 'debug'; });
const closeMenu = () => act(() => { dialog.value = null; });

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(GAME_KEY, mainSave);
  debugLoad(structuredClone(initialState));
  openMenu();
  render(<DebugMenu />);
  showStateTab();
});

afterEach(() => {
  cleanup();
  closeMenu();
  vi.unstubAllGlobals();
});

it('loads a scenario from the debug menu, stays open and shows the new goal', async () => {
  fireEvent.change(presets().getByRole('combobox', { name: 'Scenario preset' }), { target: { value: 'space' } });
  fireEvent.click(button('Load preset'));
  expect(game.s.goal).toBe(2);
  confirm();

  await waitFor(() => expect(game.s).toMatchObject({ goal: 18, ph: 2 }));
  expect(dialog.value).toBe('debug');
  expect(dom.getByText(`#${game.s.goal} /`, { exact: false })).toBeTruthy();
  expect(localStorage.getItem(GAME_KEY)).toBe(mainSave);
});

it('keeps snapshots through a menu remount and restores and deletes them from the menu', () => {
  const originalPanel = presetsPanel();
  fireEvent.input(presets().getByRole('textbox', { name: 'Snapshot name' }), { target: { value: 'Before launch' } });
  fireEvent.click(button('Save snapshot'));
  expect(JSON.parse(localStorage.getItem(SNAPSHOT_KEY)!)).toEqual([
    { name: 'Before launch', at: expect.any(Number), goal: 2, state: initialState },
  ]);

  act(() => { debugLoad({ ...createState(), goal: 9 }); });
  closeMenu();
  expect(originalPanel.isConnected).toBe(false);
  openMenu();
  showStateTab();
  const restorePanel = presetsPanel();
  fireEvent.click(button('Restore'));
  expect(game.s).toEqual(initialState);
  // Restoring keeps DevTools open, on the same panel.
  expect(dialog.value).toBe('debug');
  expect(restorePanel.isConnected).toBe(true);

  fireEvent.click(button('Delete'));
  expect(dom.queryByText('Before launch')).toBeNull();
  expect(localStorage.getItem(SNAPSHOT_KEY)).toBe('[]');
  expect(localStorage.getItem(GAME_KEY)).toBe(mainSave);
});

it('copies the current state to the clipboard', async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal('navigator', { clipboard: { writeText } });

  fireEvent.click(button('Export JSON'));
  expect((await presets().findByRole('status')).textContent).toBe('JSON copied to clipboard.');
  expect(writeText).toHaveBeenCalledWith(mainSave);
});

it('shows a visible JSON field when clipboard access fails and imports pasted JSON', async () => {
  const writeText = vi.fn(async () => { throw new Error('Clipboard access denied'); });
  vi.stubGlobal('navigator', { clipboard: { writeText } });

  fireEvent.click(button('Export JSON'));
  const output = await presets().findByRole<HTMLTextAreaElement>('textbox', { name: 'Exported JSON' });
  expect(output.value).toBe(mainSave);
  expect(output.readOnly).toBe(true);

  const imported = { ...initialState, goal: 7 };
  fireEvent.input(presets().getByRole('textbox', { name: 'JSON to import' }), { target: { value: exportDebugJson(imported) } });
  fireEvent.click(button('Import JSON'));
  confirm();
  expect(game.s).toEqual(imported);
  expect(localStorage.getItem(GAME_KEY)).toBe(mainSave);
});

it.each([
  ['{', 'Invalid JSON:'],
  [JSON.stringify({ ...initialState, v: SAVE_VERSION + 1 }), 'Unsupported save version'],
])('shows an import error and keeps the current state', (input, message) => {
  fireEvent.input(presets().getByRole('textbox', { name: 'JSON to import' }), { target: { value: input } });
  fireEvent.click(button('Import JSON'));
  confirm();
  expect(presets().getByRole('alert').textContent).toContain(message);
  expect(game.s).toEqual(initialState);
});
