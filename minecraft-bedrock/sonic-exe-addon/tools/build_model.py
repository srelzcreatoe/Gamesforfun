#!/usr/bin/env python3
"""Generate the Sonic.exe model + texture (and the cursed cartridge icon).

Writes:
  packs/SonicEXE_RP/models/entity/sonic_exe.geo.json
  packs/SonicEXE_RP/textures/entity/sonic_exe.png
  packs/SonicEXE_RP/textures/items/cursed_cartridge.png

Bones worth knowing about (animations reference them):
  root            everything except the spin ball
  body/head       torso and head (head holds ears + quills)
  *_arm/_forearm/_hand, *_leg
  tentacle_1..4   flesh tentacles on his back (seg0..seg5 chains); hidden
                  unless he is using them or is enraged
  ball            the spin-dash ball; hidden unless spin-dashing
"""
import os
import random

from PIL import Image

from modelkit import Model, write_geo, save, mul, lerp, in_ellipse, clamp
from charkit import fluffy_quill, glove_hand, fluff_ring, side_fns, invisible_skin

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
RP = os.path.join(ROOT, "packs", "SonicEXE_RP")

# ----------------------------------------------------------------- palette
BLUE = (34, 46, 168)
BLUE_D = (18, 25, 105)
LEG_BLUE = (28, 38, 140)
TAN = (214, 160, 112)
TAN_D = (176, 124, 82)
FLESH = (226, 160, 128)
FLESH_D = (168, 104, 82)
WHITE = (230, 230, 232)
WHITE_D = (172, 172, 180)
SHOE = (40, 40, 48)
SHOE_BAND = (122, 122, 132)
SOLE = (80, 80, 88)
BLACK = (6, 4, 6)
PUPIL = (255, 52, 40)
PUPIL_2 = (215, 24, 20)
RIM = (70, 8, 10)
BLOOD = (128, 4, 4)
BLOOD_D = (86, 0, 0)

M = Model("geometry.sonic_exe", 128, 224, scale=2, seed=1991, bounds=(5, 5, (0, 1.5, 0)))


def mirror_origin(origin, size):
    return [-(origin[0] + size[0]), origin[1], origin[2]]


# ----------------------------------------------------------------- skeleton
root = M.bone("root", None, [0, 0, 0])
body = M.bone("body", root, [0, 17, 0], [17, 0, 0])
M.cube(body, [-3, 17, -2], [6, 10, 4], "blue", tag="torso")
M.cube(body, [-1, 22, 1], [2, 2, 3], "blue", rotation=[-35, 0, 0], pivot=[0, 23, 2], tag="spike")
M.cube(body, [-1, 19, 1], [2, 2, 3], "blue", rotation=[-40, 0, 0], pivot=[0, 20, 2], tag="spike")

head = M.bone("head", body, [0, 27, 0], [-12, 0, 0])
M.cube(head, [-5, 28, -4.5], [10, 10, 9], "blue", tag="skull")
M.cube(head, [-1.5, 25.5, -1.5], [3, 3, 3], "blue", tag="neck")
# The muzzle is split so his jaw can drop open; closed, the grin looks the same.
M.cube(head, [-4, 30, -6.5], [8, 2, 2], "tan", tag="muzzle_top")
M.cube(head, [-3.5, 28.3, -5.6], [7, 2, 1], "black", tag="mouth")
M.cube(head, [-1, 31.5, -7.5], [2, 1, 1], "black", tag="nose")
jaw = M.bone("jaw", head, [0, 30, -4.5])
M.cube(jaw, [-4, 28, -6.5], [8, 2, 2], "tan", tag="jaw")


def ear(side):
    sgn = -1 if side == "right" else 1
    b = M.bone(f"{side}_ear", head, [3.5 * sgn, 37.5, -1], [-10, 0, 18 * sgn])
    for (w, h, y) in [(3, 2, 37.5), (2, 2, 39.5), (1, 1, 41.5)]:
        M.cube(b, [3.5 * sgn - w / 2, y, -1.5], [w, h, 1], "blue", tag=f"ear{w}")


ear("right")
ear("left")


# Long fluffy quills that sweep back and flow down, dark at the tips.
BIG = [(9, 5, 4), (9, 5, 4), (8, 5, 4), (7, 4, 4), (6, 3, 3), (4, 3, 3), (3, 2, 3)]
MED = [(8, 4, 4), (7, 4, 4), (7, 4, 3), (6, 3, 3), (5, 3, 3), (4, 2, 3), (2, 2, 2)]
QUILLS = [
    ("quill_top", [0, 37, 0], [26, 0, 0], BIG, [-10, -12, -14, -14, -12, -10]),
    ("quill_ur", [-3, 35.5, 2], [10, -20, 10], BIG, [-10, -12, -14, -14, -12, -8]),
    ("quill_ul", [3, 35.5, 2], [10, 20, -10], BIG, [-10, -12, -14, -14, -12, -8]),
    ("quill_mr", [-3.5, 32.5, 3], [-4, -28, 14], MED, [-12, -13, -13, -12, -10, -8]),
    ("quill_ml", [3.5, 32.5, 3], [-4, 28, -14], MED, [-12, -13, -13, -12, -10, -8]),
    ("quill_lr", [-2.5, 29.5, 3.5], [-24, -18, 10], MED, [-9, -10, -10, -9, -7, -6]),
    ("quill_ll", [2.5, 29.5, 3.5], [-24, 18, -10], MED, [-9, -10, -10, -9, -7, -6]),
    ("quill_back", [0, 31.5, 4], [-12, 0, 0], BIG, [-10, -12, -12, -10, -9, -8]),
]
for name, piv, rot, segs, curl in QUILLS:
    fluffy_quill(M, head, name, piv, rot, segs, curl)


def arm(side):
    o, p, r = side_fns(side)
    a = M.bone(f"{side}_arm", body, p([-4, 26, 0]), r([-6, 0, 7]))
    M.cube(a, o([-5, 19, -1], [2, 8, 2]), [2, 8, 2], "tan", tag="upper_arm")
    f = M.bone(f"{side}_forearm", a, p([-4, 19.5, 0]), r([-12, 0, 0]))
    M.cube(f, o([-5, 13, -1], [2, 7, 2]), [2, 7, 2], "tan", tag="forearm")
    cuff = M.bone(f"{side}_cuff", f, p([-4, 13, 0]))
    fluff_ring(M, cuff, side, (-4, 0), 11, 3, 4, "cuff", tag="cuff")
    glove_hand(M, side, f, (-4, 11), (3, 3, 4), finger=(1, 2, 2), mat="glove")


arm("right")
arm("left")


def leg(side):
    o, p, r = side_fns(side)
    lg = M.bone(f"{side}_leg", root, p([-2, 17, 0]))
    M.cube(lg, o([-3, 10, -1], [2, 7, 2]), [2, 7, 2], "leg", tag="thigh")
    shin = M.bone(f"{side}_shin", lg, p([-2, 10, 0]))
    M.cube(shin, o([-3, 5, -1], [2, 5, 2]), [2, 5, 2], "leg", tag="shin")
    sock = M.bone(f"{side}_sock", shin, p([-2, 5, 0]))
    fluff_ring(M, sock, side, (-2, 0), 3, 2, 3, "ankle", tag="ankle")
    foot = M.bone(f"{side}_foot", shin, p([-2, 3, 0]))
    M.cube(foot, o([-4, 0, -5.5], [4, 3, 8]), [4, 3, 8], "shoe", tag="shoe")
    M.cube(foot, o([-3.5, 0, -6.5], [3, 2, 1]), [3, 2, 1], "shoe", tag="toe")


leg("right")
leg("left")

# Tentacles: chains growing out of his back (+Z), fanned out.
TENTACLES = [
    # name, root pivot, rest rotation
    ("tentacle_1", [-1.5, 25, 2], [30, -38, 0]),
    ("tentacle_2", [1.5, 25, 2], [30, 38, 0]),
    ("tentacle_3", [-1.5, 21, 2], [-12, -55, 0]),
    ("tentacle_4", [1.5, 21, 2], [-12, 55, 0]),
]
SEGS = [(3, 3), (3, 3), (2, 3), (2, 3), (2, 3), (1, 3)]
for name, piv, rot in TENTACLES:
    parent = body
    z = piv[2]
    for i, (w, ln) in enumerate(SEGS):
        curl = [10 if i % 2 == 0 else -6, 0, 0] if i else rot
        b = M.bone(f"{name}_seg{i}", parent, [piv[0], piv[1], z], curl)
        M.cube(b, [piv[0] - w / 2, piv[1] - w / 2, z], [w, w, ln], "flesh", tag=f"t{i}")
        parent = b
        z += ln
    tip = M.bone(f"{name}_tip", parent, [piv[0], piv[1], z], [14, 0, 0])
    M.cube(tip, [piv[0] - 0.5, piv[1] - 0.5, z], [1, 1, 2], "flesh_d", tag="tip")

# Spin-dash ball (separate from root so it can be shown while the body hides).
ball = M.bone("ball", None, [0, 9, 0])
M.cube(ball, [-5, 4, -5], [10, 10, 10], "ball", tag="ball_core")
M.cube(ball, [-6, 5, -4], [12, 8, 8], "ball", tag="ball_x")
M.cube(ball, [-4, 3, -4], [8, 12, 8], "ball", tag="ball_y")
M.cube(ball, [-4, 5, -6], [8, 8, 12], "ball", tag="ball_z")
M.cube(ball, [-2, 9, 5], [4, 3, 4], "quill", rotation=[25, 0, 0], pivot=[0, 10, 5], tag="q1/3")
M.cube(ball, [-1.5, 5, 5], [3, 3, 4], "quill", rotation=[-20, 0, 0], pivot=[0, 6, 5], tag="q1/3")

# ----------------------------------------------------------------- face maps
# Column 0 is the entity's right (the viewer's left). Legend:
#   B blue  K black  R glowing pupil  T tan  X blood  x dark blood  r lip rim
SKULL_FRONT = [  # 20 x 20; rows 12-19 (cols 2-17) sit behind the muzzle
    "BBBBBBBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBBBBBBB",
    "BBBBKKKKBBBBKKKKBBBB",
    "BBBKKKKKKBBKKKKKKBBB",
    "BBKKKKKKKKKKKKKKKKBB",
    "BBKKKKKKKKKKKKKKKKBB",
    "BKKKKKKKKKKKKKKKKKKB",
    "BKKKKKRRKKKKRRKKKKKB",
    "BKKKKKRRKKKKRRKKKKKB",
    "BKKKKKKKKKKKKKKKKKKB",
    "BTKKXKKKKKKKKKKXKKTB",
    "TTTTXTTTTTTTTTTXTTTT",
    "TTTTXTTTTTTTTTTXTTTT",
    "BTTTxTTTTTTTTTTxTTTB",
    "BTTTTTTTTTTTTTTTTTTB",
    "BTTTTTTTTTTTTTTTTTTB",
    "BBTTTTTTTTTTTTTTTTBB",
    "BBTTTTTTTTTTTTTTTTBB",
    "BBBTTTTTTTTTTTTTTBBB",
]
# A huge toothless grin: just a black crescent whose corners climb the cheeks.
MUZZLE_FRONT = [  # 16 x 8
    "KTXTTTTTTTTTTXTK",
    "KKXTTTTTTTTTTXKK",
    "KKKTTTTTTTTTTKKK",
    "rKKKKTTTTTTKKKKr",
    "TrKKKKKKKKKKKKrT",
    "TTKKKKKKKKKKKKTT",
    "TTrKKKKKKKKKKrTT",
    "TTTrrKKKKKKrrTTT",
]
MUZZLE_RIGHT = [  # 4 x 8, image right edge touches the front
    "TTrK",
    "TTKK",
    "TrKK",
    "TTrr",
    "TTTT",
    "TTTT",
    "TTTT",
    "TTTT",
]
MUZZLE_LEFT = [row[::-1] for row in MUZZLE_RIGHT]

# The fake (v3.3): what he looks like when he wants you to come closer. Big friendly eyes, a smile,
# a clean belly, clean gloves, red shoes. Legend adds W white, G green iris, k pupil.
FAKE = False
FAKE_SKULL = [
    "BBBBBBBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBBBBBBB",
    "BBBBWWWWBBBBWWWWBBBB",
    "BBBWWWWWWBBWWWWWWBBB",
    "BBWWWWWWWWWWWWWWWWBB",
    "BBWWWWGGGWWGGGWWWWBB",
    "BWWWWWGkGWWGkGWWWWWB",
    "BWWWWWGkGWWGkGWWWWWB",
    "BWWWWWGGGWWGGGWWWWWB",
    "BWWWWWWWWWWWWWWWWWWB",
    "BTWWWWWWWWWWWWWWWWTB",
    "TTTTTTTTTTTTTTTTTTTT",
    "TTTTTTTTTTTTTTTTTTTT",
    "BTTTTTTTTTTTTTTTTTTB",
    "BTTTTTTTTTTTTTTTTTTB",
    "BTTTTTTTTTTTTTTTTTTB",
    "BBTTTTTTTTTTTTTTTTBB",
    "BBTTTTTTTTTTTTTTTTBB",
    "BBBTTTTTTTTTTTTTTBBB",
]
FAKE_MUZZLE = [
    "TTTTTTTTTTTTTTTT",
    "TTTTTTTTTTTTTTTT",
    "TTTTTTTTTTTTTTTT",
    "TTTTTTTTTTTTTTTT",
    "TTTTTTTTTTTTTTTT",
    "TTKTTTTTTTTTTKTT",
    "TTTKKKKKKKKKKTTT",
    "TTTTTTTTTTTTTTTT",
]
FAKE_SIDE = ["TTTT"] * 8
FAKE_TORSO = (["BBBBBBBBBBBB", "BBBBBBBBBBBB", "BBBTTTTTTBBB", "BBTTTTTTTTBB"] + ["BTTTTTTTTTTB"] * 9 +
              ["BBTTTTTTTTBB", "BBTTTTTTTTBB", "BBBTTTTTTBBB", "BBBBTTTTBBBB", "BBBBBBBBBBBB", "BBBBBBBBBBBB", "BBBBBBBBBBBB"])


def legend(base):
    return {
        "B": lambda px, py: M.noisy(base, 0.07),
        "K": lambda px, py: BLACK + (255,),
        # Low alpha = glow with entity_emissive_alpha (never fully clear).
        "R": lambda px, py: (PUPIL if (px + py) % 2 == 0 else PUPIL_2) + (200,),
        "T": lambda px, py: M.noisy(TAN, 0.05),
        "X": lambda px, py: M.noisy(BLOOD, 0.08),
        "x": lambda px, py: M.noisy(BLOOD_D, 0.06),
        "r": lambda px, py: M.noisy(RIM, 0.1),
        "W": lambda px, py: M.noisy((240, 240, 236), 0.02, speck=0.0),
        "G": lambda px, py: M.noisy((40, 170, 60), 0.05, speck=0.0),
        "k": lambda px, py: (10, 10, 14, 255),
    }


# ----------------------------------------------------------------- painters
def paint_skull(m, c):
    m.fill(c, BLUE)
    m.paint(c, "front", m.map_painter(FAKE_SKULL if FAKE else SKULL_FRONT, legend(BLUE)))

    def side(edge_at_right):
        def fn(px, py, fw, fh):
            ex = fw if edge_at_right else 0
            if py >= 11 and in_ellipse(px + 0.5, py + 0.5, ex, fh, 5.0, 9.0):
                return m.noisy(TAN, 0.05)
            return None
        return fn

    m.paint(c, "right", side(True))
    m.paint(c, "left", side(False))


def paint_muzzle(m, c, rows):
    m.fill(c, TAN, amt=0.05, grad=0.12)
    if c.tag == "muzzle_top":
        if not FAKE:
            m.paint(c, "top", lambda px, py, fw, fh: m.noisy(BLOOD, 0.08) if px in (2, 13) else None)
    else:
        m.paint(c, "top", lambda px, py, fw, fh: BLACK + (255,))
    m.paint(c, "front", m.map_painter((FAKE_MUZZLE if FAKE else MUZZLE_FRONT)[rows], legend(TAN)))
    m.paint(c, "right", m.map_painter((FAKE_SIDE if FAKE else MUZZLE_RIGHT)[rows], legend(TAN)))
    m.paint(c, "left", m.map_painter((FAKE_SIDE if FAKE else MUZZLE_LEFT)[rows], legend(TAN)))


TORSO_FRONT = [  # 12 x 20: tan belly torn open, ribs showing, blood running down
    "BBBBBBBBBBBB",
    "BBBBBBBBBBBB",
    "BBBTTTTTTBBB",
    "BBTTTTTTTTBB",
    "BTTTXTTTTTTB",
    "BTTTXTTTXTTB",
    "BTTTTTTTXTTB",
    "BTTTrRRRrTTB",
    "BTTRWWRWWRTB",
    "BTTRRRWRRRTB",
    "BTTRWWWWWRTB",
    "BTTRRRWRRRTB",
    "BTTTRWWWRTTB",
    "BBTTrRWRrTBB",
    "BBTTTrRrTTBB",
    "BBBTTTXTTBBB",
    "BBBBTTXTBBBB",
    "BBBBBBXBBBBB",
    "BBBBBBXBBBBB",
    "BBBBBBBBBBBB",
]


def paint_torso(m, c):
    m.fill(c, BLUE)
    lg = {
        "B": lambda px, py: m.noisy(BLUE, 0.07),
        "T": lambda px, py: m.noisy(lerp(TAN, TAN_D, py / 20 * 0.5), 0.05),
        "X": lambda px, py: m.noisy(BLOOD, 0.08),
        "r": lambda px, py: m.noisy(BLOOD, 0.1),
        "R": lambda px, py: m.noisy((52, 0, 4), 0.15),
        "W": lambda px, py: m.noisy((226, 216, 200), 0.05),
    }
    m.paint(c, "front", lambda px, py, fw, fh: lg[(FAKE_TORSO if FAKE else TORSO_FRONT)[py][px]](px, py))


def paint_ear(m, c):
    m.fill(c, BLUE)
    w = int(c.size[0]) * m.scale
    if w >= 4:
        m.paint(c, "front", lambda px, py, fw, fh: m.noisy(TAN, 0.05) if 1 <= px < fw - 1 and (py >= 1 or w == 4) else None)


def paint_quill(m, c):
    i, n = (int(v) for v in c.tag[1:].split("/"))
    t = i / max(1, n - 1)
    base = lerp(BLUE, BLUE_D, t / 0.6) if t < 0.6 else lerp(BLUE_D, (8, 10, 32), (t - 0.6) / 0.4)  # dark tips
    m.fill(c, base, amt=0.08, top=1.16, bottom=0.68, grad=0.2)


def paint_shoe(m, c):
    m.fill(c, SHOE, amt=0.08, top=1.15, bottom=0.8, grad=0.05)
    if c.tag == "toe":
        m.paint(c, "front", lambda px, py, fw, fh: m.noisy(mul(SHOE, 1.25), 0.06))
        return
    band = range(4, 8)
    sole = lambda py, fh: m.noisy(SOLE, 0.05) if py == fh - 1 else None
    m.paint(c, "top", lambda px, py, fw, fh: m.noisy(SHOE_BAND, 0.06) if (fh - 1 - py) in band else None)
    m.paint(c, "right", lambda px, py, fw, fh: m.noisy(SHOE_BAND, 0.06) if (fw - 1 - px) in band and py < 4 else sole(py, fh))
    m.paint(c, "left", lambda px, py, fw, fh: m.noisy(SHOE_BAND, 0.06) if px in band and py < 4 else sole(py, fh))
    m.paint(c, "front", lambda px, py, fw, fh: sole(py, fh))
    m.paint(c, "back", lambda px, py, fw, fh: sole(py, fh))


def paint_glove(m, c):
    m.fill(c, WHITE, amt=0.04, speck=0.03, top=1.0, bottom=0.8, grad=0.18)
    if FAKE:
        return
    tip = c.tag in ("fingertip", "thumb")
    for face in ("front", "back", "left", "right", "bottom"):
        # blood soaked into the fingertips and splashed on the palm
        m.paint(c, face, lambda px, py, fw, fh: m.noisy(BLOOD if m.rng.random() < 0.6 else BLOOD_D, 0.08)
                if (tip and py >= fh // 2) or m.rng.random() < (0.16 if c.tag == "palm" else 0.06) else None)


def paint_cuff(m, c):
    m.fill(c, WHITE, amt=0.06, speck=0.1, top=1.0, bottom=0.8, grad=0.05)
    for face in ("front", "back", "left", "right"):
        m.paint(c, face, lambda px, py, fw, fh: m.noisy(WHITE_D, 0.06) if py in (0, fh - 1) else None)


def paint_flesh(m, c):
    i = int(c.tag[1:]) if c.tag.startswith("t") and c.tag[1:].isdigit() else 5
    base = lerp(FLESH, FLESH_D, i / 7)
    m.fill(c, base, amt=0.06, speck=0.08, top=1.08, bottom=0.7, grad=0.25)
    # dark veins
    for face in ("front", "back", "left", "right", "top"):
        m.paint(c, face, lambda px, py, fw, fh: m.noisy((120, 40, 44), 0.1) if m.rng.random() < 0.025 else None)


def paint_ball(m, c):
    m.fill(c, BLUE, amt=0.09, speck=0.1, top=1.12, bottom=0.75, grad=0.15)
    # a lighter spin streak so the rotation reads
    for face in ("front", "back", "left", "right"):
        m.paint(c, face, lambda px, py, fw, fh: m.noisy((70, 92, 230), 0.06) if abs(px - py) <= 1 else None)


PAINTERS = {
    "quill": paint_quill,
    "shoe": paint_shoe,
    "glove": paint_glove,
    "cuff": paint_cuff,
    "flesh": paint_flesh,
    "flesh_d": lambda m, c: m.fill(c, FLESH_D, grad=0.2),
    "ball": paint_ball,
    "black": lambda m, c: m.fill(c, BLACK, amt=0, speck=0),
    "ankle": lambda m, c: m.fill(c, SHOE_BAND, amt=0.07, top=1.2, bottom=0.8, grad=0.2),
    "tan": lambda m, c: m.fill(c, TAN, amt=0.05, grad=0.12),
    "leg": lambda m, c: m.fill(c, LEG_BLUE, grad=0.12),
}
BY_TAG = {"skull": paint_skull, "torso": paint_torso,
          "muzzle_top": lambda m, c: paint_muzzle(m, c, slice(0, 4)), "jaw": lambda m, c: paint_muzzle(m, c, slice(4, 8))}


def paint_all():
    for c in M.cubes:
        if c.tag in BY_TAG:
            BY_TAG[c.tag](M, c)
        elif c.tag.startswith("ear"):
            paint_ear(M, c)
        elif c.mat in PAINTERS:
            PAINTERS[c.mat](M, c)
        else:
            M.fill(c, BLUE)
    # nose highlight
    nose = next(c for c in M.cubes if c.tag == "nose")
    x0, y0, _, _ = M.face_rect(nose, "front")
    M.img.putpixel((x0 + 1, y0), (70, 70, 80, 255))


def cartridge_icon():
    """16x16 item icon: a scorched game cartridge with a grinning label."""
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    r = random.Random(7)
    for y in range(1, 15):
        for x in range(2, 14):
            if y >= 12 and (x < 4 or x > 11):
                continue
            c = (52, 52, 58)
            if x in (2, 13) or y == 1:
                c = (30, 30, 34)
            if y >= 12:
                c = (176, 140, 40) if x % 2 == 0 else (120, 92, 24)
            if y in (2, 3) and 4 <= x <= 11 and x % 2 == 1:
                c = (38, 38, 44)
            f = 1 + r.uniform(-0.06, 0.06)
            img.putpixel((x, y), tuple(clamp(ch * f) for ch in c) + (255,))
    for y in range(5, 11):
        for x in range(4, 12):
            img.putpixel((x, y), ((22, 30, 120) if y < 8 else (18, 18, 22)) + (255,))
    for (x, y) in ((6, 6), (9, 6)):
        img.putpixel((x, y), (255, 30, 30, 255))
    for x in range(5, 11):
        img.putpixel((x, 8), (5, 5, 5, 255))
    for (x, y) in ((5, 7), (10, 7)):
        img.putpixel((x, y), (5, 5, 5, 255))
    for (x, y) in ((5, 9), (5, 10), (6, 10), (10, 9), (10, 10), (11, 11), (4, 11), (3, 12)):
        img.putpixel((x, y), (130, 0, 0, 255))
    return img


def paint_fake():
    """Repaint the same UV layout as the friendly fake."""
    global FAKE, SHOE, SHOE_BAND, SOLE
    FAKE = True
    SHOE, SHOE_BAND, SOLE = (196, 22, 30), (236, 236, 236), (120, 30, 30)
    M.img = Image.new("RGBA", M.img.size, (0, 0, 0, 0))
    paint_all()
    return M.img


def main():
    used = M.pack()
    paint_all()
    write_geo(os.path.join(RP, "models", "entity", "sonic_exe.geo.json"), [M.geometry()])
    save(M.img, os.path.join(RP, "textures", "entity", "sonic_exe.png"))
    save(invisible_skin(M.img), os.path.join(RP, "textures", "entity", "sonic_exe_invis.png"))
    save(paint_fake(), os.path.join(RP, "textures", "entity", "fake_sonic.png"))
    save(cartridge_icon(), os.path.join(RP, "textures", "items", "cursed_cartridge.png"))
    print(f"sonic_exe: bones={len(M.bones)} cubes={len(M.cubes)} uv_rows={used}/{M.uv_h}")


if __name__ == "__main__":
    main()
