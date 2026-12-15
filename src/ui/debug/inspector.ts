import { MODEL } from '../../content/models';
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
} from '../../core/formulas';
import { migrate, serialize } from '../../core/save';
import { createState, type GameState } from '../../core/state';
import { recentIncomePerSecond } from '../../systems/workshopStats';

export type PrimitiveFieldKind = 'number' | 'boolean';

export type PrimitiveFieldKey = {
  [K in keyof GameState]: GameState[K] extends number | boolean ? K : never;
}[keyof GameState];

export interface InspectorField {
  key: PrimitiveFieldKey;
  kind: PrimitiveFieldKind;
  value: number | boolean;
}

export type ExactResourceKey = 'zl' | 'inv' | 'auto' | 'rep' | 'ops';

export interface ExactResourceDef {
  key: ExactResourceKey;
  label: string;
}

export const EXACT_RESOURCES: readonly ExactResourceDef[] = [
  { key: 'zl', label: 'Money (zł)' },
  { key: 'inv', label: 'Figurines (inv)' },
  { key: 'auto', label: 'Auto printers (auto)' },
  { key: 'rep', label: 'Reputation (rep)' },
  { key: 'ops', label: 'Compute (ops)' },
];

export type EditResult = { ok: true } | { ok: false; error: string };

const DEFAULTS = createState();

/** Top-level numeric and boolean field names of GameState, including feature slices. */
export const INSPECTOR_FIELD_KEYS: readonly PrimitiveFieldKey[] = (Object.keys(DEFAULTS) as (keyof GameState)[])
  .filter((key): key is PrimitiveFieldKey => typeof DEFAULTS[key] === 'number' || typeof DEFAULTS[key] === 'boolean');

const isPrimitiveFieldKey = (key: string): key is PrimitiveFieldKey =>
  Object.hasOwn(DEFAULTS, key) && (typeof DEFAULTS[key as keyof GameState] === 'number' || typeof DEFAULTS[key as keyof GameState] === 'boolean');

/** Lists the top-level numeric and boolean fields of `s`, filtered case-insensitively by `query`. */
export function inspectFields(s: GameState, query = ''): InspectorField[] {
  const q = query.trim().toLowerCase();
  const out: InspectorField[] = [];
  for (const key of INSPECTOR_FIELD_KEYS) {
    if (q && !key.toLowerCase().includes(q)) continue;
    out.push({
      key,
      kind: typeof DEFAULTS[key] as PrimitiveFieldKind,
      value: s[key] as number | boolean,
    });
  }
  return out;
}

/** Complex fields are readable here and editable through a validated JSON import. */
export function inspectReadOnlyFields(s: GameState) {
  return Object.entries(s).filter(([key]) => !isPrimitiveFieldKey(key)).map(([key, value]) => ({
    key,
    kind: value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value,
    value: JSON.stringify(value),
  }));
}

/** Parses an inline text/number input; blank strings map to NaN instead of 0 so empty inputs are refused. */
export function parseNumericInput(raw: string): number {
  const trimmed = raw.trim();
  return trimmed === '' ? Number.NaN : Number(trimmed);
}

/** Validates a candidate state by round-tripping through serialize -> JSON.parse -> migrate. */
export function validateStateCandidate(candidate: GameState, preserveTs = false): EditResult {
  try {
    const json = preserveTs ? serialize(candidate, candidate.ts) : serialize(candidate);
    migrate(JSON.parse(json));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Checks whether setting `s[key] = value` yields a state accepted by `migrate(JSON.parse(serialize(s)))`, without mutating `s`. */
export function validateFieldEdit(s: GameState, key: PrimitiveFieldKey, value: number | boolean): EditResult {
  if (!isPrimitiveFieldKey(key)) return { ok: false, error: `Unknown field: ${String(key)}` };
  const expectedKind = typeof DEFAULTS[key];
  if (typeof value !== expectedKind) return { ok: false, error: `Expected ${expectedKind}` };
  const candidate = structuredClone(s);
  (candidate as unknown as Record<string, unknown>)[key] = value;
  return validateStateCandidate(candidate, key === 'ts');
}

/** Applies a top-level field edit through `commit` (e.g. `debugEdit`) only if save validation accepts the resulting state. */
export function applyFieldEdit(
  s: GameState,
  key: PrimitiveFieldKey,
  value: number | boolean,
  commit: (change: (state: GameState) => void) => void = fn => fn(s),
): EditResult {
  const check = validateFieldEdit(s, key, value);
  if (!check.ok) return check;
  commit(state => {
    (state as unknown as Record<string, unknown>)[key] = value;
  });
  return { ok: true };
}

function mutateExactResource(state: GameState, key: ExactResourceKey, value: number) {
  if (key === 'inv' && Number.isFinite(value) && value >= 0) {
    let otherWork = 0;
    for (const [id, lot] of Object.entries(state.modelStock)) {
      if (id !== 'fig' && Object.hasOwn(MODEL, id)) otherWork += lot.pieces * MODEL[id].seconds;
    }
    const figPieces = Math.max(0, Math.floor(value - otherWork + 1e-9));
    const figLot = state.modelStock.fig;
    if (figLot && (figLot.knownCostPieces ?? 0) > figPieces) {
      const prevKnown = figLot.knownCostPieces ?? 0;
      figLot.knownCostPieces = figPieces;
      figLot.filamentCost = figPieces && prevKnown ? ((figLot.filamentCost ?? 0) * figPieces) / prevKnown : 0;
    }
    if (figPieces === 0) state.stockPremium = 0;
  }
  state[key] = value;
}

/** Sets an exact value for one of the quick resources (`zl`, `inv`, `auto`, `rep`, `ops`) if accepted by save validation. */
export function setExactResource(
  s: GameState,
  key: ExactResourceKey,
  value: number,
  commit: (change: (state: GameState) => void) => void = fn => fn(s),
): EditResult {
  if (typeof value !== 'number') return { ok: false, error: 'Expected number' };
  const candidate = structuredClone(s);
  mutateExactResource(candidate, key, value);
  const check = validateStateCandidate(candidate);
  if (!check.ok) return check;
  commit(state => mutateExactResource(state, key, value));
  return { ok: true };
}

export interface DerivedValues {
  opsCap: number;
  opsRate: number;
  freePts: number;
  price: number;
  demand: number;
  incomePerSecond: number;
  printSeconds: number;
  printRate: number;
  unitCost: number;
  powerEfficiency: number;
  spaceRate: number;
}

/** Read-only derived numbers computed directly with the game's formula functions. */
export function computeDerivedValues(s: GameState): DerivedValues {
  return {
    opsCap: opsCap(s),
    opsRate: opsRate(s),
    freePts: freePts(s),
    price: realizedPrice(s),
    demand: demand(s),
    incomePerSecond: recentIncomePerSecond(s),
    printSeconds: printSeconds(s, model(s)),
    printRate: rate1(s),
    unitCost: unitCost(s),
    powerEfficiency: eff(s),
    spaceRate: spaceRate(s),
  };
}

export interface DerivedEntry {
  id: keyof DerivedValues;
  label: string;
  value: number;
  unit?: string;
}

export function derivedEntries(s: GameState): DerivedEntry[] {
  const d = computeDerivedValues(s);
  return [
    { id: 'opsCap', label: 'Compute cap (opsCap)', value: d.opsCap },
    { id: 'opsRate', label: 'Compute / s', value: d.opsRate },
    { id: 'freePts', label: 'Free rep points', value: d.freePts },
    { id: 'price', label: 'Current price', value: d.price, unit: 'zł' },
    { id: 'demand', label: 'Demand / s', value: d.demand },
    { id: 'incomePerSecond', label: 'Income / s', value: d.incomePerSecond, unit: 'zł' },
    { id: 'printSeconds', label: 'Print time (s)', value: d.printSeconds },
    { id: 'printRate', label: 'Print rate / s', value: d.printRate },
    { id: 'unitCost', label: 'Unit cost', value: d.unitCost, unit: 'zł' },
    { id: 'powerEfficiency', label: 'Power efficiency', value: d.powerEfficiency },
    { id: 'spaceRate', label: 'Space rate / s', value: d.spaceRate },
  ];
}

export function formatInspectorNumber(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  if (Number.isInteger(n)) return String(n);
  if (Math.abs(n) < 1e-3) return Number(n.toPrecision(4)).toString();
  return Number(n.toFixed(4)).toString();
}

export const formatStateJson = (s: GameState): string => JSON.stringify(s, null, 2);

const tileNumber = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
export const formatResourceTile = (n: number) => Math.abs(n) >= 1e12 ? n.toExponential(3) : tileNumber.format(n);
