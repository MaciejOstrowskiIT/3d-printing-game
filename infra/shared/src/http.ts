/** Request helpers shared by the Cloudflare Workers in infra/ (report-worker, transfer-worker). Each worker bundles
 *  this file through a relative import, so it must stay free of Node and DOM-only APIs. */

/** Checks the request Origin against a comma-separated list; "*.example.com" matches subdomains. Empty list = any. */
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

/** Reads the body as UTF-8 text, never holding more than maxBytes of it. Returns null when the declared
 *  Content-Length or the bytes actually streamed exceed maxBytes; the reader is cancelled as soon as that happens. */
export async function readBody(req: Request, maxBytes: number): Promise<string | null> {
  if (Number(req.headers.get('Content-Length')) > maxBytes) return null;
  if (!req.body) return '';

  const buffer = new Uint8Array(maxBytes);
  const reader = req.body.getReader();
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return new TextDecoder().decode(buffer.subarray(0, length));
      if (value.byteLength > maxBytes - length) {
        // Respond immediately even if the underlying stream takes time to cancel.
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
