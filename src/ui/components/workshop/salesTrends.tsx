import { useLayoutEffect, useRef } from 'preact/hooks';
import type { GameState } from '../../../core/state';

type Direction = 'up' | 'down';
const MINUTE = 60;
const SAMPLE_COUNT = MINUTE + 1;

interface Sample {
  second: number;
  rates: Record<string, number>;
}

/** Keep the demand history for this view. Actual sales can be limited by stock. */
export function useDemandTrend(
  state: GameState,
  second: number,
  channels: Record<string, { piecesPerSecond: number }>,
  id: string,
): Direction | undefined {
  const history = useRef<{ state: GameState; samples: (Sample | undefined)[] }>();
  const previousSecond = second - MINUTE;
  const previous = history.current?.state === state
    ? history.current.samples[previousSecond % SAMPLE_COUNT]
    : undefined;
  const earlier = previous?.second === previousSecond ? previous.rates[id] : undefined;
  const current = channels[id].piecesPerSecond;

  useLayoutEffect(() => {
    if (history.current?.state !== state) history.current = { state, samples: [] };
    const { samples } = history.current;
    const index = second % SAMPLE_COUNT;
    if (samples[index]?.second === second) return;
    const rates = Object.fromEntries(
      Object.entries(channels).map(([modelId, model]) => [modelId, model.piecesPerSecond]),
    );
    samples[index] = { second, rates };
  }, [state, second, channels]);

  if (earlier === undefined || current === earlier) return;
  return current > earlier ? 'up' : 'down';
}

export function TrendArrow({ direction, label }: { direction: Direction; label: string }) {
  return <span class={'sales-trend ' + direction} role="img" aria-label={label} title={label}>
    {direction === 'up' ? '↑' : '↓'}
  </span>;
}
