// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen as dom, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SaveDialog } from '../src/ui/components/SaveDialog';
import { SettingsDialog } from '../src/ui/components/SettingsDialog';
import { prefs } from '../src/ui/i18n';
import { dialog, saveConflict, screen } from '../src/ui/store';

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

let restoreDialogMethods: (() => void) | undefined;

beforeEach(() => {
  dialog.value = null;
  saveConflict.value = null;
  screen.value = 'game';
  prefs.value = { lang: 'en', mute: true };
  restoreDialogMethods = installDialogFocusMethods();
});

afterEach(() => {
  cleanup();
  dialog.value = null;
  restoreDialogMethods?.();
  restoreDialogMethods = undefined;
});

describe('modal focus restoration', () => {
  it('restores focus to the trigger after an ordinary modal close', () => {
    render(
      <>
        <button onClick={() => { dialog.value = 'settings'; }}>Settings</button>
        <SaveDialog />
        <SettingsDialog />
      </>,
    );
    const trigger = dom.getByRole('button', { name: 'Settings' });
    trigger.focus();
    fireEvent.click(trigger);

    const settings = dom.getByRole('dialog', { name: 'Settings' });
    expect(document.activeElement).toBe(within(settings).getByRole('button', { name: 'Close' }));

    fireEvent(settings, new Event('cancel', { cancelable: true }));
    expect(document.activeElement).toBe(trigger);
  });

  it('moves focus to Save when opened from Settings and restores focus to the page trigger on Escape', () => {
    render(
      <>
        <button onClick={() => { dialog.value = 'settings'; }}>Settings</button>
        <SaveDialog />
        <SettingsDialog />
      </>,
    );
    const trigger = dom.getByRole('button', { name: 'Settings' });
    trigger.focus();
    fireEvent.click(trigger);

    const settings = dom.getByRole('dialog', { name: 'Settings' });
    const openSave = within(settings).getByRole('button', { name: 'Save & load' });
    openSave.focus();
    fireEvent.click(openSave);

    const save = dom.getByRole('dialog', { name: 'Save & load' });
    expect(settings.hasAttribute('open')).toBe(false);
    expect(save.hasAttribute('open')).toBe(true);
    expect(document.activeElement).toBe(within(save).getByRole('button', { name: 'Close' }));

    fireEvent(save, new Event('cancel', { cancelable: true }));
    expect(save.hasAttribute('open')).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });
});
