# Design consistency review

Source: `node .release-manager/tools/css-census.mjs . > .release-manager/reports/raw/css-census.json` (regex-based, dependency-free; re-runnable).
Scope: 41 files in `src/styles/*.css`, 4230 declarations parsed, 33 inline `style={}` in 16 `.tsx` files. CSS was not changed.
Labels: **[M]** measured by the census, **[I]** inferred from reading code. Census caveat: the regex parser counts declarations, not rendered elements, and `font:` shorthand is split heuristically.

## 1. Current token system
- **[M]** Only 22 custom properties are defined. Colour/theme tokens (18) live in `01-base.css :root` (`--bg --card --sub --ink --mute --line --control-line --or --orD --orS --orT --onOr --acc --accS --bad --badS --sh --frame`), plus `--text-scale`, `--side-w`, `--frame-gutter`, `--t`.
- **[I]** Light/dark are handled with `light-dark()`; `data-theme=contrast` overrides every colour token. Contrast pairs are guarded by `tests/themeContrast.test.ts`. This is a solid base for colour.
- **[M]** There are no tokens for: font-size, spacing, radius, shadow (except `--sh`), z-index, duration/easing, or semantic status colours (success, warning, gold).
- **[M]** `--frame` is defined but never referenced (only unused token).
- **[M]** 7 `var()` references have no CSS definition: `--ui-scale` (20 uses), `--pp`, `--pop-left`, `--pop-max-h`, `--branch-count`, `--tone`, `--n`. **[I]** All are set at runtime from TS/inline style (`uiScale.ts`, `Hud.tsx`, `common.tsx`, `PriceEditor.tsx`, `tree.tsx`, `productionLine.tsx`), so they are intentional, but undocumented and have no CSS fallback (`var(--x)` without default breaks silently if the JS does not run).

## 2. Literals that bypass tokens
- **[M]** 57 distinct literal colours, 109 uses, in 16 files, **all outside `01-base.css`** (`literalOutside01Base = 109`). Heaviest: `02-shell.css` 33, `15-notifications.css` 17, `06-progress.css` 11, `03-hud-cards.css` 11, `16-end.css` 10, `12-workshop-line.css` 6.
- **[M]** Most repeated: `#e0a82e` x8 (gold, no token), `#f1efe9` x5, `#fff` x5, `#0f7a3a`/`#5fd38a` x5 each (success green dark/light pair), `#5ce8ff` x5 (equals contrast-theme `--acc`), `#0006/#0004/#0005` shadows and scrims.
- **[M]** 32 literal colours also sit inside token definitions (theme blocks), which is fine.
- **[I]** Several literal groups are theme-blind: `#1c1b22` in `03-hud-cards.css` `.btn-main` is overridden later by `12-workshop-line.css` (`var(--ink)`), so the first rule is dead code and a trap for edits. `02-shell.css` colours (`#f1efe9`, `#1e2128`, `#c9ced6`) are for the dark frame/side panel; they would not follow `data-theme=contrast`.
- **[M]** Shadows: 25 distinct `box-shadow` values over 36 uses; only `var(--sh)` is tokenised (5 uses). Hard-coded elevation shadows use `#0004..#0007` at five blur/offset combinations.

## 3. Scale drift
| Property | Distinct | Total uses | Notes |
|---|---|---|---|
| font-size **[M]** | 33 (about 15 plain rem steps used 4+ times) | 273 | rem values 0.6875, 0.71875, 0.75, 0.78125, 0.8125, 0.84375, 0.875, 0.90625, 0.9375, 1, 1.0625, 1.125, 1.1875, 1.25, 1.375 ... Steps of 0.03 rem (about 0.5px) are visually indistinguishable. 9 `clamp()` sizes on title/end screens. |
| font-weight **[M]** | 5 (400/500/600/700/800) | 98 | acceptable; 600 and 700 dominate. |
| line-height **[M]** | 23 | 92 | unitless 1, 1.05-1.5 plus rem/px values (1rem, 16px, 18px, 1.05rem...). |
| spacing (margin/padding/gap) **[M]** | 38 | 1161 | 8px x166, 6px x156, 10px x153, 4px x101, 12px x81, 14px x52. Mixed 4/6/8/10/12/14 plus odd 3/5/7/9/11/13. No 4px-grid discipline. |
| border-radius **[M]** | 19 | 135 | 10px x34, 12px x24, 999px x16, 8px x12, 9px x8, 14px x6, plus 3/5/6/16. 8/9/10 and 12/14 are near-duplicates. |
| transition/animation duration **[M]** | 14 | 32 | .15s x13 is the de-facto default; others .08-1.8s (UI micro-motion mixed with ambient loops). |
| font-size by file **[M]** | - | - | most sizes are declared in `03-hud-cards`(35), `12-workshop-line`(28), `10-workshop-stats`(20), `09-research-ui`(17), `29-short-landscape`(17), `18-orders`(16). |
- **[I]** Font families are hard-coded as strings (`Barlow`, `Barlow Condensed`) in many rules instead of `--font-*` tokens.

## 4. z-index ladder
**[M]** 15 distinct values: 1, 2, 4, 5, 6, 7, 8, 9, 19, 20, 25, 30, 60, 70, 2000.
- 5 `.hud` (sticky) < 6 `.note-toasts` < 7 `.hud-pop` < 8 `.dock` (mobile) < 9 `.end` < 19/25 sheet backdrop/sheet (`35-hud-sheet-backdrop`) < 20 `.toasts` (`06-progress`) < 30 `.alpha-badge` < 60 `.fx-layer` < 70 `.tut` < 2000 staging bar/tag.
- **[I]** `.modal` is a native `<dialog>` (no z-index, top layer), so modals always sit above everything, including the tutorial overlay (70) and toasts (20). `.end` (9) is below the dock (8 is lower, OK) but below sheets (19/25) and toasts (20): a toast can render over the end screen. Needs a browser check by the UX audit.
- Values 9 vs 8 vs 7 vs 6 are close and positional; the staging 2000 is outside any scale.

## 5. Breakpoints vs Playwright projects
**[M]** 26 distinct breakpoint values. By use: `max-width:820px` x33 and `min-width:821px` x24 (the main desktop/mobile split), `max-width:420px` x5, `max-height:760px` x5, then singletons: 360, 380, 480, 640, 759, 760, 959, 960, 1020, 1080, 1120, 1280, 1400, 1520, 1740, 2282 (width) and 380, 640, 700, 900 (height).
- Near-duplicates: 759/760, 959/960, 820/821 (intentional min/max pairs), 360/380/420/480 (four phone-width cutoffs).
- Playwright viewports (`playwright.config.ts`): desktop = Desktop Chrome 1280x720; mobile = 390x844; iPhone SE project 375x667 @2x; optional WebKit iPhone SE; optional desktop walk.
- **[I]** Untested by any project: tablet band 821-1019 (`31-tablet-layout.css`, 960/1020 rules), 1080/1120/1400/1520/1740 desktop steps, ultrawide 2282 (`31-ultrawide-4k.css`), short landscape (`29-short-landscape.css`, max-height 380/640/700), and phone widths 360/320. Several `max-height` queries mean height-only layout switches that 1280x720 and 375x667 may not hit.

## 6. Component variants
- **Buttons [M/I]:** base `button` in `01-base.css` (40px min, 10px radius, 1.5px border). Variants as separate classes with no shared modifier scheme: `.btn-main` (3 definitions; 2 conflicting), `.pbtn` (8 rules across 4 files; becomes a 76px circle in `.dock.nav4`, 132px pill in other dock, 54/48px in title), `.report-btn`, `.consent-btn`, `.file-btn`, `.tree-info-btn`, `.pwa-install-btn`, `.workshop-sales-button` (3 rules), `.pbtn-ico/.pbtn-head`. Minimum height 40/48/50/54/58/76 varies by context.
- **Cards/tiles [M/I]:** `.card` (3 rules; `.hud-pop .card` strips it), `.chip` family (`.chip` 6 rules, `.chip-sub/.chip-icon/.chip-chev/.chip-meter/.chip-head`, `.chips*`), `.tile/.tiles` (2). Card radius 14px vs chip/button 10-12px.
- **Dialogs/sheets [M/I]:** `.modal-box` is redefined in 7 files (`03-hud-cards`, `08-modal`, `14-settings`, `19-states`, `21-game-stats`, `26-save-conflict`, `32-model-filter-sales`). HUD popovers/sheets are `.hud-pop` (z 7) plus backdrop sheets (z 19/25) on mobile. Dialog, popover and bottom sheet each have their own chrome (close button `.pop-x` vs modal buttons).
- **Inline styles [M]:** 33 `style={}` in 16 files; highest `research/tree.tsx` 8, `workshop/productionLine.tsx` 4, `Prestige.tsx` 3, `common.tsx` 3, `WorkshopStats.tsx` 3. **[I]** Most set CSS variables (acceptable); the census lists 40 sampled lines in the raw JSON for review.
- **Cascade [I]:** `31-*` (6 files) and `32-*` (3 files) are patch layers (`*-stability`, `*-redesign`) that override earlier files; same selector is defined in several numbered files (e.g. `.pbtn` in 02, 05, 07, 12), so final appearance depends on file order.

## 7. Proposed cleanup plan (recommendations, small tasks)
Each is independently shippable; re-run the census to verify. Visual-regression baselines must be reviewed after tasks 2-5.
1. **Declare runtime variables.** Add defaults for `--ui-scale`, `--pp`, `--pop-left`, `--pop-max-h`, `--branch-count`, `--tone`, `--n` in `01-base.css` (or add `var(--x, fallback)`). AC: census `undefinedReferences` = 0; remove or use `--frame` so `unusedTokens` = 0.
2. **Semantic status colour tokens.** Add `--ok`, `--okS`, `--gold`, `--scrim`, `--shadow-1/2/3`, light/dark/contrast-aware; replace literals. AC: `colors.literalOutside01Base` from 109 to <= 20 (remaining: documented frame/side-panel palette), distinct literals <= 15, and no literal in `03/06/15/16`.
3. **Remove dead/conflicting rules.** Delete the superseded `.btn-main` in `03-hud-cards.css`; merge duplicated `.modal-box` base into `08-modal.css`. AC: `.btn-main{` defined once; `.modal-box{` base defined in <= 2 files (tests + visual diffs green).
4. **Type scale.** Introduce `--fs-xs..--fs-xl` (about 8 steps, rem, snapped from the current 14) and `--lh-tight/--lh-body`. AC: distinct font-size values <= 12 (excluding documented `clamp()` hero sizes <= 5); distinct line-height <= 6.
5. **Spacing and radius scale.** `--sp-1..--sp-8` (4/8/12/16/24...) and `--r-sm/md/lg/pill`. Snap 3/5/7/9/11/13 and 8/9/10, 12/14 radii. AC: distinct spacing values <= 16; distinct border-radius <= 6.
6. **z-index ladder tokens.** `--z-hud, --z-dock, --z-sheet, --z-toast, --z-fx, --z-tutorial` in one place; staging badge uses the top token. AC: z-index distinct literals = 0 outside `01-base.css`; ladder documented in one comment; end screen vs toast order verified.
7. **Motion tokens.** `--dur-fast .15s`, `--dur-med .3s`, `--ease`. AC: distinct transition durations <= 6 (ambient loops excluded and listed).
8. **Breakpoint consolidation.** Choose 4 width breakpoints (e.g. 480, 820, 1100, 1600) and 2 height cutoffs; merge 759/760, 959/960, 360/380/420. AC: distinct breakpoint values <= 8; add Playwright viewports (e.g. 820x1180, 360x740, 1920x1080, landscape 844x390) for every remaining breakpoint band.
9. **Button/sheet component contract.** One `.btn` base with `--primary/--ghost/--dock` modifiers and one sheet/dialog chrome. AC: number of distinct button class families <= 4; each `.pbtn` size defined in one file.
10. **Census in CI (optional).** Fail when counts rise above the committed baseline. AC: baseline JSON committed; PR that adds a literal colour fails.
