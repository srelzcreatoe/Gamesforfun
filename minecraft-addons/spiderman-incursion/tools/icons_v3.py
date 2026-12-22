"""HD 32x32 item icons added in 3.0: the materials and sigils of the Doomsday and Secret Wars sagas.

    python3 tools/icons_v3.py
All original artwork (same vector-then-downscale style as icons_hd.py).
"""
import math
import os

from PIL import ImageDraw

from icons_hd import S, layer, mask, gradient, fill, glow, finish, rgba
from icons_v23 import poly_mask, sparkle

OUT = os.path.join(os.path.dirname(__file__), '..', 'packs', 'RP', 'textures', 'spidey', 'items')


def ngon(cx, cy, r, n, rot=0.0, ry=None):
    ry = ry or r
    return [(cx + math.cos(rot + i * 2 * math.pi / n) * r, cy + math.sin(rot + i * 2 * math.pi / n) * ry) for i in range(n)]


def doom_alloy():
    """A bevelled plate of Latverian steel with a green power line and rivets."""
    img = layer()
    outer = [(52, 40), (190, 24), (232, 74), (206, 214), (70, 232), (24, 178)]
    m = poly_mask(outer)
    img = glow(img, m, rgba('#1fae5a'), radius=10, strength=0.8)
    fill(img, m, gradient(rgba('#dfe6ea'), rgba('#5a656e'), angle=60))
    cx, cy = 128, 128
    inner = [(cx + (x - cx) * 0.78, cy + (y - cy) * 0.78) for x, y in outer]
    fill(img, poly_mask(inner), gradient(rgba('#aab4bb'), rgba('#3d464e'), angle=60))
    core = poly_mask([(96, 96), (164, 88), (156, 160), (92, 168)])
    img = glow(img, core, rgba('#35ff8a'), radius=16, strength=1.6)
    fill(img, core, gradient(rgba('#d8ffe6'), rgba('#18b05a'), angle=70))
    d = ImageDraw.Draw(img)
    d.line([(60, 60), (96, 96)], fill=rgba('#35ff8a'), width=9)
    d.line([(156, 160), (190, 196)], fill=rgba('#35ff8a'), width=9)
    for x, y in ((182, 48), (212, 82), (48, 176), (82, 212)):
        d.ellipse([x - 9, y - 9, x + 9, y + 9], fill=rgba('#f4f8fa'), outline=rgba('#2b3238'), width=3)
    return img


def cosmic_shard():
    """A splinter of a rebuilt universe: white crystal with a starfield inside."""
    img = layer()
    pts = [(134, 14), (196, 104), (164, 238), (108, 238), (62, 118)]
    m = poly_mask(pts)
    img = glow(img, m, rgba('#5ad8ff'), radius=20, strength=1.6)
    fill(img, m, gradient(rgba('#ffffff'), rgba('#5ab8ff'), angle=90))
    fill(img, poly_mask([(134, 14), (138, 116), (112, 236), (62, 118)]), gradient(rgba('#3a2c8c'), rgba('#0b1038'), angle=80))
    fill(img, poly_mask([(138, 116), (196, 104), (164, 238), (112, 236)]), gradient(rgba('#dff6ff'), rgba('#3a86e0'), angle=70))
    d = ImageDraw.Draw(img)
    for x, y, r in ((98, 112, 6), (116, 150, 4), (108, 190, 5), (124, 74, 4), (90, 134, 3)):
        d.ellipse([x - r, y - r, x + r, y + r], fill=rgba('#ffffff'))
    img = sparkle(img, 176, 70, 34, rgba('#a8ecff'))
    return sparkle(img, 74, 206, 22, rgba('#c8b8ff'))


def medal(rim1, rim2, face1, face2, halo):
    img = layer()
    m = poly_mask(ngon(128, 128, 108, 8, math.pi / 8))
    img = glow(img, m, rgba(halo), radius=14, strength=1.1)
    fill(img, m, gradient(rgba(rim1), rgba(rim2), angle=60))
    fill(img, poly_mask(ngon(128, 128, 84, 8, math.pi / 8)), gradient(rgba(face1), rgba(face2), angle=80))
    d = ImageDraw.Draw(img)
    for x, y in ngon(128, 128, 96, 8, 0):
        d.ellipse([x - 7, y - 7, x + 7, y + 7], fill=rgba('#fff4d0'))
    return img


def sigil_gamma():
    img = medal('#d8e0a0', '#5d6a2a', '#1d4a1c', '#0b1f0c', '#58e040')
    m = mask()
    d = ImageDraw.Draw(m)
    for k in range(3):
        a = math.radians(-90 + k * 120)
        d.pieslice([128 - 66, 128 - 66, 128 + 66, 128 + 66], math.degrees(a) - 28, math.degrees(a) + 28, fill=255)
    hole = ImageDraw.Draw(m)
    hole.ellipse([128 - 24, 128 - 24, 128 + 24, 128 + 24], fill=0)
    hole.ellipse([128 - 14, 128 - 14, 128 + 14, 128 + 14], fill=255)
    img = glow(img, m, rgba('#6cff4a'), radius=14, strength=1.6)
    fill(img, m, gradient(rgba('#f0ffd8'), rgba('#54d838'), angle=90))
    return img


def sigil_time():
    img = medal('#ffe9a0', '#9a6412', '#123a5c', '#081a30', '#ffc23d')
    m = poly_mask([(88, 72), (168, 72), (134, 128), (168, 184), (88, 184), (122, 128)])
    img = glow(img, m, rgba('#ffcf4a'), radius=14, strength=1.5)
    fill(img, m, gradient(rgba('#fff6cc'), rgba('#e09a18'), angle=90))
    fill(img, poly_mask([(104, 84), (152, 84), (130, 120), (126, 120)]), rgba('#123a5c'))
    fill(img, poly_mask([(128, 150), (146, 176), (110, 176)]), rgba('#fff9e0'))
    d = ImageDraw.Draw(img)
    d.rectangle([80, 62, 176, 76], fill=rgba('#ffe08a'))
    d.rectangle([80, 180, 176, 194], fill=rgba('#c47a10'))
    return img


def sigil_night():
    img = medal('#c8b8e8', '#3a2c5c', '#1a1024', '#05030a', '#a04cff')
    fang = mask()
    d = ImageDraw.Draw(fang)
    # a jagged grin and two slanted eyes
    d.polygon([(66, 138), (82, 176), (94, 146), (108, 188), (122, 150), (134, 150), (148, 188), (162, 146), (174, 176), (190, 138),
               (160, 134), (96, 134)], fill=255)
    d.polygon([(70, 82), (118, 112), (92, 118), (76, 106)], fill=255)
    d.polygon([(186, 82), (138, 112), (164, 118), (180, 106)], fill=255)
    img = glow(img, fang, rgba('#c86cff'), radius=14, strength=1.4)
    fill(img, fang, gradient(rgba('#ffffff'), rgba('#c8a8f0'), angle=90))
    return img


ICONS = {f.__name__: f for f in (doom_alloy, cosmic_shard, sigil_gamma, sigil_time, sigil_night)}

if __name__ == '__main__':
    for name, fn in ICONS.items():
        finish(fn()).save(os.path.join(OUT, name + '.png'))
        print(name)
