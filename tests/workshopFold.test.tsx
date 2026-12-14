// @vitest-environment jsdom
import { fireEvent, waitFor, within } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { createState, type GameState } from '../src/core/state';
import { PREF_KEY } from '../src/platform/Platform';
import { prefs, reloadPrefs, setPrefs } from '../src/ui/i18n';
import { NOTE_TARGETS } from '../src/ui/noteTargets';
import { clearAllNotes, dialog } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();
HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
afterEach(() => {
  clearAllNotes();
  dialog.value = null;
  prefs.value = { lang: 'en', mute: true };
  localStorage.removeItem(PREF_KEY);
});

/** A shop with the whole right column: power, print quality and automation. */
const shop = (over: Partial<GameState> = {}): GameState => ({
  ...createState(), goal: 5, total: 700, fil: 1e6, zl: 1e5, farmOn: true, farm: 4, done: ['autobuy', 'autocena'], ...over,
});
const tools = (c: Element) => c.querySelector<HTMLElement>('.workshop-tools')!;

describe('collapsible Workshop cards (Settings option)', () => {
  it('off by default: the right column has plain cards and no toggles', () => {
    const c = renderHealthyApp(shop(), 'en');
    expect(prefs.value.foldCards).not.toBe(true);
    expect(tools(c).querySelector('[data-note-destination="power"]')).not.toBeNull();
    expect(tools(c).querySelectorAll('.fold, .fold-btn, [aria-expanded]')).toHaveLength(0);
    expect(tools(c).querySelector('.workshop-production [data-tut=sales]')).not.toBeNull();
  });

  it('switches the layout at once from Settings and keeps the Sales button in the Investments header', async () => {
    const c = renderHealthyApp(shop(), 'en');
    fireEvent.click(within(c.querySelector('.side .settings')!).getByRole('button', { name: 'Settings' }));
    const toggle = within(c.querySelector('.settings-dialog')!).getByRole<HTMLInputElement>('checkbox', { name: 'Collapsible Workshop cards' });
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    expect(prefs.value.foldCards).toBe(true);
    await waitFor(() => expect(tools(c).querySelectorAll('.fold-btn').length).toBeGreaterThan(3));
    for (const btn of tools(c).querySelectorAll('.fold-btn')) {
      const body = document.getElementById(btn.getAttribute('aria-controls')!);
      expect(body).not.toBeNull();
      expect(body!.hidden).toBe(btn.getAttribute('aria-expanded') !== 'true');
    }
    expect(tools(c).querySelector('.workshop-production .fold-head [data-tut=sales]')).not.toBeNull();
    fireEvent.click(toggle);
    await waitFor(() => expect(tools(c).querySelectorAll('.fold-btn')).toHaveLength(0));
  });

  it('decides each default once, remembers the player choice and keeps it across a reload', async () => {
    const c = renderHealthyApp(shop(), 'en');
    setPrefs({ foldCards: true });
    // Investments start open, Automation starts closed; both defaults are stored on first show.
    await waitFor(() => expect(prefs.value.folds).toMatchObject({ investments: true, automation: false }));
    const automation = within(tools(c)).getByRole('button', { name: 'Automation' });
    expect(automation.getAttribute('aria-expanded')).toBe('false');
    expect(automation.closest('.fold')!.querySelector('.fold-sum')!.textContent).toMatch(/^\d of 2 on$/);
    fireEvent.click(automation);
    await waitFor(() => expect(automation.getAttribute('aria-expanded')).toBe('true'));
    expect(prefs.value.folds?.automation).toBe(true);

    prefs.value = { lang: 'en', mute: true };
    reloadPrefs();
    expect(prefs.value).toMatchObject({ foldCards: true, folds: { automation: true, investments: true } });
  });

  it('ignores malformed stored card states', () => {
    localStorage.setItem(PREF_KEY, JSON.stringify({ lang: 'en', foldCards: 'yes', folds: { energy: 'open', automation: false } }));
    reloadPrefs();
    expect(prefs.value.foldCards).toBe(false);
    expect(prefs.value.folds).toEqual({ automation: false });
  });

  it('a "go to" into a collapsed card opens it and focuses its action', async () => {
    const c = renderHealthyApp(shop({ tab: 'r' }), 'en');
    setPrefs({ foldCards: true, folds: { energy: false } });
    NOTE_TARGETS.power.go();
    await waitFor(() => expect(document.activeElement).toBe(c.querySelector('[data-note-destination="power"] .buy')));
    const card = c.querySelector('[data-note-destination="power"]')!;
    expect(card.querySelector('.fold-btn')!.getAttribute('aria-expanded')).toBe('true');
    expect(prefs.value.folds?.energy).toBe(true);
  });

  it('a collapsed Materials card shows the active filament stock and flags it when printers run out', async () => {
    const c = renderHealthyApp(shop({ fil: 0 }), 'en');
    setPrefs({ foldCards: true, folds: { materials: false } });
    const head = await waitFor(() => {
      const h = tools(c).querySelector<HTMLElement>('[data-fold=materials] .fold-head');
      if (!h) throw new Error('Materials is not collapsible yet');
      return h;
    });
    expect(head.querySelector('.fold-btn')!.getAttribute('aria-expanded')).toBe('false');
    expect(head.querySelector('.fold-sum')!.textContent).toMatch(/^PLA · 0 g$/);
    expect(head.querySelector('.fold-out')).not.toBeNull();
    expect(head.textContent).toContain('(needs attention)');
  });

  it('a stocked Materials card has no warning in its header', async () => {
    const c = renderHealthyApp(shop(), 'en');
    setPrefs({ foldCards: true, folds: { materials: false } });
    const head = await waitFor(() => {
      const h = tools(c).querySelector<HTMLElement>('[data-fold=materials] .fold-head');
      if (!h) throw new Error('Materials is not collapsible yet');
      return h;
    });
    expect(head.querySelector('.fold-out, .dot')).toBeNull();
    expect(head.querySelector('.fold-sum')!.textContent).toMatch(/^PLA · /);
  });
});
