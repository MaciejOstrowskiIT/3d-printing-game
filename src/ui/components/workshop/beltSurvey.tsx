import { BAL } from '../../../content/balance';
import { haulTons, nextSurveyAt, surveyCount, surveysUnlocked, surveysWaiting } from '../../../systems/beltSurvey';
import { act, useS } from '../../store';
import { fmt, t } from '../../i18n';
import { CardHead, Item, Meter } from '../common';

/** Belt surveys (systems/beltSurvey.ts): every few percent of the belt, pick a lasting boost or a quick haul.
 *  The card keeps the same rows in every state (both choices stay, disabled while no survey waits), so a new survey
 *  does not move the page. */
export function BeltSurvey() {
  const v = useS(s => {
    if (!surveysUnlocked(s)) return null;
    const share = s.mat0 > 0 ? 1 - s.mat / s.mat0 : 0;
    const next = nextSurveyAt(s);
    return {
      done: s.svDone, waiting: surveysWaiting(s), next, left: 100 * (1 - share), tons: haulTons(s),
      pct: next === null ? 100 : (100 * (share - (next - BAL.surveyEvery))) / BAL.surveyEvery,
    };
  });
  if (!v) return null;
  const ready = v.waiting > 0;
  const status = ready
    ? (v.waiting > 1 ? t('surveyReadyN', fmt(v.waiting)) : t('surveyReady'))
    : v.next !== null ? t('surveyNext', fmt(100 * v.next, 0)) : t('surveyAllDone');
  return (
    <section class="card belt-survey" tabIndex={-1}>
      <CardHead title={t('surveyTitle')} aside={t('surveyCount', fmt(v.done), fmt(surveyCount()))} />
      <Meter tone="or" pct={ready ? 100 : v.pct} />
      <p class={'survey-status' + (ready ? ' ready' : '')} aria-live="polite">{status}</p>
      <Item name={t('surveyBoostItem')} sub={t('surveyBoostSub', fmt(100 * (BAL.surveyBoost - 1), 1), fmt(v.left, 0))}>
        <button class={'buy' + (ready ? ' ok' : '')} disabled={!ready} onClick={() => act('survey:boost')}>{t('surveyPick')}</button>
      </Item>
      <Item name={t('surveyHaulItem')} sub={t('surveyHaulSub', fmt(100 * BAL.surveyHaul, 1), fmt(v.tons, 1))}>
        <button class={'buy' + (ready ? ' ok' : '')} disabled={!ready} onClick={() => act('survey:haul')}>{t('surveyPick')}</button>
      </Item>
      <p class="hint">{t('surveyHint')}</p>
    </section>
  );
}
