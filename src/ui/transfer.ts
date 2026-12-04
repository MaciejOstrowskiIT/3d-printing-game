import { createTransfer } from '../platform/transfer';

/** Save transfer client for this build; hidden in the UI unless VITE_TRANSFER_ENDPOINT is set. */
export const transfer = createTransfer({ endpoint: import.meta.env.VITE_TRANSFER_ENDPOINT as string | undefined });
