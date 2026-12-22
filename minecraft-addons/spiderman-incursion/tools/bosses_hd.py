"""HD (4x) models for the bosses: Wolverine, Deadpool, Venom, and everyone in the Doomsday and Secret Wars
sagas (Doctor Doom, Doombots, a Latverian witch, God Emperor Doom, the Thunder Guard, the gamma baron, the
time pharaoh and the Source). Original fan designs, drawn procedurally in the add-on's own style.

Same layout and helpers as villains.py: a 128x128 UV with the 64x64 skin in the corner, painted at 4x.

Run:  python3 tools/bosses_hd.py [name ...]
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from art import mix, shade, noise2  # noqa: E402
from geo import cube, bone  # noqa: E402
from suits_hd import (seg_dist, poly_sd, rounded, spider_long, emblem_sd, relief, clamp, smooth, across, outer_side, ARMS, LEGS)  # noqa: E402
from villains import C, g, Gear, build_one  # noqa: E402

STEEL, STEEL_LT, STEEL_DK = C('#8e979f'), C('#c9d1d8'), C('#4d555d')
GOLD, GOLD_LT, GOLD_DK = C('#d5a13a'), C('#ffe49a'), C('#8a6420')


def faces_uv(uv, size):
    """Explicit faces over a whole-unit box layout, so cubes with fractional sizes never sample empty texels."""
    (u, v), (w, h, d) = uv, size
    return {'west': {'uv': [u, v + d], 'uv_size': [d, h]}, 'north': {'uv': [u + d, v + d], 'uv_size': [w, h]},
            'east': {'uv': [u + d + w, v + d], 'uv_size': [d, h]}, 'south': {'uv': [u + 2 * d + w, v + d], 'uv_size': [w, h]},
            'up': {'uv': [u + d, v], 'uv_size': [w, d]}, 'down': {'uv': [u + d + w, v], 'uv_size': [w, d]}}


def flip_uv(f):
    """The mirror image of a per-face UV: every face flipped sideways, west and east swapped."""
    fl = {k: {'uv': [q['uv'][0] + q['uv_size'][0], q['uv'][1]], 'uv_size': [-q['uv_size'][0], q['uv_size'][1]]} for k, q in f.items()}
    fl['west'], fl['east'] = fl['east'], fl['west']
    return fl


def rivet(a, y, pts, r=0.22):
    return any(math.hypot(a - px, y - py) < r for px, py in pts)


def mirrored(gr, name, parent, piv, idx=0, src=None):
    """Add the left-side twin of the last gear bone (box UV mirrored)."""
    ref = src or gr.bones[-1]
    out = []
    for c in ref['cubes']:
        m = dict(c)
        m['origin'] = [round(-(c['origin'][0] + c['size'][0]), 4)] + list(c['origin'][1:])
        if isinstance(c['uv'], dict):
            m['uv'] = flip_uv(c['uv'])
        else:
            m['mirror'] = True
        if 'rotation' in c:
            m['rotation'] = [c['rotation'][0], -c['rotation'][1], -c['rotation'][2]]
            m['pivot'] = [-c['pivot'][0]] + list(c['pivot'][1:])
        out.append(m)
    r = ref.get('rotation')
    from geo import limb_parent
    gr.bones.append(bone(name, piv, out, parent=limb_parent(parent, out), rotation=[r[0], -r[1], -r[2]] if r else None))


def blade(col=C('#dfe5ec'), edge=C('#ffffff'), back=C('#8d97a5')):
    def fn(face, p, s):
        x, y, z = p
        if face in ('left', 'right'):
            t = y / max(0.01, s[1])
            if t < 0.28:
                return edge
            if t > 0.8:
                return back
            return mix(col, back, 0.25 * (int(z * 2) % 2))
        return edge if face == 'bottom' else back
    return fn


def cape_bones(gr, tex, w=9.0, top=23.4, lens=(8, 8, 7), z=2.3, flare=1.0):
    """A three-part cape that ripples: cape > cape2 > cape3."""
    parent, y = 'body', top
    for k, ln in enumerate(lens):
        ww = round(w + flare * k)
        gr.add(('cape', 'cape2', 'cape3')[k], parent, [0, y, z], [([-ww / 2, y - ln, z], [ww, ln, 1], tex(k))])
        parent = ('cape', 'cape2', 'cape3')[k]
        y -= ln


def cloth(col, dk, hem=None, folds=1.5, last=False):
    """Heavy cloth: vertical folds, darker toward the edges, an optional hem."""
    def fn(face, p, s):
        x, y, z = p
        if hem and last and y < 0.9 and face != 'top':
            return hem
        a = x if face in ('front', 'back') else z
        f = 0.5 + 0.5 * math.sin(a * folds + math.sin(y * 0.5) * 0.5)
        return mix(dk, col, 0.35 + 0.65 * f)
    return fn


# ------------------------------------------------------------------ Wolverine
def wolverine():
    yel, yel_dk, blue, blue_dk, blk = C('#f4c21c'), C('#c98f0e'), C('#1f45ad'), C('#142c70'), C('#101016')
    skin, stub, red = C('#d79f78'), C('#6d4a38'), C('#b5161f')

    def col(part, face, p):
        x, y, z = p
        a = across(face, p)
        if part == 'head':
            if face == 'front':
                ax = abs(x)
                # the cowl: black wings over the eyes rising to the temples, yellow down the middle
                eye = poly_sd(ax, y, [(0.8, 3.5), (3.0, 3.9), (3.4, 4.9), (1.5, 4.3)])
                if eye < 0:
                    return C('#ffffff')
                if poly_sd(ax, y, [(0.35, 2.75), (4.2, 2.6), (4.2, 8.2), (3.1, 6.6), (1.4, 5.2), (0.5, 4.3)]) < 0:
                    return blk
                if y > 2.75 - 0.35 * (ax < 0.9):
                    return yel
                # bare jaw with sideburns, a scowl and stubble
                if ax > 2.9 or (y < 0.8 and ax > 2.0):
                    return stub
                if abs(y - 1.25 - 0.12 * ax) < 0.17 and ax < 1.5:
                    return C('#7b3c30')
                return mix(skin, stub, 0.35 * noise2(int(x * 8) + 50, int(y * 8), 3) * (y < 1.9))
            if face in ('left', 'right'):
                if y < 2.2 and z < 0.5:
                    return stub
                return blk if y > 2.2 + 0.55 * max(0, z) and y < 7.2 and z < 2.6 else yel
            if face == 'top':
                return yel if abs(x) < 1.6 + z * 0.12 else blk
            return yel if abs(x) < 2.0 else blk
        if part == 'body':
            if y < 1.5:
                return red
            if face in ('left', 'right'):
                return blue if y > 7 + z * 0.4 else (blk if (y * 0.62 + z * 0.12) % 1.0 < 0.36 else yel)
            ax = abs(x)
            # blue over the shoulders, tiger stripes on the ribs
            if y > 9.3 - 0.55 * (4 - ax) * (ax < 3.2) and ax > 1.9 - 0.4 * max(0, y - 10):
                return blue
            if ax > 2.05 + 0.10 * abs(y - 5) and 1.8 < y < 8.2 and ((y + ax * 0.55) * 0.62) % 1.0 < 0.38 * clamp((ax - 1.9) / 1.2):
                return blk
            return yel
        if part in ARMS:
            if y < 4.2 + 0.4 * abs(a):
                return blue
            if y > 9.2 or face == 'top':
                return blue
            return skin if y < 8.9 else blk
        if part in LEGS:
            if y < 5.4 + 0.8 * (1 - abs(a) / 2) * (face == 'front'):
                return blue
            if outer_side(part, face) and (y * 0.6 + a * 0.2) % 1.0 < 0.34 and y > 7:
                return blk
            return yel
        return yel

    gr = Gear()
    fin = lambda face, p, s: blk if face in ('left', 'right') else C('#2a2a36')
    # tall swept-back mask fins, three tapering pieces a side
    gr.add('finR', 'head', [-4, 28, 0], [
        ([-5.0, 27, -2.2], [1, 4, 5], fin, {'rot': [-16, 0, 12], 'piv': [-4.5, 27, 0]}),
        ([-5.0, 30.4, -0.6], [1, 4, 4], fin, {'rot': [-22, 0, 12], 'piv': [-4.5, 27, 0]}),
        ([-5.0, 33.8, 1.4], [1, 3, 2], fin, {'rot': [-26, 0, 12], 'piv': [-4.5, 27, 0]}),
    ])
    mirrored(gr, 'finL', 'head', [4, 28, 0])
    pad = lambda face, p, s: blue_dk if (face != 'top' and p[1] < 0.5) or abs(p[2]) > 2.2 else blue
    gr.add('padR', 'rightArm', [-5, 22, 0], [
        ([-9.0, 21.2, -2.5], [5, 3, 5], pad, {'rot': [0, 0, 8], 'piv': [-5, 22, 0]}),
        ([-10.0, 23.0, -2], [3, 1, 4], pad, {'rot': [0, 0, 24], 'piv': [-8, 23, 0]}),
    ])
    mirrored(gr, 'padL', 'leftArm', [5, 22, 0])
    cuff = lambda face, p, s: blue_dk if p[1] < 0.4 or p[1] > s[1] - 0.4 else blue
    gr.add('cuffR', 'rightArm', [-6, 16, 0], [([-8.5, 15.3, -2.5], [5, 2, 5], cuff)])
    mirrored(gr, 'cuffL', 'leftArm', [6, 16, 0])
    gr.add('bootR', 'rightLeg', [-1.9, 5, 0], [([-4.4, 3.8, -2.5], [5, 2, 5], cuff, {'inflate': -0.05})])
    mirrored(gr, 'bootL', 'leftLeg', [1.9, 5, 0])

    def buckle(face, p, s):
        x, y, z = p
        if face != 'front':
            return GOLD_DK
        return blk if abs(abs(x) - abs(y - 1.5) * 1.05) < 0.3 else GOLD_LT if y > 2.5 else GOLD
    gr.add('buckle', 'body', [0, 13, -2], [([-1.5, 11.6, -2.9], [3, 3, 1], buckle)])
    # three blades per fist: housing, blade and a tapering point
    steel = blade()
    base = lambda face, p, s: STEEL_DK
    cl = []
    for k, dx in enumerate((-1.3, 0, 1.3)):
        rot = {'rot': [4, dx * -3, 0], 'piv': [-6 + dx, 12.6, -2]}
        cl += [([-6.25 + dx, 12.2, -3.2], [0.5, 1, 1.4], base, dict(rot)),
               ([-6.2 + dx, 12.15, -9.4], [0.4, 1, 6.4], steel, dict(rot)),
               ([-6.15 + dx, 12.3, -12.2], [0.3, 0.62, 2.9], steel, dict(rot)),
               ([-6.1 + dx, 12.42, -13.6], [0.2, 0.34, 1.5], steel, dict(rot))]
    frac(gr, 'clawsR', 'rightArm', [-6, 12.6, -2], cl)
    mirrored(gr, 'clawsL', 'leftArm', [6, 12.6, -2])
    return col, gr, 61


def frac(gr, name, parent, piv, cubes, rotation=None):
    """gr.add for cubes with fractional sizes: their UVs are allocated on whole units."""
    fixed = []
    seen = {}
    for origin, size, fn, *rest in cubes:
        ex = dict(rest[0]) if rest else {}
        whole = tuple(max(1, math.ceil(v)) for v in size)
        key = (whole, id(fn))
        if key not in seen:
            uv = gr.alloc(whole)
            gr.paints.append((uv, whole, fn))
            seen[key] = uv
        c = cube(origin, size, faces_uv(seen[key], whole), ex.get('inflate'), None, ex.get('rot'), ex.get('piv'))
        fixed.append(c)
    from geo import limb_parent
    gr.bones.append(bone(name, piv, fixed, parent=limb_parent(parent, fixed), rotation=rotation))


# ------------------------------------------------------------------ Deadpool
def deadpool():
    red, red_dk, blk, blk_lt = C('#b3141e'), C('#7c0c14'), C('#15151a'), C('#2c2c35')
    strap, buck = C('#3a3a44'), C('#b9bdc6')

    def col(part, face, p):
        x, y, z = p
        a = across(face, p)
        ax = abs(a)
        if part == 'head':
            if face == 'front':
                dx, dy = abs(x) - 1.95, y - 4.1
                eye = poly_sd(abs(x), y, rounded([(1.0, 3.7), (2.2, 3.5), (3.0, 4.2), (2.6, 4.9), (1.4, 4.4)], 2))
                if eye < 0:
                    return C('#f7f9fc')
                if (dx / 1.55) ** 2 + (dy / 2.05) ** 2 < 1:
                    return blk
                if abs(x) < 0.09 and y > 0.4:
                    return red_dk
            elif face in ('left', 'right') and abs(z) < 0.1:
                return red_dk
            elif face in ('top', 'back') and abs(x) < 0.09:
                return red_dk
            return red
        if part == 'body':
            # crossed chest straps, black ribs, armoured front panel
            if face in ('front', 'back') and (abs(x * 0.95 + (y - 7.6)) < 0.62 or (face == 'back' and abs(-x * 0.95 + (y - 7.6)) < 0.62)):
                return strap if abs(abs(x * 0.95 + (y - 7.6)) - 0.45) > 0.14 or face == 'back' else blk
            if face in ('left', 'right'):
                return blk if ax < 1.6 else red
            if ax > 2.5 - 0.12 * abs(y - 6):
                return blk
            if face == 'front' and (abs(y - 6.3) < 0.09 or abs(y - 3.8) < 0.09 or abs(x) < 0.09):
                return red_dk
            return red
        if part in ARMS:
            if y < 3.4:
                return blk
            if y < 3.9:
                return strap
            if outer_side(part, face) and y < 9.4:
                return blk
            return red_dk if abs(y - 8.4) < 0.1 else red
        if part in LEGS:
            if y < 4.4:
                return blk if ax < 1.7 or y < 0.8 else blk_lt
            if y < 4.9:
                return strap
            if outer_side(part, face) or (face == 'front' and ax > 1.5):
                return blk
            return red_dk if abs(y - 8.2) < 0.1 else red
        return red

    gr = Gear()
    pouch = lambda face, p, s: buck if face == 'front' and abs(p[0]) < 0.3 and abs(p[1] - s[1] * 0.55) < 0.22 else (blk_lt if p[1] > s[1] - 0.7 else C('#4a4a3c'))
    belt = lambda face, p, s: buck if face == 'front' and 0.7 < math.hypot(p[0], p[1] - 1) < 1.0 else red if face == 'front' and math.hypot(p[0], p[1] - 1) <= 0.7 else C('#3b3427')
    gr.add('pouches', 'body', [0, 13, 0], [
        ([-4.5, 12, -2.5], [9, 2, 5], belt),
        ([-4.2, 11.5, -3.4], [2, 2, 1], pouch), ([2.2, 11.5, -3.4], [2, 2, 1], pouch),
        ([-1.9, 11.5, 2.4], [2, 2, 1], pouch), ([1.0, 11.5, 2.4], [2, 2, 1], pouch),
    ])
    # crossed katanas on the back: sheath, guard and wrapped grip
    sheath = lambda face, p, s: C('#24242c') if int(p[1] * 1.3) % 5 else C('#8a1720')
    grip = lambda face, p, s: C('#15151a') if (int(p[1] * 3 + (p[0] + 2) * 2)) % 3 else C('#a01822')
    guard = lambda face, p, s: GOLD_DK if face != 'top' else GOLD
    kat = []
    for sg in (-1, 1):
        r = {'rot': [0, 0, sg * 38], 'piv': [0, 18.5, 3]}
        kat += [([-0.5, 9, 2.4], [1, 15, 1], sheath, dict(r)), ([-1, 24, 1.9], [2, 1, 2], guard, dict(r)), ([-0.5, 25, 2.4], [1, 5, 1], grip, dict(r))]
    frac(gr, 'katanas', 'body', [0, 20, 2], kat)
    gun = lambda face, p, s: C('#1c1d22') if p[1] < s[1] - 0.6 else C('#5b606b')
    hol = lambda face, p, s: C('#3a3a44') if p[1] > 0.5 else C('#1b1b20')
    gr.add('holsterR', 'rightLeg', [-1.9, 10, 0], [([-4.9, 6.6, -1.4], [1, 4, 3], hol), ([-4.8, 9.6, -1.9], [1, 2, 3], gun, {'inflate': -0.12})])
    mirrored(gr, 'holsterL', 'leftLeg', [1.9, 10, 0])
    knee = lambda face, p, s: C('#3a3a44') if abs(p[0]) < 1 and face == 'front' else blk
    gr.add('kneeR', 'rightLeg', [-1.9, 5, -2], [([-3.4, 4.0, -2.6], [3, 2, 1], knee)])
    mirrored(gr, 'kneeL', 'leftLeg', [1.9, 5, -2])
    spad = lambda face, p, s: blk_lt if p[1] < 0.5 else blk
    gr.add('padR', 'rightArm', [-5, 22, 0], [([-8.6, 21.4, -2.5], [4, 3, 5], spad, {'rot': [0, 0, 6], 'piv': [-5, 22, 0]})])
    mirrored(gr, 'padL', 'leftArm', [5, 22, 0])
    # the drawn katana (shown by the attack states)
    frac(gr, 'handBlade', 'rightArm', [-6, 12.4, -1], [
        ([-6.5, 11.9, -1.6], [1, 1, 5], lambda f, p, s: C('#15151a') if int(p[2] * 3 + 20) % 3 else C('#a01822')),
        ([-7.2, 11.2, -2.4], [2.4, 2.4, 0.6], guard),
        ([-6.2, 11.85, -13.4], [0.4, 1.1, 11], blade()),
        ([-6.17, 12.1, -16.6], [0.34, 0.8, 3.3], blade(), {'rot': [-5, 0, 0], 'piv': [-6, 12.4, -13.4]}),
    ])
    return col, gr, 71


# ------------------------------------------------------------------ Venom
def venom():
    base, sheen, white = C('#0a0a12'), C('#2c3458'), C('#eef1f8')
    gum, tooth, tongue = C('#3b0713'), C('#f1ead8'), C('#c22c4c')
    sp = spider_long(1.0, 0.3)

    def slime(part, face, p):
        x, y, z = p
        a = across(face, p)
        v = max(0.0, math.sin(a * 1.5 + y * 1.05 + relief(part, face, p) * 4)) ** 9
        return mix(mix(base, sheen, clamp(relief(part, face, p) * 0.45)), C('#7f8bc4'), v * 0.55)

    def col(part, face, p):
        x, y, z = p
        ax = abs(x)
        if part == 'head':
            if face == 'front':
                eye = poly_sd(ax, y, [(0.7, 5.0), (1.5, 4.0), (2.9, 4.1), (3.7, 5.4), (4.2, 7.8), (3.0, 7.0), (2.2, 6.9), (1.2, 6.0)])
                if eye < -0.12:
                    return g(mix(white, C('#c3cfe6'), smooth(6.5, 4.2, y)))
                if eye < 0.1:
                    return C('#000003')
                mouth = 3.35 - 0.10 * ax ** 1.5
                if y < mouth:
                    # upper row of long uneven fangs over a dark throat
                    k = (x + 8) * 1.25
                    fr = abs(k - math.floor(k) - 0.5) * 2
                    ln = 1.15 + 0.5 * noise2(math.floor(k) + 9, 3, 5)
                    if (mouth - y) < ln * (1 - fr) + 0.1:
                        return mix(tooth, C('#fffdf4'), clamp(mouth - y))
                    return gum if y > 0.6 else C('#1a0208')
            if face in ('left', 'right') and y < 3.0 - (z + 4) * 0.5 and z < -0.5:
                k = (z + 8) * 1.25
                fr = abs(k - math.floor(k) - 0.5) * 2
                return tooth if (3.0 - (z + 4) * 0.5 - y) < 1.0 * (1 - fr) else gum
            return slime(part, face, p)
        if part == 'body' and face in ('front', 'back') and emblem_sd(x, y - 7.7, sp) < 0:
            return white
        if part == 'body' and face == 'top' and abs(ax - 2.75) < 0.4:
            return white
        if part in ARMS and 1.4 < y < 2.8 and face not in ('left', 'right'):
            return white
        return slime(part, face, p)

    gr = Gear()

    def goo(face, p, s):
        x, y, z = p
        v = max(0.0, math.sin(x * 1.3 + y * 1.1 + z * 0.8)) ** 8
        return mix(mix(base, sheen, 0.25), C('#7f8bc4'), v * 0.5)

    def chest(face, p, s):
        if face == 'front' and emblem_sd(p[0], p[1] - 1.4, sp) < 0:
            return white
        return goo(face, p, s)
    # bulk: a barrel chest, slabs of shoulder and heavy forearms
    gr.add('bulk', 'body', [0, 18, 0], [
        ([-5, 18, -3], [10, 7, 6], chest), ([-4.5, 23.4, -2], [9, 2, 5], goo, {'rot': [-8, 0, 0], 'piv': [0, 23, 0]}),
    ])
    gr.add('armBulkR', 'rightArm', [-6, 20, 0], [([-9.4, 19, -3], [6, 6, 6], goo, {'rot': [0, 0, 6], 'piv': [-6, 22, 0]})])
    mirrored(gr, 'armBulkL', 'leftArm', [6, 20, 0])
    claw = lambda face, p, s: C('#e9ecf4') if p[1] < s[1] * 0.45 else base
    hand = [([-8.6, 11.6, -2.6], [5, 5, 5], goo)]
    for k, (dx, dz) in enumerate(((-2.2, -2.2), (-0.7, -2.7), (0.8, -2.5), (1.7, 0.4))):
        hand.append(([-6.3 + dx, 9.0, dz - 0.3], [0.8, 3.2, 0.8], claw, {'rot': [-14 if dz < 0 else 0, 0, dx * 5], 'piv': [-6 + dx, 12, dz]}))
    frac(gr, 'handR', 'rightArm', [-6, 12, 0], hand)
    mirrored(gr, 'handL', 'leftArm', [6, 12, 0])
    gr.add('legBulkR', 'rightLeg', [-2, 9, 0], [([-4.5, 6.6, -2.6], [5, 5, 5], goo, {'inflate': 0.05})])
    mirrored(gr, 'legBulkL', 'leftLeg', [2, 9, 0])

    def jaw(face, p, s):
        x, y, z = p
        if face == 'top':
            return C('#5a0d1c')
        a = x if face in ('front', 'back') else z
        k = (a + 8) * 1.25
        fr = abs(k - math.floor(k) - 0.5) * 2
        if face != 'bottom' and (s[1] - y) < 1.25 * (1 - fr) + 0.1:
            return tooth
        return goo(face, p, s)
    gr.add('jaw', 'head', [0, 24.4, -1], [([-4.5, 21.8, -4.8], [9, 3, 6], jaw)], rotation=[12, 0, 0])
    tng = lambda face, p, s: mix(tongue, C('#ff7d94'), 0.35 * (abs(p[0]) < 0.2 and face == 'top'))
    gr.add('tongue', 'jaw', [0, 24.2, -4], [([-1, 23.8, -8.5], [2, 1, 5], tng)], rotation=[-6, 0, 0])
    gr.add('tongue2', 'tongue', [0, 24.2, -8.5], [([-0.5, 23.8, -13], [1, 1, 5], tng)], rotation=[34, 0, 0])
    # four back tendrils of four tapering segments
    segs = [(2, 6), (2, 6), (1, 6), (1, 5)]
    uvs = [None] * 4
    for k, (x, y, rz) in enumerate(((-3, 22, 34), (3, 22, -34), (-2.6, 16, 62), (2.6, 16, -62))):
        parent, z0 = 'body', 2.0
        for j, (t, ln) in enumerate(segs):
            name = f'tendril{k}' + ('' if j == 0 else 'bcd'[j - 1])
            ex = {'uv': uvs[j]} if uvs[j] else {}
            r = gr.add(name, parent, [x, y, z0], [([x - t / 2, y - t / 2, z0], [t, t, ln], goo, ex)],
                       rotation=[-30, 0, rz] if j == 0 else [-16, 0, 0])
            uvs[j] = uvs[j] or r[0]
            parent = name
            z0 += ln
    return col, gr, 81


# ------------------------------------------------------------------ Doctor Doom, the God Emperor and the Doombots
def doom_model(robe, robe_dk, plate, plate_lt, plate_dk, trim, trim_lt, eye, seed, god=False, bot=False):
    hole = C('#0a0d0b')

    def mask(x, y):
        """The iron faceplate: brow ridge, slanted eye slits, riveted cheeks, a barred mouth."""
        ax = abs(x)
        sl = poly_sd(ax, y, [(0.75, 4.0), (2.75, 4.25), (3.0, 5.0), (1.0, 4.65)])
        if sl < 0:
            return g(mix(eye, C('#ffffff'), 0.45 * clamp(-sl * 5)))
        if sl < 0.28:
            return hole
        if ax < 1.7 and 0.95 < y < 2.05:
            return hole if int((x + 4) * 2.6) % 2 else plate_dk
        if rivet(ax, y, [(3.45, 6.6), (3.45, 2.9), (3.1, 1.0), (2.2, 0.45), (1.3, 7.2)]):
            return plate_lt
        if ax < 0.11 or abs(y - (3.0 - 0.18 * ax)) < 0.1 and ax > 0.9 or abs(y - 5.6 - 0.12 * ax) < 0.1:
            return plate_dk
        if ax < 0.75 and 2.3 < y < 4.4:
            return plate_lt  # the nose guard
        return mix(plate, plate_lt, 0.25 * smooth(4.5, 7.5, y))

    def scale(a, y):
        """Overlapping bands of armour on the limbs."""
        t = (y * 0.62) % 1.0
        if t < 0.14:
            return plate_dk
        if t > 0.86:
            return plate_lt
        if abs(abs(a) - 1.5) < 0.2 and 0.4 < t < 0.62:
            return plate_lt
        return plate

    def col(part, face, p):
        x, y, z = p
        a = across(face, p)
        ax = abs(a)
        if part == 'head':
            if face == 'front':
                return mask(x, y)
            return plate if bot else robe_dk
        if part == 'body':
            if bot:
                d = math.hypot(x, y - 8.2)
                if face == 'front' and d < 1.5:
                    return g(mix(C('#f0fff4'), eye, clamp(d / 1.3))) if d < 1.1 else trim
                if abs(y - 5.4) < 0.12 or abs(y - 10.6) < 0.12 or (face == 'front' and abs(ax - 2.8) < 0.12):
                    return hole
                if 1.6 < y < 4.8 and face in ('front', 'back'):
                    return plate_dk if int(y * 2.2) % 2 else C('#262b30')  # exposed ribs
                return plate
            if 0.8 < y < 2.3:
                return trim if abs(y - 1.55) < 0.5 else C('#5a3d17')
            if face == 'front' and ax < 0.85:
                return robe_dk
            return mix(robe_dk, robe, 0.45 + 0.55 * (0.5 + 0.5 * math.sin(a * 2.2 + math.sin(y * 0.6))))
        if part in ARMS:
            if god and y < 5.2 and abs((y + ax * 0.4) % 1.7 - 0.85) < 0.1:
                return g(eye)
            return scale(a, y)
        if part in LEGS:
            if god and abs(a) < 0.12 and y < 8:
                return g(eye)
            return scale(a, y)
        return plate

    gr = Gear()
    # gauntlets with flared cuffs, plated boots
    cuffm = lambda face, p, s: trim_lt if p[1] > s[1] - 0.5 else plate_dk if p[1] < 0.4 else plate
    gr.add('gauntR', 'rightArm', [-6, 16, 0], [([-8.5, 14.6, -2.5], [5, 3, 5], cuffm)])
    mirrored(gr, 'gauntL', 'leftArm', [6, 16, 0])
    gr.add('greaveR', 'rightLeg', [-2, 5, 0], [([-4.4, 3.4, -2.5], [5, 3, 5], cuffm, {'inflate': -0.05})])
    mirrored(gr, 'greaveL', 'leftLeg', [2, 5, 0])

    def pauld(face, p, s):
        x, y, z = p
        if y < 0.5 and face != 'top':
            return trim
        if rivet(z, y, [(-1.8, s[1] - 0.8), (1.8, s[1] - 0.8)]) and face in ('left', 'right'):
            return plate_lt
        return plate
    gr.add('padR', 'rightArm', [-5, 22, 0], [([-9, 20.8, -2.5], [5, 4, 5], pauld, {'rot': [0, 0, 5], 'piv': [-5, 22, 0]})]
           + ([([-10.6, 23.2, -2], [3, 2, 4], pauld, {'rot': [0, 0, 26], 'piv': [-8, 23, 0]})] if god else []))
    mirrored(gr, 'padL', 'leftArm', [5, 22, 0])
    if bot:
        # bare skull plating: ear discs, an antenna, piston ribs down the back and a cracked, sparking shoulder
        disc = lambda face, p, s: g(eye) if face in ('left', 'right') and math.hypot(p[2], p[1] - 1.5) < 0.6 else plate_dk
        gr.add('ears', 'head', [0, 28, 0], [([-5, 26.4, -1.5], [1, 3, 3], disc), ([4, 26.4, -1.5], [1, 3, 3], disc), ([4.3, 29, 0], [0.6, 5, 0.6], lambda f, p, s: plate_lt)][:2])
        gr.add('brow', 'head', [0, 30, -4], [([-4, 29.4, -4.7], [8, 1, 1], lambda f, p, s: plate_lt), ([-1, 29.6, -4.9], [2, 3, 1], lambda f, p, s: trim)])
        piston = lambda face, p, s: plate_lt if int(p[1] * 1.6) % 3 == 0 else C('#262b30')
        gr.add('pistons', 'body', [0, 18, 2], [([-3, 13, 2], [2, 9, 1], piston), ([1, 13, 2], [2, 9, 1], piston),
                                               ([-1.5, 17, 1.8], [3, 4, 2], lambda f, p, s: g(eye) if f == 'back' and int(p[1] * 2) % 3 == 1 and abs(p[0]) < 1 else plate_dk)])
        # a torn scrap of the green tunic
        gr.add('skirt', 'body', [0, 12.5, 0], [([-4.5, 11.4, -2.5], [9, 2, 5], lambda f, p, s: trim if abs(p[1] - 1) < 0.3 else robe_dk),
                                               ([-2, 5.4, -2.9], [4, 6, 1], cloth(robe, robe_dk, last=True))])
        return col, gr, seed

    # the hood: a peak over the brow, sides, back and a collar
    hd = cloth(robe, robe_dk)
    rim = lambda face, p, s: trim if god and face == 'front' else robe if face != 'bottom' else robe_dk
    gr.add('hood', 'head', [0, 24, 0], [
        ([-4.5, 31.8, -4.4], [9, 1, 9], hd), ([-4.5, 23.4, 3.9], [9, 9, 1], hd),
        ([-5.1, 23.6, -4.6], [1, 9, 9], hd), ([4.1, 23.6, -4.6], [1, 9, 9], hd),
        ([-4.5, 31.2, -5.6], [9, 2, 1], rim, {'rot': [14, 0, 0], 'piv': [0, 32, -5]}),
        ([-3.0, 32.4, -3.4], [6, 1, 7], hd),
    ])
    gr.add('collar', 'body', [0, 23, 0], [([-5, 22.4, -2.8], [10, 2, 6], hd)])

    def clasp(face, p, s):
        d = math.hypot(p[0], p[1] - 1.5)
        if face != 'front':
            return GOLD_DK
        return trim_lt if 0.95 < d < 1.35 else (g(eye) if god and d < 0.5 else trim)
    gr.add('clasps', 'body', [0, 23, -3], [([-4.3, 20.8, -3.6], [3, 3, 1], clasp), ([1.3, 20.8, -3.6], [3, 3, 1], clasp)])

    def beltf(face, p, s):
        if face == 'front' and abs(p[0]) < 1.2:
            return trim_lt if abs(abs(p[0]) - 0.95) < 0.2 or abs(p[1] - 1) > 0.75 else plate_dk
        return C('#5a3d17') if not god else trim
    gr.add('belt', 'body', [0, 13, 0], [([-4.5, 12.4, -2.5], [9, 2, 5], beltf)])
    # the long tunic: front and back panels and sides
    gr.add('skirt', 'body', [0, 12.5, 0], [
        ([-3, 4, -2.8], [6, 9, 1], cloth(robe, robe_dk, trim if god else None, 2.0, True)),
        ([-4.6, 6, -2.2], [1, 6, 4], cloth(robe, robe_dk, trim if god else None, 2.0, True)),
        ([3.6, 6, -2.2], [1, 6, 4], cloth(robe, robe_dk, trim if god else None, 2.0, True)),
    ])
    cape_bones(gr, lambda k: cloth(robe, robe_dk, trim if god else None, 1.3, k == 2), w=10, flare=1.5, lens=(8, 8, 6))
    if god:
        # a halo of broken worlds: twelve shards on a ring behind the head
        halo = lambda face, p, s: g(mix(eye, C('#ffffff'), 0.5))
        shard = lambda face, p, s: g(mix(eye, C('#ffffff'), p[1] / s[1]))
        cubes = []
        for k in range(12):
            r = {'rot': [0, 0, k * 30], 'piv': [0, 28, 5.6]}
            cubes.append(([-1.6, 36.6, 5.4], [3.2, 0.5, 0.5], halo, dict(r)))
            if k % 2 == 0:
                cubes.append(([-0.5, 37.4, 5.2], [1, 3 if k % 4 else 4, 1], shard, dict(r)))
        frac(gr, 'halo', 'body', [0, 28, 5.6], cubes)
    return col, gr, seed


def doom():
    return doom_model(C('#2f6b3a'), C('#17391f'), STEEL, STEEL_LT, STEEL_DK, GOLD, GOLD_LT, C('#ffd75e'), 121)


def god_doom():
    return doom_model(C('#e9e6da'), C('#a9a797'), C('#d9d5c4'), C('#ffffff'), C('#8b8671'), C('#e0ad3f'), C('#fff0b4'), C('#7dffb2'), 131, god=True)


def doombot():
    return doom_model(C('#2f6b3a'), C('#17391f'), C('#77818a'), C('#b8c2ca'), C('#3a4249'), C('#a57a2e'), C('#e8c063'), C('#46ff8a'), 141, bot=True)


# ------------------------------------------------------------------ a Latverian witch
def witch():
    robe, robe_dk, skin = C('#4a1f5e'), C('#260f33'), C('#b9a4c4')
    rune, bone_c = C('#d06bff'), C('#dcd3c0')

    def col(part, face, p):
        x, y, z = p
        a = across(face, p)
        if part == 'head':
            if face == 'front':
                ax = abs(x)
                if poly_sd(ax, y, [(0.9, 3.7), (2.8, 3.9), (2.9, 4.6), (1.2, 4.5)]) < 0:
                    return g(C('#f3c8ff'))
                if y < 3.2 or ax > 3.4:
                    return robe_dk  # a veil
                if abs(x) < 0.3 and y > 5.2:
                    return g(rune)
                if ax < 3.0 and abs(y - 4.95) < 0.2:
                    return C('#2a1330')
                return skin
            return C('#1c1022')
        if part in ARMS:
            if y < 2.4:
                return skin
            if abs(y - 3.0) < 0.3:
                return GOLD
        w = 0.5 + 0.5 * math.sin(a * 2.4 + math.sin(y * 0.7) * 0.8)
        if part == 'body' and face == 'front' and abs(math.hypot(x, y - 8.0) - 1.3) < 0.18:
            return g(rune)
        if part == 'body' and face == 'front' and abs(x) < 0.14 and 2.5 < y < 6.8:
            return g(rune)
        return mix(robe_dk, robe, 0.35 + 0.6 * w)

    gr = Gear()
    hd = cloth(robe, robe_dk)
    gr.add('hood', 'head', [0, 24, 0], [
        ([-4.5, 31.6, -4.4], [9, 1, 9], hd), ([-4.5, 23.4, 3.8], [9, 9, 1], hd), ([-5, 23.6, -4.5], [1, 9, 9], hd), ([4, 23.6, -4.5], [1, 9, 9], hd),
        ([-2.5, 32.2, -1], [5, 2, 6], hd, {'rot': [-14, 0, 0], 'piv': [0, 32, 0]}),
    ])
    # a crown of bone antlers
    horn = lambda face, p, s: mix(bone_c, C('#8d8069'), p[1] / s[1] * 0.4)
    frac(gr, 'antlerR', 'head', [-3, 32, -1], [
        ([-3.5, 31.6, -1.5], [1, 5, 1], horn, {'rot': [0, 0, -24], 'piv': [-3, 31.6, -1]}),
        ([-5.4, 35.8, -1.4], [0.8, 4.6, 0.8], horn, {'rot': [0, 0, 10], 'piv': [-5, 35.9, -1]}),
        ([-4.45, 33.6, -1.35], [0.7, 3.2, 0.7], horn, {'rot': [0, 0, -72], 'piv': [-4.1, 33.8, -1]}),
        ([-4.75, 38.0, -1.35], [0.6, 2.4, 0.6], horn, {'rot': [0, 0, -42], 'piv': [-4.6, 38.2, -1]}),
    ])
    mirrored(gr, 'antlerL', 'head', [3, 32, -1])
    gr.add('collar', 'body', [0, 23, 0], [([-5, 22, -2.8], [10, 2, 6], hd)])
    # a full skirt that hides the legs, so she glides
    sk = cloth(robe, robe_dk, C('#8d3fb0'), 1.8, True)
    gr.add('skirt', 'body', [0, 13, 0], [([-4.5, 6.4, -3], [9, 7, 6], cloth(robe, robe_dk, None, 1.8)), ([-5.5, 0.4, -4], [11, 6, 8], sk)])
    slv = cloth(robe, robe_dk, C('#8d3fb0'), 2.2, True)
    gr.add('sleeveR', 'rightArm', [-6, 16, 0], [([-8.6, 13.8, -2.6], [5, 4, 5], slv), ([-8.1, 10.6, 0.6], [4, 4, 2], slv)])
    mirrored(gr, 'sleeveL', 'leftArm', [6, 16, 0])
    orb = lambda face, p, s: g(mix(C('#ffffff'), rune, 0.35 + 0.5 * noise2(int(p[0] * 4) + 9, int(p[1] * 4) + 9, 3)))
    frac(gr, 'orbs', 'body', [0, 20, 0], [([math.cos(k * 2.094) * 11 - 1, 18 + k * 2, math.sin(k * 2.094) * 11 - 1], [2, 2, 2], orb,
                                          {'rot': [30, 45, 0], 'piv': [math.cos(k * 2.094) * 11, 19 + k * 2, math.sin(k * 2.094) * 11]}) for k in range(3)])
    cape_bones(gr, lambda k: cloth(robe_dk, C('#150a1c'), C('#8d3fb0'), 1.4, k == 2), w=9, flare=1, z=2.8)
    return col, gr, 151


# ------------------------------------------------------------------ Thunder Guard: Doom's hammer-bearing police
def thunder_guard():
    navy, navy_lt, silver, red, red_dk = C('#1c2742'), C('#2d3c63'), C('#c3ccd6'), C('#b11f2b'), C('#6d1018')
    skin, beard, bolt = C('#d2a07e'), C('#c98a3c'), C('#8fe4ff')

    def col(part, face, p):
        x, y, z = p
        a = across(face, p)
        if part == 'head':
            if face == 'front':
                ax = abs(x)
                if ax < 0.6 and y > 2.6:
                    return silver
                if 3.6 < y < 4.6 and 1.0 < ax < 2.8:
                    return g(bolt)
                if y > 4.9 or ax > 3.3:
                    return silver
                if y < 2.7 - 0.25 * ax:
                    return mix(beard, C('#7d4e1c'), noise2(int(x * 8) + 40, int(y * 3), 8) * 0.7)
                return skin
            return silver if y > 3.4 else beard if z > 0 else skin
        if part == 'body':
            if face == 'front':
                for cx, cy in ((2.1, 9.2), (2.1, 6.2), (1.5, 3.6)):
                    d = math.hypot(abs(x) - cx, y - cy)
                    if d < 1.15:
                        return g(bolt) if d < 0.4 else (STEEL_LT if d < 0.9 else STEEL_DK)
            if 0.8 < y < 2.0:
                return GOLD
            return navy_lt if abs(a) < 0.3 else navy
        if part in ARMS:
            if y < 5.4:
                return STEEL if (y * 0.8) % 1 > 0.16 else STEEL_DK
            return skin if 5.8 < y < 8.8 else navy
        if part in LEGS:
            if y < 6.0:
                return GOLD if abs(y - 5.7) < 0.25 else mix(C('#8a6a2c'), C('#4a3616'), 0.6 * ((y * 0.9) % 1))
            return navy
        return navy

    gr = Gear()

    def helm(face, p, s):
        x, y, z = p
        if face == 'front' and y < 0.7:
            return GOLD
        return silver if abs(x) > 0.4 or face not in ('top', 'front') else GOLD_LT
    gr.add('helm', 'head', [0, 30, 0], [([-4.5, 29.4, -4.5], [9, 3, 9], helm), ([-3, 32.2, -3], [6, 1, 6], helm),
                                        ([-0.5, 27, -5], [1, 3, 1], lambda f, p, s: GOLD)])
    wing = lambda face, p, s: C('#f4f7fb') if int(p[1] * 1.6) % 2 else C('#aeb9c8')
    gr.add('wingR', 'head', [-4.5, 30, 0], [
        ([-5.4, 29.5, -0.6], [1, 5, 3], wing, {'rot': [-24, 0, 16], 'piv': [-5, 30, 0]}),
        ([-5.4, 32.5, 1.4], [1, 5, 2], wing, {'rot': [-34, 0, 16], 'piv': [-5, 30, 0]}),
    ])
    mirrored(gr, 'wingL', 'head', [4.5, 30, 0])
    pad = lambda face, p, s: GOLD if p[1] < 0.5 else STEEL
    gr.add('padR', 'rightArm', [-5, 22, 0], [([-9, 20.8, -2.5], [5, 4, 5], pad, {'rot': [0, 0, 6], 'piv': [-5, 22, 0]})])
    mirrored(gr, 'padL', 'leftArm', [5, 22, 0])
    cape_bones(gr, lambda k: cloth(red, red_dk, None, 1.4), w=9, flare=1)

    def head(face, p, s):
        x, y, z = p
        if face in ('left', 'right') and math.hypot(z, y - s[1] / 2) < 1.4:
            d = math.hypot(z, y - s[1] / 2)
            return g(bolt) if d < 0.9 else STEEL_DK
        if min(y, s[1] - y) < 0.4:
            return STEEL_LT
        return STEEL
    haft = lambda face, p, s: C('#5b3b1c') if int(p[2] * 2 + 40) % 3 else GOLD_DK
    gr.add('weapon', 'rightArm', [-6, 12.4, 0], [
        ([-6.5, 11.9, -9], [1, 1, 13], haft), ([-9.5, 9.9, -13], [7, 5, 4], head), ([-7, 11.4, 4], [2, 2, 1], lambda f, p, s: GOLD),
    ], rotation=[-20, 0, 0])
    return col, gr, 161


# ------------------------------------------------------------------ the Gamma Baron: a green brute in stone armour
def gamma_baron():
    grn, grn_dk, grn_lt, rock, rock_dk = C('#4d9a3a'), C('#2a5f22'), C('#86cf62'), C('#77726a'), C('#474339')
    glow = C('#9dff5c')

    def crack(a, y, s):
        return abs(math.sin(a * 1.7 + math.sin(y * 1.1 + s) * 1.6 + s)) < 0.07

    def col(part, face, p):
        x, y, z = p
        a = across(face, p)
        if part == 'head':
            if face == 'front':
                ax = abs(x)
                if poly_sd(ax, y, [(0.8, 3.7), (2.6, 3.9), (2.8, 4.5), (1.0, 4.3)]) < 0:
                    return g(C('#f4ffd8'))
                if poly_sd(ax, y, [(0.3, 4.3), (3.4, 4.9), (3.4, 5.6), (0.3, 5.1)]) < 0:
                    return grn_dk
                if 1.0 < y < 1.9 and ax < 2.2:
                    return C('#f0ead4') if (int((x + 4) * 2.4) % 2) == 0 and y > 1.2 else C('#1b2a14')
                if y > 6.6:
                    return C('#17240f')
                return grn
            return C('#17240f') if y > 4 or face == 'top' else grn
        if part == 'body':
            if y < 1.8:
                return C('#5b4326')
            return g(glow) if face == 'front' and crack(x, y, 1) and abs(x) < 2.8 and 5 < y < 11 else mix(grn, grn_lt, 0.4 * relief(part, face, p))
        if part in LEGS:
            return grn if y < 3.4 else mix(C('#4b2f63'), C('#2c1a3d'), 0.5 + 0.5 * math.sin(a * 3 + y * 2)) if y > 3.4 + 0.8 * abs(math.sin(a * 2.4)) else grn
        return g(glow) if crack(a, y, 4) and 6 < y < 10 and face == 'front' else mix(grn, grn_lt, 0.4 * relief(part, face, p))

    gr = Gear()
    flesh = lambda face, p, s: mix(grn_dk, grn, 0.5 + 0.5 * noise2(int(p[0] * 3) + 30, int(p[1] * 3 + p[2] * 3) + 30, 4))

    def stone(face, p, s):
        x, y, z = p
        if abs(math.sin(x * 1.3 + y * 0.9 + z * 1.7)) < 0.10:
            return g(glow)
        return mix(rock_dk, rock, noise2(int(x * 2.5) + 20, int((y + z) * 2.5) + 20, 6))
    gr.add('bulk', 'body', [0, 18, 0], [([-5.5, 17.6, -3.2], [11, 7, 7], flesh), ([-5, 21.4, -4.2], [10, 3, 1], stone), ([-4, 24, -1.4], [8, 2, 5], flesh)])
    gr.add('armBulkR', 'rightArm', [-6, 20, 0], [([-10, 18.6, -3.2], [7, 7, 7], flesh), ([-11, 23, -3], [6, 3, 6], stone, {'rot': [0, 0, 12], 'piv': [-8, 23, 0]})])
    mirrored(gr, 'armBulkL', 'leftArm', [6, 20, 0])
    gr.add('fistR', 'rightArm', [-6, 12, 0], [([-9.2, 9.6, -3.2], [6, 7, 7], flesh), ([-9.6, 13.4, -3.6], [7, 3, 8], stone, {'inflate': -0.2})])
    mirrored(gr, 'fistL', 'leftArm', [6, 12, 0])
    gr.add('legBulkR', 'rightLeg', [-2, 8, 0], [([-4.8, 5.2, -2.9], [5, 7, 6], lambda f, p, s: C('#432a58') if int(p[1] * 1.7 + p[0]) % 4 else C('#2c1a3d'))])
    mirrored(gr, 'legBulkL', 'leftLeg', [2, 8, 0])
    return col, gr, 171


# ------------------------------------------------------------------ the Time Pharaoh
def pharaoh():
    lapis, lapis_dk, linen, skin = C('#1f55b8'), C('#122f6d'), C('#ece2c8'), C('#a9794f')
    sand = C('#48f0ff')

    def col(part, face, p):
        x, y, z = p
        a = across(face, p)
        if part == 'head':
            if face == 'front':
                ax = abs(x)
                if 3.8 < y < 4.6 and 1.0 < ax < 2.7:
                    return g(sand)
                if ax > 0.9 and abs(y - 3.55 + 0.1 * ax) < 0.17:
                    return C('#101018')
                if abs(y - 1.6) < 0.18 and ax < 1.2:
                    return GOLD_DK
                return GOLD if y > 5.8 or ax > 3.3 else mix(GOLD, GOLD_LT, 0.35)
            return GOLD
        if part == 'body':
            r = math.hypot(x, (12.6 - y) * 0.85)
            if face in ('front', 'back') and r < 5.4:
                k = int(r * 1.35) % 3
                return (GOLD, lapis, C('#c0392b'))[k]
            if 1.0 < y < 2.4:
                return GOLD
            return linen if y < 1.0 else skin
        if part in ARMS:
            if y < 4.6 or 8.4 < y < 9.4:
                return GOLD if (y * 1.1) % 1 > 0.2 else lapis
            return skin
        if part in LEGS:
            if y < 5.4:
                return GOLD if (y * 0.9) % 1 > 0.18 else lapis_dk
            return mix(linen, C('#b8a987'), 0.5 + 0.5 * math.sin(a * 5))
        return linen

    gr = Gear()
    stripe = lambda face, p, s: lapis if int((p[1] + 40) * 1.4) % 2 else GOLD
    top = lambda face, p, s: lapis if int((p[2] + 40) * 1.4) % 2 else GOLD
    gr.add('nemes', 'head', [0, 28, 0], [
        ([-4.6, 31.4, -4.6], [9, 1, 9], top), ([-5.6, 23, -3.2], [1, 9, 7], stripe, {'rot': [0, 0, -8], 'piv': [-5, 32, 0]}),
        ([4.6, 23, -3.2], [1, 9, 7], stripe, {'rot': [0, 0, 8], 'piv': [5, 32, 0]}), ([-4.5, 22.5, 3.8], [9, 10, 1], stripe),
        ([-0.5, 21, -4.4], [1, 3, 1], lambda f, p, s: lapis if int(p[1] * 3) % 2 else GOLD),
    ])
    gr.add('cobra', 'head', [0, 32, -4.6], [([-1, 31.5, -5.6], [2, 3, 1], lambda f, p, s: g(sand) if f == 'front' and abs(abs(p[0]) - 0.5) < 0.2 and abs(p[1] - 2.3) < 0.2 else GOLD),
                                            ([-3.8, 30.6, -5], [8, 1, 1], lambda f, p, s: GOLD_LT)])
    gr.add('collar', 'body', [0, 22, 0], [([-5, 21.6, -3], [10, 2, 6], lambda f, p, s: GOLD if int((p[0] + 20) * 1.5) % 2 else lapis)])
    gr.add('skirt', 'body', [0, 12, 0], [([-2, 4.6, -2.9], [4, 8, 1], lambda f, p, s: GOLD if abs(abs(p[0]) - 1.6) < 0.3 else lapis),
                                         ([-4.5, 6.6, -2.5], [9, 6, 5], cloth(linen, C('#b8a987'), GOLD, 3.0, True))])
    cape_bones(gr, lambda k: cloth(lapis, lapis_dk, GOLD, 1.5, k == 2), w=9, flare=1)

    def orbf(face, p, s):
        return g(mix(C('#ffffff'), sand, clamp(math.hypot(p[0], p[1] - 1.5) / 2)))
    gr.add('weapon', 'rightArm', [-6, 12, 0], [
        ([-6.5, 2, -0.5], [1, 22, 1], lambda f, p, s: GOLD if int(p[1]) % 4 else lapis),
        ([-7.5, 24, -1.5], [3, 3, 3], orbf, {'rot': [0, 45, 0], 'piv': [-6, 25, 0]}),
        ([-8.5, 23, -0.5], [5, 1, 1], lambda f, p, s: GOLD_LT),
    ])
    return col, gr, 181


# ------------------------------------------------------------------ the Source: a small tired man who holds the world up
def source():
    coat, coat_dk, skin, hair, star = C('#5c6b4f'), C('#3a4632'), C('#d9ae8c'), C('#4a3527'), C('#fff2a8')

    def bolt(a, y):
        return abs(a - 0.8 * math.sin(y * 1.9)) < 0.16

    def col(part, face, p):
        x, y, z = p
        a = across(face, p)
        if part == 'head':
            if face == 'front':
                ax = abs(x)
                if 3.7 < y < 4.5 and 1.1 < ax < 2.4:
                    return g(star)
                if bolt(x - 1.4, y) and y > 1:
                    return g(C('#ffffff'))  # the lightning scars
                if bolt(-x - 2.0, y + 1):
                    return g(C('#ffffff'))
                if y > 6.4 or ax > 3.6 and y > 3:
                    return hair
                if abs(y - 1.7) < 0.14 and ax < 1.1:
                    return C('#8a5a48')
                return skin
            return hair if y > 2.8 or face == 'top' else skin
        if part == 'body':
            if face == 'front' and abs(x) < 1.2:
                return C('#d8d2c2') if abs(x) < 1.0 else coat_dk
            return coat if y > 1 else coat_dk
        if part in ARMS:
            return (g(star) if bolt(a, y * 1.3) else skin) if y < 2.6 else coat_dk if y < 3.2 else coat
        return C('#2a2620') if y < 1.8 else C('#4b4a44')
    gr = Gear()
    ring = lambda face, p, s: g(mix(star, C('#ffffff'), 0.4))
    frac(gr, 'halo', 'root', [0, 14, 0], [([-2.4, 13.7, -13], [4.8, 0.5, 0.5], ring, {'rot': [0, k * 30, 0], 'piv': [0, 14, 0]}) for k in range(12)], rotation=[14, 0, 8])
    return col, gr, 191


BOSSES = {
    'wolverine': (wolverine, (3.5, 3.5, (0, 1.6, 0)), False), 'deadpool': (deadpool, (3.5, 3.5, (0, 1.5, 0)), False),
    'venom': (venom, (5, 4.5, (0, 2, 0)), True), 'doom': (doom, (4, 4, (0, 1.6, 0)), True), 'doombot': (doombot, (3, 3.5, (0, 1.5, 0)), True),
    'god_doom': (god_doom, (5, 5, (0, 2, 0)), True), 'witch': (witch, (4, 4.5, (0, 1.8, 0)), True),
    'thunder_guard': (thunder_guard, (4, 4, (0, 1.7, 0)), True), 'gamma_baron': (gamma_baron, (4.5, 4, (0, 1.6, 0)), True),
    'pharaoh': (pharaoh, (4, 4, (0, 1.6, 0)), True), 'source': (source, (3, 3, (0, 1.2, 0)), True),
}


def build(only=None):
    for name, (fn, vb, emissive) in BOSSES.items():
        if only and name not in only:
            continue
        colfn, gear, seed = fn()
        build_one(name, colfn, gear, seed, emissive, vb)
        print('boss', name)


if __name__ == '__main__':
    build(sys.argv[1:])
