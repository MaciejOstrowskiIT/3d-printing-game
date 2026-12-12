# .release-manager — shared release state

Plain Markdown + JSON. Any agent (Claude `/rm`, Codex, Gemini/Antigravity) or human can read and update it; no
tool-specific syntax. Created by the Release Manager skill (`.claude/skills/rm`), but nothing here requires it.

| File | Purpose |
|---|---|
| `STATE.md` | Resume point: milestone, done, in progress (with next step), blockers, open decisions, last verified commit |
| `AUDIT.md` | Findings `F-nnn` with status, severity, evidence, acceptance criteria |
| `ROADMAP.md` | Tasks `T-nnn`; only `approved` tasks may be implemented |
| `DECISIONS.md` | `D-nnn` decisions taken and questions open for the maintainer |
| `RELEASE-CRITERIA.md` | Release gates (JSON block) and critical journeys |
| `config.json` | Detected commands, environments, existing QA assets, budget |
| `reports/` | Dated reports; `reports/raw/` is git-ignored scratch |

**Finding status:** verified-defect · verified-visual · a11y-violation · usability · recommendation · needs-decision · unverified
**Severity:** critical · high · medium · low
**Task status:** proposed · approved · in-progress · done · verified · failed · needs-reverify · dropped

Rules for every agent:
- A finding is `verified-*` only with reproduction evidence (command output, screenshot, probe). Code reading alone = `unverified`.
- Implement only `approved` tasks; when done set `done`, and `verified` only after the acceptance criteria were re-run.
- Update `STATE.md` (and `Last verified commit`) when you finish a milestone. Keep ids stable; never renumber.
- Nothing here authorizes deploys, merges or posting issues.
