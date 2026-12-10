import { storageDelete, storageGet, storageSet } from './Platform';

export const UI_SCALE_KEY = 'drukarnia-ui-scale';
export const UI_SCALE_MIN = 70;
export const UI_SCALE_MOBILE_MAX = 120;
export const UI_SCALE_MAX = 175;
export const UI_SCALE_DEFAULT = 100;

/** Clamps a numeric UI scale preference to the supported range in integer steps. */
export function clampUiScale(value: number): number {
  if (!Number.isFinite(value)) return UI_SCALE_DEFAULT;
  return Math.min(UI_SCALE_MAX, Math.max(UI_SCALE_MIN, Math.round(value)));
}

/** Parses a stored UI scale string. Missing, invalid or out-of-range values fall back to 100%. */
export function parseUiScale(raw: string | null | undefined): number {
  if (raw == null) return UI_SCALE_DEFAULT;
  const trimmed = raw.trim();
  if (!trimmed) return UI_SCALE_DEFAULT;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < UI_SCALE_MIN || value > UI_SCALE_MAX) return UI_SCALE_DEFAULT;
  return Math.round(value);
}

/** Reads the per-device UI scale from localStorage (never from cloud/account saves). */
export function readUiScale(): number {
  return parseUiScale(storageGet(UI_SCALE_KEY));
}

/** Persists the per-device UI scale to localStorage. Default 100% removes the key. */
export function writeUiScale(value: number): number {
  const clamped = clampUiScale(value);
  if (clamped === UI_SCALE_DEFAULT) storageDelete(UI_SCALE_KEY);
  else storageSet(UI_SCALE_KEY, String(clamped));
  return clamped;
}
