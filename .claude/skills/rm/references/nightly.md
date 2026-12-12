# Nightly / scheduled QA

Nightly testing runs **without Claude**. A scheduler (GitHub Actions `schedule:`, or cron/systemd on a self-hosted
runner) starts deterministic test jobs; results are grouped by fingerprint scripts. Claude is used the next day,
in `/rm triage`, on the summary only. A skill cannot schedule anything by itself; the user enables the workflow.

## Architecture

```
schedule (cron) ─► build at commit SHA ─► start app (preview server / staging URL)
                 ─► health check (HTTP 200 + app-ready marker) ─► matrix of bounded shards
                       profile × browser/device × seed     (each ≤ shardMinutes)
                 ─► on failure: screenshot, trace, console/network log, seed, action list
                 ─► fingerprint.mjs → summary.json + summary.md ─► upload artifacts (retention N days)
                 ─► optional: issue drafts (not posted) or update existing issue by fingerprint (if authorized)
```

Template: `templates/nightly-qa.yml`. Tailor it to the project's package manager, build, and preview commands.

## Configuration (`config.json → nightly`)

| Key | Example | Why |
|---|---|---|
| `target` | `"local-preview"` or a staging URL | Never production: randomized bots create real state |
| `profiles` | `["beginner","experienced","chaos"]` | Different paths find different bugs |
| `projects` | `["chromium","mobile-chrome"]` | Mobile layouts differ; Playwright device profiles |
| `seedsPerProfile` | 3 | Seeds are reproducible; vary them by date (`seed = yyyymmdd*100 + i`) |
| `shardMinutes` | 20 | Fits GitHub-hosted job limits comfortably; long soaks = many shards with saved state handoff |
| `maxParallel` | 2 | Self-hosted runners are shared with dev work |
| `timeoutMinutes` | 30 | Kill hung shards |
| `artifactRetentionDays` | 7 | Disk on the Proxmox VM is finite |
| `artifactsOnFailureOnly` | true | Traces are 1–20 MB each |

## Self-hosted runner (Proxmox) notes

- Run the runner in a dedicated VM/LXC with Docker; use the official Playwright image
  (`mcr.microsoft.com/playwright:<version>-jammy`) pinned to the repo's Playwright version.
- Label it (e.g. `self-hosted, linux, playwright`) and use `runs-on` labels; do not run untrusted PR code on it
  (only `schedule` and `workflow_dispatch` on the default branch).
- Clean up: `docker system prune` on a timer, workspace cleanup step, `--rm` containers.
- Resource guard: cgroup/LXC CPU and memory limits; the job checks free disk before starting.

## Network interruption scenarios

Use Playwright `context.setOffline(true)` / `page.route` with delays or aborts, not host network changes.

## Long-running endurance

Split into shards that save the game state at the end and load it at the start of the next shard (as an artifact
or cache). Each shard records heap size (`performance.memory` in Chromium) and tick timing; the summary flags
monotonic growth.

## What gets captured (per failure)

Screenshot, Playwright trace, console errors, failed requests, timings, seed, action list (repro), commit SHA,
build id, browser/OS, runner name. Summaries contain counts and fingerprints, never raw logs.

## Hand-off to triage

`summary.json` (from `fingerprint.mjs`) is the input to `/rm triage`. Download it with
`gh run download <run-id> -n rm-summary` and point triage at it.
