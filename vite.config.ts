import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pagesPwa } from './pwa/build';
import { pagesCspPlugin } from './scripts/csp';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/** Build id shown on the title screen and sent with analytics events, e.g. 0.5.0+a1b2c3d. */
function buildId() {
  try { return `${pkg.version}+${execSync('git rev-parse --short HEAD').toString().trim()}`; } catch { return pkg.version; }
}

export default defineConfig(({ command, mode }) => {
  const pages = command === 'build' && mode === 'production';
  return {
    // Pages (live and staging) get a meta CSP; portal and QA single-file builds get none (see scripts/csp.ts).
    plugins: [preact(), ...(pages ? [pagesPwa(), pagesCspPlugin()] : [viteSingleFile()])],
    resolve: pages ? { alias: {
      './localeDictionaries': fileURLToPath(new URL('./src/ui/localeDictionaries.pages.ts', import.meta.url)),
      './PlayerDialogs': fileURLToPath(new URL('./src/ui/components/PlayerDialogs.pages.tsx', import.meta.url)),
      './research/tree': fileURLToPath(new URL('./src/ui/components/research/tree.pages.tsx', import.meta.url)),
    } } : undefined,
    define: { __BUILD__: JSON.stringify(buildId()), __PAGES_PWA__: JSON.stringify(pages) },
    // Relative base so the build works under /3d-printing-game/ on GitHub Pages and from a plain file.
    base: './',
    // Keep component names in opt-in QA render counts. Release bundles stay minified as before.
    esbuild: mode === 'qa' ? { keepNames: true } : undefined,
    // The Pages budget check reads the build manifest. Portals retain their single HTML artifact.
    build: { target: 'es2020', manifest: pages, assetsInlineLimit: pages ? 0 : 100_000_000 },
    // css.include: tests read specific stylesheets as raw text (CSS is stubbed out in tests otherwise).
    test: { environment: 'node', include: ['tests/**/*.test.{ts,tsx}'], setupFiles: ['tests/setup.ts'], css: { include: [/(?:01-base|06-progress|13-extras|16-end)\.css/] } },
  };
});
