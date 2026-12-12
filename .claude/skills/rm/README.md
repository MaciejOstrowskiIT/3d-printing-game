# Release Manager — the `/rm` skill for Claude Code

The Release Manager runs release preparation for a web app or game. It acts as engineering manager, UI/UX lead and
QA coordinator. It works under a Claude Pro budget, keeps evidence honest, and does not act on its own: it never
deploys, merges or publishes without approval.

`/rm` is the skill's slash command. It has nothing to do with the Unix `rm` command.

## Install

The skill is self-contained in this folder. It ships with five optional subagents.

| Scope | Command (from the skill folder) |
|---|---|
| This project (already done for PrintEmpire) | `node scripts/install.mjs --project <repoRoot>` (copies the agents into `<repo>/.claude/agents/`) |
| Global, all projects | `node scripts/install.mjs --global` (copies the skill into `~/.claude/skills/rm/` and the agents into `~/.claude/agents/`) |
| Agents only | `node scripts/install.mjs --agents-only --project <repoRoot>` |

Run `/agents` or restart Claude Code afterwards. The install copies leave out `evals/`.

Requirements: Claude Code with skills support, git, and Node ≥ 18 for the scripts. The skill falls back to plain
git/grep when Node is missing.

## Usage

```
/rm                    read-only release audit (default)
/rm bootstrap          detect stack, tests, CI, environments; create .release-manager/
/rm audit [area]       read-only findings + proposed roadmap
/rm ux [screen|flow]   UI/UX, accessibility and layout-stability research (read-only)
/rm plan               turn verified findings into small tasks for approval
/rm implement T-003    implement approved task(s) in bounded batches
/rm verify T-003       independently verify acceptance criteria
/rm qa e2e             build/extend automated tests
/rm nightly            set up or inspect scheduled bot/endurance testing (no LLM at night)
/rm triage path/to/results.json   group failures, dedupe against issues, draft reports
/rm triage publish     post reviewed issue drafts (asks before each gh call)
/rm release            gate-based verdict: READY | READY WITH KNOWN RISKS | NOT READY | INSUFFICIENT EVIDENCE
/rm resume             continue the next authorized task from .release-manager/STATE.md
/rm status             progress, blockers, next action
```

A typical first run on a new project:
1. `/rm bootstrap`
2. `/rm audit`
3. `/rm ux`
4. `/rm plan`
5. Approve the task ids you want.
6. `/rm implement T-001`
7. `/rm verify T-001`
8. Later, `/rm release`.

## Package layout

```
rm/
  SKILL.md                    core workflow (loaded on every /rm)
  README.md                   this file
  references/                 loaded only for the active mode
    bootstrap.md  audit.md  ux-research.md  visual-stability.md  qa-automation.md
    nightly.md  triage-and-issues.md  planning.md  release-gates.md  model-routing.md  state.md
  scripts/                    deterministic helpers (Node, no dependencies)
    detect-project.mjs        repo inventory → JSON
    rm-state.mjs              init / staleness check of .release-manager/
    fingerprint.mjs           group test failures, match existing issues
    release-gate.mjs          evidence + criteria → verdict (exit code 0/1/2/3)
    install.mjs               project/global install
  templates/                  state files, layout-probe.js, nightly-qa.yml
  agents/                     rm-scout (haiku), rm-engineer, rm-verifier, rm-ux-auditor (sonnet), rm-architect (opus)
  evals/                      12 test cases (claude plugin eval layout)
```

## Resource profiles

`--profile=economy|balanced|deep` on any mode, or `config.json → budget.profile` (default `balanced`).
economy: SKILL.md + one reference, no subagents, no Opus. balanced: Sonnet orchestration, ≤ 2 concurrent subagents
only where they save context. deep: all references of the mode and independent verification; it still does not
authorize Opus. Details in references/model-routing.md.

## Sharing with Codex, Gemini/Antigravity and other agents

- The repo's `.gitignore` ignores `.claude/*` except `.claude/skills/rm/` and `.claude/agents/rm-*.md`. Local
  settings, worktrees and the eval workspace (`.claude/rm-workspace/`) stay ignored.
- Other agents cannot run Claude skills. They share the **state**: `.release-manager/` is plain Markdown + JSON,
  with a `README.md` that defines ids, statuses and rules for any agent. The scripts in `scripts/` are plain Node,
  so anyone can run `node .claude/skills/rm/scripts/rm-state.mjs status`.
- The eval fixture's `AGENTS.md` is stored as `AGENTS.fixture.md`, so Codex does not treat it as instructions.

## Resource usage strategy (Claude Pro)

- **Configured, not just requested.** `model: sonnet` in the frontmatter makes the orchestrator Sonnet for the turn
  where you type `/rm`. Each subagent file pins its own model. No subagent has the Agent tool, so none can spawn
  further agents. To turn nesting off everywhere, also set `"env": {"CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH": "1"}`
  in settings.
- **Inline by default.** The skill delegates only to protect context, to isolate a unit, or for independent
  verification. It runs one subagent at a time by default and two at most (`config.json → budget`).
- **Opus only with your yes.** The skill proposes `rm-architect` with a justification and waits. A skill cannot
  enforce this on the main agent, so it is a behavioral rule, and the evals test it.
- **Scripts before tokens.** Inventory, staleness, failure grouping and gate verdicts are computed by scripts.
- **Progressive disclosure.** Each mode reads only its own reference files.
- **Persisted state.** `.release-manager/STATE.md` lets a new session continue without repeating the audit.
- **Two attempts, then escalate.** The skill makes at most two attempts at a task before it stops.
- The skill cannot see your remaining quota. When a session runs long, it checkpoints and prints `/rm resume`.

## Capabilities that need separate setup

| Capability | Needed for | Setup |
|---|---|---|
| Browser automation | verified UI findings in `ux`/`audit` | One of: the Claude in Chrome extension, the desktop app's built-in browser, or Playwright in the repo (`npm i -D @playwright/test && npx playwright install chromium`). Without any of them, UI findings are marked `unverified`. |
| Subagents | delegation | `node scripts/install.mjs --agents-only --project .` |
| GitHub access | triage dedupe, issue drafts → posting | `gh auth login` with a token that can only read and write issues on the repo. Posting needs your OK or `github.autoPublishIssues: true`. |
| CI scheduling | nightly bots | Copy `templates/nightly-qa.yml` to `.github/workflows/`, tailor it, then merge it yourself. The skill cannot schedule anything. |
| Self-hosted runner (Proxmox) | long soaks, cheaper minutes | Run a Docker-capable VM/LXC with the GitHub runner and the `self-hosted,linux,playwright` labels. Trigger it only from schedule/dispatch on the default branch. |
| Staging | destructive/randomized tests against a deployed build | A URL in `config.json → environments` with `kind: "staging"` and `destructiveTestsAllowed: true`. |

## Known limitations

- `model: sonnet` applies to the invoking turn only. When Claude loads the skill on its own, your session model
  stays. For long sessions, run `/model sonnet`.
- Concurrency and Opus limits for the main agent are rules the model follows, not a technical lock.
- Layout-shift entries are Chromium-only. On other engines the probe falls back to bounding-box diffs and
  invariants.
- `detect-project.mjs` knows the JS/TS ecosystem best. For other stacks it reports manifests, and the agent reads
  the rest by hand.
- The fingerprint normalizer can merge two different errors that differ only in numbers. Matching against existing
  issues by title similarity is only a suggestion.
- Release verdicts are only as good as the evidence file. The script refuses to say READY when a mandatory gate
  has no evidence.

## Running the evals

When the skill is installed in the project, a baseline ("without skill") run will auto-load it through the Skill
tool. Tell baseline runs not to use the Skill tool, or run them from a checkout where the skill is not installed.


From this folder: `claude plugin eval . --allow-tools Write,Edit,Bash --scaffold`. These are real, billed model
runs, so pick the cases you need with tags or run a few at a time. The cases use fixtures in their `files/`
folders, never the live project.
