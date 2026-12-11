import { premiumFor, stockPrice } from '../systems/inventory';
import { clientDemandMul } from '../systems/clients';
import { BAL, SPEED } from '../content/balance';
import { mod } from './mods';
import { DEFAULT_MATERIAL, MATERIAL, materialDemand } from '../content/materials';
import { MARKET_EVENT } from '../content/events';
import { calendarOn } from '../content/calendar';
import { DEFAULT_MODEL, MODEL, type PrintModel } from '../content/models';
import { EXTRA_PRINTER_TYPES, typeOf, type PrinterType } from '../content/printerTypes';
import { patLvl, type GameState } from './state';

/** Pure formulas derived from state. No side effects: used by core, UI and tests. */

/** Extra hardship of a realistic line: 1 on a normal one. Space-phase output is not touched. */
const hard = (s: GameState, v: number) => ((s.slow || 1) > 1 ? v : 1);
export const autoCost = (s: GameState) => BAL.printerCost * BAL.printerCostGrowth ** s.auto * mod(s, 'printerCost') * hard(s, BAL.realisticCostMul);
export const farmCost = (s: GameState) => BAL.farmCost * BAL.farmCostGrowth ** s.farm * mod(s, 'farmCost') * hard(s, BAL.realisticCostMul);
export const panelCost = (s: GameState) => BAL.panelCost * BAL.panelCostGrowth ** s.panels;
export const mktCost = (s: GameState) => BAL.marketingCost * BAL.marketingCostGrowth ** (s.mkt - 1) * mod(s, 'marketingCost');
/** Product of a multiplier over running market effects, clamped so stacked events cannot break the economy.
 *  The rewarded customer rush counts here too, so it shares the clamp with events and the calendar. */
export function marketMul(s: GameState, key: 'demand' | 'spool', modelId = s.mdl) {
  let m = 1;
  for (const fx of s.mfx ?? []) {
    const e = MARKET_EVENT[fx.id];
    m *= e?.[key] ?? 1;
    if (key === 'demand') m *= e?.models?.[modelId] ?? 1;
  }
  if (key === 'demand') m *= calendarMul(s, modelId) * rushMul(s);
  return Math.min(BAL.marketMulRange[1], Math.max(BAL.marketMulRange[0], m));
}

/** Demand multiplier from calendar events running today (content/calendar.ts), for the selected model and colour. */
export function calendarMul(s: GameState, modelId = s.mdl) {
  let m = 1;
  for (const e of calendarOn(s.today ?? 0)) {
    m *= e.demand ?? 1;
    m *= e.models?.[modelId] ?? 1;
    if (e.colors?.includes(s.col)) m *= e.colorMul ?? 1;
  }
  return m;
}

export const material = (s: GameState) => MATERIAL[s.materialId] ?? DEFAULT_MATERIAL;
export const spoolPrice = (s: GameState, stock = material(s), grams = s.spoolG) =>
  (s.spoolG > 1000 ? s.spool * 5 * BAL.bulkPackDiscount : s.spool) * marketMul(s, 'spool') * stock.price * mod(s, 'spool') * hard(s, BAL.realisticSpoolMul)
  * (grams / s.spoolG);
/** Selected print model (falls back to the figurine for unknown ids). */
export const model = (s: GameState): PrintModel => MODEL[s.mdl] ?? DEFAULT_MODEL;
/** Filament per figurine of work: base nozzle consumption × the model's material factor. */
export const gpu = (s: GameState, m = model(s)) => s.g * m.material * mod(s, 'filament');
/** What buyers pay per printer-second relative to the figurine, with the detail of the model's printer type. */
export const modelValue = (m: PrintModel) => m.value * typeOf(m).detail;
/** Material a model is printed from: its printer type's feedstock, or the selected filament for FDM. */
export const feedstock = (s: GameState, m = model(s)) => MATERIAL[typeOf(m).material] ?? material(s);
/** Market size of a model in figurines/s at the same price per figurine (see content/models.ts). */
export const modelDemand = (m: PrintModel) => modelValue(m) ** BAL.demandElasticity * m.market * m.seconds;
/** Figurines of work added by one click. */
export const precisionSpeed = (s: GameState) => s.precision ? BAL.precisionSpeed : 1;
export const realizedPrice = (s: GameState, id = s.mdl) => stockPrice(s, id) * (1 + premiumFor(s, id));
export const clickPower = (s: GameState) => BAL.clickWork * (1 + BAL.clickStep * s.clk) * precisionSpeed(s) * mod(s, 'click') * SPEED / (s.slow || 1);
/** Print time of one piece of a model in seconds, as the player sees it (longer on a realistic line or in precision mode). */
export const printSeconds = (s: GameState, m: PrintModel) => m.seconds * (s.slow || 1) / precisionSpeed(s);
export const isRealistic = (s: GameState) => (s.slow || 1) > 1;
export const clickCost = (s: GameState) => BAL.clickCost * BAL.clickGrowth ** s.clk;
/** Price per figurine at which demand would be `sales` figurines/s (demand ∝ price^-elasticity). */
export const clearingPrice = (s: GameState, sales: number, m = model(s), price = stockPrice(s, m.id)) =>
  price * (demand(s, m, price) / Math.max(sales, 1e-6)) ** (1 / BAL.demandElasticity);

export const unitCost = (s: GameState, m = model(s)) => (spoolPrice(s, feedstock(s, m)) / s.spoolG) * gpu(s, m);
export const droneCost = (s: GameState) => BAL.droneCost * BAL.droneCostGrowth ** s.drones;
export const fabCost = (s: GameState) => BAL.fabCost * BAL.fabCostGrowth ** s.fabs;

export const garageSupply = (s: GameState) => BAL.garagePower * mod(s, 'power');
export const panelOutput = (s: GameState) => BAL.panelPower * mod(s, 'power');
export const supply = (s: GameState) => garageSupply(s) + s.panels * panelOutput(s);
export const farmDraw = (s: GameState) => s.farm * BAL.farmDraw;
/** Power the quantum computer draws while owned (shares the supply with the farms). */
export const quantumDraw = (s: GameState) => (s.qOn ? s.qLvl * BAL.quantumDraw : 0);
export const drawP = (s: GameState) => farmDraw(s) + quantumDraw(s) + typeDraw(s);
/** Power the printers of other types draw (industrial printers), shared with the farms. */
export const typeDraw = (s: GameState) => EXTRA_PRINTER_TYPES.reduce((sum, t) => sum + t.power * (s.printers?.[t.id] ?? 0), 0);
export const eff = (s: GameState) => (drawP(s) ? Math.min(1, supply(s) / drawP(s)) : 1);

export const trendOn = (s: GameState) => s.goal >= 2;
export const inTrend = (s: GameState) => trendOn(s) && s.col === s.trend;

export const demand = (s: GameState, m = model(s), price = s.price) =>
  BAL.demandBase *
  Math.pow(5 / price, BAL.demandElasticity) *
  BAL.marketingGrowth ** (s.mkt - 1) *
  researchDemand(s) *
  (s.pen > 0 ? BAL.penaltyDemand : 1) *
  (inTrend(s) ? BAL.trendBonus : 1) *
  (1 + 0.15 * patLvl(s, 'brand')) *
  marketMul(s, 'demand', m.id) *
  modelDemand(m) * materialDemand(feedstock(s, m), m.id) *
  clientDemandMul(s) *
  hard(s, BAL.realisticDemandMul) * SPEED;

/** Demand multiplier from research (node effects on s.dem times the 'demand' mods), with a soft cap: up to
 *  BAL.demandKnee it counts in full, above it only (m / knee)^BAL.demandSoftExp. Each node keeps its full step, but the
 *  stack that lands together after the first farms no longer multiplies late income without limit (#277). */
export function researchDemand(s: GameState) {
  const m = s.dem * mod(s, 'demand'), knee = BAL.demandKnee;
  return m <= knee ? m : knee * (m / knee) ** BAL.demandSoftExp;
}

export const boostMul = (s: GameState) => (s.boostT > 0 ? BAL.boostMultiplier : 1);
const patSpeed = (s: GameState) => 1 + 0.15 * patLvl(s, 'speed');
const printerBaseRate = (s: GameState) => s.spd * boostMul(s) * patSpeed(s) * precisionSpeed(s) * hard(s, BAL.realisticSpeedMul) * SPEED / (s.slow || 1) * mod(s, 'speed');
/** Current work per second of one standalone FDM printer, given filament. */
export const printerRate = (s: GameState) => printerBaseRate(s) * (1 - s.brk);
export const rateBase = (s: GameState) => (BAL.basePrinters + s.auto + s.farm * BAL.farmPrinters * eff(s)) * printerBaseRate(s);
export const rate1 = (s: GameState) => rateBase(s) * (1 - s.brk);
/** Work per second of one printer of a type other than FDM: same research, boost and breakdown modifiers as FDM.
 *  Types that draw power slow down with the farms when supply runs short. */
export const typeSpeed = (s: GameState, type: PrinterType) =>
  type.speed * (type.power > 0 ? eff(s) : 1) * printerRate(s);
/** Price of the next printer of a type other than FDM. */
export const typeCost = (s: GameState, type: PrinterType) =>
  type.cost * type.costGrowth ** (s.printers?.[type.id] ?? 0) * mod(s, 'printerCost') * hard(s, BAL.realisticCostMul);

const repBase = (s: GameState) => BAL.repThreshold * 0.9 ** patLvl(s, 'fame') * mod(s, 'rep');
export const repNext = (s: GameState) => repBase(s) * (s.rep + 1) ** 2;
export const repPrev = (s: GameState) => (s.rep ? repBase(s) * s.rep ** 2 : 0);
export const freePts = (s: GameState) => s.rep - (s.proc + s.mem - 2);
export const opsCap = (s: GameState) => s.mem * BAL.opsPerMemory * mod(s, 'opsCap');
/** Compute per second of one processor, with patents and research. */
export const processorOps = (s: GameState) => BAL.opsPerProcessor * (1 + 0.25 * patLvl(s, 'compute')) * mod(s, 'ops') * SPEED;
/** Compute per second without the compute surge (systems/computeSurge.ts). Each server rack (systems/serverRacks.ts)
 *  counts as BAL.rackProcessors of a processor. */
export const opsBaseRate = (s: GameState) => (s.proc + s.racks * BAL.rackProcessors) * processorOps(s);
export const surgeMul = (s: GameState) => (s.surgeT > 0 ? BAL.adSurgeMultiplier : 1);
/** Compute per second right now, with a running compute surge. */
export const opsRate = (s: GameState) => opsBaseRate(s) * surgeMul(s);

/** Seconds left of the rewarded customer rush (systems/rewarded/rush.ts): the first BAL.adRushSeconds of its
 *  cooldown, so it needs no state of its own. Only in the garage phase, where customers buy. */
export const rushLeft = (s: GameState) => s.ph === 1 && !s.end
  ? Math.max(0, (s.adCd?.rush ?? 0) - (BAL.adRushCooldown - BAL.adRushSeconds)) : 0;
export const rushMul = (s: GameState) => (rushLeft(s) > 0 ? BAL.adRushDemand : 1);
export const droneBurstLeft = (s: GameState) => s.ph === 2 && !s.end
  ? Math.max(0, (s.adCd.droneBurst ?? 0) - (BAL.adDroneCooldown - BAL.adDroneSeconds)) : 0;
export const droneRate = (s: GameState) => BAL.droneMining * s.dMul * boostMul(s) * patSpeed(s) * mod(s, 'mining') * SPEED;
export const factoryRate = (s: GameState) => BAL.fabThroughput * s.fMul * boostMul(s) * patSpeed(s) * mod(s, 'fab') * SPEED;
export const mining = (s: GameState, drones = s.drones + (droneBurstLeft(s) > 0 ? BAL.adDroneCount : 0)) => drones * droneRate(s);
export const fabCap = (s: GameState) => s.fabs * factoryRate(s);

/** Current Space output. Stored matter can sustain full fabrication capacity until the buffer empties. */
export function spaceOutput(s: GameState) {
  const miningCapacity = mining(s), fabricationCapacity = fabCap(s);
  const feed = s.ft > 0 ? Infinity : s.mat > 0 ? miningCapacity : 0;
  const empty = s.end || (s.mat <= 0 && s.ft <= 0);
  const limit: 'matter' | 'mining' | 'fabrication' | 'balanced' = empty ? 'matter'
    : feed < fabricationCapacity ? 'mining' : feed > fabricationCapacity ? 'fabrication' : 'balanced';
  const rate = empty ? 0 : Math.min(feed, fabricationCapacity) * BAL.figurinesPerTon;
  return { miningCapacity, fabricationCapacity, rate, limit };
}
export const spaceRate = (s: GameState) => spaceOutput(s).rate;
