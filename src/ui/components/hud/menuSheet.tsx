import { useLayoutEffect, useRef } from 'preact/hooks';
import { ACHIEVEMENTS } from '../../../content/achievements';
import { shopOpen as shopOpenEn } from '../../../content/i18n/en/shop';
import { shopOpen as shopOpenPl } from '../../../content/i18n/pl/shop';
import { fmt, prefs, t } from '../../i18n';
import { newContent } from '../../newContent';
import { reporter } from '../../report';
import { scrollPageToTop } from '../../scroll';
import { shopAvailable } from '../../shop';
import { dialog, ui, useS } from '../../store';
import { NewContentDot } from './newContentDot';

const GEAR = 'M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z';

/** The Menu button in the phone dock: there is one at a time (workshop or space dock). */
const menuButton = () => document.querySelector<HTMLElement>('.dock .menu-btn');

/** The last slot of the phone dock. It opens the menu sheet, carries the new-achievement dot and is the current view
 *  while Achievements is open (Achievements live in the sheet). */
export function MenuButton({ icon }: { icon?: boolean }) {
  const current = useS(s => s.tab === 'a');
  return (
    <button class="tab menu-btn" aria-haspopup="dialog" aria-expanded={dialog.value === 'menu'} aria-current={current ? 'page' : undefined}
      onClick={() => { dialog.value = 'menu'; }}>
      {icon && <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={GEAR} /></svg>}
      <span>{t('navMenu')}</span>{newContent.value.achievements && <NewContentDot />}
    </button>
  );
}

/** Phone menu: a bottom sheet over the dock with Achievements, Settings, Save and Report a bug. A modal dialog: focus
 *  moves inside, and it closes on ×, a tap outside and Escape, with the focus back on the Menu button. */
export function MenuSheet() {
  const open = dialog.value === 'menu';
  const ref = useRef<HTMLDialogElement>(null);
  const got = useS(s => s.ach.length);
  useLayoutEffect(() => {
    const modal = ref.current;
    if (!open || !modal) return;
    modal.showModal();
    return () => {
      if (!modal.open) return;
      modal.close();
      menuButton()?.focus({ preventScroll: true });
    };
  }, [open]);
  const close = () => { dialog.value = null; };
  // Close the sheet before the next view or dialog opens, so that dialog returns the focus to the Menu button.
  const leave = (next: () => void) => {
    ref.current?.close();
    menuButton()?.focus({ preventScroll: true });
    next();
  };
  const achievements = () => leave(() => { dialog.value = null; ui(s => { s.tab = 'a'; }); scrollPageToTop(); });
  const to = (d: 'settings' | 'save' | 'report' | 'stats' | 'shop') => () => leave(() => { dialog.value = d; });
  const shopLabel = prefs.value.lang === 'pl' ? shopOpenPl : shopOpenEn;
  return (
    <dialog ref={ref} class="modal menu-sheet" aria-labelledby="menu-title" onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      {open && (
        <div class="modal-box">
          <div class="ch"><h2 id="menu-title">{t('menuTitle')}</h2><button autofocus class="x" onClick={close} aria-label={t('popClose')}>×</button></div>
          <ul class="menu-list">
            <li><button onClick={achievements}><span>{t('tabA')}{newContent.value.achievements && <NewContentDot />}</span><small>{fmt(got) + ' / ' + fmt(ACHIEVEMENTS.length)}</small></button></li>
            <li><button onClick={to('stats')}><span>{t('statsOpen')}</span></button></li>
            <li><button onClick={to('settings')}><span>{t('setOpen')}</span></button></li>
            {shopAvailable.value && <li><button class="shop-open" onClick={to('shop')}><span>{shopLabel}</span></button></li>}
            <li><button onClick={to('save')}><span>{t('menuSave')}</span><small>{t('menuSaveHint')}</small></button></li>
            {reporter.enabled && <li><button class="report-btn" onClick={to('report')}><span>{t('menuReport')}</span></button></li>}
          </ul>
        </div>
      )}
    </dialog>
  );
}
