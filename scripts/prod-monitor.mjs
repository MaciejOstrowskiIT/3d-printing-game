#!/usr/bin/env node
// Production monitoring without a third-party service (.github/workflows/prod-monitor.yml). Two checks, each keeping one
// open issue in step with the result, like scripts/visual-drift-report.mjs: opened on failure, a comment only when the
// set of problems changes, closed when green.
// - `uptime`: the game, the www/http redirects, staging, both workers (CORS preflight, no side effects), the stats
//   server, and TLS certificates with at least 14 days left. A check fails only after 3 attempts.
// - `integrity`: every file production serves must equal the build of the last successful deploy from main (the
//   `pages-integrity` manifest that deploy.yml uploads). Catches an unexpected deploy, a hijacked domain or a tampered
//   file. A deploy younger than 20 minutes is not judged yet (CDN cache: max-age 600).
// - `manifest <dir>`: prints that manifest (path -> sha256) for a built dist folder; used by deploy.yml.
// Env: GH_TOKEN, GITHUB_REPOSITORY, RUN_URL; DRY_RUN=1 prints the gh calls instead of running them.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { connect } from 'node:tls';
import { pathToFileURL } from 'node:url';

export const SITE = 'https://printempire.eu';
const ORIGIN = SITE;
const TLS_MIN_DAYS = 14;
const SETTLE_MS = 20 * 60_000;

const sha256 = (/** @type {Buffer | string} */ data) => createHash('sha256').update(data).digest('hex');
const sleep = (/** @type {number} */ ms) => new Promise(r => setTimeout(r, ms));

/** @param {string} url @param {RequestInit} [init] */
async function get(url, init = {}) {
  return fetch(url, { ...init, signal: AbortSignal.timeout(15_000), headers: { 'User-Agent': 'printempire-monitor', ...init.headers } });
}

/** Days until the certificate of `host` expires. @param {string} host @returns {Promise<number>} */
export function tlsDaysLeft(host) {
  return new Promise((resolve, reject) => {
    const s = connect({ host, port: 443, servername: host, timeout: 15_000 }, () => {
      const until = new Date(s.getPeerCertificate().valid_to).getTime();
      s.end();
      resolve(Math.floor((until - Date.now()) / 86_400_000));
    });
    s.on('error', reject);
    s.on('timeout', () => s.destroy(new Error('TLS timeout')));
  });
}

/** @typedef {{ name: string, run: () => Promise<string | null> }} Check  run() returns null when fine, else the problem. */

/** @param {string} url @param {string} to */
const redirects = (url, to) => async () => {
  const r = await get(url, { redirect: 'manual' });
  const loc = r.headers.get('location');
  return r.status === 301 && loc === to ? null : `${r.status} → ${loc ?? '(no location)'}, expected 301 → ${to}`;
};
/** @param {string} url */
const preflight = url => async () => {
  const r = await get(url, { method: 'OPTIONS', headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST' } });
  return r.status === 204 ? null : `preflight answered ${r.status}`;
};
/** @param {string} url */
const ok200 = url => async () => {
  const r = await get(url);
  return r.status === 200 ? null : `HTTP ${r.status}`;
};
/** @param {string} host */
const certificate = host => async () => {
  const days = await tlsDaysLeft(host);
  return days >= TLS_MIN_DAYS ? null : `certificate expires in ${days} day(s)`;
};

/** @type {Check[]} */
export const CHECKS = [
  { name: 'game', run: async () => {
    const r = await get(`${SITE}/`);
    if (r.status !== 200) return `HTTP ${r.status}`;
    const html = await r.text();
    if (!html.includes('http-equiv="Content-Security-Policy"')) return 'the Content-Security-Policy meta tag is missing';
    return /src="\.\/assets\/index-[\w-]+\.js"/.test(html) ? null : 'the game script tag is missing';
  } },
  { name: 'www redirect', run: redirects('https://www.printempire.eu/', `${SITE}/`) },
  { name: 'http redirect', run: redirects('http://printempire.eu/', `${SITE}/`) },
  { name: 'staging', run: ok200('https://staging.printempire.eu/') },
  { name: 'report worker', run: preflight('https://drukarnia-report.printworks-game.workers.dev/') },
  { name: 'transfer worker', run: preflight('https://drukarnia-transfer.printworks-game.workers.dev/') },
  { name: 'stats', run: ok200('https://stats.maciejostrowski.dev/api/heartbeat') },
  { name: 'certificate printempire.eu', run: certificate('printempire.eu') },
  { name: 'certificate staging', run: certificate('staging.printempire.eu') },
];

/** Runs every check, up to `attempts` times with `pause` ms between failures. @returns {Promise<string[]>} problems */
export async function runChecks(checks = CHECKS, attempts = 3, pause = 15_000) {
  const problems = await Promise.all(checks.map(async c => {
    let last = '';
    for (let i = 0; i < attempts; i++) {
      try { const p = await c.run(); if (!p) return null; last = p; } catch (e) { last = e instanceof Error ? e.message : String(e); }
      if (i < attempts - 1) await sleep(pause);
    }
    return `${c.name}: ${last}`;
  }));
  return /** @type {string[]} */ (problems.filter(Boolean));
}

/** path -> sha256 of every file under `dir`, paths with forward slashes. @param {string} dir */
export function manifestOf(dir) {
  /** @type {Record<string, string>} */
  const out = {};
  const walk = (/** @type {string} */ d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else out[relative(dir, p).split('\\').join('/')] = sha256(readFileSync(p));
    }
  };
  walk(dir);
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

/** Paths whose served hash differs from the manifest. @param {Record<string, string>} manifest @param {Record<string, string | null>} served */
export const differences = (manifest, served) => Object.keys(manifest).filter(p => served[p] !== manifest[p]);

/** Fetches every manifest path from production, bypassing the CDN cache. @param {Record<string, string>} manifest */
export async function servedHashes(manifest, base = SITE) {
  const bust = `monitor=${Date.now()}`;
  /** @type {Record<string, string | null>} */
  const out = {};
  for (const path of Object.keys(manifest)) {
    try {
      const r = await get(`${base}/${path}?${bust}`);
      out[path] = r.ok ? sha256(Buffer.from(await r.arrayBuffer())) : null;
    } catch { out[path] = null; }
  }
  return out;
}

/** @param {...string} args */
function gh(...args) {
  if (process.env.DRY_RUN === '1' && !['api', 'run'].includes(args[0]) && !(args[0] === 'issue' && ['list', 'view'].includes(args[1]))) {
    console.log('gh', args.map(a => (a.includes('\n') ? JSON.stringify(a.slice(0, 160) + '…') : a)).join(' '));
    return '';
  }
  return execFileSync('gh', args, { encoding: 'utf8' }).trim();
}

/** The newest successful deploy from main that uploaded a manifest: { id, at, sha, manifest }, or null. */
function deployedManifest(repo = process.env.GITHUB_REPOSITORY ?? 'MaciejOstrowskiIT/3d-printing-game') {
  const runs = JSON.parse(gh('api', `repos/${repo}/actions/workflows/deploy.yml/runs?branch=main&status=success&per_page=10`, '-q',
    '[.workflow_runs[] | {id, at: .updated_at, sha: .head_sha}]'));
  for (const run of runs) {
    const dir = mkdtempSync(join(tmpdir(), 'pages-integrity-'));
    try { gh('run', 'download', String(run.id), '--repo', repo, '-n', 'pages-integrity', '-D', dir); } catch { continue; }
    return { ...run, manifest: JSON.parse(readFileSync(join(dir, 'integrity-manifest.json'), 'utf8')) };
  }
  return null;
}

/** Keeps the one open issue with `label` in step with `problems` (empty = green).
 *  @param {{ label: string, color: string, description: string, title: string, problems: string[], intro: string, howTo: string, run?: string }} o */
export function syncIssue({ label, color, description, title, problems, intro, howTo, run = process.env.RUN_URL ?? '(local run)' }) {
  const open = gh('issue', 'list', '--label', label, '--state', 'open', '--json', 'number', '-q', '.[0].number');
  const fp = problems.length ? sha256(problems.map(p => p.split(':')[0]).sort().join('\n')).slice(0, 12) : 'green';
  const marker = `<!-- ${label} fp:${fp} -->`;
  if (!problems.length) {
    if (!open) return console.log(`${label}: green, no open issue`);
    gh('issue', 'comment', open, '--body', `Green again ([run](${run})). Closing.\n${marker}`);
    gh('issue', 'close', open);
    return console.log(`${label}: closed #${open}`);
  }
  const list = problems.map(p => `- ${p}`).join('\n');
  if (open) {
    const seen = gh('issue', 'view', open, '--json', 'body,comments', '-q', '[.body] + [.comments[].body] | last');
    if (seen.includes(marker)) return console.log(`${label}: #${open} already reports this state`);
    gh('issue', 'comment', open, '--body', `Now:\n${list}\n\n[run](${run})\n${marker}`);
    return console.log(`${label}: commented on #${open}`);
  }
  gh('label', 'create', label, '--color', color, '--description', description, '--force');
  gh('issue', 'create', '--label', label, '--title', title,
    '--body', `${intro}\n\n${list}\n\n${howTo}\n\n[run](${run}) · kept up to date by \`scripts/prod-monitor.mjs\`, closes itself when green.\n${marker}`);
  console.log(`${label}: opened an issue`);
}

async function uptime() {
  const problems = await runChecks();
  console.log(problems.length ? problems.join('\n') : 'all production checks pass');
  syncIssue({
    label: 'prod-down', color: 'B60205', description: 'A production endpoint or certificate check fails',
    title: `Production check failing: ${problems.map(p => p.split(':')[0]).join(', ')}`, problems,
    intro: 'The production monitor (every 30 min, 3 attempts per check) found a problem:',
    howTo: '**What to do**: open the failing URL yourself. Workers: Cloudflare dashboard → Workers → Logs. Game: GitHub → Settings → Pages and the last *Build and deploy* run. Stats: the Umami host and its tunnel.',
  });
}

async function integrity() {
  const deploy = deployedManifest();
  /** @type {string[]} */
  let problems = [];
  if (!deploy) problems = ['manifest: no successful deploy from main with a `pages-integrity` artifact (kept 90 days)'];
  else if (Date.now() - new Date(deploy.at).getTime() < SETTLE_MS) {
    // The CDN may still serve the previous build for up to max-age 600: judge it on the next run.
    return console.log(`deploy ${deploy.sha.slice(0, 7)} is less than 20 min old: not judged yet`);
  } else {
    const served = await servedHashes(deploy.manifest);
    const diff = differences(deploy.manifest, served);
    problems = diff.slice(0, 30).map(p => `${p}: ${served[p] === null ? 'missing or not 200' : 'differs from the deployed build'}`);
    if (diff.length > 30) problems.push(`…: ${diff.length - 30} more file(s)`);
    console.log(`${Object.keys(served).length} files checked against ${deploy.sha.slice(0, 7)}: ${diff.length} differ`);
  }
  syncIssue({
    label: 'prod-integrity', color: '5319E7', description: 'Production files differ from the last deploy from main',
    title: `Production differs from the last deploy (${problems.length} problem(s))`, problems,
    intro: `The nightly integrity check compared every file on ${SITE} with the build of the last successful deploy from main${deploy ? ` (\`${deploy.sha.slice(0, 7)}\`)` : ''}:`,
    howTo: '**What to do**: if nobody deployed by hand, treat it as an incident: check GitHub → Settings → Pages (source, custom domain), the DNS records at the registrar and recent account sign-ins; redeploy main with *Build and deploy* → Run workflow.',
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [mode, arg] = process.argv.slice(2);
  if (mode === 'manifest') process.stdout.write(JSON.stringify(manifestOf(arg ?? 'dist'), null, 1) + '\n');
  else if (mode === 'uptime') await uptime();
  else if (mode === 'integrity') await integrity();
  else { console.error('usage: prod-monitor.mjs uptime | integrity | manifest <dir>'); process.exit(2); }
}
