# Bug report worker

A tiny Cloudflare Worker (free plan is enough) that turns in-game bug reports into GitHub issues labelled
`bug-report` in the **private** repo `MaciejOstrowskiIT/3d-printing-game-reports`. The GitHub token stays in the
worker, so it never ends up in the public game build.

```
game (Report a bug) --POST JSON / multipart--> worker --GitHub API--> attachment (optional) + issue in the private reports repo
                                                                        |
                                                maintainer reviews it --+--> clean issue in the public repo (if it is a real bug)
```

Player reports are never published automatically. The maintainer reads them in the private repo (GitHub UI, mobile
notifications) and writes a real bug up as a new issue in the public repo, linking the private one. GitHub cannot
transfer an issue from a private to a public repo, and rewriting it also drops anything personal a player typed.

## Setup (once)

1. **Private repo.** Create `3d-printing-game-reports` (private) and the label `bug-report` in it. Another repo works
   too: change `GITHUB_REPO` in `wrangler.toml`.
2. **Token.** GitHub → Settings → Developer settings → Fine-grained tokens. Resource owner: you, **only the private
   reports repo**, permissions **Issues: Read and write** and **Contents: Read and write** (needed to upload optional
   screenshot attachments under `attachments/`), nothing else. Set a calendar reminder for its expiry.
   *(Upgrading an older deployment whose token only had `Issues: Read and write`: add `Contents: Read and write` to the
   fine-grained token—or create a new one and run `npx wrangler secret put GITHUB_TOKEN`—and redeploy the worker with
   `npx wrangler deploy`.)*
3. **Daily counter.** `npx wrangler kv namespace create REPORTS` and paste the printed id over
   `REPLACE_WITH_KV_NAMESPACE_ID` in `wrangler.toml`. (Without the namespace there is no daily cap; remove the
   `[[kv_namespaces]]` block then, a placeholder id does not deploy.)
4. **Deploy.**
   ```sh
   cd infra/report-worker
   npx wrangler login
   npx wrangler secret put GITHUB_TOKEN     # paste the token
   npx wrangler deploy                      # prints https://drukarnia-report.<you>.workers.dev
   ```
   Send one test report from the game and check that it lands in the private repo.
5. **Point the game at it.** Repository → Settings → Secrets and variables → Actions → Variables: add
   `REPORT_ENDPOINT` with the worker URL, then re-run the deploy workflow (the build reads it as
   `VITE_REPORT_ENDPOINT`). Without it the game falls back to an Umami event.
6. Edit `ALLOWED_ORIGINS` in `wrangler.toml` if the game is served from other domains (portal domains are included).

## What it does

- Accepts `POST` JSON `{description, lang, build, min, line, goal, phase, view, at}`, body under 4 KB, text 10–600 chars.
- Accepts `POST` `multipart/form-data` when a screenshot is attached: `report` (the same JSON, still capped at 4 KB) plus
  optional `image` (capped separately at 400 KB, verified by magic bytes for WebP, JPEG or PNG). Valid images are
  committed to `attachments/<YYYY-MM-DD>-<id>.<ext>` in the private reports repo via the GitHub Contents API and
  embedded in the issue body (`?raw=true` blob URL so GitHub renders them inside the private repo).
- Rejects other origins (CORS), more than 3 requests per minute per IP, anything malformed.
- **Daily cap:** at most `DAILY_LIMIT` reports per UTC day across all players (default 50), counted in the `REPORTS`
  KV namespace under `reports:YYYY-MM-DD` (each key expires after 2 days). Over the cap the worker answers `429`
  before calling GitHub; only reports GitHub accepted are counted. KV is not atomic, so a burst can land a few reports
  over the cap. No `REPORTS` binding (or a KV error) means no cap. Logic in `src/dailyCap.ts`.
- Writes the text into a code fence, so a player cannot inject markdown, links or `@mentions` into the issue.
- Moderates the text with Llama Guard on Workers AI (free tier, `[ai]` binding in `wrangler.toml`, no key needed) before opening the issue, as a junk filter (nothing is published automatically, so a miss is not a privacy risk): unsafe reports (hate, harassment, threats, sexual or violent content) get `422` and never reach GitHub. Llama Guard misses plain vulgar insults (and is weak at Polish), so a short PL/EN word filter (`src/profanity.ts`: diacritics, leetspeak and repeated letters normalized) runs first and also answers `422`. It fails open: without the binding, or on an error or timeout (4 s), the report goes through. Deploy again with `npx wrangler deploy` to pick up the binding.
- Answers only `202`/`4xx`/`502`, never GitHub's response.

## Allowed origins

`ALLOWED_ORIGINS` in `wrangler.toml` is the list of browser origins that may call the worker (CORS; the rate limit
is the real guard, any non-browser client can fake `Origin`). Entries are exact origins (scheme, host and port must
match) or `*.domain` for any subdomain of a portal. Our own domain is listed explicitly, never as a wildcard.

| Where the game runs | Origin |
| --- | --- |
| Production | `https://printempire.eu`, `https://www.printempire.eu` (the `www` host redirects, listed in case a page loads there) |
| Portals | `*.crazygames.com`, `*.poki.com`, `*.poki-gdn.com` |
| Staging (`staging.printempire.eu`) | none: staging builds have no worker endpoints (`staging.yml` sets no `VITE_*_ENDPOINT`) |

The old `https://maciejostrowskiit.github.io/3d-printing-game/` address answers `301` to `https://printempire.eu/`, so
the game never runs on that origin any more and it is not listed. `tests/workerOrigins.test.ts` reads the list from
`wrangler.toml` and checks it.

**A change to `wrangler.toml` does nothing until the worker is redeployed by hand** (no CI job deploys it):
`npx wrangler deploy` in this folder. Then check the preflight from the live origin:
```sh
curl -si -X OPTIONS <worker-url> -H 'Origin: https://printempire.eu' -H 'Access-Control-Request-Method: POST'
# expect: Access-Control-Allow-Origin: https://printempire.eu
```
## Local test

`npm test` covers the handler (`tests/reportWorker.test.ts`). Manual:
```sh
npx wrangler dev
curl -X POST localhost:8787 -H 'Content-Type: application/json' -d '{"description":"test report from curl"}'
```
(This opens a real issue. Use a throwaway private repo in `GITHUB_REPO` via `.dev.vars` while testing.)
