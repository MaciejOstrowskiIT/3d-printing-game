# Visual stability monitoring

CLS alone misses most problems in interactive apps: `layout-shift` entries within 500 ms of user input are flagged
`hadRecentInput` and excluded from CLS, and a game UI changes constantly after clicks and ticks. Combine four
signals:

1. **LayoutShift observer, all entries** (including `hadRecentInput`), with sources (`entry.sources[].node`).
2. **Bounding-box diffs** of stable anchors (primary buttons, nav, HUD, dialog frame) between two states that
   should not move them.
3. **Layout invariants** checked in the DOM at any moment: no horizontal overflow, no clipped text, no overlapping
   interactive elements, interactive elements inside the viewport, dialog size stable while content updates.
4. **Screenshot comparison** with dynamic regions masked.

`templates/layout-probe.js` implements 1–3 with no dependencies. It runs in Playwright (`page.addInitScript` +
`page.evaluate`) and in the Chrome extension's `javascript_tool`.

## Probe API

```js
__rmProbe.start()                       // begin recording layout shifts (all, with sources)
__rmProbe.snapshot(selectors?)          // bounding boxes of interactive/anchor elements → object
__rmProbe.diff(a, b, {tolerancePx: 1})  // elements that moved/resized beyond tolerance
__rmProbe.invariants({minTarget: 24})   // overflowX, clippedText, overlaps, offscreen, smallTargets
__rmProbe.shifts()                      // recorded shifts: value, hadRecentInput, time, source selectors
```

## Pattern: "button must not move when X happens"

```ts
await page.addInitScript({ path: probePath });
await page.goto(url);
await page.evaluate(() => __rmProbe.start());
const before = await page.evaluate(() => __rmProbe.snapshot(['[data-testid=buy]', 'nav button']));
await page.getByRole('button', { name: /start print/i }).click();
await page.waitForTimeout(600);                      // past transitions; prefer waiting on a state change
const after = await page.evaluate(() => __rmProbe.snapshot(['[data-testid=buy]', 'nav button']));
const moved = await page.evaluate(([a, b]) => __rmProbe.diff(a, b, { tolerancePx: 2 }), [before, after]);
expect(moved).toEqual([]);
```

## Thresholds (configurable in `config.json → visualStability`)

| Setting | Default | Rationale |
|---|---|---|
| `tolerancePx` | 2 | Sub-pixel rounding and font hinting differ across GPUs; 1 px flaps on CI |
| `shiftEntryMax` | 0.01 per entry not caused by the action under test | Matches "barely noticeable"; CLS "good" is 0.1 for a whole page life |
| `settleMs` | 600 | Longest intended transition + one frame; read from CSS `transition-duration` if known |
| `minTarget` | 24 | WCAG 2.2 2.5.8 minimum target size (24×24 CSS px) |
| `clipTolerancePx` | 1 | `scrollWidth > clientWidth + 1` avoids rounding noise |
| screenshot `maxDiffPixelRatio` | 0.002 | Catches a moved button (~0.3% of 1366×768) but tolerates anti-aliasing |

## Avoiding false positives

- Wait for a *state* (`expect(locator).toHaveText`, network idle, a data attribute set by the app), not just time.
- Disable animations for comparisons: `page.emulateMedia({ reducedMotion: 'reduce' })` plus Playwright's
  `animations: 'disabled'` for screenshots; test intended animations separately.
- Mask dynamic values (money, timers, counters, random names) with `mask: [locator]`, or freeze them: inject a
  fixed seed/clock (`page.clock.install()` in Playwright ≥ 1.45) and a deterministic save fixture.
- Overlays/toasts: exclude by selector in `overlaps`, or assert they do not cover interactive elements.
- Responsive changes are intended across breakpoints: compare states at the *same* viewport only.
- Fonts: wait for `document.fonts.ready` before the first snapshot.

## Reporting a layout shift

Include: viewport, steps, which element moved (selector + text), by how much (dx, dy, dw, dh), the triggering
action, `hadRecentInput`, the source node of the shift entry, and a before/after screenshot pair. Acceptance
criterion: the probe diff for those anchors is empty across N=20 repetitions.
