"""Google Street View from where the app's camera stood, next to the app's own picture.

    python3 -I tools/streetview.py --lat 55.4 --lon 10.38 --heading 90 \
        [--app APP.png] [--camera medium] [--label TEXT] --out OUT.png

Looks up the nearest Street View panorama (Google Map Tiles API), turns it
into the picture a camera with the app's lens would take there (the app's
camera presets: height, distance behind the car, look-ahead, vertical field
of view), and saves it, side by side with APP.png when given.

The API key is never in this file or on the command line: the session's
network proxy adds it to requests to tile.googleapis.com (header
X-Goog-Api-Key). The images are Google's: they are for looking at here,
not for the repository, and never as a source for OpenStreetMap edits.
"""

import argparse
import hashlib
import io
import json
import math
import os
import tempfile
import urllib.error
import urllib.request

import numpy as np
from PIL import Image, ImageDraw

API = "https://tile.googleapis.com/v1"
CACHE = os.path.join(tempfile.gettempdir(), "outrun-streetview")
# The app's cameras (js/config.js CAMERA.presets): metres up, metres behind
# the car, metres ahead it looks at, vertical field of view in degrees.
CAMERAS = {
    "low": (1.75, 3.4, 26, 48),
    "medium": (2.3, 4.0, 30, 48),
    "high": (7, 10, 44, 50),
    "arcade": (2.0, 8, 60, 44),
}
ZOOM = 3  # 4096 x 2048 panorama, fetched only where the picture looks


def call(path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(f"{API}/{path}", data=data, method="POST" if data else "GET")
    if data:
        req.add_header("Content-Type", "application/json")
    # The proxy puts the real key in this header; without it Google says so.
    req.add_header("X-Goog-Api-Key", "proxy-injected")
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            return res.read()
    except urllib.error.HTTPError as err:
        raise SystemExit(f"Street View: {err.code} {err.read()[:300].decode(errors='replace')}")


def session():
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, "session.json")
    if os.path.exists(path):
        s = json.load(open(path))
        if float(s.get("expiry", 0)) > __import__("time").time() + 3600:
            return s["session"]
    s = json.loads(call("createSession", {"mapType": "streetview", "language": "da-DK", "region": "DK"}))
    json.dump(s, open(path, "w"))
    return s["session"]


def pano_near(sess, lat, lon, radius=40):
    ids = json.loads(call(f"streetview/panoIds?session={sess}", {"locations": [{"lat": lat, "lng": lon}], "radius": radius}))
    pano = (ids.get("panoIds") or [""])[0]
    if not pano:
        return None
    return json.loads(call(f"streetview/metadata?session={sess}&panoId={pano}"))


def tile(sess, pano, x, y):
    key = hashlib.sha1(f"{pano}/{ZOOM}/{x}/{y}".encode()).hexdigest()
    path = os.path.join(CACHE, f"{key}.jpg")
    if not os.path.exists(path):
        with open(path, "wb") as f:
            f.write(call(f"streetview/tiles/{ZOOM}/{x}/{y}?session={sess}&panoId={pano}"))
    return Image.open(path).convert("RGB")


def offset(lat, lon, heading, metres):
    """The point `metres` along `heading` (negative: behind)."""
    r = 6371008.8
    h = math.radians(heading)
    return (lat + math.degrees(metres * math.cos(h) / r),
            lon + math.degrees(metres * math.sin(h) / (r * math.cos(math.radians(lat)))))


def render(sess, meta, heading, pitch, vfov, size):
    """The panorama as seen by a pinhole camera: heading and pitch in degrees."""
    w, h = size
    max_zoom = math.ceil(math.log2(int(meta["imageWidth"]) / int(meta["tileWidth"])))
    full_w = int(meta["imageWidth"]) // (2 ** max(0, max_zoom - ZOOM))
    full_h = full_w // 2
    tw = int(meta["tileWidth"])
    th = int(meta["tileHeight"])
    f = (h / 2) / math.tan(math.radians(vfov) / 2)
    u, v = np.meshgrid(np.arange(w) - w / 2 + 0.5, np.arange(h) - h / 2 + 0.5)
    # Camera axes: forward, right, up; pitched down by `pitch`.
    p = math.radians(pitch)
    x = u
    y = f * math.cos(p) - (-v) * math.sin(p)
    z = f * math.sin(p) + (-v) * math.cos(p)
    yaw = np.degrees(np.arctan2(x, y)) + heading
    elev = np.degrees(np.arctan2(z, np.hypot(x, y)))
    pano_heading = float(meta.get("heading", 0))
    px = (((yaw - pano_heading) / 360 + 0.5) % 1.0) * full_w
    py = np.clip((0.5 - elev / 180) * full_h, 0, full_h - 1)
    # Fetch only the tiles the picture uses.
    need = {(int(a) // tw, int(b) // th) for a, b in zip(px.ravel()[::97], py.ravel()[::97])}
    need |= {(int(a) // tw, int(b) // th) for a, b in zip(px[[0, -1]].ravel(), py[[0, -1]].ravel())}
    canvas = np.zeros((full_h, full_w, 3), dtype=np.uint8)
    for tx, ty in sorted(need):
        img = np.asarray(tile(sess, meta["panoId"], tx, ty).resize((tw, th)))
        canvas[ty * th:(ty + 1) * th, tx * tw:(tx + 1) * tw] = img[: max(0, min(th, full_h - ty * th)), : max(0, min(tw, full_w - tx * tw))]
    out = canvas[py.astype(int), px.astype(int) % full_w]
    return Image.fromarray(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lat", type=float, required=True)
    ap.add_argument("--lon", type=float, required=True)
    ap.add_argument("--heading", type=float, required=True, help="the car's heading, degrees from north")
    ap.add_argument("--camera", default="medium", choices=sorted(CAMERAS))
    ap.add_argument("--app", help="the app's picture to put on the left")
    ap.add_argument("--label", default="")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    height, back, ahead, vfov = CAMERAS[a.camera]
    lat, lon = offset(a.lat, a.lon, a.heading, -back)
    pitch = -math.degrees(math.atan2(height, ahead + back))
    sess = session()
    meta = pano_near(sess, lat, lon)
    width, h = 640, 288
    app = Image.open(a.app).convert("RGB") if a.app else None
    if app:
        h = round(width * app.height / app.width)
        app = app.resize((width, h))
    if meta:
        sv = render(sess, meta, a.heading, pitch, vfov, (width, h))
        moved = math.hypot((meta["lat"] - lat) * 111320, (meta["lng"] - lon) * 111320 * math.cos(math.radians(lat)))
        note = f"Street View {meta.get('date', '?')}, {moved:.0f} m fra kameraet. {meta.get('copyright', '© Google')}"
    else:
        sv = Image.new("RGB", (width, h), (40, 40, 40))
        note = "Ingen Street View inden for 40 m"
    pics = [p for p in (app, sv) if p is not None]
    sheet = Image.new("RGB", (len(pics) * width + (len(pics) + 1) * 6, h + 40), (20, 20, 20))
    d = ImageDraw.Draw(sheet)
    for i, p in enumerate(pics):
        sheet.paste(p, (6 + i * (width + 6), 6))
    d.text((8, h + 10), f"{a.label}  App ({a.camera})" if app else a.label, fill=(255, 255, 255))
    d.text((8 + (width + 6) * (len(pics) - 1), h + 10), note, fill=(255, 255, 255))
    sheet.save(a.out)
    print(a.out, note)


if __name__ == "__main__":
    main()
