# UI/UX research

Read-only. The output is findings with evidence and acceptance criteria, not redesigns.

## Evidence levels

1. **Observed**: screenshot, accessibility snapshot, or probe output captured this session (state the viewport,
   URL, app state, and how you got there).
2. **Measured**: numbers from DOM/probe (`templates/layout-probe.js`), axe-core, Lighthouse, timings.
3. **Code-inferred**: read from components/CSS without rendering. Label the finding `unverified` and give the
   step that would verify it.

Never describe what a screen "looks like" from code alone.

## Procedure

1. **Map** the information architecture: screens/panels, navigation model, primary actions per screen. Use the
   router/components folder, not guesses.
2. **Pick journeys**: first-run, core loop, a mid-game/power-user task, settings/save, an error path.
3. **Walk each journey** at three viewports (360×800, 768×1024, 1366×768; plus the project's own breakpoints).
   Capture a screenshot per step only where something is wrong or worth comparing. Prefer accessibility snapshots
   (`read_page` or Playwright `ariaSnapshot`) over screenshots: smaller and they show roles/labels.
4. **Inject the layout probe** before and after state changes (visual-stability.md).
5. **Keyboard pass**: Tab through the main screen; focus visible? order logical? traps? Esc closes dialogs?
6. **Automated a11y**: axe-core via Playwright if available; record violations by rule id and count.
7. **Compare** with 1–3 reference products only when a question needs it (e.g. "how do comparable idle/tycoon
   games show offline earnings?"). Note it as `recommendation`, never as a defect.

## Checklist

General: information architecture · visual hierarchy · navigation · typography scale and consistency · color use
and contrast (WCAG 2.2 1.4.3 / 1.4.11) · spacing rhythm · component consistency (same thing looks/behaves the
same) · responsive layouts · interaction feedback (press, hover, success, failure) · loading / empty / error /
disabled states · keyboard navigation (2.1.1, 2.4.7, 2.4.11) · target size (2.5.8) · onboarding · journey
friction (steps, dead ends) · cognitive load (simultaneous choices, numbers on screen) · animation consistency and
`prefers-reduced-motion` · perceived performance · layout stability.

Games, additionally: core loop clarity (can a new player state what to do next?) · time to first meaningful
action · time to first reward · progression clarity (what unlocks next and how far away) · resource presentation
(units, rates, deltas, big-number formatting) · economy readability (why did money go down?) · tutorial
effectiveness (skippable, resumable, does it match the real UI) · player feedback for every action · long-session
usability (notification fatigue, clutter growth, perf after an hour) · discoverability of advanced mechanics.

Measure where possible: "first meaningful action at 14 s, 3 clicks" beats "onboarding is slow". A scripted
Playwright run with timestamps is the cheap way to get these numbers repeatably.

## Classification

| Status | Example |
|---|---|
| verified-defect | Button does nothing; value displayed differs from state |
| verified-visual | Text clipped at 360 px, screenshot attached |
| a11y-violation | Icon button without accessible name (4.1.2), measured contrast 2.9:1 |
| usability | New players miss the research tab (observed path, no data on frequency) |
| recommendation | Group the HUD resources by type |
| needs-decision | Should offline earnings be capped? (economy) |

## Compact finding format

When findings go into a chat reply, use one table so each row still carries the required fields:

| id | finding | status | severity | screen / file | evidence | acceptance criteria |
|---|---|---|---|---|---|---|

## Finding acceptance criteria — make them testable

- "At 360×800, no element in `.hud` overflows horizontally (probe `overflowX` empty)."
- "Every interactive element in the shop has an accessible name (axe `button-name`: 0)."
- "Buying a printer shows feedback within 100 ms and the balance updates in the same frame."
