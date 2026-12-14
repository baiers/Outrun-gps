"""Puts screenshots on one sheet, three across, each with its label.

    python3 -I tools/contact-sheet.py OUT.png IMG1 LABEL1 IMG2 LABEL2 ...

Used by tools/trip-replay.cjs (the trip's clock under each picture).
"""

import sys

from PIL import Image, ImageDraw

out, rest = sys.argv[1], sys.argv[2:]
items = list(zip(rest[0::2], rest[1::2]))
images = [Image.open(p).convert("RGB") for p, _ in items]
w, h = images[0].size
scale = min(1.0, 600 / w)
tw, th = int(w * scale), int(h * scale)
cols = 3
rows = (len(images) + cols - 1) // cols
label_h = 18
sheet = Image.new("RGB", (cols * tw + (cols + 1) * 6, rows * (th + label_h) + (rows + 1) * 6), (20, 20, 20))
draw = ImageDraw.Draw(sheet)
for i, (img, (_, label)) in enumerate(zip(images, items)):
    x = 6 + (i % cols) * (tw + 6)
    y = 6 + (i // cols) * (th + label_h + 6)
    sheet.paste(img.resize((tw, th)), (x, y))
    draw.text((x + 4, y + th + 3), label, fill=(255, 255, 255))
sheet.save(out)
