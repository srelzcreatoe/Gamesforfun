"""Henchmen: 7 original enemy designs sharing one entity (spidey:thug).

Each variant has its own geometry (the humanoid skeleton plus 3D gear: helmets, masks, weapons,
shields) and its own HD texture. Textures use a 64x128 layout painted at 2x: the top 64x64 is the
usual skin layout, the bottom half holds the gear. Everything here is seeded, so a re-run gives the
same pixels.

    0 Street Crew bruiser   bat, beanie, bandana
    1 Volt Gang enforcer    full helmet with a glowing visor, shock baton, shoulder pads
    2 Jack Crew gunner      carved pumpkin mask, shoulder rocket launcher
    3 Redline riot guard    tactical helmet, riot shield, baton
    4 Redline rifleman      helmet and goggles, rifle
    5 Chrono Raider         time pirate: tricorn, long coat, cutlass, clock gauntlet
    6 Chrono Brute          big armoured time pirate with a two-handed time hammer

Run:  python3 tools/henchmen.py   (writes models/entity/thug_v*.geo.json and textures/spidey/entity/thug_v*.png)
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from art import Canvas, SCALE, PARTS, FACES, face_rect, texel_to_local, hexc, mix, shade, noise2  # noqa: E402
from geo import geo, bone, cube, humanoid_bones  # noqa: E402

S = SCALE
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.path.join(ROOT, 'packs', 'RP')
HUMAN = ('head', 'body', 'rarm', 'larm', 'rleg', 'lleg')
GLOW = 'g'

NAMES = ['Street Crew', 'Volt Gang', 'Jack Crew', 'Redline Riot Guard', 'Redline Rifleman', 'Chrono Raider',
         'Chrono Brute']


def C(h):
    return hexc(h)


def box(x, y, x0, x1, y0, y1):
    return x0 <= x <= x1 and y0 <= y <= y1


# ------------------------------------------------------------------ painting
def paint_skin(cv, colfn, seed, grain=0.07):
    """Paint the six body parts. colfn(part, face, (x, y, z)) -> colour, or (colour, 'g') to skip shading."""
    for part in HUMAN:
        u, v, w, h, d = PARTS[part]
        for face in FACES:
            fx, fy, fw, fh = face_rect(part, face)
            X, Y, W, H = fx * S, fy * S, fw * S, fh * S
            for j in range(H):
                for i in range(W):
                    p = texel_to_local(part, face, i, j)
                    c = colfn(part, face, p)
                    if c is None:
                        continue
                    if len(c) == 2 and c[1] == GLOW:
                        cv.px[X + i, Y + j] = c[0]
                        continue
                    f = 1.0
                    if face == 'top':
                        f += 0.07
                    elif face == 'bottom':
                        f -= 0.2
                    elif face in ('right', 'left'):
                        f -= 0.06
                    elif face == 'back':
                        f -= 0.03
                    if part in ('rarm', 'larm', 'rleg', 'lleg'):
                        f -= 0.1 * (1 - p[1] / h)
                    if part == 'body':
                        f -= 0.06 * (1 - p[1] / h)
                    if i == 0 or j == 0 or i == W - 1 or j == H - 1:
                        f -= 0.1
                    f += (noise2(X + i, Y + j, seed) - 0.5) * grain
                    cv.px[X + i, Y + j] = shade(c, f)


def paint_box(cv, uv, size, colfn, seed, grain=0.08, edge=0.16):
    """Paint a gear cube's box-UV region. colfn(face, (x, y, z), size) -> colour or (colour, 'g')."""
    w, h, d = size
    part = (uv[0], uv[1], w, h, d)
    for face in FACES:
        fx, fy, fw, fh = face_rect(part, face)
        X, Y, W, H = fx * S, fy * S, fw * S, fh * S
        for j in range(H):
            for i in range(W):
                p = texel_to_local(part, face, i, j)
                c = colfn(face, p, size)
                if c is None:
                    continue
                if len(c) == 2 and c[1] == GLOW:
                    cv.px[X + i, Y + j] = c[0]
                    continue
                f = 1.0
                if face == 'top':
                    f += 0.12
                elif face == 'bottom':
                    f -= 0.25
                elif face in ('right', 'left'):
                    f -= 0.08
                if i == 0 or j == 0 or i == W - 1 or j == H - 1:
                    f -= edge
                elif i == 1 or j == 1:
                    f += 0.06  # a thin bevel highlight inside the dark edge
                f += (noise2(X + i, Y + j, seed) - 0.5) * grain
                cv.px[X + i, Y + j] = shade(c, f)


def solid(col, glow=False):
    return lambda face, p, s: (col, GLOW) if glow else col


# ------------------------------------------------------------------ gear model
class Gear:
    """Collects gear bones and packs their box UVs into the bottom half of the texture."""

    def __init__(self):
        self.bones = []
        self.paints = []
        self.cx, self.cy, self.row = 0, 64, 0

    def alloc(self, size):
        w, h, d = size
        bw, bh = 2 * (w + d), d + h
        if self.cx + bw > 64:
            self.cx, self.cy, self.row = 0, self.cy + self.row, 0
        uv = [self.cx, self.cy]
        self.cx += bw
        self.row = max(self.row, bh)
        assert self.cy + bh <= 128, 'gear atlas full'
        return uv

    def add(self, name, parent, pivot, cubes, rotation=None):
        """cubes: list of (origin, size, colfn, extra) where extra may hold inflate/mirror_of/rotation/pivot."""
        out = []
        for origin, size, fn, *rest in cubes:
            ex = rest[0] if rest else {}
            if 'uv_of' in ex:
                ref = ex['uv_of']
                uv = ref['uv_out'] if isinstance(ref, dict) else ref
            else:
                uv = self.alloc(size)
                self.paints.append((uv, size, fn))
            c = cube(origin, size, uv, ex.get('inflate'), ex.get('mirror'), ex.get('rot'), ex.get('piv'))
            out.append(c)
            ex['uv_out'] = uv
        self.bones.append(bone(name, pivot, out, parent=parent, rotation=rotation))
        return out


# ------------------------------------------------------------------ shared materials
def metal(col, seed_shift=0, rivets=False, stripe=None):
    def fn(face, p, s):
        x, y, z = p
        c = col
        if stripe and stripe[0](face, p, s):
            c = stripe[1]
        if rivets and face in ('front', 'back', 'left', 'right'):
            w, h, d = s
            edge_x = (w / 2 if face in ('front', 'back') else d / 2) - 0.5
            lx = x if face in ('front', 'back') else z
            if abs(abs(lx) - edge_x) < 0.3 and (abs(y - 0.6) < 0.3 or abs(y - (h - 0.6)) < 0.3):
                return shade(col, 1.35)
        return c
    return fn


# ------------------------------------------------------------------ variant 0: Street Crew
def v0():
    skin = C('#8a5a3c')
    hoodie, hood_dk, red = C('#353843'), C('#24262d'), C('#c4202b')
    jeans, jeans_lt, shoe, sole = C('#2b3b5e'), C('#3d5482'), C('#e8e8ec'), C('#f6f6f6')
    band, band_dot, hair = C('#b3121f'), C('#f0e0d0'), C('#1b1411')

    def col(part, face, p):
        x, y, z = p
        if part == 'head':
            if face == 'front':
                if y < 3.3:
                    dot = (int((x + 4) * 2) + int(y * 2) * 3) % 5 == 0 and noise2(int(x * 2), int(y * 2), 3) > 0.4
                    return band_dot if dot else band
                for ex in (2.0, -2.0):
                    if abs(x - ex) < 1.0 and 3.6 < y < 4.6:
                        inner = (x - ex) * (1 if ex > 0 else -1) < 0
                        return C('#1a1a1a') if inner else C('#f2f2f2')
                    if abs(x - ex) < 1.1 and 4.8 < y < 5.4:
                        return hair
                if y > 6.6:
                    return hair
                return skin
            if face == 'top':
                return hair
            if y < 3.3:
                return band if face != 'back' or y < 2.4 else hair
            return hair if y > 3.8 or face == 'back' else skin
        if part == 'body':
            if face == 'front':
                if box(x, y, -3, 3, 1.2, 4.6):
                    return shade(hoodie, 0.85) if not box(x, y, -2.6, 2.6, 1.6, 4.2) else shade(hoodie, 0.92)
                if abs(abs(x) - 1.1) < 0.25 and 7.5 < y < 10.8:
                    return C('#d8d8dc')
                if y > 11:
                    return hood_dk
                if abs(x) < 0.25 and y > 4.6:
                    return hood_dk
            if face == 'back' and y > 8.5 and abs(x) < 3.2:
                return hood_dk  # the hood hanging down the back
            if y < 0.8:
                return hood_dk
            return hoodie
        if part in ('rarm', 'larm'):
            if y < 1.6:
                return C('#141416') if y > 0.6 or face == 'bottom' else skin
            if 1.6 <= y < 2.4:
                return hood_dk
            if 7.0 < y < 8.0:
                return red
            return hoodie
        if part in ('rleg', 'lleg'):
            if y < 0.5:
                return sole
            if y < 2.0:
                return red if (face in ('left', 'right') and 0.8 < y < 1.4) else shoe
            if face == 'front' and 5.0 < y < 6.8:
                return jeans_lt
            if y > 11.2:
                return C('#1c1c20')  # belt
            return jeans
        return hoodie

    g = Gear()
    beanie = lambda face, p, s: (C('#7a1018') if p[1] < 1.2 else C('#a3161f')) if face != 'bottom' else None
    g.add('beanie', 'head', [0, 24, 0], [
        ([-4, 29.2, -4], [8, 4, 8], beanie, {'inflate': 0.55}),
    ])
    wood, wood_dk, tape = C('#b98a52'), C('#8a6236'), C('#1c1c1c')

    def bat_handle(face, p, s):
        return tape if (int((p[2] + 10) * 2) % 3) else shade(tape, 1.4)

    def bat_barrel(face, p, s):
        grain = noise2(int(p[0] * 4), int(p[2] * 2), 9) > 0.7
        nail = face in ('left', 'right', 'top') and p[2] < -1.0 and int((p[2] + 10) * 2) % 5 == 0
        if nail:
            return C('#c8c8d0')
        return wood_dk if grain else wood
    g.add('weapon', 'rightArm', [-6, 12, 0], [
        ([-6.5, 11.5, -6], [1, 1, 7], bat_handle),
        ([-7, 11, -16], [2, 2, 10], bat_barrel),
    ], rotation=[-12, 0, 0])
    return col, g, 101


# ------------------------------------------------------------------ variant 1: Volt Gang
def v1():
    navy, navy_lt, yellow, black = C('#1d2b57'), C('#2e4486'), C('#f5c518'), C('#121318')
    grey = C('#2b303b')

    def col(part, face, p):
        x, y, z = p
        if part == 'head':
            return C('#14182a')
        if part == 'body':
            if face == 'front':
                # bolt emblem
                if abs(x + (y - 7.5) * 0.45) < 0.55 and 5.5 < y < 9.5:
                    return yellow
                if box(x, y, -3.2, 3.2, 4.4, 10.6):
                    return navy_lt
            if y > 10.6 and (int((x + z + y) * 2) % 4 < 2):
                return yellow  # hazard stripes on the shoulders
            if y < 1.0:
                return black if not (face == 'front' and abs(x) < 0.8) else yellow
            return navy
        if part in ('rarm', 'larm'):
            if y < 2.2:
                return black
            if 8.6 < y < 9.6:
                return yellow
            if 4.6 < y < 6.4 and face in ('front', 'left', 'right'):
                return navy_lt
            return navy
        if part in ('rleg', 'lleg'):
            if y < 2.6:
                return black if y > 0.4 else C('#3a3a3a')
            if face == 'front' and 5.0 < y < 7.2:
                return navy_lt
            if y > 11.0:
                return black
            return grey
        return navy

    g = Gear()

    def helmet(face, p, s):
        x, y, z = p
        if face == 'front':
            if 3.6 < y < 5.8 and abs(x) < 4.1:
                t = abs(y - 4.7) / 1.1
                return (mix(C('#fff6b0'), C('#f5b800'), t), GLOW)
            if y < 2.2 and int((x + 5) * 2) % 2 == 0 and abs(x) < 2.5:
                return C('#0d0f18')  # breathing grille
        if face in ('left', 'right') and abs(z) < 1.2 and 3 < y < 5.5:
            return C('#3a3f4e')  # ear guards
        if face == 'top' and abs(x) < 0.7:
            return yellow
        return navy if face != 'bottom' else C('#0b0d16')
    g.add('helmet', 'head', [0, 24, 0], [([-4.5, 23.6, -4.5], [9, 9, 9], helmet)])

    def pad(face, p, s):
        return yellow if (face == 'top' and abs(p[2]) < 0.6) else navy_lt
    pads_r = [([-9.2, 20.6, -2.6], [5, 3, 5], pad, {})]
    g.add('padR', 'rightArm', [-5, 22, 0], pads_r)
    g.add('padL', 'leftArm', [5, 22, 0], [([4.2, 20.6, -2.6], [5, 3, 5], pad, {'uv_of': pads_r[0][3]['uv_out'], 'mirror': True})])

    def baton(face, p, s):
        return C('#1a1a1f') if int((p[2] + 20) * 2) % 4 else C('#3a3a44')

    def tip(face, p, s):
        return (mix(C('#ffffff'), C('#ffd400'), 0.3 + 0.4 * noise2(int(p[0] * 4), int(p[1] * 4), 5)), GLOW)
    g.add('weapon', 'rightArm', [-6, 12, 0], [
        ([-6.5, 11.5, -12], [1, 1, 13], baton),
        ([-7, 11, -14], [2, 2, 2], tip),
    ], rotation=[-12, 0, 0])
    return col, g, 202


# ------------------------------------------------------------------ variant 2: Jack Crew (pumpkin masks)
def v2():
    olive, olive_dk, orange, black = C('#4b5631'), C('#353d22'), C('#ef7a12'), C('#1d1e24')

    def col(part, face, p):
        x, y, z = p
        if part == 'head':
            return C('#1a1a1a')
        if part == 'body':
            if face == 'front':
                if abs(x) < 0.25 and y > 1:
                    return C('#a8a8a8')  # zip
                if box(x, y, 1.4, 3.2, 7.2, 9.2):
                    return orange  # crew patch
                if y > 10.8 and abs(x) < 2.2:
                    return orange  # inner collar
            if y < 1.2:
                return olive_dk
            return olive
        if part in ('rarm', 'larm'):
            if y < 1.4:
                return black
            if 1.4 <= y < 2.4:
                return olive_dk
            if 9.0 < y < 10.6 and face in ('left', 'right') and part == 'larm':
                return orange
            return olive
        if part in ('rleg', 'lleg'):
            if y < 2.4:
                return C('#3e2b1d') if y > 0.4 else C('#22180f')
            if face in ('left', 'right') and box(z, y, -1.2, 1.2, 5.0, 7.6):
                return shade(black, 1.25)  # cargo pocket
            if y > 11.0:
                return C('#5a4630')
            return black
        return olive

    g = Gear()

    def pumpkin(face, p, s):
        x, y, z = p
        if face == 'bottom':
            return C('#5a2a06')
        if face == 'top':
            r = math.hypot(x, z)
            return mix(C('#f08a1e'), C('#b85808'), min(1, r / 5))
        lx = x if face in ('front', 'back') else z
        rib = abs(math.sin(lx * 1.05)) ** 0.6
        base = mix(C('#b65406'), C('#f68a1c'), rib)
        if face == 'front':
            # carved, glowing face
            for ex in (2.2, -2.2):
                dx, dy = x - ex, y - 6.0
                if dy > -1.2 and dy < 1.0 and abs(dx) < (1.0 - dy) * 0.9:
                    return (mix(C('#fff4a0'), C('#ff9a00'), (dy + 1.2) / 2.2), GLOW)
            if abs(x) < 0.6 and 4.1 < y < 5.0:
                return (C('#ffd040'), GLOW)
            if 1.6 < y < 3.4 and abs(x) < 3.6:
                tooth = int((x + 4) * 1.2) % 2 == 0
                if (tooth and y > 2.6) or (not tooth and y < 2.3):
                    return base
                return (mix(C('#fff0a0'), C('#ff8a00'), (y - 1.6) / 1.8), GLOW)
        return base
    g.add('mask', 'head', [0, 24, 0], [([-5, 23.5, -5], [10, 10, 10], pumpkin)])
    g.add('stem', 'head', [0, 33.5, 0], [([-1, 33.5, -1], [2, 2, 2], solid(C('#3d6b1e')))], rotation=[0, 0, 12])

    def tube(face, p, s):
        x, y, z = p
        if face == 'front':
            return C('#111111') if math.hypot(x, y - 1.5) < 1.1 else C('#2c3220')
        if face == 'back':
            return C('#2a1a10') if math.hypot(x, y - 1.5) < 1.1 else C('#2c3220')
        band = int((z + 10) * 1.0) % 6 == 0
        if band:
            return orange
        return C('#56603a') if face == 'top' else C('#465030')

    def ring(face, p, s):
        if face in ('front', 'back') and math.hypot(p[0], p[1] - 2) < 1.2:
            return C('#0a0a0a') if face == 'front' else (C('#ff8a20'), GLOW)
        return C('#26291c') if face != 'top' else orange
    ring_ex = {}
    g.add('launcher', 'body', [-7, 26, 0], [
        ([-8.5, 24.6, -10], [3, 3, 15], tube),
        ([-9, 24.1, -11], [4, 4, 1], ring, ring_ex),
        ([-9, 24.1, 5], [4, 4, 1], ring, {'uv_of': ring_ex}),
        ([-7.5, 27.6, -5], [1, 2, 1], solid(C('#1a1a1a'))),
        ([-7.5, 22.6, -7], [1, 2, 1], solid(C('#1a1a1a'))),
    ])
    return col, g, 303


# ------------------------------------------------------------------ variants 3 + 4: Redline security
RED, BLK, BLK2, PLATE = C('#d01d2a'), C('#15161a'), C('#202228'), C('#2a2c34')


def redline_body(part, face, p, vest=False):
    x, y, z = p
    if part == 'head':
        return C('#101114')
    if part == 'body':
        if face == 'front':
            if vest and 5.6 < y < 8.2 and abs(x) < 3.4:
                k = int((x + 4) / 2.2)
                return C('#3a3d46') if abs((x + 4) - (k * 2.2 + 1.1)) < 0.8 else C('#1a1b20')  # mag pouches
            if abs(abs(x) - 3.5) < 0.3 and y > 2:
                return RED
            if box(x, y, -2.4, 2.4, 8.6, 10.6):
                # chevron emblem
                if abs(abs(x) - (10.6 - y) * 0.9) < 0.45:
                    return RED
                return PLATE
            if box(x, y, -3.2, 3.2, 2.0, 10.8):
                return PLATE
        if face == 'back' and box(x, y, -3, 3, 3, 10):
            return PLATE
        if 1.2 < y < 2.2:
            return C('#2b2b2f') if not (face == 'front' and abs(x) < 0.7) else C('#9a9aa0')
        if y < 1.2 and face in ('front', 'left', 'right') and int((x + z + 4) * 0.8) % 2 == 0:
            return C('#26272c')  # belt pouches
        return BLK
    if part in ('rarm', 'larm'):
        if y < 2.0:
            return C('#0d0d10')
        if 9.6 < y < 10.3:
            return RED
        if 4.4 < y < 6.6 and face in ('front', 'left', 'right', 'back'):
            return PLATE
        return BLK2
    if part in ('rleg', 'lleg'):
        if y < 2.8:
            return C('#0c0c0e') if y > 0.4 else C('#2a2a2a')
        if face == 'front' and 5.0 < y < 7.4:
            return RED if y > 7.0 else PLATE
        if y > 11.0:
            return C('#2b2b2f')
        return BLK2
    return BLK


def redline_helmet(goggles=False):
    def fn(face, p, s):
        x, y, z = p
        if face == 'bottom':
            return C('#0b0b0d')
        if face == 'front':
            if not goggles and 3.8 < y < 5.0 and abs(x) < 3.8:
                return (mix(C('#ff6a6a'), C('#d4101c'), abs(y - 4.4) / 0.6), GLOW)
            if y < 3.2:
                return C('#1c1d22') if int((x + 5) * 2) % 3 else C('#0d0e10')
        if face == 'top' and abs(x) < 0.5:
            return RED
        if face in ('left', 'right') and 2.5 < y < 5 and abs(z) < 1.4:
            return C('#2e3038')
        return BLK2 if y > 2 else C('#18191d')
    return fn


def v3():
    def col(part, face, p):
        return redline_body(part, face, p)
    g = Gear()
    g.add('helmet', 'head', [0, 24, 0], [([-4.5, 23.6, -4.5], [9, 9, 9], redline_helmet())])

    def shield(face, p, s):
        x, y, z = p
        if face in ('front',):
            if box(x, y, -4.2, 4.2, 12.2, 15.0):
                return C('#3b5468') if noise2(int(x * 4), int(y * 4), 7) > 0.15 else C('#5a7a92')  # viewport
            if abs(y - 8.0) < 0.6:
                return RED
            if abs(abs(x) - 5.5) < 0.35 or abs(y - 17.5) < 0.35 or abs(y - 0.5) < 0.35:
                return C('#3a3c44')
            if box(x, y, -2.2, 2.2, 3.0, 6.0):
                # "REDLINE" style bar mark (abstract, no text)
                return C('#e8e8ea') if int((x + 3) * 2) % 3 else C('#15161a')
            return C('#1d1e24')
        if face == 'back':
            if abs(x) < 1 and 6 < y < 12:
                return C('#4a4a50')  # handle
            return C('#2a2b30')
        return C('#3a3c44')
    # carried in front of the body (the left arm reaches forward to hold it)
    g.add('shield', 'body', [4, 14, -5], [([-2.0, 5.0, -5.6], [12, 18, 1], shield)])

    def baton(face, p, s):
        return C('#18181c') if p[2] > -9 else C('#2a2a30')
    g.add('weapon', 'rightArm', [-6, 12, 0], [
        ([-6.5, 11.5, -11], [1, 1, 12], baton),
        ([-7, 11, -1.5], [2, 2, 1], solid(C('#3a3a40'))),
    ], rotation=[-12, 0, 0])
    return col, g, 404


def v4():
    def col(part, face, p):
        return redline_body(part, face, p, vest=True)
    g = Gear()
    g.add('helmet', 'head', [0, 24, 0], [([-4.5, 23.6, -4.5], [9, 9, 9], redline_helmet(True))])

    def goggles(face, p, s):
        x, y, z = p
        if face == 'front' and abs(abs(x) - 2.0) < 1.3:
            return (mix(C('#ff7070'), C('#c00818'), abs(y - 1.0)), GLOW)
        return C('#0d0d10')
    g.add('goggles', 'head', [0, 24, 0], [([-4, 27.2, -5.2], [8, 2, 1], goggles)])
    gun, gun_lt = C('#1b1c21'), C('#33363f')

    def body(face, p, s):
        x, y, z = p
        if face in ('left', 'right') and abs(z) < 0.3 and 3 < y < 11:
            return RED
        return gun_lt if face == 'front' else gun
    # along the arm (-y): it hangs low at rest and points at the target when the arm aims
    g.add('weapon', 'rightArm', [-6, 12, 0], [
        ([-7, 1, -1.5], [2, 12, 3], body),
        ([-6.5, -5, -0.5], [1, 6, 1], solid(C('#111214'))),
        ([-7, -6, -1], [2, 1, 2], solid(C('#08080a'))),
        ([-6.5, 6, 1.5], [1, 2, 3], solid(C('#25262b'))),
        ([-6.5, 6.5, -2.6], [1, 4, 1], solid(C('#0e0e10'))),
        ([-7, 13, -1], [2, 4, 2], solid(C('#2a2b31'))),
    ])
    return col, g, 505


# ------------------------------------------------------------------ variants 5 + 6: Chrono pirates
CYAN, CYAN_LT, GOLD, GOLD_DK = C('#30e8ff'), C('#c8fbff'), C('#d9a93a'), C('#9a7322')


def clock_face(x, y, cx, cy, r):
    """A glowing clock dial: returns a colour or None."""
    dx, dy = x - cx, y - cy
    d = math.hypot(dx, dy)
    if d > r:
        return None
    if d > r - 0.45:
        return (GOLD, GLOW)
    ang = math.atan2(dy, dx)
    hand1 = abs(dy) < 0.22 and 0 < dx < r * 0.6
    hand2 = abs(dx) < 0.22 and 0 < dy < r * 0.8
    if hand1 or hand2:
        return (C('#ffffff'), GLOW)
    tick = d > r - 1.0 and (abs(math.sin(ang * 6)) < 0.2)
    if tick:
        return (CYAN_LT, GLOW)
    return (mix(CYAN_LT, CYAN, d / r), GLOW)


def v5():
    skin, stub = C('#c79b7b'), C('#8f6a54')
    coat, coat_dk, shirt = C('#1e3c44'), C('#14282e'), C('#e6dcc4')
    pants, boot, boot_lt, hair = C('#221a1c'), C('#4a2e1c'), C('#6a4a30'), C('#2a1b13')

    def col(part, face, p):
        x, y, z = p
        if part == 'head':
            if face == 'front':
                # brass monocle with a glowing lens over the right eye
                cf = clock_face(x, y, 2.0, 4.2, 1.35)
                if cf:
                    return cf
                if abs(x + 2.0) < 0.9 and 3.7 < y < 4.6:
                    return C('#1a1a1a') if x < -2.0 else C('#f0f0f0')
                if abs(x + 2.0) < 1.0 and 4.9 < y < 5.4:
                    return hair
                if abs(x + 1.0) < 0.2 and 1.6 < y < 3.4:
                    return C('#a06a5a')  # scar
                if y < 2.6:
                    return stub if noise2(int(x * 4), int(y * 4), 11) > 0.35 else skin
                if 1.6 < y < 2.0 and abs(x) < 1.6:
                    return C('#5a3a30')
                if y > 6.8:
                    return hair
                return skin
            if face == 'back' or (face in ('left', 'right') and y > 3.2):
                return hair
            return skin if face != 'top' else hair
        if part == 'body':
            if face == 'front':
                if abs(x) < 1.5 and y > 2.5:
                    if 9.0 < y < 11.4 and int(y * 4) % 2 == 0:
                        return C('#fffaf0')  # ruffled collar
                    return shirt
                if abs(abs(x) - 2.2) < 0.4 and y > 2.5 and int(y * 2) % 4 == 0:
                    return (GOLD, GLOW)
                if abs(abs(x) - 1.7) < 0.2 and y > 2.5:
                    return GOLD
            if 1.4 < y < 2.6:
                if face == 'front':
                    cf = clock_face(x, y, 0, 2.0, 0.9)
                    if cf:
                        return cf
                return C('#3a2414')  # belt
            if y > 11.2:
                return GOLD
            return coat
        if part in ('rarm', 'larm'):
            if y < 1.6:
                return skin
            if 1.6 <= y < 2.2:
                return C('#fffaf0')
            if 2.2 <= y < 4.4:
                return GOLD if (y > 4.0 or y < 2.5) else coat_dk
            return coat
        if part in ('rleg', 'lleg'):
            if y < 5.6:
                if y < 0.5:
                    return C('#1e140c')
                if y > 4.6:
                    return boot_lt
                return boot
            return pants
        return coat

    g = Gear()

    def crown(face, p, s):
        x, y, z = p
        if face == 'front':
            cf = clock_face(x, y, 0, 1.6, 1.25)
            if cf:
                return cf
        if abs(y - 0.5) < 0.5 and face != 'top':
            return CYAN if face != 'bottom' else None
        return C('#181214')

    def brim(face, p, s):
        x, y, z = p
        if face == 'top' and (abs(abs(x) - 5.5) < 0.4 or abs(abs(z) - 5.5) < 0.4):
            return GOLD
        return C('#1e1719')

    def flap(face, p, s):
        if p[1] > s[1] - 0.6:
            return GOLD
        return C('#201819')
    g.add('hat', 'head', [0, 32, 0], [
        ([-4, 31.6, -4], [8, 3, 8], crown),
        ([-6, 31.2, -6], [12, 1, 12], brim),
        ([-6, 31.6, 4.6], [12, 3, 1], flap),
        ([4.6, 31.6, -6], [1, 3, 11], flap, {'rot': [0, -28, 0], 'piv': [5, 32, 0]}),
    ])
    g.bones[-1]['cubes'].append(cube([-5.6, 31.6, -6], [1, 3, 11], g.bones[-1]['cubes'][-1]['uv'], None, True,
                                     [0, 28, 0], [-5, 32, 0]))

    def tail(face, p, s):
        x, y, z = p
        if y < 0.6:
            return GOLD
        return coat_dk if face in ('back', 'front') else coat
    back = [([-4.4, 2.5, 1.7], [9, 9, 1], tail, {})]
    g.add('coat', 'body', [0, 12, 2], back)
    g.add('coatR', 'body', [-4, 12, 0], [([-4.6, 2.5, -1.8], [1, 9, 4], tail, {})])
    g.add('coatL', 'body', [4, 12, 0], [([3.6, 2.5, -1.8], [1, 9, 4], tail,
                                          {'uv_of': g.bones[-1]['cubes'][0]['uv'], 'mirror': True})])
    steel, steel_lt = C('#c8ccd4'), C('#eef2f8')

    def blade(face, p, s):
        if face in ('top',):
            return steel_lt
        return mix(steel, steel_lt, (p[1] / s[1]))

    def hilt(face, p, s):
        return GOLD if face != 'bottom' else GOLD_DK
    g.add('weapon', 'rightArm', [-6, 12, 0], [
        ([-7.5, 10.5, -3], [3, 3, 2], hilt),
        ([-6.5, 11.5, -12], [1, 2, 9], blade),
        ([-6.5, 12.2, -16], [1, 1, 4], blade, {'rot': [-14, 0, 0], 'piv': [-6, 12.5, -12]}),
    ], rotation=[-12, 0, 0])

    def gauntlet(face, p, s):
        x, y, z = p
        if face == 'left':
            cf = clock_face(z, y, 0, 2.5, 1.8)
            if cf:
                return cf
        if face == 'front':
            cf = clock_face(x, y, 0, 2.5, 1.5)
            if cf:
                return cf
        if abs(y - 0.5) < 0.4 or abs(y - 4.5) < 0.4:
            return GOLD
        return C('#6b4a24')
    g.add('gauntlet', 'leftArm', [6, 16, 0], [([3.6, 12.2, -2.4], [5, 5, 5], gauntlet)])
    return col, g, 606


def v6():
    skin, band = C('#9f6f52'), C('#5b1a1a')
    leather, bronze, bronze_lt = C('#2a1d16'), C('#7a5a2a'), C('#a07a3a')

    def col(part, face, p):
        x, y, z = p
        if part == 'head':
            if face == 'front':
                for ex in (2.0, -2.0):
                    if abs(x - ex) < 0.9 and 3.8 < y < 4.6:
                        return (mix(C('#ffffff'), CYAN, abs(x - ex)), GLOW)
                if abs(x - 2.6) < 0.2 and 2.4 < y < 6:
                    return C('#7a4a3a')  # scar
            if y > 6.0:
                return band
            return skin
        if part == 'body':
            if face == 'front':
                # glowing hourglass core in a gold frame
                dx, dy = abs(x), y - 7.0
                if abs(dy) < 2.6 and dx < 2.2:
                    if abs(dy) > 2.1 or dx > 1.8:
                        return (GOLD, GLOW)
                    if dx < abs(dy) * 0.7 + 0.25:
                        return (mix(C('#ffffff'), CYAN, dx), GLOW)
                    return C('#0e1e22')
                if box(x, y, -3.6, 3.6, 3.4, 11.0):
                    return bronze_lt if (abs(abs(x) - 3.2) < 0.3 and int(y * 2) % 3 == 0) else bronze
            if face == 'back' and box(x, y, -3.4, 3.4, 4, 11):
                return bronze
            if 1.2 < y < 2.4:
                return C('#3a2414')
            return leather
        if part in ('rarm', 'larm'):
            if y < 5.6:
                if int(y * 2) % 4 == 0 and face in ('front', 'left', 'right'):
                    return bronze_lt
                return C('#3a2a1a')
            if face == 'front' and 7.0 < y < 10.0 and abs(math.sin(y * 3 + x * 2)) < 0.25:
                return (CYAN, GLOW)  # glowing tattoo lines
            return skin
        if part in ('rleg', 'lleg'):
            if y < 6.0:
                return bronze if y > 0.5 else C('#2a1d10')
            return leather
        return leather

    g = Gear()

    def pauldron(face, p, s):
        x, y, z = p
        if face == 'top':
            teeth = abs(math.sin(math.atan2(z, x) * 5)) < 0.3 and math.hypot(x, z) > 2.2
            return bronze_lt if teeth else bronze
        if abs(y - s[1] + 0.4) < 0.4:
            return GOLD
        return bronze
    pr = [([-10, 20.2, -3], [6, 4, 6], pauldron, {})]
    g.add('padR', 'rightArm', [-5, 22, 0], pr)
    g.add('padL', 'leftArm', [5, 22, 0], [([4, 20.2, -3], [6, 4, 6], pauldron,
                                           {'uv_of': pr[0][3]['uv_out'], 'mirror': True})])

    def guard(face, p, s):
        return bronze if int((p[0] + 5) * 2) % 3 else C('#3a2a14')
    g.add('jaw', 'head', [0, 24, 0], [([-4.2, 23.6, -4.8], [8, 3, 1], guard)])

    def handle(face, p, s):
        return C('#3a2414') if int((p[2] + 20) * 1.5) % 3 else C('#5a3a1e')

    def head(face, p, s):
        x, y, z = p
        if face in ('left', 'right'):
            cf = clock_face(z, y, 0, 3.0, 2.3)
            if cf:
                return cf
        if abs(y - 0.4) < 0.4 or abs(y - 5.6) < 0.4:
            return GOLD
        return bronze
    g.add('weapon', 'rightArm', [-6, 12, 0], [
        ([-6.5, 11.5, -14], [1, 1, 16], handle),
        ([-9, 9, -20], [6, 6, 6], head),
    ], rotation=[50, 0, 0])
    return col, g, 707


VARIANTS = [v0, v1, v2, v3, v4, v5, v6]


def rocket():
    bones = [bone('body', [0, 1, 0], [
        cube([-1, 0, -3], [2, 2, 6], [0, 0]),
        cube([-0.5, 0.5, -4.5], [1, 1, 2], [0, 8]),
        cube([-2, 0.5, 2], [4, 1, 1], [8, 8]),
        cube([-0.5, -1, 2], [1, 4, 1], [0, 12]),
    ])]
    return geo('geometry.spidey.rocket', bones, 32, 32, (1, 1, (0, 0.2, 0)))


def rocket_tex():
    cv = Canvas(32 * S, 32 * S)
    paint_box(cv, (0, 0), (2, 2, 6), lambda f, p, s: C('#e05a10') if abs(p[2]) < 1 else C('#4b5631'), 1)
    paint_box(cv, (0, 8), (1, 1, 2), solid(C('#d01d2a')), 2)
    paint_box(cv, (8, 8), (4, 1, 1), solid(C('#2a2c20')), 3)
    paint_box(cv, (0, 12), (1, 4, 1), solid(C('#2a2c20')), 4)
    return cv


def build():
    os.makedirs(os.path.join(RP, 'models', 'entity'), exist_ok=True)
    os.makedirs(os.path.join(RP, 'textures', 'spidey', 'entity'), exist_ok=True)
    for n, fn in enumerate(VARIANTS):
        colfn, gear, seed = fn()
        cv = Canvas(64 * S, 128 * S)
        paint_skin(cv, colfn, seed)
        for uv, size, pfn in gear.paints:
            paint_box(cv, uv, size, pfn, seed + 7)
        bones = humanoid_bones(None, outer=False) + gear.bones
        vb = (3.5, 3.5, (0, 1.4, 0)) if n in (2, 3, 6) else (3, 3, (0, 1.3, 0))
        g = geo(f'geometry.spidey.thug_v{n}', bones, 64, 128, vb)
        with open(os.path.join(RP, 'models', 'entity', f'thug_v{n}.geo.json'), 'w') as f:
            json.dump({'format_version': '1.16.0', 'minecraft:geometry': [g]}, f, indent=1)
        cv.save(os.path.join(RP, 'textures', 'spidey', 'entity', f'thug_v{n}.png'))
    with open(os.path.join(RP, 'models', 'entity', 'rocket.geo.json'), 'w') as f:
        json.dump({'format_version': '1.16.0', 'minecraft:geometry': [rocket()]}, f, indent=1)
    rocket_tex().save(os.path.join(RP, 'textures', 'spidey', 'entity', 'rocket.png'))
    print('henchmen ok')


if __name__ == '__main__':
    build()
