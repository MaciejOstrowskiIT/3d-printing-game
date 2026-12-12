// Condenses raw/ux/*.json into per-screen invariant/axe/shift counts (stdout only).
import fs from 'node:fs'; import path from 'node:path';
const dir = path.resolve(import.meta.dirname, '../reports/raw/ux');
const inv = o => !o || typeof o !== 'object' ? String(o) : Object.entries(o).filter(([, v]) => Array.isArray(v) && v.length).map(([k, v]) => `${k}=${v.length}`).join(',');
const agg = { axe: {}, inv: {} };
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
  const r = JSON.parse(fs.readFileSync(path.join(dir, f)));
  console.log(`\n## ${r.id} ${r.marks ? JSON.stringify(r.marks) : ''} errs=${r.errors?.length} failed=${r.failed?.length} bigShifts(>0.01)=${r.bigShifts} bad=${r.bodyBad} esc=${r.escClosesDialog}`);
  if (r.steps?.length) console.log('  steps:', r.steps.map(s => s.split('\n')[0]).join(' | '));
  if (r.errors?.length) console.log('  E:', r.errors.slice(0, 2).join(' ;; '));
  if (r.failed?.length) console.log('  F:', r.failed.slice(0, 2).join(' ;; '));
  for (const s of r.states) {
    const a = (s.axe || []).map?.(x => `${x.id}x${x.nodes}`).join(',');
    console.log(`  ${s.tag}: inv[${inv(s.invariants)}] axe[${a}]${s.invariantsAfter && inv(s.invariantsAfter) !== inv(s.invariants) ? ' invAfterPassive[' + inv(s.invariantsAfter) + ']' : ''}`);
    for (const x of s.axe || []) agg.axe[x.id] = (agg.axe[x.id] || 0) + 1;
    for (const k of ['overlaps', 'smallTargets', 'offscreen', 'overflowX']) if (s.invariants?.[k]?.length) { (agg.inv[k] ||= []).push(`${r.id}/${s.tag}:${JSON.stringify(s.invariants[k][0]).slice(0, 160)}`); }
  }
}
console.log('\nAXE totals (screen states affected):', agg.axe);
for (const [k, v] of Object.entries(agg.inv)) console.log(k, v.length, v.slice(0, 6));
