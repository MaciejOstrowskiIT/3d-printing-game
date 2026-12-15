// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { Fold } from '../src/ui/components/workshop/fold';
import { prefs, reloadPrefs } from '../src/ui/i18n';

const card = (startOpen: boolean, id = 'power') => (
  <Fold id={id} title="Power" summary="Full supply" class="wide" note="power" startOpen={startOpen}
    aside={<button type="button">Details</button>}>
    <button type="button">Buy panel</button>
  </Fold>
);

afterEach(() => {
  cleanup();
  localStorage.clear();
  prefs.value = { lang: 'en', mute: true };
});

describe('Workshop Fold', () => {
  it('uses the original card markup with all content visible by default', () => {
    const { container, getByRole } = render(card(false));
    const section = container.querySelector<HTMLElement>('section.card.wide')!;
    expect(section.getAttribute('data-note-destination')).toBe('power');
    expect(section.tabIndex).toBe(-1);
    expect(section.querySelector('[aria-expanded], [aria-controls], [hidden]')).toBeNull();
    expect(section.firstElementChild?.outerHTML).toBe(
      '<div class="ch"><h2>Power</h2><span><button type="button">Details</button></span></div>',
    );
    expect(getByRole('button', { name: 'Buy panel' }).parentElement).toBe(section);
    expect(prefs.value.workshopFolds).toBeUndefined();
  });

  it('toggles an accessible body and remembers the choice after reloading preferences', () => {
    prefs.value = { lang: 'en', mute: true, workshopAccordion: true };
    const first = render(card(false));
    const toggle = first.getByRole('button', { name: 'Power', description: 'Full supply' });
    const body = document.getElementById(toggle.getAttribute('aria-controls')!)!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(body.hidden).toBe(true);
    fireEvent.click(first.getByRole('button', { name: 'Details' }));
    expect(body.hidden).toBe(true);

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(body.hidden).toBe(false);

    first.unmount();
    prefs.value = { lang: 'en', mute: true };
    reloadPrefs();
    const second = render(card(false));
    expect(second.getByRole('button', { name: 'Power' }).getAttribute('aria-expanded')).toBe('true');
    expect(second.getByRole('button', { name: 'Buy panel' })).toBeTruthy();
  });

  it.each([true, false])('keeps the initial open state (%s) through updates and remounts', startOpen => {
    prefs.value = { lang: 'en', mute: true, workshopAccordion: true };
    const first = render(card(startOpen));
    first.rerender(card(!startOpen));
    expect(first.getByRole('button', { name: 'Power' }).getAttribute('aria-expanded')).toBe(String(startOpen));

    first.unmount();
    const second = render(card(!startOpen));
    expect(second.getByRole('button', { name: 'Power' }).getAttribute('aria-expanded')).toBe(String(startOpen));
  });
});
