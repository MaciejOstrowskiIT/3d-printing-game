// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createState, type GameState } from '../src/core/state';
import { NOTE_TARGETS, type NoteTarget } from '../src/ui/noteTargets';
import { notifications } from '../src/ui/notifications';
import { act, clearAllNotes, game, inbox, loadDebugState, noteToasts, pushNote } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();
afterEach(() => clearAllNotes());

const order = { n: 20, got: 0, time: 100, left: 100, offer: 30, acc: false, c: 1, pay: 120 };
const shop = (over: Partial<GameState> = {}): GameState => ({ ...createState(), goal: 4, auto: 3, fil: 1e6, total: 1000, ...over });
const kinds = (s: GameState) => notifications(s).map(n => n.kind).sort();

describe('notifications()', () => {
  it.each([[1, 'filament:out', true], [100, 'filament:low', false]] as const)(
    'targets the Filament panel with %i grams left',
    (fil, id, urgent) => {
      expect(notifications(shop({ fil }))).toEqual([{ id, kind: 'filament', urgent, target: 'filament' }]);
    },
  );

  it('assigns targets to order, daily and filament notifications', () => {
    const dord = { day: 3, n: 10, pay: 5, c: 0, done: false };
    const items = notifications(shop({ ord: order, dday: 3, today: 3, dord, fil: 1 }));
    expect(items.map(({ kind, target }) => [kind, target])).toEqual([
      ['filament', 'filament'], ['order', 'orders'], ['daily', 'orders'],
    ]);
  });

  it('lists what wants attention and nothing else', () => {
    expect(notifications(shop())).toEqual([]);
    expect(kinds(shop({ msg: 'mum' }))).toEqual(['story']);
    expect(kinds(shop({ ord: { ...order }, brk: 0.3, mev: { id: 'viral', offer: 10, cost: 50 } as never }))).toEqual(['breakdown', 'market', 'order']);
    expect(kinds(shop({ fil: 1 }))).toEqual(['filament']);
  });

  it('keeps the id of an order when it is accepted, so it does not toast twice', () => {
    const offered = notifications(shop({ ord: { ...order } }))[0];
    const accepted = notifications(shop({ ord: { ...order, acc: true } }))[0];
    expect(accepted.id).toBe(offered.id);
    expect(offered.urgent).toBe(true);
    expect(accepted.urgent).toBe(false);
  });

  it('ignores a delivered order of the day and, in space, everything but messages', () => {
    const dord = { day: 3, n: 10, pay: 5, c: 0, done: true };
    expect(notifications(shop({ dday: 3, today: 3, dord }))).toEqual([]);
    expect(kinds(shop({ dday: 3, today: 3, dord: { ...dord, done: false } }))).toEqual(['daily']);
    expect(kinds(shop({ ph: 2, msg: 'mum', brk: 0.5, ord: { ...order } }))).toEqual(['story']);
  });
});

describe('notification targets', () => {
  const targets = {
    orders: true, filament: true, repair: true, market: true, story: true, research: true, power: true, achievements: true,
    sales: true, printers: true, marketing: true, racks: true, space: true, surveys: true,
  } satisfies Record<NoteTarget, true>;

  it.each(Object.keys(targets) as NoteTarget[])('resolves %s to an action and two labels', target => {
    expect(NOTE_TARGETS[target].go).toBeTypeOf('function');
    expect(NOTE_TARGETS[target].label).toEqual([expect.stringMatching(/\S/), expect.stringMatching(/\S/)]);
    expect(NOTE_TARGETS[target].short).toEqual([expect.stringMatching(/\S/), expect.stringMatching(/\S/)]);
  });
});

describe('notification centre in the HUD', () => {
  it('counts what is open and shows the live story in both the HUD and Workshop', () => {
    const c = renderHealthyApp(shop({ msg: 'mum', ord: { ...order } }), 'en');
    expect(c.querySelector('.workshop-layout .events')).toBeNull();
    const bell = c.querySelector<HTMLElement>('.hud-notif .chip')!;
    expect(bell.textContent).toContain('2');
    for (const name of ['pointerenter', 'PointerEnter']) { // jsdom keeps Preact's camel-cased event name
      const e = new Event(name); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); fireEvent(bell, e);
    }
    const panel = c.querySelector('.hud-pop.pop-notif')!;
    expect(panel.textContent).toContain('Notifications');
    // Orders get a short entry that leads to the Orders card at the top of the Workshop, not a full card.
    expect(panel.querySelector('.orders-link')?.textContent).toContain('Show');
    expect(panel.querySelector('.ord-row')).toBeNull();
    expect(c.querySelector('.workshop-layout > .orders-card')).not.toBeNull();
    expect(panel.querySelector('.ev.story')).not.toBeNull();
    fireEvent.click([...panel.querySelectorAll('button')].find(b => b.textContent === 'OK')!);
    return waitFor(() => expect(c.querySelector('.ev.story')).toBeNull());
  });

  it('says so when nothing is open', () => {
    const c = renderHealthyApp(shop(), 'en');
    fireEvent.click(c.querySelector('.hud-notif .chip')!);
    expect(c.querySelector('.hud-pop.pop-notif')?.textContent).toContain('No notifications');
    expect(c.querySelector('.hud-notif .chip')!.textContent).toContain('0');
  });

  it('shows a toast when something new arrives, but not for what was already open on load', async () => {
    const c = renderHealthyApp(shop({ msg: 'mum' }), 'en');
    expect(c.querySelector('.note-toast')).toBeNull();
    loadDebugState(structuredClone(shop({ msg: 'mum', ord: { ...order } })));
    await waitFor(() => expect(c.querySelector('.hud .note-toasts .note-toast')?.textContent).toContain('New order'));
  });
});

/** jsdom has no pointer events and Preact keeps the camel-cased name there, so send both spellings. */
function pointer(el: Element, type: 'Down' | 'Move' | 'Up', x: number) {
  for (const name of [`pointer${type.toLowerCase()}`, `Pointer${type}`]) {
    const e = new Event(name, { bubbles: true });
    Object.defineProperties(e, { clientX: { value: x }, pointerId: { value: 1 }, pointerType: { value: 'touch' } });
    fireEvent(el, e);
  }
}

describe('toasts and the notification inbox', () => {
  const arrive = async (c: Element) => {
    loadDebugState(structuredClone(shop({ msg: 'mum' })));
    await waitFor(() => expect(c.querySelector('.note-toast')).not.toBeNull());
  };

  it.each([
    ['en', true, 'Ran out · Auto-buy is on'],
    ['pl', true, 'Skończył się · Automatyczny zakup jest włączony'],
    ['en', false, 'Ran out'],
  ] as const)('uses the %s warning copy with auto-buy set to %s', async (lang, autobuy, body) => {
    const c = renderHealthyApp(shop(), lang);
    loadDebugState(shop({ fil: 1, done: ['dysza', 'autobuy'], amOn: { autobuy } }));
    await waitFor(() => expect(c.querySelector('.note-toast b')?.textContent).toBe(body));
  });

  it('takes a filament toast to the purchase action via its action button', async () => {
    const c = renderHealthyApp(shop(), 'en');
    loadDebugState(shop({ fil: 1, zl: 1000 }));
    const open = await waitFor(() => {
      const el = c.querySelector<HTMLButtonElement>('.note-toast .note-toast-open');
      expect(el?.textContent).toContain('Filament');
      return el!;
    });
    expect(open.tagName).toBe('BUTTON');
    const go = vi.spyOn(NOTE_TARGETS.filament, 'go');
    try {
      fireEvent.click(open);
      expect(go).toHaveBeenCalledOnce();
    } finally {
      go.mockRestore();
    }
    await waitFor(() => {
      const buy = c.querySelector('.pop-fil .pop-buy button');
      expect(buy).not.toBeNull();
      expect(document.activeElement).toBe(buy);
    });
    expect(noteToasts.value).toHaveLength(0);
    expect(inbox.value).toHaveLength(1);
  });

  it('focuses the buy group when all purchases are disabled and keeps the inbox entry until dismissed', async () => {
    const c = renderHealthyApp(shop({ fil: 1, zl: 0 }), 'en');
    const bell = c.querySelector('.hud-notif .chip')!;
    fireEvent.click(bell);
    const row = c.querySelector('.notif-list li')!;
    const action = row.querySelector<HTMLButtonElement>('button[aria-label="Open Filament"]')!;
    action.focus();
    fireEvent.click(action);
    await waitFor(() => {
      expect(c.querySelector('.pop-notif')).toBeNull();
      const buyGroup = c.querySelector('.pop-fil .pop-buy[aria-label="Buy filament"]');
      expect(buyGroup?.querySelectorAll('button:disabled')).toHaveLength(3);
      expect(document.activeElement).toBe(buyGroup);
    });
    expect(inbox.value).toHaveLength(1);
    fireEvent.click(bell);
    fireEvent.click(c.querySelector('.notif-list .notif-clear')!);
    expect(inbox.value).toHaveLength(0);
  });

  it.each([['en', 'Open Filament'], ['pl', 'Otwórz filament']] as const)(
    'opens Filament from a recovered warning in the %s inbox',
    async (lang, label) => {
      const c = renderHealthyApp(shop({ fil: 1, zl: 1000, auto: 0 }), lang);
      expect(inbox.value).toHaveLength(1);
      expect(act('spool:pla')).toBe(true);
      expect(notifications(game.s)).toEqual([]);
      fireEvent.click(c.querySelector('[data-pop="notif"]')!);
      expect(c.querySelector('.notif-panel .ev')).toBeNull();
      fireEvent.click(c.querySelector(`.notif-list button[aria-label="${label}"]`)!);
      await waitFor(() => {
        expect(c.querySelector('.pop-fil .pop-fil-now')).not.toBeNull();
        const buy = c.querySelector<HTMLButtonElement>('.pop-fil .pop-buy button');
        expect(buy?.disabled).toBe(false);
        expect(document.activeElement).toBe(buy);
      });
    },
  );

  it('takes an order inbox entry to the Orders card', async () => {
    const c = renderHealthyApp(shop({ ord: order, tab: 'r' }), 'en');
    fireEvent.click(c.querySelector('.hud-notif .chip')!);
    fireEvent.click(c.querySelector('.notif-list button[aria-label="Open Orders"]')!);
    await waitFor(() => {
      expect(c.querySelector('.pop-notif')).toBeNull();
      const card = c.querySelector('.orders-card');
      expect(card).not.toBeNull();
      expect(document.activeElement).toBe(card);
    });
    expect(inbox.value).toHaveLength(1);
  });

  it('renders a short pill label in toasts while keeping the full action phrase for screen readers and tooltips', async () => {
    const c = renderHealthyApp(shop(), 'pl');
    pushNote({ icon: '🔓', title: 'Odblokowano: Drzewko rozwoju', body: 'Zakładka Rozwój — pierwsze ulepszenia', target: 'research' });
    const open = await waitFor(() => {
      const el = c.querySelector<HTMLButtonElement>('.note-toast .note-toast-open');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(open.getAttribute('title')).toBe('Otwórz zakładkę Rozwój');
    const pill = open.querySelector('.note-toast-go')!;
    // The visible pill text is part of the accessible name; the long phrase is the description.
    expect(pill.textContent).toBe('Rozwój');
    expect(open.textContent).toContain('Rozwój');
    const description = c.querySelector(`#${open.getAttribute('aria-describedby')}`);
    expect(description?.textContent).toBe('Otwórz zakładkę Rozwój');
  });

  it('opens the inbox and clears the toast for a notification without a target', async () => {
    const c = renderHealthyApp(shop(), 'en');
    pushNote({ icon: '🔓', title: 'Unlocked', body: 'New market events' });
    const open = await waitFor(() => {
      const el = c.querySelector('.note-toast .note-toast-open');
      expect(el).not.toBeNull();
      return el!;
    });
    fireEvent.click(open);
    await waitFor(() => expect(c.querySelector('.pop-notif .notif-list li')).not.toBeNull());
    expect(noteToasts.value).toHaveLength(0);
    expect(inbox.value).toHaveLength(1);
  });

  it('announces the first toast in an always-mounted live region and dismisses toasts via button without navigating', async () => {
    const c = renderHealthyApp(shop({ tab: 'w' }), 'en');
    const announcer = c.querySelector('.note-toast-announcer[aria-live="polite"]')!;
    expect(announcer).not.toBeNull();
    expect(announcer.textContent).toBe('');

    pushNote({ icon: '🔧', title: 'Printer breakdown', body: 'A printer broke down', target: 'repair' });
    const dismiss = await waitFor(() => {
      const el = c.querySelector<HTMLButtonElement>('.note-toast .note-toast-dismiss');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(c.querySelector('.note-toasts')?.getAttribute('aria-live')).toBeNull();
    expect(c.querySelector('.note-toast-announcer[aria-live="polite"]')).toBe(announcer);
    await waitFor(() => expect(announcer.textContent).toBe('Printer breakdown: A printer broke down'));
    expect(dismiss.getAttribute('aria-label')).toBe('Dismiss notification');

    fireEvent.click(dismiss);
    await waitFor(() => expect(c.querySelector('.note-toast')).toBeNull());
    expect(c.querySelector('.hud-pop')).toBeNull();
    expect(game.s.tab).toBe('w');
    expect(inbox.value).toHaveLength(1);
    expect(announcer.textContent).toBe('Printer breakdown: A printer broke down');
  });

  it('swiping a toast away hides only the toast; the notification stays in the panel until cleared there', async () => {
    const c = renderHealthyApp(shop(), 'en');
    await arrive(c);
    expect(inbox.value).toHaveLength(1);
    const toast = c.querySelector('.note-toast')!;
    pointer(toast, 'Down', 200); pointer(toast, 'Move', 330); pointer(toast, 'Up', 330);
    await waitFor(() => expect(c.querySelector('.note-toast')).toBeNull());
    expect(inbox.value).toHaveLength(1);
    expect(c.querySelector('.hud-notif .chip')!.textContent).toContain('1');

    fireEvent.click(c.querySelector('.hud-notif .chip')!);
    const panel = c.querySelector('.hud-pop.pop-notif')!;
    expect(panel.querySelectorAll('.notif-list li')).toHaveLength(1);
    fireEvent.click(panel.querySelector('.notif-clear')!);
    await waitFor(() => expect(inbox.value).toHaveLength(0));
    expect(c.querySelector('.hud-notif .chip')!.textContent).toContain('0');
  });

  it('a short drag does not hide the toast, and Clear all empties the panel', async () => {
    const c = renderHealthyApp(shop(), 'en');
    await arrive(c);
    const toast = c.querySelector('.note-toast')!;
    pointer(toast, 'Down', 200); pointer(toast, 'Move', 230); pointer(toast, 'Up', 230);
    expect(c.querySelector('.note-toast')).not.toBeNull();
    loadDebugState(structuredClone(shop({ msg: 'mum', ord: { ...order } })));
    await waitFor(() => expect(inbox.value.length).toBeGreaterThan(0)); // loading a state starts a fresh inbox
    fireEvent.click(c.querySelector('.hud-notif .chip')!);
    fireEvent.click([...c.querySelectorAll('.notif-panel button')].find(b => b.textContent === 'Clear all')!);
    await waitFor(() => expect(inbox.value).toHaveLength(0));
  });
  it('keeps the rows in place while the panel is open: new ones wait behind the New button (#575)', async () => {
    const c = renderHealthyApp(shop(), 'en');
    clearAllNotes();
    fireEvent.click(c.querySelector('.hud-notif .chip')!);
    const panel = () => c.querySelector('.hud-pop.pop-notif')!;
    const rows = () => [...panel().querySelectorAll('.notif-list li b')].map(b => b.textContent);
    // An empty panel has nothing to push: the first arrival shows right away.
    pushNote({ icon: '📦', title: 'First', body: 'First' });
    await waitFor(() => expect(rows()).toEqual(['First']));
    expect(panel().querySelector('.notif-show-new')).toBeNull();
    pushNote({ icon: '📦', title: 'Second', body: 'Second' });
    pushNote({ icon: '📦', title: 'Third', body: 'Third' });
    await waitFor(() => expect(panel().querySelector('.notif-show-new')?.textContent).toBe('New: 2'));
    expect(rows()).toEqual(['First']);
    expect(c.querySelector('.hud-notif .chip')!.textContent).toContain('3');
    fireEvent.click(panel().querySelector('.notif-show-new')!);
    await waitFor(() => expect(rows()).toEqual(['Third', 'Second', 'First']));
    expect(panel().querySelector('.notif-show-new')).toBeNull();
  });

  it('keeps Needs attention in place while the panel is open: a handled card leaves a placeholder, a new one waits (#575)', async () => {
    // jsdom has no layout: every card slot measures 120 px, and the observer reports at once.
    vi.stubGlobal('ResizeObserver', class { constructor(private cb: () => void) {} observe() { this.cb(); } disconnect() {} });
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { height: this.classList.contains('hold-in') ? 120 : 0, top: 0, bottom: 0, left: 0, right: 0, width: 0, x: 0, y: 0 } as DOMRect;
    });
    try {
      const c = renderHealthyApp(shop({ msg: 'mum' }), 'en');
      pushNote({ icon: '📦', title: 'Old', body: 'Old' });
      fireEvent.click(c.querySelector('.hud-notif .chip')!);
      const panel = () => c.querySelector('.hud-pop.pop-notif')!;
      const newNow = () => panel().querySelector('.notif-now-head .notif-show-new');
      expect(panel().querySelector('.ev.story')).not.toBeNull();
      fireEvent.click([...panel().querySelectorAll('button')].find(b => b.textContent === 'OK')!);
      await waitFor(() => expect(panel().querySelector('.ev-held')?.textContent).toBe('No longer needed'));
      expect(panel().querySelector<HTMLElement>('.ev-held')!.style.height).toBe('120px');
      // An order that arrives meanwhile is rendered hidden and waits behind the New button of Needs attention.
      loadDebugState(structuredClone(shop({ ord: { ...order } })));
      await waitFor(() => expect(newNow()?.textContent).toBe('New: 1'));
      expect(panel().querySelector('.orders-link')?.closest('[hidden]')).not.toBeNull();
      fireEvent.click(newNow()!);
      await waitFor(() => expect(panel().querySelector('.orders-link')?.closest('[hidden]')).toBeNull());
      expect(panel().querySelector('.ev-held')).toBeNull();
      expect(newNow()).toBeNull();
    } finally {
      rect.mockRestore();
      vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    }
  });
});
