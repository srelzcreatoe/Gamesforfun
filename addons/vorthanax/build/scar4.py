"""The Glowscar Wastes, v4: the Last Light Outpost grows into a walled settlement of four wards, the Reactor Spire
district (a ruined city round a cracked reactor spire with catwalks and loot rooms, the realm's answer to an End
city), the Iron Behemoth (a crashed land-crawler with a cargo hold) and bigger scatter land (a mesa, an impact
crater, a ruined city block and a geyser field).

Same conventions as gen_scar.py (Site: local y 0 = world 40, ground top gy = 6, the script lays the ground).
gen_scar.build_scar_structures() adds everything here; gen_scar.check() checks it.

  WARDS     lastlight_east / _west / _north    (64 x 40 x 64 each, round scar_arrival)
  SPIRE     reactor_spire_{nw,ne,sw,se}          (128 x 120 x 128 split in four tiles)
  WRECK     crawler_wreck                        (64 x 44 x 48)
  SCATTER   scar_mesa, scar_crater, scar_city_block, scar_geyser_field"""
import math, random
from gen_world import Grid, fbm
import gen_scar as Z
from gen_scar import (mc, AIR, SOIL, STONE, BRICK, CBRICK, CRYSTAL, RUST, SLUDGE, COBBLE, SBRICK, CSBRICK,
                      PANDESITE, ANDESITE, TUFFB, DEEPB, PDEEP, BLACKSTONE, PBB, CPBB, SBASALT, CALCITE, GLOWSTONE,
                      SHROOM, GCON, LGCON, BCON, GRCON, LCON, CCON, GRGLASS, LGLASS, GYGLASS, PANE, BARS, COPPER,
                      OXCOPPER, CUTCOPPER, OXCUT, SPLANKS, DPLANKS, SFENCE, CRAFT, SMITH, CARTO, FLETCH, BOOKS,
                      WWOOL, GWOOL, RWOOL, GRAVEL, CDIRT, BASALT, VERDANT, OCHRE, LANTERN, HLANTERN, CAMPFIRE,
                      BARREL, DE, DW, DS, DN, Site, wpick, slog, dlog, stair, slab, mound, boulder, spike,
                      crystal_cluster, puddle, dead_tree, car, lamp, path, hut, bed, skyscraper, watchtower,
                      water_tower, garden, rotate_voxels, road, wall_fragment, stripes, Hollow, checker)

WALLM = [(RUST, 10), (OXCOPPER, 1.2), (SPLANKS, 1.0), (GCON, 0.6), (CUTCOPPER, 0.4)]
BANK = [(STONE, 3), (COBBLE, 2), (SBRICK, 1)]
TOWER = [(BRICK, 4), (CBRICK, 1)]
YCON, OCON, WCON, RCON = mc('yellow_concrete'), mc('orange_concrete'), mc('white_concrete'), mc('red_concrete')
IRON = mc('iron_block')
EXTRA_BLOCKS = {YCON, OCON, WCON, RCON, IRON}


# ===================================================================== WARD PIECES
def wall_run(S, cells, inward, rnd, hgt=6, gate=()):
    """a straight town wall: cells are the outer-face cells in order, inward the (dx, dz) toward the town.
    The outer cell is scrap plating with merlons, the inner cell an earth bank with a plank wall walk."""
    g = S.gy
    for i, (x, z) in enumerate(cells):
        if i in gate:
            continue
        ix, iz = x + inward[0], z + inward[1]
        S.set(x, g, z, STONE)
        S.set(x, g + 1, z, wpick(rnd, BANK))
        for y in range(g + 2, g + hgt):
            b = wpick(rnd, WALLM)
            if y == g + 3 and i % 9 == 4:
                b = BARS
            S.set(x, y, z, b)
        if i % 2 == 0:
            S.set(x, g + hgt, z, RUST if rnd.random() < 0.8 else BRICK)
        S.set(ix, g, iz, STONE)
        for y in range(g + 1, g + hgt - 2):
            S.set(ix, y, iz, wpick(rnd, BANK))
        S.set(ix, g + hgt - 2, iz, SPLANKS)
        S.set(ix, g + hgt - 1, iz, AIR)
        S.set(ix, g + hgt, iz, AIR)


def tower(S, cx, cz, rnd, h=10, top=CAMPFIRE):
    """a 5x5 scarstone-brick bastion with merlons and a beacon fire"""
    g = S.gy
    for dx in range(-2, 3):
        for dz in range(-2, 3):
            for y in range(g, g + h + 1):
                S.set(cx + dx, y, cz + dz, wpick(rnd, TOWER))
            if (dx + dz) % 2 == 0 and max(abs(dx), abs(dz)) == 2:
                S.set(cx + dx, g + h + 1, cz + dz, BRICK)
            elif max(abs(dx), abs(dz)) < 2:
                S.set(cx + dx, g + h + 1, cz + dz, AIR)
    S.set(cx, g + h + 1, cz, top)
    for k in (3, 6):
        for (dx, dz) in ((2, 0), (-2, 0), (0, 2), (0, -2)):
            S.set(cx + dx, g + k, cz + dz, BARS)


def gatehouse(S, a, b, fixed, axis, rnd, outward):
    """an outer gate: two brick towers either side of the opening a..b (along axis at `fixed`), a lintel with a
    raised portcullis and hazard-striped posts. outward: +1 / -1 (the side the wastes lie on)"""
    g = S.gy
    for t in (a - 3, b + 1):
        for i in range(t, t + 3):
            for k in range(-2, 2):
                x, z = (i, fixed + k * outward) if axis == 'x' else (fixed + k * outward, i)
                for y in range(g, g + 10):
                    S.set(x, y, z, wpick(rnd, TOWER))
                if (i + k) % 2 == 0:
                    S.set(x, g + 10, z, BRICK)
        x, z = (t + 1, fixed + outward) if axis == 'x' else (fixed + outward, t + 1)
        S.set(x, g + 10, z, CAMPFIRE)
    for i in range(a, b + 1):
        for k in range(-2, 2):
            x, z = (i, fixed + k * outward) if axis == 'x' else (fixed + k * outward, i)
            S.set(x, g, z, wpick(rnd, [(COBBLE, 2), (GRAVEL, 1)]))
            for y in range(g + 1, g + 5):
                S.set(x, y, z, AIR)
            S.set(x, g + 5, z, dlog('x' if axis == 'x' else 'z'))
            for y in range(g + 6, g + 8):
                S.set(x, y, z, wpick(rnd, [(RUST, 3), (BRICK, 1)]))
        x, z = (i, fixed) if axis == 'x' else (fixed, i)
        S.set(x, g + 4, z, BARS)
    for i in (a - 1, b + 1):
        x, z = (i, fixed + outward * 2) if axis == 'x' else (fixed + outward * 2, i)
        for y in range(g + 1, g + 4):
            S.set(x, y, z, stripes(x, y, z))
        S.set(x, g + 4, z, LANTERN)


def street(S, pts, w, seed):
    path(S, pts, w, [(GRAVEL, 3), (COBBLE, 2), (PANDESITE, 1), (CDIRT, 1)], seed)


def house(S, x0, z0, x1, z1, door, rnd, prof=None, style='scrap', roof='gable', loot=None, seed=0):
    """a lived-in shelter: a hut with a bed, a barrel, a crafting block, a lantern and (prof) a resident"""
    g = S.gy
    hut(S, x0, z0, x1, z1, 3, [door], style, roof, seed=seed)
    bed(S, x0 + 1, g + 1, z0 + 1, 1, 0, rnd.choice([RWOOL, GWOOL, WWOOL]))
    S.set(x1 - 1, g + 1, z0 + 1, BARREL)
    S.set(x1 - 1, g + 1, z1 - 1, rnd.choice([CRAFT, FLETCH, SMITH, CARTO]))
    S.set((x0 + x1) // 2, g + 3, (z0 + z1) // 2, HLANTERN)
    dx, dz = door
    ox = 1 if dx == x0 else (-1 if dx == x1 else 0)
    oz = 1 if dz == z0 else (-1 if dz == z1 else 0)
    if loot:
        S.chest(x0 + 1, g + 1, z1 - 1, 'east', loot)
    if prof:
        S.villager(dx + ox, g + 1, dz + oz, prof)


def stall(S, x0, z0, rnd, cloth=(RWOOL, WWOOL), prof=None, goods=(BARREL, CRAFT)):
    """a market stall (4 x 3): fence posts, a striped awning, a counter and goods, a vendor behind"""
    g = S.gy
    for x in range(x0, x0 + 4):
        for z in range(z0, z0 + 3):
            S.set(x, g, z, SPLANKS)
            for y in range(g + 1, g + 4):
                S.set(x, y, z, AIR)
            S.set(x, g + 4, z, cloth[(x - x0) % 2])
    for (x, z) in ((x0, z0), (x0 + 3, z0), (x0, z0 + 2), (x0 + 3, z0 + 2)):
        for y in range(g + 1, g + 4):
            S.set(x, y, z, SFENCE)
    S.set(x0 + 1, g + 1, z0 + 2, slab('spruce', True))
    S.set(x0 + 2, g + 1, z0 + 2, goods[0])
    S.set(x0 + 1, g + 1, z0, goods[1])
    S.set(x0 + 2, g + 1, z0, BARREL)
    S.set(x0 + 2, g + 3, z0 + 1, HLANTERN)
    if prof:
        S.villager(x0 + 1, g + 1, z0 + 1, prof)


def chimney(S, x, z, base, h):
    for y in range(base, base + h):
        S.set(x, y, z, PBB if y % 3 else CPBB)
    S.set(x, base + h, z, CAMPFIRE)


def tank(S, cx, cz, r, h, rnd, mat=CCON):
    """a squat round storage tank on the ground (purified water / fuel)"""
    g = S.gy
    for x in range(int(cx - r - 1), int(cx + r + 2)):
        for z in range(int(cz - r - 1), int(cz + r + 2)):
            d = math.hypot(x + 0.5 - cx, z + 0.5 - cz)
            if d > r:
                continue
            for y in range(g + 1, g + h + 1):
                edge = d > r - 1.2
                S.set(x, y, z, (mat if y % 4 else OXCOPPER) if edge or y in (g + 1, g + h) else AIR)
            if d < r - 1.5:
                S.set(x, g + h + 1, z, RUST if d < r - 2.5 else BARS)
    S.set(int(cx), g + h + 1, int(cz), OCHRE)


# ===================================================================== THE THREE WARDS
WARD_ORIGINS = {'lastlight_east': (32, 40, -32), 'lastlight_west': (-96, 40, -32), 'lastlight_north': (-32, 40, -96)}


def build_ward_east():
    """Foundry Row: the scrap foundry, the Scrapwright's shop, a crane over the scrap yard, homes and stalls along
    the main street that runs from the keep's east gate to the outer east gate"""
    S = Site((64, 40, 64), 14100)
    g, rnd = S.gy, S.rnd
    for x in range(64):
        for z in range(64):
            n = fbm(14101, x, z, 7)
            if n > 0.3:
                S.set(x, g, z, GRAVEL)
            elif n < -0.3:
                S.set(x, g, z, CDIRT)
    street(S, [(0, 37), (63, 37)], 5, 1)
    street(S, [(38, 37), (38, 21)], 3, 2)
    street(S, [(12, 37), (12, 15)], 3, 3)
    # walls: north edge, east edge (gate), south edge
    wall_run(S, [(x, 0) for x in range(64)], (0, 1), rnd)
    wall_run(S, [(63, z) for z in range(64) if z <= 47], (-1, 0), rnd, gate=range(35, 40))
    wall_run(S, [(x, 47) for x in range(64)], (0, -1), rnd)
    gatehouse(S, 35, 39, 62, 'z', rnd, 1)
    tower(S, 61, 2, rnd)
    tower(S, 61, 45, rnd)
    # the foundry hall with its stacks
    hut(S, 28, 6, 49, 20, 6, [(38, 20)], 'concrete', 'flat', seed=14111)
    for x in (31, 37, 43):
        chimney(S, x, 8, g + 8, 8)
    for z in range(8, 19, 3):
        for (x, b) in ((30, PBB), (31, BLACKSTONE)):
            S.set(x, g + 1, z, b)
        S.set(30, g + 2, z, CAMPFIRE)
    for x in range(34, 46, 3):
        S.set(x, g + 1, 9, SMITH)
        S.set(x + 1, g + 1, 9, IRON)
    for x in range(40, 48):
        S.set(x, g + 1, 18, BARREL if x % 2 else COPPER)
    for (x, z) in ((36, 13), (41, 13), (46, 13)):
        S.set(x, g + 6, z, HLANTERN)
    S.chest(47, g + 1, 16, 'west', 'scar_common')
    S.villager(40, g + 1, 15, 'toolsmith')
    S.villager(34, g + 1, 16, 'weaponsmith')
    # the Scrapwright's shop
    hut(S, 6, 6, 18, 14, 4, [(12, 14)], 'scrap', 'gable', seed=14112)
    for x in (7, 8, 9):
        S.set(x, g + 1, 7, BARREL)
    S.set(17, g + 1, 7, CRAFT)
    S.set(17, g + 1, 8, SMITH)
    S.set(16, g + 1, 7, COPPER)
    S.set(15, g + 1, 7, OXCOPPER)
    for x in (10, 11, 12, 13):
        S.set(x, g + 1, 9, slab('spruce', True))
    S.set(12, g + 4, 10, HLANTERN)
    S.chest(7, g + 1, 13, 'east', 'scar_common')
    S.npcs.append((12, g + 1, 11, 'scrapwright'))
    for y in range(g + 1, g + 4):                            # a sign of crossed pipes over the door
        S.set(10, y, 15, SFENCE)
        S.set(14, y, 15, SFENCE)
    for x in range(10, 15):
        S.set(x, g + 4, 15, OXCUT if x % 2 else CUTCOPPER)
    # the scrap yard and its gantry crane
    for (cx, cz, r, h) in ((55, 10, 3.5, 3), (52, 20, 3.0, 2), (57, 27, 2.6, 2)):
        mound(S, cx, cz, r, h, [(RUST, 5), (OXCOPPER, 1), (GCON, 2), (BCON, 1), (CUTCOPPER, 1), (GRAVEL, 1)], 14113)
    for (lx, lz) in ((50, 5), (59, 5), (50, 30), (59, 30)):
        for y in range(g + 1, g + 13):
            S.set(lx, y, lz, IRON if y % 4 == 0 else BARS)
    for z in range(5, 31):
        S.set(50, g + 13, z, RUST)
        S.set(59, g + 13, z, RUST)
    for x in range(50, 60):
        S.set(x, g + 13, 17, OXCOPPER)
        S.set(x, g + 13, 18, OXCOPPER)
    for y in range(g + 8, g + 13):
        S.set(55, y, 17, BARS)
    S.set(55, g + 7, 17, LANTERN)
    S.set(55, g + 6, 17, IRON)
    S.villager(54, g + 1, 33, 'mason')
    # homes and stalls along the street
    house(S, 18, 22, 25, 29, (21, 29), rnd, 'armorer', seed=14114)
    house(S, 3, 20, 9, 28, (6, 28), rnd, 'leatherworker', seed=14115, loot='scar_common')
    house(S, 20, 41, 27, 45, (23, 41), rnd, 'fletcher', style='plank', roof='flat', seed=14116)
    stall(S, 32, 41, rnd, (RWOOL, WWOOL), 'butcher')
    stall(S, 40, 41, rnd, (GWOOL, WWOOL), 'farmer', (BARREL, mc('fletching_table')))
    stall(S, 48, 41, rnd, (RWOOL, GWOOL), None)
    for x in (6, 30, 46, 58):
        lamp(S, x, 34, 2)
    for x in (10, 30, 54):
        lamp(S, x, 40, 2)
    S.guard_auto(28, 37, 'iron_golem')
    S.guard_auto(56, 37, 'iron_golem')
    car(S, 3, 31, 'x', rnd)
    return S


def build_ward_west():
    """Mender's Row: Doc Rook's clinic with its decontamination shower, greenhouses under froglight, the water
    tanks, a radiation shelter and homes, off the street from the keep's west gate to the outer west gate"""
    S = Site((64, 40, 64), 14200)
    g, rnd = S.gy, S.rnd
    for x in range(64):
        for z in range(64):
            n = fbm(14201, x, z, 7)
            if n > 0.3:
                S.set(x, g, z, GRAVEL)
            elif n < -0.32:
                S.set(x, g, z, CDIRT)
    street(S, [(63, 29), (0, 29)], 5, 4)
    street(S, [(44, 29), (44, 21)], 3, 5)
    street(S, [(20, 29), (20, 20)], 3, 6)
    wall_run(S, [(x, 0) for x in range(64)], (0, 1), rnd)
    wall_run(S, [(0, z) for z in range(48)], (1, 0), rnd, gate=range(27, 32))
    wall_run(S, [(x, 47) for x in range(64)], (0, -1), rnd)
    gatehouse(S, 27, 31, 1, 'z', rnd, -1)
    tower(S, 2, 2, rnd)
    tower(S, 2, 45, rnd)
    # the clinic
    hut(S, 34, 6, 54, 20, 5, [(44, 20)], 'concrete', 'flat', seed=14211)
    for x in range(35, 54):
        for z in range(7, 20):
            if abs(x - 44) <= 1 and 9 <= z <= 17 or abs(z - 13) <= 1 and 39 <= x <= 49:
                S.set(x, g + 6, z, RWOOL)
            elif 37 <= x <= 51 and 8 <= z <= 18:
                S.set(x, g + 6, z, WWOOL)
    for x in (36, 39, 49, 52):
        bed(S, x, g + 1, 7, 0, 1, WWOOL)
        S.set(x, g + 1, 9, AIR)
    S.set(36, g + 1, 18, BARREL)
    S.set(37, g + 1, 18, BARREL)
    S.set(52, g + 1, 18, CRAFT)
    S.set(53, g + 1, 18, BOOKS)
    S.set(53, g + 2, 18, BOOKS)
    for x in (40, 44, 48):
        S.set(x, g + 5, 13, HLANTERN)
    S.chest(35, g + 1, 13, 'east', 'scar_rare')
    S.npcs.append((44, g + 1, 15, 'medic'))
    S.villager(41, g + 1, 12, 'cleric')
    for (x, z) in ((42, 21), (46, 21)):                     # decontamination shower by the door
        for y in range(g + 1, g + 4):
            S.set(x, y, z, BARS)
    for x in range(42, 47):
        S.set(x, g + 4, 21, OXCUT)
        S.set(x, g + 4, 22, OXCUT)
    S.set(44, g + 3, 22, mc('glass_pane'))
    # greenhouses
    garden(S, 6, 6, 15, 18, rnd, greenhouse=True)
    garden(S, 18, 6, 27, 18, rnd, greenhouse=True)
    S.villager(17, g + 1, 12, 'farmer')
    # water tanks and a pump house
    tank(S, 9, 38, 4.5, 6, rnd)
    tank(S, 20, 39, 3.6, 5, rnd)
    hut(S, 26, 35, 31, 41, 3, [(28, 35)], 'concrete', 'flat', seed=14212)
    S.set(30, g + 1, 40, COPPER)
    S.set(30, g + 2, 40, BARS)
    S.set(27, g + 1, 40, BARREL)
    # the radiation shelter: a half-buried concrete box with hazard stripes, open to walk in
    hut(S, 53, 34, 61, 43, 3, [(53, 38)], 'concrete', 'flat', windows=False, seed=14213)
    for z in range(34, 44):
        S.set(52, g + 4, z, stripes(52, g + 4, z))
    for (x, z) in ((54, 42), (60, 42), (60, 35)):
        bed(S, x, g + 1, z, 0, -1 if z > 38 else 1, GWOOL)
    S.set(57, g + 3, 38, HLANTERN)
    S.chest(60, g + 1, 38, 'west', 'scar_common')
    S.extra['shelters'] = [(57, g + 1, 38, 5)]
    # homes
    house(S, 36, 34, 43, 42, (39, 34), rnd, 'butcher', seed=14214)
    house(S, 4, 21, 12, 25, (8, 25), rnd, 'shepherd', style='plank', seed=14215)
    house(S, 26, 21, 33, 25, (29, 25), rnd, 'librarian', roof='flat', seed=14216)
    for x in (8, 26, 50, 60):
        lamp(S, x, 26, 2)
    for x in (14, 34, 48):
        lamp(S, x, 33, 2)
    S.guard_auto(30, 29, 'iron_golem')
    S.guard_auto(8, 29, 'iron_golem')
    return S


def build_ward_north():
    """Stormwatch: the storm mast and weather station, the market square with its pump, the radio dish and homes,
    along the street from the keep's north gate to the outer north gate"""
    S = Site((64, 44, 64), 14300)
    g, rnd = S.gy, S.rnd
    for x in range(64):
        for z in range(64):
            n = fbm(14301, x, z, 7)
            if n > 0.3:
                S.set(x, g, z, GRAVEL)
            elif n < -0.3:
                S.set(x, g, z, CDIRT)
    street(S, [(22, 63), (22, 0)], 5, 7)
    street(S, [(22, 40), (50, 40)], 3, 8)
    wall_run(S, [(0, z) for z in range(64)], (1, 0), rnd)
    wall_run(S, [(x, 0) for x in range(64)], (0, 1), rnd, gate=range(20, 25))
    wall_run(S, [(63, z) for z in range(64)], (-1, 0), rnd)
    gatehouse(S, 20, 24, 1, 'x', rnd, -1)
    tower(S, 2, 2, rnd)
    tower(S, 61, 2, rnd)
    # the storm mast: a concrete station with a lattice mast, anemometer cups and a copper lightning rod
    hut(S, 38, 6, 48, 14, 4, [(43, 14)], 'concrete', 'flat', seed=14311)
    for y in range(g + 6, g + 30):
        for (dx, dz) in ((0, 0), (1, 0), (0, 1), (1, 1)):
            S.set(42 + dx, y, 9 + dz, IRON if y % 6 == 0 else BARS)
    for y in range(g + 30, g + 35):
        S.set(42, y, 9, CUTCOPPER)
    S.set(42, g + 35, 9, OXCOPPER)
    for (dx, dz) in ((-2, 0), (3, 1), (0, -2), (1, 3)):
        S.set(42 + dx, g + 26, 9 + dz, OXCUT)
    for k in range(-3, 5):
        S.set(42 + k, g + 25, 9, SFENCE)
        S.set(42, g + 25, 9 + k, SFENCE)
    S.set(42, g + 20, 8, OCHRE)
    S.set(43, g + 14, 10, SHROOM)
    S.set(39, g + 1, 7, CARTO)
    S.set(40, g + 1, 7, BOOKS)
    S.set(41, g + 1, 7, BOOKS)
    S.set(47, g + 1, 7, COPPER)
    S.set(47, g + 2, 7, BARS)
    S.set(46, g + 1, 7, CRAFT)
    S.set(43, g + 4, 10, HLANTERN)
    S.chest(47, g + 1, 12, 'west', 'scar_common')
    S.npcs.append((43, g + 1, 11, 'stormwatch'))
    # the market square with the pump
    for x in (30, 50):
        for z in range(28, 52):
            S.set(x, g, z, PANDESITE)
    for x in range(30, 51):
        for z in (28, 51):
            S.set(x, g, z, PANDESITE)
    for x in range(31, 50):
        for z in range(29, 51):
            S.set(x, g, z, BRICK if (x + z) % 3 else CBRICK)
    for (dx, dz) in ((0, 0), (1, 0), (0, 1), (1, 1)):
        S.set(40 + dx, g + 1, 39 + dz, CCON)
    S.set(40, g + 2, 39, BARS)
    S.set(41, g + 2, 40, BARS)
    S.set(40, g + 3, 39, LANTERN)
    stall(S, 32, 30, rnd, (RWOOL, WWOOL), 'librarian', (BOOKS, CARTO))
    stall(S, 44, 30, rnd, (GWOOL, WWOOL), 'fletcher', (BARREL, FLETCH))
    stall(S, 32, 46, rnd, (RWOOL, GWOOL), 'leatherworker')
    stall(S, 44, 46, rnd, (WWOOL, GWOOL), 'shepherd')
    for (x, z) in ((31, 29), (49, 29), (31, 50), (49, 50)):
        lamp(S, x, z, 2)
    # the radio dish
    for y in range(g + 1, g + 6):
        S.set(55, y, 55, IRON if y == g + 5 else BARS)
    for dx in range(-4, 5):
        for dy in range(-4, 5):
            if dx * dx + dy * dy <= 18:
                S.set(55 + dx, g + 9 + dy, 55 - abs(dx * dy) // 6 + (dx * dx + dy * dy) // 9, LGCON)
    S.set(55, g + 9, 52, OCHRE)
    # homes
    house(S, 4, 8, 12, 15, (12, 11), rnd, 'cartographer', seed=14312)
    house(S, 4, 20, 12, 27, (12, 23), rnd, 'mason', loot='scar_common', seed=14313)
    house(S, 4, 32, 12, 39, (12, 35), rnd, 'toolsmith', style='plank', seed=14314)
    house(S, 4, 44, 12, 51, (12, 47), rnd, 'cleric', roof='flat', seed=14315)
    water_tower(S, 54, 22, rnd)
    for z in (8, 20, 32, 46, 58):
        lamp(S, 18, z, 2)
    for z in (14, 28, 52):
        lamp(S, 26, z, 2)
    S.guard_auto(22, 20, 'iron_golem')
    S.guard_auto(40, 22, 'iron_golem')
    return S


def keep_gates(S, rnd):
    """called from gen_scar.build_arrival: cuts the keep's east, west and north gates, the connector walls that
    tie the octagon to the wards' outer walls, and corner bastions where the wards meet"""
    g = S.gy
    C, R = 32, 28.0

    def doct(x, z):
        dx, dz = abs(x + 0.5 - C), abs(z + 0.5 - C)
        return max(dx, dz, (dx + dz) / Z.SQ2)
    gates = [lambda x, z: x > C + 20 and 35 <= z <= 39, lambda x, z: x < C - 20 and 27 <= z <= 31,
             lambda x, z: z < C - 20 and 20 <= x <= 24]
    for x in range(64):
        for z in range(64):
            if R - 2 <= doct(x, z) < R and any(f(x, z) for f in gates):
                S.set(x, g, z, wpick(rnd, [(COBBLE, 2), (GRAVEL, 1)]))
                for y in range(g + 1, g + 8):
                    S.set(x, y, z, AIR)
    # gate posts: hazard stripes and a lantern
    for (x, z) in ((58, 34), (58, 40), (5, 26), (5, 32), (19, 5), (25, 5)):
        for y in range(g + 1, g + 5):
            S.set(x, y, z, stripes(x, y, z))
        S.set(x, g + 5, z, LANTERN)
    # connector walls from the octagon to the wards' south walls (along z 47)
    wall_run(S, [(x, 47) for x in range(54, 64)], (0, -1), rnd)
    wall_run(S, [(x, 47) for x in range(9, -1, -1)], (0, -1), rnd)
    for (cx, cz) in ((1, 1), (62, 1)):
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1):
                if 0 <= cx + dx < 64 and 0 <= cz + dz < 64:
                    for y in range(g, g + 7):
                        S.set(cx + dx, y, cz + dz, wpick(rnd, TOWER))
    street(S, [(59, 37), (63, 37)], 5, 21)
    street(S, [(4, 29), (0, 29)], 5, 22)
    street(S, [(22, 4), (22, 0)], 5, 23)
    street(S, [(50, 30), (56, 37)], 3, 24)
    street(S, [(21, 24), (21, 33), (17, 34)], 3, 25)
    street(S, [(19, 34), (8, 29)], 3, 26)


# ===================================================================== THE REACTOR SPIRE
SPIRE_ORIGIN = (288, 40, -224)
SPIRE_TILES = {'reactor_spire_nw': (0, 0), 'reactor_spire_ne': (64, 0), 'reactor_spire_sw': (0, 64),
               'reactor_spire_se': (64, 64)}
SPIRE_H = 120


def reactor_spire(S, cx, cz, rnd, R=11, H=96):
    """the cracked reactor spire: a round tower of bands (scarstone bricks, concrete, blackstone) with holes torn in
    it, a fission-crystal core column inside, a ramp spiralling up the inner wall to landings, ring catwalks
    outside, loot rooms on three landings and a jagged crystal-crowned top"""
    g = S.gy
    top = g + H

    def rim(th):
        return top - 6 * max(0.0, Z.ang_noise(15101, th, k=7, s=2)) - 4 * (1 + Z.ang_noise(15102, th, k=11, s=3))
    landings = [g + 16, g + 34, g + 52, g + 70, g + 86]
    for x in range(cx - R - 2, cx + R + 3):
        for z in range(cz - R - 2, cz + R + 3):
            d = math.hypot(x + 0.5 - cx, z + 0.5 - cz)
            th = math.atan2(z + 0.5 - cz, x + 0.5 - cx)
            if d <= R + 0.5:
                S.set(x, g, z, PDEEP if d > 3 else CRYSTAL)
            if abs(d - R) > 0.75:
                continue
            tt = rim(th)
            for y in range(g + 1, int(tt) + 1):
                band = (y - g) // 6
                b = [BRICK, LGCON, BRICK, GCON, PBB][band % 5]
                if (y - g) % 6 == 0:
                    b = BCON if (int((th + math.pi) * 8)) % 2 else OCHRE
                if fbm(15103, th * 14, y * 0.09, 2.2) > 0.43 and y < tt - 3:
                    b = AIR                                     # torn holes in the shell
                elif fbm(15104, th * 10, y * 0.2, 1.6) > 0.5:
                    b = CBRICK
                elif (y - g) % 6 == 3 and int((th + math.pi) * 6) % 3 == 0:
                    b = GRGLASS
                S.set(x, y, z, b)
            if tt > top - 5:
                S.set(x, int(tt) + 1, z, CRYSTAL)
    # the core column
    for y in range(g + 1, top - 6):
        for (dx, dz) in ((0, 0), (1, 0), (0, 1), (1, 1)):
            b = CRYSTAL if (y + dx + dz) % 7 else VERDANT
            S.set(cx - 1 + dx, y, cz - 1 + dz, b)
        for (dx, dz) in ((-1, -1), (2, -1), (-1, 2), (2, 2)):
            S.set(cx - 1 + dx, y, cz - 1 + dz, BARS if y % 5 else IRON)
    # landings: a ring floor between the core cage and the wall, the stairwell left open
    for i, ly in enumerate(landings):
        for x in range(cx - R, cx + R + 1):
            for z in range(cz - R, cz + R + 1):
                d = math.hypot(x + 0.5 - cx, z + 0.5 - cz)
                if 3.2 < d < R - 0.6:
                    S.set(x, ly, z, checker(GCON, PDEEP)(x, ly, z, rnd) if (x + z) % 5 else RUST)
                    for y in range(ly + 1, ly + 4):
                        S.set(x, y, z, AIR)
    # the ramp: a 2-wide stair spiralling round the inner wall from the floor to the top landing
    steps = []
    y, k = g + 1, 0
    while y <= landings[-1] and k < 2000:
        a = k * 0.085
        for rr in (R - 1.6, R - 2.6):
            x = int(math.floor(cx + 0.5 + math.cos(a) * rr - 0.5))
            z = int(math.floor(cz + 0.5 + math.sin(a) * rr - 0.5))
            S.set(x, y, z, RUST if k % 7 else OXCOPPER)
            for hy in (1, 2, 3):
                S.set(x, y + hy, z, AIR)
            steps.append((x, y, z))
        k += 1
        if k % 3 == 0:
            y += 1
    # loot rooms: barred alcoves on three landings, a hanging lantern on each
    for i, ly in enumerate(landings[1::2]):
        a = 1.2 + i * 2.1
        x = int(round(cx + math.cos(a) * (R - 3.5)))
        z = int(round(cz + math.sin(a) * (R - 3.5)))
        if S.G.b.get((x, ly, z)) not in (None, AIR):
            S.set(x, ly + 1, z, AIR)
            S.chest(x, ly + 1, z, 'south', 'scar_spire')
        S.set(x, ly + 3, z, HLANTERN)
    S.set(cx + 4, landings[-1] + 1, cz + 4, AIR)
    S.chest(cx + 4, landings[-1] + 1, cz + 4, 'north', 'scar_spire')
    # outside: two catwalk rings with railings
    for ly in (g + 34, g + 70):
        for x in range(cx - R - 3, cx + R + 4):
            for z in range(cz - R - 3, cz + R + 4):
                d = math.hypot(x + 0.5 - cx, z + 0.5 - cz)
                if R + 0.6 < d < R + 2.6:
                    S.set(x, ly, z, RUST if (x + z) % 4 else OXCOPPER)
                    if d > R + 1.7:
                        S.set(x, ly + 1, z, BARS)
                    else:
                        S.set(x, ly + 1, z, AIR)
                        S.set(x, ly + 2, z, AIR)
    # doors: the ground door (south) and the catwalk doors (east / west)
    for (vx, vz, ly) in ((0, 1, g), (1, 0, g + 34), (-1, 0, g + 34), (1, 0, g + 70), (0, 1, g + 70)):
        for s_ in (-1, 0, 1):
            for r_ in (R - 1, R, R + 1):
                x = cx + vx * r_ + (s_ if vx == 0 else 0)
                z = cz + vz * r_ + (s_ if vz == 0 else 0)
                for y in range(ly + 1, ly + 4):
                    S.set(x, y, z, AIR)
                if ly > g:
                    S.set(x, ly, z, RUST)
    return landings, steps


def catwalk(S, a, b, y, rnd, w=1):
    """a rusty catwalk (3 wide) with railings between two points (axis aligned), hung from chains of bars"""
    (ax, az), (bx, bz) = a, b
    along_x = az == bz
    n = abs(bx - ax) if along_x else abs(bz - az)
    s_ = 1 if (bx - ax if along_x else bz - az) > 0 else -1
    for i in range(n + 1):
        for j in range(-w - 1, w + 2):
            x, z = (ax + s_ * i, az + j) if along_x else (ax + j, az + s_ * i)
            if abs(j) <= w:
                S.set(x, y, z, RUST if (i + j) % 5 else OXCOPPER)
                for k in (1, 2, 3):
                    S.set(x, y + k, z, AIR)
            else:
                S.set(x, y, z, RUST)
                S.set(x, y + 1, z, BARS)
                if i % 6 == 3:
                    S.set(x, y + 2, z, BARS)
                    S.set(x, y + 3, z, LANTERN)


def build_reactor_spire():
    """the Reactor Spire district: four ruined towers round the spire, a sludge moat with bridges, streets, cars,
    crystal growth, catwalks from the spire to two of the towers"""
    S = Site((128, SPIRE_H, 128), 15100)
    g, rnd = S.gy, S.rnd
    C = 64
    # streets: a ring road round the moat and four avenues
    for (x0, z0, x1, z1, ax) in ((0, 60, 127, 68, 'x'), (60, 0, 68, 127, 'z')):
        road(S, x0, z0, x1, z1, ax, rnd)
    for x in range(128):
        for z in range(128):
            d = math.hypot(x + 0.5 - C, z + 0.5 - C)
            if 24 <= d < 31 and S.G.b.get((x, g, z)) is None:
                S.set(x, g, z, BCON if rnd.random() > 0.15 else wpick(rnd, [(GRAVEL, 2), (GCON, 1)]))
            if 17 <= d < 21:
                S.set(x, g, z, SLUDGE if d < 20 else wpick(rnd, [(CDIRT, 2), (GRCON, 1), (SBASALT, 1)]))
                S.put(x, g + 1, z, AIR)
            elif 14 <= d < 17:
                S.set(x, g, z, PANDESITE if (x + z) % 3 else BRICK)
    for (vx, vz) in ((1, 0), (-1, 0), (0, 1), (0, -1)):     # bridges over the moat
        for r_ in range(15, 23):
            for s_ in (-2, -1, 0, 1, 2):
                x, z = C + vx * r_ + (s_ if vx == 0 else 0), C + vz * r_ + (s_ if vz == 0 else 0)
                S.set(x, g, z, BRICK if abs(s_) < 2 else CBRICK)
                if abs(s_) == 2:
                    S.set(x, g + 1, z, BARS)
                else:
                    S.set(x, g + 1, z, AIR)
    landings, _ = reactor_spire(S, C, C, rnd)
    # four towers on the corner blocks
    towers = [(14, 14, 16, 14, 70, 15201, dict(cut=(0.4, 0.2), crystals=8)),
              (96, 12, 16, 16, 58, 15202, dict(cut=(0.0, 0.5), crystals=7)),
              (12, 92, 14, 18, 52, 15203, dict(lean=('z', 14), crystals=6)),
              (94, 96, 18, 14, 64, 15204, dict(cut=(0.3, 0.3), crystals=9))]
    floors = {}
    for (x0, z0, w, d, H, seed, kw) in towers:
        floors[(x0, z0)] = skyscraper(S, x0, z0, w, d, H, seed, chest='scar_spire', holes=0.2, glass=0.3, **kw)
    # catwalks from the spire's outer ring (y g+34) east and west to the towers on the same rows
    catwalk(S, (C + 14, C - 1), (110, C - 1), g + 34, rnd)
    catwalk(S, (C - 14, C + 1), (19, C + 1), g + 34, rnd)
    for (x, z) in ((110, C - 1), (19, C + 1)):              # landing towers where the catwalks end
        for dx in range(-3, 4):
            for dz in range(-3, 4):
                for y in range(g + 1, g + 34):
                    edge = max(abs(dx), abs(dz)) == 3
                    S.set(x + dx, y, z + dz, (IRON if abs(dx) == 3 and abs(dz) == 3 else
                                              (BARS if y % 4 else RUST)) if edge else AIR)
                S.set(x + dx, g + 34, z + dz, RUST)
                if max(abs(dx), abs(dz)) == 3:
                    S.set(x + dx, g + 35, z + dz, BARS)
        # a ladder of stairs up the inside (switchbacks along the walls)
        for k in range(33):
            side = (k // 6) % 4
            off = k % 6 - 3
            px, pz = [(x + off, z - 2), (x + 2, z + off), (x - off, z + 2), (x - 2, z - off)][side]
            S.set(px, g + 1 + k, pz, RUST)
            for hy in (1, 2, 3):
                if g + 1 + k + hy < g + 34:
                    S.set(px, g + 1 + k + hy, pz, AIR)
        S.set(x, g + 34, z, RUST)
        for (sx, sz) in ((x - 2, z - 2), (x + 2, z + 2)):
            S.set(sx, g + 34, sz, AIR)
        S.chest(x + 2, g + 35, z - 2, 'west', 'scar_spire')
        S.set(x - 2, g + 34, z + 2, AIR)
        for y in range(g + 1, g + 4):
            S.set(x, y, z + 3 if z < C else z - 3, AIR)
    # cars, lamps, crystal growth, rubble, sludge puddles
    for (x, z, ax) in ((30, 62, 'x'), (80, 65, 'x'), (62, 34, 'z'), (65, 92, 'z'), (104, 61, 'x')):
        car(S, x, z, ax, rnd)
    for k in range(10):
        a = k * math.tau / 10 + 0.3
        lamp(S, int(C + math.cos(a) * 26), int(C + math.sin(a) * 26), 3)
    for (x, z, s) in ((44, 30, 7), (86, 100, 6), (30, 46, 5), (100, 40, 8), (48, 104, 6), (82, 26, 5)):
        crystal_cluster(S, x, z, s, rnd)
    for (x, z, r, h) in ((40, 92, 3.5, 3), (88, 44, 3.0, 2), (36, 36, 2.5, 2), (92, 86, 2.8, 2)):
        mound(S, x, z, r, h, seed=15105)
    for (x, z, r) in ((50, 84, 2.2), (78, 40, 1.8), (100, 76, 2.0)):
        puddle(S, x, z, r, 15106)
    S.extra['spot'] = (C, g + 1, C + 26)
    S.extra['hot'] = [(C, g + 1, C, 22), (C, g + 52, C, 14)]
    S.extra['geysers'] = [(C + 18, g, C + 1), (C - 18, g, C - 1)]
    for (x, z, mob) in ((C + 8, C + 26, 'scrap_walker'), (C - 26, C + 6, 'glowmaw_stalker'),
                        (C + 26, C - 8, 'glowmaw_stalker'), (C - 6, C - 26, 'fission_mite'),
                        (C + 30, C + 30, 'scrap_walker')):
        S.guard_auto(x, z, mob, ymax=g + 2)
    S.guard_auto(C + 5, C - 5, 'sludge_bloater', ymax=landings[0] + 1)
    return S


def split_site(S, tiles, size=64):
    out, meta = {}, {}
    for name, (ox, oz) in tiles.items():
        Gt = Grid((size, S.size[1], size))
        for (x, y, z), b in S.G.b.items():
            if ox <= x < ox + size and oz <= z < oz + size:
                Gt.b[(x - ox, y, z - oz)] = b
        m = {}
        if S.oy != 40:
            m['oy'] = S.oy
        for k in ('chests', 'villagers', 'npcs', 'guards'):
            lst = [(p[0] - ox, p[1], p[2] - oz) + tuple(p[3:]) for p in getattr(S, k)
                   if ox <= p[0] < ox + size and oz <= p[2] < oz + size]
            if lst:
                m[k] = lst
        for k, v in S.extra.items():
            if k in ('spot', 'altar'):
                if ox <= v[0] < ox + size and oz <= v[2] < oz + size:
                    m[k] = (v[0] - ox, v[1], v[2] - oz)
            elif isinstance(v, list):
                lst = [(p[0] - ox, p[1], p[2] - oz) + tuple(p[3:]) for p in v
                       if ox <= p[0] < ox + size and oz <= p[2] < oz + size]
                if lst:
                    m[k] = lst
        out[name] = Gt
        meta[name] = m
    return out, meta


# ===================================================================== THE IRON BEHEMOTH
def build_crawler_wreck():
    """a colossal tracked land-crawler that ploughed nose-first into the wastes: two track assemblies, a plated
    hull with a cargo hold (the strongboxes), an engine room round a cracked fission core, the bridge with its
    windows, twin smokestacks and a broken crane boom; the rear ramp lies open"""
    L, Wd = 50, 22
    src = {}

    def put(x, y, z, b):
        src[(x, y, z)] = b
    g = 6
    y0 = g + 2
    # tracks: two assemblies along x at z 0..4 and Wd-5..Wd-1
    for z0 in (0, Wd - 5):
        for x in range(L):
            for z in range(z0, z0 + 5):
                for y in range(y0, y0 + 6):
                    edge = x in (0, L - 1) or y in (y0, y0 + 5) or z in (z0, z0 + 4)
                    if not edge:
                        put(x, y, z, PBB)
                        continue
                    b = BCON if (x + y) % 2 else GCON
                    if z in (z0, z0 + 4) and y not in (y0, y0 + 5) and x % 6 == 3:
                        b = IRON                                   # road wheels
                    put(x, y, z, b)
    # hull
    HY0, HY1 = y0 + 3, y0 + 16
    for x in range(2, L - 2):
        for z in range(4, Wd - 4):
            for y in range(HY0, HY1 + 1):
                nose = x > L - 10 and (y - HY0) > (L - 2 - x) * 1.4 + 2
                if nose:
                    continue
                edge = x in (2, L - 3) or z in (4, Wd - 5) or y in (HY0, HY1) or \
                    (x > L - 10 and (y - HY0) > (L - 2 - x) * 1.4 + 0.5)
                b = AIR
                if edge:
                    b = RUST if fbm(16101, x * 1.3 + y, z * 1.3 - y, 4) < 0.3 else OXCOPPER
                    if y in (HY0 + 6, HY0 + 7) and x % 4 == 1 and z in (4, Wd - 5):
                        b = GYGLASS
                    if y == HY0 + 10 and z in (4, Wd - 5):
                        b = OCHRE if x % 2 else BCON
                put(x, y, z, b)
    # decks: hold floor at HY0, mid deck at HY0 + 7 (engine room aft, quarters fore)
    for x in range(3, L - 3):
        for z in range(5, Wd - 5):
            if (x, HY0 + 7, z) in src:
                put(x, HY0 + 7, z, SPLANKS if x > 20 else PDEEP)
    for y in range(HY0 + 1, HY0 + 7):                      # hatch + ladder of stairs to the mid deck
        put(24 + (y - HY0 - 1), y, 11, stair('spruce', DW))
        for hy in range(y + 1, y + 4):
            if (24 + (y - HY0 - 1), hy, 11) in src and hy <= HY0 + 7:
                put(24 + (y - HY0 - 1), hy, 11, AIR)
    for k in range(3, 7):
        put(24 + k, HY0 + 7, 11, AIR)
    # engine room: the cracked core in a cage, pipes, the strongbox
    for y in range(HY0 + 8, HY1):
        for (dx, dz) in ((0, 0), (1, 0), (0, 1), (1, 1)):
            put(9 + dx, y, 10 + dz, CRYSTAL if y % 3 else VERDANT)
        for (dx, dz) in ((-1, -1), (2, -1), (-1, 2), (2, 2)):
            put(9 + dx, y, 10 + dz, BARS)
    for x in range(4, 18, 3):
        put(x, HY1 - 1, 6, COPPER)
        put(x, HY1 - 1, Wd - 7, OXCOPPER)
    # the cargo hold: crates of barrels, gold-plated strongboxes
    for (x, z) in ((6, 6), (7, 6), (6, 7), (12, 15), (13, 15), (13, 16), (30, 6), (31, 6), (36, 15), (37, 15)):
        put(x, HY0 + 1, z, BARREL)
    for (x, z) in ((7, 15), (34, 7), (40, 14)):
        put(x, HY0 + 1, z, 'CHEST')
    for x in range(8, 44, 8):
        put(x, HY0 + 6, 11, HLANTERN)
    # quarters fore on the mid deck
    for x in (28, 32, 36):
        put(x, HY0 + 8, 6, WWOOL)
        put(x, HY0 + 8, 7, GWOOL)
    put(40, HY0 + 8, 15, CRAFT)
    put(39, HY0 + 8, 15, CARTO)
    put(34, HY0 + 11, 11, HLANTERN)
    # bridge cabin on the roof, smokestacks, crane
    for x in range(30, 42):
        for z in range(6, Wd - 6):
            for y in range(HY1 + 1, HY1 + 6):
                edge = x in (30, 41) or z in (6, Wd - 7) or y == HY1 + 5
                b = (RUST if y != HY1 + 3 else GYGLASS) if edge else AIR
                if edge and x == 41 and y in (HY1 + 2, HY1 + 3):
                    b = GYGLASS
                put(x, y, z, b)
    put(36, HY1 + 4, 11, HLANTERN)
    for (x, z) in ((8, 8), (8, 13)):
        for y in range(HY1 + 1, HY1 + 13):
            for (dx, dz) in ((0, 0), (1, 0), (0, 1), (1, 1)):
                put(x + dx, y, z + dz, PBB if y % 4 else BCON)
    for k in range(14):                                     # the crane boom, snapped and drooping
        put(18 + k, HY1 + 2 + min(k, 6) - max(0, k - 8), 11, IRON if k % 3 == 0 else BARS)
    for y in range(HY1 + 1, HY1 + 3):
        put(18, y, 11, IRON)
    # the rear ramp, lowered to the ground
    for z in range(8, 14):
        for k in range(5):
            put(1 - k, HY0 - k + 1, z, RUST)
    for z in range(8, 14):
        for y in range(HY0 + 1, HY0 + 5):
            put(2, y, z, AIR)
    # tip it nose-down and set it into a ploughed trench
    rot = rotate_voxels(src, (L // 2, y0, Wd // 2), 10, 'x')
    S = Site((64, 44, 48), 16100)
    g, rnd = S.gy, S.rnd
    ox, oz = 6, 13
    lo = min(k[1] for k in rot)
    dy = (g - 2) - lo
    boxes = []
    for (x, y, z), b in sorted(rot.items()):
        X, Y, Z_ = x + ox, y + dy, z + oz
        if not S.inb(X, Y, Z_) or Y < 1:
            continue
        if b == 'CHEST':
            if any(abs(X - p[0]) + abs(Y - p[1]) + abs(Z_ - p[2]) <= 2 for p in boxes):
                S.set(X, Y, Z_, BARREL)            # the tilt can smear one strongbox over two cells
            else:
                boxes.append((X, Y, Z_))
                S.chest(X, Y, Z_, 'east', 'scar_wreck')
        else:
            S.set(X, Y, Z_, b)
    # the trench and the spoil heaped round the nose
    for x in range(4, 62):
        for z in range(8, 40):
            if (x, g, z) in S.G.b:
                continue
            t = (x - 4) / 58.0
            if 10 <= z <= 37 and rnd.random() < 0.7:
                S.set(x, g, z, wpick(rnd, [(GRAVEL, 3), (CDIRT, 2), (SBASALT, 1)]))
    for (cx, cz, r, h) in ((58, 18, 4.0, 4), (58, 30, 4.5, 5), (61, 24, 3.5, 6), (30, 6, 3.0, 2), (30, 42, 3.0, 2)):
        mound(S, cx, cz, r, h, seed=16102)
    for (x, z, s) in ((14, 4, 5), (48, 44, 4), (2, 30, 4)):
        crystal_cluster(S, x, z, s, rnd)
    puddle(S, 22, 43, 2.0, 16103)
    for x0_, z0_ in ((44, 3), (12, 42)):
        car(S, x0_, z0_, 'x', rnd)
    S.extra['spot'] = (2, g + 1, 24)
    S.extra['hot'] = [(17, g + 10, 24, 9)]
    S.guard_auto(24, 24, 'fission_mite', ymax=g + 16)
    S.guard_auto(4, 4, 'scrap_walker')
    S.guard_auto(50, 6, 'glowmaw_stalker')
    return S


# ===================================================================== SCATTER: bigger land
def build_mesa():
    """a flat-topped scarstone mesa 20 blocks high: banded cliffs, eroded spurs, a switchback ramp cut up its
    south face and a ruined watch post with a crystal grove on top"""
    S = Site((64, 40, 64), 17100)
    g, rnd = S.gy, S.rnd
    cx, cz = 33, 31
    H = 20
    tops = {}
    for x in range(64):
        for z in range(64):
            a, b = abs(x + 0.5 - cx) / 24.0, abs(z + 0.5 - cz) / 21.0
            d = (a ** 2.6 + b ** 2.6) ** (1 / 2.6) - 0.16 * fbm(17101, x, z, 9)
            if d >= 1.18:
                continue
            h = H if d < 1.0 else int(H * (1 - (d - 1.0) / 0.18) ** 1.4)
            h -= int(max(0.0, fbm(17102, x, z, 5) - 0.25) * 10)
            if h <= 0:
                continue
            for y in range(g + 1, g + h + 1):
                band = (y + int(2 * fbm(17103, x, z, 12))) // 3
                b = [STONE, TUFFB, STONE, SBASALT, BRICK, STONE, mc('basalt[pillar_axis=y]')][band % 7]
                if rnd.random() < 0.05:
                    b = CBRICK
                S.set(x, y, z, b)
            S.set(x, g + h, z, SOIL if h > H - 3 else wpick(rnd, [(GRAVEL, 1), (CDIRT, 1), (SOIL, 2)]))
            tops[(x, z)] = g + h
            S.H[(x, z)] = g + h
    # a switchback ramp up the south face
    y = g + 1
    x, z, dx = 14, 50, 1
    k = 0
    while y < g + H and k < 400:
        if tops.get((x, z), 0) > y:
            for zz in (z, z - 1):
                S.set(x, y, zz, wpick(rnd, [(COBBLE, 2), (STONE, 1)]))
                for hy in (1, 2, 3):
                    S.set(x, y + hy, zz, AIR)
        else:
            for zz in (z, z - 1):
                S.set(x, y, zz, wpick(rnd, [(COBBLE, 2), (STONE, 1)]))
                for yy in range(g + 1, y):
                    S.put(x, yy, zz, STONE)
        k += 1
        if k % 2 == 0:
            y += 1
        x += dx
        if not 14 <= x <= 52:
            dx = -dx
            x += dx
            z -= 3
    # the watch post on top
    top = g + H
    for x in range(27, 37):
        for z in range(23, 31):
            edge = x in (27, 36) or z in (23, 30)
            S.set(x, top, z, SPLANKS)
            for y in range(top + 1, top + 4):
                S.set(x, y, z, (RUST if rnd.random() > 0.25 else AIR) if edge else AIR)
            if edge and (x + z) % 3 == 0:
                S.set(x, top + 4, z, RUST)
    for y in range(top + 1, top + 4):
        S.set(31, y, 30, AIR)
        S.set(32, y, 30, AIR)
    S.chest(28, top + 1, 24, 'south', 'scar_rare')
    S.set(35, top + 1, 24, CAMPFIRE)
    S.set(29, top + 1, 29, BARREL)
    for (x, z, s) in ((16, 22, 5), (48, 34, 6), (40, 16, 4)):
        if tops.get((x, z)) == top:
            crystal_cluster(S, x, z, s, rnd)
    for (x, z) in ((20, 34), (44, 24)):
        if tops.get((x, z)) == top:
            dead_tree(S, x, z, rnd)
    S.extra['geysers'] = [(56, g, 52)]
    for dx_ in (-1, 0, 1):
        for dz_ in (-1, 0, 1):
            S.set(56 + dx_, g, 52 + dz_, SBASALT if (dx_, dz_) != (0, 0) else CRYSTAL)
    S.set(56, g + 1, 52, AIR)
    S.guard_auto(31, 27, 'glowmaw_stalker', ymax=top + 2)
    return S


def build_crater():
    """an impact crater: a rubble rim, a bowl blown down through the ashen soil, a sludge pool and a big fission
    crystal at the heart, a half-buried capsule with a strongbox"""
    S = Site((64, 30, 64), 17200)
    g, rnd = S.gy, S.rnd
    cx, cz = 32, 32
    for x in range(64):
        for z in range(64):
            d = math.hypot(x + 0.5 - cx, z + 0.5 - cz) * (1 + 0.12 * fbm(17201, x, z, 6))
            if d < 22:
                depth = int(5 * (1 - (d / 22) ** 2))
                for y in range(g - depth + 1, g + 1):
                    S.set(x, y, z, AIR)
                S.set(x, g - depth, z, wpick(rnd, [(SBASALT, 3), (GRAVEL, 2), (CDIRT, 2), (BLACKSTONE, 1)]))
                S.H[(x, z)] = g - depth
            elif d < 30:
                hh = int(3.5 * math.sin((d - 22) / 8 * math.pi))
                for y in range(g + 1, g + hh + 1):
                    S.set(x, y, z, wpick(rnd, [(STONE, 3), (GRAVEL, 2), (CBRICK, 1), (SBASALT, 1)]))
                S.H[(x, z)] = g + hh
    puddle(S, cx + 0.5, cz + 0.5, 6.5, 17202, crust=True)
    crystal_cluster(S, cx, cz, 12, rnd, ground=False)
    for k in range(9):
        a = k * math.tau / 9 + 0.4
        x, z = int(cx + math.cos(a) * 14), int(cz + math.sin(a) * 14)
        crystal_cluster(S, x, z, rnd.randint(3, 6), rnd, ground=False)
    # the capsule: a black-and-yellow pod half sunk in the bowl
    px, pz = 42, 22
    t = S.top(px, pz)
    for dx in range(-3, 4):
        for dz in range(-2, 3):
            for dy in range(0, 5):
                r = math.sqrt((dx / 3.4) ** 2 + (dz / 2.4) ** 2 + ((dy - 1.5) / 2.6) ** 2)
                if r <= 1.0:
                    b = (BCON if (dx + dy) % 3 else OCHRE) if r > 0.68 else AIR
                    S.set(px + dx, t + dy, pz + dz, b)
    S.set(px, t, pz, PDEEP)
    S.set(px - 1, t, pz, PDEEP)
    S.chest(px, t + 1, pz, 'west', 'scar_rare')
    for y in range(t + 1, t + 3):
        S.set(px + 3, y, pz, AIR)
    S.extra['hot'] = [(cx, g - 3, cz, 12)]
    S.guard_auto(cx + 8, cz + 6, 'fission_mite', ymax=g + 1)
    S.guard_auto(cx - 9, cz - 4, 'sludge_bloater', ymax=g + 1)
    return S


def build_city_block():
    """a ruined city block: three broken towers round a cracked plaza, a crossroads with wrecked cars"""
    S = Site((64, 70, 64), 17300)
    g, rnd = S.gy, S.rnd
    road(S, 0, 28, 63, 35, 'x', rnd)
    road(S, 28, 0, 35, 63, 'z', rnd)
    skyscraper(S, 4, 4, 18, 16, 54, 17301, cut=(0.5, 0.1), chest='scar_common', crystals=7)
    skyscraper(S, 42, 6, 14, 14, 40, 17302, lean=('x', 16), crystals=6)
    skyscraper(S, 6, 42, 16, 14, 30, 17303, cut=(0.0, 0.6), crystals=5, chest='scar_rare')
    for x in range(40, 60):
        for z in range(40, 60):
            S.set(x, g, z, PANDESITE if (x + z) % 4 else CSBRICK)
    for (x, z) in ((44, 44), (55, 55), (44, 55), (55, 44)):
        dead_tree(S, x, z, rnd)
    crystal_cluster(S, 50, 50, 7, rnd)
    for (x, z, ax) in ((8, 30, 'x'), (20, 33, 'x'), (30, 10, 'z'), (33, 50, 'z'), (50, 29, 'x')):
        car(S, x, z, ax, rnd)
    for (x, z) in ((26, 26), (37, 26), (26, 37), (37, 37)):
        lamp(S, x, z, 3)
    for (x0, z0, ax, L_) in ((40, 40, 'x', 10), (40, 40, 'z', 8), (59, 50, 'z', 9)):
        wall_fragment(S, x0, z0, ax, L_, 5, rnd, seed=17304)
    S.guard_auto(31, 46, 'scrap_walker')
    S.guard_auto(46, 31, 'glowmaw_stalker')
    return S


def build_geyser_field():
    """cracked basalt flats round five glowing geysers: crusted cones with a hot vent in the middle"""
    S = Site((48, 24, 48), 17400)
    g, rnd = S.gy, S.rnd
    for x in range(48):
        for z in range(48):
            n = fbm(17401, x, z, 5)
            if math.hypot(x - 24, z - 24) < 22:
                S.set(x, g, z, SBASALT if n > 0.1 else (BASALT if n > -0.2 else CALCITE))
    vents = [(12, 12), (35, 10), (24, 25), (10, 36), (37, 37)]
    for (vx, vz) in vents:
        r = rnd.uniform(2.5, 3.6)
        for x in range(vx - 5, vx + 6):
            for z in range(vz - 5, vz + 6):
                d = math.hypot(x - vx, z - vz)
                if d < r:
                    h = int(2.5 * (1 - d / r)) + 1
                    for y in range(g + 1, g + h + 1):
                        S.set(x, y, z, CALCITE if y == g + h else wpick(rnd, [(SBASALT, 2), (CALCITE, 1)]))
                elif d < r + 1.5 and rnd.random() < 0.5:
                    S.set(x, g, z, wpick(rnd, [(CALCITE, 2), (LCON, 1), (SLUDGE, 0.4)]))
        top = g + 3
        for y in range(g, top + 1):
            S.set(vx, y, vz, AIR)
        S.set(vx, g - 1, vz, VERDANT)
        S.set(vx, g - 2, vz, CRYSTAL)
    for (x, z) in ((5, 22), (42, 24), (24, 5)):
        crystal_cluster(S, x, z, 4, rnd)
    S.chest(30, g + 1, 16, 'south', 'scar_common')
    S.extra['geysers'] = [(vx, g - 1, vz) for (vx, vz) in vents]
    S.guard_auto(20, 30, 'sludge_bloater')
    return S


# ===================================================================== ASSEMBLY (called by gen_scar)
SCATTER4 = [('scar_mesa', 2), ('scar_crater', 2), ('scar_city_block', 2), ('scar_geyser_field', 3)]
TILED = ('reactor_spire_',)
NPCS = {'outpost_warden', 'medic', 'scrapwright', 'stormwatch'}
MOBS = {'glowmaw_stalker', 'sludge_bloater', 'scrap_walker', 'fission_mite'}
LOOTS = {'scar_spire', 'scar_wreck'}


def sites_v4():
    """name -> Site for every single-tile v4 structure, plus the tiled spire (tiles, meta, site)"""
    sites = {'lastlight_east': build_ward_east(), 'lastlight_west': build_ward_west(),
             'lastlight_north': build_ward_north(), 'crawler_wreck': build_crawler_wreck(),
             'scar_mesa': build_mesa(), 'scar_crater': build_crater(), 'scar_city_block': build_city_block(),
             'scar_geyser_field': build_geyser_field()}
    spire = build_reactor_spire()
    tiles, metas = split_site(spire, SPIRE_TILES)
    return sites, tiles, metas, spire
