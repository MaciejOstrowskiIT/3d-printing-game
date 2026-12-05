import { WEEKLY_CHALLENGE } from '../../../content/weekly';
import { weeklyAllDoneBonus, weeklyUnlocked } from '../../../systems/weeklyChallenges';
import { fmt, li, money, t } from '../../i18n';
import { useS } from '../../store';
import { Meter } from '../common';
import { Fold } from './fold';

/** Standalone Weekly challenges card in the Workshop support column (#360). */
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
  const claimable = v.list.some(c => !c.claimed && c.progress >= c.target);
  return (
    <Fold id="weekly" class="weekly-card" icon="🎯" title={t('weeklyTitle')} titleId="weekly-title"
      alert={claimable} startOpen={claimable}
      summary={t('foldWeekly', v.list.filter(c => c.claimed).length, v.list.length)}>
      <div class="ch">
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
    </Fold>
  );
}
