"""HD creature models: the Altered Spider and the Symbiote (before it bonds).

Both are modelled at twice the size with whole-number boxes, then drawn at half scale by their client
entities, so every box gets a clean 2x texture. Seeded: a re-run gives the same pixels.

    Altered Spider   obsidian plates over crimson joints, a rounded abdomen with glowing veins and a crest,
                     spines, 8 four-jointed legs ending in claws, chelicerae with venom-lit fangs, 8 eyes
    Symbiote         living liquid rearing up out of its puddle: a twisting trunk, a snarling face that is
                     half formed, eight whipping tendrils of four segments, droplets that hang in the air

The animations drive: leg<side><n>_{hip,knee,foot}, abdomen, head, fangs (spider); trunk0..2, face, jaw,
tendril<n>_{a..d}, drops (symbiote).

Run:  python3 tools/creatures.py
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from art import Canvas, SCALE, hexc, mix, shade, noise2  # noqa: E402
from geo import geo, bone, cube  # noqa: E402
from henchmen import paint_box, seal, GLOW  # noqa: E402

S = 4  # 4x HD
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
OBS, OBS_DK, OBS_LT = hexc('#161a2b'), hexc('#090b14'), hexc('#38426e')
CRIM, CRIM_DK, CRIM_LT = hexc('#b3151f'), hexc('#5e0a12'), hexc('#ef4a4a')
VEIN, VEIN_LT = hexc('#35e0ff'), hexc('#e2fdff')
VENOM = hexc('#b6ff4a')


def clampf(v, a=0.0, b=1.0):
    return max(a, min(b, v))


def chitin(p, s, seed):
    """Glossy plate: dark, with a soft moving highlight and fine pores."""
    x, y, z = p
    n = noise2(int(x * 4 + 60), int(z * 4 + y * 5 + 60), seed)
    g = max(0.0, math.sin(x * 0.55 + z * 0.35 + y * 0.6 + seed)) ** 6
    return mix(mix(OBS, OBS_DK, 0.35 * n), OBS_LT, 0.65 * g)


def vein(d, w=0.32):
    """Colour for a glowing line at distance d from its centre, or None."""
    if d < w * 0.45:
        return (VEIN_LT, GLOW)
    if d < w:
        return (VEIN, GLOW)
    return None


def carapace(face, p, s, seed=3):
    x, y, z = p
    w, h, d = s
    if face == 'bottom':
        return OBS_DK
    if face == 'top':
        # a crimson chevron and veins running back from the eyes
        v = abs(abs(x) - (0.8 + 0.42 * z))
        hit = vein(v) if z < d - 0.6 else None
        if hit:
            return hit
        if abs(x) < 0.5 + 0.10 * z:
            return mix(CRIM, CRIM_LT, 0.4 * noise2(int(z * 4), 3, 9))
    if face in ('left', 'right') and y < 0.8:
        return CRIM_DK
    return chitin(p, s, seed)


def abdomen_tex(top_y, z_mid):
    """The crest: a long-legged emblem in glowing veins over obsidian, crimson flame stripes on the flanks."""
    def fn(face, p, s):
        x, y, z = p
        w, h, d = s
        if face == 'bottom':
            # an hourglass, like the real thing
            q = abs(z - d / 2)
            if q < 3 and abs(x) < 0.35 + q * 0.55:
                return (CRIM_LT, GLOW)
            return OBS_DK
        if face == 'top':
            q = z - d / 2
            ax = abs(x)
            core = max(ax * 1.7, abs(q) * 0.62)
            if core < 1.0:
                return (VEIN_LT, GLOW)
            for k, (sl, off) in enumerate(((0.95, 1.0), (0.35, 0.4), (-0.35, -0.4), (-0.95, -1.0))):
                hit = vein(abs(q - off - sl * ax) / math.hypot(1, sl)) if ax < 4.4 else None
                if hit:
                    return hit
        if face in ('left', 'right'):
            f = 0.5 + 0.5 * math.sin(z * 1.35 + math.sin(y * 0.9) * 0.9)
            if y < h * (0.25 + 0.5 * f):
                return mix(CRIM_DK, CRIM, clampf(y / max(h, 1) + 0.3))
            hit = vein(abs(y - h * (0.25 + 0.5 * f) - 0.35), 0.28)
            if hit and int(z * 2) % 7 < 4:
                return hit
        if face == 'back' and math.hypot(x, y - h / 2) < 1.2:
            return CRIM
        return chitin(p, s, 5)
    return fn


def head_tex(face, p, s):
    x, y, z = p
    w, h, d = s
    if face == 'front':
        for ex, ey, r in ((1.25, 2.35, 1.02), (2.45, 3.6, 0.55), (0.55, 3.95, 0.42), (2.55, 1.45, 0.42)):
            dd = math.hypot(abs(x) - ex, y - ey)
            if math.hypot(abs(x) - ex + 0.3 * r, y - ey - 0.35 * r) < r * 0.3:
                return (hexc('#ffffff'), GLOW)
            if dd < r * 0.8:
                return (mix(hexc('#ff5a4a'), hexc('#8a0612'), clampf(dd / r)), GLOW)
            if dd < r + 0.12:
                return OBS_DK
        if y < 0.8:
            return CRIM_DK
    return carapace(face, p, s, 7)


def leg_tex(j):
    """Segment j of a leg: plate on top, crimson at the joint, a vein along the femur."""
    def fn(face, p, s):
        x, y, z = p
        w, h, d = s
        t = (x + w / 2) / w
        if t > 0.86 or t < 0.10:
            return mix(CRIM, CRIM_LT, 0.5 * (face == 'top'))
        if face == 'bottom':
            return OBS_DK
        if face == 'top' and j < 2:
            hit = vein(abs(z), 0.3) if int(t * 9) % 3 else None
            if hit:
                return hit
        if j == 3:
            return mix(OBS, CRIM_DK, t)
        return chitin((x, y, z), s, 11 + j)
    return fn


def fang_tex(face, p, s):
    x, y, z = p
    w, h, d = s
    if y < h * 0.3:
        return (VENOM, GLOW)
    return hexc('#efe8d8') if y < h * 0.62 else CRIM


spike_tex = lambda face, p, s: mix(CRIM_LT, OBS, clampf(1.0 - p[1] / max(s[1], 0.1)))


def spider():
    a = Atlas(128, 128)
    bones = [bone('root', [0, 0, 0])]
    body = [
        a.cube([-4, 4, -7], [8, 4, 9], carapace),
        a.cube([-3, 7, -6], [6, 2, 6], carapace, rot=[-6, 0, 0], piv=[0, 8, -3]),
        a.cube([-5, 4, -5], [10, 2, 5], carapace),
        a.cube([-2, 5, 1], [4, 3, 3], lambda f, p, s: CRIM_DK if f != 'top' else CRIM),
    ]
    bones.append(bone('body', [0, 6, 0], body, parent='root'))
    A0 = abdomen_tex(0, 0)
    abd = [
        a.cube([-5, 4, 4], [10, 8, 12], A0),
        a.cube([-6, 5, 6], [12, 6, 8], A0),
        a.cube([-4, 11, 5], [8, 2, 9], A0),
        a.cube([-4, 3, 6], [8, 2, 8], A0),
        a.cube([-3, 5, 15], [6, 6, 3], A0),
        a.cube([-2, 6, 17], [4, 3, 2], lambda f, p, s: CRIM_DK),
        a.cube([-1, 5, 18], [1, 1, 2], fang_tex), a.cube([0, 5, 18], [1, 1, 2], fang_tex),
    ]
    sp = None
    for k, (sx, z) in enumerate(((-3, 6), (3, 6), (-3.4, 9.5), (3.4, 9.5), (-2.6, 13), (2.6, 13))):
        c = a.cube([sx - 0.5, 12, z], [1, 4, 1], spike_tex, rot=[-32, 0, sx * 7], piv=[sx, 12, z], share=sp)
        sp = sp or c['_uv']
        abd.append(c)
    bones.append(bone('abdomen', [0, 7, 3], abd, parent='body', rotation=[-14, 0, 0]))
    head = [a.cube([-3, 4, -11], [6, 5, 5], head_tex),
            a.cube([-4, 7, -10], [8, 2, 4], carapace, rot=[10, 0, 0], piv=[0, 8, -8])]
    bones.append(bone('head', [0, 6, -7], head, parent='body'))
    share = {}
    for sx, nm in ((-1, 'R'), (1, 'L')):
        base = a.cube([sx * 1.4 - 1, 2, -12], [2, 3, 3], lambda f, p, s: chitin(p, s, 13) if p[1] > 0.6 else CRIM, share=share.get('ch'))
        share['ch'] = share.get('ch') or base['_uv']
        fang = a.cube([sx * 1.4 - 0.5, -1, -12.2], [1, 4, 1], fang_tex, rot=[-14, 0, sx * -6], piv=[sx * 1.4, 3, -11.7], share=share.get('f'))
        share['f'] = share.get('f') or fang['_uv']
        bones.append(bone(f'fang{nm}', [sx * 1.4, 5, -10], [base, fang], parent='head', rotation=[12, 0, 0]))
        p1 = a.cube([sx * 3.2 - 0.5, 3.5, -14], [1, 1, 5], leg_tex(2), share=share.get('p1'))
        share['p1'] = share.get('p1') or p1['_uv']
        p2 = a.cube([sx * 3.2 - 0.5, 0.5, -14], [1, 4, 1], fang_tex, share=share.get('p2'))
        share['p2'] = share.get('p2') or p2['_uv']
        bones.append(bone(f'palp{nm}', [sx * 3.2, 4, -9], [p1, p2], parent='head', rotation=[-14, sx * -14, 0]))
    # legs: coxa, femur, tibia and a clawed tarsus, with a spur on the femur; one axis per bone
    lens, thick = (3, 9, 9, 7), (3, 2, 2, 1)
    seg = [None] * 4
    spur = None
    for side, sx in (('R', -1), ('L', 1)):
        for k in range(4):
            z = -6 + k * 2.3
            yaw = (-54 + k * 34) * sx
            x = sx * 3.0
            xs = [x]
            for ln in lens:
                xs.append(xs[-1] + sx * ln)
            cs = []
            for j in range(4):
                lo = min(xs[j], xs[j + 1])
                t = thick[j]
                c = a.cube([lo, 6 - t / 2, z - t / 2], [lens[j], t, t], leg_tex(j), share=seg[j])
                seg[j] = seg[j] or c['_uv']
                if sx < 0:
                    c['mirror'] = True
                cs.append(c)
            fem = [cs[1]]
            sc = a.cube([xs[2] - sx * 2 - 0.5, 7, z - 0.5], [1, 2, 1], spike_tex, rot=[0, 0, sx * -24], piv=[xs[2] - sx * 2, 7, z], share=spur)
            spur = spur or sc['_uv']
            fem.append(sc)
            n = f'leg{side}{k}'
            bones += [bone(n, [x, 6, z], [cs[0]], parent='body', rotation=[0, yaw, 0]),
                      bone(n + '_hip', [xs[1], 6, z], fem, parent=n, rotation=[0, 0, -sx * 52]),
                      bone(n + '_knee', [xs[2], 6, z], [cs[2]], parent=n + '_hip', rotation=[0, 0, sx * 104]),
                      bone(n + '_foot', [xs[3], 6, z], [cs[3]], parent=n + '_knee', rotation=[0, 0, sx * 22])]
    return geo('geometry.spidey.altered_spider', clean(bones), tw=128, th=128, vb=(3, 2, (0, 0.5, 0))), a


# ------------------------------------------------------------------ symbiote
GOO, GOO_DK, GOO_SHEEN = hexc('#08080e'), hexc('#010103'), hexc('#2a3154')
GOO_HI = hexc('#9aa6e0')
WHITE = hexc('#f6f7fd')


def goo(seed):
    """Oil-black liquid: long flowing highlights that run along the shape."""
    def fn(face, p, s):
        x, y, z = p
        if face == 'bottom':
            return GOO_DK
        fl = math.sin(x * 0.9 + math.sin(y * 0.55 + seed) * 1.6 + z * 0.35 + seed * 1.7)
        c = mix(GOO, GOO_SHEEN, 0.18 + 0.4 * max(0.0, fl) ** 2)
        if fl > 0.965:
            return mix(GOO_SHEEN, GOO_HI, 0.85)
        if fl > 0.9:
            return mix(c, GOO_HI, 0.3)
        return c
    return fn


def face_tex(face, p, s):
    """The half-formed face: long torn eyes and a mouth pulling apart into fangs."""
    x, y, z = p
    w, h, d = s
    if face == 'front':
        ax = abs(x)
        ey = y - h * 0.62
        up = 0.52 * ax + 0.4
        if 0.5 < ax < 3.7 and -0.3 + 0.30 * ax < ey + 0.35 < up + 0.7 * math.sin(ax * 2.2) * 0.4 + 0.5:
            return (WHITE, GLOW)
        if y < h * 0.4:
            k = (x + 8) * 0.95
            fr = abs(k - math.floor(k) - 0.5) * 2
            top = h * 0.4 - y
            if top < 1.6 * (1 - fr) + 0.25:
                return (WHITE, GLOW) if top > 0.2 else GOO_DK
            return hexc('#3a0612')
    return goo(3)(face, p, s)


def jaw_tex(face, p, s):
    x, y, z = p
    if face in ('front', 'top'):
        k = (x + 8) * 0.95 + 0.5
        fr = abs(k - math.floor(k) - 0.5) * 2
        if face == 'front' and (s[1] - y) < 1.3 * (1 - fr) + 0.2:
            return (WHITE, GLOW)
        if face == 'top':
            return hexc('#3a0612')
    return goo(8)(face, p, s)


def symbiote_model():
    a = Atlas(128, 128)
    bones = [bone('root', [0, 0, 0])]
    puddle = [
        a.cube([-8, 0, -6], [16, 1, 12], goo(1)), a.cube([-6, 0, -9], [11, 1, 18], goo(2)),
        a.cube([-11, 0, -3], [5, 1, 6], goo(4)), a.cube([7, 0, -5], [6, 1, 4], goo(5)), a.cube([-3, 0, 8], [6, 1, 4], goo(6)),
        a.cube([-10, 0, -9], [3, 1, 3], goo(7)), a.cube([8, 0, 4], [3, 1, 3], goo(9)),
        a.cube([-6, 1, -5], [12, 1, 10], goo(10)),
    ]
    bones.append(bone('puddle', [0, 0, 0], puddle, parent='root'))
    bones.append(bone('blob', [0, 0, 0], [], parent='root'))
    # a trunk of three twisting parts that lean back then hook forward, like a snake about to strike
    bones.append(bone('trunk0', [0, 1, 1], [a.cube([-5, 1, -3], [10, 5, 8], goo(11)), a.cube([-6, 1, -1], [3, 3, 5], goo(12)), a.cube([4, 2, -2], [2, 4, 5], goo(13))],
                      parent='blob', rotation=[8, 0, 0]))
    bones.append(bone('trunk1', [0, 6, 1], [a.cube([-4, 5, -2], [8, 6, 6], goo(14)), a.cube([-4.5, 7, 1], [9, 3, 4], goo(15))], parent='trunk0', rotation=[10, 0, 4]))
    bones.append(bone('trunk2', [0, 11, 1], [a.cube([-3.5, 10, -2], [7, 5, 6], goo(16)), a.cube([-5, 11, 0], [10, 3, 4], goo(17))], parent='trunk1', rotation=[-24, 0, -4]))
    bones.append(bone('face', [0, 14, 0], [a.cube([-4, 13, -5], [8, 7, 7], face_tex), a.cube([-3, 19, -3], [6, 2, 6], goo(18)),
                                           a.cube([-2, 16, 1], [4, 4, 4], goo(19))], parent='trunk2', rotation=[-14, 0, 0]))
    bones.append(bone('jaw', [0, 14, 0], [a.cube([-3.5, 11, -5], [7, 2, 6], jaw_tex)], parent='face', rotation=[18, 0, 0]))
    tng = a.cube([-0.5, 12.6, -9], [1, 1, 5], lambda f, p, s: hexc('#a81838'))
    bones.append(bone('tongue', [0, 13, -4], [tng], parent='jaw', rotation=[-14, 0, 0]))
    # strands of goo still tying the face to the puddle
    for k, (x, z, rz) in enumerate(((-6, 3, 16), (6, 1, -18), (3, -5, -8))):
        bones.append(bone(f'strand{k}', [x, 0, z], [a.cube([x - 0.5, 0, z - 0.5], [1, 11, 1], goo(20 + k))], parent='blob', rotation=[0, 0, -rz]))
    lens, thick = (6, 6, 5, 5), (3, 2, 2, 1)
    seg = [None] * 4
    curls = ((52, -30, -34, 26), (66, -44, -30, 30), (40, -14, -40, 34), (60, -30, 34, 40))
    for k in range(8):
        bones.append(bone(f'tendril{k}', [0, 2, 0], [], parent='blob', rotation=[0, k * 45 + 22, 0]))
        par, yc = f'tendril{k}', 2.0
        for j in range(4):
            t = thick[j]
            c = a.cube([-t / 2, yc, 4 - t / 2], [t, lens[j], t], goo(30 + j), share=seg[j])
            seg[j] = seg[j] or c['_uv']
            nm = f'tendril{k}_{"abcd"[j]}'
            bones.append(bone(nm, [0, yc, 4], [c], parent=par, rotation=[curls[k % 4][j], 0, 0]))
            par, yc = nm, yc + lens[j]
    dr = None
    ds = []
    for k, (x, y, z) in enumerate(((-7, 9, -4), (8, 12, 2), (-5, 17, 5), (6, 6, -7), (2, 22, 3))):
        c = a.cube([x, y, z], [1, 1, 1], goo(40), share=dr, rot=[k * 20, k * 33, 0], piv=[x + .5, y + .5, z + .5])
        dr = dr or c['_uv']
        ds.append(c)
    bones.append(bone('drops', [0, 10, 0], ds, parent='root'))
    return geo('geometry.spidey.symbiote', clean(bones), tw=128, th=128, vb=(3, 2.5, (0, 0.9, 0))), a


def render(atlas, seed):
    cv = Canvas(atlas.w * S, atlas.h * S)
    for uv, size, fn in atlas.paints:
        paint_box(cv, uv, size, fn, seed, grain=0.05, edge=0.10)
    return seal(cv)


def build():
    for name, fn, seed in (('altered_spider', spider, 31), ('symbiote', symbiote_model, 47)):
        g, atlas = fn()
        with open(os.path.join(RP, 'models', 'entity', f'{name}.geo.json'), 'w') as f:
            json.dump({'format_version': '1.16.0', 'minecraft:geometry': [g]}, f, indent=1)
        render(atlas, seed).save(os.path.join(RP, 'textures', 'spidey', 'entity', f'{name}.png'))
    print('creatures ok')


if __name__ == '__main__':
    build()
