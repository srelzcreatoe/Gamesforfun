"""The new creatures and folk of the Shattered Rift and the Ember Abyss: rigid, blocky, vanilla-style models (box
cubes on bones), painted pixel textures with emissive glow in the alpha channel (entity_emissive_alpha), rigid
animations (Molang sine cycles for walking / flying, linear keyframes for attacks), animation controllers driven by
the int property vorthanax:act (set by the scripts), render controllers, client and server entity files.

THE SHATTERED RIFT                                    THE EMBER ABYSS
  shardback   crystal-backed six-legged tank            slagback      basalt-plated brute (ground slam)
  blinkhound  void hound that blinks behind you          scorch_skink  frilled lizard that spits magma
  driftray    gliding ray of the isles (neutral)         pyremoth      ember moth that drops dust bombs
  obelith     hovering obelisk sentinel (void bolts)     ash_shade     wraith of ash (only in ash storms)
  riftkin     the Rift's folk (Veilhaven)                cinderfolk    the Abyss's folk (Kilnreach)

All hostile realm creatures carry the family vtx_realm_hostile (the arena guard clears them from boss arenas).
build(BP, RP) -> lang entries. models() / anims() are used by the previews and the clip check."""
import json, math, os
import numpy as np
from PIL import Image
import geo

NS = 'vorthanax'
FACES = ('up', 'down', 'north', 'south', 'east', 'west')


# ------------------------------------------------------------------------------------------------ models
def _m(name):
    return geo.Model(f'geometry.{NS}.{name}')


def shardback():
    M = _m('shardback')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 9, 12))
    b.box((-10, 7, -12), (20, 9, 24), 'shell')
    b.box((-9, 5, -11), (18, 2, 22), 'belly')
    c = M.bone('crystals', 'body', (0, 16, 0))
    for (x, z, w, h) in ((-2, -9, 4, 8), (-2, -2, 4, 11), (-2, 5, 4, 7), (-8, -6, 3, 5), (-8, 2, 3, 6), (5, -6, 3, 5),
                         (5, 2, 3, 6)):
        c.box((x, 16, z), (w, h, w), 'crystal')
    h = M.bone('head', 'body', (0, 10, -12))
    h.box((-5, 6, -19), (10, 8, 7), 'head')
    h.box((-4, 10, -20), (2, 2, 1), 'eye')
    h.box((2, 10, -20), (2, 2, 1), 'eye')
    j = M.bone('jaw', 'head', (0, 6, -14))
    j.box((-4, 4, -19), (8, 2, 6), 'jaw')
    for side, sx in (('l', 1), ('r', -1)):
        for k, z in (('f', -10), ('m', 0), ('b', 10)):
            L = M.bone(f'leg_{k}{side}', 'body' if k == 'f' else 'root', (sx * 11.5, 9, z))
            L.box((10 if sx > 0 else -13, 0, z - 1.5), (3, 9, 3), 'leg')
    return M


def blinkhound():
    M = _m('blinkhound')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 12, 0))
    b.box((-3.5, 10, -8), (7, 7, 15), 'hide')
    b.box((-2.5, 17, -7), (5, 2, 8), 'crest')
    h = M.bone('head', 'body', (0, 15, -8))
    h.box((-3, 12, -16), (6, 6, 8), 'hide')
    h.box((-2, 12, -20), (4, 3, 4), 'hide')
    h.box((-3, 15, -17), (6, 1, 1), 'eye')
    h.box((-3, 18, -12), (1, 3, 3), 'fin')
    h.box((2, 18, -12), (1, 3, 3), 'fin')
    j = M.bone('jaw', 'head', (0, 12, -16))
    j.box((-2, 10, -20), (4, 2, 4), 'jaw')
    for name, x, z in (('leg_fl', 2.5, -5.5), ('leg_fr', -2.5, -5.5), ('leg_bl', 2.5, 4.5), ('leg_br', -2.5, 4.5)):
        L = M.bone(name, 'body', (x, 10, z))
        L.box((x - 1.5, 0, z - 1.5), (3, 10, 3), 'leg')
    t = M.bone('tail', 'body', (0, 15, 7))
    t.box((-1, 14, 7), (2, 2, 8), 'hide')
    t.box((-1.5, 13.5, 15), (3, 3, 3), 'crystal')
    return M


def driftray():
    M = _m('driftray')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 8, 0))
    b.box((-6, 6, -8), (12, 4, 16), 'ray')
    b.box((-5, 6, -11), (10, 3, 3), 'ray')
    b.box((-4, 9, -10), (2, 1, 2), 'eye')
    b.box((2, 9, -10), (2, 1, 2), 'eye')
    for side, sx in (('l', 1), ('r', -1)):
        w = M.bone(f'wing_{side}', 'body', (sx * 6, 8, 0))
        w.box((6 if sx > 0 else -20, 7, -6), (14, 2, 12), 'wing')
        t = M.bone(f'wingtip_{side}', f'wing_{side}', (sx * 20, 8, 0))
        t.box((20 if sx > 0 else -28, 7.5, -4), (8, 1, 8), 'wing')
    t = M.bone('tail', 'body', (0, 8, 8))
    t.box((-1, 7, 8), (2, 2, 12), 'ray')
    t2 = M.bone('tail_tip', 'tail', (0, 8, 20))
    t2.box((-0.5, 7.5, 20), (1, 1, 10), 'glow')
    return M


def obelith():
    M = _m('obelith')
    M.bone('root', None, (0, 0, 0))
    c = M.bone('core', 'root', (0, 26, 0))
    c.box((-3, 23, -3), (6, 6, 6), 'core')
    top = M.bone('seg_top', 'root', (0, 36, 0))
    top.box((-4, 31, -4), (8, 10, 8), 'obsidian')
    top.box((-2, 41, -2), (4, 4, 4), 'crystal')
    bot = M.bone('seg_bottom', 'root', (0, 16, 0))
    bot.box((-4, 8, -4), (8, 13, 8), 'obsidian')
    bot.box((-2, 3, -2), (4, 5, 4), 'purpur')
    o = M.bone('orbit', 'root', (0, 26, 0))
    o.box((9, 22, -1), (2, 8, 2), 'crystal')
    o.box((-11, 22, -1), (2, 8, 2), 'crystal')
    return M


def slagback():
    M = _m('slagback')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 12, 10))
    b.box((-9, 12, -12), (18, 12, 24), 'hide')
    b.box((-8, 24, -10), (16, 4, 12), 'hide')
    p = M.bone('plates', 'body', (0, 24, 0))
    for (x, y, z, w, h, d) in ((-7, 28, -9, 4, 5, 4), (-2, 28, -8, 4, 7, 4), (3, 28, -9, 4, 5, 4),
                               (-7, 24, 3, 5, 4, 5), (-1, 24, 4, 4, 6, 4), (4, 24, 3, 4, 4, 5)):
        p.box((x, y, z), (w, h, d), 'basalt')
    h = M.bone('head', 'body', (0, 18, -12))
    h.box((-6, 11, -21), (12, 10, 9), 'hide')
    h.box((-4, 11, -24), (8, 6, 3), 'snout')
    h.box((-5, 7, -23), (2, 4, 2), 'tusk')
    h.box((3, 7, -23), (2, 4, 2), 'tusk')
    h.box((-5, 17, -22), (2, 2, 1), 'eye')
    h.box((3, 17, -22), (2, 2, 1), 'eye')
    for name, x, z, par in (('leg_fl', 6, -8, 'body'), ('leg_fr', -6, -8, 'body'), ('leg_bl', 6, 8, 'root'),
                            ('leg_br', -6, 8, 'root')):
        L = M.bone(name, par, (x, 12, z))
        L.box((x - 3, 0, z - 2.5), (6, 12, 5), 'leg')
    return M


def scorch_skink():
    M = _m('scorch_skink')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 6, 0))
    b.box((-4, 4, -8), (8, 5, 16), 'scale')
    b.box((-1, 9, -6), (2, 1, 12), 'ridge')
    h = M.bone('head', 'body', (0, 7, -8))
    h.box((-3.5, 4, -15), (7, 5, 7), 'scale')
    h.box((-3.6, 7, -14), (1, 1, 2), 'eye')
    h.box((2.6, 7, -14), (1, 1, 2), 'eye')
    j = M.bone('jaw', 'head', (0, 4, -9))
    j.box((-3, 2, -15), (6, 2, 6), 'jaw')
    f = M.bone('frill', 'head', (0, 7, -9))
    f.box((-6, 9, -9), (12, 4, 1), 'frill')
    f.box((-7, 3, -9), (2, 6, 1), 'frill')
    f.box((5, 3, -9), (2, 6, 1), 'frill')
    for name, x, z in (('leg_fl', 1, -5), ('leg_fr', -1, -5), ('leg_bl', 1, 5), ('leg_br', -1, 5)):
        L = M.bone(name, 'body', (x * 5.5, 5, z))
        L.box((4 if x > 0 else -7, 0, z - 1), (3, 5, 2), 'leg')
    t = M.bone('tail', 'body', (0, 6, 8))
    t.box((-2, 4, 8), (4, 3, 8), 'scale')
    t2 = M.bone('tail_tip', 'tail', (0, 5, 16))
    t2.box((-1, 4, 16), (2, 2, 8), 'scale')
    return M


def pyremoth():
    M = _m('pyremoth')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 10, 0))
    b.box((-2.5, 8, -4), (5, 5, 6), 'fuzz')
    b.box((-2, 7, 2), (4, 4, 7), 'abdomen')
    h = M.bone('head', 'body', (0, 10, -4))
    h.box((-2, 8.5, -7), (4, 4, 3), 'fuzz')
    for side, sx in (('l', 1), ('r', -1)):
        a = M.bone(f'antenna_{side}', 'head', (sx * 1.5, 12.5, -6))
        a.box((sx * 1.5 - 0.5, 12.5, -6.5), (1, 4, 1), 'antenna')
        a.box((sx * 1.5 - 1, 16.5, -8), (2, 1, 3), 'antenna')
        w = M.bone(f'wing_f{side}', 'body', (sx * 2.5, 11, -3))
        w.box((2.5 if sx > 0 else -14.5, 10.5, -7), (12, 1, 8), 'wing')
        w2 = M.bone(f'wing_b{side}', 'body', (sx * 2.5, 10, 1))
        w2.box((2.5 if sx > 0 else -11.5, 9.5, 1), (9, 1, 6), 'wing2')
    return M


def ash_shade():
    M = _m('ash_shade')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 16, 0))
    b.box((-4, 16, -3), (8, 12, 6), 'ash')
    b.box((-3, 8, -2), (6, 8, 4), 'ash_dark')
    b.box((-2, 2, -1), (4, 6, 2), 'ash_dark')
    h = M.bone('head', 'body', (0, 28, 0))
    h.box((-4.5, 28, -4), (9, 8, 8), 'ash')
    h.box((-3, 30, -5), (6, 5, 1), 'mask')
    for side, sx in (('l', 1), ('r', -1)):
        a = M.bone(f'arm_{side}', 'body', (sx * 6, 26, 0))
        a.box((5 if sx > 0 else -7, 12, -1.5), (2, 14, 3), 'ash_dark')
        a.box((5 if sx > 0 else -7, 9, -1.5), (2, 3, 3), 'claw')
    return M


def riftkin():
    M = _m('riftkin')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 12, 0))
    b.box((-4, 6, -3), (8, 12, 6), 'robe')
    b.box((-5, 18, -3.5), (10, 3, 7), 'mantle')
    h = M.bone('head', 'body', (0, 21, 0))
    h.box((-4, 21, -4), (8, 9, 8), 'skin')
    h.box((-2, 30, -2), (4, 3, 4), 'hood')
    h.box((-1, 27, -5), (2, 2, 1), 'gem')
    a = M.bone('arms', 'body', (0, 17, -3))
    a.box((-4, 13, -6), (8, 4, 3), 'sleeve')
    for side, sx in (('l', 1), ('r', -1)):
        L = M.bone(f'leg_{side}', 'root', (sx * 2, 6, 0))
        L.box((0.5 if sx > 0 else -3.5, 0, -2), (3, 6, 4), 'boots')
    return M


def cinderfolk():
    M = _m('cinderfolk')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 7, 0))
    b.box((-5, 7, -3.5), (10, 10, 7), 'rock')
    b.box((-4, 7, -4.5), (8, 8, 1), 'apron')
    h = M.bone('head', 'body', (0, 17, 0))
    h.box((-4, 17, -4), (8, 7, 8), 'rock')
    h.box((-4, 21, -5), (8, 2, 1), 'brow')
    h.box((-2.5, 16, -5), (5, 2, 1), 'beard')
    for side, sx in (('l', 1), ('r', -1)):
        a = M.bone(f'arm_{side}', 'body', (sx * 6.5, 16, 0))
        a.box((5 if sx > 0 else -9, 6, -2), (4, 10, 4), 'rock')
        a.box((5 if sx > 0 else -9, 3, -2.5), (4, 3, 5), 'fist')
        L = M.bone(f'leg_{side}', 'root', (sx * 2.5, 7, 0))
        L.box((1 if sx > 0 else -4, 0, -2.5), (3, 7, 5), 'boots')
    return M


BUILDERS = {'shardback': shardback, 'blinkhound': blinkhound, 'driftray': driftray, 'obelith': obelith,
            'slagback': slagback, 'scorch_skink': scorch_skink, 'pyremoth': pyremoth, 'ash_shade': ash_shade,
            'riftkin': riftkin, 'cinderfolk': cinderfolk}


def models():
    out = {}
    for k, f in BUILDERS.items():
        M = f()
        M.pack(width=128, pad=1)
        out[k] = M
    return out


# ------------------------------------------------------------------------------------------------ painting
# material: (base rgb, noise, pattern, glow 0..1)   glow -> alpha 255 * (1 - glow)
PALETTES = {
    'shardback': {'shell': ((76, 64, 104), 14, 'plates', 0), 'belly': ((54, 44, 70), 10, None, 0),
                  'crystal': ((200, 136, 255), 18, 'facets', 0.85), 'head': ((70, 58, 96), 12, None, 0),
                  'eye': ((150, 255, 236), 0, None, 1.0), 'jaw': ((48, 40, 64), 8, None, 0),
                  'leg': ((58, 48, 80), 10, 'bands', 0)},
    'blinkhound': {'hide': ((34, 26, 52), 10, 'speckle', 0), 'crest': ((120, 70, 200), 12, 'facets', 0.6),
                   'eye': ((120, 255, 240), 0, None, 1.0), 'fin': ((90, 60, 150), 10, None, 0.3),
                   'jaw': ((26, 18, 40), 6, None, 0), 'leg': ((28, 22, 44), 8, 'bands', 0),
                   'crystal': ((180, 120, 255), 16, 'facets', 0.85)},
    'driftray': {'ray': ((70, 56, 120), 12, 'spots', 0), 'wing': ((92, 70, 160), 14, 'spots', 0),
                 'eye': ((255, 230, 255), 0, None, 1.0), 'glow': ((150, 230, 255), 0, None, 0.9)},
    'obelith': {'core': ((230, 160, 255), 10, 'eye', 0.95), 'obsidian': ((28, 18, 44), 10, 'runes', 0),
                'crystal': ((190, 120, 255), 16, 'facets', 0.85), 'purpur': ((170, 120, 180), 12, 'plates', 0)},
    'slagback': {'hide': ((62, 54, 54), 12, 'cracks', 0), 'basalt': ((84, 80, 86), 12, 'bands', 0),
                 'snout': ((50, 42, 42), 10, None, 0), 'tusk': ((214, 196, 160), 10, None, 0),
                 'eye': ((255, 200, 60), 0, None, 1.0), 'leg': ((52, 46, 46), 10, 'cracks', 0)},
    'scorch_skink': {'scale': ((150, 52, 26), 14, 'scales', 0), 'ridge': ((255, 150, 40), 10, None, 0.7),
                     'jaw': ((90, 30, 18), 10, None, 0), 'frill': ((255, 120, 30), 14, 'veins', 0.55),
                     'eye': ((255, 240, 120), 0, None, 1.0), 'leg': ((120, 40, 22), 10, 'bands', 0)},
    'pyremoth': {'fuzz': ((120, 80, 60), 16, 'speckle', 0), 'abdomen': ((90, 50, 36), 12, 'bands', 0.25),
                 'wing': ((110, 60, 40), 14, 'eyespot', 0), 'wing2': ((96, 52, 36), 12, 'eyespot', 0),
                 'antenna': ((200, 150, 100), 10, None, 0.2)},
    'ash_shade': {'ash': ((92, 86, 88), 16, 'speckle', 0), 'ash_dark': ((52, 48, 50), 14, 'speckle', 0),
                  'mask': ((200, 190, 170), 10, 'mask', 0.4), 'claw': ((30, 26, 28), 8, None, 0)},
    'riftkin': {'robe': ((96, 60, 150), 12, 'trim', 0), 'mantle': ((60, 40, 100), 10, 'trim', 0),
                'skin': ((206, 190, 230), 10, 'face_rift', 0), 'hood': ((70, 46, 116), 10, None, 0),
                'gem': ((200, 255, 250), 0, None, 1.0), 'sleeve': ((84, 52, 134), 10, None, 0),
                'boots': ((46, 34, 60), 8, None, 0)},
    'cinderfolk': {'rock': ((96, 80, 76), 14, 'cracks', 0), 'apron': ((110, 70, 40), 12, 'trim', 0),
                   'brow': ((60, 50, 48), 10, None, 0), 'beard': ((44, 38, 38), 12, 'speckle', 0),
                   'fist': ((70, 60, 58), 12, None, 0), 'boots': ((50, 36, 28), 10, None, 0)},
}
# folk variants: palette overrides per role
VARIANTS = {
    'riftkin': [('riftkin', {}),
                ('elder', {'robe': ((210, 200, 230), 10, 'trim', 0), 'mantle': ((200, 160, 60), 10, 'trim', 0)}),
                ('lanternkeeper', {'robe': ((40, 70, 110), 12, 'trim', 0), 'mantle': ((120, 200, 230), 10, 'trim', 0.2)}),
                ('weaver', {'robe': ((150, 50, 120), 12, 'trim', 0), 'mantle': ((230, 150, 210), 10, 'trim', 0)})],
    'cinderfolk': [('cinderfolk', {}),
                   ('forgemother', {'apron': ((60, 40, 34), 10, 'trim', 0), 'rock': ((110, 86, 80), 14, 'cracks', 0)}),
                   ('quenchwarden', {'apron': ((40, 90, 130), 12, 'trim', 0)}),
                   ('ashsmith', {'apron': ((40, 36, 36), 10, 'trim', 0), 'beard': ((200, 100, 40), 10, 'speckle', 0.2)})],
}
GLOW_COL = {'cracks': (255, 120, 30), 'veins': (255, 220, 120), 'spots': (170, 230, 255), 'runes': (200, 120, 255),
            'eyespot': (255, 170, 60), 'mask': (255, 140, 40), 'trim': (230, 200, 120), 'face_rift': (150, 255, 240),
            'eye': (255, 255, 255), 'scales': (255, 160, 40)}


def _hash2(x, y, seed):
    h = (np.asarray(x, np.int64) * 73856093) ^ (np.asarray(y, np.int64) * 19349663) ^ (seed * 83492791)
    h &= 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def paint(M, pal, seed=1):
    W, H = M.tex_w, M.tex_h
    img = np.zeros((H, W, 4), np.float32)
    done = set()
    for c in M.cubes():
        key = c.uvkey if c.uvkey is not None else id(c)
        if key in done:
            continue
        done.add(key)
        base, var, pat, glow = pal[c.mat]
        w, h, d = c.size
        u, v = c.uv
        for f in FACES:
            fx, fy, fw, fh = geo.face_uv_rect(f, u, v, w, h, d)
            if fw <= 0 or fh <= 0:
                continue
            yy, xx = np.mgrid[0:fh, 0:fw]
            n = _hash2(xx + fx * 7, yy + fy * 13, seed) - 0.5
            shade = {'up': 1.12, 'down': 0.72, 'north': 1.0, 'south': 0.92, 'east': 0.86, 'west': 0.86}[f]
            col = np.array(base, np.float32)[None, None, :] * shade + n[..., None] * var * 2
            a = np.full((fh, fw), 255.0 * (1 - glow))
            g = None
            if pat == 'plates':
                m = (xx % 4 == 0) | (yy % 4 == 0)
                col[m] *= 0.78
            elif pat == 'bands':
                col[yy % 3 == 0] *= 0.8
            elif pat == 'speckle':
                col[_hash2(xx, yy + fy, seed + 5) > 0.82] *= 1.25
            elif pat == 'facets':
                m = ((xx + yy) % 4 == 0)
                col[m] = np.minimum(col[m] * 1.35 + 30, 255)
            elif pat == 'scales':
                m = ((xx + (yy // 2) % 2) % 2 == 0) & (yy % 2 == 0)
                col[m] *= 0.8
                g = (yy == fh - 1) & (f in ('north', 'south', 'east', 'west'))
            elif pat in ('cracks', 'veins', 'runes'):
                r = _hash2(xx // 2, yy // 2, seed + 11 + fx)
                g = (r > 0.86) | ((xx + yy * 2 + fx) % 9 == 0) & (r > 0.55)
                if pat == 'runes':
                    g = ((yy % 5 == 2) & (xx % 3 != 0)) & (fh > 4)
            elif pat == 'spots':
                g = _hash2(xx, yy, seed + 3 + fy) > 0.9
            elif pat == 'eyespot':
                cx, cy = fw * 0.62, fh * 0.5
                dd = np.hypot(xx + 0.5 - cx, (yy + 0.5 - cy) * 1.4)
                ring_ = (dd < min(fw, fh) * 0.38) & (f in ('up', 'down'))
                col[ring_] = (40, 20, 14)
                g = (dd < min(fw, fh) * 0.24) & (f in ('up', 'down'))
                col[(xx == 0) | (xx == fw - 1)] *= 0.7
            elif pat == 'trim':
                g = (yy == fh - 1) | (yy == 0) if fh > 3 else None
                if g is not None:
                    col[g] = GLOW_COL['trim']
                    g = g & (glow > 0)
            elif pat == 'eye' and f == 'north':
                dd = np.hypot(xx + 0.5 - fw / 2, yy + 0.5 - fh / 2)
                col[dd < fw * 0.42] = (60, 20, 90)
                col[dd < fw * 0.22] = (150, 255, 240)
            elif pat == 'mask' and f == 'north':
                col[:] = (210, 200, 180)
                g = (yy == 2) & ((xx == 1) | (xx == fw - 2))
                g = g | ((yy >= 3) & (xx == fw // 2))
                col[(xx == 1) & (yy == 2) | (xx == fw - 2) & (yy == 2)] = (40, 10, 4)
            elif pat == 'face_rift' and f == 'north':
                g = (yy == 4) & ((xx == 2) | (xx == fw - 3))
                col[(yy == 6) & (xx > 2) & (xx < fw - 3)] *= 0.7
            if g is not None and np.any(g):
                gc = GLOW_COL.get(pat, (255, 255, 255))
                col[g] = gc
                a[g] = 40
            # 1 px darker rim on bigger faces (blocky vanilla look)
            if fw >= 4 and fh >= 4 and glow < 0.5:
                rim = (xx == 0) | (yy == 0) | (xx == fw - 1) | (yy == fh - 1)
                col[rim] *= 0.86
            img[fy:fy + fh, fx:fx + fw, :3] = np.clip(col, 0, 255)
            img[fy:fy + fh, fx:fx + fw, 3] = a
    return Image.fromarray(img.astype(np.uint8), 'RGBA')


# ------------------------------------------------------------------------------------------------ animations
WALK = "q.modified_distance_moved"
SPD = "q.modified_move_speed"


def walk_leg(phase, amp=35, k=38.17):
    return [f"math.cos({WALK} * {k} + {phase}) * {amp} * {SPD}", 0, 0]


def kf(*frames):
    """linear keyframes: kf((t, [x, y, z]), ...) -> {"t": [..]} (numbers only)"""
    return {f"{t:g}": v for t, v in frames}


def anims_for(name):
    A = {}
    L = lambda n: f'animation.{NS}.{name}.{n}'
    if name == 'shardback':
        A[L('idle')] = {"loop": True, "bones": {
            "body": {"position": [0, "math.sin(q.anim_time * 90) * 0.3", 0]},
            "head": {"rotation": ["math.sin(q.anim_time * 60) * 3", "math.sin(q.anim_time * 35) * 6", 0]},
            "crystals": {"scale": "1 + math.sin(q.anim_time * 120) * 0.02"}}}
        A[L('walk')] = {"loop": True, "bones": {
            "leg_fl": {"rotation": walk_leg(0, 22)}, "leg_mr": {"rotation": walk_leg(0, 22)}, "leg_bl": {"rotation": walk_leg(0, 22)},
            "leg_fr": {"rotation": walk_leg(180, 22)}, "leg_ml": {"rotation": walk_leg(180, 22)}, "leg_br": {"rotation": walk_leg(180, 22)},
            "body": {"position": [0, f"math.abs(math.sin({WALK} * 38.17)) * 0.4 * {SPD}", 0]}}}
        A[L('attack')] = {"animation_length": 0.6, "bones": {
            "head": {"rotation": kf((0, [0, 0, 0]), (0.15, [-15, 0, 0]), (0.3, [20, 0, 0]), (0.6, [0, 0, 0]))},
            "jaw": {"rotation": kf((0, [0, 0, 0]), (0.15, [25, 0, 0]), (0.3, [0, 0, 0]), (0.6, [0, 0, 0]))}}}
        A[L('special')] = {"animation_length": 1.2, "bones": {
            "body": {"rotation": kf((0, [0, 0, 0]), (0.4, [-14, 0, 0]), (0.55, [-16, 0, 0]), (0.7, [0, 0, 0]), (1.2, [0, 0, 0]))},
            "leg_fl": {"rotation": kf((0, [0, 0, 0]), (0.4, [14, 0, 0]), (0.7, [-4, 0, 0]), (1.2, [0, 0, 0]))},
            "leg_fr": {"rotation": kf((0, [0, 0, 0]), (0.4, [14, 0, 0]), (0.7, [-4, 0, 0]), (1.2, [0, 0, 0]))},
            "crystals": {"scale": kf((0, [1, 1, 1]), (0.45, [1.12, 1.2, 1.12]), (0.6, [1.0, 1.0, 1.0]), (1.2, [1, 1, 1]))}}}
    elif name == 'blinkhound':
        A[L('idle')] = {"loop": True, "bones": {
            "body": {"position": [0, "math.sin(q.anim_time * 120) * 0.25", 0]},
            "tail": {"rotation": ["10 + math.sin(q.anim_time * 80) * 4", "math.sin(q.anim_time * 140) * 12", 0]},
            "head": {"rotation": ["math.sin(q.anim_time * 50) * 4", 0, 0]}}}
        A[L('walk')] = {"loop": True, "bones": {
            "leg_fl": {"rotation": walk_leg(0, 40)}, "leg_bl": {"rotation": walk_leg(0, 40)},
            "leg_fr": {"rotation": walk_leg(180, 40)}, "leg_br": {"rotation": walk_leg(180, 40)},
            "head": {"rotation": [f"math.sin({WALK} * 76) * 3 * {SPD}", 0, 0]}}}
        A[L('attack')] = {"animation_length": 0.5, "bones": {
            "head": {"rotation": kf((0, [0, 0, 0]), (0.12, [-20, 0, 0]), (0.25, [15, 0, 0]), (0.5, [0, 0, 0]))},
            "jaw": {"rotation": kf((0, [0, 0, 0]), (0.12, [30, 0, 0]), (0.25, [0, 0, 0]), (0.5, [0, 0, 0]))}}}
        A[L('special')] = {"animation_length": 0.5, "bones": {
            "root": {"scale": kf((0, [1, 1, 1]), (0.1, [0.6, 1.3, 0.6]), (0.2, [1.15, 0.85, 1.15]), (0.5, [1, 1, 1]))}}}
    elif name == 'driftray':
        A[L('idle')] = {"loop": True, "bones": {
            "wing_l": {"rotation": [0, 0, "math.sin(q.anim_time * 140) * 22"]},
            "wing_r": {"rotation": [0, 0, "-math.sin(q.anim_time * 140) * 22"]},
            "wingtip_l": {"rotation": [0, 0, "math.sin(q.anim_time * 140 - 40) * 14"]},
            "wingtip_r": {"rotation": [0, 0, "-math.sin(q.anim_time * 140 - 40) * 14"]},
            "tail": {"rotation": ["math.sin(q.anim_time * 140 + 90) * 8", "math.sin(q.anim_time * 60) * 10", 0]},
            "tail_tip": {"rotation": ["math.sin(q.anim_time * 140 + 40) * 10", 0, 0]},
            "body": {"position": [0, "math.sin(q.anim_time * 140 + 180) * 0.8", 0]}}}
        A[L('walk')] = {"loop": True, "bones": {"body": {"rotation": [f"-6 * {SPD}", 0, 0]}}}
        A[L('attack')] = {"animation_length": 0.7, "bones": {
            "body": {"rotation": kf((0, [0, 0, 0]), (0.2, [-25, 0, 0]), (0.45, [20, 0, 0]), (0.7, [0, 0, 0]))},
            "wing_l": {"rotation": kf((0, [0, 0, 0]), (0.2, [0, 0, 40]), (0.45, [0, 0, -30]), (0.7, [0, 0, 0]))},
            "wing_r": {"rotation": kf((0, [0, 0, 0]), (0.2, [0, 0, -40]), (0.45, [0, 0, 30]), (0.7, [0, 0, 0]))}}}
        A[L('special')] = A[L('attack')]
    elif name == 'obelith':
        A[L('idle')] = {"loop": True, "bones": {
            "root": {"position": [0, "math.sin(q.anim_time * 60) * 1.0", 0]},
            "seg_top": {"position": [0, "math.sin(q.anim_time * 90) * 0.6", 0], "rotation": [0, "q.anim_time * -30", 0]},
            "seg_bottom": {"position": [0, "-math.sin(q.anim_time * 90) * 0.6", 0], "rotation": [0, "q.anim_time * 30", 0]},
            "orbit": {"rotation": [0, "q.anim_time * 120", 0]},
            "core": {"rotation": [0, "q.anim_time * 45", 0]}}}
        A[L('walk')] = {"loop": True, "bones": {"root": {"rotation": [f"8 * {SPD}", 0, 0]}}}
        A[L('attack')] = {"animation_length": 1.0, "bones": {
            "seg_top": {"position": kf((0, [0, 0, 0]), (0.5, [0, 2.5, 0]), (0.6, [0, 1.5, 0]), (1.0, [0, 0, 0]))},
            "seg_bottom": {"position": kf((0, [0, 0, 0]), (0.5, [0, -2.5, 0]), (0.6, [0, -1.5, 0]), (1.0, [0, 0, 0]))},
            "core": {"scale": kf((0, [1, 1, 1]), (0.5, [1.25, 1.25, 1.25]), (0.6, [0.9, 0.9, 0.9]), (1.0, [1, 1, 1]))},
            "orbit": {"scale": kf((0, [1, 1, 1]), (0.5, [1.3, 1, 1.3]), (1.0, [1, 1, 1]))}}}
        A[L('special')] = A[L('attack')]
    elif name == 'slagback':
        A[L('idle')] = {"loop": True, "bones": {
            "body": {"position": [0, "math.sin(q.anim_time * 70) * 0.35", 0]},
            "head": {"rotation": ["math.sin(q.anim_time * 45) * 3", "math.sin(q.anim_time * 25) * 5", 0]}}}
        A[L('walk')] = {"loop": True, "bones": {
            "leg_fl": {"rotation": walk_leg(0, 26, 30)}, "leg_br": {"rotation": walk_leg(0, 26, 30)},
            "leg_fr": {"rotation": walk_leg(180, 26, 30)}, "leg_bl": {"rotation": walk_leg(180, 26, 30)},
            "body": {"position": [0, f"math.abs(math.sin({WALK} * 30)) * 0.5 * {SPD}", 0]}}}
        A[L('attack')] = {"animation_length": 0.7, "bones": {
            "head": {"rotation": kf((0, [0, 0, 0]), (0.2, [-18, 0, 0]), (0.35, [12, 0, 0]), (0.7, [0, 0, 0]))}}}
        A[L('special')] = {"animation_length": 1.4, "bones": {
            "body": {"rotation": kf((0, [0, 0, 0]), (0.5, [-24, 0, 0]), (0.6, [-25, 0, 0]), (0.75, [0, 0, 0]),
                                    (0.9, [0, 0, 0]), (1.4, [0, 0, 0]))},
            "leg_fl": {"rotation": kf((0, [0, 0, 0]), (0.5, [-20, 0, 0]), (0.75, [8, 0, 0]), (1.0, [0, 0, 0]))},
            "leg_fr": {"rotation": kf((0, [0, 0, 0]), (0.5, [-20, 0, 0]), (0.75, [8, 0, 0]), (1.0, [0, 0, 0]))},
            "head": {"rotation": kf((0, [0, 0, 0]), (0.5, [-10, 0, 0]), (0.75, [14, 0, 0]), (1.1, [0, 0, 0]))}}}
    elif name == 'scorch_skink':
        A[L('idle')] = {"loop": True, "bones": {
            "head": {"rotation": ["math.sin(q.anim_time * 70) * 4", "math.sin(q.anim_time * 30) * 10", 0]},
            "tail": {"rotation": [0, "math.sin(q.anim_time * 60) * 10", 0]},
            "tail_tip": {"rotation": [0, "math.sin(q.anim_time * 60 - 45) * 14", 0]},
            "jaw": {"rotation": ["math.max(0, math.sin(q.anim_time * 200)) * 4", 0, 0]}}}
        A[L('walk')] = {"loop": True, "bones": {
            "leg_fl": {"rotation": walk_leg(0, 40, 60)}, "leg_br": {"rotation": walk_leg(0, 40, 60)},
            "leg_fr": {"rotation": walk_leg(180, 40, 60)}, "leg_bl": {"rotation": walk_leg(180, 40, 60)},
            "body": {"rotation": [0, f"math.sin({WALK} * 60) * 7 * {SPD}", 0]},
            "tail": {"rotation": [0, f"-math.sin({WALK} * 60) * 14 * {SPD}", 0]}}}
        A[L('attack')] = {"animation_length": 0.5, "bones": {
            "head": {"rotation": kf((0, [0, 0, 0]), (0.15, [-12, 0, 0]), (0.3, [10, 0, 0]), (0.5, [0, 0, 0]))},
            "jaw": {"rotation": kf((0, [0, 0, 0]), (0.15, [28, 0, 0]), (0.3, [0, 0, 0]), (0.5, [0, 0, 0]))}}}
        A[L('special')] = {"animation_length": 0.9, "bones": {
            "head": {"rotation": kf((0, [0, 0, 0]), (0.35, [-22, 0, 0]), (0.5, [-10, 0, 0]), (0.9, [0, 0, 0]))},
            "jaw": {"rotation": kf((0, [0, 0, 0]), (0.35, [10, 0, 0]), (0.45, [30, 0, 0]), (0.7, [0, 0, 0]))},
            "frill": {"scale": kf((0, [1, 1, 1]), (0.3, [1.35, 1.35, 1]), (0.7, [1.35, 1.35, 1]), (0.9, [1, 1, 1]))}}}
    elif name == 'pyremoth':
        flap = "math.sin(q.anim_time * 900)"
        A[L('idle')] = {"loop": True, "bones": {
            "wing_fl": {"rotation": [0, 0, f"10 + {flap} * 38"]}, "wing_fr": {"rotation": [0, 0, f"-10 - {flap} * 38"]},
            "wing_bl": {"rotation": [0, 0, f"10 + {flap} * 38"]}, "wing_br": {"rotation": [0, 0, f"-10 - {flap} * 38"]},
            "antenna_l": {"rotation": ["math.sin(q.anim_time * 160) * 8", 0, 0]},
            "antenna_r": {"rotation": ["math.sin(q.anim_time * 160 + 60) * 8", 0, 0]},
            "body": {"position": [0, "math.sin(q.anim_time * 180) * 0.8", 0]}}}
        A[L('walk')] = {"loop": True, "bones": {"body": {"rotation": [f"10 * {SPD}", 0, 0]}}}
        A[L('attack')] = {"animation_length": 0.6, "bones": {
            "body": {"rotation": kf((0, [0, 0, 0]), (0.2, [-30, 0, 0]), (0.4, [10, 0, 0]), (0.6, [0, 0, 0]))}}}
        A[L('special')] = A[L('attack')]
    elif name == 'ash_shade':
        A[L('idle')] = {"loop": True, "bones": {
            "root": {"position": [0, "math.sin(q.anim_time * 80) * 1.2", 0]},
            "body": {"rotation": [0, 0, "math.sin(q.anim_time * 50) * 4"]},
            "arm_l": {"rotation": ["math.sin(q.anim_time * 70) * 10", 0, "-4 + math.sin(q.anim_time * 55) * 4"]},
            "arm_r": {"rotation": ["-math.sin(q.anim_time * 70) * 10", 0, "4 - math.sin(q.anim_time * 55) * 4"]},
            "head": {"rotation": ["math.sin(q.anim_time * 40) * 5", "math.sin(q.anim_time * 30) * 10", 0]}}}
        A[L('walk')] = {"loop": True, "bones": {"body": {"rotation": [f"12 * {SPD}", 0, 0]}}}
        A[L('attack')] = {"animation_length": 0.7, "bones": {
            "arm_l": {"rotation": kf((0, [0, 0, 0]), (0.25, [-110, 0, 0]), (0.4, [-40, 0, 0]), (0.7, [0, 0, 0]))},
            "arm_r": {"rotation": kf((0, [0, 0, 0]), (0.25, [-110, 0, 0]), (0.4, [-40, 0, 0]), (0.7, [0, 0, 0]))}}}
        A[L('special')] = A[L('attack')]
    elif name in ('riftkin', 'cinderfolk'):
        legs = {"leg_l": {"rotation": [f"math.cos({WALK} * 38.17) * 30 * {SPD}", 0, 0]},
                "leg_r": {"rotation": [f"-math.cos({WALK} * 38.17) * 30 * {SPD}", 0, 0]}}
        if name == 'cinderfolk':
            legs["arm_l"] = {"rotation": [f"-math.cos({WALK} * 38.17) * 30 * {SPD}", 0, 0]}
            legs["arm_r"] = {"rotation": [f"math.cos({WALK} * 38.17) * 30 * {SPD}", 0, 0]}
        A[L('idle')] = {"loop": True, "bones": {
            "head": {"rotation": ["math.clamp(q.target_x_rotation, -30, 30)", "math.clamp(q.target_y_rotation, -40, 40)", 0]},
            "body": {"position": [0, "math.sin(q.anim_time * 60) * 0.2", 0]}}}
        A[L('walk')] = {"loop": True, "bones": legs}
        greet = {"head": {"rotation": kf((0, [0, 0, 0]), (0.25, [12, 0, 0]), (0.5, [-4, 0, 0]), (0.8, [0, 0, 0]))}}
        if name == 'riftkin':
            greet["arms"] = {"position": kf((0, [0, 0, 0]), (0.25, [0, 1, 0]), (0.8, [0, 0, 0]))}
        else:
            greet["arm_r"] = {"rotation": kf((0, [0, 0, 0]), (0.25, [-120, 0, 0]), (0.5, [-100, 0, 0]), (0.8, [0, 0, 0]))}
        A[L('attack')] = {"animation_length": 0.8, "bones": greet}
        A[L('special')] = A[L('attack')]
    return {"format_version": "1.8.0", "animations": A}


def controller(name):
    L = lambda n: f'animation.{NS}.{name}.{n}'
    return {"format_version": "1.10.0", "animation_controllers": {
        f"controller.animation.{NS}.{name}.act": {"initial_state": "default", "states": {
            "default": {"transitions": [{"attack": f"q.property('{NS}:act') == 1"},
                                        {"special": f"q.property('{NS}:act') == 2"}]},
            "attack": {"animations": ["attack"], "blend_transition": 0.1,
                       "transitions": [{"default": f"q.all_animations_finished && q.property('{NS}:act') != 1"}]},
            "special": {"animations": ["special"], "blend_transition": 0.1,
                        "transitions": [{"default": f"q.all_animations_finished && q.property('{NS}:act') != 2"}]}}}}}


# ------------------------------------------------------------------------------------------------ entities
SPEC = {
    # name: realm, hp, dmg, speed, (w, h), kind, egg colours, extra
    'shardback': dict(realm='rift', hp=40, dmg=6, speed=0.18, box=(1.3, 1.1), kind='walk', egg=('#4C4068', '#C888FF'),
                      kb=0.6, armor=True),
    'blinkhound': dict(realm='rift', hp=18, dmg=4, speed=0.32, box=(0.7, 1.0), kind='walk', egg=('#22183A', '#78FFF0')),
    'driftray': dict(realm='rift', hp=16, dmg=4, speed=0.25, box=(1.6, 0.6), kind='fly', egg=('#463878', '#96E6FF'),
                     neutral=True),
    'obelith': dict(realm='rift', hp=36, dmg=5, speed=0.12, box=(0.8, 2.6), kind='hover', egg=('#1C122C', '#E6A0FF'),
                    kb=1.0),
    'slagback': dict(realm='abyss', hp=44, dmg=8, speed=0.2, box=(1.4, 1.8), kind='walk', egg=('#3E3636', '#FF7A1E'),
                     kb=0.8),
    'scorch_skink': dict(realm='abyss', hp=16, dmg=3, speed=0.27, box=(0.8, 0.6), kind='walk', egg=('#963418', '#FFB43C')),
    'pyremoth': dict(realm='abyss', hp=12, dmg=3, speed=0.3, box=(0.9, 0.7), kind='fly', egg=('#784C3C', '#FFAA3C')),
    'ash_shade': dict(realm='abyss', hp=20, dmg=5, speed=0.24, box=(0.6, 2.2), kind='hover', egg=('#5C5658', '#FF8C28')),
    'riftkin': dict(realm='rift', hp=24, dmg=0, speed=0.22, box=(0.6, 2.1), kind='folk', egg=('#603C96', '#CEBEE6')),
    'cinderfolk': dict(realm='abyss', hp=24, dmg=0, speed=0.2, box=(0.8, 1.5), kind='folk', egg=('#60504C', '#FF7A2A')),
}
NAMES = {'shardback': 'Shardback', 'blinkhound': 'Blinkhound', 'driftray': 'Driftray', 'obelith': 'Obelith',
         'slagback': 'Slagback', 'scorch_skink': 'Scorch Skink', 'pyremoth': 'Pyremoth', 'ash_shade': 'Ash Shade',
         'riftkin': 'Riftkin', 'cinderfolk': 'Cinderfolk'}


def bp_entity(name):
    s = SPEC[name]
    ident = f'{NS}:{name}'
    props = {f"{NS}:act": {"type": "int", "range": [0, 3], "default": 0, "client_sync": True}}
    comps = {
        "minecraft:health": {"value": s['hp'], "max": s['hp']},
        "minecraft:collision_box": {"width": s['box'][0], "height": s['box'][1]},
        "minecraft:nameable": {},
        "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0},
        "minecraft:jump.static": {},
        "minecraft:can_climb": {},
        "minecraft:conditional_bandwidth_optimization": {},
    }
    events = {}
    if s['kind'] == 'folk':
        fam = [name, 'vtx_folk', 'mob']
        comps.update({
            "minecraft:type_family": {"family": fam},
            "minecraft:movement": {"value": s['speed']},
            "minecraft:movement.basic": {},
            "minecraft:navigation.walk": {"can_path_over_water": True, "avoid_damage_blocks": True, "can_open_doors": True},
            "minecraft:physics": {},
            "minecraft:persistent": {},
            "minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]},
            "minecraft:fire_immune": {},
            "minecraft:variant": {"value": 0},
            "minecraft:behavior.float": {"priority": 0},
            "minecraft:behavior.look_at_player": {"priority": 2, "look_distance": 8, "probability": 0.08},
            "minecraft:behavior.random_stroll": {"priority": 6, "speed_multiplier": 0.6, "xz_dist": 6, "y_dist": 2},
            "minecraft:behavior.random_look_around": {"priority": 7},
            "minecraft:interact": {"interactions": [{
                "on_interact": {"filters": {"all_of": [{"test": "is_family", "subject": "other", "value": "player"}]},
                                "event": f"{NS}:talk", "target": "self"},
                "interact_text": f"action.interact.{NS}.talk", "swing": True}]},
        })
        events[f"{NS}:talk"] = {"set_property": {f"{NS}:act": 1}}
        groups = {}
        for i, (role, _) in enumerate(VARIANTS[name]):
            groups[f"{NS}:v{i}"] = {"minecraft:variant": {"value": i}}
            events[f"{NS}:variant_{role}"] = {"add": {"component_groups": [f"{NS}:v{i}"]}}
    else:
        fam = [name, 'vtx_realm_hostile', 'monster', 'mob', f"vtx_{s['realm']}"]
        comps.update({
            "minecraft:type_family": {"family": fam},
            "minecraft:movement": {"value": s['speed']},
            "minecraft:attack": {"damage": s['dmg']},
            "minecraft:despawn": {"despawn_from_distance": {"min_distance": 48, "max_distance": 128}},
            "minecraft:experience_reward": {"on_death": "q.last_hit_by_player ? 5 + math.die_roll(2, 1, 4) : 0"},
            "minecraft:loot": {"table": f"loot_tables/{NS}/entities/{name}.json"},
            "minecraft:knockback_resistance": {"value": s.get('kb', 0.0)},
            "minecraft:behavior.hurt_by_target": {"priority": 1},
            "minecraft:behavior.look_at_player": {"priority": 7, "look_distance": 10},
            "minecraft:behavior.random_look_around": {"priority": 8},
        })
        if s['realm'] == 'abyss':
            comps["minecraft:fire_immune"] = {}
        if not s.get('neutral'):
            comps["minecraft:behavior.nearest_attackable_target"] = {
                "priority": 2, "must_see": True, "reselect_targets": True, "within_radius": 20,
                "entity_types": [{"filters": {"all_of": [{"test": "is_family", "subject": "other", "value": "player"}]},
                                  "max_dist": 20}]}
        melee = {"priority": 3, "speed_multiplier": 1.25, "track_target": True, "reach_multiplier": 1.4}
        if s['kind'] == 'walk':
            comps.update({
                "minecraft:movement.basic": {},
                "minecraft:navigation.walk": {"can_path_over_water": False, "avoid_water": True, "avoid_damage_blocks": True,
                                              "can_path_over_lava": s['realm'] == 'abyss'},
                "minecraft:physics": {},
                "minecraft:behavior.float": {"priority": 0},
                "minecraft:behavior.melee_attack": melee,
                "minecraft:behavior.random_stroll": {"priority": 6, "speed_multiplier": 0.8},
            })
        else:
            comps.update({
                "minecraft:movement.hover": {},
                "minecraft:navigation.hover": {"can_path_over_water": True, "can_sink": False, "can_pass_doors": False,
                                               "can_path_from_air": True, "avoid_water": True, "avoid_damage_blocks": True},
                "minecraft:flying_speed": {"value": s['speed'] * 0.6},
                "minecraft:can_fly": {},
                "minecraft:physics": {"has_gravity": False},
                "minecraft:behavior.melee_attack": melee,
                "minecraft:behavior.random_hover": {"priority": 6, "xz_dist": 8, "y_dist": 4 if s['kind'] == 'fly' else 2,
                                                    "y_offset": -1, "interval": 1},
            })
        groups = {}
    return {"format_version": "1.21.100", "minecraft:entity": {
        "description": {"identifier": ident, "is_spawnable": True, "is_summonable": True, "properties": props},
        "component_groups": groups, "components": comps, "events": events}}


def rp_entity(name):
    s = SPEC[name]
    L = lambda n: f'animation.{NS}.{name}.{n}'
    anim = {"idle": L('idle'), "walk": L('walk'), "attack": L('attack'), "special": L('special'),
            "act": f"controller.animation.{NS}.{name}.act"}
    if name in VARIANTS:
        tex = {role: f"textures/entity/{NS}/rl_{name}_{role}" for role, _ in VARIANTS[name]}
    else:
        tex = {"default": f"textures/entity/{NS}/rl_{name}"}
    return {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": f"{NS}:{name}",
        "materials": {"default": "entity_emissive_alpha"},
        "textures": tex,
        "geometry": {"default": f"geometry.{NS}.{name}"},
        "animations": anim,
        "scripts": {"animate": ["idle", "walk", "act"]},
        "render_controllers": [f"controller.render.{NS}.{name}"],
        "spawn_egg": {"base_color": s['egg'][0], "overlay_color": s['egg'][1]},
        "enable_attachables": False}}}


def render_controller(name):
    if name in VARIANTS:
        roles = [r for r, _ in VARIANTS[name]]
        rc = {"geometry": "Geometry.default", "materials": [{"*": "Material.default"}],
              "arrays": {"textures": {"Array.skins": [f"Texture.{r}" for r in roles]}},
              "textures": ["Array.skins[q.variant]"]}
    else:
        rc = {"geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"]}
    return {"format_version": "1.10.0", "render_controllers": {f"controller.render.{NS}.{name}": rc}}


def _W(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w') as f:
        json.dump(obj, f, indent=1)


def textures(M, name):
    out = {}
    if name in VARIANTS:
        for i, (role, over) in enumerate(VARIANTS[name]):
            pal = dict(PALETTES[name])
            pal.update(over)
            out[f'rl_{name}_{role}'] = paint(M, pal, seed=7 + i)
    else:
        out[f'rl_{name}'] = paint(M, PALETTES[name], seed=3)
    return out


def build(BP, RP):
    lang = {f"action.interact.{NS}.talk": "Talk"}
    for name, M in models().items():
        geo_json = M.to_json(vis_w=4 if name in ('driftray',) else 3, vis_h=4, vis_off=(0, 1.5, 0))
        _W(f'{RP}/models/entity/{NS}_rl_{name}.geo.json', geo_json)
        for k, im in textures(M, name).items():
            os.makedirs(f'{RP}/textures/entity/{NS}', exist_ok=True)
            im.save(f'{RP}/textures/entity/{NS}/{k}.png')
        _W(f'{RP}/animations/{NS}_rl_{name}.animation.json', anims_for(name))
        _W(f'{RP}/animation_controllers/{NS}_rl_{name}.ac.json', controller(name))
        _W(f'{RP}/render_controllers/{NS}_rl_{name}.render_controllers.json', render_controller(name))
        _W(f'{RP}/entity/{NS}_rl_{name}.entity.json', rp_entity(name))
        _W(f'{BP}/entities/{NS}_rl_{name}.json', bp_entity(name))
        lang[f"entity.{NS}:{name}.name"] = NAMES[name]
        lang[f"item.spawn_egg.entity.{NS}:{name}.name"] = f"Spawn {NAMES[name]}"
    return lang
