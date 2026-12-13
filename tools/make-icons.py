"""Dev tool: draws the app icons from the car sprite in tools/icon-car.js.

Run from the project root:  python3 tools/make-icons.py
Writes assets/icon-192.png, assets/icon-512.png, assets/icon-maskable-512.png
and assets/apple-touch-icon.png. Needs Pillow (pip install pillow).
"""
import re
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC = (ROOT / 'tools' / 'icon-car.js').read_text(encoding='utf-8')

# Read the sprite rows and palette straight from the JavaScript file.
rows_block = SRC[SRC.index('export const PEUGEOT_ROWS = ['):]
rows_block = rows_block[:rows_block.index('];')]
ROWS = re.findall(r'"([^"]+)"', rows_block)
pal_block = SRC[SRC.index('const PALETTE = {'):SRC.index('};', SRC.index('const PALETTE = {'))]
PALETTE = {k: v for k, v in re.findall(r"^\s*'?(\S)'?:\s*'(#[0-9a-fA-F]{6})'", pal_block, re.M)}

SKY = [(0x1a, 0x00, 0x33), (0xcc, 0x00, 0x66), (0xff, 0x99, 0x33)]
SUN = (0xff, 0xcc, 0x66)
ROAD = (0x33, 0x33, 0x33)
GRASS = (0x00, 0x66, 0x33)


def hex_rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def draw_icon(size, safe=1.0):
    """Pixel-art icon on a 64x64 grid, scaled up. `safe` shrinks the motif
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
    d = ImageDraw.Draw(img)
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
    # Car: the sprite drawn at half size
    sw, sh = len(ROWS[0]), len(ROWS)
    car = Image.new('RGBA', (sw, sh), (0, 0, 0, 0))
    cp = car.load()
    for y, row in enumerate(ROWS):
        for x, ch in enumerate(row):
            if ch in PALETTE:
                cp[x, y] = hex_rgb(PALETTE[ch]) + (255,)
    car = car.resize((sw // 2, sh // 2), Image.NEAREST)
    img.paste(car, ((g - sw // 2) // 2, g - sh // 2 - 1), car)

    if safe < 1.0:
        inner = round(g * safe)
        small = img.resize((inner, inner), Image.NEAREST)
        bg = Image.new('RGB', (g, g), SKY[0])
        bg.paste(small, ((g - inner) // 2, (g - inner) // 2))
        img = bg
    return img.resize((size, size), Image.NEAREST)


out = ROOT / 'assets'
draw_icon(192).save(out / 'icon-192.png', optimize=True)
draw_icon(512).save(out / 'icon-512.png', optimize=True)
draw_icon(512, safe=0.8).save(out / 'icon-maskable-512.png', optimize=True)
draw_icon(180).save(out / 'apple-touch-icon.png', optimize=True)
print('icons written to', out)
