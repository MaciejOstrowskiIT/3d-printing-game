import { useId } from 'preact/hooks';
import { t } from '../i18n';
import { consent, setConsent, statsAvailable } from '../consent';

/** Settings row: the switch for anonymous statistics, with what is and is not sent. Hidden in builds without statistics. */
export function StatsSetting() {
  const hintId = useId();
  if (!statsAvailable()) return null;
  const on = consent.value === 'on';
  return (
    <div class="set-row set-stats">
      <label class="set-check">
        <input type="checkbox" checked={on} aria-describedby={hintId} onChange={e => setConsent(e.currentTarget.checked ? 'on' : 'off')} />
        {t('consentSetting')}
      </label>
      <p id={hintId} class="hint">{t(on ? 'consentSettingOn' : 'consentSettingOff')}</p>
    </div>
  );
}
