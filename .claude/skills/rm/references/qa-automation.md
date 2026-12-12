# Automated QA

## Principles

- Reuse the existing runner (Vitest/Jest for logic, Playwright/Cypress for browser). Adding Playwright where no
  browser runner exists is reasonable; justify it and get approval (new dependency).
- **Discover before asserting.** Read the code for routes, state shape, actions and rules. Every invariant you
  write cites the source of the rule (file:line or doc). Do not invent selectors, routes, APIs or formulas.
- Locators: `getByRole` / `getByLabel` / `getByText` (exact, from i18n files) → `data-testid` → CSS last.
  If i18n exists, pin the test locale.
- Determinism: fixed seed, fixed clock, fixed save fixture, fixed viewport, reduced motion. Log the seed on failure.
- Pure logic is cheaper to test without a browser. If the core is pure (no DOM), test invariants there first and
  use the browser only for integration and visuals.

## Layers (build in this order; each must pay for itself)

1. **Smoke E2E**: app loads with no console errors and no failed requests; the main screen renders.
2. **Critical journey E2E**: one test per journey from the audit.
3. **Domain invariants** (pure/unit + property-based with seeds).
4. **Visual regression**: a few screens per viewport, masked dynamics (visual-stability.md).
5. **Accessibility**: `@axe-core/playwright` on main screens; fail on new violations (baseline the existing ones in
   a file with ids, not by disabling rules).
6. **Responsive/layout invariants**: the probe at each viewport.
7. **Resilience**: offline/online (`context.setOffline`), reload mid-action, two tabs, rapid repeated clicks,
   storage quota/corruption, slow network (`page.route` delays).
8. **Long-running/soak**: seeded random walk over legal actions for N minutes, checking invariants every K steps
   (nightly.md).

## Console and network monitoring (attach to every browser test)

```ts
const problems: string[] = [];
page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
page.on('pageerror', e => problems.push(`pageerror: ${e.message}`));
page.on('requestfailed', r => problems.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
// afterEach: expect(problems, problems.join('\n')).toEqual([]);  keep an explicit allowlist for known third-party noise
```

## Model-based and randomized testing

- Model = the set of legal actions and their preconditions, taken from the game/app code (e.g. "buy printer
  enabled iff money ≥ price"). A random walker picks a legal action using a seeded PRNG (mulberry32), executes it,
  and checks invariants. On failure, print the seed and the action list so the run replays exactly.
- Two walker profiles: **beginner** (prefers the obvious primary actions, slow) and **experienced** (optimizes,
  uses advanced mechanics, fast). A **chaos** profile adds rapid repeats, reloads and offline toggles.
- Shrink failures by replaying the action list with steps removed (simple delta debugging).

## Simulation/tycoon games: candidate invariants (verify each against the code first)

These are categories to look for in a resource/economy game such as PrintEmpire. They are *questions to answer
from the code*, not assumed rules:

- **Purchases**: buying a machine/upgrade deducts exactly its price once; disabled when unaffordable; rapid double
  click buys once (or twice, if that is the intended behavior and money suffices).
- **Production**: a job starts only with required inputs; inputs are consumed once; finishing yields the defined
  output; progress never exceeds 100% or goes backwards.
- **Materials/inventory**: never negative; consumption equals the recipe; sales remove stock.
- **Money/ledger**: balance changes equal the sum of logged transactions; no NaN/Infinity; formatting of large
  numbers stays readable.
- **Progression**: unlocks happen at the documented thresholds; no lost unlocks after reload.
- **Save/restore**: save → reload → identical state (deep equal, minus timestamps); older save versions migrate;
  corrupted saves are rejected without wiping progress.
- **Offline/session recovery**: offline catch-up equals the simulated result within tolerance and is capped as
  designed; closing mid-job resumes correctly.
- **Concurrent tabs**: two tabs do not double-apply earnings or overwrite each other's saves silently.
- **Long sessions**: memory and tick time stay bounded over an hour of simulated play; no runaway timers.
- **Pacing**: if the project has a balance simulation (bot pacing tests), changes in pacing are reported, never
  silently re-baselined.

## Deliverable per `qa` task

Test files in the project's layout, the command to run them, a run with its summary line, and what is still
uncovered. Do not change app behavior to make a test pass; if the test exposes a defect, record a finding.
