// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen as dom, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GOALS } from '../src/content/goals';
import { compareSaveProgress, exportSave, importSave, serialize } from '../src/core/save';
import { createState } from '../src/core/state';
import { GAME_KEY } from '../src/platform/Platform';
import { SaveConflictDialog } from '../src/ui/components/SaveConflictDialog';
import { SaveDialog } from '../src/ui/components/SaveDialog';
import { prefs } from '../src/ui/i18n';
import { platform } from '../src/ui/platform';
import { dialog, game, loadSavedGame, renameWorkshop, requestSaveImport, resetGame, resolveSaveConflict, saveConflict, screen } from '../src/ui/store';
import { saveLoadedNotice } from '../src/ui/saveLoadedNotice';
import { serverTime } from '../src/ui/workshopClock';

vi.mock(import('../src/ui/workshopClock'), async importOriginal => ({
  ...await importOriginal(),
  serverTime: vi.fn(async () => null),
}));

const olderTime = Date.UTC(2025, 0, 1, 12);
const newerTime = Date.UTC(2026, 0, 1, 12);
const deviceState = { ...createState(), goal: 5, total: 250, zl: 79.5, ts: newerTime };
const accountState = { ...createState(), goal: GOALS.length - 1, total: 500, zl: 121, ph: 2 as const, ts: olderTime };
const deviceJSON = serialize(deviceState, newerTime);
const accountJSON = serialize(accountState, olderTime);

beforeEach(() => {
  vi.mocked(serverTime).mockResolvedValue(null);
  localStorage.clear();
  localStorage.setItem(GAME_KEY, deviceJSON);
  dialog.value = null;
  screen.value = 'title';
  prefs.value = { lang: 'en', mute: true };
  loadSavedGame();
});

afterEach(() => {
  cleanup();
  delete platform.loadDeviceGame;
  vi.restoreAllMocks();
  saveLoadedNotice.value = false;
});

describe('platform save conflicts', () => {
  it('uses the single available save and the newer timestamp for equivalent copies', () => {
    expect(game.s.goal).toBe(deviceState.goal);
    expect(saveConflict.value).toBeNull();
    vi.spyOn(platform, 'loadGame').mockReturnValue(serialize(deviceState, olderTime));
    platform.loadDeviceGame = () => deviceJSON;
    loadSavedGame();
    expect(game.s.ts).toBe(newerTime);
    expect(saveConflict.value).toBeNull();
  });

  it('recommends the further-progressed account save and waits before writing either copy', () => {
    let account = accountJSON;
    vi.spyOn(platform, 'loadGame').mockImplementation(() => account);
    platform.loadDeviceGame = () => localStorage.getItem(GAME_KEY);
    const write = vi.spyOn(platform, 'saveGame').mockImplementation(json => { account = json; });
    loadSavedGame();
    expect(game.s.goal).toBe(deviceState.goal);
    expect(saveConflict.value?.incoming.ts).toBe(olderTime);
    expect(compareSaveProgress(accountState, deviceState)).toBeGreaterThan(0);
    renameWorkshop('Blocked rename');
    expect(write).not.toHaveBeenCalled();
    expect(account).toBe(accountJSON);
    expect(localStorage.getItem(GAME_KEY)).toBe(deviceJSON);

    resolveSaveConflict(true);
    expect(saveConflict.value).toBeNull();
    expect(game.s.goal).toBe(accountState.goal);
    expect(importSave(account)?.goal).toBe(accountState.goal);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('protects progress written by another tab before a save or reset and lets the player keep their session', () => {
    localStorage.setItem(GAME_KEY, accountJSON);
    const write = vi.spyOn(platform, 'saveGame');
    resetGame();
    expect(game.s.goal).toBe(deviceState.goal);
    expect(saveConflict.value?.incoming.goal).toBe(accountState.goal);
    expect(localStorage.getItem(GAME_KEY)).toBe(accountJSON);
    expect(write).not.toHaveBeenCalled();
    resolveSaveConflict(false);
    expect(importSave(localStorage.getItem(GAME_KEY)!)?.goal).toBe(deviceState.goal);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('uses last played time when the milestones are equal', () => {
    expect(compareSaveProgress(deviceState, { ...deviceState, ts: olderTime })).toBeGreaterThan(0);
  });

  it('shows an updated stored copy before applying a choice made against an earlier copy', () => {
    localStorage.setItem(GAME_KEY, accountJSON);
    resetGame();
    const updated = serialize({ ...accountState, goal: accountState.goal + 1 }, newerTime);
    localStorage.setItem(GAME_KEY, updated);
    resolveSaveConflict(true);
    expect(game.s.goal).toBe(deviceState.goal);
    expect(saveConflict.value?.incoming.goal).toBe(accountState.goal + 1);
    expect(localStorage.getItem(GAME_KEY)).toBe(updated);
    resolveSaveConflict(true);
    expect(game.s.goal).toBe(accountState.goal + 1);
  });
});

describe('manual save transfer', () => {
  it('compares both saves, keeps the current game on dismissal, and loads only after a choice', async () => {
    dialog.value = 'save';
    render(<><SaveDialog /><SaveConflictDialog /></>);
    const save = within(dom.getByRole('dialog', { name: 'Save & load' }));
    const code = exportSave(accountState);
    fireEvent.input(save.getByRole('textbox', { name: 'Import save' }), { target: { value: code } });
    fireEvent.click(save.getByRole('button', { name: 'Load' }));
    const compare = within(await dom.findByRole('dialog', { name: 'Compare saves' }));
    expect(compare.getAllByText('Last played')).toHaveLength(2);
    expect(compare.getByText(GOALS[deviceState.goal].t[1])).toBeTruthy();
    expect(compare.getByText('Asteroid belt')).toBeTruthy();
    expect(compare.getByText('$79.50')).toBeTruthy();
    expect(compare.getByText('Current save').closest('section')?.querySelector('time')?.dateTime).toBe(new Date(newerTime).toISOString());
    expect(compare.getByText('Recommended').closest('section')?.textContent).toContain('Imported save');
    expect(localStorage.getItem(GAME_KEY)).toBe(deviceJSON);
    expect(game.s.goal).toBe(deviceState.goal);

    fireEvent.click(compare.getByRole('button', { name: 'Keep current save' }));
    expect(localStorage.getItem(GAME_KEY)).toBe(deviceJSON);
    expect(game.s.goal).toBe(deviceState.goal);
    fireEvent.click(save.getByRole('button', { name: 'Load' }));
    fireEvent.click(await dom.findByRole('button', { name: 'Use imported save' }));
    expect(game.s.goal).toBe(accountState.goal);
    expect(importSave(localStorage.getItem(GAME_KEY)!)?.goal).toBe(accountState.goal);
    // #570: a successful load closes the Save dialog and shows the self-closing confirmation instead.
    expect(dialog.value).toBeNull();
    expect(saveLoadedNotice.value).toBe(true);
    expect(screen.value).toBe('title');
  });

  it('leaves an identical import alone and compares a newly arrived save before confirming a different import', () => {
    const onImported = vi.fn();
    requestSaveImport({ ...importSave(deviceJSON)!, ts: olderTime }, onImported);
    expect(saveConflict.value).toBeNull();
    expect(onImported).toHaveBeenCalledOnce();
    expect(localStorage.getItem(GAME_KEY)).toBe(deviceJSON);
    onImported.mockClear();

    requestSaveImport(accountState, onImported);
    const concurrent = serialize({ ...deviceState, goal: 6 }, newerTime);
    localStorage.setItem(GAME_KEY, concurrent);
    resolveSaveConflict(true);
    expect(saveConflict.value?.source).toBe('platform');
    expect(localStorage.getItem(GAME_KEY)).toBe(concurrent);
    expect(onImported).not.toHaveBeenCalled();
    expect(game.s.goal).toBe(deviceState.goal);
  });
});
