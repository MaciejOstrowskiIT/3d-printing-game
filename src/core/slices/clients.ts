import type { ClientProgress } from '../../systems/clients';
import { validClients } from '../../systems/clients';

/** Regular clients (systems/clients.ts): reputation and series progress by client id, and the latest story-style note
 *  from a regular client (or null). */
declare module '../slices' {
  interface SliceState { clients: Record<string, ClientProgress>; clientNote: { id: string; step: number } | null }
}

export const defaults = () => ({ clients: {}, clientNote: null });
export const validate = validClients;
