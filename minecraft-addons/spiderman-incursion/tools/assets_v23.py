"""Assets added in 2.3: the redesigned Echo Fragment, the crossover villains, the echo Spider-Men,
three new suits and new item icons.

Everything is procedural and seeded (a re-run gives the same pixels), and all artwork is original.

Run:  python3 tools/assets_v23.py            (everything)
      python3 tools/assets_v23.py echo suits (only some groups)
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from art import Canvas, SCALE, PARTS, FACES, face_rect, texel_to_local, hexc, mix, shade, noise2  # noqa: E402
from geo import geo, bone, cube, humanoid_bones  # noqa: E402

S = SCALE
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.path.join(ROOT, 'packs', 'RP')
GLOW = 'g'


def C(h, a=255):
    return hexc(h, a)


def out(*p):
    path = os.path.join(RP, *p)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    return path


def write_geo(name, g):
    with open(out('models', 'entity', f'{name}.geo.json'), 'w') as f:
        json.dump({'format_version': '1.16.0', 'minecraft:geometry': [g]}, f, indent=1)


# ------------------------------------------------------------------ box painting
def paint_box(cv, uv, size, colfn, seed, grain=0.08, edge=0.16, scale=S):
    """Paint a cube's box-UV region. colfn(face, (x, y, z), size) -> colour or (colour, 'g') (no shading)."""
    w, h, d = size
    part = (uv[0], uv[1], w, h, d)
    for face in FACES:
        fx, fy, fw, fh = face_rect(part, face)
        X, Y = int(round(fx * scale)), int(round(fy * scale))
        W, H = int(round(fw * scale)), int(round(fh * scale))
        for j in range(H):
            for i in range(W):
                p = texel_to_local(part, face, i, j, scale)
                c = colfn(face, p, size)
                if c is None:
                    continue
                if len(c) == 2 and c[1] == GLOW:
                    cv.set(X + i, Y + j, c[0])
                    continue
                f = 1.0
                if face == 'top':
                    f += 0.12
                elif face == 'bottom':
                    f -= 0.25
                elif face in ('right', 'left'):
                    f -= 0.08
                if i == 0 or j == 0 or i == W - 1 or j == H - 1:
                    f -= edge
                elif i == 1 or j == 1:
                    f += 0.06
                f += (noise2(X + i, Y + j, seed) - 0.5) * grain
                cv.set(X + i, Y + j, shade(c, f))


class Atlas:
    """Packs box UVs left to right, top to bottom, starting at row `y0` of a `w` x `h` layout."""

    def __init__(self, w, h, y0=0):
        self.w, self.h = w, h
        self.cx, self.cy, self.row = 0, y0, 0
        self.paints = []

    def alloc(self, size):
        w, h, d = size
        bw, bh = math.ceil(2 * (w + d)), math.ceil(d + h)
        if self.cx + bw > self.w:
            self.cx, self.cy, self.row = 0, self.cy + self.row, 0
        uv = [self.cx, self.cy]
        self.cx += bw
        self.row = max(self.row, bh)
        assert self.cy + bh <= self.h, f'atlas full at {size}'
        return uv

    def cube(self, origin, size, fn, inflate=None, rot=None, piv=None, mirror=False, uv_of=None):
        uv = uv_of if uv_of is not None else self.alloc(size)
        if uv_of is None:
            self.paints.append((uv, size, fn))
        c = cube(origin, size, uv, inflate, mirror, rot, piv)
        c['_uv'] = uv
        return c

    def paint(self, cv, seed, grain=0.08, edge=0.16):
        for uv, size, fn in self.paints:
            paint_box(cv, uv, size, fn, seed, grain, edge)


def clean(bones):
    for b in bones:
        for c in b.get('cubes', []):
            c.pop('_uv', None)
    return bones


# ================================================================== Echo Fragment
# A floating crystal cluster: a tall faceted core with tapered ends, two side crystals, three shards
# orbiting it and a thin golden halo ring. Drawn with entity_emissive, so all of it glows.
def echo_fragment():
    A = Atlas(32, 32)
    deep, mid, light, white = C('#1b4fd8'), C('#38b7ff'), C('#a8f0ff'), C('#ffffff')
    gold, gold_lt = C('#ffb83d'), C('#fff0a8')
    violet = C('#a35cff')

    def crystal(face, p, s):
        x, y, z = p
        w, h, d = s
        t = y / max(h, 0.01)
        # facets: lit side faces, darker edges, a bright vertical streak and a core shimmer
        across = (x / w + 0.5) if face in ('front', 'back') else (z / d + 0.5)
        c = mix(deep, mid, 0.35 + t * 0.4)
        c = mix(c, light, max(0.0, 0.6 - abs(across - 0.35) * 2.2))
        if abs(across - 0.3) < 0.08:
            c = mix(c, white, 0.75)
        if face == 'top':
            c = mix(light, white, 0.5)
        if face == 'bottom':
            c = mix(deep, violet, 0.3)
        if abs(((y + across * 2.5) % 4.5) - 2.2) < 0.18 and face in ('front', 'right'):
            c = mix(c, gold_lt, 0.55)  # golden veins
        return c

    def shard(face, p, s):
        t = p[1] / max(s[1], 0.01)
        return mix(mix(mid, violet, 0.35), light, t * 0.8)

    def ring(face, p, s):
        return mix(gold, gold_lt, 0.4 + 0.6 * (noise2(int((p[0] + 4) * 4), 0, 3)))

    P = [0, 14, 0]  # gem pivot
    y0 = 4  # the whole crystal floats 4 px above the ground
    gem = [
        A.cube([-2, y0 + 5, -2], [4, 9, 4], crystal, rot=[0, 45, 0], piv=P),
        A.cube([-1.5, y0 + 14, -1.5], [3, 2, 3], crystal, rot=[0, 45, 0], piv=P),
        A.cube([-1, y0 + 16, -1], [2, 2, 2], crystal, rot=[0, 45, 0], piv=P),
        A.cube([-0.5, y0 + 18, -0.5], [1, 2, 1], crystal, rot=[0, 45, 0], piv=P),
        A.cube([-1.5, y0 + 3, -1.5], [3, 2, 3], crystal, rot=[0, 45, 0], piv=P),
        A.cube([-1, y0 + 1, -1], [2, 2, 2], crystal, rot=[0, 45, 0], piv=P),
        A.cube([-0.5, y0, -0.5], [1, 1, 1], crystal, rot=[0, 45, 0], piv=P),
    ]
    side = [
        A.cube([2.2, y0 + 6, -0.5], [1, 5, 1], shard, rot=[0, 45, -24], piv=[2.7, y0 + 6, 0]),
        A.cube([-3.2, y0 + 7, -0.5], [1, 4, 1], shard, rot=[0, 45, 28], piv=[-2.7, y0 + 7, 0]),
        A.cube([-0.5, y0 + 6, 2.2], [1, 3, 1], shard, rot=[30, 45, 0], piv=[0, y0 + 6, 2.7]),
    ]
    orbit = []
    for k in range(3):
        a = k * 2 * math.pi / 3
        x, z = math.cos(a) * 6.5, math.sin(a) * 6.5
        orbit.append(A.cube([x - 0.5, y0 + 9 + k, z - 0.5], [1, 2, 1], shard, rot=[25, 45 + k * 40, 15],
                            piv=[x, y0 + 10 + k, z]))
    halo = []
    bar = A.alloc([6, 1, 1])
    A.paints.append((bar, [6, 1, 1], ring))
    for k in range(8):
        halo.append(cube([-3, P[1] - 0.5, -7.75], [6, 1, 1], bar, -0.32, None, [0, k * 45, 0], P))
    bones = [
        bone('root', [0, 0, 0]),
        bone('gem', P, gem + side, parent='root'),
        bone('orbit', P, orbit, parent='root'),
        bone('halo', P, halo, parent='root', rotation=[18, 0, 10]),
    ]
    g = geo('geometry.spidey.echo_fragment', clean(bones), 32, 32, (1.5, 2, (0, 1, 0)))
    cv = Canvas(32 * S, 32 * S)
    A.paint(cv, 23, grain=0.02, edge=0.2)
    # every painted pixel glows (entity_emissive: low alpha = emissive)
    px = cv.img.load()
    for yy in range(cv.h):
        for xx in range(cv.w):
            r, gg, b, a = px[xx, yy]
            if a:
                px[xx, yy] = (r, gg, b, 20)
    return g, cv.img


def build_echo():
    g, img = echo_fragment()
    write_geo('echo_fragment', g)
    img.save(out('textures', 'spidey', 'entity', 'echo_fragment.png'))
    import icons_v23
    icons_v23.ICONS['echo_fragment']().save(out('textures', 'spidey', 'items', 'echo_fragment.png'))
    print('echo ok')


NEW_SUITS = ('amazing', 'antivenom', 'integrated')


def build_suits():
    import skins
    import textures_misc as tm
    for sid in NEW_SUITS:
        img = skins.SUITS[sid]().img
        img.save(out('textures', 'spidey', 'suits', f'{sid}.png'))
        for piece, icon in tm.suit_icons(img).items():
            icon.save(out('textures', 'spidey', 'items', f'{sid}_{piece}.png'))
    import icons_v23
    for k in ('suit_token', 'cure_kit', 'electro_core', 'goblin_tech', 'backpack'):
        icons_v23.ICONS[k]().save(out('textures', 'spidey', 'items', f'{k}.png'))
    print('suits ok')


GROUPS = {'echo': build_echo, 'suits': build_suits}

if __name__ == '__main__':
    want = sys.argv[1:] or list(GROUPS)
    for k in want:
        GROUPS[k]()
