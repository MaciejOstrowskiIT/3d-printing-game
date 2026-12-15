import { describe, expect, it, vi } from 'vitest';
import { containsProfanity } from '../infra/report-worker/src/profanity';
import * as entrypoint from '../infra/report-worker/src/index';
import { DEFAULT_DAILY_LIMIT, capKey, type CounterStore } from '../infra/report-worker/src/dailyCap';
import {
  MAX_BODY,
  MAX_IMAGE_BYTES,
  MODERATION_MODEL,
  detectImageType,
  fence,
  handle,
  moderationOk,
  issueFrom,
  shortTitle,
  originAllowed,
  parseReport,
  type Env,
} from '../infra/report-worker/src/handler';

const env: Env = { GITHUB_TOKEN: 't0ken', GITHUB_REPO: 'me/game', ALLOWED_ORIGINS: 'https://me.github.io,*.crazygames.com' };
const post = (body: unknown, origin = 'https://me.github.io') =>
  new Request('https://w.example.com', { method: 'POST', headers: { Origin: origin }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const streamPost = (body: ReadableStream<Uint8Array>, length?: number) => {
  const headers = new Headers({ Origin: 'https://me.github.io' });
  if (length !== undefined) headers.set('Content-Length', String(length));
  const init: RequestInit & { duplex: 'half' } = { method: 'POST', headers, body, duplex: 'half' };
  return new Request('https://w.example.com', init);
};
const ghOk = (calls: { url: string; init: RequestInit }[]) =>
  (async (url: unknown, init?: RequestInit) => { calls.push({ url: String(url), init: init! }); return new Response('{}', { status: 201 }); }) as typeof fetch;

describe('report worker', () => {
  it('exports only the default Worker handler', () => {
    expect(Object.keys(entrypoint)).toEqual(['default']);
    expect(entrypoint.default.fetch).toBeTypeOf('function');
  });

  it('opens a labelled issue for a valid report', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', ghOk(calls));
    try {
      const res = await entrypoint.default.fetch(post({ description: 'Counter shows NaN after printing', build: '0.5.0+abc', min: 12, evil: 'x' }), env);
      expect(res.status).toBe(202);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(calls[0].url).toBe('https://api.github.com/repos/me/game/issues');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer t0ken');
    const issue = JSON.parse(calls[0].init.body as string);
    expect(issue.labels).toEqual(['bug-report']);
    expect(issue.body).toContain('| build | 0.5.0+abc |');
    expect(issue.body).not.toContain('evil');
  });

  it('rejects foreign origins, bad JSON and short text without calling GitHub', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const f = ghOk(calls);
    expect((await handle(post({ description: 'long enough text' }, 'https://evil.example'), env, f)).status).toBe(403);
    expect((await handle(post('not json'), env, f)).status).toBe(400);
    expect((await handle(post({ description: 'short' }), env, f)).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('rejects a declared oversized body before reading it', async () => {
    const pull = vi.fn((controller: ReadableStreamDefaultController<Uint8Array>) => controller.close());
    const body = new ReadableStream<Uint8Array>({ pull }, { highWaterMark: 0 });
    const fetchFn = vi.fn<typeof fetch>();

    expect((await handle(streamPost(body, 4097), env, fetchFn)).status).toBe(413);
    expect(pull).not.toHaveBeenCalled();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it.each([undefined, 4096])('cancels the stream when its bytes exceed the limit with Content-Length %s', async (length) => {
    const chunk = new TextEncoder().encode('ą'.repeat(1025));
    const chunks = [chunk, chunk].values();
    const pull = vi.fn((controller: ReadableStreamDefaultController<Uint8Array>) => {
      const { done, value } = chunks.next();
      if (done) controller.close();
      else controller.enqueue(value);
    });
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ pull, cancel }, { highWaterMark: 0 });
    const fetchFn = vi.fn<typeof fetch>();

    expect((await handle(streamPost(body, length), env, fetchFn)).status).toBe(413);
    expect(pull).toHaveBeenCalledTimes(2);
    expect(cancel).toHaveBeenCalledOnce();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('accepts a 4096-byte stream with a UTF-8 character split across chunks', async () => {
    const encoder = new TextEncoder();
    const report = encoder.encode(JSON.stringify({ description: 'Błąd po wydruku' }));
    const split = report.indexOf(encoder.encode('ł')[0]) + 1;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(report.subarray(0, split));
        controller.enqueue(report.subarray(split));
        controller.enqueue(encoder.encode(' '.repeat(4096 - report.byteLength)));
        controller.close();
      },
    });
    const calls: { url: string; init: RequestInit }[] = [];

    expect((await handle(streamPost(body, 4096), env, ghOk(calls))).status).toBe(202);
    expect(JSON.parse(calls[0].init.body as string).body).toContain('Błąd po wydruku');
  });

  it('answers preflight, refuses other methods, honours the rate limiter', async () => {
    const pre = await handle(new Request('https://w', { method: 'OPTIONS', headers: { Origin: 'https://me.github.io' } }), env);
    expect(pre.status).toBe(204);
    expect(pre.headers.get('Access-Control-Allow-Origin')).toBe('https://me.github.io');
    expect((await handle(new Request('https://w', { method: 'GET' }), env)).status).toBe(405);
    const limited: Env = { ...env, LIMITER: { limit: async () => ({ success: false }) } };
    expect((await handle(post({ description: 'long enough text' }), limited)).status).toBe(429);
  });

  it('reports 502 when GitHub fails and leaks nothing', async () => {
    const res = await handle(post({ description: 'long enough text' }), env, (async () => new Response('secret detail', { status: 401 })) as typeof fetch);
    expect(res.status).toBe(502);
    expect(await res.text()).toBe('');
  });

  it('matches origins by exact value or wildcard subdomain', () => {
    expect(originAllowed('https://games.crazygames.com', env.ALLOWED_ORIGINS)).toBe(true);
    expect(originAllowed('https://crazygames.com.evil.io', env.ALLOWED_ORIGINS)).toBe(false);
    expect(originAllowed(null, env.ALLOWED_ORIGINS)).toBe(false);
    expect(originAllowed('https://anything.io', '')).toBe(true);
  });

  it('neutralises markdown and mentions in the issue', () => {
    expect(fence('a ``` b')).toMatch(/^````text\n/);
    const issue = issueFrom(parseReport({ description: '@everyone [click](http://x) ```\nhi there friend' })!);
    expect(issue.title.replace('[Bug report] ', '')).not.toMatch(/[@\[\]`]/);
    expect(issue.body.startsWith('````text')).toBe(true);
  });

  describe('issue title', () => {
    it('keeps a short first line as it is', () => {
      expect(shortTitle('Nie działa przycisk')).toBe('Nie działa przycisk');
    });

    it('cuts a long line at a word boundary and adds an ellipsis', () => {
      const t = shortTitle('Dziennik warsztatu sypie się i jak obróci się tablet to wychodzą poza niego wpisy');
      expect(t).toBe('Dziennik warsztatu sypie się i jak obróci się tablet to\u2026');
      expect(Array.from(t).length).toBeLessThanOrEqual(60);
    });

    it('hard-cuts one very long word', () => {
      const t = shortTitle('x'.repeat(200));
      expect(Array.from(t).length).toBe(60);
      expect(t.endsWith('\u2026')).toBe(true);
    });

    it('never splits an emoji', () => {
      const t = shortTitle('😀'.repeat(100));
      expect(Array.from(t).length).toBe(60);
      expect(t).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
    });

    it('drops the characters that would mention or link and collapses spaces', () => {
      expect(shortTitle('@all   [x]  `y` #1')).toBe('all x y 1');
    });

    it('is used for the issue title', () => {
      const r = parseReport({ description: 'To jest bardzo długi opis błędu który nie mieści się w tytule zgłoszenia na GitHubie' })!;
      expect(issueFrom(r).title).toBe('[Bug report] To jest bardzo długi opis błędu który nie mieści się w\u2026');
    });
  });

  it('keeps only whitelisted, sanitised context', () => {
    const r = parseReport({ description: 'a valid description', build: '1.0 <script>', min: NaN, goal: 3, other: 'x' })!;
    expect(r.context).toEqual({ build: '1.0 script', goal: 3 });
  });

  describe('private repo and daily cap', () => {
    const kv = (init: Record<string, string> = {}) => {
      const data = new Map(Object.entries(init));
      const puts: { key: string; value: string; ttl: number }[] = [];
      const store: CounterStore = {
        get: async k => data.get(k) ?? null,
        put: async (k, v, o) => { data.set(k, v); puts.push({ key: k, value: v, ttl: o.expirationTtl }); },
      };
      return { store, data, puts };
    };
    const today = () => capKey();

    it('posts the issue to the repo from env.GITHUB_REPO', async () => {
      const calls: { url: string; init: RequestInit }[] = [];
      const priv: Env = { ...env, GITHUB_REPO: 'me/game-reports' };
      expect((await handle(post({ description: 'long enough bug text' }), priv, ghOk(calls))).status).toBe(202);
      expect(calls.map(c => c.url)).toEqual(['https://api.github.com/repos/me/game-reports/issues']);
    });

    it('keys the counter by the UTC date', () => {
      expect(capKey(new Date('2026-12-10T23:30:00-02:00'))).toBe('reports:2026-12-11');
    });

    it('answers 429 without calling GitHub once the cap is reached', async () => {
      const { store, puts } = kv({ [today()]: '3' });
      const fetchFn = vi.fn<typeof fetch>();
      const res = await handle(post({ description: 'long enough bug text' }), { ...env, REPORTS: store, DAILY_LIMIT: '3' }, fetchFn);
      expect(res.status).toBe(429);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://me.github.io');
      expect(fetchFn).not.toHaveBeenCalled();
      expect(puts).toHaveLength(0);
    });

    it('defaults to 50 a day', async () => {
      expect(DEFAULT_DAILY_LIMIT).toBe(50);
      const calls: { url: string; init: RequestInit }[] = [];
      const under = kv({ [today()]: '49' });
      expect((await handle(post({ description: 'long enough bug text' }), { ...env, REPORTS: under.store }, ghOk(calls))).status).toBe(202);
      expect(under.data.get(today())).toBe('50');
      expect((await handle(post({ description: 'long enough bug text' }), { ...env, REPORTS: under.store }, ghOk(calls))).status).toBe(429);
      expect(calls).toHaveLength(1);
    });

    it('counts only reports GitHub accepted, with a two-day expiry', async () => {
      const { store, data, puts } = kv();
      const e: Env = { ...env, REPORTS: store, DAILY_LIMIT: '5' };
      expect((await handle(post({ description: 'long enough bug text' }), e, ghOk([]))).status).toBe(202);
      expect(puts).toEqual([{ key: today(), value: '1', ttl: 2 * 24 * 3600 }]);
      expect((await handle(post({ description: 'long enough bug text' }), e, (async () => new Response('', { status: 500 })) as typeof fetch)).status).toBe(502);
      expect((await handle(post({ description: 'short' }), e, ghOk([]))).status).toBe(400);
      expect((await handle(post({ description: 'chuj nie lubi cie' }), e, ghOk([]))).status).toBe(422);
      expect(data.get(today())).toBe('1');
      expect(puts).toHaveLength(1);
    });

    it('has no cap without a KV binding', async () => {
      const calls: { url: string; init: RequestInit }[] = [];
      for (let i = 0; i < 3; i++) {
        expect((await handle(post({ description: 'long enough bug text' }), { ...env, DAILY_LIMIT: '0' }, ghOk(calls))).status).toBe(202);
      }
      expect(calls).toHaveLength(3);
    });

    it('lets reports through when KV fails', async () => {
      const broken: CounterStore = { get: async () => { throw new Error('kv down'); }, put: async () => { throw new Error('kv down'); } };
      const calls: { url: string; init: RequestInit }[] = [];
      expect((await handle(post({ description: 'long enough bug text' }), { ...env, REPORTS: broken }, ghOk(calls))).status).toBe(202);
      expect(calls).toHaveLength(1);
    });
  });

  describe('moderation', () => {
    const ai = (response: unknown): Env['AI'] => ({ run: async () => ({ response }) });

    it('holds back a report Llama Guard marks unsafe and does not call GitHub', async () => {
      const calls: { url: string; init: RequestInit }[] = [];
      const res = await handle(post({ description: 'long enough hateful text' }), { ...env, AI: ai({ safe: false, categories: ['S10'] }) }, ghOk(calls));
      expect(res.status).toBe(422);
      expect(calls).toHaveLength(0);
    });

    it('lets safe reports through, in both answer formats', async () => {
      for (const response of [{ safe: true, categories: [] }, 'safe']) {
        const calls: { url: string; init: RequestInit }[] = [];
        expect((await handle(post({ description: 'long enough bug text' }), { ...env, AI: ai(response) }, ghOk(calls))).status).toBe(202);
        expect(calls).toHaveLength(1);
      }
      expect(await moderationOk('x', ai('unsafe\nS1'))).toBe(false);
    });

    it('sends the text to the free model as a user message', async () => {
      let seen: unknown[] = [];
      await moderationOk('hello there', { run: async (m, i) => { seen = [m, i]; return { response: { safe: true } }; } });
      expect(seen).toEqual([MODERATION_MODEL, { messages: [{ role: 'user', content: 'hello there' }], temperature: 0 }]);
    });

    it('fails open without a binding, on errors, on timeouts and on odd answers', async () => {
      expect(await moderationOk('x')).toBe(true);
      expect(await moderationOk('x', { run: async () => { throw new Error('down'); } })).toBe(true);
      expect(await moderationOk('x', ai(undefined))).toBe(true);
      expect(await moderationOk('x', { run: async () => null })).toBe(true);
    });
  });

  describe('profanity filter', () => {
    it('holds back vulgar reports that Llama Guard calls safe', async () => {
      const calls: { url: string; init: RequestInit }[] = [];
      const res = await handle(post({ description: 'chuj nie lubi cie' }), { ...env, AI: { run: async () => ({ response: { safe: true } }) } }, ghOk(calls));
      expect(res.status).toBe(422);
      expect(calls).toHaveLength(0);
    });

    it('catches diacritics, leetspeak, repeated letters and English', () => {
      for (const t of ['CHUJ', 'kuuurwa mać', 'wypierdalaj', 'zjebana gra', 'pi3rdolę', 'chuju', 'fucking game', 'piece of shit', 'you bitch']) {
        expect(containsProfanity(t), t).toBe(true);
      }
    });

    it('lets normal bug reports through', () => {
      for (const t of ['Licznik pokazuje NaN po wydruku', 'dodaj achievement "klikacz" po 1k figurek', 'Ukończ grę trzykrotnie', 'Shift click does not work', 'recipe, principal, cockpit, Dickens', 'ciotka, fiolet, Scunthorpe']) {
        expect(containsProfanity(t), t).toBe(false);
      }
    });
  });

  describe('screenshot attachments', () => {
    const webpBytes = (size = 64) => {
      const b = new Uint8Array(size);
      b.set([0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
      return b;
    };
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

    const multipartPost = (reportJson: string | Record<string, unknown>, image?: Blob | string, origin = 'https://me.github.io') => {
      const form = new FormData();
      form.set('report', typeof reportJson === 'string' ? reportJson : JSON.stringify(reportJson));
      if (image !== undefined) {
        if (typeof image === 'string') form.set('image', image);
        else form.set('image', image, 'screenshot.webp');
      }
      return new Request('https://w.example.com', { method: 'POST', headers: { Origin: origin }, body: form });
    };

    it('detects WebP, JPEG and PNG by magic bytes and rejects non-image payloads including WAV RIFF files', () => {
      expect(detectImageType(webpBytes())).toBe('webp');
      expect(detectImageType(jpegBytes)).toBe('jpg');
      expect(detectImageType(pngBytes)).toBe('png');
      const wavRiff = new TextEncoder().encode('RIFFxxxxWAVEfmt ');
      expect(detectImageType(wavRiff)).toBeNull();
      expect(detectImageType(new TextEncoder().encode('<html>not an image</html>'))).toBeNull();
      expect(detectImageType(new Uint8Array([1, 2, 3]))).toBeNull();
    });

    it('uploads a valid screenshot to the private repo via GitHub Contents API and embeds it in the issue body', async () => {
      const calls: { url: string; init: RequestInit }[] = [];
      const priv: Env = { ...env, GITHUB_REPO: 'me/game-reports' };
      const bytes = webpBytes(120);
      const fetchFn = (async (url: unknown, init?: RequestInit) => {
        const u = String(url);
        calls.push({ url: u, init: init! });
        if (u.includes('/contents/attachments/')) {
          const path = u.split('/contents/')[1];
          return new Response(JSON.stringify({
            content: { html_url: `https://github.com/me/game-reports/blob/main/${path}` },
            commit: { sha: 'abcdef1234567' },
          }), { status: 201 });
        }
        return new Response('{}', { status: 201 });
      }) as typeof fetch;

      const req = multipartPost(
        { description: 'Printer card overlaps the dock', build: '0.5.0+abc', view: '390x844' },
        new Blob([bytes], { type: 'application/octet-stream' }),
      );
      const res = await handle(req, priv, fetchFn);
      expect(res.status).toBe(202);
      expect(calls).toHaveLength(2);

      // 1. Contents API upload
      expect(calls[0].init.method).toBe('PUT');
      expect(calls[0].url).toMatch(/^https:\/\/api\.github\.com\/repos\/me\/game-reports\/contents\/attachments\/\d{4}-\d{2}-\d{2}-[0-9a-f]{16}\.webp$/);
      const uploadedPath = calls[0].url.split('/contents/')[1];
      const putBody = JSON.parse(calls[0].init.body as string) as { message: string; content: string };
      expect(Uint8Array.from(atob(putBody.content), c => c.charCodeAt(0))).toEqual(bytes);

      // 2. Issue creation with embedded private-repo blob?raw=true image URL
      expect(calls[1].init.method).toBe('POST');
      expect(calls[1].url).toBe('https://api.github.com/repos/me/game-reports/issues');
      const issue = JSON.parse(calls[1].init.body as string) as { title: string; body: string; labels: string[] };
      expect(issue.labels).toEqual(['bug-report']);
      expect(issue.body).toContain(`![Screenshot](https://github.com/me/game-reports/blob/main/${uploadedPath}?raw=true)`);
      expect(issue.body).toContain('Printer card overlaps the dock');
      expect(issue.body).toContain('| view | 390x844 |');
    });

    it.each([
      ['jpeg', jpegBytes, 'jpg'],
      ['png', pngBytes, 'png'],
    ] as const)('uploads %s attachments and falls back to blob/HEAD when Contents API body has no html_url', async (_label, bytes, ext) => {
      const calls: { url: string; init: RequestInit }[] = [];
      const req = multipartPost({ description: 'Screenshot format test report' }, new Blob([bytes]));
      expect((await handle(req, env, ghOk(calls))).status).toBe(202);
      expect(calls).toHaveLength(2);
      expect(calls[0].url.endsWith(`.${ext}`)).toBe(true);
      const path = calls[0].url.split('/contents/')[1];
      const issue = JSON.parse(calls[1].init.body as string) as { body: string };
      expect(issue.body).toContain(`![Screenshot](https://github.com/me/game/blob/HEAD/${path}?raw=true)`);
    });

    it('refuses an image over MAX_IMAGE_BYTES with 413 without calling GitHub', async () => {
      const calls: { url: string; init: RequestInit }[] = [];
      const tooBig = webpBytes(MAX_IMAGE_BYTES + 1);
      const req = multipartPost({ description: 'Valid report text with huge image' }, new Blob([tooBig], { type: 'image/webp' }));
      expect((await handle(req, env, ghOk(calls))).status).toBe(413);
      expect(calls).toHaveLength(0);
    });

    it('refuses non-image bytes with 415 even when the multipart part claims image/webp', async () => {
      const calls: { url: string; init: RequestInit }[] = [];
      const spoofed = new Blob([new TextEncoder().encode('<script>alert(1)</script>')], { type: 'image/webp' });
      const req = multipartPost({ description: 'Valid report text with spoofed file' }, spoofed);
      expect((await handle(req, env, ghOk(calls))).status).toBe(415);
      expect(calls).toHaveLength(0);
    });

    it('keeps the 4 KB text cap, profanity filter and 502 error handling on multipart requests without leaking orphaned uploads', async () => {
      const calls: { url: string; init: RequestInit }[] = [];
      const shot = new Blob([webpBytes()], { type: 'image/webp' });

      // Text JSON part over 4096 bytes -> 413
      const paddedJson = JSON.stringify({ description: 'Valid bug report', pad: 'x'.repeat(MAX_BODY) });
      expect((await handle(multipartPost(paddedJson, shot), env, ghOk(calls))).status).toBe(413);

      // Profanity -> 422 before uploading the image to GitHub
      expect((await handle(multipartPost({ description: 'kurwa nie dziala nic' }, shot), env, ghOk(calls))).status).toBe(422);
      expect(calls).toHaveLength(0);

      // GitHub Contents API error (e.g. token missing Contents: write) -> 502, issue endpoint never called
      const failUpload = (async (url: unknown, init?: RequestInit) => {
        calls.push({ url: String(url), init: init! });
        return new Response('Resource not accessible by personal access token', { status: 403 });
      }) as typeof fetch;
      const res = await handle(multipartPost({ description: 'Valid bug report text' }, shot), env, failUpload);
      expect(res.status).toBe(502);
      expect(await res.text()).toBe('');
      expect(calls).toHaveLength(1);
    });
  });
});
