"""A street photo from where the app's camera stood, next to the app's own picture.

    python3 -I tools/street-photo.py --lat 55.4 --lon 10.38 --heading 90 \
        [--app APP.png] [--camera medium] [--label TEXT] \
        [--source any|panoramax|mapillary] [--radius 30] --out OUT.png

Only free sources:
* Panoramax (api.panoramax.xyz): open street photos, no account and no key.
  Good in parts of the big cities, thin elsewhere.
* Mapillary (graph.mapillary.com): free, covers much more, but needs a free
  account and its client token. The token is never in this file or on the
  command line: the session's network proxy adds it to requests to
  graph.mapillary.com (header Authorization: Bearer). Without it Mapillary
  is skipped and the picture says so.

Takes the photo nearest the app's camera that looks the car's way (a 360°
panorama can look any way; a flat photo must point within 40° of it), turns
it into the picture a camera with the app's lens would take there (the app's
camera presets: height, distance behind the car, look-ahead, vertical field
of view), and saves it, side by side with APP.png when given, with source,
date, photographer and licence under it.

The photos are their photographers' (CC BY-SA 4.0 on both services): for
looking at here, not for the repository.
"""

import argparse
import datetime
import hashlib
import json
import math
import os
import re
import tempfile
import urllib.error
import urllib.request

import numpy as np
from PIL import Image, ImageDraw

PANORAMAX = "https://api.panoramax.xyz/api"
MAPILLARY = "https://graph.mapillary.com"
CACHE = os.path.join(tempfile.gettempdir(), "outrun-street-photo")
AGENT = "outrun-gps-trip-tools"
# The app's cameras (js/config.js CAMERA.presets): metres up, metres behind
# the car, metres ahead it looks at, vertical field of view in degrees.
CAMERAS = {
    "low": (1.75, 3.4, 26, 48),
    "medium": (2.3, 4.0, 30, 48),
    "high": (7, 10, 44, 50),
    "arcade": (2.0, 8, 60, 44),
}
FLAT_MAX_OFF = 40  # degrees a flat photo may point away from the car's heading


class NoAccess(Exception):
    """The source answered, but will not serve us (no token)."""


def get(url, headers=None, timeout=40):
    req = urllib.request.Request(url, headers={"User-Agent": AGENT, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return res.read()


def offset(lat, lon, heading, metres):
    """The point `metres` along `heading` (negative: behind)."""
    r = 6371008.8
    h = math.radians(heading)
    return (lat + math.degrees(metres * math.cos(h) / r),
            lon + math.degrees(metres * math.sin(h) / (r * math.cos(math.radians(lat)))))


def metres(lat1, lon1, lat2, lon2):
    return math.hypot((lat2 - lat1) * 111320, (lon2 - lon1) * 111320 * math.cos(math.radians(lat1)))


def bbox(lat, lon, radius):
    dlat = radius / 111320
    dlon = radius / (111320 * math.cos(math.radians(lat)))
    return lon - dlon, lat - dlat, lon + dlon, lat + dlat


def angle_off(a, b):
    return abs((a - b + 540) % 360 - 180)


def licence_name(lic):
    m = re.match(r"CC-(.+)-(\d\.\d)$", lic or "")
    return f"CC {m[1]} {m[2]}" if m else (lic or "licens ukendt")


def panoramax(lat, lon, radius):
    w, s, e, n = bbox(lat, lon, radius)
    found = json.loads(get(f"{PANORAMAX}/search?bbox={w:.6f},{s:.6f},{e:.6f},{n:.6f}&limit=100"))
    out = []
    for f in found.get("features", []):
        p = f.get("properties", {})
        assets = f.get("assets", {})
        url = (assets.get("sd") or assets.get("hd") or {}).get("href")
        if not url or p.get("geovisio:status", "ready") != "ready":
            continue
        plon, plat = f["geometry"]["coordinates"][:2]
        inner = p.get("pers:interior_orientation") or {}
        out.append({
            "source": "Panoramax",
            "id": f["id"],
            "pano": inner.get("field_of_view") == 360,
            "lat": plat, "lon": plon,
            # A panorama's middle column looks this way: the camera's
            # heading, or where the next photo was taken (off by 10 to 20
            # degrees in a turn).
            "azimuth": p.get("view:azimuth"),
            "date": (p.get("datetime") or "")[:10],
            "author": p.get("geovisio:producer") or "ukendt",
            "licence": licence_name(p.get("license")),
            "url": url,
        })
    return out


def mapillary(lat, lon, radius):
    w, s, e, n = bbox(lat, lon, radius)
    fields = "id,geometry,computed_geometry,compass_angle,computed_compass_angle,is_pano,captured_at,thumb_2048_url,creator"
    url = f"{MAPILLARY}/images?fields={fields}&bbox={w:.6f},{s:.6f},{e:.6f},{n:.6f}&limit=100"
    try:
        # The proxy puts the real client token in this header when one is saved.
        found = json.loads(get(url, {"Authorization": "Bearer proxy-injected"}))
    except urllib.error.HTTPError as err:
        body = err.read()[:500].decode(errors="replace")
        # No token, or the dummy one: Mapillary answers with an OAuth error.
        if err.code in (401, 403) or "OAuth" in body or "validating application" in body:
            raise NoAccess() from err
        raise
    out = []
    for f in found.get("data", []):
        geo = f.get("computed_geometry") or f.get("geometry")
        if not geo or not f.get("thumb_2048_url"):
            continue
        plon, plat = geo["coordinates"][:2]
        when = f.get("captured_at")
        out.append({
            "source": "Mapillary",
            "id": f["id"],
            "pano": bool(f.get("is_pano")),
            "lat": plat, "lon": plon,
            "azimuth": f.get("computed_compass_angle", f.get("compass_angle")),
            "date": datetime.datetime.fromtimestamp(when / 1000, datetime.timezone.utc).strftime("%Y-%m-%d") if when else "",
            "author": (f.get("creator") or {}).get("username") or "ukendt",
            "licence": "CC BY-SA 4.0",
            "url": f["thumb_2048_url"],
        })
    return out


def score(c, lat, lon, heading):
    """Lower is better; None when the photo cannot show the car's view."""
    if c["azimuth"] is None:
        return None
    dist = metres(lat, lon, c["lat"], c["lon"])
    years = 0
    if c["date"]:
        try:
            years = max(0, (datetime.date.today() - datetime.date.fromisoformat(c["date"])).days / 365)
        except ValueError:
            pass
    if c["pano"]:
        return dist + 2 * years
    off = angle_off(c["azimuth"], heading)
    if off > FLAT_MAX_OFF:
        return None
    # A flat photo is someone else's framing: only when no panorama is near.
    return dist + off / 2 + 8 + 2 * years


def image(c):
    os.makedirs(CACHE, exist_ok=True)
    # Keyed by id: Mapillary's image links are signed and change.
    path = os.path.join(CACHE, hashlib.sha1(f"{c['source']}/{c['id']}".encode()).hexdigest() + ".jpg")
    if not os.path.exists(path):
        data = get(c["url"], timeout=60)
        with open(path, "wb") as f:
            f.write(data)
    return Image.open(path).convert("RGB")


def render_pano(img, centre, heading, pitch, vfov, size):
    """An equirectangular panorama as seen by a pinhole camera; degrees."""
    w, h = size
    arr = np.asarray(img).astype(np.float32)
    full_h, full_w = arr.shape[:2]
    f = (h / 2) / math.tan(math.radians(vfov) / 2)
    u, v = np.meshgrid(np.arange(w) - w / 2 + 0.5, np.arange(h) - h / 2 + 0.5)
    # Camera axes: forward, right, up; pitched down by `pitch`.
    p = math.radians(pitch)
    x = u
    y = f * math.cos(p) - (-v) * math.sin(p)
    z = f * math.sin(p) + (-v) * math.cos(p)
    yaw = np.degrees(np.arctan2(x, y)) + heading
    elev = np.degrees(np.arctan2(z, np.hypot(x, y)))
    px = (((yaw - centre) / 360 + 0.5) % 1.0) * full_w - 0.5
    py = np.clip((0.5 - elev / 180) * full_h - 0.5, 0, full_h - 1)
    # Bilinear, wrapping around the seam.
    x0 = np.floor(px).astype(int)
    y0 = np.floor(py).astype(int)
    fx = (px - x0)[..., None]
    fy = (py - y0)[..., None]
    x1 = (x0 + 1) % full_w
    x0 %= full_w
    y1 = np.minimum(y0 + 1, full_h - 1)
    top = arr[y0, x0] * (1 - fx) + arr[y0, x1] * fx
    bottom = arr[y1, x0] * (1 - fx) + arr[y1, x1] * fx
    return Image.fromarray(np.clip(top * (1 - fy) + bottom * fy, 0, 255).astype(np.uint8))


def render_flat(img, size):
    """A flat photo filling the picture, cropped in the middle."""
    w, h = size
    k = max(w / img.width, h / img.height)
    img = img.resize((max(w, round(img.width * k)), max(h, round(img.height * k))), Image.LANCZOS)
    left = (img.width - w) // 2
    top = (img.height - h) // 2
    return img.crop((left, top, left + w, top + h))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lat", type=float, required=True)
    ap.add_argument("--lon", type=float, required=True)
    ap.add_argument("--heading", type=float, required=True, help="the car's heading, degrees from north")
    ap.add_argument("--camera", default="medium", choices=sorted(CAMERAS))
    ap.add_argument("--source", default="any", choices=["any", "panoramax", "mapillary"])
    ap.add_argument("--radius", type=float, default=30, help="metres from the app's camera")
    ap.add_argument("--app", help="the app's picture to put on the left")
    ap.add_argument("--label", default="")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    height, back, ahead, vfov = CAMERAS[a.camera]
    lat, lon = offset(a.lat, a.lon, a.heading, -back)
    pitch = -math.degrees(math.atan2(height, ahead + back))
    sources = {"panoramax": panoramax, "mapillary": mapillary}
    wanted = list(sources) if a.source == "any" else [a.source]
    found, notes = [], []
    for name in wanted:
        try:
            found += sources[name](lat, lon, a.radius)
        except NoAccess:
            notes.append(f"{name.capitalize()}: ikke sat op")
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as err:
            notes.append(f"{name.capitalize()}: {getattr(err, 'code', '') or type(err).__name__}")
    scored = [(s, c) for c in found if (s := score(c, lat, lon, a.heading)) is not None]
    best = min(scored, key=lambda sc: sc[0])[1] if scored else None

    width, h = 640, 288
    app = Image.open(a.app).convert("RGB") if a.app else None
    if app:
        h = round(width * app.height / app.width)
        app = app.resize((width, h))
    if best:
        img = image(best)
        moved = metres(lat, lon, best["lat"], best["lon"])
        if best["pano"]:
            photo = render_pano(img, best["azimuth"], a.heading, pitch, vfov, (width, h))
            kind = "360"
        else:
            photo = render_flat(img, (width, h))
            kind = f"fladt foto, {angle_off(best['azimuth'], a.heading):.0f} grader skævt"
        note = f"{best['source']} {best['date']}, {moved:.0f} m fra kameraet, {kind}. Foto: {best['author']}, {best['licence']}"
    else:
        photo = Image.new("RGB", (width, h), (40, 40, 40))
        note = f"Intet gadefoto inden for {a.radius:.0f} m"
    if notes:
        note += " (" + "; ".join(notes) + ")"
    pics = [p for p in (app, photo) if p is not None]
    sheet = Image.new("RGB", (len(pics) * width + (len(pics) + 1) * 6, h + 40), (20, 20, 20))
    d = ImageDraw.Draw(sheet)
    for i, p in enumerate(pics):
        sheet.paste(p, (6 + i * (width + 6), 6))
    d.text((8, h + 10), f"{a.label}  App ({a.camera})" if app else a.label, fill=(255, 255, 255))
    # Under the photo, or on a line of its own when the photo is alone.
    d.text((8 + (width + 6) * (len(pics) - 1), h + 10 if app else h + 24), note, fill=(255, 255, 255))
    sheet.save(a.out)
    print(a.out, note, f"[{best['source']} {best['id']}]" if best else "")


if __name__ == "__main__":
    main()
