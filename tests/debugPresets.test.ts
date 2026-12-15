import { describe, expect, it } from 'vitest';
import { seededRng } from '../src/core/ctx';
import { createGame } from '../src/core/game';
import { migrate, serialize } from '../src/core/save';
import { createState, SAVE_VERSION } from '../src/core/state';
import { GAME_KEY } from '../src/platform/Platform';
import {
  addSnapshot, deleteSnapshot, exportDebugJson, importDebugJson, loadPreset, readSnapshots, restoreSnapshot,
  SNAPSHOT_KEY, type PresetId,
} from '../src/ui/debug/presets';

const presets: [PresetId, number][] = [
  ['garage', 3],
  ['workshop', 10],
  ['research', 15],
  ['factory', 15],
  ['space', 18],
  ['mid-space', 19],
  ['after-prestige', 0],
  ['v8', 11],
  ['fresh', 0],
];

describe('debug presets', () => {
  it.each(presets)('%s migrates, round-trips and plays from goal %i', async (id, goal) => {
    const state = await loadPreset(id);
    expect(state).toMatchObject({ v: SAVE_VERSION, goal });
    expect(migrate(JSON.parse(serialize(state, state.ts)))).toEqual(state);

    const game = createGame({ state, rng: seededRng(1) });
    const play = game.s.play;
    game.tick(0.25);
    expect(game.s.play).toBeGreaterThan(play);
    expect(migrate(JSON.parse(serialize(game.s, game.s.ts))).v).toBe(SAVE_VERSION);
  });

  it('loads independent copies of cached presets', async () => {
    const state = await loadPreset('garage');
    state.done.length = 0;
    expect((await loadPreset('garage')).done).not.toEqual(state.done);
  });
});

describe('debug snapshots', () => {
  it('persists named snapshots, drops the oldest, restores an independent state and deletes a slot', () => {
    const values = new Map([[GAME_KEY, 'main save']]);
    const writes: string[] = [];
    const storage = {
      get: (key: string) => values.get(key) ?? null,
      set: (key: string, value: string) => { writes.push(key); values.set(key, value); },
    };
    const state = { ...createState(), ts: 123 };
    for (let i = 0; i < 6; i++) {
      state.goal = i;
      addSnapshot(storage, `Snapshot ${i}`, state, i + 100);
    }

    const saved = readSnapshots(storage);
    expect(saved.map(({ name, at, goal }) => ({ name, at, goal }))).toEqual(
      [1, 2, 3, 4, 5].map(i => ({ name: `Snapshot ${i}`, at: i + 100, goal: i })),
    );
    const restored = restoreSnapshot(saved[1]);
    expect(restored).toEqual({ ...state, goal: 2 });
    const game = createGame({ state: restored, rng: seededRng(1) });
    game.tick(0.25);
    expect(restoreSnapshot(saved[1])).toEqual({ ...state, goal: 2 });

    expect(deleteSnapshot(storage, saved[1]).map(snapshot => snapshot.goal)).toEqual([1, 3, 4, 5]);
    expect(readSnapshots(storage).map(snapshot => snapshot.goal)).toEqual([1, 3, 4, 5]);
    expect(new Set(writes)).toEqual(new Set([SNAPSHOT_KEY]));
    expect(values.get(GAME_KEY)).toBe('main save');
  });

  it('reports a storage write that did not persist', () => {
    const storage = { get: () => null, set: () => {} };
    expect(() => addSnapshot(storage, 'Snapshot', createState())).toThrow('Could not write debug snapshots.');
  });
});

describe('debug state JSON', () => {
  it('imports an exported state with the same structure and timestamp', async () => {
    const state = { ...await loadPreset('mid-space'), ts: 123 };
    expect(importDebugJson(exportDebugJson(state))).toEqual(structuredClone(state));
  });

  it.each(['{', '', 'null', '[]', '{}', 'true'])('rejects invalid input %j', input => {
    expect(() => importDebugJson(input)).toThrow();
  });

  it.each([
    [{ ...createState(), v: SAVE_VERSION + 1 }, 'Unsupported save version'],
    [{ ...createState(), goal: -1 }, 'Invalid saved progress'],
  ])('reports migration errors', (state, message) => {
    expect(() => importDebugJson(JSON.stringify(state))).toThrow(message);
  });
});
