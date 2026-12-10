import { scrollPageToTop } from '../../scroll';
import { hudOpenRequest, ui } from '../../store';
import type { PopId } from './chip';

let hudRequestNumber = 0;
export function openHudPanel(id: PopId) {
  hudOpenRequest.value = { id, n: ++hudRequestNumber };
}

/** Open the Research tab and scroll to the top (from the Compute tile or Workshop preview). */
export function goToResearch() {
  ui(s => { s.tab = 'r'; });
  scrollPageToTop();
}
