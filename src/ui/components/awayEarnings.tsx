import type { AwayRevenueInterval } from '../../systems/awaySummary';
import { money, playtime, t } from '../i18n';

export function AwayEarnings({ intervals }: { intervals: readonly AwayRevenueInterval[] }) {
  const peak = Math.max(...intervals.map(interval => interval.revenue));
  if (!(peak > 0)) return null;

  const bars = intervals.map(({ end, revenue }, index) => {
    const start = intervals[index - 1]?.end ?? 0;
    return {
      end, revenue, duration: end - start,
      description: t('awEarningsInterval', playtime(start), playtime(end), money(revenue)),
    };
  });

  return (
    <figure class="away-earnings" aria-labelledby="away-earnings-title">
      <figcaption id="away-earnings-title">{t('awEarningsTitle')}</figcaption>
      <div class="away-earnings-plot" aria-hidden="true">
        <div class="away-earnings-axis"><span>{money(peak)}</span><span>{money(0)}</span></div>
        <div class="away-earnings-series">
          <div class="away-earnings-bars">
            {bars.map(bar => (
              <div key={bar.end} title={bar.description} style={{ flexGrow: bar.duration }}>
                <i style={{ height: 100 * bar.revenue / peak + '%' }} />
              </div>
            ))}
          </div>
          <div class="away-earnings-time"><span>{playtime(0)}</span><span>{playtime(bars[bars.length - 1].end)}</span></div>
        </div>
      </div>
      <ol class="sr-only">{bars.map(bar => <li key={bar.end}>{bar.description}</li>)}</ol>
    </figure>
  );
}
