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
3. Edit `ALLOWED_ORIGINS` in `wrangler.toml` if the game is served from other domains (portal domains are included).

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

## Local test

`npm test` covers the handler (`tests/transferWorker.test.ts`, logic in `src/handler.ts`). Manual:
```sh
npx wrangler dev --var ALLOWED_ORIGINS:     # local KV; empty list = any origin, so curl and localhost work
curl -X POST localhost:8787 -H 'Content-Type: application/json' -d '{"total":1,"done":[]}'
curl localhost:8787/<code>
# the game against it:
VITE_TRANSFER_ENDPOINT=http://localhost:8787 npm run dev
```
