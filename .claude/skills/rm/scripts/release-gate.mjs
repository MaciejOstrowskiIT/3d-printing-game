#!/usr/bin/env node
// Release Manager gate evaluation. Deterministic; no scores.
// Usage: node release-gate.mjs <gates-evidence.json> [--criteria RELEASE-CRITERIA.md]
// Evidence: { "commit": "...", "gates": [ { "id", "status": pass|fail|unknown|stale|n/a, "evidence", "severity"?, "accepted"?, "risk"? } ],
//             "openDefects"?: [ { "id", "severity", "verified": true } ] }
// Exit code: 0 READY, 1 READY WITH KNOWN RISKS, 2 NOT READY, 3 INSUFFICIENT EVIDENCE, 4 usage error.
import { readFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const ci = argv.indexOf('--criteria');
const criteriaPath = ci >= 0 ? argv.splice(ci, 2)[1] : '.release-manager/RELEASE-CRITERIA.md';
if (!argv[0]) { console.error('usage: release-gate.mjs <evidence.json> [--criteria RELEASE-CRITERIA.md]'); process.exit(4); }

let evidence, criteria;
try { evidence = JSON.parse(readFileSync(argv[0], 'utf8')); } catch (e) { console.error('evidence: ' + e.message); process.exit(4); }
try {
  const md = readFileSync(criteriaPath, 'utf8');
  const block = md.match(/```json\s*([\s\S]*?)```/);
  criteria = JSON.parse(block ? block[1] : md);
} catch (e) { console.error('criteria: ' + e.message); process.exit(4); }

const byId = new Map((evidence.gates || []).map((g) => [g.id, g]));
const rows = [], blockers = [], risks = [], missing = [];
for (const gate of criteria.gates) {
  const ev = byId.get(gate.id) || { status: 'unknown', evidence: 'no evidence supplied' };
  const status = ev.status || 'unknown';
  rows.push({ id: gate.id, mandatory: !!gate.mandatory, status, accepted: !!ev.accepted, evidence: ev.evidence || '' });
  if (status === 'pass' || status === 'n/a') continue;
  if (status === 'fail') {
    if (gate.mandatory && !ev.accepted) blockers.push(`${gate.id}: ${ev.evidence || 'failed'}`);
    else risks.push(`${gate.id}${ev.accepted ? ' (accepted by human)' : ''}: ${ev.risk || ev.evidence || 'failed'}`);
  } else { // unknown | stale
    if (gate.mandatory) missing.push(`${gate.id}: ${status}${ev.evidence ? ' — ' + ev.evidence : ''}`);
    else risks.push(`${gate.id}: ${status}, not assessed`);
  }
}
for (const g of evidence.gates || []) if (!criteria.gates.some((c) => c.id === g.id)) risks.push(`${g.id}: evidence supplied for a gate not in criteria (ignored)`);
for (const d of evidence.openDefects || []) {
  if (d.verified && /^(critical|high)$/i.test(d.severity) && !d.accepted) blockers.push(`open ${d.severity} defect ${d.id}`);
}

const verdict = blockers.length ? 'NOT READY' : missing.length ? 'INSUFFICIENT EVIDENCE' : risks.length ? 'READY WITH KNOWN RISKS' : 'READY';
const code = { 'READY': 0, 'READY WITH KNOWN RISKS': 1, 'NOT READY': 2, 'INSUFFICIENT EVIDENCE': 3 }[verdict];

console.log(`VERDICT: ${verdict}   (commit ${evidence.commit || 'unknown'})\n`);
console.log('| Gate | Mandatory | Status | Evidence |\n|---|---|---|---|');
for (const r of rows) console.log(`| ${r.id} | ${r.mandatory ? 'yes' : 'no'} | ${r.status}${r.accepted ? ' (accepted)' : ''} | ${String(r.evidence).replace(/\|/g, '\\|').slice(0, 140)} |`);
const list = (title, xs) => { if (xs.length) console.log(`\n${title}:\n` + xs.map((x) => '- ' + x).join('\n')); };
list('Blockers', blockers); list('Missing evidence (mandatory)', missing); list('Known risks', risks);
console.log('\nThis verdict does not deploy or merge anything.');
process.exit(code);
