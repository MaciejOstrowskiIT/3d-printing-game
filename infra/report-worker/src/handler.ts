/** Cloudflare Worker: receives in-game bug reports (see src/platform/report.ts) and opens a GitHub issue.
 *  The GitHub token lives only here as a secret, never in the game build. Setup: infra/report-worker/README.md. */

import { originAllowed, readBody } from '../../shared/src/http';
import { capReached, countReport, type CounterStore } from './dailyCap';
import { containsProfanity } from './profanity';

export { originAllowed };

export interface Env {
  GITHUB_TOKEN: string;
  /** "owner/repo" that receives the issues: a private repo, reports are reviewed before anything is made public. */
  GITHUB_REPO: string;
  /** Comma-separated origins allowed to call the worker; "*.example.com" matches subdomains. Empty = any origin. */
  ALLOWED_ORIGINS?: string;
  /** Optional Workers Rate Limiting binding (see wrangler.toml); keyed by client IP. */
  LIMITER?: { limit(opts: { key: string }): Promise<{ success: boolean }> };
  /** Optional Workers AI binding (free tier) used to filter abusive text before it becomes an issue. */
  AI?: { run(model: string, input: unknown): Promise<unknown> };
  /** Optional Workers KV binding holding the global daily counter (see dailyCap.ts). No binding = no daily cap. */
  REPORTS?: CounterStore;
  /** Reports per UTC day across all players; default 50. */
  DAILY_LIMIT?: string;
}

export const MODERATION_MODEL = '@cf/meta/llama-guard-3-8b';
const MODERATION_TIMEOUT_MS = 4000;

/** Asks Llama Guard whether the text is safe to publish (hate, harassment, threats, sexual or violent content...).
 *  Fails open: with no AI binding, an error or a timeout the report is let through, because losing a real bug report
 *  is worse than a rare rude one; the rate limit and GitHub's own moderation still apply. */
export async function moderationOk(text: string, ai?: Env['AI']): Promise<boolean> {
  if (!ai) return true;
  try {
    const out = await Promise.race([
      ai.run(MODERATION_MODEL, { messages: [{ role: 'user', content: text }], temperature: 0 }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), MODERATION_TIMEOUT_MS)),
    ]) as { response?: unknown } | null;
    const r = out?.response;
    if (r && typeof r === 'object') return (r as { safe?: unknown }).safe !== false;
    if (typeof r === 'string') return !/^\s*unsafe/i.test(r);
    return true;
  } catch { return true; }
}

export const MAX_BODY = 4096;
export const MAX_IMAGE_BYTES = 400 * 1024;
const MAX_MULTIPART_BODY = MAX_IMAGE_BYTES + MAX_BODY + 4096;
const MAX_TEXT = 600;
const MIN_TEXT = 10;
const CONTEXT_KEYS = ['lang', 'build', 'min', 'line', 'goal', 'phase', 'view', 'at'] as const;

export type ImageExt = 'webp' | 'jpg' | 'png';

/** Checks magic bytes of an untrusted upload; ignores any client-supplied Content-Type or filename extension. */
export function detectImageType(bytes: Uint8Array): ImageExt | null {
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'webp';
  }
  if (bytes.byteLength >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpg';
  }
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return 'png';
  }
  return null;
}

export function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function attachmentPath(ext: ImageExt, now = new Date()): string {
  const date = now.toISOString().slice(0, 10);
  const rand = crypto.getRandomValues(new Uint8Array(8));
  const id = Array.from(rand, b => b.toString(16).padStart(2, '0')).join('');
  return `attachments/${date}-${id}.${ext}`;
}

async function readBytes(req: Request, maxBytes: number): Promise<ArrayBuffer | null> {
  if (Number(req.headers.get('Content-Length')) > maxBytes) return null;
  if (!req.body) return new ArrayBuffer(0);

  const buffer = new Uint8Array(maxBytes);
  const reader = req.body.getReader();
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return buffer.buffer.slice(0, length);
      if (value.byteLength > maxBytes - length) {
        void reader.cancel().catch(() => {});
        return null;
      }
      buffer.set(value, length);
      length += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}

/** Wraps the text in a code fence longer than any backtick run inside, so the player's text cannot inject markdown,
 *  links or @mentions into the issue. */
export function fence(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map(m => m.length));
  const f = '`'.repeat(Math.max(3, longest + 1));
  return `${f}text\n${text}\n${f}`;
}

export interface Report { description: string; context: Record<string, string | number> }

/** Validates the untrusted JSON body; returns null when it is not a usable report. */
export function parseReport(raw: unknown): Report | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.description !== 'string') return null;
  const description = o.description.replace(/\r\n?/g, '\n').trim().slice(0, MAX_TEXT);
  if (description.length < MIN_TEXT) return null;
  const context: Report['context'] = {};
  for (const k of CONTEXT_KEYS) {
    const v = o[k];
    if (typeof v === 'string') context[k] = v.replace(/[^\w .:+\-/]/g, '').slice(0, 40);
    else if (typeof v === 'number' && Number.isFinite(v)) context[k] = v;
  }
  return { description, context };
}

const TITLE_MAX = 60;

/** Title text from the first line of a report: at most `max` characters, cut at a word boundary with an ellipsis when
 *  it was shortened (a single very long word is cut hard). Works on code points, so an emoji is never split. */
export function shortTitle(line: string, max = TITLE_MAX): string {
  const chars = Array.from(line.replace(/[@#`\[\]]/g, '').replace(/\s+/g, ' ').trim());
  if (chars.length <= max) return chars.join('');
  const head = chars.slice(0, max - 1);
  // The cut falls inside a word when the next character is not a space; back up to the last space then.
  const space = chars[max - 1] === ' ' ? max - 1 : head.lastIndexOf(' ');
  const kept = space > max / 3 ? head.slice(0, space) : head;
  return kept.join('').replace(/[\s,;:.\-–—]+$/, '') + '\u2026';
}

export function issueFrom(r: Report, imageUrl?: string): { title: string; body: string; labels: string[] } {
  const first = shortTitle(r.description.split('\n')[0]);
  const rows = Object.entries(r.context).map(([k, v]) => `| ${k} | ${v} |`).join('\n');
  const screenshot = imageUrl ? `\n\n![Screenshot](${imageUrl})` : '';
  return {
    title: `[Bug report] ${first}`,
    body: `${fence(r.description)}${screenshot}\n\n| Context | |\n|---|---|\n${rows}\n\n_Sent from the in-game form._`,
    labels: ['bug-report'],
  };
}

function uploadedImageUrl(repo: string, path: string, body: unknown): string {
  if (body && typeof body === 'object') {
    const content = (body as { content?: unknown }).content;
    if (content && typeof content === 'object') {
      const htmlUrl = (content as { html_url?: unknown }).html_url;
      if (typeof htmlUrl === 'string' && htmlUrl.startsWith(`https://github.com/${repo}/blob/`)) {
        return `${htmlUrl}?raw=true`;
      }
    }
    const commit = (body as { commit?: unknown }).commit;
    if (commit && typeof commit === 'object') {
      const sha = (commit as { sha?: unknown }).sha;
      if (typeof sha === 'string' && /^[0-9a-f]{7,64}$/i.test(sha)) {
        return `https://github.com/${repo}/blob/${sha}/${path}?raw=true`;
      }
    }
  }
  return `https://github.com/${repo}/blob/HEAD/${path}?raw=true`;
}

const ghHeaders = (token: string): Record<string, string> => ({
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'Content-Type': 'application/json',
  'User-Agent': 'drukarnia-report-worker',
  'X-GitHub-Api-Version': '2022-11-28',
});

export async function handle(req: Request, env: Env, fetchFn: typeof fetch = fetch): Promise<Response> {
  const origin = req.headers.get('Origin');
  const cors: Record<string, string> = {
    'Access-Control-Allow-Origin': origin && originAllowed(origin, env.ALLOWED_ORIGINS) ? origin : 'null',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  const reply = (status: number) => new Response(null, { status, headers: cors });

  if (req.method === 'OPTIONS') return reply(204);
  if (req.method !== 'POST') return reply(405);
  if (!originAllowed(origin, env.ALLOWED_ORIGINS)) return reply(403);

  if (env.LIMITER) {
    const ip = req.headers.get('CF-Connecting-IP') ?? 'unknown';
    if (!(await env.LIMITER.limit({ key: ip })).success) return reply(429);
  }

  if (await capReached(env.REPORTS, env.DAILY_LIMIT)) return reply(429);

  let report: Report | null = null;
  let attachment: { bytes: Uint8Array; ext: ImageExt } | null = null;
  const contentType = req.headers.get('Content-Type') ?? '';

  if (/^multipart\/form-data\b/i.test(contentType)) {
    const rawBytes = await readBytes(req, MAX_MULTIPART_BODY);
    if (rawBytes === null) return reply(413);
    let form: FormData;
    try {
      form = await new Request('https://w.local', { method: 'POST', headers: { 'Content-Type': contentType }, body: rawBytes }).formData();
    } catch {
      return reply(400);
    }
    const textPart = form.get('report');
    if (typeof textPart !== 'string') return reply(400);
    if (new TextEncoder().encode(textPart).byteLength > MAX_BODY) return reply(413);
    try { report = parseReport(JSON.parse(textPart)); } catch { /* falls through to 400 */ }
    if (!report) return reply(400);

    const imagePart = form.get('image');
    if (imagePart !== null) {
      if (typeof imagePart === 'string') return reply(400);
      const bytes = new Uint8Array(await imagePart.arrayBuffer());
      if (bytes.byteLength === 0) return reply(400);
      if (bytes.byteLength > MAX_IMAGE_BYTES) return reply(413);
      const ext = detectImageType(bytes);
      if (!ext) return reply(415);
      attachment = { bytes, ext };
    }
  } else {
    const text = await readBody(req, MAX_BODY);
    if (text === null) return reply(413);
    try { report = parseReport(JSON.parse(text)); } catch { /* falls through to 400 */ }
    if (!report) return reply(400);
  }

  if (containsProfanity(report.description) || !(await moderationOk(report.description, env.AI))) return reply(422);

  let imageUrl: string | undefined;
  if (attachment) {
    const path = attachmentPath(attachment.ext);
    const up = await fetchFn(`https://api.github.com/repos/${env.GITHUB_REPO}/contents/${path}`, {
      method: 'PUT',
      headers: ghHeaders(env.GITHUB_TOKEN),
      body: JSON.stringify({ message: `Add report screenshot ${path}`, content: encodeBase64(attachment.bytes) }),
    });
    if (!up.ok) return reply(502);
    let uploaded: unknown = null;
    try { uploaded = await up.json(); } catch { /* falls back to HEAD blob URL */ }
    imageUrl = uploadedImageUrl(env.GITHUB_REPO, path, uploaded);
  }

  const res = await fetchFn(`https://api.github.com/repos/${env.GITHUB_REPO}/issues`, {
    method: 'POST',
    headers: ghHeaders(env.GITHUB_TOKEN),
    body: JSON.stringify(issueFrom(report, imageUrl)),
  });
  if (res.ok) await countReport(env.REPORTS);
  // Do not leak GitHub's answer to the client; the game does not show the result anyway.
  return reply(res.ok ? 202 : 502);
}
