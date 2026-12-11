import { useEffect, useRef, useState } from 'preact/hooks';
import { createState } from '../../core/state';
import { AlphaBadge } from './AlphaBadge';
import { count, fmt, t } from '../i18n';
import { mountPrinter } from '../scene/printer';
import { storageGet, storageSet } from '../../platform/Platform';
import { TUTORIAL_KEY } from '../../systems/tutorial';
import { consent, statsAvailable } from '../consent';
import { dialog, game, retryUnreadableSave, startGame, startTutorial, unreadableSave, useS } from '../store';
import { ConsentNotice } from './ConsentNotice';
import { Settings } from './side/settings';
import { TitleInstallHint } from './TitleInstallHint';

/** Title screen: animated printer, continue / new game / load save, settings and bug reporting. */
export function Title() {
  const svgRef = useRef<SVGSVGElement>(null);
  const [sure, setSure] = useState(false);
  const playRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // The title printer always prints, in the player's current filament colour. It is the only animation on the
    // screen, so it runs at the display rate (up to 60 fps) instead of the shared 20 fps slots.
    const demo = { ...createState(), auto: 2, col: game.s.col };
    const p = mountPrinter(svgRef.current!, () => demo, { fps: 60 });
    playRef.current?.focus();
    return () => p.destroy();
  }, []);
  useEffect(() => { if (!sure) return; const id = setTimeout(() => setSure(false), 4000); return () => clearTimeout(id); }, [sure]);

  const v = useS(s => ({ has: s.total > 0 || s.meta.runs > 0, total: Math.floor(s.total), line: s.meta.runs + 1 }));
  const hadSave = v.has;
  // First launch (no save): offer the tutorial once, after any pending analytics consent question is answered.
  const [offer, setOffer] = useState(() => !hadSave && !storageGet('drukarnia-tutorial-offer'));
  const dismissOffer = () => { storageSet('drukarnia-tutorial-offer', '1'); setOffer(false); };
  const consentPending = statsAvailable() && consent.value === 'unset';
  const resume = !!storageGet(TUTORIAL_KEY);
  return (
    <div class="title-screen">
      <div class={hadSave ? 'title-box' : 'title-box title-first'}>
        <div class="title-brand">
          <figure class="title-pic"><svg ref={svgRef} viewBox="0 0 320 240" role="img" aria-hidden="true" /></figure>
          <h1>{t('title')}</h1>
          <p class="tagline">{t('tagline')}</p>
          {hadSave && <p class="summary">{t('tSummary', count('figurines', v.total), fmt(v.line))}</p>}
        </div>
        <div class="title-menu">
          {offer && !consentPending && (
            <div class="tut-offer" role="group" aria-label={t('tutOpen')}>
              <p>{t('tutOfferText')}</p>
              <div>
                <button class="pbtn" onClick={() => { dismissOffer(); startTutorial(); }}>{t('tutOfferPlay')}</button>
                <button class="ghost" onClick={dismissOffer}>{t('tutOfferSkip')}</button>
              </div>
            </div>
          )}
          {unreadableSave.value && <UnreadableSaveNotice />}
          <ConsentNotice />
          <div class="title-actions">
            <button ref={playRef} class="pbtn" onClick={() => startGame()}>{hadSave ? t('tContinue') : t('tPlay')}</button>
            {hadSave && (
              <button class="ghost" onClick={() => { if (sure) startGame(true); else setSure(true); }}>{sure ? t('tNewSure') : t('tNew')}</button>
            )}
            <button class="ghost" onClick={() => startTutorial()}>{resume ? t('tutContinue') : t('tutOpen')}</button>
            <button class="ghost" onClick={() => { dialog.value = 'save'; }}>{t('sOpen')}</button>
          </div>
          {__PAGES_PWA__ && <TitleInstallHint onClose={() => playRef.current?.focus()} />}
          <Settings class="settings title-settings" />
        </div>
      </div>
      <AlphaBadge />
      <p class="build-id">{t('buildLabel', __BUILD__)}</p>
    </div>
  );
}

/** A stored save could not be loaded: it was kept aside (store.ts, UNREADABLE_KEY), never overwritten. */
function UnreadableSaveNotice() {
  const [still, setStill] = useState(false);
  const retry = () => setStill(!retryUnreadableSave(() => { unreadableSave.value = false; }));
  return (
    <div class="tut-offer save-unreadable" role="alert">
      <p>{t('tUnreadable')}</p>
      {still && <p>{t('tUnreadableStill')}</p>}
      <div>
        <button class="pbtn" onClick={retry}>{t('tUnreadableRetry')}</button>
        <button class="ghost" onClick={() => { unreadableSave.value = false; }}>{t('tUnreadableHide')}</button>
      </div>
    </div>
  );
}
