# Overnight gameplay QA engine: implementation plan

Status: plan only, no code written. Date 2026-12-12. Repo commit base 97009d2 (+ release-manager branch).
Constraint: LLM-free, deterministic, extends what exists. No new runner, no new workflow file, no new dependency.

Sources read: `.release-manager/reports/qa-inventory.md`, `config.json` (`existingQa`, `environments`, `nightly`, `visualStability`), `AUDIT.md` (F-002/005/006/010/011), `ROADMAP.md` (T-003/004/006/007), `references/nightly.md`, `references/qa-automation.md`, `ux/DESIGN-CONSISTENCY.md` section 5, `tests/bot.ts`, `src/core/ctx.ts`, `src/core/game.ts`, `src/core/saveValidation.ts`, `src/ui/debug.ts`, `e2e/fixtures.ts`, `e2e/helpers.ts`, `.github/workflows/layout.yml`, `playwright.config.ts`, `scripts/fingerprint.mjs`, `templates/layout-probe.js`.

## 1. What already exists and how the engine reuses it

| Existing piece | Real API | Engine use |
|---|---|---|
| QA build debug hook `window.__drk` (`src/ui/debug.ts:17-51`) | `load(json)`, `step(seconds)`, `act(action): boolean`, `state()` (structuredClone), `pushNote`, `clearNotes`; QA mode only: `advanceBot(seconds)` returns `{tick, goal, phase, end}` | Primary driver: fast-forward sim time, apply actions, read state for invariants. Absent in the prod build (`e2e/production.spec.ts` proves it), so the engine runs on the QA build (port 4174) only |
| `botDecision(game, t, opts)` in `tests/bot.ts:36` | acts through `game.act('print'/'spool'/'auto'/'farm'/'mkt'/'tool'/'stl:<id>'/'mdl:<id>'/'col:<n>'/'oacc'/'mevyes'/'fix'/'t:<node>'/'drone'/'fab'/'survey:*'/'ad:*'/'qbuy'/'qup'/'msgok')`; `BotOptions {quantum, ads}` | "experienced" profile and the base of "beginner". Already what `advanceBot` runs in the browser (`debug.ts:56`, once per sim second) |
| `seededRng(seed)` (`src/core/ctx.ts:52`, Park-Miller) | `() => number` in [0,1) | The only RNG for the action model, shrinker and timing jitter. Game core takes `opts.rng` (`game.ts:97`, defaults to `Math.random`), so replay needs an init-script that replaces `Math.random` with `seededRng(seed)` in the page (assumption A-1) |
| `loadStage(page, stage)` (`e2e/fixtures.ts:12`) | stages `garage, workshop, factory, research, space` from `promo/states/*.json` | Shard starting points; `tests/fixtures/saves/*.json` v3..v8 for migration lanes |
| `test` fixture in `e2e/helpers.ts:10` | collects console/page errors per page (`errorsByPage`) and loads fonts early | Wrapped, not replaced: engine specs `import { test } from '../helpers'` so error collection is identical |
| `page.clock` usage (layout.spec, session-lifecycle, playthrough) | install, pauseAt, fastForward, setFixedTime | Deterministic time for replay and for idle soak |
| Layout probe `.claude/skills/rm/templates/layout-probe.js` | `window.__rmProbe`: `start()`, `shifts()`, `snapshot(selectors?)`, `diff(a,b,{tolerancePx})`, `invariants({min})` | Loaded via `page.addInitScript({ path })` (see section 9) |
| `fingerprint.mjs` | input JSONL `{test,error,stack?,seed?,time?,project?}`; flags `--existing issues.json --out --md --commit`; output `summary.json {results[{fingerprint,count,seeds,existingIssue,suggestedMatch,action}]}` with `action` one of `comment-existing`, `reopen-or-comment`, `review-suggested-match`, `draft-new` | Section 12 |
| `layout.yml` | cron `30 2 * * *`, `permissions: contents read, issues write`, steps for Chromium cache, `npm run e2e:layout`, artifact `layout-report` on failure, issue step with `layout-nightly` | Extended in place (T-030 adds jobs to this same file; section 13) |
| `playwright.config.ts` | QA projects on :4174: `chromium-qa-desktop`, `chromium-qa-mobile` (390x844), `chromium-qa-iphone-se`, opt-in `webkit-qa-iphone-se` (`WEBKIT=1`), opt-in desktop-walk | New engine projects are added to the same `projects` array and share `webServer` (:4174) |

Per `config.json reuseDecisions`: extend Playwright specs in `e2e/debug` and `e2e/layout.spec.ts`, extend `layout.yml`, extend `tests/bot.ts` rather than writing a new bot.

## 2. Architecture

```
layout.yml  (cron 02:30 UTC, workflow_dispatch inputs: profile, seeds, minutes, target)
  |
  +-- job plan   : date seed (yyyymmdd*100+i), pick viewports for tonight (rotation), emit matrix JSON
  |
  +-- job engine (matrix: lane = profile x project x seed x shard-chain)       runs-on: ubuntu-latest (or self-hosted label)
  |     npm ci -> build:qa (once, cached dist-qa artifact) -> playwright test --project=qa-engine-<vp> --grep @engine
  |
  |        e2e/qa/engine.spec.ts   (Playwright test, one per lane)
  |          |
  |          +-- driver.ts   : loads save (shard handoff) -> loop { choose action (profile) -> apply -> settle -> check }
  |          |      |-- actions.ts   action model (legal/illegal act strings, UI click targets, env faults)
  |          |      |-- profiles.ts  beginner | experienced | chaos  (weights, cadence, botDecision wrapper)
  |          |      `-- faults.ts    setOffline, route abort/delay, second tab, reload, storage corrupt
  |          |
  |          +-- oracle (every K actions and at every shard end)
  |          |      |-- invariants.ts   state-level rules (section 8) over __drk.state()
  |          |      |-- layout.ts       __rmProbe shifts/snapshot/invariants + thresholds (section 9)
  |          |      |-- monitors.ts     console/pageerror/requestfailed with allowlist (section 10)
  |          |      `-- resources.ts    heap (CDP), DOM counters, tick time (section 11)
  |          |
  |          `-- recorder.ts : action log JSONL + seed + build SHA + start-save hash -> e2e/out/qa/<lane>/
  |
  +-- job collect : download artifacts -> failures.jsonl -> fingerprint.mjs -> summary.json/.md (+ rm-summary artifact)
  |
  `-- job report  : gh issue list --label qa-nightly -> one issue per fingerprint, comment on recurrence
        (same file, same token, issues: write only)

Offline of CI: `npm run qa:replay -- <lane-dir>` and `npm run qa:shrink -- <lane-dir>` read the same artifact format.
```

A second, cheaper layer runs no browser: `scripts/qa-sim.ts` (extends `scripts/balance.ts` conventions) drives `Game` directly with `botDecision` and the chaos action model for thousands of sim hours and checks only state invariants. It finds economy/state bugs 100x cheaper than the browser; the browser layer then spends its minutes on UI, layout, storage and timing. Both layers share `invariants.ts` (pure TS, no DOM).

## 3. Profiles (all built from real game actions)

Action vocabulary is taken from `src/core/game.ts` act dispatch (`act(a)` returns boolean; prefixes seen at `game.ts:117-182`: `spool[:n]`, `price:`, `price-up:`, `price-down:`, `material:`, `stl:`, `printer:`, `tech:`, `fleet:id:n`, `mdl:`, `ad:`, `pat:`, `loan:`, `day:`, `survey:`, `t:`, `am:id:0|1`, `col:`, `rename-workshop:` plus plain `print`, `tool`, `auto`, `farm`, `mkt`, `fix`, `panel`, `rack`, `oacc`, `mevyes`, `msgok`, `qbuy`, `qup`, `drone`, `fab`).

| Profile | Mapping | Cadence | Notes |
|---|---|---|---|
| beginner | New thin wrapper `beginnerDecision` in `profiles.ts`: calls only `print` (click), `spool` when `fil` is low, first affordable `auto`, `tool`, `mdl:`, `msgok`; skips research, automation, patents, loans, ads. 60 to 70 percent of actions go through real UI clicks (role/label locators from i18n EN) so button enablement is exercised | one action every 2 to 5 sim seconds with seeded jitter, UI settle 150 ms | Reuses `botDecision` pieces by importing the same predicates; does not fork its economy logic |
| experienced | `botDecision(game, t, {quantum: true, ads: true})` through `advanceBot(seconds)` in chunks of 30 to 120 sim seconds; between chunks the engine inspects UI and invariants; 10 to 20 percent of actions via UI for buy buttons | chunked | This is the existing bot, so behaviour is validated against `tests/balance.baseline.json` pacing, not re-tuned |
| chaos | New weighted random walker over the full vocabulary: valid acts (taken from a table built by scanning `act` prefixes), invalid/edge acts (unknown id, `spool:-1`, `fleet:x:999999`, `price:NaN`), rapid repeats (same act x 20 within one frame), double-click on buy buttons, reload mid-action, offline toggles (section 7), second tab (section 6), tab hidden/visible, viewport resize during play, `page.clock` jumps (1 min to 8 h forward) | burst/idle mix | The core property: any sequence of acts, valid or not, never produces an invalid state (`validSave` true) and `act` returning `false` never mutates state |

Seed derivation: `seed = yyyymmdd*100 + i` (nightly.md), per lane `laneSeed = hash(profile, project, i)` so each lane replays alone.

## 4. Seeded randomized interactions, replay and shrinking

Action log record (JSONL, one per step): `{"i":412,"t":1830.5,"k":"act","a":"auto"}`, `{"k":"ui","role":"button","name":"Buy printer"}`, `{"k":"adv","s":60}`, `{"k":"offline","on":true}`, `{"k":"tab","n":2}`, `{"k":"reload"}`, `{"k":"clock","ms":3600000}`, `{"k":"viewport","w":820,"h":1180}`. First line is a header `{seed, profile, project, commit, build, startSaveSha, startSave}`; the start save is embedded or referenced by artifact name.

Replay: `npm run qa:replay -- e2e/out/qa/<lane>` runs `playwright test e2e/qa/replay.spec.ts` with env `QA_REPLAY=<dir>`; it installs the same init scripts (`Math.random -> seededRng`, `page.clock`), loads the start save and plays the log verbatim. The artifact's `repro.txt` contains exactly this command plus `git checkout <commit>`.

Shrinking: `scripts/qa-shrink.ts` does delta debugging (ddmin) over the action list. Each trial replays in the browser (state-level actions only, UI actions replaced by the equivalent `act` when the UI step is irrelevant to the failure class), capped at 40 trials and 10 minutes. It keeps removing chunks while the same fingerprint reproduces (compares `fingerprint.mjs` normalised message). Output `repro.min.jsonl` plus replay command. Layout and resource failures are not shrunk (not reducible by removing actions without losing the viewport/time) unless the failing class is state-level; only state-invariant failures run first on the no-browser layer (`qa-sim.ts`), which makes shrinking seconds, not minutes.

Determinism checklist (verified in T-030, assumption A-1): game randomness only via `ctx.rng` (`game.ts:97`); `Math.random` overridden in page; time via `page.clock`; animations disabled (`reducedMotion: 'reduce'`, as visual config does); locale `en-US`; fixed fonts loaded (existing `helpers.ts` fixture). Flaky replays (same log gives different result 2 of 3 times) are reported as `nondeterministic` and not issue-filed.

## 5. Long sessions as bounded shards with save handoff

- Sim time is cheap: `advanceBot`/`step` run hours in seconds; wall-clock budget per shard is `shardMinutes` (config, 20), covering UI interactions, probes and CDP samples.
- Shard n ends by writing `shard-<n>.save.json` (`__drk.state()` serialised through the game's own save, plus `rng` position = number of draws, assumption A-2) and the cumulative action log segment. Shard n+1 loads it via `__drk.load`.
- Handoff inside one job (default): shards run sequentially as separate Playwright tests in the same job; the file lives in `e2e/out/qa/<lane>/`. Beyond one job (a 6 to 24 h simulated lane): a `needs:` chain `engine-1 -> engine-2 -> ...` using `actions/upload-artifact` and `download-artifact` (retention 1 day for handoff, 7 for failures). The chain length is the `shards` knob.
- Per-shard sim length: default 2 sim hours; a lane of 6 shards = 12 h sim = about 1 full playthrough (bot ends in about 6 h at shipped pace per `playthrough(seed, maxHours=6)`).
- After the game ends (`s.end`) the lane triggers the new-production-line path that `playthrough.spec.ts` already tests, and continues (prestige/second run invariants: `meta` patents persist).
- Idle soak variant (T-007 of ROADMAP): 6 sim hours of idle with `page.clock.fastForward` as `session-lifecycle.spec.ts` already does, but with heap and DOM sampling.

## 6. Concurrent tabs

One `browser.newContext()` with two pages (same origin, shared localStorage), as F-005/T-004. Actions: `A.advance`, `A.saveNow`, `B.load`, `B.act`, `visibilitychange` on one tab, close tab A mid-session and reopen. Oracle (rules derived from `src/ui/store.ts:55-110`: `saveConflict` signal, `checkStoredSaves`; confirm in T-004):
- B shows the conflict dialog when A stored a different save (confirmed by `tests/saveConflict.test.tsx` in jsdom; real-browser behaviour is the thing under test).
- Choosing each option leaves the expected stored save; no silent overwrite of the higher-progress save (rule candidate: stored `total` never decreases without an explicit "use this save" choice, assumption R-9).
- No double earning: the sum of `total` across tabs after both advance equals neither tab's value doubled (assumption R-10; the exact merge semantics must be confirmed by the maintainer).
Dialog layout on phone viewports gets the layout oracle (section 9).

## 7. Network interruption and recovery

PrintEmpire is a static PWA; the only same-origin network use that matters is asset/service-worker loads and the server-time sample (`src/ui/workshopClock.ts:25-40`, F-006). Faults, all via Playwright (never host network):
- `context.setOffline(true)` during live play for 5 to 120 s, then `false`. Expect: game keeps ticking, no uncaught error, no failed request noise outside allowlist, after recovery state advanced consistently with sim time.
- `page.route('**/*', r => r.abort())` for HEAD to own origin (server-time sample): expected "no offline gain, no console error" (F-006, T-006).
- `page.route` with 3 to 10 s delay on `*.js`/`*.css` during a reload (slow network), and `abort('failed')` on a lazy chunk if any dynamic import exists (assumption R-12: the game may lazy-load chunks; confirm with `scripts/check-pages-bundle.mjs` output).
- Service worker: `pwa.spec.ts` covers offline start and update activation; engine adds "offline then reload then online" within a running session.
- Offline catch-up check: skew `page.clock` by N h, reload, compare the away gain with the cap `BAL.offlineMaxSeconds = 8*3600` (`src/content/balance.ts:141`) and `offlineBonusMinSeconds 120` (confirmed constants); gain <= cap x rate (assumption R-8 for the exact rate formula, `src/core/game.ts:186-193`).

## 8. Save persistence round trips

1. Round trip: at shard end and after every reload fault, `state()` before, reload, `state()` after must be deep-equal excluding timestamp fields (`ts`, `priorPlay`, clock-derived; the exclusion list is built in T-030 from `GameState`). Rule status: assumption R-1 (confirm which fields legitimately change on reload).
2. Migration lane: for each `tests/fixtures/saves/*.json` (v3..v8, mid-farm, mid-space, after-prestige) load via `__drk.load` (`debug.ts:30`, runs `migrate`) then play 10 sim minutes of the experienced profile; `validSave(state, createState())` must hold (confirmed validator, `saveValidation.ts:80`).
3. Corruption lane: before reload write truncated JSON, `NaN`, a future `v`, `__proto__` keys into the save slot (slot key through `storageGet` prefix helper in `Platform.ts:27-37`; staging uses prefix `staging:`). Expected: game starts, rejects the corrupt slot without wiping a valid backup (assumption R-2; see `store.ts` device/primary handling).
4. Storage failure: `localStorage.setItem` throwing (quota) must not break ticking (`Platform.ts` catches; confirmed by the try/catch).

## 9. Business invariants

Status legend: C = confirmed rule in code (cite), A = assumption to confirm with the maintainer (observed in bot/formula usage but not stated as a rule). Run on `state()` every K actions and at shard end. Violations include the invariant id so fingerprints are stable.

| Id | Invariant | Source | Status |
|---|---|---|---|
| I-01 | `validSave(state, createState())` is true at every checkpoint (all numeric fields finite and `abs <= MAX_SAFE_INTEGER`, booleans boolean) | `src/core/saveValidation.ts:80-86` | C |
| I-02 | `goal` integer in `0..GOALS.length`, `ph` in {1,2}, `br` in 0..3, `col`/`trend` in COLORS range, `tab` in w/r/a | `saveValidation.ts:87-89` | C |
| I-03 | `total >= 0`, `manualWork >= 0`, `g > 0`, `priorPlay >= 0`, `priorCompletions` integer | `saveValidation.ts:87-89,102-103` | C |
| I-04 | Counters integer: `auto, farm, mkt, rep, drones, fabs, panels, sold`; `proc >= 1`, `mem >= 1`, `proc + mem - 2 <= rep` (research points never over-assigned) | `saveValidation.ts:91-92` | C |
| I-05 | `done` has unique ids, all exist in `NODE`; `ach` unique strings (unique only for `done`) | `saveValidation.ts:93-94` | C |
| I-06 | Order: `ord.got <= ord.n`, times and pay finite and >= 0, client index in range | `saveValidation.ts:98-100` | C |
| I-07 | `sacc` and `acc` in [0,1); spool and space resources valid (`validSpool`, `validSpaceResources`) | `saveValidation.ts:90` | C |
| I-08 | Loan slice valid (`validLoan`); `loan >= 0`; `loanTaken >= 0` | `src/core/slices/loan.ts:12-14`, `systems/loan.ts` | C (validator) / A (non-negative if validator allows) |
| I-09 | `fil >= 0`, `zl >= 0` (no negative money or filament; loans add money, they do not create debt below zero) | bot guards `s.zl >= spoolPrice(s)` (`tests/bot.ts:44`), `BuyButton have=` props | A (R-3) |
| I-10 | `inv >= 0` and `sold <= total` (sold units never exceed produced) | `state.ts:39` fields | A (R-4) |
| I-11 | `0 <= mat <= mat0` in phase 2 (belt matter never negative or above start) | `state.ts:45`, `BAL.beltMatter` | A (R-5) |
| I-12 | `total` never decreases within a phase and `goal` never decreases except on a documented reset (prestige/new line) | `src/core/prestige.ts` | A (R-6) |
| I-13 | A successful buy deducts exactly the displayed cost once: `act('auto')` true implies `zl' = zl - autoCost(s) (+/- earnings of that tick)`; same for `tool`, `farm`, `mkt`, `panel`, `rack`, `stl:*`, `printer:*`; `act` false implies `state` unchanged (deep-equal) | cost functions `autoCost/clickCost/farmCost/mktCost/panelCost` in `core/formulas.ts` used by bot (`tests/bot.ts:44-60`) | A for the exact equation (mods/discounts, R-7); C for "false does not mutate" is A too (R-7b) |
| I-14 | Rapid double act of the same buy does not charge twice when money is short | buy flow in `game.ts` | A (R-7c) |
| I-15 | Offline/away gain is at most `offlineMaxSeconds (8 h) x rate`, and the offline bonus needs absence >= `offlineBonusMinSeconds` | `src/content/balance.ts:141,166`; `game.ts:186-193` | C for constants, A for the exact bound (R-8) |
| I-16 | Determinism: same start save + same action log + same seed gives deep-equal end state | `Game` takes `opts.rng` (`game.ts:97`), bot is seeded | A (A-1) |
| I-17 | Pacing: for a given seed the bot's goal times stay within the `tests/balance.baseline.json` margins; the engine reports drift, never re-baselines | `scripts/balance.ts`, `tests/balance.sim.test.ts` | C (existing gate) |
| I-18 | UI mirrors state: HUD funds text parses to `state.zl` within display rounding for the selected notation | HUD components (`ui/components/hud/`), `fmt` in `ui/i18n.ts` | A (R-11) |
| I-19 | No NaN/Infinity/`undefined`/`[object` text in `document.body.innerText` | generic | C (generic) |
| I-20 | Two-tab: see section 6 (R-9, R-10) | `ui/store.ts:55-110` | A |

Open questions for the maintainer to resolve (each is an assumption to confirm, grouped so one answer unblocks several): R-3/R-4/R-5 (sign and bound rules of money, filament, inventory, belt matter), R-6 (legitimate decreases of `total`/`goal`), R-7 (exact deduction with mods), R-8/R-9/R-10 (offline cap formula; save-merge semantics on two tabs), R-11 (HUD rounding).

## 10. Layout, unexpected movement, overflow, clipping, overlap

Setup: `page.addInitScript({ path: '.claude/skills/rm/templates/layout-probe.js' })` (copied to `e2e/qa/probe/layout-probe.js` so CI does not depend on the skill folder; keep a one-line sync note). `__rmProbe.start()` before each lane, `shifts()` after each action settle.

Thresholds (from `config.json visualStability` and existing specs, same values as `e2e/layout.spec.ts`):
| Check | Threshold | Source |
|---|---|---|
| CLS over a window with no input | <= 0.02 | `layout.spec.ts` MAX_CLS (existing) |
| Per-entry layout shift outside action window | <= 0.01 (`shiftEntryMax`) | config |
| Vertical shift of stable elements | <= 2 px (`tolerancePx`) | config, `layout.spec.ts` MAX_VERTICAL_SHIFT |
| Settle time after an action before measuring | 600 ms (`settleMs`) | config |
| Horizontal overflow: `scrollWidth - clientWidth` of `document.documentElement` and of `.app` | <= 1 px | probe `invariants` |
| Clipping: text elements with `scrollWidth > clientWidth + clipTolerancePx` and no ellipsis style | `clipTolerancePx` = 1 | config |
| Overlap of interactive elements (pairwise bounding boxes intersect, neither contains the other) | zero for visible `INTERACTIVE` set | probe |
| Tap target size | >= 44 px (project rule `MIN_TAP`, `helpers.ts:8`); never below 24 px (`minTarget`) | helpers.ts, config |

"Unexpected movement" rule: a movement is expected only if it falls within `settleMs` of a logged `ui` action or of a documented event (goal unlock, toast, dialog open); otherwise `shifts()` entries above the thresholds are failures with the element description from the probe (`describe()` selector path). Existing stability specs (banner, buy, toast) remain the precise guards; the engine adds breadth (random states and viewports), not new tight guards.

Viewports. Existing projects: 1280x720 (Desktop Chrome default), 390x844, 375x667 (and WebKit SE, opt-in). Added by T-003: 360x800 and 768x1024. Bands uncovered per `DESIGN-CONSISTENCY.md` section 5 (`max-width:820` x33 / `min-width:821` x24, `max-width:420`, `max-height:760`, singletons 959/960, 1020, 1080, 1120, 1280, 1400, 1520, 1740, 2282): add `820x1180` and `821x1180` (the main split edge), `1100x800`, `1920x1080`, `2560x1440`, landscape `844x390` and `700x640` (height cutoffs 700/760), and `320x640`. The engine rotates 3 of these per night by date so total minutes stay bounded and each band is hit at least weekly; `qa-viewports.ts` holds the list and the rotation (pure function of the date seed).

## 11. Console and network monitoring

Wrap the existing `helpers.ts` collector; add `requestfailed` (not in the existing fixture) and `response.status() >= 400`. Allowlist file `e2e/qa/allowlist.json`: `[{ "id": "A-001", "kind": "console|pageerror|requestfailed|http", "pattern": "regex", "reason": "...", "added": "date", "expires": "date" }]`. Rules: entries expire (default 60 days) so the list cannot grow silently; allowlisted matches are counted in the summary (not hidden); a PR adding an entry needs a reason; offline-fault windows get a separate scoped allowlist (`offline: true`) for `ERR_INTERNET_DISCONNECTED`. Engine fails on any non-allowlisted `console.error`, `pageerror`, `requestfailed`, or 4xx/5xx. Staging smoke: the Umami host is absent on staging (no analytics), so no third-party noise expected.

## 12. Memory and tick-time monitoring

- Chromium only: CDP session (`context.newCDPSession(page)`), `HeapProfiler.collectGarbage` then `Runtime.getHeapUsage` (or `performance.memory.usedJSHeapSize` with launch arg `--enable-precise-memory-info`), `Memory.getDOMCounters` (nodes, listeners, documents), and `document.getElementsByTagName('*').length`. Sampled at start, every `sampleEveryMinSim` (default 30 sim min), and at the end of each shard. `session-lifecycle.spec.ts` already asserts bounded DOM and listeners for 10 sim minutes, the engine generalises it.
- Tick time: wrap `__drk.step(60)` with `performance.now()`; record p50/p95 ms per sim minute; budgets reuse `mobile-performance.spec.ts` (@perf, 4x CPU throttle) as the absolute reference; engine itself flags only relative growth: p95 over the last quarter > 1.5x the first quarter, and absolute > 2x the `@perf` budget (budget values to read in T-033).
- Growth rule (F-011): after GC, end heap or DOM count > 1.5x the 25 percent mark, with positive slope across at least 5 samples (least squares slope > 0 and last > first) = failure `resources:leak`. A single high sample is a warning only. WebKit/Firefox: DOM nodes and tick time only (no heap API).
- Candidate suspects named in AUDIT F-011: `s.log` growth (validator bounds it? confirm), notifications array, SVG scene rebuilds via `innerHTML` in `src/ui/scene/printer.ts` and `room.ts`.

## 13. Failure artifacts, reproduction, dedup, GitHub reporting

On failure only (retention `artifactRetentionDays` 7, `artifactsOnFailureOnly`): `e2e/out/qa/<lane>/{repro.txt, actions.jsonl, repro.min.jsonl (if shrunk), start.save.json, console.json, failures.jsonl, screenshot-<i>.png, trace.zip}`. Playwright's `trace: 'retain-on-failure'` and screenshot `only-on-failure` are already the config style; no videos. Summaries hold counts and fingerprints, never raw logs.

`failures.jsonl` lines follow the `fingerprint.mjs` input contract: `{"test":"qa-engine <invariant-id or check> [<viewport>]","error":"<normalised message with ids>","stack":"...","seed":20261212,"project":"qa-engine-820x1180","time":"<iso>"}`. The test name must NOT contain the seed or time (fingerprint normalises `seed=NNN`, but keep names stable): the grouping key is `normTest + normalised error + top frame`, so the engine puts the invariant id and element selector in the message and numbers get normalised. Same bug on different seeds/viewports yields one fingerprint with `seeds` and `projects` lists.

Reporting step extends the existing issue step in `layout.yml` (not a new workflow):
1. `gh issue list --label qa-nightly --state all --json number,title,state,body --limit 200 > issues.json` (label `qa-nightly` created like `layout-nightly` is today, `gh label create ... || true`).
2. `node .claude/skills/rm/scripts/fingerprint.mjs failures.jsonl --existing issues.json --commit $GITHUB_SHA --out summary.json --md summary.md` (script copied to `scripts/rm-fingerprint.mjs` so CI does not depend on the skill folder).
3. For each result: `comment-existing` and `reopen-or-comment` -> `gh issue comment N` with run URL, count, seeds, repro command; `draft-new` -> `gh issue create --label qa-nightly --title "[qa-engine] <check>: <short sample>" --body "...<!-- rm-fp:<fingerprint> -->..."` (marker is `config.github.fingerprintMarker`); `review-suggested-match` -> comment on the suggested issue only if similarity >= 0.6, otherwise create new and link. Cap 5 new issues per night; the rest listed in one `qa-nightly` digest comment (prevents an issue storm on a bad night). Scheduled runs only, never on pull requests.
4. Permissions stay `contents: read`, `issues: write` (already in `layout.yml`); no PR/Actions write, no secrets other than `github.token`. Artifact upload and download use default permissions.
5. The existing `layout-nightly` step keeps working for `e2e:layout`; the engine's issues use the `qa-nightly` label so triage can separate them. `autoPublishIssues` in `config.json` is false: T-030 ships reporting in `--dry-run` (summary + job log, no issue creation) until the maintainer flips it (Approval needed).

## 14. Targets

- Default: local QA build preview in CI (`npm run build:qa` then `vite preview --mode qa --outDir dist-qa` on :4174, the same `webServer` entry). Read-write fuzzing is allowed here (`destructiveTestsAllowed: true`).
- Optional staging smoke `https://staging.printempire.eu/` (`environments`, destructive allowed in config, but staging is built with `npx vite build` and has no QA hook: `staging.yml` does not run `build:qa`, so `__drk` is absent unless the URL carries `?debug`... (assumption S-1: confirm `?debug` exposes `__drk` on staging; `debug-menu.spec.ts` says staging keeps the badge and debug menu). Staging runs only a UI-only profile (clicks via locators, no `__drk.advanceBot`), 10 minutes, one viewport, reads console/network and layout, own save slot (`staging:` prefix) so no player data is touched. Gated by `workflow_dispatch` input `target=staging`, not in cron.
- Production `https://printempire.eu/`: never targeted; the engine refuses a base URL on the production host (hard check in `qa-viewports`/driver config, `config.json` marks it read-only).

## 15. Config knobs (`e2e/qa/qa.config.ts`, overridable by env and workflow_dispatch inputs; defaults mirror `config.json nightly`)

| Knob | Default | Env / input | Meaning |
|---|---|---|---|
| `QA_PROFILES` | beginner,experienced,chaos | input `profiles` | profiles to run |
| `QA_SEEDS` | 3 | `seedsPerProfile` | seeds per profile (date derived) |
| `QA_SEED_BASE` | yyyymmdd*100 | input `seed` | fixed seed for reproduction |
| `QA_SHARD_MIN` | 20 | `shardMinutes` | wall-clock cap per shard |
| `QA_SHARDS` | 3 | input | shards per lane (handoff chain) |
| `QA_SIM_HOURS_PER_SHARD` | 2 | | sim time per shard |
| `QA_CONCURRENCY` | 2 | `maxParallel` | `strategy.max-parallel` and Playwright workers |
| `QA_TIMEOUT_MIN` | 30 | `timeoutMinutes` | job `timeout-minutes` |
| `QA_CHECK_EVERY` | 25 actions | | oracle cadence K |
| `QA_VIEWPORTS` | rotation of 3 | input | explicit list overrides rotation |
| `QA_RETENTION_DAYS` | 7 | `artifactRetentionDays` | failure artifacts |
| `QA_TARGET` | local-preview | input `target` | `local-preview` or `staging` (never prod) |
| `QA_MAX_ISSUES` | 5 | | new issues per run |
| `QA_REPORT` | dry-run | input | `dry-run` or `issues` |

## 16. File layout (proposed)

```
e2e/qa/
  engine.spec.ts        @engine  one lane per test (profile x seed x shard)
  replay.spec.ts        @engine-replay  reads QA_REPLAY
  twotabs.spec.ts       T-004 folds in (also e2e/debug/save-two-tabs.spec.ts if kept separate)
  driver.ts  actions.ts  profiles.ts  faults.ts
  invariants.ts         pure (also imported by scripts/qa-sim.ts)
  layout.ts  monitors.ts  resources.ts  recorder.ts
  qa.config.ts  qa-viewports.ts  allowlist.json
  probe/layout-probe.js
scripts/qa-sim.ts       no-browser chaos fuzz (extends balance.ts style)
scripts/qa-shrink.ts    ddmin shrinker
scripts/rm-fingerprint.mjs   copy of the skill script
playwright.config.ts    + projects qa-engine-* (testMatch e2e/qa/**, baseURL :4174, same webServer)
package.json            + "qa:engine", "qa:replay", "qa:shrink", "qa:sim"
.github/workflows/layout.yml   + jobs plan / engine / collect / report (extension of the existing file)
```
`deploy.yml` shards must exclude the engine: add `@engine` to the existing `--grep-invert "@layout|@journey|@perf"` (one-word edit, approval needed, same as T-007's note).

## 17. CI minutes and runner estimate

Assumptions: Chromium lane about 6 to 8 wall-clock minutes of setup (npm ci with cache about 1 min, build:qa about 1.5 min once, Chromium cache hit) plus shard minutes; WebKit adds install-deps about 2 min.

| Scenario | Lanes | Per-lane minutes | Billable minutes/night | Month (30 nights) |
|---|---|---|---|---|
| Default: 3 profiles x 3 seeds, 3 viewports rotation share seeds => 9 lanes x 3 shards x 15 min = 405, run `max-parallel 2` | 9 | about 50 incl. setup | about 450 | about 13 500 |
| Lean (recommended start): 3 profiles x 1 seed x 1 viewport, 2 shards x 12 min + setup | 3 | about 30 | about 90 | about 2 700 |
| qa-sim only (no browser) | 1 | 10 | 10 | 300 |

The repo is private or public? Unknown (assumption C-1): public repos have free GitHub-hosted minutes, a private repo's free quota (2000 min/month Free plan) is exhausted by the default scenario (13 500) and roughly matched only by Lean + qa-sim (about 3 000 incl. existing layout.yml and deploy e2e). Recommendation: start Lean on `ubuntu-latest`; move the engine matrix to the self-hosted Proxmox runner (label `self-hosted, linux, playwright`, official Playwright container pinned to the repo's `@playwright/test` 1.61.x as in nightly.md) when the default scenario is wanted: zero billable minutes, but then only `schedule`/`workflow_dispatch` on main (never PR code), `maxParallel 2` because it is shared, disk guard and `docker system prune` timer, and an `engine-runner` input to choose `runs-on` (`${{ inputs.runner || 'ubuntu-latest' }}`). The runner labels and capacity are for the maintainer (Approval needed).

## 18. Phased delivery

| Task | Scope | Acceptance criteria | Approval needed |
|---|---|---|---|
| T-030 Engine skeleton and oracle on state level | `e2e/qa/{qa.config,driver,actions,profiles(recorder),invariants,monitors,recorder}.ts`, `scripts/qa-sim.ts`, `engine.spec.ts` single lane, `playwright.config.ts` project `qa-engine-desktop`, npm scripts. No workflow change. Confirm A-1/A-2 determinism. Invariants I-01..I-08, I-19 only (confirmed rules) | `npm run qa:engine -- --seed=1` passes locally on 3 profiles for 10 sim minutes; `QA_SEED` same seed twice gives identical `actions.jsonl` and end state; injecting a deliberate violation (test double) fails with invariant id and writes `repro.txt`; `npm run qa:sim` runs 1000 sim hours chaos in < 5 min; typecheck and `npm test` still pass | No (tests/scripts only, no CI change) |
| T-031 Replay, shrink, failure artifacts, fingerprint report in dry-run | `replay.spec.ts`, `scripts/qa-shrink.ts`, `scripts/rm-fingerprint.mjs`, failures.jsonl writer, summary.md | A seeded failing fixture replays identically via `qa:replay`; ddmin reduces a 500-step log to <= 20 steps in <= 40 trials; `fingerprint.mjs` groups 3 seeds of one failure into 1 group; artifacts only on failure | No |
| T-032 Layout and viewport oracle | `layout.ts`, probe copy, `qa-viewports.ts`, projects `qa-engine-360`, `qa-engine-768`, `qa-engine-820`, `qa-engine-1920`, `qa-engine-844x390` (folds in T-003 viewports) | Probe reports 0 failures on main for each viewport over 2 sim hours, or each failure is a recorded finding; thresholds table in section 10 enforced; engine never red because of known issues (they go in `allowlist.json`/known-failures with ids) | Yes (new Playwright projects; folds T-003 scope) |
| T-033 Resilience: multi-tab, network faults, save round trips, resource monitor | `faults.ts`, `twotabs.spec.ts` (T-004), offline catch-up (T-006), `resources.ts` (T-007), migration and corruption lanes | T-004, T-006, T-007 acceptance criteria all met via the engine (see section 19); leak detector fires on an injected leak (test double); memory/tick budgets read from `mobile-performance.spec.ts` | No for specs; Yes if allowlist expiry policy changes |
| T-034 Nightly wiring in layout.yml (dry-run reporting) | `layout.yml` jobs plan/engine/collect/report, `workflow_dispatch` inputs, artifact upload on failure, `@engine` added to deploy grep-invert, `QA_REPORT=dry-run` | `workflow_dispatch` run completes in < 30 min per job; summary visible in the job summary and `rm-summary` artifact; `layout-report` artifact and `layout-nightly` issue step unchanged and still passing; permissions unchanged (`contents: read`, `issues: write`) | Yes (CI change, `deploy.yml` one-word edit) |
| T-035 Enable issue reporting | flip `QA_REPORT=issues`, label `qa-nightly`, cap 5/night, recurrence comments | After two nights: one issue per fingerprint, recurrence comments not new issues, no issue for flaky (nondeterministic) results; maintainer reviews first 3 issues | Yes (publishes issues; `config.github.autoPublishIssues` is false) |
| T-036 WebKit lane and staging smoke | webkit project in the engine matrix (needs `npx playwright install --with-deps webkit`), UI-only profile for `target=staging` | WebKit lane runs report-only, DOM/tick checks only; staging smoke 10 min, read-only effects on its own save slot; production host refused | Yes (CI change; maintainer confirms S-1) |
| T-037 Self-hosted runner option | `runs-on` input, resource guards | Engine runs on the Proxmox runner with `max-parallel 2`, workspace cleaned, free-disk check fails fast | Yes (infrastructure, security: never PR code) |

Suggested start: T-030 then T-031, both zero-risk and CI-free.

## 19. How T-003, T-004, T-006, T-007 fold in

- T-003 (WebKit + 360x800 and 768x1024 for `layout.spec.ts`; approved): keep its scope as is, the new projects become `qa-engine-360` and `qa-engine-768` in T-032 and share the `layout.yml` edit with T-034. Order: T-003 first (small, approved), the engine adds the same viewports without duplicating them (T-032 imports T-003's viewport list).
- T-004 (two-tab save conflict, approved): implemented as `e2e/debug/save-two-tabs.spec.ts` exactly as scoped; T-033's chaos two-tab faults call its helper (`openSecondTab`, `expectConflict`) so there is one implementation.
- T-006 (offline catch-up with mocked server time): `e2e/debug/offline-catchup.spec.ts` as scoped; the engine's clock-skew and route-abort faults reuse its route mock and assert the same I-15.
- T-007 (soak report, DOM nodes + heap, `@soak`): becomes the `resources.ts` monitor plus an idle-soak profile in the engine; `soak.spec.ts` stays as the cheap one-lane entry point with the same acceptance (6 sim hours, flag > 1.5x). Depends on T-003 per roadmap only for job layout; with T-034 it uses the same plan/engine job.

## 20. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Flakiness (timers, fonts, animation) | seeded RNG, `page.clock`, reduced motion, early font load (existing fixture), replay-twice rule: a failure is only filed if it reproduces on re-run with the same seed; `nondeterministic` class stays in the summary only |
| Non-determinism of the game itself (A-1: `Math.random` used outside `ctx.rng`) | init script override plus fix tickets; until verified, UI-layer failures are reported but state-level shrinking is skipped |
| Cost / CI minutes | Lean default (90 min/night), rotation of viewports, shard caps and job timeouts, `qa-sim` does the bulk without a browser, self-hosted option |
| False positives (layout probe overlap/clip, heuristics, expected shifts) | thresholds table from existing specs; action-window exemption; per-selector known-issue list with expiry; first two weeks `dry-run` |
| Issue storm | fingerprint grouping, cap 5 new issues per night, digest comment, reopen-or-comment for closed |
| Bot-induced invalid states that a real player cannot reach (act strings out of UI reach) | chaos profile's invalid acts are tagged `fuzz`; failures there are labelled `engine:fuzz` and triaged as hardening, not release blockers |
| QA hook drift: engine depends on `window.__drk` shape (`debug.ts:17`) | typed accessor in `driver.ts`; a contract test in `e2e/debug/stages.spec.ts` style fails fast with a clear message |
| Overlap with other agents (`playwright.config.ts`, `layout.yml`, `deploy.yml` are shared) | each task touches the shared files in a small, documented hunk; PR lists `Touches:` per AGENTS.md; engine code lives in new files only |
| Production data safety | host check refuses prod; staging uses its own `staging:` slot; the engine only reads staging |

## 21. Open points for the maintainer (consolidated)

1. Confirm the invariant assumptions R-1..R-12 (section 9), especially sign/bound rules (R-3..R-5) and two-tab merge semantics (R-9, R-10).
2. Is the repository private (minutes quota, C-1)? Decide GitHub-hosted Lean start versus the Proxmox self-hosted runner.
3. Approve `qa-nightly` label, issue cap and the dry-run to issues switch (T-035).
4. Confirm A-1 (all randomness through `ctx.rng`) and A-2 (rng position can be saved/restored) with whoever owns `src/core/game.ts`; otherwise handoff shards restart the seed stream and replay needs a draw counter.
5. S-1: does `?debug` on staging expose `window.__drk` (affects whether staging smoke can use state-level checks).
6. Accept that the engine files live under `e2e/qa/` and `deploy.yml` gets one grep-invert word.
