import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { useInstallOffer } from '../installOffer';

/**
 * Title-screen install hint: a quiet text link under the title actions (in the flow, so it never covers them or the
 * corner badges). Same gate and shared dismissal as the in-game offer; on iOS Safari it unfolds the Add to Home
 * Screen steps instead of prompting.
 *
 * Chromium fires `beforeinstallprompt` after the first render, so while the offer may still come the hint keeps an
 * empty slot of its own height: the centred title box does not move when the link appears.
 * `onClose` runs after the player dismissed the hint or answered the install prompt, to move focus back to the menu.
 */
export function TitleInstallHint({ enabled = __PAGES_PWA__, onClose }: { enabled?: boolean; onClose?: () => void } = {}) {
  const { visible, pending, canPrompt, text, install, dismiss } = useInstallOffer(enabled);
  const [iosOpen, setIosOpen] = useState(false);
  const stepsId = useId();
  const closing = useRef(false);

  useEffect(() => {
    if (visible || !closing.current) return;
    closing.current = false;
    onClose?.();
  }, [visible]);

  if (!pending) return null;
  if (!visible) {
    // An invisible copy of the row keeps the exact height the link will take (text scale and wrapping included).
    return (
      <div class="title-install title-install-slot" aria-hidden="true" inert>
        <div class="title-install-row">
          <button type="button" class="title-install-link" tabIndex={-1}>{text.pwaTitleHint}</button>
          <button type="button" class="pwa-install-x" tabIndex={-1}>×</button>
        </div>
      </div>
    );
  }

  const onClick = () => {
    if (!canPrompt) { setIosOpen(o => !o); return; }
    closing.current = true;
    void install();
  };
  const onDismiss = () => { closing.current = true; dismiss(); };
  const ios = !canPrompt;
  return (
    <div class="title-install" role="group" aria-label={text.pwaInstallButton}>
      <div class="title-install-row">
        <button
          type="button"
          class="title-install-link"
          aria-expanded={ios ? iosOpen : undefined}
          aria-controls={ios ? stepsId : undefined}
          onClick={onClick}
        >
          {text.pwaTitleHint}
        </button>
        <button type="button" class="pwa-install-x" aria-label={text.pwaInstallDismiss} onClick={onDismiss}>×</button>
      </div>
      {ios && <p id={stepsId} class="pwa-install-ios" hidden={!iosOpen}>{text.pwaInstallIosHint}</p>}
    </div>
  );
}
