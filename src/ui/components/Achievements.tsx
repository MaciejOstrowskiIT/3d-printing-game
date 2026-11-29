import { ACH, ACHIEVEMENTS } from '../../content/achievements';
import { li, t } from '../i18n';
import { toasts, useS } from '../store';
import { CardHead } from './common';

export function AchievementsCard() {
  const unlocked = useS(s => s.ach.join(','));
  const set = new Set(unlocked ? unlocked.split(',') : []);
  return (
    <section class="card" style={{ marginTop: '14px' }}>
      <CardHead title={t('achTitle')} aside={`${set.size} / ${ACHIEVEMENTS.length}`} />
      <div class="ach-list">
        {ACHIEVEMENTS.map(a => {
          const got = set.has(a.id), secret = a.hidden && !got;
          return (
            <div key={a.id} class={'ach' + (got ? ' got' : '')}>
              <span class="ach-ico" aria-hidden="true">{got ? '★' : '☆'}</span>
              <span><b>{secret ? t('achHidden') : a.n[li()]}</b><small>{secret ? t('achHiddenD') : a.d[li()]}</small></span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Achievement toasts; several that arrive together share one ("Achievements unlocked: 3" and their names). */
export function Toasts() {
  const list = toasts.value;
  if (!list.length) return null;
  return (
    <div class="toasts" aria-live="polite">
      {list.map(x => {
        const names = x.ids.map(id => ACH[id]?.n[li()] ?? id).join(', ');
        return (
          <div key={x.key} class={'toast' + (x.ids.length > 1 ? ' grouped' : '')}>
            <span class="ach-ico" aria-hidden="true">★</span>
            <span><small>{x.ids.length > 1 ? t('achToastMany', x.ids.length) : t('achToast')}</small><b>{names}</b></span>
          </div>
        );
      })}
    </div>
  );
}
