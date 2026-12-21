"""Saga 5 villains and allies: original fan designs drawn in the add-on's own style.

    doc_ock    a scientist in a long coat with four mechanical arms on a spine harness
    sandman    a man made of sand in a striped shirt; his fists grow into sand hammers
    electro    living electricity: glowing veins and a crown of lightning
    lizard     a giant reptile in a torn lab coat, with a snout, claws and a long tail
    goblin     an armoured, hooded goblin on a bat-winged jet glider
    echo_spider  a humanoid body for the two Spider-Men from other universes (uses suit skins)

Textures are 128x128 UV painted at 2x: the usual 64x64 skin in the top-left, gear packed around it.
Glowing pixels get alpha 20 (the client entities use the emissive material: low alpha = lit).

Run:  python3 tools/villains.py   (writes models/entity/<name>.geo.json and textures/spidey/entity/<name>.png)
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
HUMAN = ('head', 'body', 'rarm', 'larm', 'rleg', 'lleg')
GLOW = 'g'
TW, TH = 128, 128


def C(h):
    return hexc(h)


def g(col):
    """A glowing pixel."""
    return (col, GLOW)


class Painter:
    def __init__(self):
        self.cv = Canvas(TW * S, TH * S)
        self.glow = set()

    def put(self, x, y, c, f):
        if len(c) == 2 and c[1] == GLOW:
            self.cv.px[x, y] = c[0]
            self.glow.add((x, y))
        else:
            self.cv.px[x, y] = shade(c, f)

    def skin(self, colfn, seed, grain=0.07):
        for part in HUMAN:
            u, v, w, h, d = PARTS[part]
            for face in FACES:
                fx, fy, fw, fh = face_rect(part, face)
                X, Y, W, H = fx * S, fy * S, fw * S, fh * S
                for j in range(H):
                    for i in range(W):
                        p = texel_to_local(part, face, i, j)
                        c = colfn(part, face, p)
                        if c is None:
                            continue
                        f = 1.0
                        if face == 'top':
                            f += 0.07
                        elif face == 'bottom':
                            f -= 0.2
                        elif face in ('right', 'left'):
                            f -= 0.06
                        elif face == 'back':
                            f -= 0.03
                        if part in ('rarm', 'larm', 'rleg', 'lleg'):
                            f -= 0.1 * (1 - p[1] / h)
                        if part == 'body':
                            f -= 0.06 * (1 - p[1] / h)
                        if i == 0 or j == 0 or i == W - 1 or j == H - 1:
                            f -= 0.1
                        f += (noise2(X + i, Y + j, seed) - 0.5) * grain
                        self.put(X + i, Y + j, c, f)

    def box(self, uv, size, colfn, seed, grain=0.08, edge=0.16):
        w, h, d = size
        part = (uv[0], uv[1], w, h, d)
        for face in FACES:
            fx, fy, fw, fh = face_rect(part, face)
            X, Y, W, H = fx * S, fy * S, fw * S, fh * S
            for j in range(H):
                for i in range(W):
                    p = texel_to_local(part, face, i, j)
                    c = colfn(face, p, size)
                    if c is None:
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
                    self.put(X + i, Y + j, c, f)

    def finish(self, emissive=True):
        px = self.cv.px
        if emissive:
            for y in range(self.cv.h):
                for x in range(self.cv.w):
                    r, gg, b, a = px[x, y]
                    if a:
                        px[x, y] = (r, gg, b, 20 if (x, y) in self.glow else 255)
        return self.cv


class Gear:
    """Gear bones whose box UVs are packed around the 64x64 skin (right of it, then below it)."""

    def __init__(self):
        self.bones = []
        self.paints = []
        self.cx, self.cy, self.row = 64, 0, 0
        self.region = 0

    def alloc(self, size):
        w, h, d = size
        bw, bh = 2 * (w + d), d + h
        left = 64 if self.region == 0 else 0
        if self.cx + bw > TW:
            self.cx, self.cy, self.row = left, self.cy + self.row, 0
        if self.region == 0 and self.cy + bh > 64:
            self.region = 1
            self.cx, self.cy, self.row = 0, 64, 0
        uv = [self.cx, self.cy]
        self.cx += bw
        self.row = max(self.row, bh)
        assert self.cy + bh <= TH, 'gear atlas full'
        return uv

    def add(self, name, parent, pivot, cubes, rotation=None):
        """cubes: (origin, size, colfn[, extra]); extra: inflate, mirror, rot, piv, uv (reuse a uv)."""
        out = []
        for origin, size, fn, *rest in cubes:
            ex = rest[0] if rest else {}
            if 'uv' in ex:
                uv = ex['uv']
            else:
                uv = self.alloc(size)
                self.paints.append((uv, size, fn))
            out.append(cube(origin, size, uv, ex.get('inflate'), ex.get('mirror'), ex.get('rot'), ex.get('piv')))
        self.bones.append(bone(name, pivot, out, parent=parent, rotation=rotation))
        return [c['uv'] for c in out]


def write(name, bones, painter, vb=(3, 3.5, (0, 1.5, 0))):
    os.makedirs(os.path.join(RP, 'models', 'entity'), exist_ok=True)
    os.makedirs(os.path.join(RP, 'textures', 'spidey', 'entity'), exist_ok=True)
    gm = geo(f'geometry.spidey.{name}', bones, TW, TH, vb)
    with open(os.path.join(RP, 'models', 'entity', f'{name}.geo.json'), 'w') as f:
        json.dump({'format_version': '1.16.0', 'minecraft:geometry': [gm]}, f, indent=1)
    painter.save(os.path.join(RP, 'textures', 'spidey', 'entity', f'{name}.png'))


def build_one(name, colfn, gear, seed, emissive=True, vb=(3, 3.5, (0, 1.5, 0)), outer=False):
    pt = Painter()
    pt.skin(colfn, seed)
    for uv, size, fn in gear.paints:
        pt.box(uv, size, fn, seed + 7)
    bones = humanoid_bones(None, outer=outer) + gear.bones
    write(name, bones, pt.finish(emissive), vb)


def steel(base, ring=None, lit=None):
    """Banded mechanical metal (rings every few texels along the length)."""
    def fn(face, p, s):
        x, y, z = p
        along = z if face in ('top', 'bottom', 'left', 'right') else y
        c = base
        if ring and int(abs(along) * 2) % 5 == 0:
            c = ring
        return c
    return fn


# ------------------------------------------------------------------ Doctor Octopus
def doc_ock():
    skin, stub, hair = C('#c99a7c'), C('#9d7560'), C('#2a1e17')
    coat, coat_dk, shirt, pants, shoe = C('#3d3b2b'), C('#2a281d'), C('#4f555c'), C('#23211c'), C('#141414')
    brass, lens = C('#b48c3c'), C('#15181d')

    def col(part, face, p):
        x, y, z = p
        if part == 'head':
            if face == 'front':
                for cx in (-1.8, 1.8):
                    dd = math.hypot(x - cx, y - 4.4)
                    if dd < 1.15:
                        return g(C('#ff6a4a')) if (x - cx < -0.35 and y - 4.4 > 0.3 and dd < 0.5) else lens
                    if dd < 1.55:
                        return brass
                if abs(x) < 0.6 and abs(y - 4.6) < 0.2:
                    return brass
                if y > 6.6:
                    return hair
                if 1.4 < y < 1.8 and abs(x) < 1.4:
                    return C('#6b3f36')
                if y < 2.4 and noise2(int(x * 5) + 9, int(y * 5), 31) > 0.45:
                    return stub
                return skin
            if face == 'top' or face == 'back' or y > 5.0:
                return hair
            if face in ('left', 'right') and abs(z) < 1.2 and abs(y - 4.4) < 0.25:
                return brass  # goggle strap
            return skin
        if part == 'body':
            if face == 'front':
                if abs(x) < 1.0 and y > 4:
                    return shirt
                if abs(abs(x) - 1.3) < 0.3 and y > 6:
                    return coat_dk  # lapel edge
                if abs(x) < 1.6 and y > 9.5:
                    return shirt
            return coat
        if part in ('rarm', 'larm'):
            if y < 1.8:
                return skin
            if y < 2.4:
                return coat_dk
            return coat
        if part in ('rleg', 'lleg'):
            if y < 1.2:
                return shoe
            return pants
        return coat

    gr = Gear()
    metal, metal_dk, metal_lt = C('#7d848c'), C('#4b5157'), C('#b9c0c8')

    def belt(face, p, s):
        x, y, z = p
        if face == 'front' and abs(x) < 1.0 and abs(y - 1.1) < 0.6:
            return g(C('#ff3b2f'))
        if abs(y - 1.1) < 0.25:
            return metal_lt
        return metal_dk

    def spine(face, p, s):
        x, y, z = p
        if face == 'back' and int(y * 2) % 3 == 0:
            return metal_lt
        if face == 'back' and abs(x) < 0.4 and int(y) % 3 == 1:
            return g(C('#ff4a33'))
        return metal_dk

    def tail_coat(face, p, s):
        x, y, z = p
        return coat_dk if face in ('front', 'back') and int(x * 2) % 5 == 0 else coat
    gr.add('harness', 'body', [0, 12, 0], [
        ([-4.5, 11, -2.5], [9, 2, 5], belt),
        ([-2.5, 13, 2], [5, 9, 1], spine),
    ])
    # long coat skirt over the legs
    gr.add('coatTail', 'body', [0, 12, 0], [
        ([-4.5, 3, 1.6], [9, 9, 1], tail_coat),
        ([-4.5, 3, -2.6], [1, 9, 4], tail_coat),
    ])
    gr.bones[-1]['cubes'].append(cube([3.5, 3, -2.6], [1, 9, 4], gr.bones[-1]['cubes'][1]['uv'], None, True))

    def seg(face, p, s):
        x, y, z = p
        along = z if face in ('top', 'bottom', 'left', 'right') else 0
        if face in ('front', 'back'):
            return metal_dk
        k = int((along + 2.5) * 2) % 5
        return metal_lt if k == 0 else (metal if k < 3 else metal_dk)

    def housing(face, p, s):
        x, y, z = p
        if face == 'front' and math.hypot(x, y - 1.5) < 0.7:
            return g(C('#ff2a1e'))
        return metal_dk if face != 'top' else metal

    def prong(face, p, s):
        return metal_lt if face == 'top' else C('#9aa2aa')

    # four arms out of the spine harness: two from the hips, two higher up
    # (bedrock rotation: +x tilts a backward-pointing arm up) lower pair down and out, upper pair up
    roots = [(-2.0, 14.0, 3.0, [-15, -55, 0]), (2.0, 14.0, 3.0, [-15, 55, 0]),
             (-1.6, 19.0, 3.0, [55, -45, 0]), (1.6, 19.0, 3.0, [55, 45, 0])]
    uv_seg = uv_end = uv_house = uv_prong = None
    for k, (px, py, pz, rot) in enumerate(roots):
        parent = 'body'
        z0 = pz
        for sgi in range(4):
            name = f'arm{k}_{sgi}'
            length = 5 if sgi < 3 else 4
            ex = {'uv': uv_seg} if (uv_seg and sgi < 3) else ({'uv': uv_end} if (uv_end and sgi == 3) else {})
            uvs = gr.add(name, parent, [px, py, z0], [([px - 1, py - 1, z0], [2, 2, length], seg, ex)],
                         rotation=rot if sgi == 0 else [14, 0, 0])
            if sgi < 3 and uv_seg is None:
                uv_seg = uvs[0]
            if sgi == 3 and uv_end is None:
                uv_end = uvs[0]
            parent = name
            z0 += length
        hx = {'uv': uv_house} if uv_house else {}
        px_ = {'uv': uv_prong} if uv_prong else {}
        uvs = gr.add(f'claw{k}', parent, [px, py, z0], [
            ([px - 1.5, py - 1.5, z0], [3, 3, 2], housing, hx),
            ([px - 0.5, py + 0.6, z0 + 2], [1, 1, 3], prong, dict(px_, rot=[-28, 0, 0], piv=[px, py + 1.1, z0 + 2])),
            ([px - 1.4, py - 1.4, z0 + 2], [1, 1, 3], prong, dict(px_, rot=[18, -24, 0], piv=[px - 0.9, py - 0.9, z0 + 2])),
            ([px + 0.4, py - 1.4, z0 + 2], [1, 1, 3], prong, dict(px_, rot=[18, 24, 0], piv=[px + 0.9, py - 0.9, z0 + 2])),
        ], rotation=[10, 0, 0])
        if uv_house is None:
            uv_house, uv_prong = uvs[0], uvs[1]
    return col, gr, 811


# ------------------------------------------------------------------ Sandman
def sandman():
    sand, sand_dk, sand_lt = C('#c8a265'), C('#9c7b47'), C('#e2c58e')
    green, black, pants, shoe, hair = C('#3d7a3a'), C('#1b211b'), C('#5a4630'), C('#2a2018'), C('#3a2c20')

    def grainy(x, y, z, base=sand):
        n = noise2(int(x * 6 + z * 3) + 40, int(y * 6), 57)
        if n > 0.82:
            return sand_lt
        if n < 0.16:
            return sand_dk
        return base

    def col(part, face, p):
        x, y, z = p
        if part == 'head':
            if face == 'front':
                if abs(abs(x) - 1.8) < 0.6 and abs(y - 4.3) < 0.35:
                    return C('#2a2018') if abs(abs(x) - 1.8) < 0.3 else C('#efe2c4')
                if abs(abs(x) - 1.8) < 0.8 and abs(y - 5.1) < 0.2:
                    return hair
                if 1.6 < y < 2.0 and abs(x) < 1.3:
                    return C('#7a5a3a')
            if y > 7.0 or (face in ('back', 'top')) or (face in ('left', 'right') and y > 6):
                return hair if noise2(int(x * 8), int(z * 8 + y * 8), 3) > 0.25 else sand_dk
            return grainy(x, y, z)
        if part == 'body':
            if face == 'front' and abs(x) < 1.1 + (y - 9) * 0.4 and y > 9:
                return grainy(x, y, z)
            return green if int(y * 1.25) % 2 == 0 else black
        if part in ('rarm', 'larm'):
            if y > 8:
                return green if int(y * 1.25) % 2 == 0 else black
            return grainy(x, y, z)
        if part in ('rleg', 'lleg'):
            if y < 2.6:
                # the legs crumble into sand at the bottom
                return grainy(x, y, z, sand_dk) if noise2(int(x * 6) + 3, int(y * 6 + z * 4), 77) > y / 3.0 else shoe
            return pants
        return sand

    gr = Gear()

    def fist(face, p, s):
        x, y, z = p
        n = noise2(int((x + y) * 3) + 5, int((z - y) * 3), 91)
        if n > 0.85:
            return sand_lt
        if n < 0.2:
            return sand_dk
        return sand
    gr.add('sandFistR', 'rightArm', [-6, 12, 0], [([-10, 4, -4], [8, 8, 8], fist)])
    uv = gr.bones[-1]['cubes'][0]['uv']
    gr.add('sandFistL', 'leftArm', [6, 12, 0], [([2, 4, -4], [8, 8, 8], fist, {'uv': uv, 'mirror': True})])
    # a swirl of sand around the legs (shown while he is huge or burrowing)
    gr.add('sandSwirl', 'root', [0, 0, 0], [([-6, 0, -6], [12, 5, 12], fist, {'inflate': 0.2})])
    return col, gr, 822


# ------------------------------------------------------------------ Electro
def electro():
    skin, skin_dk = C('#1d2c4e'), C('#121b33')
    vein, vein_hi = C('#6ff0ff'), C('#e8ffff')
    jacket, jacket_dk, jeans, boot = C('#25362a'), C('#172219'), C('#1d2130'), C('#101114')
    yellow = C('#ffe04a')

    def veins(x, y, z, seed):
        # branching lightning lines: thin bands of a few noise fields
        a = math.sin(x * 1.7 + y * 1.1 + noise2(int(x * 3), int(y * 3 + z * 3), seed) * 3.0)
        b = math.sin(y * 2.3 - z * 1.3 + x * 0.6)
        return abs(a) < 0.11 or abs(b) < 0.06

    def col(part, face, p):
        x, y, z = p
        if part == 'head':
            if face == 'front' and abs(abs(x) - 1.8) < 0.7 and abs(y - 4.3) < 0.35:
                return g(vein_hi)
            if face == 'front' and 1.6 < y < 1.9 and abs(x) < 1.2:
                return g(vein)
            if veins(x, y, z, 5):
                return g(vein)
            return skin
        if part == 'body':
            if face == 'front' and abs(x) < 1.4 and y > 1.5:
                if veins(x, y, z, 6):
                    return g(vein)
                return skin_dk
            if face == 'front' and abs(abs(x) - 1.6) < 0.25:
                return g(yellow) if int(y * 2) % 3 == 0 else jacket_dk
            if y > 11.0:
                return jacket_dk
            return jacket
        if part in ('rarm', 'larm'):
            if y < 2.2:
                return g(vein) if veins(x, y, z, 7) else skin
            if y < 2.8:
                return jacket_dk
            return jacket
        if part in ('rleg', 'lleg'):
            if y < 1.6:
                return boot
            return jeans
        return jacket

    gr = Gear()

    def spike(face, p, s):
        x, y, z = p
        return g(vein_hi) if abs(x) < 0.25 and face in ('front', 'back') else g(yellow)
    # a crown of lightning around the face: spikes fanning out from the forehead
    spikes = []
    for k, ang in enumerate((-80, -55, -30, 0, 30, 55, 80)):
        L = 6 if ang == 0 else (5 if abs(ang) < 60 else 4)
        ex = {'rot': [0, 0, ang], 'piv': [0, 28, -4.6]}
        if k:
            ex['uv'] = spikes[0]
        uvs = gr.add(f'bolt{k}', 'head', [0, 28, -4.6], [([-0.5, 31, -5.1], [1, L, 1], spike, ex)])
        if not k:
            spikes = uvs

    def coil(face, p, s):
        x, y, z = p
        if abs((y % 1.5) - 0.75) < 0.25:
            return g(vein)
        return C('#2c3036')
    gr.add('coilR', 'rightArm', [-6, 14, 0], [([-8.5, 13, -2.5], [5, 4, 5], coil)])
    uvc = gr.bones[-1]['cubes'][0]['uv']
    gr.add('coilL', 'leftArm', [6, 14, 0], [([3.5, 13, -2.5], [5, 4, 5], coil, {'uv': uvc, 'mirror': True})])
    return col, gr, 833


# ------------------------------------------------------------------ Lizard
def lizard():
    scale, scale_dk, belly = C('#3f7d3a'), C('#2c5a29'), C('#c9c48a')
    coat, coat_dk, pants = C('#e4e4da'), C('#b8b8ac'), C('#3a3428')

    def scales(x, y, z, base=scale):
        # overlapping scale rows: a dark arc at the bottom of each scale
        u = x * 1.6 + z * 1.6 + (int(y * 1.6) % 2) * 0.5
        v = y * 1.6
        fu = u - math.floor(u)
        fv = v - math.floor(v)
        if fv < 0.18 + 0.25 * abs(fu - 0.5):
            return shade(base, 0.78)
        return base

    def ragged(x, z, y0, amp=0.9):
        return y0 + amp * math.sin(x * 2.7 + z * 1.9) + 0.4 * math.sin(x * 6.1)

    def col(part, face, p):
        x, y, z = p
        if part == 'head':
            if face == 'front' and abs(abs(x) - 2.0) < 0.75 and abs(y - 4.8) < 0.45:
                return g(C('#f0d23a')) if abs(abs(x) - 2.0) > 0.12 else C('#0d0d0d')
            return scales(x, y, z)
        if part == 'body':
            if face == 'front' and abs(x) < 2.2:
                return belly if int(y * 1.4) % 3 else shade(belly, 0.85)
            if y > ragged(x, z, 6.0) and face in ('back', 'left', 'right'):
                return coat if noise2(int(x * 4), int(y * 4 + z * 4), 13) > 0.12 else coat_dk
            return scales(x, y, z)
        if part in ('rarm', 'larm'):
            if y > ragged(x, z, 8.0, 0.8):
                return coat if noise2(int(x * 4) + 2, int(y * 4 + z * 4), 15) > 0.12 else coat_dk
            if y < 1.0:
                return C('#e9e4c8')  # claws
            return scales(x, y, z)
        if part in ('rleg', 'lleg'):
            if y > ragged(x, z, 6.5, 0.7):
                return pants
            if y < 0.8:
                return C('#e9e4c8')
            return scales(x, y, z)
        return scale

    gr = Gear()

    def snout(face, p, s):
        x, y, z = p
        if face == 'front' and abs(abs(x) - 1.3) < 0.35 and y > s[1] - 1.0:
            return C('#101010')  # nostrils
        if face == 'bottom' or (face in ('left', 'right', 'front') and y < 0.4):
            return C('#f2efe0')  # teeth line
        return scales(x, y, z)

    def jaw(face, p, s):
        x, y, z = p
        if face == 'top' or (face in ('left', 'right', 'front') and y > s[1] - 0.4):
            return C('#f2efe0') if int((x + z) * 2) % 2 == 0 else C('#7a2a2a')
        return scales(x, y, z, belly)
    gr.add('snout', 'head', [0, 26, -4], [([-3, 25, -9], [6, 3, 5], snout)])
    gr.add('jaw', 'head', [0, 25, -4], [([-2.5, 23.5, -8.5], [5, 1, 5], jaw)])

    def ridge(face, p, s):
        return scale_dk
    gr.add('spines', 'body', [0, 20, 2], [
        ([-0.5, 21, 2], [1, 2, 1], ridge), ([-0.5, 18, 2], [1, 2, 1], ridge, {'uv': None}),
    ])
    # fix the reuse above (second spine shares the first one's uv)
    gr.bones[-1]['cubes'][1]['uv'] = gr.bones[-1]['cubes'][0]['uv']
    gr.paints = [pp for pp in gr.paints if pp[0] is not None]

    def tail(face, p, s):
        x, y, z = p
        if face == 'bottom':
            return belly
        return scales(x, y, z)
    sizes = [(4, 4, 7), (3, 3, 6), (2, 2, 6), (1, 1, 5)]
    parent, z0 = 'body', 2
    for k, (w, h, d) in enumerate(sizes):
        name = f'tail{k}'
        y0 = 12.5 - h / 2
        gr.add(name, parent, [0, 12.5, z0], [([-w / 2, y0, z0], [w, h, d], tail)],
               rotation=[38, 0, 0] if k == 0 else [-12, 0, 0])
        parent = name
        z0 += d
    return col, gr, 844


# ------------------------------------------------------------------ Green Goblin
def goblin():
    mask, mask_dk = C('#4e7a2a'), C('#2f4f1a')
    armor, armor_dk, armor_lt = C('#3d6a22'), C('#223f17'), C('#6e9a3c')
    purple, purple_dk = C('#4a2660'), C('#2e163d')
    eye = C('#ffe03a')

    def plates(x, y, z, face):
        # armour plates: dark seams every few texels
        if face in ('front', 'back'):
            if abs(x) < 0.15 or abs(y % 3.0) < 0.15:
                return armor_dk
        else:
            if abs(y % 3.0) < 0.15:
                return armor_dk
        return armor

    def col(part, face, p):
        x, y, z = p
        if part == 'head':
            if face == 'front':
                # angled glowing eyes
                for sx in (-1, 1):
                    ex, ey = 1.9 * sx, 4.6 + (abs(x) - 1.9) * -0.35 * 0
                    if abs(x - ex) < 1.0 and abs(y - (4.6 - (x - ex) * 0.35 * sx)) < 0.35:
                        return g(eye)
                if 1.4 < y < 2.2 and abs(x) < 2.6:
                    if abs(y - 1.8) < 0.14 or (int(x * 2.5) % 2 == 0 and abs(y - 1.8) < 0.4):
                        return C('#121a0c')  # the grin
                if abs(x) < 0.5 and 2.6 < y < 4.0:
                    return mask_dk  # nose ridge
                if abs(abs(x) - 1.9) < 1.3 and abs(y - 5.4) < 0.18:
                    return mask_dk  # brow
            return mask
        if part == 'body':
            if face == 'front' and abs(x) < 2.8 and y > 3.5:
                return plates(x, y, z, face)
            if 1.2 < y < 2.6:
                return purple_dk  # belt sash
            return purple
        if part in ('rarm', 'larm'):
            if y < 5.5:
                return plates(x, y, z, face) if y > 0.6 else armor_dk
            return purple
        if part in ('rleg', 'lleg'):
            if y < 1.6:
                return purple_dk
            return plates(x, y, z, face)
        return armor

    gr = Gear()

    def hood(face, p, s):
        x, y, z = p
        if face in ('front', 'back') and int(x * 1.5) % 4 == 0:
            return purple_dk
        if face in ('left', 'right') and int(z * 1.5) % 4 == 0:
            return purple_dk
        return purple
    gr.add('hood', 'head', [0, 24, 0], [
        ([-4.5, 32, -4.5], [9, 1, 9], hood),
        ([-4.5, 23.5, 4], [9, 9, 1], hood),
        ([-5, 24, -4.5], [1, 8, 9], hood),
    ])
    gr.bones[-1]['cubes'].append(cube([4, 24, -4.5], [1, 8, 9], gr.bones[-1]['cubes'][2]['uv'], None, True))

    def pauldron(face, p, s):
        x, y, z = p
        if face == 'top' and int(z * 2) % 3 == 0:
            return armor_lt
        return armor
    gr.add('padR', 'rightArm', [-5, 22, 0], [([-9, 21, -2.5], [5, 3, 5], pauldron)])
    uvp = gr.bones[-1]['cubes'][0]['uv']
    gr.add('padL', 'leftArm', [5, 22, 0], [([4, 21, -2.5], [5, 3, 5], pauldron, {'uv': uvp, 'mirror': True})])

    def gauntlet(face, p, s):
        x, y, z = p
        if face == 'front' and abs(x) < 0.7 and abs(y - 1.5) < 0.6:
            return g(eye)
        return armor_dk if int(y * 2) % 3 == 0 else armor
    gr.add('gauntR', 'rightArm', [-6, 14, 0], [([-8.5, 12.5, -2.5], [5, 4, 5], gauntlet)])
    uvg = gr.bones[-1]['cubes'][0]['uv']
    gr.add('gauntL', 'leftArm', [6, 14, 0], [([3.5, 12.5, -2.5], [5, 4, 5], gauntlet, {'uv': uvg, 'mirror': True})])

    # the glider: under his feet while he flies (hidden once he fights on foot)
    metal, metal_dk = C('#2b3a22'), C('#151d11')

    def core(face, p, s):
        x, y, z = p
        if face == 'front' and abs(abs(x) - 1.0) < 0.4 and y > s[1] - 1.0:
            return g(eye)  # glider "eyes"
        return metal if face == 'top' else metal_dk

    def wing(face, p, s):
        x, y, z = p
        if face == 'top' and int((x + 10) * 1.2) % 3 == 0:
            return armor_dk
        if face == 'top':
            return metal
        return metal_dk

    def jet(face, p, s):
        x, y, z = p
        if face == 'back':
            return g(C('#ffb02a')) if math.hypot(x, y - s[1] / 2) < 0.7 else g(eye)
        return C('#3a3d40')
    gr.add('glider', 'root', [0, 0, 0], [
        ([-2, -3, -5], [4, 2, 9], core),
        ([2, -2.5, -2], [8, 1, 6], wing, {'rot': [0, 0, 10], 'piv': [2, -2, 0]}),
        ([-3, -3.5, 4], [2, 2, 3], jet),
    ])
    gb = gr.bones[-1]['cubes']
    gb.append(cube([-10, -2.5, -2], [8, 1, 6], gb[1]['uv'], None, True, [0, 0, -10], [-2, -2, 0]))
    gb.append(cube([1, -3.5, 4], [2, 2, 3], gb[2]['uv'], None, True))
    return col, gr, 855


# ------------------------------------------------------------------ allies
def echo_spider():
    """Plain player body for the allied Spider-Men: they wear the suit skins (64x64 UV)."""
    gm = geo('geometry.spidey.echo_spider', humanoid_bones(None, outer=False), 64, 64, (2.5, 3, (0, 1.5, 0)))
    with open(os.path.join(RP, 'models', 'entity', 'echo_spider.geo.json'), 'w') as f:
        json.dump({'format_version': '1.16.0', 'minecraft:geometry': [gm]}, f, indent=1)


VILLAINS = {
    'doc_ock': (doc_ock, (4.5, 4.5, (0, 2, 0))),
    'sandman': (sandman, (4, 4, (0, 2, 0))),
    'electro': (electro, (3, 3.5, (0, 1.6, 0))),
    'lizard': (lizard, (4, 4, (0, 1.6, 0))),
    'goblin': (goblin, (4, 4, (0, 1.4, 0))),
}


def build(only=None):
    for name, (fn, vb) in VILLAINS.items():
        if only and name not in only:
            continue
        colfn, gear, seed = fn()
        build_one(name, colfn, gear, seed, True, vb)
        print('villain', name)
    if not only or 'echo_spider' in only:
        echo_spider()
        print('echo_spider')


if __name__ == '__main__':
    build(sys.argv[1:])
