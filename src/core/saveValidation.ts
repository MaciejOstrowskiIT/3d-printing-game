import { BAL } from '../content/balance';
import { CLIENTS } from '../content/clients';
import { COLORS } from '../content/colors';
import { GOALS } from '../content/goals';
import { KEPT_AUTOMATION, PATENT } from '../content/patents';
import { NODE, type TreeNode } from '../content/tree';
import { validMarketState } from '../systems/marketEvents';
import { validMaterialState } from '../systems/materials';
import { validFleet } from '../systems/fleet';
import { validPrinterTypes } from '../systems/printerTypes';
import { validInventory, validModelPrice } from '../systems/inventory';
import { validModelState } from '../systems/models';
import { validOfflineBonus } from '../systems/offlineBonus';
import { validRewarded } from '../systems/rewarded';
import { validDailyState } from '../systems/dailyOrder';
import { validStoryState } from '../systems/story';
import { validHints } from '../systems/hints';
import { validWorkshopStats } from '../systems/workshopStats';
import { validRunStats } from '../systems/runStats';
import { validSurge } from '../systems/computeSurge';
import { validPatentBonus } from '../systems/patentBonus';
import { validPolish } from '../systems/qualityPolish';
import { validRacks } from '../systems/serverRacks';
import { validSlices } from './slices';
import { validSurveys } from '../systems/beltSurvey';
import { TUTORIAL_PACE } from '../systems/tutorial';
import type { GameState } from './state';
import { validWorkshopName } from './workshopName';

const record = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const integer = (v: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;

function validPatents(meta: GameState['meta']) {
  if (!record(meta) || !record(meta.pat) || !integer(meta.patents) ||
      !integer(meta.earned) || !integer(meta.runs)) return false;

  let spent = 0;
  for (const [id, level] of Object.entries(meta.pat)) {
    if (!Object.hasOwn(PATENT, id) || !integer(level, 0, PATENT[id].max)) return false;
    for (let i = 0; i < level; i++) spent += PATENT[id].cost(i);
  }
  return meta.patents + spent === meta.earned;
}

/** A bought node must have its prerequisites. Joins added after a save was made (`reqNew`) are not required of old saves. */
function savedPrereqMissing(done: string[], n: TreeNode) {
  return (n.req ?? []).some(r => !n.reqNew?.includes(r) && !done.includes(r)) || !!(n.reqAny?.length && !n.reqAny.some(r => done.includes(r)));
}

/** Quantum computer: bought flag and level agree, level within range, points finite. */
function validQuantum(s: GameState) {
  return typeof s.qOn === 'boolean' && integer(s.qLvl, 0, BAL.quantumMaxLevel) && (s.qOn ? s.qLvl >= 1 : s.qLvl === 0) &&
    Number.isFinite(s.qp) && s.qp >= 0 && (s.qOn || s.qp === 0);
}

function validSpool(s: GameState) {
  return s.spool >= BAL.spoolMin && s.spool <= BAL.spoolMax &&
    (s.spoolG === 1000 || s.spoolG === 5000) && s.spoolT >= 0 && s.spoolT <= BAL.spoolEvery[1] &&
    s.spoolD >= BAL.spoolMin / BAL.spoolMax - 1 && s.spoolD <= BAL.spoolMax / BAL.spoolMin - 1;
}

function validBreakdown(s: GameState) {
  // The timers can retain a tick's overshoot. The tutorial starts with a long timer that technicians can extend.
  const maxTick = 2 * TUTORIAL_PACE;
  const maxTimer = s.techs.reduce(limit => limit / BAL.technicianBreakdown, 1e6);
  return s.brk >= 0 && s.brk <= 1 && integer(s.brkC, 0, 6) && integer(s.fails) &&
    s.brkT >= -maxTick && s.brkT <= maxTimer &&
    s.fixT >= -maxTick && s.fixT <= BAL.cameraFix;
}

function validSpaceResources(s: GameState) {
  // Older saves started with 40 million tonnes. Allow rounding error from transferring matter over many ticks.
  return s.mat0 > 0 && s.mat0 <= Math.max(4e7, BAL.beltMatter) && s.mat >= 0 && s.mat <= s.mat0 &&
    s.ft >= 0 && s.mat + s.ft <= s.mat0 * (1 + 1e-9);
}

/** Check persisted data before any simulation, achievement lookup or offline reward. */
export function validSave(s: GameState, defaults: GameState) {
  for (const key of Object.keys(defaults) as (keyof GameState)[]) {
    const value = s[key];
    if (typeof defaults[key] === 'number' &&
        (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)) return false;
    if (typeof defaults[key] === 'boolean' && typeof value !== 'boolean') return false;
  }
  if (!integer(s.goal, 0, GOALS.length) || !integer(s.ph, 1, 2) || !integer(s.br, 0, 3) ||
      !integer(s.col, 0, COLORS.length - 1) || !integer(s.trend, 0, COLORS.length - 1) ||
      !['w', 'r', 'a'].includes(s.tab) || s.total < 0 || s.manualWork < 0 || s.g <= 0) return false;
  if (!validSpool(s) || s.sacc < 0 || s.sacc >= 1 || s.acc < 0 || s.acc >= 1 || !validSpaceResources(s)) return false;
  if (![s.auto, s.farm, s.mkt, s.rep, s.drones, s.fabs, s.panels, s.sold].every(v => integer(v)) ||
      !integer(s.proc, 1) || !integer(s.mem, 1) || s.proc + s.mem - 2 > s.rep) return false;
  if (!Array.isArray(s.done) || !s.done.every(id => typeof id === 'string' && Object.hasOwn(NODE, id)) ||
      new Set(s.done).size !== s.done.length || !Array.isArray(s.ach) || !s.ach.every(id => typeof id === 'string')) return false;
  if (!record(s.amOn) || !Object.values(s.amOn).every(v => typeof v === 'boolean') ||
      !Array.isArray(s.log) || !s.log.every(e => record(e) && typeof e.k === 'string' && Array.isArray(e.a) &&
        e.a.every((v: unknown) => typeof v === 'string' || Number.isFinite(v)))) return false;
  if (s.ord !== null && !(record(s.ord) && typeof s.ord.acc === 'boolean' &&
      [s.ord.n, s.ord.got, s.ord.time, s.ord.left, s.ord.offer, s.ord.pay].every(v => Number.isFinite(v) && v >= 0) &&
      integer(s.ord.c, 0, CLIENTS.length - 1) && s.ord.got <= s.ord.n)) return false;
  if (!validPatents(s.meta)) return false;
  if (s.priorPlay < 0) return false;
  if (!integer(s.priorCompletions)) return false;
  if (!validHints(s.hints)) return false;
  const kept = KEPT_AUTOMATION[s.meta.pat.keep ?? 0];
  if (s.done.some(id => !kept.includes(id) && savedPrereqMissing(s.done, NODE[id]))) return false;
  if (!validMarketState(s) || !validModelState(s) || !validModelPrice(s.price, s.mdl) || !validInventory(s) || !validPrinterTypes(s) || !validFleet(s) || !validMaterialState(s) || !validOfflineBonus(s) || ![1, BAL.realisticSlow].includes(s.slow) || !validDailyState(s) || !validStoryState(s) || s.play < 0) return false;
  if (!validBreakdown(s)) return false;
  if (!validWorkshopStats(s) || !validQuantum(s) || !validRewarded(s) || !validRunStats(s)) return false;
  if (!validSurge(s)) return false;
  if (!validPatentBonus(s)) return false;
  if (!validPolish(s) || !validSlices(s)) return false;
  if (!validRacks(s)) return false;
  if (!validSurveys(s) || !validWorkshopName(s.workshopName)) return false;
  if (s.stockPremium < 0 || s.stockPremium > BAL.precisionPremium + 1e-9) return false;
  return s.boostT >= 0 && s.boostT <= BAL.boostSeconds &&
    s.boostCd >= s.boostT && s.boostCd <= BAL.boostCooldown;
}
