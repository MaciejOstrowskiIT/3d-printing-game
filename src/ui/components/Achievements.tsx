import { ACH, ACHIEVEMENTS, type AchievementRarity } from '../../content/achievements';
import { fmt, li, t } from '../i18n';
import { toasts, useS } from '../store';
import { CardHead } from './common';

const rarityText = { common: 'achCommon', rare: 'achRare', secret: 'achSecret' } as const satisfies Record<AchievementRarity, string>;

export function AchievementsCard() {
  const { count, cards } = useS(s => {
    const unlocked = new Set(s.ach);
    return {
      count: unlocked.size,
      cards: ACHIEVEMENTS.map(a => {
        const got = unlocked.has(a.id);
        const target = a.progress?.target ?? 0;
        const current = got ? target : Math.min(target, Math.floor(Math.max(0, a.progress?.value(s) ?? 0)));
        return { got, current };
      }),
    };
  });
  return (
    <section class="card" style={{ marginTop: '14px' }}>
      <CardHead title={t('achTitle')} aside={fmt(count) + ' / ' + fmt(ACHIEVEMENTS.length)} />
      <div class="ach-list">
        {ACHIEVEMENTS.map((a, index) => {
          const { got, current } = cards[index];
          const secret = a.rarity === 'secret' && !got;
          const name = secret ? t('achHidden') : a.n[li()];
          const progress = a.progress ? fmt(current) + ' / ' + fmt(a.progress.target) : '';
          return (
            <div key={a.id} class={'ach' + (got ? ' got' : '')}>
              <span class="ach-ico" aria-hidden="true">{secret ? '?' : a.icon}</span>
              <div class="ach-body">
                <div class="ach-head"><b>{name}</b><span class={'ach-rarity ' + a.rarity}>{t(rarityText[a.rarity])}</span></div>
                <small>{secret ? t('achHiddenD') : a.d[li()]}</small>
                {!secret && a.progress && (
                  <div class="ach-progress">
                    <progress aria-label={t('achProgress', name)} aria-valuetext={progress} value={current} max={a.progress.target} />
                    <span aria-hidden="true">{progress}</span>
                  </div>
                )}
              </div>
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
