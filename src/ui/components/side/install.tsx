import { useEffect } from 'preact/hooks';
import { pwaInstall as en } from '../../../content/i18n/en/pwa';
import { pwaInstall as pl } from '../../../content/i18n/pl/pwa';
import {
  appInstalled,
  deferredInstallPrompt,
  dismissInstallOffer,
  installDismissed,
  isIosSafari,
  isStandaloneMode,
  triggerInstallPrompt,
  type BeforeInstallPromptEvent,
} from '../../../platform/installPrompt';
import { track } from '../../analytics';
import { prefs } from '../../i18n';
import { tutorial, useS } from '../../store';

// One 'shown' event per captured prompt, even when both the title hint and the in-game offer display it.
let trackedPrompt: BeforeInstallPromptEvent | null = null;

/**
 * Shared visibility and actions of the PWA install offers (in-game card and title-screen hint): same gate, same
 * dismissal (INSTALL_DISMISSED_KEY), same analytics.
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
  const visible = enabled && !inTutorial && goal >= 1 && !dismissed && !installed && !standalone && (canPrompt || showIos);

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
  return { visible, canPrompt, text, install, dismiss };
}

/** Pages-only PWA install offer: a short pitch with the native install button on Chromium, or the Add to Home Screen hint on iOS Safari. */
export function InstallOffer({ enabled = __PAGES_PWA__ }: { enabled?: boolean } = {}) {
  const { visible, canPrompt, text, install, dismiss } = useInstallOffer(enabled);
  if (!visible) return null;

  return (
    <div class="pwa-install" role="region" aria-label={text.pwaInstallButton}>
      {canPrompt ? (
        <div class="pwa-install-body">
          <p class="pwa-install-pitch">{text.pwaInstallPitch}</p>
          <button type="button" class="pwa-install-btn" onClick={() => void install()}>{text.pwaInstallButton}</button>
        </div>
      ) : (
        <p class="pwa-install-ios">{text.pwaInstallIosHint}</p>
      )}
      <button type="button" class="pwa-install-x" aria-label={text.pwaInstallDismiss} onClick={dismiss}>×</button>
    </div>
  );
}
