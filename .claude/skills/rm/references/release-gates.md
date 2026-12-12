# Release gates

A release verdict is a statement about **evidence**, not a feeling. The gates are defined per project in
`.release-manager/RELEASE-CRITERIA.md` (copied from the template at bootstrap) and evaluated by
`scripts/release-gate.mjs`.

## Procedure

1. Run `rm-state.mjs check`. The verdict is for one commit; note the SHA.
2. Gather evidence for each gate *at that commit* (CI run results, test commands you run now, the open issues list,
   audit findings that are still open and re-checked). Old evidence (other commit) counts only if the relevant
   files did not change; mark it `stale` otherwise.
3. Write `reports/gates-<sha>.json`:
   ```json
   { "commit": "abc1234", "gates": [
     { "id": "critical-journeys", "status": "pass", "evidence": "npx playwright test e2e/journeys: 8 passed (run 2026-12-12)" },
     { "id": "a11y", "status": "fail", "severity": "medium", "evidence": "axe: 3 color-contrast on shop", "accepted": true, "risk": "low-contrast price labels" },
     { "id": "long-run-stability", "status": "unknown", "evidence": "no nightly run yet" } ] }
   ```
   `status`: `pass | fail | unknown | stale | n/a`. `accepted: true` only when the human accepted that risk
   (recorded in DECISIONS.md).
4. `node ${CLAUDE_SKILL_DIR}/scripts/release-gate.mjs reports/gates-<sha>.json --criteria RELEASE-CRITERIA.md`
5. Report the verdict, then the table, blockers, accepted risks, and missing evidence with the command to get it.

## Verdict logic (implemented in the script)

- **NOT READY**: any *mandatory* gate `fail` and not accepted; or any open confirmed critical/high defect.
- **INSUFFICIENT EVIDENCE**: otherwise, any mandatory gate `unknown` or `stale`.
- **READY WITH KNOWN RISKS**: otherwise, any non-mandatory gate failed/unknown, or mandatory failures explicitly
  accepted by the human.
- **READY**: every mandatory gate passed and nothing above applies.

There is no numeric score: a score lets a pile of minor passes hide one blocker.

## Default gates (tailor in RELEASE-CRITERIA.md)

| id | mandatory | passes when |
|---|---|---|
| critical-journeys | yes | Every critical journey has an automated test that passed at this commit |
| no-critical-high-defects | yes | No open verified critical/high defect |
| functional-coverage | yes | Required CI checks (build, typecheck, unit) green at this commit |
| data-integrity | yes | Save/restore + migration tests pass; no open data-loss finding |
| security | yes | No open high+ security finding; dependency audit has no high+ runtime advisory |
| visual-regression | no | Visual suite passes or diffs reviewed and baselines updated with reason |
| accessibility | no | No new axe serious/critical violations on main screens |
| responsive | no | Layout invariants pass at the configured viewports |
| performance | no | Within budgets (bundle size, tick time, LCP on staging) |
| long-run-stability | no | Last nightly soak passed with no memory/tick-time growth flag |
| onboarding | no | First-run journey test passes; time-to-first-action within target |
| deployment-readiness | yes | Rollback path known, staging deployed and smoke-tested at this commit |

Even READY never triggers a deploy or merge. Print the command the human would run, and stop.
