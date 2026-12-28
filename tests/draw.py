"""Turns the drawings saved by run.js or picture.js into PNG files. Needs: pip install pillow
Usage: python3 tests/draw.py <drawings.json> <output folder> <monospace .ttf file>"""
import json, sys
from PIL import Image, ImageDraw, ImageFont
shots, out, font = json.load(open(sys.argv[1])), sys.argv[2], sys.argv[3]
fonts = {}
for name, shot in shots.items():
    im = Image.new("RGB", (shot["w"], shot["h"]))
    d = ImageDraw.Draw(im)
    for o in shot["ops"]:
        c = tuple(round(max(0, min(1, x or 0)) * 255) for x in o[1][:3])
        if o[0] == "rect" and o[4] > 0 and o[5] > 0:
            d.rectangle([o[2], o[3], o[2] + o[4] - 1, o[3] + o[5] - 1], fill=c)
        elif o[0] == "line":
            d.line(o[2:6], fill=c)
        elif o[0] == "text":
            f = fonts.setdefault(o[4], ImageFont.truetype(font, o[4]))
            d.text((o[2], o[3]), o[5], font=f, fill=c)
    im.save(f"{out}/{name}.png")
