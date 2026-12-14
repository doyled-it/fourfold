#!/usr/bin/env python3
"""Rasterise the fourfold mark to PNG and ICO. Run: uv run --with pillow assets/brand/build.py

The geometry mirrors fourfold-mark.svg (viewBox 64, squares 30, gap 4, radius 4).
Pillow is used because cairo is not installed on a stock macOS.
"""
import json
from pathlib import Path
from PIL import Image, ImageDraw

HERE = Path(__file__).parent
Q = json.loads((HERE / "palette.json").read_text())["quadrants"]
ORDER = ["auth_left", "auth_right", "lib_left", "lib_right"]
SS = 16  # supersampling factor
# Favicon-size outline: set by the legibility check, see README of the report.
OUTLINE = "#8f8f8f"  # neutral hairline, favicon sizes only (pale tints vanish on white)
OUTLINE_MAX = 48


def render(size, outline=None):
    big = size * SS
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    u = big / 64
    for i, key in enumerate(ORDER):
        x, y = (i % 2) * 34 * u, (i // 2) * 34 * u
        box = [x, y, x + 30 * u - 1, y + 30 * u - 1]
        d.rounded_rectangle(box, radius=4 * u, fill=Q[key])
        if outline:
            d.rounded_rectangle(box, radius=4 * u, outline=outline, width=round(SS * 0.75))
    return img.resize((size, size), Image.LANCZOS)


def main():
    for s in (16, 32, 48, 180, 192, 512):
        render(s, OUTLINE if s <= OUTLINE_MAX else None).save(HERE / f"fourfold-{s}.png")
    ico = [render(s, OUTLINE) for s in (16, 32, 48)]
    ico[2].save(HERE / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)], append_images=ico[:2])


if __name__ == "__main__":
    main()
