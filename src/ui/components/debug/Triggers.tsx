import { useState } from 'preact/hooks';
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
import { Card, Command } from './Command';

const COPY = {
  marketEvents: 'Market events',
  storyMessages: 'Story messages',
  orders: 'Orders',
  activeOverride: 'Active override:',
  eventsOnSelectedDate: 'Events on selected date:',
  testNotifications: 'Test notifications',
};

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

function TriggerButton({ id, group, label, reason, field, change, primary }: {
  id: string;
  group: string;
  label: string;
  reason?: string;
  field?: string;
  change: (s: GameState) => void;
  primary?: boolean;
}) {
  return <Command id={`events.${id}`} view="events" category={group} label={label}
    unavailableReason={reason} field={field} primary={primary} execute={() => debugEdit(change)} />;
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

  const calendarGroup = 'Calendar override';
  const failureGroup = 'Failures & offers';
  const challengesGroup = 'Streaks & challenges';
  const override = state.today && state.today !== localDay() ? formatCalendarDay(state.today) : undefined;
  const [calendar, setCalendar] = useState('');

  return <div class="debug-cols">
    <div class="debug-stack">
      <Card title={COPY.marketEvents}>
        <div class="debug-row">
          <select id="debug-market" aria-label={TEXT.market} value={market} onChange={e => setMarket(Number(e.currentTarget.value))}>
            {MARKET_EVENTS.map((event, i) => <option key={event.id} value={i}>{event.name[1]}</option>)}
          </select>
          <TriggerButton id="market" group="Market" label="Trigger market event" primary reason={marketReason}
            field="debug-market" change={s => triggerMarket(s, MARKET_EVENTS[market])} />
        </div>
        <TriggerButton id="clear-market" group="Market" label="Clear market effects" reason={earthReason} change={clearMarketEffects} />
      </Card>
      <Card title={COPY.storyMessages}>
        <div class="debug-row">
          <select id="debug-story" aria-label={TEXT.story} value={story} onChange={e => setStory(Number(e.currentTarget.value))}>
            {STORY.map((message, i) => <option key={message.id} value={i}>{message.from[1]} ({message.id})</option>)}
          </select>
          <TriggerButton id="story" group="Story" label="Show story message" primary field="debug-story"
            change={s => triggerStory(s, STORY[story])} />
        </div>
        <TriggerButton id="reset-story" group="Story" label="Mark all stories unseen" change={resetStory} />
      </Card>
      <Card title={COPY.orders}>
        <div class="debug-row">
          <TriggerButton id="order" group="Orders" label="New special order" reason={marketReason} change={triggerOrder} />
          <TriggerButton id="daily" group="Orders" label="New daily order" reason={dailyReason} change={s => triggerDailyOrder(s, localDay())} />
        </div>
      </Card>
      <Card title={challengesGroup}>
        <div class="debug-row">
          <input id="debug-streak" aria-label={TEXT.streak} type="number" min="0" step="1" value={streak}
            onInput={e => setStreak(e.currentTarget.value)} />
          <TriggerButton id="streak" group={challengesGroup} label="Set daily streak" field="debug-streak"
            reason={dailyReason ?? (validStreak ? undefined : 'Enter a whole number of zero or more.')}
            change={s => setDailyStreak(s, streakValue)} />
        </div>
        <div class="debug-row">
          <select id="debug-weekly" aria-label={TEXT.weekly} value={selectedChallenge ?? ''} disabled={!selectedChallenge}
            onChange={e => setChallenge(e.currentTarget.value)}>
            {!selectedChallenge && <option value="">{TEXT.noChallenges}</option>}
            {ids.map(id => <option key={id} value={id}>{WEEKLY_CHALLENGE[id].name[1]}</option>)}
          </select>
          <TriggerButton id="reroll-weekly" group={challengesGroup} label="Reroll weekly challenges" reason={weeklyReason}
            change={s => rerollWeekly(s, localDay())} />
        </div>
        <TriggerButton id="complete-weekly" group={challengesGroup} label="Complete weekly challenge"
          field="debug-weekly" reason={weeklyReason ?? (selectedChallenge ? undefined : TEXT.noChallenges)}
          change={s => { if (selectedChallenge) completeWeekly(s, selectedChallenge); }} />
      </Card>
    </div>
    <div class="debug-stack">
      <Card title={calendarGroup}>
        <div class="debug-row">
          <select aria-label={TEXT.calendarEvent} value={calendar} onChange={e => {
            const event = CALENDAR.find(candidate => candidate.id === e.currentTarget.value);
            if (event) {
              setCalendar(event.id);
              setDate(formatCalendarDay(nextCalendarDay(event, localDay())));
            }
          }}>
            <option value="" disabled>{TEXT.pickCalendarEvent}</option>
            {CALENDAR.map(event => <option key={event.id} value={event.id}>{event.name[1]}</option>)}
          </select>
          <input id="debug-calendar-date" aria-label={TEXT.calendarDate} type="date" min="1970-01-02" max="9999-12-31" value={date}
            onInput={e => { setCalendar(''); setDate(e.currentTarget.value); }} />
        </div>
        <TriggerButton id="calendar" group={calendarGroup} label="Override today" primary field="debug-calendar-date"
          reason={earthReason ?? (day === null ? 'Enter a valid calendar date.' : undefined)}
          change={s => { if (day !== null) overrideToday(s, day); }} />
        <p class="debug-hint">{COPY.activeOverride} {override ?? 'None'}. {TEXT.pastDateHint}</p>
        {active.length > 0 && <p class="debug-hint">{COPY.eventsOnSelectedDate} {active.map(event => event.name[1]).join(', ')}.</p>}
      </Card>
      <Card title={failureGroup}>
        <div class="debug-row">
          <TriggerButton id="breakdown" group={failureGroup} label="Breakdown now"
            reason={earthReason ?? (!state.breakdownUnlocked ? 'Requires three automatic printers.'
              : state.hasBreakdown ? 'Repair the current breakdown first.' : undefined)} change={triggerBreakdown} />
          <TriggerButton id="empty-filament" group={failureGroup} label="Empty filament" reason={filamentReason} change={emptyFilament} />
          <TriggerButton id="low-filament" group={failureGroup} label="Low filament warning"
            reason={filamentReason ?? (state.canWarnLow ? undefined : 'Printing rate is too low.')} change={triggerLowFilament} />
          <TriggerButton id="loan" group={failureGroup} label="Offer loan"
            reason={filamentReason ?? (state.loanOutstanding ? 'Repay the current loan first.' : undefined)} change={triggerLoan} />
          <TriggerButton id="survey" group={failureGroup} label="Offer belt survey"
            reason={!state.surveyUnlocked ? 'Requires the final Space goal.' : state.surveyRemaining ? undefined : 'No more surveys on this belt.'}
            change={triggerBeltSurvey} />
        </div>
      </Card>
      <Card title={COPY.testNotifications}>
        <div class="debug-row">
          <select id="debug-note" aria-label={TEXT.noteKind} value={note} onChange={e => setNote(e.currentTarget.value as NotificationKind)}>
            {NOTE_KINDS.map(kind => <option key={kind} value={kind}>{NOTE_LABELS[kind]}</option>)}
          </select>
          <Command id="events.note" view="events" category="Notifications" label={TEXT.pushNote} field="debug-note"
            execute={() => { pushNote({ ...NOTIFICATION_KINDS[note], title: `Test note: ${NOTE_LABELS[note]}`, body: 'Sent from the debug menu.' }); }} />
        </div>
      </Card>
    </div>
  </div>;
}
