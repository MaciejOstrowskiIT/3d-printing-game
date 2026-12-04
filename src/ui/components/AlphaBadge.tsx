import { t } from '../i18n';
import { dialog } from '../store';
import { TEXT, debugEnabled } from '../debugMenu';

/** Faint corner badge: the game is an early version. It ignores pointer events so it never blocks the UI, except with
 *  `?debug` in the link (in the game, not on the title screen), where it opens the debug menu. */
export function AlphaBadge({ debug = false }: { debug?: boolean }) {
  if (debug && debugEnabled) {
    return <button type="button" class="alpha-badge debug" title={TEXT.menu} onClick={() => { dialog.value = 'debug'; }}>{t('alphaLabel')}</button>;
  }
  return <div class="alpha-badge" title={t('alphaTip')} aria-hidden="true">{t('alphaLabel')}</div>;
}
