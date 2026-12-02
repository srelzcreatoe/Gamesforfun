#!/usr/bin/env python3
"""Generate every non-EXE model and texture: the haunted TV, rift props, blocks, icons.

All art is original and drawn in code in a vanilla-Minecraft style.
"""
import json
import math
import os
import random

from PIL import Image

from modelkit import Model, write_geo, save, mul, lerp, hexc, in_ellipse, clamp

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
RP = os.path.join(ROOT, "packs", "SonicEXE_RP")
TEX = os.path.join(RP, "textures")
GEO = os.path.join(RP, "models", "entity")

BLACK = (6, 4, 6)
BLOOD = (128, 4, 4)
BLOOD_D = (84, 0, 0)
BLOOD_L = (170, 16, 12)


def rnd(seed):
    return random.Random(seed)


# =====================================================================
# Haunted TV  (UV 64x64, scale 2 -> 128x128 per frame, 4 frames stacked)
# =====================================================================
def build_tv():
    m = Model("geometry.sonicexe_tv", 64, 64, scale=2, seed=11, bounds=(1.5, 1.5, (0, 0.5, 0)))
    root = m.bone("root", None, [0, 0, 0])
    m.cube(root, [-6, 2, -4.5], [12, 10, 9], "case", tag="body")
    for x in (-5, 4):
        for z in (-3.5, 2.5):
            m.cube(root, [x, 0, z], [1, 2, 1], "leg")
    m.cube(root, [-2, 12, -1], [4, 1, 3], "case_d", tag="antenna_base")
    ant = m.bone("antenna_r", root, [-1, 13, 0.5], [0, 0, -28])
    m.cube(ant, [-1.5, 13, 0], [1, 9, 1], "metal")
    ant = m.bone("antenna_l", root, [1, 13, 0.5], [0, 0, 28])
    m.cube(ant, [0.5, 13, 0], [1, 9, 1], "metal")
    m.pack()
    case = hexc("#5b4532")  # dark wood veneer
    for c in m.cubes:
        if c.mat == "case":
            m.fill(c, case, amt=0.05, speck=0.04, grad=0.1)
            # wood grain
            for f in ("top", "left", "right", "back"):
                m.paint(c, f, lambda px, py, fw, fh: m.noisy(mul(case, 0.85), 0.04) if (py + (px // 5)) % 4 == 0 else None)
        elif c.mat == "case_d":
            m.fill(c, mul(case, 0.7))
        elif c.mat == "leg":
            m.fill(c, (30, 30, 34))
        else:
            m.fill(c, (170, 170, 178), amt=0.05, grad=0.25)
    base = m.img.copy()
    body = next(c for c in m.cubes if c.tag == "body")
    x0, y0, fw, fh = m.face_rect(body, "front")  # 24 x 20 texels

    def screen_mask(px, py):
        return 2 <= px <= 16 and 2 <= py <= 17 and not ((px in (2, 16)) and (py in (2, 17)))

    def frame(kind, k):
        img = base.copy()
        r = rnd(100 + k * 7 + {"off": 1, "static": 2, "face": 3}[kind] * 1000)
        for py in range(fh):
            for px in range(fw):
                if screen_mask(px, py):
                    if kind == "off":
                        g = 22 + r.randint(0, 6)
                        col = (g, g + 4, g + 2, 255)
                    elif kind == "static":
                        v = r.randint(40, 235)
                        if py % 3 == (k % 3):
                            v = int(v * 0.6)
                        col = (v, v, v, 255)
                    else:
                        col = face_pixel(px - 2, py - 2, k, r)
                    img.putpixel((x0 + px, y0 + py), col)
                elif px in (1, 17) and 1 <= py <= 18 or py in (1, 18) and 1 <= px <= 17:
                    img.putpixel((x0 + px, y0 + py), (36, 36, 40, 255))  # bezel
                elif px >= 18:
                    # control panel with two knobs and a speaker grille
                    col = (70, 56, 44, 255)
                    if px in (19, 20, 21) and py in (3, 4, 5, 8, 9, 10):
                        col = (190, 180, 150, 255) if (px == 20 and py in (4, 9)) else (120, 110, 90, 255)
                    if 13 <= py <= 17 and px in (19, 21):
                        col = (30, 26, 22, 255)
                    img.putpixel((x0 + px, y0 + py), col)
        return img

    def face_pixel(x, y, k, r):
        # 15 x 16 tiny EXE face with static. Columns 0..14.
        jitter = [0, 1, 0, -1][k]
        xx = x - jitter
        noise = r.random() < 0.18
        head = in_ellipse(xx + 0.5, y + 0.5, 7.5, 7.5, 7.2, 7.6)
        col = (20, 14, 30)
        if head:
            col = (30, 44, 160)
            if 9 <= y <= 14 and 2 <= xx <= 12:
                col = (210, 160, 112)  # muzzle
            if 3 <= y <= 8 and (in_ellipse(xx + 0.5, y + 0.5, 4.5, 6, 2.6, 2.8) or in_ellipse(xx + 0.5, y + 0.5, 10.5, 6, 2.6, 2.8)):
                col = (4, 2, 4)
                if y == 6 and xx in (5, 10):
                    col = (255, 40, 30)
            t = (xx - 7.5) / 6.5
            if 9 <= y <= 14 and (10.0 - 2.5 * t * t) <= y + 0.5 <= (13.6 - 3.0 * t * t) and 1 <= xx <= 13:
                col = (4, 2, 4)
        if noise:
            v = r.randint(60, 220)
            col = lerp(col, (v, v, v), 0.55)
        if y % 3 == k % 3:
            col = mul(col, 0.7)
        return col + (255,)

    # One opaque texture per frame; the render controller flips between them.
    save(frame("off", 0), os.path.join(TEX, "entity", "tv_off.png"))
    for k, tag in ((0, "a"), (1, "b")):
        save(frame("static", k), os.path.join(TEX, "entity", f"tv_static_{tag}.png"))
        save(frame("face", k * 2), os.path.join(TEX, "entity", f"tv_face_{tag}.png"))
    write_geo(os.path.join(GEO, "sonicexe_tv.geo.json"), [m.geometry()])


# =====================================================================
# Rift portal: layered jagged tear, spun by animation
# =====================================================================
def build_portal():
    m = Model("geometry.sonicexe_rift_portal", 128, 128, scale=1, seed=21, bounds=(4, 5, (0, 1.5, 0)))
    root = m.bone("root", None, [0, 0, 0])
    face = m.bone("face", root, [0, 24, 0])  # look_at_target turns this toward you
    layers = [("outer", 40, 52, 0.0), ("mid", 30, 42, -0.5), ("inner", 20, 32, -1.0), ("core", 10, 18, -1.5)]
    for name, w, h, z in layers:
        b = m.bone(name, face, [0, 24, 0])
        m.cube(b, [-w / 2, 24 - h / 2, z], [w, h, 0], name, tag=name)
    m.pack()
    r = rnd(5)
    colors = {
        "outer": ((60, 0, 0), (140, 10, 8), 200),
        "mid": ((8, 0, 2), (40, 0, 6), 255),
        "inner": ((180, 20, 10), (255, 90, 30), 90),
        "core": ((255, 160, 80), (255, 230, 180), 40),
    }
    for c in m.cubes:
        lo, hi, alpha = colors[c.mat]

        def tear(px, py, fw, fh, lo=lo, hi=hi, alpha=alpha):
            # jagged vertical eye-shaped tear
            ny = (py + 0.5) / fh * 2 - 1
            half = (1 - ny * ny) ** 0.7 * (fw / 2)
            half *= 0.75 + 0.35 * math.sin(py * 1.7 + r.random() * 0.6) * (0.4 + 0.6 * abs(ny))
            dx = abs(px + 0.5 - fw / 2)
            if dx > half:
                return (0, 0, 0, 0)
            t = dx / max(half, 0.01)
            col = lerp(hi, lo, t)
            # swirl streaks
            ang = math.atan2(ny, (px + 0.5 - fw / 2) / (fw / 2))
            if math.sin(ang * 5 + t * 9) > 0.6:
                col = lerp(col, (0, 0, 0), 0.5) if c.mat in ("outer", "mid") else lerp(col, (255, 255, 200), 0.3)
            return col + (alpha,)
        m.paint(c, "front", tear)
        m.paint(c, "back", tear)
    save(m.img, os.path.join(TEX, "entity", "rift_portal.png"))
    write_geo(os.path.join(GEO, "sonicexe_rift_portal.geo.json"), [m.geometry()])


# =====================================================================
# Rift sky: a fixed panorama ring (per-face UV), orange sky + black forest
# =====================================================================
SKY_TOP = hexc("#e9935a")
SKY_HORIZON = hexc("#f6b07a")
FAR_HILLS = hexc("#4a2414")
TREELINE = hexc("#120806")


def build_sky():
    W, H = 512, 256
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    r = rnd(33)
    alpha = 255  # opaque; players get night vision in his world so it stays bright

    def sky(y):
        return lerp(SKY_TOP, SKY_HORIZON, y / 191)

    for v in range(4):
        u0 = v * 128
        # silhouettes: jagged far mountains, then a dense spiky dead forest.
        # Both are periodic over the 4 panels so neighbouring panels join up.
        hills = [0.0] * 128
        trees = [192.0] * 128
        for x in range(128):
            gx = u0 + x
            saw = abs(((gx * 0.11) % 2) - 1)  # 0..1 sawtooth
            hills[x] = 112 + 14 * saw + 6 * math.sin(gx * 2 * math.pi / 512 * 7) + 3 * math.sin(gx * 0.7)
        cx = -6
        while cx < 134:
            tw = r.randint(5, 11)
            th = r.randint(18, 46)
            base = 156 + r.randint(-3, 3)
            for x in range(max(0, cx - tw), min(128, cx + tw + 1)):
                top = base - th * (1 - abs(x - cx) / (tw + 0.5))
                # ragged dead branches
                if (x - cx) % 3 == 0:
                    top -= r.randint(0, 5)
                trees[x] = min(trees[x], top)
            cx += r.randint(3, 7)
        for x in range(128):
            for y in range(192):
                col = sky(y)
                if (y + x * 3) % 37 == 0 and y < 90 and r.random() < 0.4:
                    col = lerp(col, (200, 110, 70), 0.4)  # faint haze streaks
                if y > hills[x]:
                    col = lerp(FAR_HILLS, col, max(0, 0.35 - (y - hills[x]) / 60))
                if y > trees[x]:
                    col = TREELINE if r.random() > 0.08 else (34, 14, 10)
                img.putpixel((u0 + x, y), col + (alpha,))
    # sun-less blank cap and dark underside
    for y in range(192, 256):
        for x in range(0, 128):
            img.putpixel((x, y), lerp(SKY_TOP, SKY_TOP, 0) + (alpha,))
        for x in range(128, 256):
            img.putpixel((x, y), (18, 8, 6, alpha))
    save(img, os.path.join(TEX, "entity", "rift_sky.png"))

    # geometry: 24 panels at radius 64 blocks, from -30 to +70 blocks.
    R = 64 * 16
    n = 24
    w = math.ceil(2 * R * math.tan(math.pi / n)) + 6
    y0, y1 = -30 * 16, 70 * 16
    y_low = -140 * 16  # below the realms' bedrock floor even from the top of a tree
    bones = [{"name": "root", "pivot": [0, 0, 0]}]
    for i in range(n):
        bones.append({
            "name": f"p{i}", "parent": "root", "pivot": [0, 0, 0], "rotation": [0, round(360 * i / n, 3), 0],
            "cubes": [{"origin": [-w / 2, y0, -R], "size": [w, y1 - y0, 0],
                       "uv": {"south": {"uv": [(i % 4) * 128, 0], "uv_size": [128, 192]}}},
                      # skirt: the panorama's bottom rows stretched far down, so looking off a
                      # castle tower or a hill never shows a floor floating under the world
                      {"origin": [-w / 2, y_low, -R], "size": [w, y0 - y_low, 0],
                       "uv": {"south": {"uv": [(i % 4) * 128, 190], "uv_size": [128, 2]}}}],
        })
    bones.append({"name": "cap", "parent": "root", "pivot": [0, 0, 0], "cubes": [
        {"origin": [-R - 64, y1, -R - 64], "size": [2 * R + 128, 0, 2 * R + 128],
         "uv": {"down": {"uv": [8, 200], "uv_size": [48, 48]}}},
        {"origin": [-R - 64, y_low, -R - 64], "size": [2 * R + 128, 0, 2 * R + 128],
         "uv": {"up": {"uv": [136, 200], "uv_size": [48, 48]}}},
    ]})
    geo = {"description": {"identifier": "geometry.sonicexe_rift_sky", "texture_width": W, "texture_height": H,
                           "visible_bounds_width": 160, "visible_bounds_height": 230, "visible_bounds_offset": [0, -35, 0]},
           "bones": bones}
    write_geo(os.path.join(GEO, "sonicexe_rift_sky.geo.json"), [geo])


# =====================================================================
# Dead palm tree (with an optional impaled critter)
# =====================================================================
BARK = hexc("#8b7a5c")
BARK_D = hexc("#5c4e38")
FROND = hexc("#8c8456")
FROND_D = hexc("#5d5532")


def build_palm():
    m = Model("geometry.sonicexe_dead_palm", 128, 256, scale=2, seed=41, bounds=(8, 13, (0, 6, 0)))
    root = m.bone("root", None, [0, 0, 0])
    parent = root
    y = 0
    lean = [0, 2, 2, 3, 3, -2, -3, -3, -2]
    for i, l in enumerate(lean):
        w = 5 if i < 2 else 4
        b = m.bone(f"trunk{i}", parent, [0, y, 0], [l, 0, l * 0.6])
        m.cube(b, [-w / 2, y, -w / 2], [w, 16, w], "bark", tag=f"bark{i}")
        parent, y = b, y + 16
    crown = m.bone("crown", parent, [0, y, 0])
    m.cube(crown, [-3.5, y - 2, -3.5], [7, 5, 7], "husk")
    for j, (cx, cz) in enumerate(((-2, -3), (1.5, -2.5), (-1, 2))):
        m.cube(crown, [cx - 1.5, y - 4, cz - 1.5], [3, 3, 3], "nut", tag="nut")
    for k in range(7):
        yaw = k * 360 / 7 + (k % 2) * 12
        f = m.bone(f"frond{k}", crown, [0, y + 2, 0], [-20 + (k % 3) * 8, yaw, 0])
        z = 0
        droop = [0, 28, 30, 26]
        par = f
        for s, ln in enumerate((10, 12, 12, 10)):
            seg = m.bone(f"frond{k}_{s}", par, [0, y + 2, -z], [droop[s], 0, 0] if s else None)
            wdt = (10, 8, 6, 3)[s]
            m.cube(seg, [-wdt / 2, y + 1.5, -z - ln], [wdt, 1, ln], "frond", tag=f"f{s}")
            par = seg
            z += ln
    # impaled critter at ~2/3 height on the front of the trunk
    corpse = m.bone("corpse", "trunk5", [0, 96, -2])
    m.cube(corpse, [-2.5, 90, -6], [5, 6, 4], "fur", tag="corpse_body")
    m.cube(corpse, [-2, 96, -5.5], [4, 4, 3], "fur", tag="corpse_head", rotation=[0, 0, 25], pivot=[0, 96, -4])
    m.cube(corpse, [-3.5, 92, -5], [1, 4, 1], "fur", rotation=[0, 0, -30], pivot=[-2.5, 95, -4.5])
    m.cube(corpse, [2.5, 92, -5], [1, 4, 1], "fur", rotation=[0, 0, 30], pivot=[2.5, 95, -4.5])
    m.cube(corpse, [-0.5, 93, -9], [1, 1, 8], "metal", tag="spike")
    m.pack()

    def bark(mm, c):
        mm.fill(c, BARK, amt=0.08, speck=0.1, grad=0.1)
        for f in ("front", "back", "left", "right"):
            mm.paint(c, f, lambda px, py, fw, fh: mm.noisy(BARK_D, 0.08) if py % 6 in (0, 1) else None)
        if c.tag in ("bark5", "bark4"):
            mm.paint(c, "front", lambda px, py, fw, fh: mm.noisy(BLOOD, 0.1) if px in (3, 4) and (py < 24 or c.tag == "bark5") else None)

    def frond(mm, c):
        def leaf(px, py, fw, fh):
            # torn, ragged dead fronds: random gaps along the edges
            edge = min(px, fw - 1 - px)
            if edge == 0 and mm.rng.random() < 0.55:
                return (0, 0, 0, 0)
            if py % 3 == 0 and edge <= 1 and mm.rng.random() < 0.5:
                return (0, 0, 0, 0)
            base = FROND if px != fw // 2 else BARK_D
            return mm.noisy(lerp(base, FROND_D, py / fh * 0.6), 0.08)
        for f in ("top", "bottom"):
            mm.paint(c, f, leaf)
        for f in ("front", "back", "left", "right"):
            mm.paint(c, f, lambda px, py, fw, fh: mm.noisy(FROND_D, 0.05))

    def fur(mm, c):
        mm.fill(c, hexc("#9a8a76"), amt=0.1, grad=0.2)
        for f in ("front", "left", "right", "top", "back", "bottom"):
            mm.paint(c, f, lambda px, py, fw, fh: mm.noisy(BLOOD if mm.rng.random() < 0.7 else BLOOD_D, 0.1) if mm.rng.random() < 0.35 else None)
        if c.tag == "corpse_head":
            x0, y0, _, _ = mm.face_rect(c, "front")
            for (dx, dy) in ((1, 2), (2, 1), (5, 2), (6, 1)):  # X-ed out eyes
                mm.img.putpixel((x0 + dx, y0 + dy), (10, 6, 6, 255))

    m.fill_all({
        "bark": bark, "frond": frond, "fur": fur,
        "husk": lambda mm, c: mm.fill(c, hexc("#6b5a3e"), amt=0.1, speck=0.15),
        "nut": lambda mm, c: mm.fill(c, hexc("#4a3a26"), amt=0.08),
        "metal": lambda mm, c: mm.fill(c, (120, 120, 128), grad=0.3),
    })
    save(m.img, os.path.join(TEX, "entity", "dead_palm.png"))
    write_geo(os.path.join(GEO, "sonicexe_dead_palm.geo.json"), [m.geometry()])


# =====================================================================
# Eye flower (watches you, blinks) - two petal colours
# =====================================================================
def build_eye_flower():
    m = Model("geometry.sonicexe_eye_flower", 64, 64, scale=2, seed=51, bounds=(2, 3.5, (0, 1.5, 0)))
    root = m.bone("root", None, [0, 0, 0])
    s0 = m.bone("stem0", root, [0, 0, 0])
    m.cube(s0, [-1, 0, -1], [2, 10, 2], "stem")
    m.cube(s0, [-5, 4, -0.5], [5, 1, 3], "leaf", rotation=[0, 0, 25], pivot=[-1, 5, 0])
    s1 = m.bone("stem1", s0, [0, 10, 0], [4, 0, 0])
    m.cube(s1, [-1, 10, -1], [2, 10, 2], "stem")
    m.cube(s1, [1, 14, -1.5], [5, 1, 3], "leaf", rotation=[0, 0, -25], pivot=[1, 15, 0])
    s2 = m.bone("stem2", s1, [0, 20, 0], [-3, 0, 0])
    m.cube(s2, [-1, 20, -1], [2, 8, 2], "stem")
    head = m.bone("head", s2, [0, 32, 0])
    m.cube(head, [-4, 28, -2], [8, 8, 4], "eye", tag="eyeball")
    for k in range(8):
        a = k * 45
        m.cube(head, [-1.5, 36, 0], [3, 5, 1], "petal", rotation=[0, 0, a], pivot=[0, 32, 0.5], tag="petal")
    m.cube(head, [-3, 29, 2], [6, 6, 2], "sepal")
    lid_t = m.bone("lid_top", head, [0, 36, -2.5])
    m.cube(lid_t, [-4, 32, -2.5], [8, 4, 1], "lid")
    lid_b = m.bone("lid_bottom", head, [0, 28, -2.5])
    m.cube(lid_b, [-4, 28, -2.5], [8, 4, 1], "lid")
    m.pack()

    def eye(mm, c):
        mm.fill(c, (232, 226, 214), amt=0.03, speck=0.0)

        def front(px, py, fw, fh):  # 16 x 16
            x, y = px + 0.5, py + 0.5
            if in_ellipse(x, y, 8, 8, 3.2, 3.6):
                if in_ellipse(x, y, 8, 8, 1.4, 1.8):
                    return (8, 4, 4, 255)
                return (196, 30, 24, 255) if (px + py) % 3 else (150, 12, 10, 255)
            if mm.rng.random() < 0.09:
                return (190, 40, 40, 255)  # bloodshot veins
            return None
        mm.paint(c, "front", front)

    pal = {"stem": hexc("#5c7a2e"), "leaf": hexc("#6f8f38"), "sepal": hexc("#4d6a26"), "petal": hexc("#a7b046"), "lid": hexc("#6f8f38")}
    m.fill_all({
        "eye": eye,
        **{k: (lambda mm, c, col=v: mm.fill(c, col, amt=0.08, speck=0.08)) for k, v in pal.items()},
    })
    green = m.img.copy()
    # grey dead variant
    gray = m.img.copy()
    px = gray.load()
    for yy in range(gray.height):
        for xx in range(gray.width):
            r_, g_, b_, a_ = px[xx, yy]
            if a_ and abs(g_ - r_) > 12 and g_ > b_:  # greenish -> grey
                v = int((r_ + g_ + b_) / 3 * 0.95)
                px[xx, yy] = (v, v, v + 4, a_)
    save(green, os.path.join(TEX, "entity", "eye_flower_green.png"))
    save(gray, os.path.join(TEX, "entity", "eye_flower_gray.png"))
    write_geo(os.path.join(GEO, "sonicexe_eye_flower.geo.json"), [m.geometry()])


# =====================================================================
# Corpses: bird, rabbit, chick - each with a pool of blood
# =====================================================================
def build_corpses():
    geos = []
    specs = {
        "bird": hexc("#d8d2c8"),
        "rabbit": hexc("#8a6a4c"),
        "chick": hexc("#e6c64a"),
    }
    for name, fur_col in specs.items():
        m = Model(f"geometry.sonicexe_corpse_{name}", 64, 32, scale=2, seed={"bird": 3, "rabbit": 5, "chick": 9}[name], bounds=(1.5, 1, (0, 0.25, 0)))
        root = m.bone("root", None, [0, 0, 0])
        m.cube(root, [-6, 0.05, -6], [12, 0, 12], "pool", tag="pool")
        body = m.bone("body", root, [0, 0, 0], [0, 0, 90])  # lying on its side
        if name == "bird":
            m.cube(body, [-2, 0, -3], [4, 4, 6], "fur")
            m.cube(body, [-1.5, 1, -6], [3, 3, 3], "fur", tag="head")
            m.cube(body, [-0.5, 1.5, -7], [1, 1, 1], "beak")
            m.cube(body, [2, 0.5, -2], [1, 3, 5], "fur", rotation=[0, 0, -40], pivot=[2, 3, 0])
        elif name == "rabbit":
            m.cube(body, [-2.5, 0, -3], [5, 4, 7], "fur")
            m.cube(body, [-2, 1, -6], [4, 4, 3], "fur", tag="head")
            m.cube(body, [-1.5, 5, -5], [1, 4, 1], "fur", rotation=[-30, 0, 0], pivot=[-1, 5, -4.5])
            m.cube(body, [0.5, 5, -5], [1, 4, 1], "fur", rotation=[-50, 0, 0], pivot=[1, 5, -4.5])
        else:
            m.cube(body, [-2, 0, -2], [4, 4, 4], "fur")
            m.cube(body, [-1.5, 2, -4], [3, 3, 2], "fur", tag="head")
            m.cube(body, [-0.5, 3, -5], [1, 1, 1], "beak")
        m.pack()

        def pool(mm, c):
            def f(px, py, fw, fh):
                x, y = px + 0.5, py + 0.5
                rr = 0.75 + 0.25 * math.sin(math.atan2(y - fh / 2, x - fw / 2) * 5)
                if in_ellipse(x, y, fw / 2, fh / 2, fw / 2 * rr, fh / 2 * rr):
                    return mm.noisy(BLOOD if mm.rng.random() < 0.8 else BLOOD_D, 0.08)
                return (0, 0, 0, 0)
            mm.paint(c, "top", f)

        def fur(mm, c, col=fur_col):
            mm.fill(c, col, amt=0.1, grad=0.2)
            for face in ("front", "left", "right", "top", "back"):
                mm.paint(c, face, lambda px, py, fw, fh: mm.noisy(BLOOD, 0.1) if mm.rng.random() < 0.3 else None)
            if c.tag == "head":
                x0, y0, fw, fh = mm.face_rect(c, "front")
                for (dx, dy) in ((1, 1), (2, 2), (2, 1), (1, 2)):
                    mm.img.putpixel((x0 + dx, y0 + dy), (10, 6, 6, 255))
        m.fill_all({"pool": pool, "fur": fur, "beak": lambda mm, c: mm.fill(c, hexc("#d08a2a"))})
        save(m.img, os.path.join(TEX, "entity", f"corpse_{name}.png"))
        geos.append(m.geometry())
    write_geo(os.path.join(GEO, "sonicexe_corpse.geo.json"), geos)


# =====================================================================
# Winged totem
# =====================================================================
def build_totem():
    m = Model("geometry.sonicexe_totem", 64, 64, scale=2, seed=61, bounds=(3, 4, (0, 1.5, 0)))
    root = m.bone("root", None, [0, 0, 0])
    for i in range(4):
        m.cube(root, [-3, i * 8, -3], [6, 8, 6], "stone", tag=f"face{i}")
    wings = m.bone("wings", root, [0, 30, 0])
    m.cube(wings, [-14, 26, -0.5], [11, 6, 1], "wing", rotation=[0, 0, -12], pivot=[-3, 29, 0])
    m.cube(wings, [3, 26, -0.5], [11, 6, 1], "wing", rotation=[0, 0, 12], pivot=[3, 29, 0])
    m.cube(root, [-4, 32, -4], [8, 2, 8], "stone", tag="cap")
    m.pack()

    def stone(mm, c):
        mm.fill(c, hexc("#a58e6c"), amt=0.08, speck=0.12)
        if c.tag.startswith("face"):
            def fr(px, py, fw, fh):
                if py in (5, 6) and px in (2, 3, 8, 9):
                    return (20, 10, 8, 255) if c.tag != "face2" else (200, 20, 10, 255)
                if py in (11, 12) and 3 <= px <= 8:
                    return (30, 16, 10, 255)
                if px in (3, 8) and py > 12 and c.tag == "face1":
                    return mm.noisy(BLOOD, 0.1)
                return None
            mm.paint(c, "front", fr)

    def wing(mm, c):
        mm.fill(c, hexc("#c9c6bc"), amt=0.05)
        for f in ("front", "back"):
            mm.paint(c, f, lambda px, py, fw, fh: mm.noisy(hexc("#8d8a80"), 0.05) if py % 4 == 3 or px % 5 == 0 else None)
    m.fill_all({"stone": stone, "wing": wing})
    save(m.img, os.path.join(TEX, "entity", "totem.png"))
    write_geo(os.path.join(GEO, "sonicexe_totem.geo.json"), [m.geometry()])


# =====================================================================
# Ground tentacle (rises out of the ground, writhes)
# =====================================================================
def build_tentacle():
    m = Model("geometry.sonicexe_tentacle", 64, 64, scale=2, seed=71, bounds=(3, 4, (0, 1.5, 0)))
    root = m.bone("root", None, [0, 0, 0])
    m.cube(root, [-6, 0.05, -6], [12, 0, 12], "pool", tag="pool")
    parent = root
    y = 0
    sizes = [(5, 6), (4, 6), (4, 6), (3, 6), (3, 6), (2, 6), (2, 5), (1, 4)]
    for i, (w, h) in enumerate(sizes):
        b = m.bone(f"seg{i}", parent, [0, y, 0])
        m.cube(b, [-w / 2, y, -w / 2], [w, h, w], "flesh", tag=f"s{i}")
        parent, y = b, y + h
    m.pack()
    flesh = (226, 160, 128)

    def fl(mm, c):
        i = int(c.tag[1:])
        mm.fill(c, lerp(flesh, (168, 104, 82), i / 8), amt=0.06, grad=0.2)
        # suckers on the front
        mm.paint(c, "front", lambda px, py, fw, fh: mm.noisy((150, 70, 70), 0.05) if px % 4 in (1, 2) and py % 4 in (1, 2) and fw >= 4 else None)
        if i == 0:
            for f in ("front", "back", "left", "right"):
                mm.paint(c, f, lambda px, py, fw, fh: mm.noisy(BLOOD, 0.1) if py > fh - 4 and mm.rng.random() < 0.7 else None)

    def pool(mm, c):
        def f(px, py, fw, fh):
            x, y = px + 0.5, py + 0.5
            if in_ellipse(x, y, fw / 2, fh / 2, fw / 2 - 1, fh / 2 - 2):
                return mm.noisy((30, 14, 10) if mm.rng.random() < 0.5 else BLOOD_D, 0.1)
            return (0, 0, 0, 0)
        mm.paint(c, "top", f)
    m.fill_all({"flesh": fl, "pool": pool})
    save(m.img, os.path.join(TEX, "entity", "tentacle.png"))
    write_geo(os.path.join(GEO, "sonicexe_tentacle.geo.json"), [m.geometry()])


# =====================================================================
# Blocks: blood puddle decal + dead grass plant;  Item icons
# =====================================================================
def block_textures():
    r = rnd(81)
    for name, seed, cover in (("blood_puddle", 1, 0.72), ("blood_splatter", 2, 0.45)):
        rr = rnd(seed)
        img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
        blobs = [(rr.uniform(4, 12), rr.uniform(4, 12), rr.uniform(2.5, 5.5)) for _ in range(5 if cover > 0.6 else 9)]
        for y in range(16):
            for x in range(16):
                v = sum(max(0, 1 - math.hypot(x + 0.5 - bx, y + 0.5 - by) / br) for bx, by, br in blobs)
                if v > 1 - cover:
                    col = BLOOD if v > 0.6 else BLOOD_D
                    if rr.random() < 0.08:
                        col = BLOOD_L
                    img.putpixel((x, y), col + (255,))
        save(img, os.path.join(TEX, "blocks", f"{name}.png"))
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    for blade in range(9):
        x = r.randint(1, 14)
        h = r.randint(6, 14)
        for i in range(h):
            xx = max(0, min(15, x + int((i / h) * r.choice((-2, -1, 1, 2)))))
            col = lerp(hexc("#8a7a3a"), hexc("#c0a868"), i / h)
            if i > h - 3 and r.random() < 0.5:
                col = BLOOD
            img.putpixel((xx, 15 - i), col + (255,))
    save(img, os.path.join(TEX, "blocks", "dead_grass.png"))


def item_icons():
    # Small TV
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    for y in range(4, 15):
        for x in range(1, 15):
            c = hexc("#5b4532")
            if 3 <= x <= 10 and 6 <= y <= 12:
                c = (40, 46, 44) if (x + y) % 3 else (60, 66, 64)
            if x >= 12 and y in (6, 9):
                c = (190, 180, 150)
            if y == 14 and x not in (2, 13):
                continue
            img.putpixel((x, y), c + (255,))
    for i in range(4):
        img.putpixel((6 - i, 3 - i if 3 - i >= 0 else 0), (170, 170, 178, 255))
        img.putpixel((9 + i, 3 - i if 3 - i >= 0 else 0), (170, 170, 178, 255))
    save(img, os.path.join(TEX, "items", "small_tv.png"))
    # Config wheel: dark gear with a red eye
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    for y in range(16):
        for x in range(16):
            dx, dy = x - 7.5, y - 7.5
            d = math.hypot(dx, dy)
            a = math.atan2(dy, dx)
            outer = 7.2 if math.cos(a * 8) > 0.2 else 5.8
            if d <= outer:
                c = (70, 70, 78) if d > 4.6 else (40, 40, 46)
                if d < 3.2:
                    c = (230, 226, 214)
                if d < 2.0:
                    c = (200, 20, 16)
                if d < 0.9:
                    c = (10, 4, 4)
                img.putpixel((x, y), c + (255,))
    save(img, os.path.join(TEX, "items", "config_wheel.png"))


def main():
    for fn in (build_tv, build_portal, build_sky, build_palm, build_eye_flower, build_corpses, build_totem, build_tentacle, block_textures, item_icons):
        fn()
        print("built", fn.__name__)


if __name__ == "__main__":
    main()
