import { BAL } from '../content/balance';
import { CLIENT, CLIENTS, type RegularClient } from '../content/clients';
import type { Ctx } from '../core/ctx';
import type { GameState } from '../core/state';

/** Regular clients (content/clients.ts): reputation per client, pay/size scaling, series notes,
 *  and a small permanent demand boost once a client reaches max reputation. */

export const clientOf = (c: number): RegularClient => CLIENTS[c] ?? CLIENTS[0];

/** Reputation (0..BAL.clientMaxRep), completed orders in the client's series, and whether max-rep bonus was earned. */
export interface ClientProgress { rep: number; done: number; maxed: boolean }

export function clientProgress(s: GameState, id: string): ClientProgress {
  return s.clients?.[id] ?? { rep: 0, done: 0, maxed: false };
}

export const clientRep = (s: GameState, id: string): number => clientProgress(s, id).rep;

/** Picks an unlocked client index for the next special order. */
export function pickClientIndex(s: GameState, ctx: Ctx): number {
  const pool = CLIENTS.map((c, i) => ({ c, i })).filter(({ c }) => s.goal >= (c.minGoal ?? 0));
  if (!pool.length) return 0;
  return pool[Math.floor(ctx.rng() * pool.length) % pool.length].i;
}

export const clientPayMul = (s: GameState, c: number): number =>
  1 + clientRep(s, clientOf(c).id) * BAL.clientRepPayStep;

export const clientSizeMul = (s: GameState, c: number): number =>
  1 + clientRep(s, clientOf(c).id) * BAL.clientRepSizeStep;

/** Permanent demand multiplier from clients who have reached max reputation. */
export function clientDemandMul(s: GameState): number {
  let maxed = 0;
  for (const p of Object.values(s.clients ?? {})) if (p.maxed) maxed++;
  return 1 + maxed * BAL.clientMaxDemandBonus;
}

export function onClientOrderComplete(s: GameState, c: number) {
  const client = clientOf(c);
  const prev = clientProgress(s, client.id);
  const rep = Math.min(BAL.clientMaxRep, prev.rep + 1);
  const done = prev.done + 1;
  const maxed = prev.maxed || rep >= BAL.clientMaxRep;
  s.clients = { ...s.clients, [client.id]: { rep, done, maxed } };
  if (done <= client.series.length) {
    s.clientNote = { id: client.id, step: done - 1 };
  }
}

export function onClientOrderFail(s: GameState, c: number) {
  const client = clientOf(c);
  const prev = clientProgress(s, client.id);
  const rep = Math.max(0, prev.rep - 1);
  s.clients = { ...s.clients, [client.id]: { ...prev, rep } };
}

export function dismissClientNote(s: GameState): boolean {
  if (!s.clientNote) return false;
  s.clientNote = null;
  return true;
}

/** Save validation for `s.clients` and `s.clientNote` (core/saveValidation.ts). */
export function validClients(s: GameState): boolean {
  if (!s.clients || typeof s.clients !== 'object' || Array.isArray(s.clients)) return false;
  for (const [id, p] of Object.entries(s.clients)) {
    if (!Object.hasOwn(CLIENT, id) || !p || typeof p !== 'object' || Array.isArray(p)) return false;
    if (!Number.isInteger(p.rep) || p.rep < 0 || p.rep > BAL.clientMaxRep) return false;
    if (!Number.isInteger(p.done) || p.done < 0 || p.done > Number.MAX_SAFE_INTEGER) return false;
    if (typeof p.maxed !== 'boolean') return false;
  }
  if (s.clientNote === null) return true;
  if (!s.clientNote || typeof s.clientNote !== 'object' || Array.isArray(s.clientNote)) return false;
  const c = CLIENT[s.clientNote.id];
  return !!c && Number.isInteger(s.clientNote.step) && s.clientNote.step >= 0 && s.clientNote.step < c.series.length;
}
