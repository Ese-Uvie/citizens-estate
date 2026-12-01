"""Tiles review screenshots into labelled contact sheets for checking.

    tools/.venv/bin/python tools/review/sheet.py <shots-dir> <out-prefix> [names...]
"""
import glob, os, sys
from PIL import Image, ImageDraw

src, prefix = sys.argv[1], sys.argv[2]
names = sys.argv[3:] or [os.path.basename(f)[:-4] for f in sorted(glob.glob(os.path.join(src, "*.png")))]
tiles = []
for n in names:
    im = Image.open(os.path.join(src, n + ".png")).convert("RGB")
    im.thumbnail((700, 450) if im.width > im.height else (260, 560))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 8 + 7 * len(n), 16], fill="black"); d.text((4, 2), n, fill="yellow")
    tiles.append(im)
for k in range(0, len(tiles), 4):
    group = tiles[k:k + 4]
    w = sum(t.width for t in group[:2]) + 10
    rows = [group[:2], group[2:4]]
    h = sum(max((t.height for t in r), default=0) for r in rows) + 10
    sheet = Image.new("RGB", (max(w, 720), h), "white")
    y = 0
    for r in rows:
        x = 0
        for t in r:
            sheet.paste(t, (x, y)); x += t.width + 10
        y += max((t.height for t in r), default=0) + 10
    sheet.save(f"{prefix}-{k // 4}.jpg", quality=80)
    print(f"{prefix}-{k // 4}.jpg")
