"""Menu tiles for gadgets, suit mods, skill branches and symbiote powers (64x64, original art).

Each one is a round badge (the same style as the hotbar abilities) with a glowing glyph drawn from
simple vector shapes.
"""
import math

from PIL import Image, ImageDraw

from icons_hd import badge, fill, finish, gloss, glow, gradient, layer, mask, rgba, spider_emblem, web_splat

SIZE = 64
C = 128


def make(ring, draw, glow_c, top, bottom, inner=('#1c2430', '#05080c')):
    img, inner_m = badge(ring[0], ring[1], inner[0], inner[1])
    m = mask()
    draw(ImageDraw.Draw(m))
    g = glow(layer(), m, rgba(glow_c), radius=9, strength=1.4)
    fill(g, m, gradient(rgba(top), rgba(bottom), angle=90))
    img.alpha_composite(Image.composite(g, layer(), inner_m))
    return finish(gloss(img, inner_m), size=SIZE)


def poly_star(d, cx, cy, r0, r1, n, rot=0.0):
    pts = []
    for k in range(n * 2):
        a = rot + k * math.pi / n
        r = r1 if k % 2 == 0 else r0
        pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    d.polygon(pts, fill=255)


def bolt(d, cx, cy, s, w=255):
    d.polygon([(cx + 0.1 * s, cy - s), (cx - 0.45 * s, cy + 0.1 * s), (cx - 0.02 * s, cy + 0.1 * s),
               (cx - 0.15 * s, cy + s), (cx + 0.45 * s, cy - 0.15 * s), (cx + 0.02 * s, cy - 0.15 * s)], fill=w)


def fist(d, cx, cy, s):
    d.rounded_rectangle([cx - s, cy - 0.55 * s, cx + 0.8 * s, cy + 0.75 * s], radius=int(0.3 * s), fill=255)
    for k in range(4):
        x = cx - s + k * 0.45 * s
        d.rounded_rectangle([x, cy - 0.95 * s, x + 0.42 * s, cy - 0.2 * s], radius=int(0.16 * s), fill=255)
    d.rounded_rectangle([cx + 0.5 * s, cy - 0.3 * s, cx + 1.05 * s, cy + 0.3 * s], radius=int(0.2 * s), fill=255)


def tendril(d, x0, y0, x1, y1, bend, width):
    pts = []
    for i in range(24):
        t = i / 23
        x = x0 + (x1 - x0) * t + math.sin(t * math.pi) * bend[0]
        y = y0 + (y1 - y0) * t + math.sin(t * math.pi) * bend[1]
        pts.append((x, y))
    for i in range(len(pts) - 1):
        w = int(width * (1 - i / len(pts)) + 3)
        d.line([pts[i], pts[i + 1]], fill=255, width=w)


# ------------------------------------------------------------------ gadgets
def g_bomb(d):
    web_splat(d, C, C, 84, 255, width=6, rings=2, spokes=10, start=0.1)
    d.ellipse([C - 30, C - 30, C + 30, C + 30], fill=255)


def g_electric(d):
    web_splat(d, C, C, 80, 160, width=5, rings=2, spokes=8, start=0.2)
    bolt(d, C, C, 70)


def g_impact(d):
    d.ellipse([C - 46, C - 46, C + 46, C + 46], fill=255)
    for k in range(3):
        x = 40 - k * 16
        d.line([(x, C - 40 + k * 40), (x + 36, C - 40 + k * 40)], fill=200, width=10)
    poly_star(d, C + 58, C - 58, 10, 26, 6)


def g_burst(d):
    for k in range(12):
        a = k * math.pi / 6
        d.line([(C + math.cos(a) * 26, C + math.sin(a) * 26), (C + math.cos(a) * 96, C + math.sin(a) * 96)], fill=255, width=9)
        d.ellipse([C + math.cos(a) * 96 - 10, C + math.sin(a) * 96 - 10, C + math.cos(a) * 96 + 10,
                   C + math.sin(a) * 96 + 10], fill=255)
    d.ellipse([C - 24, C - 24, C + 24, C + 24], fill=255)


def g_trap(d):
    d.polygon([(C - 80, C + 40), (C + 80, C + 40), (C + 54, C + 70), (C - 54, C + 70)], fill=255)
    web_splat(d, C, C - 6, 62, 255, width=6, rings=2, spokes=8, start=0.39)
    d.ellipse([C - 14, C - 20, C + 14, C + 8], fill=255)


def g_drones(d):
    for (cx, cy, s) in ((C - 34, C + 18, 34), (C + 40, C - 30, 26)):
        d.ellipse([cx - s * 0.7, cy - s * 0.55, cx + s * 0.7, cy + s * 0.55], fill=255)
        for side in (-1, 1):
            for k in range(3):
                y = cy - s * 0.3 + k * s * 0.3
                d.line([(cx + side * s * 0.6, y), (cx + side * s * 1.25, y - s * 0.35 + k * s * 0.3),
                        (cx + side * s * 1.45, y + s * 0.2)], fill=255, width=6, joint='curve')
    d.line([(C - 10, C + 60), (C + 70, C + 60)], fill=140, width=5)


def g_shield(d):
    d.chord([C - 92, C - 80, C + 92, C + 104], 180, 360, fill=255)
    d.rectangle([C - 92, C + 10, C + 92, C + 22], fill=255)


def g_shield_holes(d):
    g_shield(d)
    for k in range(5):
        a = math.pi + (k + 0.5) * math.pi / 5
        d.line([(C, C + 12), (C + math.cos(a) * 92, C + 12 + math.sin(a) * 92)], fill=0, width=5)
    for r in (34, 64):
        d.arc([C - r, C + 12 - r, C + r, C + 12 + r], 180, 360, fill=0, width=5)


def g_gravity(d):
    for k, r in enumerate((90, 66, 42)):
        d.arc([C - r, C - r + 30, C + r, C + r + 30], 200, 340, fill=255 - k * 40, width=10)
    d.polygon([(C, C - 92), (C - 34, C - 44), (C + 34, C - 44)], fill=255)
    d.rectangle([C - 12, C - 48, C + 12, C + 10], fill=255)


def g_blast(d):
    for k, r in enumerate((40, 70, 100)):
        d.arc([C - 100 - r + 60, C - r, C - 100 + r + 60, C + r], -50, 50, fill=255, width=14 - k * 3)
    d.ellipse([C - 96, C - 18, C - 60, C + 18], fill=255)


# ------------------------------------------------------------------ suit mods
def m_heavy(d):
    fist(d, C - 8, C + 8, 56)


def m_shock(d):
    d.polygon([(C, C - 92), (C + 76, C - 62), (C + 66, C + 30), (C, C + 92), (C - 66, C + 30), (C - 76, C - 62)], fill=255)
    d.polygon([(C, C - 62), (C + 46, C - 42), (C + 40, C + 20), (C, C + 60), (C - 40, C + 20), (C - 46, C - 42)], fill=0)
    d.rectangle([C - 10, C - 40, C + 10, C + 40], fill=255)


def m_websaver(d):
    d.rounded_rectangle([C - 40, C - 82, C + 40, C + 82], radius=20, fill=255)
    d.rounded_rectangle([C - 24, C - 64, C + 24, C + 64], radius=12, fill=0)
    for k in range(4):
        d.rectangle([C - 18, C + 38 - k * 30, C + 18, C + 56 - k * 30], fill=255)


def m_focus(d):
    for k in range(5):
        x = C - 84 + k * 36
        h = 30 + k * 26
        d.rectangle([x, C + 70 - h, x + 26, C + 70], fill=255)
    d.polygon([(C + 70, C - 92), (C + 96, C - 56), (C + 44, C - 56)], fill=255)


def m_recovery(d):
    d.rectangle([C - 22, C - 84, C + 22, C + 84], fill=255)
    d.rectangle([C - 84, C - 22, C + 84, C + 22], fill=255)


def m_reflex(d):
    spider_emblem(d, C, C - 6, 46, 255)
    for r in (86, 100):
        d.arc([C - r, C - r, C + r, C + r], 200, 250, fill=200, width=6)
        d.arc([C - r, C - r, C + r, C + r], 290, 340, fill=200, width=6)


def m_air(d):
    d.polygon([(C - 92, C + 10), (C, C - 40), (C + 92, C + 10), (C, C - 8)], fill=255)
    for k in range(3):
        y = C + 34 + k * 22
        d.line([(C - 60 + k * 14, y), (C + 60 - k * 14, y)], fill=200 - k * 40, width=8)


def m_gadgeteer(d):
    poly_star(d, C, C, 54, 86, 8, rot=math.pi / 8)
    d.ellipse([C - 34, C - 34, C + 34, C + 34], fill=0)
    bolt(d, C, C, 30)


# ------------------------------------------------------------------ skill branches
def b_fighter(d):
    fist(d, C - 8, C + 8, 56)
    for k in range(3):
        a = -2.2 + k * 0.4
        d.line([(C + math.cos(a) * 72, C + math.sin(a) * 72), (C + math.cos(a) * 100, C + math.sin(a) * 100)], fill=255, width=8)


def b_tech(d):
    poly_star(d, C, C, 60, 92, 10, rot=0.1)
    d.ellipse([C - 40, C - 40, C + 40, C + 40], fill=0)
    web_splat(d, C, C, 34, 255, width=5, rings=1, spokes=6)


def b_traversal(d):
    web_splat(d, 70, 64, 24, 255, width=5, rings=1, spokes=7, start=0.3)
    d.line([(70, 64), (124, 132), (170, 170)], fill=255, width=9, joint='curve')
    spider_emblem(d, 174, 176, 32, 255)


# ------------------------------------------------------------------ symbiote powers
def s_lash(d):
    for (x1, y1, b) in ((214, 60, (-20, -30)), (220, 128, (0, -40)), (208, 196, (20, 30))):
        tendril(d, 52, 128, x1, y1, b, 22)


def s_yank(d):
    tendril(d, 214, 70, 60, 150, (30, -50), 24)
    d.ellipse([34, 128, 86, 180], fill=255)


def s_explosion(d):
    poly_star(d, C, C, 34, 100, 9, rot=0.2)
    d.ellipse([C - 26, C - 26, C + 26, C + 26], fill=0)


def s_rage(d):
    # a fanged grin
    d.chord([C - 92, C - 70, C + 92, C + 90], 0, 180, fill=255)
    for k in range(7):
        x = C - 78 + k * 26
        d.polygon([(x, C + 10), (x + 24, C + 10), (x + 12, C + 46 - abs(k - 3) * 6)], fill=0)
    for side in (-1, 1):
        d.polygon([(C + side * 30, C - 70), (C + side * 96, C - 96), (C + side * 70, C - 28)], fill=255)


# ------------------------------------------------------------------ stats
def heart(d):
    d.ellipse([C - 84, C - 70, C - 4, C + 10], fill=255)
    d.ellipse([C + 4, C - 70, C + 84, C + 10], fill=255)
    d.polygon([(C - 82, C - 20), (C + 82, C - 20), (C, C + 86)], fill=255)


def chevrons(d):
    for k in range(3):
        x = C - 70 + k * 46
        d.polygon([(x, C - 64), (x + 30, C - 64), (x + 76, C), (x + 30, C + 64), (x, C + 64), (x + 46, C)], fill=255)


def web_icon(d):
    web_splat(d, C, C, 92, 255, width=7, rings=3, spokes=9, start=0.2)


def st_durability(d):
    d.polygon([(C, C - 92), (C + 76, C - 62), (C + 66, C + 30), (C, C + 92), (C - 66, C + 30), (C - 76, C - 62)], fill=255)
    d.polygon([(C, C - 66), (C + 50, C - 46), (C + 44, C + 18), (C, C + 64)], fill=0)


BLUE = ('#7fd4ff', '#0d3d8a')
GOLD = ('#ffe26a', '#8a5a06')
RED = ('#ff6a5a', '#7a0a10')
GREEN = ('#9cff8a', '#14602a')
PURPLE = ('#c08cff', '#3a0a6a')
DARK = ('#8a8a9a', '#16161e')

WHITE = ('#ffffff', '#b8e8ff', '#7fd4ff')

ICONS = {
    'g_bomb': (GOLD, g_bomb, '#c8f0ff', '#ffffff', '#cfe8ff'),
    'g_electric': (BLUE, g_electric, '#7fe0ff', '#ffffff', '#6ad8ff'),
    'g_impact': (GOLD, g_impact, '#ffe9a0', '#ffffff', '#ffd27a'),
    'g_burst': (GOLD, g_burst, '#c8f0ff', '#ffffff', '#cfe8ff'),
    'g_trap': (GOLD, g_trap, '#c8f0ff', '#ffffff', '#cfe8ff'),
    'g_drones': (RED, g_drones, '#ff6a6a', '#ffd0d0', '#ff3030'),
    'g_shield': (BLUE, g_shield_holes, '#c8f0ff', '#ffffff', '#9ad8ff'),
    'g_gravity': (PURPLE, g_gravity, '#d0a0ff', '#ffffff', '#c08cff'),
    'g_blast': (BLUE, g_blast, '#c8f0ff', '#ffffff', '#9ad8ff'),
    'm_heavy': (RED, m_heavy, '#ff8a7a', '#ffffff', '#ffb0a0'),
    'm_shock': (BLUE, m_shock, '#9ad8ff', '#ffffff', '#9ad8ff'),
    'm_websaver': (DARK, m_websaver, '#c8f0ff', '#ffffff', '#cfe8ff'),
    'm_focus': (GOLD, m_focus, '#ffe27a', '#fff6c0', '#ffb020'),
    'm_recovery': (GREEN, m_recovery, '#9cff8a', '#ffffff', '#7aff8a'),
    'm_reflex': (RED, m_reflex, '#ff6a6a', '#ffffff', '#ff8080'),
    'm_air': (BLUE, m_air, '#c8f0ff', '#ffffff', '#9ad8ff'),
    'm_gadgeteer': (GOLD, m_gadgeteer, '#ffe27a', '#fff6c0', '#ffb020'),
    'b_fighter': (RED, b_fighter, '#ff6a6a', '#ffffff', '#ff9a8a'),
    'b_tech': (BLUE, b_tech, '#7fe0ff', '#ffffff', '#6ad8ff'),
    'b_traversal': (GREEN, b_traversal, '#9cff8a', '#ffffff', '#9cff8a'),
    's_lash': (PURPLE, s_lash, '#9a5aff', '#e8e8f0', '#5a5a70'),
    's_yank': (PURPLE, s_yank, '#9a5aff', '#e8e8f0', '#5a5a70'),
    's_explosion': (PURPLE, s_explosion, '#c08cff', '#ffffff', '#8a8aa0'),
    's_rage': (RED, s_rage, '#ff2a2a', '#ffffff', '#d0d0e0'),
    'st_strength': (RED, m_heavy, '#ff6a5a', '#ffffff', '#ff9a8a'),
    'st_durability': (('#ffb060', '#7a3a06'), st_durability, '#ffb060', '#fff0d0', '#ffa040'),
    'st_health': (GREEN, heart, '#7aff8a', '#e8ffe8', '#4adf6a'),
    'st_speed': (BLUE, chevrons, '#7fe0ff', '#ffffff', '#6ad8ff'),
    'st_sense': (('#fff27a', '#8a7a06'), m_reflex, '#ffe060', '#ffffff', '#ffe27a'),
    'st_webs': (DARK, web_icon, '#c8f0ff', '#ffffff', '#cfe8ff'),
}


def build():
    out = {}
    for name, (ring, fn, glow_c, top, bottom) in ICONS.items():
        out[name] = make(ring, fn, glow_c, top, bottom)
    return out


if __name__ == '__main__':
    import sys
    sheet = Image.new('RGBA', (SIZE * 8, SIZE * 4), (20, 26, 34, 255))
    for i, (k, im) in enumerate(build().items()):
        sheet.alpha_composite(im, ((i % 8) * SIZE, (i // 8) * SIZE))
    sheet.save(sys.argv[1] if len(sys.argv) > 1 else 'menu_icons.png')
