#!/usr/bin/env python3
"""The two portals: Sonic.exe's rift and Xoniezer's gateway.

Writes models + textures (high resolution, painted procedurally), their animations and
their particles:
  models/entity/sonicexe_rift_portal.geo.json   textures/entity/rift_portal.png
  models/entity/sonicexe_x_gateway.geo.json     textures/entity/x_gateway.png
  animations/sonicexe_portals.animation.json
  particles/rift_swirl, rift_sparks, rift_flash, void_swirl, gate_spray + textures/particle/sonicexe_glow.png

Sonic.exe's rift: a tear in the world that burns. A soft halo, two crackling flame rings
spinning against each other, a fast black-red vortex with a white-hot core, glitch lines,
his red eyes looking out from inside, obsidian shards orbiting it and a scorched, cracked
patch of ground under it. It tears open with an elastic snap.

Xoniezer's gateway: a mouth. A pulsing flesh ring with real fangs pointing in, a swirling
void with a bloodshot eye that darts around and blinks, tentacles writhing out of the rim,
his puppet strings stretching out from it, drool hanging off the bottom lip and a pool of
blood under it.
"""
import json
import math
import os
import random

from PIL import Image

from modelkit import Model, write_geo, save, lerp, clamp

HERE = os.path.dirname(os.path.abspath(__file__))
RP = os.path.join(os.path.dirname(HERE), "packs", "SonicEXE_RP")
TEX = os.path.join(RP, "textures")
GEO = os.path.join(RP, "models", "entity")
LT = "query.life_time"
AT = "query.anim_time"


# ----------------------------------------------------------------- noise
def _h(ix, iy, s):
    v = ((ix * 73856093) ^ (iy * 19349663) ^ (s * 83492791)) & 0xFFFFFFFF
    v = (v * 2654435761) & 0xFFFFFFFF
    return v / 4294967296.0


def vnoise(x, y, s):
    ix, iy = math.floor(x), math.floor(y)
    fx, fy = x - ix, y - iy
    sx, sy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a, b = _h(ix, iy, s), _h(ix + 1, iy, s)
    c, d = _h(ix, iy + 1, s), _h(ix + 1, iy + 1, s)
    return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy


def fbm(x, y, s, octaves=4):
    v, amp, f, tot = 0.0, 0.5, 1.0, 0.0
    for o in range(octaves):
        v += vnoise(x * f, y * f, s + o * 17) * amp
        tot += amp
        amp *= 0.5
        f *= 2.0
    return v / tot


def smooth(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def rgba(c, a):
    return (clamp(c[0]), clamp(c[1]), clamp(c[2]), clamp(a))


CLEAR = (0, 0, 0, 0)


def paint_plane(M, c, fn, faces=("front", "back")):
    """fn(u, v) with u, v in [-1, 1] (v up) -> RGBA."""
    for face in faces:
        flip = face == "back"

        def f(px, py, fw, fh, flip=flip):
            u = (px + 0.5) / fw * 2 - 1
            v = 1 - (py + 0.5) / fh * 2
            col = fn(-u if flip else u, v)
            return col if col and col[3] > 6 else CLEAR
        M.paint(c, face, f)


def paint_top(M, c, fn):
    def f(px, py, fw, fh):
        col = fn((px + 0.5) / fw * 2 - 1, (py + 0.5) / fh * 2 - 1)
        return col if col and col[3] > 6 else CLEAR
    M.paint(c, "top", f)
    M.paint(c, "bottom", lambda px, py, fw, fh: CLEAR)


def paint_solid(M, c, base, edge, glow_a=200, seed=1):
    r = random.Random(seed)
    for face in ("right", "front", "left", "back", "top", "bottom"):
        def f(px, py, fw, fh):
            e = px == 0 or py == 0 or px == fw - 1 or py == fh - 1
            if e and r.random() < 0.7:
                return rgba(edge, glow_a)
            k = 0.85 + r.random() * 0.3
            return rgba((base[0] * k, base[1] * k, base[2] * k), 255)
        M.paint(c, face, f)


def polar(u, v):
    return math.hypot(u, v), math.atan2(v, u)


# ======================================================================
# Sonic.exe's rift
# ======================================================================
def rift_portal():
    M = Model("geometry.sonicexe_rift_portal", 256, 256, scale=2, seed=6, bounds=(7, 7, (0, 2, 0)))
    root = M.bone("root", None, [0, 0, 0])
    ground = M.bone("ground", root, [0, 0.15, 0])
    M.cube(ground, [-32, 0.15, -32], [64, 0, 64], "ground", tag="ground")
    face = M.bone("face", root, [0, 32, 0])
    layers = [("halo", 72, 84, 1.2), ("ring_out", 56, 68, 0.6), ("ring_in", 46, 56, 0.2), ("vortex", 40, 48, -0.2), ("core", 16, 20, -0.6)]
    for name, w, h, z in layers:
        b = M.bone(name, face, [0, 32, 0])
        M.cube(b, [-w / 2, 32 - h / 2, z], [w, h, 0], name, tag=name)
    eyes = M.bone("eyes", face, [0, 33, -0.8])
    M.cube(eyes, [-8, 31, -0.8], [16, 5, 0], "eyes", tag="eyes")
    for k, y in enumerate((24, 37, 44)):
        b = M.bone(f"glitch{k}", face, [0, y, -1.1])
        M.cube(b, [-25, y, -1.1 - k * 0.1], [50, 2, 0], "glitch", tag="glitch")
    shards = M.bone("shards", root, [0, 32, 0])
    for k in range(7):
        ang = k / 7 * math.tau
        rr = 30 + (k % 3) * 4
        sx, sz, sy = math.cos(ang) * rr, math.sin(ang) * rr, 32 + math.sin(ang * 2) * 14
        b = M.bone(f"shard{k}", shards, [sx, sy, sz])
        size = [[2, 4, 2], [3, 3, 3], [1, 5, 1], [2, 3, 2]][k % 4]
        M.cube(b, [sx - size[0] / 2, sy - size[1] / 2, sz - size[2] / 2], size, "shard", rotation=[25 * k, 40 * k, 15], pivot=[sx, sy, sz], tag="shard")
    M.pack()

    def halo(u, v):
        r, _ = polar(u, v)
        if r > 1:
            return CLEAR
        return rgba(lerp((255, 200, 130), (210, 40, 8), r), (1 - r) ** 1.7 * 150)

    def ring_out(u, v):
        r, th = polar(u, v)
        flame = 0.09 * abs(math.sin(th * 7 + 1.3)) + 0.07 * fbm(th * 2.5 + 7, r * 3, 11) + 0.04 * abs(math.sin(th * 19))
        r_in, r_out = 0.60, 0.84 + flame
        if not r_in <= r <= r_out:
            return CLEAR
        t = (r - r_in) / (r_out - r_in)
        if t < 0.25:
            col = lerp((255, 246, 210), (255, 150, 40), t / 0.25)
        elif t < 0.65:
            col = lerp((255, 150, 40), (190, 26, 4), (t - 0.25) / 0.4)
        else:
            col = lerp((190, 26, 4), (60, 0, 0), (t - 0.65) / 0.35)
        if fbm(u * 7 + 3, v * 7, 21) > 0.63:  # cracks of black in the fire
            col = lerp(col, (20, 0, 0), 0.75)
        a = 235 * (1 - smooth(0.8, 1.0, t)) * smooth(0.0, 0.06, t)
        return rgba(col, a)

    def ring_in(u, v):
        r, th = polar(u, v)
        if not 0.70 <= r <= 0.97:
            return CLEAR
        t = (r - 0.70) / 0.27
        col = lerp((120, 6, 2), (40, 0, 0), t)
        a = 220
        bolt = abs(math.sin(th * 13 + fbm(th * 3, r * 4, 31) * 7))
        if bolt < 0.09:  # lightning crawling around the rim
            col, a = (255, 248, 210), 230
        elif fbm(u * 9, v * 9, 33) > 0.66:
            col = (255, 110, 30)
        return rgba(col, a * (1 - smooth(0.85, 1.0, t)))

    def vortex(u, v):
        r, th = polar(u, v)
        if r > 0.96:
            return CLEAR
        phase = 3 * th + 9.5 * math.log(r + 0.05)
        arms = (math.sin(phase) + 1) / 2
        hot = lerp((255, 120, 24), (130, 8, 2), min(1.0, r / 0.7))
        col = lerp(hot, (14, 0, 0), smooth(0.45, 0.75, arms))
        return rgba(col, 255 * (1 - smooth(0.82, 0.96, r)))

    def core(u, v):
        r, _ = polar(u, v)
        if r > 1:
            return CLEAR
        col = lerp((255, 255, 240), (255, 170, 60), smooth(0.0, 0.7, r))
        return rgba(col, 220 * (1 - r) ** 0.8)

    def eyes_fn(u, v):
        # two of his eyes inside the rift: black sclera, glowing red pupils
        for cx in (-0.5, 0.5):
            x = (u - cx) / 0.42
            if abs(x) <= 1 and abs(v) <= (1 - x * x) ** 0.6 * 0.95:
                if abs(x) < 0.32 and abs(v) < 0.55:
                    return (255, 36, 24, 190)
                return (0, 0, 0, 255)
        return CLEAR

    r_ = random.Random(77)
    bars = [(r_.uniform(-1, 1), r_.uniform(0.05, 0.4), r_.choice([(255, 30, 30), (40, 255, 255), (255, 255, 255)])) for _ in range(14)]

    def glitch(u, v):
        for (x0, w, col) in bars:
            if x0 <= u <= x0 + w:
                return rgba(col, 150)
        return CLEAR

    def ground_fn(u, v):
        r, th = polar(u, v)
        edge = 0.92 + 0.08 * fbm(th * 3, 1, 41)
        if r > edge:
            return CLEAR
        ridge = abs(fbm(u * 5, v * 5, 43) - 0.5)
        if ridge < 0.035 + 0.02 * (1 - r):  # glowing cracks
            return rgba(lerp((255, 200, 80), (220, 50, 10), r), 190)
        col = lerp((26, 10, 6), (50, 24, 14), fbm(u * 8, v * 8, 45))
        return rgba(col, 225 * (1 - smooth(0.7, edge, r)))

    painters = {"halo": halo, "ring_out": ring_out, "ring_in": ring_in, "vortex": vortex, "core": core, "eyes": eyes_fn, "glitch": glitch}
    for k, c in enumerate(M.cubes):
        if c.mat in painters:
            paint_plane(M, c, painters[c.mat])
        elif c.mat == "ground":
            paint_top(M, c, ground_fn)
        elif c.mat == "shard":
            paint_solid(M, c, (18, 8, 26), (255, 60, 20), 190, seed=k)
    save(M.img, os.path.join(TEX, "entity", "rift_portal.png"))
    write_geo(os.path.join(GEO, "sonicexe_rift_portal.geo.json"), [M.geometry()])

    elastic = f"(1.0 - math.exp(-5.0 * {AT}) * math.cos({AT} * 760.0))"
    pulse = f"(1.0 + math.sin({LT} * 220.0) * 0.04)"
    anim = {
        "face": {"rotation": [0.0, "query.target_y_rotation", 0.0],
                 "scale": [f"{elastic} * {pulse}", f"{elastic} * (1.0 + math.cos({LT} * 180.0) * 0.04)", 1.0]},
        "halo": {"rotation": [0.0, 0.0, f"{LT} * 12.0"], "scale": f"1.0 + math.sin({LT} * 150.0) * 0.09"},
        "ring_out": {"rotation": [0.0, 0.0, f"{LT} * 38.0"], "scale": "1.0 + math.random(-0.02, 0.02)"},
        "ring_in": {"rotation": [0.0, 0.0, f"-{LT} * 64.0"]},
        "vortex": {"rotation": [0.0, 0.0, f"{LT} * 170.0"]},
        "core": {"rotation": [0.0, 0.0, f"-{LT} * 220.0"], "scale": f"1.0 + math.sin({LT} * 600.0) * 0.16"},
        # his eyes open inside it after a moment, blink, and drift
        "eyes": {"scale": [f"({AT} > 1.6) ? 1.0 : 0.0", f"(math.mod({LT}, 3.7) < 0.15) ? 0.1 : 1.0", 1.0],
                 "position": [f"math.sin({LT} * 40.0) * 2.0", f"math.cos({LT} * 33.0) * 1.0", 0.0]},
        "shards": {"rotation": [0.0, f"{LT} * 42.0", 0.0], "scale": f"math.min(1.0, {AT} * 1.2)"},
        "ground": {"rotation": [0.0, f"-{LT} * 8.0", 0.0], "scale": [f"math.min(1.0, {AT} * 0.8)", 1.0, f"math.min(1.0, {AT} * 0.8)"]},
    }
    for k in range(3):
        anim[f"glitch{k}"] = {"scale": [f"(math.random(0.0, 1.0) > 0.72) ? math.random(0.3, 1.3) : 0.0", 1.0, 1.0],
                              "position": ["math.random(-6.0, 6.0)", 0.0, 0.0]}
    for k in range(7):
        anim[f"shard{k}"] = {"rotation": [f"{LT} * {60 + k * 13}.0", f"{LT} * {40 + k * 9}.0", 0.0],
                             "position": [0.0, f"math.sin({LT} * 90.0 + {k * 51}.0) * 2.0", 0.0]}
    return {"loop": True, "animation_length": 120, "bones": anim}


# ======================================================================
# Xoniezer's gateway
# ======================================================================
def x_gateway():
    M = Model("geometry.sonicexe_x_gateway", 256, 320, scale=2, seed=9, bounds=(7, 7, (0, 2, 0)))
    root = M.bone("root", None, [0, 0, 0])
    ground = M.bone("ground", root, [0, 0.15, 0])
    M.cube(ground, [-28, 0.15, -28], [56, 0, 56], "pool", tag="pool")
    face = M.bone("face", root, [0, 36, 0])
    for name, w, h, z in [("halo", 76, 90, 1.4), ("flesh", 58, 74, 0.2), ("void", 38, 50, 0.8)]:
        b = M.bone(name, face, [0, 36, 0])
        M.cube(b, [-w / 2, 36 - h / 2, z], [w, h, 0], name, tag=name)
    # the eye in the dark
    eye = M.bone("eye", face, [0, 36, 0.4])
    M.cube(eye, [-11, 30, 0.4], [22, 12, 0], "sclera", tag="sclera")
    iris = M.bone("iris", eye, [0, 36, 0.3])
    M.cube(iris, [-5, 31, 0.3], [10, 10, 0], "iris", tag="iris")
    pupil = M.bone("pupil", iris, [0, 36, 0.2])
    M.cube(pupil, [-1, 35, 0.2], [2, 2, 0], "pupil", tag="pupil")
    lid = M.bone("lid", eye, [0, 42, 0.1])
    M.cube(lid, [-12, 36, 0.1], [24, 7, 0], "lid", tag="lid")
    # fangs around the inner rim, pointing in
    fangs = M.bone("fangs", face, [0, 36, 0])
    rx, ry = 18.5, 24.0
    for k in range(14):
        th = k / 14 * math.tau
        px, py = math.cos(th) * rx, 36 + math.sin(th) * ry
        long = 6 if k % 2 == 0 else 4
        M.cube(fangs, [px - 1, py - long / 2, -0.8], [2, long, 2], "fang",
               rotation=[0, 0, 90 - math.degrees(th)], pivot=[px, py, 0], tag="fang")
    # tentacles writhing out of the rim toward you
    for k, th_deg in enumerate((25, 75, 125, 200, 250, 320)):
        th = math.radians(th_deg)
        px, py = math.cos(th) * 25, 36 + math.sin(th) * 32
        parent = face
        z = -0.5
        for i, (w, ln) in enumerate([(3, 4), (2, 4), (2, 4), (1, 4)]):
            rot = [-35 * math.sin(th), 35 * math.cos(th), 0] if i == 0 else [10, 0, 0]
            b = M.bone(f"tent{k}_s{i}", parent, [px, py, z], rot)
            M.cube(b, [px - w / 2, py - w / 2, z - ln], [w, w, ln], "tent", tag=f"t{i}")
            parent = b
            z -= ln
    # puppet strings stretching away from it in every direction
    for k in range(10):
        th = k / 10 * math.tau + 0.2
        px, py = math.cos(th) * 27, 36 + math.sin(th) * 35
        b = M.bone(f"string{k}", face, [px, py, 0.5])
        M.cube(b, [px, py - 0.5, 0.5], [40, 1, 0], "string", rotation=[0, 0, -math.degrees(th)], pivot=[px, py, 0.5], tag="string")
    # drool hanging off the bottom lip
    for k, x in enumerate((-9, -3, 4, 10)):
        b = M.bone(f"drool{k}", face, [x, 36 - 30, -0.4])
        M.cube(b, [x, 36 - 30 - 12, -0.4], [1, 12, 0], "drool", tag="drool")
    M.pack()

    def halo(u, v):
        r, _ = polar(u, v)
        if r > 1:
            return CLEAR
        return rgba(lerp((190, 90, 255), (60, 0, 90), r), (1 - r) ** 1.6 * 150)

    def flesh(u, v):
        r, th = polar(u, v)
        wob = 0.05 * math.sin(th * 9 + 1.3) + 0.03 * fbm(th * 2, 0, 51)
        if not 0.52 + wob < r < 0.98 + wob:
            return CLEAR
        t = (r - 0.52 - wob) / 0.46
        col = lerp((176, 58, 70), (62, 6, 16), t)
        n = fbm(u * 6, v * 6, 53)
        col = lerp(col, (120, 20, 34), n * 0.5)
        if abs(math.sin(th * 23 + n * 9)) < 0.07 or abs(fbm(u * 4 + 5, v * 4, 55) - 0.5) < 0.025:
            col = (38, 0, 8)  # veins
        if fbm(u * 12, v * 12, 57) > 0.78:
            col = (230, 140, 150)  # wet shine
        if t < 0.08:
            col = (24, 0, 6)  # dark lip on the inside edge
        return rgba(col, 240)

    def void(u, v):
        r, th = polar(u, v)
        if r > 0.98:
            return CLEAR
        phase = 2 * th - 8 * math.log(r + 0.05)
        arms = (math.sin(phase) + 1) / 2
        col = lerp((4, 0, 8), (70, 20, 110), smooth(0.7, 1.0, arms) * (0.4 + 0.6 * r))
        return rgba(col, 255)

    def sclera(u, v):
        if (u / 1.0) ** 2 + (v / 0.95) ** 2 > 1:
            return CLEAR
        r, th = polar(u, v)
        col = (226, 214, 206)
        if abs(math.sin(th * 11 + fbm(u * 5, v * 5, 61) * 6)) < 0.08 and r > 0.35:
            col = (190, 20, 26)  # bloodshot
        return rgba(lerp(col, (120, 70, 70), smooth(0.7, 1.0, r)), 235)

    def iris(u, v):
        r, th = polar(u, v)
        if r > 1:
            return CLEAR
        col = lerp((120, 30, 200), (40, 0, 70), r)
        if abs(math.sin(th * 18)) < 0.15:
            col = lerp(col, (200, 120, 255), 0.4)
        return rgba(col if r > 0.3 else (2, 0, 4), 245)

    def pupil(u, v):
        return (255, 255, 255, 200) if max(abs(u), abs(v)) < 1 else CLEAR

    def lid(u, v):
        col = lerp((40, 10, 30), (110, 40, 60), (v + 1) / 2)
        return rgba(col, 255)

    def string(u, v):
        return rgba(lerp((220, 190, 255), (120, 60, 180), (u + 1) / 2), 180 * (1 - smooth(0.6, 1.0, u)))

    def drool(u, v):
        return rgba(lerp((140, 10, 20), (200, 160, 170), (1 - v) / 2 * 0.4), 200 * (1 - smooth(0.7, 1.0, -v)))

    def pool(u, v):
        r, th = polar(u, v)
        edge = 0.8 + 0.18 * fbm(th * 2.5, 3, 71)
        if r > edge:
            return CLEAR
        col = lerp((96, 0, 8), (40, 0, 4), fbm(u * 6, v * 6, 73))
        if fbm(u * 10, v * 10, 75) > 0.68:
            col = (170, 30, 40)
        return rgba(col, 235)

    painters = {"halo": halo, "flesh": flesh, "void": void, "sclera": sclera, "iris": iris, "pupil": pupil, "lid": lid,
                "string": string, "drool": drool}
    for k, c in enumerate(M.cubes):
        if c.mat in painters:
            paint_plane(M, c, painters[c.mat])
        elif c.mat == "pool":
            paint_top(M, c, pool)
        elif c.mat == "fang":
            paint_solid(M, c, (232, 222, 200), (150, 10, 16), 255, seed=k)
        elif c.mat == "tent":
            paint_solid(M, c, (44, 16, 66), (120, 30, 60), 255, seed=k)
    save(M.img, os.path.join(TEX, "entity", "x_gateway.png"))
    write_geo(os.path.join(GEO, "sonicexe_x_gateway.geo.json"), [M.geometry()])

    elastic = f"(1.0 - math.exp(-4.0 * {AT}) * math.cos({AT} * 640.0))"
    anim = {
        "face": {"rotation": [0.0, "query.target_y_rotation", 0.0],
                 "scale": [f"{elastic} * (1.0 + math.sin({LT} * 90.0) * 0.06)", f"{elastic} * (1.0 + math.sin({LT} * 90.0 + 40.0) * 0.08)", 1.0]},
        "halo": {"scale": f"1.0 + math.sin({LT} * 120.0) * 0.1"},
        "flesh": {"scale": [f"1.0 + math.sin({LT} * 180.0) * 0.03", f"1.0 + math.sin({LT} * 180.0 + 90.0) * 0.04", 1.0]},
        "void": {"rotation": [0.0, 0.0, f"{LT} * 60.0"]},
        "fangs": {"rotation": [0.0, 0.0, f"-{LT} * 10.0"], "scale": f"1.0 + math.sin({LT} * 600.0) * 0.025"},
        # the eye darts around, then stares; blinks now and then
        "iris": {"position": [f"(math.mod({LT}, 2.3) < 0.5) ? math.random(-4.0, 4.0) : math.sin({LT} * 20.0) * 1.5",
                              f"(math.mod({LT}, 2.3) < 0.5) ? math.random(-2.0, 2.0) : 0.0", 0.0]},
        "pupil": {"scale": f"0.8 + math.sin({LT} * 50.0) * 0.3"},
        "lid": {"scale": [1.0, f"(math.mod({LT}, 4.1) < 0.18) ? 1.0 : 0.0", 1.0]},
        "ground": {"scale": [f"math.min(1.0, {AT} * 0.7)", 1.0, f"math.min(1.0, {AT} * 0.7)"]},
    }
    for k in range(6):
        anim[f"tent{k}_s0"] = {"rotation": [f"math.sin({LT} * 150.0 + {k * 60}.0) * 16.0", f"math.cos({LT} * 120.0 + {k * 45}.0) * 14.0", 0.0],
                               "scale": f"math.min(1.0, math.max(0.0, {AT} - 0.6) * 1.5)"}
        for i in range(1, 4):
            anim[f"tent{k}_s{i}"] = {"rotation": [f"math.sin({LT} * 210.0 + {k * 60 + i * 40}.0) * 22.0",
                                                  f"math.cos({LT} * 170.0 + {k * 35 + i * 55}.0) * 18.0", 0.0]}
    for k in range(10):
        anim[f"string{k}"] = {"rotation": [0.0, 0.0, f"math.sin({LT} * 40.0 + {k * 37}.0) * 4.0"],
                              "scale": [f"math.min(1.0, {AT} * 0.6)", 1.0, 1.0]}
    for k in range(4):
        anim[f"drool{k}"] = {"scale": [1.0, f"0.6 + math.abs(math.sin({LT} * {50 + k * 9}.0)) * 0.9", 1.0]}
    return {"loop": True, "animation_length": 120, "bones": anim}


# ======================================================================
# particles
# ======================================================================
def glow_texture():
    img = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    for y in range(32):
        for x in range(32):
            r = math.hypot(x + 0.5 - 16, y + 0.5 - 16) / 16
            if r < 1:
                img.putpixel((x, y), (255, 255, 255, clamp(255 * (1 - r) ** 1.6)))
    save(img, os.path.join(TEX, "particle", "sonicexe_glow.png"))


def particles():
    def write(ident, comps, material="particles_blend"):
        path = os.path.join(RP, "particles", ident.split(":")[1] + ".json")
        with open(path, "w") as f:
            json.dump({"format_version": "1.10.0", "particle_effect": {
                "description": {"identifier": ident, "basic_render_parameters": {"material": material, "texture": "textures/particle/sonicexe_glow"}},
                "components": comps}}, f, indent=1)

    uv = {"texture_width": 32, "texture_height": 32, "uv": [0, 0], "uv_size": [32, 32]}

    def grad(stops):
        return {"color": {"interpolant": "variable.particle_age / variable.particle_lifetime", "gradient": stops}}
    # sucked in: specks spiraling into the centre of the rift
    write("sonicexe:rift_swirl", {
        "minecraft:emitter_rate_instant": {"num_particles": 16},
        "minecraft:emitter_lifetime_once": {"active_time": 0.1},
        "minecraft:emitter_shape_sphere": {"offset": [0, 2, 0], "radius": 2.6, "surface_only": True, "direction": "inwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.6, 0.9)"},
        "minecraft:particle_initial_speed": "math.random(2.5, 4.0)",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 0.4},
        "minecraft:particle_appearance_billboard": {"size": ["0.06 + variable.particle_random_1 * 0.1", "0.06 + variable.particle_random_1 * 0.1"],
                                                    "facing_camera_mode": "lookat_xyz", "uv": uv},
        "minecraft:particle_appearance_tinting": grad({"0.0": "#FFFFE0A0", "0.4": "#FFFF7020", "1.0": "#00200000"}),
    })
    write("sonicexe:rift_sparks", {
        "minecraft:emitter_rate_instant": {"num_particles": 22},
        "minecraft:emitter_lifetime_once": {"active_time": 0.1},
        "minecraft:emitter_shape_sphere": {"offset": [0, 2, 0], "radius": 0.4, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.5, 1.2)"},
        "minecraft:particle_initial_speed": "math.random(4.0, 9.0)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -9.0, 0], "linear_drag_coefficient": 1.2},
        "minecraft:particle_motion_collision": {"coefficient_of_restitution": 0.4, "collision_radius": 0.05, "collision_drag": 2.0},
        "minecraft:particle_appearance_billboard": {"size": [0.05, 0.05], "facing_camera_mode": "lookat_xyz", "uv": uv},
        "minecraft:particle_appearance_tinting": grad({"0.0": "#FFFFFFE0", "0.3": "#FFFFC040", "1.0": "#FFC02000"}),
    })
    # the flash when it tears open
    write("sonicexe:rift_flash", {
        "minecraft:emitter_rate_instant": {"num_particles": 1},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_point": {"offset": [0, 2, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.45},
        "minecraft:particle_initial_speed": 0.0,
        "minecraft:particle_appearance_billboard": {"size": ["1.0 + variable.particle_age * 14.0", "1.0 + variable.particle_age * 14.0"],
                                                    "facing_camera_mode": "lookat_xyz", "uv": uv},
        "minecraft:particle_appearance_tinting": grad({"0.0": "#FFFFFFFF", "0.3": "#FFFFA050", "1.0": "#00FF2000"}),
    })
    write("sonicexe:void_swirl", {
        "minecraft:emitter_rate_instant": {"num_particles": 14},
        "minecraft:emitter_lifetime_once": {"active_time": 0.1},
        "minecraft:emitter_shape_sphere": {"offset": [0, 2.2, 0], "radius": 2.8, "surface_only": True, "direction": "inwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.7, 1.1)"},
        "minecraft:particle_initial_speed": "math.random(2.0, 3.2)",
        "minecraft:particle_appearance_billboard": {"size": ["0.08 + variable.particle_random_1 * 0.14", "0.08 + variable.particle_random_1 * 0.14"],
                                                    "facing_camera_mode": "lookat_xyz", "uv": uv},
        "minecraft:particle_appearance_tinting": grad({"0.0": "#FFE0B0FF", "0.5": "#FF8020D0", "1.0": "#00100018"}),
    })
    # blood sprayed out of the gateway
    write("sonicexe:gate_spray", {
        "minecraft:emitter_rate_instant": {"num_particles": 18},
        "minecraft:emitter_lifetime_once": {"active_time": 0.1},
        "minecraft:emitter_shape_disc": {"offset": [0, 2.2, 0], "radius": 0.8, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.6, 1.2)"},
        "minecraft:particle_initial_speed": "math.random(2.0, 5.0)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -10.0, 0], "linear_drag_coefficient": 0.6},
        "minecraft:particle_motion_collision": {"coefficient_of_restitution": 0.0, "collision_radius": 0.05, "expire_on_contact": True},
        "minecraft:particle_appearance_billboard": {"size": [0.07, 0.07], "facing_camera_mode": "lookat_xyz", "uv": uv},
        "minecraft:particle_appearance_tinting": {"color": [0.45, 0.0, 0.02, 1.0]},
    }, material="particles_alpha")


def main():
    a = {"animation.sonicexe.rift.open": rift_portal(), "animation.sonicexe.gateway.open": x_gateway()}
    with open(os.path.join(RP, "animations", "sonicexe_portals.animation.json"), "w") as f:
        json.dump({"format_version": "1.8.0", "animations": a}, f, indent=1)
    os.makedirs(os.path.join(TEX, "particle"), exist_ok=True)
    glow_texture()
    particles()
    print("portals written")


if __name__ == "__main__":
    main()
