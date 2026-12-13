"""Dev tool: packs a rendered car into the sprite sheets the app draws.

Input: a folder of frames rendered round the car, car_AAA.png and
shadow_AAA.png for each angle AAA in degrees (000 = rear to the camera,
090 = nose pointing right), all the same size (the app reads it from the
JSON) with transparency and the car's centre at the frame's centre
column. Any set of angles works, as long as it has 000; the app turns the
car in CAR_MOTION.turnStepDeg steps and draws the nearest angle, so
render those steps near 000 (for example every 5 degrees up to 30 each
way, every 10 beyond).

Output (assets/car/):
  peugeot405.png         the car frames by angle, COLUMNS per row
  peugeot405-shadow.png  their shadows, same layout
  peugeot405.json        layout and what js/carsprite.js needs to know:
                         the ground row, the body's width and height
                         seen from behind, and per frame the tail lights (for the
                         brake glow) and where the rear tyres meet the
                         road (for the dust).

Usage: python3 tools/pack-car-sheet.py FRAMES_DIR   (needs Pillow)
"""

import json
import math
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets' / 'car'
COLUMNS = 6

CREDIT = {
    'model': 'Peugeot 405 GLX 1987',
    'author': 'Mpgs.studio3DModels',
    'source': 'Sketchfab',
    'source_url': 'https://skfb.ly/oIq8R',
    'license': 'CC BY 4.0',
    'license_url': 'https://creativecommons.org/licenses/by/4.0/',
    'changes': 'repainted white, number plate left blank, rendered as pixel art frames',
}

# The 405 in metres: half the rear track, and the rear axle behind the centre.
REAR_TRACK_HALF = 0.72
REAR_AXLE = -1.33


def is_light(r, g, b):
    """A tail light pixel: clearly red."""
    return r > 140 and r > 1.6 * g and r > 1.6 * b


def load(path, size):
    im = Image.open(path)
    im.load()
    if size and im.size != size:
        sys.exit(f'{path.name}: {im.size[0]}x{im.size[1]}, expected {size[0]}x{size[1]} like car_000.png')
    return im.convert('RGBA')


def lights_of(im):
    """Bounding boxes [x0, y0, x1, y1) of the tail lights, largest first."""
    px = im.load()
    width, height = im.size
    seen = set()
    boxes = []
    for y in range(height):
        for x in range(width):
            r, g, b, a = px[x, y]
            if a < 128 or (x, y) in seen or not is_light(r, g, b):
                continue
            stack = [(x, y)]
            seen.add((x, y))
            pts = []
            while stack:
                p = stack.pop()
                pts.append(p)
                for q in ((p[0] + 1, p[1]), (p[0] - 1, p[1]), (p[0], p[1] + 1), (p[0], p[1] - 1)):
                    if 0 <= q[0] < width and 0 <= q[1] < height and q not in seen:
                        rr, gg, bb, aa = px[q]
                        if aa >= 128 and is_light(rr, gg, bb):
                            seen.add(q)
                            stack.append(q)
            if len(pts) >= 4:
                xs = [p[0] for p in pts]
                ys = [p[1] for p in pts]
                boxes.append([min(xs), min(ys), max(xs) + 1, max(ys) + 1, len(pts)])
    boxes.sort(key=lambda b: -b[4])
    return [b[:4] for b in boxes[:2]]


def lowest(im, x):
    """The lowest opaque row in column x (the car's underside there)."""
    px = im.load()
    for y in range(im.size[1] - 1, -1, -1):
        if px[x, y][3] >= 128:
            return y
    return None


def save_indexed(im, path):
    """Saves an RGBA image with only opaque and clear pixels as an exact
    palette PNG (index 0 = clear): a third of the size, no colour changed."""
    colours = sorted({(r, g, b) for r, g, b, a in im.getdata() if a >= 128})
    if len(colours) > 255:
        im.save(path, optimize=True)
        return
    index = {c: i + 1 for i, c in enumerate(colours)}
    out = Image.new('P', im.size, 0)
    out.putdata([index[(r, g, b)] if a >= 128 else 0 for r, g, b, a in im.getdata()])
    out.putpalette([0, 0, 0] + [v for c in colours for v in c])
    out.save(path, optimize=True, transparency=0)


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    src = Path(sys.argv[1])
    ANGLES = sorted(int(p.stem[4:]) for p in src.glob('car_[0-9][0-9][0-9].png'))
    if 0 not in ANGLES:
        sys.exit('no car_000.png (the car seen from straight behind)')
    size = load(src / 'car_000.png', None).size
    FRAME_W, FRAME_H = size
    cars = [load(src / f'car_{a:03d}.png', size) for a in ANGLES]
    shadows = [load(src / f'shadow_{a:03d}.png', size) for a in ANGLES]

    straight = cars[0]
    bbox = straight.getbbox()
    ground = bbox[3]  # the row under the rear tyres seen from behind
    # The body's width seen from behind, mirrors left out: the widest of
    # the bottom third of the car.
    px = straight.load()
    body = 0
    for y in range(bbox[3] - (bbox[3] - bbox[1]) // 3, bbox[3]):
        xs = [x for x in range(FRAME_W) if px[x, y][3] >= 128]
        if xs:
            body = max(body, xs[-1] - xs[0] + 1)
    # Pixels per metre, from that width (a 405 is 1.72 m wide).
    k = body / 1.72

    rows = math.ceil(len(ANGLES) / COLUMNS)
    sheet = Image.new('RGBA', (FRAME_W * COLUMNS, FRAME_H * rows), (0, 0, 0, 0))
    shadow_sheet = Image.new('RGBA', sheet.size, (0, 0, 0, 0))
    frames = []
    for i, angle in enumerate(ANGLES):
        x0, y0 = (i % COLUMNS) * FRAME_W, (i // COLUMNS) * FRAME_H
        sheet.paste(cars[i], (x0, y0))
        shadow_sheet.paste(shadows[i], (x0, y0))
        a = math.radians(angle)
        dust = []
        for side in (-1, 1):
            u = side * REAR_TRACK_HALF
            x = round(FRAME_W / 2 + k * (u * math.cos(a) + REAR_AXLE * math.sin(a)))
            x = max(0, min(FRAME_W - 1, x))
            y = lowest(cars[i], x)
            if y is not None:
                dust.append([x, y, side])
        frames.append({'angle': angle, 'x': x0, 'y': y0, 'lights': lights_of(cars[i]), 'dust': dust})

    OUT.mkdir(parents=True, exist_ok=True)
    save_indexed(sheet, OUT / 'peugeot405.png')
    shadow_sheet.save(OUT / 'peugeot405-shadow.png', optimize=True)
    meta = {
        'credit': CREDIT,
        'frameWidth': FRAME_W,
        'frameHeight': FRAME_H,
        'columns': COLUMNS,
        'groundRow': ground,
        'bodyWidth': body,
        'carHeight': bbox[3] - bbox[1],
        'frames': frames,
    }
    (OUT / 'peugeot405.json').write_text(json.dumps(meta, separators=(',', ':')) + '\n', encoding='utf-8')
    print(f'{len(frames)} frames, ground row {ground}, body {body} px')


if __name__ == '__main__':
    main()
