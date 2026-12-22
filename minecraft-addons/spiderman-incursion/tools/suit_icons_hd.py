"""64x64 inventory icons for every suit piece: small oblique 3D views built from the 256x256 suit skins.

    python3 tools/suit_icons_hd.py [suit ids]
"""
import glob
import os
import sys

from PIL import Image, ImageEnhance, ImageFilter

sys.path.insert(0, os.path.dirname(__file__))
from art import face_rect  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), '..', 'packs', 'RP', 'textures', 'spidey')
OUT = 64
SS = 4  # supersampling


OVER = {'head': 'hat', 'body': 'jacket', 'rarm': 'rsleeve', 'larm': 'lsleeve', 'rleg': 'rpants', 'lleg': 'lpants'}


def crop(skin, part, face, y0=0.0, y1=1.0):
    s = skin.width // 64

    def cut(name):
        x, y, w, h = face_rect(name, face)
        return skin.crop((x * s, int((y + h * y0) * s), (x + w) * s, int((y + h * y1) * s)))
    im = cut(part).convert('RGBA')
    # eyes, emblems and raised webbing live on the second layer
    im.alpha_composite(cut(OVER[part]).convert('RGBA'))
    return im


def shade(im, k):
    a = im.getchannel('A')
    out = ImageEnhance.Brightness(im.convert('RGB')).enhance(k)
    out.putalpha(a)
    return out


def quad(canvas, tex, pts):
    """Paste `tex` onto the parallelogram pts = (top-left, top-right, bottom-left)."""
    (x0, y0), (x1, y1), (x2, y2) = pts
    w, h = tex.size
    ax, ay, bx, by = x1 - x0, y1 - y0, x2 - x0, y2 - y0
    det = ax * by - ay * bx
    # canvas -> texture (inverse of the affine map)
    m = (w * by / det, -w * bx / det, w * (y0 * bx - x0 * by) / det,
         -h * ay / det, h * ax / det, h * (x0 * ay - y0 * ax) / det)
    layer = tex.transform(canvas.size, Image.AFFINE, m, Image.NEAREST, fillcolor=(0, 0, 0, 0))
    canvas.alpha_composite(layer)


def box(canvas, skin, part, x, y, w, h, d, y0=0.0, y1=1.0, top=True):
    """Front at (x, y) sized w x h, with the side and top receding by d to the upper right."""
    dx, dy = d * 0.62, -d * 0.38
    side = 'left' if part != 'rarm' else 'left'
    if top and y0 == 0:
        quad(canvas, shade(crop(skin, part, 'top'), 1.12), ((x + dx, y + dy), (x + w + dx, y + dy), (x, y)))
    elif top:
        # the dark opening of a boot
        im = Image.new('RGBA', (4, 4), (20, 18, 26, 255))
        quad(canvas, im, ((x + dx, y + dy), (x + w + dx, y + dy), (x, y)))
    quad(canvas, shade(crop(skin, part, side, y0, y1), 0.62), ((x + w, y), (x + w + dx, y + dy), (x + w, y + h)))
    quad(canvas, crop(skin, part, 'front', y0, y1), ((x, y), (x + w, y), (x, y + h)))


def finish(canvas):
    im = canvas.resize((OUT, OUT), Image.LANCZOS)
    a = im.getchannel('A').point(lambda v: 255 if v > 110 else 0)
    im.putalpha(a)
    # dark outline plus a soft rim on the upper left
    ring = a.filter(ImageFilter.MaxFilter(3))
    out = Image.new('RGBA', im.size, (0, 0, 0, 0))
    out.paste((12, 11, 16, 255), (0, 0), ring)
    out.alpha_composite(im)
    px, ap = out.load(), a.load()
    for y in range(1, OUT):
        for x in range(1, OUT):
            if ap[x, y] and (not ap[x - 1, y] or not ap[x, y - 1]):
                r, g, b, _ = px[x, y]
                px[x, y] = (min(255, r + 46), min(255, g + 46), min(255, b + 46), 255)
    return out


def icons(skin):
    n = OUT * SS
    res = {}
    c = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    box(c, skin, 'head', 34, 66, 146, 146, 90)
    res['mask'] = finish(c)
    c = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    u = 13.2
    box(c, skin, 'rarm', 10, 62, 4 * u, 12 * u, 4 * u)
    box(c, skin, 'body', 10 + 4 * u, 62, 8 * u, 12 * u, 4 * u)
    box(c, skin, 'larm', 10 + 12 * u, 62, 4 * u, 12 * u, 4 * u)
    res['chest'] = finish(c)
    c = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    u = 17.0
    box(c, skin, 'rleg', 40, 40, 4 * u, 12 * u, 4 * u, y1=0.95)
    box(c, skin, 'lleg', 44 + 4 * u, 40, 4 * u, 12 * u, 4 * u, y1=0.95)
    res['legs'] = finish(c)
    c = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    u = 22.0
    for i, part in enumerate(('rleg', 'lleg')):
        x = 18 + i * (4 * u + 18)
        box(c, skin, part, x, 78, 4 * u, 6.2 * u, 4 * u, y0=0.52)
    res['boots'] = finish(c)
    return res


if __name__ == '__main__':
    want = sys.argv[1:] or [os.path.basename(p)[:-4] for p in glob.glob(os.path.join(ROOT, 'suits', '*.png'))]
    for sid in want:
        skin = Image.open(os.path.join(ROOT, 'suits', sid + '.png')).convert('RGBA')
        for piece, im in icons(skin).items():
            im.save(os.path.join(ROOT, 'items', f'{sid}_{piece}.png'))
        print(sid, skin.size)
