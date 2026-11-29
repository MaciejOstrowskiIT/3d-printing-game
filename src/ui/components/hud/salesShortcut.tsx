import { t } from '../../i18n';
import { goToSales } from './goTo';
import { HudIcon } from './icons';

/** From the stock panel to the Sales card (prices and sales), closing the panel on the way. */
export function SalesShortcut({ close }: { close: () => void }) {
  return (
    <button type="button" class="pop-go" onClick={() => { close(); goToSales(); }}>
      <span>{t('popGoSales')}</span><HudIcon name="go" class="chip-chev" />
    </button>
  );
}
