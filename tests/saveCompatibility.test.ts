// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { seededRng } from '../src/core/ctx';
import { createGame } from '../src/core/game';
import { exportSave, importSave, migrate, serialize } from '../src/core/save';
import { validSave } from '../src/core/saveValidation';
import { createState, SAVE_VERSION } from '../src/core/state';
import { modelStock, stockPrice } from '../src/systems/inventory';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

type SaveFixture = Partial<ReturnType<typeof createState>> & {
  fleetModel?: string;
  fleetPrinters?: number;
};

const fixtures = Object.entries(import.meta.glob<SaveFixture>('./fixtures/saves/*.json', {
  eager: true,
  import: 'default',
})).map(([path, raw]) => ({ name: path.split('/').at(-1)!.replace(/\.json$/, ''), raw }));

setupAppRenderTests();

/** Fixtures whose goal index moves on load: v8 split old goal index 10 into four goals (tests/goalSplit.test.ts). */
const MIGRATED_GOAL: Record<string, number> = { 'mid-space': 19, 'v7-mid-farm': 12, 'v7-after-farm': 15 };

function firstNonFinite(value: unknown, path = 'state'): string | undefined {
  if (typeof value === 'number' && !Number.isFinite(value)) return path;
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      const invalid = firstNonFinite(child, `${path}.${key}`);
      if (invalid) return invalid;
    }
  }
}

describe('save compatibility', () => {
  it('includes a fixture for every supported save version and both late-game cases', () => {
    const names = fixtures.map(({ name }) => name);
    for (let v = 3; v <= SAVE_VERSION; v++) {
      const fixture = fixtures.find(({ name }) => name === `v${v}`);
      expect(fixture, `Missing v${v} save fixture`).toBeDefined();
      expect(fixture?.raw.v ?? 3).toBe(v);
    }
    expect(names).toEqual(expect.arrayContaining(['mid-space', 'after-prestige']));
  });

  it.each([
    { price: 0 }, { price: Number.MIN_VALUE }, { price: Number.MAX_SAFE_INTEGER + 1 },
    { spool: 0 }, { spool: BAL.spoolMin - 1 }, { spool: BAL.spoolMax + 1 },
    { spoolG: 0 }, { spoolG: 1001 }, { spoolG: 10000 },
    { spoolT: -1 }, { spoolT: BAL.spoolEvery[1] + 1 }, { spoolD: -1 }, { spoolD: 2 },
    { brk: -0.01 }, { brk: 1.01 }, { brkC: 1.5 }, { brkC: 7 },
    { brkT: -100 }, { brkT: 1e9 }, { fixT: -100 }, { fixT: BAL.cameraFix + 1 },
    { fails: -1 }, { fails: 0.5 }, { sacc: -0.01 }, { sacc: 1 }, { acc: -0.01 }, { acc: 1 },
    { mat0: 0 }, { mat0: BAL.beltMatter + 1 }, { mat: -1 }, { mat: BAL.beltMatter + 1 },
    { ft: -1 }, { ft: BAL.beltMatter + 1 }, { mat: BAL.beltMatter / 2, ft: BAL.beltMatter / 2 + 1 },
  ])('rejects invalid core fields %j on load and import', overrides => {
    const raw = serialize({ ...createState(), ...overrides });
    expect(() => migrate(JSON.parse(raw))).toThrow('Invalid saved progress');
    expect(importSave(raw)).toBeNull();
  });

  it.each([
    { price: -1 }, { price: Number.MIN_VALUE }, { price: Number.MAX_SAFE_INTEGER + 1 },
    { saleCarry: -0.01 }, { saleCarry: 1 },
    { filamentCost: Number.MAX_SAFE_INTEGER + 1 }, { progressCost: -1 }, { reservedCost: Number.MAX_VALUE },
  ])('rejects invalid inventory fields %j on load and import', overrides => {
    const s = createState();
    Object.assign(modelStock(s, 'fig'), overrides);
    const raw = serialize(s);
    expect(() => migrate(JSON.parse(raw))).toThrow('Invalid saved progress');
    expect(importSave(raw)).toBeNull();
  });

  it.each([
    { spool: BAL.spoolMin, spoolG: 1000, spoolT: 0, spoolD: BAL.spoolMin / BAL.spoolMax - 1,
      brk: 1, brkC: 6, brkT: -0.25, fixT: BAL.cameraFix, fails: 1, sacc: 1 - Number.EPSILON, acc: 0 },
    { price: Number.MAX_SAFE_INTEGER, spool: BAL.spoolMax, spoolG: 5000,
      spoolT: BAL.spoolEvery[1], spoolD: BAL.spoolMax / BAL.spoolMin - 1,
      brk: 0, brkC: 0, brkT: 1e6, fixT: -0.25, fails: 0, sacc: 0, acc: 1 - Number.EPSILON },
    { ph: 2 as const, mat0: 4e7, mat: 4e7, ft: 0 },
    { ph: 2 as const, mat0: BAL.beltMatter, mat: 0, ft: BAL.beltMatter + 1e-6 },
  ])('round-trips valid state limits %j through stored saves and portable codes', limits => {
    const s = { ...createState(), ...limits };
    expect(migrate(JSON.parse(serialize(s)))).toMatchObject(limits);
    expect(importSave(exportSave(s))).toMatchObject(limits);
  });

  it('round-trips a one-cent model and its scaled fallback price', () => {
    const s = { ...createState(), mdl: 'kineticSculpture', mdls: ['fig', 'kineticSculpture', 'keychain'] };
    const game = createGame({ state: s });
    expect(game.act('price:kineticSculpture:set:1')).toBe(true);
    Object.assign(modelStock(s, 'keychain'), { price: stockPrice(s, 'keychain'), saleCarry: 1 - Number.EPSILON });
    modelStock(s, 'fig');
    for (const restored of [migrate(JSON.parse(serialize(s))), importSave(exportSave(s))]) {
      expect(restored).toMatchObject({ price: s.price, modelStock: s.modelStock });
    }
  });

  const locales = ['pl', 'en'] as const;
  const renderCases = fixtures.flatMap(fixture => locales.map(lang => ({ ...fixture, lang })));
  it.each(renderCases)('$name migrates, simulates ten minutes and renders in $lang', ({ name, raw, lang }) => {
    const defaults = createState();
    const state = migrate(structuredClone(raw));
    expect(validSave(state, defaults)).toBe(true);
    expect(state.v).toBe(SAVE_VERSION);
    expect(state).toMatchObject({
      ph: raw.ph, goal: MIGRATED_GOAL[name] ?? raw.goal, total: raw.total, inv: raw.inv, sold: raw.sold, done: raw.done,
      auto: raw.auto, zl: raw.zl, fil: raw.fil,
    });
    if (name === 'v5') {
      expect(raw.mp).toBeGreaterThan(0);
      expect(state).toMatchObject({ acc: 0, mp: 0, mdl: raw.mdl });
    }
    if (name === 'v6') {
      expect(raw.fleetPrinters).toBeGreaterThan(0);
      expect(state.fleet).toEqual({ [raw.fleetModel!]: raw.fleetPrinters });
      expect(state).not.toHaveProperty('fleetModel');
      expect(state).not.toHaveProperty('fleetPrinters');
    }
    if (name === 'mid-space') {
      expect(state.ph).toBe(2);
      expect(state.mat).toBeGreaterThan(0);
      expect(state.mat).toBeLessThan(state.mat0);
    }
    if (name === 'after-prestige') {
      expect(state.ph).toBe(1);
      expect(state.meta.runs).toBeGreaterThan(0);
      expect(state.meta.earned).toBeGreaterThan(0);
    }

    const game = createGame({ state, rng: seededRng(1) });
    expect(firstNonFinite(game.s)).toBeUndefined();
    for (let second = 1; second <= 600; second++) {
      game.tick(1);
      const invalid = firstNonFinite(game.s);
      if (invalid) throw new Error(`${invalid} became non-finite at ${second} seconds`);
    }
    expect(validSave(game.s, defaults)).toBe(true);

    renderHealthyApp(game.s, lang);
  });
});
