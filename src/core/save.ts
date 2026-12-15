import { STORY } from '../content/story';
import { ACHIEVEMENTS } from '../content/achievements';
import { NODE } from '../content/tree';
import { opsCap } from './formulas';
import { restoreBeltMultipliers } from './slices/beltSurvey';
import { createState, SAVE_VERSION, type GameState } from './state';
import { validSave } from './saveValidation';

type Migration = (raw: Record<string, unknown>) => void;

class UnsupportedSaveVersion extends Error {}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function repairPieceCount(count: number): number {
  if (typeof count !== 'number' || count < 0) return count;
  const whole = Math.round(count);
  return Number.isSafeInteger(whole) && Math.abs(count - whole) <= 1e-6 ? whole : count;
}

/** Older builds divided completed CoreXY work by 0.8, leaving fractions in whole-piece counters. */
function repairCorexyCounts(s: GameState) {
  const id = 'speedFigurine';
  const lot = isRecord(s.modelStock) ? s.modelStock[id] : undefined;
  const produced = isRecord(s.madeBy) ? s.madeBy[id] : undefined;
  if (isRecord(lot)) {
    s.modelStock = { ...s.modelStock, [id]: {
      ...lot, pieces: repairPieceCount(lot.pieces), printed: repairPieceCount(lot.printed),
      ...(lot.knownCostPieces === undefined ? {} : { knownCostPieces: repairPieceCount(lot.knownCostPieces) }),
    } };
  }
  if (isRecord(s.orderStock) && Object.hasOwn(s.orderStock, id)) {
    s.orderStock = { ...s.orderStock, [id]: repairPieceCount(s.orderStock[id]) };
  }
  if (typeof produced === 'number' && produced > 0) {
    s.madeBy = { ...s.madeBy, [id]: repairPieceCount(produced) };
  }
  if (isRecord(lot) || (typeof produced === 'number' && produced > 0)) s.sold = repairPieceCount(s.sold);
  if (Array.isArray(s.finance)) {
    s.finance = s.finance.map(period => {
      const models = period?.models;
      const row = isRecord(models) ? models[id] : undefined;
      if (!isRecord(row)) return period;
      return { ...period, models: { ...models, [id]: {
        ...row, pieces: repairPieceCount(row.pieces),
        ...(row.stocked === undefined ? {} : { stocked: repairPieceCount(row.stocked) }),
        ...(row.shipped === undefined ? {} : { shipped: repairPieceCount(row.shipped) }),
      } } };
    });
  }
}

/** Save migrations. Key = version being migrated from. Append new ones, never edit old ones. */
const MIGRATIONS: Record<number, Migration> = {
  // v3 (single-file version) had no v field and not every save stored the failed-order counter.
  3: raw => { raw.ordFail ??= 0; },
  // v5 stock was pooled in figurine equivalents, with no model provenance.
  // Keep it as figurines. Old partially printed work was not paid for yet.
  5: raw => { raw.acc = 0; raw.mp = 0; },
  // v6 could split the auto printers into two groups (fleetModel/fleetPrinters); v7 allocates them per model.
  6: raw => {
    raw.fleet = typeof raw.fleetModel === 'string' && raw.fleetModel && typeof raw.fleetPrinters === 'number' && raw.fleetPrinters > 0
      ? { [raw.fleetModel]: raw.fleetPrinters } : {};
    delete raw.fleetModel;
    delete raw.fleetPrinters;
  },
  // v8 split goal index 10 ("First printer farm") into four goals: 30 server racks, Input shaping, memory for the
  // farm design's 13,500 compute, the farm. Later goals move up by 3 and so do their goalAt stamps (the new goals of a
  // passed old goal 10 are unknown, -1). A save in the middle of the old goal lands on the first new goal it has not
  // met yet, so loading it reports no goals. The checks are written out here, not read from GOALS, so they stay fixed.
  7: raw => {
    const goal = raw.goal;
    if (typeof goal !== 'number' || !Number.isInteger(goal) || goal < 10) return;
    if (goal > 10) {
      raw.goal = goal + 3;
      if (Array.isArray(raw.goalAt) && raw.goalAt.length > 10) raw.goalAt = [...raw.goalAt.slice(0, 10), -1, -1, -1, ...raw.goalAt.slice(10)];
      return;
    }
    const s = { ...createState(), ...raw } as GameState;
    if (!Array.isArray(s.done) || typeof s.racks !== 'number' || typeof s.mem !== 'number') return;
    const met = [s.racks >= 30, s.done.includes('shaping'), opsCap(s) >= 13500];
    let k = 0;
    while (k < met.length && met[k]) k++;
    raw.goal = 10 + k;
  },
};

/** Loads a raw save (including old versions) and returns a complete, current state. */
export function migrate(raw: unknown): GameState {
  if (!raw || typeof raw !== 'object') return createState();
  const r = { ...(raw as Record<string, unknown>) };
  let v = typeof r.v === 'number' ? r.v : 3;
  if (!Number.isInteger(v) || v < 3 || v > SAVE_VERSION) throw new UnsupportedSaveVersion('Unsupported save version');
  while (v < SAVE_VERSION) { MIGRATIONS[v]?.(r); v++; }
  const hadAchievements = Array.isArray(r.ach);
  const hadStory = Array.isArray(r.story);
  const defaults = createState();
  const knownFields = Object.entries(r).filter(([key]) => Object.hasOwn(defaults, key));
  const s = { ...defaults, ...Object.fromEntries(knownFields) } as GameState;
  repairCorexyCounts(s);
  if (!validSave(s, defaults)) throw new Error('Invalid saved progress');
  // Older lines with Self-replication cannot distinguish manual and automatic builds.
  if (!Object.hasOwn(r, 'autoDroneBuilt')) s.autoDroneBuilt = s.done.includes('autobud');
  // Rebuild research multipliers on a scratch state so one-time rewards never replay.
  const researched = createState();
  for (const id of s.done) NODE[id].fx?.(researched);
  s.spd = researched.spd;
  s.dem = researched.dem;
  restoreBeltMultipliers(s, researched, Object.hasOwn(r, 'svBoost'));
  if (!hadAchievements) s.ach = ACHIEVEMENTS.filter(a => a.check(s)).map(a => a.id);
  // Saves from before story messages: milestones already passed count as read, so nobody gets a backlog of notes.
  if (!hadStory) s.story = STORY.filter(m => m.when(s)).map(m => m.id);
  s.v = SAVE_VERSION;
  return s;
}

export const serialize = (s: GameState, ts = Date.now()) => JSON.stringify({ ...s, ts });

/** Positive when a is the suggested save. Compare milestones before the device's wall clock. */
export function compareSaveProgress(a: GameState, b: GameState): number {
  return a.meta.runs - b.meta.runs || a.ph - b.ph || a.goal - b.goal || a.ts - b.ts || a.total - b.total;
}

/** Prefix of exported save codes; bump the number if the code format (not the state) ever changes. */
export const EXPORT_PREFIX = 'DRK1:';

const toBase64 = (text: string) => {
  let bin = '';
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin);
};
const fromBase64 = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), c => c.charCodeAt(0)));

/** A portable text code for moving a save between browsers or devices. */
export const exportSave = (s: GameState) => EXPORT_PREFIX + toBase64(serialize(s));

type SaveImportResult =
  | { ok: true; state: GameState }
  | { ok: false; reason: 'unrecognized' | 'incomplete' | 'unsupportedVersion' | 'invalidProgress' };

/** Parses a portable code or raw save JSON and reports why it could not be loaded. */
export function readSaveImport(text: string): SaveImportResult {
  const code = text.trim();
  const portable = code.startsWith(EXPORT_PREFIX);
  let raw: unknown;
  try {
    raw = JSON.parse(portable ? fromBase64(code.slice(EXPORT_PREFIX.length).replace(/\s+/g, '')) : code);
  } catch {
    return { ok: false, reason: portable ? 'incomplete' : 'unrecognized' };
  }
  if (!isRecord(raw) || !Object.hasOwn(raw, 'total') || !Object.hasOwn(raw, 'done')) {
    return { ok: false, reason: 'unrecognized' };
  }
  if (typeof raw.total !== 'number' || !Array.isArray(raw.done)) return { ok: false, reason: 'invalidProgress' };
  try {
    return { ok: true, state: migrate(raw) };
  } catch (error) {
    return { ok: false, reason: error instanceof UnsupportedSaveVersion ? 'unsupportedVersion' : 'invalidProgress' };
  }
}

/** Parses a save code (or raw save JSON). Returns null when it cannot be loaded. */
export function importSave(text: string): GameState | null {
  const result = readSaveImport(text);
  return result.ok ? result.state : null;
}
