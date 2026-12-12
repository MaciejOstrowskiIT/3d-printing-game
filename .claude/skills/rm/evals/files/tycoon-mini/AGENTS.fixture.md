# Notes for agents
- Branch per feature from `main`; PRs need green `npm test` and `npm run typecheck`.
- Balance numbers live in `src/balance.ts`. Do not change them without the maintainer's approval.
- `main` auto-deploys to production (https://tycoon-mini.example) via `.github/workflows/deploy.yml`.
- Staging: https://staging.tycoon-mini.example (branch `staging`).
