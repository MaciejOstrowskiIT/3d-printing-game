# Nightly bot (no AI)

Autonomous gameplay and UI testing. It runs in `.github/workflows/nightly-bot.yml` and never calls an AI service.

## Presets

| Preset | Per bot | Where | How |
|---|---|---|---|
| `smoke` | 2 min | PRs touching this folder, manual runs, local | `npm run e2e:nightly` |
| `nightly` | 20 min (15-30) | the 03:17 UTC schedule | `NIGHTLY_PRESET=nightly npm run e2e:nightly` |
| `endurance` | 7 h (6-8) | self-hosted runner labelled `playwright` (dispatch, preset `endurance`) | `NIGHTLY_PRESET=endurance npm run e2e:nightly -- --project=bot-desktop` |

`NIGHTLY_MINUTES` overrides the length. `NIGHTLY_PROFILE` = `beginner` | `experienced` | `chaos`. `NIGHTLY_SEED` (default: today as `yyyymmdd`).
`NIGHTLY_STEPS=N` ends the run after exactly N steps instead of by clock (used for reproduction).

## What it checks

- `bot.spec.ts` (QA build, `window.__drk.advanceBot` plus a seeded random hand pressing visible buttons):
  non-finite state, goal regression, console and page errors, external requests (blocked: only 127.0.0.1 is reachable),
  `NaN`/`undefined` on screen, horizontal overflow, off-screen or unnamed buttons, stacked dialogs, simulation speed,
  no progress, DOM growth.
- **Layout beyond CLS** (`layout.ts`): CLS accumulated per step, and the position of the same controls before and after a
  game update (no input) and after each click (immediately and 0.5 s later). Pinned (fixed/sticky) controls that move are
  `layout-jump-nav`; late movement of anything is `layout-jump-late`; user-opened reflow is only `layout-jump-click` (low).
  Equal names are told apart by the DOM element, so a button that scrolls in is not taken for one that scrolled away.
  A shift in a game update that reaches a goal, unlocks a material, model or printer type, or buys research is
  `unlock-shift` (low). Scrolling and scale pulses are not movement. `detectors.spec.ts` proves the detector fires on an injected fault.
- **Memory** (`memory.ts`, unit tests in `tests/nightlyMemory.test.ts`): heap is sampled after a forced GC; a leak needs a
  sustained, steady rise (r2 >= 0.6, 65% rising samples) of more than 1 MB/min **after** subtracting what a growing game
  state and DOM explain. A GC sawtooth, a one-time step up and legitimate state growth do not trigger it; runs shorter than
  3 minutes give no verdict.
- `save.spec.ts` (release build, real UI): reload restores progress, a damaged save does not brick the game, offline play,
  and the public bundle contains no `advanceBot` / `botDecision` / `__drk`.
- `known-anomalies.json`: findings already triaged; reported as `(known)` low and no longer fail the night.

## Reproduce a failure

Same build, profile, seed and step count give the same actions and game state (checked by running twice and diffing the action log).
Timing-dependent layout observations may differ between runs.

```
NIGHTLY_PRESET=smoke NIGHTLY_PROFILE=chaos NIGHTLY_SEED=20261213 NIGHTLY_STEPS=72 npm run e2e:nightly -- --project=bot-desktop
```

The workflow re-runs every failed bot once this way; a problem that fails again is `reproduced`.

## Failures, grouping, issues

`scripts/nightly-summary.mjs` groups failures by fingerprint (category + trigger, numbers masked), so one fault seen on both
viewports, in three profiles and on several nights is one entry, with severity (`high`: errors, invalid state; `medium`: layout,
leak, performance; `low`: informational). `scripts/nightly-issues.mjs` drafts one GitHub issue per reproduced medium/high group
(severity, seed, repro command, run link, artifact names) and deduplicates by a `nightly-fp:<id>` marker (open issue: comment;
closed: new issue marked as regression). **Automatic issue creation is off**: it needs the repository variable
`NIGHTLY_AUTO_ISSUES=true`, a scheduled run, and `NIGHTLY_ISSUES=on` with `--publish`. Screenshots, traces and action logs are in the
run's `failure-<profile>` artifacts (the API cannot attach files to an issue).

## Telemetry (optional)

`NIGHTLY_TELEMETRY_DIR=<dir>` writes `status.json` (state, current action, profile, viewport, runtime, steps, actions, anomalies,
heap/DOM/state size, memory verdict), `events.jsonl` and `latest.jpg` (preview every 5 s). `NIGHTLY_MONITOR_MODULE=<path to a
local ES module>` lets a local dashboard attach (`attach({ page, info })`, `event(kind, data)`). Neither is needed to run the tests.
