import { money, t } from '../../i18n';
import { act, useS } from '../../store';

/** One line in the Funds panel while a loan is open: what is left to repay and a one-click early repayment. */
export function LoanLine() {
  const v = useS(s => ({ owed: Math.ceil(s.loan), pay: Math.floor(Math.min(s.loan, s.zl)) }));
  if (v.owed <= 0) return null;
  return (
    <p class="loan-line">
      <span>{t('loanOwed', money(v.owed))}</span>
      <button type="button" disabled={v.pay < 1} onClick={() => act('repay')}>{t('loanRepay', money(v.pay))}</button>
    </p>
  );
}
