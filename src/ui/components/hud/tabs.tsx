import { TREE } from '../../../content/tree';
import { freePts } from '../../../core/formulas';
import { has } from '../../../core/state';
import { nodeStatus, researchUnlocked } from '../../../systems/research';
import { fmt, t } from '../../i18n';
import { newContent } from '../../newContent';
import { ui, useS } from '../../store';
import { MAIN_PANEL_ID, tabId } from '../../tablist';
import { MenuButton } from './menuSheet';
import { NewContentDot, NewContentText } from './newContentDot';

/** Whether the Research tab is unlocked yet. */
export const useResearchUnlocked = () => useS(researchUnlocked);

/** Pending items in Research (buyable nodes + free points) and the Workshop alert flag. */
export function useBadges() {
  // Nothing to count while Research is locked: the phone dock shows the tab disabled, and a count there looked like
  // unlocks the player could not reach yet.
  const research = useS(s => researchUnlocked(s) ? TREE.filter(n => nodeStatus(s, n) === 'ready').length + Math.max(0, freePts(s)) : 0);
  const workshop = useS(s => s.tab !== 'w' && s.ph === 1 && ((!!s.ord && !s.ord.acc) || (s.brk > 0 && !(has(s, 'kamera') && s.amOn.kamera))));
  return { research, workshop, fresh: newContent.value };
}

/** Tab badges: the dot is decoration, screen readers hear the hidden text instead. */
export const AlertDot = () => <><span class="dot" aria-hidden="true">!</span><span class="sr-only">{t('tabAlert')}</span></>;
export const CountDot = ({ n, fresh }: { n: number; fresh: boolean }) =>
  <>
    <span class={'dot ready-count' + (fresh ? ' new-ready' : '')} key={n} aria-hidden="true">{fmt(n)}</span>
    <span class="sr-only">{t('tabReady', n)}</span>{fresh && <NewContentText />}
  </>;

/** Tab icons for the desktop/tablet navigation strip (24×24 stroke icons matching the phone dock). */
const ICON_WORKSHOP = 'M4 4h16v16H4zM8 15h8M10 4v6h4V4';
const ICON_RESEARCH = 'M6 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5M18 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5M12 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5M7.5 8l3.5 8M16.5 8 13 16';
const ICON_ACHIEVEMENTS = 'M8 20h8M12 14v6M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3';

const TabIcon = ({ d }: { d: string }) => (
  <svg class="tab-ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

/** The main game tabs. In the HUD they sit in a `role="tablist"`; with `nav` they are plain navigation buttons that
 *  mark the current view with `aria-current` (the phone dock in space, where Menu takes the Achievements slot). */
export function Tabs({ class: cls, nav }: { class?: string; nav?: boolean }) {
  const tab = useS(s => s.tab);
  const unlocked = useResearchUnlocked();
  const b = useBadges();
  const props = (id: 'w' | 'r' | 'a') => nav
    ? { 'aria-current': tab === id ? ('page' as const) : undefined }
    : { id: tabId(id), role: 'tab' as const, 'aria-selected': tab === id, 'aria-controls': MAIN_PANEL_ID, tabIndex: tab === id ? 0 : -1 };
  return (
    <>
      <button class={'tab tabW ' + (cls ?? '')} {...props('w')} onClick={() => ui(s => { s.tab = 'w'; })}>
        {!nav && <TabIcon d={ICON_WORKSHOP} />}
        <span>{t('tabW')}</span>{b.workshop ? <AlertDot /> : b.fresh.materials.length > 0 && <NewContentDot />}
      </button>
      {unlocked && (
        <button data-tut="research" class={'tab tabR ' + (cls ?? '')} {...props('r')} onClick={() => ui(s => { s.tab = 'r'; })}>
          {!nav && <TabIcon d={ICON_RESEARCH} />}
          <span>{t('tabR')}</span>{b.research > 0 && <CountDot n={b.research} fresh={b.fresh.research} />}
        </button>
      )}
      {/* The phone dock (space) has Menu in the last slot; Achievements live in its sheet. */}
      {nav ? <MenuButton /> : (
        <button class={'tab tabA ' + (cls ?? '')} {...props('a')} onClick={() => ui(s => { s.tab = 'a'; })}>
          <TabIcon d={ICON_ACHIEVEMENTS} />
          <span>{t('tabA')}</span>{b.fresh.achievements && <NewContentDot />}
        </button>
      )}
    </>
  );
}
