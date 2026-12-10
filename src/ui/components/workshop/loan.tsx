import { BAL } from '../../../content/balance';
import { canRecoverFilament, canTakeLoan, RECOVERY_FILAMENT_GRAMS, suggestedLoan } from '../../../systems/loan';
import { mass, money, t } from '../../i18n';
import { act, useS } from '../../store';

/** Options for a workshop with no filament, money for a spool, or stock to sell. */
export function LoanOffer() {
  const { recovery, suggested } = useS(s => ({
    recovery: canRecoverFilament(s),
    suggested: canTakeLoan(s) ? suggestedLoan(s) : 0,
  }));
  if (recovery) return (
    <div class="loan-offer" role="group" aria-label={t('loanRecoveryTitle')}>
      <p class="hint">{t('loanRecoveryHint')}</p>
      <div class="loan-actions">
        <button type="button" class="buy ok" onClick={() => act('recover-filament')}>
          {t('loanRecoveryTake', mass(RECOVERY_FILAMENT_GRAMS))}
        </button>
      </div>
    </div>
  );
  if (!suggested) return null;
  const amounts = [...new Set([suggested, BAL.loanMax])];
  return (
    <div class="loan-offer" role="group" aria-label={t('loanTitle')}>
      <p class="hint">{t('loanOffer', money(BAL.loanMax), Math.round(BAL.loanRepayShare * 100))}</p>
      <div class="loan-actions">
        {amounts.map(a => <button key={a} class="buy ok" onClick={() => act(`loan:${a}`)}>{t('loanTake', money(a))}</button>)}
      </div>
    </div>
  );
}
