// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Fold, FoldModeToggle } from '../src/ui/components/workshop/fold';
import { prefs, reloadPrefs } from '../src/ui/i18n';

const card = (startOpen: boolean, id = 'power') => (
  <Fold id={id} title="Power" summary="Full supply" class="wide" note="power" startOpen={startOpen}
    aside={<button type="button">Details</button>}>
    <button type="button">Buy panel</button>
  </Fold>
);

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.motion;
  vi.restoreAllMocks();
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

describe('Workshop Fold motion and mode toggle (#586)', () => {
  /** jsdom has no Web Animations: a fake animation that finishes when told to. */
  function fakeAnimate() {
    const runs: { keyframes: Keyframe[]; finish: () => void }[] = [];
    const animate = vi.fn(function (this: HTMLElement, keyframes: Keyframe[]) {
      const anim = { onfinish: null as null | (() => void), oncancel: null as null | (() => void), cancel: vi.fn() };
      runs.push({ keyframes, finish: () => anim.onfinish?.() });
      return anim as unknown as Animation;
    });
    Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate });
    Object.defineProperty(HTMLElement.prototype, 'getAnimations', { configurable: true, value: () => [] });
    return runs;
  }

  it('with motion on, closing slides the body up first and hides it when the slide ends', () => {
    const runs = fakeAnimate();
    document.documentElement.dataset.motion = 'full';
    prefs.value = { lang: 'en', mute: true, workshopAccordion: true };
    const view = render(card(true));
    const toggle = view.getByRole('button', { name: 'Power' });
    const body = document.getElementById(toggle.getAttribute('aria-controls')!)!;

    fireEvent.click(toggle);
    expect(body.hidden).toBe(false);
    expect(runs).toHaveLength(1);
    expect(runs[0].keyframes.at(-1)).toMatchObject({ height: '0px', opacity: 0 });
    act(() => runs[0].finish());
    expect(body.hidden).toBe(true);
    expect(prefs.value.workshopFolds?.power).toBe(false);

    fireEvent.click(toggle);
    expect(body.hidden).toBe(false);
    expect(runs).toHaveLength(2);
    expect(runs[1].keyframes[0]).toMatchObject({ height: '0px', opacity: 0 });
  });

  it('with reduced motion, opens and closes at once without animating', () => {
    const runs = fakeAnimate();
    document.documentElement.dataset.motion = 'reduced';
    prefs.value = { lang: 'en', mute: true, workshopAccordion: true };
    const view = render(card(true));
    const toggle = view.getByRole('button', { name: 'Power' });
    const body = document.getElementById(toggle.getAttribute('aria-controls')!)!;
    fireEvent.click(toggle);
    expect(body.hidden).toBe(true);
    fireEvent.click(toggle);
    expect(body.hidden).toBe(false);
    expect(runs).toHaveLength(0);
  });

  it('the column button switches the same preference as Settings, both ways', () => {
    const view = render(<><FoldModeToggle />{card(false)}</>);
    const button = view.getByRole('button', { name: 'Collapse cards' });
    expect(view.queryByRole('button', { expanded: false })).toBeNull();
    fireEvent.click(button);
    expect(prefs.value.workshopAccordion).toBe(true);
    expect(view.getByRole('button', { name: 'Power', expanded: false })).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'Expand cards' }));
    expect(prefs.value.workshopAccordion).toBe(false);
    expect(view.getByRole('button', { name: 'Collapse cards' })).toBeTruthy();
  });
});
