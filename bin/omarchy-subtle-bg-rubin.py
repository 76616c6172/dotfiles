#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["playwright>=1.50,<2", "pillow>=11,<13"]
# ///
"""Offline v28 browser renderer. No browser remains running during playback.

Renders the approved HTML/JS with a seeded, explicitly stepped clock, streams
frames to ffmpeg, checks every encoded frame, and atomically publishes the GIF.
The final 12 seconds (portrait absent) ease the nonperiodic starfield back to
its first frame. Run long jobs via systemd-run --user; progress goes to stdout.
"""
import argparse
import base64
import fcntl
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import time

CYCLE = 112
ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "dotfiles/28-varied-drift-rubin-ascension.html"

INIT = """
window.__wallpaperTime = 0;
Date.now = () => 1700000000000 + window.__wallpaperTime;
performance.now = () => window.__wallpaperTime;
window.requestAnimationFrame = () => 0;
window.cancelAnimationFrame = () => {};
let seed = 28;
Math.random = () => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
};
"""

PREPARE = """async () => {
  await RubinPresence.ready;
  if (RubinPresence.backend !== 'relief mesh' || !gl)
    throw new Error('Offline export requires both approved WebGL passes, not the fallback');
  paused = true;
  RubinPresence.pinned = false;
  RubinPresence.strength = RubinPresence.defaults.strength;
  RubinPresence.motion = RubinPresence.defaults.motion;
  dpr = 1;
  resize(); resizeFX();
  lastSpawn = 0; nextSpawnIn = 8000;
  window.__exportCanvas = document.createElement('canvas');
  __exportCanvas.width = w; __exportCanvas.height = h;
  window.__exportContext = __exportCanvas.getContext('2d');
  window.__firstFrame = document.createElement('canvas');
  __firstFrame.width = w; __firstFrame.height = h;
  return {width:w, height:h, defaults:RubinPresence.defaults, backend:RubinPresence.backend};
}"""

RENDER = """({index, fps, start}) => {
  const t = start + index / fps;
  window.__wallpaperTime = t * 1000;
  sceneSeconds = t;
  // Keep the original frame-based twinkle/drift close to its 60 Hz reference,
  // while drawing/encoding only the requested GIF frame rate.
  const steps = Math.floor((index + 1) * 60 / fps) - Math.floor(index * 60 / fps);
  for (let step = 1; step < steps; step++) {
    updateDeepSpace(); updateFilaments(); updateStars();
    updateHeroes(); updateGlyphs(); updateMeteors();
  }
  armRotation = t * 60 * CORE.rotSpeed;
  needsRender = true;
  frame(t * 1000);
  __exportContext.globalAlpha = 1;
  __exportContext.drawImage(fxCanvas, 0, 0);
  if (index === 0) __firstFrame.getContext('2d').drawImage(__exportCanvas, 0, 0);
  // Only the starfield crossfades: Rick is fully gone by 85 seconds.
  if (t > 100 && start === 0) {
    const u = Math.min(1, (t - 100) / 12);
    __exportContext.globalAlpha = u*u*u*(u*(u*6-15)+10);
    __exportContext.drawImage(__firstFrame, 0, 0);
    __exportContext.globalAlpha = 1;
  }
  return __exportCanvas.toDataURL('image/png').split(',')[1];
}"""


def render(args):
    from PIL import Image, ImageChops
    from playwright.sync_api import sync_playwright

    output = args.output.resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    # Prevent concurrent writers of the same cache, without a time limit.
    with output.with_suffix('.lock').open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if output.exists() and not args.force:
            raise SystemExit(f"Refusing to overwrite {output}; use --force")
        frames = args.frames or CYCLE * args.fps
        if args.start_at + (frames - 1) / args.fps >= CYCLE:
            raise SystemExit('Requested frames extend past the 112-second cycle')
        temporary = output.with_name(f'{output.name}.partial-{os.getpid()}.gif')
        master = output.with_suffix('.render.mkv')
        palette = output.with_suffix('.palette.png')
        log_path = output.with_suffix('.ffmpeg.log')
        started = time.monotonic()
        encoder = None
        first = last = peak = None
        print(f'Rendering {frames} frames, {args.width}x{args.height}, {args.fps}fps -> {output}', flush=True)
        try:
            with log_path.open('w') as error_log, sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=args.chromium, headless=True, args=[
                    '--enable-unsafe-swiftshader', '--disable-dev-shm-usage',
                    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
                ])
                try:
                    page = browser.new_page(viewport={'width': args.width, 'height': args.height}, device_scale_factor=1)
                    page.set_default_timeout(120_000)  # Per operation, NOT a job timeout.
                    errors = []
                    page.on('pageerror', lambda error: errors.append(str(error)))
                    page.add_init_script(INIT)
                    page.goto(PAGE.as_uri(), wait_until='load', timeout=120_000)
                    # Let the prototype's one-shot boot timers finish before stepping.
                    page.wait_for_timeout(1000)
                    print(json.dumps(page.evaluate(PREPARE)), flush=True)
                    encoder = subprocess.Popen([
                        'ffmpeg', '-y', '-hide_banner', '-loglevel', 'warning', '-threads', '2',
                        '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{args.width}x{args.height}',
                        '-r', str(args.fps), '-i', '-', '-c:v', 'ffv1', '-level', '3',
                        '-threads', '2', str(master),
                    ], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=error_log)
                    for index in range(frames):
                        encoded = page.evaluate(RENDER, {'index': index, 'fps': args.fps, 'start': args.start_at})
                        if errors:
                            raise RuntimeError('\n'.join(errors))
                        with Image.open(io.BytesIO(base64.b64decode(encoded))) as image:
                            rgb = image.convert('RGB')
                        if index == 0:
                            first = rgb.copy()
                        if abs(args.start_at + index / args.fps - 45) < .5 / args.fps:
                            peak = rgb.copy()
                        encoder.stdin.write(rgb.tobytes())
                        last = rgb
                        if index % (args.fps * 5) == 0 or index == frames - 1:
                            elapsed = time.monotonic() - started
                            rate = (index + 1) / elapsed
                            eta = (frames - index - 1) / max(rate, .001)
                            print(f'{index+1}/{frames} ({(index+1)/frames:.1%}) | {elapsed:.0f}s elapsed | '
                                  f'{rate:.2f} frames/s | ETA {eta/60:.1f} min', flush=True)
                    encoder.stdin.close()
                    if encoder.wait() != 0:
                        raise RuntimeError(f'ffmpeg encoding failed; see {log_path}')
                finally:
                    browser.close()
            # A single global palette avoids re-quantizing the dark sky differently
            # on every frame. Keep the lossless master if encoding/validation fails.
            print('Building a stable palette from the complete lossless render…', flush=True)
            subprocess.run([
                'ffmpeg', '-y', '-v', 'error', '-threads', '2', '-i', str(master),
                '-vf', 'palettegen=stats_mode=full:reserve_transparent=0',
                '-frames:v', '1', '-update', '1', str(palette),
            ], check=True)
            print('Encoding the 112-second GIF with the global palette…', flush=True)
            subprocess.run([
                'ffmpeg', '-y', '-v', 'error', '-threads', '2', '-i', str(master), '-i', str(palette),
                '-filter_complex_threads', '2', '-lavfi', 'paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle',
                '-gifflags', '+transdiff', '-loop', '0', '-final_delay', str(100 // args.fps), str(temporary),
            ], check=True)
            print('Validating the entire encoded GIF (no time limit)…', flush=True)
            probe = subprocess.run([
                'ffprobe', '-v', 'error', '-count_frames', '-show_entries',
                'stream=width,height,nb_read_frames:format=duration', '-of', 'json', str(temporary),
            ], check=True, capture_output=True, text=True)
            info = json.loads(probe.stdout)
            stream = info['streams'][0]
            duration = float(info['format']['duration'])
            if (stream['width'], stream['height'], int(stream['nb_read_frames'])) != (args.width, args.height, frames):
                raise RuntimeError(f'Wrong encoded dimensions/frame count: {info}')
            if abs(duration - frames / args.fps) > .011:
                raise RuntimeError(f'Wrong duration: {duration}')
            subprocess.run(['ffmpeg', '-v', 'error', '-xerror', '-i', str(temporary), '-f', 'null', '-'], check=True)
            seam = max(high for low, high in ImageChops.difference(first, last).getextrema())
            if args.start_at == 0 and frames == CYCLE * args.fps and seam > 2:
                raise RuntimeError(f'Loop boundary unexpectedly visible: maximum channel difference {seam}')
            first.save(output.with_suffix('.preview.jpg'), quality=90)
            if peak is not None:
                peak.save(output.with_suffix('.peak.png'))
            report = {
                'width': args.width, 'height': args.height, 'fps': args.fps, 'frames': frames,
                'duration': duration, 'presence': .42, 'motion': .50,
                'seam_max_channel_difference': seam,
                'elapsed_seconds': round(time.monotonic() - started, 1),
                'bytes': temporary.stat().st_size, 'page': str(PAGE),
            }
            output.with_suffix('.json').write_text(json.dumps(report, indent=2) + '\n')
            os.replace(temporary, output)
            master.unlink()
            print('DONE ' + json.dumps(report), flush=True)
        finally:
            if encoder is not None and encoder.poll() is None:
                encoder.terminate()
                try:
                    encoder.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    encoder.kill()
                    encoder.wait()
            temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--width', type=int, default=1440)
    parser.add_argument('--height', type=int, default=900)
    parser.add_argument('--fps', type=int, choices=[10, 20, 25, 50], default=25)
    parser.add_argument('--frames', type=int, help='Short preflight only; omitted renders the full cycle')
    parser.add_argument('--start-at', type=float, default=0, help='Preflight start phase in seconds')
    parser.add_argument('--force', action='store_true')
    parser.add_argument('--chromium', default=shutil.which('chromium'))
    args = parser.parse_args()
    if not args.chromium or not shutil.which('ffmpeg') or not shutil.which('ffprobe'):
        parser.error('chromium, ffmpeg and ffprobe are required')
    if not 1 <= args.width <= 7680 or not 1 <= args.height <= 4320:
        parser.error('Invalid render dimensions')
    if args.frames is not None and args.frames < 1:
        parser.error('--frames must be positive')
    if not 0 <= args.start_at < CYCLE:
        parser.error('--start-at must be within the cycle')
    render(args)


if __name__ == '__main__':
    main()
