import { describe, expect, it } from 'vitest';
import type { ConfigEnv, PluginOption, UserConfig } from 'vite';
import { pagesCsp, pagesCspPlugin } from '../scripts/csp';
import viteConfig from '../vite.config';

const base = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
  + "connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'";

const connectSrc = (policy: string) => policy.split('; ').find(d => d.startsWith('connect-src'));

describe('pagesCsp', () => {
  it('allows only the own origin when no endpoints are configured', () => {
    expect(pagesCsp({})).toBe(base);
    expect(pagesCsp({ VITE_UMAMI_HOST: '', VITE_REPORT_ENDPOINT: ' ', VITE_TRANSFER_ENDPOINT: '' })).toBe(base);
  });

  it('adds exactly the configured origins, deduplicated, without paths', () => {
    const policy = pagesCsp({
      VITE_UMAMI_HOST: 'https://stats.example.com/',
      VITE_UMAMI_ENDPOINT: '/api/collect',
      VITE_REPORT_ENDPOINT: 'https://workers.example.dev/report?x=1',
      VITE_TRANSFER_ENDPOINT: 'https://workers.example.dev/transfer',
    });
    expect(connectSrc(policy)).toBe("connect-src 'self' https://stats.example.com https://workers.example.dev");
    expect(policy).toBe(base.replace("connect-src 'self'", "connect-src 'self' https://stats.example.com https://workers.example.dev"));
  });

  it('takes the origin of an absolute Umami endpoint and ignores values that are not http(s) URLs', () => {
    const policy = pagesCsp({ VITE_UMAMI_HOST: 'https://stats.example.com', VITE_UMAMI_ENDPOINT: 'https://collect.example.com/e', VITE_REPORT_ENDPOINT: 'javascript:alert(1)', VITE_TRANSFER_ENDPOINT: 'not a url' });
    expect(connectSrc(policy)).toBe("connect-src 'self' https://stats.example.com https://collect.example.com");
  });

  it('leaves out directives that a meta tag ignores', () => {
    expect(pagesCsp({})).not.toMatch(/frame-ancestors|report-uri|report-to|sandbox/);
  });
});

describe('pagesCspPlugin', () => {
  it('puts the meta tag right after the charset, before any script or style', () => {
    const plugin = pagesCspPlugin();
    (plugin.configResolved as (c: unknown) => void)({ env: { VITE_REPORT_ENDPOINT: 'https://r.example.dev/report' } });
    const transform = plugin.transformIndexHtml as { handler: (html: string) => string };
    const html = transform.handler('<head>\n<meta charset="utf-8">\n<style>a{}</style><script type="module" src="./a.js"></script></head>');
    const meta = `<meta http-equiv="Content-Security-Policy" content="${pagesCsp({ VITE_REPORT_ENDPOINT: 'https://r.example.dev/report' })}">`;
    expect(html.indexOf(meta)).toBeGreaterThan(html.indexOf('<meta charset'));
    expect(html.indexOf(meta)).toBeLessThan(html.indexOf('<style>'));
  });
});

describe('vite config', () => {
  const pluginNames = (env: ConfigEnv) => {
    const config = (viteConfig as (env: ConfigEnv) => UserConfig)(env);
    return (config.plugins as PluginOption[]).flat(Infinity as 1)
      .map(p => (p && typeof p === 'object' && 'name' in p ? p.name : null));
  };

  it('adds the CSP to the Pages build (live and staging) only', () => {
    expect(pluginNames({ command: 'build', mode: 'production' })).toContain('pages-csp');
    for (const mode of ['crazygames', 'poki', 'qa']) expect(pluginNames({ command: 'build', mode }), mode).not.toContain('pages-csp');
    expect(pluginNames({ command: 'serve', mode: 'development' })).not.toContain('pages-csp');
  });
});
