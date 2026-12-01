"""Traces building silhouettes out of archive photos for the cut-out study.

For each entry in tools/silhouettes.json: crop the photo (sky included
above the building), find the sky by flood-filling sky-coloured pixels down
from the top edge, and trace the skyline into a simplified polygon. An entry can instead give a
hand-traced "polygon" (0-1, y up) when the outline isn't against sky. Writes
the photocopied crop to public/textures/archive/studies/<id>.jpg and the
polygons to src/shape-silhouettes.json (coordinates 0-1, y up).

    tools/.venv/bin/python tools/silhouettes.py
"""
import json
import os

import numpy as np
from PIL import Image

from archive_skin import ROOT, misregister, photocopy, seeded_rng, wet

SPEC = os.path.join(ROOT, "tools", "silhouettes.json")
OUT = os.path.join(ROOT, "public", "textures", "archive", "studies")
POLYGONS = os.path.join(ROOT, "src", "shape-silhouettes.json")
STEP = 6   # trace the skyline every STEP pixels before simplifying


def sky_mask(rgb):
    # Sky: bright and low-saturation (cloud) or clearly blue, connected to the top.
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx, mn = rgb.max(axis=2), rgb.min(axis=2)
    sat = (mx - mn) / np.maximum(mx, 1e-3)
    skyish = ((mx > 0.62) & (sat < 0.22)) | ((b > r + 0.08) & (b > g) & (b > 0.35))
    sky = np.zeros_like(skyish)
    sky[0] = skyish[0]
    for y in range(1, len(sky)):   # downward flood fill, one row at a time
        row = skyish[y] & sky[y - 1]
        # let sky spread sideways within the row through sky-coloured pixels
        for _ in range(2):
            row = row | (skyish[y] & (np.roll(row, 1) | np.roll(row, -1)))
        sky[y] = row
    return sky


def skyline(sky):
    h, w = sky.shape
    xs = list(range(0, w, STEP)) + [w - 1]
    # Top of the building in each column: first non-sky pixel from the top.
    tops = [int(np.argmax(~sky[:, x])) if (~sky[:, x]).any() else h - 1 for x in xs]
    # Smooth out single-column spikes (lamp posts, aerials, tree tips).
    tops = [sorted(tops[max(0, i - 2):i + 3])[len(tops[max(0, i - 2):i + 3]) // 2] for i in range(len(tops))]
    return [(x / (w - 1), 1 - t / (h - 1)) for x, t in zip(xs, tops)]


def simplify(points, tolerance):
    # Ramer-Douglas-Peucker.
    if len(points) < 3:
        return points
    (x0, y0), (x1, y1) = points[0], points[-1]
    dx, dy = x1 - x0, y1 - y0
    norm = max((dx * dx + dy * dy) ** 0.5, 1e-9)
    dists = [abs(dy * (x - x0) - dx * (y - y0)) / norm for x, y in points[1:-1]]
    i = int(np.argmax(dists)) + 1
    if dists[i - 1] <= tolerance:
        return [points[0], points[-1]]
    return simplify(points[:i + 1], tolerance)[:-1] + simplify(points[i:], tolerance)


if __name__ == "__main__":
    picks = {p["id"]: p for p in json.load(open(os.path.join(ROOT, "sources", "picks.json")))}
    os.makedirs(OUT, exist_ok=True)
    result = {}
    for s in json.load(open(SPEC))["silhouettes"]:
        img = Image.open(os.path.join(ROOT, "sources", picks[s["source"]]["file"])).convert("RGB")
        w, h = img.size
        c = s["crop"]
        img = img.crop((round(c[0] * w), round(c[1] * h), round(c[2] * w), round(c[3] * h)))
        img.thumbnail((1024, 1024), Image.LANCZOS)
        rgb = np.asarray(img, dtype=np.float32) / 255
        if "polygon" in s:
            # Traced by hand where the sky can't be found automatically (bridges, legs).
            polygon = [tuple(p) for p in s["polygon"]]
        else:
            polygon = [(0.0, 0.0)] + simplify(skyline(sky_mask(rgb)), 0.012) + [(1.0, 0.0)]
        out = photocopy(rgb, seeded_rng("study-" + s["id"]))
        if s.get("wet"):
            out = wet(out)
        out = misregister(out, wrap=False)
        Image.fromarray((out * 255).round().astype(np.uint8)).save(os.path.join(OUT, s["id"] + ".jpg"), quality=82)
        result[s["id"]] = {"aspect": round(img.width / img.height, 4), "polygon": [[round(x, 4), round(y, 4)] for x, y in polygon]}
        print(f"  studies/{s['id']}.jpg  {img.width}x{img.height}  {len(polygon)} points")
    json.dump(result, open(POLYGONS, "w"), indent=1)
