import { useEffect, useRef } from 'preact/hooks';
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
} from '../../../platform/installPrompt';
import { track } from '../../analytics';
import { prefs } from '../../i18n';
import { tutorial, useS } from '../../store';

/** Pages-only PWA install offer: native install button on Chromium, or a one-line Add to Home Screen hint on iOS Safari. */
export function InstallOffer({ enabled = __PAGES_PWA__ }: { enabled?: boolean } = {}) {
  const inTutorial = tutorial.value !== null;
  const goal = useS(s => s.goal);
  const promptEvent = deferredInstallPrompt.value;
  const dismissed = installDismissed.value;
  const installed = appInstalled.value;
  const standalone = isStandaloneMode();
  const canPrompt = Boolean(promptEvent);
  const showIos = !canPrompt && isIosSafari();
  const visible = enabled && !inTutorial && goal >= 1 && !dismissed && !installed && !standalone && (canPrompt || showIos);

  const trackedPrompt = useRef<object | null>(null);
  useEffect(() => {
    if (!visible || !canPrompt || !promptEvent || trackedPrompt.current === promptEvent) return;
    trackedPrompt.current = promptEvent;
    track('pwa_install_prompt', { state: 'shown' });
  }, [visible, canPrompt, promptEvent]);

  if (!visible) return null;

  const text = prefs.value.lang === 'pl' ? pl : en;
  const onInstall = async () => {
    try {
      const outcome = await triggerInstallPrompt();
      if (outcome) track('pwa_install_prompt', { state: outcome });
    } catch {
      // Ignore browser errors if the prompt was already consumed or aborted.
    }
  };
  const onDismiss = () => {
    dismissInstallOffer();
    if (canPrompt) track('pwa_install_prompt', { state: 'dismissed' });
  };

  return (
    <div class="pwa-install" role="region" aria-label={text.pwaInstallButton}>
      {canPrompt ? (
        <button type="button" class="pwa-install-btn" onClick={() => void onInstall()}>{text.pwaInstallButton}</button>
      ) : (
        <p class="pwa-install-ios">{text.pwaInstallIosHint}</p>
      )}
      <button type="button" class="pwa-install-x" aria-label={text.pwaInstallDismiss} onClick={onDismiss}>×</button>
    </div>
  );
}
