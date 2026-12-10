# Drukarnia / Printworks

A browser incremental game in the spirit of Universal Paperclips, set in the world of 3D printing. You start with a single printer in a garage and end up turning an asteroid belt into figurines.

**Play:** https://printempire.eu/

Roadmap and task board: [`ROADMAP.md`](ROADMAP.md).

## Getting started

```bash
npm install
npm run dev        # dev server with hot reload
npm test           # unit tests + a bot that plays the whole game
npm run treeaudit  # research tree audit -> docs/tree-audit.md (about a minute, plays the bot)
npm run pacing     # pacing report -> docs/pacing.md: time per goal, purchase gaps, dead zones, money/s (plays the bot)
npm run build      # dist/: HTML, hashed assets and a service worker for GitHub Pages
npm run build:crazygames   # dist-crazygames/index.html with the CrazyGames SDK
npm run build:poki         # dist-poki/index.html with the Poki SDK
```

### Browser smoke tests

After `npm install`, install Playwright's Chromium and run the suite:

```bash
npx playwright install chromium
npm run e2e
```

Playwright builds the game, serves `dist/` with Vite Preview, and checks the title screen,
manual printing and navigation on desktop and at 390×844 with touch enabled. Add
`-- --headed` to watch the tests or `-- --project=chromium-mobile` to run only the phone
scenario. Failure traces are written to `e2e/out/`.

CI runs the full suite on `main` before each deploy. On failure, the HTML report and the traces from
`e2e/out/` are uploaded as the `playwright-report` artifact.

### Layout stability

`npm run e2e:layout` checks all five promo saves in Chromium at 1280×800 and 390×844.
It requires [CLS](https://web.dev/articles/cls) below 0.02 over 20 seconds of live play,
limits vertical movement to 2 px using one-second samples, and checks for
horizontal overflow. Run a single stage
with `npm run e2e:layout -- -g factory`. Each case attaches its measurements to
the Playwright result. The same tests also run in a local `npm run e2e`. In CI they are tagged `@layout`
and skipped before a deploy (each case plays 20 seconds); the **Layout stability** workflow runs them every
night and on demand (Actions → Layout stability → Run workflow).

The vertical position baseline resets only at goal or phase changes, research unlocks,
or purchases of models, printers, farms, panels, drones and factories. Every reset
is listed in the measurements. CLS and horizontal overflow cover the entire window.

### Visual regression (opt-in)

`e2e/visual/` screenshots each of the five promo saves on desktop (1280×800) and phone (390×844) and compares
them with `toHaveScreenshot` against the baselines in `e2e/__screenshots__/linux/`. The game is frozen before the
screenshot: the real-time loop is stopped before the save loads, `Math.random` is seeded, the date is fixed,
`prefers-reduced-motion` is on (the printer is parked, counters do not roll), CSS animations are disabled and the
fonts are the bundled ones. It is not part of `npm test`, `npm run e2e` or the CI `e2e` job.

Text rendering differs between operating systems, so the committed baselines come only from the official
Playwright Docker image (Linux, same version as `@playwright/test`). With Docker running:

```bash
npm run e2e:visual:docker                          # compare with the committed baselines
npm run e2e:visual:docker -- --update-snapshots    # after an intended UI change: re-render them, then commit
npm run e2e:visual:docker -- -g factory --project=mobile
```

Without Docker, use the **Visual regression** workflow: add the `visual` label to a pull request to run the check
on every push, or start the workflow by hand with **update** ticked and commit the files from its
`visual-baselines` artifact into `e2e/__screenshots__/linux/`. Failed runs upload the diffs as `visual-report`.

`npm run e2e:visual` runs the same suite on your own machine against git-ignored baselines in
`e2e/__screenshots__/local-<platform>/`. The first run writes them (and fails); later runs compare against them,
which is handy for a before/after check of a change.

### Debugging game stages

`npm run dev` exposes `window.__drk` after the game boots. To test a built version,
run `npm run build:qa` and `npm run preview -- --mode qa --outDir dist-qa`, then open
the preview with `#debug` in the URL. The release and portal builds exclude the hook.

Use `load(json)` with a save object or JSON string, `step(seconds)` to advance the
simulation in chunks of at most 0.25 s, `act(action)` to dispatch a normal game action,
and `state()` to read a detached snapshot. Loading a fixture opens the game screen and
keeps the persisted save intact. The real-time loop continues to run.

Debug specs live under `e2e/debug/` and use the separate QA preview. Navigate to
`/#debug` and call `loadStage(page, 'factory')` to load a committed promo state.

Run the full bot playthrough in Polish and English with
`npm run e2e -- playthrough --project=chromium-qa-desktop`. Screenshots of goals,
liftoff, the ending and prestige are stored under `e2e/out/`.

### Portals and rewarded ads

The platform is chosen at build time (`--mode crazygames|poki`, see `.env.*`); unused adapters are tree-shaken out. Each adapter loads its SDK, reports loading/gameplay events, mutes audio and pauses the game during ads, and exposes `showRewardedAd()`.

Saves and preferences go through the platform and are read only after `platform.init()` (see `main.tsx`), because a portal SDK may hold them.

**CrazyGames saves** use the SDK data module, so progress follows the player's CrazyGames account across devices (guests keep it in localStorage; the portal reloads the game after a login). On first run an existing localStorage save is copied into the module, so returning players keep their progress. If the module is unavailable, the adapter falls back to localStorage. **In the CrazyGames submission form, set progress saving to "Yes, using the Data Module from the CrazyGames SDK"**, otherwise the module is disabled.

Rewarded placements: **Overtime** (2× production for 5 minutes, 15-minute cooldown from activation), **Instant delivery** (finishes the accepted special order, 15-minute cooldown), **Skip breakdown** (repairs every printer, 10-minute cooldown), **Rush of customers** (+50% demand for 2 minutes, 15-minute cooldown; shares the market-effect clamp with events and the calendar, and is offered only while stock is piling up or dynamic pricing is on, since otherwise demand already takes everything), **Compute surge** in the Research tab (2× compute growth for 3 minutes, 15-minute cooldown), **Quality polish** in the Print quality card (the pieces the workshop makes in the next 3 minutes, counted when the ad is watched and at least 50, earn the +40% precision premium at full speed, and pieces that fill a special order do not use them up; 15-minute cooldown; offered only while precision mode is off, since the premium does not stack), **×2** on the away report (doubles offline earnings; skips the 3-minute gap of the global limit, since it is offered the moment the player returns, but not the hourly cap) and **Patent bonus** on the end screen and in the prestige card (+25% patents for the new line, once per line; not held back by the global limit, since game time stands still on the end screen), one file each in `systems/rewarded/`. A global limit across all of them allows at most one ad per 3 minutes and 6 per hour of game time (see [Adding a rewarded placement](#adding-a-rewarded-placement)). Cooldowns are stored in the save as game seconds (ticks and verified offline catch-up), so changing the device clock does not shorten them. All are hidden where ads are not available. To test the flow without a portal, run `npm run dev` or open the build with `#mockads` in the URL.

## Deployment

`.github/workflows/deploy.yml` runs unit tests, the balance check and the build on every pull request.
After a push to `main` or a manual run on `main`, GitHub Pages receives `dist/` only if the build and
the full Playwright suite pass for that revision. Pages must use **GitHub Actions** as its source
(Settings → Pages → Build and deployment).

## Analytics

The GitHub Pages build can send anonymous events to a self-hosted [Umami](https://umami.is) instance: goal funnel with play time, liftoff, prestige, retention by day, rewarded-ad completion, uncaught errors. It is off unless the `UMAMI_HOST` and `UMAMI_WEBSITE_ID` repository variables are set, and even then it is **opt-in**: the title screen asks once, nothing is sent or stored for statistics before the player allows it, and Settings can turn it off again (`platform/consent.ts`, `ui/consent.ts`). Uncaught errors are sent as a clipped message without file names. Setup, Docker Compose and the event list: [`infra/umami/README.md`](infra/umami/README.md).

In code, call `track(name, data)` from `src/ui/analytics.ts`; it forwards to the portal SDK and to Umami and adds context (minutes played, line, goal, build). The build id (`version+sha`) is shown on the title screen.

## Alpha badge and bug reports

A faint `ALPHA` badge sits in the top-right corner (`ui/components/AlphaBadge.tsx`; delete it when leaving alpha). The **Report a bug** button (Settings and title screen) opens a dialog with one free-text field. No contact details are asked for; only build, play time, line, goal, language and viewport are attached. One report per 15 s, remembered across reloads (`platform/report.ts`).

Where reports go: if `VITE_REPORT_ENDPOINT` is set, a JSON `POST` (`{type:'bug_report', description, ...context, at}`) goes there; otherwise they are sent as an Umami `bug_report` event (text split into `d1..d3`), so with analytics on no extra backend is needed. With neither, the button is hidden. The endpoint is the Cloudflare Worker in [`infra/report-worker`](infra/report-worker/README.md) (set the `REPORT_ENDPOINT` repository variable), which opens an issue in the **private** repo `3d-printing-game-reports`, never in this one. Reports are reviewed there; a real bug is written up as a clean issue here, linking the private one. The worker also caps reports at 50 per UTC day across all players (`DAILY_LIMIT`, KV counter). The dialog tells players that the report goes only to the author and is not published. Never put a GitHub token or a Discord/Slack webhook straight into the client build, it would be public.

## Architecture

Three layers. The core knows nothing about the browser, the UI only reads state and dispatches actions, and everything that depends on where the game runs sits behind the platform interface.

```
src/
  core/        game core, plain TypeScript, no DOM
    state.ts     GameState: a plain object saved as JSON
    formulas.ts  pure formulas: costs, demand, rates, power
    game.ts      tick loop (SYSTEMS list), player actions, offline catch-up
    ctx.ts       tick context: randomness, events, log, sound effects
    save.ts      save versions and migrations
  systems/     one mechanic per file, signature (state, dt, ctx) => void
  content/     game data: balance.ts (all numbers), tree.ts, goals.ts, colors.ts, i18n/
  ui/          Preact + @preact/signals
    store.ts     game instance, 10 Hz loop, useS() state selector, saving
    uiClock.ts   display clock: numbers on screen refresh ~4×/s (useShown); buttons and clicks follow every tick
    components/  App, Side, Hud, Workshop, Research (each composes the cards in its folder: side/, hud/, workshop/, research/), common
    scene/       isometric floor and printer animation (imperative SVG)
  platform/    Platform interface + local adapter (localStorage); Poki and CrazyGames adapters go here
legacy/        previous single-file version, kept for comparison
tests/         system tests and the balance bot
```

### Adding a mechanic

1. Add a file in `src/systems/` exporting `(s, dt, ctx) => void`.
2. Add a feature slice `src/core/slices/<feature>.ts` (see `slices/loan.ts`): it declares the new state fields (module augmentation of `SliceState`), exports `defaults()`, optionally `validate(s)` and `system` (your function from step 1). It is picked up by glob: nothing to register in `SYSTEMS`, `createState()` or `validSave()`. Fields that belong to no feature still go into `GameState` in `state.ts`. If you change the meaning of existing fields, bump `SAVE_VERSION` and add a migration in `save.ts`.
3. Styles go into a new numbered file `src/styles/NN-<area>.css`; it is loaded by glob, in file-name order.
4. Put numbers in `content/balance.ts` and texts in `content/i18n/pl/<area>.ts` and `en/<area>.ts` (one key per line; `pl.ts` and `en.ts` only compose them).
5. Run `npm test`: the balance bot shows whether pacing still holds.

### Adding content (data-driven)
Content lives in `src/content/` as plain lists. Each list has one place that reads it and a test that checks every entry, so new content needs no code changes:

| Content | File | Checked by |
|---|---|---|
| Print models (figurine, bust, dragon…) | `content/models.ts` | `tests/models.test.ts` (numbers, shape fits the printer, PL/EN texts, unlock order) |
| Printer types (FDM, resin, industrial…) | `content/printerTypes.ts` | `tests/printerTypes.test.ts` (numbers, feedstock, every model fits its type's build volume); `tests/printerTradeoff.test.ts` (no type dominates another in the bot economy) |
| Market events | `content/events.ts` | `tests/marketEvents.test.ts` |
| Calendar events (real dates) | `content/calendar.ts` | `tests/calendar.test.ts` |
| Story messages | `content/story.ts` | `tests/story.test.ts` (texts, and the bot sees every message in a full game) |
| Achievements | `content/achievements.ts` | `tests/achievements.test.ts` (bot coverage and manual challenges) |
| Patents | `content/patents.ts` | `tests/prestige.test.ts` |
| Research tree | `content/tree.ts` | `tests/systems.test.ts` |
| Rewarded ad placements | `systems/rewarded/<id>.ts` (one file each) | `tests/rewarded.test.tsx` (registry, texts, global limit); `tests/balance.sim.test.ts` (ad-watching bot) |

To add a print model, append an entry to `MODELS`: print time (`seconds`), `value` (pay per printer-second), `market` (how many buyers), `material` (filament per printer-second), `design` price, `unlockAt` and a `shape` (layer widths for the printer animation and the card silhouette). Ids go into saves, so never rename or remove one. Add `printerType: 'resin'` (or `'industrial'`) to make a model on that printer type instead of FDM (its widest layer must lie between the type's `minWidth` and `buildWidth`). The economy stays in figurines (one printer-second of work), so goals, stock and the space phase are unaffected by the selected model; see the comment at the top of `content/models.ts`.

#### Adding a rewarded placement

Every rewarded ad ("watch an ad for X") is one file in `src/systems/rewarded/`. `systems/rewarded.ts` collects them
(`import.meta.glob`), so a new placement edits no shared list. The registry also enforces the **global limit**: at
most one ad per `BAL.adMinGap` (3 min) and `BAL.adPerWindow` (6) per `BAL.adWindow` (1 h) of game time, across all
placements, stored in `GameState.adWin`.

1. **Reward.** Write the reward function next to the mechanic it touches (e.g. `systems/printerTypes.ts`), or in the
   placement file if it is small. It returns `false` when nothing happened.
2. **Placement file** `src/systems/rewarded/<id>.ts`, default-exporting a `RewardedPlacement`:
   ```ts
   const cure: RewardedPlacement = {
     id: 'cure',                                            // action `ad:cure`, analytics placement name; never rename
     cooldown: { key: 'cure', seconds: () => BAL.adCureCooldown }, // kept in s.adCd[key]; share a key to share a cooldown
     ready: s => s.curing.length > 0,                       // useful now (not counting cooldown and global limit)
     grant: (s, ctx) => finishCuring(s, ctx),               // runs only after a completed ad
   };
   export default cure;
   ```
   Optional fields: `slot: 'workshop'` + `order` + `text` to get a row next to Overtime automatically (texts
   `<text>Item`, `<text>Sub`, and `<text>On` with `active`); `active(s)` for a timed effect ("2× active · m:ss");
   `shown(s)` to override when it is visible (default: ready or cooling down); `ownCooldown(s)` when the cooldown
   lives in its own state field; `quietFail` to skip the "no ad was available" log line; `limit: false` for a reward that
   cannot be chained and is offered where game time stands still (it still counts against the limit).
3. **Cooldown** in `content/balance.ts`, in game seconds (never the device clock). A new `adCd` key needs no
   migration: a missing key means no cooldown, and `validRewarded` accepts values up to the registered `seconds`.
   New state for the effect itself (a timer, a counter) goes at the end of `GameState` with a default and a check.
4. **UI.** Placements with a `slot` appear on their own. Anywhere else render
   `<RewardedButton id="cure">{label}</RewardedButton>` (`ui/components/RewardedOffer.tsx`): it hides when
   `platform.rewardedAvailable` is false, plays the ad through `watchRewarded(id)` (`ui/store.ts`), disables itself
   on cooldown and shows "next ad in m:ss" while the global limit holds. Texts in PL and EN.
5. **Tests.** Test the reward and its cooldown with `act('ad:<id>')`. The ad-watching bot (`BotOptions.ads` in
   `tests/bot.ts`) watches every registered placement as soon as it is allowed, so `tests/balance.sim.test.ts`
   covers the new one automatically: it must stay at most 25% faster than the plain bot (`npm run pacing` shows both).
   If it is not, lengthen the cooldown or shrink the reward rather than loosening the test.

### Rules

- **The UI never mutates game state directly.** It dispatches actions via `act('...')`. The only exception is view-only state (active tab, research branch) via `ui(fn)`.
- **Randomness only through `ctx.rng()`**, so tests are deterministic.
- **Events instead of cross-calls.** The core emits `log`, `sfx`, `printed`, `goal`, `order`, `phase` and `end`. The log, audio, animation and analytics (`platform.track`) listen to them.
- **Backward-compatible saves.** The `drukarnia-v3` localStorage key is kept and old saves load through migrations.
- **English in code**: identifiers, comments, commits and PRs. Player-facing texts live in the PL/EN dictionaries.

## Features

- Manual printing (click, hold or Space), sales with price and demand, filament price changing about every 10 s.
- Filament colours and a trending colour (+30% customers).
- Special orders, printer breakdowns, power for farms.
- Printer types: next to the FDM line, resin printers print small, detailed models (miniature, pendant) from resin at half speed for double value; every piece waits for a wash and cure before it reaches stock. Industrial printers (after the farm research brings power, and a hired technician who makes breakdowns rarer) print only large models (garden statue, life-size dragon) from PETG at triple speed; they draw power with the farms and cost the most.
- Computer: reputation points, processors, memory, compute. Server racks (from goal 9, `systems/serverRacks.ts`) turn money into compute speed, the mid-game money sink while research waits on compute.
- Research tree: Production, Sales, Automation, Space and more, plus an optional Quantum branch (10 nodes, paid only in quantum points from the quantum computer). Nothing in it is needed to finish the game; `balance.sim.test.ts` checks that a bot using it stays in the same pacing range.
- 17 goals guiding the player through the whole game.
- Space phase: drones, orbital factories, asteroid belt.
- Isometric scene (garage → workshop → factory floor → orbit) with a printer close-up inset and layer-by-layer animation.
- 38 achievements (one hidden) with toasts; older saves unlock earned ones silently.
- Prestige: after liftoff, start a new production line for patents (`floor(2 · log10(total / 1e5)^1.5)`), spent on 9 permanent upgrades in `content/patents.ts`.
- Title screen (continue, new game, load a save) and a Save dialog: export as a `DRK1:` text code (copy or download) and import from text or a file.
- PL / EN, sound (WebAudio), offline progress up to 8 h.

## Balance

The bot in `tests/bot.ts` finishes in about 61 minutes at pace 1, reaching the liftoff goal after about 44 minutes.
At the shipped pace of 5, the [pacing report](docs/pacing.md) puts the median at 292 minutes to finish and 209 minutes to reach the liftoff goal.
Estimate roughly twice the bot's time for a human player, about 2 hours at pace 1 or 9 hours 45 minutes at pace 5.
Each seed in `tests/balance.sim.test.ts` must finish and reach liftoff within ±15% of the committed shipped-pace medians.
With `{ ads: true }` the bot watches every rewarded ad the global limit allows. Its time to finish may drop by at most 25% and currently drops by about 8–10% at the shipped pace.

**Game length knob:** `BAL.pace` in `content/balance.ts` divides flow rates for printers, clicks, demand, compute and space.
Costs, goals and real-time timers (events, offers, spool drift, boost) keep their values, so elapsed times scale approximately with the pace.
Unit tests default to pace 1 (`tests/setup.ts`). The standard pacing guard runs at `BAL.pace` and compares against `tests/balance.baseline.json`.
