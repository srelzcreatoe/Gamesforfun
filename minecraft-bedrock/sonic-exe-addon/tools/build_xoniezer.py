#!/usr/bin/env python3
"""Generate Xoniezer's model, his two form textures and the cursed disc icon.

Xoniezer is an original character by Sreluz.

Face (form one), as the owner asked: no snout. The face sits INWARD, a recessed
plate inside a brow/cheek frame (like 2011X). One huge black void covers both
eyes with a jagged glowing-red rim and a single red ring for an eye (Executor
style). Below it, a wide troll-face grin on a jaw panel that hinges open
(fangs inside), so the mouth animates.

Form two: the void is gone. One huge eye with a blue-purple pupil sits sunk in
the middle of the face, tentacles burst from his back, he grows to Enderman
height (entity scale) and spasms.

Body follows the Sonic.exe proportions; purple fur; long flowing quills that
hang back and down with ink-black tips; gold earring; tan chest plate with a
stitched black X; bloody white gloves; white socks; red shoes with a white
stripe. Textures use small discrete palettes like vanilla Minecraft.
"""
import os
import random

from PIL import Image

from modelkit import Model, write_geo, save, in_ellipse, clamp
from charkit import fluffy_quill, glove_hand, fluff_ring, side_fns, invisible_skin

HERE = os.path.dirname(os.path.abspath(__file__))
RP = os.path.join(os.path.dirname(HERE), "packs", "SonicEXE_RP")

# ---------------------------------------------------------------- vanilla-style palettes
PAL = {
    "fur": [(58, 24, 104), (70, 30, 124), (82, 36, 142), (94, 44, 160), (106, 54, 174)],
    "fur_d": [(34, 12, 64), (42, 16, 78), (50, 20, 92), (58, 24, 104)],
    "ink": [(8, 5, 14), (14, 9, 24), (20, 12, 34), (28, 16, 46)],
    "tan": [(196, 118, 78), (210, 132, 88), (222, 144, 98), (232, 158, 112)],
    "white": [(196, 192, 200), (214, 210, 218), (228, 226, 232), (240, 238, 242)],
    "red": [(122, 8, 18), (152, 12, 24), (176, 16, 28), (196, 26, 36)],
    "blood": [(78, 0, 4), (104, 4, 10), (130, 8, 14)],
    "gold": [(178, 120, 18), (214, 156, 26), (244, 190, 40)],
    "eye": [(206, 196, 194), (222, 214, 210), (236, 230, 228)],
    "tent": [(30, 12, 56), (42, 18, 74), (54, 24, 92), (22, 10, 40)],
}
BLACK = (6, 4, 8)
RIM = (230, 18, 24)


def vh(x, y, s):
    """Cheap deterministic per-texel hash in [0,1)."""
    v = ((x * 73856093) ^ (y * 19349663) ^ (s * 83492791)) & 0xFFFFFFFF
    v = (v * 2654435761) & 0xFFFFFFFF
    return v / 4294967296.0


def vpix(pal, x, y, s, shade=0):
    """Pick a palette shade the way vanilla textures look: clumpy, discrete."""
    n = 0.55 * vh(x // 2, y // 2, s) + 0.45 * vh(x, y, s + 7)
    i = int(n * len(pal)) + shade
    i = max(0, min(len(pal) - 1, i))
    return pal[i] + (255,)


M = Model("geometry.sonicexe_xoniezer", 128, 256, scale=2, seed=6669, bounds=(6, 6, (0, 1.6, 0)))
SEED = [0]


def fill(c, pal, top=1, bottom=-1, side_grad=True):
    SEED[0] += 1
    s = SEED[0]
    for face in ("right", "front", "left", "back", "top", "bottom"):
        if face == "top":
            fn = lambda px, py, fw, fh: vpix(pal, px, py, s, top)
        elif face == "bottom":
            fn = lambda px, py, fw, fh: vpix(pal, px, py, s, bottom)
        else:
            fn = lambda px, py, fw, fh: vpix(pal, px, py, s, -1 if side_grad and py > fh * 0.7 else 0)
        M.paint(c, face, fn)


def mirror_origin(origin, size):
    return [-(origin[0] + size[0]), origin[1], origin[2]]


# ----------------------------------------------------------------- skeleton
# Body proportions like a Minecraft player skin (the owner's reference): an 8x12x4
# torso, 4-wide limbs with elbows and knees, big boxy gloves with real fingers,
# thick fluffy glove cuffs and socks, chunky shoes. The head is Sonic.exe's head.
root = M.bone("root", None, [0, 0, 0])
body = M.bone("body", root, [0, 15, 0], [4, 0, 0])
M.cube(body, [-4, 15, -2], [8, 12, 4], "fur", tag="torso")
M.cube(body, [-1, 22, 1.5], [2, 2, 3], "fur", rotation=[-35, 0, 0], pivot=[0, 23, 2], tag="spike")
M.cube(body, [-1, 18.5, 1.5], [2, 2, 3], "fur", rotation=[-40, 0, 0], pivot=[0, 19.5, 2], tag="spike")

head = M.bone("head", body, [0, 27, 0], [-4, 0, 0])
# Same head as Sonic.exe (the 2011X head), repainted. The muzzle is split so the
# lower half can hinge open; closed, it looks exactly like his.
M.cube(head, [-5, 28, -4.5], [10, 10, 9], "fur", tag="skull")
M.cube(head, [-1.5, 25.5, -1.5], [3, 3, 3], "tan", tag="neck")
M.cube(head, [-4, 30, -6.5], [8, 2, 2], "tan", tag="muzzle_top")
M.cube(head, [-3.5, 28.3, -5.6], [7, 2, 1], "black", tag="mouth")
M.cube(head, [-1, 31.5, -7.5], [2, 1, 1], "black", tag="nose")
jaw = M.bone("jaw", head, [0, 30, -4.5])
M.cube(jaw, [-4, 28, -6.5], [8, 2, 2], "tan", tag="jaw")


def ear(side):
    sgn = -1 if side == "right" else 1
    b = M.bone(f"{side}_ear", head, [3.5 * sgn, 37.5, -1], [-10, 0, 18 * sgn])
    for (w, h, y) in [(3, 2, 37.5), (2, 2, 39.5), (1, 1, 41.5)]:
        M.cube(b, [3.5 * sgn - w / 2, y, -1.5], [w, h, 1], "fur", tag=f"ear{w}")
    if side == "left":
        M.cube(b, [4.6, 39.5, -1.5], [1, 1, 1], "gold", tag="earring")


ear("right")
ear("left")

# Long, fluffy, flowing quills (the same set Sonic.exe has), ink-black at the tips.
BIG = [(8, 3, 4), (8, 3, 4), (7, 3, 4), (6, 2, 4), (5, 2, 3), (3, 2, 3), (2, 1, 3)]
MED = [(7, 3, 4), (6, 3, 4), (6, 2, 3), (5, 2, 3), (4, 2, 3), (3, 1, 3), (2, 1, 2)]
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
    a = M.bone(f"{side}_arm", body, p([-6.5, 26, 0]), r([0, 0, 3]))
    M.cube(a, o([-8.5, 20, -2], [4, 7, 4]), [4, 7, 4], "tan", tag="upper_arm")
    f = M.bone(f"{side}_forearm", a, p([-6.5, 20.5, 0]), r([-6, 0, 0]))
    M.cube(f, o([-8.5, 16, -2], [4, 5, 4]), [4, 5, 4], "tan", tag="forearm")
    cuff = M.bone(f"{side}_cuff", f, p([-6.5, 17.5, 0]))
    fluff_ring(M, cuff, side, (-6.5, 0), 15.5, 2, 6, "cuff", tag="cuff")
    glove_hand(M, side, f, (-6.5, 16), (5, 4, 5), finger=(1, 2, 2), mat="glove", finger_mat="finger")


arm("right")
arm("left")


def leg(side):
    o, p, r = side_fns(side)
    lg = M.bone(f"{side}_leg", root, p([-2.5, 15, 0]))
    M.cube(lg, o([-4.5, 10, -2], [4, 5, 4]), [4, 5, 4], "fur_leg", tag="thigh")
    shin = M.bone(f"{side}_shin", lg, p([-2.5, 10, 0]))
    M.cube(shin, o([-4.5, 6, -2], [4, 4, 4]), [4, 4, 4], "fur_leg", tag="shin")
    sock = M.bone(f"{side}_sock", shin, p([-2.5, 6, 0]))
    fluff_ring(M, sock, side, (-2.5, 0), 4, 2, 5, "sock", tag="sock")
    foot = M.bone(f"{side}_foot", shin, p([-2.5, 4, 0]))
    M.cube(foot, o([-5, 0, -6], [5, 4, 9]), [5, 4, 9], "shoe", tag="shoe")
    M.cube(foot, o([-4.5, 0, -7], [4, 3, 1]), [4, 3, 1], "shoe", tag="toe")


leg("right")
leg("left")

# ---- second form: one sunken eye, face tentacles, back tentacles -------------
XT = [
    ("xt_1", [-1.5, 25, 2], [34, -30, 0]), ("xt_2", [1.5, 25, 2], [34, 30, 0]),
    ("xt_3", [-1.5, 22, 2], [0, -50, 0]), ("xt_4", [1.5, 22, 2], [0, 50, 0]),
    ("xt_5", [-1, 19.5, 2], [-30, -25, 0]), ("xt_6", [1, 19.5, 2], [-30, 25, 0]),
]
TSEGS = [(3, 4), (3, 4), (2, 4), (2, 4), (2, 3), (1, 3), (1, 3)]
for name, piv, rot in XT:
    parent = body
    z = piv[2]
    for i, (w, ln) in enumerate(TSEGS):
        b = M.bone(f"{name}_s{i}", parent, [piv[0], piv[1], z], rot if i == 0 else [8 if i % 2 else -8, 0, 0])
        M.cube(b, [piv[0] - w / 2, piv[1] - w / 2, z], [w, w, ln], "tent", tag=f"t{i}")
        parent = b
        z += ln


# ----------------------------------------------------------------- the face
# Hand-drawn, 16 texels wide (the window inside the frame). Column 0 is his right
# (viewer's left). Legend: B fur  K black  R glowing red rim  O glowing red ring eye
# T tan  W white  w tooth gap  x ink  . fur (hidden)
# Sonic.exe's (2011X) face, repainted for Xoniezer: purple, white pupils, ink tears.
# Column 0 is his right (viewer's left). B fur  K black  W glowing white pupil
# T tan  x ink  r lip rim
SKULL_FRONT = [  # 20 x 20; rows 12-19 (cols 2-17) sit behind the muzzle
    "BBBBBBBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBBBBBBB",
    "BBBBKKKKBBBBKKKKBBBB",
    "BBBKKKKKKBBKKKKKKBBB",
    "BBKKKKKKKKKKKKKKKKBB",
    "BBKKKKKKKKKKKKKKKKBB",
    "BKKKKKKKKKKKKKKKKKKB",
    "BKKKKKKPKKKKPKKKKKKB",
    "BKKKKKKKKKKKKKKKKKKB",
    "BKKKKKKKKKKKKKKKKKKB",
    "BTKKxKKKKKKKKKKxKKTB",
    "TTTTxTTTTTTTTTTxTTTT",
    "TTTTxTTTTTTTTTTxTTTT",
    "BTTTxTTTTTTTTTTxTTTB",
    "BTTTTTTTTTTTTTTTTTTB",
    "BTTTTTTTTTTTTTTTTTTB",
    "BBTTTTTTTTTTTTTTTTBB",
    "BBTTTTTTTTTTTTTTTTBB",
    "BBBTTTTTTTTTTTTTTBBB",
]
MUZZLE_FRONT = [  # 16 x 8 ; rows 0-3 on the upper muzzle, rows 4-7 on the jaw. Pitch-black grin like Sonic.exe's.
    "KTxTTTTTTTTTTxTK",
    "KKxTTTTTTTTTTxKK",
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


def legend(s):
    return {
        "B": lambda px, py: vpix(PAL["fur"], px, py, s),
        "b": lambda px, py: vpix(PAL["fur_d"], px, py, s),
        ".": lambda px, py: vpix(PAL["fur"], px, py, s),
        "K": lambda px, py: BLACK + (255,),
        "P": lambda px, py: ((255, 255, 255) if (px + py) % 2 == 0 else (226, 226, 236)) + (200,),  # glowing white pupils
        "r": lambda px, py: vpix([(54, 8, 12), (70, 10, 14)], px, py, s),
        "G": lambda px, py: vpix([(58, 6, 8), (74, 10, 12), (90, 14, 16)], px, py, s),
        "X": lambda px, py: vpix(PAL["blood"], px, py, s, 1),
        "T": lambda px, py: vpix(PAL["tan"], px, py, s),
        "W": lambda px, py: vpix(PAL["white"], px, py, s, 1),
        "w": lambda px, py: vpix(PAL["white"], px, py, s, -3),
        "x": lambda px, py: vpix(PAL["blood"], px, py, s, -1),  # bloody tears
    }


def map_face(rows, s=991):
    lg = legend(s)
    return lambda px, py, fw, fh: lg[rows[py][px]](px, py)


# ----------------------------------------------------------------- painting
def paint_quill(c):
    i, n = (int(v) for v in c.tag[1:].split("/"))
    pal = PAL["fur"] if i < 2 else PAL["fur_d"] if i < 3 else PAL["ink"]
    fill(c, pal, top=1, bottom=-2)
    if i == 2:  # ink creeping into the lock
        SEED[0] += 1
        s = SEED[0]
        for f in ("top", "bottom", "left", "right"):
            M.paint(c, f, lambda px, py, fw, fh: vpix(PAL["ink"], px, py, s) if vh(px, py // 2, s) < 0.35 + py / max(1, fh) * 0.4 else None)


TORSO_FRONT = [  # 16 x 24: a wide tan belly patch, his stitched X, and the ribcage torn open under it
    "FFFFFFFFFFFFFFFF",
    "FFFFFFFFFFFFFFFF",
    "FFtTTTTTTTTTTtFF",
    "FtTKTTTTTTTTKTtF",
    "FtTTKTTTTTTKTTtF",
    "FtTTTKTTTTKTTTtF",
    "FtTTTTKTTKTTTTtF",
    "FtTTTTTKKTTTTTtF",
    "FtTTTTKTTKTTTTtF",
    "FtTTTKTTTTKTTTtF",
    "FtTTKrRRRRrKTTtF",
    "FtTtRWWRRWWRtTtF",
    "FtTtRRRWWRRRtTtF",
    "FtTtRWWWWWWRtTtF",
    "FtTtRRRWWRRRtTtF",
    "FtTTtRWWWWRtTTtF",
    "FFtTtrRWWRrtTtFF",
    "FFtTTtrRRrtTTtFF",
    "FFFtTTtrrtTTtFFF",
    "FFFFtTTrTTTtFFFF",
    "FFFFFttrttFFFFFF",
    "FFFFFFFDFFFFFFFF",
    "FFFFFFFDFFFFFFFF",
    "ffffffffffffffff",
]
GORE = {
    "R": [(46, 0, 4), (60, 2, 6), (74, 4, 8)],     # the cavity
    "r": [(110, 6, 12), (132, 10, 16)],             # fresh blood
    "W": [(222, 212, 196), (232, 224, 210)],        # ribs
    "w": [(176, 164, 146), (190, 178, 160)],
    "D": [(92, 4, 10), (110, 8, 14)],               # drips on the fur
}


def paint_torso(c):
    fill(c, PAL["fur"])
    lg = {
        "F": lambda px, py: vpix(PAL["fur"], px, py, 31),
        "f": lambda px, py: vpix(PAL["fur_d"], px, py, 31),
        "T": lambda px, py: vpix(PAL["tan"], px, py, 32),
        "t": lambda px, py: vpix(PAL["tan"], px, py, 33, -2),
        "K": lambda px, py: BLACK + (255,),
    }
    for k, pal in GORE.items():
        lg[k] = (lambda pal: lambda px, py: vpix(pal, px, py, 34))(pal)
    M.paint(c, "front", lambda px, py, fw, fh: lg[TORSO_FRONT[py][px]](px, py))
    # blood running down the back from the spikes
    M.paint(c, "back", lambda px, py, fw, fh: vpix(GORE["D"], px, py, 35) if px in (7, 8) and 4 <= py <= 4 + (px * 3) % 7 else None)


def paint_limb(c, pal, scratches=0.0):
    fill(c, pal)
    if scratches:
        SEED[0] += 1
        s2 = SEED[0]
        for f in ("front", "right", "left", "back"):
            M.paint(c, f, lambda px, py, fw, fh: vpix(GORE["r"], px, py, s2) if vh(px, py // 3, s2) < scratches else None)


def paint_glove(c):
    fill(c, PAL["white"])
    SEED[0] += 1
    s = SEED[0]
    for f in ("front", "back", "left", "right", "top", "bottom"):
        M.paint(c, f, lambda px, py, fw, fh: vpix(PAL["blood"], px, py, s) if vh(px, py, s) < 0.22 + 0.25 * (py / max(1, fh)) else None)


def paint_finger(c):
    fill(c, PAL["white"])
    SEED[0] += 1
    s = SEED[0]
    tip = c.tag == "fingertip"
    for f in ("front", "back", "left", "right", "bottom"):
        M.paint(c, f, lambda px, py, fw, fh: vpix(PAL["blood"], px, py, s) if (tip and py >= fh // 2) or vh(px, py, s) < 0.15 else None)


def paint_fluff(c, blood=0.12):
    """Thick white fluff: lighter on top, gray in the folds, a few blood flecks."""
    SEED[0] += 1
    s = SEED[0]
    for face in ("right", "front", "left", "back", "top", "bottom"):
        def fn(px, py, fw, fh, face=face):
            if vh(px, py, s + 3) < blood:
                return vpix(PAL["blood"], px, py, s)
            if face == "bottom":
                return vpix(PAL["white"], px, py, s, -3)
            if face != "top" and (py == fh - 1 or vh(px // 2, py, s) < 0.18):
                return vpix(PAL["white"], px, py, s, -2)
            return vpix(PAL["white"], px, py, s, 1 if face == "top" else 0)
        M.paint(c, face, fn)


def paint_shoe(c):
    fill(c, PAL["red"])
    SEED[0] += 1
    s = SEED[0]
    sole = lambda px, py, fh: vpix([(60, 4, 10), (74, 6, 12)], px, py, s) if py >= fh - 1 else None
    if c.tag == "toe":
        M.paint(c, "front", lambda px, py, fw, fh: vpix(PAL["red"], px, py, s, 1) if py < fh - 1 else sole(px, py, fh))
        return
    # gold strap across the middle and a white tongue at the back, like the reference
    gold = lambda px, py: vpix(PAL["gold"], px, py, s)
    M.paint(c, "top", lambda px, py, fw, fh: gold(px, py) if 7 <= py <= 10
            else (vpix(PAL["white"], px, py, s) if py <= 2 else None))
    M.paint(c, "right", lambda px, py, fw, fh: gold(px, py) if 7 <= px <= 10 and py <= 4 else sole(px, py, fh))
    M.paint(c, "left", lambda px, py, fw, fh: gold(px, py) if 7 <= fw - 1 - px <= 10 and py <= 4 else sole(px, py, fh))
    M.paint(c, "back", lambda px, py, fw, fh: vpix(PAL["white"], px, py, s) if py <= 2 else sole(px, py, fh))
    M.paint(c, "front", lambda px, py, fw, fh: sole(px, py, fh))
    # dried blood splashed on the toes
    M.paint(c, "top", lambda px, py, fw, fh: vpix(PAL["blood"], px, py, s) if py <= 3 and vh(px, py, s + 9) < 0.25 else None)


def paint_eyeball(c):
    fill(c, PAL["eye"])
    M.paint(c, "front", lambda px, py, fw, fh: (190, 24, 30, 255) if vh(px, py, 51) < 0.16 else vpix(PAL["eye"], px, py, 52))


def paint_iris(c):
    fill(c, [(40, 20, 90), (52, 28, 110)])

    def fr(px, py, fw, fh):
        x, y = px + 0.5, py + 0.5
        if in_ellipse(x, y, fw / 2, fh / 2, 0.9, 1.6):
            return (6, 2, 10, 255)
        if in_ellipse(x, y, fw / 2, fh / 2, 3.0, 3.0):
            return ((96, 72, 226) if (px + py) % 2 else (70, 46, 190)) + (210,)
        return (36, 16, 80, 255)
    M.paint(c, "front", fr)


def paint(form):
    SEED[0] = 0
    M.img = Image.new("RGBA", M.img.size, (0, 0, 0, 0))
    for c in M.cubes:
        t = c.tag
        if t == "skull":
            fill(c, PAL["fur"])
            M.paint(c, "front", map_face(SKULL_FRONT))
            for side, edge_right in (("right", True), ("left", False)):
                M.paint(c, side, lambda px, py, fw, fh, er=edge_right: vpix(PAL["tan"], px, py, 77)
                        if py >= 11 and in_ellipse(px + 0.5, py + 0.5, fw if er else 0, fh, 5.0, 9.0) else None)
        elif t == "muzzle_top":
            fill(c, PAL["tan"])
            M.paint(c, "front", map_face(MUZZLE_FRONT[:4]))
            M.paint(c, "right", map_face(MUZZLE_RIGHT[:4]))
            M.paint(c, "left", map_face(MUZZLE_LEFT[:4]))
            M.paint(c, "top", lambda px, py, fw, fh: vpix(PAL["ink"], px, py, 78) if px in (2, 13) else None)
        elif t == "jaw":
            fill(c, PAL["tan"])
            M.paint(c, "front", map_face(MUZZLE_FRONT[4:]))
            M.paint(c, "right", map_face(MUZZLE_RIGHT[4:]))
            M.paint(c, "left", map_face(MUZZLE_LEFT[4:]))
            M.paint(c, "top", lambda px, py, fw, fh: BLACK + (255,))
        elif t == "torso":
            paint_torso(c)
        elif t in ("upper_arm", "forearm"):
            paint_limb(c, PAL["tan"], scratches=0.12 if t == "forearm" else 0.05)
        elif t in ("thigh", "shin"):
            paint_limb(c, PAL["fur"])
        elif c.mat in ("cuff", "sock"):
            paint_fluff(c, blood=0.14 if c.mat == "cuff" else 0.08)
        elif c.mat == "finger":
            paint_finger(c)
        elif t.startswith("ear"):
            fill(c, PAL["fur"])
            if t in ("ear3", "ear2"):
                M.paint(c, "front", lambda px, py, fw, fh: vpix(PAL["tan"], px, py, 61) if 1 <= px < fw - 1 and py >= 1 else None)
        elif c.mat == "quill":
            paint_quill(c)
        elif c.mat == "tan":
            fill(c, PAL["tan"])
        elif c.mat == "fur_d":
            fill(c, PAL["fur_d"])
        elif c.mat == "gold":
            fill(c, PAL["gold"])
        elif c.mat == "glove":
            paint_glove(c)
        elif c.mat == "sock":
            fill(c, PAL["white"])
        elif c.mat == "shoe":
            paint_shoe(c)
        elif c.mat == "eyeball":
            paint_eyeball(c)
        elif c.mat == "iris":
            paint_iris(c)
        elif c.mat == "tent":
            fill(c, PAL["tent"])
        elif c.mat == "black":
            fill(c, [BLACK, (14, 12, 18)])
            # pitch black inside, nothing else
        else:
            fill(c, PAL["fur"])


def disc_icon():
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    r = random.Random(13)
    for y in range(16):
        for x in range(16):
            d = ((x - 7.5) ** 2 + (y - 7.5) ** 2) ** 0.5
            if d <= 7.2:
                c = (34, 22, 52)
                if 2.5 < d < 6.8 and (int(d * 3) % 2 == 0):
                    c = (60, 40, 90)
                if d <= 2.4:
                    c = (110, 54, 176)
                if d <= 0.9:
                    c = (6, 4, 8)
                f = 1 + r.uniform(-0.05, 0.05)
                img.putpixel((x, y), tuple(clamp(ch * f) for ch in c) + (255,))
    img.putpixel((6, 7), (230, 20, 24, 255))
    for (x, y) in ((4, 11), (5, 12), (11, 4), (12, 5), (12, 6)):
        img.putpixel((x, y), (130, 0, 0, 255))
    return img


def main():
    used = M.pack()
    paint(1)
    save(M.img, os.path.join(RP, "textures", "entity", "xoniezer.png"))
    save(invisible_skin(M.img, seed=11), os.path.join(RP, "textures", "entity", "xoniezer_invis.png"))
    write_geo(os.path.join(RP, "models", "entity", "sonicexe_xoniezer.geo.json"), [M.geometry()])
    save(disc_icon(), os.path.join(RP, "textures", "items", "xoniezer_disc.png"))
    print(f"xoniezer: bones={len(M.bones)} cubes={len(M.cubes)} uv_rows={used}/{M.uv_h}")


if __name__ == "__main__":
    main()
