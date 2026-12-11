"""THE SOULSPIRE EXPANSE - the structures of the fifth realm (a sky realm of haunted floating isles).

Everything hangs over the void at the same walking height: the arrival isle, the causeways and the citadel town
stand at world y 80 (feet at 81); a grand stair climbs to the Throne Hall, whose floor is at y 99 (feet at 100).

  soul_arrival        (-24, 52, -24) 48 x 48 x 48   the arrival isle: Soul Gateway home, a plaza, the first Soul Well
  soul_causeway_0..2  three tiles of the long causeway south (x -4..4), parapets, banners, lanterns, arches
                      (tile 1 is 64 wide: spurs west to Lanternreach and east to the galleon dock;
                       tile 2 carries a Soul Well shrine)
  soul_galleon        (32, 60, 90)  24 x 48 x 64   the Soul Galleon: an airship moored at the dock
  soul_village        (-96, 52, 88) 64 x 48 x 64   Lanternreach, the refuge of the lamp-keepers (a safe zone)
  soul_town_w / _e    (-64 / 0, 52, 216) 64 x 96 x 64   the Citadel: a gate ward of ruined spire towers round an
                      avenue that ends in the grand stair
  soul_throne_nw..se  four 64 x 96 x 64 tiles round (0, 344): the roofless Throne Hall (arena radius 44), twelve
                      colossal pillars, soulfalls, four Soul Wells and the throne dais on the south side
  soul_isle_0..3, soul_cloud_0..1   scattered round explorers by realm.js (registerRealm)

build() -> (S: name -> Grid, META: name -> {chests, villagers, npcs, guards, wells, spot}).
Structure-local positions in META; soulspire.js turns them into world positions with the site origins."""
import math, random
import gen_world
from gen_world import Grid, fbm

mc = lambda n: 'minecraft:' + n
BS, PBS, PBB, CPBB, GILD = (mc('blackstone'), mc('polished_blackstone'), mc('polished_blackstone_bricks'),
                            mc('cracked_polished_blackstone_bricks'), mc('gilded_blackstone'))
BAS, PBAS, SBAS = mc('basalt[pillar_axis=y]'), mc('polished_basalt[pillar_axis=y]'), mc('smooth_basalt')
SSAND, SSOIL, SFIRE = mc('soul_sand'), mc('soul_soil'), mc('soul_fire')
SLANT_H, SLANT = mc('soul_lantern[hanging=true]'), mc('soul_lantern')
SCAMP = mc('soul_campfire')
CHAIN_Y, CHAIN_X, CHAIN_Z = mc('chain[pillar_axis=y]'), mc('chain[pillar_axis=x]'), mc('chain[pillar_axis=z]')
BONE = mc('bone_block[pillar_axis=y]')
PWOOL, BWOOL, GWOOL = mc('purple_wool'), mc('black_wool'), mc('gray_wool')
PGLASS, BGLASS = mc('purple_stained_glass'), mc('black_stained_glass')
OBS, CRY, AMETHYST = mc('obsidian'), mc('crying_obsidian'), mc('amethyst_block')
CSTEM, WART_BLOCK, SHROOM = mc('crimson_stem[pillar_axis=y]'), mc('nether_wart_block'), mc('shroomlight')
WART = mc('nether_wart[age=3]')
DOAK = mc('dark_oak_planks')
TORCH = mc('soul_torch[torch_facing_direction=top]')
IRONB = mc('iron_bars')
SST, SBR, STL, SCH = 'soulspire_stone', 'soulspire_bricks', 'soulspire_tiles', 'chiseled_soulspire'
TURF, LOAM, ALOG, APL, ALEAF = 'ashen_turf', 'ashen_loam', 'ashwood_log', 'ashwood_planks', 'ashwood_leaves'
ORE, WELL, FALL, PORTAL, CLOUD = 'soul_ember_ore', 'soul_well', 'soulfall', 'soul_portal', 'ash_mist_cloud'

THEME = dict(top=TURF, soil=LOAM, stone=SST, ore=ORE, crystal=BAS, log=ALOG, leaves=ALEAF, brick=SBR, fancy=SCH,
             polished=STL, cloud=CLOUD, cloud2=CLOUD)

WALK = 28                 # local y of the walkway top blocks for every tile placed at world y 52 (world 80)


def chest(face):
    return mc(f'chest[minecraft:cardinal_direction={face}]')


# ================================================================================================ helpers
def box(G, x0, y0, z0, x1, y1, z1, b, force=True):
    for x in range(min(x0, x1), max(x0, x1) + 1):
        for y in range(min(y0, y1), max(y0, y1) + 1):
            for z in range(min(z0, z1), max(z0, z1) + 1):
                G.set(x, y, z, b, force)


def clear(G, x0, y0, z0, x1, y1, z1):
    for x in range(min(x0, x1), max(x0, x1) + 1):
        for y in range(min(y0, y1), max(y0, y1) + 1):
            for z in range(min(z0, z1), max(z0, z1) + 1):
                G.b.pop((x, y, z), None)


def rock_under(G, cx, cz, top, R, depth, seed, rx=None, rz=None, ore=0.03, drip=True):
    """an inverted mountain under a flat top (top row excluded): stone, ore seams, basalt drips"""
    rnd = random.Random(seed)
    sx, sy, sz = G.size
    rx = rx or R
    rz = rz or R
    for x in range(max(0, int(cx - rx - 6)), min(sx, int(cx + rx + 7))):
        for z in range(max(0, int(cz - rz - 6)), min(sz, int(cz + rz + 7))):
            d = math.hypot((x - cx) / rx, (z - cz) / rz)
            r = 1 + 0.22 * fbm(seed, x, z, 12)
            if d > r:
                continue
            k = 1 - d / r
            bot = top - 1 - int(depth * (k ** 0.8) * (0.6 + 0.4 * (fbm(seed + 5, x, z, 7) + 1) / 2))
            for y in range(max(0, bot), top):
                b = SST
                if y > top - 3:
                    b = LOAM
                elif rnd.random() < ore:
                    b = ORE
                elif rnd.random() < 0.08:
                    b = BS
                G.set(x, y, z, b, force=False)
            if drip and rnd.random() < 0.05 and bot > 3:
                for k2 in range(rnd.randint(2, 6)):
                    G.set(x, bot - 1 - k2, z, BAS, force=False)


def isle_top(G, cx, cz, top, R, seed, rx=None, rz=None, soul=0.12):
    """the walking surface of a flat isle: ashen turf with soul-soil and soul-sand patches"""
    rx = rx or R
    rz = rz or R
    tops = {}
    sx, sy, sz = G.size
    for x in range(max(0, int(cx - rx - 6)), min(sx, int(cx + rx + 7))):
        for z in range(max(0, int(cz - rz - 6)), min(sz, int(cz + rz + 7))):
            d = math.hypot((x - cx) / rx, (z - cz) / rz)
            if d > 1 + 0.22 * fbm(seed, x, z, 12):
                continue
            n = fbm(seed + 21, x, z, 8)
            b = TURF
            if n > 1 - soul * 2:
                b = SSOIL if fbm(seed + 3, x, z, 3) > 0 else SSAND
            G.set(x, top, z, b, force=False)
            tops[(x, z)] = top
    return tops


def ashen_tree(G, x, y, z, rnd):
    """a gaunt ash tree: a leaning, forking trunk with sparse pale crowns and a few hanging soul lanterns"""
    h = rnd.randint(6, 10)
    lx, lz = rnd.choice([(1, 0), (-1, 0), (0, 1), (0, -1)])
    px, pz = x, z
    for k in range(h):
        if k in (h // 3, 2 * h // 3):
            px += lx
            pz += lz
        G.set(px, y + k, pz, ALOG)
    crowns = [(px, y + h, pz)]
    # two forks
    for sgn in (1, -1):
        bx, bz = px, pz
        fy = y + h - 2 - rnd.randint(0, 2)
        dx, dz = (lz * sgn, lx * sgn) if lx or lz else (sgn, 0)
        for k in range(rnd.randint(2, 4)):
            bx += dx
            bz += dz
            G.set(bx, fy + k // 2, bz, ALOG, force=False)
        crowns.append((bx, fy + 2, bz))
    for cx, cy, cz in crowns:
        for dx in range(-2, 3):
            for dy in range(-1, 2):
                for dz in range(-2, 3):
                    dd = dx * dx / 4.5 + dy * dy / 2.0 + dz * dz / 4.5
                    if dd < 1 and rnd.random() < 0.7:
                        G.set(cx + dx, cy + dy, cz + dz, ALEAF, force=False)
        if rnd.random() < 0.5:
            G.set(cx + rnd.choice((-2, 2)), cy - 2, cz, SLANT_H, force=False)


def crimson_tree(G, x, y, z, rnd):
    h = rnd.randint(5, 8)
    for k in range(h):
        G.set(x, y + k, z, CSTEM)
    top = y + h
    for dx in range(-3, 4):
        for dy in range(-2, 2):
            for dz in range(-3, 4):
                dd = dx * dx / 9 + dy * dy / 3 + dz * dz / 9
                if dd < 1 and rnd.random() < 0.85:
                    G.set(x + dx, top + dy, z + dz, SHROOM if rnd.random() < 0.06 else WART_BLOCK, force=False)
    for _ in range(4):
        dx, dz = rnd.randint(-3, 3), rnd.randint(-3, 3)
        for k in range(rnd.randint(1, 3)):
            G.set(x + dx, top - 2 - k, z + dz, WART_BLOCK, force=False)


def bone_ribs(G, x, y, z, rnd, along='x', n=5):
    """the bleached ribcage of something vast, half sunk into the ground"""
    span = rnd.randint(5, 7)
    for i in range(n):
        o = i * 3
        for s in (-1, 1):
            for k in range(span + 2):
                a = k / (span + 1) * math.pi * 0.5
                h = int(round(math.sin(a) * (span + 1)))
                w = int(round((1 - math.cos(a)) * span * 0.6 + 1))
                if along == 'x':
                    G.set(x + o, y + h, z + s * w, BONE, force=False)
                else:
                    G.set(x + s * w, y + h, z + o, BONE, force=False)
    for i in range(n * 3 - 2):
        if along == 'x':
            G.set(x + i, y + span + 1, z, BONE, force=False)
        else:
            G.set(x, y + span + 1, z + i, BONE, force=False)


def soul_fires(G, tops, rnd, n):
    keys = [k for k, v in tops.items() if G.get(k[0], v, k[1]) in (SSOIL, SSAND)]
    rnd.shuffle(keys)
    for (x, z) in keys[:n]:
        y = tops[(x, z)]
        G.set(x, y, z, SSOIL)
        if G.get(x, y + 1, z) is None:
            G.set(x, y + 1, z, SFIRE)


def banner(G, x, y, z, length, along='x', crest=True):
    """a black-and-violet hanging banner, 3 wide, top at y (hangs down `length`), lying in the x or z plane"""
    for k in range(length):
        for i in (-1, 0, 1):
            edge = i != 0
            b = BWOOL if edge or k == 0 else PWOOL
            if crest and i == 0 and k in (2, 3):
                b = GWOOL if k == 2 else BWOOL
            if k == length - 1 and i != 0:
                continue                                 # the swallow-tail cut
            if along == 'x':
                G.set(x + i, y - k, z, b)
            else:
                G.set(x, y - k, z + i, b)


def lantern_post(G, x, y, z, h=4, arm=(1, 0)):
    """a blackstone post with an arm and a hanging soul lantern (y = the block above the floor)"""
    for k in range(h):
        G.set(x, y + k, z, PBB if k < h - 1 else SCH)
    ax, az = arm
    G.set(x + ax, y + h - 1, z + az, PBS)
    G.set(x + ax, y + h - 2, z + az, SLANT_H)


def soul_well(G, x, y, z, meta, big=False):
    """a Soul Well: a ring of bricks round the glowing well core at floor height y (stand on the core);
    lantern posts at the corners. Records the core in meta['wells']."""
    r = 2 if big else 1
    for dx in range(-r - 1, r + 2):
        for dz in range(-r - 1, r + 2):
            G.set(x + dx, y, z + dz, STL)
    for dx in range(-r, r + 1):
        for dz in range(-r, r + 1):
            G.set(x + dx, y, z + dz, WELL if max(abs(dx), abs(dz)) < r or r == 1 and dx == 0 and dz == 0 else SCH)
    if not big:
        G.set(x, y, z, WELL)
    for dx, dz in ((-r - 1, -r - 1), (r + 1, -r - 1), (-r - 1, r + 1), (r + 1, r + 1)):
        G.set(x + dx, y + 1, z + dz, PBB)
        G.set(x + dx, y + 2, z + dz, SLANT)
    meta.setdefault('wells', []).append((x, y + 1, z))


def gateway(G, x0, y0, z0, axis='x'):
    """the Soul Gateway home: a 6 x 7 frame round a 4 x 5 sheet (x0, y0, z0 = the frame's lower corner)"""
    for i in range(6):
        for j in range(7):
            edge = i in (0, 5) or j in (0, 6)
            if edge:
                b = SCH if (i in (0, 5) and j in (0, 6)) or (j == 6 and i in (2, 3)) else SBR
            else:
                b = PORTAL
            if axis == 'x':
                G.set(x0 + i, y0 + j, z0, b)
            else:
                G.set(x0, y0 + j, z0 + i, b)
    # crown spikes over the frame
    for i, h in ((1, 1), (2, 2), (3, 2), (4, 1)):
        for k in range(h):
            if axis == 'x':
                G.set(x0 + i, y0 + 7 + k, z0, BS if k < h - 1 else SCH)
            else:
                G.set(x0, y0 + 7 + k, z0 + i, BS if k < h - 1 else SCH)


def spire_tower(G, cx, cz, y0, tiers, rnd, meta=None, table=None, ruined=0):
    """an End-city-like tower: stacked square tiers that step in, each with an overhanging eave of tiles, violet
    windows, banners hanging off the eaves; a needle spire with a soul lantern on top (or a broken crown)"""
    y = y0
    w = tiers[0][0]
    for ti, (half, hgt) in enumerate(tiers):
        if ruined and ti >= len(tiers) - ruined:
            # broken tier: ragged stumps of the walls
            for x in range(cx - half, cx + half + 1):
                for z in range(cz - half, cz + half + 1):
                    if max(abs(x - cx), abs(z - cz)) == half:
                        for k in range(rnd.randint(0, hgt // 2)):
                            G.set(x, y + k, z, CPBB if rnd.random() < 0.5 else SBR)
            # rubble at the foot
            for _ in range(10):
                rx, rz = cx + rnd.randint(-half - 4, half + 4), cz + rnd.randint(-half - 4, half + 4)
                G.set(rx, y0, rz, CPBB, force=False)
            return y
        for x in range(cx - half, cx + half + 1):
            for z in range(cz - half, cz + half + 1):
                edge = max(abs(x - cx), abs(z - cz)) == half
                G.set(x, y, z, STL)                                   # floor
                for k in range(1, hgt):
                    if edge:
                        corner = abs(x - cx) == half and abs(z - cz) == half
                        win = not corner and (x - cx + z - cz) % 4 == 0 and 2 <= k <= hgt - 3
                        G.set(x, y + k, z, PBAS if corner else (PGLASS if win else SBR))
                    else:
                        G.b.pop((x, y + k, z), None)
        # eave: a ring of tiles one wider, then the next tier's floor
        for x in range(cx - half - 1, cx + half + 2):
            for z in range(cz - half - 1, cz + half + 2):
                if max(abs(x - cx), abs(z - cz)) == half + 1:
                    G.set(x, y + hgt - 1, z, STL)
                    if (x + z) % 2 == 0:
                        G.set(x, y + hgt, z, PBB)
        for s, (dx, dz) in enumerate(((0, -1), (0, 1), (-1, 0), (1, 0))):
            bx, bz = cx + dx * (half + 1), cz + dz * (half + 1)
            if hgt > 6:
                banner(G, bx, y + hgt - 2, bz, min(5, hgt - 3), 'x' if dz else 'z')
        if meta is not None and table and ti == 0:
            G.set(cx, y + 1, cz + half - 1, chest('north'))
            meta.setdefault('chests', []).append((cx, y + 1, cz + half - 1, table))
        # a door in the first tier (north face)
        if ti == 0:
            for k in (1, 2, 3):
                G.b.pop((cx, y + k, cz - half), None)
        G.set(cx, y + hgt - 2, cz, SLANT_H)
        y += hgt
    # the needle
    for k in range(6):
        G.set(cx, y + k, cz, SBR if k < 3 else (PBAS if k < 5 else SCH))
    for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        G.set(cx + dx, y, cz + dz, PBB)
        G.set(cx + dx, y + 1, cz + dz, SLANT)
    G.set(cx, y + 6, cz, SLANT)
    return y + 7


# ================================================================================================ arrival isle
def arrival():
    G = Grid((48, 48, 48))
    M = {}
    c = 24
    rock_under(G, c, c, WALK, 19, 26, 501, ore=0.03)
    tops = isle_top(G, c, c, WALK, 19, 501, soul=0.1)
    rnd = random.Random(502)
    # the plaza: a disc of tiles round the spot (local 24.5, 27.5) with a chiseled ring
    for x in range(48):
        for z in range(48):
            d = math.hypot(x - 24, z - 24)
            if d <= 8:
                G.set(x, WALK, z, SCH if 6.5 < d <= 7.4 else (STL if (x + z) % 2 else PBB))
    # the path south to the causeway head (world x -4..4 = local 20..28)
    for z in range(30, 48):
        for x in range(20, 29):
            G.set(x, WALK, z, STL if 21 <= x <= 27 else PBB)
            for y in range(WALK - 3, WALK):
                G.set(x, y, z, SBR)
        for x in (20, 28):
            G.set(x, WALK + 1, z, PBB if z % 4 else SCH)
    # the Soul Gateway home on the north side, facing south (the sheet spans x 22..25)
    gateway(G, 21, WALK + 1, 12)
    for x in range(19, 31):
        for z in range(10, 15):
            G.set(x, WALK, z, PBB)
    for x in (19, 30):
        lantern_post(G, x, WALK + 1, 13, 5, (0, 1))
    banner(G, 20, WALK + 9, 12, 6, 'x', False)
    banner(G, 29, WALK + 9, 12, 6, 'x', False)
    # the first Soul Well, east of the plaza
    soul_well(G, 34, WALK, 24, M)
    # lantern posts round the plaza
    for a in range(0, 360, 60):
        x = int(round(24 + math.sin(math.radians(a)) * 10))
        z = int(round(24 + math.cos(math.radians(a)) * 10))
        if G.get(x, WALK, z) and abs(x - 34) > 3:
            lantern_post(G, x, WALK + 1, z, 4, (1 if x < 24 else -1, 0))
    # a few ashen trees and a bone outcrop on the rim
    for (x, z) in ((10, 30), (38, 36), (12, 16)):
        if (x, z) in tops:
            ashen_tree(G, x, WALK + 1, z, rnd)
    bone_ribs(G, 33, WALK - 1, 9, rnd, 'x', 3)
    soul_fires(G, tops, rnd, 6)
    M['spot'] = (24.5, WALK + 1, 27.5)
    return G, M


# ================================================================================================ causeway
def causeway_tile(width, seed, shrine=False, spurs=False):
    """64 long along z; the deck (world x -4..4) runs down the middle of the tile"""
    G = Grid((width, 40, 64))
    M = {}
    rnd = random.Random(seed)
    m = width // 2                       # local x of world x 0
    x0, x1 = m - 4, m + 4

    def deck(xa, xb, za, zb, rail=True):
        for x in range(xa, xb + 1):
            for z in range(za, zb + 1):
                edge = x in (xa, xb)
                G.set(x, WALK, z, PBB if edge else (STL if (z // 4 + x) % 3 else SBR))
                G.set(x, WALK - 1, z, SBR)
                if rail and edge:
                    G.set(x, WALK + 1, z, PBB if z % 8 else SCH)
    deck(x0, x1, 0, 63)
    # arches: every 16 blocks a pier drops into the void, with an arch between the piers
    for zc in (8, 24, 40, 56):
        for x in range(x0 + 1, x1):
            for y in range(4, WALK - 1):
                G.set(x, y, zc, SBR if y > 6 else BS)
        for x in (x0 + 1, x1 - 1):
            for z in range(zc - 1, zc + 2):
                for y in range(6, WALK - 1):
                    G.set(x, y, z, PBAS)
        for k in range(1, 8):
            a = k / 8 * math.pi
            yy = WALK - 2 - int(round(math.sin(a) * 5))
            for x in (x0 + 1, x1 - 1):
                G.set(x, yy, zc + k, SBR)
                G.set(x, yy, zc - k, SBR)
        # chains with lanterns swinging under the arches
        for z in (zc - 4, zc + 4):
            for y in range(WALK - 6, WALK - 1):
                G.set(m, y, z, CHAIN_Y)
            G.set(m, WALK - 7, z, SLANT_H)
        for y in range(0, 4):
            G.set(m, y, zc, BAS if y else SLANT_H)
    # parapet posts with lanterns and banners hanging off the outer face
    for z in range(4, 64, 8):
        for x, side in ((x0, -1), (x1, 1)):
            G.set(x, WALK + 1, z, PBB)
            G.set(x, WALK + 2, z, SCH)
            G.set(x, WALK + 3, z, SLANT)
            if z % 16 == 4:
                banner(G, x + side, WALK, z, 7, 'z')
    if shrine:
        # a Soul Well shrine: the deck widens to a little court with two bone obelisks
        zc = 30
        for x in range(m - 9, m + 10):
            for z in range(zc - 6, zc + 7):
                d = max(abs(x - m), abs(z - zc))
                if abs(x - m) > 4 or True:
                    G.set(x, WALK, z, STL if d < 6 else PBB)
                    G.set(x, WALK - 1, z, SBR)
        for x in range(m - 9, m + 10):
            for z in range(zc - 6, zc + 7):
                if abs(x - m) == 9 or abs(z - zc) == 6:
                    if abs(x - m) <= 4 and abs(z - zc) == 6:
                        continue                     # the deck runs through
                    G.set(x, WALK + 1, z, PBB if (x + z) % 3 else SCH)
        # clear the old deck rails inside the court
        for z in range(zc - 5, zc + 6):
            for x in (x0, x1):
                for y in range(WALK + 1, WALK + 4):
                    G.b.pop((x, y, z), None)
                G.set(x, WALK, z, STL)
        soul_well(G, m - 6, WALK, zc, M)
        soul_well(G, m + 6, WALK, zc, M)
        for sx in (-8, 8):
            for k in range(7):
                G.set(m + sx, WALK + 1 + k, zc, BONE if k < 6 else SCH)
            G.set(m + sx, WALK + 8, zc, SLANT)
        for y in range(WALK - 10, WALK - 1):
            for x in range(m - 6, m + 7):
                for z in range(zc - 4, zc + 5):
                    if math.hypot(x - m, (z - zc) * 1.4) < 6 - (WALK - 1 - y) * 0.5:
                        G.set(x, y, z, SST, force=False)
    if spurs:
        # west spur to Lanternreach (world z 112..120 = local 24..32) and east dock (world z 118..124)
        deck(0, x0, 24, 32)
        for x in range(1, x0):
            for z in (24, 32):
                G.set(x, WALK + 1, z, PBB if x % 6 else SCH)
            for y in range(WALK + 1, WALK + 3):
                pass
        for z in range(25, 32):
            G.b.pop((x0, WALK + 1, z), None)
            G.set(x0, WALK, z, STL)
        deck(x1, width - 1, 30, 36)
        for z in range(31, 36):
            G.b.pop((x1, WALK + 1, z), None)
            G.set(x1, WALK, z, STL)
        for x in range(x1 + 1, width):
            G.set(x, WALK + 1, 30, PBB if x % 6 else SCH)
            G.set(x, WALK + 1, 36, PBB if x % 6 else SCH)
        # piers under the spurs and a signpost of lanterns at each fork
        for x in (8, 20):
            for y in range(8, WALK - 1):
                G.set(x, y, 28, SBR)
        for x in (44, 56):
            for y in range(8, WALK - 1):
                G.set(x, y, 33, SBR)
        lantern_post(G, x0 - 1, WALK + 1, 23, 5, (0, 1))
        lantern_post(G, x1 + 1, WALK + 1, 37, 5, (0, -1))
        # the dock end: mooring posts with chains up to the galleon
        for z in (30, 36):
            for k in range(4):
                G.set(width - 2, WALK + 1 + k, z, PBB if k < 3 else SCH)
    return G, M


# ================================================================================================ galleon
def galleon():
    """the Soul Galleon: 64 long (bow to the south, +z), deck at local y 20 (world 80); ashwood and blackstone
    hull, two masts with black and violet sails, soul-fire engines astern, a bone ram and skull figurehead"""
    G = Grid((24, 48, 64))
    M = {}
    rnd = random.Random(611)
    cx = 13
    DECK = 20

    def half_w(z, y):
        """hull half-width at (z, y)"""
        t = z / 63
        bow = max(0.0, (t - 0.72) / 0.28)            # narrows to the bow
        stern = max(0.0, (0.06 - t) / 0.06)
        w = 7.0 * (1 - bow ** 1.6) - 1.5 * stern
        depth = (DECK - y) / 12.0                     # narrows to the keel
        return max(0.0, w * (1 - max(0.0, depth) ** 1.8))
    for z in range(2, 63):
        for y in range(8, DECK + 1):
            hw = half_w(z, y)
            if hw < 0.5:
                continue
            for x in range(int(cx - hw), int(cx + hw) + 1):
                outer = abs(x - cx) > hw - 1.2 or y == 8 + int(max(0, (z - 50) / 3))
                if y == DECK:
                    G.set(x, y, z, APL if not outer else DOAK)
                elif outer:
                    G.set(x, y, z, BS if y < 12 else (DOAK if (y // 2) % 2 else APL))
        # the hull lines: a gilded strake and a violet stripe
        hw = half_w(z, DECK - 3)
        if hw > 1:
            for x in (int(cx - hw), int(cx + hw)):
                G.set(x, DECK - 3, z, GILD if z % 6 == 0 else PWOOL)
    # rails
    for z in range(3, 62):
        hw = half_w(z, DECK)
        if hw < 1:
            continue
        for x in (int(cx - hw), int(cx + hw)):
            G.set(x, DECK + 1, z, mc('dark_oak_fence') if z % 5 else PBB)
    # quarterdeck and the captain's cabin astern (z 3..14)
    for z in range(3, 15):
        hw = half_w(z, DECK)
        for x in range(int(cx - hw) + 1, int(cx + hw)):
            for y in range(DECK + 1, DECK + 5):
                wall = z in (3, 14) or abs(x - cx) >= hw - 1.5
                if wall:
                    win = y == DECK + 2 and (x + z) % 3 == 0
                    G.set(x, y, z, PGLASS if win else DOAK)
            G.set(x, DECK + 5, z, APL)
    for k in (1, 2):
        G.b.pop((cx, DECK + k, 14), None)
    G.set(cx, DECK + 1, 5, chest('south'))
    M.setdefault('chests', []).append((cx, DECK + 1, 5, 'soul_galleon'))
    G.set(cx - 2, DECK + 4, 9, SLANT_H)
    # the hold chest below deck (reach it through a hatch)
    for x in range(cx - 1, cx + 2):
        G.b.pop((x, DECK, 30), None)
    G.set(cx, DECK - 1, 30, APL)
    for y in range(DECK - 4, DECK):
        for x in range(cx - 3, cx + 4):
            for z in range(26, 35):
                if G.get(x, y, z) and abs(x - cx) < 4:
                    G.b.pop((x, y, z), None)
    for x in range(cx - 3, cx + 4):
        for z in range(26, 35):
            G.set(x, DECK - 5, z, APL)
    G.set(cx + 2, DECK - 4, 32, chest('west'))
    M['chests'].append((cx + 2, DECK - 4, 32, 'soul_galleon'))
    G.set(cx, DECK - 2, 28, SLANT_H)
    # masts, yards and sails
    for mz, mh in ((24, 26), (44, 22)):
        for y in range(DECK + 1, DECK + mh):
            G.set(cx, y, mz, ALOG)
        G.set(cx, DECK + mh, mz, SLANT)
        for yard_y, span in ((DECK + mh - 3, 8), (DECK + mh - 12, 9)):
            for x in range(cx - span, cx + span + 1):
                G.set(x, yard_y, mz, ALOG if abs(x - cx) > 0 else ALOG)
            for x in range(cx - span + 1, cx + span):
                for k in range(1, 8):
                    if yard_y - k <= DECK + 2:
                        break
                    belly = 1 if 2 <= k <= 5 and abs(x - cx) < span - 2 else 0
                    G.set(x, yard_y - k, mz + belly, PWOOL if abs(x - cx) < 3 else BWOOL, force=False)
        # rigging chains down to the rails
        for s in (-1, 1):
            for k in range(1, 7):
                G.set(cx + s * (k + 1), DECK + mh - 3 - k * 2, mz - 2, CHAIN_Y, force=False)
    # the soul-fire engines astern
    for s in (-1, 1):
        ex = cx + s * 6
        for z in range(0, 4):
            G.set(ex, DECK - 2, z, PBB)
            G.set(ex, DECK - 1, z, PBB)
        G.set(ex, DECK - 2, 0, SCAMP)
        G.set(ex, DECK - 3, 1, SLANT_H)
    # bow: a bone ram and a skull figurehead with soul-fire eyes
    for z in range(58, 64):
        G.set(cx, 11 + (z - 58) // 2, z, BONE)
    for x in range(cx - 1, cx + 2):
        for y in range(DECK - 2, DECK + 1):
            G.set(x, y, 62, BONE)
    G.set(cx - 1, DECK - 1, 63, SLANT)
    G.set(cx + 1, DECK - 1, 63, SLANT)
    G.set(cx, DECK + 1, 61, BONE)
    G.set(cx, DECK + 2, 61, CHAIN_Y)
    # ashwood fins (the ship's 'oars') along both flanks
    for z in (20, 32, 44):
        for s in (-1, 1):
            hw = half_w(z, DECK - 4)
            for k in range(1, 5):
                G.set(int(cx + s * (hw + k)), DECK - 4 - k // 2, z, APL)
    # lanterns along the deck
    for z in range(10, 56, 9):
        for s in (-1, 1):
            hw = half_w(z, DECK)
            if hw > 2:
                G.set(int(cx + s * (hw - 1)), DECK + 1, z, TORCH)
    # the gangway port (west side, world z 120..122 = local 30..32) and a plank to the dock at x 0
    for z in range(30, 33):
        hw = half_w(z, DECK)
        for x in range(0, int(cx - hw) + 1):
            G.set(x, DECK, z, DOAK)
        G.b.pop((int(cx - hw), DECK + 1, z), None)
    # the crew: Ashbound marksmen on deck
    M['guards'] = [(cx, DECK + 1, 38, 'ashbound'), (cx - 3, DECK + 1, 20, 'ashbound'), (cx + 2, DECK + 6, 8, 'ashbound')]
    return G, M


# ================================================================================================ Lanternreach
def village():
    """Lanternreach: the lamp-keepers' refuge. Houses of ashwood on blackstone footings round a lantern square
    with a Soul Well, the Keeper's hall, an archive tower, a soul-sand garden of nether wart, market stalls."""
    G = Grid((64, 48, 64))
    M = {}
    rnd = random.Random(701)
    c = 32
    rock_under(G, c, c, WALK, 28, 26, 702, ore=0.02)
    tops = isle_top(G, c, c, WALK, 28, 702, soul=0.06)
    # the bridge east to the causeway spur (local z 26..30, x 50..63)
    for x in range(48, 64):
        for z in range(25, 32):
            G.set(x, WALK, z, DOAK if 26 <= z <= 30 else APL)
            if z in (25, 31):
                G.set(x, WALK + 1, z, mc('dark_oak_fence') if x % 4 else PBB)
        for z in (25, 31):
            if x % 8 == 0:
                G.set(x, WALK + 2, z, SLANT)
    # streets: a cross of tiles through the square
    for x in range(6, 58):
        for z in range(29, 36):
            if (x, z) in tops or 48 <= x:
                G.set(x, WALK, z, STL if 30 <= z <= 34 else PBB)
    for z in range(6, 58):
        for x in range(29, 36):
            if (x, z) in tops:
                G.set(x, WALK, z, STL if 30 <= x <= 34 else PBB)
    # the square and its well
    for x in range(24, 41):
        for z in range(24, 41):
            if math.hypot(x - 32, z - 32) < 8.5:
                G.set(x, WALK, z, STL if (x + z) % 2 else PBB)
    soul_well(G, 32, WALK, 32, M, big=True)
    for a in range(45, 360, 90):
        x = int(round(32 + math.sin(math.radians(a)) * 7))
        z = int(round(32 + math.cos(math.radians(a)) * 7))
        lantern_post(G, x, WALK + 1, z, 5, (0, 0))

    def house(x0, z0, w, d, door, h=5, roof=SBR, chest_table=None, prof=None):
        x1, z1 = x0 + w - 1, z0 + d - 1
        for x in range(x0, x1 + 1):
            for z in range(z0, z1 + 1):
                G.set(x, WALK, z, PBB)
                edge = x in (x0, x1) or z in (z0, z1)
                corner = x in (x0, x1) and z in (z0, z1)
                for y in range(WALK + 1, WALK + h):
                    if corner:
                        G.set(x, y, z, ALOG)
                    elif edge:
                        win = y == WALK + 2 and (x + z) % 3 == 1
                        G.set(x, y, z, PGLASS if win else APL)
                    else:
                        G.b.pop((x, y, z), None)
        # a stepped roof
        for k in range(0, min(w, d) // 2 + 1):
            for x in range(x0 - 1 + k, x1 + 2 - k):
                for z in range(z0 - 1 + k, z1 + 2 - k):
                    if x in (x0 - 1 + k, x1 + 1 - k) or z in (z0 - 1 + k, z1 + 1 - k):
                        G.set(x, WALK + h + k, z, roof if k % 2 == 0 else BS)
        dx, dz = door
        for y in (WALK + 1, WALK + 2):
            G.b.pop((dx, y, dz), None)
        G.set((x0 + x1) // 2, WALK + h - 1, (z0 + z1) // 2, SLANT_H)
        if chest_table:
            G.set(x0 + 1, WALK + 1, z0 + 1, chest('south'))
            M.setdefault('chests', []).append((x0 + 1, WALK + 1, z0 + 1, chest_table))
        if prof:
            M.setdefault('villagers', []).append(((x0 + x1) / 2, WALK + 1, (z0 + z1) / 2, prof))
    # the Keeper's hall (north of the square) and the houses
    house(25, 8, 15, 11, (32, 18), h=7, roof=SCH, chest_table='soul_village')
    M.setdefault('npcs', []).append((32.0, WALK + 1, 13.0, 'soul_keeper'))
    house(10, 22, 9, 7, (14, 28), prof='cleric')
    house(10, 38, 8, 8, (14, 38), prof='librarian', chest_table='soul_village')
    house(44, 38, 9, 7, (48, 38), prof='armorer')
    house(44, 14, 8, 8, (48, 21), prof='weaponsmith')
    house(26, 46, 13, 8, (32, 46), prof='cartographer')
    # the archive tower (south-west)
    tx, tz = 13, 52
    for y in range(WALK, WALK + 16):
        for x in range(tx - 3, tx + 4):
            for z in range(tz - 3, tz + 4):
                d = max(abs(x - tx), abs(z - tz))
                if d == 3:
                    G.set(x, y, z, SBR if (y - WALK) % 5 else SCH)
                elif y in (WALK, WALK + 8):
                    G.set(x, y, z, APL)
                else:
                    G.b.pop((x, y, z), None)
    for k in range(4):
        for x in range(tx - 3 + k, tx + 4 - k):
            for z in range(tz - 3 + k, tz + 4 - k):
                if max(abs(x - tx), abs(z - tz)) == 3 - k:
                    G.set(x, WALK + 16 + k, z, BS if k % 2 else SBR)
    G.set(tx, WALK + 20, tz, SLANT)
    for y in (WALK + 1, WALK + 2):
        G.b.pop((tx, y, tz - 3), None)
    G.set(tx + 2, WALK + 9, tz + 2, chest('west'))
    M['chests'].append((tx + 2, WALK + 9, tz + 2, 'soul_village'))
    M['npcs'].append((tx + 0.5, WALK + 1, tz + 0.5, 'soul_archivist'))
    for k in range(7):     # a ladder of blocks up to the reading room
        G.set(tx - 2, WALK + 1 + k, tz + 2, APL if k % 2 == 0 else None) if False else None
    for k in range(8):
        G.set(tx - 2 + (k % 2), WALK + 1 + k, tz + 2 - (k // 2) % 2, APL)
    # the wart garden (south-east): soul sand beds of nether wart behind a crimson fence
    for x in range(42, 56):
        for z in range(46, 56):
            edge = x in (42, 55) or z in (46, 55)
            if edge:
                G.set(x, WALK, z, PBB)
                G.set(x, WALK + 1, z, mc('crimson_fence'))
            else:
                G.set(x, WALK, z, SSAND)
                if (x - 42) % 3:
                    G.set(x, WALK + 1, z, WART)
    G.b.pop((48, WALK + 1, 46), None)
    M['villagers'].append((49.0, WALK + 1, 50.0, 'farmer'))
    # market stalls along the east street
    for i, z in enumerate((26, 38)):
        for x in range(38, 43):
            G.set(x, WALK + 1, z, DOAK if x in (38, 42) else (APL if i else DOAK))
            G.set(x, WALK + 4, z, PWOOL if (x + i) % 2 else BWOOL)
            for y in (WALK + 2, WALK + 3):
                if x in (38, 42):
                    G.set(x, y, z, mc('dark_oak_fence'))
    M['villagers'] += [(40.0, WALK + 1, 28.0, 'butcher'), (40.0, WALK + 1, 36.0, 'mason')]
    # ashen trees and lantern posts round the rim
    for (x, z) in ((8, 12), (54, 10), (6, 48), (20, 58), (56, 30)):
        if (x, z) in tops:
            ashen_tree(G, x, WALK + 1, z, rnd)
    for (x, z) in ((20, 31), (44, 33), (31, 20), (33, 44)):
        lantern_post(G, x, WALK + 1, z, 4, (0, 0))
    M['spot'] = (32.5, WALK + 1, 36.5)
    return G, M


# ================================================================================================ the Citadel
def town():
    """the Citadel's gate ward (128 x 64, split into _w and _e): a curtain wall with a great gate on the north
    (world z 216) where the causeway arrives, an avenue of statues, ruined spire towers and houses, and the
    grand stair (world z 240..279) that climbs nineteen steps to the Throne Hall floor (y 99)"""
    G = Grid((128, 96, 64))
    M = {}
    rnd = random.Random(801)
    C = 64                                   # local x of world 0
    rock_under(G, C, 32, WALK, 62, 30, 802, rx=64, rz=36, ore=0.03)
    for x in range(128):
        for z in range(64):
            if (x, WALK - 1, z) in G.b or math.hypot((x - C) / 64, (z - 32) / 36) < 1.0:
                G.set(x, WALK, z, BS if fbm(803, x, z, 6) > 0.35 else (STL if fbm(804, x, z, 9) > -0.1 else PBB))
    # the curtain wall (north edge) and the gatehouse
    for x in range(4, 124):
        for y in range(WALK + 1, WALK + 9):
            for z in (0, 1, 2):
                if C - 5 <= x <= C + 5 and y <= WALK + 6:
                    continue
                G.set(x, y, z, SBR if (x + y) % 9 else CPBB)
        if x % 3 == 0:
            G.set(x, WALK + 9, 0, PBB)
    for gx in (C - 9, C + 9):
        for y in range(WALK + 1, WALK + 22):
            for x in range(gx - 3, gx + 4):
                for z in range(0, 7):
                    if x in (gx - 3, gx + 3) or z in (0, 6):
                        G.set(x, y, z, PBAS if x in (gx - 3, gx + 3) and z in (0, 6) else SBR)
        for x in range(gx - 4, gx + 5):
            for z in range(-1, 8):
                if x in (gx - 4, gx + 4) or z in (-1, 7):
                    G.set(x, WALK + 22, z, STL)
                    if (x + z) % 2 == 0:
                        G.set(x, WALK + 23, z, PBB)
        G.set(gx, WALK + 23, 3, SLANT)
        banner(G, gx, WALK + 19, -1, 10, 'x')
    for x in range(C - 5, C + 6):
        G.set(x, WALK + 7, 0, SCH)
        G.set(x, WALK + 7, 1, SBR)
        G.set(x, WALK + 7, 2, SCH)
    # the avenue to the stair: tiles with a violet runner, statues of bowed bone knights on plinths
    for z in range(0, 24):
        for x in range(C - 6, C + 7):
            G.set(x, WALK, z, PWOOL if abs(x - C) <= 1 and z > 2 else (SCH if abs(x - C) == 6 else STL))
    for z in (8, 16):
        for sx in (-1, 1):
            x = C + sx * 9
            box(G, x - 1, WALK + 1, z - 1, x + 1, WALK + 1, z + 1, PBB)
            for k in range(2, 8):
                G.set(x, WALK + k, z, BONE)
            for dx in (-1, 1):
                G.set(x + dx, WALK + 6, z, BONE)
                G.set(x + dx, WALK + 5, z - 1, BONE)
            G.set(x, WALK + 8, z, SCH)
            G.set(x, WALK + 9, z, SLANT)
    # the grand stair: 19 steps, each 2 deep, z 24..61, then a landing at y 99 (local 47)
    for k in range(1, 20):
        z0 = 24 + 2 * (k - 1)
        for z in (z0, z0 + 1):
            for x in range(C - 7, C + 8):
                for y in range(WALK, WALK + k + 1):
                    G.set(x, y, z, STL if y == WALK + k else SBR)
                if abs(x - C) == 7:
                    G.set(x, WALK + k + 1, z, PBB if z % 4 else SCH)
            G.set(C, WALK + k, z, PWOOL)
    for z in (62, 63):
        for x in range(C - 9, C + 10):
            for y in range(WALK, WALK + 20):
                G.set(x, y, z, STL if y == WALK + 19 else SBR)
    for z in range(24, 64, 6):
        k = min(19, (z - 24) // 2 + 1)
        for sx in (-8, 8):
            for yy in range(WALK, WALK + k + 4):
                G.set(C + sx, yy, z, PBAS if yy < WALK + k + 3 else SCH)
            G.set(C + sx, WALK + k + 4, z, SLANT)
    # spire towers (the two at the front stand, the rear ones are broken)
    towers = [(22, 18, [(6, 10), (5, 9), (4, 9), (3, 8)], 0, 'soul_citadel'),
              (106, 18, [(6, 10), (5, 10), (4, 8), (3, 8)], 0, 'soul_citadel'),
              (28, 46, [(7, 11), (6, 9), (5, 9), (4, 8)], 2, 'soul_citadel'),
              (100, 46, [(7, 11), (6, 10), (5, 9)], 1, 'soul_citadel'),
              (46, 34, [(4, 8), (3, 8), (2, 7)], 0, None), (82, 34, [(4, 8), (3, 8), (2, 7)], 1, None)]
    tops = []
    for (tx, tz, tiers, ruined, table) in towers:
        top = spire_tower(G, tx, tz, WALK, tiers, rnd, M, table, ruined)
        tops.append((tx, top, tz))
    # chains slung between the standing front towers and the gatehouse
    for (ax, ay, az), (bx, by, bz) in (((22, 46, 18), (C - 9, WALK + 18, 3)), ((106, 46, 18), (C + 9, WALK + 18, 3))):
        n = int(math.hypot(bx - ax, bz - az))
        for i in range(n + 1):
            t = i / max(1, n)
            x = int(round(ax + (bx - ax) * t))
            z = int(round(az + (bz - az) * t))
            y = int(round(ay + (by - ay) * t - math.sin(t * math.pi) * 5))
            G.set(x, y, z, CHAIN_X if abs(bx - ax) > abs(bz - az) else CHAIN_Z, force=False)
    # ruined houses in the side wards
    for (hx, hz, w, d) in ((8, 30, 9, 8), (112, 28, 9, 9), (40, 52, 8, 8), (86, 52, 9, 7), (56, 4, 0, 0)):
        if not w:
            continue
        hgt = rnd.randint(4, 7)
        for x in range(hx, hx + w):
            for z in range(hz, hz + d):
                if x in (hx, hx + w - 1) or z in (hz, hz + d - 1):
                    top = hgt - (rnd.randint(0, 3) if rnd.random() < 0.6 else 0)
                    for y in range(WALK + 1, WALK + top):
                        G.set(x, y, z, CPBB if rnd.random() < 0.35 else SBR)
        G.b.pop((hx + w // 2, WALK + 1, hz), None)
        G.b.pop((hx + w // 2, WALK + 2, hz), None)
        G.set(hx + 1, WALK + 1, hz + d - 2, chest('north'))
        M.setdefault('chests', []).append((hx + 1, WALK + 1, hz + d - 2, 'soul_citadel'))
    # two Soul Wells in the plazas either side of the avenue
    soul_well(G, 40, WALK, 14, M)
    soul_well(G, 88, WALK, 14, M)
    # soul fire braziers along the wall walk, ashen and crimson trees in the ruins
    for x in range(10, 120, 12):
        G.set(x, WALK + 9, 1, SCAMP)
    for (x, z) in ((14, 50), (118, 50), (60, 40)):
        crimson_tree(G, x, WALK + 1, z, rnd)
    for (x, z) in ((4, 14), (124, 14), (70, 44)):
        ashen_tree(G, x, WALK + 1, z, rnd)
    # the garrison: Soulbound Sentinels at the gate and in the wards, Ashbound on the towers
    M['guards'] = [(C - 4.5, WALK + 1, 6.5, 'sentinel'), (C + 5.5, WALK + 1, 6.5, 'sentinel'),
                   (22.5, WALK + 11, 18.5, 'ashbound'), (106.5, WALK + 11, 18.5, 'ashbound'),
                   (40.5, WALK + 1, 30.5, 'sentinel'), (88.5, WALK + 1, 30.5, 'sentinel')]
    return G, M


# ================================================================================================ the Throne Hall
HALL_C = 64              # centre (local x and z of the 128 x 128 grid; world (0, 344))
HALL_FY = 47             # local y of the floor's top blocks (world 99)
HALL_R = 46              # floor radius
PILLAR_R = 52
THRONE_Z = 100           # local z of where the guardian waits (world 380)
WELL_POS = [(-21, -21), (21, -21), (-21, 21), (21, 21)]


def throne_hall():
    G = Grid((128, 96, 128))
    M = {}
    rnd = random.Random(901)
    C, FY = HALL_C, HALL_FY
    rock_under(G, C, C, FY, 60, 42, 902, ore=0.035)
    # the floor: rings of tiles and bricks, a crown sigil inlaid at the centre
    for x in range(128):
        for z in range(128):
            d = math.hypot(x - C, z - C)
            if d > HALL_R + 10:
                if (x, FY - 1, z) in G.b:
                    G.set(x, FY, z, TURF if fbm(903, x, z, 5) > -0.2 else SSOIL)
                continue
            if d > HALL_R + 4:
                b = PBB
            elif abs(d - 40) < 0.7 or abs(d - 26) < 0.7:
                b = SCH
            elif d > 40:
                b = STL if (x + z) % 2 else PBB
            elif d < 3:
                b = SCH
            else:
                b = STL if int(d) % 6 else PBS
            G.set(x, FY, z, b)
            for y in range(FY - 3, FY):
                G.set(x, y, z, SBR)
    # the crown sigil: five soul-lit rays
    for i in range(5):
        a = math.radians(-90 + (i - 2) * 30)
        for r in range(4, 13):
            G.set(int(round(C + math.cos(a) * r)), FY, int(round(C + math.sin(a) * r)), WELL if r == 12 else SCH)
    # the entrance from the grand stair (north, local z 0..18)
    for z in range(0, 20):
        for x in range(C - 9, C + 10):
            G.set(x, FY, z, STL if abs(x - C) < 8 else PBB)
            for y in range(FY - 4, FY):
                G.set(x, y, z, SBR)
        G.set(C, FY, z, PWOOL)
    # the low wall round the hall (gap at the entrance) with soulfalls pouring over the back
    for x in range(128):
        for z in range(128):
            d = math.hypot(x - C, z - C)
            if HALL_R + 7.5 <= d < HALL_R + 9.0:
                if z < 24 and abs(x - C) < 10:
                    continue
                for y in range(FY + 1, FY + 4):
                    G.set(x, y, z, SBR if y < FY + 3 else PBB)
    # twelve colossal pillars, some broken; braziers and chains on the standing ones
    standing = []
    for i in range(12):
        a = math.radians(i * 30 + 15)
        px, pz = int(round(C + math.sin(a) * PILLAR_R)), int(round(C - math.cos(a) * PILLAR_R))
        hgt = 40 if i % 3 else 30
        if i in (4, 7):
            hgt = 18 + rnd.randint(0, 6)             # fallen ones
        for y in range(FY + 1, FY + 1 + hgt):
            for dx in range(-2, 3):
                for dz in range(-2, 3):
                    corner = abs(dx) == 2 and abs(dz) == 2
                    if corner:
                        G.set(px + dx, y, pz + dz, PBAS)
                    else:
                        G.set(px + dx, y, pz + dz, SBR if (y - FY) % 10 else SCH)
        # base and capital
        for dx in range(-3, 4):
            for dz in range(-3, 4):
                G.set(px + dx, FY + 1, pz + dz, PBB)
                if hgt >= 30:
                    G.set(px + dx, FY + hgt, pz + dz, STL)
        if hgt >= 30:
            G.set(px, FY + hgt + 1, pz, SSOIL)
            G.set(px, FY + hgt + 2, pz, SFIRE)
            for dx, dz in ((2, 0), (-2, 0), (0, 2), (0, -2)):
                G.set(px + dx, FY + hgt + 1, pz + dz, PBB)
            standing.append((px, FY + hgt, pz, i))
            # a long banner on the inner face
            ia = math.atan2(C - px, C - pz)
            bx, bz = int(round(px + math.sin(ia) * 3)), int(round(pz + math.cos(ia) * 3))
            banner(G, bx, FY + hgt - 3, bz, 12, 'x' if abs(C - pz) > abs(C - px) else 'z')
        else:
            for _ in range(14):                           # its rubble
                rx, rz = px + rnd.randint(-6, 6), pz + rnd.randint(-6, 6)
                if math.hypot(rx - C, rz - C) > HALL_R - 6:
                    G.set(rx, FY + 1, rz, CPBB if rnd.random() < 0.6 else SBR, force=False)
    # chains between neighbouring standing pillars, with lanterns
    for (ax, ay, az, i), (bx, by, bz, j) in zip(standing, standing[1:] + standing[:1]):
        if (j - i) % 12 not in (1, 2):
            continue
        n = int(math.hypot(bx - ax, bz - az))
        for k in range(n + 1):
            t = k / max(1, n)
            x = int(round(ax + (bx - ax) * t))
            z = int(round(az + (bz - az) * t))
            y = int(round(min(ay, by) - 2 - math.sin(t * math.pi) * 6))
            G.set(x, y, z, CHAIN_X if abs(bx - ax) > abs(bz - az) else CHAIN_Z, force=False)
            if k == n // 2:
                G.set(x, y - 1, z, SLANT_H, force=False)
    # soulfalls: from the four southern pillars' capitals down the outside of the hall into the void
    for (px, py, pz, i) in standing:
        if pz < C + 10:
            continue
        ox = 1 if px > C else -1
        oz = 1
        fx, fz = px + ox * 3, pz + oz * 3
        for y in range(4, py - 1):
            G.set(fx, y, fz, FALL, force=False)
            G.set(fx + ox, y, fz, FALL, force=False)
    # the throne dais (south): two steps up, the throne with a tall spiked back, soulfalls either side
    tz = THRONE_Z
    for x in range(C - 14, C + 15):
        for z in range(tz - 8, tz + 14):
            w = 14 - max(0, z - (tz + 8))
            if abs(x - C) > w:
                continue
            G.set(x, FY + 1, z, PBB if abs(x - C) == w or z == tz - 8 else STL)
            if abs(x - C) <= w - 2 and z >= tz - 6:
                G.set(x, FY + 2, z, PBB if abs(x - C) == w - 2 or z == tz - 6 else STL)
    G.set(C, FY + 2, tz - 6, PWOOL)
    # the seat (behind where the guardian hovers) and its back
    for x in range(C - 6, C + 7):
        for z in range(tz + 6, tz + 10):
            for y in range(FY + 3, FY + 6):
                G.set(x, y, z, OBS if abs(x - C) < 5 else PBB)
    for x in range(C - 6, C + 7):
        for z in (tz + 10, tz + 11):
            top = FY + 30 - abs(x - C) * 2
            for y in range(FY + 3, top):
                G.set(x, y, z, CRY if (abs(x - C) <= 1 and y > FY + 12) else (SBR if (y + x) % 7 else SCH))
            for k in range(3 if x % 3 == 0 else 0):
                G.set(x, top + k, z, BONE)
    for sx in (-7, 7):
        for y in range(FY + 3, FY + 12):
            G.set(C + sx, y, tz + 8, BONE)
        G.set(C + sx, FY + 12, tz + 8, SLANT)
    banner(G, C - 4, FY + 26, tz + 9, 14, 'x')
    banner(G, C + 4, FY + 26, tz + 9, 14, 'x')
    for sx in (-12, 12):
        for y in range(FY + 3, FY + 34):
            G.set(C + sx, y, tz + 13, FALL)
        for dx in range(-2, 3):
            for dz in range(-2, 3):
                if max(abs(dx), abs(dz)) == 2:
                    G.set(C + sx + dx, FY + 2, tz + 13 + dz, PBB)
                else:
                    G.set(C + sx + dx, FY + 1, tz + 13 + dz, WELL)
        for y in range(FY + 3, FY + 36):
            for dz in (14, 15):
                for dx in (-1, 0, 1):
                    G.set(C + sx + dx, y, tz + dz, SBR if y < FY + 35 else SCH)
    # the four Soul Wells of the hall
    for dx, dz in WELL_POS:
        soul_well(G, C + dx, FY, C + dz, M)
    # braziers round the floor
    for i in range(8):
        a = math.radians(i * 45 + 22.5)
        bx, bz = int(round(C + math.sin(a) * 36)), int(round(C - math.cos(a) * 36))
        if abs(bx - C) < 9 and bz > C:
            continue
        G.set(bx, FY + 1, bz, PBB)
        G.set(bx, FY + 2, bz, SCAMP)
    M['spot'] = (C + 0.5, FY + 1, 20.5)
    M['throne'] = (C + 0.5, FY + 3, tz + 0.5)
    return G, M


# ================================================================================================ scatter
def isle(variant):
    sizes = [(36, 34, 36), (44, 38, 44), (52, 40, 52), (30, 32, 30)]
    sx, sy, sz = sizes[variant]
    G = Grid((sx, sy, sz))
    c = sx // 2
    top = sy - 10
    seed = 1000 + variant * 37
    rnd = random.Random(seed)
    R = c - 4
    rock_under(G, c, c, top, R, top - 2, seed, ore=0.05)
    tops = isle_top(G, c, c, top, R, seed, soul=0.18 if variant != 2 else 0.4)
    if variant == 0:              # an ash grove with a fossil
        for _ in range(4):
            x, z = c + rnd.randint(-R + 4, R - 4), c + rnd.randint(-R + 4, R - 4)
            if (x, z) in tops:
                ashen_tree(G, x, top + 1, z, rnd)
        bone_ribs(G, c - 6, top, c + 4, rnd, 'x', 4)
    elif variant == 1:            # a broken watch-spire
        spire_tower(G, c, c, top, [(4, 9), (3, 8), (2, 7)], rnd, None, None, 1)
        for _ in range(3):
            x, z = c + rnd.randint(-R + 3, R - 3), c + rnd.randint(-R + 3, R - 3)
            if (x, z) in tops and abs(x - c) > 6:
                crimson_tree(G, x, top + 1, z, rnd)
    elif variant == 2:            # a soul-sand valley: basalt columns, soul fire, crimson trees
        for _ in range(9):
            x, z = c + rnd.randint(-R + 3, R - 3), c + rnd.randint(-R + 3, R - 3)
            if (x, z) in tops:
                for k in range(rnd.randint(3, 9)):
                    G.set(x, top + 1 + k, z, BAS)
        for _ in range(3):
            x, z = c + rnd.randint(-R + 4, R - 4), c + rnd.randint(-R + 4, R - 4)
            if (x, z) in tops:
                crimson_tree(G, x, top + 1, z, rnd)
        bone_ribs(G, c + 2, top, c - 8, rnd, 'z', 5)
    else:                         # a sunken obelisk of the old crown
        for k in range(12):
            w = 1 if k < 9 else 0
            for dx in range(-w, w + 1):
                for dz in range(-w, w + 1):
                    G.set(c + dx, top + 1 + k, c + dz, SBR if k % 4 else SCH)
        G.set(c, top + 13, c, SLANT)
        for _ in range(2):
            x, z = c + rnd.randint(-R + 3, R - 3), c + rnd.randint(-R + 3, R - 3)
            if (x, z) in tops and max(abs(x - c), abs(z - c)) > 3:
                ashen_tree(G, x, top + 1, z, rnd)
    soul_fires(G, tops, rnd, 8)
    return G


def cloud(variant):
    R = (10, 14)[variant]
    G = Grid((2 * R + 6, 10, 2 * R + 6))
    gen_world.cloud(G, R + 3, 5, R + 3, R, 1200 + variant, THEME, flat=0.4)
    return G


# ================================================================================================ all of it
def tiles_of(G, names, tile=64):
    """split a big grid into tile grids keyed by name (names[i][j]: i along x, j along z)"""
    sx, sy, sz = G.size
    out = {}
    for i, row in enumerate(names):
        for j, n in enumerate(row):
            T = Grid((tile, sy, tile))
            for (x, y, z), b in G.b.items():
                if i * tile <= x < (i + 1) * tile and j * tile <= z < (j + 1) * tile:
                    T.b[(x - i * tile, y, z - j * tile)] = b
            out[n] = T
    return out


def shift_meta(M, dx, dz, tile=64):
    """META of a big grid -> per tile (points land in the tile that holds them)"""
    out = {}
    for k, lst in M.items():
        if not isinstance(lst, list):
            continue
        for p in lst:
            i, j = int(p[0] // tile), int(p[2] // tile)
            out.setdefault((i, j), {}).setdefault(k, []).append((p[0] - i * tile, p[1], p[2] - j * tile) + tuple(p[3:]))
    return out


def build():
    S, META = {}, {}
    S['soul_arrival'], META['soul_arrival'] = arrival()
    S['soul_causeway_0'], META['soul_causeway_0'] = causeway_tile(32, 401)
    S['soul_causeway_1'], META['soul_causeway_1'] = causeway_tile(64, 402, spurs=True)
    S['soul_causeway_2'], META['soul_causeway_2'] = causeway_tile(32, 403, shrine=True)
    S['soul_galleon'], META['soul_galleon'] = galleon()
    S['soul_village'], META['soul_village'] = village()
    Gt, Mt = town()
    for name, T in tiles_of(Gt, [['soul_town_w'], ['soul_town_e']]).items():
        S[name] = T
    per = shift_meta(Mt, 0, 0)
    META['soul_town_w'] = per.get((0, 0), {})
    META['soul_town_e'] = per.get((1, 0), {})
    Gh, Mh = throne_hall()
    for name, T in tiles_of(Gh, [['soul_throne_nw', 'soul_throne_sw'], ['soul_throne_ne', 'soul_throne_se']]).items():
        S[name] = T
    per = shift_meta(Mh, 0, 0)
    for (i, j), name in {(0, 0): 'soul_throne_nw', (1, 0): 'soul_throne_ne', (0, 1): 'soul_throne_sw',
                         (1, 1): 'soul_throne_se'}.items():
        META[name] = per.get((i, j), {})
    for v in range(4):
        S[f'soul_isle_{v}'] = isle(v)
    for v in range(2):
        S[f'soul_cloud_{v}'] = cloud(v)
    return S, META


def heights(S):
    """column heights (local y + 1 of the highest solid block) for the headless sims"""
    SOFT = ('air', 'chain', 'lantern', 'fire', 'torch', 'fence', 'banner', 'wool', 'soulfall', 'soul_portal', 'campfire',
            'nether_wart', 'leaves', 'iron_bars', 'cloud')
    out = {}
    for name, G in S.items():
        sx, sy, sz = G.size
        h = [[0] * sz for _ in range(sx)]
        for (x, y, z), b in G.b.items():
            if any(t in b for t in SOFT):
                continue
            if y + 1 > h[x][z]:
                h[x][z] = y + 1
        out[name] = h
    return out


if __name__ == '__main__':
    import time
    t0 = time.time()
    S, META = build()
    for k, G in S.items():
        print(k, G.size, len(G.b))
    print({k: {kk: len(vv) for kk, vv in v.items()} for k, v in META.items()})
    print(f'{time.time() - t0:.1f}s')
