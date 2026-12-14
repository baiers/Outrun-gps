"""An aerial photo of where the car was, with what the app and the GPS said on top.

    python3 -I tools/aerial.py --lat 55.4 --lon 10.38 --heading 90 \
        [--overlay OVERLAY.json] [--app APP.png] [--label TEXT] \
        [--metres 96] --out OUT.png

The photo is turned so the car's heading points up, like the driver's view,
with the car two thirds down. On top, from OVERLAY.json (all optional):

    {"car":     {"lat": .., "lon": .., "heading": ..},   the app's car at the moment
     "carPath": [[lat, lon], ...],                          the app's car around it
     "gps":     [{"lat", "lon", "acc", "dt", "ok"}, ...],  raw GPS readings, dt in s
                                                            from the moment, ok false
                                                            when the app threw it away
     "route":   [[lon, lat], ...]}                          the route

So it shows whether the app put the car on the real road and in the real
lane, how far the GPS was off, and whether the route follows the road.

Aerial photos from Esri World Imagery (no account or key; in Denmark about
8 cm a pixel). Free to look at with the credit below the picture; for
looking at here, never in the app or the repository.
"""

import argparse
import hashlib
import io
import json
import math
import os
import tempfile
import urllib.request

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageStat

TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer"
CACHE = os.path.join(tempfile.gettempdir(), "outrun-aerial")
AGENT = "outrun-gps-trip-tools"
CREDIT = "Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community"
ZOOM = 20  # about 8.5 cm a pixel in Denmark; zoom 21 is not served there
CAR = (1.7, 4.4)  # metres, a Peugeot 405
GPS = (255, 220, 0)
APP = (255, 70, 220)
ROUTE = (0, 220, 255)


def font(size):
    for path in ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/Library/Fonts/Arial.ttf", "C:/Windows/Fonts/arial.ttf"):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def get(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return res.read()


def credit():
    """The service's own credit line (it changes), cached for a week."""
    path = os.path.join(CACHE, "credit.txt")
    try:
        if os.path.exists(path) and os.path.getmtime(path) > __import__("time").time() - 7 * 86400:
            return open(path).read()
        text = json.loads(get(f"{TILES}?f=json")).get("copyrightText") or CREDIT
        open(path, "w").write(text)
        return text
    except (OSError, ValueError):
        return CREDIT


def tile(z, x, y):
    path = os.path.join(CACHE, str(z), str(x), f"{y}.jpg")
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        data = get(f"{TILES}/tile/{z}/{y}/{x}")
        with open(path, "wb") as f:
            f.write(data)
    return Image.open(path).convert("RGB")


def blank(img):
    """Esri's grey 'no data at this zoom' tile."""
    return ImageStat.Stat(img.convert("L")).stddev[0] < 8


def merc(lat, lon, z):
    n = 256 * 2 ** z
    return ((lon + 180) / 360 * n,
            (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)


class View:
    """Heading-up view: car at (w/2, car_y), `scale` metres a pixel."""

    def __init__(self, lat, lon, heading, size, scale, z):
        self.w, self.h = size
        self.car_y = self.h * 0.66
        self.scale = scale
        self.z = z
        self.cx, self.cy = merc(lat, lon, z)
        self.mpp = 156543.03392 * math.cos(math.radians(lat)) / 2 ** z
        self.h_rad = math.radians(heading)

    def to_screen(self, lat, lon):
        x, y = merc(lat, lon, self.z)
        e = (x - self.cx) * self.mpp
        n = -(y - self.cy) * self.mpp
        s, c = math.sin(self.h_rad), math.cos(self.h_rad)
        fwd = e * s + n * c
        right = e * c - n * s
        return self.w / 2 + right / self.scale, self.car_y - fwd / self.scale

    def offsets(self, lat, lon):
        """Metres (right, forward) of a point from the car."""
        sx, sy = self.to_screen(lat, lon)
        return (sx - self.w / 2) * self.scale, (self.car_y - sy) * self.scale

    def photo(self):
        u, v = np.meshgrid(np.arange(self.w) + 0.5, np.arange(self.h) + 0.5)
        right = (u - self.w / 2) * self.scale
        fwd = (self.car_y - v) * self.scale
        s, c = math.sin(self.h_rad), math.cos(self.h_rad)
        e = right * c + fwd * s
        n = -right * s + fwd * c
        px = self.cx + e / self.mpp - 0.5
        py = self.cy - n / self.mpp - 0.5
        x0, y0 = int(px.min()) - 1, int(py.min()) - 1
        x1, y1 = int(px.max()) + 2, int(py.max()) + 2
        mosaic = Image.new("RGB", (x1 - x0, y1 - y0), (30, 30, 30))
        for tx in range(x0 // 256, x1 // 256 + 1):
            for ty in range(y0 // 256, y1 // 256 + 1):
                mosaic.paste(tile(self.z, tx, ty), (tx * 256 - x0, ty * 256 - y0))
        arr = np.asarray(mosaic).astype(np.float32)
        px -= x0
        py -= y0
        ix = np.clip(np.floor(px).astype(int), 0, arr.shape[1] - 2)
        iy = np.clip(np.floor(py).astype(int), 0, arr.shape[0] - 2)
        fx = np.clip(px - ix, 0, 1)[..., None]
        fy = np.clip(py - iy, 0, 1)[..., None]
        top = arr[iy, ix] * (1 - fx) + arr[iy, ix + 1] * fx
        bottom = arr[iy + 1, ix] * (1 - fx) + arr[iy + 1, ix + 1] * fx
        return Image.fromarray(np.clip(top * (1 - fy) + bottom * fy, 0, 255).astype(np.uint8))


def draw_overlay(img, view, ov):
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    route = [view.to_screen(lat, lon) for lon, lat in ov.get("route") or []]
    if len(route) > 1:
        d.line(route, fill=ROUTE + (170,), width=max(3, round(1.2 / view.scale)), joint="curve")
    gps = ov.get("gps") or []
    if len(gps) > 1:
        d.line([view.to_screen(g["lat"], g["lon"]) for g in gps], fill=GPS + (150,), width=2)
    for g in gps:
        x, y = view.to_screen(g["lat"], g["lon"])
        r = (g.get("acc") or 0) / view.scale
        if r > 3:
            d.ellipse([x - r, y - r, x + r, y + r], outline=GPS + (70,), width=1)
        if g.get("ok") is False:
            # Thrown away by the app as a glitch.
            d.line([(x - 5, y - 5), (x + 5, y + 5)], fill=(255, 60, 60, 255), width=3)
            d.line([(x - 5, y + 5), (x + 5, y - 5)], fill=(255, 60, 60, 255), width=3)
        else:
            d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=GPS + (230,), outline=(0, 0, 0, 230))
    now = moment_fix(gps)
    if now:
        x, y = view.to_screen(now["lat"], now["lon"])
        d.ellipse([x - 8, y - 8, x + 8, y + 8], outline=GPS + (255,), width=3)
    path = [view.to_screen(lat, lon) for lat, lon in ov.get("carPath") or []]
    if len(path) > 1:
        d.line(path, fill=APP + (220,), width=3, joint="curve")
    for x, y in path:
        d.ellipse([x - 2.5, y - 2.5, x + 2.5, y + 2.5], fill=APP + (255,))
    car = ov.get("car")
    if car:
        x, y = view.to_screen(car["lat"], car["lon"])
        a = math.radians((car.get("heading", 0) - math.degrees(view.h_rad)))
        hw, hl = CAR[0] / 2 / view.scale, CAR[1] / 2 / view.scale
        corners = [(-hw, -hl), (hw, -hl), (hw, hl), (-hw, hl)]
        pts = [(x + cx * math.cos(a) - cy * math.sin(a), y + cx * math.sin(a) + cy * math.cos(a)) for cx, cy in corners]
        d.polygon(pts, fill=APP + (110,), outline=(255, 255, 255, 255), width=2)
    img.paste(layer, (0, 0), layer)


def moment_fix(gps):
    """The latest reading the app had at the moment."""
    before = [g for g in gps if g.get("dt", 0) <= 0.05 and g.get("ok") is not False]
    return max(before, key=lambda g: g["dt"]) if before else None


def draw_frame(img, view, label_font):
    d = ImageDraw.Draw(img)
    # Scale bar: 10 m.
    px = 10 / view.scale
    x0, y0 = 12, img.height - 18
    d.rectangle([x0 - 4, y0 - 18, x0 + px + 4, y0 + 8], fill=(0, 0, 0))
    d.line([(x0, y0), (x0 + px, y0)], fill=(255, 255, 255), width=3)
    d.text((x0, y0 - 16), "10 m", fill=(255, 255, 255), font=label_font)
    # North arrow.
    cx, cy, r = img.width - 26, 26, 16
    a = -view.h_rad
    tip = (cx + r * math.sin(a), cy - r * math.cos(a))
    tail = (cx - r * math.sin(a), cy + r * math.cos(a))
    d.ellipse([cx - r - 4, cy - r - 4, cx + r + 4, cy + r + 4], fill=(0, 0, 0))
    d.line([tail, tip], fill=(255, 255, 255), width=3)
    d.ellipse([tip[0] - 4, tip[1] - 4, tip[0] + 4, tip[1] + 4], fill=(255, 80, 80))
    d.text((cx - 4, cy - 7), "N", fill=(255, 255, 255), font=label_font)


def local(lat0, lon0):
    """Metres east and north of (lat0, lon0)."""
    k = 111320 * math.cos(math.radians(lat0))
    return lambda lat, lon: ((lon - lon0) * k, (lat - lat0) * 111320)


def project(line, p):
    """Where p falls on a polyline of (east, north) points: metres along it
    (beyond the ends along the end segments) and metres to its right."""
    best = None
    walked = 0.0
    for i in range(len(line) - 1):
        (ax, ay), (bx, by) = line[i], line[i + 1]
        dx, dy = bx - ax, by - ay
        seg = math.hypot(dx, dy)
        if seg < 1e-6:
            continue
        t = ((p[0] - ax) * dx + (p[1] - ay) * dy) / seg ** 2
        lo = -math.inf if i == 0 else 0
        hi = math.inf if i == len(line) - 2 else 1
        t = min(hi, max(lo, t))
        qx, qy = ax + t * dx, ay + t * dy
        dist = math.hypot(p[0] - qx, p[1] - qy)
        # Right of the direction of travel: positive.
        right = ((p[0] - ax) * dy - (p[1] - ay) * dx) / seg
        if best is None or dist < best[0]:
            best = (dist, walked + t * seg, right)
        walked += seg
    return (best[1], best[2]) if best else None


def side(m):
    return f"{abs(m):.1f} m til {'højre' if m > 0 else 'venstre'}"


def facts(view, ov):
    """The offsets the picture shows, in metres."""
    lines = []
    car = ov.get("car")
    if not car:
        return lines
    xy = local(car["lat"], car["lon"])
    path = [xy(lat, lon) for lat, lon in ov.get("carPath") or []]
    here = project(path, (0, 0)) if len(path) > 1 else None
    now = moment_fix(ov.get("gps") or [])
    if now and here:
        along, right = project(path, xy(now["lat"], now["lon"]))
        ahead = along - here[0]
        lines.append(f"GPS i øjeblikket ({-now['dt']:.1f} s gammel): {side(right)} for bilens bane og "
                     f"{abs(ahead):.1f} m {'foran' if ahead > 0 else 'bag'} bilen. Nøjagtighed {now.get('acc', 0):.0f} m.")
    route = [xy(lat, lon) for lon, lat in ov.get("route") or []]
    if len(route) > 1:
        _, right = project(route, (0, 0))
        lines.append(f"Bilen i appen: {side(right)} for rutens linje (vejens midte i OSM).")
    return lines


def wrap(d, text, f, width):
    out, line = [], ""
    for word in text.split():
        trial = f"{line} {word}".strip()
        if line and d.textlength(trial, font=f) > width:
            out.append(line)
            line = word
        else:
            line = trial
    return out + [line] if line else out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lat", type=float, required=True)
    ap.add_argument("--lon", type=float, required=True)
    ap.add_argument("--heading", type=float, required=True, help="the car's heading, degrees from north")
    ap.add_argument("--overlay", help="JSON with car, carPath, gps and route")
    ap.add_argument("--metres", type=float, default=96, help="width of the photo")
    ap.add_argument("--app", help="the app's picture to put on the left")
    ap.add_argument("--label", default="")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    os.makedirs(CACHE, exist_ok=True)
    ov = json.load(open(a.overlay)) if a.overlay else {}
    panel = 640
    z = ZOOM
    # Where the finest zoom is not served (Esri's grey tile), one coarser.
    x, y = merc(a.lat, a.lon, z)
    if blank(tile(z, int(x // 256), int(y // 256))):
        z -= 1
    view = View(a.lat, a.lon, a.heading, (panel, panel), a.metres / panel, z)
    photo = view.photo()
    draw_overlay(photo, view, ov)
    small, normal = font(12), font(13)
    draw_frame(photo, view, small)

    app = Image.open(a.app).convert("RGB") if a.app else None
    width = panel * 2 + 18 if app else panel + 12
    sheet = Image.new("RGB", (width, panel + 64), (20, 20, 20))
    d = ImageDraw.Draw(sheet)
    left = 6
    if app:
        h = round(panel * app.height / app.width)
        sheet.paste(app.resize((panel, h)), (6, 6))
        y = h + 16
        d.text((8, y), f"{a.label}  App", fill=(255, 255, 255), font=normal)
        y += 26
        for colour, text in ((APP, "Lilla: bilen i appen (firkant) og hvor den kørte"),
                             (GPS, "Gul: GPS-målinger med nøjagtighed (ring: den appen havde, rødt kryds: afvist)"),
                             (ROUTE, "Cyan: ruten")):
            d.rectangle([8, y + 3, 22, y + 13], fill=colour)
            d.text((30, y), text, fill=(230, 230, 230), font=normal)
            y += 22
        y += 8
        for line in facts(view, ov):
            for part in wrap(d, line, normal, panel - 10):
                d.text((8, y), part, fill=(255, 255, 255), font=normal)
                y += 20
            y += 4
        left = panel + 12
    sheet.paste(photo, (left, 6))
    zoom = "" if z == ZOOM else f" (grovere, zoom {z})"
    d.text((left + 2, panel + 12), f"Luftfoto{zoom}. {credit()}", fill=(230, 230, 230), font=small)
    if not app:
        d.text((left + 2, panel + 30), a.label + "  " + " ".join(facts(view, ov)), fill=(255, 255, 255), font=small)
    sheet.save(a.out)
    print(a.out, " ".join(facts(view, ov)))


if __name__ == "__main__":
    main()
