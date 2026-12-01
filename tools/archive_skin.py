"""Turns archive photos into building textures with a photocopied look.

Each block has a spec in tools/archive-skin/<block>.json naming, for every
face, the source photo (an id from sources/picks.json), a crop and the face's
size in scene units. Run from the repo root:

    tools/.venv/bin/python tools/archive_skin.py            # every block
    tools/.venv/bin/python tools/archive_skin.py planning-slab

Writes public/textures/archive/<block>-<face>.jpg and regenerates
sources/credits.md. sources/originals is only ever read.

The treatment is deliberately limited to two things:
  - photocopier contrast: crushed blacks, blown highlights, toner grain
  - colour misregistration: red and blue channels offset by a few pixels
"""
import glob
import hashlib
import json
import os
import re
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPECS = os.path.join(ROOT, "tools", "archive-skin")
OUT = os.path.join(ROOT, "public", "textures", "archive")
PICKS = os.path.join(ROOT, "sources", "picks.json")
CREDITS = os.path.join(ROOT, "sources", "credits.md")

PX_PER_UNIT = 64      # texture density; never upscales past the source crop
BLACK_PCT = 8        # luminance percentile pushed to pure black
WHITE_PCT = 93        # luminance percentile pushed to pure white
GRAIN = 0.07          # toner grain strength, 0-1
MISREG_PER_PX = 1 / 350  # channel offset as a fraction of texture width


def seeded_rng(name):
    # Same face, same grain: re-running the script gives identical files.
    return np.random.default_rng(int(hashlib.sha1(name.encode()).hexdigest()[:8], 16))


def crop_to_face(img, crop, size, tile):
    w, h = img.size
    left, top, right, bottom = crop[0] * w, crop[1] * h, crop[2] * w, crop[3] * h
    if not tile:
        # Trim the crop (centred) to the face's exact aspect, so nothing stretches.
        want = size[0] / size[1]
        cw, ch = right - left, bottom - top
        if cw / ch > want:
            trim = (cw - ch * want) / 2
            left, right = left + trim, right - trim
        else:
            trim = (ch - cw / want) / 2
            top, bottom = top + trim, bottom - trim
    return img.crop((round(left), round(top), round(right), round(bottom)))


def resize_for_face(img, size, tile):
    # Height always maps to the face height; a tile keeps its own width.
    target_h = round(size[1] * PX_PER_UNIT)
    scale = min(1.0, target_h / img.height)
    if not tile:
        scale = min(scale, round(size[0] * PX_PER_UNIT) / img.width)
    return img.resize((max(1, round(img.width * scale)), max(1, round(img.height * scale))), Image.LANCZOS)


def photocopy(rgb, rng):
    lum = rgb @ np.array([0.299, 0.587, 0.114])
    lo, hi = np.percentile(lum, [BLACK_PCT, WHITE_PCT])
    # Levels on brightness only: a copier crushes and blows out tone, it doesn't
    # boost colour, so each pixel keeps its original colour offset.
    level = np.clip((lum - lo) / max(hi - lo, 1e-3), 0, 1)
    # A little extra punch in the midtones, like a copier on its darkest setting.
    level = level * level * (3 - 2 * level) * 0.6 + level * 0.4
    out = np.clip(level[..., None] + (rgb - lum[..., None]), 0, 1)

    # Toner grain: clumpy mono noise, heavier where there's more toner (darks).
    h, w = lum.shape
    small = rng.normal(0, 1, (max(1, h // 2), max(1, w // 2))).astype(np.float32)
    noise = np.asarray(Image.fromarray(small).resize((w, h), Image.BILINEAR))
    tone = out.mean(axis=2)
    out = out + (GRAIN * noise * (0.35 + 0.65 * (1 - tone)))[..., None]
    # Stray toner specks on the light areas.
    specks = (rng.random((h, w)) < 0.0015) & (tone > 0.6)
    out[specks] *= 0.25
    return np.clip(out, 0, 1)


def shift(channel, dx, dy, wrap):
    if wrap:
        return np.roll(channel, (dy, dx), axis=(0, 1))
    pad = max(abs(dx), abs(dy))
    padded = np.pad(channel, pad, mode="edge")
    h, w = channel.shape
    return padded[pad - dy:pad - dy + h, pad - dx:pad - dx + w]


def misregister(rgb, wrap):
    d = max(2, round(rgb.shape[1] * MISREG_PER_PX))
    out = rgb.copy()
    out[..., 0] = shift(rgb[..., 0], d, d // 2, wrap)
    out[..., 2] = shift(rgb[..., 2], -d, -(d // 2), wrap)
    return out


def load_specs():
    return [json.load(open(p)) for p in sorted(glob.glob(os.path.join(SPECS, "*.json")))]


def process_block(spec, picks):
    for face in spec["faces"]:
        pick = picks[face["source"]]
        tile = face.get("tile", False)
        img = Image.open(os.path.join(ROOT, "sources", pick["file"])).convert("RGB")
        img = resize_for_face(crop_to_face(img, face["crop"], face["size"], tile), face["size"], tile)
        name = f"{spec['block']}-{face['key']}"
        rgb = np.asarray(img, dtype=np.float32) / 255
        rgb = misregister(photocopy(rgb, seeded_rng(name)), wrap=tile)
        Image.fromarray((rgb * 255).round().astype(np.uint8)).save(os.path.join(OUT, f"{name}.jpg"), quality=82)
        print(f"  {name}.jpg  {img.width}x{img.height}")


def creator_name(raw):
    # Commons "Artist" fields carry extra labels ("Photographer: X :Uploader: Y").
    name = re.sub(r"\s*:?\s*Uploader:.*$", "", raw)
    name = re.sub(r"^(Photographer|Taken by)\s*:?\s*", "", name, flags=re.I)
    return re.sub(r"\s*\(\s*talk\s*\)", "", name).strip(" ,;") or "Unknown"


def write_credits(specs, picks):
    # Built from every spec, so processing one block never drops another's credits.
    where = {}
    for spec in specs:
        for face in spec["faces"]:
            where.setdefault(face["source"], []).append(f"{spec['block']}/{face['key']}")
    lines = [
        "# Archive photo credits", "",
        "Photographs used as building textures. Each was cropped, resized and given a",
        "photocopied treatment (contrast, toner grain, colour misregistration) by",
        "`tools/archive_skin.py`. Adapted versions of share-alike (SA) images are shared",
        "under the same licence; NC images are for non-commercial use only.", ""]
    for source, faces in where.items():
        p = picks[source]
        lines.append(f"- **{p['title']}** by {creator_name(p['creator'])}, {p['licence']}, <{p['page']}>  ")
        lines.append(f"  Used on: {', '.join(faces)}")
    open(CREDITS, "w").write("\n".join(lines) + "\n")


if __name__ == "__main__":
    picks = {p["id"]: p for p in json.load(open(PICKS))}
    os.makedirs(OUT, exist_ok=True)
    specs = load_specs()
    wanted = sys.argv[1:]
    for spec in specs:
        if not wanted or spec["block"] in wanted:
            print(spec["block"])
            process_block(spec, picks)
    write_credits(specs, picks)
    print(f"credits: {os.path.relpath(CREDITS, ROOT)}")
