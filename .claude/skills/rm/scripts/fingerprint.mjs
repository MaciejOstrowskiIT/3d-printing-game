#!/usr/bin/env node
// Release Manager failure fingerprinting: deterministic grouping of test failures, matched to existing issues.
// Usage: node fingerprint.mjs <input...> [--existing issues.json] [--out summary.json] [--md summary.md] [--commit sha]
// Inputs: Playwright JSON reporter files, JUnit XML, or JSONL lines {"test","error","stack"?,"seed"?,"time"?}.
// issues.json: output of `gh issue list --json number,title,state,body`.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); if (i < 0) return null; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const existingPath = opt('--existing'), outPath = opt('--out'), mdPath = opt('--md'), commit = opt('--commit');
const inputs = argv;
if (!inputs.length) { console.error('usage: fingerprint.mjs <files...> [--existing issues.json] [--out f.json] [--md f.md] [--commit sha]'); process.exit(2); }

const stripAnsi = (s) => s.replace(/\u001b\[[0-9;]*m/g, '');
export function normalize(msg) {
  return stripAnsi(String(msg || ''))
    .split('\n').slice(0, 3).join(' ')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>')
    .replace(/\b\d{4}-\d{2}-\d{2}[T ][\d:.]+Z?\b/g, '<ts>')
    .replace(/https?:\/\/[^\s'")]+/g, (u) => { try { const x = new URL(u); return '<url>' + x.pathname.replace(/\d+/g, '<n>'); } catch { return '<url>'; } })
    .replace(/(?:[A-Za-z]:)?[\\/][^\s:'"()]+\.(?:[cm]?[jt]sx?|vue|svelte|css|html)/g, (p) => '<path>/' + basename(p))
    .replace(/:\d+:\d+/g, ':<l>:<c>')
    .replace(/\b0x[0-9a-f]+\b/gi, '<hex>')
    .replace(/\b[0-9a-f]{12,}\b/gi, '<hex>')
    .replace(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi, '<n>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}
function topFrame(stack) {
  if (!stack) return '';
  for (const line of stripAnsi(stack).split('\n')) {
    if (/node_modules|node:internal|playwright[\\/]lib|<anonymous>/.test(line)) continue;
    const m = line.match(/at (?:(\S+) )?\(?(?:.*[\\/])?([^\\/:()]+):\d+:\d+\)?/);
    if (m) return (m[1] || '') + '@' + m[2].replace(/[-.][A-Za-z0-9_]{6,12}(?=\.[cm]?js$)/, '-<hash>');
  }
  return '';
}
const seedOf = (f) => f.seed ?? (String(f.test || '').match(/seed[=: ]?\s*(\d+)/i) || [])[1];
const normTest = (t) => String(t || '').replace(/\s+/g, ' ').replace(/\[seed[^\]]*\]|seed[=: ]\d+/gi, '').replace(/#\d+$/, '').trim();
const fp = (f) => createHash('sha1').update([normTest(f.test), normalize(f.error), topFrame(f.stack)].join('|')).digest('hex').slice(0, 10);

const failures = [];
function fromPlaywright(report, src) {
  const walk = (suite, titles) => {
    for (const s of suite.suites || []) walk(s, [...titles, s.title].filter(Boolean));
    for (const spec of suite.specs || []) for (const t of spec.tests || []) {
      const results = t.results || [];
      const failed = results.filter((r) => r.status === 'failed' || r.status === 'timedOut');
      const flaky = failed.length && results.some((r) => r.status === 'passed');
      for (const r of failed) {
        const err = r.error || (r.errors || [])[0] || {};
        failures.push({ test: [...titles, spec.title].join(' › '), project: t.projectName, error: err.message || r.status, stack: err.stack, flaky: !!flaky, source: src, time: r.startTime });
      }
    }
  };
  for (const s of report.suites || []) walk(s, [s.title].filter(Boolean));
}
function fromJUnit(xml, src) {
  for (const m of xml.matchAll(/<testcase\b([^>]*)>([\s\S]*?)<\/testcase>/g)) {
    const attrs = m[1], body = m[2];
    const f = body.match(/<(failure|error)\b([^>]*)>([\s\S]*?)<\/\1>|<(failure|error)\b([^>]*)\/>/);
    if (!f) continue;
    const name = (attrs.match(/name="([^"]*)"/) || [])[1], cls = (attrs.match(/classname="([^"]*)"/) || [])[1];
    const msg = ((f[2] || f[5] || '').match(/message="([^"]*)"/) || [])[1] || (f[3] || '').split('\n')[0];
    failures.push({ test: [cls, name].filter(Boolean).join(' › '), error: msg, stack: f[3] || '', source: src });
  }
}
for (const file of inputs) {
  const text = readFileSync(file, 'utf8');
  const src = basename(file);
  if (text.trimStart().startsWith('<')) fromJUnit(text, src);
  else {
    let parsed = null; try { parsed = JSON.parse(text); } catch { /* JSONL */ }
    if (parsed && (parsed.suites || parsed.config)) fromPlaywright(parsed, src);
    else for (const line of text.split('\n')) { if (!line.trim()) continue; try { const o = JSON.parse(line); failures.push({ ...o, source: src }); } catch { /* skip */ } }
  }
}

const groups = new Map();
for (const f of failures) {
  const key = fp(f);
  const g = groups.get(key) || { fingerprint: key, count: 0, flakyCount: 0, tests: new Set(), projects: new Set(), sources: new Set(), seeds: new Set(), sample: f.error, normalized: normalize(f.error), frame: topFrame(f.stack), firstSeen: f.time, lastSeen: f.time };
  g.count++; if (f.flaky) g.flakyCount++;
  g.tests.add(normTest(f.test)); if (f.project) g.projects.add(f.project); g.sources.add(f.source); const seed = seedOf(f); if (seed != null) g.seeds.add(String(seed));
  if (f.time && (!g.firstSeen || f.time < g.firstSeen)) g.firstSeen = f.time;
  if (f.time && (!g.lastSeen || f.time > g.lastSeen)) g.lastSeen = f.time;
  groups.set(key, g);
}

let issues = [];
if (existingPath) { try { issues = JSON.parse(readFileSync(existingPath, 'utf8')); } catch (e) { console.error('cannot read issues file: ' + e.message); } }
const words = (s) => new Set(normalize(s).toLowerCase().split(/\W+/).filter((w) => w.length > 3));
// overlap coefficient: robust when one side (an issue title) is much shorter than the other
const overlap = (a, b) => { const i = [...a].filter((x) => b.has(x)).length; return i / (Math.min(a.size, b.size) || 1); };

const result = [...groups.values()].sort((a, b) => b.count - a.count).map((g) => {
  const exact = issues.find((i) => (i.body || '').includes('rm-fp:' + g.fingerprint));
  let suggested = null;
  if (!exact) {
    const w = words([...g.tests][0].split(' › ').pop());
    const best = issues.map((i) => ({ i, s: overlap(w, words(i.title)) })).sort((a, b) => b.s - a.s)[0];
    if (best && best.s >= 0.4) suggested = { number: best.i.number, title: best.i.title, state: best.i.state, similarity: Math.round(best.s * 100) / 100 };
  }
  const action = exact ? (String(exact.state).toUpperCase() === 'CLOSED' ? 'reopen-or-comment' : 'comment-existing') : suggested ? 'review-suggested-match' : 'draft-new';
  return {
    fingerprint: g.fingerprint, count: g.count, flaky: g.flakyCount > 0 && g.flakyCount === g.count, flakyCount: g.flakyCount,
    tests: [...g.tests], projects: [...g.projects], sources: [...g.sources], seeds: [...g.seeds].slice(0, 10),
    sample: stripAnsi(String(g.sample || '')).split('\n')[0].slice(0, 240), frame: g.frame, firstSeen: g.firstSeen, lastSeen: g.lastSeen,
    existingIssue: exact ? { number: exact.number, state: exact.state, title: exact.title } : null, suggestedMatch: suggested, action,
  };
});

const summary = { commit, inputs: inputs.map((f) => basename(f)), totalFailures: failures.length, groups: result.length, results: result };
const text = JSON.stringify(summary, null, 1);
if (outPath) writeFileSync(outPath, text); else console.log(text);
if (mdPath) {
  const rows = result.map((r) => `| \`${r.fingerprint}\` | ${r.count}${r.flaky ? ' (flaky)' : ''} | ${r.tests.slice(0, 2).join('<br>').replace(/\|/g, '\\|')} | ${r.sample.replace(/\|/g, '\\|').slice(0, 120)} | ${r.existingIssue ? '#' + r.existingIssue.number : r.suggestedMatch ? '#' + r.suggestedMatch.number + '?' : '—'} | ${r.action} |`);
  writeFileSync(mdPath, `## Failure groups${commit ? ' at ' + commit : ''}\n\n${failures.length} failures in ${result.length} groups.\n\n| Fingerprint | Count | Tests | Sample | Issue | Action |\n|---|---|---|---|---|---|\n${rows.join('\n')}\n`);
}
if (outPath) console.log(`${failures.length} failures → ${result.length} groups → ${outPath}`);
