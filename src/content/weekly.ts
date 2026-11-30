import type { Pair } from './models';

export type WeeklyMetric = 'total' | 'sold' | 'earned' | 'ordDone' | 'manual';

export interface WeeklyChallengeDef {
  id: string;
  metric: WeeklyMetric;
  name: Pair;
  desc: Pair;
  /** Multiplier on base rate (or fixed count for orders/manual) to size the target. */
  scale: number;
  minTarget: number;
  /** Reward in seconds of base sales income. */
  rewardSeconds: number;
}

export const WEEKLY_CHALLENGES: readonly WeeklyChallengeDef[] = [
  {
    id: 'wPrint',
    metric: 'total',
    name: ['Tydzień produkcji', 'Production week'],
    desc: ['Wydrukuj {0} figurek w tym tygodniu.', 'Print {0} figurines this week.'],
    scale: 240,
    minTarget: 150,
    rewardSeconds: 90,
  },
  {
    id: 'wSell',
    metric: 'sold',
    name: ['Gorący rynek', 'Hot market'],
    desc: ['Sprzedaj {0} figurek w tym tygodniu.', 'Sell {0} figurines this week.'],
    scale: 220,
    minTarget: 120,
    rewardSeconds: 90,
  },
  {
    id: 'wEarn',
    metric: 'earned',
    name: ['Tygodniowy utarg', 'Weekly revenue'],
    desc: ['Zarób {0} w tym tygodniu.', 'Earn {0} this week.'],
    scale: 260,
    minTarget: 500,
    rewardSeconds: 100,
  },
  {
    id: 'wOrders',
    metric: 'ordDone',
    name: ['Niezawodny dostawca', 'Reliable supplier'],
    desc: ['Zrealizuj {0} zamówień specjalnych.', 'Complete {0} special orders.'],
    scale: 1,
    minTarget: 3,
    rewardSeconds: 120,
  },
  {
    id: 'wManual',
    metric: 'manual',
    name: ['Ręczna robota', 'Hands-on craft'],
    desc: ['Dołóż {0} pracy ręcznym drukiem.', 'Add {0} manual printing work.'],
    scale: 1,
    minTarget: 40,
    rewardSeconds: 75,
  },
];

export const WEEKLY_CHALLENGE: Record<string, WeeklyChallengeDef> = Object.fromEntries(WEEKLY_CHALLENGES.map(c => [c.id, c]));
