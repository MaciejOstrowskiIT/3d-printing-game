import { WEEKLY_CHALLENGE } from '../../../content/weekly';
import { weeklyAllDoneBonus, weeklyUnlocked } from '../../../systems/weeklyChallenges';
import { fmt, li, money, t } from '../../i18n';
import { useS } from '../../store';
import { Meter } from '../common';

/** Weekly challenges card rendered inside the Orders section once daily/weekly orders unlock. */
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
    <div class="weekly-list" aria-label={t('weeklyTitle')}>
      <div class="ord-l1">
        <b>{t('weeklyTitle')}</b>
        <span class="ord-tag">{t(v.bonusDone ? 'weeklyBonusDone' : 'weeklyBonus', money(v.bonus))}</span>
      </div>
      {v.list.map(c => {
        const def = WEEKLY_CHALLENGE[c.id];
        if (!def) return null;
        const targetText = def.metric === 'earned' ? money(c.target) : fmt(c.target);
        const progText = def.metric === 'earned' ? money(Math.floor(c.progress)) : fmt(Math.floor(c.progress));
        const pct = Math.min(100, (100 * c.progress) / Math.max(1, c.target));
        return (
          <div key={c.id} class={'ord-row weekly' + (c.claimed ? ' done' : '')}>
            <span class="ord-ico" aria-hidden="true">{c.claimed ? '✓' : '🎯'}</span>
            <div class="ord-main">
              <p class="ord-l1">
                <b>{def.name[lang]}</b>
                <span class="ord-tag">{c.claimed ? t('weeklyDone') : money(c.reward)}</span>
              </p>
              <p class="ord-l2">{def.desc[lang].replace('{0}', targetText)} ({progText} / {targetText})</p>
              <div class="ord-meter"><Meter tone="or" pct={pct} /></div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
