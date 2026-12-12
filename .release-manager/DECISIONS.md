# Decisions

## Open (need a human)
- D-001 (2026-12-12) Cheat-proofing scope. Question: should saves be plausibility-checked (progress vs time) before the CrazyGames leaderboard (#108), rewarded double offline earnings or account saves ship? Options: (a) client-only, accept cheating; (b) server-side validation for leaderboard entries only; (c) plausibility bound in validSave. Recommendation: (b) when #108 starts; nothing now. Blocks: none today (F-004).
- D-002 (2026-12-12) Duplicate PRs #552 and #553 both implement #359. Which one survives? Recommendation: keep the older (#552, claude) unless #553 is clearly more complete; close the other with a note. Blocks: T-002.
- D-003 (2026-12-12) Keep `?debug` menu on the live site (support use) or restrict to staging/QA? Recommendation: keep while saves stay frozen; revisit before leaderboards (F-016).
- D-004 (2026-12-12) Put a proxy (e.g. Cloudflare) in front of printempire.eu to send real security headers (frame-ancestors, CSP header)? Recommendation: low priority; meta CSP is adequate for a single-player game (F-014).
- D-005 (2026-12-12) Add a linter (new devDependency, e.g. ESLint)? Recommendation: no for now; strict tsc and 112 test files cover most (F-007).
- D-006 (2026-12-12) Delete or relocate the untracked "Zrzut ekranu 2026-11-29 141944.png" in the repo root? Not touched by this audit (F-018).
- D-007 (2026-12-12) Run the e2e matrix on PRs (label-gated or always)? Cost: roughly 7 extra runner jobs per PR push. Recommendation: label-gated `e2e` (F-003). Blocks: T-013.

## Taken
- D-010 (2026-12-12) Maintainer approved T-001, T-002 (investigation only), T-003, T-004; deferred T-005. Next milestone: browser-based UX audit (`/rm ux`), then the overnight gameplay-testing plan. Primary objective: player experience, visual consistency, UI stability, gameplay usability, autonomous overnight testing.
- D-008 resolved: `reports/raw/` has its own `.gitignore` (`*`), so logs are never committed.
- D-009 resolved: yes for WebKit + extra viewports in the nightly `layout.yml` (T-003); soak stays proposed (T-007).
(none)
