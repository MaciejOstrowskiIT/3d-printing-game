# Bootstrap

Goal: a correct, compact picture of the project and a `.release-manager/` directory, without reading the whole repo.

## Steps

1. `node ${CLAUDE_SKILL_DIR}/scripts/detect-project.mjs > .release-manager/reports/inventory.json` (create the dir
   first with `rm-state.mjs init`). The script reports: languages by file count, package manager, frameworks and
   test tools from manifests, npm scripts, CI workflow files and their triggers/cron, deploy hints (Pages, Vercel,
   Netlify, Docker, Fly…), agent instruction files, docs, design-token hints (CSS custom properties, Tailwind/theme
   files), browser-test configs, git branch/SHA/dirty state.
2. Read the agent instruction files (AGENTS.md, CLAUDE.md, CONTRIBUTING.md) and README sections on architecture,
   testing and deployment. Nothing else yet.
3. Resolve only what the script marked uncertain: which script is the real test command, which URL is staging vs
   production, where the app entry point is (`index.html`, `src/main.*`, router config).
4. Classify environments in `config.json → environments[]` with `kind: local|preview|staging|production` and
   `destructiveTestsAllowed` (true only for local/preview/staging, and only if they have separate data).
5. Inventory **existing QA assets** into `config.json → existingQa` (from the detector's `qa` block, then a quick
   look at each): unit runner + config, e2e/visual/layout/a11y specs and their configs, bot/balance simulations,
   scheduled workflows (what they run, against what), staging pipeline. Every later mode extends these; it does not
   add parallel ones.
6. Record capabilities (below). Record reuse decisions: "use existing Vitest + add Playwright" beats "add Jest".
7. Write `STATE.md` (milestone: Bootstrap complete), list open questions, and print the next command (normally
   `/rm audit`).

Do not modify application code, CI, or dependencies during bootstrap.

## Capabilities

Check, do not assume. Record each as `available | missing | unknown` in `config.json → capabilities`.

| Capability | How to check | If missing |
|---|---|---|
| Browser automation in this session | Chrome extension tools (`mcp__claude-in-chrome__*`), the desktop app's built-in browser tools, or a Playwright MCP server appear in your tool list | UI findings stay `unverified`; suggest installing Playwright (`npx playwright install chromium`) so verification can run as scripts |
| Playwright in the repo | `@playwright/test` in devDependencies, `playwright.config.*` | Recommend adding it in `qa` mode (needs approval: new dependency) |
| Node | `node --version` | Scripts in this skill need Node ≥ 18; fall back to git/grep by hand |
| GitHub CLI | `gh auth status` (prints the account; do not echo tokens) | Draft issues as files only |
| Project subagents | `.claude/agents/rm-*.md` exist | Run `node ${CLAUDE_SKILL_DIR}/scripts/install.mjs --agents-only` or do work inline |
| CI scheduling | `.github/workflows/*` with `schedule:`; self-hosted runner labels in `runs-on` | Nightly mode can generate a workflow; the user enables it |
| Staging environment | docs/workflows mention a staging URL/branch | Nightly/destructive tests stay local only |

## Reuse rules

- Use the existing test runner, assertion style, folder layout, and CI provider.
- If a project already has a balance/simulation harness, extend it instead of writing a bot from scratch.
- Respect the repo's parallel-work conventions (issue labels, draft PRs, "Touches:" lines, file ownership splits).
