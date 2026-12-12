# UI/UX browser audit (/rm ux, balanced profile)

Commit 97009d2 + branch `claude/rm-release-manager` (no app code changed). Date 2026-12-12. Chromium only, local QA build.
Raw data (git-ignored): `.release-manager/reports/raw/ux/` (screenshots, `*.json`, `run.log`, `run2.log`, `followup/`).

## Method
- Harness: `.release-manager/tools/playwright.ux.config.ts` (own webServer: `npm run build:qa` + `vite preview --mode qa` on
  127.0.0.1:4190, started and stopped by Playwright; reuses `e2e/fixtures.ts` `loadStage` and the `#debug` stage jump),
  specs `ux-capture.spec.ts` (screens) and `ux-followup.spec.ts` (targeted checks), `summarize.mjs` (condenses JSON).
- Per screen state: screenshot, `__rmProbe.invariants()` (layout-probe template), axe-core (WCAG 2.0 to 2.2 A/AA tags, same
  as e2e/debug/a11y.spec.ts), console errors, failed requests. `main` state also gets ~10 s passive ticking and an input.
- Locale en, sound muted, onboarding hints off for stage jumps (on for the fresh runs). Production/staging never touched.

## Scenarios run (all passed as harness runs; a pass means data captured, not "no findings")
| Command | Result |
|---|---|
| `npx playwright test -c .release-manager/tools/playwright.ux.config.ts` (ux-capture) | 28 passed (13.8 min, 1 worker) |
| `npx playwright test -c .release-manager/tools/playwright.ux.config.ts ux-followup` | 12 passed (46.8 s, 4 workers) |

- Stages garage, workshop, factory, research, space x viewports 360x800, 390x844, 768x1024, 1366x768, 1920x1080 = 25 runs.
  Per run: title, main (+10 s passive), Research tab, Achievements tab (desktop/tablet tablist), Funds/Stock/Notifications
  panels, Menu sheet and Settings dialog (phone/tablet; desktop has no Menu button and settings stayed uncaptured).
- Fresh first run (no save) at 360x800, 390x844, 1366x768, up to 80 s with scripted Print presses.
- Follow-up: control reachability at 360/390 (3 stages), 30 s passive drift (space 360/768, research 360, factory 1366),
  keyboard pass at 1366, label hit areas.
- Totals: 0 console errors or page errors in 28 runs; no `NaN/undefined/[object` text; `overflowX` empty in every state.
  Only failed request: `?_clock=<uuid>` `net::ERR_ABORTED`, once per page load (server time sample, relates to F-006, not a UI defect).
- Harness artifacts, not findings: (a) probe `snapshot` keys include element text, so ticking counters read as
  "disappeared/appeared" in `passiveMoved`; I judged movement from layout-shift entries and `followup/passive-*.json`
  (position/size drift) instead. (b) In ux-capture the phone Research/Funds clicks timed out after my own Print click had
  scrolled the page; `followup/intercept-*.json` shows every phone control is enabled, hit-testable (`topIsSelf`) and
  trial-clickable at 360 and 390 in garage, factory, research. Not a defect.

## Findings (most severe first; none critical or high)
| id | finding | status | sev | screen / viewport | evidence | user impact | recommendation | acceptance criteria |
|---|---|---|---|---|---|---|---|---|
| F-021 | Notification entries and research-tree chips have `aria-label` that omits the visible text (axe `label-content-name-mismatch`, serious, WCAG 2.5.3) | a11y-violation | medium | Notifications panel, factory/workshop (10+5 states, all 5 viewports); Research tree chip `.met` (space, 1366/1920) | axe: `.notif-go` x10 (src notifications.tsx:67 label = target name e.g. "Go to Repair", visible text = message), `button[aria-label="Open story message"]` x5, `.met` x2. Existing a11y.spec does not hit these (no targeted note in its scans) | Voice-control users saying the visible words cannot activate the entry; screen readers hear a different name than shown | Start the accessible name with the visible text (keep target as description), same for the `rqchip` | axe on the panel with a targeted note and a `.met` chip: `label-content-name-mismatch` = 0 in en and pl |
| F-022 | Filament chip auto-buy marker (yellow dot) sits on top of the value digits on phone widths ("2.1 kg") | verified-visual | medium | HUD chips, 360x800 (factory, research); on 1366 it sits right of the value | `raw/ux/research-360x800__tab-Research.png`, `factory-360x800__pop-notif.png` | The core resource figure is partly covered on every phone session once auto-buy is unlocked | Reserve space or move the marker outside the number (no redesign) | At 360 and 390, marker bbox does not intersect the value text bbox (probe overlap pair empty) after auto-buy unlock |
| F-023 | Notifications panel: "Clear all" button overlaps the bottom edge of the "Needs attention" card and the "Received" header | verified-visual | low | Notifications panel, 360x800 factory with a breakdown | `raw/ux/factory-360x800__pop-notif.png` | Looks glitchy, tap may hit card edge | Give the header row its own line or margin | Probe overlaps between `.notif-clear-all` and the alert card = 0 at 360/390 with an alert present |
| F-024 | Phone first viewport is mostly banners and HUD (orders, goal, event banner, chips) before the main production card | recommendation | medium | 360x800 garage/research | `garage-360x800__main.png`, `research-360x800__tab-Research.png`: the Production line card starts below the fold in factory/research | Cognitive load and scroll to reach the main decision; subjective, no frequency data | Consider a collapsed default for the orders and banner cards on phones | Product decision; if accepted: production card top < 60% of viewport height at 360x800 |
| F-025 | Early game: first extra purchase is not reachable in the first ~80 s; a manual Print press adds ~0.2 pieces (about 1 s of the auto printer) | needs-decision | medium | Fresh run, all viewports | `fresh-*.json`: first piece 3.5 to 5.6 s, goal 1 (10 pieces) at 40.6 s desktop / 50.3 s phone, funds $85 at 78 s with 0 purchases; hint text says "Hold Print" | The only instruction given has little effect; first spending decision is later than the first minute | Economy/pacing call for the maintainer (see GAMEPLAY-UX.md) | If changed: scripted run buys first printer by a stated target time, `tests/balance.sim.test.ts` baseline updated deliberately |
| F-026 | A seasonal calendar banner ("Christmas rush") appears on the first screen of a brand-new save next to the goal, progress bar, filament chip and a hint toast | recommendation | low | Fresh run 360x800 (date-dependent) | `fresh-360x800__first-screen.png` | 5 stacked items competing before the first reward | Defer event banners until goal 1 is done | Fresh save before goal 1 shows hint + goal only (probe snapshot lists no `.banner`) |
| F-027 | Ellipsis hides decision data: model tile "1 s to print · 3,…" (stock count), "Reputation p…" label | verified-visual | low | 360/390 (factory/space) | clippedText with `intentionalEllipsis:true` in 8 states; `factory-360x800__pop-notif.png`, `space-360x800__main.png` | Stock number is cut off on phones | Shorten the label or wrap | No ellipsized text in `.mt-head small` at 360 with 4-digit stock |
| F-028 | Research tree chips `.rqchip` are 21 px high (below the 24 px minimum, 2.5.8) | usability | low | Research tab, 360 and 1920 | probe smallTargets 244x21 in 13 states | Mis-taps; spacing exception may apply (not measured) | Raise min-height to 24 | probe `smallTargets` for `.rqchip` = 0 |
| F-029 | HUD `.chips` row narrows by 127 px during 30 s of idle play (values change) | verified-visual | low | 1366x768 factory | `followup/passive-factory-1366.json` drift `.chips` dw -127.1; CLS only 0.0013 | Chip positions jump as numbers cross a digit boundary; no item displaced vertically | Fixed min-widths per chip | `.chips` width delta <= 2 px over 60 s idle |
| F-030 | Large shifts (0.05, 99 px, `hadRecentInput`) on the Research tab right after my first interaction at 390x844 | unverified | low | Research stage, 390x844 | `research-390x844.json` shifts; trigger (Print click vs tab) not isolated | Possible jump of a buy button under the finger | Isolate with a dedicated before/after pair | Probe diff for `.racks .buy` empty across 20 repetitions |

Dismissed (checked, not defects): 20x20 checkboxes in Materials (label hit area 451x35+, `followup/hitareas.json`); `#roomSvg`
overlap with the brand inset on desktop (intentional picture-in-picture, screenshot factory-1366x768__main.png); toast/dialog
overlaps in `invariants` (modals and fixed toasts over page content, by design); "offscreen" counts (content below the fold
on scrolling pages); `clippedText` sr-only spans.

Passes worth recording: no horizontal overflow at 360 to 1920 in any state; focus ring is a 3 px outline on every control
reached (title and game, `followup/keyboard.json`); Escape closes the menu sheet in all 14 phone/tablet runs; axe found
nothing on title, main, Research tab, menu, settings at all viewports; idle CLS 0.0005 to 0.002 per 30 s (space/research
360, space 768).

## Verdict on earlier unverified UI findings
- **F-002 (WebKit/Firefox untested):** still unverified. Not exercised: only Chromium run (webkit-2311 is installed locally, so
  `WEBKIT=1 npx playwright test --project=webkit-qa-iphone-se` is a cheap follow-up). The configuration facts stay code-confirmed.
- **F-010 (stability net coverage):** partly verified. At 360x800 and 768x1024 idle CLS is tiny and no vertical drift was
  found, so no defect is evidenced; the coverage gap is real because F-029 (width drift) and F-030 (interaction shift) exist
  outside what layout.spec asserts. Stays a recommendation.
- **F-020 (a11y/keyboard coverage):** partly verified, and sharper: axe finds a rule violation class (F-021) the 16 existing
  scans miss; keyboard focus is visible; first-action timing is now measured (GAMEPLAY-UX.md). The Tab pass in a fresh state only
  reached disabled-free controls (hint, settings), so a mid-game keyboard journey remains unverified.
- F-005, F-006, F-011, F-017: not in scope of this run. Only noted: 30 s idle per run is not a soak (F-011 unchanged).

## Evidence gaps
Firefox/WebKit; real touch devices and the browser `prefers-reduced-motion` path; Polish UI; Sales dialog, achievements list
on phones, away summary, end screen, desktop Settings dialog and the in-game tutorial playthrough (covered by existing specs
only); sessions longer than 80 s (fresh) or 30 s (stages); contrast beyond axe; screenshot diffs (no baseline comparison here);
the frequency or impact of anything in the recommendations.
