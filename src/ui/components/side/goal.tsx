import { useEffect, useRef, useState } from 'preact/hooks';
import { GOALS } from '../../../content/goals';
import { fmt, li, reducedMotion, t } from '../../i18n';
import { useS } from '../../store';
import { useShown } from '../../uiClock';
import { celebratingGoal, recentUnlock } from '../../goalUnlocks';
import { Meter } from '../common';

export function Goal() {
  const [expanded, setExpanded] = useState(false);
  const g = useS(s => s.goal);
  const prevGoal = useRef(g);
  const [announcement, setAnnouncement] = useState({ n: 0, text: '' });
  useEffect(() => {
    if (g === prevGoal.current) return;
    prevGoal.current = g;
    const text = g >= GOALS.length
      ? `${t('goalEnd')}: ${t('goalEndT')}`
      : `${t('goalN', g + 1, GOALS.length)}: ${GOALS[g].t[li()]}`;
    setAnnouncement(prev => ({ n: prev.n + 1, text }));
  }, [g]);
  const celebrating = celebratingGoal.value;
  const sweep = celebrating === g - 1 && !reducedMotion()
    ? <span class="goal-sweep" aria-hidden="true" key={celebrating} />
    : null;
  const done = recentUnlock.value;
  const unlock = done !== null ? GOALS[done]?.u?.[li()] : undefined;
  const unlockLine = unlock && <div class="goal-unlock"><b>🔓 {t('goalUnlocked')}:</b> {unlock}</div>;
  // Progress follows the display clock; a new goal shows its own progress at once.
  const prog = useShown(useS(s => (s.goal < GOALS.length ? GOALS[s.goal].p(s).map(Math.floor).join('/') : '')), g);
  const live = (
    <div class="sr-only goal-live" role="status" aria-live="polite" aria-atomic="true">
      {announcement.text && <span key={announcement.n}>{announcement.text}</span>}
    </div>
  );
  if (g >= GOALS.length) {
    return (<div class="goal">{live}<div class="gt"><span>{t('goalEnd')}</span></div><h3>{t('goalEndT')}</h3><Meter tone="or" pct={100} />{unlockLine}{sweep}</div>);
  }
  const q = GOALS[g];
  const [a, b] = prog.split('/').map(Number);
  return (
    <div class="goal">
      {live}
      <div class="gt"><span>{t('goalN', g + 1, GOALS.length)}</span><span>{fmt(Math.min(a, b))} / {fmt(b)}</span></div>
      <h3><span class="goal-title">{q.t[li()]}</span><button class="goal-toggle" aria-expanded={expanded}
        aria-controls="goal-hint" onClick={() => setExpanded(!expanded)}>{q.t[li()]} <span aria-hidden="true">{expanded ? '▴' : '▾'}</span></button></h3>
      <p id="goal-hint" class={expanded ? 'expanded' : ''}>{q.h[li()]}</p>
      <Meter tone="or" pct={(100 * a) / b} />
      {unlockLine}
      {sweep}
    </div>
  );
}
