import { migrate, serialize } from '../../core/save';
import { createState, type GameState } from '../../core/state';

const presetLoaders = {
  garage: () => import('../../../promo/states/garage.json').then(module => module.default),
  workshop: () => import('../../../promo/states/workshop.json').then(module => module.default),
  research: () => import('../../../promo/states/research.json').then(module => module.default),
  factory: () => import('../../../promo/states/factory.json').then(module => module.default),
  space: () => import('../../../promo/states/space.json').then(module => module.default),
  'mid-space': () => import('../../../tests/fixtures/saves/mid-space.json').then(module => module.default),
  'after-prestige': () => import('../../../tests/fixtures/saves/after-prestige.json').then(module => module.default),
  v8: () => import('../../../tests/fixtures/saves/v8.json').then(module => module.default),
  fresh: createState,
};

export type PresetId = keyof typeof presetLoaders;

export async function loadPreset(id: PresetId): Promise<GameState> {
  const raw = await presetLoaders[id]();
  // Imported modules are cached and the live game mutates nested state.
  return migrate(structuredClone(raw));
}

export function exportDebugJson(state: GameState): string {
  return serialize(state, state.ts);
}

function isSaveObject(raw: unknown): raw is Record<string, unknown> {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw)
    && 'total' in raw && typeof raw.total === 'number' && 'done' in raw && Array.isArray(raw.done);
}

export function importDebugJson(json: string): GameState {
  const raw: unknown = JSON.parse(json);
  if (!isSaveObject(raw)) throw new Error('Invalid saved progress');
  return migrate(raw);
}

export const SNAPSHOT_KEY = 'debug-snapshots';
const SNAPSHOT_LIMIT = 5;

interface SnapshotStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export interface DebugSnapshot {
  name: string;
  at: number;
  goal: number;
  state: unknown;
}

function isSnapshot(raw: unknown): raw is DebugSnapshot {
  if (!raw || typeof raw !== 'object') return false;
  const snapshot = raw as Partial<DebugSnapshot>;
  return typeof snapshot.name === 'string'
    && typeof snapshot.at === 'number' && Number.isFinite(new Date(snapshot.at).getTime())
    && typeof snapshot.goal === 'number' && Number.isInteger(snapshot.goal)
    && isSaveObject(snapshot.state);
}

export function readSnapshots(storage: SnapshotStorage): DebugSnapshot[] {
  const json = storage.get(SNAPSHOT_KEY);
  if (json === null) return [];
  try {
    const raw: unknown = JSON.parse(json);
    return Array.isArray(raw) ? raw.filter(isSnapshot).slice(-SNAPSHOT_LIMIT) : [];
  } catch {
    return [];
  }
}

function writeSnapshots(storage: SnapshotStorage, snapshots: DebugSnapshot[]): DebugSnapshot[] {
  const json = JSON.stringify(snapshots);
  storage.set(SNAPSHOT_KEY, json);
  // Platform storage helpers suppress quota and access errors.
  if (storage.get(SNAPSHOT_KEY) !== json) throw new Error('Could not write debug snapshots.');
  return snapshots;
}

export function addSnapshot(storage: SnapshotStorage, name: string, state: GameState, at = Date.now()): DebugSnapshot[] {
  const snapshots = readSnapshots(storage);
  snapshots.push({ name, at, goal: state.goal, state: structuredClone(state) });
  snapshots.sort((a, b) => a.at - b.at);
  return writeSnapshots(storage, snapshots.slice(-SNAPSHOT_LIMIT));
}

export function restoreSnapshot(snapshot: DebugSnapshot): GameState {
  return migrate(structuredClone(snapshot.state));
}

export function deleteSnapshot(storage: SnapshotStorage, snapshot: DebugSnapshot): DebugSnapshot[] {
  const snapshots = readSnapshots(storage);
  const index = snapshots.findIndex(saved => saved.at === snapshot.at && saved.name === snapshot.name && saved.goal === snapshot.goal);
  if (index === -1) return snapshots;
  snapshots.splice(index, 1);
  return writeSnapshots(storage, snapshots);
}
