import { useId } from 'preact/hooks';
import { UI_SCALE_DEFAULT, UI_SCALE_MAX, UI_SCALE_MIN } from '../../platform/uiScale';
import { fmt, t } from '../i18n';
import { resetUiScale, setUiScale, uiScale } from '../uiScale';

/** Settings row: per-device UI scale slider (70–120%, step 1%) with live preview and quick reset to 100%. */
export function UiScaleSetting() {
  const scale = uiScale.value;
  const inputId = useId();
  const hintId = useId();
  const label = fmt(scale) + '%';
  return (
    <div class="set-row set-ui-scale">
      <div class="set-ui-scale-head">
        <label for={inputId}>{t('setUiScale')}</label>
        <button type="button" class="set-ui-scale-reset" disabled={scale === UI_SCALE_DEFAULT} onClick={() => resetUiScale()}>
          {t('setUiScaleReset')}
        </button>
      </div>
      <div class="set-range set-ui-scale-range">
        <input
          id={inputId}
          type="range"
          min={UI_SCALE_MIN}
          max={UI_SCALE_MAX}
          step="1"
          value={scale}
          aria-valuetext={label}
          aria-describedby={hintId}
          onInput={e => setUiScale(Number(e.currentTarget.value))}
        />
        <output htmlFor={inputId}>{label}</output>
      </div>
      <p id={hintId} class="hint">{t('setUiScaleHint')}</p>
    </div>
  );
}
