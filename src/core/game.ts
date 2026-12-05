import { bookCash, clearCurrentIncome } from '../systems/workshopStats';
import { recoverFilament, repayLoan, takeLoan } from '../systems/loan';
import { sliceSystems } from './slices';
import { setFleet } from '../systems/fleet';
import { BAL } from '../content/balance';
import { achievementsSystem } from '../systems/achievements';
import { dismissHint, hintsSystem } from '../systems/hints';
import { automationSystem } from '../systems/automation';
import { boostSystem } from '../systems/boost';
import { grantRewarded, rewardedSystem } from '../systems/rewarded';
import { breakdownsSystem, repair } from '../systems/breakdowns';
import { energySystem } from '../systems/energy';
import { selectMaterial } from '../systems/materials';
import { marketSystem, setColor } from '../systems/market';
import { acceptMarketEvent, declineMarketEvent, marketEventsSystem } from '../systems/marketEvents';
import { acceptOrder, declineOrder, ordersSystem } from '../systems/orders';
import { setQualityAction } from '../systems/printQuality';
import { buySpool, productionSystem } from '../systems/production';
import { deliverDaily, newDay } from '../systems/dailyOrder';
import { dismissMessage, storySystem } from '../systems/story';
import { dismissClientNote } from '../systems/clients';
import { filamentSystem, idleForFilament, toggleAutoMaterial } from '../systems/filament';
import { buyQuantum, quantumSystem, upgradeQuantum } from '../systems/quantum';
import { grantOfflineBonus, offlineBonusSystem } from '../systems/offlineBonus';
import { AWAY_REVENUE_INTERVALS, buildAwaySummary, printedPieces, type AwayRevenueInterval, type AwaySummary } from '../systems/awaySummary';
import { buyClickTool, buyDesign, printManual, selectModel } from '../systems/models';
import { buyPrinter, hireTechnician, printerTypesSystem } from '../systems/printerTypes';
import { assignPoint, buyNode, computeSystem, goalsSystem, reputationSystem } from '../systems/research';
import { changePrice, editPiecePrice, salesSystem, type PriceEdit } from '../systems/sales';
import { buyDrone, buyFab, spaceSystem } from '../systems/space';
import { buyRack } from '../systems/serverRacks';
import { pickSurvey } from '../systems/beltSurvey';
import { log, sfx, type Ctx, type GameEvent } from './ctx';
import { autoCost, farmCost, mktCost, panelCost } from './formulas';
import { buyPatent, prestige } from './prestige';
import { createState, type GameState, type LogEntry } from './state';
import { mod } from './mods';
import { normalizeWorkshopName } from './workshopName';

export type System = (s: GameState, dt: number, ctx: Ctx) => void;

/** System order within one tick. A new mechanic = a new file in systems/ plus an entry here. */
export const SYSTEMS: System[] = [
  boostSystem,
  computeSystem,
  productionSystem,
  energySystem,
  salesSystem,
  marketSystem,
  marketEventsSystem,
  ordersSystem,
  breakdownsSystem,
  spaceSystem,
  automationSystem,
  reputationSystem,
  goalsSystem,
  achievementsSystem,
  offlineBonusSystem,
  storySystem,
  filamentSystem,
  quantumSystem,
  hintsSystem,
  rewardedSystem,
  printerTypesSystem,
  // Feature slices (core/slices/*.ts) run after the core systems, in file-name order.
  ...sliceSystems,
];

/** Player actions. The UI only sends these strings and never mutates game state itself. */
export type Action =
  | `rename-workshop:${string}`
  | 'calibrate' | 'dryer' | 'precision' | 'automat' | 'hint-dismiss'
  | 'print' | 'spool' | 'recover-filament' | 'auto' | 'farm' | 'panel' | 'mkt' | 'drone' | 'fab'
  | `spool:${string}`
  | 'pminus' | 'pplus' | `price:${string}:${PriceEdit}:${number}` | `loan:${number}` | 'repay' | 'oacc' | 'odec' | 'fix' | 'mevyes' | 'mevno' | 'tool'
  | 'proc1' | 'procmax' | 'mem1' | 'memmax' | 'rack' | 'boost' | 'adorder' | 'adrepair' | 'adfail' | 'prestige' | 'prestigeR' | 'offx2' | 'daily' | 'msgok' | 'cnotok' | 'qbuy' | 'qup'
  | `ad:${string}` | `t:${string}` | `col:${number}` | `material:${string}` | `price-up:${string}` | `price-down:${string}` | `fleet:${string}:${number}` | `printer:${string}` | `tech:${string}` | `mdl:${string}` | `stl:${string}` | `day:${number}` | `survey:${string}` | `am:${string}:${0 | 1}` | `pat:${string}`;

/** Older action names of rewarded placements, kept so `act('boost')` and friends keep working. */
const LEGACY_AD = { boost: 'boost', adorder: 'order', adrepair: 'repair', offx2: 'offline' } as const;

export interface Game {
  readonly s: GameState;
  tick(dt: number): void;
  act(a: Action): boolean;
  /** Simulates time spent away and logs what was produced. */
  /** Simulates time away; returns the summary line, plus how long printers stood idle without filament. */
  catchUp(seconds: number): (LogEntry & { idle?: number; summary: AwaySummary }) | undefined;
  load(s: GameState): void;
  reset(logKey?: string): void;
  on(fn: (e: GameEvent) => void): () => void;
}

export function createGame(opts: { state?: GameState; rng?: () => number } = {}): Game {
  let s = opts.state ?? createState();
  const listeners = new Set<(e: GameEvent) => void>();
  const ctx: Ctx = { rng: opts.rng ?? Math.random, offline: false, emit: e => listeners.forEach(fn => fn(e)) };
  if (!s.log.length) log(s, ctx, 'start');

  const spend = (cost: number, apply: () => void, kind: 'equipment' | 'other' = 'equipment') => {
    if (s.zl < cost) return false;
    bookCash(s, kind, cost);
    apply();
    sfx(ctx, 'buy');
    return true;
  };

  const game: Game = {
    get s() { return s; },
    tick(dt) {
      if (s.end) return;
      if (!ctx.offline) s.play += dt;
      if (s.ph === 1) s.financeTime += dt;
      for (const sys of SYSTEMS) sys(s, dt, ctx);
    },
    act(a) {
      if (a.startsWith('rename-workshop:')) {
        const name = normalizeWorkshopName(a.slice('rename-workshop:'.length));
        if (name === s.workshopName) return false;
        s.workshopName = name;
        return true;
      }
      if (a === 'hint-dismiss') return dismissHint(s);
      if (a === 'calibrate' || a === 'dryer' || a === 'precision') return setQualityAction(s, a);
      if (a === 'print') return printManual(s, ctx);
      if (a === 'spool' || a.startsWith('spool:')) {
        const [, id, kg, extra] = a.split(':');
        if (extra !== undefined || (kg !== undefined && kg !== '10' && kg !== '100')) return false;
        const ok = buySpool(s, id, kg === undefined ? s.spoolG : Number(kg) * 1000);
        if (ok) sfx(ctx, 'buy');
        return ok;
      }
      if (a === 'auto') return spend(autoCost(s), () => { s.auto++; if (s.auto === 1) log(s, ctx, 'firstPr'); });
      if (a === 'farm') return spend(farmCost(s), () => { s.farm++; log(s, ctx, 'farm', s.farm); });
      if (a === 'panel') return spend(panelCost(s), () => { s.panels++; });
      if (a === 'mkt') return spend(mktCost(s), () => { s.mkt++; log(s, ctx, 'mkt', s.mkt); }, 'other');
      if (a === 'drone') { const ok = buyDrone(s); if (ok) sfx(ctx, 'buy'); return ok; }
      if (a === 'fab') { const ok = buyFab(s); if (ok) sfx(ctx, 'buy'); return ok; }
      if (a === 'pminus') return changePrice(s, -0.1);
      if (a === 'pplus') return changePrice(s, 0.1);
      if (a.startsWith('price:')) {
        const [, id, mode, amount] = a.split(':');
        return editPiecePrice(s, id, mode, Number(amount));
      }
      if (a.startsWith('price-up:')) return changePrice(s, 0.1, a.slice('price-up:'.length));
      if (a.startsWith('price-down:')) return changePrice(s, -0.1, a.slice('price-down:'.length));
      if (a === 'oacc') { acceptOrder(s, ctx); sfx(ctx, 'buy'); return true; }
      if (a === 'odec') { declineOrder(s, ctx); return true; }
      if (a === 'tool') { const ok = buyClickTool(s); if (ok) sfx(ctx, 'buy'); return ok; }
      if (a.startsWith('material:')) return selectMaterial(s, a.slice('material:'.length));
      if (a.startsWith('stl:')) { const ok = buyDesign(s, ctx, a.slice(4)); if (ok) sfx(ctx, 'buy'); return ok; }
      if (a.startsWith('printer:')) { const ok = buyPrinter(s, ctx, a.slice('printer:'.length)); if (ok) sfx(ctx, 'buy'); return ok; }
      if (a.startsWith('tech:')) { const ok = hireTechnician(s, ctx, a.slice('tech:'.length)); if (ok) sfx(ctx, 'buy'); return ok; }
      if (a.startsWith('fleet:')) { const [, id, n] = a.split(':'); return setFleet(s, id, Number(n)); }
      if (a.startsWith('mdl:')) { const ok = selectModel(s, ctx, a.slice(4)); if (ok) sfx(ctx, 'buy'); return ok; }
      if (a === 'mevyes') { const ok = acceptMarketEvent(s, ctx); if (ok) sfx(ctx, 'buy'); return ok; }
      if (a === 'mevno') { declineMarketEvent(s, ctx); return true; }
      if (a === 'fix') { repair(s, ctx); sfx(ctx, 'buy'); return true; }
      // Rewarded placements (systems/rewarded.ts); the first four are the older action names of built-in placements.
      if (a === 'boost' || a === 'adorder' || a === 'adrepair' || a === 'offx2') return grantRewarded(s, ctx, LEGACY_AD[a]);
      if (a.startsWith('ad:')) return grantRewarded(s, ctx, a.slice(3));
      if (a === 'prestige' || a === 'prestigeR') { const next = prestige(s, ctx, a === 'prestigeR'); if (next) s = next; return !!next; }
      if (a.startsWith('pat:')) { const ok = buyPatent(s, a.slice(4)); if (ok) sfx(ctx, 'buy'); return ok; }
      if (a === 'adfail') { log(s, ctx, 'boostFail'); return true; }
      if (a === 'daily') return deliverDaily(s, ctx);
      if (a === 'msgok') return dismissMessage(s);
      if (a === 'cnotok') return dismissClientNote(s);
      if (a === 'qbuy' || a === 'qup') { const ok = a === 'qbuy' ? buyQuantum(s, ctx) : upgradeQuantum(s, ctx); if (ok) sfx(ctx, 'buy'); return ok; }
      if (a === 'automat') return toggleAutoMaterial(s);
      if (a.startsWith('loan:')) { const ok = takeLoan(s, ctx, Number(a.slice(5))); if (ok) sfx(ctx, 'buy'); return ok; }
      if (a === 'recover-filament') { const ok = recoverFilament(s); if (ok) sfx(ctx, 'buy'); return ok; }
      if (a === 'repay') { const ok = repayLoan(s, ctx); if (ok) sfx(ctx, 'buy'); return ok; }
      if (a.startsWith('day:')) return newDay(s, ctx, Number(a.slice(4)));
      if (a === 'rack') { const ok = buyRack(s, ctx); if (ok) sfx(ctx, 'buy'); return ok; }
      if (a.startsWith('survey:')) { const ok = pickSurvey(s, ctx, a.slice('survey:'.length)); if (ok) sfx(ctx, 'buy'); return ok; }
      if (a === 'proc1') { assignPoint(s, 'proc'); return true; }
      if (a === 'procmax') { assignPoint(s, 'proc', true); return true; }
      if (a === 'mem1') { assignPoint(s, 'mem'); return true; }
      if (a === 'memmax') { assignPoint(s, 'mem', true); return true; }
      if (a.startsWith('t:')) return buyNode(s, ctx, a.slice(2));
      if (a.startsWith('am:')) { const [, id, v] = a.split(':'); s.amOn[id] = v === '1'; log(s, ctx, v === '1' ? 'amOn' : 'amOff', '@' + id); return true; }
      if (a.startsWith('col:')) { const c = +a.slice(4); if (c === s.col) return false; setColor(s, c); sfx(ctx, 'buy'); return true; }
      return false;
    },
    catchUp(seconds) {
      if (s.end || !Number.isFinite(seconds) || seconds <= 0) return;
      const before = {
        total: s.total, sold: s.sold, zl: s.zl, printedPieces: printedPieces(s), runEarned: s.runEarned,
        ordDone: s.ordDone, ordFail: s.ordFail, fails: s.fails, rep: s.rep,
      };
      const elapsed = Math.min(seconds, (s.slow > 1 ? BAL.realisticOfflineMax : BAL.offlineMaxSeconds) * mod(s, 'offline'));
      const showSummary = elapsed >= 120;
      ctx.offline = true;
      const tally = { filament: 0, revenue: 0 };
      ctx.tally = tally;
      const revenueHistory: AwayRevenueInterval[] = [];
      let nextSample = s.ph === 1 && showSummary ? Math.ceil(elapsed / AWAY_REVENUE_INTERVALS) : Infinity;
      let rem = elapsed, bonusRevenue = 0, idle = 0, sampledRevenue = 0;
      let filamentOutAt = idleForFilament(s) ? 0 : null;
      while (rem > 0) {
        const d = Math.min(1, rem), sold = s.sold, price = s.price;
        game.tick(d);
        // Preserve the existing rewarded-ad amount while reporting the actual sales in the dialog.
        bonusRevenue += (s.sold - sold) * (price + s.price) / 2;
        rem -= d;
        // Round sample boundaries up to simulation ticks so collecting them never changes the tick sizes.
        const end = elapsed - rem;
        if (idleForFilament(s)) {
          idle += d;
          filamentOutAt ??= end;
        }
        if (end >= nextSample) {
          revenueHistory.push({ end, revenue: tally.revenue - sampledRevenue });
          sampledRevenue = tally.revenue;
          nextSample = Math.min(elapsed, Math.ceil(elapsed * (revenueHistory.length + 1) / AWAY_REVENUE_INTERVALS));
        }
      }
      ctx.offline = false;
      clearCurrentIncome(s);
      ctx.tally = undefined;
      const made = Math.floor(s.total - before.total);
      const sold = s.goal >= 1 ? s.sold - before.sold : 0;
      grantOfflineBonus(s, elapsed, bonusRevenue, made);
      if (!showSummary) return;
      const duration = '~' + Math.round(elapsed);
      const idleNote = idle >= BAL.offlineIdleNoteSeconds ? Math.round(idle) : undefined;
      const summary = buildAwaySummary(s, { seconds, elapsed, before, ...tally, revenueHistory, filamentOutAt, idle: idleNote ?? 0 });
      if (!made && !sold) {
        if (!idleNote) return;
        log(s, ctx, 'offIdle', duration);
        return { ...s.log[0], idle: idleNote, summary };
      }
      if (made && sold) log(s, ctx, 'offProductionSales', duration, made, sold);
      else if (sold) log(s, ctx, 'offSales', duration, sold);
      else log(s, ctx, 'off2', duration, made);
      return { ...s.log[0], idle: idleNote, summary };
    },
    load(next) { s = next; },
    reset(logKey = 'fresh') {
      const next = createState();
      next.priorPlay = s.priorPlay + s.play;
      next.priorCompletions = s.priorCompletions + Number(s.end);
      next.hints = { seen: [...s.hints.seen], active: null, retired: s.hints.retired || s.meta.runs > 0 };
      if (s.ach.includes('threeCrowns')) next.ach.push('threeCrowns');
      s = next;
      log(s, ctx, logKey);
    },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  return game;
}
