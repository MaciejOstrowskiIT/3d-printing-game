// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GAME_KEY } from '../src/platform/Platform';
import {
  appInstalled,
  deferredInstallPrompt,
  INSTALL_DISMISSED_KEY,
  resetInstallPromptForTests,
  startInstallPrompt,
  type BeforeInstallPromptEvent,
} from '../src/platform/installPrompt';
import { tutorialBase } from '../src/systems/tutorial';
import { InstallOffer } from '../src/ui/components/side/install';
import { TitleInstallHint } from '../src/ui/components/TitleInstallHint';
import { prefs } from '../src/ui/i18n';
import { platform } from '../src/ui/platform';
import { game, tutorial, ui } from '../src/ui/store';

const IOS_SAFARI_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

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
  tutorial.value = null;
  game.reset();
  ui(s => { s.goal = 1; });
  prefs.value = { lang: 'en', mute: true };
  setStandalone(false);
  setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetInstallPromptForTests();
  tutorial.value = null;
  game.reset();
  ui(s => { s.goal = 0; });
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

  it('hides both Chromium and iOS Safari offers during the tutorial without tracking shown', async () => {
    tutorial.value = { step: 0, base: tutorialBase(game.s) };
    const trackSpy = vi.spyOn(platform, 'track');
    startInstallPrompt();
    fireBeforeInstallPrompt();

    const chromium = render(<InstallOffer enabled />);
    expect(chromium.container.innerHTML).toBe('');
    expect(trackSpy).not.toHaveBeenCalledWith('pwa_install_prompt', expect.objectContaining({ state: 'shown' }));

    // Leaving the tutorial reveals the captured prompt without re-dispatching the event.
    tutorial.value = null;
    await chromium.findByRole('button', { name: 'Install the game' });
    await waitFor(() => expect(trackSpy).toHaveBeenCalledWith('pwa_install_prompt', expect.objectContaining({ state: 'shown' })));
    chromium.unmount();

    resetInstallPromptForTests();
    tutorial.value = { step: 0, base: tutorialBase(game.s) };
    setUserAgent(IOS_SAFARI_UA);
    startInstallPrompt();
    const ios = render(<InstallOffer enabled />);
    expect(ios.container.innerHTML).toBe('');
  });

  it('hides at goal 0 without tracking shown and appears when goal reaches 1 without re-dispatching', async () => {
    ui(s => { s.goal = 0; });
    const trackSpy = vi.spyOn(platform, 'track');
    startInstallPrompt();
    fireBeforeInstallPrompt();

    const { container, findByRole, queryByRole } = render(<InstallOffer enabled />);
    expect(container.innerHTML).toBe('');
    expect(queryByRole('button', { name: 'Install the game' })).toBeNull();
    expect(trackSpy).not.toHaveBeenCalledWith('pwa_install_prompt', expect.objectContaining({ state: 'shown' }));

    ui(s => { s.goal = 1; });
    await findByRole('button', { name: 'Install the game' });
    await waitFor(() => expect(trackSpy).toHaveBeenCalledWith('pwa_install_prompt', expect.objectContaining({ state: 'shown' })));
  });

  it('hides the iOS Safari hint at goal 0 and shows it once goal reaches 1', async () => {
    ui(s => { s.goal = 0; });
    setUserAgent(IOS_SAFARI_UA);
    startInstallPrompt();

    const { container } = render(<InstallOffer enabled />);
    expect(container.innerHTML).toBe('');

    ui(s => { s.goal = 1; });
    await waitFor(() => expect(container.textContent).toContain('Share → Add to Home Screen'));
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

describe('PWA TitleInstallHint', () => {
  const HINT = 'Install the game: works offline, starts in one tap';

  it('shows the pitch with the in-game offer and prompts on click', async () => {
    startInstallPrompt();
    const { prompt } = fireBeforeInstallPrompt('accepted');
    const game = render(<InstallOffer enabled />);
    expect(game.container.textContent).toContain('Enjoying the game?');
    game.unmount();

    const title = render(<TitleInstallHint enabled />);
    fireEvent.click(title.getByRole('button', { name: HINT }));
    await waitFor(() => expect(prompt).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(title.container.innerHTML).toBe(''));
  });

  it('tracks shown once per prompt across the title hint and the in-game offer', async () => {
    const trackSpy = vi.spyOn(platform, 'track');
    startInstallPrompt();
    fireBeforeInstallPrompt();
    render(<TitleInstallHint enabled />);
    render(<InstallOffer enabled />);
    await waitFor(() => expect(trackSpy).toHaveBeenCalledWith('pwa_install_prompt', expect.objectContaining({ state: 'shown' })));
    expect(trackSpy.mock.calls.filter(c => c[0] === 'pwa_install_prompt').length).toBe(1);
  });

  it('is hidden in the same cases as the in-game offer', () => {
    const hidden = () => {
      const both = [render(<TitleInstallHint enabled />), render(<InstallOffer enabled />)];
      for (const r of both) { expect(r.container.innerHTML).toBe(''); r.unmount(); }
    };
    startInstallPrompt();
    // No prompt captured and not iOS Safari.
    hidden();
    fireBeforeInstallPrompt();
    // Portal builds.
    for (const r of [render(<TitleInstallHint />), render(<TitleInstallHint enabled={false} />)]) {
      expect(r.container.innerHTML).toBe('');
      r.unmount();
    }
    // Before the first goal.
    ui(s => { s.goal = 0; });
    hidden();
    ui(s => { s.goal = 1; });
    // Standalone.
    setStandalone(true);
    hidden();
    setStandalone(false);
    // During the tutorial.
    tutorial.value = { step: 0, base: tutorialBase(game.s) };
    hidden();
    tutorial.value = null;
    // Installed, with the captured prompt still there: the installed gate alone hides both.
    appInstalled.value = true;
    expect(deferredInstallPrompt.value).not.toBeNull();
    hidden();
    appInstalled.value = false;
    // After the appinstalled event (which also drops the prompt).
    window.dispatchEvent(new Event('appinstalled'));
    hidden();
  });

  it('reserves its slot before beforeinstallprompt so the link appears without a layout shift', async () => {
    Object.defineProperty(window, 'onbeforeinstallprompt', { value: null, configurable: true, writable: true });
    try {
      startInstallPrompt();
      const { container, findByRole } = render(<TitleInstallHint enabled />);
      const slot = container.querySelector('.title-install');
      expect(slot).not.toBeNull();
      expect(slot!.getAttribute('aria-hidden')).toBe('true');
      expect(container.querySelectorAll('button:not([tabindex="-1"])').length).toBe(0);

      fireBeforeInstallPrompt();
      await findByRole('button', { name: HINT });
      // Same element, now the live hint: nothing was inserted above or below the title actions.
      expect(container.querySelector('.title-install')).toBe(slot);
      expect(slot!.getAttribute('aria-hidden')).toBeNull();
    } finally {
      Reflect.deleteProperty(window, 'onbeforeinstallprompt');
    }
  });

  it('reserves no slot when the gate fails or the browser cannot prompt', () => {
    startInstallPrompt();
    expect(render(<TitleInstallHint enabled />).container.innerHTML).toBe('');
    Object.defineProperty(window, 'onbeforeinstallprompt', { value: null, configurable: true, writable: true });
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
      startInstallPrompt();
      expect(render(<TitleInstallHint enabled />).container.innerHTML).toBe('');
    } finally {
      Reflect.deleteProperty(window, 'onbeforeinstallprompt');
    }
  });

  it('moves focus back through onClose after dismissal and after the install prompt', async () => {
    startInstallPrompt();
    fireBeforeInstallPrompt('dismissed');
    const onClose = vi.fn();
    const first = render(<TitleInstallHint enabled onClose={onClose} />);
    fireEvent.click(first.getByRole('button', { name: HINT }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    first.unmount();

    fireBeforeInstallPrompt();
    const second = render(<TitleInstallHint enabled onClose={onClose} />);
    fireEvent.click(second.getByRole('button', { name: 'Dismiss install offer' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
  });

  it('uses a labelled group, not a landmark', () => {
    startInstallPrompt();
    fireBeforeInstallPrompt();
    const { getByRole, queryByRole } = render(<TitleInstallHint enabled />);
    expect(getByRole('group', { name: 'Install the game' })).toBeTruthy();
    expect(queryByRole('region')).toBeNull();
  });

  it('shares the dismissal with the in-game offer', async () => {
    startInstallPrompt();
    fireBeforeInstallPrompt();
    const title = render(<TitleInstallHint enabled />);
    fireEvent.click(title.getByRole('button', { name: 'Dismiss install offer' }));
    await waitFor(() => expect(title.container.innerHTML).toBe(''));
    expect(localStorage.getItem(INSTALL_DISMISSED_KEY)).toBe('1');
    const game = render(<InstallOffer enabled />);
    expect(game.container.innerHTML).toBe('');
    game.unmount();
    title.unmount();

    // And the other way round, persisted across sessions.
    localStorage.clear();
    resetInstallPromptForTests();
    startInstallPrompt();
    fireBeforeInstallPrompt();
    const offer = render(<InstallOffer enabled />);
    fireEvent.click(offer.getByRole('button', { name: 'Dismiss install offer' }));
    offer.unmount();
    resetInstallPromptForTests();
    startInstallPrompt();
    fireBeforeInstallPrompt();
    expect(render(<TitleInstallHint enabled />).container.innerHTML).toBe('');
  });

  it('unfolds the Add to Home Screen steps on iOS Safari (PL and EN)', async () => {
    setUserAgent(IOS_SAFARI_UA);
    startInstallPrompt();
    const en = render(<TitleInstallHint enabled />);
    const link = en.getByRole('button', { name: HINT });
    const steps = en.container.querySelector('.pwa-install-ios') as HTMLElement;
    expect(steps.textContent).toContain('Share → Add to Home Screen');
    expect(steps.hidden).toBe(true);
    expect(link.getAttribute('aria-expanded')).toBe('false');
    expect(link.getAttribute('aria-controls')).toBe(steps.id);
    fireEvent.click(link);
    await waitFor(() => expect(steps.hidden).toBe(false));
    expect(link.getAttribute('aria-expanded')).toBe('true');
    en.unmount();

    prefs.value = { lang: 'pl', mute: true };
    const pl = render(<TitleInstallHint enabled />);
    fireEvent.click(pl.getByRole('button', { name: 'Zainstaluj grę: działa offline, startuje jednym kliknięciem' }));
    const plSteps = pl.container.querySelector('.pwa-install-ios') as HTMLElement;
    await waitFor(() => expect(plSteps.hidden).toBe(false));
    expect(plSteps.textContent).toContain('Udostępnij → Dodaj do ekranu początkowego');
  });
});
