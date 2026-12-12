# Release audit

Commit: 97009d2 (main, working tree has the pre-existing .gitignore edit, untracked .claude/ and one screenshot)
Date: 2026-12-12   Mode: audit (read-only, profile balanced, no browser, no subagents)

Statuses: verified-defect · verified-visual · a11y-violation · usability · recommendation · needs-decision · unverified

## Summary
Health is green: `npm test` 112 files / 1361 tests passed, `npm run typecheck` exit 0, `npm run balance:check` exit 0
(all phase and goal deltas 0.0%), `npm audit --omit=dev` found 0 vulnerabilities. No release blocker was found by
reading or by the deterministic checks. The main risks are untested failure paths (silent save-write failure, two tabs
in a real browser), a thin pre-merge and nightly net (PRs do not run e2e; nightly runs layout only), no Safari/Firefox
or portal-build coverage in CI, and client-trusted state that will matter once leaderboards or rewarded bonuses ship.
Every UI or browser finding is `unverified` (no browser in this phase).

| Severity | verified | unverified | other (needs-decision / recommendation) |
|---|---|---|---|
| critical | 0 | 0 | 0 |
| high | 0 | 2 (F-001, F-002) | 0 |
| medium | 1 (F-009) | 5 (F-003, F-005, F-006, F-008, F-011) | 5 (F-004, F-007, F-010, F-012, F-013) |
| low | 0 | 4 (F-014, F-015, F-017, F-020) | 3 (F-016, F-018, F-019) |

## Findings

### F-001 [high] Failed save writes (storage full, blocked storage) are silent
Status: unverified   Area: data integrity   Files: src/platform/Platform.ts:37, src/platform/local.ts:12, src/ui/store.ts:173-190   Commit: 97009d2
Evidence: `storageSet` wraps `localStorage.setItem` in `try { } catch { /* private mode or storage full */ }`
(Platform.ts:37). `save()` (store.ts:173) then re-reads the slots and only sets `game.s.ts` if the write is visible
(store.ts:189-190); nothing tells the player. `grep -rn "quota\|QuotaExceeded\|saveFailed" src tests` finds no handling
or test (only tests/crazygames.test.ts:50 covers a throwing Data Module).
User impact: In Safari private mode, a full origin quota or a blocked-storage browser the player plays for hours and
loses everything on reload, with no warning. Export codes exist (src/core/save.ts:92) but the player is never prompted.
Recommendation: Make `storageSet` return success, surface a persistent, dismissible "progress is not being saved,
export your save" notice after N consecutive failures; keep the silent fallback for analytics prefs.
Acceptance criteria: With `localStorage.setItem` stubbed to throw, a Vitest test sees the notice after the second
failed autosave and sees it cleared after a later success; no notice on a healthy run; PL and EN strings exist.

### F-002 [high] Mobile Safari/WebKit and Firefox are never exercised in CI
Status: unverified   Area: test coverage, portals   Files: playwright.config.ts:35-40, .github/workflows/deploy.yml (e2e job installs chromium only)   Commit: 97009d2
Evidence: playwright.config.ts:35 comment "WebKit is not installed in CI ... opt in with WEBKIT=1"; every CI project is
Chromium; workflow steps install only `chromium`. Issue #109 "Verify mobile touch fixes on a real iPhone" is open
(backlog, owner:maciej). The game targets phones and CrazyGames/Poki embeds (iOS Safari is a large share).
User impact: iOS-only layout, touch, audio-unlock, storage or viewport-unit regressions reach production unseen.
Recommendation: Run the existing `iphone-se-walkthrough` WebKit project (`WEBKIT=1`) as a non-blocking nightly job
(extend layout.yml with a second job, `npx playwright install --with-deps webkit`), report-only first.
Acceptance criteria: A nightly job runs `webkit-qa-iphone-se` plus `e2e/layout.spec.ts` on WebKit and its result is
visible in Actions; a failure opens/comments the existing `layout-nightly` issue. Tracked in part in #109.

### F-003 [medium] Pull requests do not run e2e; regressions are found after merge
Status: unverified   Area: release mechanics   Files: .github/workflows/deploy.yml (e2e job `if:`), playwright.config.ts   Commit: 97009d2
Evidence: the `e2e` job runs only `(ref == main && push) || workflow_dispatch`; PR runs get `npm test`, `npm run build`
and the bundle budget only. `gh run list` shows a manual `workflow_dispatch` on a PR branch (codex/359), i.e. people
work around it by hand. Deploy waits for e2e, so production is protected, but `main` can be red after merge.
User impact: A merged PR that breaks e2e blocks every later deploy until someone fixes main.
Recommendation: needs-decision (cost/time). Cheapest: run the e2e matrix on PRs labelled `e2e` or on `ready_for_review`,
same pattern as visual.yml's label gate; reuse the existing matrix and `PW_PREBUILT` artifacts.
Acceptance criteria: A PR with the `e2e` label runs the existing 7-job matrix; unlabeled PRs behave as before.

### F-004 [medium] Client-trusted state: imported or edited saves are accepted if each field is finite and consistent
Status: needs-decision   Area: security / cheat-proofing   Files: src/core/saveValidation.ts:80-118, src/core/save.ts:95-106, infra/transfer-worker/src/handler.ts:31-37   Commit: 97009d2
Evidence: `validSave` bounds numbers to `Math.abs(v) <= MAX_SAFE_INTEGER` and checks many cross-field invariants
(patents, prerequisites, spool, racks), but there is no plausibility check of progress against time played; the transfer
worker only checks `total` is a number and `done` an array (handler.ts:31-37) and states it does not interpret saves.
There is currently no server-side value (no leaderboard; CrazyGames leaderboard is #108 backlog), so impact today is a
player cheating their own game. AGENTS.md lists "cheat-proofing" (rewarded double offline, CrazyGames account saves) as pending.
User impact: None for honest players now; becomes an integrity problem the day a leaderboard, achievements sync or
purchases depend on the save.
Recommendation: Record the decision (D-001) before #108. If leaderboards ship, validate server-side against a
simulation-derived upper bound; until then keep as is.
Acceptance criteria: Decision recorded in DECISIONS.md; if "yes", a task defines the bound and a Vitest case that rejects an impossible save.

### F-005 [medium] Multi-tab conflict handling is covered only in jsdom, not in a real browser
Status: unverified   Area: data integrity   Files: src/ui/store.ts:60-110,170-178, tests/saveConflict.test.tsx, e2e/ (no spec)   Commit: 97009d2
Evidence: `checkStoredSaves()` blocks writes and raises `saveConflict` when another tab changed the slot; a jsdom test
exists. `grep -rln "saveConflict\|two tabs" e2e` returns nothing, so the real `storage` timing, `visibilitychange` resume
(store.ts:683) and the conflict dialog layout at phone size are not exercised end to end.
User impact: A player with the game open in two tabs or the installed PWA plus a tab may be shown the dialog wrongly,
or overwrite progress if the race differs in a real browser.
Recommendation: Add one Playwright spec to e2e/debug using two pages in one browser context: advance tab A, save, load
tab B, assert the dialog and that choosing "keep" does not lose the higher-progress save.
Acceptance criteria: Spec passes in chromium-qa-desktop and chromium-qa-mobile; asserts the stored save after choosing each option.

### F-006 [medium] Offline catch-up depends on a same-host server time sample
Status: unverified   Area: data integrity / economy   Files: src/ui/workshopClock.ts:25-40, src/ui/store.ts:570-600,622-640, src/content/balance.ts:141,178, src/core/game.ts:186-193   Commit: 97009d2
Evidence: Offline gain = min(elapsed, 8 h or 24 h in realistic mode) x mod('offline'). Elapsed time comes from
`serverTime()` (own origin, https or localhost only); the device wall-clock only triggers a re-sample (store.ts:622-628
comment). On a file://, blocked-HEAD or offline PWA there is no sample, so no offline gain. Unit tests cover the clock
(tests/workshopClock.test.ts, offlineBonus.test.ts, workshopSessionClock.test.ts). No e2e covers a real reload with a
skewed clock.
User impact: Players on corporate proxies or offline PWA may get zero offline progress with no explanation; a cheater
cannot gain time by changing the clock (good).
Recommendation: Verify with a Playwright spec using `page.clock` and a mocked time response; consider showing a
"could not check the time, offline progress skipped" line in the away summary.
Acceptance criteria: Spec: reload after 2 h simulated server time yields the away summary; with the time request
failing, no gain and no crash.

### F-007 [medium] No linter in the toolchain
Status: recommendation   Area: code quality   Files: package.json scripts (no `lint`)   Commit: 97009d2
Evidence: scripts list has build/test/typecheck/e2e but no lint; devDependencies contain no ESLint.
User impact: Dead code, unhandled promise patterns (e.g. `void synchronizeClock()` fire-and-forget) and a11y lint
rules are not enforced; mostly mitigated by strict tsc and 112 test files.
Recommendation: Do not add a dependency now; record as D-005 (needs approval). Low urgency.
Acceptance criteria: Decision recorded.

### F-008 [medium] Portal builds (CrazyGames, Poki) are never built or smoke-tested in CI
Status: unverified   Area: release mechanics   Files: package.json (build:crazygames, build:poki), .github/workflows/ (no reference)   Commit: 97009d2
Evidence: `grep -rn "crazygames\|poki" .github/workflows` returns nothing. tests/crazygames.test.ts and
tests/portalSessions.test.ts are unit tests; the portal bundle can break (`tsc` passes on default mode only) without CI noticing.
User impact: A portal submission could ship a build that was never compiled in CI (#105 submission pending).
Recommendation: Add `npm run build:crazygames && npm run build:poki` as a step in the existing build job (build only,
no deploy).
Acceptance criteria: PR CI fails if either portal build fails; build time added is reported. Approval needed: CI change.

### F-009 [medium] Two open PRs implement the same issue (#359)
Status: verified-defect (process)   Area: parallel-agent coordination   Files: PR #552 (claude/359-workshop-accordion-setting, 17 files), PR #553 (codex/359-accordion-setting, 22 files)   Commit: 97009d2
Evidence: `gh pr list --state open` lists #552 and #553 with near-identical titles; both closed-by #359; head branches
differ; #553 was created 2026-12-12T02:11Z, #552 2026-12-11T21:59Z. AGENTS.md: assign yourself before starting.
User impact: Duplicate review effort and certain merge conflicts in src/styles and workshop components.
Recommendation: Maintainer picks one and closes the other (D-002). Not tracked elsewhere.
Acceptance criteria: One of #552/#553 closed or merged; #359 closed by the survivor.

### F-010 [medium] Layout stability net: nightly covers only 390 px phone and desktop idle play
Status: recommendation   Area: layout stability   Files: e2e/layout.spec.ts:1-40, playwright.config.ts:30-34, .github/workflows/layout.yml   Commit: 97009d2
Evidence: layout.spec measures CLS (<= 0.02) and vertical shift (<= 2 px) over 20 s idle per stage on the
chromium-qa-desktop and chromium-qa-mobile (390x844) projects. Interaction stability (buy, banner, toast) lives in
e2e/debug/buy-stability, banner-stability, toast-layout and runs only on merge, 360x800 and 768x1024 appear in
tablet-layout/phone-chrome/hud-fit specs. Layout nightly has run green for 6 consecutive nights (`gh run list --workflow layout.yml`) and has never opened a `layout-nightly` issue.
User impact: Shifts that appear only at 360 px width, during research purchases or after long play are not nightly-checked.
Recommendation: Extend layout.yml with a 360x800 and a 768x1024 project reusing the same spec; do not add a new runner.
Acceptance criteria: `npx playwright test e2e/layout.spec.ts --project=<new>` passes locally and nightly reports per viewport.

### F-011 [medium] No long-session (soak) or memory-growth check
Status: unverified   Area: performance / stability   Files: scripts/balance.ts, tests/bot.ts, e2e/debug/mobile-performance.spec.ts   Commit: 97009d2
Evidence: `grep -rln "heapUsed\|usedJSHeapSize" e2e tests scripts` finds no heap measurement. The bot plays the whole
game in simulation (balance.ts) and mobile-performance.spec has timing budgets, but nothing runs the real UI for an hour.
Log arrays (`s.log`, notifications) and SVG scene rebuilds (src/ui/scene/printer.ts, room.ts via innerHTML) could grow.
User impact: Possible slowdown or memory growth in a multi-hour idle session on phones.
Recommendation: Nightly soak using the QA build `__drk` hook to fast-forward, sampling DOM node count and heap
(chromium `performance.memory`) every N ticks; report-only.
Acceptance criteria: Report with node count and heap at start/end of a simulated 6 h run; flag > 1.5x growth.

### F-012 [medium] Visual regression is opt-in and baselines exist only for Linux/Docker
Status: recommendation   Area: visual regression   Files: .github/workflows/visual.yml:3-30, e2e/visual, e2e/__screenshots__/linux   Commit: 97009d2
Evidence: visual.yml job `if: workflow_dispatch || label visual`; recent PR runs show "Visual regression ... skipped".
Open PR #355 "Finish the visual polish audit" and #280 are in flight.
User impact: CSS-heavy PRs (most open work) merge without a screenshot diff unless someone remembers the label.
Recommendation: Add a path filter that auto-applies the check for PRs touching src/styles/** (reuse visual.yml).
Tracked in #280 / PR #355; do not duplicate. Acceptance criteria: PR touching src/styles runs visual.yml without the label.

### F-013 [medium] Bug-report worker token expiry
Status: needs-decision   Area: operations   Files: infra/report-worker/src/handler.ts:11, issue #104   Commit: 97009d2
Evidence: Env `GITHUB_TOKEN` fine-grained token must be renewed before expiry (tracked in #104, owner:maciej).
User impact: When it expires, player bug reports silently fail unless the client falls back (falls back to an Umami event per deploy.yml comment).
Recommendation: Tracked in #104. Add an expiry date to the issue and a calendar reminder; no code change.
Acceptance criteria: Expiry date recorded in #104 or DECISIONS.md.

### F-014 [low] Content-Security-Policy is meta-tag only
Status: unverified   Area: security   Files: scripts/csp.ts:23-35, tests/csp.test.ts   Commit: 97009d2
Evidence: Policy has `script-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'none'`, but
`style-src 'unsafe-inline'`, and no `frame-ancestors`/headers (GitHub Pages cannot set headers; csp.test.ts asserts
those directives are left out because a meta tag ignores them). The production HTTP headers were not fetched.
User impact: Clickjacking of the live page is possible from any site; script injection is mitigated.
Recommendation: Accept; verify real headers once with `curl -sI https://printempire.eu/` (read-only). Cloudflare
in front would allow headers, record as D-004.
Acceptance criteria: Header output recorded in reports/.

### F-015 [low] innerHTML sinks should be confirmed to take only internal data
Status: unverified   Area: security (XSS)   Files: src/ui/components/research/tree.tsx:102, src/ui/scene/printer.ts:59,74,83, src/ui/scene/room.ts:95,129   Commit: 97009d2
Evidence: Sinks build SVG from node ids, constants and geometry; `grep workshopName src/ui/scene/room.ts` found no use,
and CSP blocks inline script anyway. Player-controlled strings: workshopName (validated by src/core/workshopName.ts), save import.
User impact: None known.
Recommendation: Add a unit test that renders room/tree with a hostile workshop name and asserts no extra elements.
Acceptance criteria: Test passes; `grep innerHTML` count unchanged or each new sink documented.

### F-016 [low] `?debug` menu is reachable on the live site
Status: needs-decision   Area: product / cheat-proofing   Files: src/ui/debugMenu.ts:7-9, src/ui/store.ts:169   Commit: 97009d2
Evidence: `debugEnabled = (__PAGES_PWA__ || DEV || qa) && ?debug` so the production Pages build offers it; saves are frozen
on live (store.ts:169, comment at 160-165) so progress is not persisted.
User impact: Players can explore later stages without persisting; no data risk. May spoil progression for curious players.
Recommendation: Decision D-003: keep for support or restrict to staging.
Acceptance criteria: Decision recorded.

### F-017 [low] Service worker update can reload the page during play
Status: unverified   Area: UX / data integrity   Files: src/platform/pagesWorker.ts:23-29, src/ui/store.ts:646   Commit: 97009d2
Evidence: On `controllerchange` the tab reloads when an update was accepted in another tab. Autosave runs every 5 s
and on pagehide, so at most ~5 s of progress is at risk.
Recommendation: Verify with e2e/pwa.spec.ts extended: accept update in tab B, tab A saves before reload.
Acceptance criteria: Stored save in tab A is newer than the last tick before the reload.

### F-018 [low] Untracked stray screenshot in repo root
Status: recommendation   Area: repo hygiene   Files: "Zrzut ekranu 2026-11-29 141944.png"   Commit: 97009d2
Evidence: `git status` shows it untracked (pre-existing; not touched).
Recommendation: Maintainer deletes or moves it to promo/ or ignores it (D-006).

### F-019 [low] Staging deploy publishes without tests
Status: recommendation   Area: release mechanics   Files: .github/workflows/staging.yml:20-40   Commit: 97009d2
Evidence: staging.yml runs `npm ci` and `vite build` only (no `tsc`, no `npm test`). Intentional for proofs of concept (AGENTS.md "Staging").
Recommendation: Add `npm run typecheck` (fast) so a staging deploy that cannot compile fails visibly. Approval needed: CI change.
Acceptance criteria: Staging workflow fails on a TypeScript error.

### F-020 [low] UI/UX and accessibility: automated coverage exists, but no keyboard-journey or first-action timing spec
Status: unverified   Area: UX, a11y   Files: e2e/debug/a11y.spec.ts (16 axe scans), tests/modalFocus.test.tsx, e2e/onboarding.spec.ts, e2e/debug/tutorial.spec.ts   Commit: 97009d2
Evidence: axe (WCAG 2.2 A/AA) runs on title, settings (dark/light/high-contrast), menu sheet, stats, save dialog, end screen,
away summary, research, notifications, space HUD, toast. No Playwright Tab-order spec; no time-to-first-action number.
User impact: Keyboard-only or screen-reader users could hit untested paths; onboarding friction is not measured.
Recommendation: Add one keyboard-journey spec (title -> play -> buy first printer -> open settings -> Esc) with focus
assertions, and log the time/click count to first printer purchase in onboarding.spec.
Acceptance criteria: Spec passes in both languages; numbers printed in the report.

## Checked, no issue found (from code and commands, not a browser)
- Save pipeline: SAVE_VERSION 8, migrations for v3,5,6,7 (src/core/save.ts:12-44), `knownFields` filter prevents unknown or `__proto__` keys, `validSave` runs before simulation; fixtures for every version asserted in tests/saveCompatibility.test.ts.
- Secrets: `git grep` for key/secret/token assignments found only `.env.example` placeholders (infra/umami/.env.example), a type name (infra/report-worker/src/handler.ts:11) and i18n words. Deploy secret only in one step env (staging.yml).
- Dependencies: `npm audit --omit=dev` found 0 vulnerabilities; runtime deps are only preact, @preact/signals and two fontsource packages.
- Transfer and report workers: body size caps (256 KB / 4 KB), origin allowlist plus per-IP rate limits (infra/transfer-worker/wrangler.toml:7-27), rate limit is documented as the real guard.
- Bundle budget enforced by scripts/check-pages-bundle.mjs (468 KiB raw, 166 KiB gzip) in deploy.yml.
- Reduced-motion and 24 px target rules are encoded (src/styles/*.css, e2e/helpers MIN_TAP).

## Evidence gaps
- No browser used: no screen, viewport, focus, contrast, layout or console claim was verified this session. Verification steps are listed per finding (F-002, 005, 006, 010, 011, 017, 020).
- Playwright suites, visual suite, `npm run build` and the QA build were not run (user constraint); their last results were not read from CI logs beyond conclusion lines.
- Production HTTP response headers and the live service worker were not fetched (F-014).
- The only CI evidence read: `gh run list` conclusions (layout.yml green 6/6 recent nights). No run logs were opened.
- Real-device iOS/Android behaviour (#109) and CrazyGames/Poki embedded behaviour untested.
- Gameplay usability (core loop clarity, time to first reward, economy readability) not assessed without a browser; the balance bot only measures pacing, not clarity.
- Cloudflare worker deployment state (are the limiters actually bound? is `ALLOWED_ORIGINS` set in production?) cannot be seen from the repo.
