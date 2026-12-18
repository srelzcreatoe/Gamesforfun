"""HD creature models: the Altered Spider and the Symbiote (before it bonds).

Both are modelled at twice the size with whole-number boxes, then drawn at half scale by their client
entities, so every box gets a clean 2x texture. Seeded: a re-run gives the same pixels.

    Altered Spider   cobalt carapace with amber "circuit" markings, 8 three-jointed legs with banded
                     joints, fangs, palps, eight eyes (two big ones), spinnerets
    Symbiote         a glossy black mound in an uneven puddle, bubbles, six curling tendrils of three
                     segments each, the white eye shapes it will wear as a suit

Bone names the animations drive are kept: legR0..legL3 (spider walk), blob and tendril0..5 (wobble).

Run:  python3 tools/creatures.py
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from art import Canvas, SCALE, hexc, mix, shade, noise2  # noqa: E402
from geo import geo, bone, cube  # noqa: E402
from henchmen import paint_box, GLOW  # noqa: E402

S = SCALE
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.path.join(ROOT, 'packs', 'RP')


class Atlas:
    """Packs box-UV regions into a W x H texture layout and remembers how to paint each."""

    def __init__(self, w=64, h=64):
        self.w, self.h = w, h
        self.cx, self.cy, self.row = 0, 0, 0
        self.paints = []

    def alloc(self, size):
        w, h, d = size
        bw, bh = 2 * (w + d), d + h
        if self.cx + bw > self.w:
            self.cx, self.cy, self.row = 0, self.cy + self.row, 0
        uv = [self.cx, self.cy]
        self.cx += bw
        self.row = max(self.row, bh)
        assert self.cy + bh <= self.h, 'atlas full'
        return uv

    def cube(self, origin, size, fn, rot=None, piv=None, share=None):
        """share: reuse an earlier region (same size) instead of a new one."""
        if share is not None:
            uv = share
        else:
            uv = self.alloc(size)
            self.paints.append((uv, size, fn))
        c = cube(origin, size, uv, None, None, rot, piv)
        c['_uv'] = uv
        return c


def clean(bones):
    for b in bones:
        for c in b.get('cubes', []):
            c.pop('_uv', None)
    return bones


# ------------------------------------------------------------------ altered spider
COBALT, COBALT_DK, COBALT_LT = hexc('#1f3a8f'), hexc('#0e1a45'), hexc('#3d66d6')
AMBER, AMBER_LT = hexc('#ffb21e'), hexc('#fff0a0')
JOINT = hexc('#c4141e')
EYE, EYE_LT = hexc('#46f0ff'), hexc('#d8ffff')
FANG = hexc('#e9e4d6')


def carapace(face, p, s, seed=3):
    """Cobalt with a darker underside, a faint sheen and amber circuit lines."""
    x, y, z = p
    w, h, d = s
    if face == 'bottom':
        return COBALT_DK
    c = mix(COBALT, COBALT_LT, 0.35 * noise2(int(x * 2 + 40), int(z * 2 + y * 3 + 40), seed))
    if face == 'top':
        # circuit lines: a spine and branches
        if abs(x) < 0.5:
            return (AMBER, GLOW)
        if abs(abs(x) - (1.5 + 0.5 * math.sin(z * 0.8))) < 0.35 and int(z) % 3 != 0:
            return (AMBER, GLOW)
    return c


def abdomen(face, p, s):
    x, y, z = p
    w, h, d = s
    if face == 'bottom':
        return COBALT_DK
    c = mix(COBALT_DK, COBALT, 0.6 + 0.4 * noise2(int(x * 2 + 9), int(y * 2 + z * 2 + 9), 5))
    if face == 'top':
        # an amber hexagon crest with a bright core
        hx, hz = abs(x), abs(z - d / 2)
        r = max(hx * 1.15, hz * 0.62 + hx * 0.5)
        if r < 1.2:
            return (AMBER_LT, GLOW)
        if 2.2 < r < 2.9:
            return (AMBER, GLOW)
        if abs(x) < 0.4 and (z < d / 2 - 3 or z > d / 2 + 3):
            return (AMBER, GLOW)
    if face in ('left', 'right') and abs(y - h * 0.55) < 0.45 and int(z * 2) % 4 < 2:
        return (AMBER, GLOW)
    if face == 'back' and abs(x) < 1.2 and abs(y - h * 0.4) < 1.0:
        return COBALT_LT
    return c


def head_tex(face, p, s):
    x, y, z = p
    w, h, d = s
    if face == 'front':
        # eight eyes: two big ones in front, smaller ones around them
        for ex, ey, r in ((-1.4, 2.6, 0.95), (1.4, 2.6, 0.95), (-2.5, 3.4, 0.5), (2.5, 3.4, 0.5),
                          (-0.6, 3.6, 0.42), (0.6, 3.6, 0.42), (-2.6, 1.8, 0.42), (2.6, 1.8, 0.42)):
            dd = math.hypot(x - ex, y - ey)
            if dd < r * 0.45:
                return (EYE_LT, GLOW)
            if dd < r:
                return (EYE, GLOW)
        if y < 1.0:
            return COBALT_DK
    return carapace(face, p, s, 7)


def leg_tex(band_at_end=True):
    def fn(face, p, s):
        x, y, z = p
        w, h, d = s
        # the long axis is x (the leg is modelled straight out from the body)
        t = (x + w / 2) / w if w else 0
        near_joint = t > 0.86 if band_at_end else t < 0.12
        if near_joint:
            return JOINT
        if face == 'bottom':
            return COBALT_DK
        if face == 'top' and int(t * 8) % 2 == 0 and 0.2 < t < 0.8:
            return COBALT_LT
        return mix(COBALT, COBALT_DK, 0.3 + 0.3 * noise2(int(x * 3 + 5), int(z * 3 + 5), 11))
    return fn


def fang_tex(face, p, s):
    x, y, z = p
    w, h, d = s
    return FANG if y < h * 0.6 else JOINT


def spider():
    a = Atlas(64, 64)
    bones = [bone('root', [0, 0, 0])]
    body = [
        a.cube([-4, 3, -7], [8, 5, 8], carapace),            # cephalothorax
        a.cube([-3, 8, -6], [6, 1, 6], carapace),            # raised carapace plate
        a.cube([-5, 2, 1], [10, 8, 11], abdomen),            # abdomen
        a.cube([-4, 10, 2], [8, 2, 8], abdomen),             # its rounded top
        a.cube([-3, 4, 12], [6, 5, 2], abdomen),             # tapering rear
        a.cube([-1, 5, 14], [2, 2, 1], leg_tex(False)),      # spinnerets
    ]
    bones.append(bone('body', [0, 4, 0], body, parent='root'))
    head = [a.cube([-3, 3, -10], [6, 5, 3], head_tex)]
    bones.append(bone('head', [0, 5, -7], head, parent='body'))
    # fangs and palps
    fang = None
    for sx in (-1, 1):
        f = a.cube([sx * 1.5 - 1, 1, -11], [2, 3, 2], fang_tex, share=fang)
        fang = fang or f['_uv']
        bones.append(bone(f'fang{"L" if sx > 0 else "R"}', [sx * 1.5, 4, -10], [f], parent='head', rotation=[20, 0, 0]))
    palp = None
    for sx in (-1, 1):
        pc = a.cube([sx * 3 - 1, 2, -13], [2, 2, 4], leg_tex(False), share=palp)
        palp = palp or pc['_uv']
        bones.append(bone(f'palp{"L" if sx > 0 else "R"}', [sx * 3, 3, -10], [pc], parent='head', rotation=[-25, sx * -15, 0]))
    # 8 legs, three segments each, modelled straight out along x and bent by their bones
    seg_uv = [None, None, None]
    for side, sx in (('R', -1), ('L', 1)):
        for k in range(4):
            z = -6 + k * 2
            yaw = (-48 + k * 30) * (1 if sx > 0 else -1)
            x0 = sx * 3.5
            lens = (7, 7, 5)
            thick = (2, 2, 1)
            pivs, xs = [], [x0]
            for ln in lens:
                xs.append(xs[-1] + sx * ln)
            cubes = []
            for j in range(3):
                lo, hi = sorted((xs[j], xs[j + 1]))
                t = thick[j]
                c = a.cube([lo, 6 - t / 2, z - t / 2], [lens[j], t, t], leg_tex(j < 2), share=seg_uv[j])
                seg_uv[j] = seg_uv[j] or c['_uv']
                cubes.append(c)
            # one axis per bone: the leg turns to point forward or back (y), then the femur rises 40
            # degrees, the knee bends it down 100 and the foot down another 28 (z)
            root = bone(f'leg{side}{k}', [x0, 6, z], [], parent='body', rotation=[0, yaw, 0])
            hip = bone(f'leg{side}{k}_hip', [x0, 6, z], [cubes[0]], parent=f'leg{side}{k}', rotation=[0, 0, -sx * 40])
            knee = bone(f'leg{side}{k}_knee', [xs[1], 6, z], [cubes[1]], parent=f'leg{side}{k}_hip', rotation=[0, 0, sx * 100])
            foot = bone(f'leg{side}{k}_foot', [xs[2], 6, z], [cubes[2]], parent=f'leg{side}{k}_knee', rotation=[0, 0, sx * 28])
            bones += [root, hip, knee, foot]
    return geo('geometry.spidey.altered_spider', clean(bones), tw=64, th=64, vb=(2.5, 1.5, (0, 0.4, 0))), a


# ------------------------------------------------------------------ symbiote
GOO, GOO_DK, GOO_SHEEN = hexc('#07070b'), hexc('#020203'), hexc('#2b2f4a')
GOO_HI = hexc('#8c95c8')
WHITE = hexc('#f4f4fb')


def goo(seed):
    def fn(face, p, s):
        x, y, z = p
        w, h, d = s
        if face == 'bottom':
            return GOO_DK
        n = noise2(int(x * 2 + 50), int(y * 2 + z * 2 + 50), seed)
        c = mix(GOO, GOO_SHEEN, 0.15 + 0.5 * n * (0.6 if face != 'top' else 1.0))
        # glossy highlights: a few bright streaks on top and on the lit side
        if face in ('top', 'left') and noise2(int(x * 3 + 7), int(z * 3 + y * 5 + 7), seed + 9) > 0.93:
            return (GOO_HI, GLOW)
        if face == 'top' and abs(x + z * 0.4) < 0.4 and n > 0.4:
            return (mix(GOO_SHEEN, GOO_HI, 0.5), GLOW)
        return c
    return fn


def eye_tex(face, p, s):
    x, y, z = p
    w, h, d = s
    if face != 'front':
        return GOO
    # a jagged teardrop: wide at the outer top, pointed toward the middle
    t = (x + w / 2) / w
    yy = y / h
    if 0.12 < yy < 0.95 and t > 0.1 and yy > 0.2 + (1 - t) * 0.55:
        return (WHITE, GLOW)
    return GOO


def symbiote_model():
    a = Atlas(64, 64)
    bones = [bone('root', [0, 0, 0])]
    puddle = [
        a.cube([-7, 0, -6], [14, 1, 12], goo(1)),
        a.cube([-10, 0, -3], [4, 1, 6], goo(2)),
        a.cube([6, 0, -8], [5, 1, 5], goo(3)),
        a.cube([-4, 0, 6], [8, 1, 4], goo(4)),
        a.cube([7, 0, 2], [3, 1, 3], goo(12)),
        a.cube([-6, 0, -9], [3, 1, 3], goo(13)),
    ]
    # an uneven mass of lumps instead of a stepped pile: a main body leaning forward, a hunched back,
    # bulges on either side and a crest
    mound = [
        a.cube([-5, 1, -4], [10, 5, 8], goo(5)),             # main body
        a.cube([-4, 1, 3], [8, 6, 4], goo(6)),               # hunched back
        a.cube([-3, 6, -3], [6, 3, 6], goo(7)),              # upper mass
        a.cube([-2, 9, -1], [4, 2, 4], goo(8)),              # crest
        a.cube([4, 1, -2], [3, 4, 5], goo(14)),              # right bulge
        a.cube([-7, 1, -1], [3, 3, 4], goo(15)),             # left bulge
        a.cube([-3, 1, -6], [6, 2, 2], goo(16)),             # lip at the front
        a.cube([4, 1, 4], [2, 2, 2], goo(9)),                # bubbles
        a.cube([-8, 1, 3], [2, 1, 2], goo(10)),
        a.cube([1, 9, -2], [1, 1, 1], goo(11)),
    ]
    bones.append(bone('puddle', [0, 0, 0], puddle, parent='root'))
    bones.append(bone('blob', [0, 0, 0], mound, parent='root'))
    eyes = None
    for sx in (-1, 1):
        e = a.cube([0.5 if sx > 0 else -4.5, 2.5, -5], [4, 4, 1], eye_tex, share=eyes)
        eyes = eyes or e['_uv']
        bones.append(bone(f'eye{"L" if sx > 0 else "R"}', [sx * 2.5, 4.5, -5], [e], parent='blob',
                          rotation=[0, 0, sx * -12]))
    # six tendrils of three segments reaching out of the sides and arching over to the ground; one axis
    # per bone: the tendril turns to face outward (y), each segment then leans further out (x)
    seg_uv = [None, None, None]
    curls = ((-30, -34, -42), (-38, -28, -36), (-24, -40, -46))
    for k in range(6):
        ang = k * 60 + 30
        lens = (5, 5, 4)
        thick = (2, 2, 1)
        bones.append(bone(f'tendril{k}', [0, 4, 0], [], parent='blob', rotation=[0, ang, 0]))
        parent = f'tendril{k}'
        yc = 4.0
        for j in range(3):
            t = thick[j]
            # modelled pointing straight up from the side of the mass (at +z before the turn)
            c = a.cube([-t / 2, yc, 4.5 - t / 2], [t, lens[j], t], goo(20 + j), share=seg_uv[j])
            seg_uv[j] = seg_uv[j] or c['_uv']
            name = f'tendril{k}_{"abc"[j]}'
            bones.append(bone(name, [0, yc, 4.5], [c], parent=parent, rotation=[curls[k % 3][j], 0, 0]))
            parent = name
            yc += lens[j]
    return geo('geometry.spidey.symbiote', clean(bones), tw=64, th=64, vb=(2.5, 1.5, (0, 0.4, 0))), a


def render(atlas, seed):
    cv = Canvas(atlas.w * S, atlas.h * S)
    for uv, size, fn in atlas.paints:
        paint_box(cv, uv, size, fn, seed, grain=0.06, edge=0.12)
    return cv


def build():
    for name, fn, seed in (('altered_spider', spider, 31), ('symbiote', symbiote_model, 47)):
        g, atlas = fn()
        with open(os.path.join(RP, 'models', 'entity', f'{name}.geo.json'), 'w') as f:
            json.dump({'format_version': '1.16.0', 'minecraft:geometry': [g]}, f, indent=1)
        render(atlas, seed).save(os.path.join(RP, 'textures', 'spidey', 'entity', f'{name}.png'))
    print('creatures ok')


if __name__ == '__main__':
    build()
