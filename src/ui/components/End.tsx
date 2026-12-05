import { useRef } from 'preact/hooks';
import { count, fmt, t } from '../i18n';
import { runSummary } from '../../systems/runSummary';
import { resetGame, useS } from '../store';
import { useModalDialog } from './common';
import { PatentBonusOffer } from './PatentBonus';
import { PrestigeButton } from './Prestige';
import { GoalsTimeline, PatentPreview, RunStats, ShareSummary } from './RunSummary';

/** The end screen: the run summary, the patents a new line would bring, and a shareable result. */
export function End() {
  const r = useS(s => (s.end ? runSummary(s) : null));
  const ref = useRef<HTMLDialogElement>(null);
  useModalDialog(ref, !!r);
  if (!r) return null;
  return (
    <dialog ref={ref} class="end" aria-labelledby="end-title" onCancel={e => e.preventDefault()}>
      <div class="end-box" tabIndex={-1}>
        <h2 id="end-title">{t('endTitle')}</h2>
        {r.workshopName && <p class="end-workshop-name"><bdi>{r.workshopName}</bdi></p>}
        <p>{t('endTxt', count('figurines', r.prints))}</p>
        <section class="run-block">
          <h3>{t('sumTitle')} · {t(r.realistic ? 'sumLineR' : 'sumLine', fmt(r.line))}</h3>
          <RunStats r={r} />
        </section>
        <section class="run-block run-cta">
          <h3>{t('sumNext')}</h3>
          <PatentPreview />
          <PatentBonusOffer />
          <div class="end-actions">
            <PrestigeButton class="end-primary big" />
            <PrestigeButton class="end-secondary big" realistic />
          </div>
        </section>
        <GoalsTimeline r={r} />
        <ShareSummary r={r} />
        <div class="end-actions"><button onClick={() => resetGame('again')}>{t('again')}</button></div>
      </div>
    </dialog>
  );
}
