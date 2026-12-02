#!/usr/bin/env python3
"""Generate the models and textures for Xoniezer's realm.

  x_sky          gray panorama ring (re-uses the rift sky geometry)
  sky_eye        a huge bloodshot eye that hangs in the gray sky and watches you
  x_tree         very tall dead tree: dark wood trunk, bare branches, drooping palm crown
  hanging_body   a shrouded body hanging from a rope
  x_gateway      his gateway: a fleshy maw lined with teeth around a black void and an eye
  eye_flower_red crimson variant of the watching flower
"""
import math
import os
import random

from PIL import Image

from modelkit import Model, write_geo, save, mul, lerp, hexc, in_ellipse, clamp

HERE = os.path.dirname(os.path.abspath(__file__))
RP = os.path.join(os.path.dirname(HERE), "packs", "SonicEXE_RP")
TEX = os.path.join(RP, "textures", "entity")
GEO = os.path.join(RP, "models", "entity")

GRAY_TOP = hexc("#5f5f64")
GRAY_HORIZON = hexc("#a1a1a6")
FAR = hexc("#3b3b40")
BLACKWOOD = hexc("#0d0b0c")
BLOOD = (128, 6, 8)
BLOOD_D = (80, 0, 0)


def rnd(s):
    return random.Random(s)


def plane(origin, size, face, uv, uvsize):
    return {"origin": origin, "size": size, "uv": {face: {"uv": uv, "uv_size": uvsize}}}


# =====================================================================
# Gray sky texture (same 512x256 layout as the orange one)
# =====================================================================
def build_x_sky():
    W, H = 512, 256
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    r = rnd(77)
    alpha = 255
    for v in range(4):
        u0 = v * 128
        mountains = [0.0] * 128
        trees = [192.0] * 128
        for x in range(128):
            gx = u0 + x
            mountains[x] = 108 + 16 * abs(((gx * 0.07) % 2) - 1) + 7 * math.sin(gx * 2 * math.pi / 512 * 5) + 3 * math.sin(gx * 0.9)
        cx = -4
        while cx < 134:
            # tall, thin dead trunks with a few bare branches, some with drooping crowns
            h = r.randint(40, 95)
            base = 158
            for x in range(max(0, cx - 1), min(128, cx + 2)):
                trees[x] = min(trees[x], base - h)
            for _ in range(r.randint(1, 3)):
                by = base - r.randint(int(h * 0.4), h)
                d = r.choice((-1, 1))
                for k in range(r.randint(3, 7)):
                    xx = cx + d * k
                    if 0 <= xx < 128:
                        trees[xx] = min(trees[xx], by - k // 2)
            if r.random() < 0.5:  # drooping palm-like crown
                top = base - h
                for k in range(-5, 6):
                    xx = cx + k
                    if 0 <= xx < 128:
                        trees[xx] = min(trees[xx], top + abs(k) * 1.5)
            cx += r.randint(4, 9)
        undergrowth = [150 - r.randint(0, 8) for _ in range(128)]
        for x in range(128):
            for y in range(192):
                col = lerp(GRAY_TOP, GRAY_HORIZON, y / 191)
                if y < 120 and (y * 7 + x * 3 + v * 11) % 53 == 0 and r.random() < 0.5:
                    col = lerp(col, (70, 70, 74), 0.5)  # ragged dark cloud streaks
                if y > mountains[x]:
                    col = lerp(FAR, col, max(0, 0.25 - (y - mountains[x]) / 90))
                if y > undergrowth[x]:
                    col = BLACKWOOD
                if y > trees[x] and (y < 158 or y > undergrowth[x]):
                    col = BLACKWOOD if r.random() > 0.06 else (30, 24, 26)
                img.putpixel((u0 + x, y), col + (alpha,))
    for y in range(192, 256):
        for x in range(0, 128):
            img.putpixel((x, y), GRAY_TOP + (alpha,))
        for x in range(128, 256):
            img.putpixel((x, y), (20, 20, 22, alpha))
    save(img, os.path.join(TEX, "x_sky.png"))


# =====================================================================
# The bloodshot sky eye (planes with round alpha masks, per-face UV)
# =====================================================================
def build_sky_eye():
    S = 128
    img = Image.new("RGBA", (S * 2, S * 2), (0, 0, 0, 0))
    r = rnd(91)
    glow = 255
    # region (0,0): sclera with veins, round
    veins = []
    for _ in range(26):
        a = r.uniform(0, math.tau)
        pts = []
        x, y = 64 + math.cos(a) * 62, 64 + math.sin(a) * 62
        da = a + math.pi
        for _s in range(r.randint(10, 22)):
            pts.append((x, y))
            da += r.uniform(-0.5, 0.5)
            x += math.cos(da) * 2.6
            y += math.sin(da) * 2.6
        veins.append(pts)
    vein_px = set()
    for pts in veins:
        for (x, y) in pts:
            vein_px.add((int(x), int(y)))
            if r.random() < 0.3:
                vein_px.add((int(x) + 1, int(y)))
    for y in range(S):
        for x in range(S):
            d = math.hypot(x + 0.5 - 64, y + 0.5 - 64)
            if d > 63:
                continue
            col = lerp((236, 222, 214), (196, 140, 130), (d / 63) ** 3)
            if (x, y) in vein_px:
                col = (186, 18, 22) if r.random() < 0.8 else (120, 6, 10)
            img.putpixel((x, y), col + (glow,))
    # region (128,0): iris, round, dark red with radial streaks
    for y in range(S):
        for x in range(S):
            dx, dy = x + 0.5 - 64, y + 0.5 - 64
            d = math.hypot(dx, dy)
            if d > 63:
                continue
            ang = math.atan2(dy, dx)
            base = lerp((210, 40, 20), (60, 0, 6), d / 63)
            if math.sin(ang * 23) > 0.55:
                base = mul(base, 0.75)
            if d > 58:
                base = (30, 0, 0)
            img.putpixel((128 + x, y), base + (glow,))
    # region (0,128): pupil, round black with a faint red ring
    for y in range(S):
        for x in range(S):
            d = math.hypot(x + 0.5 - 64, y + 0.5 - 64)
            if d > 63:
                continue
            img.putpixel((x, 128 + y), ((4, 0, 2) if d < 56 else (70, 0, 0)) + (255 if d < 56 else glow,))
    # region (128,128): fleshy lid ring
    for y in range(S):
        for x in range(S):
            d = math.hypot(x + 0.5 - 64, y + 0.5 - 64)
            if 52 <= d <= 63:
                col = lerp((120, 30, 34), (60, 8, 12), (d - 52) / 11)
                if r.random() < 0.15:
                    col = (150, 50, 56)
                img.putpixel((128 + x, 128 + y), col + (glow,))
    save(img, os.path.join(TEX, "sky_eye.png"))
    R = 16 * 13  # 26-block-wide eye
    geo = {
        "description": {"identifier": "geometry.sonicexe_sky_eye", "texture_width": 256, "texture_height": 256,
                        "visible_bounds_width": 40, "visible_bounds_height": 40, "visible_bounds_offset": [0, 0, 0]},
        "bones": [
            {"name": "eye", "pivot": [0, 0, 0], "cubes": [
                plane([-R * 1.22, -R * 1.22, 2], [R * 2.44, R * 2.44, 0], "north", [128, 128], [128, 128]),
                plane([-R, -R, 0], [R * 2, R * 2, 0], "north", [0, 0], [128, 128]),
            ]},
            {"name": "iris", "parent": "eye", "pivot": [0, 0, 0], "cubes": [
                plane([-R * 0.46, -R * 0.46, -2], [R * 0.92, R * 0.92, 0], "north", [128, 0], [128, 128]),
            ]},
            {"name": "pupil", "parent": "iris", "pivot": [0, 0, -3], "cubes": [
                plane([-R * 0.2, -R * 0.2, -3], [R * 0.4, R * 0.4, 0], "north", [0, 128], [128, 128]),
            ]},
        ],
    }
    write_geo(os.path.join(GEO, "sonicexe_sky_eye.geo.json"), [geo])


# =====================================================================
# Very tall dead tree: palm + dead wood hybrid
# =====================================================================
BARK = hexc("#3b2c22")
BARK_D = hexc("#241912")
DEAD_FROND = hexc("#4a4436")
DEAD_FROND_D = hexc("#2a261e")


def build_x_tree():
    m = Model("geometry.sonicexe_x_tree", 256, 256, scale=2, seed=303, bounds=(10, 24, (0, 11, 0)))
    root = m.bone("root", None, [0, 0, 0])
    m.cube(root, [-5, 0, -5], [10, 4, 10], "root", tag="roots")
    parent = root
    y = 0
    bends = [0, 1, 2, -1, -2, 2, 3, -2, -3, 2, 1, -1]
    for i, b in enumerate(bends):
        w = 6 if i < 3 else 5 if i < 7 else 4
        bone = m.bone(f"trunk{i}", parent, [0, y, 0], [b, 0, b * 0.7])
        m.cube(bone, [-w / 2, y, -w / 2], [w, 26, w], "bark", tag=f"bark{i}")
        if i in (4, 6, 8, 9):  # bare dead branches
            yaw = (i * 97) % 360
            br = m.bone(f"branch{i}", bone, [0, y + 18, 0], [-50, yaw, 0])
            m.cube(br, [-1, y + 18, -12], [2, 2, 12], "bark", tag="branch")
            tw = m.bone(f"twig{i}", br, [0, y + 18, -12], [-25, 40, 0])
            m.cube(tw, [-0.5, y + 18, -18], [1, 1, 6], "bark", tag="twig")
        parent, y = bone, y + 26
    crown = m.bone("crown", parent, [0, y, 0])
    m.cube(crown, [-4, y - 3, -4], [8, 6, 8], "husk")
    for k in range(9):
        yaw = k * 40 + (k % 2) * 14
        f = m.bone(f"frond{k}", crown, [0, y + 2, 0], [-12 + (k % 3) * 6, yaw, 0])
        par = f
        z = 0
        for s_, ln in enumerate((12, 13, 12, 10)):
            seg = m.bone(f"frond{k}_{s_}", par, [0, y + 2, -z], [30 if s_ else 0, 0, 0] if s_ else None)
            w = (11, 9, 6, 3)[s_]
            m.cube(seg, [-w / 2, y + 1.5, -z - ln], [w, 1, ln], "frond", tag=f"f{s_}")
            par = seg
            z += ln
    m.pack()

    def bark(mm, c):
        mm.fill(c, BARK, amt=0.09, speck=0.12, grad=0.08)
        for f in ("front", "back", "left", "right"):
            mm.paint(c, f, lambda px, py, fw, fh: mm.noisy(BARK_D, 0.08) if (px + py // 6) % 3 == 0 else None)
        if c.tag in ("bark3", "bark5", "bark8"):
            mm.paint(c, "front", lambda px, py, fw, fh: mm.noisy(BLOOD, 0.1) if px in (2, 3) and py < 30 else None)

    def frond(mm, c):
        def leaf(px, py, fw, fh):
            edge = min(px, fw - 1 - px)
            if edge == 0 and mm.rng.random() < 0.6:
                return (0, 0, 0, 0)
            if py % 3 == 0 and edge <= 1 and mm.rng.random() < 0.5:
                return (0, 0, 0, 0)
            return mm.noisy(lerp(DEAD_FROND, DEAD_FROND_D, py / fh * 0.7), 0.1)
        for f in ("top", "bottom"):
            mm.paint(c, f, leaf)
        for f in ("front", "back", "left", "right"):
            mm.paint(c, f, lambda px, py, fw, fh: mm.noisy(DEAD_FROND_D, 0.05))

    m.fill_all({
        "bark": bark, "frond": frond,
        "root": lambda mm, c: mm.fill(c, BARK_D, amt=0.1, speck=0.2),
        "husk": lambda mm, c: mm.fill(c, hexc("#2e261c"), amt=0.1, speck=0.2),
    })
    save(m.img, os.path.join(TEX, "x_tree.png"))
    write_geo(os.path.join(GEO, "sonicexe_x_tree.geo.json"), [m.geometry()])


# =====================================================================
# Hanging body (shrouded, bloody)
# =====================================================================
def build_hanging_body():
    m = Model("geometry.sonicexe_hanging_body", 64, 64, scale=2, seed=404, bounds=(2, 4, (0, 1, 0)))
    rope = m.bone("rope", None, [0, 48, 0])
    m.cube(rope, [-0.5, 34, -0.5], [1, 14, 1], "rope")
    body = m.bone("body", rope, [0, 34, 0])
    m.cube(body, [-2.5, 28, -2.5], [5, 6, 5], "shroud", tag="head", rotation=[18, 0, 6], pivot=[0, 31, 0])
    m.cube(body, [-3.5, 14, -2], [7, 14, 4], "shroud", tag="torso")
    m.cube(body, [-5, 15, -1.5], [2, 12, 3], "shroud", tag="arm")
    m.cube(body, [3, 15, -1.5], [2, 12, 3], "shroud", tag="arm")
    m.cube(body, [-3, 0, -1.5], [3, 14, 3], "shroud", tag="leg")
    m.cube(body, [0, 1, -1.5], [3, 13, 3], "shroud", tag="leg")
    m.pack()

    def shroud(mm, c):
        mm.fill(c, hexc("#bdb3a1"), amt=0.08, speck=0.1, grad=0.25)
        for f in ("front", "back", "left", "right", "top", "bottom"):
            mm.paint(c, f, lambda px, py, fw, fh: mm.noisy(BLOOD if mm.rng.random() < 0.7 else BLOOD_D, 0.1)
                     if mm.rng.random() < (0.12 + 0.5 * (py / max(1, fh)) ** 2) else None)
        if c.tag == "head":
            x0, y0, fw, fh = mm.face_rect(c, "front")
            for dx in range(2, fw - 2):
                mm.img.putpixel((x0 + dx, y0 + fh - 3), (70, 0, 0, 255))
        for f in ("front", "back", "left", "right"):  # rope wraps
            mm.paint(c, f, lambda px, py, fw, fh: mm.noisy(hexc("#5a4a30"), 0.08) if py % 7 == 0 else None)

    m.fill_all({"shroud": shroud, "rope": lambda mm, c: mm.fill(c, hexc("#6b5a3a"), amt=0.1)})
    save(m.img, os.path.join(TEX, "hanging_body.png"))
    write_geo(os.path.join(GEO, "sonicexe_hanging_body.geo.json"), [m.geometry()])


# =====================================================================
# The gateway: a fleshy maw lined with teeth around a void with an eye
# =====================================================================
def build_gateway():
    S = 128
    img = Image.new("RGBA", (S * 2, S * 2), (0, 0, 0, 0))
    r = rnd(505)
    # (0,0) flesh ring with veins and dripping blood (oval)
    for y in range(S):
        for x in range(S):
            nx, ny = (x + 0.5 - 64) / 64, (y + 0.5 - 64) / 64
            d = math.hypot(nx * 1.0, ny * 0.78)
            wob = 0.05 * math.sin(math.atan2(ny, nx) * 9 + 1.3)
            if 0.55 + wob < d < 0.98 + wob:
                t = (d - 0.55) / 0.43
                col = lerp((150, 40, 52), (58, 6, 14), t)
                if r.random() < 0.08:
                    col = (90, 10, 30)
                if math.sin(math.atan2(ny, nx) * 31 + d * 20) > 0.92:
                    col = (40, 0, 8)  # veins
                img.putpixel((x, y), col + (150,))
            elif d <= 0.55 + wob and ny > 0.2 and r.random() < 0.03:
                pass
    # drips under the rim
    for k in range(18):
        x = r.randint(30, 98)
        y0 = int(64 + 0.5 * 64 * math.sqrt(max(0, 1 - ((x - 64) / 36) ** 2)) * 1.25)
        for y in range(y0, min(S, y0 + r.randint(4, 18))):
            img.putpixel((x, y), (110, 0, 8, 160))
    # (128,0) teeth ring: jagged white teeth pointing inward
    for y in range(S):
        for x in range(S):
            nx, ny = (x + 0.5 - 64) / 64, (y + 0.5 - 64) / 64
            d = math.hypot(nx, ny * 0.78)
            ang = math.atan2(ny, nx)
            tooth = (math.sin(ang * 26) + 1) / 2
            inner = 0.42 + 0.14 * (1 - tooth)
            if inner < d < 0.6:
                col = lerp((236, 226, 206), (150, 130, 110), (d - inner) / 0.18)
                if r.random() < 0.08:
                    col = (150, 30, 30)
                img.putpixel((128 + x, y), col + (255,))
    # (0,128) void: pure black oval with faint purple smoke
    for y in range(S):
        for x in range(S):
            nx, ny = (x + 0.5 - 64) / 64, (y + 0.5 - 64) / 64
            d = math.hypot(nx, ny * 0.78)
            if d < 0.62:
                col = (4, 0, 6)
                if r.random() < 0.05 * (d / 0.62):
                    col = (40, 10, 60)
                img.putpixel((x, 128 + y), col + (255,))
    # (128,128) the eye inside the void
    for y in range(S):
        for x in range(S):
            nx, ny = (x + 0.5 - 64) / 64, (y + 0.5 - 64) / 64
            if (nx / 0.95) ** 2 + (ny / 0.45) ** 2 <= 1:
                d = math.hypot(nx, ny)
                col = (220, 210, 200)
                if d < 0.42:
                    col = lerp((140, 90, 230), (60, 20, 120), d / 0.42)
                if d < 0.16:
                    col = (4, 0, 6)
                if r.random() < 0.05 and d >= 0.42:
                    col = (180, 20, 24)
                img.putpixel((128 + x, 128 + y), col + (110,))
    save(img, os.path.join(TEX, "x_gateway.png"))
    W, H = 56, 72
    geo = {
        "description": {"identifier": "geometry.sonicexe_x_gateway", "texture_width": 256, "texture_height": 256,
                        "visible_bounds_width": 5, "visible_bounds_height": 6, "visible_bounds_offset": [0, 2, 0]},
        "bones": [
            {"name": "root", "pivot": [0, 0, 0]},
            {"name": "face", "parent": "root", "pivot": [0, 36, 0]},
            {"name": "flesh", "parent": "face", "pivot": [0, 36, 0], "cubes": [
                plane([-W / 2, 36 - H / 2, 0], [W, H, 0], "north", [0, 0], [128, 128]),
                plane([-W / 2, 36 - H / 2, 0], [W, H, 0], "south", [0, 0], [128, 128])]},
            {"name": "void", "parent": "face", "pivot": [0, 36, 0], "cubes": [
                plane([-W / 2, 36 - H / 2, 0.5], [W, H, 0], "north", [0, 128], [128, 128])]},
            {"name": "teeth", "parent": "face", "pivot": [0, 36, 0], "cubes": [
                plane([-W / 2, 36 - H / 2, -0.5], [W, H, 0], "north", [128, 0], [128, 128])]},
            {"name": "inner_eye", "parent": "face", "pivot": [0, 36, -0.3], "cubes": [
                plane([-12, 30, -0.3], [24, 12, 0], "north", [128, 128], [128, 128])]},
        ],
    }
    write_geo(os.path.join(GEO, "sonicexe_x_gateway.geo.json"), [geo])


def red_flower():
    src = Image.open(os.path.join(TEX, "eye_flower_green.png")).convert("RGBA")
    px = src.load()
    for y in range(src.height):
        for x in range(src.width):
            r_, g_, b_, a_ = px[x, y]
            if a_ and g_ > r_ and g_ > b_:  # greens -> crimson / black
                v = (r_ + g_ + b_) / 3
                px[x, y] = (int(min(255, v * 1.25)), int(v * 0.12), int(v * 0.18), a_) if v > 95 else (int(v * 0.35), int(v * 0.1), int(v * 0.15), a_)
    save(src, os.path.join(TEX, "eye_flower_red.png"))


def god_textures():
    """Corrupted Chaos Emerald and Xoniezer's Eye icons, and the eyes-in-the-dark particle sheet."""
    items = os.path.join(os.path.dirname(TEX), "items")
    # --- Corrupted Chaos Emerald: a cut gem, almost black, bleeding red light
    rows = [".....######.....", "....########....", "...##########...", "..############..", ".##############.",
            "################", ".##############.", "..############..", "...##########...", "....########....",
            ".....######.....", "......####......", ".......##......."]
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    for r, row in enumerate(rows):
        y = r + 1
        for x, ch in enumerate(row):
            if ch != "#":
                continue
            edge = x == 0 or x == 15 or row[x - 1] != "#" or (x + 1 < 16 and row[x + 1] != "#") or r == 0 or r == len(rows) - 1 \
                or rows[r - 1][x] != "#" or (r + 1 < len(rows) and rows[r + 1][x] != "#")
            if edge:
                c = (16, 0, 2)
            elif y <= 6:  # top facets catch the light
                c = (200, 22, 30) if (x + y) % 5 == 0 else (140, 8, 16) if x < 8 else (96, 4, 10)
            else:
                c = (70, 2, 8) if x < 8 else (40, 0, 5)
            if abs((x - 4) - (y - 3)) == 0 and 3 <= y <= 11:  # a black crack through it
                c = (4, 0, 0)
            img.putpixel((x, y), c + (255,))
    for (x, y) in ((5, 3), (6, 3), (5, 4)):
        img.putpixel((x, y), (255, 150, 150, 255))
    save(img, os.path.join(items, "dark_emerald.png"))
    # --- Xoniezer's Eye: a black eye with a red rim and his white pinpoint pupil, on purple strings
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    for y in range(16):
        for x in range(16):
            d = math.hypot(x - 7.5, y - 6.5)
            if d > 6.6:
                continue
            c = (58, 18, 80) if d > 5.7 else (150, 8, 18) if d > 4.6 else (10, 6, 14)
            if d <= 4.6 and (x + 2 * y) % 7 == 0 and d > 2.5:
                c = (70, 0, 10)
            img.putpixel((x, y), c + (255,))
    for (x, y) in ((7, 6), (8, 6), (7, 7), (8, 7)):
        img.putpixel((x, y), (255, 255, 255, 255))
    for (x, y) in ((6, 6), (9, 7), (7, 5), (8, 8)):
        img.putpixel((x, y), (120, 120, 130, 255))
    for sx in (5, 8, 11):
        for y in range(13, 16):
            img.putpixel((sx + (y - 13) * (1 if sx > 8 else -1 if sx < 8 else 0), y), (130, 60, 170, 255))
    save(img, os.path.join(items, "void_eye.png"))
    # --- eyes particle: top half red (Sonic.exe), bottom half white (Xoniezer)
    img = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    for half, core, glow in ((0, (255, 50, 36), (160, 0, 0)), (16, (255, 255, 255), (150, 150, 165))):
        for cx in (9.5, 22.5):
            for y in range(16):
                for x in range(32):
                    dx, dy = (x + 0.5 - cx) / 4.2, (y + 0.5 - 8) / 2.6
                    d = math.hypot(dx, dy)
                    if d > 1.0:
                        continue
                    if d < 0.42:
                        c, a = core, 255
                    else:
                        c, a = glow, int(255 * (1.0 - d) / 0.58 * 0.75)
                    old = img.getpixel((x, y + half))
                    if a > old[3]:
                        img.putpixel((x, y + half), c + (a,))
    out = os.path.join(os.path.dirname(TEX), "particle")
    os.makedirs(out, exist_ok=True)
    save(img, os.path.join(out, "sonicexe_eyes.png"))


def main():
    for fn in (build_x_sky, build_sky_eye, build_x_tree, build_hanging_body, build_gateway, red_flower, god_textures):
        fn()
        print("built", fn.__name__)


if __name__ == "__main__":
    main()
