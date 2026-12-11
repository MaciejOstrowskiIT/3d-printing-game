// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hudCoversToast, restingTop, toastMaxHeight, toastTop } from '../src/ui/components/hud/toastAnchor';
import { handleAppScrollKey, scrollPageToTop } from '../src/ui/scroll';

describe('phone toast anchor (#316, #540)', () => {
  it('sits just under the stuck HUD bar, at 116 px on every stage', () => {
    expect(toastTop(109)).toBe(116);
    expect(toastTop(80)).toBe(116);
  });
  it('moves lower only when the stuck bar itself is taller (larger text)', () => {
    expect(toastTop(131.4)).toBe(137);
  });
  it('bounds the stack by the room above the dock', () => {
    expect(toastMaxHeight(560, 116)).toBe(438);
    expect(toastMaxHeight(100, 116)).toBe(0);
  });
  it('is covered while the HUD passes through the strip where the toast sits', () => {
    const toast = { top: 116, bottom: 172 };
    expect(hudCoversToast({ top: 423, bottom: 532 }, toast)).toBe(false); // HUD low on the screen
    expect(hudCoversToast({ top: 0, bottom: 109 }, toast)).toBe(false); // HUD stuck at the top
    expect(hudCoversToast({ top: 150, bottom: 259 }, toast)).toBe(true);
    expect(hudCoversToast({ top: 40, bottom: 149 }, toast)).toBe(true);
    expect(hudCoversToast({ top: 175, bottom: 284 }, toast)).toBe(true); // within the gap under the toast
    expect(hudCoversToast({ top: 179, bottom: 288 }, toast)).toBe(false);
  });
  it('rests at the fixed spot, or right under the HUD when the HUD covers it, never hidden', () => {
    expect(restingTop(116, { top: 423, bottom: 532 }, 56)).toBe(116);
    expect(restingTop(116, { top: 0, bottom: 109 }, 56)).toBe(116);
    expect(restingTop(116, { top: 150, bottom: 259 }, 56)).toBe(265);
    expect(restingTop(116, { top: 220, bottom: 329 }, 56)).toBe(116);
    expect(restingTop(116, { top: 220, bottom: 329 }, 200)).toBe(335); // a taller stack reaches the HUD
  });
});

describe('scrollPageToTop (#343)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('resets .app scrollTop when .app is the mobile scroll container', () => {
    const app = document.createElement('div');
    app.className = 'app';
    app.style.overflowY = 'auto';
    app.scrollTop = 240;
    document.body.appendChild(app);
    const winScroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    scrollPageToTop();

    expect(app.scrollTop).toBe(0);
    expect(winScroll).not.toHaveBeenCalled();
  });

  it('falls back to window.scrollTo on desktop where .app does not scroll', () => {
    const app = document.createElement('div');
    app.className = 'app';
    document.body.appendChild(app);
    const winScroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    scrollPageToTop();

    expect(winScroll).toHaveBeenCalledWith({ top: 0 });
  });

  it('forwards PageDown to .app when focus is outside .app on narrow viewports', () => {
    const app = document.createElement('div');
    app.className = 'app';
    app.style.overflowY = 'auto';
    Object.defineProperty(app, 'clientHeight', { value: 500 });
    const scrollBy = vi.fn();
    app.scrollBy = scrollBy;
    document.body.appendChild(app);

    const event = new KeyboardEvent('keydown', { key: 'PageDown', cancelable: true });
    expect(handleAppScrollKey(event)).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(scrollBy).toHaveBeenCalledWith({ top: 425 });
  });

  it('leaves native scrolling alone when focus is already inside .app', () => {
    const app = document.createElement('div');
    app.className = 'app';
    app.style.overflowY = 'auto';
    const btn = document.createElement('button');
    app.appendChild(btn);
    document.body.appendChild(app);
    btn.focus();

    const event = new KeyboardEvent('keydown', { key: 'PageDown', cancelable: true });
    expect(handleAppScrollKey(event)).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });
});
