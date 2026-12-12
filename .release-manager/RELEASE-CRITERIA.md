# Release criteria

Tailored for PrintEmpire (printempire.eu, GitHub Pages from `main`, staging at staging.printempire.eu).
The JSON block is read by `release-gate.mjs`; keep it valid.

```json
{
  "gates": [
    { "id": "critical-journeys",       "mandatory": true,  "description": "Journeys 1-7 below pass in CI at the release commit: npm run e2e (deploy.yml e2e jobs, incl. @journey) and npm test" },
    { "id": "no-critical-high-defects", "mandatory": true,  "description": "No open verified critical or high defect in AUDIT.md; unverified highs (F-001, F-002) are verified or accepted in DECISIONS.md" },
    { "id": "functional-coverage",     "mandatory": true,  "description": "Build and deploy workflow green on main: npm test, npm run build (tsc + balance --ci + vite build), bundle budget, all 7 e2e jobs" },
    { "id": "data-integrity",          "mandatory": true,  "description": "tests/saveCompatibility.test.ts, saveConflict, offlineBonus, workshopClock pass; a SAVE_VERSION change ships with an appended migration and a new fixture; no open data-loss finding" },
    { "id": "security",                "mandatory": true,  "description": "npm audit --omit=dev has no high+ advisory; no secret in tracked files; tests/csp.test.ts passes; report-worker token not expired (#104)" },
    { "id": "deployment-readiness",    "mandatory": true,  "description": "Staging deploy of the candidate commit smoke-tested (e2e/smoke.spec.ts or manual) and rollback = revert on main and redeploy" },
    { "id": "visual-regression",       "mandatory": false, "description": "visual.yml passes (npm run e2e:visual:docker), or diffs reviewed with a recorded reason; baselines never updated to silence a diff" },
    { "id": "accessibility",           "mandatory": false, "description": "e2e/debug/a11y.spec.ts has no violations (WCAG 2.2 A/AA); tests/a11y.test.tsx, modalFocus green" },
    { "id": "responsive",              "mandatory": false, "description": "e2e/layout.spec.ts (nightly layout.yml green on the last night) plus tablet-layout, short-landscape, hud-fit, phone-chrome specs pass at 360/390/768/1366 widths" },
    { "id": "performance",             "mandatory": false, "description": "scripts/check-pages-bundle.mjs within 468 KiB raw / 166 KiB gzip; @perf mobile-performance spec green" },
    { "id": "long-run-stability",      "mandatory": false, "description": "Balance bot (npm run balance:check) within +-margin of tests/balance.baseline.json; soak report (T-007, when it exists) shows < 1.5x node/heap growth" },
    { "id": "onboarding",              "mandatory": false, "description": "e2e/onboarding.spec.ts and e2e/debug/tutorial.spec.ts pass in PL and EN" }
  ]
}
```

## Critical journeys
1. First run: title screen -> Play -> tutorial/onboarding -> first print and first sale (e2e/onboarding.spec.ts, e2e/debug/tutorial.spec.ts, e2e/smoke.spec.ts).
2. Core loop to the ending: workshop growth, goals, research, space phase, end screen, new production line (e2e/playthrough.spec.ts @journey, PL and EN).
3. Save, reload, resume: autosave every 5 s, pagehide, continue after reload; export/import code and short transfer code (tests/saveCompatibility.test.ts, saveTransfer*.test.tsx).
4. Two tabs / device vs account save conflict dialog (tests/saveConflict.test.tsx; real-browser spec = T-004).
5. Offline return: away summary and capped catch-up (tests/awaySummary.test.ts, offlineBonus.test.ts, e2e/debug/achievements-away-summary.spec.ts; T-006).
6. Phone play: 360-390 px portrait, short landscape, iPhone SE walkthrough (e2e/debug/iphone-se-walkthrough.spec.ts @journey, hud-*, phone-chrome; WebKit = T-003).
7. Settings and language: PL/EN, theme, text size/UI scale, mute, consent for anonymous statistics (tests/settings.test.tsx, consent.test.tsx, uiScale.test.tsx, e2e/debug/ui-scale.spec.ts).
8. PWA install and update without losing a save (e2e/pwa.spec.ts, tests/installPrompt.test.tsx).

## Budgets
- Bundle: 468 KiB raw / 166 KiB gzip for the Pages entry graph (scripts/check-pages-bundle.mjs).
- Layout: CLS <= 0.02 and vertical shift <= 2 px over 20 s idle per stage (e2e/layout.spec.ts); tolerancePx 2, min tap target 24 px (44 px on phones per existing helpers).
- Pacing: phases and full run within the margin of tests/balance.baseline.json; intentional change = `npm run balance:update` committed (needs maintainer approval).
- Visual: maxDiffPixelRatio per playwright.visual.config.ts; never re-baseline to silence a diff.
- Environments: production is read-only for testing; destructive or randomized tests only local or staging.
