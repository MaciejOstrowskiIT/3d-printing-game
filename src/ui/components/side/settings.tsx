import { shopOpen as shopOpenEn } from '../../../content/i18n/en/shop';
import { shopOpen as shopOpenPl } from '../../../content/i18n/pl/shop';
import { prefs, t } from '../../i18n';
import { reporter } from '../../report';
import { shopAvailable } from '../../shop';
import { dialog } from '../../store';

export function Settings({ class: cls }: { class: string }) {
  const shopLabel = prefs.value.lang === 'pl' ? shopOpenPl : shopOpenEn;
  return (
    <div class={cls}>
      <button onClick={() => { dialog.value = 'settings'; }}>{t('setOpen')}</button>
      {shopAvailable.value && <button class="shop-open" aria-haspopup="dialog" onClick={() => { dialog.value = 'shop'; }}>{shopLabel}</button>}
      <button onClick={() => { dialog.value = 'stats'; }}>{t('statsOpen')}</button>
      {reporter.enabled && <button class="report-btn" onClick={() => { dialog.value = 'report'; }}><span aria-hidden="true">🐞</span> {t('rOpen')}</button>}
    </div>
  );
}
