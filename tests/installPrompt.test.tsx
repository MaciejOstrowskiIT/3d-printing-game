// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GAME_KEY } from '../src/platform/Platform';
import {
  INSTALL_DISMISSED_KEY,
  resetInstallPromptForTests,
  startInstallPrompt,
  type BeforeInstallPromptEvent,
} from '../src/platform/installPrompt';
import { InstallOffer } from '../src/ui/components/side/install';
import { prefs } from '../src/ui/i18n';

const origUserAgent = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
const origStandalone = Object.getOwnPropertyDescriptor(navigator, 'standalone');
const origMatchMedia = window.matchMedia;

function setUserAgent(ua: string) {
  Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true });
}

function setStandalone(standalone: boolean) {
  window.matchMedia = ((media: string) => ({
    media,
    matches: media === '(display-mode: standalone)' ? standalone : false,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return false; },
  })) as typeof window.matchMedia;
}

function fireBeforeInstallPrompt(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const prompt = vi.fn(async () => {});
  const event = new Event('beforeinstallprompt', { cancelable: true }) as BeforeInstallPromptEvent;
  event.prompt = prompt;
  Object.defineProperty(event, 'userChoice', { value: Promise.resolve({ outcome }) });
  window.dispatchEvent(event);
  return { event, prompt };
}

beforeEach(() => {
  localStorage.clear();
  resetInstallPromptForTests();
  prefs.value = { lang: 'en', mute: true };
  setStandalone(false);
  setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36');
});

afterEach(() => {
  cleanup();
  resetInstallPromptForTests();
  localStorage.clear();
  window.matchMedia = origMatchMedia;
  if (origUserAgent) Object.defineProperty(navigator, 'userAgent', origUserAgent);
  else Reflect.deleteProperty(navigator, 'userAgent');
  if (origStandalone) Object.defineProperty(navigator, 'standalone', origStandalone);
  else Reflect.deleteProperty(navigator, 'standalone');
});

describe('PWA InstallOffer', () => {
  it('shows the install button after a synthetic beforeinstallprompt and calls prompt() on click', async () => {
    startInstallPrompt();
    const { queryByRole, findByRole } = render(<InstallOffer enabled />);
    expect(queryByRole('button', { name: 'Install the game' })).toBeNull();

    const { event, prompt } = fireBeforeInstallPrompt('accepted');
    expect(event.defaultPrevented).toBe(true);

    const button = await findByRole('button', { name: 'Install the game' });
    fireEvent.click(button);
    await waitFor(() => expect(prompt).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(queryByRole('button', { name: 'Install the game' })).toBeNull());
  });

  it('hides after appinstalled', async () => {
    startInstallPrompt();
    const { queryByRole, findByRole } = render(<InstallOffer enabled />);
    fireBeforeInstallPrompt();
    await findByRole('button', { name: 'Install the game' });

    window.dispatchEvent(new Event('appinstalled'));
    await waitFor(() => expect(queryByRole('button', { name: 'Install the game' })).toBeNull());
  });

  it('hides in standalone display mode', () => {
    setStandalone(true);
    startInstallPrompt();
    fireBeforeInstallPrompt();
    const { container } = render(<InstallOffer enabled />);
    expect(container.innerHTML).toBe('');
  });

  it('hides after dismissal and persists dismissal in localStorage without touching the game save', async () => {
    localStorage.setItem(GAME_KEY, '{"v":7,"total":42}');
    startInstallPrompt();
    fireBeforeInstallPrompt();

    const first = render(<InstallOffer enabled />);
    fireEvent.click(await first.findByRole('button', { name: 'Dismiss install offer' }));
    await waitFor(() => expect(first.queryByRole('button', { name: 'Install the game' })).toBeNull());
    expect(localStorage.getItem(INSTALL_DISMISSED_KEY)).toBe('1');
    expect(localStorage.getItem(GAME_KEY)).toBe('{"v":7,"total":42}');
    first.unmount();

    // Fresh session reads persisted dismissal and stays hidden.
    resetInstallPromptForTests();
    startInstallPrompt();
    fireBeforeInstallPrompt();
    const second = render(<InstallOffer enabled />);
    expect(second.container.innerHTML).toBe('');
  });

  it('shows the iOS Safari hint only on iOS Safari and not in standalone mode', () => {
    startInstallPrompt();
    const iosSafariUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
    const iosChromeUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0.6422.80 Mobile/15E148 Safari/604.1';

    // Non-iOS UA: hidden without beforeinstallprompt.
    const android = render(<InstallOffer enabled />);
    expect(android.container.innerHTML).toBe('');
    android.unmount();

    // iOS Chrome: not Safari, hidden.
    setUserAgent(iosChromeUa);
    const iosChrome = render(<InstallOffer enabled />);
    expect(iosChrome.container.innerHTML).toBe('');
    iosChrome.unmount();

    // iOS Safari: shows Add to Home Screen + save transfer hint.
    setUserAgent(iosSafariUa);
    const iosSafari = render(<InstallOffer enabled />);
    expect(iosSafari.container.textContent).toContain('Share → Add to Home Screen');
    expect(iosSafari.container.textContent).toContain('Move to another device');
    iosSafari.unmount();

    // Polish text on iOS Safari.
    prefs.value = { lang: 'pl', mute: true };
    const iosSafariPl = render(<InstallOffer enabled />);
    expect(iosSafariPl.container.textContent).toContain('Udostępnij → Dodaj do ekranu początkowego');
    expect(iosSafariPl.container.textContent).toContain('Przenieś na inne urządzenie');
    iosSafariPl.unmount();

    // iOS Safari in standalone mode: hidden.
    setStandalone(true);
    const iosStandalone = render(<InstallOffer enabled />);
    expect(iosStandalone.container.innerHTML).toBe('');
    iosStandalone.unmount();

    // Also hidden when navigator.standalone is true.
    setStandalone(false);
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    const iosLegacyStandalone = render(<InstallOffer enabled />);
    expect(iosLegacyStandalone.container.innerHTML).toBe('');
  });

  it('renders nothing when __PAGES_PWA__ is false', () => {
    setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1');
    startInstallPrompt();
    fireBeforeInstallPrompt();
    // Default prop reads compile-time __PAGES_PWA__ (false outside Pages production builds).
    const defaultRender = render(<InstallOffer />);
    expect(defaultRender.container.innerHTML).toBe('');
    defaultRender.unmount();

    const explicitFalse = render(<InstallOffer enabled={false} />);
    expect(explicitFalse.container.innerHTML).toBe('');
  });
});
