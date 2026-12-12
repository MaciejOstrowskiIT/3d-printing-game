# Gameplay usability (observed in the browser, QA build, en)

Sources: `raw/ux/fresh-{360x800,390x844,1366x768}.json` and screenshots, stage runs, `followup/`. Observations are measured or
seen this session; recommendations are marked R and are subjective.

## Core loop as observed
New game: Play -> a printer already runs by itself (12 pieces/min shown as "Automatic output") -> pieces sell on their own for $5
each -> goal card "Goal 1 of 20: Print 10 figurines" -> hint about pricing/Sales -> goals unlock Sales, Materials, Investments,
Research, orders, then the factory/space stages. Print by hand is secondary: workshop tools level 0 = 0.20 figurines of work per click.

## Measured timings (fresh save, no help from the harness except Print presses)
| Metric | 1366x768 | 360x800 | 390x844 |
|---|---|---|---|
| Title visible | 0.11 s | 0.11 s | 0.11 s |
| Play clicked (1 click) | 0.24 s | 0.24 s | 0.26 s |
| First hint visible | 0.27 s | 0.27 s | 0.26 s |
| First piece printed / first sale / first $ | 3.5 s / 4.0 s / 4.0 s | 5.6 s | 5.6 s |
| Goal 1 reached (10 pieces) | 40.6 s | 50.4 s | 50.3 s |
| Pieces and funds at 78 s | 17 / $85 | 15 / $75 | 15 / $75 |
| First purchase | not reached in 80 s | same | same |
Time to first meaningful action: the first screen needs no input (1 click to start). Time to first reward: about 4 to 6 s
(first piece plus first money), then roughly one piece every 5 s. 10 Print presses over the first 20 s added about 2 pieces.

## Observations
- Progression clarity: good. The goal card always states the target and progress ("0 / 10", "Goal 16 of 20"); the space
  stage shows research cards with "missing: 1,774 compute" and percent. Research tab carries a count badge (7, 8).
- Resource readability: funds show a per-second rate (+$7.80/s), filament shows time left ("for 48 s", auto-buy), stock shows
  /min. Big numbers use K/M suffixes consistently. On phones the Filament auto-buy marker covers the value (F-022) and model
  tiles truncate the stock count (F-027). No NaN/undefined seen anywhere.
- Economy "why did money go down": the Funds panel and gain floats ("+$3.90") show income; spending reasons were not traced
  in this run (unverified).
- Tutorial: a first-launch offer ("Play the tutorial") is on the title screen; the onboarding hint (dismissible) appears at 0.3 s and
  its next hint ("Customers buy figurines automatically...") appears when goal 1 completes. The full tutorial was not played
  here (e2e/debug/tutorial.spec.ts covers it at three sizes).
- Feedback: pieces counter and funds tick; floats appear on gains; toasts group at the top; breakdown notifications go to the
  bell with a red state. Buttons give no measured latency here (not timed).
- Cognitive load: at 360x800 the first screen after Play shows a progress bar, filament chip, goal card, a seasonal
  banner, the Materials card and a hint toast at once (F-026). Mid game on phones: orders card, banner, goal card, 3 to 5
  chips and a notice sit above the production card (F-024).
- Long-session stability (30 s to 80 s only): idle CLS 0.0005 to 0.002; no vertical drift of HUD, dock or goal card at 360/768;
  the chip row narrowed 127 px on desktop as values grew (F-029). Notifications accumulate in the bell (count 1 to 8 in stage
  saves); toasts at the top did not overlap controls in any hit test (controls reachable at 360/390). Memory/perf after an hour:
  not measured.
- Discoverability: Sales and Research are disabled in the phone dock until unlocked (visible but greyed), which signals
  upcoming mechanics; Achievements sit in Menu on phones (menu button shows a red dot when new). Advanced stages (racks,
  asteroid belt) are reached through goals; discovery quality for mid-game mechanics was not measured.
- Keyboard: Print by hand is tabbable first; focus rings are 3 px outlines; Space prints (hint says so).

## Recommendations (subjective, need a decision before work)
- R1 (F-025): the sole instruction "Hold Print or Space" points at the weakest lever (0.2 pieces per press). Either strengthen the
  early manual loop, or reword the hint around the real first goal; a first purchase within ~60 s would give an earlier
  decision. This is an economy change: maintainer call, bot pacing baseline must be reviewed.
- R2 (F-026, F-024): show only the hint and the goal before goal 1; keep event and order banners collapsed on phones.
- R3: log time to first piece/goal/purchase as a number in `e2e/onboarding.spec.ts` so pacing changes are visible in CI.
- R4: add a mid-game keyboard journey (buy, open research) since the fresh-state Tab pass had no enabled buy controls.
