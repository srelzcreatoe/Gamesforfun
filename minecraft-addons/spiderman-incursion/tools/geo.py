"""Bedrock geometry (format 1.16.0) builders for every model in the add-on.

File coordinates follow Bedrock conventions: the model faces -Z and the
character's right arm sits on -X.
"""
import math


def geo(identifier, bones, tw=64, th=64, vb=(2, 2.5, (0, 1.25, 0))):
    return {
        "description": {
            "identifier": identifier,
            "texture_width": tw,
            "texture_height": th,
            "visible_bounds_width": vb[0],
            "visible_bounds_height": vb[1],
            "visible_bounds_offset": list(vb[2]),
        },
        "bones": bones,
    }


def cube(origin, size, uv, inflate=None, mirror=None, rotation=None, pivot=None):
    c = {"origin": [round(o, 4) for o in origin], "size": [round(s, 4) for s in size], "uv": uv}
    if inflate:
        c["inflate"] = inflate
    if mirror:
        c["mirror"] = True
    if rotation:
        c["rotation"] = rotation
        c["pivot"] = pivot
    return c


def bone(name, pivot, cubes=None, parent=None, rotation=None):
    b = {"name": name, "pivot": [round(p, 4) for p in pivot]}
    if parent:
        b["parent"] = parent
    if rotation:
        b["rotation"] = rotation
    if cubes:
        b["cubes"] = cubes
    return b


SUIT_INFLATE = {"head": 0.7, "body": 0.5, "arm": 0.5, "leg": 0.45, "boot": 0.56}

# ---------------------------------------------------------------------------
# Suit attachables: bones named like the player's so they follow its skeleton.

def limb_seg(origin, size, uv, y0, inflate=None, full=(4, 12, 4), caps=None):
    """A slice of a 4x12x4 limb whose texture stays lined up with the whole limb's box UV.

    y0: height of the slice above the limb's bottom. Per-face UVs, so elbow and knee ends show the
    material next to the cut instead of the hand or the sole. caps: (top, bottom) use the limb's real
    top / bottom texture for that end.
    """
    u, v = uv
    w, h, d = full
    sw, sh, sd = size
    top = v + d + (h - y0 - sh)
    faces = {
        'west': {'uv': [u, top], 'uv_size': [sd, sh]},
        'north': {'uv': [u + d, top], 'uv_size': [sw, sh]},
        'east': {'uv': [u + d + w, top], 'uv_size': [sd, sh]},
        'south': {'uv': [u + 2 * d + w, top], 'uv_size': [sw, sh]},
    }
    up, down = caps or (False, False)
    faces['up'] = {'uv': [u + d, v], 'uv_size': [w, d]} if up else {'uv': [u + d, top], 'uv_size': [sw, min(sd, sh)]}
    faces['down'] = ({'uv': [u + d + w, v], 'uv_size': [w, d]} if down
                     else {'uv': [u + d, top + sh - min(sd, sh)], 'uv_size': [sw, min(sd, sh)]})
    return cube(origin, size, faces, inflate)


def suit_piece(slot):
    # Every layer sits clearly outside the skin's own outer layers (hat 0.5, jacket/sleeves/pants 0.25),
    # so no part of the player's skin can show through or z-fight with the suit. A second layer just above
    # the fabric holds the raised parts: lenses, emblem, belts and cuffs.
    inf = SUIT_INFLATE
    up = 0.2
    bones = [bone("waist", [0, 12, 0])]
    body_c, head_c, ra, la, rl, ll = [], [], [], [], [], []
    if slot == "head":
        head_c = [cube([-4, 24, -4], [8, 8, 8], [0, 0], inf["head"]),
                  cube([-4, 24, -4], [8, 8, 8], [32, 0], inf["head"] + up)]
    elif slot == "chest":
        body_c = [cube([-4, 12, -2], [8, 12, 4], [16, 16], inf["body"]),
                  cube([-4, 12, -2], [8, 12, 4], [16, 32], inf["body"] + up)]
        ra = [cube([-8, 12, -2], [4, 12, 4], [40, 16], inf["arm"]), cube([-8, 12, -2], [4, 12, 4], [40, 32], inf["arm"] + up)]
        la = [cube([4, 12, -2], [4, 12, 4], [32, 48], inf["arm"]), cube([4, 12, -2], [4, 12, 4], [48, 48], inf["arm"] + up)]
    elif slot == "legs":
        rl = [cube([-3.9, 0, -2], [4, 12, 4], [0, 16], inf["leg"]), cube([-3.9, 0, -2], [4, 12, 4], [0, 32], inf["leg"] + up)]
        ll = [cube([-0.1, 0, -2], [4, 12, 4], [16, 48], inf["leg"]), cube([-0.1, 0, -2], [4, 12, 4], [0, 48], inf["leg"] + up)]
    elif slot == "feet":
        # boots only cover the lower 5 px of the leg, with a slightly larger inflate and a toe cap in front
        for lst, x, uv in ((rl, -3.9, [0, 16]), (ll, -0.1, [16, 48])):
            lst.append(limb_seg([x, 0, -2], [4, 5, 4], uv, 0, inf["boot"], caps=(False, True)))
            lst.append(limb_seg([x + 0.1, 0, -3.5], [3.8, 1.9, 1.6], uv, 0, 0.45, caps=(False, True)))
    bones.append(bone("body", [0, 24, 0], body_c, parent="waist"))
    bones.append(bone("head", [0, 24, 0], head_c, parent="body"))
    bones.append(bone("rightArm", [-5, 22, 0], ra, parent="body"))
    bones.append(bone("leftArm", [5, 22, 0], la, parent="body"))
    bones.append(bone("rightLeg", [-1.9, 12, 0], rl, parent="body"))
    bones.append(bone("leftLeg", [1.9, 12, 0], ll, parent="body"))
    return geo(f"geometry.spidey.suit.{slot}", bones, vb=(2, 2.5, (0, 1.25, 0)))


# ---------------------------------------------------------------------------
# Humanoids

# Every humanoid mob has elbows and knees. Upper limb bones keep the vanilla names; the lower halves are
# rightForearm / leftForearm / rightShin / leftShin. The elbow pivots on the back of the arm and the knee
# on the front of the leg, so a bend folds the inside and never opens a gap on the outside.
JOINTS = {'rightArm': 'rightForearm', 'leftArm': 'leftForearm', 'rightLeg': 'rightShin', 'leftLeg': 'leftShin'}
BEND_Y = {'rightArm': 18, 'leftArm': 18, 'rightLeg': 6, 'leftLeg': 6}


def limb_parent(parent, cubes):
    """Gear named onto a limb goes to the lower half when it sits below the elbow or knee."""
    if parent not in JOINTS or not cubes:
        return parent
    lo = min(c["origin"][1] for c in cubes)
    hi = max(c["origin"][1] + c["size"][1] for c in cubes)
    return JOINTS[parent] if (lo + hi) / 2 < BEND_Y[parent] else parent


def humanoid_bones(extra=None, outer=False, toes=True, fists=True):
    """outer=True also draws the raised second layer of the suit skins (hat, jacket, sleeves, pants)."""
    b = [
        bone("root", [0, 0, 0]),
        bone("body", [0, 12, 0], [cube([-4, 12, -2], [8, 12, 4], [16, 16])]
             + ([cube([-4, 12, -2], [8, 12, 4], [16, 32], 0.22)] if outer else []), parent="root"),
        bone("head", [0, 24, 0], [cube([-4, 24, -4], [8, 8, 8], [0, 0])]
             + ([cube([-4, 24, -4], [8, 8, 8], [32, 0], 0.22)] if outer else []), parent="body"),
    ]
    for name, x, uv, ouv, pv, par in (
            ("rightArm", -8, [40, 16], [40, 32], [-5, 22, 0], "body"),
            ("leftArm", 4, [32, 48], [48, 48], [5, 22, 0], "body"),
            ("rightLeg", -3.9, [0, 16], [0, 32], [-1.9, 12, 0], "root"),
            ("leftLeg", -0.1, [16, 48], [0, 48], [1.9, 12, 0], "root")):
        arm = name.endswith("Arm")
        y0 = 12 if arm else 0
        up = [limb_seg([x, y0 + 6, -2], [4, 6, 4], uv, 6, caps=(True, False))]
        lo = [limb_seg([x, y0, -2], [4, 6, 4], uv, 0, caps=(False, True))]
        if outer:
            up.append(limb_seg([x, y0 + 6, -2], [4, 6, 4], ouv, 6, 0.22, caps=(True, False)))
            lo.append(limb_seg([x, y0, -2], [4, 6, 4], ouv, 0, 0.22, caps=(False, True)))
        if arm and fists:
            lo.append(limb_seg([x + 0.35, y0 - 0.5, -2.35], [3.3, 2.6, 4.7], uv, 0, 0.12, caps=(False, True)))
        if not arm and toes:
            lo.append(limb_seg([x + 0.1, 0, -3.4], [3.8, 1.9, 1.6], uv, 0, caps=(False, True)))
        b.append(bone(name, pv, up, parent=par))
        cx = x + 2
        b.append(bone(JOINTS[name], [cx, y0 + 6, 1.6 if arm else -1.6], lo, parent=name))
    if extra:
        for e in extra:
            if e.get("parent") in JOINTS:
                e["parent"] = limb_parent(e["parent"], e.get("cubes"))
        b += extra
    return b


def wolverine():
    extra = [
        # mask fins sweeping up and back
        bone("finR", [-4, 28, 0], [cube([-5.2, 27, -1.5], [1, 7, 3], [56, 0], rotation=[-20, 0, 18], pivot=[-4.5, 27, 0])], parent="head"),
        bone("finL", [4, 28, 0], [cube([4.2, 27, -1.5], [1, 7, 3], [56, 0], rotation=[-20, 0, -18], pivot=[4.5, 27, 0])], parent="head"),
        # adamantium claws (3 per fist), hidden/shown with animation scale
        bone("clawsR", [-6, 12, -1], [
            cube([-7.4, 4, -2.6], [0.4, 8, 0.4], [60, 16]),
            cube([-6.2, 4, -2.6], [0.4, 8, 0.4], [60, 16]),
            cube([-5.0, 4, -2.6], [0.4, 8, 0.4], [60, 16]),
        ], parent="rightArm"),
        bone("clawsL", [6, 12, -1], [
            cube([4.6, 4, -2.6], [0.4, 8, 0.4], [60, 16]),
            cube([5.8, 4, -2.6], [0.4, 8, 0.4], [60, 16]),
            cube([7.0, 4, -2.6], [0.4, 8, 0.4], [60, 16]),
        ], parent="leftArm"),
    ]
    return geo("geometry.spidey.wolverine", humanoid_bones(extra, outer=False), vb=(2.5, 3, (0, 1.5, 0)))


def deadpool():
    extra = [
        bone("katanas", [0, 20, 2], [
            # blades crossing on the back (X shape)
            cube([-0.5, 10, 2.4], [1, 16, 0.6], [56, 32], rotation=[0, 0, 35], pivot=[0, 18, 2.7]),
            cube([-0.5, 10, 2.4], [1, 16, 0.6], [56, 32], rotation=[0, 0, -35], pivot=[0, 18, 2.7]),
            # handles poking over the shoulders
            cube([-0.7, 25, 2.3], [1.4, 4, 1], [56, 50], rotation=[0, 0, 35], pivot=[0, 18, 2.7]),
            cube([-0.7, 25, 2.3], [1.4, 4, 1], [56, 50], rotation=[0, 0, -35], pivot=[0, 18, 2.7]),
        ], parent="body"),
        bone("pouches", [0, 13, 0], [
            cube([-4.6, 12.2, -1.5], [1, 2, 3], [56, 56]),
            cube([3.6, 12.2, -1.5], [1, 2, 3], [56, 56]),
        ], parent="body"),
        # a katana held in the right hand (visible during attacks)
        bone("handBlade", [-6, 12, 0], [
            cube([-6.5, 11, -12], [1, 1, 14], [0, 32]),
            cube([-7, 10.5, 1], [2, 2, 3], [56, 50]),
        ], parent="rightArm"),
    ]
    return geo("geometry.spidey.deadpool", humanoid_bones(extra), vb=(2.5, 3, (0, 1.5, 0)))


def venom():
    extra = [
        bone("jaw", [0, 25, -3], [cube([-4.5, 23, -4.6], [9, 3, 6], [0, 32])], parent="head"),
    ]
    # back tendrils: 4 chains of two segments
    for k, (x, y, rz) in enumerate(((-3, 22, 25), (3, 22, -25), (-2.5, 16, 50), (2.5, 16, -50))):
        extra.append(bone(f"tendril{k}", [x, y, 2], [cube([x - 0.75, y - 0.75, 2], [1.5, 1.5, 8], [32, 32])], parent="body", rotation=[-25, 0, rz]))
        extra.append(bone(f"tendril{k}b", [x, y, 10], [cube([x - 0.5, y - 0.5, 10], [1, 1, 7], [0, 42])], parent=f"tendril{k}", rotation=[-20, 0, 0]))
    return geo("geometry.spidey.venom", humanoid_bones(extra), vb=(4, 4, (0, 2, 0)))


def thug():
    return geo("geometry.spidey.thug", humanoid_bones(None), vb=(2, 2.5, (0, 1.25, 0)))


# ---------------------------------------------------------------------------
# Creatures / props

def altered_spider():
    bones = [
        bone("root", [0, 0, 0]),
        bone("body", [0, 2, 0], [
            cube([-1.5, 1, -2.5], [3, 2, 3], [0, 0]),          # thorax
            cube([-2, 0.8, 0.5], [4, 3, 4], [0, 6]),           # abdomen
        ], parent="root"),
        bone("head", [0, 2, -2.5], [cube([-1, 1.2, -4], [2, 1.6, 1.5], [12, 0])], parent="body"),
    ]
    # 8 legs: 4 per side, each a bone rotating from the thorax
    for side, sx in (("R", -1), ("L", 1)):
        for k in range(4):
            z = -2.2 + k * 0.9
            yaw = (-35 + k * 23) * (1 if sx > 0 else -1)
            o = [0.5 if sx > 0 else -4.5, 1.5, z - 0.25]
            bones.append(bone(f"leg{side}{k}", [sx * 1.2, 2, z], [cube(o, [4, 0.5, 0.5], [16, 4 + k])], parent="body",
                              rotation=[0, yaw, sx * -28]))
    return geo("geometry.spidey.altered_spider", bones, tw=32, th=32, vb=(1, 1, (0, 0.25, 0)))


def symbiote():
    bones = [
        bone("root", [0, 0, 0]),
        bone("blob", [0, 0, 0], [
            cube([-4, 0, -4], [8, 4, 8], [0, 0]),
            cube([-3, 4, -3], [6, 2, 6], [0, 12]),
            cube([-5, 0, -2], [10, 2, 4], [0, 20]),
        ], parent="root"),
    ]
    for k in range(6):
        ang = k * 60
        bones.append(bone(f"tendril{k}", [0, 2, 0], [cube([-0.5, 1.5, 3], [1, 1, 6], [32, 0])], parent="blob", rotation=[-10, ang, 0]))
    bones.append(bone("eyes", [0, 5, -3], [cube([-2.5, 4.2, -3.2], [5, 1.5, 0.3], [32, 8])], parent="blob"))
    return geo("geometry.spidey.symbiote", bones, tw=64, th=32, vb=(1.5, 1, (0, 0.4, 0)))


def web_ball():
    bones = [bone("ball", [0, 0, 0], [cube([-2, -2, -2], [4, 4, 4], [0, 0]), cube([-1.5, -2.5, -1.5], [3, 5, 3], [0, 8])])]
    return geo("geometry.spidey.web_ball", bones, tw=16, th=16, vb=(0.5, 0.5, (0, 0, 0)))


def bullet():
    bones = [bone("b", [0, 0, 0], [cube([-0.5, -0.5, -1.5], [1, 1, 3], [0, 0])])]
    return geo("geometry.spidey.bullet", bones, tw=16, th=16, vb=(0.5, 0.5, (0, 0, 0)))


def rift():
    """A jagged, layered tear in reality: a white-hot core, a burning halo, two counter-rotating
    vortex rings and a few chunks of the other world orbiting it. Texture regions (64x64):
    core 0..15 rows, halo 16..31, rings 32..43, debris 44..63."""
    def tear(pts, w0, uv, depth, inflate_w=0.0):
        cubes = []
        for k in range(len(pts) - 1):
            (x0, y0), (x1, y1) = pts[k], pts[k + 1]
            midx = (x0 + x1) / 2
            h = y1 - y0
            ang = math.degrees(math.atan2(x1 - x0, h))
            width = max(1.0, w0 - abs(k - (len(pts) - 2) / 2) * (w0 / len(pts)) * 1.4) + inflate_w
            cubes.append(cube([midx - width / 2, y0, -depth / 2], [width, h + 0.6, depth], uv,
                              rotation=[0, 0, -ang], pivot=[midx, y0 + h / 2, 0]))
        return cubes
    pts = [(0, -16), (2, -11), (-1.5, -6), (2.5, -1), (-1, 5), (1.5, 10), (0, 16)]
    halo_pts = [(0, -19), (3.2, -12), (-2.6, -6), (3.6, 0), (-2.4, 6), (2.8, 12), (0, 19)]
    bones = [
        bone("root", [0, 0, 0]),
        bone("rift", [0, 16, 0], parent="root"),
        bone("tear", [0, 16, 0], [c for c in tear([(x, y + 16) for x, y in pts], 5.0, [0, 0], 0.6)], parent="rift"),
        bone("halo", [0, 16, 0], [c for c in tear([(x, y + 16) for x, y in halo_pts], 9.0, [0, 16], 0.3)],
             parent="rift"),
    ]
    for ring, (radius, n, thick, z) in enumerate(((13.0, 14, 1.2, 0.6), (18.0, 18, 0.9, -0.6))):
        cubes = []
        for k in range(n):
            a = 2 * math.pi * k / n
            x, y = math.cos(a) * radius, 16 + math.sin(a) * radius * 1.25
            seg = 2 * math.pi * radius / n * (0.55 if k % 3 else 0.85)
            cubes.append(cube([x - seg / 2, y - thick / 2, z - 0.15], [seg, thick, 0.3], [0, 32 + ring * 6],
                              rotation=[0, 0, math.degrees(a) + 90], pivot=[x, y, z]))
        bones.append(bone(f"swirl{ring}", [0, 16, 0], cubes, parent="rift"))
    debris = []
    for k in range(7):
        a = 2 * math.pi * k / 7 + 0.4
        r = 11 + (k % 3) * 4
        x, y = math.cos(a) * r, 16 + math.sin(a) * r * 1.2
        sz = 1.2 + (k % 3) * 0.7
        debris.append(cube([x - sz / 2, y - sz / 2, -sz / 2 + (k % 2) * 1.5], [sz, sz, sz], [0, 44 + (k % 3) * 6],
                           rotation=[k * 23 % 90, k * 37 % 90, k * 11 % 90], pivot=[x, y, 0]))
    bones.append(bone("debris", [0, 16, 0], debris, parent="rift"))
    return geo("geometry.spidey.rift", bones, tw=64, th=64, vb=(5, 5, (0, 1, 0)))


# ---------------------------------------------------------------------------
# Hand-held gear. Bones named like the player's (body, rightArm, leftArm) follow the player's
# own skeleton, so wrist shooters sit on BOTH real wrists and claws come out of BOTH fists.
# Every visible part lives in a child bone (gearR / gearL) so attachable animations can hide it
# in first person without fighting the bone matching.

def _gear(identifier, right, left, tw=32, th=32):
    bones = [
        bone("waist", [0, 12, 0]),
        bone("body", [0, 24, 0], parent="waist"),
        bone("rightArm", [-5, 22, 0], parent="body"),
        bone("gearR", [-5, 22, 0], right, parent="rightArm"),
        bone("leftArm", [5, 22, 0], parent="body"),
        bone("gearL", [5, 22, 0], left, parent="leftArm"),
    ]
    return geo(identifier, bones, tw=tw, th=th, vb=(2, 2.5, (0, 1.25, 0)))


def _mirror(cubes):
    out = []
    for c in cubes:
        m = dict(c)
        m["origin"] = [round(-(c["origin"][0] + c["size"][0]), 4)] + c["origin"][1:]
        if "rotation" in c:
            m["rotation"] = [c["rotation"][0], -c["rotation"][1], -c["rotation"][2]]
            m["pivot"] = [-c["pivot"][0]] + c["pivot"][1:]
        m["mirror"] = True
        out.append(m)
    return out


def wrist_shooters():
    """Mechanical web shooters strapped around both wrists (palm-side nozzle, like the films)."""
    ARM = SUIT_INFLATE["arm"]
    band = ARM + 0.22
    right = [
        cube([-8, 12.9, -2], [4, 2.6, 4], [0, 0], band),                    # wrist band
        cube([-8, 15.3, -2], [4, 0.35, 4], [0, 8], band + 0.12),            # upper rim
        cube([-8, 12.7, -2], [4, 0.35, 4], [0, 8], band + 0.12),            # lower rim
        # the launcher sits on the front of the wrist: the inner side faces the hip and anything
        # there would poke through the torso as soon as the arm moves
        cube([-7.15, 12.95, -2 - band - 0.95], [2.3, 2.3, 0.95], [0, 14]),  # launcher housing (front)
        cube([-6.4, 13.7, -2 - band - 1.45], [0.8, 0.8, 0.5], [12, 14]),    # nozzle
        cube([-8 - band - 0.25, 13.5, -0.7], [0.3, 1.5, 1.4], [18, 14]),    # status light (outer side)
        cube([-6.6, 12.9, 2 + band - 0.03], [1.2, 2.6, 0.25], [24, 14]),    # web cartridge (back)
    ]
    return _gear("geometry.spidey.wrist_shooters", right, _mirror(right))


def claws():
    """Three adamantium blades from each fist: thick base, tapered blade and a sharp point."""
    right = []
    for k, z in enumerate((-1.3, 0.0, 1.3)):
        x = -6.3
        tilt = [8, 0, -3 + k * 3]
        piv = [x, 12, z]
        for (y0, y1, w, d, uv) in ((11.2, 13.5, 0.9, 0.42, [0, 0]),   # base inside the fist
                                   (4.2, 11.2, 0.72, 0.32, [4, 0]),   # blade
                                   (1.9, 4.2, 0.5, 0.3, [8, 0]),      # taper
                                   (0.6, 1.9, 0.26, 0.26, [12, 0])):  # point
            right.append(cube([x - w / 2, y0, z - d / 2], [w, y1 - y0, d], uv, rotation=tilt, pivot=piv))
        # bright cutting edge on the outer side of each blade
        right.append(cube([x - 0.48, 3.4, z - 0.05], [0.12, 7.6, 0.1], [16, 0], rotation=tilt, pivot=piv))
    return _gear("geometry.spidey.claws", right, _mirror(right))


def katana():
    """A katana in the right hand: wrapped grip through the fist, round guard, curved blade."""
    y, x = 12.4, -6.0
    c = [
        cube([x - 0.55, y - 0.55, -1.8], [1.1, 1.1, 5.4], [0, 0]),          # grip (tsuka)
        cube([x - 0.7, y - 0.7, 3.6], [1.4, 1.4, 0.6], [0, 8]),             # pommel
        cube([x - 1.4, y - 1.4, -2.4], [2.8, 2.8, 0.6], [0, 12]),           # guard (tsuba)
        cube([x - 0.45, y - 0.6, -3.0], [0.9, 1.2, 0.6], [12, 8]),          # collar (habaki)
        cube([x - 0.2, y - 0.62, -13.0], [0.4, 1.15, 10.0], [0, 18]),       # blade, straight part
        cube([x - 0.2, y - 0.5, -17.6], [0.4, 1.05, 4.8], [0, 18],
             rotation=[-6, 0, 0], pivot=[x, y, -13.0]),                     # blade, curving up
        cube([x - 0.18, y - 0.1, -19.4], [0.36, 0.6, 2.0], [0, 18],
             rotation=[-14, 0, 0], pivot=[x, y, -17.4]),                    # kissaki (tip)
    ]
    bones = [
        bone("waist", [0, 12, 0]),
        bone("body", [0, 24, 0], parent="waist"),
        bone("rightArm", [-5, 22, 0], parent="body"),
        bone("gearR", [-5, 22, 0], c, parent="rightArm"),
    ]
    return geo("geometry.spidey.katana", bones, tw=32, th=32, vb=(2, 2.5, (0, 1.25, 0)))


def phone():
    c = [
        cube([-4.2, 9.6, -1.6], [0.5, 3.6, 2.2], [0, 0]),     # handset
        cube([-3.75, 9.9, -1.35], [0.08, 3.0, 1.7], [0, 8]),  # screen
    ]
    return _gear("geometry.spidey.phone", c, [], tw=16, th=16)


def empty():
    """Ability items (organic webs, gadgets, symbiote powers) render nothing in the hand."""
    return geo("geometry.spidey.empty", [bone("root", [0, 0, 0])], tw=16, th=16, vb=(0.1, 0.1, (0, 0, 0)))


def core():
    bones = [
        bone("root", [0, 0, 0]),
        bone("crystal", [0, 16, 0], [
            cube([-4, 12, -4], [8, 8, 8], [0, 0], rotation=[45, 0, 45], pivot=[0, 16, 0]),
            cube([-2.5, 13.5, -2.5], [5, 5, 5], [0, 16], inflate=0.5),
        ], parent="root"),
        bone("ring", [0, 16, 0], [
            cube([-9, 15.5, -9], [18, 1, 1], [0, 28]),
            cube([-9, 15.5, 8], [18, 1, 1], [0, 28]),
            cube([-9, 15.5, -8], [1, 1, 16], [0, 30]),
            cube([8, 15.5, -8], [1, 1, 16], [0, 30]),
        ], parent="root"),
    ]
    for k in range(4):
        a = math.radians(k * 90 + 45)
        x, z = math.cos(a) * 7, math.sin(a) * 7
        bones.append(bone(f"shard{k}", [0, 16, 0], [cube([x - 1, 18, z - 1], [2, 4, 2], [24, 16], rotation=[0, 45, 0], pivot=[x, 20, z])], parent="ring"))
    return geo("geometry.spidey.core", bones, tw=64, th=64, vb=(3, 3, (0, 1, 0)))


def echo_fragment():
    bones = [
        bone("root", [0, 0, 0]),
        bone("gem", [0, 10, 0], [
            cube([-2, 7, -2], [4, 6, 4], [0, 0], rotation=[0, 45, 0], pivot=[0, 10, 0]),
            cube([-1, 13, -1], [2, 2, 2], [0, 10], rotation=[0, 45, 0], pivot=[0, 10, 0]),
            cube([-1, 5, -1], [2, 2, 2], [0, 10], rotation=[0, 45, 0], pivot=[0, 10, 0]),
        ], parent="root"),
    ]
    return geo("geometry.spidey.echo_fragment", bones, tw=16, th=16, vb=(1, 1.5, (0, 0.6, 0)))


def meteor():
    bones = [bone("rock", [0, 4, 0], [
        cube([-4, 0, -4], [8, 8, 8], [0, 0]),
        cube([-3, -1, -3], [6, 10, 6], [0, 16]),
        cube([-5, 1, -3], [10, 6, 6], [0, 16]),
    ])]
    return geo("geometry.spidey.meteor", bones, tw=32, th=32, vb=(1.5, 1.5, (0, 0.5, 0)))


def planet():
    """A blocky 'other Earth' hanging over the incursion. Per-face UVs map
    each slab onto bands of an equirectangular texture."""
    R = 16
    tw, th = 128, 64
    cubes = []
    n = 12
    for k in range(n):
        y0 = -R + k * (2 * R / n)
        y1 = y0 + 2 * R / n
        ym = (y0 + y1) / 2
        r = math.sqrt(max(0.5, R * R - ym * ym))
        h = y1 - y0
        v = int((1 - (k + 0.5) / n) * (th - 6))
        for (sx, sz) in ((r, r * 0.72), (r * 0.72, r)):
            faces = {}
            for fi, f in enumerate(("north", "east", "south", "west")):
                faces[f] = {"uv": [fi * 32 + (k * 3) % 8, v], "uv_size": [24, 5]}
            faces["up"] = {"uv": [(k * 11) % 100, max(0, v - 4)], "uv_size": [24, 4]}
            faces["down"] = {"uv": [(k * 13) % 100, min(th - 5, v + 2)], "uv_size": [24, 4]}
            cubes.append({"origin": [round(-sx, 3), round(y0, 3), round(-sz, 3)],
                          "size": [round(2 * sx, 3), round(h, 3), round(2 * sz, 3)], "uv": faces})
    bones = [bone("root", [0, 0, 0]), bone("globe", [0, 0, 0], cubes, parent="root")]
    return geo("geometry.spidey.planet", bones, tw=tw, th=th, vb=(64, 64, (0, 0, 0)))


# ---------------------------------------------------------------------------
# Web rope / tendril / zap line: one block long along -Z (the way a model's face points). The client
# animation turns it toward the far end and stretches it to length.
# A line attached to a player starts on their body: one rope bone per start point (right, up,
# forward in blocks, matching FROM in src/lines.ts). Bone 0 starts at the entity itself.
LINE_STARTS = [(0, 0, 0), (0.42, 2.05, 0.2), (-0.42, 2.05, 0.2), (0.36, 1.32, 0.7), (-0.36, 1.32, 0.7),
               (0, 1.3, -0.25), (0, 1.2, 0.2)]


# Effects attached to a player ride an anchor that sits on the player's left shoulder (0.4 left,
# 1.42 up, 0.1 back from the feet, measured on a server). Riders don't turn with the player, so
# each attached model has an "align" bone that the animation turns to the player's body yaw, and
# everything under it is moved by this offset (model px: +X is left, +Z is back) to the feet.
SHOULDER = (6.4, 22.72, 1.6)


def at_feet(x, y, z):
    return [x - SHOULDER[0], y - SHOULDER[1], z - SHOULDER[2]]


def web_line():
    # bone "rope" is a free line (it starts at the entity); rope1..6 start on the player's body
    bones = [bone("rope", [0, 0, 0], [cube([-0.5, -0.5, -16], [1, 1, 16], [0, 0])]),
             bone("align", [0, 0, 0])]
    for i, (r, u, f) in enumerate(LINE_STARTS):
        if i == 0:
            continue
        px, py, pz = at_feet(-r * 16, u * 16, -f * 16)      # the right side is -X, forward is -Z
        bones.append(bone(f"rope{i}", [px, py, pz], [cube([px - 0.5, py - 0.5, pz - 16], [1, 1, 16], [0, 0])],
                          parent="align"))
    return geo("geometry.spidey.web_line", bones, tw=64, th=32, vb=(170, 170, (0, 0, 0)))


def spider_drone():
    """Palm-sized robot spider that hovers next to you and zaps enemies."""
    # mounted drones sit on the player's shoulder anchor: content is moved to the feet (see SHOULDER)
    o = lambda x, y, z: at_feet(x, y, z)
    oc = lambda origin, size, uv: cube(o(*origin), size, uv)
    bones = [
        bone("align", [0, 0, 0]),
        bone("root", o(0, 6, 0), parent="align"),
        bone("body", o(0, 6, 0), [
            oc([-3, 4, -1], [6, 4, 7], [0, 0]),          # abdomen
            oc([-2.5, 4.5, -4], [5, 3, 3], [0, 11]),     # head
            oc([-1.5, 3, 0], [3, 1, 3], [16, 11]),       # thruster
            oc([-0.5, 8, 1], [1, 2, 1], [26, 0]),        # antenna
        ], parent="root"),
        bone("eyes", o(0, 6, -4), [oc([-2, 5.5, -4.2], [4, 1, 0.2], [24, 4])], parent="body"),
    ]
    for side, sx in (("l", 1), ("r", -1)):
        for k in range(4):
            z = -2.5 + k * 2.2
            name = f"leg_{side}{k}"
            bones.append(bone(name, o(sx * 3, 6, z), [
                oc([sx * 3 if sx > 0 else sx * 3 - 5, 5.5, z - 0.5], [5, 1, 1], [0, 20]),
            ], parent="body", rotation=[0, (k - 1.5) * 14 * sx, sx * 28]))
    return geo("geometry.spidey.spider_drone", bones, tw=32, th=32, vb=(6, 6, (0, 0, 0)))


def web_shield():
    """A dome of webbing around the player: three rings of twelve panels curving in, and a cap."""
    face = lambda: {"north": {"uv": [0, 0], "uv_size": [32, 32]}, "south": {"uv": [0, 0], "uv_size": [32, 32]}}
    cap = lambda: {"up": {"uv": [0, 0], "uv_size": [32, 32]}, "down": {"uv": [0, 0], "uv_size": [32, 32]}}
    bones = [bone("align", [0, 0, 0]), bone("root", at_feet(0, 0, 0), parent="align")]
    # ring 0 upright, ring 1 and 2 lean inward (a negative x rotation tips a front panel's top toward the centre)
    rings = [(0.0, -26.0, 14.0, 22.0, 0.0), (22.0, -26.0, 12.0, 14.0, -40.0), (32.72, -17.0, 8.0, 13.0, -72.0)]
    for k in range(12):
        cubes = []
        for (y, z, w, h, tilt) in rings:
            c = cube(at_feet(-w / 2, y, z), [w, h, 0], face(), rotation=[tilt, 0, 0] if tilt else None,
                     pivot=at_feet(0, y, z) if tilt else None)
            cubes.append(c)
        bones.append(bone(f"panel{k}", at_feet(0, 0, 0), cubes, parent="root", rotation=[0, k * 30, 0] if k else None))
    bones.append(bone("cap", at_feet(0, 36.74, 0), [cube(at_feet(-5, 36.74, -5), [10, 0, 10], cap())], parent="root"))
    return geo("geometry.spidey.web_shield", bones, tw=32, th=32, vb=(6, 6, (0, 0, 0)))


# Symbiote tendrils on the player's back (Venom Rage) and the spikes of the Symbiote Explosion.
# The entity rides on the player, so the model moves and turns with them like part of the suit.
SYM_TENDRILS = [(-2.3, 22.5, 1), (2.3, 22.5, 1), (-1.7, 17.0, 0), (1.7, 17.0, 0), (0.0, 20.0, 2)]
SYM_SEG = [(2.6, 5.0), (2.2, 5.0), (1.8, 4.6), (1.4, 4.2), (1.0, 4.0), (0.6, 3.4)]
SYM_SPIKES = 16


def sym_aura():
    o = at_feet
    bones = [bone("align", [0, 0, 0]), bone("root", o(0, 0, 0), parent="align"),
             bone("spine", o(0, 20, 2.6), parent="root")]
    bones[2]["locators"] = {"back": o(0, 20, 3)}
    for i, (x, y, _kind) in enumerate(SYM_TENDRILS):
        z = 2.4
        parent = "spine"
        for j, (w, ln) in enumerate(SYM_SEG):
            name = f"t{i}_{j}"
            bones.append(bone(name, o(x, y, z), [cube(o(x - w / 2, y - w / 2, z), [w, w, ln], [0, j * 5])], parent=parent))
            parent = name
            z += ln
        # a hooked claw on the tip
        bones.append(bone(f"t{i}_tip", o(x, y, z), [cube(o(x - 0.3, y - 0.3, z), [0.6, 0.6, 3.2], [24, 0],
                                                         rotation=[25, 0, 0], pivot=o(x, y, z))], parent=parent))
    bones.append(bone("burst", o(0, 18, 0), parent="root"))
    for k in range(SYM_SPIKES):
        elev = (-25, 5, 30, -5)[k % 4]
        bones.append(bone(f"spike{k}", o(0, 18, 0), [
            cube(o(-1.1, 16.9, 1.5), [2.2, 2.2, 10], [32, 0]),
            cube(o(-0.6, 17.4, 11.5), [1.2, 1.2, 9], [32, 12]),
            cube(o(-0.25, 17.75, 20.5), [0.5, 0.5, 5], [32, 22]),
        ], parent="burst", rotation=[elev, k * 360 / SYM_SPIKES, 0]))
    return geo("geometry.spidey.sym_aura", bones, tw=64, th=32, vb=(8, 8, (0, 0, 0)))


ALL = {
    "suit_head": lambda: suit_piece("head"),
    "suit_chest": lambda: suit_piece("chest"),
    "suit_legs": lambda: suit_piece("legs"),
    "suit_feet": lambda: suit_piece("feet"),
    "wolverine": wolverine,
    "deadpool": deadpool,
    "venom": venom,
    "web_ball": web_ball,
    "bullet": bullet,
    "rift": rift,
    "core": core,
    "echo_fragment": echo_fragment,
    "meteor": meteor,
    "planet": planet,
    "wrist_shooters": wrist_shooters,
    "claws": claws,
    "katana": katana,
    "phone": phone,
    "empty": empty,
    "web_line": web_line,
    "spider_drone": spider_drone,
    "web_shield": web_shield,
    "sym_aura": sym_aura,
}


def write_all(outdir):
    import json
    import os
    os.makedirs(outdir, exist_ok=True)
    for name, fn in ALL.items():
        g = fn()
        with open(os.path.join(outdir, f"{name}.geo.json"), "w") as f:
            json.dump({"format_version": "1.16.0", "minecraft:geometry": [g]}, f, indent=1)
