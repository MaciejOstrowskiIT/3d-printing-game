// @ts-nocheck
// Prints the number of steps of the first failed bot run in a Playwright JSON report (for the same-seed re-run).
// Usage: node scripts/nightly-failstep.mjs results.json   -> prints "<profile> <seed> <steps> <project>" or nothing.
import { readFileSync } from 'node:fs';

/** @param {any} suite @param {string[]} out */
const walk = (suite, out) => {
  for (const s of suite.suites ?? []) walk(s, out);
  for (const spec of suite.specs ?? []) for (const t of spec.tests ?? []) {
    const r = (t.results ?? []).at(-1);
    const m = String(r?.errors?.[0]?.message ?? '').match(/nightly-run seed=(\d+) profile=(\w+) project=([\w-]+) steps=(\d+)/);
    if (r && r.status !== 'passed' && m) out.push(`${m[2]} ${m[1]} ${m[4]} ${m[3]}`);
  }
};
const out = [];
for (const s of JSON.parse(readFileSync(process.argv[2], 'utf8')).suites ?? []) walk(s, out);
console.log(out.join('\n'));
