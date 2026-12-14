import { useId, useState } from 'preact/hooks';
import { BAL } from '../../../content/balance';
import { CALENDAR, calendarOn } from '../../../content/calendar';
import { MARKET_EVENTS } from '../../../content/events';
import { STORY } from '../../../content/story';
import { WEEKLY_CHALLENGE } from '../../../content/weekly';
import type { GameState } from '../../../core/state';
import { nextSurveyAt, surveysUnlocked } from '../../../systems/beltSurvey';
import { dailyUnlocked } from '../../../systems/dailyOrder';
import { weeklyUnlocked } from '../../../systems/weeklyChallenges';
import {
  canTriggerLowFilament, clearMarketEffects, completeWeekly, emptyFilament, formatCalendarDay,
  nextCalendarDay, overrideToday, parseCalendarDay, rerollWeekly, resetStory, setDailyStreak,
  triggerBeltSurvey, triggerBreakdown, triggerDailyOrder, triggerLoan, triggerLowFilament,
  triggerMarket, triggerOrder, triggerStory,
} from '../../debug/triggers';
import { NOTIFICATION_KINDS, type NotificationKind } from '../../notifications';
import { debugEdit, localDay, pushNote, useS } from '../../store';
import styles from './Triggers.css?inline';

// Debug-only copy stays with this section, like the parent debug menu's TEXT.
const TEXT = {
  title: 'Triggers',
  market: 'Market event',
  story: 'Story message',
  streak: 'Daily streak',
  weekly: 'Weekly challenge',
  noChallenges: 'No unclaimed challenges.',
  calendarEvent: 'Calendar event',
  pickCalendarEvent: 'Pick a calendar event',
  calendarDate: 'Calendar date',
  pastDateHint: 'Past dates last until the game next checks the real date.',
  noteKind: 'Test note kind',
  pushNote: 'Push test note',
};

const NOTE_LABELS: Record<NotificationKind, string> = {
  story: 'Story', order: 'Special order', daily: 'Daily order', market: 'Market',
  breakdown: 'Breakdown', filament: 'Filament', power: 'Power',
};
const NOTE_KINDS = Object.keys(NOTE_LABELS) as NotificationKind[];

function TriggerButton({ label, reason, change }: {
  label: string;
  reason?: string;
  change: (s: GameState) => void;
}) {
  const hintId = useId();
  return (
    <span class="debug-trigger-action">
      <button type="button" class="pbtn" disabled={!!reason} aria-describedby={reason ? hintId : undefined}
        onClick={() => debugEdit(change)}>{label}</button>
      {reason && <small id={hintId} class="hint">{reason}</small>}
    </span>
  );
}

export function Triggers() {
  const state = useS(s => ({
    earth: s.ph === 1,
    market: s.ph === 1 && s.goal >= 3,
    daily: dailyUnlocked(s),
    weekly: weeklyUnlocked(s),
    availableChallenges: s.wchal.filter(c => !c.claimed).map(c => c.id).join(','),
    hasBreakdown: s.brk > 0,
    breakdownUnlocked: s.auto >= 3,
    hasPrinted: s.total > 0,
    canWarnLow: canTriggerLowFilament(s),
    loanOutstanding: s.loan > 0,
    surveyUnlocked: surveysUnlocked(s),
    surveyRemaining: !s.end && nextSurveyAt(s) !== null,
    streak: s.dstreak,
    today: s.today,
  }));
  const [market, setMarket] = useState(0);
  const [story, setStory] = useState(0);
  const [streak, setStreak] = useState(String(state.streak));
  const [challenge, setChallenge] = useState('');
  const [date, setDate] = useState(() => formatCalendarDay(state.today || localDay()));
  const [note, setNote] = useState<NotificationKind>('story');

  const earthReason = state.earth ? undefined : 'Requires the Workshop phase.';
  const marketReason = earthReason ?? (state.market ? undefined : 'Requires goal 3.');
  const dailyReason = earthReason ?? (state.daily ? undefined : `Requires goal ${BAL.dailyFromGoal}.`);
  const weeklyReason = earthReason ?? (state.weekly ? undefined : `Requires goal ${BAL.dailyFromGoal}.`);
  const filamentReason = earthReason ?? (state.hasPrinted ? undefined : 'Print something first.');
  const ids = state.availableChallenges ? state.availableChallenges.split(',') : [];
  const selectedChallenge = ids.includes(challenge) ? challenge : ids[0];
  const day = parseCalendarDay(date);
  const active = day === null ? [] : calendarOn(day);
  const streakValue = Number(streak);
  const validStreak = streak !== '' && Number.isSafeInteger(streakValue) && streakValue >= 0;

  return (
    <section class="debug-triggers" aria-label={TEXT.title}>
      <style>{styles}</style>
      <h3>{TEXT.title}</h3>

      <div class="debug-row">
        <select aria-label={TEXT.market} value={market} onChange={e => setMarket(Number(e.currentTarget.value))}>
          {MARKET_EVENTS.map((event, i) => <option key={event.id} value={i}>{event.name[1]}</option>)}
        </select>
        <TriggerButton label="Trigger market event" reason={marketReason} change={s => triggerMarket(s, MARKET_EVENTS[market])} />
        <TriggerButton label="Clear market effects" reason={earthReason} change={clearMarketEffects} />
      </div>

      <div class="debug-row">
        <select aria-label={TEXT.story} value={story} onChange={e => setStory(Number(e.currentTarget.value))}>
          {STORY.map((message, i) => <option key={message.id} value={i}>{message.from[1]} ({message.id})</option>)}
        </select>
        <TriggerButton label="Show story message" change={s => triggerStory(s, STORY[story])} />
        <TriggerButton label="Mark all stories unseen" change={resetStory} />
      </div>

      <div class="debug-row">
        <TriggerButton label="New special order" reason={marketReason} change={triggerOrder} />
        <TriggerButton label="New daily order" reason={dailyReason} change={s => triggerDailyOrder(s, localDay())} />
      </div>
      <div class="debug-row">
        <input aria-label={TEXT.streak} type="number" min="0" step="1" value={streak}
          onInput={e => setStreak(e.currentTarget.value)} />
        <TriggerButton label="Set daily streak" reason={dailyReason ?? (validStreak ? undefined : 'Enter a whole number of zero or more.')}
          change={s => setDailyStreak(s, streakValue)} />
      </div>

      <div class="debug-row">
        <select aria-label={TEXT.weekly} value={selectedChallenge ?? ''} disabled={!selectedChallenge}
          onChange={e => setChallenge(e.currentTarget.value)}>
          {!selectedChallenge && <option value="">{TEXT.noChallenges}</option>}
          {ids.map(id => <option key={id} value={id}>{WEEKLY_CHALLENGE[id].name[1]}</option>)}
        </select>
        <TriggerButton label="Reroll weekly challenges" reason={weeklyReason} change={s => rerollWeekly(s, localDay())} />
        <TriggerButton label="Complete weekly challenge" reason={weeklyReason ?? (selectedChallenge ? undefined : TEXT.noChallenges)}
          change={s => { if (selectedChallenge) completeWeekly(s, selectedChallenge); }} />
      </div>

      <div class="debug-row">
        <select aria-label={TEXT.calendarEvent} value="" onChange={e => {
          const event = CALENDAR.find(candidate => candidate.id === e.currentTarget.value);
          if (event) setDate(formatCalendarDay(nextCalendarDay(event, localDay())));
          e.currentTarget.value = '';
        }}>
          <option value="" disabled>{TEXT.pickCalendarEvent}</option>
          {CALENDAR.map(event => <option key={event.id} value={event.id}>{event.name[1]}</option>)}
        </select>
        <input aria-label={TEXT.calendarDate} type="date" min="1970-01-02" max="9999-12-31" value={date}
          onInput={e => setDate(e.currentTarget.value)} />
        <TriggerButton label="Override today" reason={earthReason ?? (day === null ? 'Enter a valid calendar date.' : undefined)}
          change={s => { if (day !== null) overrideToday(s, day); }} />
      </div>
      <p class="hint">{TEXT.pastDateHint}
        {active.length > 0 && ` Selected date: ${active.map(event => event.name[1]).join(', ')}.`}</p>

      <div class="debug-row">
        <TriggerButton label="Breakdown now" reason={earthReason ?? (!state.breakdownUnlocked ? 'Requires three automatic printers.'
          : state.hasBreakdown ? 'Repair the current breakdown first.' : undefined)} change={triggerBreakdown} />
        <TriggerButton label="Empty filament" reason={filamentReason} change={emptyFilament} />
        <TriggerButton label="Low filament warning" reason={filamentReason ?? (state.canWarnLow ? undefined : 'Printing rate is too low.')}
          change={triggerLowFilament} />
        <TriggerButton label="Offer loan" reason={filamentReason ?? (state.loanOutstanding ? 'Repay the current loan first.' : undefined)}
          change={triggerLoan} />
        <TriggerButton label="Offer belt survey" reason={!state.surveyUnlocked ? 'Requires the final Space goal.'
          : state.surveyRemaining ? undefined : 'No more surveys on this belt.'} change={triggerBeltSurvey} />
      </div>

      <div class="debug-row">
        <select aria-label={TEXT.noteKind} value={note} onChange={e => setNote(e.currentTarget.value as NotificationKind)}>
          {NOTE_KINDS.map(kind => <option key={kind} value={kind}>{NOTE_LABELS[kind]}</option>)}
        </select>
        <button type="button" class="pbtn" onClick={() => pushNote({
          ...NOTIFICATION_KINDS[note], title: `Test note: ${NOTE_LABELS[note]}`, body: 'Sent from the debug menu.',
        })}>{TEXT.pushNote}</button>
      </div>
    </section>
  );
}
