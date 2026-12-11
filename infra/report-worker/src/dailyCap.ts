/** Global daily cap on reports, counted in Workers KV per UTC day. It bounds how many issues a burst (or a botnet that
 *  gets past the per-IP limiter) can open in the private reports repo. KV is not atomic: under a burst a few reports
 *  may land over the cap, which is acceptable. Without a KV binding there is no cap. */

/** The subset of a KV namespace the cap uses. */
export interface CounterStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts: { expirationTtl: number }): Promise<void>;
}

export const DEFAULT_DAILY_LIMIT = 50;
/** A day's counter outlives its day a little, then KV drops it on its own. */
const COUNTER_TTL_S = 2 * 24 * 3600;

export const capKey = (now: Date = new Date()) => `reports:${now.toISOString().slice(0, 10)}`;

function limitOf(raw?: string): number {
  const n = Number(raw);
  return raw !== undefined && raw.trim() !== '' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : DEFAULT_DAILY_LIMIT;
}

async function countOf(store: CounterStore, key: string): Promise<number> {
  const n = Number(await store.get(key));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** True when today's cap is already reached. No store, or a KV error, means no cap: like the other optional guards,
 *  losing a real report is worse than a few extra. */
export async function capReached(store: CounterStore | undefined, limit?: string, now?: Date): Promise<boolean> {
  if (!store) return false;
  try { return (await countOf(store, capKey(now))) >= limitOf(limit); } catch { return false; }
}

/** Counts one report that reached GitHub. Never throws: the issue already exists, so a KV error must not turn the
 *  answer into a failure the player would retry. */
export async function countReport(store: CounterStore | undefined, now?: Date): Promise<void> {
  if (!store) return;
  try {
    const key = capKey(now);
    await store.put(key, String((await countOf(store, key)) + 1), { expirationTtl: COUNTER_TTL_S });
  } catch { /* the cap is best effort */ }
}
