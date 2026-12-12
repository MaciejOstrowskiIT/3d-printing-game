# Release audit (read-only)

The audit is read-only for application code. You may write only inside `.release-manager/`. You may run the
project's own build/test/lint commands if they do not write outside ignored build directories. Finish with
`git status --porcelain` and confirm nothing outside `.release-manager/` changed; if something did (e.g. a test
updated a snapshot), revert only that generated change and report it.

## Order (cheapest signal first)

1. **Health**: build, typecheck, unit tests, lint — the repo's commands, terse output. Red here is a top finding.
2. **Critical journeys**: list the 3–8 journeys that must work (from README/product docs/code entry points). For
   each: is there an automated test? Where? Does it cover the failure paths?
3. **Data integrity**: persistence (localStorage/IndexedDB/DB), save versioning and migrations, validation of
   loaded data, offline/catch-up logic, concurrent writers (two tabs), money/resource arithmetic (floating point,
   negative balances, overflow).
4. **Security** (proportionate to the app): secrets in repo/history (`git grep -I -n -E "(api[_-]?key|secret|token)\s*[:=]"`
   on tracked files, excluding lockfiles), dependency advisories (`npm audit --omit=dev` or equivalent, summary
   only), XSS sinks (`innerHTML`, `dangerouslySetInnerHTML`, `eval`, `new Function`), postMessage handlers
   without origin checks, CSP/headers on the deployed host, third-party scripts, client-side trust (cheatable
   values that matter only if there is server-side value: leaderboards, purchases). Mark anything not exploited
   or confirmed as `unverified`.
5. **Accessibility & responsiveness**: delegate the method to ux-research.md; in an audit, a sample of the main
   screens at 360×800, 768×1024, 1366×768 is enough.
6. **Performance & stability**: bundle size (build output), main-thread cost of the tick/render loop, memory growth
   over a long session, layout stability (visual-stability.md).
7. **Release mechanics**: CI required checks, deployment pipeline, rollback path, environment separation, analytics
   / error reporting off in staging, versioning, changelog.

## Finding format (AUDIT.md)

```
### F-012 [severity] short title
Status: verified-defect | verified-visual | a11y-violation | usability | recommendation | needs-decision | unverified
Area: ...            Screens/files: ...            Commit: <sha>
Evidence: <command + result line | screenshot path | probe output | file:line>
User impact: ...
Recommendation: ...
Acceptance criteria: measurable, testable
```

Severity: **critical** (data loss, crash, security exposure, blocks a critical journey), **high** (critical journey
degraded, wrong money/resource values, a11y blocker), **medium** (non-critical feature broken, noticeable layout
issue), **low** (polish). Severity is about user impact, independent of status: an `unverified` critical is
still worth listing first, clearly labelled.

## Output

- `AUDIT.md`: findings grouped by status, sorted by severity. A short "Evidence gaps" section listing what could not
  be checked and why (no browser, no staging URL, tests not runnable).
- `ROADMAP.md`: proposed tasks (status `proposed`), each linked to finding ids. Use planning.md format.
- `STATE.md` updated; next command usually `/rm plan` or `/rm ux`.
