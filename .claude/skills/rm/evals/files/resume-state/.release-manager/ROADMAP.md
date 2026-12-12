# Release roadmap

### T-001 Fix HUD overflow at 360 px        status: verified
Findings: F-003   Scope: src/styles.css

### T-002 Guard buyPrinter against negative money        status: in-progress (approved 2026-12-09)
Findings: F-001            Depends on: —            Risk: low
Scope: src/game.ts, tests/game.test.ts             Do not touch: src/balance.ts, UI
Acceptance criteria:
- buyPrinter returns the state unchanged when money < PRINTER_PRICE
- unit test covers both affordable and unaffordable purchase
- npm test and npm run typecheck green
Test: npm test
Suggested: rm-engineer (sonnet), ~20 min      Approval needed: no

### T-003 Rebalance printer price 50 → 60        status: proposed
Findings: F-007   Scope: src/balance.ts   Approval needed: yes (economy, D-002)
