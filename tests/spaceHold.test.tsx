// @vitest-environment jsdom
import { act as flush } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createState } from '../src/core/state';
import { game } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();

/** Holding Space prints like holding the Print button: one press at once, then one every 170 ms after 380 ms. */
describe('Space hold (#590)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  function holdSpace(target: EventTarget, ms: number) {
    let presses = 0;
    const off = game.on(e => { if (e.type === 'printed' && e.manual) presses++; });
    const before = game.s.manualWork ?? 0;
    flush(() => { target.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true })); });
    for (let t = 0; t < ms; t += 10) {
      // The key's own auto-repeat is ignored.
      flush(() => { target.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', repeat: true, bubbles: true, cancelable: true })); vi.advanceTimersByTime(10); });
    }
    const up = new KeyboardEvent('keyup', { code: 'Space', key: ' ', bubbles: true, cancelable: true });
    flush(() => { target.dispatchEvent(up); vi.advanceTimersByTime(500); });
    off?.();
    return { work: +((game.s.manualWork ?? 0) - before).toFixed(3), presses, upPrevented: up.defaultPrevented };
  }

  it('repeats the same way whether nothing or the Print button has focus, without an extra click on keyup', () => {
    const c = renderHealthyApp({ ...createState(), fil: 1e6 }, 'en');
    const free = holdSpace(document.body, 1500);
    expect(free.work).toBeGreaterThan(1);

    const print = c.querySelector<HTMLButtonElement>('button.pbtn')!;
    print.focus();
    expect(document.activeElement).toBe(print);
    const focused = holdSpace(print, 1500);
    expect(focused.work).toBe(free.work);
    expect(focused.upPrevented).toBe(true);
  });

  it('leaves Space to any other focused button', () => {
    const c = renderHealthyApp({ ...createState(), fil: 1e6 }, 'en');
    const other = [...c.querySelectorAll<HTMLButtonElement>('button:enabled')].find(b => !b.classList.contains('pbtn'))!;
    other.focus();
    const r = holdSpace(other, 1500);
    expect(r.work).toBe(0);
    expect(r.upPrevented).toBe(false);
  });
});
