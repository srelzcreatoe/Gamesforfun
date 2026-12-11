"""PYRATHRAX, THE CALDERA HYDRA - the boss of the Ember Abyss. An original ground-bound magma hydra:
a low, six-legged armoured beast carrying a whole volcano on its back. Its domed carapace is built from
stepped blackstone plates with a gilded rim, split by magma cracks, crowned by a ring of basalt columns
around a glowing crater (the CROWN, its weak spot) with two smoking chimneys behind. Three long necks rise
out of the front of the shell - a heavy centre neck and two lighter flanking necks - each ending in its
own head: the centre head with great swept-back horns, the left head with a rhino nose horn and forward
brow horns, the right head with a fan of frill spikes. Six sprawling, pillar-like legs with clawed,
elephantine feet; a short spiked tail.

Bedrock model space: front = -Z, up = +Y, entity's left = +X. Units = pixels.
Chains (necks, tail) are authored straight and bent into their rest pose by bone rest rotations, so
animations stay clean joint rotations. Every leg joint turns about the x axis only (the sprawl is in the
geometry, not in the bones), so the feet can be counter-rotated exactly to stay flat.
Rotation conventions (as geo.py evaluates them): +x pitches the front of a bone DOWN (a forward-pointing
neck dips, a hanging limb swings back, a backward-pointing bone's end goes UP); +y turns the front toward
the entity's right; +z drops the entity's left side.

The centre head carries an empty 'beam0' bone at its mouth: gen_pyrathrax adds the molten-breath beam
geometry to it in the glow overlay only (segment leaves switched on by the vorthanax:beam property)."""
import math, random
import numpy as np
from geo import Model, rot_matrix, to3

SIDES = (('l', 1), ('r', -1))
LEG_Z = (-29, 0, 29)            # front, middle, hind hips (z): far enough apart that the feet never meet mid-stride
HIP_X, HIP_Y = 25, 31
THIGH_L, SPRAWL = 19, 42         # px from hip to knee, degrees the thigh leans out
FOOT_Y = 3                       # ankle joint height
# h, base pivot, segments, segment length, (w, h) at the base, (w, h) at the head, rest pitches, base yaw, upper yaw
NECKS = [
    (0, (0, 44, -36), 5, 15, (15, 14), (11, 10), (-66, -2, 12, 20, 22), 0, 0),
    (1, (15, 38, -33), 5, 13, (13, 12), (9, 9), (-58, -2, 10, 18, 20), -28, 9),
    (2, (-15, 38, -33), 5, 13, (13, 12), (9, 9), (-58, -2, 10, 18, 20), 28, -9),
]
HEAD_PITCH = (14, 12, 12)        # head rest pitch per neck
TAIL = [(14, 14, 12, -16), (12, 10, 9, -8), (10, 7, 6, 6)]    # length, width, height, rest pitch


def leg_points(s, i):
    """(hip, knee) pivots of a leg"""
    sx = 1 if s == 'l' else -1
    z = LEG_Z[i]
    a = math.radians(SPRAWL)
    hip = (sx * HIP_X, HIP_Y, z)
    knee = (round(sx * (HIP_X + THIGH_L * math.sin(a)), 2), round(HIP_Y - THIGH_L * math.cos(a), 2), z)
    return hip, knee


def spike(b, base, w, h, lean=0.0, side=0.0, d=None, mat='horn', back=False):
    """a two-tier basalt spike standing on `base`; back=True authors it pointing +z (then lean lifts it)"""
    x, y, z = base
    d = d or w
    h1 = max(2, round(h * 0.6))
    h2 = max(1, h - h1)
    w2, d2 = max(1, w - 1 if w > 2 else w), max(1, d - 1 if d > 2 else d)
    if back:
        b.box((x - w / 2, y - w / 2, z - 0.5), (w, w, h1 + 0.5), mat, rot=(lean, side, 0), pivot=(x, y, z))
        b.box((x - w2 / 2, y - w2 / 2, z + h1), (w2, w2, h2), mat, rot=(lean, side, 0), pivot=(x, y, z))
    else:
        b.box((x - w / 2, y - 0.5, z - d / 2), (w, h1 + 0.5, d), mat, rot=(lean, 0, side), pivot=(x, y, z))
        b.box((x - w2 / 2, y + h1, z - d2 / 2), (w2, h2, d2), mat, rot=(lean, 0, side), pivot=(x, y, z))


def column(b, x, y, z, w, h, mat='basalt', tilt=(0, 0), top='basalt'):
    """a basalt column: a shaft with a slightly narrower cap"""
    b.box((x - w / 2, y, z - w / 2), (w, h, w), mat, rot=(tilt[0], 0, tilt[1]), pivot=(x, y, z), uvkey=f'col{w}_{h}')
    b.box((x - w / 2 + 0.5, y + h, z - w / 2 + 0.5), (w - 1, 1, w - 1), top, rot=(tilt[0], 0, tilt[1]), pivot=(x, y, z),
          uvkey=f'colcap{w}_{top}')


# ===================================================================== heads
HEADS = {
    # cranium (w, h, d), snout (w, h, d), jaw (w, h, d)
    0: dict(cr=(18, 13, 18), sn=(14, 9, 17), jw=(13, 5, 28)),
    1: dict(cr=(14, 11, 15), sn=(11, 7, 14), jw=(10, 4, 23)),
    2: dict(cr=(14, 11, 15), sn=(11, 7, 14), jw=(10, 4, 23)),
}


def head(M, h, neck_tip, parent):
    """one head on the tip of its neck (authored pointing -z from the tip)"""
    px, py, pz = neck_tip
    D = HEADS[h]
    cw, ch, cd = D['cr']
    sw, sh, sd = D['sn']
    jw_, jh, jd = D['jw']
    hd = M.bone(f'head{h}', parent, (px, py, pz), (HEAD_PITCH[h], 0, 0))
    top = py - ch // 2 + ch                      # top of the cranium
    bot = py - ch // 2                           # bottom of the cranium / roof of the mouth
    hd.box((px - cw / 2, bot, pz - cd + 1), (cw, ch, cd), 'skull', uvkey=f'cr{h}')
    hd.box((px - sw / 2, bot + 1, pz - cd + 1 - sd), (sw, sh, sd), 'snout', uvkey=f'sn{h}')
    hd.box((px - sw / 2 + 1, bot + 1 + sh, pz - cd + 2 - sd), (sw - 2, 2, sd - 3), 'plate', uvkey=f'nose{h}')
    hd.box((px - cw / 2 - 1, top - 1, pz - cd + 1), (cw + 2, 3, 9 if h == 0 else 7), 'plate', uvkey=f'brow{h}')
    hd.box((px - sw / 2 + 1, bot, pz - cd + 2 - sd), (sw - 2, 1, sd + cd - 6), 'mouth', uvkey=f'palate{h}')
    hd.box((px - 4 + (h > 0), bot - 4, pz - 6), (8 - 2 * (h > 0), 4, 8), 'throat', uvkey=f'throat{h}')   # the magma throat
    for sx in (1, -1):
        ex = px + sx * cw / 2 - (0 if sx > 0 else 1)
        hd.box((ex, bot + ch // 2, pz - cd + 4), (1, 2, 3), 'eye', uvkey='eye')
        hd.box((px + sx * (sw / 2 - 2.5) - 1, bot + sh - 2, pz - cd - sd + 0.5), (2, 2, 1), 'nostril', uvkey='nostril')
        for k in range(4 if h == 0 else 3):                                     # upper teeth
            hd.box((px + sx * (sw / 2 - 1.5) - 1, bot - 2, pz - cd - sd + 3 + k * 4), (2, 2, 2), 'teeth', uvkey='tooth')
    if h == 0:
        # great swept-back horns, lifted and splayed, and a crest of three spikes
        for sx in (1, -1):
            bx, by, bz = px + sx * 6, top + 1, pz - 9
            for (ow, ln, dz) in ((4, 12, 0), (3, 9, 11), (2, 6, 19)):
                hd.box((bx - ow / 2, by - ow / 2 + (4 - ow) / 2, bz + dz), (ow, ow, ln), 'horn', rot=(26, 16 * sx, 0),
                       pivot=(bx, by, bz), uvkey=f'horn{ow}_{ln}')
        for k, (zz, hh) in enumerate(((-4, 5), (0, 4), (4, 3))):
            spike(hd, (px, top, pz + zz - 6), 2, hh, -20)
    elif h == 1:
        # rhino: a thick nose horn and two forward brow horns
        nz = pz - cd + 1 - sd + 4
        spike(hd, (px, bot + 1 + sh + 2, nz), 4, 8, -28)
        for sx in (1, -1):
            hd.box((px + sx * 4 - 1.5, top + 1, pz - cd + 2), (3, 3, 8), 'horn', rot=(-24, 0, 0),
                   pivot=(px + sx * 4, top + 2, pz - cd + 6), uvkey='brow_horn')
            hd.box((px + sx * 4 - 1, top + 1.5, pz - cd - 3), (2, 2, 5), 'horn', rot=(-24, 0, 0),
                   pivot=(px + sx * 4, top + 2, pz - cd + 6), uvkey='brow_horn_tip')
    else:
        # frill: a fan of five spikes radiating back from the skull
        for k, ang in enumerate((-60, -30, 0, 30, 60)):
            a = math.radians(ang)
            bx, by = px + math.sin(a) * 5, top - 1 + math.cos(a) * 2
            hd.box((bx - 1, by - 1, pz - 1), (2, 2, 9 - abs(k - 2)), 'horn', rot=(34, 0, -ang),
                   pivot=(bx, by, pz), uvkey=f'frill{abs(k - 2)}')
        for sx in (1, -1):
            hd.box((px + sx * (cw / 2) - (1 if sx > 0 else 1), bot + 2, pz - cd + 6), (2, 5, 2), 'horn', rot=(40, 0, 0),
                   pivot=(px + sx * cw / 2, bot + 4, pz - cd + 7), uvkey='cheek_spike')
    mouth = [px, bot - 1, pz - cd - sd]
    hd.locators[f'mouth{h}'] = mouth
    hd.locators[f'aim{h}'] = [px, bot - 1, pz - cd - sd - 60]
    hd.locators[f'eye{h}'] = [px, bot + ch // 2 + 1, pz - cd + 5]
    hd.locators[f'horn{h}'] = [px, top + 3, pz - 6]
    jw = M.bone(f'jaw{h}', f'head{h}', (px, bot, pz - 4), (0, 0, 0))
    jw.box((px - jw_ / 2, bot - jh, pz - 3 - jd), (jw_, jh, jd), 'jaw', uvkey=f'jaw{h}')
    jw.box((px - jw_ / 2 + 1, bot, pz - 1 - jd), (jw_ - 2, 1, jd - 3), 'mouth', uvkey=f'tongue{h}')
    for sx in (1, -1):
        for k in range(4 if h == 0 else 3):
            jw.box((px + sx * (jw_ / 2 - 1.5) - 1, bot + 1, pz - 1 - jd + 1 + k * 4), (2, 2, 2), 'teeth', uvkey='tooth')
    jw.box((px - 1, bot - jh - 2, pz - 3 - jd + 2), (2, 2, 3), 'horn', uvkey='chin')
    if h == 0:
        bm = M.bone('beam0', 'head0', tuple(mouth), (0, 0, 0))      # the molten breath (glow overlay only)
        bm.locators['beam_root'] = list(mouth)
    return hd


# ===================================================================== build
def build():
    M = Model('geometry.vorthanax.pyrathrax')
    M.bone('root', None, (0, 32, 0))
    # ------------------------------------------------------------ the body: plastron, gilded rim, first tier
    bd = M.bone('body', 'root', (0, 32, 0))
    bd.box((-25, 19, -36), (50, 8, 74), 'belly')
    bd.box((-33, 25, -40), (66, 9, 82), 'rim')
    bd.box((-30, 34, -37), (60, 8, 76), 'shell', uvkey='tier1')
    bd.box((-19, 26, -44), (38, 14, 5), 'hide', uvkey='collar')
    bd.box((-18, 25, 42), (36, 10, 3), 'hide', uvkey='rump')
    # magma cracks splitting the rim and the first tier (1 px proud)
    rnd = random.Random(31)
    for sx in (1, -1):
        for k, zz in enumerate((-30, -14, 6, 26)):
            L = rnd.randint(5, 9)
            ang = rnd.choice((-35, -20, 20, 35))
            x0 = sx * 33 - (0 if sx > 0 else 1)
            bd.box((x0, 29 - L / 2, zz - 1), (1, L, 2), 'crack', rot=(ang, 0, 0), pivot=(x0, 29, zz), uvkey=f'rimcr{L}')
            bd.box((sx * 30 - (0 if sx > 0 else 1), 36, zz + 6 - 1), (1, 4, 2), 'crack', uvkey='t1cr')
    for k, xx in enumerate((-20, -6, 9, 22)):
        bd.box((xx - 1, 29, -41), (2, 5, 1), 'crack', rot=(0, 0, (-30, 25, -15, 30)[k]), pivot=(xx, 31, -41), uvkey='rimcrf')
        bd.box((xx - 1, 28, 42), (2, 5, 1), 'crack', rot=(0, 0, (25, -30, 20, -25)[k]), pivot=(xx, 30, 43), uvkey='rimcrb')
    bd.locators['core'] = [0, 34, 0]
    bd.locators['chest'] = [0, 32, -44]
    bd.locators['under'] = [0, 18, -4]
    bd.locators['rump'] = [0, 30, 45]

    # ------------------------------------------------------------ the shell dome and its volcano crown
    sh = M.bone('shell', 'body', (0, 42, 0))
    # (the second tier stops short of the front: the neck roots rise out from under its lip)
    sh.box((-26, 42, -25), (52, 8, 59), 'shell', uvkey='tier2')
    sh.box((-20, 50, -21), (40, 7, 48), 'shell', uvkey='tier3')
    sh.box((-14, 57, -17), (28, 4, 36), 'shell', uvkey='tier4')
    # raised scutes on the tiers
    for (x, z, w, d) in ((-17, -25, 12, 4), (5, -25, 12, 4), (-24, -10, 8, 14), (16, -10, 8, 14), (-24, 12, 8, 14),
                         (16, 12, 8, 14), (-12, 27, 10, 6), (2, 27, 10, 6)):
        sh.box((x, 50, z), (w, 1, d), 'plate', uvkey=f'scute{w}_{d}')
    for (x, z, w, d) in ((-16, -21, 9, 4), (7, -21, 9, 4), (-16, 19, 9, 5), (7, 19, 9, 5)):
        sh.box((x, 57, z), (w, 1, d), 'plate', uvkey=f'scute3_{w}_{d}')
    for sx in (1, -1):                                       # cracks down the dome
        for k, zz in enumerate((-20, 2, 22)):
            sh.box((sx * 26 - (0 if sx > 0 else 1), 43, zz - 1), (1, 6, 2), 'crack', rot=((20, -25, 15)[k], 0, 0),
                   pivot=(sx * 26, 46, zz), uvkey='t2cr')
            sh.box((sx * 20 - (0 if sx > 0 else 1), 51, zz + 3 - 1), (1, 5, 2), 'crack', uvkey='t3cr')
    sh.box((-1, 45, -26), (2, 4, 1), 'crack', uvkey='t2crf')
    sh.box((6, 52, -22), (2, 4, 1), 'crack', uvkey='t3crf')
    # the crown: a ring of basalt columns around the crater
    cx, cz = 0, 1
    ring = [(0, 12, 6), (40, 9, 5), (80, 14, 6), (120, 8, 5), (160, 11, 5), (200, 15, 6), (240, 9, 5), (280, 13, 6),
            (320, 10, 5)]
    for k, (ang, hgt, w) in enumerate(ring):
        a = math.radians(ang)
        x, z = cx + math.sin(a) * 12.5, cz + math.cos(a) * 12.5
        tilt = (math.cos(a) * 7, -math.sin(a) * 7)
        column(sh, round(x, 1), 55, round(z, 1), w, hgt, tilt=tilt, top='basalt' if k % 3 else 'gild')
    v0 = M.bone('vent0', 'shell', (0, 61, 1))
    v0.box((-8, 59, -7), (16, 3, 16), 'vent', uvkey='crater')
    v0.box((-3, 62, -2), (6, 1, 6), 'vent', uvkey='crater_boil')
    v0.locators['crown'] = [0, 64, 1]
    # two smoking chimneys on the rear flanks
    for k, sx in ((1, 1), (2, -1)):
        x, z = sx * 19, 21
        vb = M.bone(f'vent{k}', 'shell', (x, 44, z))
        vb.box((x - 5, 44, z - 5), (10, 8, 10), 'basalt', uvkey='chim0')
        vb.box((x - 3.5, 52, z - 3.5), (7, 6, 7), 'basalt', uvkey='chim1')
        vb.box((x - 2.5, 58, z - 2.5), (5, 1, 5), 'vent', uvkey='chim_top')
        vb.box((x + sx * 5 - (0 if sx > 0 else 1), 49, z - 1), (1, 3, 2), 'crack', uvkey='chimcr')
        vb.locators[f'chim{k}'] = [x, 60, z]

    # ------------------------------------------------------------ three necks and their heads
    for (h, base, n, L, (w0, h0), (w1, h1), pitches, yaw0, yaw_up) in NECKS:
        bx, by, bz = base
        parent = 'body'
        for i in range(n):
            f = i / max(1, n - 1)
            w = round(w0 + (w1 - w0) * f)
            hh = round(h0 + (h1 - h0) * f)
            z0 = bz - L * i
            rot = (pitches[i], yaw0 if i == 0 else (yaw_up if i == 3 else 0), 0)
            nb = M.bone(f'nk{h}_{i}', parent, (bx, by, z0), rot)
            nb.box((bx - w / 2, by - hh / 2, z0 - L), (w, hh, L + 1), 'hide', uvkey=f'nk{h}_{i}')
            nb.box((bx - w / 2 + 1, by + hh / 2, z0 - L + 1), (w - 2, 1, L - 2), 'plate', uvkey=f'nkp{h}_{i}')
            nb.box((bx - 2, by - hh / 2 - 1, z0 - L + 2), (4, 1, L - 4), 'vein', uvkey=f'nkv{h}_{i}')
            for sx in (1, -1):
                nb.box((bx + sx * w / 2 - (0 if sx > 0 else 1), by - 2, z0 - L + 3), (1, 3, L - 6), 'vein', uvkey=f'nks{h}_{i}')
            spike(nb, (bx, by + hh / 2 + 1, z0 - L / 2), 3 if h == 0 else 2, 4 if i < 3 else 3, 30)
            nb.locators[f'c{h}{i}'] = [bx, by - hh / 2 - 1, z0 - L / 2]
            parent = f'nk{h}_{i}'
        head(M, h, (bx, by, bz - L * n), parent)

    # ------------------------------------------------------------ six sprawling legs
    for s, sx in SIDES:
        for i, z in enumerate(LEG_Z):
            (hx, hy, _), (kx, ky, _) = leg_points(s, i)
            th = M.bone(f'thigh_{s}{i}', 'body', (hx, hy, z))
            th.box((hx - 6.5, hy - 19, z - 6.5), (13, 22, 13), 'hide', rot=(0, 0, -SPRAWL * sx), pivot=(hx, hy, z),
                   uvkey='thigh')
            th.box((hx + sx * 6.5 - (0 if sx > 0 else 1), hy - 15, z - 4.5), (1, 11, 9), 'plate',
                   rot=(0, 0, -SPRAWL * sx), pivot=(hx, hy, z), uvkey='thigh_plate')
            sn = M.bone(f'shin_{s}{i}', f'thigh_{s}{i}', (kx, ky, z))
            sn.box((kx - 5, FOOT_Y, z - 5), (10, round(ky - FOOT_Y) + 2, 10), 'hide', uvkey='shin')
            sn.box((kx - 4, FOOT_Y + 2, z - 6), (8, 7, 1), 'plate', uvkey='shin_plate')
            ft = M.bone(f'foot_{s}{i}', f'shin_{s}{i}', (kx, FOOT_Y, z))
            ft.box((kx - 7, 0, z - 6), (14, 4, 12), 'hide', uvkey='foot')
            ft.box((kx - 6, -0.5, z - 5), (12, 1, 10), 'pad', uvkey='pad')
            for k, dx in enumerate((-4.5, 0, 4.5)):
                ft.box((kx + dx - 1.5, 0, z - 9), (3, 3, 4), 'claw', grad=('z', z - 6, z - 9), uvkey='toe_claw')
            ft.locators[f'foot_{s}{i}'] = [kx, 0, z - 2]

    # ------------------------------------------------------------ a short spiked tail
    y, z = 27, 40
    parent = 'body'
    for i, (L, w, hh, rot) in enumerate(TAIL):
        tb = M.bone(f'tail{i}', parent, (0, y, z), (rot, 0, 0))
        tb.box((-w / 2, y - hh / 2, z - (0 if i == 0 else 1)), (w, hh, L + (0 if i == 0 else 1)), 'hide', uvkey=f'tail{i}')
        tb.box((-w / 2 + 1, y - hh / 2 - 1, z + 1), (w - 2, 1, L - 2), 'belly', uvkey=f'tailb{i}')
        spike(tb, (0, y + hh / 2, z + L / 2), 3 if i < 2 else 2, 5 - i, 34)
        parent = f'tail{i}'
        z += L
    M.bones['tail2'].locators['tail_tip'] = [0, y, z]
    ground(M)
    return M


def shift(M, dy):
    """move the whole model (pivots, cubes, locators) by dy px"""
    for n in M.order:
        b = M.bones[n]
        b.pivot[1] += dy
        for c in b.cubes:
            c.origin[1] += dy
            if c.pivot:
                c.pivot[1] += dy
            if c.grad and c.grad[0] == 'y':
                c.grad = ('y', c.grad[1] + dy, c.grad[2] + dy)
        for k, v in b.locators.items():
            b.locators[k] = [v[0], v[1] + dy, v[2]]


FEET = [f'foot_{s}{i}' for s in 'lr' for i in range(3)]


def ground(M):
    """stand it on its pads at rest: the lowest point of the feet goes to y 0"""
    from geo import bone_matrices, cube_local_corners, cube_matrix
    mats = bone_matrices(M, {})
    lo = 1e9
    for f in FEET:
        for c in M.bones[f].cubes:
            a, b = cube_local_corners(c)
            for xx in (a[0], b[0]):
                for yy in (a[1], b[1]):
                    for zz in (a[2], b[2]):
                        lo = min(lo, (mats[f] @ cube_matrix(c) @ np.r_[xx, yy, zz, 1.0])[1])
    shift(M, -lo)


if __name__ == '__main__':
    m = build()
    print(len(m.order), 'bones', sum(1 for _ in m.cubes()), 'cubes')
    print(m.pack())
