# Roadmap (proposed, nothing approved)

Planning lives in GitHub Issues (see repo ROADMAP.md). Tasks here are release-specific deltas; mirror approved ones as
issues with an agent label and `Closes #n` PRs per AGENTS.md. Statuses as recorded per task (see DECISIONS D-010). Check `gh pr list` for overlap first.

### T-001 Surface failed save writes                       status: approved (2026-12-12: reproduce first; visible feedback + regression tests; persistence semantics unchanged)
Findings: F-001            Depends on: —            Risk: medium (touches persistence layer, no format change)
Scope: src/platform/Platform.ts, src/ui/store.ts, a new component under src/ui/components/ (banner), src/content/i18n/{pl,en}/<area>.ts, new tests/saveFailure.test.tsx
Do not touch: save format, SAVE_VERSION, balance
Acceptance criteria:
- stubbed throwing `localStorage.setItem` shows a notice after 2 consecutive failed autosaves, clears on success
- no notice on healthy path; PL and EN keys present (tests/i18nKeys.test.ts green)
Test: npm test -- tests/saveFailure.test.tsx && npm test && npm run typecheck
Suggested: rm-engineer (sonnet), ~1 h        Approval needed: yes (persistence code path)

### T-002 Resolve duplicate PRs #552 / #553 for #359       status: approved (2026-12-12: investigation and recommendation only; do not close PRs)
Findings: F-009            Depends on: D-002        Risk: none (maintainer action)
Scope: GitHub only; maintainer closes one. No repo files.
Acceptance criteria: one PR closed or merged, #359 closed by the survivor
Test: gh pr list --state open
Suggested: human        Approval needed: yes (maintainer decision)

### T-003 Nightly WebKit + extra viewports for layout    status: approved (2026-12-12: extend layout.yml; no parallel workflow)
Findings: F-002, F-010     Depends on: —            Risk: low (CI only, report-only)
Scope: .github/workflows/layout.yml (second job `webkit`, matrix viewports), playwright.config.ts (add 360x800 and 768x1024 QA projects reusing e2e/layout.spec.ts)
Do not touch: deploy.yml, app code
Acceptance criteria:
- `WEBKIT=1 npx playwright test --project=webkit-qa-iphone-se` runs in the nightly job; failure comments on the `layout-nightly` issue
- `npx playwright test e2e/layout.spec.ts --project=<360 project>` passes locally
Test: npm run e2e:layout (local) and workflow_dispatch of layout.yml
Suggested: rm-engineer (sonnet), ~2 h        Approval needed: yes (CI change)

### T-004 Two-tab save conflict e2e                         status: approved (2026-12-12: real-browser multi-tab save conflict)
Findings: F-005            Depends on: —            Risk: low (test only)
Scope: new e2e/debug/save-two-tabs.spec.ts (reuse e2e/fixtures.ts loadStage and helpers)
Do not touch: src/ui/store.ts
Acceptance criteria: tab B shows conflict dialog after tab A saves higher progress; each option leaves the expected stored save; passes on chromium-qa-desktop and chromium-qa-mobile
Test: npx playwright test e2e/debug/save-two-tabs.spec.ts
Suggested: rm-engineer (sonnet), ~1.5 h        Approval needed: no

### T-005 Build portal bundles in CI                        status: proposed (deferred 2026-12-12 until portal publishing is a release priority)
Findings: F-008            Depends on: —            Risk: low
Scope: .github/workflows/deploy.yml (build job: add `npm run build:crazygames` and `npm run build:poki`)
Do not touch: deploy job, Pages artifact
Acceptance criteria: PR CI fails when a portal build fails; added build time noted in the PR
Test: npm run build:crazygames && npm run build:poki (local, then CI)
Suggested: rm-engineer (sonnet), ~30 min        Approval needed: yes (CI change)

### T-006 Offline catch-up e2e with mocked server time      status: proposed
Findings: F-006            Depends on: —            Risk: low (test only)
Scope: new e2e/debug/offline-catchup.spec.ts using page.clock / route mock for the time request
Acceptance criteria: reload after 2 h simulated gap shows the away summary and increased funds; failing time request gives no gain and no console error
Test: npx playwright test e2e/debug/offline-catchup.spec.ts
Suggested: rm-engineer (sonnet), ~1.5 h        Approval needed: no

### T-007 Nightly soak report (DOM nodes + heap)            status: proposed
Findings: F-011            Depends on: T-003 (shares layout.yml job layout)        Risk: low (report-only)
Scope: new e2e/debug/soak.spec.ts tagged @soak (excluded from deploy shards via grep-invert in deploy.yml args), a layout.yml step
Acceptance criteria: simulated 6 h run prints DOM node count and heap at start/end; flags > 1.5x growth as failure only in nightly
Test: npx playwright test e2e/debug/soak.spec.ts --project=chromium-qa-desktop
Suggested: rm-engineer (sonnet), ~2 h        Approval needed: yes (CI change, new tag)

### T-008 Keyboard journey and first-action timing spec     status: proposed
Findings: F-020            Depends on: —            Risk: low (test only)
Scope: new e2e/debug/keyboard-journey.spec.ts; optional timing log in e2e/onboarding.spec.ts
Acceptance criteria: Tab/Enter/Esc path from title to first purchase and Settings open/close with visible focus on each stop, PL and EN; time and click count to first printer printed
Test: npx playwright test e2e/debug/keyboard-journey.spec.ts
Suggested: rm-engineer (sonnet), ~2 h        Approval needed: no

### T-009 Hostile workshop-name render test                 status: proposed
Findings: F-015            Depends on: —            Risk: none
Scope: new tests/innerHtmlSinks.test.tsx
Acceptance criteria: rendering with name `<img src=x onerror=1>` produces no extra elements
Test: npm test -- tests/innerHtmlSinks.test.tsx
Suggested: rm-scout/rm-engineer (sonnet), ~30 min        Approval needed: no

### T-010 Auto-run visual check for style PRs               status: proposed
Findings: F-012            Depends on: coordinate with #280 / PR #355        Risk: low
Scope: .github/workflows/visual.yml (trigger condition on paths src/styles/**)
Acceptance criteria: a PR touching src/styles runs visual.yml without the `visual` label
Test: open a throwaway draft PR touching a style file (maintainer) and check Actions
Suggested: rm-engineer (sonnet), ~30 min        Approval needed: yes (CI change)

### T-011 Typecheck on the staging workflow                 status: proposed
Findings: F-019            Depends on: —            Risk: low
Scope: .github/workflows/staging.yml (add `npm run typecheck` before the build)
Acceptance criteria: staging deploy fails on a TS error
Test: workflow_dispatch on a branch with a deliberate type error (maintainer)
Suggested: rm-engineer (sonnet), ~15 min        Approval needed: yes (CI change)

### T-012 Record production headers and PWA update-save test   status: proposed
Findings: F-014, F-017            Depends on: —            Risk: none
Scope: reports/headers.txt (curl -sI, read-only), extend e2e/pwa.spec.ts with the update-in-other-tab case
Acceptance criteria: headers recorded; test asserts tab A save is newer than last tick before reload
Test: npx playwright test e2e/pwa.spec.ts
Suggested: rm-engineer (sonnet), ~1.5 h        Approval needed: no

### T-013 Optional: PR e2e on label                         status: proposed
Findings: F-003            Depends on: D-007 decision        Risk: low (CI cost)
Scope: .github/workflows/deploy.yml e2e job condition (label `e2e`)
Acceptance criteria: labelled PR runs the existing matrix; others unchanged
Test: workflow run on a labelled draft PR
Suggested: rm-engineer (sonnet), ~45 min        Approval needed: yes (CI change)

Suggested order: T-002, T-001, T-005, T-003, T-004, T-006, T-009, T-008, T-007, then the rest.

## UX tasks from the browser audit (/rm ux, 2026-12-12; evidence in ux/UI-UX-AUDIT.md). Priority = player impact, highest first.

### T-014 Accessible names must contain the visible text         status: proposed
Findings: F-021            Depends on: —            Risk: low (no visible change)
Scope: src/ui/components/hud/notifications.tsx (notif-go label), src/ui/components/research/tree.tsx (rqchip label), i18n keys in src/content/i18n/{pl,en}/
Acceptance criteria: axe `label-content-name-mismatch` = 0 on a Notifications panel holding a targeted note and a story note, and on a research tree with a `.met` chip (en, pl); target name stays as accessible description; existing tests green
Test: extend e2e/debug/a11y.spec.ts (push a targeted note with `window.__drk.pushNote` before the scan; `npx playwright test e2e/debug/a11y.spec.ts`), tests/modalFocus.test.tsx unaffected
Suggested: rm-engineer (sonnet), ~1 h        Approval needed: no (names only; confirm if wording changes)

### T-015 Decide and tune early-game pacing and the first hint    status: proposed (needs-decision)
Findings: F-025, F-026            Depends on: a DECISIONS.md entry (economy)            Risk: medium (balance)
Scope: after decision only: src/content/hints.ts, src/content/balance.ts, banner gating; first add the timing log below
Acceptance criteria: (step 1, no behaviour change) onboarding spec prints time and clicks to first piece, goal 1 and first purchase (today 4 to 6 s, 40 to 50 s, not within 80 s); (step 2, if approved) target times stated by the maintainer are met and tests/balance.sim.test.ts baseline updated via npm run balance:update
Test: extend e2e/onboarding.spec.ts; npm test
Suggested: step 1 rm-engineer (sonnet), ~1 h; step 2 maintainer        Approval needed: yes

### T-016 Filament chip marker must not cover the value on phones   status: proposed
Findings: F-022            Depends on: —            Risk: low
Scope: src/styles/NN-*.css for the HUD chips (file that styles `.chip` filament/auto-buy), src/ui/components/hud/ chip component
Acceptance criteria: at 360x800 and 390x844 with auto-buy unlocked the marker does not intersect the value text (probe overlaps empty); desktop unchanged within 2 px
Test: extend e2e/debug/hud-fit.spec.ts (factory stage, bbox intersection)
Suggested: rm-engineer (sonnet), ~1 h        Approval needed: yes (visible UI)

### T-017 Phone first viewport: fewer stacked banners             status: proposed (recommendation)
Findings: F-024, F-026            Depends on: maintainer opinion            Risk: low to medium
Scope: src/ui/components/App.tsx composition, Orders/banner cards, styles
Acceptance criteria: fresh save before goal 1 shows hint and goal only; at 360x800 the production card top is above 60% of the viewport in factory stage; no overflow
Test: extend e2e/debug/phone-chrome.spec.ts and e2e/onboarding.spec.ts
Suggested: rm-engineer (sonnet), ~2 h        Approval needed: yes (visible UI)

### T-018 Notifications panel: Clear all overlap                 status: proposed
Findings: F-023            Depends on: —            Risk: low
Scope: src/ui/components/hud/notifications.tsx, its CSS
Acceptance criteria: at 360 and 390 with a breakdown alert open, `.notif-clear` bbox does not intersect the alert card or section header
Test: extend e2e/debug/notification-links.spec.ts
Suggested: rm-engineer (sonnet), ~45 min        Approval needed: yes (visible UI)

### T-019 Truncated numbers on phone model tiles and chips         status: proposed
Findings: F-027, F-029            Depends on: —            Risk: low
Scope: model tile `.mt-head small` styles, space HUD "Reputation p…" label, chip min-widths
Acceptance criteria: no ellipsis on the stock count at 360 with 4-digit stock; `.chips` width drift <= 2 px over 60 s idle at 1366 factory
Test: extend e2e/debug/mobile-text.spec.ts and e2e/layout.spec.ts (width of `.chips`)
Suggested: rm-engineer (sonnet), ~1.5 h        Approval needed: yes (visible UI)

### T-020 Research chip target size                               status: proposed
Findings: F-028            Depends on: —            Risk: low
Scope: styles for `.rqchip` (src/styles research area)
Acceptance criteria: `.rqchip` min height 24 px, probe smallTargets empty in the research tab at 360 and 1920
Test: extend e2e/debug/research-filter.spec.ts or hud-taps.spec.ts
Suggested: rm-engineer (sonnet), ~30 min        Approval needed: yes (visible UI)

### T-021 Widen the stability and a11y nets using the UX harness findings   status: proposed
Findings: F-010, F-020, F-030            Depends on: —            Risk: low (CI cost)
Scope: e2e/layout.spec.ts and playwright.config.ts (360x800 and 768x1024 projects), e2e/debug/buy-stability.spec.ts (Research tab first-input pair, 20 repetitions), a keyboard journey in e2e/debug/a11y.spec.ts
Acceptance criteria: layout nightly reports per viewport; probe diff for the research buy buttons is empty over 20 repetitions or F-030 is closed as artifact; mid-game Tab journey asserts focus visibility and Esc
Test: npx playwright test e2e/layout.spec.ts e2e/debug/a11y.spec.ts
Suggested: rm-engineer (sonnet), ~3 h        Approval needed: yes (CI change)

UX order by player impact: T-015 (decision), T-016, T-014, T-017, T-018, T-019, T-020, T-021.

## Task groups kept in their own plan files (status: proposed unless noted there)

- **T-030 … T-037 Overnight gameplay QA engine**: phases, acceptance criteria and approval flags in
  `QA-ENGINE-PLAN.md`. Folds in T-003 (viewports, WebKit), T-004 (two-tab), T-006 (offline), T-007 (soak).
  Order: T-003 and T-004 first (approved, small), then T-030, T-031 (no CI change), then the rest with approval.
- **T-040 … T-049 Design consistency cleanup**: the 10 tasks at the end of `ux/DESIGN-CONSISTENCY.md`, each measured
  by re-running `node .release-manager/tools/css-census.mjs`. Any visible change needs approval.
