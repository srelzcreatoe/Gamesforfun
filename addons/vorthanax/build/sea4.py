"""The Tidewake Sea, v4: Brinewatch grows into a town of four islands, the Coralspire (a coral-and-prismarine
spire city with bridges and loot rooms, the realm's answer to an End city), the Drowned Armada (a floating flagship
galleon with a treasure hold and a half-sunk escort), and bigger scatter land (a large isle, a sandbar, a reef atoll
and a sea-stack arch).

Same conventions as gen_sea.py (local y 0 = world 40, sea water up to local 21, first air layer 22; void voxels
keep the world, explicit air carves and must be sealed below the water line). gen_sea.build_sea_structures() adds
everything here; gen_sea.verify() checks it.

  TOWN      brinewatch_east / _west / _north   (64 x 48 x 64 each, around tide_arrival)
  SPIRE     coralspire_{nw,ne,sw,se}            (128 x 116 x 128 split in four tiles)
  ARMADA    galleon_flagship (64 x 64 x 30), galleon_escort (48 x 44 x 26)
  SCATTER   tide_isle_large, tide_sandbar, tide_reef_atoll, tide_stack_arch"""
import math, random
from gen_world import Grid, fbm
import gen_sea as S
from gen_sea import (mc, AIR, SEABED, WATER, SURF, stair, slab, log, lantern, chest, fill, unset, is_solid, top_y,
                     foundation, new_meta, stand, place_chest, Frame, blob_t, apron_h, raise_column, strata,
                     edge_cap, seabed_top, rock_mat, island_terrain, sandy_ground, path_line, house, dock, rowboat,
                     lamp_post, stall, well, fish_rack, barrels, campfire_ring, lighthouse, spiral, coral_head,
                     coral_branch, coral_fan, seabed_coral, bleach, rock_stack, quay_wall, WOODS, CORALS, BARREL,
                     SEA_LANTERN, CAMPFIRE, VEC2CODE, CARD, gable_roof)

LAND = 23
PRB, PRS, DPR = mc('prismarine_bricks'), mc('prismarine'), mc('dark_prismarine')
LBG, CYG = mc('light_blue_stained_glass'), mc('cyan_stained_glass')
PINK, MAG, PURP = mc('pink_concrete'), mc('magenta_concrete'), mc('purple_concrete')
BONE = mc('bone_block[pillar_axis=y]')
PALM_LOG = 'jungle_log'
PALM_LEAF = mc('jungle_leaves[persistent_bit=true,update_bit=false]')
REEF, REEFB, REEFG = 'reef_stone', 'reef_bricks', 'reef_stone_glow'
DEAD = [mc('dead_brain_coral_block'), mc('dead_tube_coral_block')]
COLOUR_CORAL = [PINK, MAG, mc('cyan_concrete'), mc('light_blue_concrete'), PURP]


# ===================================================================== small builders
def bridge(G, a, b, y, w=3, wood='spruce', every=4, rails=True, lamps=True):
    """straight boardwalk bridge from a=(x, z) to b=(x, z) (axis aligned), deck at y, log piles to the seabed"""
    Wd = WOODS[wood]
    (ax, az), (bx, bz) = a, b
    along_x = az == bz
    n = abs(bx - ax) if along_x else abs(bz - az)
    s = 1 if (bx - ax if along_x else bz - az) >= 0 else -1
    h = w // 2
    for i in range(n + 1):
        for j in range(-h, w - h):
            x, z = (ax + s * i, az + j) if along_x else (ax + j, az + s * i)
            G.set(x, y, z, Wd['planks'])
            G.set(x, y + 1, z, AIR)
            G.set(x, y + 2, z, AIR)
            edge = j in (-h, w - h - 1)
            if edge and i % every == 0:
                foundation(G, x, z, y - 1, log(Wd['strip']))
            if rails and edge:
                G.set(x, y + 1, z, Wd['fence'])
                if lamps and i % (every * 2) == every:
                    G.set(x, y + 2, z, lantern(False))


def boat(G, x, z, axis, rnd, **kw):
    """rowboat() only where the water is open (nothing above WATER - 2 under the hull); tries a few nudges
    away from the land and gives up quietly"""
    L = 7 if kw.get('sail') else 5
    for shift in (0, -2, 2, -4, 4, -6, 6):
        px, pz = (x + shift, z) if axis == 'z' else (x, z + shift)
        cells = [(px + i, pz + j) if axis == 'x' else (px + j, pz + i) for i in range(L) for j in (-2, -1, 0, 1, 2)]
        if all(0 <= cx < G.size[0] and 0 <= cz < G.size[2] and top_y(G, cx, cz, below=G.size[1] - 1) <= WATER - 2
               for cx, cz in cells):
            rowboat(G, px, pz, axis, rnd, **kw)
            return True
    return False


def palm(G, x, y, z, rnd, h=None):
    """a leaning palm: jungle log trunk, a crown of persistent leaves and drooping fronds"""
    h = h or rnd.randint(6, 9)
    lx, lz = rnd.choice(((1, 0), (-1, 0), (0, 1), (0, -1)))
    px, pz = x, z
    for k in range(h):
        if k in (h // 2, h - 2):
            px, pz = px + lx, pz + lz
        G.set(px, y + k, pz, log(PALM_LOG))
    ty = y + h
    G.set(px, ty, pz, PALM_LEAF)
    for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        for r in (1, 2, 3):
            G.set(px + dx * r, ty - (1 if r == 3 else 0), pz + dz * r, PALM_LEAF)
    for dx, dz in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
        G.set(px + dx, ty, pz + dz, PALM_LEAF)
        G.set(px + dx * 2, ty - 1, pz + dz * 2, PALM_LEAF)


def big_house(G, M, x0, z0, y0, w, d, facing, rnd, **kw):
    """house() with sensible defaults for the town districts"""
    kw.setdefault('wood', rnd.choice(['spruce', 'oak', 'dark_oak', 'birch']))
    kw.setdefault('roof', rnd.choice(['dark_oak', 'spruce', 'prismarine_bricks', 'dark_prismarine', 'stone_brick']))
    kw.setdefault('ridge', rnd.choice('uv'))
    return house(G, M, x0, z0, y0, w, d, facing, rnd, **kw)


def island_shape(cx, cz, ax, az, p=3.0, seed=0, amp=0.08):
    """superellipse island outline: > 0 inside, 0 on the shore"""
    def t(x, z):
        a, b = abs(x - cx) / ax, abs(z - cz) / az
        d = (a ** p + b ** p) ** (1 / p)
        return 1 - d / (1 + amp * fbm(seed, x, z, 11))
    return t


def district_ground(G, rnd, tfun, seed, land=LAND, terrace=None, cut=None):
    """island terrain from an outline function: flank to the seabed, sand beach at SURF, land at `land`
    (terrace(x, z, t) may add a raised level). cut(x, z) -> True leaves the column as sea."""
    H = {}
    ground = sandy_ground(seed)
    for x in range(G.size[0]):
        for z in range(G.size[2]):
            if cut and cut(x, z):
                continue
            t = tfun(x, z)
            if t <= -0.3:
                continue
            if t <= 0:
                h = edge_cap(G, x, z, apron_h(t) or 0)
                if h <= SEABED:
                    continue
                raise_column(G, x, z, h, seabed_top(rnd, x, z, seed), rnd)
            elif t < 0.09:
                h = SURF
                raise_column(G, x, z, h, mc('sand'), rnd)
            else:
                h = land + (terrace(x, z, t) if terrace else 0)
                raise_column(G, x, z, h, ground(x, z, t, rnd), rnd)
            H[(x, z)] = h
    return H


def paved(G, H, x0, z0, x1, z1, y, rnd, mats=None):
    mats = mats or [mc('stone_bricks'), mc('polished_andesite'), mc('stone_bricks'), mc('cobblestone')]
    for x in range(x0, x1 + 1):
        for z in range(z0, z1 + 1):
            foundation(G, x, z, y - 1, mc('stone_bricks'))
            G.set(x, y, z, mats[(x * 3 + z * 7) % len(mats)] if rnd.random() > 0.08 else mc('cracked_stone_bricks'))
            H[(x, z)] = y


def flag(G, x, y, z, cols=('blue_wool', 'white_wool'), h=8, axis='x'):
    for k in range(h):
        G.set(x, y + k, z, mc('spruce_fence'))
    for k in range(h - 3, h):
        for i in (1, 2, 3):
            px, pz = (x + i, z) if axis == 'x' else (x, z + i)
            G.set(px, y + k, pz, mc(cols[(k + i) % 2]))


def town_walk(G, H, pts, rnd):
    path_line(G, H, pts, rnd, width=2, mats=[mc('gravel'), mc('cobblestone'), mc('stone_bricks'), mc('andesite')])


# ===================================================================== BRINEWATCH: the three new districts
def build_brinewatch_east():
    """Shipwright's Quay: market hall, the Drowned Lantern inn, warehouses, a slipway with a hull on the stocks"""
    G = Grid((64, 48, 64))
    M = new_meta()
    M['npcs'] = []
    rnd = random.Random(4401)
    t = island_shape(32, 26, 27, 21, 3.2, 4402)
    H = district_ground(G, rnd, t, 4403, cut=lambda x, z: 14 <= x <= 25 and z >= 44)
    bridge(G, (0, 25), (6, 25), LAND)                                    # from the harbor island
    paved(G, H, 3, 21, 12, 30, LAND, rnd)
    lamp_post(G, 4, LAND + 1, 21)
    lamp_post(G, 4, LAND + 1, 30)
    # ---- market hall: stone piers, a long gable roof, four stalls underneath
    X0, Z0, X1, Z1 = 22, 9, 41, 21
    paved(G, H, X0, Z0, X1, Z1, LAND, rnd, [mc('polished_andesite'), mc('stone_bricks')])
    for x in range(X0, X1 + 1, 4):
        for z in (Z0, Z1):
            for y in range(LAND + 1, LAND + 6):
                G.set(x, y, z, mc('stone_bricks') if y < LAND + 5 else mc('chiseled_stone_bricks'))
    fr = Frame.box(G, X0, Z0, X1 - X0 + 1, Z1 - Z0 + 1, 'S')
    for u in range(X1 - X0 + 1):
        for v in range(Z1 - Z0 + 1):
            fr.set(u, LAND + 6, v, mc('spruce_planks') if (u + v) % 5 else mc('dark_oak_planks'))
    gable_roof(fr, X1 - X0 + 1, Z1 - Z0 + 1, LAND + 7, 'dark_oak', 'u', mc('spruce_planks'))
    for x in range(X0 + 2, X1, 6):
        G.set(x, LAND + 5, 15, lantern(True))
    stall(G, M, 24, 11, LAND, 'S', rnd, ('red_wool', 'white_wool'), villager='fisherman')
    stall(G, M, 30, 11, LAND, 'S', rnd, ('yellow_wool', 'white_wool'), villager='farmer')
    stall(G, M, 24, 17, LAND, 'N', rnd, ('cyan_wool', 'white_wool'), villager='leatherworker')
    stall(G, M, 36, 17, LAND, 'N', rnd, ('blue_wool', 'white_wool'), villager='librarian',
          goods=[mc('bookshelf'), BARREL])
    place_chest(G, M, 38, LAND + 1, 12, 'sea_common', 'south')
    # ---- the Drowned Lantern inn (two big rooms, a chimney, a sign of sea lanterns)
    inn = big_house(G, M, 44, 6, LAND, 11, 8, 'S', rnd, wood='dark_oak', roof='spruce', ridge='u', h=6,
                    role='home', chimney=True, villager='butcher', found=mc('stone_bricks'))
    for x in (47, 51):
        G.set(x, LAND + 4, 14, SEA_LANTERN)
    # ---- warehouses on the east quay
    for z0, role in ((24, 'fisher'), (33, 'fisher')):
        big_house(G, M, 47, z0, LAND, 11, 7, 'W', rnd, wood='spruce', roof='stone_brick', ridge='v', h=5,
                  role=role, loot='sea_common', villager='fisherman' if z0 == 24 else None)
    barrels(G, [(44, 26), (44, 27), (45, 26), (44, 35), (45, 35), (44, 36)], LAND + 1, rnd)
    # ---- homes along the north shore
    for (x0, z0, f) in ((10, 6, 'S'), (16, 4, 'S')):
        big_house(G, M, x0, z0, LAND, 5, 5, f, rnd, villager=rnd.choice(['shepherd', 'fletcher', 'mason']))
    # ---- shipwright's yard: office, slipway into the cove, a hull on the stocks, a crane
    off = big_house(G, M, 27, 31, LAND, 9, 7, 'S', rnd, wood='oak', roof='dark_prismarine', ridge='u', h=5,
                    role='smith', loot='sea_common')
    fr = off['frame']
    u, v = sorted(off['free'], key=lambda c: (abs(c[0] - 4), -c[1]))[0]
    x, z = fr.xz(u, v)
    stand(G, M, x, LAND + 1, z, 'npcs', 'shipwright')
    slip_x0, slip_x1 = 14, 25
    for z in range(38, 57):
        lvl = LAND - (max(0, z - 41) * 7) // 15            # the ramp runs down into the cove
        for x in range(slip_x0, slip_x1 + 1):
            edge = x in (slip_x0, slip_x1)
            for y in range(max(0, lvl - 3), lvl + 1):
                G.set(x, y, z, mc('stone_bricks') if (edge or y == lvl) else mc('cobblestone'))
            foundation(G, x, z, lvl - 4, mc('cobblestone') if not edge else mc('stone_bricks'))
            for y in range(lvl + 1, LAND + 2):
                if y > WATER:
                    G.set(x, y, z, AIR)
            if not edge and lvl > WATER:
                G.set(x, lvl, z, mc('spruce_planks') if (x + z) % 2 else log('stripped_spruce_log', 'z'))
            H[(x, z)] = lvl
    # the hull being built: a keel and ribs on the dry part of the slipway
    for z in range(39, 52):
        G.set(19, LAND + 1, z, log('stripped_spruce_log', 'z'))
        G.set(20, LAND + 1, z, log('stripped_spruce_log', 'z'))
    for z in range(40, 52, 3):
        for k, (dx, dy) in enumerate(((-2, 1), (-3, 2), (-4, 3), (-4, 4), (-4, 5))):
            G.set(19 + dx, LAND + 1 + dy, z, log('dark_oak_log', 'y'))
            G.set(20 - dx, LAND + 1 + dy, z, log('dark_oak_log', 'y'))
    # crane: a mast, a jib over the hull and a hanging lantern "hook"
    for y in range(LAND + 1, LAND + 13):
        G.set(13, y, 44, log('spruce_log'))
    for x in range(13, 21):
        G.set(x, LAND + 13, 44, log('spruce_log', 'x'))
    for y in range(LAND + 9, LAND + 13):
        G.set(20, y, 44, mc('iron_bars'))
    G.set(20, LAND + 8, 44, lantern(True))
    # ---- docks and boats on the south cove and the east point
    dock(G, 40, 44, 42, 58, rnd, tip='S')
    dock(G, 50, 41, 60, 43, rnd, tip='E')
    boat(G, 33, 52, 'z', rnd, wood='spruce', sail=True)
    boat(G, 45, 50, 'z', rnd, wood='oak')
    fish_rack(G, 36, 40, LAND, 'x', 4)
    # ---- paths
    town_walk(G, H, [(8, 25), (20, 25), (20, 23), (31, 23)], rnd)
    town_walk(G, H, [(31, 23), (31, 30)], rnd)
    town_walk(G, H, [(41, 23), (45, 23), (45, 31)], rnd)
    town_walk(G, H, [(12, 14), (12, 20)], rnd)
    for (x, z) in ((20, 28), (42, 22), (36, 30), (14, 13), (48, 20)):
        lamp_post(G, x, H.get((x, z), LAND) + 1, z)
    stand(G, M, 9, LAND + 1, 27, 'villagers', 'cartographer')
    M['guards'] += [(18, LAND + 1, 24, 'iron_golem'), (40, LAND + 1, 27, 'iron_golem')]
    return G, M


def chapel(G, M, x0, z0, rnd, y=LAND):
    """the Coral Chapel: a prismarine nave (11 x 17) under a dark prismarine roof, a sea-glass rose window, a copper
    spire over the door, pews, an altar of sea lanterns and a coral shrine pool open to the sea in front"""
    w, d = 11, 17
    fr = Frame.box(G, x0, z0, w, d, 'S')
    for u in range(w):
        for v in range(d):
            x, z = fr.xz(u, v)
            foundation(G, x, z, y - 1, mc('stone_bricks'))
            fr.set(u, y, v, PRB if u in (0, w - 1) or v in (0, d - 1) else
                   (mc('polished_andesite') if u != w // 2 else mc('light_blue_concrete')))
            for yy in range(y + 1, y + 8):
                corner = u in (0, w - 1) and v in (0, d - 1)
                wall = u in (0, w - 1) or v in (0, d - 1)
                if corner:
                    b = DPR
                elif wall:
                    b = PRB if yy != y + 1 else DPR
                    if u in (0, w - 1) and v % 3 == 1 and y + 2 <= yy <= y + 5:
                        b = LBG if yy != y + 5 else SEA_LANTERN
                else:
                    b = AIR
                fr.set(u, yy, v, b)
    gable_roof(fr, w, d, y + 8, 'dark_prismarine', 'v', PRB)
    for u in range(w):
        for v in range(d):
            fr.set(u, y + 8, v, PRB if u in (0, w - 1) or v in (0, d - 1) else AIR)
    # rose window in the front gable, the door
    for (u, k) in ((4, 9), (5, 9), (6, 9), (5, 10), (5, 8), (4, 8), (6, 8)):
        fr.set(u, y + k, d - 1, CYG if (u, k) != (5, 9) else SEA_LANTERN)
    for k in (1, 2, 3):
        for u in (4, 5, 6):
            fr.set(u, y + k, d - 1, AIR)
    # pews, aisle, altar
    for v in range(4, d - 3, 2):
        for u in (1, 2, 3, 7, 8, 9):
            fr.set(u, y + 1, v, fr.stair('dark_oak', 'f'))
    for u in (4, 5, 6):
        fr.set(u, y + 1, 1, SEA_LANTERN if u == 5 else DPR)
    fr.set(5, y + 2, 1, mc('cyan_concrete'))
    fr.set(5, y + 3, 1, SEA_LANTERN)
    for v in (4, 9, 13):
        fr.set(5, y + 7, v, lantern(True))
    # spire over the door
    sx, sz = fr.xz(5, d - 1)
    for yy in range(y + 9, y + 18):
        G.set(sx, yy, sz, mc('oxidized_cut_copper') if yy < y + 16 else mc('oxidized_copper'))
    G.set(sx, y + 18, sz, lantern(False))
    u, v = 5, 3
    x, z = fr.xz(u, v)
    stand(G, M, x, y + 1, z, 'npcs', 'coral_singer')
    place_chest(G, M, *fr.p(9, y + 1, 1), 'sea_rare', fr.card('f'))
    # the shrine pool in front: dug below the sea line (fills with sea water), living coral at the bottom
    px0, pz0 = fr.xz(2, d + 2)
    for dx in range(7):
        for dz in range(5):
            x, z = px0 + dx * (1 if fr.r[0] >= 0 else -1), pz0 + dz
            rim = dx in (0, 6) or dz in (0, 4)
            for yy in range(SEABED + 1, y + 1):
                if rim:
                    G.set(x, yy, z, PRB if yy == y else mc('stone_bricks'))
                elif yy >= WATER - 2:
                    unset(G, x, yy, z)
                else:
                    G.set(x, yy, z, mc('sand') if yy == WATER - 3 else mc('stone_bricks'))
            if rim:
                G.set(x, y + 1, z, AIR)
            elif rnd.random() < 0.7:
                G.set(x, WATER - 2, z, rnd.choice(CORALS))
    return fr


def build_brinewatch_west():
    """Old Town: the Coral Chapel and its shrine pool, terraced houses, the tide mill, the school and a west pier"""
    G = Grid((64, 48, 64))
    M = new_meta()
    M['npcs'] = []
    rnd = random.Random(4501)
    t = island_shape(32, 28, 26, 22, 3.0, 4502)
    H = district_ground(G, rnd, t, 4503, terrace=lambda x, z, tt: 3 if (z < 17 and tt > 0.16) else 0)
    # retaining wall along the terrace edge
    for (x, z), h in list(H.items()):
        if h >= LAND + 3 and any(H.get((x + dx, z + dz), 0) < h for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1))):
            for y in range(LAND + 1, h + 1):
                G.set(x, y, z, mc('stone_bricks') if rnd.random() > 0.3 else mc('mossy_stone_bricks'))
    bridge(G, (57, 29), (63, 29), LAND)                                  # to the harbor island
    paved(G, H, 50, 25, 58, 33, LAND, rnd)
    chapel(G, M, 26, 18, rnd)
    paved(G, H, 25, 42, 37, 48, LAND, rnd, [mc('polished_andesite'), PRB, mc('stone_bricks')])
    # houses: on the terrace and along the lanes
    for (x0, z0, f, job) in ((11, 9, 'S', 'farmer'), (18, 8, 'S', 'shepherd'), (38, 8, 'S', 'cleric'),
                             (45, 9, 'S', 'mason')):
        big_house(G, M, x0, z0, LAND + 3, 6, 6, f, rnd, villager=job)
    for (x0, z0, f, job) in ((8, 22, 'E', 'fletcher'), (8, 31, 'E', 'butcher'), (42, 20, 'W', 'toolsmith')):
        big_house(G, M, x0, z0, LAND, 6, 6, f, rnd, villager=job, chimney=rnd.random() < 0.5)
    school = big_house(G, M, 41, 30, LAND, 9, 7, 'W', rnd, wood='birch', roof='dark_prismarine', ridge='v', h=5,
                       role='librarian', villager='librarian')
    # steps up to the terrace
    for x in (24, 25, 38, 39):
        for k in range(3):
            G.set(x, LAND + 1 + k, 18 - k, stair('stone_brick', 3))
            foundation(G, x, 18 - k, LAND + k, mc('stone_bricks'))
            for yy in range(LAND + 2 + k, LAND + 5 + k):
                G.set(x, yy, 18 - k, AIR)
    # the tide mill: a stone mill house on the south shore, its wheel half in the water
    mill = big_house(G, M, 12, 44, LAND, 7, 6, 'N', rnd, wood='spruce', roof='spruce', ridge='u', h=5,
                     role='home', found=mc('stone_bricks'))
    wx, wz = 15, 52
    for a in range(0, 360, 15):
        r = 4.5
        x = wx + int(round(math.cos(math.radians(a)) * r))
        y = 21 + int(round(math.sin(math.radians(a)) * r))
        if y > SEABED:
            G.set(x, y, wz, log('dark_oak_log', 'z'))
    for k in range(-4, 5):
        G.set(wx + k, 21, wz, mc('dark_oak_planks'))
        G.set(wx, 21 + k, wz, mc('dark_oak_planks'))
    for z in range(49, wz + 1):
        G.set(wx, 21, z, log('stripped_spruce_log', 'z'))
    # gardens: hay, moss beds, fences, a scarecrow
    for x in range(48, 56):
        for z in range(19, 26):
            if H.get((x, z)) != LAND:
                continue
            if x in (48, 55) or z in (19, 25):
                G.set(x, LAND + 1, z, mc('oak_fence'))
            else:
                G.set(x, LAND, z, mc('moss_block') if (x + z) % 3 else mc('hay_block[pillar_axis=y]'))
    G.set(51, LAND + 1, 22, mc('oak_fence'))
    G.set(51, LAND + 2, 22, mc('hay_block[pillar_axis=y]'))
    G.set(51, LAND + 3, 22, mc('hay_block[pillar_axis=y]'))
    well(G, 20, 40, LAND, rnd)
    # the west pier with boats
    dock(G, 0, 27, 6, 29, rnd, tip='W')
    boat(G, 2, 22, 'x', rnd, wood='oak', sail=True)
    boat(G, 1, 34, 'x', rnd, wood='spruce')
    # lanes
    town_walk(G, H, [(56, 29), (44, 29), (44, 27), (38, 27)], rnd)
    town_walk(G, H, [(31, 41), (31, 49), (15, 49)], rnd)
    town_walk(G, H, [(25, 29), (14, 29), (14, 24)], rnd)
    for (x, z) in ((47, 28), (38, 41), (24, 41), (20, 31), (33, 50), (56, 25)):
        if H.get((x, z)) == LAND and G.get(x, LAND + 1, z) is None:
            lamp_post(G, x, LAND + 1, z)
    flag(G, 31, LAND + 4, 12, ('cyan_wool', 'white_wool'))
    stand(G, M, 34, LAND + 1, 45, 'villagers', 'cartographer')
    M['guards'] += [(29, LAND + 1, 46, 'iron_golem')]
    bleach(G)
    return G, M


def build_brinewatch_north():
    """the Saltworks and the Watch Fort: salt pans, net lofts, a smokehouse and a walled fort with a tall lookout"""
    G = Grid((64, 64, 64))
    M = new_meta()
    M['npcs'] = []
    rnd = random.Random(4601)
    t = island_shape(32, 30, 27, 24, 3.0, 4602)
    H = district_ground(G, rnd, t, 4603, terrace=lambda x, z, tt: 2 if z < 20 and tt > 0.15 else 0)
    bridge(G, (32, 56), (32, 63), LAND + 2, w=3)                        # south to the harbor's terrace
    for z in range(50, 57):
        for x in (31, 32, 33):
            h = H.get((x, z))
            if h is not None and h < LAND + 2:
                foundation(G, x, z, LAND + 2, mc('stone_bricks'))
                G.set(x, LAND + 2, z, mc('stone_bricks'))
                H[(x, z)] = LAND + 2
    for x in (30, 34):
        for z in range(50, 57):
            if H.get((x, z), 0) <= LAND + 2:
                G.set(x, LAND + 3, z, mc('stone_bricks'))
    # ---- the fort on the north half: a curtain wall with corner towers and a gate to the south
    FX0, FZ0, FX1, FZ1 = 14, 4, 50, 22
    FY = LAND + 2
    for x in range(FX0, FX1 + 1):
        for z in range(FZ0, FZ1 + 1):
            wall = x in (FX0, FX1) or z in (FZ0, FZ1)
            foundation(G, x, z, FY, mc('stone_bricks'))
            G.set(x, FY, z, mc('stone_bricks') if wall else (mc('gravel') if (x * z) % 7 == 0 else mc('cobblestone')))
            H[(x, z)] = FY
            if wall:
                gate = z == FZ1 and 30 <= x <= 34
                for y in range(FY + 1, FY + 6):
                    G.set(x, y, z, AIR if gate and y <= FY + 3 else
                          (mc('mossy_stone_bricks') if rnd.random() < 0.25 else mc('stone_bricks')))
                if (x + z) % 2 == 0:
                    G.set(x, FY + 6, z, mc('stone_bricks'))
    for (cx, cz) in ((FX0, FZ0), (FX1, FZ0), (FX0, FZ1), (FX1, FZ1)):
        for dx in range(-2, 3):
            for dz in range(-2, 3):
                for y in range(FY, FY + 10):
                    edge = abs(dx) == 2 or abs(dz) == 2
                    G.set(cx + dx, y, cz + dz, mc('stone_bricks') if edge or y == FY else AIR)
                if (dx + dz) % 2 == 0 and (abs(dx) == 2 or abs(dz) == 2):
                    G.set(cx + dx, FY + 10, cz + dz, mc('stone_bricks'))
                G.set(cx + dx, FY + 9, cz + dz, mc('spruce_planks') if not (abs(dx) == 2 or abs(dz) == 2) else
                      mc('stone_bricks'))
        G.set(cx, FY + 10, cz, CAMPFIRE)
    for y in range(FY + 1, FY + 4):
        for x in (30, 34):
            G.set(x, y, FZ1, mc('chiseled_stone_bricks'))
    G.set(32, FY + 4, FZ1, mc('chiseled_stone_bricks'))
    flag(G, 32, FY + 6, FZ1, ('blue_wool', 'white_wool'), h=6)
    # the lookout tower in the yard (a tall lighthouse-type tower with a lamp room)
    beacon, lamp = lighthouse(G, M, 22, 12, FY, FY + 26, rnd, door='S', loot='sea_rare',
                              bands=(mc('stone_bricks'), mc('light_gray_concrete')))
    M['beacon'] = beacon
    # barracks and the lookout's room
    bar = big_house(G, M, 34, 7, FY, 11, 6, 'S', rnd, wood='spruce', roof='stone_brick', ridge='u', h=4,
                    role='home', found=mc('stone_bricks'))
    fr = bar['frame']
    u, v = sorted(bar['free'], key=lambda c: (abs(c[0] - 5), -c[1]))[0]
    x, z = fr.xz(u, v)
    stand(G, M, x, FY + 1, z, 'npcs', 'lookout')
    barrels(G, [(46, 8), (47, 8), (46, 9)], FY + 1, rnd)
    place_chest(G, M, 47, FY + 1, 9, 'sea_common', 'west')
    M['guards'] += [(28, FY + 1, 18, 'iron_golem')]
    # ---- the saltworks on the south-east: white pans in a cobble grid
    for i in range(3):
        for j in range(2):
            x0, z0 = 38 + i * 6, 28 + j * 7
            for x in range(x0, x0 + 6):
                for z in range(z0, z0 + 7):
                    if H.get((x, z), 0) < LAND:
                        continue
                    rim = x in (x0, x0 + 5) or z in (z0, z0 + 6)
                    G.set(x, LAND, z, mc('cobblestone') if rim else (mc('calcite') if (x + z) % 3 else
                                                                     mc('white_concrete')))
    stand(G, M, 50, LAND + 1, 42, 'villagers', 'mason')
    # ---- net lofts and the smokehouse on the west
    for (x0, z0, f, job) in ((5, 26, 'E', 'fisherman'), (6, 35, 'E', 'fisherman'), (18, 40, 'N', 'leatherworker')):
        big_house(G, M, x0, z0, LAND, 6, 6, f, rnd, villager=job, roof='spruce')
    smoke = big_house(G, M, 24, 28, LAND, 7, 6, 'E', rnd, wood='dark_oak', roof='dark_oak', ridge='u', h=4,
                      role='fisher', chimney=True, loot='sea_common')
    fish_rack(G, 16, 33, LAND, 'z', 5)
    fish_rack(G, 34, 26, LAND, 'x', 4)
    campfire_ring(G, 26, 40, LAND)
    town_walk(G, H, [(32, 49), (32, 24)], rnd)
    town_walk(G, H, [(32, 36), (14, 36), (14, 30)], rnd)
    town_walk(G, H, [(32, 36), (40, 36)], rnd)
    for (x, z) in ((30, 44), (34, 30), (20, 36), (12, 32)):
        lamp_post(G, x, H.get((x, z), LAND) + 1, z)
    dock(G, 56, 30, 62, 32, rnd, tip='E')
    boat(G, 57, 25, 'x', rnd, wood='spruce')
    return G, M


def brinewatch_core_bridges(G):
    """bridge stubs added to tide_arrival so the districts' bridges meet the harbor island"""
    rnd = random.Random(4701)
    bridge(G, (57, 25), (63, 25), LAND, lamps=False)               # east (meets brinewatch_east at x 0)
    bridge(G, (6, 29), (0, 29), LAND, lamps=False)                  # west (meets brinewatch_west at x 63)
    bridge(G, (32, 4), (32, 0), 25, lamps=False)                    # north, off the terrace
    for z in range(1, 6):
        for x in (31, 32, 33):
            if top_y(G, x, z, below=26) < 25:
                foundation(G, x, z, 25, mc('stone_bricks'))
    return rnd


# ===================================================================== THE CORALSPIRE
SPIRE_ORIGIN = (-384, 40, -160)       # world corner of the combined 128 x 116 x 128 grid
SPIRE_TILES = {'coralspire_nw': (0, 0), 'coralspire_ne': (64, 0), 'coralspire_sw': (0, 64), 'coralspire_se': (64, 64)}
SPIRE_H = 116


def _ring_band(G, cx, cz, r, y, b):
    for dx in range(-r, r + 1):
        for dz in range(-r, r + 1):
            if max(abs(dx), abs(dz)) == r:
                G.set(cx + dx, y, cz + dz, b)


def pod(G, cx, cz, y0, r, h, rnd, flare=False, glass=LBG, doors=()):
    """one storey of a spire tower: a square room (half size r) of prismarine bricks with dark prismarine corner
    posts, a window band, a floor, and (flare) a wider eave of stairs at its top row.
    doors: (dx, dz) unit vectors that get a 3-wide doorway."""
    for dx in range(-r, r + 1):
        for dz in range(-r, r + 1):
            edge = max(abs(dx), abs(dz)) == r
            corner = abs(dx) == r and abs(dz) == r
            G.set(cx + dx, y0, cz + dz, DPR if edge else (PRS if (dx + dz) % 2 else PRB))
            along = dz if abs(dx) == r else dx
            for y in range(y0 + 1, y0 + h):
                k = y - y0
                if corner or (edge and k == h - 1):
                    b = DPR
                elif edge:
                    b = glass if k in (2, 3) and abs(along) < r - 1 and along % 2 == 0 else PRB
                else:
                    b = AIR
                G.set(cx + dx, y, cz + dz, b)
    for (vx, vz) in doors:
        for s_ in (-1, 0, 1):
            px, pz = cx + vx * r + (s_ if vx == 0 else 0), cz + vz * r + (s_ if vz == 0 else 0)
            G.set(px, y0 + 1, pz, AIR)
            G.set(px, y0 + 2, pz, AIR)
            G.set(px, y0 + 3, pz, AIR if s_ == 0 else PRB)
    if r >= 4:
        G.set(cx + 2, y0 + h - 1, cz + 2, lantern(True))
        G.set(cx - 2, y0 + h - 1, cz - 2, lantern(True))
    if flare:
        R = r + 1
        for dx in range(-R, R + 1):
            for dz in range(-R, R + 1):
                if max(abs(dx), abs(dz)) == R:
                    G.set(cx + dx, y0 + h - 1, cz + dz, stair('dark_prismarine', S._inward(dx, dz)))
        for (dx, dz) in ((R, R), (R, -R), (-R, R), (-R, -R)):
            G.set(cx + dx, y0 + h - 2, cz + dz, SEA_LANTERN)


def spire_tower(G, M, cx, cz, base, storeys, rnd, r=5, h=7, door=(0, 1), bridges=None, crown=True, loot=None,
                guards=0):
    """a tower of stacked pods with a spiral stair up its core, flared eaves every other storey and a coral crown.
    bridges: {storey index: [(dx, dz), ...]} doorways. Returns the floor heights."""
    floors = []
    for i in range(storeys):
        y0 = base + i * h
        rr = r + (1 if i % 3 == 1 else 0) - (1 if i == storeys - 1 and r > 4 else 0)
        doors = list((bridges or {}).get(i, []))
        if i == 0:
            doors.append(door)
        pod(G, cx, cz, y0, rr, h, rnd, flare=(i % 2 == 1), doors=doors)
        floors.append(y0)
        if i > 0 and i % 2 == 0:
            for dx, dz in ((rr, 0), (-rr, 0), (0, rr), (0, -rr)):
                G.set(cx + dx, y0 + 4, cz + dz, SEA_LANTERN)
    top = base + storeys * h
    # roof: a stepped dark prismarine cap with an open crown platform
    R = r + 1
    for dx in range(-R, R + 1):
        for dz in range(-R, R + 1):
            G.set(cx + dx, top, cz + dz, DPR if max(abs(dx), abs(dz)) == R else PRB)
            if max(abs(dx), abs(dz)) == R:
                G.set(cx + dx, top + 1, cz + dz, mc('prismarine_brick_slab[minecraft:vertical_half=bottom]')
                      if (dx + dz) % 2 else DPR)
            else:
                for y in (top + 1, top + 2, top + 3):
                    G.set(cx + dx, y, cz + dz, AIR)
    # stair core from the ground floor to the roof
    spiral(G, cx, cz, base, top, door, 'prismarine_bricks')
    for y in range(base + 1, top):
        G.set(cx, y, cz, PRB if y % 7 else SEA_LANTERN)
    if crown:
        # a coral crown on the roof: coloured "living coral" fronds around a pearl of sea lanterns
        for k in range(10):
            a = k * math.tau / 10
            px, pz = int(round(cx + math.cos(a) * (R - 0.5))), int(round(cz + math.sin(a) * (R - 0.5)))
            col = COLOUR_CORAL[k % len(COLOUR_CORAL)]
            for y in range(top + 2, top + 2 + rnd.randint(2, 5)):
                G.set(px, y, pz, col)
            G.set(px, top + 1, pz, col)
    if loot:
        for j, (dx, dz) in enumerate(loot):
            place_chest(G, M, cx + dx, top + 1, cz + dz, 'sea_spire', 'south')
    for g in range(guards):
        a = g * math.tau / max(1, guards) + 0.4
        gx, gz = int(round(cx + math.cos(a) * (r - 1))), int(round(cz + math.sin(a) * (r - 1)))
        if max(abs(gx - cx), abs(gz - cz)) >= 2:
            M['guards'].append((gx, top + 1, gz, 'tide_sentinel'))
    return floors, top


def side_pod(G, M, cx, cz, r_tower, y0, d, rnd, loot='sea_spire'):
    """an End-city style side room cantilevered off a tower at floor height y0 in direction d: a short walkway,
    a 7x7 prismarine room with sea-glass windows and a strongbox, and an inverted pyramid of a keel below"""
    dx, dz = d
    px, pz = cx + dx * (r_tower + 6), cz + dz * (r_tower + 6)
    for i in range(1, 4):                                  # the walkway
        for j in (-1, 0, 1):
            x, z = (cx + dx * (r_tower + i) + (j if dx == 0 else 0), cz + dz * (r_tower + i) + (j if dz == 0 else 0))
            G.set(x, y0, z, DPR if j == 0 else PRB)
            for k in (1, 2, 3):
                G.set(x, y0 + k, z, AIR)
    for ex in range(-3, 4):
        for ez in range(-3, 4):
            edge = max(abs(ex), abs(ez)) == 3
            G.set(px + ex, y0, pz + ez, DPR if edge else PRB)
            for y in range(y0 + 1, y0 + 5):
                b = AIR
                if edge:
                    along = ez if abs(ex) == 3 else ex
                    b = DPR if abs(ex) == 3 and abs(ez) == 3 else (CYG if y in (y0 + 2, y0 + 3) and abs(along) == 1
                                                                    else PRB)
                G.set(px + ex, y, pz + ez, b)
            G.set(px + ex, y0 + 5, pz + ez, DPR if edge else PRS)
            if edge:
                G.set(px + ex, y0 + 6, pz + ez, slab('prismarine_brick') if (ex + ez) % 2 else SEA_LANTERN)
    for k in range(1, 4):                                  # keel: an inverted stepped pyramid
        rr = 3 - k
        for ex in range(-rr, rr + 1):
            for ez in range(-rr, rr + 1):
                G.set(px + ex, y0 - k, pz + ez, DPR if max(abs(ex), abs(ez)) < rr or rr == 0 else
                      stair('dark_prismarine', S._inward(ex, ez) ^ 1, True))
    G.set(px, y0 - 4, pz, SEA_LANTERN)
    for s_ in (-1, 0, 1):                                  # doorway into the room
        x, z = px - dx * 3 + (s_ if dx == 0 else 0), pz - dz * 3 + (s_ if dz == 0 else 0)
        G.set(x, y0 + 1, z, AIR)
        G.set(x, y0 + 2, z, AIR)
        if s_ == 0:
            G.set(x, y0 + 3, z, AIR)
    G.set(px, y0 + 4, pz, lantern(True))
    place_chest(G, M, px + dx * 2, y0 + 1, pz + dz * 2, loot, CARD[(-dx, -dz)])
    G.set(px + dx * 2 + (1 if dx == 0 else 0), y0 + 1, pz + dz * 2 + (1 if dz == 0 else 0), BARREL)


def sky_bridge(G, a, b, y, rnd):
    """a 3-wide prismarine bridge between two towers at floor height y: slab rails with sea lanterns, an
    upside-down stair keel underneath"""
    (ax, az), (bx, bz) = a, b
    along_x = az == bz
    n = abs(bx - ax) if along_x else abs(bz - az)
    s_ = 1 if (bx - ax if along_x else bz - az) > 0 else -1
    for i in range(n + 1):
        for j in (-2, -1, 0, 1, 2):
            x, z = (ax + s_ * i, az + j) if along_x else (ax + j, az + s_ * i)
            out = (0, j) if along_x else (j, 0)
            if abs(j) <= 1:
                G.set(x, y, z, DPR if j == 0 else PRB)
                G.set(x, y - 1, z, PRS if j == 0 else
                      stair('prismarine_bricks', VEC2CODE[(-S.sgn(out[0]), -S.sgn(out[1]))], True))
                for k in (1, 2, 3):
                    G.set(x, y + k, z, AIR)
            else:
                G.set(x, y, z, DPR)
                G.set(x, y + 1, z, SEA_LANTERN if i % 4 == 2 else slab('prismarine_brick'))


def build_coralspire():
    """the Coralspire: a reef platform with coral gardens in its shallows, the Great Spire (15 storeys) and three
    satellite towers tied to it by sky bridges, loot rooms on the roofs, sentinels on guard"""
    W = 128
    G = Grid((W, SPIRE_H, W))
    M = new_meta()
    rnd = random.Random(5101)
    C = 64
    t = island_shape(C, C + 4, 50, 46, 2.4, 5102, amp=0.14)
    H = {}
    for x in range(W):
        for z in range(W):
            tt = t(x, z)
            if tt <= -0.32:
                continue
            if tt <= 0:
                h = edge_cap(G, x, z, apron_h(tt, 0.32) or 0)
                if h <= SEABED:
                    continue
                raise_column(G, x, z, h, rnd.choice([REEF, mc('sand'), mc('gravel'), REEF]), rnd,
                             core=REEF if rnd.random() < 0.5 else mc('andesite'))
            elif tt < 0.07:
                h = SURF
                raise_column(G, x, z, h, rnd.choice([mc('sand'), REEF]), rnd)
            else:
                h = LAND
                n = fbm(5103, x, z, 7)
                top = REEFB if n > 0.25 else (PRS if n < -0.3 else REEF)
                raise_column(G, x, z, h, top, rnd, sub=REEF, core=REEF)
            H[(x, z)] = h
    # coral gardens on the flanks (they touch the sea, so they live) and on the seabed around
    for _ in range(260):
        a, r = rnd.uniform(0, math.tau), rnd.uniform(44, 62)
        x, z = int(C + math.cos(a) * r), int(C + 4 + math.sin(a) * r)
        if not (2 <= x < W - 2 and 2 <= z < W - 2):
            continue
        y = top_y(G, x, z, below=WATER - 3)
        if y < SEABED or y > WATER - 4:
            continue
        k = rnd.random()
        if k < 0.5:
            coral_head(G, x, y + 1, z, rnd, r=rnd.uniform(0.8, 1.6), h=rnd.randint(1, 3))
        elif k < 0.85:
            coral_branch(G, x, y + 1, z, rnd, h=min(WATER - 2 - y, rnd.randint(2, 5)))
        else:
            coral_fan(G, x, y + 1, z, rnd, w=rnd.randint(1, 2), h=min(WATER - 2 - y, 3), axis=rnd.choice('xz'))
    # plaza ring round the Great Spire
    for x in range(C - 14, C + 15):
        for z in range(C - 14, C + 15):
            d = max(abs(x - C), abs(z - C))
            if d <= 14 and (x, z) in H and H[(x, z)] >= LAND:
                G.set(x, LAND, z, DPR if d in (14, 9) else (PRB if (x + z) % 2 else PRS))
    # the Great Spire and three satellites
    tops = {}
    main_floors, main_top = spire_tower(G, M, C, C, LAND, 12, rnd, r=6, h=7, door=(0, 1),
                                        bridges={2: [(1, 0), (-1, 0), (0, -1)], 4: [(0, 1)], 5: [(1, 0)],
                                                 8: [(-1, 0)], 10: [(1, 0)]},
                                        loot=[(-3, -3), (3, -3)], guards=2)
    tops['main'] = main_top
    sats = [((C + 34, C), 7, {2: [(-1, 0)], 5: [(-1, 0)]}, (0, 1)),
            ((C - 34, C), 8, {2: [(1, 0)], 8: [(1, 0)]}, (0, 1)),
            ((C, C - 34), 6, {2: [(0, 1)]}, (0, 1))]
    for (sx, sz), n, br, door in sats:
        spire_tower(G, M, sx, sz, LAND, n, rnd, r=4, h=7, door=door, bridges=br, loot=[(-2, -2)], guards=1)
    # sky bridges between the towers' bridge storeys
    y2, y5, y8 = LAND + 2 * 7, LAND + 5 * 7, LAND + 8 * 7
    sky_bridge(G, (C + 7, C), (C + 34 - 5, C), y2, rnd)
    sky_bridge(G, (C - 7, C), (C - 34 + 5, C), y2, rnd)
    sky_bridge(G, (C, C - 7), (C, C - 34 + 5), y2, rnd)
    sky_bridge(G, (C + 7, C), (C + 34 - 5, C), y5, rnd)
    sky_bridge(G, (C - 7, C), (C - 34 + 5, C), y8, rnd)
    side_pod(G, M, C, C, 6, LAND + 4 * 7, (0, 1), rnd)
    side_pod(G, M, C, C, 6, LAND + 10 * 7, (1, 0), rnd)
    # a pier from the south shore toward the moored flagship
    for z in range(C + 40, W):
        for x in (C - 1, C, C + 1):
            G.set(x, LAND, z, mc('spruce_planks'))
            if x != C and z % 4 == 0:
                foundation(G, x, z, LAND - 1, log('stripped_spruce_log'))
                G.set(x, LAND + 1, z, mc('spruce_fence'))
                G.set(x, LAND + 2, z, lantern(False))
    # loose decor: coral-crowned obelisks round the plaza, a base room chest
    for k in range(8):
        a = k * math.tau / 8 + math.pi / 8
        ox, oz = int(round(C + math.cos(a) * 19)), int(round(C + math.sin(a) * 19))
        if H.get((ox, oz), 0) < LAND:
            continue
        for y in range(LAND + 1, LAND + 6):
            G.set(ox, y, oz, DPR if y < LAND + 5 else SEA_LANTERN)
        G.set(ox, LAND + 6, oz, COLOUR_CORAL[k % len(COLOUR_CORAL)])
    place_chest(G, M, C + 3, LAND + 1, C + 4, 'sea_rare', 'north')
    M['guards'] += [(C + 10, LAND + 1, C + 18, 'reef_clacker'), (C - 12, LAND + 1, C + 20, 'reef_clacker'),
                    (C + 1, y2 + 1, C + 18, 'tide_sentinel')]
    M['vents'] = [(C + 48, SEABED + 1, C - 20), (C - 46, SEABED + 1, C + 26), (C + 20, SEABED + 1, C + 52)]
    M['spot'] = (C, LAND + 1, C + 12)
    G.set(C, LAND + 1, C + 12, AIR)
    G.set(C, LAND + 2, C + 12, AIR)
    bleach(G)
    return G, M


def split_tiles(G, M, tiles, size=64):
    """cut a combined grid into tiles; META entries go to the tile holding them (local to that tile)"""
    out, metas = {}, {}
    for name, (ox, oz) in tiles.items():
        T = Grid((size, G.size[1], size))
        for (x, y, z), b in G.b.items():
            if ox <= x < ox + size and oz <= z < oz + size:
                T.b[(x - ox, y, z - oz)] = b
        out[name] = T
        m = {}
        for k in ('chests', 'villagers', 'npcs', 'guards', 'vents'):
            lst = [(p[0] - ox, p[1], p[2] - oz) + tuple(p[3:]) for p in M.get(k, [])
                   if ox <= p[0] < ox + size and oz <= p[2] < oz + size]
            if lst:
                m[k] = lst
        for k in ('spot', 'altar', 'beacon'):
            p = M.get(k)
            if p and ox <= p[0] < ox + size and oz <= p[2] < oz + size:
                m[k] = (p[0] - ox, p[1], p[2] - oz)
        metas[name] = m
    return out, metas


# ===================================================================== THE DROWNED ARMADA
def _hull(L, B, keel, deck):
    """inside(x, y, z) of a galleon hull along +x: a bluff stern at x 0, a fine raked bow at x L-1, beam B"""
    zc = B / 2.0

    def inside(x, y, z):
        if not (0 <= x < L and y <= deck):
            return False
        f = x / (L - 1)
        kx = keel + max(0.0, (f - 0.72) / 0.28) * 7 + max(0.0, (0.08 - f) / 0.08) * 2
        if y < kx:
            return False
        if f < 0.25:
            plan = 0.8 + 0.8 * f
        elif f < 0.6:
            plan = 1.0
        else:
            plan = math.sqrt(max(0.0, 1 - ((f - 0.6) / 0.42) ** 2))
        k = (deck - y) / max(1.0, deck - kx)
        sect = 1 - 0.8 * max(0.0, k) ** 2.4
        return abs(z + 0.5 - zc) <= zc * plan * sect
    return inside


def galleon(G, M, ox, oz, L, B, rnd, keel=12, deck=25, masts=((0.28, 30), (0.52, 34), (0.76, 26)),
            sail_cols=('white_wool', 'cyan_wool'), loot=True, crew=True):
    """a floating galleon along +x from (ox, oz): a sealed plank hull, a gun deck, the hold with the treasure,
    a stern castle with the captain's cabin, a forecastle, three masts with square sails and a figurehead.
    Returns the hull cells (local)."""
    inside = _hull(L, B, keel, deck)
    dark, light, trim = mc('dark_oak_planks'), mc('spruce_planks'), log('stripped_spruce_log', 'x')
    cells = {(x, y, z) for x in range(L) for y in range(keel, deck + 1) for z in range(B) if inside(x, y, z)}
    deck_xz = {(x, z) for (x, y, z) in cells if y == deck}
    N6 = ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))

    def shell(x, y, z):
        return any((x + dx, y + dy, z + dz) not in cells for dx, dy, dz in N6 if dy <= 0) or \
            any((x + dx, y, z + dz) not in cells for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)))

    def hedge(x, z):
        return any((x + dx, z + dz) not in deck_xz for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)))
    gun, hold = 21, 16
    for (x, y, z) in cells:
        if y == deck:
            b = dark if hedge(x, z) else light
        elif shell(x, y, z):
            b = trim if y in (WATER, WATER + 1) else dark
        elif y in (gun, hold):
            b = light if y == gun else dark
        else:
            b = AIR
        G.set(ox + x, y, oz + z, b)
    for (x, z) in deck_xz:                                   # bulwark rail
        if hedge(x, z):
            G.set(ox + x, deck + 1, oz + z, mc('dark_oak_fence') if (x + z) % 3 else dark)
    zc = B // 2
    # gun ports above the water line and cannons on the gun deck
    for x in range(8, L - 8, 4):
        for zz, side in ((0, 1), (B - 1, -1)):
            z = zz
            while z != zc and (x, gun + 2, z) not in cells:
                z += side
            if (x, gun + 2, z) in cells and shell(x, gun + 2, z):
                G.set(ox + x, gun + 2, oz + z, mc('glass_pane'))
                if (x, gun + 1, z + side) in cells and not shell(x, gun + 1, z + side):
                    G.set(ox + x, gun + 1, oz + z + side, mc('polished_blackstone'))
    # hatches + ladders of stairs: deck -> gun deck -> hold (amidships)
    hx = L // 2 - 4
    for k in range(4):
        G.set(ox + hx + k, deck - k, oz + zc, stair('spruce', 1))
        for y in range(deck - k + 1, deck + 2):
            G.set(ox + hx + k, y, oz + zc, AIR)
    for k in range(5):
        G.set(ox + hx + 4 + k, gun - k, oz + zc, stair('spruce', 1))
        for y in range(gun - k + 1, gun + 3):
            G.set(ox + hx + 4 + k, y, oz + zc, AIR)
    # the treasure hold at the stern end of the hold deck
    if loot:
        hx0 = min(x for (x, y, z) in cells if y == hold + 1 and not shell(x, y, z)) + 1
        for z in (zc - 2, zc + 2):
            if (hx0, hold + 1, z) in cells and not shell(hx0, hold + 1, z):
                place_chest(G, M, ox + hx0, hold + 1, oz + z, 'sea_galleon', 'east')
        for (x, z) in ((hx0 + 1, zc - 1), (hx0 + 1, zc + 1), (hx0 + 2, zc - 2), (hx0 + 2, zc + 2), (hx0, zc)):
            if (x, hold + 1, z) in cells and not shell(x, hold + 1, z):
                G.set(ox + x, hold + 1, oz + z, mc('gold_block') if (x + z) % 2 else BARREL)
        for x in range(hx0 + 6, L - 12, 6):
            G.set(ox + x, hold + 3, oz + zc, lantern(True))
            if (x, hold + 1, zc - 2) in cells and not shell(x, hold + 1, zc - 2):
                G.set(ox + x, hold + 1, oz + zc - 2, BARREL)
        for x in range(hx0 + 4, L - 12, 6):
            G.set(ox + x, gun + 3, oz + zc + 2, lantern(True))
    # stern castle: the captain's cabin over the stern (x 0..11), the quarterdeck on its roof
    for (x, z) in deck_xz:
        if x > 11:
            continue
        edge = hedge(x, z) or x == 11
        for y in range(deck + 1, deck + 5):
            G.set(ox + x, y, oz + z, dark if edge else AIR)
        G.set(ox + x, deck + 5, oz + z, light)
        if edge:
            G.set(ox + x, deck + 6, oz + z, mc('dark_oak_fence'))
        if edge and x == min(xx for (xx, zz) in deck_xz if zz == z) and z % 2:
            G.set(ox + x, deck + 2, oz + z, mc('glass_pane'))
            G.set(ox + x, deck + 3, oz + z, mc('glass_pane'))
    for y in (deck + 1, deck + 2):
        G.set(ox + 11, y, oz + zc, AIR)
    G.set(ox + 6, deck + 4, oz + zc, lantern(True))
    if loot:
        place_chest(G, M, ox + 4, deck + 1, oz + zc, 'sea_rare', 'east')
    G.set(ox + 5, deck + 1, oz + zc + 2, mc('cartography_table'))
    for k in range(5):                                       # stairs up to the quarterdeck
        G.set(ox + 16 - k, deck + 1 + k, oz + zc - 3, stair('spruce', 1))
        for y in range(deck + 2 + k, deck + 5 + k):
            G.set(ox + 16 - k, y, oz + zc - 3, AIR)
    G.set(ox + 11, deck + 6, oz + zc - 3, AIR)
    # forecastle at the bow, with a step up
    fx0 = L - 11
    for (x, z) in deck_xz:
        if x >= fx0:
            G.set(ox + x, deck + 2, oz + z, light)
            G.set(ox + x, deck + 1, oz + z, dark if hedge(x, z) else AIR)
            if hedge(x, z):
                G.set(ox + x, deck + 3, oz + z, mc('dark_oak_fence'))
    G.set(ox + fx0 - 1, deck + 1, oz + zc, stair('spruce', 0))
    G.set(ox + fx0, deck + 2, oz + zc, light)
    # figurehead + bowsprit
    bx = max(x for (x, z) in deck_xz)
    for k in range(1, 8):
        G.set(ox + bx + k, deck + 2 + k // 3, oz + zc, log('spruce_log', 'x'))
    G.set(ox + bx + 1, deck, oz + zc, PRS)
    G.set(ox + bx + 1, deck + 1, oz + zc, SEA_LANTERN)
    # masts, yards and sails
    for (f, h) in masts:
        mx = int(L * f)
        for y in range(hold + 1, deck + h):
            G.set(ox + mx, y, oz + zc, log('spruce_log'))
        for yi, y in enumerate(range(deck + 8, deck + h - 2, 7)):
            span = max(3, B // 2 - yi)
            for z in range(zc - span, zc + span + 1):
                G.set(ox + mx, y, oz + z, log('spruce_log', 'z'))
            for yy in range(y - 6, y):
                if yy <= deck + 3:
                    continue
                for z in range(zc - span + 1, zc + span):
                    if z != zc:
                        G.set(ox + mx + 1, yy, oz + z, mc(sail_cols[1] if yy == y - 3 else sail_cols[0]))
        G.set(ox + mx, deck + h, oz + zc, mc(sail_cols[1]))
        G.set(ox + mx + 1, deck + h, oz + zc, mc(sail_cols[1]))
        G.set(ox + mx + 2, deck + h, oz + zc, mc(sail_cols[1]))
    if crew:
        M['guards'] += [(ox + L // 2 + 6, deck + 1, oz + zc - 3, 'tide_sentinel'),
                        (ox + hx0 + 6 if loot else ox + 14, hold + 1, oz + zc, 'reef_clacker')]
    return cells


def build_galleon_flagship():
    """the Drowned Armada's flagship, moored afloat off the Coralspire's south pier: a gangway from the tile's
    north edge (where the pier ends) up to the deck, the treasure hold below"""
    G = Grid((64, 64, 30))
    M = new_meta()
    rnd = random.Random(5201)
    galleon(G, M, 3, 6, 54, 17, rnd)
    for z in range(0, 6):                                     # gangway: pier level -> deck level
        y = LAND if z < 2 else (LAND + 1 if z < 4 else LAND + 2)
        for x in (31, 32, 33):
            if z in (2, 4):
                G.set(x, y, z, stair('spruce', 2))
            else:
                G.set(x, y, z, mc('spruce_planks'))
            for k in (1, 2, 3):
                G.set(x, y + k, z, AIR)
        if z in (0, 3):
            foundation(G, 31, z, y - 1, log('stripped_spruce_log'))
            foundation(G, 33, z, y - 1, log('stripped_spruce_log'))
    for z in range(6, 9):
        for x in (31, 32, 33):
            for y in (26, 27):
                if G.get(x, y, z) in (mc('dark_oak_fence'), mc('dark_oak_planks')):
                    G.set(x, y, z, AIR)
    M['spot'] = (36, 26, 11)
    return G, M


def build_galleon_escort():
    """a smaller galleon of the Armada, holed and settling bow-first: flooded below the water line, a dry stern
    cabin with its strongbox"""
    import gen_scar
    src = Grid((48, 44, 26))
    M0 = new_meta()
    rnd = random.Random(5301)
    galleon(src, M0, 3, 5, 40, 15, rnd, keel=13, deck=25, masts=((0.3, 12), (0.6, 16)),
            sail_cols=('white_wool', 'light_gray_wool'), loot=False, crew=False)
    vox = rotate_dict(src.b, (24, 22, 12), 11, gen_scar)
    G = Grid((48, 44, 26))
    M = new_meta()
    for (x, y, z), b in vox.items():
        if not (0 <= x < 48 and 0 <= y < 44 and 0 <= z < 26) or y <= SEABED:
            continue
        if y <= WATER and (b == AIR or not S.is_full(b)):
            continue                          # flooded inside; rails and fittings under water are gone
        G.set(x, y, z, b)
    for x in range(14, 26):                   # a snapped mast lying across the deck
        y = top_y(G, x, 12, below=42) + 1
        if 0 < y < 43:
            G.set(x, y, 12, log('spruce_log', 'x'))
    best = None                               # the strongbox in the dry stern cabin
    for (x, y, z), b in G.b.items():
        if b == AIR and y > WATER + 1 and x < 14 and S.solid_top(G.get(x, y - 1, z)) and \
                G.get(x, y + 1, z) == AIR and abs(z - 12) <= 2:
            if best is None or (x, -y) < (best[0], -best[1]):
                best = (x, y, z)
    if best:
        place_chest(G, M, *best, 'sea_galleon', 'east')
    M['guards'] += [(30, 28, 12, 'tide_sentinel')]
    _seal(G)
    _scrub_guards(G, M)
    return G, M


def rotate_dict(blocks, pivot, deg, gen_scar):
    """bow-down tilt of a dict of voxels about the z axis through pivot (the bow points +x)"""
    return gen_scar.rotate_voxels(blocks, pivot, deg, plane='x')


def _seal(G):
    """drop any air voxel below the water line that would touch the sea (the sea then fills it)"""
    changed = True
    while changed:
        changed = False
        for (x, y, z), b in list(G.b.items()):
            if b == AIR and SEABED < y <= WATER:
                for (dx, dy, dz) in ((1, 0, 0), (-1, 0, 0), (0, 0, 1), (0, 0, -1), (0, 1, 0)):
                    if S._cell(G, x + dx, y + dy, z + dz) == 'water':
                        del G.b[(x, y, z)]
                        changed = True
                        break
        for (x, y, z), b in list(G.b.items()):
            if y <= WATER and b != AIR and not S.is_full(b) and S.short(b) != 'chest' and S.touches_water(G, x, y, z):
                del G.b[(x, y, z)]
                changed = True


# ===================================================================== SCATTER: bigger land
def build_isle_large():
    """a big palm island: a rocky spine, a ruined beacon tower, a beach camp, palms and tide pools"""
    G = Grid((64, 44, 64))
    M = new_meta()
    rnd = random.Random(5401)
    H = island_terrain(G, rnd, 32, 32, 27, 24, 5402, land=LAND, beach=0.14, amp=0.25,
                       rock=lambda x, z, t: int(max(0, (t - 0.45) * 16 + fbm(5403, x, z, 6) * 3)) if t > 0.45 else 0,
                       inland=sandy_ground(5404))
    # palms
    for _ in range(26):
        x, z = rnd.randint(6, 57), rnd.randint(6, 57)
        h = H.get((x, z))
        if h is None or h < LAND or G.get(x, h, z) not in (mc('sand'), mc('gravel'), mc('smooth_sandstone')):
            continue
        if any(is_solid(G.get(x + dx, h + 1, z + dz)) for dx in (-2, 0, 2) for dz in (-2, 0, 2)):
            continue
        palm(G, x, h + 1, z, rnd)
    # the ruined beacon on the highest rock
    hx, hz = max(H, key=lambda k: H[k])
    top = H[(hx, hz)]
    for y in range(top + 1, top + 9):
        for dx in range(-2, 3):
            for dz in range(-2, 3):
                if max(abs(dx), abs(dz)) == 2 and rnd.random() < (0.95 - (y - top) * 0.07):
                    G.set(hx + dx, y, hz + dz, mc('mossy_stone_bricks') if rnd.random() < 0.4 else mc('stone_bricks'))
                elif max(abs(dx), abs(dz)) < 2:
                    G.set(hx + dx, y, hz + dz, AIR)
    G.set(hx, top + 1, hz, CAMPFIRE)
    # beach camp: a wool lean-to over a chest, a campfire in front
    spot = find_flat(H, 5, 5, LAND, (16, 42))
    if spot:
        cx, cz = spot[0] + 2, spot[1] + 1
        for i in range(-2, 3):
            G.set(cx + i, LAND + 1, cz - 1, mc('spruce_fence'))
            G.set(cx + i, LAND + 2, cz - 1, mc('white_wool'))
            G.set(cx + i, LAND + 3, cz, mc('white_wool'))
            G.set(cx + i, LAND + 2, cz + 1, mc('white_wool'))
            G.set(cx + i, LAND + 1, cz + 1, mc('spruce_fence') if i in (-2, 2) else AIR)
            G.set(cx + i, LAND + 1, cz, AIR)
            G.set(cx + i, LAND + 2, cz, AIR)
        place_chest(G, M, cx - 1, LAND + 1, cz, 'sea_common', 'south')
        G.set(cx + 1, LAND + 1, cz + 3, CAMPFIRE)
    # tide pools: dug down to the sea so they hold sea water, coral at the bottom
    for (px, pz) in ((44, 44), (48, 18)):
        for x in range(px - 2, px + 3):
            for z in range(pz - 2, pz + 3):
                if H.get((x, z), 0) < SURF or abs(x - px) + abs(z - pz) > 3:
                    continue
                for y in range(WATER - 1, H[(x, z)] + 1):
                    unset(G, x, y, z)
                G.set(x, WATER - 2, z, rnd.choice(CORALS))
    boat(G, 52, 54, 'x', rnd, wood='oak')
    seabed_coral(G, rnd, 32, 32, 30, 34, 30)
    M['guards'] += [(30, H.get((30, 30), LAND) + 1, 30, 'reef_clacker')] if H.get((30, 30), 0) >= LAND else []
    bleach(G)
    _scrub_guards(G, M)
    return G, M


def find_flat(H, w, d, level, pref):
    """corner (x, z) of a w x d patch whose ground is all at `level`, nearest to pref"""
    best = None
    for (x, z), h in H.items():
        if h != level:
            continue
        if all(H.get((x + i, z + j)) == level for i in range(w) for j in range(d)):
            dd = abs(x - pref[0]) + abs(z - pref[1])
            if best is None or dd < best[0]:
                best = (dd, x, z)
    return best and best[1:]


def _scrub_guards(G, M):
    """guards whose cell ended up blocked are dropped"""
    ok = []
    for g in M.get('guards', []):
        x, y, z = g[:3]
        if not S.is_full(G.get(x, y, z)) and not S.is_full(G.get(x, y + 1, z)) and S.solid_top(G.get(x, y - 1, z)):
            ok.append(g)
    M['guards'] = ok


def build_sandbar():
    """long curving sand spits barely above the waves, a beached whale skeleton and driftwood"""
    G = Grid((64, 30, 40))
    M = new_meta()
    rnd = random.Random(5501)
    H = {}
    for x in range(64):
        cz = 20 + 9 * math.sin(x / 12.0) + 2 * fbm(5502, x, 0, 8)
        w = 4 + 3 * math.sin(x / 9.0 + 1.3) + 2 * fbm(5503, x, 5, 6)
        for z in range(40):
            d = abs(z - cz)
            if d < w:
                h = SURF if d < w - 1.5 else WATER
            elif d < w + 6:
                h = int(WATER - (d - w) * 2.6)
            else:
                continue
            h = edge_cap(G, x, z, h, slope=2.2)
            if h <= SEABED:
                continue
            raise_column(G, x, z, h, mc('sand') if h >= WATER else seabed_top(rnd, x, z, 5504), rnd)
            H[(x, z)] = h
    # the whale: bone ribs arcing over the sand
    wx = 34
    wz = int(20 + 9 * math.sin(wx / 12.0))
    for i in range(-6, 7):
        x = wx + i
        if H.get((x, wz), 0) < SURF:
            continue
        G.set(x, SURF + 1, wz, BONE)
        if i % 2 == 0 and abs(i) < 6:
            for k, (dz, dy) in enumerate(((1, 1), (2, 2), (2, 3), (1, 4))):
                G.set(x, SURF + 1 + dy, wz + dz, BONE)
                G.set(x, SURF + 1 + dy, wz - dz, BONE)
    for dz in (-1, 0, 1):
        G.set(wx + 7, SURF + 1, wz + dz, BONE)
        G.set(wx + 8, SURF + 2, wz + dz, BONE)
    # driftwood logs and a half-buried chest
    for _ in range(8):
        x = rnd.randint(4, 59)
        z = int(20 + 9 * math.sin(x / 12.0))
        if H.get((x, z), 0) >= SURF and H.get((x + 1, z), 0) >= SURF and not is_solid(G.get(x, SURF + 1, z)):
            G.set(x, SURF + 1, z, log('stripped_oak_log', 'x'))
            G.set(x + 1, SURF + 1, z, log('stripped_oak_log', 'x'))
    cx = 12
    cz = int(20 + 9 * math.sin(cx / 12.0))
    place_chest(G, M, cx, SURF + 1, cz, 'sea_rare', 'south')
    seabed_coral(G, rnd, 32, 20, 6, 30, 26)
    bleach(G)
    return G, M


def build_reef_atoll():
    """a ring reef breaking the surface round a lagoon, coral gardens inside, and a sunken diving bell with a dry
    air pocket and a chest; an air vent bubbles up beside it"""
    G = Grid((56, 30, 56))
    M = new_meta()
    rnd = random.Random(5601)
    C = 28
    for x in range(56):
        for z in range(56):
            d = math.hypot(x - C, z - C) + 2.5 * fbm(5602, x, z, 7)
            if 17 <= d <= 23:
                h = SURF if 18.5 <= d <= 21.5 and fbm(5603, x, z, 5) > -0.35 else WATER - 1
            elif d < 17:
                h = SEABED + 4 + int(3 * fbm(5604, x, z, 6))
            elif d < 27:
                h = int(WATER - 1 - (d - 23) * 4)
            else:
                continue
            h = edge_cap(G, x, z, h, slope=2.5)
            if h <= SEABED:
                continue
            top = REEF if h >= WATER - 1 and rnd.random() < 0.6 else (mc('sand') if h < WATER - 1 else REEFB)
            raise_column(G, x, z, h, top, rnd, sub=REEF, core=REEF)
    for _ in range(90):
        a, r = rnd.uniform(0, math.tau), rnd.uniform(2, 16)
        x, z = int(C + math.cos(a) * r), int(C + math.sin(a) * r)
        y = top_y(G, x, z, below=WATER - 4)
        k = rnd.random()
        if k < 0.5:
            coral_head(G, x, y + 1, z, rnd, r=rnd.uniform(0.8, 1.5), h=rnd.randint(1, 3))
        elif k < 0.85:
            coral_branch(G, x, y + 1, z, rnd, h=min(WATER - 3 - y, rnd.randint(2, 5)))
        else:
            coral_fan(G, x, y + 1, z, rnd, w=2, h=min(WATER - 3 - y, 3), axis=rnd.choice('xz'))
    # the diving bell: a copper dome on the lagoon floor, sealed, with an air pocket and a chest
    bx, bz = C + 6, C - 4
    by = top_y(G, bx, bz, below=WATER - 4) + 1
    for dx in range(-3, 4):
        for dz in range(-3, 4):
            for dy in range(0, 6):
                r = math.sqrt(dx * dx + dz * dz + (dy * 0.9) ** 2)
                if r <= 3.4:
                    edge = r > 2.4 or dy == 0
                    b = (mc('oxidized_copper') if rnd.random() < 0.6 else mc('cut_copper')) if edge else AIR
                    if edge and dy == 2 and (dx == 0 or dz == 0) and max(abs(dx), abs(dz)) == 3:
                        b = mc('glass')
                    G.set(bx + dx, by + dy, bz + dz, b)
    for dx in range(-2, 3):
        for dz in range(-2, 3):
            if dx * dx + dz * dz <= 5:
                G.set(bx + dx, by, bz + dz, mc('oxidized_cut_copper'))
    place_chest(G, M, bx, by + 1, bz - 1, 'sea_rare', 'south')
    G.set(bx, by + 3, bz, lantern(True))
    M['vents'] = [(bx + 4, by, bz + 3), (C - 9, SEABED + 5, C + 7)]
    bleach(G)
    _seal(G)
    return G, M


def build_stack_arch():
    """two towering sea stacks joined by a natural arch, a hermit's hut on the taller one, stairs cut up its side"""
    G = Grid((48, 64, 48))
    M = new_meta()
    rnd = random.Random(5701)
    nests = rock_stack(G, rnd, 14, 16, 8.5, 52, 5702, lean=(0.6, 0.3), ledges=3, M=M)
    nests += rock_stack(G, rnd, 36, 13, 7.0, 40, 5703, lean=(-0.4, 0.3), ledges=2, M=M)
    # the arch between them
    for i in range(0, 41):
        f = i / 40.0
        x = 14 + (36 - 14) * f
        z = 16 + (13 - 16) * f
        y = 30 + int(10 * math.sin(f * math.pi))
        for dx in range(-2, 3):
            for dz in range(-2, 3):
                for dy in range(-2, 2):
                    if dx * dx + dz * dz + dy * dy * 2 <= 6:
                        G.set(int(x) + dx, y + dy, int(z) + dz, strata(int(x) + dx, y + dy, int(z) + dz, 5704, rnd,
                                                                         tidal=False))
    # hermit's hut on the taller stack
    top = top_y(G, 14 + 1, 16 + 1, below=60)
    tx, tz = 15, 17
    for dx in range(-2, 3):
        for dz in range(-2, 3):
            G.set(tx + dx, top + 1, tz + dz, mc('spruce_planks'))
            for y in range(top + 2, top + 5):
                edge = max(abs(dx), abs(dz)) == 2
                G.set(tx + dx, y, tz + dz, (log('spruce_log') if abs(dx) == 2 and abs(dz) == 2 else
                                            mc('spruce_planks')) if edge else AIR)
            G.set(tx + dx, top + 5, tz + dz, mc('dark_oak_planks'))
    G.set(tx, top + 2, tz + 2, AIR)
    G.set(tx, top + 3, tz + 2, AIR)
    G.set(tx + 2, top + 3, tz, mc('glass_pane'))
    place_chest(G, M, tx - 1, top + 2, tz - 1, 'sea_rare', 'south')
    G.set(tx + 1, top + 4, tz - 1, lantern(True))
    G.set(tx, top + 6, tz, CAMPFIRE)
    # a stair cut into the face of the tall stack, from the landing to the hut
    R, top_s, lean = 8.5, 52, (0.6, 0.3)
    k, y = 0, SURF
    hut = lambda x, yy, z: abs(x - tx) <= 2 and abs(z - tz) <= 2 and yy >= top + 1
    while y <= top and k < 200:
        f = y / top_s
        r = R * (1 - 0.45 * f ** 1.6) - 0.8
        a = math.radians(200) + k * 0.32
        px = int(round(14 + lean[0] * f + math.cos(a) * r))
        pz = int(round(16 + lean[1] * f + math.sin(a) * r))
        G.set(px, y, pz, mc('cobblestone') if k % 3 else mc('mossy_cobblestone'))
        foundation(G, px, pz, y - 1, mc('cobblestone'))
        for hy in (1, 2, 3):
            if not hut(px, y + hy, pz):
                G.set(px, y + hy, pz, AIR)
        k += 1
        if k % 2 == 0:
            y += 1
    dock(G, 1, 12, 6, 14, rnd, tip='W')
    bleach(G)
    return G, M


# ===================================================================== ASSEMBLY (called by gen_sea)
SCATTER4 = [('tide_isle_large', 4, 'surface'), ('tide_sandbar', 3, 'surface'), ('tide_reef_atoll', 3, 'seabed'),
            ('tide_stack_arch', 2, 'surface')]          # structure names carry the realm (build_<name minus tide_>)
TILED = ('coralspire_',)
TALL = set(SPIRE_TILES) | {'galleon_flagship', 'brinewatch_north'}


def add_v4(S_, META, add):
    add('brinewatch_east', *build_brinewatch_east())
    add('brinewatch_west', *build_brinewatch_west())
    add('brinewatch_north', *build_brinewatch_north())
    G, M = build_coralspire()
    tiles, metas = split_tiles(G, M, SPIRE_TILES)
    for name in SPIRE_TILES:
        add(name, tiles[name], metas[name])
    add('galleon_flagship', *build_galleon_flagship())
    add('galleon_escort', *build_galleon_escort())
    for name, *_ in SCATTER4:
        add(name, *globals()['build_' + name[len('tide_'):]]())
