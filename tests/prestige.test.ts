import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { seededRng } from '../src/core/ctx';
import { demand, rate1 } from '../src/core/formulas';
import { createGame } from '../src/core/game';
import { canPrestige, patentsFor } from '../src/core/prestige';
import { importSave, migrate, serialize } from '../src/core/save';
import { createState } from '../src/core/state';
import { adGateLeft } from '../src/systems/rewarded';
import { playthrough } from './bot';

const newGame = () => createGame({ rng: seededRng(5) });

const keepLevels = [
  { level: 1, projects: ['kamera', 'autobuy'] },
  { level: 2, projects: ['kamera', 'autobuy', 'autocena', 'automkt'] },
  { level: 3, projects: [
    'kamera', 'autobuy', 'autocena', 'automkt', 'autodruk', 'autopkt',
    'b2b', 'autooffer', 'autodaily', 'automodel', 'autobud',
  ] },
];

describe('liftoff', () => {
  it('clears curing jobs and the client note and leaves a loadable Space save', () => {
    const g = newGame();
    g.s.done.push('dysza', 'fw', 'hurt', 'shaping', 'farma', 'slicer');
    g.s.farm = 8;
    g.s.ops = 85_000;
    g.s.zl = 3_000_000;
    g.s.mdls.push('miniature');
    g.s.curing.push({ id: 'miniature', w: 6, t: 1, p: 0, c: null });
    g.s.clientNote = { id: 'gamer', step: 0 };

    expect(g.act('t:replik')).toBe(true);
    expect(g.s.ph).toBe(2);
    expect(g.s.curing).toEqual([]);
    expect(g.s.clientNote).toBeNull();
    expect(importSave(serialize(g.s))).toMatchObject({ ph: 2, curing: [], clientNote: null });
  });
});

describe('prestige', () => {
  it('pays out few patents at liftoff and many more at the end', () => {
    const s = createState();
    s.total = 4e6;
    const atLiftoff = patentsFor(s);
    s.total = 2e12;
    const atEnd = patentsFor(s);
    expect(atLiftoff).toBeGreaterThanOrEqual(2);
    expect(atLiftoff).toBeLessThanOrEqual(8);
    expect(atEnd).toBeGreaterThan(25);
    expect(atEnd).toBeLessThan(60);
  });

  it('is only possible after liftoff', () => {
    const g = newGame();
    g.s.total = 1e9;
    expect(canPrestige(g.s)).toBe(false);
    expect(g.act('prestige')).toBe(false);
    g.s.ph = 2;
    expect(canPrestige(g.s)).toBe(true);
  });

  it('starts a fresh line but keeps patents, achievements and colours', () => {
    const g = newGame();
    Object.assign(g.s, { ph: 2, total: 1e9, auto: 80, zl: 5e5, col: 3, colorsUsed: 15 });
    g.s.ach.push('first', 'liftoff');
    const gain = patentsFor(g.s);
    expect(g.act('prestige')).toBe(true);
    expect(g.s.ph).toBe(1);
    expect(g.s.total).toBe(0);
    expect(g.s.auto).toBe(0);
    expect(g.s.meta.patents).toBe(gain);
    expect(g.s.meta.runs).toBe(1);
    expect(g.s.ach).toEqual(['first', 'liftoff']);
    expect(g.s.col).toBe(3);
  });

  it('patents take effect immediately', () => {
    const g = newGame();
    g.s.auto = 10; g.s.brkT = 1e9; g.s.meta.patents = 10;
    const rate = rate1(g.s), dem = demand(g.s), zl = g.s.zl, fil = g.s.g;
    expect(g.act('pat:speed')).toBe(true);
    expect(g.act('pat:brand')).toBe(true);
    expect(g.act('pat:start')).toBe(true);
    expect(g.act('pat:nozzle')).toBe(true);
    expect(rate1(g.s)).toBeCloseTo(rate * 1.15);
    expect(demand(g.s)).toBeCloseTo(dem * 1.15);
    expect(g.s.zl).toBe(zl + 500);
    expect(g.s.g).toBeCloseTo(fil * 0.94);
    expect(g.s.meta.patents).toBe(10 - 1 - 1 - 1 - 2);
  });

  it.each(keepLevels)('unlocks and enables Keep level $level projects on purchase', ({ level, projects }) => {
    const g = newGame();
    g.s.meta.patents = g.s.meta.earned = 19;
    for (let i = 0; i < level; i++) expect(g.act('pat:keep')).toBe(true);
    expect(g.s.meta.pat.keep).toBe(level);
    expect([...g.s.done].sort()).toEqual([...projects].sort());
    expect(g.s.amOn).toEqual(Object.fromEntries(projects.map(id => [id, true])));
  });

  it.each(keepLevels)('starts a new line with Keep level $level projects', ({ level, projects }) => {
    const g = newGame();
    Object.assign(g.s, { ph: 2, total: 1e9 });
    g.s.meta.pat.keep = level;
    g.s.done.push('zarzad');
    g.s.amOn.zarzad = true;
    expect(g.act('prestige')).toBe(true);
    expect([...g.s.done].sort()).toEqual([...projects].sort());
    expect(g.s.amOn).toEqual(Object.fromEntries(projects.map(id => [id, true])));
  });

  it('retains global ad window and daily rescue cooldown without line-specific cooldowns', () => {
    const g = newGame();
    Object.assign(g.s, { ph: 2, total: 1e9, boostCd: 600 });
    g.s.adWin = [BAL.adWindow - 600, BAL.adWindow - 60];
    g.s.adCd = { dailyRescue: BAL.adDailyRescueCooldown - 100, rush: 420, repair: 300 };

    expect(g.act('prestige')).toBe(true);
    expect(g.s.adWin).toEqual([BAL.adWindow - 600, BAL.adWindow - 60]);
    expect(adGateLeft(g.s)).toBeGreaterThan(0);
    expect(g.s.adCd.dailyRescue).toBe(BAL.adDailyRescueCooldown - 100);
    expect(g.s.adCd.repair).toBe(0);
    expect(g.s.adCd.rush).toBeUndefined();
    expect(g.s.boostCd).toBe(0);
    expect(migrate(JSON.parse(serialize(g.s))).adWin).toEqual(g.s.adWin);
  });

  it('a second line with a typical set of patents is clearly faster', () => {
    const first = playthrough(1);
    // About what the first finished line pays (~35 patents).
    const second = playthrough(1, 6, 0.25, { pat: { start: 2, speed: 3, brand: 3, compute: 2, keep: 1, investor: 2 } });
    expect(second.ended).toBe(true);
    expect(second.minutes).toBeLessThan(first.minutes * 0.85);
  }, 60_000);
});
