import { describe, expect, it, vi } from 'vitest';
import {
  demand,
  eff,
  freePts,
  model,
  opsCap,
  opsRate,
  printSeconds,
  rate1,
  realizedPrice,
  spaceRate,
  unitCost,
} from '../src/core/formulas';
import { migrate, serialize } from '../src/core/save';
import { createState } from '../src/core/state';
import { putPieces } from '../src/systems/inventory';
import { bookCash, recentIncomePerSecond } from '../src/systems/workshopStats';
import {
  EXACT_RESOURCES,
  INSPECTOR_FIELD_KEYS,
  applyFieldEdit,
  computeDerivedValues,
  derivedEntries,
  formatStateJson,
  inspectFields,
  parseNumericInput,
  setExactResource,
  type PrimitiveFieldKey,
} from '../src/ui/debug/inspector';

describe('debug state inspector logic', () => {
  it('lists all numeric and boolean top-level fields of GameState (including slices) and excludes non-primitives', () => {
    const s = createState();
    const expectedKeys = Object.keys(s).filter(k => {
      const v = s[k as keyof typeof s];
      return typeof v === 'number' || typeof v === 'boolean';
    });

    expect(INSPECTOR_FIELD_KEYS).toEqual(expectedKeys);
    // Core numeric and boolean fields
    expect(INSPECTOR_FIELD_KEYS).toEqual(expect.arrayContaining(['zl', 'inv', 'auto', 'rep', 'ops', 'price', 'farmOn', 'precision', 'end']));
    // Feature slice numeric and boolean fields
    expect(INSPECTOR_FIELD_KEYS).toEqual(expect.arrayContaining(['svBoost', 'loan', 'loanTaken', 'spaceAt', 'wweek', 'wbonus']));
    // Strings, arrays and objects are excluded
    for (const nonPrimitive of ['tab', 'mdl', 'workshopName', 'done', 'meta', 'ord', 'modelStock', 'clients', 'history']) {
      expect(INSPECTOR_FIELD_KEYS).not.toContain(nonPrimitive);
    }

    s.zl = 420;
    s.farmOn = true;
    const all = inspectFields(s);
    expect(all.find(f => f.key === 'zl')).toEqual({ key: 'zl', kind: 'number', value: 420 });
    expect(all.find(f => f.key === 'farmOn')).toEqual({ key: 'farmOn', kind: 'boolean', value: true });

    const filtered = inspectFields(s, 'LOAN');
    expect(filtered.map(f => f.key)).toEqual(['loan', 'loanTaken']);
  });

  it('applies valid numeric and boolean edits through the commit callback and passes migrate(JSON.parse(serialize(s)))', () => {
    const s = createState();
    const commit = vi.fn((fn: (state: typeof s) => void) => fn(s));

    expect(applyFieldEdit(s, 'zl', 1234.5, commit)).toEqual({ ok: true });
    expect(s.zl).toBe(1234.5);
    expect(applyFieldEdit(s, 'auto', 7, commit)).toEqual({ ok: true });
    expect(s.auto).toBe(7);
    expect(applyFieldEdit(s, 'farmOn', true, commit)).toEqual({ ok: true });
    expect(s.farmOn).toBe(true);
    expect(commit).toHaveBeenCalledTimes(3);
    expect(() => migrate(JSON.parse(serialize(s)))).not.toThrow();
  });

  it('refuses invalid numeric and boolean edits with the migrate error and leaves state untouched', () => {
    const s = createState();
    s.rep = 2;
    s.proc = 2;
    s.mem = 2;
    const snapshot = structuredClone(s);
    const commit = vi.fn((fn: (state: typeof s) => void) => fn(s));

    const badCases: [PrimitiveFieldKey, number | boolean, RegExp][] = [
      ['auto', -1, /Invalid saved progress/],
      ['auto', 2.5, /Invalid saved progress/],
      ['ph', 3 as 1, /Invalid saved progress/],
      ['price', 0, /Invalid saved progress/],
      ['zl', Number.NaN, /Invalid saved progress/],
      ['zl', Number.POSITIVE_INFINITY, /Invalid saved progress/],
      ['zl', Number.MAX_SAFE_INTEGER * 2, /Invalid saved progress/],
      ['zl', parseNumericInput('   '), /Invalid saved progress/],
      ['ts', Number.NaN, /Invalid saved progress/],
      ['rep', 1, /Invalid saved progress/], // proc + mem - 2 = 2 > 1
      ['loan', 50, /Invalid saved progress/], // loanTaken is 0
      ['qOn', true, /Invalid saved progress/], // qLvl is 0
      ['v', 999, /Unsupported save version/],
    ];

    for (const [key, badValue, expectedErr] of badCases) {
      const res = applyFieldEdit(s, key, badValue, commit);
      expect(res.ok, `${key}=${String(badValue)}`).toBe(false);
      if (!res.ok) expect(res.error, `${key}=${String(badValue)}`).toMatch(expectedErr);
    }

    expect(commit).not.toHaveBeenCalled();
    expect(s).toEqual(snapshot);
  });

  it('sets exact values for money, figurines, auto printers, reputation and compute and refuses invalid ones', () => {
    expect(EXACT_RESOURCES.map(r => r.key)).toEqual(['zl', 'inv', 'auto', 'rep', 'ops']);

    const s = createState();
    putPieces(s, 'fig', 5, 0.1, 1.25);
    expect(s.inv).toBe(5);

    expect(setExactResource(s, 'zl', 0)).toEqual({ ok: true });
    expect(setExactResource(s, 'inv', 0)).toEqual({ ok: true });
    expect(setExactResource(s, 'auto', 12)).toEqual({ ok: true });
    expect(setExactResource(s, 'rep', 6)).toEqual({ ok: true });
    expect(setExactResource(s, 'ops', 3000)).toEqual({ ok: true });

    expect({ zl: s.zl, inv: s.inv, auto: s.auto, rep: s.rep, ops: s.ops }).toEqual({
      zl: 0,
      inv: 0,
      auto: 12,
      rep: 6,
      ops: 3000,
    });
    expect(() => migrate(JSON.parse(serialize(s)))).not.toThrow();

    const before = structuredClone(s);
    for (const [key, bad] of [['inv', -1], ['auto', -5], ['auto', 1.2], ['rep', -1], ['ops', Number.NaN]] as const) {
      const res = setExactResource(s, key, bad);
      expect(res.ok).toBe(false);
    }
    expect(s).toEqual(before);
  });

  it('computes derived values equal to core/formulas and workshopStats functions', () => {
    const s = createState();
    s.auto = 4;
    s.farm = 2;
    s.farmOn = true;
    s.panels = 1;
    s.mkt = 3;
    s.rep = 5;
    s.proc = 2;
    s.mem = 3;
    s.price = 0.45;
    s.precision = true;
    s.stockPremium = 0.05;
    s.boostT = 10;
    s.boostCd = 60;
    s.surgeT = 15;
    s.financeTime = 4;
    bookCash(s, 'sales', 240);

    const derived = computeDerivedValues(s);
    expect(derived.opsCap).toBe(opsCap(s));
    expect(derived.opsRate).toBe(opsRate(s));
    expect(derived.freePts).toBe(freePts(s));
    expect(derived.price).toBe(realizedPrice(s));
    expect(derived.demand).toBe(demand(s));
    expect(derived.incomePerSecond).toBe(recentIncomePerSecond(s));
    expect(derived.incomePerSecond).toBeGreaterThan(0);
    expect(derived.printSeconds).toBe(printSeconds(s, model(s)));
    expect(derived.printRate).toBe(rate1(s));
    expect(derived.unitCost).toBe(unitCost(s));
    expect(derived.powerEfficiency).toBe(eff(s));
    expect(derived.spaceRate).toBe(spaceRate(s));

    const entries = derivedEntries(s);
    for (const entry of entries) {
      expect(entry.value).toBe(derived[entry.id]);
    }

    // Space phase check
    const space = { ...createState(), ph: 2 as const, drones: 3, fabs: 2, mat: 1000 };
    expect(computeDerivedValues(space).spaceRate).toBe(spaceRate(space));
    expect(JSON.parse(formatStateJson(space)).drones).toBe(3);
  });
});
