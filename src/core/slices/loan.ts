import { loanSystem, validLoan } from '../../systems/loan';

/** Workshop loan (systems/loan.ts): money still owed (principal + fee) and what was owed when it was taken; 0 = no loan. */
declare module '../slices' {
  interface SliceState { loan: number; loanTaken: number }
}

export const defaults = () => ({ loan: 0, loanTaken: 0 });
export const validate = validLoan;
export const system = loanSystem;
