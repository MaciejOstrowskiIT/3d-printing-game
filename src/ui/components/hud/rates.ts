import { useRef } from 'preact/hooks';
import type { GameState } from '../../../core/state';
import { powerFlow } from '../../../systems/energy';
import { stockPrintedPerMinute } from '../../../systems/sales';
import { recentIncomePerSecond } from '../../../systems/workshopStats';
import { powerPercent } from '../../notifications';
import { useDisplayS } from '../../store';

function readRates(s: GameState) {
  return {
    income: recentIncomePerSecond(s),
    stock: stockPrintedPerMinute(s),
    power: s.ph === 1 && s.farmOn ? { ...powerFlow(s), percent: powerPercent(s) } : null,
  };
}

/** Reuse the display clock without giving the rate lines their own timer. */
export function useHudRates() {
  const sample = useRef<{
    state: GameState; phase: GameState['ph']; second: number; rates: ReturnType<typeof readRates>;
  }>();
  return useDisplayS(s => {
    const second = Math.floor(performance.now() / 1000);
    const last = sample.current;
    const showPower = s.ph === 1 && s.farmOn;
    if (last?.state === s && last.phase === s.ph && last.second === second
        && (last.rates.power !== null) === showPower) return last.rates;
    const rates = readRates(s);
    sample.current = { state: s, phase: s.ph, second, rates };
    return rates;
  });
}
