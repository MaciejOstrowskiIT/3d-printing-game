#!/usr/bin/env node
// Release Manager project detector: one compact JSON summary instead of dozens of exploratory reads.
// Usage: node detect-project.mjs [repoRoot]      (no dependencies; read-only)
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname, resolve, relative } from 'node:path';

const root = resolve(process.argv[2] || '.');
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'out', 'coverage', '.next', '.nuxt', 'vendor', '.venv', '__pycache__', 'test-results', 'playwright-report', '.release-manager', '.claude']);
const read = (p) => { try { return readFileSync(join(root, p), 'utf8'); } catch { return null; } };
const json = (p) => { try { return JSON.parse(read(p)); } catch { return null; } };
const git = (...a) => { try { return execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };

// file census (bounded)
const ext = {}; let files = 0; const cssFiles = []; const topDirs = {};
(function walk(dir, depth) {
  if (files > 20000) return;
  let entries; try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (depth === 0) topDirs[e.name] = 0; walk(p, depth + 1); continue; }
    files++;
    const top = p.slice(root.length + 1).split(/[\\/]/)[0];
    if (top in topDirs) topDirs[top]++;
    const x = extname(e.name).toLowerCase() || e.name;
    ext[x] = (ext[x] || 0) + 1;
    if ((x === '.css' || x === '.scss') && cssFiles.length < 400) cssFiles.push(p);
  }
})(root, 0);
const topExt = Object.fromEntries(Object.entries(ext).sort((a, b) => b[1] - a[1]).slice(0, 12));

// manifests
const pkg = json('package.json');
const deps = pkg ? { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) } : {};
const has = (n) => Object.keys(deps).some((d) => d === n || d.startsWith(n + '/'));
const pick = (names) => names.filter(has);
const frameworks = pick(['react', 'preact', 'vue', 'svelte', '@sveltejs/kit', 'next', 'nuxt', 'solid-js', '@angular/core', 'astro', 'phaser', 'pixi.js', 'three', 'express', 'fastify', 'hono']);
const tooling = pick(['vite', 'webpack', 'esbuild', 'rollup', 'parcel', 'typescript', 'eslint', 'biome', '@biomejs/biome', 'prettier', 'tailwindcss']);
const testTools = pick(['vitest', 'jest', 'mocha', '@playwright/test', 'playwright', 'cypress', '@testing-library/preact', '@testing-library/react', '@axe-core/playwright', 'axe-core', 'fast-check', 'happy-dom', 'jsdom', 'lighthouse', '@lhci/cli']);
const lock = ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'bun.lock'].find((f) => existsSync(join(root, f)));
const otherManifests = ['pyproject.toml', 'requirements.txt', 'go.mod', 'Cargo.toml', 'composer.json', 'Gemfile', 'pom.xml', 'build.gradle', 'Dockerfile', 'docker-compose.yml', 'compose.yaml'].filter((f) => existsSync(join(root, f)));
const configs = readdirSync(root).filter((f) => /^(playwright|vitest|jest|cypress|vite|tsconfig|eslint|\.eslintrc|tailwind|lighthouserc|netlify|vercel|wrangler|firebase|fly)[.\w-]*\.(c?m?[jt]s|json|toml|ya?ml)$/i.test(f) || f === 'CNAME');

// CI
const wfDir = join(root, '.github', 'workflows');
const workflows = existsSync(wfDir) ? readdirSync(wfDir).filter((f) => /\.ya?ml$/.test(f)).map((f) => {
  const t = readFileSync(join(wfDir, f), 'utf8');
  const on = (t.match(/^on:\s*([\s\S]*?)^\S/m) || [])[1] || (t.match(/^on:\s*(.+)$/m) || [])[1] || '';
  return {
    file: f,
    triggers: ['push', 'pull_request', 'schedule', 'workflow_dispatch', 'release', 'workflow_run'].filter((k) => new RegExp('\\b' + k + '\\b').test(on)),
    cron: [...t.matchAll(/cron:\s*['"]([^'"]+)['"]/g)].map((m) => m[1]),
    selfHosted: /runs-on:.*self-hosted/.test(t),
    deploys: /(deploy-pages|gh-pages|peaceiris|vercel|netlify|wrangler|fly deploy|ssh |rsync|docker push|ACTIONS_DEPLOY|DEPLOY_KEY)/i.test(t),
    usesSecrets: [...new Set([...t.matchAll(/secrets\.([A-Z0-9_]+)/g)].map((m) => m[1]))],
  };
}) : [];

// docs and agent rules
const docs = ['README.md', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'CONTRIBUTING.md', 'ROADMAP.md', 'CHANGELOG.md', 'SECURITY.md', '.github/copilot-instructions.md'].filter((f) => existsSync(join(root, f)));
const docsDir = existsSync(join(root, 'docs')) ? readdirSync(join(root, 'docs')).slice(0, 30) : [];

// design tokens (CSS custom properties) — counts only
let customProps = 0; const tokenFiles = [];
for (const f of cssFiles) {
  let t; try { t = readFileSync(f, 'utf8'); } catch { continue; }
  const n = (t.match(/--[\w-]+\s*:/g) || []).length;
  customProps += n;
  if (n >= 10) tokenFiles.push(f.slice(root.length + 1).replace(/\\/g, '/'));
}

// entry points
const entries = ['index.html', 'public/index.html', 'src/main.tsx', 'src/main.ts', 'src/main.jsx', 'src/main.js', 'src/index.tsx', 'src/index.ts', 'src/App.tsx', 'app/layout.tsx', 'pages/_app.tsx', 'src/routes'].filter((f) => existsSync(join(root, f)));

// test files census
const testFileCount = Object.entries(ext).length ? Number(git('ls-files', '*.test.*', '*.spec.*', '**/*.test.*', '**/*.spec.*')?.split('\n').filter(Boolean).length || 0) : 0;

// existing QA assets (reuse, never duplicate)
const lsTracked = (...globs) => (git('ls-files', ...globs) || '').split('\n').filter(Boolean);
const specs = lsTracked('*.spec.*', '**/*.spec.*');
const qa = {
  e2eSpecs: specs.filter((f) => !/node_modules/.test(f)).slice(0, 60),
  unitTestFiles: Number((git('ls-files', '*.test.*', '**/*.test.*') || '').split('\n').filter(Boolean).length),
  axeUsage: (git('grep', '-l', '-I', '@axe-core', '--', '*.ts', '*.js', '*.mjs') || '').split('\n').filter(Boolean).slice(0, 10),
  snapshotDirs: lsTracked('*-snapshots/*', '**/*-snapshots/*').map((f) => f.replace(/\/[^/]+$/, '')).filter((v, i, a) => a.indexOf(v) === i).slice(0, 10),
  simulationScripts: Object.entries(pkg?.scripts || {}).filter(([k, v]) => /balance|pacing|sim|bot|soak/i.test(k + v)).map(([k]) => k),
};

// stable-locator readiness in source
const testIdCount = Number(git('grep', '-c', '-I', '-E', 'data-testid|data-test=', '--', 'src')?.split('\n').reduce((s, l) => s + Number(l.split(':').pop() || 0), 0) || 0);

const out = {
  root: relative(process.cwd(), root).replace(/\\/g, '/') || '.',
  git: { branch: git('rev-parse', '--abbrev-ref', 'HEAD'), head: git('rev-parse', '--short', 'HEAD'), dirtyFiles: (git('status', '--porcelain') || '').split('\n').filter(Boolean).length, remote: (git('remote', 'get-url', 'origin') || '').replace(/\/\/[^@/]+@/, '//') },
  census: { files, topExtensions: topExt, topDirs },
  node: pkg ? { name: pkg.name, type: pkg.type, packageManager: pkg.packageManager || lock, scripts: pkg.scripts || {}, engines: pkg.engines } : null,
  frameworks, tooling, testTools, otherManifests, configs,
  ci: { provider: workflows.length ? 'github-actions' : (existsSync(join(root, '.gitlab-ci.yml')) ? 'gitlab' : null), workflows },
  docs, docsDir, entries,
  designTokens: { cssFiles: cssFiles.length, customProperties: customProps, tokenFiles: tokenFiles.slice(0, 15) },
  tests: { trackedTestFiles: testFileCount, dataTestIdsInSrc: testIdCount },
  qa,
  uncertain: [],
};
if (!pkg && !otherManifests.length) out.uncertain.push('no recognized manifest');
if (pkg && !pkg.scripts?.test) out.uncertain.push('no npm test script');
if (!testTools.some((t) => /playwright|cypress/.test(t))) out.uncertain.push('no browser E2E runner in dependencies');
if (!workflows.some((w) => w.deploys)) out.uncertain.push('deployment pipeline not detected in workflows');
if (!workflows.some((w) => w.cron.length)) out.uncertain.push('no scheduled workflows');
console.log(JSON.stringify(out));
