import { useEffect } from 'preact/hooks';
import { pwaInstall as en } from '../content/i18n/en/pwa';
import { pwaInstall as pl } from '../content/i18n/pl/pwa';
import {
  appInstalled,
  deferredInstallPrompt,
  dismissInstallOffer,
  installDismissed,
  isIosSafari,
  isStandaloneMode,
  triggerInstallPrompt,
  type BeforeInstallPromptEvent,
} from '../platform/installPrompt';
import { track } from './analytics';
import { prefs } from './i18n';
import { tutorial, useS } from './store';

// One 'shown' event per captured prompt, even when both the title hint and the in-game offer display it.
let trackedPrompt: BeforeInstallPromptEvent | null = null;

/** The browser may fire `beforeinstallprompt` later (Chromium), so an offer can still appear after the first render. */
function promptSupported(): boolean {
  return typeof window !== 'undefined' && 'onbeforeinstallprompt' in window;
}

/**
 * Shared visibility and actions of the PWA install offers (in-game card and title-screen hint): same gate, same
 * dismissal (INSTALL_DISMISSED_KEY), same analytics.
 *
 * `visible`: the offer is shown now. `pending`: the gate passes and the offer is shown now or may be shown once the
 * browser fires `beforeinstallprompt`; the title hint reserves its space then, so the late prompt shifts nothing.
 */
export function useInstallOffer(enabled: boolean) {
  const inTutorial = tutorial.value !== null;
  const goal = useS(s => s.goal);
  const promptEvent = deferredInstallPrompt.value;
  const dismissed = installDismissed.value;
  const installed = appInstalled.value;
  const standalone = isStandaloneMode();
  const canPrompt = Boolean(promptEvent);
  const showIos = !canPrompt && isIosSafari();
  const gate = enabled && !inTutorial && goal >= 1 && !dismissed && !installed && !standalone;
  const visible = gate && (canPrompt || showIos);
  const pending = visible || (gate && promptSupported());

  useEffect(() => {
    if (!visible || !promptEvent || trackedPrompt === promptEvent) return;
    trackedPrompt = promptEvent;
    track('pwa_install_prompt', { state: 'shown' });
  }, [visible, promptEvent]);

  const text = prefs.value.lang === 'pl' ? pl : en;
  const install = async () => {
    try {
      const outcome = await triggerInstallPrompt();
      if (outcome) track('pwa_install_prompt', { state: outcome });
    } catch {
      // Ignore browser errors if the prompt was already consumed or aborted.
    }
  };
  const dismiss = () => {
    dismissInstallOffer();
    if (canPrompt) track('pwa_install_prompt', { state: 'dismissed' });
  };
  return { visible, pending, canPrompt, text, install, dismiss };
}
