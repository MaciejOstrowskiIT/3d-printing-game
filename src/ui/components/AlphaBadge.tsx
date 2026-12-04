import { t } from '../i18n';
import { dialog } from '../store';
import { STAGING } from '../../platform/Platform';
import { TEXT, debugEnabled } from '../debugMenu';

/** Faint corner badge: the game is an early version. It ignores pointer events so it never blocks the UI, except with
 *  `?debug` in the link (in the game, not on the title screen), where it opens the debug menu. */
export function AlphaBadge({ debug = false }: { debug?: boolean }) {
  if (debug && debugEnabled) {
    return <button type="button" class="alpha-badge debug" title={TEXT.menu} onClick={() => { dialog.value = 'debug'; }}>{STAGING ? TEXT.staging : t('alphaLabel')}</button>;
  }
  return <div class="alpha-badge" title={t('alphaTip')} aria-hidden="true">{STAGING ? TEXT.staging : t('alphaLabel')}</div>;
}
