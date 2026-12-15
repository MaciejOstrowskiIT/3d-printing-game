// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleAppScrollKey, scrollPageToTop } from '../src/ui/scroll';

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
