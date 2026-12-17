"""Custom font glyphs for the HUD (page E6: U+E600-U+E6FF, which vanilla leaves free).

512x512 sheet, 16x16 cells of 32 px. Bar segments are drawn wide so they look right whether the
game trims glyph width or not. Icons are the ability badges scaled down, plus a few small symbols.
"""
from PIL import Image, ImageDraw

import icons_hd

CELL = 32
SEGMENTS = {
    0x00: (70, 230, 90),    # green
    0x01: (235, 50, 60),    # red
    0x02: (255, 196, 40),   # gold
    0x03: (46, 222, 232),   # cyan
    0x04: (170, 90, 255),   # purple
    0x05: (240, 244, 250),  # white
    0x06: None,             # empty slot
    0x07: (70, 140, 255),   # blue
}
BADGES = {0x10: 'ab_swing', 0x11: 'ab_webs', 0x12: 'ab_strike', 0x13: 'ab_gadgets', 0x14: 'ab_sense',
          0x15: 'ab_symbiote', 0x16: 'ab_power', 0x17: 'ab_webs_organic', 0x18: 'spider_wheel'}


def _cell(sheet, idx):
    return (idx % 16) * CELL, (idx // 16) * CELL


def _symbol(d, ox, oy, kind):
    c = lambda x, y: (ox + x, oy + y)
    if kind == 'heart':
        d.ellipse([c(3, 6), c(16, 19)], fill=(235, 40, 60, 255))
        d.ellipse([c(15, 6), c(28, 19)], fill=(235, 40, 60, 255))
        d.polygon([c(4, 14), c(27, 14), c(16, 28)], fill=(235, 40, 60, 255))
    elif kind == 'shield':
        d.polygon([c(5, 4), c(26, 4), c(26, 15), c(16, 28), c(5, 15)], fill=(90, 200, 255, 255),
                  outline=(230, 250, 255, 255))
    elif kind == 'bolt':
        d.polygon([c(18, 2), c(6, 18), c(15, 18), c(12, 30), c(26, 12), c(17, 12)], fill=(120, 230, 255, 255))
    elif kind == 'star':
        import math
        pts = []
        for k in range(10):
            r = 14 if k % 2 == 0 else 6
            a = -math.pi / 2 + k * math.pi / 5
            pts.append(c(16 + math.cos(a) * r, 16 + math.sin(a) * r))
        d.polygon(pts, fill=(255, 200, 40, 255))
    elif kind == 'alert':
        d.polygon([c(16, 3), c(30, 28), c(2, 28)], fill=(235, 50, 60, 255))
        d.rectangle([c(14, 11), c(18, 20)], fill=(255, 255, 255, 255))
        d.rectangle([c(14, 23), c(18, 26)], fill=(255, 255, 255, 255))
    elif kind == 'dot':
        d.ellipse([c(9, 9), c(23, 23)], fill=(70, 230, 90, 255))
    elif kind == 'cross':
        d.line([c(7, 7), c(25, 25)], fill=(235, 50, 60, 255), width=5)
        d.line([c(25, 7), c(7, 25)], fill=(235, 50, 60, 255), width=5)
    elif kind == 'arrow':
        d.polygon([c(8, 5), c(26, 16), c(8, 27), c(12, 16)], fill=(46, 222, 232, 255))
    elif kind == 'fist':
        d.rounded_rectangle([c(6, 8), c(26, 26)], 5, fill=(255, 210, 160, 255))
    elif kind == 'crime':
        d.ellipse([c(4, 4), c(28, 28)], fill=(235, 50, 60, 255))
        d.rectangle([c(14, 8), c(18, 19)], fill=(255, 255, 255, 255))
        d.rectangle([c(14, 22), c(18, 25)], fill=(255, 255, 255, 255))


SYMBOLS = {0x20: 'heart', 0x21: 'shield', 0x22: 'bolt', 0x23: 'star', 0x24: 'alert', 0x25: 'dot', 0x26: 'cross',
           0x27: 'arrow', 0x28: 'fist', 0x29: 'crime'}


def sheet():
    img = Image.new('RGBA', (512, 512), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for idx, col in SEGMENTS.items():
        ox, oy = _cell(img, idx)
        if col is None:
            d.rectangle([ox + 1, oy + 8, ox + 26, oy + 23], fill=(40, 46, 52, 255), outline=(90, 100, 108, 255))
        else:
            hi = tuple(min(255, int(v * 1.25 + 30)) for v in col)
            d.rectangle([ox + 1, oy + 8, ox + 26, oy + 23], fill=col + (255,))
            d.rectangle([ox + 1, oy + 8, ox + 26, oy + 11], fill=hi + (255,))
    for idx, name in BADGES.items():
        ox, oy = _cell(img, idx)
        icon = icons_hd.ICONS[name]().convert('RGBA').resize((CELL, CELL), Image.LANCZOS)
        img.alpha_composite(icon, (ox, oy))
    for idx, kind in SYMBOLS.items():
        ox, oy = _cell(img, idx)
        _symbol(d, ox, oy, kind)
    return img
