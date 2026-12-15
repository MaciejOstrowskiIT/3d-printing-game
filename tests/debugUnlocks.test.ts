import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from '../src/content/achievements';
import { MATERIALS } from '../src/content/materials';
import { EXTRA_PRINTER_TYPES } from '../src/content/printerTypes';
import { NODE, QUANTUM_BRANCH, TREE } from '../src/content/tree';
import { createGame } from '../src/core/game';
import { canPrestige, prestige } from '../src/core/prestige';
import { migrate, serialize } from '../src/core/save';
import { createState, has, type GameState } from '../src/core/state';
import {
  addPrinters, clearAchievements, goToSpace, grantAchievement, hireTech, lockNode, ownDesign, prepareEnding,
  removeDesign, setMaterialStock, switchMaterial, unlockNode,
} from '../src/ui/debug/unlocks';
import afterPrestige from './fixtures/saves/after-prestige.json';
import midSpace from './fixtures/saves/mid-space.json';

const loadsBack = (s: GameState) => expect(() => migrate(JSON.parse(serialize(s)))).not.toThrow();
const multipliers = (s: GameState) => JSON.stringify({ spd: s.spd, dem: s.dem, sv: (s as unknown as Record<string, unknown>).svBoost });

describe('debug unlocks: research', () => {
  it('unlocks a single node with its effect, as when bought', () => {
    const s = createState();
    const node = TREE.find(n => n.fx && !n.liftoff && !n.req?.length)!;
    const bought = createState();
    bought.done.push(node.id);
    node.fx!(bought);
    expect(unlockNode(s, node.id)).toBeNull();
    expect(has(s, node.id)).toBe(true);
    expect(serialize(s, 0)).toBe(serialize(bought, 0));
    expect(unlockNode(s, node.id)).toMatch(/already/);
    loadsBack(s);
  });

  it('unlocks a quantum-branch node', () => {
    const s = createState();
    const quantum = TREE.find(n => n.col === QUANTUM_BRANCH)!;
    expect(unlockNode(s, quantum.id)).toBeNull();
    expect(has(s, quantum.id)).toBe(true);
    loadsBack(s);
  });

  it('lock removes the node from done and lock then unlock returns to the same multipliers', () => {
    const s = createState();
    const node = TREE.find(n => n.fx && !n.liftoff && !n.req?.length)!;
    const before = multipliers(s);
    unlockNode(s, node.id);
    const unlocked = multipliers(s);
    expect(lockNode(s, node.id)).toBeNull();
    expect(s.done).not.toContain(node.id);
    expect(multipliers(s)).toBe(before);
    loadsBack(s);
    unlockNode(s, node.id);
    expect(multipliers(s)).toBe(unlocked);
    expect(lockNode(s, 'nope')).toMatch(/Unknown/);
  });

  it('researches missing prerequisites first and locks dependents with their prerequisite', () => {
    const s = createState();
    const deep = TREE.find(n => (n.req?.length ?? 0) > 0 && !n.liftoff && n.req!.some(r => NODE[r].req?.length))!;
    expect(unlockNode(s, deep.id)).toBeNull();
    expect(s.done).toEqual(expect.arrayContaining(deep.req!.filter(r => !deep.reqNew?.includes(r))));
    loadsBack(s);
    const root = deep.req!.find(r => !deep.reqNew?.includes(r))!;
    expect(lockNode(s, root)).toBeNull();
    expect(s.done).not.toContain(root);
    expect(s.done).not.toContain(deep.id);
    loadsBack(s);
  });
});

describe('debug unlocks: designs, printers, materials, achievements', () => {
  it('owns, refuses and removes a design', () => {
    const s = createState();
    expect(ownDesign(s, 'bust')).toBeNull();
    expect(s.mdls).toContain('bust');
    loadsBack(s);
    expect(removeDesign(s, 'fig')).toMatch(/starting design/);
    expect(removeDesign(s, 'bust')).toBeNull();
    expect(s.mdls).not.toContain('bust');
    loadsBack(s);
  });

  it('selects an owned design through the real action', () => {
    const g = createGame();
    ownDesign(g.s, 'keychain');
    expect(g.act('mdl:keychain')).toBe(true);
    expect(g.s.mdl).toBe('keychain');
    expect(removeDesign(g.s, 'keychain')).toMatch(/Select another/);
  });

  it('adds printers of a type to a design of that type and hires its technician', () => {
    const s = createState();
    const type = EXTRA_PRINTER_TYPES.find(t => t.technician > 0)!;
    expect(addPrinters(s, type.id, 3)).toBeNull();
    expect(s.printers[type.id]).toBe(3);
    const design = s.mdls.find(id => (s.fleet[id] ?? 0) === 3);
    expect(design).toBeDefined();
    expect(addPrinters(s, type.id, 0)).toMatch(/whole number/);
    expect(hireTech(s, type.id)).toBeNull();
    expect(s.techs).toContain(type.id);
    expect(hireTech(s, type.id)).toMatch(/Already/);
    loadsBack(s);
    expect(() => createGame({ state: migrate(JSON.parse(serialize(s))) }).tick(1)).not.toThrow();
  });

  it('sets stock per material and switches the active one, keeping each stock', () => {
    const s = createState();
    const other = MATERIALS.find(m => m.id !== s.materialId)!;
    const first = s.materialId;
    expect(switchMaterial(s, other.id)).toMatch(/unlocks at/);
    s.total = other.unlockAt;
    expect(setMaterialStock(s, first, 500)).toBeNull();
    expect(setMaterialStock(s, other.id, 1200)).toBeNull();
    expect(s.fil).toBe(500);
    expect(switchMaterial(s, other.id)).toBeNull();
    expect(s.materialId).toBe(other.id);
    expect(s.fil).toBe(1200);
    expect(s.materialStock[first]).toBe(500);
    expect(setMaterialStock(s, other.id, -1)).toMatch(/0 or more/);
    loadsBack(s);
  });

  it('grants one achievement and clears all', () => {
    const s = createState();
    const id = ACHIEVEMENTS[0].id;
    expect(grantAchievement(s, id)).toBeNull();
    expect(s.ach).toEqual([id]);
    loadsBack(s);
    expect(clearAchievements(s)).toBeNull();
    expect(s.ach).toEqual([]);
    loadsBack(s);
  });
});

describe('debug unlocks: phase', () => {
  it('goes to space through the liftoff node, then to the ending on the next tick', () => {
    const g = createGame();
    expect(goToSpace(g.s)).toBeNull();
    expect(g.s.ph).toBe(2);
    expect(has(g.s, NODE.replik.id)).toBe(true);
    expect(goToSpace(g.s)).toMatch(/Already/);
    expect(prepareEnding(g.s)).toBeNull();
    g.tick(0.25);
    expect(g.s.end).toBe(true);
    loadsBack(g.s);
  });

  it('prestige from the menu (the real action) gives the same state as calling prestige directly', () => {
    for (const fixture of [midSpace, afterPrestige]) {
      const state = () => migrate(structuredClone(fixture)) as GameState;
      if (!canPrestige(state())) continue;
      const g = createGame({ state: state(), rng: () => 0.5 });
      expect(g.act('prestige')).toBe(true);
      const direct = prestige(state(), { rng: () => 0.5, offline: false, emit() {} })!;
      expect(serialize(g.s, 0)).toBe(serialize(direct, 0));
      loadsBack(g.s);
      return;
    }
    throw new Error('No fixture can prestige');
  });
});
