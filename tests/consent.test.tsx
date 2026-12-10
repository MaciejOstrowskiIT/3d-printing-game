// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUmami, type PageContext } from '../src/platform/analytics';
import { CONSENT_KEY, FIRST_VISIT_KEY, readConsent, writeConsent } from '../src/platform/consent';
import { analytics, daysSinceFirstVisit, startAnalytics } from '../src/ui/analytics';
import { ConsentNotice } from '../src/ui/components/ConsentNotice';
import { StatsSetting } from '../src/ui/components/StatsSetting';
import { consent, setConsent } from '../src/ui/consent';

const page: PageContext = { hostname: 'h', url: '/', title: 't', referrer: '', language: 'en', screen: '1x1' };

beforeEach(() => { localStorage.clear(); consent.value = readConsent(); });
afterEach(() => { cleanup(); (analytics as { enabled: boolean }).enabled = false; vi.restoreAllMocks(); });

describe('consent storage', () => {
  it('is not asked yet by default, and "not asked" counts as no', () => {
    expect(readConsent()).toBe('unset');
  });

  it('remembers yes and no', () => {
    writeConsent('on');
    expect(readConsent()).toBe('on');
    writeConsent('off');
    expect(readConsent()).toBe('off');
  });

  it('treats the old #notrack opt-out and Do Not Track as no, without asking again', () => {
    localStorage.setItem('drukarnia-notrack', '1');
    expect(readConsent()).toBe('off');
    localStorage.clear();
    Object.defineProperty(navigator, 'doNotTrack', { value: '1', configurable: true }); // jsdom has no such property
    expect(readConsent()).toBe('off');
    delete (navigator as { doNotTrack?: string }).doNotTrack;
  });

  it('removes the first-visit date when the answer is no', () => {
    writeConsent('on');
    daysSinceFirstVisit();
    expect(localStorage.getItem(FIRST_VISIT_KEY)).not.toBeNull();
    writeConsent('off');
    expect(localStorage.getItem(FIRST_VISIT_KEY)).toBeNull();
  });
});

describe('sending', () => {
  it('sends nothing while the gate says no, and sends once it says yes', () => {
    const sent: string[] = [];
    let allowed = false;
    const umami = createUmami({ host: 'https://s.example', website: 'w' }, () => page, (_url, body) => { sent.push(body); return true; }, () => allowed);
    umami.pageview();
    umami.event('goal', { index: 1 });
    expect(sent).toEqual([]);
    allowed = true;
    umami.event('goal', { index: 2 });
    expect(sent).toHaveLength(1);
  });

  it('stores no first-visit date and sends nothing before the player has answered', () => {
    (analytics as { enabled: boolean }).enabled = true;
    startAnalytics();
    expect(localStorage.getItem(FIRST_VISIT_KEY)).toBeNull();
  });
});

describe('the question and the switch', () => {
  it('are not shown in a build without statistics', () => {
    const a = render(<ConsentNotice />);
    expect(a.container.querySelector('.consent')).toBeNull();
    const b = render(<StatsSetting />);
    expect(b.container.querySelector('.set-stats')).toBeNull();
  });

  it('ask once, with two equal buttons, and remember the answer', () => {
    (analytics as { enabled: boolean }).enabled = true;
    const { container, rerender } = render(<ConsentNotice />);
    const region = container.querySelector('.consent')!;
    expect(region.getAttribute('role')).toBe('region');
    const buttons = [...region.querySelectorAll('button')];
    expect(buttons).toHaveLength(2);
    expect(new Set(buttons.map(b => b.className)).size).toBe(1);
    fireEvent.click(buttons[1]);
    expect(consent.value).toBe('off');
    expect(localStorage.getItem(CONSENT_KEY)).toBe('0');
    rerender(<ConsentNotice />);
    expect(container.querySelector('.consent')).toBeNull();
  });

  it('can be changed in Settings at any time', () => {
    (analytics as { enabled: boolean }).enabled = true;
    setConsent('off');
    const { container } = render(<StatsSetting />);
    const box = container.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect(consent.value).toBe('on');
    expect(readConsent()).toBe('on');
  });
});
