# Project state (`.release-manager/`)

```
.release-manager/
  README.md            format guide for any agent (Claude, Codex, Gemini/Antigravity, humans)
  config.json          detected commands, environments, capabilities, budget, gate config
  STATE.md             the resume point (keep under ~120 lines)
  ROADMAP.md           tasks with status: proposed | approved | in-progress | done | verified | failed | dropped
  AUDIT.md             findings with status + severity + evidence pointer
  DECISIONS.md         decisions taken and questions open for the human
  RELEASE-CRITERIA.md  the gates for this project (copied from template, then tailored)
  reports/             inventory.json, ux-*.md, triage-*.md, gates-<sha>.json, issues/ (drafts)
  reports/raw/         large outputs; should be gitignored
```

`rm-state.mjs init` creates the missing files from `${CLAUDE_SKILL_DIR}/templates/` and never overwrites. If the
project already has a roadmap, issue tracker or decision log, point to it from `config.json → links` and keep only
the release-specific delta here.

## Shared with other agents

`.release-manager/` is plain Markdown + JSON, committed with the repo, so Codex, Gemini/Antigravity or a human can
read and update it without this skill. Keep it that way: no Claude-specific syntax in state files, stable ids
(F-nnn, T-nnn, D-nnn), statuses spelled exactly as listed in README.md. If another agent changed state since your
last session (`git log -- .release-manager`), read those changes before continuing.

`rm-state.mjs status` prints the summary for `/rm status` without loading STATE.md into context.

## STATE.md rules

- Fields: current milestone, completed tasks, in-progress task (with exact next step), next recommended task,
  relevant files, tests executed (command, date, commit, result line), verification status, known blockers,
  unresolved decisions, **last verified commit**.
- Record *what was observed and at which commit*, not opinions.
- Do not paste logs. Link to `reports/` or CI run URLs.
- Update after each milestone, not after each tool call.

## Staleness

`rm-state.mjs check` compares `Last verified commit` with `HEAD` and lists changed files. Then:
- A finding about a file that changed → re-check before reporting it again.
- A task marked `verified` whose files changed → mark `needs-reverify`.
- No commit recorded → treat all state as unverified notes.

## Resume procedure

1. `rm-state.mjs check`; read `STATE.md`.
2. Find the in-progress task; if none, the first `approved` task in `ROADMAP.md` whose dependencies are done.
3. Check it is still authorized (approved in ROADMAP or by the user) and its files are not dirty with someone
   else's changes. If either is unclear → report and ask.
4. Continue from the recorded next step; do not redo the audit.
