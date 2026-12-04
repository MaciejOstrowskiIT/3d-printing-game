// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toastTop } from '../src/ui/components/hud/toastAnchor';
import { handleAppScrollKey, scrollPageToTop } from '../src/ui/scroll';

describe('toastTop (#316)', () => {
  it('stays at the top of the screen while the HUD is far below or stuck above it', () => {
    expect(toastTop({ top: 423, bottom: 532 }, 56)).toBe(116);
    expect(toastTop({ top: 0, bottom: 109 }, 56)).toBe(116);
  });
  it('hangs under the HUD while it scrolls up through the strip where the toast sits', () => {
    expect(toastTop({ top: 150, bottom: 259 }, 56)).toBe(265);
    expect(toastTop({ top: 40, bottom: 149 }, 56)).toBe(155);
  });
  it('makes room for a taller stack of toasts', () => {
    expect(toastTop({ top: 220, bottom: 329 }, 56)).toBe(116);
    expect(toastTop({ top: 220, bottom: 329 }, 120)).toBe(335);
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
