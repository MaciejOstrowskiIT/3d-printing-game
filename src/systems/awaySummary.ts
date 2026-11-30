import type { GameState } from '../core/state';

export const AWAY_REVENUE_INTERVALS = 12;

export interface AwayRevenueInterval {
  /** End of this interval in seconds, measured from the start of the simulated absence. */
  end: number;
  /** Gross sales booked during this interval. */
  revenue: number;
}

/** What happened while the player was away. Plain data, built by `catchUp`, rendered by the away dialog. */
export interface AwaySummary {
  /** Seconds the player was away. */
  away: number;
  /** Seconds actually simulated (capped by the offline limit). */
  simulated: number;
  capped: boolean;
  /** Phase after the catch-up: 1 = money and sales, 2 = space. */
  ph: 1 | 2;
  /** Figurines of work printed (or produced in space). */
  made: number;
  /** Figurine pieces sold in phase 1. */
  sold: number;
  /** Money earned by sales while away. */
  revenue: number;
  revenueHistory: readonly AwayRevenueInterval[];
  /** Change in funds, after filament and other spending. */
  net: number;
  /** Filament used, in grams. */
  filament: number;
  /** Seconds printers stood idle without filament (0 when under the reporting threshold). */
  idle: number;
  /** Whole pieces printed, or produced in space. */
  printedPieces: number;
  /** Gross incoming funds including sales and completed orders. */
  earned: number;
  ordersCompleted: number;
  ordersMissed: number;
  breakdowns: number;
  reputationGained: number;
  /** Seconds since departure when the FDM printers first ran out. Zero means they were already out. */
  filamentOutAt: number | null;
}

export interface AwayInput {
  seconds: number; elapsed: number;
  before: {
    total: number; sold: number; zl: number; printedPieces: number; runEarned: number;
    ordDone: number; ordFail: number; fails: number; rep: number;
  };
  filamentOutAt: number | null;
  revenue: number; revenueHistory: readonly AwayRevenueInterval[]; filament: number; idle: number;
}

export const printedPieces = (s: GameState) => Object.values(s.modelStock).reduce((total, lot) => total + lot.printed, 0);

export function buildAwaySummary(s: GameState, i: AwayInput): AwaySummary {
  return {
    away: i.seconds,
    simulated: i.elapsed,
    capped: i.elapsed < i.seconds,
    ph: s.ph,
    made: Math.floor(s.total - i.before.total),
    sold: s.goal >= 1 ? s.sold - i.before.sold : 0,
    revenue: s.ph === 1 ? i.revenue : 0,
    revenueHistory: s.ph === 1 ? i.revenueHistory : [],
    net: s.ph === 1 ? Math.round(s.zl - i.before.zl) : 0,
    filament: Math.round(i.filament),
    idle: Math.round(i.idle),
    printedPieces: s.ph === 1 ? printedPieces(s) - i.before.printedPieces : Math.floor(s.total - i.before.total),
    earned: s.runEarned - i.before.runEarned,
    ordersCompleted: s.ordDone - i.before.ordDone,
    ordersMissed: s.ordFail - i.before.ordFail,
    breakdowns: s.fails - i.before.fails,
    reputationGained: s.rep - i.before.rep,
    filamentOutAt: i.filamentOutAt,
  };
}
