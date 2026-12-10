import { bookCash } from '../systems/workshopStats';
import { archiveLine } from '../systems/stats';
import { BAL } from '../content/balance';
import { KEPT_AUTOMATION, PATENT } from '../content/patents';
import { log, sfx, type Ctx } from './ctx';
import { createState, patLvl, type GameState } from './state';

/** Patents earned by resetting now: grows with the log of total figurines, so a finished game gives far more than an early reset. */
function basePatents(s: GameState): number {
  const x = Math.log10(Math.max(1, s.total) / BAL.prestigeBase);
  return x <= 0 ? 0 : Math.floor(BAL.prestigeScale * x ** 1.5);
}

/** Patents the line itself pays; a realistic line pays realisticPatentMult times more. */
const linePatents = (s: GameState) => basePatents(s) * ((s.slow || 1) > 1 ? BAL.realisticPatentMult : 1);

/** Extra patents the rewarded patent bonus adds to a new line (systems/patentBonus.ts): BAL.adPatentBonus of what the
 *  line pays, rounded down, whether or not it has been claimed yet. */
export const patentBonus = (s: GameState) => Math.floor(linePatents(s) * BAL.adPatentBonus);

/** Patents for resetting now, with the patent bonus once it has been claimed on this line. */
export const patentsFor = (s: GameState) => linePatents(s) + (s.patB ? patentBonus(s) : 0);

/** Total figurines needed for the next patent at reset. */
export function nextPatentAt(s: GameState): number {
  const want = basePatents(s) + 1;
  return BAL.prestigeBase * 10 ** ((want / BAL.prestigeScale) ** (2 / 3));
}

/** A new production line is possible once the print shop has reached space. */
export const canPrestige = (s: GameState) => s.ph === 2 && patentsFor(s) >= 1;

const filamentFactor = (lvl: number) => 1 - 0.06 * lvl;

function keepAutomation(s: GameState) {
  for (const id of KEPT_AUTOMATION[patLvl(s, 'keep')] ?? []) {
    if (!s.done.includes(id)) s.done.push(id);
    s.amOn[id] ??= true;
  }
}

/** Applies patents that act at the start of a line (money, nozzle, kept automation). */
export function applyStartBonuses(s: GameState) {
  s.zl += 500 * patLvl(s, 'start');
  s.g *= filamentFactor(patLvl(s, 'nozzle'));
  keepAutomation(s);
}

/** Starts a new production line, optionally a realistic one (challenge: slower printing, more patents).
 *  Keeps meta progress, achievements, manual print progress, colours, calendar-bound orders/challenges and global ad limits. */
export function prestige(s: GameState, ctx: Ctx, realistic = false): GameState | null {
  if (!canPrestige(s)) return null;
  const gain = patentsFor(s);
  const next = createState();
  next.meta = { ...s.meta, pat: { ...s.meta.pat }, patents: s.meta.patents + gain, earned: s.meta.earned + gain, runs: s.meta.runs + 1 };
  next.ach = [...s.ach];
  next.manualWork = s.manualWork;
  next.priorPlay = s.priorPlay + s.play;
  next.priorCompletions = s.priorCompletions + Number(s.end);
  next.hints = { seen: [...s.hints.seen], active: null, retired: true };
  next.colorsUsed = s.colorsUsed;
  next.col = s.col;
  next.workshopName = s.workshopName;
  next.history = archiveLine(s);
  next.today = s.today;
  next.dday = s.dday;
  next.dstreak = s.dstreak;
  next.dbest = s.dbest;
  next.dord = s.dord ? { ...s.dord } : null;
  next.wweek = s.wweek;
  next.wchal = s.wchal.map(c => ({ ...c }));
  next.wbonus = s.wbonus;
  next.wsnap = null;
  next.adWin = [...s.adWin];
  if ((s.adCd.dailyRescue ?? 0) > 0) next.adCd.dailyRescue = s.adCd.dailyRescue;
  next.slow = realistic ? BAL.realisticSlow : 1;
  applyStartBonuses(next);
  log(next, ctx, realistic ? 'prestigeR' : 'prestige', gain);
  ctx.emit({ type: 'prestige', gain, realistic });
  sfx(ctx, 'goal', 'prestige');
  return next;
}

/** Buys one level of a patent. Takes effect immediately. */
export function buyPatent(s: GameState, id: string): boolean {
  const p = PATENT[id];
  if (!p) return false;
  const lvl = patLvl(s, id);
  if (lvl >= p.max || s.meta.patents < p.cost(lvl)) return false;
  s.meta.patents -= p.cost(lvl);
  s.meta.pat[id] = lvl + 1;
  // Patents that act on the starting state also apply to the running line.
  if (id === 'start') bookCash(s, 'bonus', 500);
  if (id === 'nozzle') s.g *= filamentFactor(lvl + 1) / filamentFactor(lvl);
  if (id === 'keep') keepAutomation(s);
  return true;
}
