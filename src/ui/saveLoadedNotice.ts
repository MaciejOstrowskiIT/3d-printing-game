import { signal } from '@preact/signals';

/** Duration (ms) before the save-loaded confirmation closes on its own. */
export const SAVE_LOADED_MS = 5000;

/** Open state of the self-closing "Save loaded" confirmation modal (#570). */
export const saveLoadedNotice = signal(false);

export function showSaveLoadedNotice() {
  saveLoadedNotice.value = true;
}

export function closeSaveLoadedNotice() {
  saveLoadedNotice.value = false;
}
