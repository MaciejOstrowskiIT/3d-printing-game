import { t } from '../i18n';
import { consent, setConsent, statsAvailable } from '../consent';

/** The one-time question on the title screen: anonymous statistics, yes or no, with two equal buttons. Shown only in a
 *  build that has statistics and only until the player has answered; the answer is changed in Settings (StatsSetting). */
export function ConsentNotice() {
  if (!statsAvailable() || consent.value !== 'unset') return null;
  return (
    <section class="consent" role="region" aria-labelledby="consent-title" aria-describedby="consent-text">
      <h2 id="consent-title">{t('consentTitle')}</h2>
      <p id="consent-text">{t('consentText')}</p>
      <div class="consent-actions">
        <button type="button" class="consent-btn" onClick={() => setConsent('on')}>{t('consentAllow')}</button>
        <button type="button" class="consent-btn" onClick={() => setConsent('off')}>{t('consentDeny')}</button>
      </div>
      <p class="hint">{t('consentLater')}</p>
    </section>
  );
}
