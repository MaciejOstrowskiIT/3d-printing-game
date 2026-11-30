import type { LineRecord } from '../../systems/stats';
import { statsSystem, validStats } from '../../systems/stats';

/** Statistics (systems/stats.ts). This line: pieces printed per model, grams used per material, the play time when
 *  space was reached (-1 = not yet). `history` keeps one record per finished line and survives prestige. */
declare module '../slices' {
  interface SliceState { madeBy: Record<string, number>; filUsed: Record<string, number>; spaceAt: number; history: LineRecord[] }
}

export const defaults = () => ({ madeBy: {}, filUsed: {}, spaceAt: -1, history: [] as LineRecord[] });
export const validate = validStats;
export const system = statsSystem;
