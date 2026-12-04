import { scrollPageToTop } from '../../scroll';
import { hudOpenRequest, ui } from '../../store';
import type { PopId } from './chip';

let hudRequestNumber = 0;
export function openHudPanel(id: PopId) {
  hudOpenRequest.value = { id, n: ++hudRequestNumber };
}

/** The Research tab, from the Compute tile. */
export function goToResearch() {
  ui(s => { s.tab = 'r'; });
  scrollPageToTop();
}
