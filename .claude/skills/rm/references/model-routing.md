# Model routing, delegation and budget

Written for a Claude Pro plan: usage is limited and shared across the week. The goal is the same engineering
quality with fewer tokens. Most savings come from *not doing work twice* and *not reading what you do not need*,
not from picking a cheaper model.

## Resource profiles

| Setting | economy | balanced (default) | deep |
|---|---|---|---|
| References loaded | the mode's first file only | the mode's files, second only when needed | all files the mode lists |
| Exploration | script outputs + files named by findings | + targeted greps per audit area | + whole-feature reads where risk is high |
| Subagents | none (do everything inline) | ≤ 2 concurrent, ≤ 4 per invocation, per the routing table | ≤ 2 concurrent; `rm-verifier` re-checks every verified claim |
| Browser evidence | only if already connected | when available | actively requested (asks user to connect) |
| Opus | never | proposal + explicit yes | proposal + explicit yes (deep is *not* an authorization) |
| Output | findings table only | AUDIT.md + ROADMAP.md | + per-area reports in reports/ |

Pick economy when the user mentions limits; deep only when asked (pre-release final pass, security-critical change).

## What is enforced by configuration vs by instructions

| Mechanism | Enforced by | Notes |
|---|---|---|
| Orchestrator on Sonnet | `model: sonnet` in SKILL.md frontmatter | Applies to the turn when the user types `/rm …`. When Claude auto-loads the skill, the session keeps its current model. Later turns use the session model, so suggest `/model sonnet` for long sessions. |
| Subagent models | `model:` in `.claude/agents/rm-*.md` | `rm-scout` haiku, `rm-engineer`/`rm-verifier`/`rm-ux-auditor` sonnet, `rm-architect` opus. |
| No recursive delegation | `tools:` lists in agent files omit the Agent tool | Optionally also set `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH=1` in settings `env` to turn nesting off globally. |
| Turn caps | `maxTurns:` in agent files | A capped agent returns a partial result; treat it as "not done". |
| Opus only with approval | Instructions + `config.json budget.opusAuthorized` | No configuration can stop the main agent from choosing a model when spawning; this rule is behavioral, so state it in the response whenever Opus would help. |
| Max concurrency | Instructions + `config.json budget.maxConcurrentAgents` (default 2) | Same: behavioral. |

Model aliases (`haiku`, `sonnet`, `opus`, `inherit`) are used instead of version ids so the files do not go stale.

## Subagents shipped with the skill

`rm-scout` (haiku: inventories, log/test summaries, issue formatting), `rm-engineer` (sonnet: one implementation
unit), `rm-verifier` (sonnet: independent read-only verification), `rm-ux-auditor` (sonnet: browser inspection),
`rm-architect` (opus: only after explicit approval). None can spawn further agents. If they are not installed, work
inline or pass `model: "haiku"`/`"sonnet"` explicitly.

## When to delegate

Delegate only if at least one is true:
1. **Context protection**: the task produces bulky output you only need a summary of (a 400-file inventory, a
   3 MB Playwright report, 200 CI logs). Send `rm-scout`.
2. **Isolation**: a self-contained implementation unit with explicit files, acceptance criteria and test command.
   Send `rm-engineer`. Give it the task block from `ROADMAP.md` verbatim, nothing more.
3. **Independence**: verification should be done by someone who did not write the change. Send `rm-verifier`.
4. **Browser session**: a long screen-by-screen inspection that would flood your context with snapshots. Send
   `rm-ux-auditor` with a specific screen list and viewport list.

Do it yourself when the task is a few file reads, one command, or a small edit. Spawning has a fixed cost (the
agent starts cold and re-reads context), so a 3-minute task is cheaper inline.

## Routing table

| Work | Who |
|---|---|
| File/component inventories, dependency lists, route lists | script first (`detect-project.mjs`), then `rm-scout` if more is needed |
| Log classification, test result summaries | script first (`fingerprint.mjs`), then `rm-scout` for the top groups |
| GitHub issue formatting from a finished finding | `rm-scout` or inline |
| Repetitive mechanical edits (rename across 30 files) | `rm-scout` with an exact spec, or a codemod script |
| Orchestration, release planning, UI/UX analysis, debugging, refactoring, test development, code review | you (Sonnet) or `rm-engineer`/`rm-ux-auditor` |
| High-risk architecture, complex security, save-format/data-integrity, concurrency, critical economy logic, problems still open after 2 Sonnet attempts, final review of exceptionally risky changes | **propose** `rm-architect` (Opus); wait for approval |

## Delegation brief template

```
Task: <T-id> <title>
Scope (only these files/dirs): ...
Do not touch: ...
Acceptance criteria: ...
Run before reporting: <exact commands>
Report: changed files, commands run with their summary lines, anything unverified. ≤ 25 lines.
```
A brief with no acceptance criteria is not ready to delegate.

## Escalation ladder

1. Attempt 1 (Sonnet, you or rm-engineer).
2. Attempt 2 with a *different hypothesis*, written down before starting.
3. Stop. Record in `STATE.md` → Blockers: symptom, both hypotheses, evidence, what would distinguish them.
   Offer: (a) user takes a look, (b) Opus review with a specific question, (c) descope.
Never loop: no third attempt, no re-spawning the same agent with the same brief.

## Output hygiene

- Run tests with terse reporters (`--reporter=line`, `--silent`, `-q`), pipe long output through `tail -n 40`.
- `git diff --stat` before `git diff`; read diffs per file.
- `grep -c` / `grep -l` before `grep -n`.
- Save large output to `.release-manager/reports/raw/` (gitignored) and read slices.

## Checkpointing near limits

You cannot read the plan's remaining quota. Signals to checkpoint: rate-limit or overload errors, the user
mentioning limits, a very long session, or a mode that just completed a milestone. Checkpoint = update `STATE.md`
(in-progress task, exact next step, files touched, tests not yet run) and print `Next: /rm resume`.
