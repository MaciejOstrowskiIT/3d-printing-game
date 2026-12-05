import { reducedMotion } from '../../i18n';
import { scrollPageToTop } from '../../scroll';
import { hudOpenRequest, mobileView, ui } from '../../store';
import type { PopId } from './chip';

/** Phones show one Workshop view at a time (Production or Sales) and every HUD panel as a sheet. */
export const phoneLayout = () => typeof matchMedia === 'function' && matchMedia('(max-width: 820px)').matches;

let hudRequestNumber = 0;
export function openHudPanel(id: PopId) {
  hudOpenRequest.value = { id, n: ++hudRequestNumber };
}

/** Open the Research tab and scroll to the top (from the Compute tile or Workshop preview). */
export function goToResearch() {
  ui(s => { s.tab = 'r'; });
  scrollPageToTop();
}

/** The Sales card, from the stock panel: the Sales view on a phone, a scroll to the card on a wide screen. */
export function goToSales() {
  if (phoneLayout()) {
    mobileView.value = 's';
    ui(s => { s.tab = 'w'; });
    scrollPageToTop();
    return;
  }
  ui(s => { s.tab = 'w'; });
  requestAnimationFrame(() => document.querySelector('.workshop-sales')?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' }));
}
