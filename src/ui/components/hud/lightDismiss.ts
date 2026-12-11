/** Cancels the click that follows a dismissing tap, so a tap outside a HUD sheet only closes it and does not also
 *  activate what lies under it. The guard ends after the click or, if no click comes (a scroll gesture), shortly after. */
export function swallowNextClick(ms = 600) {
  const stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); done(); };
  const done = () => { clearTimeout(timer); document.removeEventListener('click', stop, true); };
  const timer = setTimeout(done, ms);
  document.addEventListener('click', stop, true);
}
