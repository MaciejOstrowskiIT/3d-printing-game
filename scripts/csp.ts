import type { Plugin } from 'vite';

/** Build env that decides which other origins the game may connect to. */
export interface CspEnv {
  VITE_UMAMI_HOST?: string;
  VITE_UMAMI_ENDPOINT?: string;
  VITE_REPORT_ENDPOINT?: string;
  VITE_TRANSFER_ENDPOINT?: string;
}

/** Origin of an absolute http(s) URL, or null for empty values and paths (VITE_UMAMI_ENDPOINT is usually a path on
 *  the Umami host, which the host's origin already covers). */
function origin(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : null;
  } catch {
    return null;
  }
}

/** Content Security Policy for the GitHub Pages build (live and staging). Meta-tag safe: no frame-ancestors,
 *  report-uri/report-to or sandbox, which browsers ignore in a meta tag.
 *  - script-src 'self': the bundle is the only script; there are no inline scripts, eval or third-party tags.
 *  - style-src 'unsafe-inline': the boot screen and update banner are inline <style> blocks, and the UI uses style props.
 *  - img-src data:: the favicon and some CSS backgrounds are data: URIs.
 *  - connect-src: same origin (server clock HEAD, service worker) plus exactly the configured Umami and Worker origins. */
export function pagesCsp(env: CspEnv): string {
  const connect = [...new Set([env.VITE_UMAMI_HOST, env.VITE_UMAMI_ENDPOINT, env.VITE_REPORT_ENDPOINT, env.VITE_TRANSFER_ENDPOINT]
    .map(origin).filter((o): o is string => o !== null))];
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    ["connect-src 'self'", ...connect].join(' '),
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; ');
}

/** Puts the policy right after <meta charset>, before every other tag, so it covers all scripts and styles in the page.
 *  Only used for the Pages build: portal and QA builds are single HTML files with inline scripts, and portals load
 *  their SDK from their own hosts inside their iframe, so they get no meta CSP. */
export function pagesCspPlugin(): Plugin {
  let policy = '';
  return {
    name: 'pages-csp',
    configResolved(config) { policy = pagesCsp(config.env as CspEnv); },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const charset = /<meta charset="utf-8">\n?/i;
        if (!charset.test(html)) throw new Error('pages-csp: <meta charset="utf-8"> not found in index.html');
        return html.replace(charset, match => `${match}<meta http-equiv="Content-Security-Policy" content="${policy}">\n`);
      },
    },
  };
}
