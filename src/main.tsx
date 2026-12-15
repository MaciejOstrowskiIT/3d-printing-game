import { render } from 'preact';
// Fonts are bundled (Latin + Latin Extended for Polish) so the game makes no third-party requests.
import './fonts.css';
// Shared styles load in file-name order. The debug menu loads its own styles when it renders.
import.meta.glob(['./styles/[0-9][0-9]-*.css', '!./styles/13-debug-menu.css'], { eager: true });
import { PagesUpdate, startPagesUpdates } from './ui/components/PagesUpdate';
import { App } from './ui/components/App';
import { platform } from './ui/platform';
import { initAnalytics, track } from './ui/analytics';
import { startInstallPrompt } from './platform/installPrompt';
import { applyConsentHash } from './ui/consent';
import { reloadPrefs } from './ui/i18n';
import { reloadUiScale } from './ui/uiScale';
import { installDebugHook } from './ui/debug';
import { loadSavedGame, startLoop } from './ui/store';
import { installPerformanceRecorder } from './ui/qaPerformance';
import { installGoalUnlocks } from './ui/goalUnlocks';

// Apply per-device UI scale before boot/first render so the page never jumps on load.
reloadUiScale();
if (__PAGES_PWA__) startInstallPrompt({ onInstalled: () => track('pwa_app_installed') });

async function boot() {
  await platform.init();
  // Saves and preferences are read only now: on CrazyGames they come from the SDK's data module.
  try {
    await reloadPrefs();
  } catch {
    const splash = document.getElementById('boot');
    const retry = document.createElement('button');
    retry.textContent = 'Wczytaj ponownie / Reload';
    retry.onclick = () => location.reload();
    splash?.removeAttribute('aria-hidden');
    splash?.append(retry);
    return;
  }
  installGoalUnlocks();
  loadSavedGame();
  if (import.meta.env.MODE === 'qa') installPerformanceRecorder();
  render(__PAGES_PWA__ ? <><App /><PagesUpdate /></> : <App />, document.getElementById('app')!);
  const splash = document.getElementById('boot');
  splash?.classList.add('gone');
  setTimeout(() => splash?.remove(), 400);
  if (import.meta.env.DEV || (import.meta.env.MODE === 'qa' && location.hash === '#debug')) installDebugHook();
  startLoop();
  if (__PAGES_PWA__) startPagesUpdates();
  platform.loadingFinished();
  applyConsentHash();
  initAnalytics();
}
void boot();
