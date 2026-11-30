import { signal } from '@preact/signals';
import { useRef } from 'preact/hooks';

/** Display clock: how often numbers on screen change. The game ticks 10 times a second, but every changed number
 *  makes the browser restyle, lay out and repaint the page, so display numbers refresh about 4 times a second
 *  (CountUp slides between the values). Game logic, saves and anything the player acts on (buttons enabling, clicks,
 *  countdowns) keep following every tick; only values read through useShown wait for this clock. */
export const DISPLAY_MS = 250;

/** Bumped when display numbers may show the latest state. */
export const displayVer = signal(0);

let last = -Infinity;
let timer: ReturnType<typeof setTimeout> | undefined;

function flush(now: number) {
  clearTimeout(timer);
  timer = undefined;
  last = now;
  displayVer.value++;
}

/** The player did something, or the state was replaced: show it right away. */
export function displayNow() { flush(now()); }

/** The next visible tick will refresh the display after a suspension. */
export function pauseDisplay() {
  clearTimeout(timer);
  timer = undefined;
}

/** A game tick happened: show it if the last refresh is DISPLAY_MS old, otherwise once it is (ticks in between are
 *  coalesced into that one refresh). */
export function displayTick() {
  const t = now();
  if (t - last >= DISPLAY_MS) flush(t);
  else if (timer === undefined) timer = setTimeout(() => flush(now()), DISPLAY_MS - (t - last));
}

const now = () => performance.now();

/** Display value: `value` as it was at the last display refresh. The component still renders on every tick (its
 *  buttons stay live), but the shown number, and so the DOM, changes only on the display clock. A different `key`
 *  (the card now shows another model, say) takes the new value at once. */
export function useShown<T>(value: T, key?: unknown): T {
  const at = displayVer.value;
  const ref = useRef<{ v: T; at: number; key: unknown } | null>(null);
  if (!ref.current || ref.current.at !== at || ref.current.key !== key) ref.current = { v: value, at, key };
  return ref.current.v;
}
