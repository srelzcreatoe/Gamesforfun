"""Draws the 256x256 pack_icon.png for both packs (procedural, original art)."""
import math
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 256


def icon():
    im = Image.new('RGBA', (S, S))
    px = im.load()
    for y in range(S):
        for x in range(S):
            t = math.hypot(x - S / 2, y - S * 0.42) / (S * 0.75)
            r = int(200 * (1 - t) + 30 * t)
            g = int(24 * (1 - t) + 6 * t)
            b = int(32 * (1 - t) + 18 * t)
            px[x, y] = (r, g, b, 255)
    web = Image.new('RGBA', (S, S))
    w = ImageDraw.Draw(web)
    # web: spokes and rings from the centre, blended over the background
    cx, cy = S / 2, S * 0.44
    for k in range(12):
        a = k / 12 * math.tau
        w.line([(cx, cy), (cx + math.cos(a) * 200, cy + math.sin(a) * 200)], fill=(255, 225, 225, 80), width=3)
    for rr in (34, 62, 92, 124, 158):
        pts = [(cx + math.cos(k / 12 * math.tau) * rr, cy + math.sin(k / 12 * math.tau) * rr) for k in range(13)]
        w.line(pts, fill=(255, 225, 225, 70), width=3)
    im.alpha_composite(web)
    d = ImageDraw.Draw(im)
    # rift crack down the right side
    crack = [(196, 0), (182, 40), (204, 78), (184, 118), (210, 160), (190, 204), (206, 256)]
    d.line(crack, fill=(255, 140, 40, 255), width=9)
    d.line(crack, fill=(255, 240, 200, 255), width=3)
    # Spider-OS logo, pixel-scaled
    logo = Image.open(os.path.join(ROOT, 'packs/RP/textures/spidey/ui/logo.png')).convert('RGBA')
    big = logo.resize((150, 150), Image.NEAREST)
    im.alpha_composite(big, (int(cx - 75), int(cy - 75)))
    # bevelled frame
    d.rectangle([0, 0, S - 1, S - 1], outline=(18, 4, 6, 255), width=8)
    d.rectangle([8, 8, S - 9, S - 9], outline=(255, 90, 90, 255), width=2)
    return im


if __name__ == '__main__':
    im = icon()
    for pack in ('BP', 'RP'):
        im.save(os.path.join(ROOT, 'packs', pack, 'pack_icon.png'))
    print('pack icons ok')
