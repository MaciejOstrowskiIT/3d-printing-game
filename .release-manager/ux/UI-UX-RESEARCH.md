# UI/UX research: patterns from idle, tycoon and factory games

**All items below are recommendations to consider, not defects.** None proposes copying another game's interface, layout or assets; they are general patterns. Evidence quality is mixed: mostly developer blogs, talks and community threads, not controlled studies. Searches done: 6 (standard web search); gaps are stated per pattern. Applicability to PrintEmpire is judged against what the repo shows (HUD chips, dock, sheets, toasts, away dialog `AwayDialog.tsx`/`awayEarnings.tsx`, tutorial overlay, UI-scale setting), not against the browser audit (see `UI-UX-AUDIT.md` for observed behaviour).

## 1. Switchable big-number notation, plain numbers for small values
- **Solves:** unreadable or ambiguous large values in a HUD.
- **Examples:** InnoGames' write-up on huge numbers in idle games (letter suffixes K/M/B/T/AA/AB, rounding problems) https://blog.innogames.com/dealing-with-huge-numbers-in-idle-games/ ; Game Developer on names of large numbers (scientific notation is liked by some players, disliked by others) https://gamedeveloper.com/design/names-of-large-numbers-for-idle-games ; community feedback in an itch.io thread (players asking for "m" instead of "e") https://itch.io/post/15376924
- **Apply:** PrintEmpire is money/filament/orders heavy; check that one formatter is used everywhere (HUD, orders, stats, toasts, away dialog) and that rounding never shows "1000K". A notation option next to the text-size option in settings is cheap.
- **Risks/cost:** low cost; rounding edge cases and PL/EN number separators need tests. Evidence gap: no source measured comprehension.

## 2. Offline earnings summary: elapsed time, gains, and no disappointment
- **Solves:** the "welcome back" moment feeling like noise, or like a letdown after big gains.
- **Examples:** Clicker Heroes offline-progression post https://blog.clickerheroes.com/offline-progression-in-clicker-heroes/embed/ ; GDC 2016 "Idle Chatter" (caps pressure players to return; well designed games without caps retain well) https://pt.slideshare.net/AnthonyPecorella/idle-chatter-gdc-2016-59734260 ; itch.io comments asking to accept/decline offline gains https://itch.io/post/15143435
- **Apply:** show time away, one headline number, a short per-source breakdown (sales, production, loan interest), and say plainly if a cap applied. Keep the rewarded "double" offer (see AGENTS.md note) visually secondary so the base reward reads as complete.
- **Risks/cost:** copy and layout work only; a breakdown needs data the offline catch-up already computes (code check). Evidence gap: no source on layout of the screen; treat as hypothesis for playtest.

## 3. Introduce one loop first, reveal systems with their own mini-tutorials
- **Solves:** first-session overload, abandoned tutorials.
- **Examples:** AdVenture Capitalist lessons (do not expose all mechanics in session one) https://www.globalgamesforum.com/ctv/idle-game-design-lessons-from-developing-adventure-capitalist ; Supersonic FTUE guide (one focused tutorial per major unlock) https://supersonic.com/learn/blog/optimizing-ftue/ ; Kolibri/Idle Miner Tycoon multi-session playtests https://blog.playtestcloud.com/kolibri-games-case-study/
- **Apply:** PrintEmpire already has a tutorial overlay and staged unlocks (research, loan, quantum, weekly). Check that each new tab/card appears with a one-line "what is this" hint the first time, and that tabs/sections are hidden or clearly locked before then.
- **Risks/cost:** medium; touches tutorial content and unlock gating; must not change pacing (balance sim tests guard it). Needs multi-session testing, not only first-run walk.

## 4. Unlock visibility: show what is next and why it is locked
- **Solves:** players not knowing what to work toward in a long progression.
- **Examples:** Unity FTUE tips (show how much content exists and give a clear path) https://unity.com/how-to/10-first-time-user-experience-tips-games ; Supersonic (tease upcoming unlocks) https://supersonic.com/learn/blog/optimizing-ftue/
- **Apply:** locked research nodes and tabs could show the single next requirement ("needs 2 printers" / "250 $") with progress; one "next goal" line near the HUD. The game has goals/achievements; reuse them rather than a new system.
- **Risks/cost:** small UI; risk of clutter on the mobile HUD, which is already dense. Keep to one line.

## 5. Per-unit status cues for production, aggregates for depth
- **Solves:** finding the bottleneck in a production chain at a glance.
- **Examples:** Factorio community mods Bottleneck Lite and EfficienSee (coloured status lights on machines; under/balanced/over production colour coding) https://mods.factorio.com/mod/BottleneckLite and https://forums.factorio.com/viewtopic.php?p=185657 (mod forum threads; evidence is community practice, not studies).
- **Apply:** the workshop line (`productionLine.tsx`, `--tone`) already tints states. Use a consistent three-state vocabulary (working / idle waiting for X / blocked) with an icon or shape in addition to colour, so it works for colour-blind players and in the contrast theme. A one-line reason on idle printers (no filament, no order, no space).
- **Risks/cost:** low-medium; needs a state-to-reason mapping from game state. Do not rely on colour alone.

## 6. Notification and toast hygiene
- **Solves:** feedback that covers controls, stacks up, or is missed on mobile.
- **Examples:** mobile-UI guidance on feedback and next prompt within thumb reach https://ejaw.net/how-mobile-game-ux-interface-design-drives-player-retention-in-2026 ; Mobbin toast gallery as a pattern reference only https://mobbin.com/explore/mobile/ui-elements/toast-notification . No game-specific toast study found (evidence gap).
- **Apply:** the repo has two toast systems (`.toasts` z 20 bottom-right, `.note-toasts` z 6 under the HUD). Recommend: one placement per breakpoint, a max visible count with a "+N" collapse, merge repeated events ("3 orders shipped"), keep a log/history entry for anything auto-dismissed, never cover the print/dock button, and respect reduced motion. Critical messages (save conflict, errors) should stay as dialogs.
- **Risks/cost:** medium; touches two components and the z-index ladder (see `DESIGN-CONSISTENCY.md` section 4).

## 7. Dense management UI on phones: thumb zone, bottom sheets, progressive disclosure
- **Solves:** too many resources and cards for 375-390 px screens.
- **Examples:** Epic Games Fortnite mobile design docs (primary actions in bottom corners, keep UI plain) https://dev.epicgames.com/documentation/fortnite/designing-for-mobile-in-fortnite ; UXPin mobile UI patterns (bottom sheets for secondary actions, filters) https://www.uxpin.com/studio/blog/what-is-mobile-ui/ ; Apptopia on placing rarely used functions outside the thumb zone https://apptopia.com/en/insights/mobile-app-design-with-ux-in-mind/
- **Apply:** PrintEmpire already uses a bottom dock and HUD sheets; keep the print action and tab switch in the lower third, put read-only stats in sheets, and keep sheet chrome (close position, backdrop tap, back gesture) identical for all sheets and dialogs.
- **Risks/cost:** high if it means restructuring; low if limited to consistency of sheet behaviour. Check against the 375x667 viewport where the dock and keyboard overlap.

## 8. Accessibility practices that fit a UI-heavy tycoon
- **Solves:** barriers from small text, motion, colour-only signals, timing.
- **Examples:** Game Accessibility Guidelines (basic/intermediate/advanced tiers; readable default text size, option to hide background motion, game speed adjustment, progress through text at own pace) https://gameaccessibilityguidelines.com/ ; Microsoft Xbox Accessibility Guidelines https://learn.microsoft.com/gaming/accessibility/guidelines
- **Apply:** the game already has text scale (100/115/130), contrast theme, motion setting, UI scale and an a11y stylesheet. Remaining ideas: verify every state uses shape/text, not colour alone; keep tutorial and toasts readable or re-readable (no auto-dismiss of instructions); expose a game-speed or pause option if a tutorial step is time-sensitive; check focus order in sheets. WCAG-level checks belong to the a11y audit, not here.
- **Risks/cost:** most items are small; any game-speed option touches balance and is out of scope for a pre-release patch.

## 9. Long-session ergonomics (lower-confidence)
- **Solves:** fatigue in sessions of 30+ minutes; players who leave the tab open.
- **Examples:** Eric Guan, "Idle Game Design Principles" (engagement decays; session pacing follows it) https://ericguan.substack.com/p/idle-game-design-principles ; Subpixel "10 rules" (reward active play, always give something to do besides waiting) https://www.patreon.com/Subpixel/posts/10-rules-for-160530914 . Blog-level sources only.
- **Apply:** make idle waiting states legible (a "next event in 12 s" line), keep quiet audio/motion defaults, avoid layout shift while the player is mid-click (the repo already has `*-stability` styles), and save indicators that do not draw attention.
- **Risks/cost:** low; measure with a 30-minute soak in the nightly bot rather than by opinion.

## Suggested priority for PrintEmpire (recommendation only)
1. Toast hygiene and z-index ladder (6) - shared with consistency cleanup, visible on every session.
2. Offline summary clarity (2) - first impression on every return.
3. Idle/blocked reasons on production (5) - answers "why is nothing happening".
4. Next-unlock line (4) - progression visibility with a small UI footprint.
5. Notation consistency check (1) - mostly a test.
6. Sheet/dialog consistency on phones (7) - overlaps `DESIGN-CONSISTENCY.md` task 9.
Items 3 and 8 are content/test work rather than new UI; validate each in a playtest before committing roadmap time.

Sources are cited inline. Search snippets were summarised by the search tool; none of the pages were opened in full, so quotes and claims should be rechecked before being relied on in public documentation.
