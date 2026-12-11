import { describe, expect, it } from 'vitest';
import { MAX_BODY, handle, looksLikeSave, type Env, type Store } from '../infra/transfer-worker/src/handler';
import { CODE_ALPHABET, CODE_LENGTH, CODE_TTL_S, formatCode, normalizeCode, randomCode } from '../src/platform/transferCode';
import { importSave, serialize } from '../src/core/save';
import type { GameState } from '../src/core/state';
import { playthrough } from './bot';

function memoryStore() {
  const data = new Map<string, { value: string; ttl: number }>();
  const store: Store = {
    get: async k => data.get(k)?.value ?? null,
    put: async (k, value, opts) => { data.set(k, { value, ttl: opts.expirationTtl }); },
  };
  return { data, store };
}
const ORIGIN = 'https://me.github.io';
const envWith = (store: Store, extra: Partial<Env> = {}): Env => ({ SAVES: store, ALLOWED_ORIGINS: `${ORIGIN},*.crazygames.com`, ...extra });
const save = JSON.stringify({ total: 42, done: ['a'], zl: 1.5 });
const post = (body: string, origin = ORIGIN) => new Request('https://w.example.com/', { method: 'POST', headers: { Origin: origin }, body });
/** A body without Content-Length, as a chunked upload arrives. */
const streamPost = (body: ReadableStream<Uint8Array>) => {
  const init: RequestInit & { duplex: 'half' } = { method: 'POST', headers: { Origin: ORIGIN }, body, duplex: 'half' };
  return new Request('https://w.example.com/', init);
};
const get = (path: string, origin = ORIGIN) => new Request(`https://w.example.com/${path}`, { headers: { Origin: origin } });

describe('transfer codes', () => {
  it('normalizes case, spaces and dashes and rejects look-alikes and wrong lengths', () => {
    expect(normalizeCode(' k7f-9qx ')).toBe('K7F9QX');
    expect(normalizeCode('K7F 9QX')).toBe('K7F9QX');
    // Pasted from chat apps and terminals: box lines, quotes, dots, en dashes around or inside the code.
    expect(normalizeCode('5BC-ETC ──')).toBe('5BCETC');
    expect(normalizeCode('„5BC–ETC”.')).toBe('5BCETC');
    expect(normalizeCode('K0F9QX')).toBeNull();
    expect(normalizeCode('K1F9QX')).toBeNull();
    expect(normalizeCode('K7F9Q')).toBeNull();
    expect(normalizeCode('K7F9QXA')).toBeNull();
    expect(formatCode('K7F9QX')).toBe('K7F-9QX');
  });

  it('draws only from the alphabet, without the bytes that would bias it', () => {
    for (let i = 0; i < 200; i++) {
      const c = randomCode();
      expect(c).toHaveLength(CODE_LENGTH);
      expect(normalizeCode(c)).toBe(c);
    }
    expect(CODE_ALPHABET).not.toMatch(/[01ILO]/);
    // 248..255 would favour the first characters, so they are skipped.
    expect(randomCode(b => b.fill(255).fill(0, 15))).toBe(CODE_ALPHABET[0].repeat(CODE_LENGTH));
  });
});

describe('transfer worker', () => {
  it('stores a save for 30 minutes and returns it for the code, any number of times', async () => {
    const { data, store } = memoryStore();
    const env = envWith(store);
    const res = await handle(post(save), env, () => 1000, () => 'K7F9QX');
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ code: 'K7F9QX', expiresAt: 1000 + CODE_TTL_S * 1000 });
    expect(data.get('K7F9QX')).toEqual({ value: save, ttl: 1800 });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    for (const path of ['K7F9QX', 'k7f-9qx']) {
      const got = await handle(get(path), env);
      expect(got.status).toBe(200);
      expect(await got.text()).toBe(save);
      expect(got.headers.get('Cache-Control')).toBe('no-store');
    }
  });

  it('answers 404 for unknown, expired or malformed codes', async () => {
    const env = envWith(memoryStore().store);
    expect((await handle(get('K7F9QX'), env)).status).toBe(404);
    expect((await handle(get('nope'), env)).status).toBe(404);
    expect((await handle(get(''), env)).status).toBe(404);
  });

  it('never overwrites a live code and gives up after a few clashes', async () => {
    const { data, store } = memoryStore();
    await store.put('AAAAAA', 'theirs', { expirationTtl: 1800 });
    const codes = ['AAAAAA', 'BBBBBB'];
    const res = await handle(post(save), envWith(store), Date.now, () => codes.shift()!);
    expect((await res.json()).code).toBe('BBBBBB');
    expect(data.get('AAAAAA')!.value).toBe('theirs');
    expect((await handle(post(save), envWith(store), Date.now, () => 'AAAAAA')).status).toBe(503);
  });

  it('rejects what is not a save, too big a body and foreign origins', async () => {
    const { data, store } = memoryStore();
    const env = envWith(store);
    for (const body of ['not json', '[]', '{"total":"1","done":[]}', '{"total":1}', 'null']) {
      expect((await handle(post(body), env)).status).toBe(400);
    }
    expect((await handle(post(JSON.stringify({ total: 1, done: [], pad: 'x'.repeat(MAX_BODY) })), env)).status).toBe(413);
    expect((await handle(post(save, 'https://evil.example'), env)).status).toBe(403);
    expect((await handle(get('K7F9QX', 'https://evil.example'), env)).status).toBe(403);
    expect(data.size).toBe(0);
    expect(looksLikeSave({ total: 0, done: [] })).toBe(true);
  });

  it('answers preflight, refuses other methods and honours both rate limiters', async () => {
    const env = envWith(memoryStore().store);
    const pre = await handle(new Request('https://w/', { method: 'OPTIONS', headers: { Origin: 'https://x.crazygames.com' } }), env);
    expect(pre.status).toBe(204);
    expect(pre.headers.get('Access-Control-Allow-Methods')).toContain('GET');
    expect((await handle(new Request('https://w/', { method: 'DELETE', headers: { Origin: ORIGIN } }), env)).status).toBe(405);
    const no = { limit: async () => ({ success: false }) };
    expect((await handle(post(save), { ...env, UPLOAD_LIMITER: no })).status).toBe(429);
    expect((await handle(get('K7F9QX'), { ...env, LOOKUP_LIMITER: no })).status).toBe(429);
    expect((await handle(post(save), { ...env, LOOKUP_LIMITER: no })).status).toBe(201);
  });

  it('counts streamed bytes without Content-Length and stops reading past the limit', async () => {
    const { data, store } = memoryStore();
    const chunk = new TextEncoder().encode('x'.repeat(64 * 1024));
    let pulled = 0;
    let cancelled = false;
    // An endless chunked body: the worker must stop on its own, not wait for the end or read it all.
    const body = new ReadableStream<Uint8Array>({
      pull(c) { pulled++; c.enqueue(chunk); },
      cancel() { cancelled = true; },
    });
    const req = streamPost(body);
    expect(req.headers.get('Content-Length')).toBeNull();
    expect((await handle(req, envWith(store))).status).toBe(413);
    await Promise.resolve();
    expect(cancelled).toBe(true);
    expect(pulled * chunk.byteLength).toBeLessThanOrEqual(MAX_BODY + 2 * chunk.byteLength);
    expect(data.size).toBe(0);
  });

  it('measures the limit in bytes, not UTF-16 code units', async () => {
    const { data, store } = memoryStore();
    const text = JSON.stringify({ total: 1, done: [], pad: 'ż'.repeat(MAX_BODY / 2) });
    expect(text.length).toBeLessThan(MAX_BODY);
    expect(new TextEncoder().encode(text).byteLength).toBeGreaterThan(MAX_BODY);
    expect((await handle(post(text), envWith(store))).status).toBe(413);
    expect((await handle(streamPost(new Blob([text]).stream()), envWith(store))).status).toBe(413);
    expect(data.size).toBe(0);
  });

  it('accepts a late-game save and gives it back intact for import by code', async () => {
    let last: GameState | undefined;
    playthrough(1, 6, 1, undefined, s => { last = s; });
    const real = serialize(last!);
    expect(real.length).toBeGreaterThan(10_000);
    // Top the bot's save up to the ~23 KB of a real late-game save, with multi-byte text as players' names have.
    const text = real.replace(/}$/, `,"_pad":"${'ż'.repeat(Math.max(0, (23_000 - real.length) / 2))}"}`);
    expect(new TextEncoder().encode(text).byteLength).toBeGreaterThan(23_000);
    const env = envWith(memoryStore().store);
    const res = await handle(streamPost(new Blob([text]).stream()), env, Date.now, () => 'K7F9QX');
    expect(res.status).toBe(201);
    const got = await handle(get('k7f-9qx'), env);
    expect(got.status).toBe(200);
    const body = await got.text();
    expect(body).toBe(text);
    expect(importSave(body)).toEqual(importSave(text));
    expect(importSave(body)?.total).toBe(last!.total);
  });
});
