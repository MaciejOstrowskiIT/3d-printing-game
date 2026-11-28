import { NODE, TREE } from '../src/content/tree';
import { seededRng } from '../src/core/ctx';
import { autoCost, clickCost, drawP, droneCost, fabCap, fabCost, farmCost, freePts, gpu, mining, mktCost, opsCap, panelCost, rate1, spoolPrice, supply } from '../src/core/formulas';
import { createGame, type Game } from '../src/core/game';
import { applyStartBonuses } from '../src/core/prestige';
import type { GameState, Meta } from '../src/core/state';
import { has } from '../src/core/state';
import { BAL } from '../src/content/balance';
import { quantumUpgradeCost } from '../src/systems/quantum';
import { nodeStatus, reserveWyd } from '../src/systems/research';
import { MODEL, MODELS, type PrintModel } from '../src/content/models';
import { MATERIAL } from '../src/content/materials';
import { EXTRA_PRINTER_TYPES, FDM, type PrinterType } from '../src/content/printerTypes';
import { eff, typeCost, typeSpeed, unitCost } from '../src/core/formulas';
import { fleetFilamentPerSecond, poolSize, printing } from '../src/systems/fleet';
import { materialStock } from '../src/systems/materials';
import { typeMissing, typeModels, typeVisible } from '../src/systems/printerTypes';
import { bestModel, designCost, designVisible } from '../src/systems/models';
import { autoPrice, savingForLiftoff } from '../src/systems/automation';
import { stockPrice } from '../src/systems/inventory';
import { placementReady, PLACEMENTS } from '../src/systems/rewarded';
import { rackCost, racksUnlocked } from '../src/systems/serverRacks';

export { bestModel } from '../src/systems/models';

/** `quantum`: switch on and upgrade the quantum computer. `ads`: watch every rewarded ad as soon as it is allowed (every
 *  registered placement in systems/rewarded/, in registry order, within the global limit), as if each ad completed. */
export interface BotOptions { quantum?: boolean; ads?: boolean }

export interface BotResult { ended: boolean; minutes: number; goalMinutes: number[]; ordersDone: number; ordersFailed: number }

/** Apply the bot's decisions for one simulated second. */
export function botDecision(game: Pick<Game, 's' | 'act'>, t: number, opts: BotOptions = {}) {
  const s = game.s;
  // Opt-in: switch on and upgrade the quantum computer once compute is plentiful (the default bot ignores it, so the balance baseline stays as is).
  if (opts.quantum && !savingForLiftoff(s)) {
    if (!s.qOn) { if (s.ops >= BAL.quantumCost) game.act('qbuy'); }
    else if (s.ops >= quantumUpgradeCost(s) * 2) game.act('qup');
  }
  if (s.msg) game.act('msgok'); // reads story messages in any phase
  if (opts.ads) for (const p of PLACEMENTS) if (placementReady(game.s, p)) game.act(`ad:${p.id}`);
  if (s.ph === 1) {
    if (s.auto < 15) for (let i = 0; i < 4; i++) game.act('print');
    if (s.fil < gpu(s) * Math.max(10, rate1(s) * 15) && s.zl >= spoolPrice(s)) game.act('spool');
    // A player sets prices by hand less often than the automation does: same idea, every 3 s.
    if (!has(s, 'autocena') && Math.round(t) % 3 === 0) autoPrice(s);
    const reserve = spoolPrice(s) * 2;
    if (s.farmOn && supply(s) < drawP(s) + 20 && panelCost(s) < s.zl - reserve) game.act('panel');
    else if (!(has(s, 'slicer') && s.farm >= 5) && s.farmOn && farmCost(s) < (s.zl - reserve) * 0.7 && supply(s) >= drawP(s) + 20) game.act('farm');
    // A single FDM printer waits while another printer type returns more for the money.
    else if (autoCost(s) < (s.zl - reserve) * 0.5 && !betterType(s)) game.act('auto');
    if (!(has(s, 'slicer') && s.farm >= 5) && mktCost(s) < (s.zl - reserve) * 0.3) game.act('mkt');
    // Server racks: spare money into compute, like campaigns, until liftoff is within reach.
    if (racksUnlocked(s) && !savingForLiftoff(s) && rackCost(s) < (s.zl - reserve) * 0.3) game.act('rack');
    if (s.ord && !s.ord.acc) game.act('oacc');
    // Market offers: take them when they cost under a third of what the bot has.
    if (s.mev && s.mev.cost < s.zl / 3) game.act('mevyes');
    // Click tools while clicking still matters; designs when cheap; every 10 s print the most profitable model.
    if (s.auto < 15 && clickCost(s) < (s.zl - reserve) * 0.25) game.act('tool');
    for (const m of MODELS) if (!s.mdls.includes(m.id) && designVisible(s, m) && designCost(s, m) < (s.zl - reserve) * 0.3) game.act(`stl:${m.id}`);
    if (Math.round(t) % 10 === 0) { const best = bestModel(s); if (best !== s.mdl) game.act(`mdl:${best}`); }
    botPrinterTypes(game, t, reserve);
    if (s.brk > 0) game.act('fix');
    if (s.col !== s.trend && s.goal >= 2) game.act(`col:${s.trend}`);
  } else {
    const free = s.inv - reserveWyd(s);
    if (mining(s) <= fabCap(s) * 1.2) { if (free >= droneCost(s)) game.act('drone'); }
    else if (free >= fabCost(s)) game.act('fab');
  }
  const f = freePts(s);
  if (f > 0) {
    // Like a player with a plan: memory only as far as the next node it works toward needs (the cheapest open one,
    // or one on the way to the current goal), counting the memory research; the rest into processors.
    const open = TREE.filter(n => ['avail', 'ready'].includes(nodeStatus(s, n)));
    const path = goalPath(s);
    const want = [Math.min(...open.map(n => n.ops)), ...open.filter(n => path.has(n.id)).map(n => n.ops)].filter(Number.isFinite);
    const need = want.length ? Math.max(...want) : 0;
    const perMem = opsCap(s) / Math.max(1, s.mem);
    if (need > opsCap(s)) { const m = Math.min(f, Math.ceil((need - opsCap(s)) / perMem)); s.mem += m; s.proc += f - m; }
    else s.proc += f;
  }
  // Like a sensible player: once liftoff is within reach, research only the liftoff node.
  const r = TREE.filter(n => nodeStatus(s, n) === 'ready' && (!savingForLiftoff(s) || n.liftoff)).sort((a, b) => a.ops - b.ops)[0];
  if (r) game.act(`t:${r.id}`);
}

/** Nodes the goal hints point at (content/goals.ts), by goal index. */
const GOAL_NODES: Record<number, string> = { 7: 'autobuy', 9: 'autocena', 10: 'farma', 12: 'zarzad', 13: 'replik' };

/** The current goal's node and every prerequisite not researched yet: what a player reading the goal works toward. */
function goalPath(s: GameState) {
  const out = new Set<string>();
  const visit = (id: string) => {
    if (out.has(id) || has(s, id) || !NODE[id]) return;
    out.add(id);
    for (const r of NODE[id].req ?? []) visit(r);
  };
  if (GOAL_NODES[s.goal]) visit(GOAL_NODES[s.goal]);
  return out;
}

/** Profit per second of one printer of a type at today's prices and allocation (FDM counts farm printers too).
 *  A type with no printers yet is valued as one printer on its first design. */
export function profitPerPrinter(s: GameState, type: PrinterType) {
  const fdm = type === FDM;
  const n = fdm ? BAL.basePrinters + s.auto + s.farm * BAL.farmPrinters * eff(s) : poolSize(s, type);
  const unit = (m: PrintModel) => stockPrice(s, m.id) / m.seconds - unitCost(s, m);
  if (n <= 0) { const first = MODEL[typeModels(s, type)[0]]; return first ? typeSpeed(s, type) * unit(first) : 0; }
  return printing(s, rate1(s), type).reduce((sum, { m, rate }) => sum + rate * unit(m), 0) / n;
}

/** Price of the next printer of a type; for FDM the cheaper of a single printer and a farm's share per printer. */
export const printerPrice = (s: GameState, type: PrinterType) =>
  type !== FDM ? typeCost(s, type) : Math.min(autoCost(s), s.farmOn ? farmCost(s) / BAL.farmPrinters : Infinity);

/** Profit per second per unit of money for the next printer of a type: what the bot compares across types. */
export const printerReturn = (s: GameState, type: PrinterType) => profitPerPrinter(s, type) / printerPrice(s, type);

/** A printer type other than FDM that can be bought now and returns more per unit of money than the next FDM printer. */
const betterType = (s: GameState) => EXTRA_PRINTER_TYPES.some(type =>
  typeVisible(s, type) && !typeMissing(s, type) && printerReturn(s, type) > printerReturn(s, FDM));

/** Other printer types (resin, industrial): hire the technician when cheap, buy a printer when it returns at least as
 *  much per unit of money as the next FDM printer (panels follow the power draw above), keep their feedstock stocked,
 *  split them evenly between their models. */
function botPrinterTypes(game: Pick<Game, 's' | 'act'>, t: number, reserve: number) {
  const s = game.s;
  for (const type of EXTRA_PRINTER_TYPES) {
    const designs = typeModels(s, type);
    if (!designs.length || !typeVisible(s, type)) continue;
    if (type.technician > 0 && !s.techs.includes(type.id) && type.technician < (s.zl - reserve) * 0.3) game.act(`tech:${type.id}`);
    if (typeCost(s, type) < (s.zl - reserve) * 0.5 && printerReturn(s, type) >= printerReturn(s, FDM)) game.act(`printer:${type.id}`);
    const pool = s.printers[type.id] ?? 0;
    if (!pool) continue;
    const feed = MATERIAL[type.material];
    if (materialStock(s, feed.id) < fleetFilamentPerSecond(s, type) * 30 && s.zl >= spoolPrice(s, feed) + reserve) game.act(`spool:${feed.id}`);
    if (Math.round(t) % 10 !== 0) continue;
    const want = designs.map((_, i) => Math.floor(pool / designs.length) + (i < pool % designs.length ? 1 : 0));
    for (const pass of [0, 1]) designs.forEach((id, i) => {
      const cur = s.fleet[id] ?? 0;
      if (pass === 0 ? want[i] < cur : want[i] > cur) game.act(`fleet:${id}:${want[i]}`);
    });
  }
}

/** Bot that plays like a skilled player: clicks early, watches filament and price, buys sensibly, takes orders. */
export function playthrough(seed = 1, maxHours = 6, dt = 0.25, meta?: Partial<Meta>, observe?: (s: GameState, t: number) => void, init?: Partial<GameState>, opts?: BotOptions): BotResult {
  const game = createGame({ rng: seededRng(seed) });
  if (init) Object.assign(game.s, init);
  if (meta) { Object.assign(game.s.meta, meta); applyStartBonuses(game.s); }
  const goalMinutes: number[] = [];
  let t = 0;
  while (t < maxHours * 3600 && !game.s.end) {
    if (Math.abs(t - Math.round(t)) < 1e-6) botDecision(game, t, opts);
    const before = game.s.goal;
    game.tick(dt);
    t = Math.round((t + dt) * 100) / 100;
    for (let k = before; k < game.s.goal; k++) goalMinutes[k] = t / 60;
    observe?.(game.s, t);
  }
  return { ended: game.s.end, minutes: t / 60, goalMinutes, ordersDone: game.s.ordDone, ordersFailed: game.s.ordFail };
}
