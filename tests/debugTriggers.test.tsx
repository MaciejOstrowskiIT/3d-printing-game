// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, expect, it, vi } from 'vitest';
import { MARKET_EVENTS } from '../src/content/events';
import { STORY } from '../src/content/story';
import { migrate, serialize } from '../src/core/save';
import { createState } from '../src/core/state';
import { Triggers } from '../src/ui/components/debug/Triggers';
import { Events } from '../src/ui/components/workshop/events';
import { prefs } from '../src/ui/i18n';
import { NOTIFICATION_KINDS, type NotificationKind } from '../src/ui/notifications';
import { clearAllNotes, game, inbox, loadDebugState, noteToasts } from '../src/ui/store';

afterEach(() => {
  cleanup();
  clearAllNotes();
  vi.useRealTimers();
});

it('opens the selected market offer in the real Workshop events panel', () => {
  loadDebugState({ ...createState(), goal: 3 });
  prefs.value = { lang: 'en', mute: true };
  render(<><Triggers /><Events panel /></>);
  const event = MARKET_EVENTS.find(entry => entry.id === 'clearance')!;
  fireEvent.change(screen.getByLabelText('Market event'), { target: { value: String(MARKET_EVENTS.indexOf(event)) } });
  fireEvent.click(screen.getByRole('button', { name: 'Trigger market event' }));
  expect(screen.getAllByText(event.name[1])).toHaveLength(2); // Picker option and live offer.
  expect(game.s.mev?.id).toBe(event.id);
  expect(screen.getByRole('button', { name: event.offer!.btn[1] })).toBeTruthy();
});

it('shows the chosen story in Space and explains why Workshop triggers are disabled', () => {
  loadDebugState({ ...createState(), ph: 2 });
  prefs.value = { lang: 'en', mute: true };
  render(<><Triggers /><Events /></>);
  const offer = screen.getByRole<HTMLButtonElement>('button', { name: 'Trigger market event' });
  expect(offer.disabled).toBe(true);
  expect(document.getElementById(offer.getAttribute('aria-describedby')!)?.textContent).toBe('Requires the Workshop phase.');

  fireEvent.change(screen.getByLabelText('Story message'), { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Show story message' }));
  expect(screen.getByText(STORY[1].text[1])).toBeTruthy();
});

it.each(Object.keys(NOTIFICATION_KINDS) as NotificationKind[])('pushes one %s test note and keeps the save valid', kind => {
  vi.useFakeTimers();
  loadDebugState(createState());
  const before = serialize(game.s, 0);
  render(<Triggers />);
  fireEvent.change(screen.getByLabelText('Test note kind'), { target: { value: kind } });
  fireEvent.click(screen.getByRole('button', { name: 'Push test note' }));
  expect(inbox.value).toHaveLength(1);
  expect(inbox.value[0]).toMatchObject(NOTIFICATION_KINDS[kind]);
  expect(noteToasts.value).toEqual(inbox.value);
  const after = serialize(game.s, 0);
  expect(after).toBe(before);
  expect(() => migrate(JSON.parse(after))).not.toThrow();
});
