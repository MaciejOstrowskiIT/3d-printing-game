/** Scrolls the active page scroller to the top: `.app` when it is the mobile App Shell scroll container, else `window`. */
export function scrollPageToTop() {
  const app = document.querySelector<HTMLElement>('.app');
  if (app && /auto|scroll/.test(getComputedStyle(app).overflowY)) {
    app.scrollTop = 0;
    return;
  }
  window.scrollTo({ top: 0 });
}
