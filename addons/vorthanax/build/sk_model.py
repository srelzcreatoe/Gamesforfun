"""SKARNOX, THE GLOWSCAR TYRANT - the boss of the Glowscar Wastes. An original upright bipedal kaiju:
a charcoal, ash-grey scaled reptile with mossy green patches, a heavy armoured brow, a tusked
underbite, a thick ruff of armour plates around the neck, digitigrade three-toed legs, short
three-clawed arms and a long heavy tail ending in a crystal-studded club. Jagged clusters of
toxic-green FISSION CRYSTALS burst out of its spine, shoulders and tail, and glowing green
fissures split its chest and throat. Procedural Bedrock geometry.

Bedrock model space: front = -Z, up = +Y, entity's left = +X. Units = pixels.
Limbs are authored hanging straight down / straight back from their joints and the rest pose comes
from bone rest rotations, so animations stay clean joint rotations. Rotation conventions (as geo.py
evaluates them): +x pitches the front of a bone DOWN (an up-pointing column tips forward, a hanging
limb swings back, a backward-pointing bone's end goes UP); +y turns the front toward the entity's
right; +z drops the entity's left side.

Every crystal cluster is its own bone (cr_*) so the charge glow can travel along the body cluster by
cluster (gen_skarnox.GLOW_LEAVES)."""
import math, random
import numpy as np
from geo import Model, rot_matrix, to3

# dorsal crystal clusters, tail end -> head: name, parent bone, base (authored px), size, lean, side lean
CLUSTERS = [
    ('cr_tail3', 'tail3', (0, 0, 0), 11, -40, 0),      # base filled in from the tail layout
    ('cr_tail2', 'tail2', (0, 0, 0), 14, -40, 0),
    ('cr_tail1', 'tail1', (0, 0, 0), 16, -42, 0),
    ('cr_tail0', 'tail0', (0, 0, 0), 19, -44, 0),
    ('cr_hip', 'pelvis', (0, 79, 26), 16, -52, 0),
    ('cr_back1', 'torso', (0, 86, 18), 25, -58, 0),
    ('cr_back0', 'chest', (0, 103, 20), 26, -56, 0),
    ('cr_spine', 'chest', (0, 115, 17), 20, -42, 0),
    ('cr_sh_l', 'chest', (23, 120, 8), 18, -30, 50),
    ('cr_sh_r', 'chest', (-23, 120, 8), 18, -30, -50),
]
TAIL = [  # length, width, height, rest pitch (- drops the end)
    (24, 30, 26, -22), (22, 25, 22, -8), (20, 20, 18, -4), (18, 16, 14, 2), (16, 12, 11, 8)]
HIP = (17, 63, 9)        # thigh joint (x = +-HIP[0])
SHOULDER = (25, 110, 0)  # arm joint before the lean (x = +-)


def _tip(base, h, rot):
    """bedrock-space point h px up a cube rotated by rot about its root `base`"""
    R = rot_matrix(*rot)
    q = R @ (to3((0, h, 0))) + to3(base)
    return [round(-q[0], 2), round(q[1], 2), round(q[2], 2)]


def shard(b, base, w, h, lean=0.0, side=0.0, twist=0.0, d=None, mat='crystal'):
    """one jagged crystal shard: three tapering tiers sharing a pivot at the root, each tier offset a
    little so the outline is ragged instead of a stepped pyramid"""
    x, y, z = base
    d = d or w
    rot = (lean, twist, side)
    piv = (x, y, z)
    h1 = max(2, round(h * 0.45))
    h2 = max(1, round(h * 0.33))
    h3 = max(1, h - h1 - h2)
    w2, d2 = max(1, w - 2 if w > 3 else w - 1), max(1, d - 2 if d > 3 else d - 1)
    w3, d3 = max(1, w2 - 1), max(1, d2 - 1)
    j = 0.5 if (round(x + z) % 2) else -0.5
    b.box((x - w / 2, y - 1.5, z - d / 2), (w, h1 + 1.5, d), mat, rot=rot, pivot=piv)
    b.box((x - w2 / 2 + j, y + h1, z - d2 / 2 - j * 0.5), (w2, h2, d2), mat, rot=rot, pivot=piv)
    b.box((x - w3 / 2 - j * 0.5, y + h1 + h2, z - d3 / 2 + j * 0.5), (w3, h3, d3), mat, rot=rot, pivot=piv)
    return _tip(base, h, rot)


def cluster(M, name, parent, base, size, lean, side, seed):
    """a burst of fission crystal: a main shard plus smaller ones splayed around it, rooted in a crust"""
    b = M.bone(name, parent, base)
    rnd = random.Random(seed)
    x, y, z = base
    cw = max(4, round(size * 0.45))
    b.box((x - cw / 2, y - 2, z - cw / 2 - 1), (cw, 3, cw + 2), 'crust')
    top = shard(b, (x, y, z), max(3, round(size * 0.3)), size, lean, side, rnd.uniform(-25, 25))
    n = 3 if size < 14 else 4
    for k in range(n):
        a = (k / n) * math.tau + rnd.uniform(-0.4, 0.4)
        r = cw * 0.38
        ox, oz = math.cos(a) * r, math.sin(a) * r
        hh = max(3, round(size * rnd.uniform(0.38, 0.7)))
        shard(b, (x + ox, y, z + oz), max(2, round(size * rnd.uniform(0.17, 0.24))), hh,
              lean + rnd.uniform(-16, 16) + oz * 3.0, side + ox * 7.0 + rnd.uniform(-8, 8), rnd.uniform(-30, 30))
    b.locators[f'{name}_top'] = top
    return b


def build():
    M = Model('geometry.vorthanax.skarnox')
    M.bone('root', None, (0, 63, 9))
    # ------------------------------------------------------------ pelvis + tail root
    pel = M.bone('pelvis', 'root', (0, 63, 9))
    pel.box((-18, 51, -3), (36, 25, 28), 'hide')
    pel.box((-14, 50, 1), (28, 1, 20), 'belly')
    pel.box((-15, 76, 3), (30, 2, 20), 'plate')                      # hip armour
    for sx in (1, -1):
        pel.box((sx * 18 - (1 if sx > 0 else 2), 56, 2), (3, 14, 18), 'plate', uvkey='hip_plate')
    pel.locators['core'] = [0, 70, 6]

    # ------------------------------------------------------------ abdomen + chest (leaning forward)
    tor = M.bone('torso', 'pelvis', (0, 74, 7), (5, 0, 0))
    tor.box((-17, 75, -8), (34, 23, 26), 'hide')
    tor.box((-12, 75, -10), (24, 22, 2), 'belly', uvkey='belly_scutes')
    tor.box((-10, 76, 18), (20, 20, 2), 'plate')                      # spine armour
    for sx in (1, -1):                                                # flank moss-crusted armour
        tor.box((sx * 17 - (1 if sx > 0 else 1), 78, -2), (2, 14, 16), 'plate', uvkey='flank_plate')
    ch = M.bone('chest', 'torso', (0, 96, 6), (4, 0, 0))
    ch.box((-22, 94, -12), (44, 24, 30), 'hide')
    ch.box((-18, 96, -14), (36, 19, 2), 'belly', uvkey='pecs')
    ch.box((-15, 98, 18), (30, 18, 2), 'plate')
    for sx in (1, -1):                                                # deltoids
        ch.box((sx * 23 - (6 if sx > 0 else 0) - (0 if sx > 0 else 6), 104, -9), (12, 14, 18), 'hide', uvkey='deltoid')
        ch.box((sx * 23 - (5 if sx > 0 else 0) - (0 if sx > 0 else 6), 118, -7), (11, 2, 14), 'plate', uvkey='sh_plate')
    # glowing fissures splitting the chest (thin crust strips 1 px proud of the pectorals)
    FIS = [((-3, 112), 7, 18), ((1, 106), 8, -24), ((-4, 101), 6, 30), ((3, 98), 6, -12), ((10, 108), 7, 52),
           ((-11, 104), 7, -48), ((7, 101), 5, 70)]
    for (fx, fy), L, ang in FIS:
        ch.box((fx - 1, fy - L / 2, -15), (2, L, 1), 'fissure', rot=(0, 0, ang), pivot=(fx, fy, -15),
               uvkey=f'fis_{L}')
    ch.locators['chest'] = [0, 106, -16]

    # ------------------------------------------------------------ neck, ruff of plates, throat
    nk = M.bone('neck', 'chest', (0, 114, -2), (28, 0, 0))
    nk.box((-13, 110, -15), (26, 24, 24), 'hide')
    nk.box((-9, 111, -16), (18, 21, 1), 'belly', uvkey='throat_scutes')
    nk.box((-6, 114, -17), (12, 15, 1), 'fissure', uvkey='throat_fis')   # the glowing throat: weak spot
    # the ruff: two staggered rings of heavy plates fanning back and out around the neck
    for ring, (yy, ln, fan, rad) in enumerate(((118, 16, 46, 12.5), (125, 13, 32, 11.5))):
        for k, a in enumerate((-92, -62, -30, 0, 30, 62, 92) if ring == 0 else (-78, -46, -14, 14, 46, 78)):
            ax = math.radians(a)
            px, pz = math.sin(ax) * rad, -3 + math.cos(ax) * rad
            nk.box((px - 4, yy, pz - 1.5), (8, ln, 3), 'plate', rot=(-fan * math.cos(ax), a, fan * math.sin(ax) * 0.9),
                   pivot=(px, yy, pz), uvkey=f'ruff{ring}')
    nk.locators['throat'] = [0, 120, -18]

    hd = M.bone('head', 'neck', (0, 132, -8), (-31, 0, 0))
    hd.box((-13, 128, -32), (26, 18, 26), 'skull')                   # cranium
    hd.box((-9, 128, -50), (18, 12, 19), 'snout')                    # broad, squared muzzle
    hd.box((-8, 140, -49), (16, 2, 15), 'plate', uvkey='nose_plate')
    hd.box((-3, 142, -46), (6, 3, 8), 'plate', uvkey='nose_boss')     # blunt nasal boss
    hd.box((-8, 127, -49), (16, 1, 40), 'mouth', uvkey='palate')
    # the heavy armoured brow: a jutting shelf over each eye and a crest of plates behind
    for sx in (1, -1):
        hd.box((sx * 8 - 6, 144, -36), (12, 5, 12), 'brow', rot=(-12, 0, -8 * sx), pivot=(sx * 8, 146, -30),
               uvkey='brow_shelf')
        hd.box((sx * 13 - (1 if sx > 0 else 0) + sx * 0.4, 138, -34), (1, 3, 4), 'eye', uvkey='eye')
        hd.box((sx * 11 - 3, 141, -26), (6, 4, 14), 'plate', rot=(18, 0, -14 * sx), pivot=(sx * 11, 143, -20),
               uvkey='crest')
        hd.box((sx * 5 - 1.5, 137, -51), (3, 2, 1), 'nostril', uvkey='nostril')
        hd.box((sx * 13 - (2 if sx > 0 else 0), 129, -28), (2, 10, 12), 'plate', uvkey='cheek')   # cheek armour
        for k, zz in enumerate((-48, -43, -38, -33)):                                            # upper teeth
            hh = 4 if k == 0 else 3
            hd.box((sx * 7 - 1, 128 - hh, zz), (2, hh, 2), 'teeth', uvkey='fang' if hh == 4 else 'tooth')
    hd.box((-6, 146, -24), (12, 3, 10), 'plate', uvkey='skull_plate')
    for k, (x, z, s) in enumerate(((0, -16, 7), (6, -12, 5), (-6, -12, 5))):   # crystal nubs on the skull
        shard(hd, (x, 146, z), 2 if s < 6 else 3, s, -50, x * 4)
    hd.locators['mouth'] = [0, 125, -54]
    hd.locators['aim'] = [0, 125, -114]
    hd.locators['eye'] = [0, 139, -36]
    jw = M.bone('jaw', 'head', (0, 128, -12), (2, 0, 0))
    jw.box((-12, 120, -52), (24, 7, 36), 'jaw')
    jw.box((-9, 127, -49), (18, 1, 32), 'mouth', uvkey='tongue')
    jw.box((-10, 119, -49), (20, 1, 31), 'belly', uvkey='chin')
    for sx in (1, -1):
        # tusks: curved up outside the upper lip
        jw.box((sx * 11 - 1.5, 124, -51), (3, 9, 3), 'tusk', rot=(-12, 0, -10 * sx), pivot=(sx * 11, 125, -49.5),
               uvkey='tusk')
        jw.box((sx * 11 - 1, 133, -52), (2, 4, 2), 'tusk', rot=(-12, 0, -10 * sx), pivot=(sx * 11, 125, -49.5),
               uvkey='tusk_tip')
        for k, zz in enumerate((-43, -38, -33, -28)):
            jw.box((sx * 7 - 1, 127, zz), (2, 3, 2), 'teeth', uvkey='tooth')

    # ------------------------------------------------------------ short three-clawed arms
    for sx, s in ((1, 'l'), (-1, 'r')):
        x, y, z = sx * SHOULDER[0], SHOULDER[1], SHOULDER[2]
        ar = M.bone(f'arm_{s}', 'chest', (x, y, z), (-20, 0, -14 * sx))
        ar.box((x - 6.5, y - 18, z - 6.5), (13, 20, 13), 'hide')
        ar.box((x + sx * 6.5 - 1, y - 15, z - 4.5), (2, 11, 9), 'plate', uvkey='arm_plate')
        fa = M.bone(f'forearm_{s}', f'arm_{s}', (x, y - 17, z), (-40, 0, 8 * sx))
        fa.box((x - 5.5, y - 33, z - 5.5), (11, 17, 11), 'hide')
        fa.box((x - 4, y - 31, z - 6.5), (8, 12, 1), 'belly', uvkey='forearm_scutes')
        fa.box((x - 4, y - 31, z + 5.5), (8, 12, 1), 'plate', uvkey='forearm_plate')
        hn = M.bone(f'hand_{s}', f'forearm_{s}', (x, y - 32, z), (-14, 0, 0))
        hn.box((x - 6, y - 41, z - 6), (12, 9, 12), 'hide')
        for k, dx in enumerate((-4, 0, 4)):                       # three hooked claws
            cx = x + dx
            hn.box((cx - 1.5, y - 49, z - 5.5), (3, 9, 3), 'claw', rot=(-18, 0, (dx * 2.5) * sx), pivot=(cx, y - 41, z - 4),
                   grad=('y', y - 41, y - 49), uvkey='claw')
        hn.locators[f'claw_{s}'] = [x, y - 48, z - 5]

    # ------------------------------------------------------------ digitigrade legs, three-toed feet
    for sx, s in ((1, 'l'), (-1, 'r')):
        x, y, z = sx * HIP[0], HIP[1], HIP[2]
        th = M.bone(f'thigh_{s}', 'pelvis', (x, y, z), (-26, 0, -4 * sx))
        th.box((x - 11, y - 28, z - 11), (22, 31, 23), 'hide')
        th.box((x + sx * 11 - 1, y - 22, z - 6), (2, 18, 12), 'plate', uvkey='thigh_plate')
        sh = M.bone(f'shin_{s}', f'thigh_{s}', (x, y - 26, z), (58, 0, 4 * sx))
        sh.box((x - 7.5, y - 50, z - 7.5), (15, 26, 15), 'hide')
        sh.box((x - 6, y - 46, z - 8.5), (12, 18, 1), 'plate', uvkey='shin_plate')     # shin armour (front)
        an = M.bone(f'ankle_{s}', f'shin_{s}', (x, y - 48, z), (-48, 0, 0))
        an.box((x - 6, y - 64, z - 6), (12, 17, 12), 'hide')
        an.box((x - 4.5, y - 61, z + 6), (9, 12, 1), 'plate', uvkey='ankle_plate')
        ft = M.bone(f'foot_{s}', f'ankle_{s}', (x, y - 63, z), (16, 0, 0))
        ft.box((x - 8, y - 68, z - 9), (16, 6, 14), 'hide')
        ft.box((x - 7, y - 68.5, z - 8), (14, 1, 12), 'pad', uvkey='pad')
        for k, (dx, ln) in enumerate(((-6, 10), (0, 13), (6, 10))):   # three toes, each with a claw
            ft.box((x + dx - 2, y - 68, z - 9 - ln + 4), (4, 5, ln - 4), 'hide', uvkey=f'toe{ln}')
            ft.box((x + dx - 1.5, y - 68, z - 9 - ln - 1), (3, 4, 5), 'claw', grad=('z', z - 9 - ln + 4, z - 9 - ln - 1),
                   uvkey='toe_claw')
        ft.box((x - 1.5, y - 66, z + 4), (3, 3, 5), 'claw', grad=('z', z + 4, z + 9), uvkey='heel_claw')
        ft.locators[f'foot_{s}'] = [x, y - 68, z - 6]

    # ------------------------------------------------------------ tail + crystal-studded club
    y, z = 64, 24
    parent = 'pelvis'
    tails = []
    for i, (L, w, h, rot) in enumerate(TAIL):
        b = M.bone(f'tail{i}', parent, (0, y, z), (rot, 0, 0))
        back = 0 if i == 0 else 1
        b.box((-w / 2, y - h / 2, z - back), (w, h, L + back + 1), 'hide')
        b.box((-w / 2 + 2, y - h / 2 - 1, z + 1), (w - 4, 1, L - 1), 'belly', uvkey=f'tail_belly{i}')
        b.box((-w / 2 + 3, y + h / 2, z + 1), (w - 6, 1, L - 2), 'plate', uvkey=f'tail_plate{i}')
        tails.append((b, y + h / 2 + 1, z + L / 2))
        parent = f'tail{i}'
        z += L
    club = M.bone('club', parent, (0, y, z), (9, 0, 0))
    club.box((-7, y - 5, z - 1), (14, 10, 4), 'hide')
    club.box((-11, y - 9, z + 2), (22, 18, 20), 'club')
    club.box((-9, y + 9, z + 4), (18, 1, 16), 'plate', uvkey='club_plate')
    club.box((-8, y - 7, z + 22), (16, 14, 2), 'club', uvkey='club_cap')
    # crystal studs bursting out of the club in every direction
    rnd = random.Random(77)
    studs = [((0, y + 9, z + 10), -20, 0, 9), ((5, y + 9, z + 16), -40, 20, 7), ((-5, y + 9, z + 6), -10, -24, 7),
             ((11, y + 2, z + 8), 0, 80, 8), ((11, y - 2, z + 17), -20, 95, 6), ((-11, y + 1, z + 12), 10, -85, 8),
             ((-11, y - 3, z + 5), -10, -100, 6), ((0, y + 2, z + 24), -90, 0, 8), ((4, y - 4, z + 24), -100, 30, 5),
             ((-4, y + 5, z + 24), -80, -30, 5)]
    for (bx, by, bz), lean, side, hh in studs:
        shard(club, (bx, by, bz), 3 if hh > 6 else 2, hh, lean, side, rnd.uniform(-30, 30))
    club.locators['tail_tip'] = [0, y, z + 14]
    # tail crystal clusters sit on the tail tops
    cl = {c[0]: c for c in CLUSTERS}
    for i in range(4):
        b, ty, tz = tails[i]
        nm = f'cr_tail{i}'
        _, par, _, size, lean, side = cl[nm]
        cluster(M, nm, par, (0, ty - 1, tz), size, lean, side, 300 + i)
    for nm, par, base, size, lean, side in CLUSTERS:
        if nm.startswith('cr_tail'):
            continue
        cluster(M, nm, par, base, size, lean, side, sum(ord(ch) * (k + 1) for k, ch in enumerate(nm)))
    ground(M)
    return M


def shift(M, dy, dz=0.0):
    """move the whole model (pivots, cubes, locators) by dy / dz px"""
    for n in M.order:
        b = M.bones[n]
        b.pivot[1] += dy
        b.pivot[2] += dz
        for c in b.cubes:
            c.origin[1] += dy
            c.origin[2] += dz
            if c.pivot:
                c.pivot[1] += dy
                c.pivot[2] += dz
            if c.grad:
                ax = c.grad[0]
                if ax == 'y':
                    c.grad = ('y', c.grad[1] + dy, c.grad[2] + dy)
                elif ax == 'z':
                    c.grad = ('z', c.grad[1] + dz, c.grad[2] + dz)
        for k, v in b.locators.items():
            b.locators[k] = [v[0], v[1] + dy, v[2] + dz]


def ground(M):
    """stand it on its soles at rest: the lowest point of the feet goes to y 0, and the feet are centred under
    the root pivot front-to-back (so turning on the spot pivots between the feet)"""
    from geo import bone_matrices, cube_local_corners, cube_matrix
    mats = bone_matrices(M, {})
    pts = []
    for s in 'lr':
        for c in M.bones[f'foot_{s}'].cubes:
            lo, hi = cube_local_corners(c)
            for xx in (lo[0], hi[0]):
                for yy in (lo[1], hi[1]):
                    for zz in (lo[2], hi[2]):
                        pts.append((mats[f'foot_{s}'] @ cube_matrix(c) @ np.r_[xx, yy, zz, 1.0])[:3])
    pts = np.array(pts)
    shift(M, -pts[:, 1].min())


if __name__ == '__main__':
    m = build()
    print(len(m.order), 'bones', sum(1 for _ in m.cubes()), 'cubes')
    print(m.pack())
