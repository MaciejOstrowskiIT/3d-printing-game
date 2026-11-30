import { useLayoutEffect, useRef } from 'preact/hooks';
import { MATERIAL } from '../../content/materials';
import { MODEL } from '../../content/models';
import { allLines, allTimeStats } from '../../systems/stats';
import { fmt, li, mass, money, playtime, t } from '../i18n';
import { dialog, useS } from '../store';

const Row = ({ label, value }: { label: string; value: string }) => <li><span>{label}</span><b>{value}</b></li>;

/** Entries of a per-id map, largest first, as `[id, amount]`. */
const top = (map: Record<string, number>) => Object.entries(map).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);

/** The statistics screen: this line, all lines together (kept across prestige) and a chart comparing the lines. */
export function StatsDialog() {
  const open = dialog.value === 'stats';
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const modal = ref.current;
    if (!open || !modal) return;
    modal.showModal();
    return () => modal.close();
  }, [open]);
  return (
    <dialog ref={ref} class="modal stats-screen" aria-labelledby="stats-title" onCancel={e => { e.preventDefault(); dialog.value = null; }}
      onClick={e => { if (e.target === e.currentTarget) dialog.value = null; }}>
      {open && <StatsBody />}
    </dialog>
  );
}

function StatsBody() {
  const v = useS(s => ({
    play: s.play, earned: s.runEarned, prints: s.total, orders: s.ordDone, research: s.done.length, fails: s.fails,
    made: top(s.madeBy).join(';'), fil: top(s.filUsed).join(';'),
    all: allTimeStats(s), lines: JSON.stringify(allLines(s).map(r => r.spaceAt)),
  }));
  const pairs = (text: string) => text.split(';').filter(Boolean).map(p => p.split(',') as [string, string]);
  const made = pairs(v.made), fil = pairs(v.fil);
  const spaces: number[] = JSON.parse(v.lines);
  const max = Math.max(1, ...spaces);
  const a = v.all;
  return (
    <div class="modal-box">
      <div class="ch"><h2 id="stats-title">{t('statsOpen')}</h2><button autofocus class="x" onClick={() => { dialog.value = null; }} aria-label={t('statsClose')}>×</button></div>
      <h3>{t('statsRun')}</h3>
      <ul class="gs-list">
        <Row label={t('gsPlay')} value={playtime(v.play)} />
        <Row label={t('gsEarned')} value={money(v.earned)} />
        <Row label={t('gsPieces')} value={fmt(v.prints)} />
        <Row label={t('gsOrders')} value={fmt(v.orders)} />
        <Row label={t('gsResearch')} value={fmt(v.research)} />
        <Row label={t('gsBreakdowns')} value={fmt(v.fails)} />
      </ul>
      <h4>{t('gsByModel')}</h4>
      <ul class="gs-list">
        {made.length ? made.map(([id, n]) => <Row key={id} label={MODEL[id]?.name[li()] ?? id} value={fmt(Math.floor(+n))} />) : <li class="hint">{t('gsNone')}</li>}
      </ul>
      <h4>{t('gsByMaterial')}</h4>
      <ul class="gs-list">
        {fil.length ? fil.map(([id, g]) => <Row key={id} label={MATERIAL[id]?.name[li()] ?? id} value={mass(+g)} />) : <li class="hint">{t('gsNone')}</li>}
      </ul>
      <h3>{t('statsAll')}</h3>
      <ul class="gs-list">
        <Row label={t('gsPlay')} value={playtime(a.play)} />
        <Row label={t('gsLines')} value={fmt(a.lines)} />
        <Row label={t('gsEarned')} value={money(a.earned)} />
        <Row label={t('gsPieces')} value={fmt(a.prints)} />
        <Row label={t('gsOrders')} value={fmt(a.orders)} />
        <Row label={t('gsBreakdowns')} value={fmt(a.fails)} />
        <Row label={t('gsFastest')} value={a.fastestSpace == null ? t('gsNoSpace') : playtime(a.fastestSpace)} />
        <Row label={t('gsMostEarned')} value={money(a.mostEarned)} />
        <Row label={t('gsMostPrints')} value={fmt(a.mostPrints)} />
      </ul>
      <h3>{t('statsCharts')}</h3>
      <p class="hint">{t('gsChartTitle')}</p>
      {spaces.some(n => n >= 0)
        ? <ul class="gs-bars">
            {spaces.map((n, i) => (
              <li key={i}>
                <span>{t('gsLine', i + 1)}{i === spaces.length - 1 ? ' · ' + t('gsNow') : ''}</span>
                <span class="gs-bar"><i style={{ width: n >= 0 ? Math.max(2, 100 * n / max) + '%' : '0%' }} /></span>
                <b>{n >= 0 ? playtime(n) : '–'}</b>
              </li>
            ))}
          </ul>
        : <p class="hint">{t('gsChartNone')}</p>}
    </div>
  );
}
