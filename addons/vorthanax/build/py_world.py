"""THE CALDERA - Pyrathrax's arena in the Ember Abyss (four 64 x 56 x 64 structure tiles).

A floating volcanic crater dressed in Pyrathrax's colours: a wide blackstone and basalt floor (radius 44, twice
the old arena's) shot through with glowing molten-crust veins and gilded specks; a magma lake in the middle (where
it rises); six lava channels running out from the lake under orange and red stained glass; stepped terraces up
to a basalt-columned rim with sealed lavafalls behind glass; eight chained braziers on the terraces; three
ruined forges near the edge; the summoning altar on the south (+z) side, facing the gap in the rim.

World placement (lib.js SITES.abyssCaldera.tiles): the combined 128 x 128 grid's corner is ORIGIN; its centre
(the lake) is world (0, -240); the floor's top blocks are at world y 85 (stand at 86).
  tiles() -> {'abyss_caldera_nw': Grid, 'abyss_caldera_ne': ..., 'abyss_caldera_sw': ..., 'abyss_caldera_se': ...}"""
import math, random
import gen_world
from gen_world import Grid, fbm

ORIGIN = (-64, 56, -304)
SIZE = 128
H = 56
C = 64                     # the centre column (local x and z)
FY = 29                    # local y of the floor's top blocks (world 85)
R_FLOOR = 44
R_LAKE = 8
R_RIM = 62
ALTAR = (0, 34)            # altar dais centre, local offset from the centre (x, z): world (0, -206)
ALTAR_Y = FY + 2           # the altar's stand height (world 87)
TILES = {'abyss_caldera_nw': (0, 0), 'abyss_caldera_ne': (64, 0), 'abyss_caldera_sw': (0, 64),
         'abyss_caldera_se': (64, 64)}

BS = 'minecraft:blackstone'
PBS = 'minecraft:polished_blackstone'
PBB = 'minecraft:polished_blackstone_bricks'
CPBB = 'minecraft:cracked_polished_blackstone_bricks'
GILD = 'minecraft:gilded_blackstone'
BAS = 'minecraft:basalt[pillar_axis=y]'
PBAS = 'minecraft:polished_basalt[pillar_axis=y]'
SBAS = 'minecraft:smooth_basalt'
MAGMA = 'minecraft:magma'
LAVA = 'minecraft:lava'
SHROOM = 'minecraft:shroomlight'
OGLASS = 'minecraft:orange_stained_glass'
RGLASS = 'minecraft:red_stained_glass'
CHAIN = 'minecraft:chain'
LANTERN = 'minecraft:lantern[hanging=true]'
NBR = 'minecraft:nether_bricks'
RNBR = 'minecraft:red_nether_bricks'
CRUST = 'molten_crust'
VENT = 'magma_vent'
CINDER = 'cinder_stone'
CBRICK = 'cinder_bricks'
OBSID = 'minecraft:obsidian'
CRY_OBS = 'minecraft:crying_obsidian'
ANVIL = 'minecraft:anvil'
BLAST = 'minecraft:blast_furnace'
SMITH = 'minecraft:smithing_table'
IRONB = 'minecraft:iron_bars'

SPOKES = [i * 60 + 15 for i in range(6)]          # lava channels (degrees, 0 = +z)
FALLS = [i * 60 + 45 for i in range(6)]           # lavafalls in the rim, between the channels
BRAZIERS = [i * 45 + 22.5 for i in range(8)]
FORGES = [(120, 37), (240, 37), (300, 37)]        # (degrees, radius)
GAP = 0.0                                         # the rim opens toward +z (the altar side)


def _ang(x, z):
    """degrees (0 = +z, 90 = +x) of a local column around the centre"""
    return math.degrees(math.atan2(x - C + 0.5, z - C + 0.5)) % 360


def _adiff(a, b):
    return abs((a - b + 180) % 360 - 180)


def build():
    G = Grid((SIZE, H, SIZE))
    rnd = random.Random(1717)
    top = {}
    # ---------------------------------------------------------------- floor, underside and the rim
    for x in range(SIZE):
        for z in range(SIZE):
            d = math.hypot(x - C + 0.5, z - C + 0.5)
            if d >= R_RIM + 1.5:
                continue
            a = _ang(x, z)
            n1 = fbm(31, x, z, 9)
            if d < R_FLOOR:
                ty = FY
            else:
                # terraces: three steps up to the rim, then the outer lip; the rim dips at the gap
                k = (d - R_FLOOR) / (R_RIM - R_FLOOR)
                step = min(3, int((d - R_FLOOR) / 4.5) + 1)
                ty = FY + step * 3 + (2 if d > R_RIM - 3 else 0) + int((n1 + 1) * 1.2)
                if _adiff(a, GAP) < 9:
                    ty = FY + max(0, int((d - R_FLOOR) * 0.55))       # the ramp up through the gap
                if d > R_RIM - 0.5:
                    ty -= 3
            depth = 6 + int(18 * max(0.0, 1 - d / (R_RIM + 2)) ** 0.7) + int((fbm(57, x, z, 6) + 1) * 2)
            bot = max(1, FY - depth)
            for y in range(bot, ty + 1):
                if y < FY - 4:
                    b = CINDER if fbm(5, x + y, z, 4) > 0.2 else BS
                elif y < ty:
                    b = BS if (x + y * 3 + z) % 5 else SBAS
                else:
                    b = None
                if b:
                    G.set(x, y, z, b)
            top[(x, z)] = ty
            # surface
            if d < R_FLOOR:
                r = rnd.random()
                vein = abs(fbm(83, x, z, 11) - 0.0) < 0.045 or abs(fbm(97, x, z, 7)) < 0.03
                if vein and d > R_LAKE + 3:
                    b = CRUST
                elif r < 0.012:
                    b = GILD
                elif n1 > 0.35:
                    b = BAS
                elif n1 < -0.4:
                    b = PBS
                elif r < 0.06:
                    b = SBAS
                else:
                    b = BS
            else:
                if ty - FY >= 9 and (x * 7 + z * 13) % 11 == 0:
                    b = GILD
                elif d > R_RIM - 3:
                    b = BAS
                else:
                    b = PBB if (x + z) % 7 else CPBB
            G.set(x, ty, z, b)
            # terrace risers: basalt facing with a gold trim line
            if d >= R_FLOOR and ty > FY:
                for y in range(FY + 1, ty):
                    G.set(x, y, z, BAS if (y - FY) % 3 else GILD if (x + z) % 9 == 0 else PBS)
    # ---------------------------------------------------------------- the magma lake (it rises from here)
    for x in range(C - R_LAKE - 3, C + R_LAKE + 3):
        for z in range(C - R_LAKE - 3, C + R_LAKE + 3):
            d = math.hypot(x - C + 0.5, z - C + 0.5)
            if d < R_LAKE:
                G.set(x, FY, z, LAVA)
                G.set(x, FY - 1, z, MAGMA)
            elif d < R_LAKE + 1.4:
                G.set(x, FY, z, MAGMA)
            elif d < R_LAKE + 2.6:
                G.set(x, FY, z, GILD if (x + z) % 4 == 0 else PBB)
    # ---------------------------------------------------------------- lava channels under stained glass
    for i, a in enumerate(SPOKES):
        rad = math.radians(a)
        ux, uz = math.sin(rad), math.cos(rad)
        for s in range(int(R_LAKE * 10 + 10), int((R_FLOOR - 6) * 10)):
            r = s / 10
            for w in (-0.8, 0.0, 0.8):
                x = int(math.floor(C + ux * r + uz * w))
                z = int(math.floor(C + uz * r - ux * w))
                if math.hypot(x - C + 0.5, z - C + 0.5) < R_LAKE + 1.4:
                    continue
                G.set(x, FY - 1, z, LAVA)
                G.set(x, FY - 2, z, MAGMA)
                G.set(x, FY, z, OGLASS if (int(r) // 3 + i) % 2 else RGLASS)
    # ---------------------------------------------------------------- lavafalls sealed in the rim behind glass
    for a in FALLS:
        rad = math.radians(a)
        ux, uz = math.sin(rad), math.cos(rad)
        for w in (-1, 0, 1):
            fx = int(math.floor(C + ux * (R_FLOOR + 1.5) + uz * w))
            fz = int(math.floor(C + uz * (R_FLOOR + 1.5) - ux * w))
            rx = int(math.floor(C + ux * (R_FLOOR + 3.0) + uz * w))
            rz = int(math.floor(C + uz * (R_FLOOR + 3.0) - ux * w))
            hi = max(top.get((rx, rz), FY + 6), FY + 9)
            for y in range(FY, hi):
                G.set(rx, y, rz, LAVA)
                G.set(fx, y, fz, OGLASS if w == 0 else RGLASS)
            G.set(rx, hi, rz, VENT)
            # the pool it pours into, at the foot of the terraces
            for k in (0.0, -1.2):
                px = int(math.floor(C + ux * (R_FLOOR - 0.5 + k) + uz * w))
                pz = int(math.floor(C + uz * (R_FLOOR - 0.5 + k) - ux * w))
                G.set(px, FY, pz, LAVA)
                G.set(px, FY - 1, pz, MAGMA)
    # ---------------------------------------------------------------- chained braziers on the terraces
    for a in BRAZIERS:
        rad = math.radians(a)
        ux, uz = math.sin(rad), math.cos(rad)
        for side in (-2.6, 2.6):
            px = int(math.floor(C + ux * 50 + uz * side))
            pz = int(math.floor(C + uz * 50 - ux * side))
            base = top.get((px, pz), FY + 3)
            for y in range(base + 1, FY + 22):
                G.set(px, y, pz, PBAS if (y - base) % 6 else GILD)
            G.set(px, FY + 22, pz, PBB)
        # the cross beam and a hanging basin of fire on chains
        for s in range(-3, 4):
            bx = int(math.floor(C + ux * 50 + uz * s * 0.9))
            bz = int(math.floor(C + uz * 50 - ux * s * 0.9))
            G.set(bx, FY + 22, bz, PBB if abs(s) < 3 else GILD)
        cx = int(math.floor(C + ux * 50))
        cz = int(math.floor(C + uz * 50))
        for y in range(FY + 17, FY + 22):
            G.set(cx, y, cz, CHAIN)
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1):
                G.set(cx + dx, FY + 15, cz + dz, PBB if (dx or dz) else MAGMA)
                if dx or dz:
                    G.set(cx + dx, FY + 16, cz + dz, IRONB if (dx and dz) else PBS)
        G.set(cx, FY + 16, cz, SHROOM)
        G.set(cx, FY + 14, cz, LANTERN)
    # ---------------------------------------------------------------- ruined forges near the edge
    for fi, (a, r) in enumerate(FORGES):
        rad = math.radians(a)
        ux, uz = math.sin(rad), math.cos(rad)
        cx = int(math.floor(C + ux * r))
        cz = int(math.floor(C + uz * r))
        fr = random.Random(400 + fi)
        for dx in range(-3, 4):
            for dz in range(-3, 4):
                edge = max(abs(dx), abs(dz)) == 3
                G.set(cx + dx, FY, cz + dz, NBR if (dx + dz) % 2 else RNBR)
                if edge:
                    hgt = fr.choice((0, 1, 2, 2, 3))
                    for y in range(FY + 1, FY + 1 + hgt):
                        G.set(cx + dx, y, cz + dz, BS if fr.random() < 0.5 else CPBB)
        for dx in (-1, 0, 1):                         # the hearth: a glass-capped magma bed
            G.set(cx + dx, FY, cz - 1, MAGMA)
            G.set(cx + dx, FY + 1, cz - 1, PBB)
        G.set(cx, FY + 1, cz - 1, OGLASS)
        G.set(cx - 1, FY + 2, cz - 1, PBB)
        G.set(cx + 1, FY + 2, cz - 1, PBB)
        G.set(cx, FY + 2, cz - 1, BLAST)
        G.set(cx, FY + 3, cz - 1, NBR)
        G.set(cx, FY + 4, cz - 1, NBR)
        G.set(cx + 1, FY + 1, cz + 1, ANVIL)
        G.set(cx - 1, FY + 1, cz + 1, SMITH)
        G.set(cx - 2, FY + 1, cz + 2, GILD)
    # ---------------------------------------------------------------- the summoning altar (south, +z)
    ax, az = C + ALTAR[0], C + ALTAR[1]
    for dx in range(-4, 5):
        for dz in range(-4, 5):
            m = max(abs(dx), abs(dz))
            G.set(ax + dx, FY, az + dz, PBB)
            if m <= 3:
                G.set(ax + dx, FY + 1, az + dz, GILD if m == 3 and (dx + dz) % 2 == 0 else PBS)
    G.set(ax, FY + 1, az, MAGMA)
    for dx, dz in ((-3, -3), (3, -3), (-3, 3), (3, 3)):
        for y in range(FY + 2, FY + 6):
            G.set(ax + dx, y, az + dz, PBAS)
        G.set(ax + dx, FY + 6, az + dz, SHROOM)
        G.set(ax + dx, FY + 5, az + dz - (1 if dz < 0 else -1), LANTERN)
    # ---------------------------------------------------------------- seal every lava block (no flowing out)
    for (x, y, z), b in list(G.b.items()):
        if b != LAVA:
            continue
        for dx, dy, dz in ((1, 0, 0), (-1, 0, 0), (0, 0, 1), (0, 0, -1), (0, -1, 0)):
            q = (x + dx, y + dy, z + dz)
            if not (0 <= q[0] < SIZE and 0 <= q[1] < H and 0 <= q[2] < SIZE):
                continue
            if q not in G.b:
                G.set(*q, MAGMA if dy else BS)
    return G


_CACHE = {}


def tiles():
    if 'tiles' not in _CACHE:
        G = build()
        out = {}
        for name, (tx, tz) in TILES.items():
            T = Grid((64, H, 64))
            for (x, y, z), b in G.b.items():
                if tx <= x < tx + 64 and tz <= z < tz + 64:
                    T.b[(x - tx, y, z - tz)] = b
            out[name] = T
        _CACHE['tiles'] = out
        _CACHE['grid'] = G
    return _CACHE['tiles']


def grid():
    tiles()
    return _CACHE['grid']


def tile_origins():
    return {name: (ORIGIN[0] + tx, ORIGIN[1], ORIGIN[2] + tz) for name, (tx, tz) in TILES.items()}


if __name__ == '__main__':
    T = tiles()
    for k, v in T.items():
        print(k, v.size, len(v.b))
    print('origins', tile_origins())
