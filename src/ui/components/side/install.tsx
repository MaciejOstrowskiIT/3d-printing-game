import { useInstallOffer } from '../../installOffer';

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
