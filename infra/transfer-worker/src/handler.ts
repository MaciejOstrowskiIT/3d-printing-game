/** Cloudflare Worker: short save transfer codes (issue #365). A device uploads its save and gets a code like K7F-9QX;
 *  another device redeems the code within 30 minutes. Saves live in Workers KV and expire on their own.
 *  The worker does not trust or interpret the save beyond a shape check; the game validates it on import.
 *  Setup: infra/transfer-worker/README.md. */

import { CODE_TTL_S, normalizeCode, randomCode } from '../../../src/platform/transferCode';

/** The subset of a KV namespace the worker uses. */
export interface Store {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts: { expirationTtl: number }): Promise<void>;
}

type Limiter = { limit(opts: { key: string }): Promise<{ success: boolean }> };

export interface Env {
  SAVES: Store;
  /** Comma-separated origins allowed to call the worker; "*.example.com" matches subdomains. Empty = any origin. */
  ALLOWED_ORIGINS?: string;
  /** Optional Workers Rate Limiting bindings (see wrangler.toml), keyed by client IP. */
  UPLOAD_LIMITER?: Limiter;
  LOOKUP_LIMITER?: Limiter;
}

/** A late-game save is about 23 KB of JSON; leave plenty of room for growth. */
export const MAX_BODY = 256 * 1024;
const PUT_ATTEMPTS = 5;

export function originAllowed(origin: string | null, list?: string): boolean {
  const rules = (list ?? '').split(',').map(s => s.trim()).filter(Boolean);
  if (!rules.length) return true;
  if (!origin) return false;
  let host: string;
  try { host = new URL(origin).hostname; } catch { return false; }
  return rules.some(r => {
    if (r.startsWith('*.')) return host.endsWith(r.slice(1));
    try { return new URL(r).origin === new URL(origin).origin; } catch { return r === host; }
  });
}

/** Only the shape the game's own import checks first: an object with a numeric `total` and a `done` array. */
export function looksLikeSave(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const o = raw as Record<string, unknown>;
  return typeof o.total === 'number' && Array.isArray(o.done);
}

async function allowed(limiter: Limiter | undefined, req: Request) {
  if (!limiter) return true;
  return (await limiter.limit({ key: req.headers.get('CF-Connecting-IP') ?? 'unknown' })).success;
}

export async function handle(req: Request, env: Env, now = Date.now, code = () => randomCode()): Promise<Response> {
  const origin = req.headers.get('Origin');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Origin': origin && originAllowed(origin, env.ALLOWED_ORIGINS) ? origin : 'null',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  const reply = (status: number, body: string | null = null) =>
    new Response(body, { status, headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers });

  if (req.method === 'OPTIONS') return reply(204);
  if (req.method !== 'GET' && req.method !== 'POST') return reply(405);
  if (!originAllowed(origin, env.ALLOWED_ORIGINS)) return reply(403);

  if (req.method === 'GET') {
    if (!(await allowed(env.LOOKUP_LIMITER, req))) return reply(429);
    const key = normalizeCode(decodeURIComponent(new URL(req.url).pathname.replace(/^\/+/, '')));
    if (!key) return reply(404);
    const save = await env.SAVES.get(key);
    return save ? reply(200, save) : reply(404);
  }

  if (!(await allowed(env.UPLOAD_LIMITER, req))) return reply(429);
  const declared = Number(req.headers.get('Content-Length'));
  if (declared > MAX_BODY) return reply(413);
  const text = await req.text();
  if (text.length > MAX_BODY) return reply(413);
  let raw: unknown = null;
  try { raw = JSON.parse(text); } catch { /* falls through to 400 */ }
  if (!looksLikeSave(raw)) return reply(400);

  // ~887M codes and a 30 min lifetime: a clash is very unlikely, but never overwrite someone else's save.
  for (let i = 0; i < PUT_ATTEMPTS; i++) {
    const key = code();
    if (await env.SAVES.get(key)) continue;
    await env.SAVES.put(key, text, { expirationTtl: CODE_TTL_S });
    return reply(201, JSON.stringify({ code: key, expiresAt: now() + CODE_TTL_S * 1000 }));
  }
  return reply(503);
}
