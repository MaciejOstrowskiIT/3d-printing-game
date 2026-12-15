// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen as dom, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportSave, serialize } from '../src/core/save';
import { createState } from '../src/core/state';
import { GAME_KEY } from '../src/platform/Platform';
import { SaveConflictDialog } from '../src/ui/components/SaveConflictDialog';
import { SaveDialog } from '../src/ui/components/SaveDialog';
import { SaveLoadedNotice } from '../src/ui/components/SaveLoadedNotice';
import { SettingsDialog } from '../src/ui/components/SettingsDialog';
import { prefs } from '../src/ui/i18n';
import { SAVE_LOADED_MS, closeSaveLoadedNotice, saveLoadedNotice, showSaveLoadedNotice } from '../src/ui/saveLoadedNotice';
import { dialog, loadSavedGame, saveConflict, screen } from '../src/ui/store';
import { serverTime } from '../src/ui/workshopClock';

vi.mock(import('../src/ui/workshopClock'), async importOriginal => ({
  ...await importOriginal(),
  serverTime: vi.fn(async () => null),
}));

function installDialogFocusMethods() {
  const proto = HTMLDialogElement.prototype as HTMLDialogElement & {
    showModal?: () => void;
    close?: () => void;
  };
  const origShowModal = proto.showModal;
  const origClose = proto.close;
  proto.showModal = function showModal() {
    this.setAttribute('open', '');
    const target = this.querySelector<HTMLElement>('[autofocus]') ?? this;
    target.focus();
  };
  proto.close = function close() {
    const hadFocus = document.activeElement instanceof Node && this.contains(document.activeElement);
    this.removeAttribute('open');
    if (hadFocus && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  return () => {
    proto.showModal = origShowModal;
    proto.close = origClose;
  };
}

const savedState = { ...createState(), goal: 2, total: 120, ts: Date.UTC(2026, 0, 1) };
let restoreDialogMethods: (() => void) | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(serverTime).mockResolvedValue(null);
  localStorage.clear();
  localStorage.setItem(GAME_KEY, serialize(savedState));
  closeSaveLoadedNotice();
  dialog.value = null;
  saveConflict.value = null;
  screen.value = 'title';
  prefs.value = { lang: 'en', mute: true };
  loadSavedGame();
  restoreDialogMethods = installDialogFocusMethods();
});

afterEach(() => {
  cleanup();
  closeSaveLoadedNotice();
  dialog.value = null;
  saveConflict.value = null;
  restoreDialogMethods?.();
  restoreDialogMethods = undefined;
  vi.useRealTimers();
});

describe('SaveLoadedNotice', () => {
  it.each([
    ['en', 'title', 'Save loaded', 'Save loaded. Click Continue to play.'],
    ['pl', 'title', 'Zapis wczytany', 'Zapis wczytany. Kliknij Kontynuuj, aby grać.'],
    ['en', 'game', 'Save loaded', 'Save loaded.'],
    ['pl', 'game', 'Zapis wczytany', 'Zapis wczytany.'],
  ] as const)('drains the progress bar and closes itself after 5 s in %s on %s screen', (lang, currentScreen, heading, body) => {
    prefs.value = { lang, mute: true };
    screen.value = currentScreen;
    showSaveLoadedNotice();
    render(<SaveLoadedNotice />);

    const modal = dom.getByRole('dialog', { name: heading });
    expect(within(modal).getByRole('status').textContent).toBe(body);
    const fill = modal.querySelector<HTMLElement>('.save-loaded-bar i')!;
    expect(fill.style.transform).toBe('scaleX(1)');

    act(() => { vi.advanceTimersByTime(2000); });
    expect(saveLoadedNotice.value).toBe(true);
    expect(fill.style.transform).toBe('scaleX(0.6)');

    act(() => { vi.advanceTimersByTime(SAVE_LOADED_MS - 2001); });
    expect(saveLoadedNotice.value).toBe(true);

    act(() => { vi.advanceTimersByTime(1); });
    expect(saveLoadedNotice.value).toBe(false);
    expect(dom.queryByRole('dialog', { name: heading })).toBeNull();
    expect(screen.value).toBe(currentScreen);
  });

  it('pauses the countdown on hover and resumes for the remaining time when pointer leaves', () => {
    showSaveLoadedNotice();
    render(<SaveLoadedNotice />);
    const box = dom.getByRole('dialog', { name: 'Save loaded' }).querySelector<HTMLElement>('.modal-box')!;

    act(() => { vi.advanceTimersByTime(2000); });
    fireEvent.mouseEnter(box);
    expect(box.hasAttribute('data-paused')).toBe(true);

    act(() => { vi.advanceTimersByTime(10_000); });
    expect(saveLoadedNotice.value).toBe(true);

    fireEvent.mouseLeave(box);
    expect(box.hasAttribute('data-paused')).toBe(false);

    act(() => { vi.advanceTimersByTime(2999); });
    expect(saveLoadedNotice.value).toBe(true);

    act(() => { vi.advanceTimersByTime(1); });
    expect(saveLoadedNotice.value).toBe(false);
    expect(screen.value).toBe('title');
  });

  it('pauses the countdown on focus inside and pointer down', () => {
    showSaveLoadedNotice();
    render(<SaveLoadedNotice />);
    const modal = dom.getByRole('dialog', { name: 'Save loaded' });
    const box = modal.querySelector<HTMLElement>('.modal-box')!;
    const ok = within(modal).getByRole('button', { name: 'OK' });

    act(() => { vi.advanceTimersByTime(1500); });
    act(() => { ok.focus(); });
    expect(box.hasAttribute('data-paused')).toBe(true);

    act(() => { vi.advanceTimersByTime(8000); });
    expect(saveLoadedNotice.value).toBe(true);

    act(() => { ok.blur(); });
    expect(box.hasAttribute('data-paused')).toBe(false);

    act(() => { vi.advanceTimersByTime(1000); });
    fireEvent(box, new Event('pointerdown', { bubbles: true }));
    expect(box.hasAttribute('data-paused')).toBe(true);

    act(() => { vi.advanceTimersByTime(8000); });
    expect(saveLoadedNotice.value).toBe(true);

    fireEvent(window, new Event('pointerup'));
    expect(box.hasAttribute('data-paused')).toBe(false);

    act(() => { vi.advanceTimersByTime(2499); });
    expect(saveLoadedNotice.value).toBe(true);

    act(() => { vi.advanceTimersByTime(1); });
    expect(saveLoadedNotice.value).toBe(false);
  });

  it('closes immediately on OK and Escape and stays on the title screen', () => {
    showSaveLoadedNotice();
    render(<SaveLoadedNotice />);
    fireEvent.click(dom.getByRole('button', { name: 'OK' }));
    expect(saveLoadedNotice.value).toBe(false);
    expect(dom.queryByRole('dialog', { name: 'Save loaded' })).toBeNull();
    expect(screen.value).toBe('title');

    act(() => { showSaveLoadedNotice(); });
    expect(dom.getByRole('dialog', { name: 'Save loaded' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(saveLoadedNotice.value).toBe(false);
    expect(dom.queryByRole('dialog', { name: 'Save loaded' })).toBeNull();
    expect(screen.value).toBe('title');
  });

  it('still runs the 5 s countdown when reduced motion is enabled', () => {
    prefs.value = { lang: 'en', mute: true, motion: true };
    showSaveLoadedNotice();
    render(<SaveLoadedNotice />);
    expect(dom.getByRole('dialog', { name: 'Save loaded' })).toBeTruthy();

    act(() => { vi.advanceTimersByTime(SAVE_LOADED_MS); });
    expect(saveLoadedNotice.value).toBe(false);
  });

  it('returns focus to Continue on the title screen, and to the previous trigger in the game', () => {
    render(
      <div class="title-screen">
        <div class="title-actions">
          <button class="pbtn">Continue</button>
          <button class="ghost" onClick={() => { dialog.value = 'save'; }}>Save & load</button>
        </div>
        <SaveDialog />
        <SaveConflictDialog />
        <SaveLoadedNotice />
      </div>,
    );

    const openSave = dom.getByRole('button', { name: 'Save & load' });
    const continueBtn = dom.getByRole('button', { name: 'Continue' });
    openSave.focus();
    fireEvent.click(openSave);

    const save = within(dom.getByRole('dialog', { name: 'Save & load' }));
    fireEvent.input(save.getByRole('textbox', { name: 'Import save' }), { target: { value: exportSave(savedState) } });
    fireEvent.click(save.getAllByRole('button', { name: 'Load' }).at(-1)!);

    expect(saveLoadedNotice.value).toBe(true);
    expect(screen.value).toBe('title');

    act(() => { vi.advanceTimersByTime(SAVE_LOADED_MS); });
    expect(saveLoadedNotice.value).toBe(false);
    expect(document.activeElement).toBe(continueBtn);
    expect(screen.value).toBe('title');

    cleanup();
    screen.value = 'game';
    render(
      <>
        <button onClick={() => { dialog.value = 'settings'; }}>Settings</button>
        <SaveDialog />
        <SettingsDialog />
        <SaveConflictDialog />
        <SaveLoadedNotice />
      </>,
    );

    const settingsTrigger = dom.getByRole('button', { name: 'Settings' });
    settingsTrigger.focus();
    fireEvent.click(settingsTrigger);

    const settingsModal = within(dom.getByRole('dialog', { name: 'Settings' }));
    const toSave = settingsModal.getByRole('button', { name: 'Save & load' });
    toSave.focus();
    fireEvent.click(toSave);

    const gameSave = within(dom.getByRole('dialog', { name: 'Save & load' }));
    fireEvent.input(gameSave.getByRole('textbox', { name: 'Import save' }), { target: { value: exportSave(savedState) } });
    fireEvent.click(gameSave.getAllByRole('button', { name: 'Load' }).at(-1)!);

    expect(saveLoadedNotice.value).toBe(true);
    fireEvent.click(dom.getByRole('button', { name: 'OK' }));
    expect(saveLoadedNotice.value).toBe(false);
    expect(document.activeElement).toBe(settingsTrigger);
    expect(screen.value).toBe('game');
  });
});
