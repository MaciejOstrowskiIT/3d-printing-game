import { signal } from '@preact/signals';
import { clampUiScale, readUiScale, UI_SCALE_DEFAULT, writeUiScale } from '../platform/uiScale';

/** Per-device UI scale percentage (70–120, default 100). Stored in localStorage, not in GameState or cloud prefs. */
export const uiScale = signal<number>(readUiScale());

/** Writes the CSS custom property `--ui-scale` on `:root` so `#app` zooms before first paint. */
export function applyUiScale(scale = uiScale.peek()): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (scale === UI_SCALE_DEFAULT) {
    root.style.removeProperty('--ui-scale');
    delete root.dataset.uiScale;
  } else {
    root.style.setProperty('--ui-scale', String(scale / 100));
    root.dataset.uiScale = String(scale);
  }
}

/** Updates UI scale live, applies it to the DOM immediately and persists it in localStorage. */
export function setUiScale(value: number): number {
  const clamped = writeUiScale(clampUiScale(value));
  uiScale.value = clamped;
  applyUiScale(clamped);
  return clamped;
}

/** Resets UI scale to 100%. */
export function resetUiScale(): number {
  return setUiScale(UI_SCALE_DEFAULT);
}

/** Re-reads UI scale from localStorage and applies it (used in tests and boot). */
export function reloadUiScale(): number {
  const value = readUiScale();
  uiScale.value = value;
  applyUiScale(value);
  return value;
}

/** Current CSS zoom factor applied to `#app` (e.g. 0.7..1.2). Used to convert viewport rects to local CSS pixels. */
export function uiZoomFactor(): number {
  if (typeof document === 'undefined') return 1;
  const raw = document.documentElement.style.getPropertyValue('--ui-scale').trim();
  if (!raw) return 1;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}
