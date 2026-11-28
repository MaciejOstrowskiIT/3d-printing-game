// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { seededRng } from '../src/core/ctx';
import { createGame } from '../src/core/game';
import { patentBonus, patentsFor } from '../src/core/prestige';
import { migrate, serialize } from '../src/core/save';
import { validSave } from '../src/core/saveValidation';
import { createState, type GameState } from '../src/core/state';
import { adGateLeft, PLACEMENT, placementReady } from '../src/systems/rewarded';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();

/** A finished line in space: about what the bot's first line pays (39 patents). */
const finished = (over: Partial<GameState> = {}) =>
  createGame({ rng: seededRng(3), state: { ...createState(), ph: 2, total: 2e12, end: true, ...over } });

describe('Patent bonus', () => {
  it('adds BAL.adPatentBonus of the line\'s patents to the new line, under 2×', () => {
    const g = finished();
    const base = patentsFor(g.s);
    const bonus = Math.floor(base * BAL.adPatentBonus);
    expect(bonus).toBeGreaterThanOrEqual(1);
    expect(BAL.adPatentBonus).toBeLessThan(1);
    expect(patentBonus(g.s)).toBe(bonus);
    expect(g.act('ad:patents')).toBe(true);
    expect(g.s.patB).toBe(true);
    expect(g.s.adWin).toEqual([BAL.adWindow]);
    expect(patentsFor(g.s)).toBe(base + bonus);
    expect(g.act('prestige')).toBe(true);
    expect(g.s.meta.patents).toBe(base + bonus);
    expect(g.s.meta.earned).toBe(base + bonus);
    expect(g.s.patB).toBe(false); // the new line starts without it
    expect(validSave(g.s, createState())).toBe(true);
  });

  it('without the ad a new line pays the plain amount', () => {
    const g = finished();
    const base = patentsFor(g.s);
    g.act('prestige');
    expect(g.s.meta.patents).toBe(base);
  });

  it('applies to the patents of a realistic line too', () => {
    const g = finished({ slow: BAL.realisticSlow });
    const base = patentsFor(g.s);
    g.act('ad:patents');
    expect(patentsFor(g.s)).toBe(base + Math.floor(base * BAL.adPatentBonus));
  });

  it('can be claimed once per line ending', () => {
    const g = finished({ end: false }); // still playing in space, so game time passes (the end screen pauses it)
    g.act('ad:patents');
    for (let i = 0; i < BAL.adWindow; i += 60) g.tick(60); // the global limit is long over
    expect(adGateLeft(g.s)).toBe(0);
    expect(placementReady(g.s, PLACEMENT.patents)).toBe(false);
    expect(g.act('ad:patents')).toBe(false);
    expect(g.s.adWin).toEqual([]);
    g.act('prestige');
    // The next line can claim it again once it reaches space.
    Object.assign(g.s, { ph: 2, total: 2e12 });
    expect(g.act('ad:patents')).toBe(true);
    expect(g.s.meta.runs).toBe(1);
  });

  it('follows what the line finally pays when claimed early', () => {
    const g = finished({ total: 1e9, end: false });
    g.act('ad:patents');
    g.s.total = 2e12;
    expect(patentsFor(g.s)).toBe(patentsFor({ ...g.s, patB: false }) + patentBonus(g.s));
  });

  it('is not offered before a new line is possible or while it adds nothing', () => {
    expect(finished({ ph: 1, end: false, total: 1e9 }).act('ad:patents')).toBe(false);
    const few = finished({ total: 5e5, end: false }); // one patent: a quarter of it rounds down to nothing
    expect(patentsFor(few.s)).toBe(1);
    expect(few.act('ad:patents')).toBe(false);
    expect(few.s.patB).toBe(false);
  });

  it('is not locked by the global limit on the paused end screen, but still counts against it', () => {
    const g = finished({ adWin: [BAL.adWindow - 30] });
    expect(adGateLeft(g.s)).toBeGreaterThan(0);
    expect(g.act('ad:patents')).toBe(true);
    expect(g.s.adWin).toEqual([BAL.adWindow - 30, BAL.adWindow]);
    // A full window stays valid: the oldest entry makes room.
    const full = finished({ adWin: [10, 20, 30, 40, 50, 60] });
    expect(full.act('ad:patents')).toBe(true);
    expect(full.s.adWin).toEqual([20, 30, 40, 50, 60, BAL.adWindow]);
    expect(validSave(full.s, createState())).toBe(true);
  });

  it('other placements still wait for the global limit after it', () => {
    const g = finished({ end: false, brk: 0.3, brkC: 1 });
    g.s.ph = 2;
    expect(g.act('ad:patents')).toBe(true);
    expect(adGateLeft(g.s)).toBeGreaterThan(0);
    expect(placementReady(g.s, PLACEMENT.boost)).toBe(false);
  });

  it('cannot be farmed by reloading the save', () => {
    const g = finished();
    g.act('ad:patents');
    const loaded = createGame({ rng: seededRng(3), state: migrate(JSON.parse(serialize(g.s))) });
    expect(loaded.s.patB).toBe(true);
    loaded.s.adWin = []; // even with the global limit over
    expect(loaded.act('ad:patents')).toBe(false);
    const base = patentsFor({ ...loaded.s, patB: false });
    loaded.act('prestige');
    expect(loaded.s.meta.patents).toBe(base + Math.floor(base * BAL.adPatentBonus));
  });

  it('old saves load without it, and a claimed bonus outside space is rejected', () => {
    const raw = JSON.parse(serialize(finished().s)) as Record<string, unknown>;
    delete raw.patB;
    expect(migrate(raw).patB).toBe(false);
    expect(validSave({ ...createState(), patB: true }, createState())).toBe(false);
    expect(validSave({ ...createState(), ph: 2, patB: true }, createState())).toBe(true);
    expect(() => migrate({ ...raw, patB: 'yes' })).toThrow();
  });
});

describe('Patent bonus offer', () => {
  it('sits on the end screen with the bonus it gives, and says what it added once claimed', () => {
    const s = finished().s;
    const bonus = patentBonus(s);
    const c = renderHealthyApp(s, 'en');
    const btn = c.querySelector<HTMLButtonElement>('.end [data-ad="patents"]')!;
    expect(btn.textContent).toContain(`+${bonus} patents (+25%)`);
    expect(btn.disabled).toBe(false);
    const claimed = renderHealthyApp({ ...s, patB: true }, 'pl');
    expect(claimed.querySelector('[data-ad="patents"]')).toBeNull();
    expect(claimed.querySelector('.end .pat-bonus.on')?.textContent).toContain(`+${bonus} patentów`);
  });

  it('is not shown before liftoff', () => {
    const c = renderHealthyApp({ ...createState(), goal: 4, auto: 3 }, 'en');
    expect(c.querySelector('[data-ad="patents"]')).toBeNull();
    expect(c.querySelector('.pat-bonus')).toBeNull();
  });
});
