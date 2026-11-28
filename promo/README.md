# Promo assets

Covers, screenshots and preview videos for portal submissions, generated from the real game so they stay in sync with the art.

```sh
pip install playwright pillow && playwright install chromium   # once; ffmpeg must be on PATH
npm run promo                                                # -> promo/out/ (git-ignored)
python3 promo/video.py poki                                  # only the Poki animated thumbnail (needs npm run build)
```

| File | Size | Where |
|---|---|---|
| `cover-landscape.png` | 1920×1080 | CrazyGames landscape cover |
| `cover-portrait.png` | 800×1200 | CrazyGames portrait cover |
| `cover-square.png` | 800×800 | CrazyGames square cover |
| `cover-poki.png` | 1024×1024 | Poki thumbnail (no text, full bleed) |
| `cover-icon512.png` | 512×512 | app icon, itch.io, social |
| `video-landscape.mp4` | 1920×1080, ~17 s | CrazyGames landscape preview |
| `video-portrait.mp4` | 1080×1620, ~17 s | CrazyGames portrait preview |
| `thumb-poki.mp4` | 1080×1080, 5 s, 60 fps, ~1.4 MB | Poki animated thumbnail (loops) |
| `thumb-poki.webp` | 1080×1080, 5 s, 30 fps, ~2.4 MB | the same as an animated WebP (loops forever) |
| `screenshot-*.png` | 1920×1080, mobile 1170×2532 | store pages, itch.io |

How it works:
- `snapshots.ts` plays the game with the balance bot and saves states at key moments into `states/` (committed).
- `covers.html` + `covers.ts` compose covers from the game's own SVG art (printer close-up, isometric factory floor).
- `render.py` loads states into the built game and screenshots it, then screenshots each cover.
- `video.py` records real-time gameplay (no fast-forward, no sound, cover as the first frame) via the Chrome screencast and encodes H.264 with ffmpeg.
- The Poki thumbnail (`video.py poki`) starts on the static Poki cover, crossfades into the `factory` state's sidebar (factory floor, printed count, the speed-up button being clicked, recorded in real time at 3× device scale) and crossfades back to the cover, so the first and last frames match and the loop has no jump. The WebP copy is written with Pillow (ffmpeg's WebP encoder left ghosts of the cover after the fade).

Cover rules followed: CrazyGames allows only the game title as text and no icons or store logos; Poki wants a square, full-bleed image without text, borders or rounded corners.
Poki animated thumbnail ([Poki docs, "Your game page"](https://developers.poki.com/guide/your-game-page), checked 2026-11): .mp4, 1:1, 1080×1080 or more, 50 fps or more, 4 to 6 s, muted, max 100 MB, gameplay with minimal text and UI, starting from the static artwork; needed before global release. Poki takes the .mp4; the WebP is for places that want an image.
Store texts: `listing.md`.
