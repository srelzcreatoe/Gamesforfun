"""Procedural HD (2x) skins for the suits and humanoid mobs.

Local coordinates per part (see art.texel_to_local): +x is the character's
RIGHT side, -z is the front, y goes 0 (bottom) .. h (top).
"""
import math
from art import (Canvas, SCALE, PARTS, hexc, mix, shade, noise2, paint_part,
                 stamp, face_origin, sphere_web, limb_web, art_size)

S = SCALE
HUMAN_PARTS = ('head', 'body', 'rarm', 'larm', 'rleg', 'lleg')

# ----------------------------------------------------------------------------
# Eye / face ascii art (16x16 = head front at 2x)

EYES_RAIMI = """
................
................
.K............K.
.KK..........KK.
.KSKK......KKSK.
.KSSSKK..KKSSSK.
.KSSSSK..KSSSSK.
.KsSSSK..KSSSsK.
..KssSK..KSssK..
...KKsK..KsKK...
.....KK..KK.....
"""

EYES_BND = """
................
................
................
KK............KK
KWKK........KKWK
KWWWKK....KKWWWK
KWWWWWK..KWWWWWK
.KWWWWK..KWWWWK.
.KKWWWK..KWWWKK.
...KKKK..KKKK...
"""

EYES_HOMEMADE = """
................
................
................
................
KKKKKKKKKKKKKKKK
KKKWWKKKKKKWWKKK
KKWWWWKKKKWWWWKK
KKWwWWK..KWWwWKK
KKKWWKK..KKWWKKK
.KKKKK....KKKKK.
"""

# Spider emblems ---------------------------------------------------------------
SPIDER_BIG = """
..K..........K..
..K..........K..
...K...KK...K...
...K..KKKK..K...
K...K.KKKK.K...K
.K...KKKKKK...K.
..KKKKKKKKKKKK..
......KKKK......
..KKK.KKKK.KKK..
.K...KKKKKK...K.
K...K.KKKK.K...K
...K..KKKK..K...
...K...KK...K...
..K..........K..
..K..........K..
"""

SPIDER_SMALL = """
..K......K..
...K....K...
K...K..K...K
.K..KKKK..K.
..KKKKKKKK..
....KKKK....
..KKKKKKKK..
.K..KKKK..K.
K...KKKK...K
...K.KK.K...
..K......K..
"""

SPIDER_DRAWN = """
.K.......K.
..K.KKK.K..
K..KKKKK..K
.KKKKKKKKK.
...KKKKK...
.KKKKKKKKK.
K..KKKKK..K
..K.KKK.K..
.K.......K.
"""

SPIDER_LONG = """
.K............K.
.K............K.
..K....KK....K..
..K...KKKK...K..
...K..KKKK..K...
K...K.KKKK.K...K
.K...KKKKKK...K.
..KKKKKKKKKKKK..
......KKKK......
..KKK.KKKK.KKK..
.K...KKKKKK...K.
K...K.KKKK.K...K
...K..KKKK..K...
...K..KKKK..K...
..K....KK....K..
..K..........K..
.K............K.
.K............K.
"""


# ----------------------------------------------------------------------------

def _web_line(part, face, p, style):
    """Is this texel on the web for a given part?"""
    u, v, w, h, d = PARTS[part]
    if part == 'head':
        on, _ = sphere_web(p, (0, 3.4, 0), (4, 4, 4), (0, -0.08, -1),
                           spokes=style.get('head_spokes', 10), ring=style.get('head_ring', 0.52),
                           spoke_w=style.get('lw', 0.045), ring_w=style.get('lw', 0.045) * 1.1, sag=0.16)
        return on
    if part == 'body':
        front = (0, 0.15, -1) if p[2] <= 0 else (0, 0.15, 1)
        on, _ = sphere_web(p, (0, 8.0, 0), (4, 6, 2.6), front,
                           spokes=style.get('body_spokes', 12), ring=style.get('body_ring', 0.42),
                           spoke_w=style.get('lw', 0.045), ring_w=style.get('lw', 0.045) * 1.1, sag=0.16)
        return on
    phase = 0.5 if part in ('larm', 'lleg') else 0.0
    return limb_web(p, w, d, spokes=4, ring=style.get('limb_ring', 3.4), sag=1.1,
                    thick=style.get('limb_thick', 0.25), phase=phase + 0.125)


def paint_suit(spec):
    """spec: dict with 'region' fn(part, face, p) -> key, 'colors' {key: (base, web?)},
    web line/highlight colors, eyes/emblem art."""
    cv = Canvas(64 * S, 64 * S)
    lines = set()
    cols = spec['colors']
    seed = spec.get('seed', 1)

    for part in HUMAN_PARTS:
        def fn(face, i, j, W, H, p, part=part):
            key = spec['region'](part, face, p)
            base = cols[key]['base']
            # fabric shading: lighter on top faces, darker toward the bottom of limbs
            u, v, w, h, d = PARTS[part]
            f = 1.0
            if face == 'top':
                f += 0.06
            elif face == 'bottom':
                f -= 0.18
            if part in ('rarm', 'larm', 'rleg', 'lleg'):
                f -= 0.10 * (1 - p[1] / h)
            if face in ('right', 'left'):
                f -= 0.05
            n = noise2(i + face_origin(part, face)[0], j + face_origin(part, face)[1], seed)
            f += (n - 0.5) * spec.get('grain', 0.08)
            tex = spec.get('texture')
            if tex:
                f += tex(part, face, i, j, p)
            return shade(base, f)
        paint_part(cv, part, fn)

        # web lines
        def fl(face, i, j, W, H, p, part=part):
            key = spec['region'](part, face, p)
            if cols[key].get('web') and _web_line(part, face, p, spec.get('web_style', {})):
                X, Y, _, _ = face_origin(part, face)
                lines.add((X + i, Y + j, key))
            return None
        paint_part(cv, part, fl)

    # raised webbing: dark line + highlight above-left + soft shadow below-right
    line_xy = {(x, y) for (x, y, k) in lines}
    for (x, y, key) in lines:
        cv.px[x, y] = cols[key].get('line', spec.get('line', hexc('#2a0508')))
    for (x, y, key) in lines:
        hi = cols[key].get('hi')
        for dx, dy in ((0, -1), (-1, 0)):
            nx, ny = x + dx, y + dy
            if (nx, ny) not in line_xy and hi and cv.px[nx, ny][3]:
                cv.px[nx, ny] = mix(cv.px[nx, ny], hi, 0.38)
        for dx, dy in ((0, 1), (1, 0)):
            nx, ny = x + dx, y + dy
            if (nx, ny) not in line_xy and nx < cv.w and ny < cv.h and cv.px[nx, ny][3]:
                cv.px[nx, ny] = shade(cv.px[nx, ny], 0.88)

    if spec.get('post'):
        spec['post'](cv)
    return cv


def head_front(cv):
    return face_origin('head', 'front')


def body_front(cv):
    return face_origin('body', 'front')


def body_back(cv):
    return face_origin('body', 'back')


def lens_pal(light, mid, dark, frame):
    return {'S': light, 's': mid, 'd': dark, 'K': frame, 'W': light, 'w': mid}


def silver_lens(i, j):
    return mix(hexc('#f2f5f8'), hexc('#8d98a6'), j / 11)


# ----------------------------------------------------------------------------
# Suit definitions

RED_RAIMI = hexc('#a8141b')
BLUE_RAIMI = hexc('#1e3a8c')
RED_BND = hexc('#cf1820')
BLUE_BND = hexc('#18286a')


def _is_outer(part, face):
    return (part in ('rarm', 'rleg') and face == 'right') or (part in ('larm', 'lleg') and face == 'left')


def region_classic(part, face, p):
    x, y, z = p
    if part == 'head':
        return 'red'
    if part == 'body':
        if face in ('right', 'left'):
            return 'blue' if y < 10.0 else 'red'
        if face in ('front', 'back'):
            lim = 2.25 + max(0, 6 - y) * 0.05
            return 'blue' if abs(x) > lim and y < 10.5 else 'red'
        return 'red'
    if part in ('rarm', 'larm'):
        if y < 4.5 or face == 'top':
            return 'red'
        if _is_outer(part, face) or (face == 'front' and y > 8):
            return 'red'
        return 'blue'
    if part in ('rleg', 'lleg'):
        if y < 5.0:
            return 'red'
        if _is_outer(part, face) and abs(z) < 1.0:
            return 'red'
        return 'blue'
    return 'red'


def suit_classic():
    def post(cv):
        x, y, w, h = head_front(cv)
        stamp(cv, x, y + 1, EYES_RAIMI, {'K': hexc('#151517'), 'S': silver_lens, 's': hexc('#a7b0bc'), 'd': hexc('#6b7480')})
        x, y, w, h = body_front(cv)
        aw, ah = art_size(SPIDER_SMALL)
        stamp(cv, x + (w - aw) // 2, y + 3, SPIDER_SMALL, {'K': hexc('#0c0c0e')})
        x, y, w, h = body_back(cv)
        aw, ah = art_size(SPIDER_BIG)
        stamp(cv, x + (w - aw) // 2, y + 3, SPIDER_BIG, {'K': hexc('#e23a3f')})
    return paint_suit({
        'region': region_classic, 'seed': 11, 'post': post,
        'colors': {
            'red': {'base': RED_RAIMI, 'web': True, 'line': hexc('#2c0407'), 'hi': hexc('#e8565d')},
            'blue': {'base': BLUE_RAIMI, 'web': False},
        },
        'web_style': {},
        'texture': lambda part, face, i, j, p: 0.035 * (((i + j) % 2) - 0.5),
    })


def region_bnd(part, face, p):
    x, y, z = p
    if part == 'head':
        return 'red'
    if part == 'body':
        if face in ('right', 'left'):
            return 'blue' if y < 10.5 else 'red'
        if face in ('front', 'back'):
            lim = 2.6 + max(0, 5 - y) * 0.08
            return 'blue' if abs(x) > lim and y < 10.8 else 'red'
        return 'red'
    if part in ('rarm', 'larm'):
        if y < 4.0 or face == 'top':
            return 'red'
        if _is_outer(part, face) or face == 'front':
            return 'red' if y > 6.5 else 'blue'
        return 'blue'
    if part in ('rleg', 'lleg'):
        if y < 5.5:
            return 'red'
        return 'blue'
    return 'red'


def suit_bnd():
    def post(cv):
        x, y, w, h = head_front(cv)
        stamp(cv, x, y + 1, EYES_BND, {'K': hexc('#08080a'), 'W': mix(hexc('#ffffff'), hexc('#dfe6ee'), 0.3)})
        x, y, w, h = body_front(cv)
        aw, ah = art_size(SPIDER_BIG)
        stamp(cv, x + (w - aw) // 2, y + 2, SPIDER_BIG, {'K': hexc('#060608')})
        x, y, w, h = body_back(cv)
        aw, ah = art_size(SPIDER_BIG)
        stamp(cv, x + (w - aw) // 2, y + 3, SPIDER_BIG, {'K': hexc('#060608')})

    def tex(part, face, i, j, p):
        # textured fabric: faint hex dots
        return 0.05 if (i % 3 == 0 and (j + (i // 3)) % 3 == 0) else 0.0
    return paint_suit({
        'region': region_bnd, 'seed': 22, 'post': post, 'texture': tex, 'grain': 0.06,
        'colors': {
            'red': {'base': RED_BND, 'web': True, 'line': hexc('#0b0b0e'), 'hi': hexc('#ff6a70')},
            'blue': {'base': BLUE_BND, 'web': False},
        },
        'web_style': {},
    })


def region_homemade(part, face, p):
    x, y, z = p
    if part == 'head':
        if face == 'front':
            return 'mask'
        return 'hood'
    if part == 'body':
        if face == 'front' and 1.5 < y < 5.0 and abs(x) < 3.0:
            return 'pocket'
        return 'hoodie'
    if part in ('rarm', 'larm'):
        if y < 2.5:
            return 'glove'
        if y < 3.2:
            return 'cuff'
        return 'hoodie'
    if part in ('rleg', 'lleg'):
        if y < 0.8:
            return 'sole'
        if y < 3.0:
            return 'shoe'
        return 'pants'
    return 'hoodie'


def suit_homemade():
    def post(cv):
        x, y, w, h = head_front(cv)
        stamp(cv, x, y + 1, EYES_HOMEMADE, {'K': hexc('#121214'), 'W': hexc('#eef3f7'), 'w': hexc('#9fb2c2')})
        # goggle strap around the head
        for side in ('right', 'left', 'back'):
            fx, fy, fw, fh = face_origin('head', side)
            for i in range(fw):
                cv.px[fx + i, fy + 5] = hexc('#151518')
                cv.px[fx + i, fy + 6] = hexc('#1d1d21')
        x, y, w, h = body_front(cv)
        aw, ah = art_size(SPIDER_DRAWN)
        stamp(cv, x + (w - aw) // 2, y + 4, SPIDER_DRAWN, {'K': hexc('#101012')})
        # hoodie collar, with short drawstrings set wide apart so they read as
        # cords rather than fangs under the mask
        for i in range(w):
            cv.px[x + i, y] = hexc('#7e161b')
            cv.px[x + i, y + 1] = hexc('#97191f')
        for dx in (3, w - 4):
            cv.px[x + dx, y + 1] = hexc('#d8d4cc'); cv.px[x + dx, y + 2] = hexc('#c4c0b8'); cv.px[x + dx, y + 3] = hexc('#8d8a84')
        # zipper/seam on legs
    def tex(part, face, i, j, p):
        if part in ('rleg', 'lleg') and 3 < p[1] < 12:
            return -0.07 if (j % 7 == 0) else 0.0  # sweatpant folds
        if part == 'body' and face == 'front' and abs(p[0]) < 0.25:
            return -0.10  # hoodie zip seam
        return 0.0
    return paint_suit({
        'region': region_homemade, 'seed': 33, 'post': post, 'texture': tex, 'grain': 0.10,
        'colors': {
            'mask': {'base': hexc('#b91e25')}, 'hood': {'base': hexc('#8f161c')},
            'hoodie': {'base': hexc('#c0262d')}, 'pocket': {'base': hexc('#a51f26')},
            'glove': {'base': hexc('#1a1a1e')}, 'cuff': {'base': hexc('#8f161c')},
            'pants': {'base': hexc('#2d4374')}, 'shoe': {'base': hexc('#b8222a')},
            'sole': {'base': hexc('#ececec')},
        },
    })


def region_black(part, face, p):
    return 'black'


def suit_black():
    def post(cv):
        x, y, w, h = head_front(cv)
        stamp(cv, x, y + 1, EYES_RAIMI, {'K': hexc('#000000'), 'S': silver_lens, 's': hexc('#9aa4b2'), 'd': hexc('#5d6672')})
        white = hexc('#f2f4f8')
        x, y, w, h = body_front(cv)
        aw, ah = art_size(SPIDER_LONG)
        stamp(cv, x + (w - aw) // 2, y, SPIDER_LONG, {'K': white})
        x, y, w, h = body_back(cv)
        stamp(cv, x + (w - aw) // 2, y, SPIDER_LONG, {'K': white})
        # legs of the emblem wrap over the shoulders
        tx, ty, tw, th = face_origin('body', 'top')
        for k in range(th):
            cv.px[tx + 1, ty + k] = white
            cv.px[tx + tw - 2, ty + k] = white

    def tex(part, face, i, j, p):
        # glossy organic sheen
        return 0.12 * max(0.0, math.sin((i * 0.7 + j * 0.35) + p[1] * 0.4)) ** 6
    return paint_suit({
        'region': region_black, 'seed': 44, 'post': post, 'texture': tex, 'grain': 0.05,
        'colors': {'black': {'base': hexc('#101118'), 'web': True, 'line': hexc('#030305'), 'hi': hexc('#3e4a6b')}},
        'web_style': {},
    })


def region_multiverse(part, face, p):
    x, y, z = p
    if part == 'head':
        return 'red'
    if part == 'body':
        if face in ('right', 'left'):
            return 'black'
        if face in ('front', 'back'):
            lim = 2.3 + max(0, 6 - y) * 0.12
            if abs(x) > lim:
                return 'black'
            if abs(abs(x) - lim) < 0.5:
                return 'gold'
        return 'red'
    if part in ('rarm', 'larm'):
        if y < 4.0:
            return 'red'
        if 4.0 <= y < 4.6:
            return 'gold'
        if face == 'top' or (_is_outer(part, face) and y > 7):
            return 'red'
        return 'black'
    if part in ('rleg', 'lleg'):
        if y < 5.0:
            return 'red'
        if y < 5.6:
            return 'gold'
        return 'black'
    return 'red'


def suit_multiverse():
    def post(cv):
        x, y, w, h = head_front(cv)
        stamp(cv, x, y + 1, EYES_RAIMI, {'K': hexc('#c99a2e'), 'S': silver_lens, 's': hexc('#a7b0bc'), 'd': hexc('#6b7480')})
        x, y, w, h = body_front(cv)
        aw, ah = art_size(SPIDER_BIG)
        stamp(cv, x + (w - aw) // 2 + 1, y + 3, SPIDER_BIG, {'K': hexc('#c99a2e')})
        stamp(cv, x + (w - aw) // 2, y + 2, SPIDER_BIG, {'K': hexc('#09090b')})
        x, y, w, h = body_back(cv)
        stamp(cv, x + (w - aw) // 2, y + 3, SPIDER_BIG, {'K': hexc('#c99a2e')})
        # incursion energy cracks on the black parts
        import random
        r = random.Random(7)
        px = cv.px
        for _ in range(70):
            cx, cy = r.randrange(cv.w), r.randrange(cv.h)
            for step in range(r.randrange(3, 8)):
                if 0 <= cx < cv.w and 0 <= cy < cv.h:
                    c = px[cx, cy]
                    if c[3] and c[0] < 40 and c[1] < 40 and c[2] < 50:
                        px[cx, cy] = hexc('#ff8a1e') if step % 3 else hexc('#ffd36b')
                cx += r.choice((-1, 0, 1)); cy += r.choice((0, 1))
    return paint_suit({
        'region': region_multiverse, 'seed': 55, 'post': post, 'grain': 0.07,
        'colors': {
            'red': {'base': hexc('#a9141c'), 'web': True, 'line': hexc('#1a0306'), 'hi': hexc('#e8a04a')},
            'black': {'base': hexc('#16161c'), 'web': False},
            'gold': {'base': hexc('#d4a23a'), 'web': False},
        },
        'web_style': {},
    })


# ----------------------------------------------------------------------------
# 2.3 suits: an "amazing" era suit, a white cure suit and a black & gold suit (original designs)

EYES_AMAZING = """
................
................
.GGG........GGG.
.GSSGG....GGSSG.
.GSSSSG..GSSSSG.
.GSSSSSGGSSSSSG.
..GsSSSGGSSSsG..
...GssSGGSssG...
....GGGGGGGG....
"""

EYES_ANTI = """
................
................
................
.KK..........KK.
.KWKK......KKWK.
.KWWWKK..KKWWWK.
..KWWWK..KWWWK..
...KKWK..KWKK...
.....KK..KK.....
"""


def region_amazing(part, face, p):
    x, y, z = p
    if part == 'head':
        return 'red'
    if part == 'body':
        if face in ('right', 'left'):
            return 'blue' if y < 10.5 else 'red'
        if face in ('front', 'back'):
            lim = 2.0 + max(0, 7 - y) * 0.1
            return 'blue' if abs(x) > lim and y < 10.5 else 'red'
        return 'red'
    if part in ('rarm', 'larm'):
        if y < 4.0 or face == 'top':
            return 'red'
        if _is_outer(part, face) or (face == 'front' and y > 6):
            return 'red'
        return 'blue'
    if part in ('rleg', 'lleg'):
        if y < 4.5:
            return 'red'
        if _is_outer(part, face) and abs(z) < 0.9:
            return 'red'
        return 'blue'
    return 'red'


def suit_amazing():
    amber = lambda i, j: mix(hexc('#fff3c9'), hexc('#c88a24'), j / 9)

    def post(cv):
        x, y, w, h = head_front(cv)
        stamp(cv, x, y + 1, EYES_AMAZING, {'G': hexc('#d9dde4'), 'S': amber, 's': hexc('#9a6a1c')})
        x, y, w, h = body_front(cv)
        aw, ah = art_size(SPIDER_LONG)
        stamp(cv, x + (w - aw) // 2, y + 1, SPIDER_LONG, {'K': hexc('#09090c')})
        x, y, w, h = body_back(cv)
        aw, ah = art_size(SPIDER_BIG)
        stamp(cv, x + (w - aw) // 2, y + 3, SPIDER_BIG, {'K': hexc('#d42630')})

    def tex(part, face, i, j, p):
        # the textured "rubber" look: little raised hex studs all over
        return 0.035 if ((i + (j // 2) % 2) % 2 == 0 and j % 2 == 0) else -0.01
    return paint_suit({
        'region': region_amazing, 'seed': 66, 'post': post, 'texture': tex, 'grain': 0.05,
        'colors': {
            'red': {'base': hexc('#c41a22'), 'web': True, 'line': hexc('#0d0d10'), 'hi': hexc('#ff7378')},
            'blue': {'base': hexc('#1d4fae'), 'web': False},
        },
        'web_style': {'lw': 0.035, 'limb_thick': 0.2},
    })


def region_antivenom(part, face, p):
    x, y, z = p
    if part == 'head':
        if face == 'front' and abs(x) < 3.7 and 1.0 + abs(x) * 0.45 < y < 6.9 + 0.5 * math.sin(x * 2.4):
            return 'black'
        if face in ('front', 'top') and abs(x) < 0.6 + 0.3 * math.sin(z * 3):
            return 'black'
        return 'white'
    if part in ('rarm', 'larm'):
        edge = 3.4 + 0.8 * math.sin(x * 2.1 + z * 1.7)
        return 'black' if y < edge else 'white'
    if part in ('rleg', 'lleg'):
        edge = 3.0 + 0.9 * math.sin(x * 1.9 - z * 1.3)
        return 'black' if y < edge else 'white'
    return 'white'


def suit_antivenom():
    def post(cv):
        x, y, w, h = head_front(cv)
        stamp(cv, x, y + 1, EYES_ANTI, {'K': hexc('#050507'), 'W': mix(hexc('#ffffff'), hexc('#d9e6f2'), 0.2)})
        black = hexc('#0b0b10')
        x, y, w, h = body_front(cv)
        aw, ah = art_size(SPIDER_LONG)
        stamp(cv, x + (w - aw) // 2, y, SPIDER_LONG, {'K': black})
        x, y, w, h = body_back(cv)
        stamp(cv, x + (w - aw) // 2, y, SPIDER_LONG, {'K': black})
        tx, ty, tw, th = face_origin('body', 'top')
        for k in range(th):
            cv.px[tx + 1, ty + k] = black
            cv.px[tx + tw - 2, ty + k] = black

    def tex(part, face, i, j, p):
        # pearly organic sheen with faint blue veins
        return 0.10 * max(0.0, math.sin((i * 0.6 + j * 0.4) + p[1] * 0.5)) ** 6 - 0.04 * (math.sin(i * 0.9 + j * 1.3) > 0.93)
    return paint_suit({
        'region': region_antivenom, 'seed': 77, 'post': post, 'texture': tex, 'grain': 0.04,
        'colors': {
            'white': {'base': hexc('#e9eef4'), 'web': False},
            'black': {'base': hexc('#101016'), 'web': False},
        },
    })


def region_integrated(part, face, p):
    x, y, z = p
    if part in ('rarm', 'larm') and 4.0 <= y < 4.5:
        return 'gold'
    if part in ('rleg', 'lleg') and 4.6 <= y < 5.1:
        return 'gold'
    return 'black'


def suit_integrated():
    gold = hexc('#d8a93c')

    def post(cv):
        x, y, w, h = head_front(cv)
        stamp(cv, x, y + 1, EYES_BND, {'K': gold, 'W': mix(hexc('#ffffff'), hexc('#efe2b8'), 0.25)})
        x, y, w, h = body_front(cv)
        aw, ah = art_size(SPIDER_BIG)
        stamp(cv, x + (w - aw) // 2 + 1, y + 3, SPIDER_BIG, {'K': hexc('#5a3d0c')})
        stamp(cv, x + (w - aw) // 2, y + 2, SPIDER_BIG, {'K': gold})
        x, y, w, h = body_back(cv)
        stamp(cv, x + (w - aw) // 2, y + 3, SPIDER_BIG, {'K': gold})

    def tex(part, face, i, j, p):
        return 0.08 * max(0.0, math.sin((i * 0.5 + j * 0.5) + p[1] * 0.3)) ** 8
    return paint_suit({
        'region': region_integrated, 'seed': 88, 'post': post, 'texture': tex, 'grain': 0.05,
        'colors': {
            'black': {'base': hexc('#121218'), 'web': True, 'line': hexc('#c9982f')},
            'gold': {'base': gold, 'web': False},
        },
        'web_style': {'lw': 0.03, 'limb_thick': 0.16, 'limb_ring': 4.2},
    })


SUITS = {
    'classic': suit_classic,
    'bnd': suit_bnd,
    'homemade': suit_homemade,
    'black': suit_black,
    'multiverse': suit_multiverse,
    'amazing': suit_amazing,
    'antivenom': suit_antivenom,
    'integrated': suit_integrated,
}

# ----------------------------------------------------------------------------
# Mob skins (same 64x64 layout at 2x)

WOLVERINE_FACE = """
YYYYYYYYYYYYYYYY
KYYYYYYYYYYYYYYK
KKYYYYYYYYYYYYKK
KKKYYYYYYYYYYKKK
KKKKKYYYYYYKKKKK
KKWWWKKYYKKWWWKK
KKKWWWKYYKWWWKKK
KKKKKKKYYKKKKKKK
KKKKKKYYYYKKKKKK
hhhhhhhhhhhhhhhh
HhhhhhhhhhhhhhhH
HHhhhhhhhhhhhhHH
HHhhhhmmmmhhhhHH
HHHhhhhhhhhhhHHH
HHHHhhhhhhhhHHHH
.HHHHHHHHHHHHHH.
"""

DEADPOOL_FACE = """
................
................
................
..KKKKK..KKKKK..
.KKKKKKK.KKKKKK.
.KKWWWKK.KKWWWK.
.KKKWWWK.KWWWKK.
..KKKKKK.KKKKK..
...KKKK...KKKK..
"""

VENOM_FACE = """
................
.WW..........WW.
.WWWW......WWWW.
..WWWWW..WWWWW..
...WWWWW.WWWW...
....WWW..WWW....
................
.TTTTTTTTTTTTTT.
.MTMTMTMTMTMTMM.
.MMMMMMppMMMMMM.
.MMMMMppppMMMMM.
.MTMMMppppMMMTM.
.TMTMTMTMTMTMTT.
.TTTTTTTTTTTTTT.
................
................
"""

THUG_FACE = """
................
................
................
................
................
................
..rR......Rr....
..RR......RR....
................
................
................
....mmmmmmm.....
................
................
................
................
"""


def paint_regions(region_fn, colors, seed=1, grain=0.08, tex=None):
    cv = Canvas(64 * S, 64 * S)
    for part in HUMAN_PARTS:
        def fn(face, i, j, W, H, p, part=part):
            key = region_fn(part, face, p)
            base = colors[key]
            u, v, w, h, d = PARTS[part]
            f = 1.0
            if face == 'top':
                f += 0.06
            elif face == 'bottom':
                f -= 0.18
            if part in ('rarm', 'larm', 'rleg', 'lleg'):
                f -= 0.08 * (1 - p[1] / h)
            if face in ('right', 'left'):
                f -= 0.05
            X, Y, _, _ = face_origin(part, face)
            f += (noise2(X + i, Y + j, seed) - 0.5) * grain
            if tex:
                f += tex(part, face, i, j, p, key)
            return shade(base, f)
        paint_part(cv, part, fn)
    return cv


def skin_wolverine():
    def reg(part, face, p):
        x, y, z = p
        if part == 'head':
            return 'yellow'
        if part == 'body':
            if y < 1.2:
                return 'belt'
            if face in ('right', 'left'):
                return 'blue' if y > 6 else ('stripe' if int(y * 1.4) % 2 == 0 else 'yellow')
            if face in ('front', 'back') and abs(x) > 2.6 and y > 6:
                return 'blue'
            if face in ('front', 'back') and abs(x) > 2.9 and 1.2 < y <= 6:
                return 'stripe' if int(y * 1.4) % 2 == 0 else 'yellow'
            return 'yellow'
        if part in ('rarm', 'larm'):
            if y < 2.5:
                return 'glove'
            if y > 6.5 or face == 'top':
                return 'blue'
            return 'yellow'
        if part in ('rleg', 'lleg'):
            if y < 5:
                return 'boot'
            if _is_outer(part, face) and int(y * 1.3) % 2 == 0 and y > 7:
                return 'stripe'
            return 'yellow'
        return 'yellow'
    cv = paint_regions(reg, {
        'yellow': hexc('#f1c21b'), 'blue': hexc('#1d3f99'), 'stripe': hexc('#121218'),
        'belt': hexc('#b3161d'), 'glove': hexc('#1d3f99'), 'boot': hexc('#1d3f99'),
    }, seed=61)
    x, y, w, h = face_origin('head', 'front')
    stamp(cv, x, y, WOLVERINE_FACE, {'Y': hexc('#f1c21b'), 'K': hexc('#121218'), 'W': hexc('#ffffff'),
                                      'h': hexc('#d9a27a'), 'H': hexc('#3a2a20'), 'm': hexc('#7a3b2e')})
    # black mask sides + back of head hair tuft
    for side in ('right', 'left'):
        fx, fy, fw, fh = face_origin('head', side)
        for j in range(fh):
            for i in range(fw):
                if j < 9:
                    cv.px[fx + i, fy + j] = hexc('#121218') if (i + j) % 7 else hexc('#24242c')
                else:
                    cv.px[fx + i, fy + j] = hexc('#3a2a20')
    fx, fy, fw, fh = face_origin('head', 'back')
    for j in range(fh):
        for i in range(fw):
            cv.px[fx + i, fy + j] = hexc('#121218') if j < 10 else hexc('#2a1f18')
    # fins (uv 56,0 -> 8x10) and claws (uv 60,16)
    cv.rect(56 * S, 0, 8 * S, 10 * S, hexc('#121218'))
    for k in range(10 * S):
        cv.set(56 * S + (k % 4), k, hexc('#2a2a33'))
    for yy in range(16 * S, 25 * S):
        for xx in range(60 * S, 62 * S):
            cv.set(xx, yy, mix(hexc('#f4f6fa'), hexc('#8f99a8'), (yy - 16 * S) / (9 * S)))
    # belt buckle with an X
    x, y, w, h = face_origin('body', 'front')
    bx, by = x + 6, y + h - 4
    cv.rect(bx, by, 4, 3, hexc('#f1c21b'))
    cv.set(bx + 1, by + 1, hexc('#121218')); cv.set(bx + 2, by + 1, hexc('#121218'))
    cv.set(bx, by, hexc('#121218')); cv.set(bx + 3, by, hexc('#121218'))
    cv.set(bx, by + 2, hexc('#121218')); cv.set(bx + 3, by + 2, hexc('#121218'))
    return cv


def skin_deadpool():
    def reg(part, face, p):
        x, y, z = p
        if part == 'head':
            return 'red'
        if part == 'body':
            if y < 1.6:
                return 'belt'
            if face in ('right', 'left'):
                return 'black'
            if face in ('front', 'back') and abs(x) > 2.7:
                return 'black'
            return 'red'
        if part in ('rarm', 'larm'):
            if _is_outer(part, face) and y > 3:
                return 'black'
            return 'red'
        if part in ('rleg', 'lleg'):
            if y < 4:
                return 'boot'
            if _is_outer(part, face) and 6 < y < 9:
                return 'holster'
            if _is_outer(part, face):
                return 'black'
            return 'red'
        return 'red'

    def tex(part, face, i, j, p, key):
        # leather panel stitching
        if key == 'red' and (i % 9 == 0 or j % 11 == 0):
            return -0.10
        return 0.0
    cv = paint_regions(reg, {
        'red': hexc('#a8151d'), 'black': hexc('#17171b'), 'belt': hexc('#2a2a30'),
        'boot': hexc('#7f1016'), 'holster': hexc('#3a3a42'),
    }, seed=71, tex=tex)
    x, y, w, h = face_origin('head', 'front')
    stamp(cv, x, y + 1, DEADPOOL_FACE, {'K': hexc('#0d0d10'), 'W': hexc('#f5f5f5')})
    # belt pouches + buckle
    x, y, w, h = face_origin('body', 'front')
    by = y + h - 3
    cv.rect(x + 6, by - 1, 4, 4, hexc('#c9c9d2'))
    cv.rect(x + 7, by, 2, 2, hexc('#a8151d'))
    for px_ in (x + 1, x + 12):
        cv.rect(px_, by, 3, 3, hexc('#45454f'))
    # katana blades (uv 56,32), handles (56,50), pouches (56,56), hand blade (0,32)
    for yy in range(32 * S, 49 * S):
        for xx in range(56 * S, 60 * S):
            cv.set(xx, yy, mix(hexc('#eef1f6'), hexc('#9aa3b1'), ((xx + yy) % 5) / 5))
    cv.rect(56 * S, 50 * S, 5 * S, 5 * S, hexc('#1c1c22'))
    for k in range(0, 5 * S, 2):
        cv.rect(56 * S, 50 * S + k, 5 * S, 1, hexc('#8a1a20'))
    cv.rect(56 * S, 56 * S, 8 * S, 5 * S, hexc('#3a3a42'))
    for yy in range(32 * S, 47 * S):
        for xx in range(0, 30 * S):
            cv.set(xx, yy, mix(hexc('#f0f3f8'), hexc('#a3acba'), (yy % 4) / 4))
    # straps for the swords on the back
    x, y, w, h = face_origin('body', 'back')
    for k in range(min(w, h)):
        cv.set(x + k, y + k + 2, hexc('#2a2a30'))
        cv.set(x + w - 1 - k, y + k + 2, hexc('#2a2a30'))
    return cv


def skin_venom():
    def reg(part, face, p):
        return 'black'

    def tex(part, face, i, j, p, key):
        return 0.22 * max(0.0, math.sin(i * 0.55 + j * 0.25 + p[1] * 0.3)) ** 8
    cv = paint_regions(reg, {'black': hexc('#0c0c14')}, seed=81, tex=tex, grain=0.05)
    x, y, w, h = face_origin('head', 'front')
    stamp(cv, x, y, VENOM_FACE, {'W': hexc('#f4f6fb'), 'T': hexc('#efe9dc'), 'M': hexc('#3a0712'), 'p': hexc('#c0304f')})
    white = hexc('#eef1f7')
    # jaw (uv 0,32 -> 30x9): teeth on the front band, dark gums elsewhere
    cv.rect(0, 32 * S, 30 * S, 9 * S, hexc('#2a0510'))
    jx, jy = 6 * S, 38 * S  # front face of the jaw box
    for i in range(9 * S):
        cv.set(jx + i, jy, hexc('#efe9dc'))
        if i % 3 != 1:
            cv.set(jx + i, jy + 1, hexc('#efe9dc'))
            cv.set(jx + i, jy + 2, hexc('#d8d0c0'))
    for yy in range(32 * S, 42 * S):
        for xx in range(32 * S, 51 * S):
            cv.set(xx, yy, shade(hexc('#0e0e18'), 1.0 + 0.4 * (((xx * 3 + yy) % 11) == 0)))
    for yy in range(42 * S, 50 * S):
        for xx in range(0, 16 * S):
            cv.set(xx, yy, shade(hexc('#10101a'), 1.0 + 0.4 * (((xx * 3 + yy) % 9) == 0)))
    x, y, w, h = face_origin('body', 'front')
    aw, ah = art_size(SPIDER_LONG)
    stamp(cv, x + (w - aw) // 2, y, SPIDER_LONG, {'K': white})
    x, y, w, h = face_origin('body', 'back')
    stamp(cv, x + (w - aw) // 2, y, SPIDER_LONG, {'K': white})
    return cv


def skin_thug():
    def reg(part, face, p):
        x, y, z = p
        if part == 'head':
            return 'shadow' if face == 'front' else 'hood'
        if part == 'body':
            return 'hoodie'
        if part in ('rarm', 'larm'):
            return 'skin' if y < 2 else 'hoodie'
        if part in ('rleg', 'lleg'):
            return 'shoe' if y < 2 else 'jeans'
        return 'hoodie'

    def tex(part, face, i, j, p, key):
        return 0.25 if (j % 9 == 0 and key in ('hoodie', 'jeans')) else 0.0
    cv = paint_regions(reg, {
        'hood': hexc('#24262d'), 'shadow': hexc('#121318'), 'hoodie': hexc('#2c2f38'),
        'skin': hexc('#5b4436'), 'jeans': hexc('#26324d'), 'shoe': hexc('#1a1a1d'),
    }, seed=91, tex=tex)
    x, y, w, h = face_origin('head', 'front')
    stamp(cv, x, y, THUG_FACE, {'R': hexc('#ff2a2a'), 'r': hexc('#ff8a8a'), 'm': hexc('#2a2c33')})
    # glitch scanlines
    import random
    r = random.Random(5)
    for _ in range(40):
        gx, gy = r.randrange(cv.w), r.randrange(cv.h)
        col = r.choice([hexc('#26e0ff'), hexc('#ff2ad4'), hexc('#ffffff')])
        for k in range(r.randrange(2, 6)):
            if gx + k < cv.w and cv.px[gx + k, gy][3]:
                cv.px[gx + k, gy] = col
    return cv


MOBS = {
    'wolverine': skin_wolverine,
    'deadpool': skin_deadpool,
    'venom': skin_venom,
}
