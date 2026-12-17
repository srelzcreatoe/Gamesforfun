"""Custom font glyphs for the HUD (page E6: U+E600-U+E6FF, which vanilla leaves free).

512x512 sheet, 16x16 cells of 32 px. Bedrock draws a glyph at one font pixel per sheet pixel,
centred on the text line, and trims the empty columns on its right. So every glyph is drawn
text-sized (8-10 px tall) at the left edge of its cell, centred on row 16: a 26 px glyph would
come out over three times the height of the text (it did in 2.0.0).
"""
from PIL import Image, ImageDraw

import icons_hd

CELL = 32
MID = 16          # glyph rows are centred on the text line
SEG_W, SEG_H = 4, 8
ICON = 10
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
    """9x9 pixel-art symbols, top-left at (ox, oy)."""
    px = lambda pts, col: [d.point((ox + x, oy + y), fill=col) for x, y in pts]
    rows = lambda art, pal: [d.point((ox + x, oy + y), fill=pal[ch])
                             for y, line in enumerate(art) for x, ch in enumerate(line) if ch in pal]
    R, W, C, Y, B, S = (235, 50, 60, 255), (255, 255, 255, 255), (46, 222, 232, 255), (255, 200, 40, 255), \
        (120, 230, 255, 255), (255, 210, 160, 255)
    art = {
        'heart': ['.RR.RR...', 'RRRRRRR..', 'RRRRRRR..', '.RRRRR...', '..RRR....', '...R.....'],
        'shield': ['BBBBBBB', 'BWBBBBB', 'BWBBBBB', 'BBBBBBB', '.BBBBB.', '..BBB..', '...B...'],
        'bolt': ['...BB', '..BB.', '.BBBB', 'BBBB.', '..BB.', '.BB..', '.B...'],
        'star': ['....Y....', '...YYY...', 'YYYYYYYYY', '.YYYYYYY.', '..YYYYY..', '.YYY.YYY.', '.YY...YY.'],
        'alert': ['...R...', '..RWR..', '..RWR..', '.RRWRR.', '.RRRRR.', 'RRRWRRR', 'RRRRRRR'],
        'dot': ['.GGG.', 'GGGGG', 'GGGGG', 'GGGGG', '.GGG.'],
        'cross': ['R.....R', '.R...R.', '..R.R..', '...R...', '..R.R..', '.R...R.', 'R.....R'],
        'arrow': ['CC.....', '.CCC...', '..CCCC.', '..CCCCC', '..CCCC.', '.CCC...', 'CC.....'],
        'fist': ['.SSSS.', 'SSSSSS', 'SSSSSS', 'SSSSSS', '.SSSSS', '..SSS.'],
        'crime': ['..RRR..', '.RRWRR.', 'RRRWRRR', 'RRRWRRR', 'RRRRRRR', '.RRWRR.', '..RRR..'],
    }[kind]
    pal = {'R': R, 'W': W, 'C': C, 'Y': Y, 'B': B, 'S': S, 'G': (70, 230, 90, 255)}
    rows(art, pal)
    del px


SYMBOLS = {0x20: 'heart', 0x21: 'shield', 0x22: 'bolt', 0x23: 'star', 0x24: 'alert', 0x25: 'dot', 0x26: 'cross',
           0x27: 'arrow', 0x28: 'fist', 0x29: 'crime'}


def sheet():
    img = Image.new('RGBA', (512, 512), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    top = MID - SEG_H // 2
    for idx, col in SEGMENTS.items():
        ox, oy = _cell(img, idx)
        box = [ox, oy + top, ox + SEG_W - 1, oy + top + SEG_H - 1]
        if col is None:
            d.rectangle(box, fill=(40, 46, 52, 255), outline=(96, 106, 114, 255))
        else:
            hi = tuple(min(255, int(v * 1.25 + 30)) for v in col)
            d.rectangle(box, fill=col + (255,))
            d.line([box[0], box[1], box[2], box[1]], fill=hi + (255,))
    for idx, name in BADGES.items():
        ox, oy = _cell(img, idx)
        icon = icons_hd.ICONS[name]().convert('RGBA').resize((ICON, ICON), Image.LANCZOS)
        img.alpha_composite(icon, (ox, oy + MID - ICON // 2))
    for idx, kind in SYMBOLS.items():
        ox, oy = _cell(img, idx)
        _symbol(d, ox, oy + MID - 4, kind)
    return img
