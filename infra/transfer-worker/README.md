# Save transfer worker

A tiny Cloudflare Worker (free plan is enough) behind "Transfer to another device" in the Save dialog (issue #365).
One device uploads its save and gets a short code such as `K7F-9QX`; another device types the code within
**30 minutes** and loads the save through the usual import (including the save-conflict dialog).

```
device A --POST save JSON--> worker --> KV (expires after 30 min) --> {code}
device B --GET /K7F9QX-----> worker --> save JSON --> importSave() in the game
```

## Setup (once)

1. **Deploy.**
   ```sh
   cd infra/transfer-worker
   npx wrangler login
   npx wrangler kv namespace create SAVES   # paste the printed id into wrangler.toml ([[kv_namespaces]] id)
   npx wrangler deploy                      # prints https://drukarnia-transfer.<you>.workers.dev
   ```
2. **Point the game at it.** Repository → Settings → Secrets and variables → Actions → Variables: add
   `TRANSFER_ENDPOINT` with the worker URL, then re-run the deploy workflow (the build reads it as
   `VITE_TRANSFER_ENDPOINT`). **Without it the transfer section is hidden** and the dialog works as before
   (long code and file).
3. Edit `ALLOWED_ORIGINS` in `wrangler.toml` if the game is served from other domains (see "Allowed origins" below), then deploy again.

## What it does

- `POST /` with the save JSON (under 256 KB, an object with a numeric `total` and a `done` array) → `201
  {code, expiresAt}`. The save is stored in KV with `expirationTtl` 1800 s; a code never overwrites a live one.
- `GET /<code>` → `200` with the save JSON, or `404` when the code is unknown or expired. Case, spaces and dashes
  are ignored. The code stays valid until it expires, so a load that failed half-way can be retried.
- Codes: 6 characters from `23456789ABCDEFGHJKMNPQRSTUVWXYZ` (no `0 O 1 I L`), about 887 million combinations.
  Shared with the game in `src/platform/transferCode.ts`.
- Rejects other origins (CORS), more than 5 uploads or 20 lookups per minute per IP (guessing a live code is
  hopeless at that pace), anything malformed or too big.
- Nothing else is stored: no IP, no account, no log of codes. The save itself is the player's own game state.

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

`npm test` covers the handler (`tests/transferWorker.test.ts`, logic in `src/handler.ts`). Manual:
```sh
npx wrangler dev --var ALLOWED_ORIGINS:     # local KV; empty list = any origin, so curl and localhost work
curl -X POST localhost:8787 -H 'Content-Type: application/json' -d '{"total":1,"done":[]}'
curl localhost:8787/<code>
# the game against it:
VITE_TRANSFER_ENDPOINT=http://localhost:8787 npm run dev
```
