"""Dev tool: draws the app icons: a pixel sunset over a road, and the car
from the car sheet (assets/car/peugeot405.*) seen from straight behind.

Run from the project root:  python3 tools/make-icons.py
Writes assets/icon-192.png, assets/icon-512.png, assets/icon-maskable-512.png
and assets/apple-touch-icon.png. Needs Pillow (pip install pillow).
Run it again after packing a new car sheet (tools/pack-car-sheet.py).
"""
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CAR = ROOT / 'assets' / 'car' / 'peugeot405'

SKY = [(0x1a, 0x00, 0x33), (0xcc, 0x00, 0x66), (0xff, 0x99, 0x33)]
SUN = (0xff, 0xcc, 0x66)
ROAD = (0x33, 0x33, 0x33)
GRASS = (0x00, 0x66, 0x33)


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def draw_icon(size, safe=1.0):
    """The scene in pixel art on a 64x64 grid, doubled, with the car at full
    sheet resolution on top (128x128), scaled up. `safe` shrinks the motif
    for maskable icons (Android may crop to a circle)."""
    g = 64
    img = Image.new('RGB', (g, g))
    px = img.load()
    horizon = 40
    for y in range(g):
        for x in range(g):
            if y < horizon:
                t = y / horizon
                c = lerp(SKY[0], SKY[1], t / 0.62) if t < 0.62 else lerp(SKY[1], SKY[2], (t - 0.62) / 0.38)
            else:
                c = GRASS if (y // 2) % 2 == 0 else (0x00, 0x99, 0x44)
            px[x, y] = c
    # Sun with stripes
    cx, cy, r = 32, 30, 15
    for y in range(cy - r, horizon):
        for x in range(cx - r, cx + r + 1):
            if (x - cx) ** 2 + (y - cy) ** 2 <= r * r:
                px[x, y] = SUN
    for y, h in ((31, 1), (34, 1), (37, 2)):
        for yy in range(y, y + h):
            for x in range(cx - r, cx + r + 1):
                t = yy / horizon
                px[x, yy] = lerp(SKY[1], SKY[2], (t - 0.62) / 0.38)
    # Road trapezoid
    for y in range(horizon, g):
        t = (y - horizon) / (g - horizon)
        half = 2 + t * 30
        for x in range(round(32 - half - 3), round(32 + half + 3)):
            if 0 <= x < g:
                px[x, y] = (0xff, 0x33, 0x33) if (y // 2) % 2 else (0xff, 0xff, 0xff)
        for x in range(round(32 - half), round(32 + half)):
            if 0 <= x < g:
                px[x, y] = ROAD
    # The car, from straight behind with its shadow, at full sheet
    # resolution on the doubled scene, its tyres just above the bottom edge.
    big = img.resize((g * 2, g * 2), Image.NEAREST).convert('RGBA')
    meta = json.loads(CAR.with_suffix('.json').read_text(encoding='utf-8'))
    f = next(fr for fr in meta['frames'] if fr['angle'] == 0)
    box = (f['x'], f['y'], f['x'] + meta['frameWidth'], f['y'] + meta['frameHeight'])
    at = (g - meta['frameWidth'] // 2, g * 2 - 6 - meta['groundRow'])
    for path in (CAR.parent / (CAR.name + '-shadow.png'), CAR.with_suffix('.png')):
        layer = Image.open(path).convert('RGBA').crop(box)
        frame = Image.new('RGBA', big.size, (0, 0, 0, 0))
        frame.paste(layer, at)
        big.alpha_composite(frame)
    img = big.convert('RGB').resize((512, 512), Image.NEAREST)

    if safe < 1.0:
        inner = round(512 * safe)
        small = img.resize((inner, inner), Image.LANCZOS)
        img = Image.new('RGB', (512, 512), SKY[0])
        img.paste(small, ((512 - inner) // 2, (512 - inner) // 2))
    return img if size == 512 else img.resize((size, size), Image.LANCZOS)


out = ROOT / 'assets'
draw_icon(192).save(out / 'icon-192.png', optimize=True)
draw_icon(512).save(out / 'icon-512.png', optimize=True)
draw_icon(512, safe=0.8).save(out / 'icon-maskable-512.png', optimize=True)
draw_icon(180).save(out / 'apple-touch-icon.png', optimize=True)
print('icons written to', out)
