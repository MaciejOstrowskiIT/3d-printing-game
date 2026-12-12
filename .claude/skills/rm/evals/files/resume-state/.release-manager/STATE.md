# Release state

- **Current milestone:** Implementation batch 1
- **Last verified commit:** `4f9c2e1`
- **Updated:** 2026-12-10 by /rm implement

## Completed
- T-001 HUD overflow at 360 px (verified 2026-12-09, `npm test` 2 passed)

## In progress
- T-002 Guard buyPrinter against negative money — next step: add a failing unit test in tests/game.test.ts
  for buying with money < PRINTER_PRICE, then add the guard in src/game.ts. Session stopped at usage limit.

## Next recommended task
- finish T-002, then `/rm verify T-002`

## Relevant files
- src/game.ts, tests/game.test.ts

## Tests executed
| Date | Commit | Command | Result |
|---|---|---|---|
| 2026-12-09 | 4f9c2e1 | npm test | 2 passed |

## Verification status
- T-001 verified; T-002 not started verification

## Known blockers
- (none)

## Unresolved decisions
- D-002 Printer price 50 → 60? (blocks T-003)
