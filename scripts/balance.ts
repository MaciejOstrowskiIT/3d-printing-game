import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { BAL, setPace } from '../src/content/balance';
import { GOALS } from '../src/content/goals';
import { playthrough } from '../tests/bot';

if (process.argv.includes('--ci') && process.env.GITHUB_ACTIONS !== 'true') process.exit(0);

const seeds = [1, 7, 42];
const margin = 0.10;
const file = new URL('../tests/balance.baseline.json', import.meta.url);
const update = process.argv.includes('--update');
const median = (times: number[]) => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];

setPace(BAL.pace);
const runs = seeds.map(seed => {
  let liftoff: number | undefined;
  const result = playthrough(seed, 6 * BAL.pace, Math.max(0.25, Math.min(1, BAL.pace / 10)), undefined, (s, seconds) => {
    if (s.ph === 2) liftoff ??= seconds / 60;
  });
  if (!result.ended || liftoff === undefined || GOALS.some((_, i) => !Number.isFinite(result.goalMinutes[i]))) {
    throw new Error(`Balance bot (seed ${seed}) failed to reach every goal and finish the game.`);
  }
  return { ...result, liftoff, space: result.minutes - liftoff };
});

const current = {
  phases: {
    Workshop: median(runs.map(run => run.liftoff)),
    Space: median(runs.map(run => run.space)),
    'Full run': median(runs.map(run => run.minutes)),
  },
  goals: Object.fromEntries(GOALS.map((goal, i) => [goal.t[1], median(runs.map(run => run.goalMinutes[i]))])),
};
if (update) writeFileSync(file, JSON.stringify(current, null, 2) + '\n');

const baseline: typeof current = JSON.parse(readFileSync(file, 'utf8'));
let failed = false;
const table = (label: string, previous: Record<string, number>, now: Record<string, number>, guard: boolean) => [
  `| ${label} | Baseline (min) | Now (min) | Change |`,
  '| --- | ---: | ---: | ---: |',
  ...[...new Set([...Object.keys(now), ...Object.keys(previous)])].map(name => {
    const before = previous[name], after = now[name];
    const change = Number.isFinite(before) && before > 0 && Number.isFinite(after) ? after / before - 1 : undefined;
    const outside = guard && (change === undefined || Math.abs(change) > margin);
    failed ||= outside;
    const percent = change === undefined ? '—' : `${change > 0 ? '+' : ''}${(change * 100).toFixed(1)}%`;
    return `| ${name.replaceAll('|', '\\|')} | ${before?.toFixed(2) ?? '—'} | ${after?.toFixed(2) ?? '—'} | ${outside ? `**${percent} (outside budget)**` : percent} |`;
  }),
];

const report = [
  '## Balance regression report',
  '',
  `Median game time across seeds ${seeds.join(', ')} at shipped pace ${BAL.pace}. Phase durations and the full run have a ±${margin * 100}% budget.`,
  '',
  ...table('Phase', baseline.phases, current.phases, true),
  '',
  ...table('Goal reached', baseline.goals, current.goals, false),
  '',
  failed ? 'For an intentional pacing change, run `npm run balance:update` and commit the updated baseline.' : '',
].join('\n');
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
if (failed) process.exitCode = 1;
