import { computed, effect, signal, useComputed } from '@preact/signals';
import { useRef } from 'preact/hooks';
import { adState, STAGING, storageGet, storageSet, storageDelete } from '../platform/Platform';
import { haptic } from '../platform/haptics';
import { createGame, type Action } from '../core/game';
import { migrate, serialize } from '../core/save';
import type { GameState } from '../core/state';
import { PLACEMENT } from '../systems/rewarded';
import { TUTORIAL_KEY, TUTORIAL_PACE, quiet, stepDone, tutorialBase, tutorialState } from '../systems/tutorial';
import { TUTORIAL_STEPS, type TutorialBase } from '../content/tutorial';
import { play } from './audio';
import { prefs } from './i18n';
import { platform } from './platform';
import { owned } from './shop';
import { pauseTracking, setTrackContext, track } from './analytics';
import { serverTime, WorkshopClock } from './workshopClock';
import { ACH_TOAST_MS, addAchievementToast, expireAchievementToasts, type AchToast } from './achievementToasts';
import { finishTickSample, startTickSample } from './qaPerformance';
import { displayNow, displayTick, displayVer, pauseDisplay } from './uiClock';
import type { PopId } from './components/hud/chip';
import type { NoteTarget } from './noteTargets';

type SaveSlot = 0 | 1;
type StoredSaves = [primary: string | null, device: string | null];
let seenSaves: StoredSaves = [null, null];
const readSaves = (): StoredSaves => [platform.loadGame(), platform.loadDeviceGame?.() ?? null];
/** A save read from the platform: as lenient as before (migrate fills what is missing), unlike an import code. */
const parseSave = (raw: string | null) => {
  if (raw === null) return null;
  try { return migrate(JSON.parse(raw)); } catch { return null; }
};
const sameSave = (a: GameState, b: GameState) => sameValue({ ...a, ts: 0 }, { ...b, ts: 0 });

/** A stored save this build could not load (a newer save version, or a value the save checks reject) is copied here
 *  before anything can overwrite its slot, so the progress is never lost silently. */
export const UNREADABLE_KEY = 'drukarnia-v3-unreadable';
/** True when a stored save could not be loaded this session; the title screen tells the player. */
export const unreadableSave = signal(false);
function keepUnreadable(raw: string) {
  if (storageGet(UNREADABLE_KEY) !== raw) storageSet(UNREADABLE_KEY, raw);
  unreadableSave.value = true;
}
/** Parses a platform save; one that is there but cannot be loaded is kept aside under UNREADABLE_KEY. */
const readSave = (raw: string | null) => {
  const s = parseSave(raw);
  if (raw !== null && !s) keepUnreadable(raw);
  return s;
};
/** Offers the kept copy again (e.g. after an update that can read it) through the import comparison. */
export function retryUnreadableSave(onImported: () => void) {
  const s = parseSave(storageGet(UNREADABLE_KEY));
  if (s) requestSaveImport(s, onImported);
  return !!s;
}

type SaveConflict = { current: GameState; incoming: GameState } & (
  { source: 'platform'; slot: SaveSlot; deviceVsAccount?: boolean } | { source: 'import'; onImported: () => void }
);
export const saveConflict = signal<SaveConflict | null>(null);

/** Before writing, check for progress from a different tab or an updated platform save. */
function checkStoredSaves(slots: SaveSlot[] = [0, 1]) {
  const latest = readSaves();
  for (const index of slots) {
    const raw = latest[index];
    if (raw === seenSaves[index]) continue;
    seenSaves[index] = raw;
    const other = index === 0 ? 1 : 0;
    if (latest[other] === raw) seenSaves[other] = raw;
    const incoming = readSave(raw);
    if (!incoming) continue;
    const current = currentSave();
    if (sameSave(current, incoming)) {
      current.ts = Math.max(current.ts, incoming.ts);
      continue;
    }
    pendingSync = null;
    saveConflict.value = { current, incoming, source: 'platform', slot: index };
    return true;
  }
  return false;
}

/** The game starts empty; loadSavedGame() fills it once the platform is ready (a portal SDK may hold the save). */
export const game = createGame();
export const awayReport = signal<ReturnType<typeof game.catchUp>>(undefined);
let lastT = performance.now();
// The saved checkpoint stays parked in game.s until a workshop session starts.
let clock: WorkshopClock | null = null;
let pendingSync: { clock: WorkshopClock } | null = null;
let retrySync = false;

/** Loads the save through the platform. Call after platform.init(), before the first render. */
export function loadSavedGame() {
  seenSaves = readSaves();
  const [primary, device] = seenSaves.map(readSave);
  const conflict = device && primary && !sameSave(device, primary);
  const saved = conflict ? device : primary && (!device || primary.ts >= device.ts) ? primary : device;
  saveConflict.value = null;
  if (!saved) return;
  game.load(saved);
  lastT = performance.now();
  clock = null;
  retrySync = false;
  if (conflict) {
    saveConflict.value = { current: device, incoming: primary, source: 'platform', slot: 0, deviceVsAccount: true };
  }
  bump();
}

/** State version counter, bumped after every tick and action. Components read state through useS, which depends on it. */
export const ver = signal(0);
/** Actions and loads show at once; plain ticks reach display numbers through the display clock (uiClock.ts). */
const bump = (tick = false) => { ver.value++; if (tick) displayTick(); else displayNow(); };

/** State selector: the component re-renders only when the returned value changes. A fresh object or array counts as
 *  unchanged when it holds the same values (see sameValue), so selectors may return `{ a, b }` without re-rendering
 *  every tick. */
export function useS<T>(fn: (s: GameState) => T, version = ver): T {
  const ref = useRef(fn);
  ref.current = fn;
  const last = useRef<{ v: T } | null>(null);
  const c = useComputed(() => {
    void version.value; void prefs.value;
    const next = ref.current(game.s);
    const prev = last.current;
    if (prev && sameValue(prev.v, next)) return prev.v;
    last.current = { v: next };
    return next;
  });
  return c.value;
}

/** Sample display-only state on the display clock without rendering on every simulation tick. */
export const useDisplayS = <T>(fn: (s: GameState) => T): T => useS(fn, displayVer);

/** Structural equality for selector results: primitives by value (NaN equals NaN), plain arrays and objects by their
 *  entries. A nested object that is the very same reference is treated as changed, because it may be game state that
 *  was mutated in place since the last tick; selectors that want to skip re-renders return copies or primitives. */
export function sameValue(a: unknown, b: unknown, nested = false): boolean {
  if (a === b) return !nested || a === null || typeof a !== 'object';
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b);
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameValue(a[i], b[i], true)) return false;
    return true;
  }
  if (Array.isArray(b) || Object.getPrototypeOf(a) !== Object.prototype || Object.getPrototypeOf(b) !== Object.prototype) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], true)) return false;
  }
  return true;
}

let debugStateLoaded = false;
/** The debug menu changed this session: nothing is written, so a reload brings back the real save. */
let savesFrozen = false;
/** Staging keeps debug-menu changes: its save slot is a throwaway preview slot of its own (`staging:` keys), and the
 *  maintainer jumps to a stage there to try it, expecting a reload to continue from it. The live game still freezes. */
export const debugChangesSaved = STAGING;
/** The debug menu changed this session on staging: write only a state that loads back, so a jump never leaves a save
 *  that the next page load rejects. */
let debugEdited = false;
let debugRejectNoted = false;
const diagnosticSaveBlocked = () => savesFrozen || ((import.meta.env.DEV || import.meta.env.MODE === 'qa') && debugStateLoaded);

const save = () => {
  // The tutorial lives in its own slot; the main save is never written while it runs.
  if (tutorial.value) { saveTutorial(); return; }
  if (diagnosticSaveBlocked()) return;
  if (saveConflict.value || checkStoredSaves()) return;
  if (clock) game.s.serverThrough = clock.checkpoint(lastT);
  const ts = Date.now();
  const json = serialize(game.s, ts);
  if (debugEdited && !parseSave(json)) {
    if (!debugRejectNoted) console.warn('Debug state would not load back; it is not saved.');
    debugRejectNoted = true;
    return;
  }
  platform.saveGame(json, seenSaves[1] ?? undefined);
  const latest = readSaves();
  for (const index of [0, 1] as const) {
    if (latest[index] === json || latest[index] === null) seenSaves[index] = latest[index];
  }
  if (latest.includes(json)) game.s.ts = ts;
};

/** The guided tutorial (systems/tutorial.ts): its step and baseline, or null when it is not running. While it runs, the
 *  game holds the tutorial's own state, the main state waits in `mainState`, and nothing is saved to the main slot,
 *  counted by analytics or shown as an achievement. */
export const tutorial = signal<{ step: number; base: TutorialBase } | null>(null);
/** HUD panel that is open (funds, filament, stock, notifications); the tutorial waits for the player to open one. */
export const hudPop = signal<string | null>(null);
let mainState: GameState | null = null;
const currentSave = () => mainState ?? game.s;
export const portableSave = () => diagnosticSaveBlocked() ? null : currentSave();

function saveTutorial() {
  if (savesFrozen) return;
  const t = tutorial.value;
  if (t) storageSet(TUTORIAL_KEY, JSON.stringify({ step: t.step, base: t.base, state: serialize(game.s) }));
}

/** Enters the tutorial: resumes its own slot if there is one, otherwise starts fresh. The main game is kept aside. */
export function startTutorial() {
  if (tutorial.value) return;
  let step = 0, base: TutorialBase | null = null, state: GameState | null = null;
  try {
    const raw = storageGet(TUTORIAL_KEY);
    const saved = raw ? JSON.parse(raw) : null;
    if (saved && Number.isInteger(saved.step) && saved.step >= 0 && saved.step <= TUTORIAL_STEPS.length) {
      state = migrate(JSON.parse(saved.state)); step = saved.step; base = saved.base;
    }
  } catch { state = null; }
  if (clock) game.s.serverThrough = clock.checkpoint(lastT);
  clock = null;
  retrySync = false;
  mainState = game.s;
  pauseTracking(true);
  game.load(state ?? tutorialState());
  base ??= tutorialBase(game.s);
  tutorial.value = { step, base };
  if (!state) enterTutorialStep(0);
  lastT = performance.now();
  awayReport.value = undefined;
  clearAllNotes();
  dialog.value = null;
  screen.value = 'game';
  bump();
}

/** Sets the shop up for a step and starts counting from now. */
function enterTutorialStep(step: number) {
  const def = TUTORIAL_STEPS[step];
  if (def) {
    def.prepare?.(game.s);
    game.s.tab = 'w';
    quiet(game.s);
  }
  tutorial.value = { step, base: tutorialBase(game.s) };
}

export function advanceTutorial() {
  const t = tutorial.value;
  if (!t) return;
  enterTutorialStep(Math.min(t.step + 1, TUTORIAL_STEPS.length));
  saveTutorial();
  bump();
}

/** Start counting sales when the player opens Sales during the selling lesson. */
export function prepareTutorialSales() {
  const lesson = tutorial.peek();
  const step = lesson && TUTORIAL_STEPS[lesson.step];
  if (!lesson || step?.id !== 'sell' || dialog.peek() === 'sales') return;
  // Customers can clear the initial stock while the player is still reading the instructions.
  if (game.s.inv < 1) step.prepare?.(game.s);
  tutorial.value = { ...lesson, base: { ...lesson.base, sold: game.s.sold } };
}

/** True when the current step's action has been done. */
export function tutorialStepDone() {
  const t = tutorial.value;
  return !!t && stepDone(t.step, game.s, t.base, { dialog: dialog.value, pop: hudPop.value });
}

/** Leaves the tutorial for the title screen, with the main game exactly as it was. */
export function exitTutorial() {
  if (!tutorial.value) return;
  tutorial.value = null;
  storageDelete(TUTORIAL_KEY);
  pauseTracking(false);
  if (mainState) game.load(mainState);
  mainState = null;
  clock = null;
  retrySync = false;
  lastT = performance.now();
  awayReport.value = undefined;
  clearAllNotes();
  dialog.value = null;
  hudPop.value = null;
  screen.value = 'title';
  bump();
}

/** Finishes the tutorial and enters the Workshop through the normal start path. */
export function completeTutorial() {
  if (!tutorial.value) return;
  exitTutorial();
  startGame();
}

export function act(a: Action) {
  if (saveConflict.value) return false;
  const ok = game.act(a);
  bump();
  return ok;
}

/** The name can be edited on the title screen, where the autosave loop does not run. */
export function renameWorkshop(name: string) {
  if (act(`rename-workshop:${name}`)) save();
}
/** View-only state changes (active tab, research branch). */
export function ui(fn: (s: GameState) => void) { fn(game.s); bump(); }
export function resetGame(logKey?: string) {
  if (saveConflict.value || (!tutorial.value && !debugStateLoaded && checkStoredSaves())) return;
  game.reset(logKey);
  lastT = performance.now();
  restartClock();
  awayReport.value = undefined;
  clearAllNotes();
  save();
  bump();
}

/** Achievement toasts currently on screen; a burst of achievements shares one (ui/achievementToasts.ts). */
export const toasts = signal<AchToast[]>([]);
let toastKey = 0;
function pushToast(id: string) {
  toasts.value = addAchievementToast(toasts.value, id, Date.now(), () => ++toastKey);
  setTimeout(() => { toasts.value = expireAchievementToasts(toasts.value, Date.now()); }, ACH_TOAST_MS + 20);
}

/** A notification the player has received: kept in the notification panel until they clear it there. */
export interface Note { key: number; icon: string; title: string; body: string; at: number; goalCelebration?: boolean; target?: NoteTarget }
/** Received notifications, newest first. Session only; only the panel clears them. */
export const inbox = signal<Note[]>([]);
/** New notifications shown as toasts under the HUD bell. Swiping or timing out hides the toast, never the inbox entry. */
export const noteToasts = signal<Note[]>([]);
let noteKey = 0;
const TOAST_MS = 6500;
/** A notification arrived: it goes into the inbox, and (unless `silent`, e.g. already open on load) pops up as a toast. */
export function pushNote(note: Omit<Note, 'key' | 'at'>, silent = false) {
  const item: Note = { ...note, key: ++noteKey, at: Date.now() };
  inbox.value = [item, ...inbox.value].slice(0, 30);
  if (silent) return;
  noteToasts.value = [...noteToasts.value, item].slice(-3);
  setTimeout(() => hideNoteToast(item.key), TOAST_MS);
}
export const hideNoteToast = (key: number) => { noteToasts.value = noteToasts.value.filter(x => x.key !== key); };
/** Clears from the panel: one notification, or all of them. */
export const clearNote = (key: number) => { inbox.value = inbox.value.filter(x => x.key !== key); hideNoteToast(key); };
export const clearAllNotes = () => { inbox.value = []; noteToasts.value = []; };
/** One-shot request to open a HUD panel and move focus into it. */
export const hudOpenRequest = signal<{ id: PopId; n: number } | null>(null);

/** True while a rewarded ad is being requested or shown. */
export const adPending = signal(false);

let suspendedDuringAd = false;

/** The pass takes priority even on platforms that can show rewarded ads. */
export function rewardSource() {
  if (owned.value.includes('supporter')) return 'pass';
  return platform.rewardedAvailable ? 'ad' : null;
}

/** Both routes use the same action so the core decides whether the reward can be granted. */
export async function watchAd(placement: string, reward: Action, failed?: Action) {
  if (adPending.value) return;
  const source = rewardSource();
  if (!source) return;
  if (source === 'pass') {
    if (act(reward)) track('pass_reward', { placement });
    return;
  }
  adPending.value = true;
  try {
    const ok = await platform.showRewardedAd();
    if (ok) act(reward);
    else if (failed) act(failed);
    track('ad', { placement, watched: ok });
  } finally {
    if (suspendedDuringAd) {
      lastT = performance.now();
      save();
      suspendedDuringAd = false;
    }
    adPending.value = false;
    if (retrySync) void synchronizeClock();
  }
}

/** Requests a registered placement (systems/rewarded.ts) through its `ad:<id>` action. */
export const watchRewarded = (id: string) => watchAd(id, `ad:${id}`, PLACEMENT[id]?.quietFail ? undefined : 'adfail');
export const watchAdForBoost = () => watchRewarded('boost');
/** "Instant delivery" of the accepted special order, and "Skip breakdown". */
export const watchAdForOrder = () => watchRewarded('order');
export const watchAdForRepair = () => watchRewarded('repair');
/** "Watch an ad: ×2" on the away report. */
export const watchAdForOfflineBonus = () => watchRewarded('offline');

/** Core event listeners: sound, printer animation and analytics. */
/** Called with the share of a piece each manual click printed (1 = a whole piece). */
export const printedListeners = new Set<(share: number) => void>();
game.on(e => {
  if (e.type === 'sfx') {
    if (e.name) play(e.name);
    if (e.cue && prefs.peek().vibration !== false && !adState.playing && !document.hidden) haptic(e.cue);
  }
  if (e.type === 'printed') printedListeners.forEach(fn => fn(e.share ?? 1));
  if (e.type === 'goal') track('goal', { index: e.index });
  if (e.type === 'phase') track('liftoff');
  if (e.type === 'order') track('order', { result: e.result });
  if (e.type === 'end') track('end', { total: Math.floor(game.s.total) });
  if (e.type === 'prestige') track('prestige', { gain: e.gain, realistic: !!e.realistic });
  if (e.type === 'market') track('market', { id: e.id, result: e.result });
  if (e.type === 'model') track('model', { id: e.id, action: e.action });
  if (e.type === 'daily') track('daily', { result: e.result, streak: e.streak });
  if (e.type === 'achievement') { if (!tutorial.value) pushToast(e.id); track('achievement', { id: e.id }); }
});

/** Context attached to every analytics event: where in the run the player is. */
setTrackContext(() => ({
  min: Math.floor(game.s.play / 60),
  line: game.s.meta.runs + 1,
  goal: game.s.goal,
  platform: platform.name,
  build: __BUILD__,
}));

/** Title screen first; the simulation only runs on the game screen. */
export const screen = signal<'title' | 'game'>('title');
// Replacing the state starts a new session, even if the Workshop stays open.
const playableSession = computed(() => {
  if (screen.value === 'title') return null;
  void ver.value;
  return game.s.end ? null : game.s;
});
effect(() => {
  if (!playableSession.value) return;
  platform.gameplayStart();
  return () => platform.gameplayStop();
});
/** Shared with presentation work that should stop on visibility changes and pagehide. */
export const pageVisible = signal(true);
/** Open modal dialog, if any. */
export const dialog = signal<null | 'save' | 'report' | 'settings' | 'menu' | 'stats' | 'debug' | 'sales' | 'shop'>(null);

/** Local calendar day number, for the order of the day. The core only accepts days moving forward. */
export const localDay = (now = new Date()) => Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000);
const reportDay = () => act(`day:${localDay()}`);

export function startGame(fresh = false) {
  if (saveConflict.value || (!debugStateLoaded && checkStoredSaves())) return;
  const resumed = game.s.total > 0 || game.s.meta.runs > 0;
  if (fresh) resetGame('fresh');
  reportDay();
  lastT = performance.now();
  if (!clock || screen.peek() !== 'game') {
    clock = new WorkshopClock(game.s.serverThrough, lastT);
    retrySync = false;
  }
  dialog.value = null;
  screen.value = 'game';
  track('session', { kind: fresh ? 'new' : resumed ? 'continue' : 'first' });
  void synchronizeClock();
}

export function requestSaveImport(incoming: GameState, onImported: () => void) {
  if (saveConflict.value || (!tutorial.value && !debugStateLoaded && checkStoredSaves())) return;
  const current = currentSave();
  if (sameSave(current, incoming)) {
    onImported();
    return;
  }
  pendingSync = null;
  saveConflict.value = { current, incoming, source: 'import', onImported };
}

export function resolveSaveConflict(useIncoming: boolean) {
  const conflict = saveConflict.value;
  if (!conflict) return;
  // An import can simply be dismissed. Before replacing a save, compare any newly arrived copy.
  const slots = conflict.source === 'platform' ? [conflict.slot] : undefined;
  if ((useIncoming || slots) && !debugStateLoaded && checkStoredSaves(slots)) return;
  saveConflict.value = null;
  lastT = performance.now();
  if (conflict.source === 'import') {
    if (useIncoming) {
      loadImported(conflict.incoming);
      conflict.onImported();
    } else void synchronizeClock();
    return;
  }
  if (tutorial.value) exitTutorial();
  if (useIncoming) {
    game.load(conflict.incoming);
    clock = screen.peek() === 'game' ? new WorkshopClock(game.s.serverThrough, lastT) : null;
    retrySync = false;
    awayReport.value = undefined;
    toasts.value = [];
    clearAllNotes();
    hudPop.value = null;
    bump();
  }
  save();
  void synchronizeClock();
}

/** Replaces the running game with the chosen import. */
function loadImported(s: GameState) {
  // An import replaces the main game; leave the tutorial so its stashed state cannot bring the old one back.
  if (tutorial.value) { tutorial.value = null; mainState = null; storageDelete(TUTORIAL_KEY); pauseTracking(false); }
  lastT = performance.now();
  awayReport.value = undefined;
  clearAllNotes();
  game.load(s);
  restartClock();
  save();
  bump();
  track('import');
}

/** Load a fixture for this page. Keep the player's persisted save intact. */
export function loadDebugState(s: GameState) {
  debugStateLoaded = true;
  saveConflict.value = null;
  lastT = performance.now();
  clock = new WorkshopClock(0, lastT);
  retrySync = false;
  game.load(s);
  awayReport.value = undefined;
  toasts.value = [];
  clearAllNotes();
  // Loading a preset, snapshot or import from DevTools keeps DevTools open, so its log shows the result.
  if (dialog.value !== 'debug') dialog.value = null;
  screen.value = 'game';
  bump();
}

/** Debug QA overlay: time of the last game tick in ms, measured only while the overlay is open. */
let tickTiming = false;
let lastTickMs = 0;
export const setTickTiming = (on: boolean) => { tickTiming = on; lastTickMs = 0; };
export const lastTickTime = () => lastTickMs;

function tickGame(seconds: number, maxStep = seconds, shouldStop?: () => boolean) {
  for (let remaining = seconds; remaining > 0;) {
    const dt = Math.min(remaining, maxStep);
    const sample = import.meta.env.MODE === 'qa' ? startTickSample() : 0;
    const timed = tickTiming ? performance.now() : 0;
    game.tick(dt);
    if (timed) lastTickMs = performance.now() - timed;
    if (import.meta.env.MODE === 'qa') finishTickSample(sample);
    if (shouldStop?.()) break;
    remaining -= dt;
  }
}

/** Debug menu: change the live state, and stop saving for this page. */
export function debugEdit<T>(change: (s: GameState) => T): T {
  freezeOrMarkDebug();
  const result = change(game.s);
  bump();
  return result;
}

/** Debug menu: replace the whole state (a preset, snapshot or pasted JSON), and stop saving for this page as
 *  `debugEdit` does (staging keeps it only if it loads back). The persisted save is never read or touched here. */
export function debugLoad(s: GameState) {
  freezeOrMarkDebug();
  loadDebugState(s);
}

/** Debug menu: skip game time, and stop saving for this page. */
export function debugStep(seconds: number, shouldStop?: () => boolean) {
  freezeOrMarkDebug();
  stepDebugState(seconds, shouldStop);
}

function catchUpAndReport(seconds: number) {
  const report = game.catchUp(seconds);
  if (report) awayReport.value = report;
  return report;
}

/** Debug menu: simulate a resume through the workshop's offline path. */
export function debugSimulateAway(seconds: number) {
  const report = debugEdit(() => catchUpAndReport(seconds));
  lastT = performance.now();
  return report;
}

export type DebugSpeed = 0 | 1 | 5 | 20;
const liveDebugSpeed = signal<DebugSpeed>(1);
export const debugSpeed = computed(() => liveDebugSpeed.value);
let manualDebugTime = false;
export const pauseDebugLoop = () => { manualDebugTime = true; };
const loopSpeed = () => (__PAGES_PWA__ || import.meta.env.DEV || import.meta.env.MODE === 'qa') ? liveDebugSpeed.peek() : 1;
const debugTimePaused = () => loopSpeed() === 0 || (import.meta.env.MODE === 'qa' && manualDebugTime);

/** Debug menu: the multiplier belongs to this page session. */
export function setDebugSpeed(speed: DebugSpeed) {
  if (speed === liveDebugSpeed.peek() && !manualDebugTime) return;
  freezeOrMarkDebug();
  lastT = performance.now();
  manualDebugTime = false;
  if (speed === 0) pendingSync = null;
  liveDebugSpeed.value = speed;
}

function freezeOrMarkDebug() {
  if (debugChangesSaved) debugEdited = true;
  else savesFrozen = true;
}

export function stepDebugState(seconds: number, shouldStop?: () => boolean) {
  if (!Number.isSafeInteger(Math.ceil(seconds * 4)) || seconds < 0) {
    throw new RangeError('Expected a finite, non-negative step duration');
  }
  tickGame(seconds, 0.25, shouldStop);
  lastT = performance.now();
  bump();
}

function restartClock() {
  game.s.serverThrough = 0;
  clock = screen.peek() === 'game' && !tutorial.peek() ? new WorkshopClock(0, lastT) : null;
  retrySync = false;
  void synchronizeClock();
}

const inWorkshopSession = () => screen.peek() === 'game' && !tutorial.peek();
const canSynchronizeClock = () =>
  inWorkshopSession() && pageVisible.peek() && !document.hidden &&
  !saveConflict.peek() && !adState.playing && !suspendedDuringAd && !debugTimePaused();

async function synchronizeClock() {
  const current = clock;
  if (!current || !inWorkshopSession()) return;
  if (!canSynchronizeClock()) { retrySync = true; return; }
  if (pendingSync?.clock === current) return;
  retrySync = false;
  const request = { clock: current };
  pendingSync = request;
  try {
    const sample = await serverTime();
    if (sample === null || current !== clock || pendingSync !== request || !inWorkshopSession()) return;
    if (!canSynchronizeClock()) { retrySync = true; return; }
    if (!debugStateLoaded && !savesFrozen && checkStoredSaves()) return;
    const now = performance.now();
    const missing = current.synchronize(sample, now);
    if (missing > 0) {
      catchUpAndReport(missing);
      bump();
    }
    // The next tick still owns the monotonic interval since lastT.
    save();
  } finally {
    if (pendingSync === request) pendingSync = null;
  }
}

/** Count only foreground simulation time toward the active-play heartbeat. */
const HEARTBEAT_S = 300;

export function startLoop() {
  let timer: ReturnType<typeof setInterval> | undefined;
  let lastSave = performance.now();
  let lastWall = Date.now();
  let lastClockCheck = lastSave;
  let sinceBeat = 0, sinceDay = 0;

  function advance(resuming = false) {
    const now = performance.now();
    const dt = (now - lastT) / 1000;
    // Some mobile clocks pause during sleep. The device date is only a hint
    // to fetch a new sample; its delta never enters the simulation.
    const wall = Date.now();
    const gap = Math.abs((wall - lastWall) / 1000 - dt);
    lastWall = wall;
    lastT = now;
    if (debugTimePaused()) return;
    if (saveConflict.value || screen.value !== 'game' || adState.playing || dt <= 0) return;
    if (resuming && !tutorial.value && !debugStateLoaded && !savesFrozen && checkStoredSaves()) return;
    if (retrySync) void synchronizeClock();
    if (gap > 5 || now - lastClockCheck > 5 * 60_000) {
      lastClockCheck = now;
      void synchronizeClock();
    }
    // A long gap with a visible tab can also mean the device was asleep.
    if (resuming || dt > 2) {
      void synchronizeClock();
      catchUpAndReport(dt);
    } else {
      const speed = loopSpeed();
      const seconds = dt * speed * (tutorial.value ? TUTORIAL_PACE : 1);
      if (speed === 1) tickGame(seconds);
      else tickGame(seconds, 0.25);
      sinceBeat += dt;
      if (sinceBeat >= HEARTBEAT_S) {
        sinceBeat -= HEARTBEAT_S;
        track('heartbeat');
      }
      // New day after midnight, or the order of the day just unlocked: check every 30 s of play.
      sinceDay += dt;
      if (sinceDay >= 30) { sinceDay = 0; reportDay(); }
    }
    bump(!resuming && dt <= 2);
    if (resuming || performance.now() - lastSave >= 5000) {
      save();
      lastSave = performance.now();
    }
  }

  function suspend() {
    if (!pageVisible.peek()) return;
    advance();
    pageVisible.value = false;
    pendingSync = null;
    clearInterval(timer);
    timer = undefined;
    pauseDisplay();
    suspendedDuringAd = adState.playing;
    if (screen.value === 'game') save();
  }

  function resume() {
    if (pageVisible.peek() || document.hidden) return;
    pageVisible.value = true;
    if (tutorial.peek()) {
      // The guided lesson resumes at the same point. Offline catch-up belongs to the main game.
      lastT = performance.now();
      lastWall = Date.now();
    } else {
      advance(true);
      void synchronizeClock();
    }
    startTimer();
  }

  function startTimer() {
    timer = setInterval(() => { if (!document.hidden) advance(); }, 100);
  }

  document.addEventListener('visibilitychange', () => document.hidden ? suspend() : resume());
  window.addEventListener('pagehide', suspend);
  window.addEventListener('pageshow', resume);
  window.addEventListener('online', synchronizeClock);
  if (document.hidden) suspend();
  else {
    startTimer();
    void synchronizeClock();
  }
}
