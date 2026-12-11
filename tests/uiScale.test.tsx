// @vitest-environment jsdom
import { fireEvent, within } from '@testing-library/preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createState } from '../src/core/state';
import { GAME_KEY, PREF_KEY } from '../src/platform/Platform';
import {
  clampUiScale,
  parseUiScale,
  readUiScale,
  UI_SCALE_DEFAULT,
  UI_SCALE_KEY,
  UI_SCALE_MAX,
  UI_SCALE_MIN,
  writeUiScale,
} from '../src/platform/uiScale';
import { prefs } from '../src/ui/i18n';
import { dialog } from '../src/ui/store';
import { reloadUiScale, resetUiScale, setUiScale, uiScale, uiZoomFactor } from '../src/ui/uiScale';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();
HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };

afterEach(() => {
  vi.unstubAllGlobals();
  dialog.value = null;
  prefs.value = { lang: 'en', mute: true };
  localStorage.removeItem(UI_SCALE_KEY);
  localStorage.removeItem(PREF_KEY);
  localStorage.removeItem(GAME_KEY);
  resetUiScale();
});

describe('UI scale storage and validation (#429)', () => {
  it('parses valid 70–175 values and falls back to 100% for invalid or out-of-range values', () => {
    expect(parseUiScale(null)).toBe(UI_SCALE_DEFAULT);
    expect(parseUiScale(undefined)).toBe(UI_SCALE_DEFAULT);
    expect(parseUiScale('')).toBe(UI_SCALE_DEFAULT);
    expect(parseUiScale('   ')).toBe(UI_SCALE_DEFAULT);
    expect(parseUiScale('abc')).toBe(UI_SCALE_DEFAULT);
    expect(parseUiScale('92%')).toBe(UI_SCALE_DEFAULT);
    expect(parseUiScale('NaN')).toBe(UI_SCALE_DEFAULT);
    expect(parseUiScale('Infinity')).toBe(UI_SCALE_DEFAULT);
    expect(parseUiScale('69')).toBe(UI_SCALE_DEFAULT);
    expect(parseUiScale('0')).toBe(UI_SCALE_DEFAULT);
    expect(parseUiScale('-80')).toBe(UI_SCALE_DEFAULT);
    expect(parseUiScale('176')).toBe(UI_SCALE_DEFAULT);
    expect(parseUiScale('200')).toBe(UI_SCALE_DEFAULT);

    expect(parseUiScale('70')).toBe(70);
    expect(parseUiScale('92')).toBe(92);
    expect(parseUiScale(' 100 ')).toBe(100);
    expect(parseUiScale('175')).toBe(175);
    expect(parseUiScale('92.4')).toBe(92);
  });

  it('clamps programmatic scale values to 70–175%', () => {
    expect(clampUiScale(50)).toBe(UI_SCALE_MIN);
    expect(clampUiScale(180)).toBe(UI_SCALE_MAX);
    expect(clampUiScale(92.6)).toBe(93);
    expect(clampUiScale(Number.NaN)).toBe(UI_SCALE_DEFAULT);
    expect(clampUiScale(Number.POSITIVE_INFINITY)).toBe(UI_SCALE_DEFAULT);
  });

  it('stores UI scale in localStorage only (not in prefs or game save) and applies --ui-scale', () => {
    setUiScale(85);
    expect(localStorage.getItem(UI_SCALE_KEY)).toBe('85');
    expect(localStorage.getItem(PREF_KEY)).toBeNull();
    expect(localStorage.getItem(GAME_KEY)).toBeNull();
    expect(document.documentElement.style.getPropertyValue('--ui-scale')).toBe('0.85');
    expect(document.documentElement.dataset.uiScale).toBe('85');
    expect(uiZoomFactor()).toBeCloseTo(0.85);

    // Simulates a fresh page load reading from localStorage.
    uiScale.value = 100;
    document.documentElement.style.removeProperty('--ui-scale');
    delete document.documentElement.dataset.uiScale;
    expect(reloadUiScale()).toBe(85);
    expect(document.documentElement.style.getPropertyValue('--ui-scale')).toBe('0.85');

    // Invalid stored value falls back to 100%.
    localStorage.setItem(UI_SCALE_KEY, '999');
    expect(readUiScale()).toBe(100);
    expect(reloadUiScale()).toBe(100);
    expect(document.documentElement.style.getPropertyValue('--ui-scale')).toBe('');
    expect(document.documentElement.dataset.uiScale).toBeUndefined();
    expect(uiZoomFactor()).toBe(1);

    // Writing default 100 removes the key.
    writeUiScale(110);
    expect(localStorage.getItem(UI_SCALE_KEY)).toBe('110');
    writeUiScale(100);
    expect(localStorage.getItem(UI_SCALE_KEY)).toBeNull();
  });
});

describe('UI scale setting in Settings dialog (#429)', () => {
  const game = () => ({ ...createState(), goal: 1 });

  it('updates live while dragging, persists, and resets to 100%', () => {
    const c = renderHealthyApp(game(), 'en');
    fireEvent.click(within(c.querySelector('.side .settings')!).getByRole('button', { name: 'Settings' }));
    const settings = within(c.querySelector('.settings-dialog')!);

    const slider = settings.getByRole<HTMLInputElement>('slider', { name: 'UI scale' });
    const reset = settings.getByRole<HTMLButtonElement>('button', { name: 'Reset to 100%' });

    expect(slider.min).toBe('70');
    expect(slider.max).toBe('120');
    expect(slider.step).toBe('1');
    expect(slider.value).toBe('100');
    expect(reset.disabled).toBe(true);

    fireEvent.input(slider, { target: { value: '92' } });
    expect(uiScale.value).toBe(92);
    expect(slider.getAttribute('aria-valuetext')).toBe('92%');
    expect(c.querySelector('.set-ui-scale output')?.textContent).toBe('92%');
    expect(document.documentElement.style.getPropertyValue('--ui-scale')).toBe('0.92');
    expect(localStorage.getItem(UI_SCALE_KEY)).toBe('92');
    expect(reset.disabled).toBe(false);

    fireEvent.click(reset);
    expect(uiScale.value).toBe(100);
    expect(slider.value).toBe('100');
    expect(c.querySelector('.set-ui-scale output')?.textContent).toBe('100%');
    expect(document.documentElement.style.getPropertyValue('--ui-scale')).toBe('');
    expect(localStorage.getItem(UI_SCALE_KEY)).toBeNull();
    expect(reset.disabled).toBe(true);
  });

  it('renders Polish labels when language is pl', () => {
    const c = renderHealthyApp(game(), 'pl');
    fireEvent.click(within(c.querySelector('.side .settings')!).getByRole('button', { name: 'Ustawienia' }));
    const settings = within(c.querySelector('.settings-dialog')!);
    expect(settings.getByRole('slider', { name: 'Skala interfejsu' })).toBeTruthy();
    expect(settings.getByRole('button', { name: 'Przywróć 100%' })).toBeTruthy();
  });

  it('caps the slider and applied scale on a phone and restores the saved scale on desktop', () => {
    vi.stubGlobal('innerWidth', 390);
    localStorage.setItem(UI_SCALE_KEY, '175');
    expect(reloadUiScale()).toBe(175);
    expect(uiZoomFactor()).toBe(1.2);

    const c = renderHealthyApp(game(), 'en');
    fireEvent.click(within(c.querySelector('.side .settings')!).getByRole('button', { name: 'Settings' }));
    const slider = within(c.querySelector('.settings-dialog')!).getByRole<HTMLInputElement>('slider', { name: 'UI scale' });

    const resize = (width: number) => act(() => {
      vi.stubGlobal('innerWidth', width);
      window.dispatchEvent(new Event('resize'));
    });

    expect(slider.max).toBe('120');
    expect(slider.value).toBe('120');
    expect(slider.getAttribute('aria-valuetext')).toBe('120%');

    resize(1920);
    expect(slider.max).toBe('175');
    expect(slider.value).toBe('175');
    expect(uiZoomFactor()).toBe(1.75);
    fireEvent.input(slider, { target: { value: '166' } });
    expect(uiZoomFactor()).toBe(1.66);

    resize(390);
    expect(slider.max).toBe('120');
    expect(slider.value).toBe('120');
    expect(uiZoomFactor()).toBe(1.2);
    expect(localStorage.getItem(UI_SCALE_KEY)).toBe('166');
  });
});
