# Planning, implementation batches, verification

## Task format (ROADMAP.md)

```
### T-007 Fix HUD overflow at 360 px        status: proposed
Findings: F-012            Depends on: —            Risk: low (CSS only)
Scope: src/styles/40-hud.css                       Do not touch: game logic, i18n
Acceptance criteria:
- probe invariants at 360×800 on the main screen: overflowX = []
- existing tests green: npm test, npm run typecheck
Test: npx playwright test tests/e2e/layout.spec.ts --project=mobile
Suggested: rm-engineer (sonnet), ~30 min      Approval needed: no (no behavior change)
```

Rules:
- One task = one reviewable change, ≈ one PR, ideally ≤ 300 changed lines.
- Every task has acceptance criteria that a script or test can check, and the exact command.
- Mark tasks that change behavior, balance, persistence, dependencies or CI as **Approval needed: yes**.
- Order: blockers of critical journeys → data integrity → security → test infrastructure that de-risks later tasks
  → UX/visual → polish.
- Respect repo conventions for parallel work (issues with labels, draft PRs, file ownership). If the project uses
  GitHub Issues for planning, offer to mirror approved tasks as issues instead of keeping two plans.

The user approves by task id ("approve T-003..T-006"); set `status: approved` and log it in `DECISIONS.md`.

## Implementation batch

1. `git status --porcelain` — touched files must be clean; otherwise stop and ask.
2. Branch from the latest default branch per repo rules (or a worktree when other agents are active).
3. Make the smallest change meeting the acceptance criteria. Stay inside Scope.
4. Run the task's test + required checks. Quote the summary lines.
5. If red: one fix attempt with a new hypothesis. Still red → revert your partial change if it breaks the build,
   record the blocker, stop.
6. Commit per repo conventions; push / open a draft PR only if the user asked for PRs. Never merge.
7. Update ROADMAP (`done`) and STATE.

## Verification

Independent of the implementer: re-run the acceptance commands on a clean checkout of the branch, read the diff for
scope creep, for changed balance constants/mechanics, for new dependencies, and for tests weakened (skipped,
loosened assertions, updated snapshots). Result per criterion: pass / fail / not run (with reason). Status becomes
`verified` only if every criterion passed.
