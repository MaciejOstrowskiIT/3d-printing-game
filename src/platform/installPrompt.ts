import { signal } from '@preact/signals';
import { storageGet, storageSet } from './Platform';

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

export const INSTALL_DISMISSED_KEY = 'drukarnia-install-dismissed';

export const deferredInstallPrompt = signal<BeforeInstallPromptEvent | null>(null);
export const appInstalled = signal(false);
export const installDismissed = signal(false);

let listening = false;
let onPromptCaptured: (() => void) | null = null;
let onAppInstalled: (() => void) | null = null;

function handleBeforeInstallPrompt(event: Event) {
  event.preventDefault();
  deferredInstallPrompt.value = event as BeforeInstallPromptEvent;
  onPromptCaptured?.();
}

function handleAppInstalled() {
  deferredInstallPrompt.value = null;
  appInstalled.value = true;
  onAppInstalled?.();
}

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const media = typeof window.matchMedia === 'function'
    && window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return media || iosStandalone;
}

export function isIosSafari(
  ua = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  maxTouchPoints = typeof navigator !== 'undefined' ? (navigator.maxTouchPoints ?? 0) : 0,
): boolean {
  const ios = /iP(hone|ad|od)/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1);
  if (!ios) return false;
  return /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
}

/** Register early before first render so `beforeinstallprompt` is never missed. */
export function startInstallPrompt(hooks?: { onCaptured?: () => void; onInstalled?: () => void }) {
  if (hooks?.onCaptured) onPromptCaptured = hooks.onCaptured;
  if (hooks?.onInstalled) onAppInstalled = hooks.onInstalled;
  installDismissed.value = storageGet(INSTALL_DISMISSED_KEY) === '1';
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);
}

export function dismissInstallOffer() {
  installDismissed.value = true;
  storageSet(INSTALL_DISMISSED_KEY, '1');
}

export async function triggerInstallPrompt(): Promise<'accepted' | 'dismissed' | null> {
  const promptEvent = deferredInstallPrompt.value;
  if (!promptEvent) return null;
  deferredInstallPrompt.value = null;
  await promptEvent.prompt();
  const choice = await promptEvent.userChoice;
  if (choice.outcome === 'accepted') appInstalled.value = true;
  return choice.outcome;
}

/** Test-only reset helper so jsdom tests stay isolated. */
export function resetInstallPromptForTests() {
  if (listening && typeof window !== 'undefined') {
    window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.removeEventListener('appinstalled', handleAppInstalled);
  }
  listening = false;
  onPromptCaptured = null;
  onAppInstalled = null;
  deferredInstallPrompt.value = null;
  appInstalled.value = false;
  installDismissed.value = false;
}
