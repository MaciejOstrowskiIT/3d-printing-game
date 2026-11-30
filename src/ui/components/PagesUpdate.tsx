import { signal } from '@preact/signals';
import { pwaUpdate as en } from '../../content/i18n/en/pwa';
import { pwaUpdate as pl } from '../../content/i18n/pl/pwa';
import { watchPagesWorker } from '../../platform/pagesWorker';
import { prefs } from '../i18n';

const reload = signal<(() => void) | null>(null);

export function startPagesUpdates() {
  void watchPagesWorker(next => { reload.value = next; });
}

export function PagesUpdate() {
  const update = reload.value;
  return update && (
    <div class="pages-update" aria-live="polite">
      <button type="button" class="btn-main" onClick={update}>{prefs.value.lang === 'pl' ? pl : en}</button>
    </div>
  );
}
