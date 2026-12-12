#!/usr/bin/env node
// Release Manager state helper. No dependencies.
//   node rm-state.mjs init  [--dir .release-manager]   create missing state files from templates (never overwrites)
//   node rm-state.mjs check [--dir .release-manager]   staleness: last verified commit vs HEAD, changed files, dirty tree
//   node rm-state.mjs status [--dir .release-manager]  ≤ 15-line summary of STATE/ROADMAP/AUDIT/DECISIONS (for /rm status)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, copyFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const templates = resolve(here, '..', 'templates');
const args = process.argv.slice(2);
const cmd = args[0];
const dirIdx = args.indexOf('--dir');
const stateDir = resolve(dirIdx >= 0 ? args[dirIdx + 1] : '.release-manager');
const STATE_FILES = ['README.md', 'config.json', 'STATE.md', 'ROADMAP.md', 'AUDIT.md', 'DECISIONS.md', 'RELEASE-CRITERIA.md'];

function git(...a) {
  try { return execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
}

function init() {
  mkdirSync(join(stateDir, 'reports', 'raw'), { recursive: true });
  mkdirSync(join(stateDir, 'reports', 'issues'), { recursive: true });
  const created = [], kept = [];
  for (const f of STATE_FILES) {
    const target = join(stateDir, f);
    if (existsSync(target)) { kept.push(f); continue; }
    copyFileSync(join(templates, f), target);
    created.push(f);
  }
  const rawIgnore = join(stateDir, 'reports', 'raw', '.gitignore');
  if (!existsSync(rawIgnore)) writeFileSync(rawIgnore, '*\n!.gitignore\n');
  console.log(JSON.stringify({ stateDir, created, keptExisting: kept }));
}

function check() {
  const out = { stateDir, exists: existsSync(stateDir) };
  out.head = git('rev-parse', '--short', 'HEAD');
  out.branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  const status = git('status', '--porcelain');
  out.dirty = status ? status.split('\n').filter(Boolean).slice(0, 30) : [];
  if (status && status.split('\n').length > 30) out.dirtyTruncated = true;
  if (out.exists) {
    out.files = readdirSync(stateDir);
    const statePath = join(stateDir, 'STATE.md');
    if (existsSync(statePath)) {
      const text = readFileSync(statePath, 'utf8');
      const m = text.match(/Last verified commit:\**\s*`?([0-9a-f]{7,40})`?/i);
      const ms = text.match(/Current milestone:\**\s*(.+)/i);
      out.milestone = ms ? ms[1].trim() : null;
      out.lastVerifiedCommit = m ? m[1] : null;
      if (out.lastVerifiedCommit && out.head) {
        const known = git('cat-file', '-e', out.lastVerifiedCommit + '^{commit}') !== null;
        if (!known) out.stale = 'unknown-commit (rebased or not fetched): treat state as unverified';
        else {
          const changed = git('diff', '--name-only', out.lastVerifiedCommit, 'HEAD');
          const list = changed ? changed.split('\n').filter(Boolean) : [];
          out.commitsSince = Number(git('rev-list', '--count', out.lastVerifiedCommit + '..HEAD') || 0);
          out.changedSince = list.slice(0, 40);
          if (list.length > 40) out.changedSinceTruncated = list.length;
          out.stale = list.length ? 'files changed since last verification: re-check findings and verified tasks touching them' : false;
        }
      } else out.stale = 'no verified commit recorded: treat state as unverified notes';
    }
  }
  console.log(JSON.stringify(out));
}

function status() {
  const rd = (f) => { try { return readFileSync(join(stateDir, f), 'utf8'); } catch { return ''; } };
  const state = rd('STATE.md');
  if (!state) { console.log('No .release-manager/STATE.md. Next: /rm bootstrap'); return; }
  const field = (name) => (state.match(new RegExp(name + ':\\**\\s*(.+)', 'i')) || [])[1]?.trim() || '?';
  const section = (title) => {
    const m = state.match(new RegExp('## ' + title + '\\s*\\n([\\s\\S]*?)(?=\\n## |$)', 'i'));
    return m ? m[1].split('\n').filter((l) => /^\s*[-|*\d]/.test(l) && !/^\|[-| ]+\|$/.test(l.trim())).slice(0, 3).map((l) => l.trim()) : [];
  };
  const tasks = {}; for (const m of rd('ROADMAP.md').matchAll(/status:\s*([a-z-]+)/g)) tasks[m[1]] = (tasks[m[1]] || 0) + 1;
  const sev = {}; for (const m of rd('AUDIT.md').matchAll(/^### F-\d+ \[(\w+)\]/gm)) sev[m[1]] = (sev[m[1]] || 0) + 1;
  const openDecisions = ((rd('DECISIONS.md').split(/## Taken/i)[0]).match(/^- D-\d+/gm) || []).length;
  const head = git('rev-parse', '--short', 'HEAD');
  const last = field('Last verified commit').replace(/`/g, '');
  const fmt = (o) => Object.entries(o).map(([k, v]) => `${k} ${v}`).join(', ') || 'none';
  const lines = [
    `Milestone: ${field('Current milestone')}   (updated ${field('Updated')})`,
    `Commit: HEAD ${head}, last verified ${last}${head && last.startsWith(head) ? '' : '  → state may be stale'}`,
    `Findings: ${fmt(sev)}`, `Tasks: ${fmt(tasks)}`, `Open decisions: ${openDecisions}`,
    'In progress:', ...section('In progress').map((l) => '  ' + l),
    'Blockers:', ...section('Known blockers').map((l) => '  ' + l),
    'Next:', ...section('Next recommended task').map((l) => '  ' + l),
  ];
  console.log(lines.slice(0, 18).join('\n'));
}

if (cmd === 'init') init();
else if (cmd === 'check') check();
else if (cmd === 'status') status();
else { console.error('usage: rm-state.mjs init|check|status [--dir .release-manager]'); process.exit(2); }
