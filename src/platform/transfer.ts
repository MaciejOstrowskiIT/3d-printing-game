/** Client for the save transfer worker (infra/transfer-worker, issue #365). Sends the serialized save and gets back a
 *  short code; redeems a code for the save JSON. Enabled only when VITE_TRANSFER_ENDPOINT is set at build time. */
import { normalizeCode } from './transferCode';

export type TransferError = 'offline' | 'notFound' | 'badCode' | 'busy' | 'failed';
export type TransferResult<T> = { ok: true; value: T } | { ok: false; error: TransferError };

export interface Transfer {
  readonly enabled: boolean;
  /** Uploads the save JSON; the code is valid for 30 minutes. */
  create(saveJson: string): Promise<TransferResult<{ code: string; expiresAt: number }>>;
  /** The save JSON stored under the code. */
  redeem(code: string): Promise<TransferResult<string>>;
}

export const TRANSFER_TIMEOUT_MS = 15_000;

export interface TransferDeps {
  endpoint?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

const fail = (error: TransferError) => ({ ok: false as const, error });
const fromStatus = (status: number): TransferError => (status === 404 ? 'notFound' : status === 429 ? 'busy' : 'failed');

export function createTransfer(d: TransferDeps): Transfer {
  const base = (d.endpoint ?? '').trim().replace(/\/+$/, '');
  const fetchFn = d.fetchFn ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const timeoutMs = d.timeoutMs ?? TRANSFER_TIMEOUT_MS;

  const call = async (url: string, init: RequestInit): Promise<Response | null> => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try { return await fetchFn(url, { ...init, signal: ctl.signal, cache: 'no-store' }); }
    catch { return null; }
    finally { clearTimeout(timer); }
  };

  return {
    enabled: !!base,
    async create(saveJson) {
      if (!base) return fail('failed');
      const res = await call(base + '/', { method: 'POST', body: saveJson, headers: { 'Content-Type': 'application/json' } });
      if (!res) return fail('offline');
      if (res.status !== 201) return fail(fromStatus(res.status));
      try {
        const body = await res.json() as { code?: unknown; expiresAt?: unknown };
        const code = typeof body.code === 'string' ? normalizeCode(body.code) : null;
        if (!code || typeof body.expiresAt !== 'number') return fail('failed');
        return { ok: true, value: { code, expiresAt: body.expiresAt } };
      } catch { return fail('failed'); }
    },
    async redeem(input) {
      const code = normalizeCode(input);
      if (!code) return fail('badCode');
      if (!base) return fail('failed');
      const res = await call(`${base}/${code}`, { method: 'GET' });
      if (!res) return fail('offline');
      if (res.status !== 200) return fail(fromStatus(res.status));
      try { return { ok: true, value: await res.text() }; } catch { return fail('offline'); }
    },
  };
}
