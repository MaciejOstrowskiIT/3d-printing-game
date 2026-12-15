#!/usr/bin/env node
// Nightly visual check on main (.github/workflows/visual.yml): keeps one open `visual-drift` issue in step with the
// result, so baselines never drift unnoticed again.
// - red with screenshot diffs: opens the issue, or comments when the set of differing screens changed (no daily spam);
// - red without diffs: reported as a failed run (infrastructure), once per state;
// - green: comments and closes the open issue.
// Env: OUTCOME (success | failure), RUN_URL, GITHUB_SHA; DRY_RUN=1 prints the gh calls instead of running them.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const LABEL = 'visual-drift';
const OUT = process.env.VISUAL_OUT || 'e2e/out/visual';
const outcome = process.env.OUTCOME;
const run = process.env.RUN_URL || '(local run)';
const sha = (process.env.GITHUB_SHA || '').slice(0, 7) || 'HEAD';
const dry = process.env.DRY_RUN === '1';

/** @param {...string} args */
const gh = (...args) => {
  if (dry) { console.log('gh', args.map(a => (a.includes('\n') ? JSON.stringify(a.slice(0, 120) + '…') : a)).join(' ')); return ''; }
  return execFileSync('gh', args, { encoding: 'utf8' }).trim();
};
// dry run: DRY_ISSUE stands for the open issue number, DRY_SEEN for the text of its latest body or comment
/** @param {...string} args */
const read = (...args) => (!dry ? gh(...args) : (args[1] === 'view' ? process.env.DRY_SEEN : process.env.DRY_ISSUE) ?? '');

/** `desktop/factory.png` for every `<test>-<project>/<name>-diff.png` Playwright wrote. */
export function differingScreens(dir = OUT) {
  if (!existsSync(dir)) return [];
  const found = [];
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const project = d.name.match(/-(desktop|mobile)(?:-retry\d+)?$/)?.[1] ?? '?';
    for (const f of readdirSync(join(dir, d.name))) if (f.endsWith('-diff.png')) found.push(`${project}/${f.replace(/-diff\.png$/, '.png')}`);
  }
  return [...new Set(found)].sort();
}

if (outcome !== 'success' && outcome !== 'failure') { console.log(`visual outcome "${outcome}": nothing to report`); process.exit(0); }

const open = read('issue', 'list', '--label', LABEL, '--state', 'open', '--json', 'number', '-q', '.[0].number');
const screens = outcome === 'failure' ? differingScreens() : [];
const fp = outcome === 'success' ? 'green' : screens.length ? createHash('sha1').update(screens.join('\n')).digest('hex').slice(0, 12) : 'no-diffs';
const marker = `<!-- visual-drift fp:${fp} -->`;

if (outcome === 'success') {
  if (!open) { console.log('green, no open drift issue'); process.exit(0); }
  gh('issue', 'comment', open, '--body', `Visual check is green again on \`${sha}\` ([run](${run})). Closing.\n${marker}`);
  gh('issue', 'close', open);
  console.log(`closed #${open}`);
  process.exit(0);
}

const what = screens.length
  ? `${screens.length} screen(s) differ from the baselines on \`${sha}\`:\n\n${screens.map(s => `- \`${s}\``).join('\n')}`
  : `The visual run failed on \`${sha}\` without any screenshot diff (build, Docker or test error, not a visual change).`;
const howTo = `**What to do**
1. Open the [run](${run}) and download the \`visual-report\` artifact (expected / actual / diff per screen).
2. A regression: fix the UI; the issue closes itself on the next green night.
3. An intended change: run *Actions → Visual regression → Run workflow* with **update** on \`main\`, review every new image against the old one, and commit the ones you accept in a PR with the \`visual\` label. Never re-baseline a screen you have not looked at.`;

if (open) {
  const seen = read('issue', 'view', open, '--json', 'body,comments', '-q', '[.body] + [.comments[].body] | last');
  if (seen.includes(marker)) { console.log(`#${open} already reports this state (${fp})`); process.exit(0); }
  gh('issue', 'comment', open, '--body', `${what}\n\n[run](${run})\n${marker}`);
  console.log(`commented on #${open}`);
} else {
  gh('label', 'create', LABEL, '--color', 'D93F0B', '--description', 'Nightly visual check differs from the baselines', '--force');
  gh('issue', 'create', '--label', LABEL, '--title', `Visual drift on main: ${screens.length ? `${screens.length} screen(s) differ` : 'visual run failed'}`,
    '--body', `The nightly visual check on \`main\` is red.\n\n${what}\n\n${howTo}\n\nThis issue is kept up to date by \`scripts/visual-drift-report.mjs\` and closes itself when the check is green.\n${marker}`);
  console.log('opened a drift issue');
}
