// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/preact';
import { DISPLAY_MS, displayNow, displayTick, displayVer, useShown } from '../src/ui/uiClock';
import { game, ver } from '../src/ui/store';
import { BuyButton, WalletBuyButton } from '../src/ui/components/common';
import { money } from '../src/ui/i18n';

describe('display clock', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.advanceTimersByTime(10 * DISPLAY_MS); displayNow(); });
  afterEach(() => { vi.useRealTimers(); });

  it('coalesces 10 Hz ticks into about 4 refreshes a second', () => {
    const start = displayVer.value;
    for (let i = 0; i < 10; i++) { vi.advanceTimersByTime(100); displayTick(); }
    // One second of ticks: refreshes at 250, 500, 750 and 1000 ms.
    expect(displayVer.value - start).toBe(4);
  });

  it('shows the last tick once the refresh is due, without waiting for another tick', () => {
    const start = displayVer.value;
    vi.advanceTimersByTime(100);
    displayTick();
    expect(displayVer.value).toBe(start);
    vi.advanceTimersByTime(DISPLAY_MS - 100);
    expect(displayVer.value).toBe(start + 1);
  });

  it('refreshes at once for player actions', () => {
    const start = displayVer.value;
    vi.advanceTimersByTime(10);
    displayNow();
    expect(displayVer.value).toBe(start + 1);
  });
});

describe('useShown', () => {
  function Shown({ value, k }: { value: number; k?: string }) {
    return <b>{useShown(value, k)}</b>;
  }

  it('keeps the value from the last refresh until the next one', () => {
    const view = render(<Shown value={1} />);
    view.rerender(<Shown value={2} />);
    expect(view.container.textContent).toBe('1');
    act(() => { displayNow(); });
    expect(view.container.textContent).toBe('2');
  });

  it('takes a value for a different key at once', () => {
    const view = render(<Shown value={1} k="a" />);
    view.rerender(<Shown value={5} k="b" />);
    expect(view.container.textContent).toBe('5');
  });
});

describe('buy button on the display clock', () => {
  it('enables on the tick it becomes affordable, while the missing amount waits for the refresh', () => {
    const view = render(<BuyButton cost={100} have={10} label="Buy" action="print" />);
    const button = () => view.container.querySelector('button')!;
    view.rerender(<BuyButton cost={100} have={40} label="Buy" action="print" />);
    expect(button().textContent).toContain(money(90));
    act(() => { displayNow(); });
    expect(button().textContent).toContain(money(60));
    view.rerender(<BuyButton cost={100} have={120} label="Buy" action="print" />);
    expect(button().disabled).toBe(false);
    view.rerender(<BuyButton cost={100} have={99} label="Buy" action="print" />);
    expect(button().disabled).toBe(true);
    expect(button().textContent).toContain(money(60));
  });

  it('keeps a wallet purchase live without a display refresh when the balance crosses the cost', () => {
    const previous = game.s.zl;
    game.s.zl = 60;
    const view = render(<WalletBuyButton cost={100} wallet="zl" label="Buy" action="print" />);
    const button = view.container.querySelector('button')!;
    const balance = (value: number) => act(() => { game.s.zl = value; ver.value++; });
    try {
      expect(button.disabled).toBe(true);
      expect(button.textContent).toContain(money(40));
      balance(80);
      expect(button.textContent).toContain(money(40));
      balance(100);
      expect(button.disabled).toBe(false);
      balance(90);
      expect(button.disabled).toBe(true);
      act(() => { displayNow(); });
      expect(button.textContent).toContain(money(10));
    } finally {
      balance(previous);
    }
  });
});
