// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GOALS } from '../src/content/goals';
import { createState, type GameState } from '../src/core/state';
import { installGoalUnlocks } from '../src/ui/goalUnlocks';
import { setPrefs } from '../src/ui/i18n';
import { NOTE_TARGETS, type NoteTarget } from '../src/ui/noteTargets';
import { notifications } from '../src/ui/notifications';
import { clearAllNotes, inbox, loadDebugState, stepDebugState } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();
afterEach(clearAllNotes);

const shop = (over: Partial<GameState> = {}): GameState => ({
  ...createState(), goal: 5, total: 700, fil: 1e6, zl: 1e5, ...over,
});
const offer = { id: 'clearance', offer: 15, cost: 50 };

function openInboxLink(container: Element, target: NoteTarget) {
  fireEvent.click(container.querySelector('.hud-notif .chip')!);
  const links = [...container.querySelectorAll('.notif-list .notif-go')];
  const link = links.find(el => el.getAttribute('aria-label') === NOTE_TARGETS[target].label[1]);
  expect(link).toBeDefined();
  fireEvent.click(link!);
}

describe.each(['desktop', 'phone'])('%s notification destinations', layout => {
  const phone = layout === 'phone';

  function renderShop(state: GameState) {
    vi.stubGlobal('matchMedia', (media: string) => ({
      media, matches: ['(prefers-reduced-motion: reduce)', phone ? '(max-width: 820px)' : '(min-width: 821px)'].includes(media),
      addEventListener() {}, removeEventListener() {},
    }));
    return renderHealthyApp(state, 'en');
  }

  it.each([
    ['repair', { brk: 0.3 }, 'Repair'],
    ['market', { mev: offer }, 'Buy'],
    ['story', { msg: 'mum' }, 'OK'],
  ] as const)('opens the %s card in the notification panel from a received notification', async (target, state, action) => {
    const c = renderShop(shop({ tab: 'r', ...state }));
    openInboxLink(c, target);
    await waitFor(() => {
      const button = c.querySelector(`.hud-pop [data-note-destination="${target}"] button`);
      expect(button?.textContent).toBe(action);
      expect(document.activeElement).toBe(button);
    });
    // The Workshop page itself carries no such card, so it never moves when one arrives.
    expect(c.querySelector(`#main-panel [data-note-destination="${target}"]`)).toBeNull();
  });

  it('links a new low-power toast to the solar panel purchase', async () => {
    const c = renderShop(shop({ tab: 'r', farmOn: true }));
    expect(notifications(shop({ farmOn: true, farm: 1 }))).toEqual([]);
    loadDebugState(shop({ tab: 'r', farmOn: true, farm: 4 }));
    const toast = await waitFor(() => {
      expect(inbox.value[0]?.target).toBe('power');
      const el = c.querySelector('.note-toast .note-toast-open');
      expect(el?.textContent).toContain('Power');
      return el!;
    });
    fireEvent.click(toast);
    await waitFor(() => expect(document.activeElement).toBe(c.querySelector('[data-note-destination="power"] .buy')));
  });

  it('focuses the Power panel when the warning chip is used and the purchase is unavailable', async () => {
    const c = renderShop(shop({ tab: 'r', farmOn: true, farm: 4, zl: 0 }));
    const chip = c.querySelector('button.chip.warn')!;
    expect(chip.textContent).toContain('Open Power');
    fireEvent.click(chip);
    await waitFor(() => expect(document.activeElement).toBe(c.querySelector('[data-note-destination="power"]')));
  });

  it.each([
    ['power', '[data-note-destination="power"]', '[data-note-destination="power"]'],
    ['printers', '.workshop-production', '.printer-investment'],
    ['marketing', '.workshop-production', '.marketing-investment'],
  ] as const)('opens a collapsed card and focuses the %s destination', async (target, card, selector) => {
    const c = renderShop(shop({ farmOn: true }));
    setPrefs({ workshopAccordion: true });
    const toggle = await waitFor(() => {
      const button = c.querySelector(`${card} .fold-btn`)!;
      expect(button).not.toBeNull();
      return button;
    });
    if (toggle.getAttribute('aria-expanded') === 'true') fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    NOTE_TARGETS[target].go();
    await waitFor(() => {
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(document.activeElement === c.querySelector(`${selector} .buy`)).toBe(true);
    });
  });

  it('keeps the daily order link on the Orders card', async () => {
    const dord = { day: 3, n: 10, pay: 5, c: 0, done: false };
    const c = renderShop(shop({ tab: 'r', dday: 3, today: 3, dord }));
    openInboxLink(c, 'orders');
    await waitFor(() => {
      expect(c.querySelector('.hud-pop')).toBeNull();
      expect(document.activeElement).toBe(c.querySelector('.orders-card'));
    });
  });

  it.each([
    [0, { total: 10, tab: 'w' }, 'sales', 'dialog[open] .workshop-sales h2'],
    [4, { total: 500, tab: 'w' }, 'research', '[data-note-destination="research"] button:enabled'],
    [16, { ph: 2, done: ['replik'], tab: 'r', inv: 1e6 }, 'space', '.space-belt .buy:enabled'],
  ] satisfies [number, Partial<GameState>, NoteTarget, string][])('uses the unlock destination declared by goal %s', async (goal, state, target, control) => {
    const c = renderShop(shop({ ...state, goal }));
    const stop = installGoalUnlocks();
    try {
      stepDebugState(0.01);
      const toast = await waitFor(() => {
        expect(inbox.value).toContainEqual(expect.objectContaining({ target, body: GOALS[goal].u![1] }));
        const el = [...c.querySelectorAll('.note-toast .note-toast-open')].find(el => el.textContent?.includes(GOALS[goal].u![1]));
        expect(el).toBeDefined();
        return el!;
      });
      fireEvent.click(toast);
      await waitFor(() => {
        // Sales opens as a dialog for the main model (jsdom has no showModal, so no autofocus to check).
        if (target === 'sales') expect(c.querySelector(control)?.textContent).toBe('Sales: Figurine');
        else expect(document.activeElement).toBe(c.querySelector(control));
      });
    } finally {
      stop();
    }
  });

  it('keeps an unlock about future market events in the inbox', async () => {
    const c = renderShop(shop({ goal: 5, done: ['dysza'] }));
    const stop = installGoalUnlocks();
    try {
      stepDebugState(0.01);
      const body = GOALS[5].u![1];
      const toast = await waitFor(() => {
        const el = [...c.querySelectorAll('.note-toast .note-toast-open')].find(el => el.textContent?.includes(body));
        expect(el).toBeDefined();
        return el!;
      });
      fireEvent.click(toast);
      await waitFor(() => expect(c.querySelector('.pop-notif .notif-list')?.textContent).toContain(body));
    } finally {
      stop();
    }
  });
});
