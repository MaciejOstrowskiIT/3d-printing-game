import { WEEKLY_CHALLENGE } from '../../../content/weekly';
import { weeklyAllDoneBonus, weeklyUnlocked } from '../../../systems/weeklyChallenges';
import { fmt, li, money, t } from '../../i18n';
import { useS } from '../../store';
import { Meter } from '../common';
import { popHandlers, type PopControl } from '../hud/chip';

/** HUD button next to Notifications: shows weekly challenge progress and opens the Weekly challenges panel (#516). */
export function WeeklyChallengesButton({ pop }: { pop: PopControl }) {
  const v = useS(s => {
    if (!weeklyUnlocked(s) || !s.wchal.length) return null;
    const done = s.wchal.filter(c => c.claimed).length;
    return { done, total: s.wchal.length, allDone: s.wbonus || done === s.wchal.length };
  });
  if (!v) return null;
  return (
    <div data-pop="weekly" class={'chip has-pop weekly-chip' + (v.allDone ? ' done' : '')} {...popHandlers(pop, 'weekly')}>
      <small>{t('weeklyTitle')}</small>
      <b><span aria-hidden="true">🎯</span> {fmt(v.done)}/{fmt(v.total)}</b>
    </div>
  );
}

/** Weekly challenges list, shown inside the HUD Weekly challenges panel (#516). */
export function WeeklyChallenges() {
  const v = useS(s => {
    if (!weeklyUnlocked(s) || !s.wchal.length) return null;
    return {
      list: s.wchal.map(c => ({ ...c })),
      bonus: weeklyAllDoneBonus(s),
      bonusDone: s.wbonus,
    };
  });
  if (!v) return null;
  const lang = li();
  return (
    <section class="card weekly-card" aria-labelledby="weekly-title">
      <div class="ch">
        <h2 id="weekly-title"><span aria-hidden="true">🎯 </span>{t('weeklyTitle')}</h2>
        <span class={'wk-bonus' + (v.bonusDone ? ' done' : '')}>
          {t(v.bonusDone ? 'weeklyBonusDone' : 'weeklyBonus', money(v.bonus))}
        </span>
      </div>
      <div class="wk-list">
        {v.list.map(c => {
          const def = WEEKLY_CHALLENGE[c.id];
          if (!def) return null;
          const targetText = def.metric === 'earned' ? money(c.target) : fmt(c.target);
          const progText = def.metric === 'earned' ? money(Math.floor(c.progress)) : fmt(Math.floor(c.progress));
          const pct = Math.min(100, (100 * c.progress) / Math.max(1, c.target));
          return (
            <div key={c.id} class={'wk-row' + (c.claimed ? ' done' : '')}>
              <span class="wk-ico" aria-hidden="true">{c.claimed ? '✓' : '🎯'}</span>
              <div class="wk-main">
                <div class="wk-top">
                  <b>{def.name[lang]}</b>
                  <span class={'wk-reward' + (c.claimed ? ' done' : '')}>{c.claimed ? t('weeklyDone') : money(c.reward)}</span>
                </div>
                <p class="wk-desc">
                  <span>{def.desc[lang].replace('{0}', targetText)}</span>
                  <span class="wk-prog">{progText} / {targetText}</span>
                </p>
                <div class="wk-meter"><Meter tone={c.claimed ? undefined : 'or'} pct={pct} /></div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
