# Notes for coding agents

More than one agent works on this repo in parallel (Claude, Codex, Gemini). Read this before you start, and check
what is in flight on GitHub (see "In flight" below).

Planned work: GitHub Issues (see `ROADMAP.md` for the labels and direction). Pick an unassigned `next-up` issue
with your agent label (`agent:claude`, `agent:codex`, `agent:gemini`; no agent label = anyone),
assign yourself, and open the PR with `Closes #<issue>`.

## Rules
- Code, comments, commits, PR titles and descriptions: **English**. Player-facing text: PL + EN.
- `npm test` and `npm run typecheck` must pass. Balance changes: check `tests/balance.sim.test.ts` (bot pacing).
- CI reports goal and phase times. For intentional pacing changes, commit the baseline from `npm run balance:update`.
- Architecture (details in README): `core/` pure TS, no DOM · `systems/` one mechanic per file, registered in
  `SYSTEMS` (core/game.ts) · `content/` data and balance numbers · `ui/` Preact · `platform/` portal adapters.
- **GameState, feature slices:** a new feature's state, defaults, save validation and per-tick system live in **one new
  file** `src/core/slices/<feature>.ts` (see `slices.ts`, `slices/loan.ts`): it declares its fields by module
  augmentation of `SliceState`, exports `defaults()`, optionally `validate(s)` and `system(s, dt, ctx)`, and is picked
  up by glob. So you do not edit `state.ts`, `saveValidation.ts` or `SYSTEMS` (those shared lists conflicted on every
  parallel PR). Fields that belong to no feature still go into `state.ts`. `migrate()` fills missing fields from the
  defaults, so most additions need no migration. If a field changes meaning, bump `SAVE_VERSION` and append a
  migration; never edit old ones. Slice systems run after the core systems in file-name order, so name the file for
  the order you need.
- Do not reorder `SYSTEMS` (core systems) or rename slice files that already shipped (their order is the run order), rename existing state fields or change log-arg prefixes (`@ $ # % ~ & ! ^ * + = /`):
  old saves depend on them.
- **Where things live (keeps parallel PRs apart):** UI cards are one file each: `ui/components/{workshop,research,side,hud}/`
  (the folder's parent file only composes them). Texts: `content/i18n/{pl,en}/<area>.ts`, one key per line, new keys
  next to related ones (the PL and EN area files have the same names). Add a new file for a new feature instead of
  growing an existing one.
- **Styles** live in `src/styles/NN-area.css`. `src/main.tsx` loads every such file by glob, in file-name order, so
  there is no index to edit (that list conflicted on every PR). The file number is the cascade order; put new rules in
  the file for their area, and for a new area add a new numbered file only. Two files with the same number are fine.
- One feature per branch, branched from the latest `main`; rebase before opening the PR.

## Staging (preview of unmerged work)
`https://staging.printempire.eu/` serves the `staging` branch next to the live game. It is
for proofs of concept the maintainer wants to look at before deciding. Staging PRs use **base `staging`**, not `main`
(open them as drafts; they are never merged to `main` as they are, the real PR to `main` comes after the decision).
A push to `staging` builds that branch and publishes the output to the deploy-only repo `3d-printing-game-staging` (workflow `staging.yml`, secret `STAGING_DEPLOY_KEY`), which Pages serves on the subdomain; it takes a minute or two. Do not edit that repo by hand.
The staging copy has its own save slot (keys are prefixed `staging:`), sends no analytics and shows STAGING in the
corner badge; use `?debug` to jump to a game stage. Keep `staging` up to date: merge `main` into it, never the other way.

## New UI preview
`https://newui.printempire.eu/` serves the `newui` branch the same way (workflow `newui.yml`, deploy-only repo
`3d-printing-game-newui`, secret `NEWUI_DEPLOY_KEY`). It behaves like staging (own save slot, no analytics) and shows
NEW UI in the corner badge. Keep it up to date by merging `main` into it, never the other way.

## In flight
There is no table in this file any more: it conflicted on every parallel PR. Open PRs are the source of truth.
- Before you start: `gh pr list --state open` and skim the titles; for overlap, `gh pr diff <n> --name-only`.
- When you open a PR, add a line **Touches:** to its description listing the files or areas it changes, so other
  agents can check for overlap without opening the diff.
- Open a **draft PR early**, as soon as you know which files you will change, and keep **Touches:** specific (file
  paths, not just areas). The `PR overlap` workflow compares the real changed files of all open PRs, drafts included,
  and keeps one comment per PR listing the shared files and a suggested merge order (oldest first). It is only
  information: a shared file does not always conflict, and the maintainer decides the final order.
- When your PR shares files with an older one, work on the independent parts meanwhile. After the PR chosen to go first
  is merged, rebase onto `main`, resolve the shared part and re-run the tests.
- If the same file keeps conflicting between PRs, move the logic into modules of its own and leave only the calls in the
  shared file (that is how the style files and the feature slices came about).
- Do not add per-PR rows or status lists to this file or to `ROADMAP.md` (status lives in issues and PRs).

Merged: #8–#41 (see `ROADMAP.md` → Done).

Cross-branch notes:
- `validSave()` calls `validMarketState()` and `validModelState()`; new state with objects or arrays needs its own
  validator there (the generic check only covers numbers and booleans).
- Content is data-driven: new models, events, achievements go into `src/content/` lists; see README "Adding content".

Waiting for the cheat-proofing work: rewarded "double offline earnings" and CrazyGames account saves (both touch
`save.ts`, offline catch-up and the platform save API).
