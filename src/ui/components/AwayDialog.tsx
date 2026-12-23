import { useRef } from 'preact/hooks';
import { autobuyOn } from '../../systems/filament';
import { offlineBonusReady } from '../../systems/offlineBonus';
import { dur, fmt, money, t } from '../i18n';
import { awayReport, useS } from '../store';
import { useModalDialog } from './common';
import { RewardedButton } from './RewardedOffer';
import { AwayEarnings } from './awayEarnings';

/** Where focus lands when the summary closes (it opens by itself, so there is no opener): Print by hand, or the current
 *  tab when printing is disabled (no filament). */
const AWAY_FOCUS = ['.pbtn:not(:disabled)', '.tab[aria-selected=true]', '.tab[aria-current=page]'] as const;

/** Rewarded ad offer: doubles what the shop earned while the player was away. */
function OfflineBonusButton() {
  const v = useS(s => (offlineBonusReady(s) ? { zl: s.offB, fig: s.offBi } : null));
  if (!v) return null;
  const gain = v.zl ? money(v.zl) : t('figs', fmt(v.fig));
  return <RewardedButton id="offline" class="ghost ad-x2" passLabel={t('offx2PassBtn', gain)}>{t('offx2Btn', gain)}</RewardedButton>;
}

/** Overlay shown after an offline catch-up: what happened while the player was away. A modal, so the workshop
 *  behind it does not shift. */
export function AwayDialog() {
  const autoBuy = useS(autobuyOn);
  const report = awayReport.value;
  const r = report?.summary;
  const ref = useRef<HTMLDialogElement>(null);
  useModalDialog(ref, !!r, undefined, undefined, AWAY_FOCUS);
  if (!r) return null;
  const close = () => { awayReport.value = undefined; };
  const workshop = r.ph === 1;
  const rows: [string, string][] = [[t(workshop ? 'awMade' : 'awMadeS'), fmt(r.printedPieces)]];
  if (workshop) rows.push([t('awSold'), fmt(r.sold)], [t('awEarned'), money(r.earned)]);
  if (r.ordersCompleted) rows.push([t('awOrders'), fmt(r.ordersCompleted)]);
  if (r.ordersMissed) rows.push([t('awMissed'), fmt(r.ordersMissed)]);
  if (r.breakdowns) rows.push([t('awBreakdowns'), fmt(r.breakdowns)]);
  if (r.reputationGained) rows.push([t('awReputation'), '+' + fmt(r.reputationGained)]);
  return (
    <dialog ref={ref} class="modal away" aria-labelledby="away-title" onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div class="modal-box">
        <div class="ch"><h2 id="away-title">{t('awTitle')}</h2><button class="x" onClick={close} aria-label={t('sClose')}>×</button></div>
        <p>{r.capped ? t('awCapped', dur(r.away), dur(r.simulated)) : t('awAway', dur(r.away))}</p>
        <dl class="away-stats">
          {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        {workshop && <AwayEarnings intervals={r.revenueHistory} />}
        {r.filamentOutAt !== null && (
          <div class="away-stop">
            <strong>{r.filamentOutAt === 0 ? t('awOutAtStart') : t('awOut', dur(r.filamentOutAt))}</strong>
            {r.idle > 0 && <p class="hint">{t(autoBuy ? 'awTipFunds' : 'awTip')}</p>}
          </div>
        )}
        {workshop && <p class="hint away-paused">{t('awPaused')}</p>}
        <div class="ctl"><button class="btn-main" autofocus onClick={close}>{t('awOk')}</button><OfflineBonusButton /></div>
      </div>
    </dialog>
  );
}
