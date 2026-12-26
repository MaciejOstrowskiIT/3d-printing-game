import { useEffect, useRef, useState } from 'preact/hooks';
import { supportsHaptics } from '../../platform/haptics';
import { fmt, fmtAs, prefs, reducedMotion, setPrefs, t, workshopAccordionEnabled, type Notation, type TextScale, type Theme } from '../i18n';
import { dialog, resetGame } from '../store';
import { useModalDialog } from './common';
import { WorkshopNameSetting } from './WorkshopNameSetting';
import { UiScaleSetting } from './UiScaleSetting';
import { PlaytimeSetting } from './hud/playtime';
import { StatsSetting } from './StatsSetting';

const NOTATIONS: [Notation, 'setNotationShort' | 'setNotationScientific' | 'setNotationFull'][] =
  [['short', 'setNotationShort'], ['scientific', 'setNotationScientific'], ['full', 'setNotationFull']];
const THEMES = [['system', 'setThemeSystem'], ['light', 'setThemeLight'], ['dark', 'setThemeDark'], ['contrast', 'setThemeContrast']] as const satisfies
  readonly [Theme, 'setThemeSystem' | 'setThemeLight' | 'setThemeDark' | 'setThemeContrast'][];
const TEXT_SCALES = [[100, 'setTextSize100'], [115, 'setTextSize115'], [130, 'setTextSize130']] as const satisfies
  readonly [TextScale, 'setTextSize100' | 'setTextSize115' | 'setTextSize130'][];

/** Player preferences and access to save and reset actions. */
export function SettingsDialog() {
  const open = dialog.value === 'settings';
  const ref = useRef<HTMLDialogElement>(null);
  const [sure, setSure] = useState(false);
  const [localeFailed, setLocaleFailed] = useState(false);
  const replaceModal = useModalDialog(ref, open, () => { setSure(false); setLocaleFailed(false); });
  useEffect(() => {
    if (!open || !sure) return;
    const timeout = setTimeout(() => setSure(false), 4000);
    return () => clearTimeout(timeout);
  }, [open, sure]);
  const p = prefs.value;
  const chooseLanguage = (lang: typeof p.lang) => {
    setLocaleFailed(false);
    void setPrefs({ lang })?.catch(() => setLocaleFailed(true));
  };
  const close = () => { dialog.value = null; };
  const volume = Math.round((p.volume ?? 1) * 100);
  const notation = p.notation ?? 'short';
  const restart = () => {
    if (!sure) {
      setSure(true);
      return;
    }
    resetGame('fresh');
    close();
  };
  return (
    <dialog ref={ref} class="modal settings-dialog" aria-labelledby="settings-title" onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div class="modal-box">
        <div class="ch"><h2 id="settings-title">{t('setTitle')}</h2><button autofocus class="x" onClick={close} aria-label={t('sClose')}>×</button></div>

        <div class="set-row">
          <label class="set-check"><input type="checkbox" checked={!p.mute} onChange={e => setPrefs({ mute: !e.currentTarget.checked })} />{t('setSound')}</label>
          <label class="set-range">{t('setVolume')}
            <input type="range" min="0" max="100" step="5" value={volume} disabled={p.mute} aria-valuetext={fmt(volume) + '%'}
              onInput={e => setPrefs({ volume: Number(e.currentTarget.value) / 100 })} />
            <output>{fmt(volume)}%</output>
          </label>
        </div>

        {supportsHaptics() && (
          <div class="set-row">
            <label class="set-check"><input type="checkbox" checked={p.vibration !== false} onChange={e => setPrefs({ vibration: e.currentTarget.checked })} />{t('setVibration')}</label>
          </div>
        )}

        <div class="set-row">
          <b id="set-lang">{t('setLanguage')}</b>
          <div class="set-choice" role="group" aria-labelledby="set-lang">
            <button aria-pressed={p.lang === 'pl'} onClick={() => chooseLanguage('pl')} lang="pl">{t('setLangPl')}</button>
            <button aria-pressed={p.lang === 'en'} onClick={() => chooseLanguage('en')} lang="en">{t('setLangEn')}</button>
          </div>
          {localeFailed && <p class="hint" role="alert">{t('setLangFailed')}</p>}
        </div>

        <div class="set-row">
          <b id="set-theme">{t('setTheme')}</b>
          <div class="set-choice" role="group" aria-labelledby="set-theme">
            {THEMES.map(([theme, key]) => (
              <button key={theme} aria-pressed={(p.theme ?? 'system') === theme} onClick={() => setPrefs({ theme })}>{t(key)}</button>
            ))}
          </div>
        </div>

        <div class="set-row">
          <b id="set-text-size">{t('setTextSize')}</b>
          <div class="set-choice" role="group" aria-labelledby="set-text-size">
            {TEXT_SCALES.map(([textScale, key]) => (
              <button key={textScale} aria-pressed={(p.textScale ?? 100) === textScale} onClick={() => setPrefs({ textScale })}>{t(key)}</button>
            ))}
          </div>
        </div>

        <UiScaleSetting />

        <div class="set-row">
          <b id="set-notation">{t('setNotation')}</b>
          <div class="set-choice" role="group" aria-labelledby="set-notation">
            {NOTATIONS.map(([id, key]) => (
              <button key={id} aria-pressed={notation === id} onClick={() => setPrefs({ notation: id })}>
                {t(key)}<small>{fmtAs(1234567, id)}</small>
              </button>
            ))}
          </div>
        </div>

        <div class="set-row">
          <label class="set-check"><input type="checkbox" checked={reducedMotion()} onChange={e => setPrefs({ motion: e.currentTarget.checked })} />{t('setMotion')}</label>
          <p class="hint">{t('setMotionHint')}</p>
        </div>

        <div class="set-row">
          <label class="set-check"><input type="checkbox" checked={p.hints !== false} onChange={e => setPrefs({ hints: e.currentTarget.checked })} />{t('setHints')}</label>
        </div>

        <div class="set-row">
          <label class="set-check"><input type="checkbox" checked={workshopAccordionEnabled()} onChange={e => setPrefs({ workshopAccordion: e.currentTarget.checked })} />{t('setWorkshopAccordion')}</label>
        </div>

        {open && <WorkshopNameSetting />}
        {open && <PlaytimeSetting />}
        {open && <StatsSetting />}

        <div class="set-row set-actions">
          <button onClick={() => replaceModal(() => { dialog.value = 'save'; })}>{t('sOpen')}</button>
          <button class="set-restart" data-other={sure ? t('reset') : t('sure')} onClick={restart}><span>{sure ? t('sure') : t('reset')}</span></button>
        </div>
      </div>
    </dialog>
  );
}
