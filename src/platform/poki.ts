import { adState, GAME_KEY, loadScript, PREF_KEY, storageGet, storageSet, type Platform } from './Platform';

/** Minimal typing of the Poki HTML5 SDK surface we use. Docs: https://sdk.poki.com/html5.html */
interface PokiSdk {
  init(): Promise<void>;
  gameLoadingFinished(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  rewardedBreak(opts?: { size?: 'small' | 'medium' | 'large'; onStart?(): void }): Promise<boolean>;
}
declare global { interface Window { PokiSDK?: PokiSdk } }

let sdk: PokiSdk | null = null;
const safe = (fn: () => void) => { try { fn(); } catch { /* SDK hiccups must not break the game */ } };
let gameplayActive = false;
let gameplayReported = false;
let adRequest: object | null = null;

/** An ad pauses SDK gameplay. Screen and run transitions still update the current gameplay intent. */
function syncGameplay() {
  const active = gameplayActive && adRequest === null;
  if (active === gameplayReported) return;
  gameplayReported = active;
  if (active) safe(() => sdk?.gameplayStart());
  else safe(() => sdk?.gameplayStop());
}

export const pokiPlatform: Platform = {
  name: 'poki',
  async init() {
    if (!(await loadScript('https://game-cdn.poki.com/scripts/v2/poki-sdk.js'))) return;
    // Poki asks games to keep working when init fails (e.g. adblock), so we only drop the SDK reference.
    try { await window.PokiSDK!.init(); sdk = window.PokiSDK!; } catch { sdk = window.PokiSDK ?? null; }
  },
  loadingFinished: () => safe(() => sdk?.gameLoadingFinished()),
  loadGame: () => storageGet(GAME_KEY),
  saveGame: json => storageSet(GAME_KEY, json),
  loadPrefs: () => storageGet(PREF_KEY),
  savePrefs: json => storageSet(PREF_KEY, json),
  get rewardedAvailable() { return !!sdk; },
  async showRewardedAd() {
    if (!sdk || adRequest) return false;
    const request = {};
    adRequest = request;
    syncGameplay();
    try {
      return await sdk.rewardedBreak({ size: 'medium', onStart: () => { if (adRequest === request) adState.playing = true; } });
    } catch {
      return false;
    } finally {
      adState.playing = false;
      adRequest = null;
      syncGameplay();
    }
  },
  track: () => {},
  gameplayStart: () => { gameplayActive = true; syncGameplay(); },
  gameplayStop: () => { gameplayActive = false; syncGameplay(); },
};
