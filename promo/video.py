"""Preview videos for portals, recorded from the real build in headless Chromium.

CrazyGames: 15-20 s, no sound, no fast-forward, the cover as the opening frame,
landscape 1920x1080 and portrait 1080x1620.
Poki animated thumbnail: 1080x1080 .mp4, 50+ fps, 4-6 s, muted, max 100 MB; it starts from the static
thumbnail (cover-poki) and loops back to it.

    npm run build && npx vite-node promo/snapshots.ts
    python3 promo/video.py             # -> promo/out/video-landscape.mp4, video-portrait.mp4, thumb-poki.mp4/.webp
    python3 promo/video.py poki        # only the Poki thumbnail (also: landscape, portrait)
"""
import base64, pathlib, re, shutil, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from render import OUT, ROOT, cover, open_game, serve, vite_dev  # noqa: E402

COVER_SECONDS = 1.5
FPS = 30


class Recorder:
    """Collects screencast frames (JPEG + timestamp) from Chrome DevTools while the page plays in real time."""

    def __init__(self, page, width: int, height: int, folder: pathlib.Path):
        self.frames: list[tuple[float, pathlib.Path]] = []
        self.folder = folder
        self.cdp = page.context.new_cdp_session(page)
        self.cdp.on('Page.screencastFrame', self._frame)
        self.cdp.send('Page.startScreencast', {'format': 'jpeg', 'quality': 92, 'maxWidth': width, 'maxHeight': height})

    def _frame(self, ev):
        path = self.folder / f'{len(self.frames):05d}.jpg'
        path.write_bytes(base64.b64decode(ev['data']))
        self.frames.append((ev['metadata']['timestamp'], path))
        try:
            self.cdp.send('Page.screencastFrameAck', {'sessionId': ev['sessionId']})
        except Exception:
            pass  # a late frame can arrive after the page has closed

    def stop(self):
        self.cdp.send('Page.stopScreencast')


def tap(page, selector: str):
    """Clicks only if the element is there and enabled, so a script never stalls on a disabled button."""
    el = page.locator(selector).first
    if el.count() and el.is_visible() and el.is_enabled():
        el.click(timeout=1000)


def buy(page, name: str):
    """Clicks the buy button of a shop item if it is affordable."""
    btn = page.locator('.item', has=page.locator('b', has_text=re.compile(f'^{name}'))).locator('button.buy.ok').first
    if btn.count():
        btn.click()


def play(page, seconds: float, print_btn: str, every=0.18, actions=None):
    """Clicks the print button like a player would, with shop actions at given times (seconds into the clip)."""
    actions = dict(actions or {})
    start = time.monotonic()
    while (t := time.monotonic() - start) < seconds:
        for at in [a for a in actions if a <= t]:
            actions.pop(at)(page)
        tap(page, print_btn)
        page.wait_for_timeout(every * 1000)


def segments(print_btn: str, tab_click=None):
    """Three short clips at real speed: garage, factory floor, asteroid belt."""
    return [
        ('garage', {'zl': 900, 'fil': 4000}, 6.0, lambda p: play(p, 6.0, print_btn, actions={
            1.0: lambda p: buy(p, 'Auto printer'), 2.2: lambda p: buy(p, 'Auto printer'),
            3.4: lambda p: buy(p, 'Auto printer'), 4.6: lambda p: buy(p, 'Auto printer')})),
        ('factory', {'zl': 160000, 'col': 3}, 5.5, lambda p: play(p, 5.5, print_btn, actions={
            1.0: lambda p: tap(p, '.colors button:nth-of-type(3)'), 2.5: lambda p: buy(p, 'Printer farm')})),
        ('space', {}, 4.5, lambda p: play(p, 4.5, '.no-print', actions={
            0.8: lambda p: buy(p, 'Mining drone'), 2.2: lambda p: buy(p, 'Mining drone')})),
    ]


def record(browser, base: str, layout: dict, work: pathlib.Path):
    """Records all segments for one layout; returns [(timestamp, frame)] lists, one per segment."""
    clips = []
    for state, patch, seconds, script in segments(layout['print']):
        ctx, page = open_game(browser, base, state, size=layout['viewport'], scale=layout['scale'], patch=patch)
        page.wait_for_timeout(700)  # title screen fade
        folder = work / f'{layout["name"]}-{state}'
        folder.mkdir()
        rec = Recorder(page, *layout['size'], folder)
        script(page)
        rec.stop()
        ctx.close()
        clips.append((rec.frames, seconds))
    return clips


def frame_list(clips, listfile: pathlib.Path) -> pathlib.Path:
    """Writes an ffmpeg concat list that shows each screencast frame for its real duration."""
    lines = []
    for frames, seconds in clips:
        if not frames:
            continue
        t0 = frames[0][0]
        frames = [f for f in frames if f[0] < t0 + seconds]  # real time only: trim, never speed up
        for i, (ts, path) in enumerate(frames):
            end = frames[i + 1][0] if i + 1 < len(frames) else t0 + seconds
            lines += [f"file '{path}'", f'duration {max(end - ts, 0.001):.4f}']
    lines.append(lines[-2])  # concat demuxer needs the last file repeated
    listfile.write_text('\n'.join(lines) + '\n')
    return listfile


def encode(cover_png: pathlib.Path, clips, size, out: pathlib.Path, work: pathlib.Path):
    """Cover still, then the gameplay frames with their real durations, joined into one H.264 file.
    The cover is a separate input of the concat filter, so a size or pixel-format change cannot drop it."""
    listfile = frame_list(clips, work / f'{out.stem}.txt')
    w, h = size
    fit = f'scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=#1e2128,fps={FPS},format=yuv420p,setsar=1'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error',
                    '-loop', '1', '-t', str(COVER_SECONDS), '-i', str(cover_png),
                    '-f', 'concat', '-safe', '0', '-i', str(listfile),
                    '-filter_complex', f'[0:v]{fit}[c];[1:v]{fit}[g];[c][g]concat=n=2:v=1:a=0[v]', '-map', '[v]',
                    '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-movflags', '+faststart', str(out)], check=True)


# Poki animated thumbnail. The square crop is the sidebar of the factory state (factory floor, printed count, the
# speed-up button being clicked); the rest of the UI is left out, as Poki asks. Timeline:
# cover | fade | gameplay | fade | cover, so the first and the last frame are the static thumbnail and the loop has no jump.
THUMB = {'size': 1080, 'fps': 60, 'seconds': 5.0, 'fade': 0.5, 'hold': 0.05,
         'viewport': (900, 480), 'scale': 3, 'state': 'factory', 'patch': {'col': 2}}  # red, like the printer on the cover


def record_thumb(browser, base: str, work: pathlib.Path):
    """Records the factory sidebar in real time; returns (frames, seconds, crop) with the crop in device pixels."""
    seconds = THUMB['seconds'] - 2 * THUMB['hold']  # gameplay, both fades included
    ctx, page = open_game(browser, base, THUMB['state'], size=THUMB['viewport'], scale=THUMB['scale'], patch=THUMB['patch'])
    page.wait_for_timeout(700)  # title screen fade
    box = page.evaluate("""() => {
      const r = s => document.querySelector(s).getBoundingClientRect();
      const brand = r('.side .brand'), btn = r('.side .pbtn');
      return { x: brand.left, y: brand.top, w: brand.width, h: btn.bottom - brand.top,
               bg: getComputedStyle(document.querySelector('.side')).backgroundColor };
    }""")
    folder = work / 'thumb-poki'
    folder.mkdir()
    w, h = THUMB['viewport']
    rec = Recorder(page, w * THUMB['scale'], h * THUMB['scale'], folder)
    play(page, seconds + 0.3, '.side .pbtn')
    rec.stop()
    ctx.close()
    # The cards with a margin (a smaller one below the button, where the next card starts), in device pixels;
    # padded to a square with the sidebar colour.
    k, m, mb = THUMB['scale'], 12, 5
    w, h = box['w'] + 2 * m, box['h'] + m + mb
    crop = {'x': round((box['x'] - m) * k), 'y': round((box['y'] - m) * k),
            'w': round(w * k), 'h': round(h * k), 'side': round(max(w, h) * k)}
    crop['bg'] = '0x' + ''.join(f'{int(v):02x}' for v in re.findall(r'\d+', box['bg'])[:3])
    return rec.frames, seconds, crop


def encode_thumb(cover_png: pathlib.Path, frames, seconds: float, crop: dict, out: pathlib.Path, work: pathlib.Path):
    """Cover -> crossfade -> gameplay -> crossfade -> cover as 60 fps H.264 (what Poki takes), plus an animated WebP
    copy for places that want an image (30 fps is enough there: the game animates at 20 fps, see src/ui/frameCap.ts)."""
    listfile = frame_list([(frames, seconds)], work / f'{out.stem}.txt')
    s, fps, fade, hold = THUMB['size'], THUMB['fps'], THUMB['fade'], THUMB['hold']
    # Every input goes to TV-range yuv420p before the fades (the screencast JPEGs are full range), so xfade never
    # mixes ranges and the file plays the same everywhere.
    still = f'scale={s}:{s}:out_range=tv,fps={fps},format=yuv420p,setsar=1'
    game = (f"crop={crop['w']}:{crop['h']}:{crop['x']}:{crop['y']},"
            f"pad={crop['side']}:{crop['side']}:(ow-iw)/2:(oh-ih)/2:color={crop['bg']},"
            f'scale={s}:{s}:flags=lanczos:out_range=tv,fps={fps},format=yuv420p,setsar=1,trim=duration={seconds},setpts=PTS-STARTPTS')
    graph = (f'[0:v]{still}[a];[1:v]{game}[g];[2:v]{still}[b];'
             f'[a][g]xfade=transition=fade:duration={fade}:offset={hold}[ag];'
             f'[ag][b]xfade=transition=fade:duration={fade}:offset={hold + seconds - fade},'
             f"trim=duration={THUMB['seconds']}[v]")
    cover_in = ['-loop', '1', '-t', str(hold + fade + 0.1), '-i', str(cover_png)]
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *cover_in,
                    '-f', 'concat', '-safe', '0', '-i', str(listfile), *cover_in,
                    '-filter_complex', graph, '-map', '[v]', '-r', str(fps),
                    # The closing cover still starts a keyframe at the same quantizer as the opening one, so both
                    # decode alike and the loop point does not flicker.
                    '-force_key_frames', f"0,{THUMB['seconds'] - hold:.3f}", '-x264-params', 'mbtree=0',
                    '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', '18', '-movflags', '+faststart', str(out)], check=True)
    webp(out, out.with_suffix('.webp'))


def webp(mp4: pathlib.Path, out: pathlib.Path, fps=30):
    """Animated WebP copy of the thumbnail, looping forever. Written with Pillow: ffmpeg's libwebp_anim leaves faint
    ghosts of the cover in the background after the fade (it keeps near-identical pixels from older frames)."""
    from PIL import Image  # pip install pillow
    s = THUMB['size']
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', str(mp4), '-vf', f'fps={fps}', '-f', 'rawvideo',
                          '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
    n = s * s * 3
    frames = [Image.frombytes('RGB', (s, s), raw[i:i + n]) for i in range(0, len(raw) - n + 1, n)]
    frames[0].save(out, save_all=True, append_images=frames[1:], duration=1000 / fps, loop=0, quality=80, method=4,
                   minimize_size=False, allow_mixed=False, kmin=9, kmax=17)


LAYOUTS = [
    {'name': 'landscape', 'viewport': (1600, 900), 'scale': 1.2, 'size': (1920, 1080), 'print': '.side .pbtn', 'cover': 'landscape', 'cover_scale': 1.0},
    {'name': 'portrait', 'viewport': (480, 720), 'scale': 2.25, 'size': (1080, 1620), 'print': '.dock .pbtn', 'cover': 'portrait', 'cover_scale': 1.35},
]


def main():
    OUT.mkdir(exist_ok=True)
    only = sys.argv[1:] or [lay['name'] for lay in LAYOUTS] + ['poki']
    layouts = [lay for lay in LAYOUTS if lay['name'] in only]
    game = serve(ROOT / 'dist')
    work = pathlib.Path(tempfile.mkdtemp(prefix='promo-video-'))
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            proc, dev = vite_dev()
            try:
                for lay in layouts:
                    cover(browser, dev, lay['cover'], scale=lay['cover_scale'], out=work / f'cover-{lay["name"]}.png')
                if 'poki' in only:  # cover-poki is 1024x1024; this scale makes it exactly the thumbnail size
                    cover(browser, dev, 'poki', scale=THUMB['size'] / 1024, out=work / 'cover-poki.png')
            finally:
                proc.kill()
            if 'poki' in only:
                rec_browser = p.chromium.launch(args=[f'--force-device-scale-factor={THUMB["scale"]}'])
                frames, seconds, crop = record_thumb(rec_browser, game, work)
                rec_browser.close()
                encode_thumb(work / 'cover-poki.png', frames, seconds, crop, OUT / 'thumb-poki.mp4', work)
            for lay in layouts:
                # Headless screencast frames come at CSS-pixel size unless the device scale is forced at launch.
                rec_browser = p.chromium.launch(args=[f'--force-device-scale-factor={lay["scale"]}'])
                clips = record(rec_browser, game, lay, work)
                rec_browser.close()
                encode(work / f'cover-{lay["name"]}.png', clips, lay['size'], OUT / f'video-{lay["name"]}.mp4', work)
            browser.close()
    finally:
        shutil.rmtree(work, ignore_errors=True)
    print('written to', OUT)


if __name__ == '__main__':
    sys.exit(main())
