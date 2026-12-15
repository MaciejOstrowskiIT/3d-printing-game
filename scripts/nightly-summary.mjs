// @ts-nocheck
// Groups nightly bot failures (no AI). Usage:
//   node scripts/nightly-summary.mjs <results.json...> [--repro <repro-results.json...>]
// Reads Playwright JSON reports. A failure line looks like `[category/severity] step N: message` (see e2e-nightly/bot.spec.ts).
// Failures are deduplicated by fingerprint (category + message with numbers and counters masked), so the same fault seen on
// desktop and phone, in three profiles and on three nights is one group. A group is `reproduced` when the same fingerprint
// also fails in the re-run with the same profile, seed and step count (files after --repro).
// Writes rm-summary.json and rm-summary.md.
import { readFileSync, writeFileSync } from 'node:fs';
import { fingerprint, reproCommand } from './nightly-lib.mjs';

const argv = process.argv.slice(2);
const at = argv.indexOf('--repro');
const mainFiles = at < 0 ? argv : argv.slice(0, at);
const reproFiles = at < 0 ? [] : argv.slice(at + 1);
const RANK = { high: 3, medium: 2, low: 1 };


/** @param {string[]} files @returns {{runs:number, failedRuns:number, hits:any[]}} */
function load(files) {
  const hits = [];
  let runs = 0, failedRuns = 0;
  /** @param {any} suite */
  const walk = suite => {
    for (const s of suite.suites ?? []) walk(s);
    for (const spec of suite.specs ?? []) for (const t of spec.tests ?? []) {
      runs++;
      const r = (t.results ?? []).at(-1);
      if (!r || r.status === 'passed' || r.status === 'skipped') continue;
      failedRuns++;
      const msg = String(r.errors?.[0]?.message ?? r.status).replace(/\u001b\[[0-9;]*m/g, '');
      const head = msg.match(/nightly-run seed=(\d+) profile=(\w+) project=([\w-]+) steps=(\d+)/);
      const lines = [...msg.matchAll(/\[([\w-]+)\/(high|medium|low)\] step (\d+): (.+)/g)];
      if (!lines.length) lines.push([msg, 'run-failure', 'high', '0', msg.split('\n').find(l => l.trim()) ?? 'failed'].slice(0, 5));
      for (const m of lines) hits.push({
        category: m[1], severity: m[2], step: Number(m[3]), message: m[4].trim().replace(/\\"/g, '"').replace(/",?$/, '').slice(0, 300), fp: fingerprint(m[1], m[4].replace(/",?$/, '')),
        seed: head?.[1] ?? null, profile: head?.[2] ?? null, project: head?.[3] ?? t.projectName, steps: head ? Number(head[4]) : null,
      });
    }
  };
  for (const f of files) { try { for (const s of JSON.parse(readFileSync(f, 'utf8')).suites ?? []) walk(s); } catch (e) { console.error('skip', f, e instanceof Error ? e.message : e); } }
  return { runs, failedRuns, hits };
}

const main = load(mainFiles), repro = load(reproFiles);
const reproFps = new Set(repro.hits.map(h => h.fp));
/** @type {Map<string, any>} */
const groups = new Map();
for (const h of main.hits) {
  const g = groups.get(h.fp) ?? { id: h.fp, category: h.category, severity: h.severity, message: h.message, occurrences: [], reproduced: reproFps.has(h.fp) };
  if (RANK[h.severity] > RANK[g.severity]) g.severity = h.severity;
  if (!g.occurrences.some((/** @type {any} */ o) => o.project === h.project && o.profile === h.profile && o.seed === h.seed)) {
    g.occurrences.push({ project: h.project, profile: h.profile, seed: h.seed, step: h.step, steps: h.steps });
  }
  groups.set(h.fp, g);
}
const list = [...groups.values()].sort((a, b) => RANK[b.severity] - RANK[a.severity] || b.occurrences.length - a.occurrences.length);

const md = ['# Nightly bot summary', '', `${main.runs} run(s), ${main.failedRuns} failed, ${list.length} distinct problem(s) after deduplication` + (reproFiles.length ? `, ${list.filter(g => g.reproduced).length} reproduced on re-run.` : '.'), ''];
for (const g of list) {
  md.push(`- **${g.severity}** \`${g.category}\` \`${g.id}\` x${g.occurrences.length}${g.reproduced ? ' (reproduced)' : ''}: ${g.message}`);
  const o = g.occurrences[0];
  if (o.seed) md.push(`  - repro: \`${reproCommand(o)}\``);
}
writeFileSync('rm-summary.md', md.join('\n') + '\n');
writeFileSync('rm-summary.json', JSON.stringify({ runs: main.runs, failedRuns: main.failedRuns, groups: list }, null, 1));
console.log(md.join('\n'));
