# Release criteria

Tailor the gates below. The JSON block is read by the release manager's `release-gate.mjs`; keep it valid.
A gate with `"mandatory": true` blocks the release when it fails and has no explicit human acceptance.

```json
{
  "gates": [
    { "id": "critical-journeys",       "mandatory": true,  "description": "Every critical journey has an automated test that passed at the release commit" },
    { "id": "no-critical-high-defects", "mandatory": true,  "description": "No open verified critical or high severity defect" },
    { "id": "functional-coverage",     "mandatory": true,  "description": "Required CI checks green at the release commit" },
    { "id": "data-integrity",          "mandatory": true,  "description": "Save/restore and migration tests pass; no open data-loss finding" },
    { "id": "security",                "mandatory": true,  "description": "No open high+ security finding; no high+ runtime dependency advisory" },
    { "id": "deployment-readiness",    "mandatory": true,  "description": "Staging deployed and smoke-tested at this commit; rollback path documented" },
    { "id": "visual-regression",       "mandatory": false, "description": "Visual suite passes, or diffs reviewed with a recorded reason" },
    { "id": "accessibility",           "mandatory": false, "description": "No new serious/critical axe violations on main screens" },
    { "id": "responsive",              "mandatory": false, "description": "Layout invariants pass at configured viewports" },
    { "id": "performance",             "mandatory": false, "description": "Within agreed budgets" },
    { "id": "long-run-stability",      "mandatory": false, "description": "Latest soak run passed without growth flags" },
    { "id": "onboarding",              "mandatory": false, "description": "First-run journey passes; time to first action within target" }
  ]
}
```

## Critical journeys
1. …

## Budgets
- …
