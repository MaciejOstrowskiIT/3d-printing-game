# Release state

- **Current milestone:** Browser UX audit complete (Chromium, local QA build; 10 findings F-021..F-030, none high)
- **Last verified commit:** 97009d2
- **Updated:** 2026-12-12 by /rm ux

## Completed
- Bootstrap: config.json (commands, environments, existingQa, capabilities), reports/inventory.json
- Audit: AUDIT.md (20 findings, 0 critical, 2 high unverified), ROADMAP.md (13 proposed tasks), DECISIONS.md (9 open), RELEASE-CRITERIA.md

- UX audit: ux/UI-UX-AUDIT.md, ux/GAMEPLAY-UX.md, tools/ (playwright.ux.config.ts, ux-capture/ux-followup specs, summarize.mjs), ROADMAP T-014..T-021 (proposed)

- UX audit: ux/UI-UX-AUDIT.md, ux/GAMEPLAY-UX.md, tools/ (playwright.ux.config.ts, ux-capture and ux-followup specs, summarize.mjs), ROADMAP T-014..T-021 (proposed)

## In progress
- (none)

## Next recommended task
- `/rm plan` to approve T-014 (a11y names, no visible change) and decide T-015 (early pacing, DECISIONS entry); then T-016. Verify F-002 with a one-off WebKit run if wanted.

## Relevant files
- .release-manager/{config.json,AUDIT.md,ROADMAP.md,DECISIONS.md,RELEASE-CRITERIA.md}, reports/inventory.json, reports/raw/*.log
- Existing QA: playwright.config.ts, e2e/, e2e/debug/, playwright.visual.config.ts, .github/workflows/{deploy,layout,visual,staging}.yml, scripts/balance.ts

## Tests executed
| Date | Commit | Command | Result |
|---|---|---|---|
| 2026-12-12 | 97009d2 | npm test | Test Files 112 passed (112), Tests 1361 passed (1361), 18.63s |
| 2026-12-12 | 97009d2 | npm run typecheck | exit 0 (tsc main, node, worker configs) |
| 2026-12-12 | 97009d2 | npm run balance:check | exit 0; all phase and goal changes 0.0% vs baseline (Full run baseline equals now) |
| 2026-12-12 | 97009d2 | npm audit --omit=dev | found 0 vulnerabilities |
| 2026-12-12 | 97009d2 | npx playwright test -c .release-manager/tools/playwright.ux.config.ts (ux-capture) | 28 passed (13.8m); 0 console errors; axe: label-content-name-mismatch on 3 selectors |
| 2026-12-12 | 97009d2 | same config, ux-followup | 12 passed (46.8s) |
| not run | - | repo e2e/layout/visual suites, WebKit/Firefox | outside UX audit scope |

## Verification status
- Nothing in ROADMAP is approved or implemented. UI findings F-021..F-030 are browser-evidenced (see ux/UI-UX-AUDIT.md); F-002 still unverified, F-010 and F-020 partly verified.
- Open PRs at audit time: #551, #552, #553, #355 (gh pr list).

## Known blockers
- None for the release itself. Two high findings (F-001, F-002) are unverified.

## Unresolved decisions
- see DECISIONS.md -> Open (D-001 to D-009)
