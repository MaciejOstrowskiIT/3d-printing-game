import { useState } from 'preact/hooks';
import { useInstallOffer } from './side/install';

/**
 * Title-screen install hint: a quiet text link under the title actions (in the flow, so it never covers them or the
 * corner badges). Same gate and shared dismissal as the in-game offer; on iOS Safari it unfolds the Add to Home
 * Screen steps instead of prompting.
 */
export function TitleInstallHint({ enabled = __PAGES_PWA__ }: { enabled?: boolean } = {}) {
  const { visible, canPrompt, text, install, dismiss } = useInstallOffer(enabled);
  const [iosOpen, setIosOpen] = useState(false);
  if (!visible) return null;

  const onClick = () => { if (canPrompt) void install(); else setIosOpen(o => !o); };
  return (
    <div class="title-install" role="region" aria-label={text.pwaInstallButton}>
      <div class="title-install-row">
        <button type="button" class="title-install-link" aria-expanded={canPrompt ? undefined : iosOpen} onClick={onClick}>
          {text.pwaTitleHint}
        </button>
        <button type="button" class="pwa-install-x" aria-label={text.pwaInstallDismiss} onClick={dismiss}>×</button>
      </div>
      {!canPrompt && iosOpen && <p class="pwa-install-ios">{text.pwaInstallIosHint}</p>}
    </div>
  );
}
