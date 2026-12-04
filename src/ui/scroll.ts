const EDITING = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="tablist"], [role="slider"]';

/** Returns `.app` when it is the active mobile App Shell scroll container, else `null`. */
export function appScrollContainer(): HTMLElement | null {
  const app = document.querySelector<HTMLElement>('.app');
  return app && /auto|scroll/.test(getComputedStyle(app).overflowY) ? app : null;
}

/** Scrolls the active page scroller to the top: `.app` when it is the mobile App Shell scroll container, else `window`. */
export function scrollPageToTop() {
  const app = appScrollContainer();
  if (app) {
    app.scrollTop = 0;
    return;
  }
  window.scrollTo({ top: 0 });
}

/** Forwards page-level scroll keys to `.app` when the root document is locked on narrow viewports and focus is outside `.app`
 *  (e.g. on `document.body` right after load or on a `.dock` button). Returns `true` when the key was handled. */
export function handleAppScrollKey(e: KeyboardEvent): boolean {
  if (e.altKey || e.ctrlKey || e.metaKey) return false;
  const app = appScrollContainer();
  if (!app) return false;
  const active = document.activeElement;
  if (active && (app.contains(active) || active.closest('dialog, .hud-pop') || active.matches(EDITING))) return false;
  const page = Math.max(120, Math.round(app.clientHeight * 0.85));
  switch (e.key) {
    case 'PageDown': app.scrollBy({ top: page }); break;
    case 'PageUp': app.scrollBy({ top: -page }); break;
    case 'ArrowDown': app.scrollBy({ top: 40 }); break;
    case 'ArrowUp': app.scrollBy({ top: -40 }); break;
    case 'Home': app.scrollTo({ top: 0 }); break;
    case 'End': app.scrollTo({ top: app.scrollHeight }); break;
    default: return false;
  }
  e.preventDefault();
  return true;
}
