import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { HintCoach } from './coach/hintCoach';
import { motionEffect, prefs, t } from '../i18n';
import { monitorNewContent } from '../newContent';
import { act, dialog, pageVisible, saveConflict, screen, ui, useS } from '../store';
import { Toasts } from './Achievements';
import { AlphaBadge, STAGING_LABEL } from './AlphaBadge';
import { STAGING } from '../../platform/Platform';
import { debugEnabled } from '../debugMenu';
import { AwayDialog } from './AwayDialog';
import { DebugMenu } from './DebugMenu';
import { MenuButton, MenuSheet } from './hud/menuSheet';
import { NewContentDot } from './hud/newContentDot';
import { NotificationToasts } from './hud/notifications';
import { PlayerDialogs } from './PlayerDialogs';
import { ShopDialogHost } from './ShopDialogHost';
import { SaveConflictDialog } from './SaveConflictDialog';
import { SaveLoadedNotice } from './SaveLoadedNotice';
import { saveLoadedNotice } from '../saveLoadedNotice';
import { Title } from './Title';
import { End } from './End';
import { Hud } from './Hud';
import { AlertDot, CountDot, Tabs, useBadges, useResearchUnlocked } from './hud/tabs';
import { MAIN_PANEL_ID, tabId } from '../tablist';
import { handleAppScrollKey, scrollPageToTop } from '../scroll';
import { LogAnnouncer } from './side/logAnnouncer';
import { Research } from './Research';
import { AchievementsCard } from './Achievements';
import { Side } from './Side';
import { PrintButton } from './side/printControls';
import { Settings } from './side/settings';
import { Workshop } from './Workshop';
import { TutorialOverlay } from './tutorial/overlay';
import { FxLayer } from './fx/fxLayer';
import { OrdersSlot } from './workshop/orders';
import { openSales } from './workshop/salesPick';

const NavIcon = ({ d }: { d: string }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>
);

/** Phone navigation: the Workshop, Sales (a dialog for the main model), Print in the middle, Research, Menu. A navigation
 *  bar, not a tablist (Print and Sales are actions): the current page is marked with `aria-current`. */
function Dock() {
  const v = useS(s => ({ sp: s.ph === 2, tab: s.tab, sales: s.goal >= 1 }));
  const research = useResearchUnlocked();
  const b = useBadges();
  if (v.sp) return <nav class="dock" aria-label={t('tabsNav')}><Tabs nav /></nav>;
  const toWorkshop = () => { ui(s => { s.tab = 'w'; }); scrollPageToTop(); };
  const current = (yes: boolean) => (yes ? ('page' as const) : undefined);
  return (
    <nav class="dock nav4" aria-label={t('tabsNav')}>
      <button class="tab" aria-current={current(v.tab === 'w')} onClick={toWorkshop}>
        <NavIcon d="M4 4h16v16H4zM8 15h8M10 4v6h4V4" /><span>{t('navProd')}</span>{b.workshop ? <AlertDot /> : b.fresh.materials.length > 0 && <NewContentDot />}
      </button>
      <button class="tab" data-tut="sales" aria-haspopup="dialog" disabled={!v.sales} onClick={() => openSales()}>
        <NavIcon d="M4 20V10M10 20V4M16 20v-7M22 20H2" /><span>{t('navSales')}</span>
      </button>
      <PrintButton short />
      <button data-tut="research" class="tab" aria-current={current(v.tab === 'r')} disabled={!research} onClick={() => { ui(s => { s.tab = 'r'; }); scrollPageToTop(); }}>
        <NavIcon d="M6 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5M18 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5M12 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5M7.5 8l3.5 8M16.5 8 13 16" />
        <span>{t('tabR')}</span>{b.research > 0 && <CountDot n={b.research} fresh={b.fresh.research} />}
      </button>
      <MenuButton icon />
    </nav>
  );
}

export function App() {
  useLayoutEffect(monitorNewContent, []);
  const tab = useS(s => s.tab);
  const sp = useS(s => s.ph === 2);
  const lang = prefs.value.lang;
  const theme = prefs.value.theme ?? 'system';
  const textScale = prefs.value.textScale ?? 100;
  useLayoutEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useLayoutEffect(() => { document.documentElement.dataset.textScale = String(textScale); }, [textScale]);
  // Settings → Reduce motion (or the system setting) switches every animation off through one CSS hook.
  useLayoutEffect(() => motionEffect(reduced => {
    document.documentElement.dataset.motion = reduced ? 'reduced' : 'full';
  }), []);

  // Every tab opens at its top: a tab used to inherit the scroll position of the one before it and open half-way down.
  // Shortcuts that point at a card (noteTargets.ts, Orders) scroll in a later frame, so they still land on it.
  const shownTab = useRef(tab);
  useLayoutEffect(() => {
    if (shownTab.current === tab) return;
    shownTab.current = tab;
    scrollPageToTop();
  }, [tab]);

  useEffect(() => { document.body.classList.toggle('space', sp); }, [sp]);
  useEffect(() => { document.documentElement.lang = lang; document.title = (STAGING ? STAGING_LABEL + ' · ' : '') + t('pageTitle', t('title')); }, [lang]);
  useEffect(() => {
    // Holding Space repeats like holding the Print button (ui/components/common.tsx useHold): one press
    // at once, then one every 170 ms after 380 ms. The key's own auto-repeat is ignored, so its rate does not matter.
    let wait = 0, every = 0;
    const release = () => { clearTimeout(wait); clearInterval(every); wait = every = 0; };
    const press = () => pageVisible.peek() && screen.value === 'game' && !dialog.value && !saveLoadedNotice.peek() && act('print');
    const onKey = (e: KeyboardEvent) => {
      // Space on a focused control activates that control instead (the HUD chips are role="button" elements). The
      // Print button is the exception: clicking it focuses it, and Space must still repeat while held (#590).
      const editing = document.activeElement?.matches('button:enabled, [role="button"], input, textarea, select, [contenteditable]:not([contenteditable="false"])')
        && !document.activeElement.matches('.pbtn');
      if (screen.value !== 'game' || dialog.value || saveConflict.peek() || saveLoadedNotice.peek()) return;
      if (handleAppScrollKey(e)) return;
      if (e.code === 'Space' && !editing && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        if (e.repeat) return;
        release();
        if (press()) wait = window.setTimeout(() => {
          if (!pageVisible.peek()) return;
          every = window.setInterval(() => { if (!press()) release(); }, 170);
        }, 380);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      // The focused Print button would add a native click on keyup; the hold above already printed.
      if (screen.value === 'game' && document.activeElement?.matches('.pbtn')) e.preventDefault();
      release();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', release);
    return () => {
      release();
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', release);
    };
  }, []);

  if (screen.value === 'title') return (<><Title /><PlayerDialogs /><ShopDialogHost /><SaveConflictDialog /><SaveLoadedNotice /></>);

  return (
    <>
      <div class="app">
        <OrdersSlot top />
        <AlphaBadge debug />
        <Side />
        <div class="main">
          <Hud />
          <main class="content">
            <div id={MAIN_PANEL_ID} role="tabpanel" aria-labelledby={tabId(tab)}>
              {tab === 'r' ? <Research /> : tab === 'a' ? <AchievementsCard /> : <Workshop />}
            </div>
            <Settings class="mset" />
          </main>
        </div>
      </div>
      <Dock />
      <HintCoach />
      <LogAnnouncer />
      <AwayDialog />
      <NotificationToasts />
      <Toasts />
      <End />
      <MenuSheet />
      <PlayerDialogs />
      <ShopDialogHost />
      {debugEnabled && <DebugMenu />}
      <TutorialOverlay />
      <FxLayer />
      <SaveConflictDialog />
      <SaveLoadedNotice />
    </>
  );
}
