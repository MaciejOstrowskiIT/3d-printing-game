// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { migrate, serialize } from '../src/core/save';
import { createState, SAVE_VERSION } from '../src/core/state';
import { GAME_KEY } from '../src/platform/Platform';
import { jumpToGoal } from '../src/ui/debugMenu';
import { game, loadSavedGame, resetGame, retryUnreadableSave, saveConflict, screen, UNREADABLE_KEY, unreadableSave } from '../src/ui/store';
import { serverTime } from '../src/ui/workshopClock';

vi.mock(import('../src/ui/workshopClock'), async importOriginal => ({
  ...await importOriginal(),
  serverTime: vi.fn(async () => null),
}));

beforeEach(() => {
  vi.mocked(serverTime).mockResolvedValue(null);
  localStorage.clear();
  saveConflict.value = null;
  unreadableSave.value = false;
  screen.value = 'title';
});

afterEach(() => { saveConflict.value = null; });

describe('a stored save the game cannot load', () => {
  // A newer save version (a tab or a cached page older than the build that wrote the save) cannot be loaded.
  const unreadable = JSON.stringify({ ...JSON.parse(serialize({ ...createState(), goal: 5, total: 250 })), v: SAVE_VERSION + 1 });

  it('is kept aside before a new game overwrites its slot, and the player is told', () => {
    localStorage.setItem(GAME_KEY, unreadable);
    loadSavedGame();
    expect(unreadableSave.value).toBe(true);
    expect(localStorage.getItem(UNREADABLE_KEY)).toBe(unreadable);
    expect(game.s.total).toBe(0);

    resetGame();
    expect(localStorage.getItem(GAME_KEY)).not.toBe(unreadable);
    expect(localStorage.getItem(UNREADABLE_KEY)).toBe(unreadable);
  });

  it('a readable kept copy can be brought back through the save comparison', () => {
    localStorage.setItem(UNREADABLE_KEY, serialize({ ...createState(), goal: 7, total: 900 }));
    expect(retryUnreadableSave(() => {})).toBe(true);
    expect(saveConflict.value?.source).toBe('import');
    expect(saveConflict.value?.incoming.goal).toBe(7);
  });

  it('a kept copy this build still cannot read opens nothing', () => {
    localStorage.setItem(UNREADABLE_KEY, unreadable);
    expect(retryUnreadableSave(() => {})).toBe(false);
    expect(saveConflict.value).toBeNull();
  });

  it('a readable save is not copied aside', () => {
    localStorage.setItem(GAME_KEY, serialize({ ...createState(), goal: 3, total: 50 }));
    loadSavedGame();
    expect(unreadableSave.value).toBe(false);
    expect(localStorage.getItem(UNREADABLE_KEY)).toBeNull();
  });
});

describe('debug menu goal jump', () => {
  it('a jump back drops the later goal times, so the state still loads (staging saves it)', () => {
    const s = createState();
    s.goal = 5;
    s.goalAt = [10, 20, 30, 40, 50];
    jumpToGoal(s, 2);
    expect(s.goalAt).toEqual([10, 20]);
    expect(() => migrate(JSON.parse(serialize(s)))).not.toThrow();
  });
});
