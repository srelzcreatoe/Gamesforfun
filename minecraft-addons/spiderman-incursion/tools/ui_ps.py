"""Menu textures in a console-game style, 3.0 look: midnight glass with cut corners, thin crimson
lines, and gold for whatever is selected. Original artwork. Every panel is a nine-slice so borders
stay crisp."""
import math

from PIL import Image, ImageDraw, ImageFilter

RED = (236, 44, 64)        # lines
RED_DIM = (120, 30, 52)
GOLD = (255, 196, 84)      # the selection
CLEAR = (0, 0, 0, 0)


def _grad(w, h, top, bottom, alpha=255):
    img = Image.new('RGBA', (w, h))
    px = img.load()
    for y in range(h):
        t = y / max(1, h - 1)
        c = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
        for x in range(w):
            px[x, y] = c + (alpha,)
    return img


def _cut(img, n, edge=None):
    """Cuts the top-left and bottom-right corners at 45 degrees and draws the new edge."""
    w, h = img.size
    px = img.load()
    for y in range(n):
        for x in range(n - y):
            px[x, y] = CLEAR
            px[w - 1 - x, h - 1 - y] = CLEAR
    if edge:
        for i in range(n + 1):
            px[n - i, i] = edge
            px[w - 1 - n + i, h - 1 - i] = edge
    return img


def panel():
    """Main window, 64x64, nine-slice 8."""
    img = _grad(64, 64, (26, 18, 44), (10, 8, 20), 240)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 63, 63], outline=RED_DIM + (255,))
    # brackets on the two square corners
    for (x, y, sx, sy) in [(62, 1, -1, 1), (1, 62, 1, -1)]:
        d.line([(x, y), (x + 6 * sx, y)], fill=RED + (255,))
        d.line([(x, y), (x, y + 6 * sy)], fill=RED + (255,))
    return _cut(img, 6, RED + (255,))


def header():
    """Top bar, 64x24, nine-slice [4, 4, 4, 4]: near-black strip with a crimson underline."""
    img = _grad(64, 24, (12, 8, 20), (32, 16, 40), 250)
    d = ImageDraw.Draw(img)
    d.line([(0, 22), (63, 22)], fill=RED + (255,))
    d.line([(0, 23), (63, 23)], fill=(110, 20, 40, 255))
    return img


def tab():
    """Active tab under the title, 32x16, nine-slice 3: gold bar at the bottom."""
    img = Image.new('RGBA', (32, 16), CLEAR)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 31, 15], fill=(86, 22, 44, 180))
    d.rectangle([0, 13, 31, 15], fill=GOLD + (255,))
    return img


def tile(state):
    """List tile, 32x32, nine-slice 4."""
    if state == 'default':
        img = _grad(32, 32, (40, 28, 62), (24, 17, 40), 236)
        d = ImageDraw.Draw(img)
        d.rectangle([0, 0, 31, 31], outline=(96, 58, 96, 255))
        d.line([(3, 1), (30, 1)], fill=(150, 96, 140, 130))
        d.rectangle([0, 3, 1, 31], fill=RED_DIM + (255,))
        return _cut(img, 3, (96, 58, 96, 255))
    if state == 'hover':
        img = _grad(32, 32, (126, 30, 54), (74, 16, 38), 248)
        d = ImageDraw.Draw(img)
        d.rectangle([0, 0, 31, 31], outline=GOLD + (255,))
        d.rectangle([1, 1, 30, 30], outline=(255, 226, 160, 110))
        d.rectangle([0, 3, 2, 31], fill=GOLD + (255,))
        return _cut(img, 3, GOLD + (255,))
    if state == 'pressed':
        img = _grad(32, 32, (84, 16, 38), (150, 34, 60), 252)
        ImageDraw.Draw(img).rectangle([0, 0, 31, 31], outline=(255, 236, 190, 255), width=2)
        return _cut(img, 3, (255, 236, 190, 255))
    img = _grad(32, 32, (20, 16, 28), (14, 11, 20), 222)
    ImageDraw.Draw(img).rectangle([0, 0, 31, 31], outline=(50, 42, 60, 255))
    return _cut(img, 3, (50, 42, 60, 255))


def card():
    """Info card, 64x64, nine-slice [6, 18, 6, 6]: dark body, crimson title band on top."""
    img = _grad(64, 64, (22, 15, 36), (11, 8, 20), 246)
    d = ImageDraw.Draw(img)
    for y in range(16):
        t = y / 15
        d.line([(0, y), (63, y)], fill=(int(206 - 60 * t), int(34 - 10 * t), int(58 - 8 * t), 255))
    d.rectangle([0, 0, 63, 0], fill=(255, 150, 150, 255))
    d.rectangle([0, 0, 63, 63], outline=RED_DIM + (255,))
    d.line([(0, 16), (63, 16)], fill=GOLD + (255,))
    return _cut(img, 5, RED + (255,))


def glow():
    """Soft light behind the character preview, 128x128 (stretched, no nine-slice)."""
    n = 256
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    px = img.load()
    for y in range(n):
        for x in range(n):
            dx, dy = (x - n / 2) / (n / 2), (y - n * 0.55) / (n / 2)
            r = math.sqrt(dx * dx * 1.6 + dy * dy)
            a = max(0.0, 1 - r) ** 1.8
            c = (int(120 + 135 * a), int(40 + 70 * a), int(80 + 30 * a))
            px[x, y] = c + (int(150 * a),)
    return img.resize((128, 128), Image.LANCZOS)


def floor():
    """Glowing ring the character stands on, 128x32."""
    img = Image.new('RGBA', (512, 128), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse([20, 30, 492, 110], outline=RED + (235,), width=6)
    d.ellipse([90, 48, 422, 92], outline=GOLD + (170,), width=3)
    soft = img.filter(ImageFilter.GaussianBlur(6))
    soft.alpha_composite(img)
    return soft.resize((128, 32), Image.LANCZOS)


def badge():
    """Small square badge for the level number, 32x32, nine-slice 4."""
    img = Image.new('RGBA', (32, 32), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 31, 31], fill=(150, 20, 40, 245), outline=GOLD + (255,))
    return img


NINESLICE = {
    'ps_panel': (8, (64, 64)),
    'ps_header': ([4, 4, 4, 4], (64, 24)),
    'ps_tab': (3, (32, 16)),
    'ps_tile': (4, (32, 32)),
    'ps_tile_hover': (4, (32, 32)),
    'ps_tile_pressed': (4, (32, 32)),
    'ps_tile_locked': (4, (32, 32)),
    'ps_card': ([6, 18, 6, 6], (64, 64)),
    'ps_badge': (4, (32, 32)),
}


def textures():
    return {
        'ps_panel': panel(),
        'ps_header': header(),
        'ps_tab': tab(),
        'ps_tile': tile('default'),
        'ps_tile_hover': tile('hover'),
        'ps_tile_pressed': tile('pressed'),
        'ps_tile_locked': tile('locked'),
        'ps_card': card(),
        'ps_glow': glow(),
        'ps_floor': floor(),
        'ps_badge': badge(),
    }


if __name__ == '__main__':
    import os
    out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'packs/RP/textures/spidey/ui')
    for name, im in textures().items():
        im.save(os.path.join(out, name + '.png'))
    print('menu theme ok')
