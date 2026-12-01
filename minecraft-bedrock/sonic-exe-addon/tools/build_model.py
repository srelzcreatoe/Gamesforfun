#!/usr/bin/env python3
"""Generate the Sonic.exe entity model, its texture and the item icon.

Writes:
  packs/SonicEXE_RP/models/entity/sonic_exe.geo.json
  packs/SonicEXE_RP/textures/entity/sonic_exe.png
  packs/SonicEXE_RP/textures/items/cursed_cartridge.png

Coordinates follow the Bedrock geometry convention: units are model pixels
(16 = one block), +Y is up, the model faces -Z, and the entity's RIGHT side is
-X. Every cube uses box UV; the packer below assigns UV origins and the painter
paints each face by name ("front", "back", "right", "left", "top", "bottom"),
where right/left mean the entity's own right/left.

The texture is drawn at S texels per UV unit (UV space 128x128, image 256x256)
so the face, eyes and teeth get finer detail than the cube grid.
"""
import json
import math
import os
import random

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
RP = os.path.join(ROOT, "packs", "SonicEXE_RP")

UV_W = UV_H = 128
S = 2
rng = random.Random(1991)

# ----------------------------------------------------------------- palette
BLUE = (34, 46, 168)
BLUE_D = (18, 25, 105)
BLUE_L = (52, 68, 205)
LEG_BLUE = (28, 38, 140)
TAN = (214, 160, 112)
TAN_D = (176, 124, 82)
WHITE = (230, 230, 232)
WHITE_D = (172, 172, 180)
SHOE = (40, 40, 48)
SHOE_BAND = (122, 122, 132)
SOLE = (80, 80, 88)
BLACK = (6, 4, 6)
PUPIL = (255, 52, 40)
PUPIL_HALO = (150, 0, 0)
TOOTH = (236, 226, 166)
TOOTH_D = (156, 122, 76)
GUM = (58, 6, 8)
BLOOD = (128, 4, 4)
BLOOD_D = (86, 0, 0)


def clamp(v):
    return max(0, min(255, int(round(v))))


def mul(c, f):
    return tuple(clamp(ch * f) for ch in c[:3])


def lerp(a, b, t):
    return tuple(clamp(a[i] + (b[i] - a[i]) * t) for i in range(3))


def noisy(c, amt=0.07, speck=0.06, alpha=255):
    f = 1.0 + rng.uniform(-amt, amt)
    if rng.random() < speck:
        f *= 0.86
    return mul(c, f) + (alpha,)


# ----------------------------------------------------------------- model
class Bone:
    def __init__(self, name, parent, pivot, rotation=None):
        self.name = name
        self.parent = parent
        self.pivot = list(pivot)
        self.rotation = list(rotation) if rotation else None
        self.cubes = []


class Cube:
    def __init__(self, bone, origin, size, mat, rotation=None, pivot=None, tag=""):
        self.bone = bone
        self.origin = list(origin)
        self.size = list(size)
        self.mat = mat
        self.rotation = list(rotation) if rotation else None
        self.pivot = list(pivot) if pivot else None
        self.tag = tag
        self.uv = None
        for s in size:
            assert float(s).is_integer(), (tag, size)


BONES = []


def bone(name, parent, pivot, rotation=None):
    b = Bone(name, parent, pivot, rotation)
    BONES.append(b)
    return b


def cube(b, origin, size, mat, rotation=None, pivot=None, tag=""):
    c = Cube(b, origin, size, mat, rotation, pivot, tag)
    b.cubes.append(c)
    return c


def mirror_x(v):
    """Mirror a pivot/point across the YZ plane."""
    return [-v[0], v[1], v[2]]


def mirror_origin(origin, size):
    return [-(origin[0] + size[0]), origin[1], origin[2]]


def mirror_rot(r):
    return [r[0], -r[1], -r[2]] if r else None


# -- skeleton -------------------------------------------------------------
root = bone("root", None, [0, 0, 0])
body = bone("body", "root", [0, 17, 0], [17, 0, 0])
cube(body, [-3, 17, -2], [6, 10, 4], "blue", tag="torso")
cube(body, [-1, 22, 1], [2, 2, 3], "blue", rotation=[-35, 0, 0], pivot=[0, 23, 2], tag="back_spike")
cube(body, [-1, 19, 1], [2, 2, 3], "blue", rotation=[-40, 0, 0], pivot=[0, 20, 2], tag="back_spike")

head = bone("head", "body", [0, 27, 0], [-12, 0, 0])
cube(head, [-5, 28, -4.5], [10, 10, 9], "blue", tag="skull")
cube(head, [-1.5, 25.5, -1.5], [3, 3, 3], "blue", tag="neck")
cube(head, [-4, 28, -6.5], [8, 4, 2], "tan", tag="muzzle")
cube(head, [-1, 31.5, -7.5], [2, 1, 1], "black", tag="nose")


def ear(side):
    sgn = -1 if side == "right" else 1
    b = bone(f"{side}_ear", "head", [3.5 * sgn, 37.5, -1], [-10, 0, 18 * sgn])
    for (w, h, y) in [(3, 2, 37.5), (2, 2, 39.5), (1, 1, 41.5)]:
        x0 = 3.5 * sgn - w / 2
        cube(b, [x0, y, -1.5], [w, h, 1], "blue", tag=f"ear{w}")


ear("right")
ear("left")


def quill(name, pivot, rot, segs):
    b = bone(name, "head", pivot, rot)
    z = pivot[2]
    n = len(segs)
    for i, (w, h, ln) in enumerate(segs):
        cube(b, [pivot[0] - w / 2, pivot[1] - h / 2, z], [w, h, ln], "quill", tag=f"q{i}/{n}")
        z += ln


BIG = [(5, 4, 5), (4, 3, 4), (3, 2, 4), (2, 1, 3)]
MID = [(4, 4, 5), (3, 3, 4), (2, 2, 4), (1, 1, 3)]
SMALL = [(4, 3, 4), (3, 2, 3), (2, 1, 3)]
quill("quill_top", [0, 36, 2], [38, 0, 0], BIG)
quill("quill_upper_right", [-2.5, 34.5, 2], [12, -32, 0], MID)
quill("quill_upper_left", [2.5, 34.5, 2], [12, 32, 0], MID)
quill("quill_lower_right", [-2.5, 30.5, 2], [-26, -26, 0], MID)
quill("quill_lower_left", [2.5, 30.5, 2], [-26, 26, 0], MID)
quill("quill_bottom", [0, 29.5, 2], [-42, 0, 0], SMALL)


def arm(side):
    """Build the right arm, mirror for the left one."""
    m = side == "left"

    def o(origin, size):
        return mirror_origin(origin, size) if m else origin

    def p(v):
        return mirror_x(v) if m else v

    def r(v):
        return mirror_rot(v) if m else v

    a = bone(f"{side}_arm", "body", p([-4, 26, 0]), r([-6, 0, 7]))
    cube(a, o([-5, 19, -1], [2, 8, 2]), [2, 8, 2], "tan", tag="upper_arm")
    f = bone(f"{side}_forearm", a.name, p([-4, 19.5, 0]), r([-12, 0, 0]))
    cube(f, o([-5, 13, -1], [2, 7, 2]), [2, 7, 2], "tan", tag="forearm")
    cube(f, o([-6, 11, -2], [4, 3, 4]), [4, 3, 4], "cuff", tag="cuff")
    h = bone(f"{side}_hand", f.name, p([-4, 11, 0]))
    cube(h, o([-5.5, 8, -2], [3, 3, 4]), [3, 3, 4], "glove", tag="palm")
    cube(h, o([-4.5, 4, -2], [1, 4, 1]), [1, 4, 1], "glove", rotation=r([-14, 0, 0]),
         pivot=p([-4, 8, -1.5]), tag="finger")
    cube(h, o([-4.5, 3, -0.5], [1, 5, 1]), [1, 5, 1], "glove", tag="finger")
    cube(h, o([-4.5, 4, 1], [1, 4, 1]), [1, 4, 1], "glove", rotation=r([14, 0, 0]),
         pivot=p([-4, 8, 1.5]), tag="finger")
    cube(h, o([-3, 6, -2.5], [1, 3, 1]), [1, 3, 1], "glove", rotation=r([-25, 0, -20]),
         pivot=p([-2.5, 9, -2]), tag="finger")


arm("right")
arm("left")


def leg(side):
    m = side == "left"

    def o(origin, size):
        return mirror_origin(origin, size) if m else origin

    lg = bone(f"{side}_leg", "root", mirror_x([-2, 17, 0]) if m else [-2, 17, 0])
    cube(lg, o([-3, 4, -1], [2, 13, 2]), [2, 13, 2], "leg", tag="leg")
    cube(lg, o([-3.5, 3, -1.5], [3, 2, 3]), [3, 2, 3], "ankle", tag="ankle")
    cube(lg, o([-4, 0, -5.5], [4, 3, 8]), [4, 3, 8], "shoe", tag="shoe")
    cube(lg, o([-3.5, 0, -6.5], [3, 2, 1]), [3, 2, 1], "shoe", tag="toe")


leg("right")
leg("left")

ALL_CUBES = [c for b in BONES for c in b.cubes]


# ----------------------------------------------------------------- UV packing
def footprint(c):
    w, h, d = (int(v) for v in c.size)
    return 2 * d + 2 * w, d + h


def pack():
    cubes = sorted(ALL_CUBES, key=lambda c: (-footprint(c)[1], -footprint(c)[0]))
    x = y = shelf_h = 0
    for c in cubes:
        fw, fh = footprint(c)
        if x + fw > UV_W:
            x = 0
            y += shelf_h
            shelf_h = 0
        c.uv = [x, y]
        x += fw
        shelf_h = max(shelf_h, fh)
    assert y + shelf_h <= UV_H, f"UV overflow: {y + shelf_h}"
    return y + shelf_h


# ----------------------------------------------------------------- painting
IMG = Image.new("RGBA", (UV_W * S, UV_H * S), (0, 0, 0, 0))


def face_rect(c, face):
    u, v = c.uv
    w, h, d = (int(s) for s in c.size)
    x, y, fw, fh = {
        "right": (u, v + d, d, h),
        "front": (u + d, v + d, w, h),
        "left": (u + d + w, v + d, d, h),
        "back": (u + 2 * d + w, v + d, w, h),
        "top": (u + d, v, w, d),
        "bottom": (u + d + w, v, w, d),
    }[face]
    return x * S, y * S, fw * S, fh * S


FACES = ["right", "front", "left", "back", "top", "bottom"]


def paint(c, face, fn):
    """fn(px, py, fw, fh) -> RGBA tuple or None (keep)."""
    x0, y0, fw, fh = face_rect(c, face)
    for py in range(fh):
        for px in range(fw):
            col = fn(px, py, fw, fh)
            if col is not None:
                IMG.putpixel((x0 + px, y0 + py), col)


def fill(c, base, amt=0.07, speck=0.06, top=1.1, bottom=0.72, grad=0.16):
    for face in FACES:
        if face == "top":
            paint(c, face, lambda px, py, fw, fh: noisy(mul(base, top), amt, speck))
        elif face == "bottom":
            paint(c, face, lambda px, py, fw, fh: noisy(mul(base, bottom), amt, speck))
        else:
            paint(c, face, lambda px, py, fw, fh: noisy(mul(base, 1.0 - grad * py / max(1, fh - 1)), amt, speck))


def in_ellipse(x, y, cx, cy, rx, ry):
    return ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.0


# -- face -------------------------------------------------------------------
# Hand-drawn pixel maps. Column 0 is the entity's right (the viewer's left when
# looking at the face). Legend:
#   B blue  b dark blue  K black  R glowing pupil  T tan  X blood  x dark blood
#   G gum/lip  W tooth  . keep base colour
SKULL_FRONT = [  # 20 x 20; rows 12-19 (cols 2-17) sit behind the muzzle
    "BBBBBBBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBBBBBBB",
    "BBbBBBBBBBBBBBBBBbBB",
    "BBKKbBBBBBBBBBBbKKBB",
    "BKKKKKbBBBBBBbKKKKKB",
    "BKKKKKKKbBBbKKKKKKKB",
    "BKKKKKKKKbbKKKKKKKKB",
    "BKKKKKKRRKKRRKKKKKKB",
    "BKKKKKKRRKKRRKKKKKKB",
    "BTKKKKKKKKKKKKKKKKTB",
    "BTTXKKKKKTTKKKKKXTTB",
    "TTTXTTTTTTTTTTTTXTTT",
    "TTTXTTTTTTTTTTTTXTTT",
    "BTTxTTTTTTTTTTTTxTTB",
    "BTTTTTTTTTTTTTTTTTTB",
    "BTTTTTTTTTTTTTTTTTTB",
    "BBTTTTTTTTTTTTTTTTBB",
    "BBTTTTTTTTTTTTTTTTBB",
    "BBBTTTTTTTTTTTTTTBBB",
]
MUZZLE_FRONT = [  # 16 x 8
    "TXTTTTTTTTTTTTXT",
    "TXTTTTTTTTTTTTXT",
    "XGGTTTTTTTTTTGGX",
    "xGWGGGGGGGGGGWGx",
    "TGWWWWWWWWWWWWGT",
    "TGWWWWWWWWWWWWGT",
    "TxGGGGGGGGGGGGxT",
    "TTGWWWWWWWWWWGTT",
]


def map_painter(rows, base):
    def fn(px, py, fw, fh):
        assert len(rows) == fh and len(rows[0]) == fw, (fw, fh)
        ch = rows[py][px]
        if ch == ".":
            return None
        if ch == "B":
            return noisy(base, 0.07)
        if ch == "b":
            return noisy(BLUE_D, 0.05)
        if ch == "K":
            return BLACK + (255,)
        if ch == "R":
            # Low alpha = glow under entity_emissive_alpha (never fully clear).
            hot = (px + py) % 2 == 0
            return (PUPIL if hot else (215, 24, 20)) + (70,)
        if ch == "T":
            return noisy(TAN, 0.05)
        if ch == "X":
            return noisy(BLOOD, 0.08)
        if ch == "x":
            return noisy(BLOOD_D, 0.06)
        if ch == "G":
            return noisy(GUM, 0.12)
        if ch == "W":
            tooth = TOOTH_D if (px - 2) % 3 == 2 else TOOTH
            if py >= 7:
                tooth = mul(tooth, 0.9)
            if rng.random() < 0.1:
                tooth = lerp(tooth, BLOOD, 0.4)
            return noisy(tooth, 0.04, 0.0)
        raise ValueError(ch)
    return fn


def paint_skull(c):
    fill(c, BLUE)
    paint(c, "front", map_painter(SKULL_FRONT, BLUE))

    # Tan cheeks wrap around the sides toward the face.
    def right_side(px, py, fw, fh):  # image right edge touches the front
        if py >= 11 and in_ellipse(px + 0.5, py + 0.5, fw, fh, 5.0, 9.0):
            return noisy(TAN, 0.05)
        return None

    def left_side(px, py, fw, fh):  # image left edge touches the front
        if py >= 11 and in_ellipse(px + 0.5, py + 0.5, 0, fh, 5.0, 9.0):
            return noisy(TAN, 0.05)
        return None

    paint(c, "right", right_side)
    paint(c, "left", left_side)


def paint_muzzle(c):
    fill(c, TAN, amt=0.05, grad=0.12)
    paint(c, "top", lambda px, py, fw, fh: noisy(BLOOD, 0.08) if px in (1, 14) else None)
    paint(c, "front", map_painter(MUZZLE_FRONT, TAN))


def paint_torso(c):
    fill(c, BLUE)

    def front(px, py, fw, fh):  # 12 x 20
        x, y = px + 0.5, py + 0.5
        if in_ellipse(x, y, fw / 2, 11.8, 4.7, 8.6):
            if (px, py) in DRIPS:
                return noisy(BLOOD, 0.06)
            return noisy(lerp(TAN, TAN_D, py / fh * 0.5), 0.05)
        return None

    DRIPS = {(4, 4), (4, 5), (4, 6), (8, 4), (8, 5)}
    paint(c, "front", front)


def paint_ear(c):
    fill(c, BLUE)
    w = int(c.size[0]) * S
    if w >= 4:
        def front(px, py, fw, fh):
            inset = 1 if w == 6 else 1
            if inset <= px < fw - inset and (py >= 1 or w == 4):
                return noisy(TAN, 0.05)
            return None
        paint(c, "front", front)


def paint_quill(c):
    i, n = (int(v) for v in c.tag[1:].split("/"))
    t = i / max(1, n - 1)
    base = lerp(BLUE, BLUE_D, t * 0.85)
    fill(c, base, amt=0.08, top=1.16, bottom=0.68, grad=0.2)


def paint_shoe(c):
    fill(c, SHOE, amt=0.08, top=1.15, bottom=0.8, grad=0.05)
    if c.tag == "toe":
        paint(c, "front", lambda px, py, fw, fh: noisy(mul(SHOE, 1.25), 0.06))
        return
    band = range(4, 8)  # texels from the toe end of the shoe

    def top(px, py, fw, fh):
        if (fh - 1 - py) in band:
            return noisy(SHOE_BAND, 0.06)
        return None

    def right(px, py, fw, fh):
        if (fw - 1 - px) in band and py < 4:
            return noisy(SHOE_BAND, 0.06)
        if py == fh - 1:
            return noisy(SOLE, 0.05)
        return None

    def left(px, py, fw, fh):
        if px in band and py < 4:
            return noisy(SHOE_BAND, 0.06)
        if py == fh - 1:
            return noisy(SOLE, 0.05)
        return None

    def front_back(px, py, fw, fh):
        if py == fh - 1:
            return noisy(SOLE, 0.05)
        return None

    paint(c, "top", top)
    paint(c, "right", right)
    paint(c, "left", left)
    paint(c, "front", front_back)
    paint(c, "back", front_back)


def paint_glove(c):
    fill(c, WHITE, amt=0.04, speck=0.03, top=1.0, bottom=0.8, grad=0.18)
    if c.tag == "finger":
        for face in ("front", "back", "left", "right"):
            paint(c, face, lambda px, py, fw, fh: noisy(WHITE_D, 0.05) if py >= fh - 1 else None)


def paint_cuff(c):
    fill(c, WHITE, amt=0.06, speck=0.1, top=1.0, bottom=0.8, grad=0.05)
    for face in ("front", "back", "left", "right"):
        paint(c, face, lambda px, py, fw, fh: noisy(WHITE_D, 0.06) if py in (0, fh - 1) else None)


def paint_nose(c):
    fill(c, BLACK, amt=0.0, speck=0.0)
    x0, y0, _, _ = face_rect(c, "front")
    IMG.putpixel((x0 + 1, y0), (70, 70, 80, 255))


def paint_all():
    for c in ALL_CUBES:
        if c.tag == "skull":
            paint_skull(c)
        elif c.tag == "muzzle":
            paint_muzzle(c)
        elif c.tag == "torso":
            paint_torso(c)
        elif c.tag.startswith("ear"):
            paint_ear(c)
        elif c.mat == "quill":
            paint_quill(c)
        elif c.mat == "shoe":
            paint_shoe(c)
        elif c.mat == "glove":
            paint_glove(c)
        elif c.mat == "cuff":
            paint_cuff(c)
        elif c.mat == "black":
            paint_nose(c)
        elif c.mat == "ankle":
            fill(c, SHOE_BAND, amt=0.07, top=1.2, bottom=0.8, grad=0.2)
        elif c.mat == "tan":
            fill(c, TAN, amt=0.05, grad=0.12)
        elif c.mat == "leg":
            fill(c, LEG_BLUE, grad=0.12)
        else:
            fill(c, BLUE)


# ----------------------------------------------------------------- export
def num(v):
    return int(v) if float(v).is_integer() else round(v, 4)


def geo_json():
    bones = []
    for b in BONES:
        jb = {"name": b.name, "pivot": [num(v) for v in b.pivot]}
        if b.parent:
            jb["parent"] = b.parent
        if b.rotation and any(b.rotation):
            jb["rotation"] = [num(v) for v in b.rotation]
        if b.cubes:
            jb["cubes"] = []
            for c in b.cubes:
                jc = {"origin": [num(v) for v in c.origin], "size": [num(v) for v in c.size], "uv": c.uv}
                if c.rotation and any(c.rotation):
                    jc["pivot"] = [num(v) for v in c.pivot]
                    jc["rotation"] = [num(v) for v in c.rotation]
                jb["cubes"].append(jc)
        bones.append(jb)
    return {
        "format_version": "1.12.0",
        "minecraft:geometry": [{
            "description": {
                "identifier": "geometry.sonic_exe",
                "texture_width": UV_W,
                "texture_height": UV_H,
                "visible_bounds_width": 4,
                "visible_bounds_height": 4,
                "visible_bounds_offset": [0, 1.5, 0],
            },
            "bones": bones,
        }],
    }


def cartridge_icon():
    """16x16 item icon: a scorched game cartridge with a bloody label."""
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    r = random.Random(7)
    body = (52, 52, 58)
    for y in range(1, 15):
        for x in range(2, 14):
            if y >= 12 and (x < 4 or x > 11):
                continue  # notched connector edge
            c = body
            if x in (2, 13) or y == 1:
                c = (30, 30, 34)
            if y >= 12:
                c = (176, 140, 40) if x % 2 == 0 else (120, 92, 24)  # gold contacts
            if y in (2, 3) and 4 <= x <= 11 and x % 2 == 1:
                c = (38, 38, 44)  # grip ridges
            f = 1 + r.uniform(-0.06, 0.06)
            img.putpixel((x, y), tuple(clamp(ch * f) for ch in c) + (255,))
    # label
    for y in range(5, 11):
        for x in range(4, 12):
            c = (22, 30, 120) if y < 8 else (18, 18, 22)
            img.putpixel((x, y), c + (255,))
    # two red eyes on the label
    for (x, y) in ((6, 6), (9, 6)):
        img.putpixel((x, y), (255, 30, 30, 255))
    # grin
    for x in range(5, 11):
        img.putpixel((x, 8), (220, 210, 150, 255))
    # blood smear
    for (x, y) in ((5, 9), (5, 10), (6, 10), (10, 9), (10, 10), (11, 11), (4, 11), (3, 12)):
        img.putpixel((x, y), (130, 0, 0, 255))
    return img


def main():
    used_h = pack()
    paint_all()
    os.makedirs(os.path.join(RP, "models", "entity"), exist_ok=True)
    os.makedirs(os.path.join(RP, "textures", "entity"), exist_ok=True)
    os.makedirs(os.path.join(RP, "textures", "items"), exist_ok=True)
    with open(os.path.join(RP, "models", "entity", "sonic_exe.geo.json"), "w") as f:
        json.dump(geo_json(), f, indent=2)
    IMG.save(os.path.join(RP, "textures", "entity", "sonic_exe.png"))
    cartridge_icon().save(os.path.join(RP, "textures", "items", "cursed_cartridge.png"))
    print(f"bones={len(BONES)} cubes={len(ALL_CUBES)} uv_rows_used={used_h}/{UV_H}")


if __name__ == "__main__":
    main()
