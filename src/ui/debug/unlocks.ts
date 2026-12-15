import { ACH } from '../../content/achievements';
import { MATERIAL } from '../../content/materials';
import { DEFAULT_MODEL, MODEL } from '../../content/models';
import { EXTRA_PRINTER_TYPE, typeOf } from '../../content/printerTypes';
import { BAL } from '../../content/balance';
import { NODE, type TreeNode } from '../../content/tree';
import { migrate, serialize } from '../../core/save';
import { has, type GameState } from '../../core/state';
import { materialStock } from '../../systems/materials';
import { typeModels } from '../../systems/printerTypes';

/** Debug menu v2 (#562): single unlocks. Each mirrors the game's own effect lines without the price or the
 *  visibility gates, so one thing can be tested in isolation. Results are refusals (a reason) or null. */
export type UnlockResult = string | null;

/** Rebuild research multipliers from `done`, the way loading a save does, so a locked node stops counting. */
function rebuildResearch(s: GameState) {
  Object.assign(s, migrate(JSON.parse(serialize(s, s.ts))));
}

/** Prerequisites a save must hold for this node (the same rule as save validation; reqNew ones are optional). */
const missingPrereqs = (done: string[], node: TreeNode) => [
  ...(node.req ?? []).filter(r => !node.reqNew?.includes(r) && !done.includes(r)),
  ...(node.reqAny?.length && !node.reqAny.some(r => done.includes(r)) ? [node.reqAny[0]] : []),
];

function research(s: GameState, node: TreeNode) {
  for (const req of missingPrereqs(s.done, node)) if (!has(s, req)) research(s, NODE[req]);
  s.done.push(node.id);
  node.fx?.(s);
}

/** Unlock one research node and run its effect, as when bought (one-time rewards included). Missing
 *  prerequisites are researched first, so the state still loads. */
export function unlockNode(s: GameState, id: string): UnlockResult {
  const node = NODE[id];
  if (!node) return `Unknown research node: ${id}`;
  if (has(s, id)) return `${id} is already researched`;
  research(s, node);
  return null;
}

/** Lock one research node, and the researched nodes that need it, then rebuild the multipliers.
 *  One-time effects (cash, phase) stay. */
export function lockNode(s: GameState, id: string): UnlockResult {
  if (!NODE[id]) return `Unknown research node: ${id}`;
  if (!has(s, id)) return `${id} is not researched`;
  let done = s.done.filter(d => d !== id);
  for (let changed = true; changed;) {
    const next = done.filter(d => !missingPrereqs(done, NODE[d]).length);
    changed = next.length !== done.length;
    done = next;
  }
  s.done = done;
  rebuildResearch(s);
  return null;
}

export function ownDesign(s: GameState, id: string): UnlockResult {
  if (!Object.hasOwn(MODEL, id)) return `Unknown design: ${id}`;
  if (s.mdls.includes(id)) return `${id} is already owned`;
  s.mdls = [...s.mdls, id];
  return null;
}

export function removeDesignReason(s: GameState, id: string): UnlockResult {
  if (!s.mdls.includes(id)) return `${id} is not owned`;
  if (id === DEFAULT_MODEL.id) return 'The starting design cannot be removed';
  if (id === s.mdl) return 'Select another design first';
  if ((s.fleet[id] ?? 0) > 0) return `${id} still has printers assigned`;
  return null;
}

/** Remove a design that no printer uses and that is not the selected one. */
export function removeDesign(s: GameState, id: string): UnlockResult {
  const reason = removeDesignReason(s, id);
  if (reason) return reason;
  s.mdls = s.mdls.filter(m => m !== id);
  delete s.fleet[id];
  return null;
}

/** Add printers of a non-FDM type. They join the type's first owned design, which is granted if none is owned. */
export function addPrinters(s: GameState, typeId: string, count: number): UnlockResult {
  const type = EXTRA_PRINTER_TYPE[typeId];
  if (!type) return `Unknown printer type: ${typeId}`;
  if (!Number.isSafeInteger(count) || count < 1) return 'Enter a whole number of printers, 1 or more';
  if (!typeModels(s, type).length) {
    const design = Object.values(MODEL).find(m => typeOf(m) === type);
    if (!design) return `No design prints on ${typeId}`;
    s.mdls = [...s.mdls, design.id];
  }
  const target = typeModels(s, type)[0];
  s.printers[typeId] = (s.printers[typeId] ?? 0) + count;
  s.fleet[target] = (s.fleet[target] ?? 0) + count;
  return null;
}

export function hireTechReason(s: GameState, typeId: string): UnlockResult {
  const type = EXTRA_PRINTER_TYPE[typeId];
  if (!type || type.technician <= 0) return `${typeId} has no technician`;
  return s.techs.includes(typeId) ? 'Already hired' : null;
}

/** Hire a type's technician, as hireTechnician does without the price. */
export function hireTech(s: GameState, typeId: string): UnlockResult {
  const reason = hireTechReason(s, typeId);
  if (reason) return reason;
  s.techs.push(typeId);
  if (s.brk === 0) s.brkT /= BAL.technicianBreakdown;
  return null;
}

export function materialUnlockReason(s: GameState, id: string): UnlockResult {
  if (!Object.hasOwn(MATERIAL, id)) return `Unknown material: ${id}`;
  if (s.total < MATERIAL[id].unlockAt) return `${id} unlocks at ${MATERIAL[id].unlockAt} figurines made`;
  return null;
}

export function setMaterialStock(s: GameState, id: string, grams: number): UnlockResult {
  if (!Object.hasOwn(MATERIAL, id)) return `Unknown material: ${id}`;
  if (!Number.isFinite(grams) || grams < 0) return 'Enter 0 or more grams';
  const reason = materialUnlockReason(s, id);
  if (reason) return reason;
  if (id === s.materialId) s.fil = grams;
  else s.materialStock[id] = grams;
  return null;
}

/** Switch the active material, as selectMaterial does without the unlock threshold. */
export function switchMaterial(s: GameState, id: string): UnlockResult {
  if (!Object.hasOwn(MATERIAL, id)) return `Unknown material: ${id}`;
  if (s.materialId === id) return `${id} is already active`;
  const reason = materialUnlockReason(s, id);
  if (reason) return reason;
  const next = materialStock(s, id);
  s.materialStock[s.materialId] = s.fil;
  delete s.materialStock[id];
  s.materialId = id;
  s.fil = next;
  s.warn = false;
  return null;
}

export function grantAchievement(s: GameState, id: string): UnlockResult {
  if (!ACH[id]) return `Unknown achievement: ${id}`;
  if (s.ach.includes(id)) return 'Already unlocked';
  s.ach = [...s.ach, id];
  return null;
}

export function clearAchievements(s: GameState): UnlockResult {
  s.ach = [];
  return null;
}

/** Go to space: the liftoff node's own effect. */
export function goToSpace(s: GameState): UnlockResult {
  if (s.ph === 2) return 'Already in space';
  return unlockNode(s, 'replik');
}

/** Use up the belt's matter; the space system ends the game on its next tick, as when the last ton is used. */
export function prepareEnding(s: GameState): UnlockResult {
  if (s.ph !== 2) return 'Go to space first';
  if (s.end) return 'The game has already ended';
  s.mat = 0;
  s.ft = 0;
  return null;
}
