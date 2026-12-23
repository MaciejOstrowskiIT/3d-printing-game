/** Everything that depends on where the game runs. Locally: localStorage. On a portal: the Poki or CrazyGames SDK.
 *  The game only knows this interface, so supporting a new portal means a new file in platform/, with no changes to core or UI. */
export interface Platform {
  name: 'local' | 'crazygames' | 'poki';
  /** Loads and initialises the SDK. Must resolve even if the SDK fails, so the game always starts. */
  init(): Promise<void>;
  /** The game finished loading and is ready to play. */
  loadingFinished(): void;
  loadGame(): string | null;
  /** A device save kept separately from the account save, if the platform supports both. */
  loadDeviceGame?(): string | null;
  /** After an account write, retire only the device copy that the game has already checked. */
  saveGame(json: string, checkedDeviceCopy?: string): void;
  loadPrefs(): string | null;
  savePrefs(json: string): void;
  store?: {
    items(): Promise<string[]>;
    purchase(id: string): Promise<'owned' | 'cancelled' | 'failed'>;
    entitlements(): Promise<string[]>;
  };
  /** Whether rewarded ads can be offered at all on this platform. */
  readonly rewardedAvailable: boolean;
  /** Rewarded ad. Resolves to true only when the player watched it to the end. */
  showRewardedAd(): Promise<boolean>;
  /** Analytics event (goals, orders, liftoff). */
  track(event: string, data?: Record<string, unknown>): void;
  /** Portal signals: gameplay started or stopped. */
  gameplayStart(): void;
  gameplayStop(): void;
}

/** Shared localStorage helpers. Keys match the single-file version so players keep their progress. */
export const GAME_KEY = 'drukarnia-v3';
export const PREF_KEY = 'drukarnia-pref';
/** The preview of the new UI: the `newui` branch at newui.printempire.eu. A staging copy with its own label. */
export const NEW_UI = typeof location !== 'undefined' && /^newui\./.test(location.hostname ?? '');
/** True on a preview copy of the game (unmerged work): the staging.* and newui.* hosts, or the old /staging/ path. Its
 *  keys get a prefix so it never reads or overwrites a real save (the path copy shared an origin with the live game),
 *  and it sends no statistics. */
export const STAGING = typeof location !== 'undefined' && (NEW_UI || /^staging\./.test(location.hostname ?? '') || /\/staging(\/|$)/.test(location.pathname));
const key = (k: string) => (STAGING ? 'staging:' + k : k);
export const storageGet = (k: string) => { try { return localStorage.getItem(key(k)); } catch { return null; } };
export const storageDelete = (k: string) => { try { localStorage.removeItem(key(k)); } catch { /* private mode */ } };
export const storageSet = (k: string, v: string) => { try { localStorage.setItem(key(k), v); } catch { /* private mode or storage full */ } };

/** Injects an SDK script and resolves when it has loaded (or failed, so the game never hangs). */
export function loadScript(src: string, timeoutMs = 8000): Promise<boolean> {
  return new Promise(resolve => {
    const el = document.createElement('script');
    const timer = setTimeout(() => resolve(false), timeoutMs);
    el.src = src;
    el.async = true;
    el.onload = () => { clearTimeout(timer); resolve(true); };
    el.onerror = () => { clearTimeout(timer); resolve(false); };
    document.head.appendChild(el);
  });
}

/** Set while an ad is playing; the audio module stays silent meanwhile, as both portals require. */
export const adState = { playing: false };
