import { afterEach, expect, it, vi } from 'vitest';
import { BAL, setPace } from '../src/content/balance';
import { createGame } from '../src/core/game';
import { EXPORT_PREFIX, exportSave, importSave, migrate, readSaveImport } from '../src/core/save';
import { createState } from '../src/core/state';
import { validInventory } from '../src/systems/inventory';
import { validWorkshopStats } from '../src/systems/workshopStats';
import previousExport from './fixtures/corexy-before-save-fix.json';

const firstDay = Date.UTC(2026, 11, 6);
const daySeconds = 86400;
const day = firstDay / 1000 / daySeconds;
const fileCode = (raw: object) => EXPORT_PREFIX + Buffer.from(JSON.stringify(raw), 'utf8').toString('base64');

afterEach(() => setPace(1));

it('repairs a pre-fix CoreXY export from 2525d21 when loading it the next day', () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(firstDay + daySeconds * 1000);
  try {
    const saved = importSave(fileCode(previousExport));
    expect(saved).toMatchObject({
      ts: firstDay, sold: 18, zl: previousExport.zl, inv: previousExport.inv,
      madeBy: { speedFigurine: 16 },
      modelStock: { speedFigurine: { pieces: 3, printed: 16, knownCostPieces: 3 } },
      finance: [{ models: { speedFigurine: { pieces: 13, stocked: 16 } } }],
    });
    expect(migrate(previousExport)).toEqual(saved);
    expect(previousExport.modelStock.speedFigurine.pieces).toBe(3.0000000000000004);
    const game = createGame({ state: saved!, rng: () => 0.5 });
    game.act(`day:${day + 1}`);
    game.catchUp(daySeconds);
    expect(importSave(exportSave(game.s))).toMatchObject({
      today: day + 1, dord: { day: day + 1 }, wweek: previousExport.wweek + 1,
    });
  } finally {
    now.mockRestore();
  }
});

it('keeps new CoreXY piece counts integral at the shipped pace', () => {
  setPace(BAL.pace);
  const state = {
    ...createState(), goal: BAL.dailyFromGoal, total: 150000, zl: 200000,
  };
  const game = createGame({ state, rng: () => 0.5 });
  expect(game.act('stl:speedFigurine')).toBe(true);
  expect(game.act('printer:corexy')).toBe(true);
  game.act(`day:${day}`);
  game.catchUp(25);

  expect(validInventory(game.s)).toBe(true);
  expect(validWorkshopStats(game.s)).toBe(true);
  expect(importSave(exportSave(game.s))).toMatchObject({
    printers: { corexy: 1 }, modelStock: { speedFigurine: { printed: 16 } },
  });
});

it('reserves and returns three CoreXY pieces without splitting a piece', () => {
  const state = migrate(previousExport);
  state.ord = { n: 10, got: 0, c: 4, time: 60, left: 60, offer: 15, pay: 10, acc: false };
  const game = createGame({ state, rng: () => 0.5 });

  game.act('oacc');
  expect(importSave(exportSave(game.s))).toMatchObject({ orderStock: { speedFigurine: 3 } });
  game.act('odec');
  expect(importSave(exportSave(game.s))).toMatchObject({
    ord: null, modelStock: { speedFigurine: { pieces: 3, knownCostPieces: 3 } },
  });
});

it('refuses genuine fractional pieces and keeps the nullable import API', () => {
  const broken = structuredClone(previousExport);
  broken.modelStock.speedFigurine.pieces = 2.5;
  expect(readSaveImport(fileCode(broken))).toEqual({ ok: false, reason: 'invalidProgress' });
  expect(importSave(fileCode(broken))).toBeNull();
  expect(importSave('hello')).toBeNull();
});
