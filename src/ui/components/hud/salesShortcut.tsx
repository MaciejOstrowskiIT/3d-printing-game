import { t } from '../../i18n';
import { openSales } from '../workshop/salesPick';
import { HudIcon } from './icons';

/** From the stock panel to the Sales dialog of the main model, closing the panel on the way (focus goes back to the
 *  stock tile first, so closing Sales returns there). */
export function SalesShortcut({ close }: { close: () => void }) {
  return (
    <button type="button" class="pop-go" aria-haspopup="dialog" onClick={() => { close(); openSales(); }}>
      <span>{t('popGoSales')}</span><HudIcon name="go" class="chip-chev" />
    </button>
  );
}
