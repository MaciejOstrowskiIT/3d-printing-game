import { BAL } from '../../../content/balance';
import { canTakeLoan, suggestedLoan } from '../../../systems/loan';
import { money, t } from '../../i18n';
import { act, useS } from '../../store';

/** The loan offer for a stuck player: shown only while stuck (no filament, no money, nothing to sell) with no open loan. */
export function LoanOffer() {
  const suggested = useS(s => canTakeLoan(s) ? suggestedLoan(s) : 0);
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
