import { t } from '../i18n';
import { dialog } from '../store';
import { NEW_UI, STAGING } from '../../platform/Platform';
import { TEXT, debugEnabled } from '../debugMenu';

export const STAGING_LABEL = NEW_UI ? 'NEW UI' : 'STAGING';

/** Faint corner badge: the game is an early version. It ignores pointer events so it never blocks the UI, except with
 *  `?debug` in the link (in the game, not on the title screen), where it opens the debug menu. */
export function AlphaBadge({ debug = false }: { debug?: boolean }) {
  const label = STAGING ? STAGING_LABEL : t('alphaLabel');
  return (
    <>
      {STAGING && <><div class="staging-bar" aria-hidden="true" /><div class="staging-tag" aria-hidden="true">{STAGING_LABEL}</div></>}
      {debug && debugEnabled
        ? <button type="button" class="alpha-badge debug" title={TEXT.menu} onClick={() => { dialog.value = 'debug'; }}>{label}</button>
        : <div class="alpha-badge" title={t('alphaTip')} aria-hidden="true">{label}</div>}
    </>
  );
}
