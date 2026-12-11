/** Real controls a dismissing tap may still press (a Buy button, a dock tab, another HUD tile). */
const CONTROL = 'button, a[href], input, select, textarea, label, summary, [role=button], [role=tab], [role=link]';

/** After a tap outside a HUD sheet closes it, cancels the following click only when it would land on a non-control
 *  surface with its own click handler (a model tile's background opens the Sales dialog), so closing the sheet never
 *  opens something else by accident while a tap on a real control still works. The guard ends after that click or, if
 *  no click comes (a scroll gesture), shortly after. */
export function swallowNextClick(ms = 600) {
  const stop = (e: Event) => {
    done();
    if (e.target instanceof Element && e.target.closest(CONTROL)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const done = () => { clearTimeout(timer); document.removeEventListener('click', stop, true); };
  const timer = setTimeout(done, ms);
  document.addEventListener('click', stop, true);
}
