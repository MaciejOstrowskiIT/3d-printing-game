import { batch, signal } from '@preact/signals';
import { readUiScale, UI_SCALE_DEFAULT, UI_SCALE_MAX, UI_SCALE_MOBILE_MAX, writeUiScale } from '../platform/uiScale';

const viewportMax = () => typeof window !== 'undefined' && window.innerWidth < 1440 ? UI_SCALE_MOBILE_MAX : UI_SCALE_MAX;
let preferredScale = readUiScale();

export const uiScaleMax = signal<number>(viewportMax());
/** UI scale percentage currently applied to the viewport. */
export const uiScale = signal<number>(Math.min(preferredScale, uiScaleMax.peek()));

function applyUiScale(): void {
  const max = viewportMax();
  const scale = Math.min(preferredScale, max);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    if (scale === UI_SCALE_DEFAULT) {
      root.style.removeProperty('--ui-scale');
      delete root.dataset.uiScale;
    } else {
      root.style.setProperty('--ui-scale', String(scale / 100));
      root.dataset.uiScale = String(scale);
    }
  }
  batch(() => {
    uiScaleMax.value = max;
    uiScale.value = scale;
  });
}

if (typeof window !== 'undefined') window.addEventListener('resize', applyUiScale);

/** Updates UI scale live, applies it to the DOM immediately and persists it in localStorage. */
export function setUiScale(value: number): number {
  preferredScale = writeUiScale(value);
  applyUiScale();
  return preferredScale;
}

/** Resets UI scale to 100%. */
export function resetUiScale(): number {
  return setUiScale(UI_SCALE_DEFAULT);
}

/** Re-reads UI scale from localStorage and applies it (used in tests and boot). */
export function reloadUiScale(): number {
  preferredScale = readUiScale();
  applyUiScale();
  return preferredScale;
}

/** Current CSS zoom factor applied to `#app`. Used to convert viewport rects to local CSS pixels. */
export function uiZoomFactor(): number {
  if (typeof document === 'undefined') return 1;
  const raw = document.documentElement.style.getPropertyValue('--ui-scale').trim();
  if (!raw) return 1;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}
