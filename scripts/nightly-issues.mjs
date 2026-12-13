// @ts-nocheck
// Turns reproduced nightly failures into GitHub issues, deduplicated by fingerprint. No AI.
//   node scripts/nightly-issues.mjs [rm-summary.json]            dry run: prints the drafts, changes nothing
//   NIGHTLY_ISSUES=on node scripts/nightly-issues.mjs --publish   creates / updates issues (needs GH_TOKEN with issues: write)
// Publishing needs BOTH the --publish flag and NIGHTLY_ISSUES=on, and the workflow only passes them when the repository
// variable NIGHTLY_AUTO_ISSUES is "true". Only groups that are reproduced and medium or high severity are reported.
// Evidence (screenshot, trace, action log, summary) lives in the run's `failure-<profile>` artifacts: the API cannot attach
// files to an issue, so the body links the run and names the artifacts.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { reproCommand } from './nightly-lib.mjs';

const args = process.argv.slice(2);
const publish = args.includes('--publish') && process.env.NIGHTLY_ISSUES === 'on';
if (args.includes('--publish') && !publish) console.log('NIGHTLY_ISSUES is not "on": dry run only.');
const file = args.find(a => !a.startsWith('--')) ?? 'rm-summary.json';
const summary = JSON.parse(readFileSync(file, 'utf8'));
const server = process.env.GITHUB_SERVER_URL ?? 'https://github.com';
const run = process.env.GITHUB_REPOSITORY && process.env.GITHUB_RUN_ID ? `${server}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : '(local run)';
const sha = process.env.GITHUB_SHA?.slice(0, 7) ?? 'local';
/** @param {string[]} a */
const gh = a => execFileSync('gh', a, { encoding: 'utf8' });

/** @param {any} g */
function body(g) {
  const o = g.occurrences[0];
  return [
    `<!-- nightly-fp:${g.id} -->`,
    `**Severity:** ${g.severity} · **Category:** \`${g.category}\` · **Fingerprint:** \`${g.id}\` · **Build:** \`${sha}\``,
    '', `${g.message}`, '',
    `Seen in ${g.occurrences.length} shard(s) and reproduced on a re-run with the same profile, seed and step count.`,
    '', '| Project | Profile | Seed | First seen at step |', '|---|---|---|---|',
    ...g.occurrences.slice(0, 8).map((/** @type {any} */ x) => `| ${x.project} | ${x.profile} | ${x.seed} | ${x.step} |`),
    '', '**Reproduce locally** (same build, profile, seed; actions and game state are deterministic):', '```', reproCommand(o), '```',
    '', `**Evidence:** ${run}`, `Artifact \`failure-${o.profile}\`: \`failure.png\` (screenshot), \`trace.zip\` (Playwright trace: \`npx playwright show-trace\`), \`action-log.txt\`, \`bot-summary.json\`.`,
    '', '_Opened by the nightly bot (no AI). Close it when fixed; a recurrence is added as a comment._',
  ].join('\n');
}

const candidates = summary.groups.filter((/** @type {any} */ g) => g.reproduced && g.severity !== 'low');
console.log(`${summary.groups.length} group(s), ${candidates.length} eligible (reproduced, medium or high).`);
for (const g of candidates) {
  console.log(`\n--- ${g.severity} ${g.category} ${g.id} ---\n${body(g)}\n`);
  if (!publish) continue;
  const found = JSON.parse(gh(['issue', 'list', '--label', 'nightly-bot', '--state', 'all', '--search', `nightly-fp:${g.id} in:body`, '--json', 'number,state', '--limit', '5']));
  const open = found.find((/** @type {any} */ i) => i.state === 'OPEN');
  if (open) { gh(['issue', 'comment', String(open.number), '--body', `Seen again: ${run} (build \`${sha}\`).`]); console.log(`commented on #${open.number}`); continue; }
  const regression = found.length ? `\n\nPrevious: #${found[0].number} (closed): this is a regression.` : '';
  for (const [name, color] of [['nightly-bot', '5319E7'], [`severity:${g.severity}`, g.severity === 'high' ? 'B60205' : 'D93F0B']]) {
    try { gh(['label', 'create', name, '--color', color]); } catch { /* exists */ }
  }
  const url = gh(['issue', 'create', '--title', `Nightly bot: ${g.category} (${g.id})`, '--label', `nightly-bot,severity:${g.severity}`, '--body', body(g) + regression]).trim();
  console.log(`created ${url}`);
}
