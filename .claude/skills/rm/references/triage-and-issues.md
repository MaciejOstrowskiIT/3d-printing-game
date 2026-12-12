# Triage and GitHub issues

## Triage procedure

1. **Group first, read later.** `node ${CLAUDE_SKILL_DIR}/scripts/fingerprint.mjs <inputs…> --out .release-manager/reports/triage-<date>.json`
   accepts Playwright JSON reports, JUnit XML, and JSONL (`{"test","error","stack"?}` per line). It normalizes
   messages (numbers, hex ids, UUIDs, timestamps, paths, line:col, ports) and hashes `test + normalized error +
   top app frame` into a 10-char fingerprint. Output: groups with counts, first/last seen, sample message, tests.
2. **Fetch existing issues once**: `gh issue list --state all --limit 200 --search "rm-fp" --json number,title,state,body > .release-manager/reports/raw/issues.json`
   and re-run the script with `--existing .release-manager/reports/raw/issues.json`. Matches are by the
   `rm-fp:<fingerprint>` marker in the issue body; fall back to near-identical titles only as a *suggested* match.
3. **Classify each group**: product defect · test defect (flaky selector, timing) · environment (runner, network)
   · known/accepted. Flaky = passes on retry with the same seed; still a defect, but of the test or of timing.
4. **Prioritize**: severity × reproducibility × frequency. A deterministic failure with a seed beats a one-off.
5. **Decide per group**: new issue draft · comment on existing issue (new evidence: count, new commit, new
   environment) · reopen if a closed issue's fingerprint recurs on a commit after the fix · no action (env noise,
   explain why).
6. Write `reports/triage-<date>.md`: table of groups and decisions. Drafts go to `reports/issues/<fp>.md`.

Reading one representative failure per group is enough; read more only if they look different.

## Drafts

A new-issue or reopen draft uses the full template below. Keep every heading; write `unknown` rather than
dropping one (Expected behavior is the one most often forgotten). A comment draft on an existing issue needs only:
new occurrences (count, dates, commit), seeds, environment, and the `rm-fp` marker if the issue lacks it.

## Posting (`/rm triage publish`)

Posting/commenting is outward-facing. Do it only when the user authorizes in this conversation or
`config.json → github.autoPublishIssues` is true. Use `gh issue create --body-file` and the repo's labels
(`gh label list` once). Never attach traces or screenshots that might contain personal data or tokens; link CI
artifacts instead (they inherit repo access control).

## Issue template (English)

```
Title: [area] concise symptom (≤ 70 chars)

**Severity:** critical | high | medium | low      **Category:** functional | visual | a11y | performance | security | test-infra
**Affected functionality:** ...
**Environment:** browser/device, viewport, target (local/staging), build
**Commit:** <sha>

### Actual behavior
### Expected behavior
### Reproduction steps
1. ...  (seed: 2026121201, profile: chaos)
### Evidence
- CI run / artifact link, counts (seen 7× in 3 nights, first seen <sha>)
### Acceptance criteria
- [ ] ...
### Suggested investigation areas
- file:line, hypothesis

<!-- rm-fp:<fingerprint> -->
```

Design recommendations and usability findings use a separate label (e.g. `ux-proposal`) and say "Proposal", not
"Bug". `needs-decision` items are not issues for engineers until decided.
