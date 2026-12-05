// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { BAL } from '../src/content/balance';
import { createState, type GameState } from '../src/core/state';
import type { Lang } from '../src/ui/i18n';
import { ordersFocus } from '../src/ui/components/workshop/orders';
import { clearAllNotes, game, loadDebugState } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();
beforeAll(() => { window.scrollTo = () => {}; }); // jsdom has no scrolling; the dock scrolls to the top
// jsdom has no modal dialogs: open/close just toggle the attribute.
HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
afterEach(() => { clearAllNotes(); ordersFocus.value = 0; });

const offer = { n: 1250, got: 0, time: 90, left: 90, offer: BAL.orderOffer, acc: false, c: 2, pay: 25000 };
const dord = { day: 20, n: 120, pay: 500, c: 1, done: false };
const shop = (over: Partial<GameState> = {}): GameState => ({
  ...createState(), goal: 4, auto: 3, fil: 1e6, total: 1000, ordT: 45, today: 20, dday: 20, dstreak: 2, dbest: 2, dord: { ...dord }, ...over,
});

/** Every state of both rows, with the texts that tell them apart (EN). */
const STATES: { name: string; state: Partial<GameState>; special: string; daily: string; text: string[] }[] = [
  { name: 'offer, daily to do', state: { ord: { ...offer } }, special: 'offer', daily: 'todo', text: ['Order from a café', 'waiting for your answer', 'Accept', 'Decline', 'streak day 3', 'in stock 0 / 120'] },
  { name: 'urgent offer', state: { ord: { ...offer, offer: 9 } }, special: 'offer', daily: 'todo', text: ['Order from a café', '0:09'] },
  { name: 'accepted, daily ready to ship', state: { ord: { ...offer, acc: true, got: 300, left: 60 }, inv: 500 }, special: 'accepted', daily: 'ready', text: ['in progress', 'Filled 300 of 1,250', 'Ship (120)'] },
  { name: 'empty, daily done', state: { ord: null, ordT: 45, dstreak: 3, dbest: 3, dord: { ...dord, done: true } }, special: 'empty', daily: 'done', text: ['Next client soon', 'The next offer comes in 0:45.', 'Shipped ✓ · next one tomorrow', 'streak day 3'] },
  { name: 'empty, no order of the day yet', state: { ord: null, ordT: 0, dord: null, dday: 0 }, special: 'empty', daily: 'none', text: ['A client will call soon.', 'The order of the day comes with the next day.'] },
];

/** A card button by its label (the icon next to it is decoration). */
const button = (c: Element, label: string) => [...c.querySelectorAll<HTMLButtonElement>('.orders-card button')].find(b => (b.querySelector('.ord-bl')?.textContent ?? b.textContent) === label)!;
/** Phone dock: switch the Workshop to its Sales view. */
const toSales = (c: Element) => fireEvent.click([...c.querySelectorAll('.dock button')].find(b => b.textContent === 'Sales')!);
const rows = (c: Element) => [...c.querySelectorAll<HTMLElement>('.orders-card .ord-row')];

describe('Orders card', () => {
  it('is the first thing in the Workshop once orders exist, and not before', () => {
    expect(renderHealthyApp(shop({ goal: 2, dord: null, dday: 0 }), 'en').querySelector('.orders-card')).toBeNull();
    const c = renderHealthyApp(shop(), 'en');
    const layout = c.querySelector('.workshop-layout')!;
    expect(layout.firstElementChild?.classList.contains('orders-card')).toBe(true);
    expect(c.querySelector('.orders-card h2')?.textContent).toContain('Orders');
  });

  for (const { name, state, special, daily, text } of STATES) {
    it(`renders ${name} with the same slots in both rows`, () => {
      const c = renderHealthyApp(shop(state), 'en');
      const [s, d] = rows(c);
      expect(rows(c)).toHaveLength(2);
      expect(s.dataset.state).toBe(special);
      expect(d.dataset.state).toBe(daily);
      for (const row of [s, d]) {
        // Same structure in every state, so the fixed-height row never reflows (sizes in 18-orders.css).
        expect([...row.children].map(e => e.className)).toEqual(['ord-ico', 'ord-main', 'ord-side', 'ord-act']);
        expect([...row.querySelector('.ord-main')!.children].map(e => e.className)).toEqual(['ord-l1', 'ord-l2 ord-long', 'ord-l2 ord-short', 'ord-meter']);
      }
      for (const t of text) expect(c.querySelector('.orders-card')!.textContent).toContain(t);
    });
  }

  it('marks an offer that is about to expire as urgent', () => {
    expect(rows(renderHealthyApp(shop({ ord: { ...offer, offer: 16 } }), 'en'))[0].classList.contains('urgent')).toBe(false);
    expect(rows(renderHealthyApp(shop({ ord: { ...offer, offer: 15 } }), 'en'))[0].classList.contains('urgent')).toBe(true);
    expect(rows(renderHealthyApp(shop({ ord: { ...offer, acc: true, left: 5 } }), 'en'))[0].classList.contains('urgent')).toBe(false);
  });

  it('accepts, declines and ships from the card', async () => {
    const c = renderHealthyApp(shop({ ord: { ...offer, c: 3 }, mdls: ['fig', 'helmet'], inv: 500 }), 'en');
    fireEvent.click(button(c, 'Accept'));
    await waitFor(() => expect(rows(c)[0].dataset.state).toBe('accepted'));
    expect(game.s.ord?.acc).toBe(true);
    fireEvent.click(button(c, 'Ship (120)'));
    await waitFor(() => expect(rows(c)[1].dataset.state).toBe('done'));

    loadDebugState(structuredClone(shop({ ord: { ...offer } })));
    await waitFor(() => expect(rows(c)[0].dataset.state).toBe('offer'));
    fireEvent.click(button(c, 'Decline'));
    await waitFor(() => expect(rows(c)[0].dataset.state).toBe('empty'));
  });

  it('shows the streak rescue in the order-of-the-day row when it is offered', () => {
    const c = renderHealthyApp(shop({ dstreak: 0, dbest: 4, dord: { ...dord, rescueStreak: 4 } }), 'en');
    expect(rows(c)[1].textContent).toContain('Save the streak (ad)');
  });

  it('keeps the action names on the icon buttons used on a phone', () => {
    const c = renderHealthyApp(shop({ ord: { ...offer } }), 'pl');
    const names = [...c.querySelectorAll('.orders-card .ord-act button')].map(b => b.querySelector('.ord-bl')?.textContent);
    expect(names).toEqual(['Przyjmij', 'Odrzuć', 'Wyślij (120)']);
    for (const icon of c.querySelectorAll('.orders-card .ord-bi')) expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(c.querySelector('.orders-card h2')?.textContent).toContain('Zamówienia');
  });

  for (const lang of ['pl', 'en'] as Lang[]) {
    it(`has texts in ${lang} for every state`, () => {
      for (const { state } of STATES) renderHealthyApp(shop(state), lang); // renderHealthyApp fails on raw keys and {0}
    });
  }
});

/** Phone width: every min-width query fails (the harness stub makes them all match). */
function phone() {
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: media === '(prefers-reduced-motion: reduce)', addEventListener() {}, removeEventListener() {} }));
}
const desktop = () => vi.stubGlobal('matchMedia', (media: string) => ({
  media, matches: media === '(prefers-reduced-motion: reduce)' || media.startsWith('(min-width:'), addEventListener() {}, removeEventListener() {},
}));

describe('Orders card on a phone', () => {
  afterEach(desktop);

  it('is the first thing on the page, above the side panel and the HUD, and the only copy', () => {
    phone();
    const c = renderHealthyApp(shop({ ord: { ...offer } }), 'en');
    const app = c.querySelector('.app')!;
    expect(app.firstElementChild?.classList.contains('orders-top')).toBe(true);
    expect(c.querySelectorAll('.orders-card')).toHaveLength(1);
    expect(c.querySelector('.workshop-layout .orders-card')).toBeNull();
  });

  it('stays mounted in the Workshop while the Sales dialog is open', async () => {
    phone();
    const c = renderHealthyApp(shop({ ord: { ...offer } }), 'en');
    toSales(c);
    await waitFor(() => expect(c.querySelector('dialog[open] .workshop-sales')).not.toBeNull());
    expect(c.querySelectorAll('.orders-card')).toHaveLength(1);
    fireEvent.click(c.querySelector('.workshop-sales .x')!);
    // Achievements sit in the dock's Menu sheet.
    fireEvent.click(c.querySelector('.dock .menu-btn')!);
    fireEvent.click([...c.querySelectorAll('.menu-sheet button')].find(b => b.textContent?.startsWith('Achievements'))!);
    await waitFor(() => expect(game.s.tab).toBe('a'));
    expect(c.querySelector('.orders-card')).toBeNull();
    expect(c.querySelector('.orders-top')).toBeNull();
  });

  it('leaves no empty slot before orders exist', () => {
    phone();
    expect(renderHealthyApp(shop({ goal: 2, dord: null, dday: 0 }), 'en').querySelector('.orders-top')).toBeNull();
  });
});

describe('getting to the Orders card', () => {
  it('a click on a New order toast goes to the card instead of opening the panel', async () => {
    const c = renderHealthyApp(shop({ ord: null, tab: 'r' }), 'en');
    loadDebugState(structuredClone(shop({ ord: { ...offer }, tab: 'r' })));
    const toast = await waitFor(() => {
      const el = [...c.querySelectorAll('.note-toast')].find(t => t.textContent?.includes('New order'));
      expect(el).toBeDefined();
      return el!;
    });
    fireEvent.click(toast);
    await waitFor(() => expect(c.querySelector('.orders-card')).not.toBeNull());
    expect(game.s.tab).toBe('w');
    expect(c.querySelector('.hud-pop.pop-notif')).toBeNull();
    await waitFor(() => expect(c.querySelector('.orders-card')!.classList.contains('flash')).toBe(true));
  });

  it('the panel has a short entry that closes the panel and goes to the card', async () => {
    const c = renderHealthyApp(shop({ ord: { ...offer } }), 'en');
    fireEvent.click(c.querySelector('.hud-notif .chip')!);
    const entry = c.querySelector('.hud-pop.pop-notif .orders-link')!;
    expect(entry.textContent).toContain('Order from a café');
    fireEvent.click(entry.querySelector('button')!);
    await waitFor(() => expect(c.querySelector('.hud-pop.pop-notif')).toBeNull());
  });

  it('renders Weekly challenges in its own Workshop card outside .orders-card (#360)', () => {
    const wchal = [
      { id: 'wPrint', target: 500, progress: 250, reward: 1200, claimed: false },
      { id: 'wEarn', target: 2000, progress: 2000, reward: 1800, claimed: true },
    ];
    const c = renderHealthyApp(shop({ wchal, wbonus: false }), 'en');
    expect(c.querySelector('.orders-card .weekly-card')).toBeNull();
    expect(c.querySelector('.orders-card .wk-list')).toBeNull();
    expect(rows(c)).toHaveLength(2);

    const card = c.querySelector('.workshop-support .weekly-card');
    expect(card).not.toBeNull();
    expect(card?.getAttribute('aria-labelledby')).toBe('weekly-title');
    expect(card?.querySelector('#weekly-title')?.textContent).toContain('🎯');
    expect(card?.querySelector('h2')?.textContent).toContain('Weekly');
    expect(card?.querySelector('.fold-btn')?.getAttribute('aria-expanded')).toBe('false');
    expect(card?.querySelector('.fold-btn .dot')).toBeNull();
    expect(card?.querySelector('.wk-bonus')?.textContent).toBeTruthy();
    const wkRows = card!.querySelectorAll('.wk-row');
    expect(wkRows).toHaveLength(2);
    expect(wkRows[0].querySelector('.wk-top b')?.textContent).toBeTruthy();
    expect(wkRows[0].querySelector('.wk-reward')?.textContent).toBeTruthy();
    expect(wkRows[0].querySelector('.wk-meter .meter')).not.toBeNull();
    expect(wkRows[1].classList.contains('done')).toBe(true);
  });

  it('starts Weekly challenges open with an alert dot when a challenge is claimable', () => {
    const claimable = [
      { id: 'wPrint', target: 500, progress: 500, reward: 1200, claimed: false },
      { id: 'wEarn', target: 2000, progress: 200, reward: 1800, claimed: false },
    ];
    const c = renderHealthyApp(shop({ wchal: claimable, wbonus: false }), 'en');
    const card = c.querySelector('.workshop-support .weekly-card')!;
    expect(card.querySelector('.fold-btn')?.getAttribute('aria-expanded')).toBe('true');
    expect(card.querySelector('.fold-btn .dot')).not.toBeNull();
  });

  it('shows the Weekly alert dot without auto-opening if a challenge becomes claimable later', async () => {
    const initial = [
      { id: 'wPrint', target: 500, progress: 250, reward: 1200, claimed: false },
    ];
    const c = renderHealthyApp(shop({ wchal: initial, wbonus: false }), 'en');
    const card = c.querySelector('.workshop-support .weekly-card')!;
    expect(card.querySelector('.fold-btn')?.getAttribute('aria-expanded')).toBe('false');
    expect(card.querySelector('.fold-btn .dot')).toBeNull();

    loadDebugState(structuredClone(shop({
      wchal: [{ id: 'wPrint', target: 500, progress: 500, reward: 1200, claimed: false }],
      wbonus: false,
    })));
    await waitFor(() => expect(card.querySelector('.fold-btn .dot')).not.toBeNull());
    expect(card.querySelector('.fold-btn')?.getAttribute('aria-expanded')).toBe('false');
  });
});
