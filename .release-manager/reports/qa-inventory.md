# QA inventory (as of 2026-12-12, branch claude/rm-release-manager)

Counts are `grep -c "test("` per file, so parametrised loops count once. Static total: ~153 `test(` calls in e2e (17 top-level + ~136 debug) plus 10 in e2e/visual; 112 vitest files in tests/.

## 1. Playwright specs (e2e/)

### Top level
| File | test( | Tags | Covers |
|---|---|---|---|
| e2e/debug-menu.spec.ts | 2 | - | ALPHA badge opens debug menu only with ?debug; staging keeps badge and debug menu |
| e2e/layout.spec.ts | 5 | @layout (all, nightly) | Board fills with tools; live-play stability per stage; station breakdown recovery; special order stability; 360 px at 130% text |
| e2e/onboarding.spec.ts | 1 | - | First onboarding hint shows and dismisses across reloads |
| e2e/playthrough.spec.ts | 1 (describe per locale) | @journey | Bot plays to the ending and starts a new production line |
| e2e/production.spec.ts | 2 | - | Debug hook excluded from release build; Pages CSP has no violations through boot, language switch, play, SW |
| e2e/pwa.spec.ts | 4 | - (setOffline x3, newPage x1) | Installable manifest and game starts offline; offline update activation; reload button for waiting update; maskable icons and precache |
| e2e/smoke.spec.ts | 1 | - | Fresh workshop starts; print and tab switching work |
| e2e/workshop-finance.spec.ts | 1 | - | Chart point selection and period filter in workshop results |

### e2e/debug/ (QA build, 4174)
| File | test( | Tags | Covers |
|---|---|---|---|
| a11y.spec.ts | 16 (6 axe) | - | axe scans of title, saves, themes, high contrast, end/away/stats, research; toast label names |
| achievements-away-summary.spec.ts | 2 | - | Real offline sales and achievement details; timeline fits iPhone SE (fixed clock) |
| alpha-badge.spec.ts | 1 | - | ALPHA badge overlaps no HUD tab or sidebar control at several sizes |
| banner-stability.spec.ts | 5 | - | 0 px shift for onboarding hint, goal unlock toast, loan eligibility, tutorial spotlight |
| buy-stability.spec.ts | 2 | - | Card height and buy width stable at affordability change and feedstock run-out |
| computer-buttons.spec.ts | 2 | - | Computer buttons 44 px+, stable on spend, phone compact layout and focus order |
| daily-order.spec.ts | 1 | - | Next daily order availability explained |
| desktop-4k.spec.ts | 5 | - | 4K frame and UI scale 175%, 1440p and 1080p fits, tutorial spotlight, phone with desktop pref |
| desktop-walkthrough.spec.ts | 1 | opt-in (DESKTOP_WALK=1) | Every screen at desktop sizes, light and dark |
| edge-layout.spec.ts | 5 | - | Badges at 834 px large text, landscape toast stack, 320 px price fit, sheet close at 640x280 |
| filament-notification.spec.ts | 1 | - | Filament toast and inbox entry open buy controls |
| hud-actions.spec.ts | 7 | - | HUD fits two rows; taps open filament/stock/Sales/Research/Settings panels |
| hud-fit.spec.ts | 2 | - | HUD values and labels fit per stage; second row stays in view |
| hud-tabs.spec.ts | 3 | - | Attached tab strip, new-content dot, space dock buttons |
| hud-taps.spec.ts | 8 | - | Tile taps open and close panels; scrim close; WebKit tap sequence; bell and toast taps; hover |
| iphone-se-walkthrough.spec.ts | 1 (2 variants) | @journey | Every screen at iPhone SE 375x667, dark and light (WebKit or Chromium SE project) |
| layout.spec.ts (debug) | 4 | - | Workshop and Research frame stable; material switch; sales advice; journal in card |
| material-purchases.spec.ts | 4 | - | Material row buy and reserve; bulk packs; Ctrl/Shift click; dark-mode buttons; HUD filament select |
| menu-sheet.spec.ts | 4 | - | Menu opens Settings and Achievements in two taps; close via x/Escape/outside with focus; new-achievement dot |
| mobile-performance.spec.ts | 1 (2 variants) | @perf | Phase timing budgets under 4x CPU throttle (mobile Chromium, seededRng) |
| mobile-sheets-title.spec.ts | 4 | - | Mobile HUD sheets never overlap; title fits above fold per device; landscape tablet title |
| mobile-text.spec.ts | 3 | - | Materials, research, space HUD fit at 375 px; compute readable 360-393 px; order summary column |
| model-filter-sales.spec.ts | 4 | - | Type filter row fixed; model tile opens Sales; Sales reachable from Workshop; phone dock Sales |
| new-content.spec.ts | 1 | - | New content marked until its view is opened |
| node-imports.spec.ts | 1 | - | Game state created and serialised in Node (no browser) |
| notification-links.spec.ts | 4 (3 axe) | - | Toast link fits above dock; toast and inbox link WCAG AA contrast in both themes |
| order-card.spec.ts | 5 | - | Orders card first and one height in every state; accept and complete order; toast scroll |
| phone-chrome.spec.ts | 4 | - | Space dock one row; ALPHA badge in Orders header; .app scroll with locked root; PageDown (#343) |
| price-editor.spec.ts | 2 | - | Price per piece set and adjusted; scientific notation until exact cents edited |
| printer-scene.spec.ts | 1 | - | Purchased printer types shown; working pools move independently |
| report-dialog.spec.ts | 1 | - | Report dialog word wrap vs save dialog break-all |
| research-filter.spec.ts | 3 | - | Phone starts on buyable research; All/Unlocked filter; search; empty state |
| sales-swatches.spec.ts | 1 | - | Colour swatch dot, name, check and trend badge apart (both langs) |
| sales-trends.spec.ts | 1 | - | Price advice; demand vs same model a minute earlier |
| session-lifecycle.spec.ts | 3 | soak-like | Bounded DOM and listeners over 10 simulated minutes idle (page.clock.fastForward); pause while hidden |
| short-landscape.spec.ts | 5 | - | Sidebar, goal unlock, Sales fit on short landscape; CLS below 0.02 during live play |
| stages.spec.ts | 3 | - | Each stage save renders; debug actions step time; debug fragment required in QA build |
| station-repair.spec.ts | 2 | - | Repair from station with stable layout; breakdown toast opens repair card |
| tablet-layout.spec.ts | 4 | - | HUD tabs never truncate 821-1920 px; Research on 1024x768 and 834x1194; portrait tablet Workshop |
| title-tablet.spec.ts | 2 | - | Title fits without scroll; returning and portrait keep single column |
| toast-layout.spec.ts | 2 | - | Toast text vs pill width ratio on all target toasts |
| toast-position.spec.ts | 3 | - | Toasts stay at top while scrolled; no move during smooth scroll; achievement toast above dock |
| tutorial.spec.ts | 3 | - | Tutorial plays to end; Escape skips; spotlight hides when target scrolls out |
| ui-scale.spec.ts | 4 | - | Scale slider persists and resets; no overflow at scales; tutorial spotlight aligned; toast vs HUD |
| workshop-finance-scroll.spec.ts | 2 | - | Live finance chart rolls with motion on/off; continues line when period starts empty |

### e2e/visual/ (playwright.visual.config.ts, not in CI e2e)
| File | test( | Covers |
|---|---|---|
| away.visual.ts | 1 | Away summary screenshot |
| dialogs.visual.ts | 8 | Dialog screenshots (fixed clock) |
| stages.visual.ts | 1 | Stage screenshots (fixed clock) |

Not present: no multi-tab or multi-context sync tests (only pwa.spec newPage); no true offline-play soak (session-lifecycle is simulated idle, not offline); no seeded-random end-to-end test beyond mobile-performance and bot.

## 2. Playwright configs

playwright.config.ts (testDir ./e2e, outputDir ./e2e/out, fullyParallel, workers 4 in CI else default, retries 1 in CI else 0, locale en-US; trace retain-on-failure):
| Project | Specs | Device / viewport | Browser |
|---|---|---|---|
| chromium-desktop | all specs not in qaSpecs: smoke, pwa, production, onboarding, debug-menu, workshop-finance (port 4173) | Desktop Chrome | Chromium |
| chromium-mobile | same as chromium-desktop | 390x844, isMobile, touch | Chromium |
| chromium-qa-desktop | debug/*, layout.spec, playthrough; skips walkthroughs | Desktop Chrome, baseURL 4174 | Chromium |
| chromium-qa-mobile | debug/* only | 390x844 mobile, 4174 | Chromium |
| chromium-qa-iphone-se | iphone-se-walkthrough | 375x667 @2x, mobile, 4174 | Chromium |
| webkit-qa-iphone-se | iphone-se-walkthrough | iPhone SE (3rd gen) | WebKit; only if env WEBKIT set |
| chromium-qa-desktop-walk | desktop-walkthrough | Desktop Chrome, 4174 | only if env DESKTOP_WALK set |

webServer (two entries): 4173 = `npm run build && npm run preview` (prod); 4174 = `npm run build:qa && npm run preview -- --mode qa --outDir dist-qa`. `PW_PREBUILT=1` skips the build commands. Reporters: CI `github`, `list`, `html` (open never); local `list`. forbidOnly in CI.

playwright.visual.config.ts (testDir ./e2e/visual, *.visual.ts, outputDir ./e2e/out/visual): snapshots at e2e/__screenshots__/{linux|local-<platform>}/{desktop|mobile}; maxDiffPixels 20; animations disabled; timezoneId UTC; reducedMotion reduce. Projects: desktop (1280x800 Desktop Chrome), mobile (390x844). webServer: build:qa + preview on 4175. Reporters same as above. No retries set.

## 3. GitHub workflows (.github/workflows/)
| Workflow | Triggers | Jobs and commands | Target | Artifacts | Issues |
|---|---|---|---|---|---|
| deploy.yml | push main, pull_request, workflow_dispatch | build: `npm ci`, `npm test`, `npm run build`, check-pages-bundle.mjs, build QA artifacts, deploy Pages artifact. e2e matrix (7 jobs, only on main push or dispatch): 4 shards `npm run e2e -- --shard=n/4 --grep-invert "@layout|@journey|@perf"`; journeys 1/2 and 2/2 (`--grep @journey`); performance (`--grep @perf --workers=1`). deploy: actions/deploy-pages | local build artifacts (prebuilt dist and dist-qa; PW_PREBUILT use not verified) | upload-pages-artifact; playwright-builds; playwright-report-<n> (html + traces) | none |
| layout.yml | cron `30 2 * * *` (daily 02:30 UTC), workflow_dispatch | `npm run e2e:layout` (layout.spec.ts, @layout) | local build (own webServer) | layout-report | Yes: on failure gh issue comment on open `layout-nightly` issue, else gh issue create |
| visual.yml | pull_request, workflow_dispatch (input update) | `node scripts/visual-docker.mjs` (Playwright Docker, optional --update-snapshots) | local build in Docker | visual-baselines (when update), visual-report (diffs) | none |
| staging.yml | push staging, workflow_dispatch | `npx vite build --outDir dist`; publish to 3d-printing-game-staging via deploy key | staging URL https://staging.printempire.eu/ (deploy target) | none | none; no tests run |
| pr-overlap.yml | pull_request, push main | github-script comments per PR on shared files | GitHub API only | none | PR comments only; no tests |

Production target: deploy.yml deploy job to GitHub Pages (main). No cron besides layout.yml. Nothing runs e2e against the live production URL; production.spec runs against local preview.

## 4. scripts/ (test, balance, pacing, bots)
| File | Purpose (header) |
|---|---|
| scripts/balance.ts | `balance:check` / `balance:update`: runs the balance bot via tests/bot.ts and compares with tests/balance.baseline.json; `--ci` exits outside GitHub Actions; appends CI summary |
| scripts/pacing.ts | `npm run pacing`: rewrites generated part of docs/pacing.md from tests/pacing.ts (bot at shipped pace, 5 seeds, a few minutes) |
| scripts/treeaudit.ts | `npm run treeaudit`: rewrites docs/tree-audit.md from tests/treeAudit.ts (research tree req graph and bot purchase timing, 5 seeds) |
| scripts/check-pages-bundle.mjs | Checks Pages JS budget (gzip size, chunk imports); run in deploy build job |
| scripts/csp.ts | Vite plugin building the Pages CSP from env (Umami host/endpoint); tested by tests/csp.test.ts |
| scripts/visual-docker.mjs | Runs e2e/visual inside the official Playwright Docker image for stable baselines; passes args to playwright |

Related test helpers outside scripts/: tests/bot.ts (playthrough bot, seededRng), tests/pacing.ts, tests/treeAudit.ts, tests/balance.sim.test.ts (vitest balance sim, bot pacing baseline check).

## 5. Helpers: stage jumping, seeded RNG, fixed clock, save fixtures
- ?debug / debug hook: src/ui/debug.ts:29-51 sets window.__drk (load, state, advanceBot, stepping). Tests go to /#debug or ?debug. Menu covered by e2e/debug-menu.spec.ts; prod exclusion by e2e/production.spec.ts.
- Stage jump: e2e/fixtures.ts `loadStage(page, stage)` (stages garage, workshop, factory, research, space from promo/states/*.json); `openAwaySummary(page)`; `printerSceneSave`.
- Fixture helpers: e2e/helpers.ts `test` (extended base, line 10), `openNotifications`, `openFundsPanel`, `openSales`, `expectHealthy`, `MIN_TAP`.
- Save fixtures: tests/fixtures/saves/*.json (v3-v8, v7-mid-farm, v7-after-farm, mid-space, after-prestige) with tests/fixtures/saves/README.md; used by vitest save/migration tests (not verified per file).
- Seeded RNG: src/core/ctx.ts:52 `seededRng(seed)` (Park-Miller). Used by tests/bot.ts, e2e/debug/mobile-performance.spec.ts and about 17 test/e2e files.
- Fixed clock: Playwright page.clock in e2e/debug/session-lifecycle.spec.ts (install, pauseAt, fastForward), achievements-away-summary.spec.ts (setFixedTime), short-landscape, workshop-finance-scroll, e2e/layout.spec.ts, e2e/playthrough.spec.ts, e2e/fixtures.ts, e2e/visual/dialogs and stages. Visual config sets timezoneId UTC.

## Unclear
- Whether deploy.yml build job sets PW_PREBUILT=1 for e2e shards (lines 46-50 not fully read).
- Whether tests/fixtures/saves are consumed by specific vitest files (not checked).
- Exact contents of playthrough/pwa spec bodies beyond titles.
