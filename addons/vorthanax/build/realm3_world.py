"""The Shattered Rift and the Ember Abyss, overhauled: the bigger arrival isles, the towns, the End-city-like
landmarks, the bigger scattered isles and cloud banks, and the data the scripts need to bring them to life.

Everything is built in WORLD coordinates in a sparse block map (W3) and then cut into .mcstructure tiles of at most
64 x 64 (any height inside the realm's 0..256). Each site lists its tiles; realm.js places them one at a time.

THE SHATTERED RIFT                                   THE EMBER ABYSS
  arrival isles     (-88..87, -88..87) 9 tiles         arrival plateaus (-86..85, -86..85) 9 tiles
  Veilhaven         (160..287, -160..-33) Riftkin       Kilnreach        (-288..-161, 32..159) Cinderfolk
  Spirehold         (-416..-289, -64..63) spire town    Dravkhar         (-32..95, 256..383) forge-fortress city
  the Void Galleon  (-376..-329, 104..207) sky ship     the Molten Sea   (-352..-161, -256..-65) + the dreadnought

The centre tile of each arrival site keeps its old name, size and origin (rift_arrival / abyss_arrival): the
gateway, the plaza and the arrival spot stay exactly where portals.js and the sims expect them.

Mechanic blocks the scripts look for: updraft_vent (Rift lifts), drift_crystal (Rift low-gravity fields),
geyser_vent (Abyss launch vents), bridge_rune (Abyss obsidian bridges), void_lantern / ember_lantern (light).

build_all() -> (S {tile: Grid}, DATA) where DATA holds the sites, chests, folk, currents, catapults, bridges..."""
import math, random
import gen_world as GW
from gen_world import Grid, fbm

NS = 'vorthanax'


def mc(n):
    return 'minecraft:' + n


AIR = mc('air')
# ----------------------------------------------------------------------------------------------- vanilla blocks
OBS, CRY = mc('obsidian'), mc('crying_obsidian')
PURPUR, PILLAR = mc('purpur_block'), mc('purpur_pillar[pillar_axis=y]')
END_STONE, END_BRICKS = mc('end_stone'), mc('end_bricks')
AMETHYST, PEARL = mc('amethyst_block'), mc('pearlescent_froglight[pillar_axis=y]')
MAG_GLASS, PUR_GLASS = mc('magenta_stained_glass'), mc('purple_stained_glass')
END_ROD = mc('end_rod[facing_direction=1]')
CHAIN = mc('chain[pillar_axis=y]')
PUR_WOOL, MAG_WOOL, WHITE_WOOL, BLACK_WOOL = mc('purple_wool'), mc('magenta_wool'), mc('white_wool'), mc('black_wool')
BS, PBS, PBB = mc('blackstone'), mc('polished_blackstone'), mc('polished_blackstone_bricks')
CPBB, CHPB, GILD = mc('cracked_polished_blackstone_bricks'), mc('chiseled_polished_blackstone'), mc('gilded_blackstone')
BAS, PBAS, SBAS = mc('basalt[pillar_axis=y]'), mc('polished_basalt[pillar_axis=y]'), mc('smooth_basalt')
MAGMA, LAVA = mc('magma'), mc('lava')
SHROOM, LANTERN, SOUL_LANTERN = mc('shroomlight'), mc('lantern[hanging=true]'), mc('soul_lantern[hanging=true]')
LANTERN_UP = mc('lantern[hanging=false]')
NBR, RNBR = mc('nether_brick'), mc('red_nether_brick')
IRON_BARS, IRON = mc('iron_bars'), mc('iron_block')
OCOPPER, CCOPPER = mc('oxidized_copper'), mc('cut_copper')
ORANGE_GLASS, RED_GLASS = mc('orange_stained_glass'), mc('red_stained_glass')
SOUL_SAND, WART = mc('soul_sand'), mc('nether_wart[age=3]')
WATER = mc('water')
DARK_PLANKS, CRIMSON = mc('dark_oak_planks'), mc('crimson_planks')
CRIMSON_STEM = mc('crimson_stem[pillar_axis=y]')
BOOKS, CRAFT, SMITH, CARTO = mc('bookshelf'), mc('crafting_table'), mc('smithing_table'), mc('cartography_table')
BARREL = mc('barrel[facing_direction=1,open_bit=false]')
BELL = mc('bell[attachment=standing,direction=0,toggle_bit=false]')
CAMPFIRE = mc('campfire[minecraft:cardinal_direction=north,extinguished=false]')
SOUL_FIRE_CAMP = mc('soul_campfire[minecraft:cardinal_direction=north,extinguished=false]')
ANVIL = mc('anvil[damage=undamaged,minecraft:cardinal_direction=south]')


def BLAST(f='south'):
    return mc(f'blast_furnace[minecraft:cardinal_direction={f}]')


def CHEST(f='south'):
    return mc(f'chest[minecraft:cardinal_direction={f}]')


def STAIR(mat, d, up=False):
    """weirdo_direction: 0 east, 1 west, 2 south, 3 north (the side the step rises toward)"""
    return mc(f'{mat}_stairs[weirdo_direction={d},upside_down_bit={"true" if up else "false"}]')


def SLAB(mat, top=False):
    return mc(f'{mat}_slab[minecraft:vertical_half={"top" if top else "bottom"}]')


def LOG(kind, axis='y'):
    return f'{kind}[pillar_axis={axis}]'


RW_LOG = 'riftwood_log'        # custom (no states)


# ----------------------------------------------------------------------------------------------- the sparse world
class W3:
    """(x, y, z) world coordinates -> block id"""

    def __init__(self):
        self.b = {}

    def set(self, x, y, z, b, force=True):
        k = (int(x), int(y), int(z))
        if force or k not in self.b:
            self.b[k] = b

    def get(self, x, y, z):
        return self.b.get((int(x), int(y), int(z)))

    def pop(self, x, y, z):
        self.b.pop((int(x), int(y), int(z)), None)

    def fill(self, x0, y0, z0, x1, y1, z1, b, force=True):
        for x in range(min(x0, x1), max(x0, x1) + 1):
            for y in range(min(y0, y1), max(y0, y1) + 1):
                for z in range(min(z0, z1), max(z0, z1) + 1):
                    self.set(x, y, z, b, force)

    def clear(self, x0, y0, z0, x1, y1, z1):
        for x in range(min(x0, x1), max(x0, x1) + 1):
            for y in range(min(y0, y1), max(y0, y1) + 1):
                for z in range(min(z0, z1), max(z0, z1) + 1):
                    self.b[(x, y, z)] = AIR

    def solid(self, x, y, z):
        b = self.b.get((int(x), int(y), int(z)))
        return b is not None and b != AIR and not b.startswith(mc('lava')) and not b.startswith(mc('water'))

    def top(self, x, z, y0=255, y1=0):
        for y in range(y0, y1 - 1, -1):
            if self.solid(x, y, z):
                return y
        return None


def tiles_grid(prefix, x0, z0, nx, nz, y0, h, names=None):
    """a regular grid of 64 x h x 64 tiles: [(name, origin, size)]"""
    out = []
    for iz in range(nz):
        for ix in range(nx):
            n = names[iz][ix] if names else f'{prefix}_{ix}{iz}'
            out.append((n, (x0 + 64 * ix, y0, z0 + 64 * iz), (64, h, 64)))
    return out


def cut(Wd, tiles, void=True):
    """split the world map into tile Grids; every block must land in exactly one tile"""
    S = {}
    for name, (ox, oy, oz), size in tiles:
        S[name] = Grid(size)
    lost = 0
    for (x, y, z), b in Wd.b.items():
        hit = False
        for name, (ox, oy, oz), (sx, sy, sz) in tiles:
            if ox <= x < ox + sx and oy <= y < oy + sy and oz <= z < oz + sz:
                if b != AIR or void:
                    S[name].b[(x - ox, y - oy, z - oz)] = b
                hit = True
                break
        if not hit and b != AIR:
            lost += 1
    if lost:
        raise ValueError(f'{lost} blocks fall outside the tiles {[t[0] for t in tiles][:3]}...')
    return S


# ----------------------------------------------------------------------------------------------- shapes
def blob_r(seed, x, z, R, amp=0.26, scale=15.0):
    return R * (1 + amp * fbm(seed, x, z, scale))


def disc(Wd, cx, y, cz, r, b, force=True):
    for x in range(int(cx - r) - 1, int(cx + r) + 2):
        for z in range(int(cz - r) - 1, int(cz + r) + 2):
            if math.hypot(x - cx, z - cz) <= r:
                Wd.set(x, y, z, b, force)


def ring(Wd, cx, y, cz, r0, r1, b, force=True):
    for x in range(int(cx - r1) - 1, int(cx + r1) + 2):
        for z in range(int(cz - r1) - 1, int(cz + r1) + 2):
            d = math.hypot(x - cx, z - cz)
            if r0 <= d <= r1:
                Wd.set(x, y, z, b, force)


def line_pts(a, b, step=0.5):
    (ax, az), (bx, bz) = a, b
    n = max(1, int(math.hypot(bx - ax, bz - az) / step))
    return [(ax + (bx - ax) * i / n, az + (bz - az) * i / n) for i in range(n + 1)]


def path(Wd, a, b, y, width, mats, rnd, top_follow=None):
    """a paved path at height y (or following the ground with top_follow(x, z) -> y)"""
    done = set()
    for (px, pz) in line_pts(a, b, 0.5):
        for dx in range(-width, width + 1):
            for dz in range(-width, width + 1):
                if dx * dx + dz * dz > width * width + 0.5:
                    continue
                x, z = int(round(px + dx)), int(round(pz + dz))
                if (x, z) in done:
                    continue
                done.add((x, z))
                yy = top_follow(x, z) if top_follow else y
                if yy is None:
                    continue
                Wd.set(x, yy, z, rnd.choice(mats))


def column_palette_rift(x, y, z, ty, k, rnd, seed):
    if y == ty:
        return 'rift_turf'
    if y >= ty - 2 - int(k * 2):
        return 'rift_soil'
    n = fbm(seed + 3, x * 1.2 + y * 0.8, z * 1.2 - y * 0.6, 8)
    if n > 0.45:
        return END_STONE
    if n < -0.55:
        return OBS if rnd.random() > 0.15 else CRY
    r = rnd.random()
    if r < 0.018:
        return 'ember_crystal_ore'
    if r < 0.026:
        return 'rift_crystal_block'
    return 'voidstone'


def column_palette_abyss(x, y, z, ty, k, rnd, seed, turf=True):
    if y == ty:
        if not turf:
            return PBAS
        n = fbm(seed + 9, x, z, 6)
        return 'ember_turf' if n > -0.25 else ('ember_soil' if n > -0.5 else SBAS)
    if y >= ty - 2:
        return 'ember_soil' if turf else BAS
    n = fbm(seed + 3, x * 1.1 + y * 0.9, z * 1.1 - y * 0.5, 8)
    if n > 0.42:
        return BAS
    if n < -0.5:
        return BS
    r = rnd.random()
    if r < 0.03:
        return 'molten_crust'
    if r < 0.034:
        return 'ember_crystal_ore'
    if r < 0.04:
        return MAGMA
    return 'cinder_stone'


def landmass(Wd, cx, cz, R, top, depth, seed, realm, *, amp=0.26, scale=15.0, hills=2.0, flat_r=0.0,
             min_y=None, tiers=0, tier_h=6, keep=None, turf=True):
    """an inverted-mountain floating landmass; returns {(x, z): top y}. tiers > 0: stepped basalt mesas.
    min_y(x, z) -> lowest allowed y of the underside (keeps the arrival centre tiles inside their box)"""
    rnd = random.Random(seed)
    tops = {}
    lim = int(R * (1 + amp) + 3)
    for x in range(int(cx) - lim, int(cx) + lim + 1):
        for z in range(int(cz) - lim, int(cz) + lim + 1):
            if keep and not keep(x, z):
                continue
            d = math.hypot(x - cx, z - cz)
            r = blob_r(seed, x, z, R, amp, scale)
            if d >= r:
                continue
            k = 1 - d / r
            if d < flat_r:
                bump = 0
            else:
                fade = min(1.0, (d - flat_r) / 6.0) if flat_r else 1.0
                bump = int(round((fbm(seed + 7, x, z, 11) * hills + min(k * 3, 1.0) * hills * 0.5) * fade))
            if tiers:
                t = int((fbm(seed + 21, x, z, 22) + 0.6) * tiers)
                t = max(0, min(tiers, t)) if k > 0.12 else 0
                bump = t * tier_h if d >= flat_r else 0
            ty = top + bump
            bot = top - int(depth * (k ** 0.72) * (0.65 + 0.45 * (fbm(seed + 13, x, z, 6) + 1) / 2)) - 1
            if min_y:
                bot = max(bot, min_y(x, z))
            tops[(x, z)] = ty
            for y in range(bot, ty + 1):
                if realm == 'rift':
                    b = column_palette_rift(x, y, z, ty, k, rnd, seed)
                else:
                    b = column_palette_abyss(x, y, z, ty, k, rnd, seed, turf)
                Wd.set(x, y, z, b)
    return tops


def hangers(Wd, tops, rnd, n, crystal, other, min_y=None, maxlen=6):
    """crystals / stone hanging under a landmass"""
    keys = list(tops)
    for _ in range(n):
        x, z = rnd.choice(keys)
        y = None
        for yy in range(tops[(x, z)], tops[(x, z)] - 80, -1):
            if not Wd.solid(x, yy, z):
                break
            y = yy
        if y is None:
            continue
        for k in range(rnd.randint(1, maxlen)):
            yy = y - 1 - k
            if min_y and yy < min_y(x, z):
                break
            Wd.set(x, yy, z, crystal if rnd.random() < 0.6 else other)


def crystal_spike(Wd, x, y, z, h, rnd, mats, lean=None):
    lean = lean if lean is not None else rnd.choice([(0, 0), (1, 0), (0, 1), (-1, 0), (0, -1)])
    for k in range(h):
        off = k // 3
        r = 1 if k < h // 3 else 0
        for dx in range(-r, r + 1):
            for dz in range(-r, r + 1):
                if abs(dx) + abs(dz) <= r:
                    Wd.set(x + lean[0] * off + dx, y + k, z + lean[1] * off + dz, mats[(k + dx + dz) % len(mats)])


def rift_tree(Wd, x, y, z, rnd):
    G = _GridShim(Wd)
    GW.tree(G, x, y, z, rnd, GW.THEMES['rift'])


class _GridShim:
    """lets gen_world's tree() draw into a W3"""

    def __init__(self, Wd):
        self.Wd = Wd
        self.size = (10 ** 6, 256, 10 ** 6)

    def set(self, x, y, z, name, force=True):
        self.Wd.set(x, y, z, name, force)

    def get(self, x, y, z):
        return self.Wd.get(x, y, z)


def vent_pad(Wd, x, y, z, kind='updraft_vent', rim=None):
    """a 3 x 3 pad of vent blocks (the top face at y) with an optional rim"""
    for dx in (-1, 0, 1):
        for dz in (-1, 0, 1):
            Wd.set(x + dx, y, z + dz, kind)
            for yy in range(y + 1, y + 4):
                if Wd.get(x + dx, yy, z + dz) not in (None, AIR):
                    Wd.set(x + dx, yy, z + dz, AIR)
    if rim:
        for dx in range(-2, 3):
            for dz in range(-2, 3):
                if max(abs(dx), abs(dz)) == 2:
                    Wd.set(x + dx, y, z + dz, rim)


def hanging_lantern(Wd, x, y, z, n_chain, lantern='void_lantern'):
    """chain down from (x, y, z) then a lantern block"""
    for k in range(n_chain):
        Wd.set(x, y - k, z, CHAIN)
    Wd.set(x, y - n_chain, z, lantern)


class Meta:
    """everything the scripts need about one site (world coordinates)"""

    def __init__(self):
        self.chests = []        # (x, y, z, loot)
        self.folk = []          # (x, y, z, role)
        self.extra = {}

    def chest(self, Wd, x, y, z, loot, facing='south'):
        Wd.set(x, y, z, CHEST(facing))
        self.chests.append((int(x), int(y), int(z), loot))

    def person(self, Wd, x, y, z, role):
        Wd.set(x, y, z, AIR)
        Wd.set(x, y + 1, z, AIR)
        self.folk.append((int(x), int(y), int(z), role))


def octagon(cx, cz, r):
    """cells of an octagon of 'radius' r (r = half width)"""
    out = []
    ri = int(math.ceil(r))
    for dx in range(-ri, ri + 1):
        for dz in range(-ri, ri + 1):
            if max(abs(dx), abs(dz)) <= r and abs(dx) + abs(dz) <= r * 1.42:
                out.append((cx + dx, cz + dz, dx, dz))
    return out


def edge_of(cells_set, x, z):
    return any((x + a, z + b) not in cells_set for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)))


def support(Wd, x, y, z, b, max_down=40):
    """fill down from y until something solid"""
    for yy in range(y, y - max_down, -1):
        if Wd.solid(x, yy, z):
            return
        Wd.set(x, yy, z, b)


# =============================================================================================== THE SHATTERED RIFT
RIFT_TOP = 80          # arrival plaza blocks (stand at 81)


def current_gate(Wd, cx, y, cz, axis, rnd, label=None, plug=True):
    """an ender-current gate: a round voidstone platform (top at y) under a purpur arch; the ride starts at the
    crying-obsidian heart. axis = the travel axis ('x' or 'z'); the arch spans across it. plug=False for a gate
    set on a floor of its own (the sky dock): no rock hangs under it."""
    for x, z, dx, dz in octagon(cx, cz, 5.5):
        Wd.set(x, y, z, 'polished_voidstone')
        Wd.clear(x, y + 1, z, x, y + 12, z)
        # held up by a tapering plug (deepest under the heart), so a gate at an island's edge hangs like a
        # crystal root instead of a straight column into the void
        support(Wd, x, y - 1, z, 'voidstone_bricks', max(2, int(14 - 2.2 * math.hypot(x - cx, z - cz))) if plug else 1)
    ring(Wd, cx, y, cz, 4.4, 5.6, 'chiseled_voidstone')
    ring(Wd, cx, y, cz, 1.5, 2.6, AMETHYST)
    Wd.set(cx, y, cz, CRY)
    for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        Wd.set(cx + a, y, cz + b, 'rift_crystal_block')
    # the arch: two pillars across the travel axis, a stepped lintel, crystal keystone, lanterns
    side = [(0, -4), (0, 4)] if axis == 'x' else [(-4, 0), (4, 0)]
    for sx, sz in side:
        for yy in range(y + 1, y + 9):
            Wd.set(cx + sx, yy, cz + sz, PILLAR if yy < y + 8 else PURPUR)
        Wd.set(cx + sx, y + 1, cz + sz, OBS)
        Wd.set(cx + sx, y + 9, cz + sz, END_ROD)
    for k in range(-3, 4):
        lx, lz = (cx, cz + k) if axis == 'x' else (cx + k, cz)
        hy = y + 9 + (1 if abs(k) <= 1 else 0)
        Wd.set(lx, hy, lz, PURPUR if abs(k) > 1 else OBS)
        if abs(k) == 2:
            hanging_lantern(Wd, lx, hy - 1, lz, 2)
    Wd.set(cx, y + 11, cz, 'rift_crystal_block')
    Wd.set(cx, y + 12, cz, END_ROD)


def rift_ruin_arch(Wd, x, y, z, axis, rnd, h=6):
    for j in (-2, 2):
        hh = h - (rnd.randint(0, 3) if rnd.random() < 0.5 else 0)
        for yy in range(y, y + hh):
            px, pz = (x + j, z) if axis == 'x' else (x, z + j)
            Wd.set(px, yy, pz, PURPUR if yy % 3 else END_BRICKS)
    if rnd.random() < 0.6:
        for j in range(-2, 3):
            px, pz = (x + j, z) if axis == 'x' else (x, z + j)
            if rnd.random() < 0.8:
                Wd.set(px, y + h, pz, END_BRICKS)


def drift_formation(Wd, M, cx, y, cz, rnd, frags=8, chest=None):
    """a drift-crystal cluster (the low-gravity field) with rock fragments hanging in the air around it"""
    for (dx, dz, h) in ((0, 0, 7), (2, 1, 4), (-2, 1, 5), (1, -2, 3), (-1, -2, 4)):
        crystal_spike(Wd, cx + dx, y, cz + dz, h, rnd, ['drift_crystal', 'drift_crystal', AMETHYST], lean=(0, 0))
    disc(Wd, cx, y - 1, cz, 3.2, 'polished_voidstone')
    pts = []
    for i in range(frags):
        a = i / frags * math.tau + rnd.uniform(-0.2, 0.2)
        r = rnd.uniform(5, 10)
        fx, fz = int(cx + math.cos(a) * r), int(cz + math.sin(a) * r)
        fy = y + 3 + int(i * 2.2) % 15
        s = rnd.choice((1, 1, 2))
        for dx in range(-s, s + 1):
            for dz in range(-s, s + 1):
                if abs(dx) + abs(dz) <= s + 0:
                    Wd.set(fx + dx, fy, fz + dz, 'rift_turf')
                    Wd.set(fx + dx, fy - 1, fz + dz, 'voidstone')
        Wd.set(fx, fy - 2, fz, 'rift_crystal_block' if i % 2 else 'voidstone')
        pts.append((fx, fy, fz))
    if pts:
        hx, hy, hz = max(pts, key=lambda p: p[1])
        Wd.set(hx, hy + 1, hz, 'void_lantern')
        if chest:
            lx, ly, lz = sorted(pts, key=lambda p: p[1])[-2]
            M.chest(Wd, lx, ly + 1, lz, chest)


def build_rift_arrival():
    """the arrival isles: the old gateway plaza at the heart of a far bigger landmass with lobes, an updraft to the
    Skyward isle, a drift field, an overlook toward the Throne and two ender-current gates"""
    Wd, M = W3(), Meta()
    rnd = random.Random(1101)
    T = RIFT_TOP

    def centre(x, z):
        return -24 <= x <= 23 and -24 <= z <= 23

    def min_y(x, z):
        return 57 if centre(x, z) else 46
    tops = landmass(Wd, 0, 0, 54, T, 26, 1101, 'rift', amp=0.2, scale=22, hills=1.6, flat_r=18, min_y=min_y)
    for (lx, lz, R, s) in ((44, -38, 17, 1102), (-60, 8, 15, 1103), (62, -4, 15, 1104), (2, 56, 14, 1105),
                           (-40, -46, 13, 1106), (38, 44, 13, 1107)):
        tops.update(landmass(Wd, lx, lz, R, T, 22, s, 'rift', amp=0.25, scale=12, hills=1.4, min_y=min_y))
    # ------------------------------------------------ the old plaza and gateway (exact)
    for x in range(-5, 6):
        for z in range(-5, 6):
            if -4 <= x <= 4 and -4 <= z <= 4:
                Wd.set(x, T, z, 'polished_voidstone' if (x + z) % 2 else 'voidstone_bricks')
            Wd.clear(x, T + 1, z, x, T + 15, z)
    for i in range(-1, 4):
        for j in range(-1, 5):
            edge = i in (-1, 3) or j in (-1, 4)
            Wd.set(i - 1, T + 1 + j, 0, 'chiseled_voidstone' if edge else 'rift_portal')
    for (x, z) in ((-4, -4), (4, -4), (-4, 4), (4, 4)):
        Wd.set(x, T + 1, z, 'voidstone_bricks')
        Wd.set(x, T + 2, z, 'rift_crystal_block')

    def ground(x, z):
        return Wd.top(x, z, T + 8, T - 6)
    # ------------------------------------------------ paths
    pm = ['voidstone_bricks', 'polished_voidstone', 'voidstone_bricks', END_BRICKS]
    for a, b in (((5, -1), (60, -4)), ((-5, 1), (-60, 8)), ((0, 5), (2, 50)), ((0, -5), (0, -40)), ((4, -4), (38, -32))):
        path(Wd, a, b, None, 1, pm, rnd, top_follow=ground)
    # ------------------------------------------------ the current gates
    gates = {'east': (66, T, -4), 'west': (-66, T, 8)}
    current_gate(Wd, 66, T, -4, 'x', rnd)
    current_gate(Wd, -66, T, 8, 'x', rnd)
    # ------------------------------------------------ the updraft to the Skyward isle (north)
    sky = landmass(Wd, 0, -62, 11, T + 26, 14, 1110, 'rift', amp=0.2, scale=8, hills=1.0)
    for _ in range(3):
        x, z = rnd.choice(list(sky))
        if math.hypot(x, z + 62) < 7:
            rift_tree(Wd, x, sky[(x, z)] + 1, z, rnd)
    crystal_spike(Wd, -4, T + 27, -66, 6, rnd, ['rift_crystal_block', AMETHYST])
    M.chest(Wd, 3, T + 27, -64, 'rift_cache', 'south')
    Wd.set(3, T + 27, -66, 'void_lantern')
    vent_pad(Wd, 0, T, -44, rim='chiseled_voidstone')
    Wd.clear(-1, T + 1, -45, 1, T + 34, -43)
    # a second, smaller lift back to the heart from below the Skyward isle is not needed: it is a short glide down
    # ------------------------------------------------ the drift field (north-east lobe)
    drift_formation(Wd, M, 44, T + 1, -38, rnd, frags=9, chest='rift_cache')
    # ------------------------------------------------ the overlook (south): a lens ring facing the Throne
    for x, z, dx, dz in octagon(2, 58, 5):
        Wd.set(x, T, z, 'polished_voidstone')
        Wd.clear(x, T + 1, z, x, T + 10, z)
        support(Wd, x, T - 1, z, 'voidstone_bricks', 12)
        if max(abs(dx), abs(dz)) >= 5 or abs(dx) + abs(dz) >= 7:
            Wd.set(x, T + 1, z, PURPUR)
    for k in range(40):
        a = k / 40 * math.tau
        Wd.set(2 + int(round(math.cos(a) * 4)), T + 6 + int(round(math.sin(a) * 4)), 62, AMETHYST)
    Wd.set(2, T + 6, 62, 'rift_crystal_block')
    Wd.set(2, T + 1, 62, OBS)
    # ------------------------------------------------ groves, spikes, ruins, lanterns
    placed = 0
    for _ in range(60):
        if placed >= 9:
            break
        x, z = rnd.randint(-70, 70), rnd.randint(-60, 60)
        if (x, z) not in tops or math.hypot(x, z) < 14 or abs(z - 0) < 4 and abs(x) > 8 or abs(x) < 3:
            continue
        if any(math.hypot(x - g[0], z - g[2]) < 9 for g in gates.values()) or math.hypot(x - 44, z + 38) < 12:
            continue
        if math.hypot(x - 2, z - 58) < 8 or math.hypot(x, z + 44) < 5:
            continue
        y = tops[(x, z)]
        if centre(x, z) and y > T + 1:
            continue
        rift_tree(Wd, x, y + 1, z, rnd)
        placed += 1
    for _ in range(9):
        x, z = rnd.randint(-72, 72), rnd.randint(-64, 64)
        if (x, z) in tops and math.hypot(x, z) > 20 and not centre(x, z) and \
                all(math.hypot(x - g[0], z - g[2]) > 8 for g in gates.values()):
            crystal_spike(Wd, x, tops[(x, z)] + 1, z, rnd.randint(3, 7), rnd, ['rift_crystal_block', AMETHYST])
    for (x, z, ax) in ((-30, 30, 'x'), (26, 26, 'z'), (-36, -18, 'z'), (30, -56, 'x')):
        if (x, z) in tops:
            rift_ruin_arch(Wd, x, tops[(x, z)] + 1, z, ax, rnd)
    for (x, z) in ((12, -2), (-12, 2), (30, -3), (-30, 5), (0, 22), (0, -22)):
        y = ground(x, z)
        if y is not None:
            Wd.set(x, y + 1, z, 'voidstone_bricks')
            Wd.set(x, y + 2, z, 'void_lantern')
    hangers(Wd, tops, rnd, 160, 'rift_crystal_block', 'voidstone', min_y=min_y)
    hangers(Wd, sky, rnd, 18, 'rift_crystal_block', AMETHYST)
    # ------------------------------------------------ tiles: the old centre tile + a ring of eight around it
    tiles = [('rift_arrival', (-24, 56, -24), (48, 40, 48))]
    xs = [(-88, 64), (-24, 48), (24, 64)]
    names = [['nw', 'n', 'ne'], ['w', None, 'e'], ['sw', 's', 'se']]
    for iz, (z0, sz) in enumerate(xs):
        for ix, (x0, sx) in enumerate(xs):
            n = names[iz][ix]
            if n:
                tiles.append((f'rift_arrival_{n}', (x0, 44, z0), (sx, 88, sz)))
    M.extra.update(gates={k: [v[0], v[1] + 1, v[2]] for k, v in gates.items()},
                   lift=[0, T + 1, -44], drift=[44, T + 1, -38], overlook=[2, T + 1, 58], skyward=[0, T + 27, -62])
    return tiles, Wd, M


# ----------------------------------------------------------------------------------------------- Veilhaven
VEIL_C = (224, -96)
VEIL_T = 78


def riftkin_house(Wd, M, cx, cz, y, rnd, face, h=8, r=3.6, loot='rift_village', who=None, hall=False):
    """a Riftkin lantern tower: an octagon of riftwood on a voidstone footing, glowing windows, a stepped purpur
    spire roof with a crystal tip; face = (dx, dz) the door looks toward"""
    cells = octagon(cx, cz, r)
    cs = {(x, z) for x, z, _, _ in cells}
    for x, z, dx, dz in cells:
        Wd.set(x, y, z, 'polished_voidstone')
        support(Wd, x, y - 1, z, 'voidstone_bricks', 10)
        edge = edge_of(cs, x, z)
        for yy in range(y + 1, y + h + 1):
            if edge:
                corner = abs(abs(dx) - abs(dz)) <= 1 and max(abs(dx), abs(dz)) >= int(r) - 1
                if yy == y + 1:
                    b = 'voidstone_bricks'
                elif corner:
                    b = RW_LOG
                elif (yy - y) % 4 == 3 and (dx == 0 or dz == 0 or abs(dx) == abs(dz)):
                    b = MAG_GLASS
                else:
                    b = 'riftwood_planks'
                Wd.set(x, yy, z, b)
            else:
                Wd.set(x, yy, z, AIR)
        if not edge:
            Wd.set(x, y + h, z, 'riftwood_planks' if hall else AIR)
    # the door (2 tall) and a lantern by it
    fx, fz = face
    ri = int(r)
    dxw, dzw = cx + fx * ri, cz + fz * ri
    for yy in (y + 1, y + 2):
        Wd.set(dxw, yy, dzw, AIR)
    Wd.set(dxw + fx, y, dzw + fz, 'voidstone_bricks')
    Wd.set(dxw + fz, y + 3, dzw + fx, 'void_lantern')
    # roof: stepped purpur cone, crying obsidian collar, crystal + end rod tip
    rr = r + 1.2
    yy = y + h + 1
    while rr > 0.6:
        for x, z, dx, dz in octagon(cx, cz, rr):
            ring_cell = edge_of({(a, b) for a, b, _, _ in octagon(cx, cz, rr)}, x, z)
            if ring_cell:
                Wd.set(x, yy, z, CRY if yy == y + h + 1 and (dx + dz) % 3 == 0 else PURPUR)
        rr -= 0.9
        yy += 1
    Wd.set(cx, yy, cz, 'rift_crystal_block')
    Wd.set(cx, yy + 1, cz, AMETHYST)
    Wd.set(cx, yy + 2, cz, END_ROD)
    hanging_lantern(Wd, cx, yy - 1, cz, max(1, yy - y - 5))
    # inside: a chest, a barrel, a workbench, books
    inner = [(x, z) for x, z, dx, dz in cells if not edge_of(cs, x, z) and (x, z) != (cx, cz)
             and abs(x - dxw) + abs(z - dzw) > 2]
    rnd.shuffle(inner)
    stuff = [CHEST('south'), BARREL, CARTO if hall else CRAFT, BOOKS, BOOKS]
    for (x, z), b in zip(inner, stuff):
        if b.startswith(mc('chest')):
            M.chest(Wd, x, y + 1, z, loot)
        else:
            Wd.set(x, y + 1, z, b)
    if who:
        M.person(Wd, dxw + fx * 2, y + 1, dzw + fz * 2, who)
    return dxw, dzw


def market_stall(Wd, M, x0, z0, y, rnd, who=None):
    """a 3 x 3 stall: riftwood posts, a striped wool canopy, a barrel counter"""
    for (dx, dz) in ((0, 0), (2, 0), (0, 2), (2, 2)):
        for yy in range(y + 1, y + 4):
            Wd.set(x0 + dx, yy, z0 + dz, RW_LOG)
    for dx in range(-1, 4):
        for dz in range(-1, 4):
            Wd.set(x0 + dx, y + 4, z0 + dz, PUR_WOOL if (dx + dz) % 2 else MAG_WOOL)
    Wd.set(x0 + 1, y + 1, z0, BARREL)
    Wd.set(x0 + 1, y + 2, z0, 'void_lantern')
    if who:
        M.person(Wd, x0 + 1, y + 1, z0 + 1, who)


def ward_crystal(Wd, cx, y, cz):
    """the village ward: a crystal on a dais in a ring of end rods (the script keeps monsters away from it)"""
    disc(Wd, cx, y, cz, 8.5, 'polished_voidstone')
    ring(Wd, cx, y, cz, 7.5, 8.6, 'chiseled_voidstone')
    ring(Wd, cx, y, cz, 3.5, 4.4, PURPUR)
    for x in range(cx - 1, cx + 2):
        for z in range(cz - 1, cz + 2):
            Wd.set(x, y + 1, z, OBS if (x - cx) * (z - cz) else 'voidstone_bricks')
    for k in range(5):
        Wd.set(cx, y + 2 + k, cz, 'rift_crystal_block' if k < 4 else AMETHYST)
    for (dx, dz) in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        Wd.set(cx + dx, y + 2, cz + dz, AMETHYST)
        Wd.set(cx + dx, y + 3, cz + dz, AMETHYST)
    for i in range(8):
        a = i / 8 * math.tau
        x, z = int(round(cx + math.cos(a) * 6)), int(round(cz + math.sin(a) * 6))
        Wd.set(x, y + 1, z, PILLAR)
        Wd.set(x, y + 2, z, END_ROD)


def build_veilhaven():
    Wd, M = W3(), Meta()
    rnd = random.Random(2201)
    cx, cz = VEIL_C
    T = VEIL_T
    tops = landmass(Wd, cx, cz, 50, T, 28, 2201, 'rift', amp=0.18, scale=20, hills=1.2, flat_r=42, min_y=lambda x, z: 46)
    tops.update(landmass(Wd, cx - 50, cz, 12, T, 16, 2202, 'rift', amp=0.2, scale=9, hills=0.6, flat_r=6))
    loft = landmass(Wd, cx - 30, cz - 44, 10, T + 22, 12, 2203, 'rift', amp=0.2, scale=8, hills=0.8)
    hangers(Wd, tops, rnd, 120, 'rift_crystal_block', 'voidstone', min_y=lambda x, z: 46)
    hangers(Wd, loft, rnd, 12, 'rift_crystal_block', AMETHYST)
    # plaza + the ward
    ward_crystal(Wd, cx, T, cz)
    # streets: a ring road and four spokes
    pm = ['voidstone_bricks', 'polished_voidstone', END_BRICKS]
    ring(Wd, cx, T, cz, 17.5, 19.6, 'voidstone_bricks')
    for a, b in (((cx - 9, cz), (cx - 54, cz)), ((cx + 9, cz), (cx + 40, cz)), ((cx, cz - 9), (cx, cz - 40)),
                 ((cx, cz + 9), (cx, cz + 40))):
        path(Wd, a, b, T, 1, pm, rnd)
    # houses around the ring: (angle, radius, height, who)
    homes = [(20, 30, 9, 'rift_lanternkeeper'), (75, 31, 8, None), (130, 30, 10, None), (200, 29, 8, 'riftkin'),
             (250, 31, 9, None), (305, 30, 8, 'riftkin'), (340, 31, 11, None)]
    for (deg, rad, h, who) in homes:
        a = math.radians(deg)
        hx, hz = int(round(cx + math.cos(a) * rad)), int(round(cz + math.sin(a) * rad))
        fx, fz = -math.cos(a), -math.sin(a)
        face = (int(round(fx)), 0) if abs(fx) > abs(fz) else (0, int(round(fz)))
        riftkin_house(Wd, M, hx, hz, T, rnd, face, h=h, who=who)
    # the Elder's hall: bigger, north of the plaza
    riftkin_house(Wd, M, cx, cz - 26, T, rnd, (0, 1), h=12, r=5.6, hall=True, who='rift_elder')
    # market south of the plaza
    for i, who in enumerate(('rift_weaver', 'riftkin', None)):
        market_stall(Wd, M, cx - 7 + i * 5, cz + 11, T, rnd, who=who)
    # the orchard (riftfruit trees) east
    for (dx, dz) in ((22, -14), (28, -6), (33, 4), (24, 12), (38, -12)):
        x, z = cx + dx, cz + dz
        if (x, z) in tops:
            rift_tree(Wd, x, tops[(x, z)] + 1, z, rnd)
    # the lookout (east edge): a square voidstone tower with a lantern crown
    lx, lz = cx + 42, cz + 4
    for yy in range(T + 1, T + 22):
        for dx in range(-2, 3):
            for dz in range(-2, 3):
                edge = max(abs(dx), abs(dz)) == 2
                if edge:
                    corner = abs(dx) == 2 and abs(dz) == 2
                    b = OBS if corner else ('voidstone_bricks' if yy % 5 else PILLAR)
                    if yy % 6 == 3 and not corner and (dx == 0 or dz == 0):
                        b = MAG_GLASS
                    Wd.set(lx + dx, yy, lz + dz, b)
                else:
                    Wd.set(lx + dx, yy, lz + dz, AIR)
    Wd.set(lx - 2, T + 1, lz, AIR)
    Wd.set(lx - 2, T + 2, lz, AIR)
    vent_pad(Wd, lx, T, lz)                      # an updraft lifts you to the top
    for dx in range(-3, 4):
        for dz in range(-3, 4):
            Wd.set(lx + dx, T + 22, lz + dz, 'polished_voidstone' if max(abs(dx), abs(dz)) < 3 else PURPUR)
    for dx in (-1, 0, 1):
        for dz in (-1, 0, 1):
            Wd.set(lx + dx, T + 22, lz + dz, AIR)
    for (dx, dz) in ((-3, -3), (3, -3), (-3, 3), (3, 3)):
        Wd.set(lx + dx, T + 23, lz + dz, PILLAR)
        Wd.set(lx + dx, T + 24, lz + dz, 'void_lantern')
    M.chest(Wd, lx + 2, T + 23, lz - 2, 'rift_village', 'west')
    # the weaver's loft (a hanging isle) and the vent that lifts you there
    vent_pad(Wd, cx - 28, T, cz - 30, rim='chiseled_voidstone')
    Wd.clear(cx - 29, T + 1, cz - 31, cx - 27, T + 30, cz - 29)
    for x, z, dx, dz in octagon(cx - 30, cz - 46, 3):
        if (x, z) in loft:
            Wd.set(x, loft[(x, z)] + 1, z, PUR_WOOL if (dx + dz) % 2 else MAG_WOOL)
    M.chest(Wd, cx - 30, T + 23, cz - 40, 'rift_cache', 'north')
    Wd.set(cx - 27, T + 23, cz - 44, 'void_lantern')
    # the west gate (current to the arrival isles)
    current_gate(Wd, cx - 56, T, cz, 'x', rnd)
    # lamp posts around the ring road
    for i in range(12):
        a = i / 12 * math.tau + 0.13
        x, z = int(round(cx + math.cos(a) * 21)), int(round(cz + math.sin(a) * 21))
        Wd.set(x, T + 1, z, 'voidstone_bricks')
        Wd.set(x, T + 2, z, RW_LOG)
        Wd.set(x, T + 3, z, 'void_lantern')
    # wandering folk around the plaza
    for (dx, dz) in ((6, 6), (-6, 5), (-5, -7), (7, -5)):
        M.person(Wd, cx + dx, T + 1, cz + dz, 'riftkin')
    tiles = tiles_grid('veilhaven', 160, -160, 2, 2, 44, 76, names=[['veilhaven_nw', 'veilhaven_ne'],
                                                                    ['veilhaven_sw', 'veilhaven_se']])
    M.extra.update(gate=[cx - 56, T + 1, cz], ward=[cx, T + 1, cz], centre=[cx, T + 1, cz], radius=60,
                   lift=[lx, T + 1, lz])
    return tiles, Wd, M


# ----------------------------------------------------------------------------------------------- Spirehold
SPIRE_C = (-352, 0)
SPIRE_T = 72


def spire(Wd, M, cx, cz, base, half, floors, fh, rnd, loot='rift_spire', vault=None, doors=('s',), balconies=True,
          taper=2, crown=10):
    """a spire of stacked purpur halls on obsidian ribs. Floors every fh blocks; a 3 x 3 lift shaft through every
    floor but the roof, an updraft vent at its foot (the Rift's lifts). Returns the floor heights."""
    lv = []
    top = base + floors * fh
    for k in range(floors + 1):
        lv.append(base + k * fh)
    for y in range(base, top + 1):
        k = (y - base) // fh
        h = half if k < floors - taper else half - 1      # the top halls are a little narrower
        for dx in range(-h, h + 1):
            for dz in range(-h, h + 1):
                x, z = cx + dx, cz + dz
                corner = abs(dx) == h and abs(dz) == h
                wall = max(abs(dx), abs(dz)) == h
                floor = (y - base) % fh == 0
                if corner:
                    Wd.set(x, y, z, OBS)
                elif wall:
                    band = (y - base) % fh == 0
                    if band:
                        b = CRY if (dx + dz) % 4 == 0 else PILLAR
                    elif (y - base) % fh in (3, 4, 5) and abs(dx if abs(dz) == h else dz) in (2, h - 2):
                        b = MAG_GLASS
                    else:
                        b = PURPUR
                    Wd.set(x, y, z, b)
                elif floor:
                    shaft = abs(dx) <= 1 and abs(dz) <= 1
                    if y == top:
                        Wd.set(x, y, z, OBS if shaft else PURPUR)
                    elif y == base:
                        Wd.set(x, y, z, 'updraft_vent' if shaft else 'polished_voidstone')
                    else:
                        Wd.set(x, y, z, AIR if shaft else (END_BRICKS if (dx + dz) % 2 else PURPUR))
                else:
                    Wd.set(x, y, z, AIR)
        # (the step in width leaves a ledge: cap it)
    for k in range(floors - taper, floors):
        if k <= 0:
            continue
        y = base + k * fh
        for dx in range(-half, half + 1):
            for dz in range(-half, half + 1):
                if max(abs(dx), abs(dz)) == half:
                    Wd.set(cx + dx, y, cz + dz, PURPUR)
                    Wd.set(cx + dx, y + 1, cz + dz, END_ROD if (dx + dz) % 4 == 0 and abs(dx) != abs(dz) else AIR)
    # lights in every hall: a void lantern on a chain off each ceiling corner
    for k in range(floors):
        y = base + (k + 1) * fh - 1
        h = max(2, (half if k < floors - taper else half - 1) - 2)       # never over the lift shaft
        for (sx, sz) in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
            hanging_lantern(Wd, cx + sx * h, y, cz + sz * h, 1)
    # ground doors
    dirs = {'n': (0, -1), 's': (0, 1), 'e': (1, 0), 'w': (-1, 0)}
    for d in doors:
        fx, fz = dirs[d]
        for j in (-1, 0, 1):
            for yy in (base + 1, base + 2, base + 3):
                Wd.set(cx + fx * half + fz * j, yy, cz + fz * half + fx * j, AIR)
        for j in (-2, 2):
            Wd.set(cx + fx * (half + 1) + fz * j, base + 1, cz + fz * (half + 1) + fx * j, OBS)
            Wd.set(cx + fx * (half + 1) + fz * j, base + 2, cz + fz * (half + 1) + fx * j, 'void_lantern')
    # balconies: every other floor, alternating sides, with a lantern on a chain
    order = ['e', 's', 'w', 'n']
    if balconies:
        for k in range(1, floors):
            if k % 2:
                continue
            d = order[(k // 2) % 4]
            fx, fz = dirs[d]
            h = half if k < floors - taper else half - 1
            y = base + k * fh
            for j in (-1, 0, 1):
                for yy in (y + 1, y + 2, y + 3):
                    Wd.set(cx + fx * h + fz * j, yy, cz + fz * h + fx * j, AIR)
            for out in range(1, 5):
                for j in range(-2, 3):
                    x, z = cx + fx * (h + out) + fz * j, cz + fz * (h + out) + fx * j
                    Wd.set(x, y, z, PURPUR if out < 4 and abs(j) < 2 else 'chiseled_voidstone')
                    if out == 4 or abs(j) == 2:
                        Wd.set(x, y + 1, z, PURPUR if (out + j) % 2 else END_ROD)
            hanging_lantern(Wd, cx + fx * (h + 3), y - 1, cz + fz * (h + 3), 2)
    # loot: a chest on a few floors, the vault on the top floor
    for k in range(1, floors):
        if k % 2 == 1:
            y = base + k * fh + 1
            h = (half if k < floors - taper else half - 1) - 1
            M.chest(Wd, cx + h, y, cz - h + 1, loot, 'west')
            Wd.set(cx + h, y, cz - h + 2, BARREL)
    if vault:
        y = base + (floors - 1) * fh + 1
        h = half - 2
        M.chest(Wd, cx - h, y, cz - h, vault, 'east')
        M.chest(Wd, cx + h, y, cz + h, vault, 'west')
        for (sx, sz) in ((-1, 1), (1, -1)):
            Wd.set(cx + sx * h, y, cz + sz * h, 'rift_crystal_block')
    # crown: an obsidian pyramid, a crystal spike and end rods
    y = top + 1
    h = half - 1
    while h >= 0:
        for dx in range(-h, h + 1):
            for dz in range(-h, h + 1):
                if max(abs(dx), abs(dz)) == h:
                    Wd.set(cx + dx, y, cz + dz, OBS if (dx + dz + y) % 3 else CRY)
        y += 1
        h -= 2 if h > 3 else 1
    for k in range(crown):
        Wd.set(cx, y + k, cz, 'rift_crystal_block' if k % 3 != 2 else AMETHYST)
    Wd.set(cx, y + crown, cz, END_ROD)
    return lv


def sky_bridge(Wd, a, b, y, rnd):
    """a purpur walkway between two spires (a and b: (x, z) on each wall), end rod rails"""
    (ax, az), (bx, bz) = a, b
    pts = line_pts((ax, az), (bx, bz), 0.4)
    dx, dz = bx - ax, bz - az
    L = math.hypot(dx, dz) or 1
    px, pz = -dz / L, dx / L
    done = set()
    for i, (x, z) in enumerate(pts):
        for j in (-1, 0, 1):
            c = (int(round(x + px * j)), int(round(z + pz * j)))
            if c in done:
                continue
            done.add(c)
            Wd.set(c[0], y, c[1], PURPUR if j == 0 else 'polished_voidstone')
            for yy in (y + 1, y + 2, y + 3):
                if Wd.get(c[0], yy, c[1]) in (PURPUR, MAG_GLASS, PILLAR, CRY, OBS):
                    Wd.set(c[0], yy, c[1], AIR)       # punch through the walls at each end
        for j in (-2, 2):
            c = (int(round(x + px * j)), int(round(z + pz * j)))
            if c not in done:
                Wd.set(c[0], y + 1, c[1], END_ROD if i % 6 == 0 else PURPUR, force=False)
    mid = pts[len(pts) // 2]
    hanging_lantern(Wd, int(mid[0]), y - 1, int(mid[1]), 3)


def build_spirehold():
    """the spire town: a great island of voidstone and end stone, four spires of stacked purpur halls on obsidian
    ribs (lifts in their hearts), sky bridges, lantern avenues, a sky dock for the Void Galleon"""
    Wd, M = W3(), Meta()
    rnd = random.Random(3301)
    cx, cz = SPIRE_C
    T = SPIRE_T
    tops = landmass(Wd, cx, cz, 52, T, 30, 3301, 'rift', amp=0.18, scale=24, hills=1.0, flat_r=44,
                    min_y=lambda x, z: 41)
    tops.update(landmass(Wd, cx + 45, cz, 11, T, 14, 3302, 'rift', amp=0.2, scale=9, hills=0.5, flat_r=6,
                         min_y=lambda x, z: 41))
    # the island's skin: end stone and purpur plazas instead of turf
    for (x, z), y in tops.items():
        d = math.hypot(x - cx, z - cz)
        if d < 46:
            n = fbm(3311, x, z, 7)
            Wd.set(x, y, z, END_STONE if n > 0.1 else (END_BRICKS if n > -0.3 else 'voidstone'))
    disc(Wd, cx, T, cz, 12, PURPUR)
    ring(Wd, cx, T, cz, 11, 12.5, OBS)
    hangers(Wd, tops, rnd, 160, 'rift_crystal_block', OBS, min_y=lambda x, z: 41)
    # avenues from the east landing to the great spire and around
    pm = [PURPUR, END_BRICKS, 'polished_voidstone']
    path(Wd, (cx + 12, cz), (cx + 50, cz), T, 1, pm, rnd)
    for x in range(cx + 14, cx + 46, 5):
        for s in (-3, 3):
            Wd.set(x, T + 1, cz + s, OBS)
            Wd.set(x, T + 2, cz + s, PILLAR)
            Wd.set(x, T + 3, cz + s, 'void_lantern')
    # the spires: great (centre), north, south-west, east
    great = spire(Wd, M, cx, cz - 2, T + 1, 7, 7, 11, rnd, vault='rift_spire_vault', doors=('e', 's'))
    north = spire(Wd, M, cx - 22, cz - 28, T + 1, 5, 5, 11, rnd, doors=('s', 'e'))
    south = spire(Wd, M, cx - 24, cz + 26, T + 1, 5, 4, 11, rnd, doors=('n', 'e'))
    east = spire(Wd, M, cx + 24, cz + 24, T + 1, 4, 4, 10, rnd, doors=('w', 'n'), taper=1)
    small = [(cx + 26, cz - 26, 3, 3, 9), (cx - 40, cz - 2, 3, 3, 9), (cx + 8, cz + 36, 3, 2, 9)]
    for (sx, sz, h, fl, fh) in small:
        spire(Wd, M, sx, sz, T + 1, h, fl, fh, rnd, loot='rift_spire', balconies=False, taper=0, crown=5)
    # sky bridges (floor 4 of the great spire to the north spire, floor 3 to the south-west spire)
    sky_bridge(Wd, (cx - 7, cz - 9), (cx - 17, cz - 23), great[4], rnd)
    sky_bridge(Wd, (cx - 7, cz + 5), (cx - 19, cz + 21), great[3], rnd)
    sky_bridge(Wd, (cx + 7, cz + 5), (cx + 20, cz + 20), great[3], rnd)
    # the sky dock: a wide balcony off the great spire's top hall, south side, with the gate to the galleon
    dock_y = great[6]
    for x in range(cx - 6, cx + 7):
        for z in range(cz + 6, cz + 20):
            Wd.set(x, dock_y, z, PURPUR if (x + z) % 3 else 'polished_voidstone')
            if abs(x - cx) == 6 or z == cz + 19:
                Wd.set(x, dock_y + 1, z, END_ROD if (x + z) % 4 == 0 else PURPUR)
    for x in (cx - 1, cx, cx + 1):
        for yy in (dock_y + 1, dock_y + 2, dock_y + 3):
            Wd.set(x, yy, cz + 5, AIR)
    for z in range(cz + 6, cz + 20, 3):
        for x in (cx - 5, cx + 5):
            support(Wd, x, dock_y - 1, z, OBS, 4)
    current_gate(Wd, cx, dock_y, cz + 14, 'z', rnd, plug=False)
    # the east landing gate (current to the arrival isles)
    current_gate(Wd, cx + 52, T, cz, 'x', rnd)
    # garden of crystals and void lanterns between the spires
    for _ in range(16):
        x, z = cx + rnd.randint(-44, 44), cz + rnd.randint(-44, 44)
        if (x, z) in tops and Wd.get(x, tops[(x, z)] + 1, z) in (None, AIR):
            if min(math.hypot(x - a, z - b) for a, b in ((cx, cz - 2), (cx - 22, cz - 28), (cx - 24, cz + 26),
                                                           (cx + 24, cz + 24))) > 11:
                crystal_spike(Wd, x, tops[(x, z)] + 1, z, rnd.randint(3, 8), rnd, ['rift_crystal_block', AMETHYST, OBS])
    # Obelith posts (the script garrisons sentinels here)
    posts = [[cx + 14, T + 5, cz - 14], [cx - 14, T + 5, cz + 12], [cx - 30, T + 8, cz], [cx + 30, T + 6, cz],
             [cx, great[3] + 3, cz - 16]]
    tiles = tiles_grid('spirehold', -416, -64, 2, 2, 40, 136, names=[['spirehold_nw', 'spirehold_ne'],
                                                                     ['spirehold_sw', 'spirehold_se']])
    M.extra.update(gate=[cx + 52, T + 1, cz], dock=[cx, dock_y + 1, cz + 14], centre=[cx, T + 1, cz], posts=posts,
                   great=[cx, cz - 2, great[0], great[-1]])
    return tiles, Wd, M


# ----------------------------------------------------------------------------------------------- the Void Galleon
GAL_X, GAL_Z0, GAL_Z1 = -352, 108, 203      # keel centre line (x) and stern / bow ends (z)
GAL_KEEL, GAL_DECK = 120, 131


def build_galleon():
    """a sky galleon off Spirehold: a purpur hull on an obsidian keel, a riftwood deck, two masts with void sails,
    a crystal figurehead, a stern castle with the captain's vault and a treasure hold below deck"""
    Wd, M = W3(), Meta()
    rnd = random.Random(4401)
    X, Z0, Z1, K, D = GAL_X, GAL_Z0, GAL_Z1, GAL_KEEL, GAL_DECK
    L = Z1 - Z0

    def along(t):
        if t < 0.08:
            return 0.78 + t / 0.08 * 0.14
        if t < 0.6:
            return 0.92 + 0.08 * math.sin((t - 0.08) / 0.52 * math.pi / 2)
        return max(0.0, (1 - t) / 0.4) ** 0.7

    def half_w(z, y):
        up = max(0.0, (y - K) / (D - K)) ** 0.55
        return 9.0 * along((z - Z0) / L) * (0.25 + 0.75 * up)
    hull = set()
    for z in range(Z0, Z1 + 1):
        for y in range(K, D + 1):
            w = half_w(z, y)
            if w < 0.6:
                continue
            for dx in range(-int(w), int(w) + 1):
                hull.add((X + dx, y, z))
    for (x, y, z) in hull:
        outer = any((x + a, y + b, z + c) not in hull for a, b, c in
                    ((1, 0, 0), (-1, 0, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)))
        if y == D:
            Wd.set(x, y, z, 'riftwood_planks' if not outer else 'chiseled_voidstone')
        elif outer:
            if y == K or (y == K + 1 and abs(x - X) <= 1):
                Wd.set(x, y, z, OBS)
            elif y == D - 1:
                Wd.set(x, y, z, 'chiseled_voidstone')
            elif (y - K) % 4 == 2 and z % 6 == 0 and y < D - 2:
                Wd.set(x, y, z, MAG_GLASS)            # portholes
            else:
                Wd.set(x, y, z, PURPUR if (y + z) % 7 else END_BRICKS)
        else:
            Wd.set(x, y, z, AIR)
    deck = {(x, z) for (x, y, z) in hull if y == D}
    for (x, z) in deck:
        if edge_of(deck, x, z):
            Wd.set(x, D + 1, z, PURPUR if (x + z) % 5 else END_ROD)
    # the hold: a floor, the hatch (an updraft lifts you back to the deck), chests and barrels
    hz = Z0 + 44
    for (x, y, z) in hull:
        if y == K + 2 and Z0 + 20 <= z <= Z1 - 22:
            if all((x + a, y, z + c) in hull for a, c in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                Wd.set(x, y, z, 'riftwood_planks')
    for dx in (-1, 0, 1):
        for dz in (-1, 0, 1):
            Wd.set(X + dx, D, hz + dz, AIR)
            Wd.set(X + dx, D + 1, hz + dz, AIR)
            Wd.set(X + dx, K + 2, hz + dz, 'updraft_vent')
    for (dx, dz) in ((-2, -2), (2, -2), (-2, 2), (2, 2)):
        Wd.set(X + dx, D + 1, hz + dz, PILLAR)
        Wd.set(X + dx, D + 2, hz + dz, 'void_lantern')
    i = 0
    for z in range(Z0 + 25, Z1 - 24, 6):
        if abs(z - hz) < 4:
            continue
        for side in (-1, 1):
            x = X + side * 4
            if (x, K + 3, z) in hull and (x + side, K + 3, z) in hull:
                if i % 3 == 0:
                    M.chest(Wd, x, K + 3, z, 'rift_galleon', 'east' if side < 0 else 'west')
                else:
                    Wd.set(x, K + 3, z, BARREL)
                    if i % 2:
                        Wd.set(x, K + 4, z, BARREL)
                i += 1
    for z in range(Z0 + 24, Z1 - 22, 10):
        if abs(z - hz) > 3:
            hanging_lantern(Wd, X, D - 1, z, 1)
    # masts and sails
    for mz, mh in ((Z0 + 30, 27), (Z0 + 60, 31)):
        for yy in range(K + 3, D + mh):
            Wd.set(X, yy, mz, RW_LOG)
        for yard in (D + 6, D + mh - 6):
            for dx in range(-8, 9):
                Wd.set(X + dx, yard, mz, RW_LOG)
        for yy in range(D + 7, D + mh - 6):
            belly = 1 if D + 10 < yy < D + mh - 9 else 0
            for dx in range(-7, 8):
                pat = (dx + yy) % 6 == 0 or (abs(dx) == 3 and yy % 4 == 0)
                Wd.set(X + dx, yy, mz + 1 + belly * (1 if abs(dx) < 5 else 0),
                       WHITE_WOOL if pat else (PUR_WOOL if abs(dx) < 5 else MAG_WOOL))
        for yy in range(D + 1, D + 7):
            pass
        Wd.set(X, D + mh, mz, 'rift_crystal_block')
        Wd.set(X, D + mh + 1, mz, END_ROD)
        for dx in (-8, 8):                                   # yard-arm lanterns
            hanging_lantern(Wd, X + dx, D + 5, mz, 1)
    # stern castle with the captain's cabin
    for z in range(Z0 + 1, Z0 + 18):
        for dx in range(-8, 9):
            if (X + dx, z) not in deck:
                continue
            wall = z == Z0 + 17 or edge_of(deck, X + dx, z) or abs(dx) == 8
            for yy in range(D + 1, D + 7):
                if yy == D + 6:
                    Wd.set(X + dx, yy, z, PURPUR)
                elif wall:
                    Wd.set(X + dx, yy, z, MAG_GLASS if yy in (D + 3, D + 4) and z % 3 == 0 else PURPUR)
                else:
                    Wd.set(X + dx, yy, z, AIR)
            if wall:
                Wd.set(X + dx, D + 7, z, END_ROD if (dx + z) % 4 == 0 else PURPUR)
    for yy in (D + 1, D + 2):
        Wd.set(X, yy, Z0 + 17, AIR)
    Wd.set(X - 1, D + 3, Z0 + 18, 'void_lantern')
    Wd.set(X + 1, D + 3, Z0 + 18, 'void_lantern')
    M.chest(Wd, X, D + 1, Z0 + 4, 'rift_galleon_vault', 'south')
    for dx in (-3, -2, 2, 3):
        Wd.set(X + dx, D + 1, Z0 + 3, BOOKS)
    Wd.set(X + 2, D + 1, Z0 + 7, CARTO)
    hanging_lantern(Wd, X, D + 5, Z0 + 9, 1)
    # the bow: a crystal figurehead reaching forward and up
    for k in range(9):
        Wd.set(X, D - 1 + k // 3, Z1 - 1 + k, 'rift_crystal_block' if k % 3 else AMETHYST)
    Wd.set(X, D + 2, Z1 + 8, END_ROD)
    # keel fins: crystals hanging from the hull; lanterns under the bilge
    for z in range(Z0 + 10, Z1 - 8, 7):
        for k in range(rnd.randint(2, 5)):
            Wd.set(X, K - 1 - k, z, 'rift_crystal_block' if k % 2 == 0 else AMETHYST)
    for z in range(Z0 + 14, Z1 - 12, 14):
        for side in (-1, 1):
            x = X + side * 3
            low = min((y for y in range(K, D) if (x, y, z) in hull), default=None)
            if low is not None:
                hanging_lantern(Wd, x, low - 1, z, 2)
    # the deck gate (current back to Spirehold's sky dock), between the second mast and the bow
    gz = Z0 + 76
    ring(Wd, X, D, gz, 1.5, 2.6, AMETHYST)
    Wd.set(X, D, gz, CRY)
    tiles = [('rift_galleon_stern', (-376, 104, 100), (48, 60, 54)),
             ('rift_galleon_bow', (-376, 104, 154), (48, 60, 62))]
    M.extra.update(gate=[X, D + 1, gz], deck=[X, D + 1, hz + 8], hatch=[X, K + 3, hz])
    return tiles, Wd, M


# ----------------------------------------------------------------------------------------------- the Rift's scatter
def build_rift_scatter():
    """bigger floating isles (rift_isle_5..9, up to 62 wide) and cloud banks (rift_cloud_3, 4); built at the origin
    of their own tile (local coordinates), placed by realm.js with a random rotation"""
    out = {}
    specs = [  # name, R, depth, seed, extras
        ('rift_isle_5', 26, 30, 5105, 'grove'), ('rift_isle_6', 24, 26, 5106, 'ruin'),
        ('rift_isle_7', 22, 24, 5107, 'drift'), ('rift_isle_8', 28, 30, 5108, 'twin'),
        ('rift_isle_9', 20, 22, 5109, 'spire'),
    ]
    for name, R, depth, seed, kind in specs:
        Wd, M = W3(), Meta()
        rnd = random.Random(seed)
        c = 31
        T = 44
        tops = landmass(Wd, c, c, R, T, depth, seed, 'rift', amp=0.2, scale=14, hills=2.2,
                        keep=lambda x, z: 1 <= x <= 61 and 1 <= z <= 61, min_y=lambda x, z: 2)
        if kind == 'twin':
            tops.update(landmass(Wd, c + 14, c - 12, 12, T + 9, 14, seed + 1, 'rift', amp=0.2, scale=9, hills=1.0,
                                 keep=lambda x, z: 1 <= x <= 61 and 1 <= z <= 61))
        hangers(Wd, tops, rnd, R * 3, 'rift_crystal_block', 'voidstone', min_y=lambda x, z: 0)
        keys = [k for k in tops if math.hypot(k[0] - c, k[1] - c) < R * 0.7]
        for _ in range(3 if kind == 'grove' else 1):
            x, z = rnd.choice(keys)
            rift_tree(Wd, x, tops[(x, z)] + 1, z, rnd)
        for _ in range(4):
            x, z = rnd.choice(keys)
            crystal_spike(Wd, x, tops[(x, z)] + 1, z, rnd.randint(3, 7), rnd, ['rift_crystal_block', AMETHYST])
        if kind == 'ruin':
            y = tops.get((c, c), T)
            for x, z, dx, dz in octagon(c, c, 6):
                Wd.set(x, y, z, 'voidstone_bricks' if (dx + dz) % 3 else END_BRICKS)
                Wd.clear(x, y + 1, z, x, y + 6, z)
                if max(abs(dx), abs(dz)) == 6 and rnd.random() < 0.7:
                    for yy in range(y + 1, y + 1 + rnd.randint(1, 5)):
                        Wd.set(x, yy, z, PURPUR if yy % 3 else PILLAR)
            M.chest(Wd, c, y + 1, c, 'rift_cache')
            Wd.set(c + 2, y + 1, c, 'void_lantern')
        if kind == 'drift':
            drift_formation(Wd, M, c, tops.get((c, c), T) + 1, c, rnd, frags=7, chest='rift_cache')
        if kind == 'spire':
            y = tops.get((c, c), T)
            spire(Wd, M, c, c, y, 3, 3, 8, rnd, loot='rift_cache', balconies=False, taper=0, crown=4, doors=('s',))
        if kind == 'twin':
            vent_pad(Wd, c + 6, tops.get((c + 6, c - 4), T), c - 4, rim='chiseled_voidstone')
        G = Grid((64, 96, 64))
        for (x, y, z), b in Wd.b.items():
            if 0 <= x < 64 and 0 <= y < 96 and 0 <= z < 64:
                G.b[(x, y, z)] = b
        out[name] = (G, M)
    for name, n, seed in (('rift_cloud_3', 7, 5203), ('rift_cloud_4', 5, 5204)):
        G = Grid((64, 12, 64))
        rnd = random.Random(seed)
        for i in range(n):
            px, pz = rnd.randint(12, 52), rnd.randint(12, 52)
            r = rnd.uniform(6, 11)
            for x in range(int(px - r * 1.6), int(px + r * 1.6) + 1):
                for z in range(int(pz - r), int(pz + r) + 1):
                    d = math.hypot((x - px) / 1.6, z - pz)
                    if d < r and 0 <= x < 64 and 0 <= z < 64:
                        th = int((1 - d / r) * 4 + fbm(seed, x, z, 5) * 1.5)
                        for y in range(5 - th // 2, 6 + th):
                            if 0 <= y < 12:
                                G.b[(x, y, z)] = 'rift_cloud'
        out[name] = (G, None)
    return out


# =============================================================================================== THE EMBER ABYSS
ABYSS_TOP = 80


def sanitize_liquids(Wd, fallback_lava=MAGMA, fallback_water=SBAS):
    """a liquid block must sit on something and be walled in on all four sides (by solid or the same liquid), or the
    structure would pour into the void: anything else turns to its fallback block"""
    changed = True
    while changed:
        changed = False
        for (x, y, z), b in list(Wd.b.items()):
            if b not in (LAVA, WATER):
                continue
            ok = True
            for a, c, d in ((1, 0, 0), (-1, 0, 0), (0, 0, 1), (0, 0, -1), (0, -1, 0)):
                n = Wd.b.get((x + a, y + c, z + d))
                if n is None or n == AIR or (n in (LAVA, WATER) and n != b):
                    ok = False
                    break
                if n not in (LAVA, WATER) and not Wd.solid(x + a, y + c, z + d):
                    ok = False
                    break
            if not ok:
                Wd.b[(x, y, z)] = fallback_lava if b == LAVA else fallback_water
                changed = True


def geyser_pad(Wd, x, y, z, rim=PBB):
    """a 3 x 3 geyser vent (top face at y) in a ring of polished basalt, with four magma tell-tales"""
    vent_pad(Wd, x, y, z, 'geyser_vent', rim=rim)
    for dx in range(-3, 4):
        for dz in range(-3, 4):
            if max(abs(dx), abs(dz)) == 3:
                Wd.set(x + dx, y, z + dz, PBAS)
                support(Wd, x + dx, y - 1, z + dz, BAS, 10)
    for (dx, dz) in ((-2, -2), (2, -2), (-2, 2), (2, 2)):
        Wd.set(x + dx, y, z + dz, MAGMA)
    for dx in range(-2, 3):
        for dz in range(-2, 3):
            support(Wd, x + dx, y - 1, z + dz, BS, 10)
    for (dx, dz) in ((-3, 0), (3, 0), (0, -3), (0, 3)):
        Wd.set(x + dx, y + 1, z + dz, PBB)
        Wd.set(x + dx, y + 2, z + dz, 'ember_lantern')


def basalt_spire(Wd, x, y, z, h, rnd):
    """a cluster of basalt columns"""
    for (dx, dz, k) in ((0, 0, 1.0), (1, 0, 0.7), (0, 1, 0.55), (-1, 0, 0.8), (0, -1, 0.6), (1, 1, 0.4)):
        for yy in range(y, y + max(1, int(h * k))):
            Wd.set(x + dx, yy, z + dz, BAS if (yy + dx) % 5 else PBAS)
    Wd.set(x, y + h, z, MAGMA if rnd.random() < 0.5 else 'ember_crystal_block')


def ember_spike(Wd, x, y, z, h, rnd):
    crystal_spike(Wd, x, y, z, h, rnd, ['ember_crystal_block', 'ember_crystal_block', BS])


def obsidian_obelisk(Wd, x, y, z, h=9):
    for yy in range(y, y + h):
        for dx in (0, 1):
            for dz in (0, 1):
                Wd.set(x + dx, yy, z + dz, OBS if (yy - y) % 4 else CRY)
    for dx in (0, 1):
        for dz in (0, 1):
            Wd.set(x + dx, y + h, z + dz, GILD)
    Wd.set(x, y + h + 1, z, 'ember_crystal_block')


def brazier(Wd, x, y, z, soul=False):
    Wd.set(x, y, z, PBB)
    Wd.set(x, y + 1, z, CHPB)
    Wd.set(x, y + 2, z, SOUL_FIRE_CAMP if soul else CAMPFIRE)


def kiln_hut(Wd, M, cx, cz, y, rnd, face, r=4.0, h=5, loot='abyss_village', who=None, big=False):
    """a Cinderfolk kiln-home: a round hut of polished blackstone on a basalt plinth, a stepped blackstone dome with
    a chimney (a campfire smokes on top), amber windows; inside a blast furnace, an anvil, barrels and a chest"""
    cells = octagon(cx, cz, r)
    cs = {(x, z) for x, z, _, _ in cells}
    for x, z, dx, dz in cells:
        Wd.set(x, y, z, PBAS if (dx + dz) % 2 else SBAS)
        support(Wd, x, y - 1, z, BS, 10)
        edge = edge_of(cs, x, z)
        for yy in range(y + 1, y + h + 1):
            if edge:
                corner = abs(abs(dx) - abs(dz)) <= 1 and max(abs(dx), abs(dz)) >= int(r) - 1
                if yy == y + 1:
                    b = PBAS
                elif corner:
                    b = BAS
                elif yy - y == 3 and (dx == 0 or dz == 0):
                    b = ORANGE_GLASS
                else:
                    b = PBB if (yy + dx + dz) % 7 else CPBB
                Wd.set(x, yy, z, b)
            else:
                Wd.set(x, yy, z, AIR)
    rr = r
    yy = y + h + 1
    while rr > 1.1:
        oc = octagon(cx, cz, rr)
        ocs = {(a, b) for a, b, _, _ in oc}
        for x, z, dx, dz in oc:
            if edge_of(ocs, x, z):
                Wd.set(x, yy, z, BS if (dx + dz + yy) % 3 else NBR)
            else:
                Wd.set(x, yy, z, AIR)
        rr -= 1.0
        yy += 1
    for k in range(3):
        Wd.set(cx, yy + k, cz, RNBR if k < 2 else NBR)
    Wd.set(cx, yy + 3, cz, CAMPFIRE)
    # door + lanterns
    fx, fz = face
    ri = int(r)
    dxw, dzw = cx + fx * ri, cz + fz * ri
    for k in (y + 1, y + 2):
        Wd.set(dxw, k, dzw, AIR)
    Wd.set(dxw + fx, y, dzw + fz, PBAS)
    Wd.set(dxw + fz, y + 3, dzw + fx, 'ember_lantern')
    Wd.set(dxw - fz, y + 3, dzw - fx, 'ember_lantern')
    hanging_lantern(Wd, cx, y + h, cz, 1, LANTERN)
    inner = [(x, z) for x, z, dx, dz in cells if not edge_of(cs, x, z) and (x, z) != (cx, cz)
             and abs(x - dxw) + abs(z - dzw) > 2]
    rnd.shuffle(inner)
    stuff = [CHEST('south'), BLAST('south'), ANVIL, BARREL, SMITH if big else BARREL, CRAFT]
    for (x, z), b in zip(inner, stuff):
        if b.startswith(mc('chest')):
            M.chest(Wd, x, y + 1, z, loot)
        else:
            Wd.set(x, y + 1, z, b)
    if who:
        M.person(Wd, dxw + fx * 2, y + 1, dzw + fz * 2, who)


def quench_well(Wd, cx, y, cz):
    """the heart of Kilnreach: a round basin of water (the only water in the Abyss) round the Quench Bell"""
    disc(Wd, cx, y, cz, 9.5, PBAS)
    ring(Wd, cx, y, cz, 8.6, 9.6, PBB)
    for x in range(cx - 7, cx + 8):
        for z in range(cz - 7, cz + 8):
            d = math.hypot(x - cx, z - cz)
            if d < 5.5:
                Wd.set(x, y - 2, z, SBAS)
                Wd.set(x, y - 3, z, BS)
            if 1.5 < d < 5.5:
                Wd.set(x, y, z, WATER)
                Wd.set(x, y - 1, z, WATER)
            elif d <= 1.5:
                Wd.set(x, y, z, PBB)
                Wd.set(x, y - 1, z, PBB)
            if 5.5 <= d < 7.0:
                Wd.set(x, y - 1, z, SBAS)
                Wd.set(x, y - 2, z, SBAS)
                Wd.set(x, y, z, SBAS)
                Wd.set(x, y + 1, z, PBB if d < 6.4 else AIR)
    # the bell on its pedestal in the middle, four lantern posts round the rim
    Wd.set(cx, y + 1, cz, CHPB)
    Wd.set(cx, y + 2, cz, BELL)
    for (dx, dz) in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        Wd.set(cx + dx, y + 1, cz + dz, PBB)
    for (dx, dz) in ((6, 6), (-6, 6), (6, -6), (-6, -6)):
        Wd.set(cx + dx, y + 1, cz + dz, PBAS)
        Wd.set(cx + dx, y + 2, cz + dz, PBAS)
        Wd.set(cx + dx, y + 3, cz + dz, 'ember_lantern')


def open_forge(Wd, M, x0, z0, y, rnd, who=None, loot='abyss_village', w=9, d=7):
    """an open-air smithy: a blackstone floor, basalt posts, a nether-brick roof, a walled lava trough, anvils and
    blast furnaces"""
    for x in range(x0, x0 + w):
        for z in range(z0, z0 + d):
            Wd.set(x, y, z, PBB if (x + z) % 3 else CPBB)
            support(Wd, x, y - 1, z, BS, 8)
            for yy in range(y + 1, y + 6):
                Wd.set(x, yy, z, AIR)
            Wd.set(x, y + 6, z, NBR if (x + z) % 2 else RNBR)
    for (x, z) in ((x0, z0), (x0 + w - 1, z0), (x0, z0 + d - 1), (x0 + w - 1, z0 + d - 1), (x0 + w // 2, z0),
                   (x0 + w // 2, z0 + d - 1)):
        for yy in range(y + 1, y + 6):
            Wd.set(x, yy, z, PBAS)
    # the trough: lava two deep, walled by blackstone, iron bars over it
    tz = z0 + d // 2
    for x in range(x0 + 2, x0 + w - 2):
        Wd.set(x, y, tz, LAVA)
        Wd.set(x, y - 1, tz, BS)
        Wd.set(x, y + 1, tz, IRON_BARS)
        for dz in (-1, 1):
            Wd.set(x, y, tz + dz, BS)
            Wd.set(x, y - 1, tz + dz, BS)
    Wd.set(x0 + 1, y, tz, BS)
    Wd.set(x0 + w - 2, y, tz, BS)
    for i, x in enumerate(range(x0 + 1, x0 + w - 1, 2)):
        Wd.set(x, y + 1, z0 + 1, BLAST('south') if i % 2 == 0 else ANVIL)
    Wd.set(x0 + w - 2, y + 1, z0 + d - 2, BARREL)
    M.chest(Wd, x0 + 1, y + 1, z0 + d - 2, loot, 'east')
    hanging_lantern(Wd, x0 + w // 2, y + 5, tz, 2, LANTERN)
    if who:
        M.person(Wd, x0 + w // 2, y + 1, z0 + d - 2, who)


def crimson_stall(Wd, M, x0, z0, y, who=None):
    for (dx, dz) in ((0, 0), (2, 0), (0, 2), (2, 2)):
        for yy in range(y + 1, y + 4):
            Wd.set(x0 + dx, yy, z0 + dz, CRIMSON_STEM)
    for dx in range(-1, 4):
        for dz in range(-1, 4):
            Wd.set(x0 + dx, y + 4, z0 + dz, mc('red_wool') if (dx + dz) % 2 else mc('orange_wool'))
    Wd.set(x0 + 1, y + 1, z0, BARREL)
    Wd.set(x0 + 1, y + 2, z0, 'ember_lantern')
    if who:
        M.person(Wd, x0 + 1, y + 1, z0 + 1, who)


def build_abyss_arrival():
    """the arrival plateaus: the old gateway plaza on a far bigger basalt landmass with stepped mesas, a geyser up to
    the Ashcrown mesa, ember spikes, ruined forges and two catapult geysers (west to Kilnreach, south to Dravkhar)"""
    Wd, M = W3(), Meta()
    rnd = random.Random(7101)
    T = ABYSS_TOP

    def centre(x, z):
        return -22 <= x <= 21 and -22 <= z <= 21

    def min_y(x, z):
        return 59 if centre(x, z) else 42
    tops = landmass(Wd, 0, 0, 52, T, 28, 7101, 'abyss', amp=0.2, scale=22, hills=0.0, flat_r=26, min_y=min_y,
                    tiers=2, tier_h=5)
    for (lx, lz, R, s) in ((-58, 10, 15, 7102), (6, 58, 15, 7103), (52, -30, 16, 7104), (-38, -48, 13, 7105),
                           (46, 40, 12, 7106)):
        tops.update(landmass(Wd, lx, lz, R, T, 22, s, 'abyss', amp=0.22, scale=11, hills=0.0, flat_r=6, min_y=min_y,
                             tiers=1, tier_h=5))
    # ------------------------------------------------ the old plaza and gateway (exact)
    for x in range(-5, 6):
        for z in range(-5, 6):
            if -4 <= x <= 4 and -4 <= z <= 4:
                Wd.set(x, T, z, 'cinder_bricks')
            Wd.clear(x, T + 1, z, x, T + 9, z)
    for i in range(-1, 4):
        for j in range(-1, 5):
            edge = i in (-1, 3) or j in (-1, 4)
            Wd.set(i - 1, T + 1 + j, 0, 'magma_vent' if edge else 'cinder_portal')

    def ground(x, z):
        return Wd.top(x, z, T + 14, T - 6)
    # ------------------------------------------------ roads of basalt and blackstone
    pm = ['cinder_bricks', PBAS, PBB, SBAS]
    for a, b in (((-5, 2), (-58, 10)), ((2, 5), (6, 52)), ((5, -2), (48, -28)), ((-3, -5), (-36, -44))):
        path(Wd, a, b, None, 1, pm, rnd, top_follow=ground)
    # ------------------------------------------------ catapult geysers
    cat = {'kilnreach': (-62, T, 12), 'dravkhar': (6, T, 62)}
    for (x, y, z) in cat.values():
        for xx in range(x - 4, x + 5):
            for zz in range(z - 4, z + 5):
                Wd.clear(xx, y + 1, zz, xx, y + 14, zz)
                Wd.set(xx, y, zz, PBAS)
                support(Wd, xx, y - 1, zz, BS, 12)
        geyser_pad(Wd, x, y, z)
    # ------------------------------------------------ the Ashcrown: a high mesa reached by a vertical geyser
    crown = landmass(Wd, 50, -32, 10, T + 22, 16, 7110, 'abyss', amp=0.15, scale=8, hills=0.0, flat_r=5,
                     tiers=1, tier_h=3)
    geyser_pad(Wd, 40, T, -20)
    Wd.clear(38, T + 1, -22, 42, T + 40, -18)
    obsidian_obelisk(Wd, 50, T + 23, -33, 7)
    M.chest(Wd, 47, T + 23, -30, 'abyss_cache', 'south')
    brazier(Wd, 53, T + 23, -29)
    # ------------------------------------------------ the scorched forge (a ruin with a cache)
    fx, fz = -34, -40
    for x in range(fx - 5, fx + 6):
        for z in range(fz - 4, fz + 5):
            y = ground(x, z)
            if y is None:
                continue
            Wd.set(x, y, z, PBB if (x + z) % 3 else CPBB)
            edge = abs(x - fx) == 5 or abs(z - fz) == 4
            if edge and rnd.random() < 0.75:
                for yy in range(y + 1, y + 1 + rnd.randint(1, 5)):
                    Wd.set(x, yy, z, PBB if yy % 3 else CPBB)
    gy = ground(fx, fz) or T
    Wd.set(fx, gy + 1, fz, BLAST('south'))
    Wd.set(fx + 2, gy + 1, fz, ANVIL)
    M.chest(Wd, fx - 2, gy + 1, fz, 'abyss_cache', 'east')
    # ------------------------------------------------ spikes, basalt columns, braziers, obelisks
    for _ in range(14):
        x, z = rnd.randint(-80, 80), rnd.randint(-80, 80)
        if (x, z) not in tops or math.hypot(x, z) < 16 or centre(x, z):
            continue
        if any(math.hypot(x - c[0], z - c[2]) < 8 for c in cat.values()) or math.hypot(x - 40, z + 20) < 6:
            continue
        if rnd.random() < 0.5:
            ember_spike(Wd, x, tops[(x, z)] + 1, z, rnd.randint(4, 8), rnd)
        else:
            basalt_spire(Wd, x, tops[(x, z)] + 1, z, rnd.randint(4, 9), rnd)
    for (x, z) in ((10, -3), (-10, 3), (3, 12), (-3, -12), (26, -12), (-24, 20)):
        y = ground(x, z)
        if y is not None:
            brazier(Wd, x, y + 1, z)
    for (x, z) in ((-14, -14), (14, 14)):
        y = ground(x, z)
        if y is not None:
            obsidian_obelisk(Wd, x, y + 1, z, 6)
    # lava pockets in the outer mesas (walled; never on the paths)
    for _ in range(10):
        x, z = rnd.randint(-70, 70), rnd.randint(-70, 70)
        if (x, z) in tops and math.hypot(x, z) > 30 and not centre(x, z):
            y = tops[(x, z)]
            if all(tops.get((x + a, z + b)) == y for a in range(-3, 4) for b in range(-3, 4)):
                for a in range(-2, 3):
                    for b in range(-2, 3):
                        if abs(a) + abs(b) <= 3:
                            Wd.set(x + a, y, z + b, LAVA if abs(a) + abs(b) <= 2 else MAGMA)
    hangers(Wd, tops, rnd, 140, 'ember_crystal_block', BAS, min_y=min_y)
    hangers(Wd, crown, rnd, 14, MAGMA, BAS)
    sanitize_liquids(Wd)
    tiles = [('abyss_arrival', (-22, 58, -22), (44, 36, 44))]
    xs = [(-86, 64), (-22, 44), (22, 64)]
    names = [['nw', 'n', 'ne'], ['w', None, 'e'], ['sw', 's', 'se']]
    for iz, (z0, sz) in enumerate(xs):
        for ix, (x0, sx) in enumerate(xs):
            n = names[iz][ix]
            if n:
                tiles.append((f'abyss_arrival_{n}', (x0, 40, z0), (sx, 88, sz)))
    M.extra.update(catapults={k: [v[0], v[1] + 1, v[2]] for k, v in cat.items()}, ashcrown=[50, T + 23, -32],
                   lift=[40, T + 1, -20])
    return tiles, Wd, M


# ----------------------------------------------------------------------------------------------- Kilnreach
KILN_C = (-224, 96)
KILN_T = 76


def build_kilnreach():
    """the Cinderfolk town: kiln-homes round the Quench Well, the Forgemother's hall, an open forge, nether-wart
    terraces, a crimson market, a watch-post with a catapult geyser home and one north to the Molten Sea"""
    Wd, M = W3(), Meta()
    rnd = random.Random(6601)
    cx, cz = KILN_C
    T = KILN_T
    tops = landmass(Wd, cx, cz, 50, T, 30, 6601, 'abyss', amp=0.18, scale=20, hills=0.0, flat_r=40,
                    min_y=lambda x, z: 45, tiers=2, tier_h=4)
    tops.update(landmass(Wd, cx + 46, cz - 4, 10, T, 14, 6602, 'abyss', amp=0.2, scale=8, hills=0.0, flat_r=6,
                         min_y=lambda x, z: 45))
    tops.update(landmass(Wd, cx - 2, cz - 46, 9, T, 14, 6603, 'abyss', amp=0.2, scale=8, hills=0.0, flat_r=6,
                         min_y=lambda x, z: 45))
    hangers(Wd, tops, rnd, 120, 'ember_crystal_block', BAS, min_y=lambda x, z: 45)
    quench_well(Wd, cx, T, cz)
    pm = [PBAS, SBAS, PBB, 'cinder_bricks']
    ring(Wd, cx, T, cz, 16.5, 18.6, PBB)
    for a, b in (((cx - 10, cz), (cx - 40, cz)), ((cx + 10, cz), (cx + 44, cz - 4)), ((cx, cz - 10), (cx - 2, cz - 44)),
                 ((cx, cz + 10), (cx, cz + 40))):
        path(Wd, a, b, T, 1, pm, rnd)
    homes = [(15, 29, 5, None), (60, 30, 6, 'cinderfolk'), (115, 29, 5, None), (160, 31, 6, 'cinderfolk'),
             (205, 29, 5, None), (240, 30, 5, None), (300, 30, 6, 'cinderfolk'), (330, 29, 5, None)]
    for (deg, rad, h, who) in homes:
        a = math.radians(deg)
        hx, hz = int(round(cx + math.cos(a) * rad)), int(round(cz + math.sin(a) * rad))
        fx, fz = -math.cos(a), -math.sin(a)
        face = (int(round(fx)), 0) if abs(fx) > abs(fz) else (0, int(round(fz)))
        kiln_hut(Wd, M, hx, hz, T, rnd, face, r=rnd.choice((3.6, 4.2)), h=h, who=who)
    kiln_hut(Wd, M, cx, cz - 26, T, rnd, (0, 1), r=6.5, h=7, who='abyss_forgemother', big=True)
    open_forge(Wd, M, cx + 14, cz + 20, T, rnd, who='abyss_ashsmith')
    M.person(Wd, cx + 7, T + 1, cz + 3, 'abyss_quenchwarden')
    # nether-wart terraces (west)
    for i in range(4):
        z = cz + 8 + i * 4
        for x in range(cx - 36, cx - 22):
            Wd.set(x, T, z, SOUL_SAND)
            Wd.set(x, T + 1, z, WART)
            Wd.set(x, T, z + 1, PBAS)
            Wd.set(x, T + 1, z + 1, AIR)
        Wd.set(cx - 37, T + 1, z, 'ember_lantern')
    for i, who in enumerate(('abyss_trader', 'cinderfolk', None)):
        crimson_stall(Wd, M, cx - 7 + i * 5, cz + 11, T, who=who)
    # lamp posts on the ring road
    for i in range(12):
        a = i / 12 * math.tau + 0.2
        x, z = int(round(cx + math.cos(a) * 20)), int(round(cz + math.sin(a) * 20))
        Wd.set(x, T + 1, z, PBAS)
        Wd.set(x, T + 2, z, PBAS)
        Wd.set(x, T + 3, z, 'ember_lantern')
    # the watch-post and its catapult geyser (east) and the north geyser to the Molten Sea
    east = (cx + 46, T, cz - 4)
    north = (cx - 2, T, cz - 46)
    for (x, y, z) in (east, north):
        for xx in range(x - 4, x + 5):
            for zz in range(z - 4, z + 5):
                Wd.clear(xx, y + 1, zz, xx, y + 14, zz)
                Wd.set(xx, y, zz, PBAS)
                support(Wd, xx, y - 1, zz, BS, 12)
        geyser_pad(Wd, x, y, z)
    for (dx, dz) in ((-6, -6), (6, -6), (-6, 6), (6, 6)):
        obsidian_obelisk(Wd, east[0] + dx, T + 1, east[2] + dz, 5)
    for (x, z) in ((cx + 30, cz - 30), (cx - 32, cz - 26), (cx + 34, cz + 28)):
        if (x, z) in tops:
            basalt_spire(Wd, x, tops[(x, z)] + 1, z, rnd.randint(5, 9), rnd)
    for (dx, dz) in ((5, 7), (-6, 6), (-7, -5), (6, -6)):
        M.person(Wd, cx + dx, T + 1, cz + dz + (3 if dz > 0 else -3), 'cinderfolk')
    sanitize_liquids(Wd)
    tiles = tiles_grid('kilnreach', -288, 32, 2, 2, 44, 72, names=[['kilnreach_nw', 'kilnreach_ne'],
                                                                   ['kilnreach_sw', 'kilnreach_se']])
    M.extra.update(ward=[cx, T + 1, cz], centre=[cx, T + 1, cz], radius=60, well=[cx, T, cz],
                   catapults={'home': [east[0], T + 1, east[2]], 'sea': [north[0], T + 1, north[2]]})
    return tiles, Wd, M


# ----------------------------------------------------------------------------------------------- Dravkhar
DRAV_C = (32, 320)
DRAV_T = 74


def forge_hall(Wd, M, x0, z0, y, w, d, rnd, loot='abyss_forge', along='x'):
    """a long forge hall: blackstone walls with red nether-brick bands, a flat roof with smoking chimneys, a row of
    blast furnaces and anvils, a chest"""
    for x in range(x0, x0 + w):
        for z in range(z0, z0 + d):
            edge = x in (x0, x0 + w - 1) or z in (z0, z0 + d - 1)
            Wd.set(x, y, z, PBB)
            support(Wd, x, y - 1, z, BS, 8)
            for yy in range(y + 1, y + 8):
                if edge:
                    corner = x in (x0, x0 + w - 1) and z in (z0, z0 + d - 1)
                    if corner:
                        b = PBAS
                    elif yy == y + 4:
                        b = RNBR
                    elif yy in (y + 2, y + 3) and (x + z) % 4 == 0:
                        b = ORANGE_GLASS
                    else:
                        b = PBB if (x + yy + z) % 6 else CPBB
                    Wd.set(x, yy, z, b)
                else:
                    Wd.set(x, yy, z, AIR)
            Wd.set(x, y + 8, z, NBR if edge else BS)
            if edge and (x + z) % 2 == 0:
                Wd.set(x, y + 9, z, PBB)
    long_x = along == 'x'
    n = w if long_x else d
    for i in range(2, n - 2, 2):
        x, z = (x0 + i, z0 + 1) if long_x else (x0 + 1, z0 + i)
        Wd.set(x, y + 1, z, BLAST('south' if long_x else 'east') if i % 4 == 2 else ANVIL)
    # the door in the middle of the long side facing the street
    mx, mz = (x0 + w // 2, z0 + d - 1) if long_x else (x0 + w - 1, z0 + d // 2)
    for yy in (y + 1, y + 2, y + 3):
        Wd.set(mx, yy, mz, AIR)
    Wd.set(mx - 1 if long_x else mx, y + 3, mz if long_x else mz - 1, 'ember_lantern')
    M.chest(Wd, x0 + w - 2, y + 1, z0 + d - 2, loot, 'west' if long_x else 'north')
    Wd.set(x0 + 1, y + 1, z0 + d - 2, BARREL)
    for i in range(3, n - 2, 6):
        x, z = (x0 + i, z0 + d // 2) if long_x else (x0 + w // 2, z0 + i)
        hanging_lantern(Wd, x, y + 7, z, 2, LANTERN)
    # chimneys
    for i in (2, n - 3):
        x, z = (x0 + i, z0 + 1) if long_x else (x0 + 1, z0 + i)
        for yy in range(y + 9, y + 13):
            Wd.set(x, yy, z, RNBR)
        Wd.set(x, y + 13, z, CAMPFIRE)
        Wd.set(x, y + 8, z, RNBR)


def round_tower(Wd, M, cx, cz, y, r, h, rnd, lift=True, chest=None):
    """a fortress tower: polished blackstone, magma arrow-slits, a crenellated top with braziers; a vertical geyser
    in its heart throws you to the top"""
    cells = octagon(cx, cz, r)
    cs = {(x, z) for x, z, _, _ in cells}
    for x, z, dx, dz in cells:
        Wd.set(x, y, z, PBB)
        support(Wd, x, y - 1, z, BS, 14)
        edge = edge_of(cs, x, z)
        for yy in range(y + 1, y + h):
            if edge:
                b = PBB if (yy - y) % 6 else RNBR
                if (yy - y) % 6 == 3 and (dx == 0 or dz == 0):
                    b = MAGMA
                Wd.set(x, yy, z, b)
            else:
                Wd.set(x, yy, z, AIR)
        Wd.set(x, y + h, z, PBB if not (abs(dx) <= 1 and abs(dz) <= 1) or not lift else AIR)
        if edge and (dx + dz) % 2 == 0:
            Wd.set(x, y + h + 1, z, PBB)
    if lift:
        vent_pad(Wd, cx, y, cz, 'geyser_vent')
    for (dx, dz) in ((int(r) - 1, 0), (-int(r) + 1, 0)):
        brazier(Wd, cx + dx, y + h + 1, cz + dz)
    if chest:
        M.chest(Wd, cx, y + h + 1, cz + int(r) - 1, chest, 'north')
    hanging_lantern(Wd, cx + int(r) - 1, y + h - 1, cz, 2, LANTERN)
    hanging_lantern(Wd, cx - int(r) + 1, y + h - 1, cz, 2, LANTERN)


def build_dravkhar():
    """the forge-fortress city: a walled basalt plateau, crenellated walls with four corner towers and a north
    gatehouse, forge halls along the streets, a stepped Great Forge Keep round a walled lava forge, vaults on top"""
    Wd, M = W3(), Meta()
    rnd = random.Random(8801)
    cx, cz = DRAV_C
    T = DRAV_T
    tops = landmass(Wd, cx, cz, 54, T, 34, 8801, 'abyss', amp=0.15, scale=24, hills=0.0, flat_r=46,
                    min_y=lambda x, z: 41, tiers=1, tier_h=4, turf=False)
    tops.update(landmass(Wd, cx, cz - 52, 12, T, 16, 8802, 'abyss', amp=0.15, scale=9, hills=0.0, flat_r=8,
                         min_y=lambda x, z: 41, turf=False))
    hangers(Wd, tops, rnd, 180, MAGMA, BAS, min_y=lambda x, z: 41, maxlen=8)
    W = 38                                              # wall half size
    # courtyard paving
    for x in range(cx - W + 2, cx + W - 1):
        for z in range(cz - W + 2, cz + W - 1):
            n = fbm(8811, x, z, 6)
            Wd.set(x, T, z, PBAS if n > 0.15 else (SBAS if n > -0.3 else BS))
    # the walls: 3 thick, 13 high, a wall-walk and crenellations
    for x in range(cx - W, cx + W + 1):
        for z in range(cz - W, cz + W + 1):
            m = max(abs(x - cx), abs(z - cz))
            if W - 2 <= m <= W:
                support(Wd, x, T, z, BS, 12)
                for yy in range(T + 1, T + 13):
                    b = PBB if m in (W, W - 2) else BS
                    if m == W and yy % 5 == 0:
                        b = RNBR
                    Wd.set(x, yy, z, b)
                Wd.set(x, T + 13, z, PBB)
                if m == W and (x + z) % 2 == 0:
                    Wd.set(x, T + 14, z, PBB)
                if m == W and (x + z) % 16 == 0:
                    Wd.set(x, T + 14, z, 'ember_lantern')
    # stairs up to the wall-walk inside each side (simple stone steps)
    for k in range(12):
        Wd.set(cx - 20 + k, T + 1 + k, cz - W + 3, PBB)
        Wd.set(cx + 20 - k, T + 1 + k, cz + W - 3, PBB)
    # corner towers (geyser lifts) and the gatehouse
    for (sx, sz) in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
        round_tower(Wd, M, cx + sx * W, cz + sz * W, T, 5.5, 24, rnd, chest='abyss_forge' if sx == sz else None)
    gz = cz - W
    for x in range(cx - 3, cx + 4):
        for z in range(gz - 1, gz + 4):
            for yy in range(T + 1, T + 8):
                Wd.set(x, yy, z, AIR)
            Wd.set(x, T, z, PBB)
    for x in range(cx - 3, cx + 4):
        Wd.set(x, T + 8, gz - 1, IRON_BARS)
        Wd.set(x, T + 7, gz - 1, IRON_BARS)
    for sx in (-1, 1):
        round_tower(Wd, M, cx + sx * 8, gz - 1, T, 3.6, 18, rnd, lift=False)
    for x in range(cx - 5, cx + 6):
        Wd.set(x, T + 9, gz - 2, CHPB if x % 2 else GILD)
    # outside the gate: the landing geyser (catapult back to the arrival plateaus) and the approach
    land = (cx, T, cz - 52)
    for xx in range(land[0] - 4, land[0] + 5):
        for zz in range(land[2] - 4, land[2] + 5):
            Wd.clear(xx, T + 1, zz, xx, T + 14, zz)
            Wd.set(xx, T, zz, PBAS)
            support(Wd, xx, T - 1, zz, BS, 12)
    geyser_pad(Wd, *land)
    path(Wd, (cx, cz - 47), (cx, gz - 2), T, 2, [PBB, PBAS, SBAS], rnd)
    for z in range(cz - 46, gz - 2, 4):
        brazier(Wd, cx - 4, T + 1, z)
        brazier(Wd, cx + 4, T + 1, z)
    # the avenue to the keep
    path(Wd, (cx, gz + 3), (cx, cz - 14), T, 2, [PBB, CPBB, PBB], rnd)
    # forge halls along the courtyard
    halls = [(cx - 34, cz - 32, 16, 9, 'x'), (cx + 18, cz - 32, 16, 9, 'x'), (cx - 34, cz - 12, 9, 18, 'z'),
             (cx + 25, cz - 12, 9, 18, 'z'), (cx - 34, cz + 14, 16, 9, 'x'), (cx + 18, cz + 22, 16, 9, 'x')]
    for (x0, z0, w, d, al) in halls:
        forge_hall(Wd, M, x0, z0, T, w, d, rnd, along=al)
    # the Great Forge Keep: three stepped tiers round a walled lava forge, a geyser shaft to the top
    kx, kz = cx, cz + 4
    tiers = [(15, T, 13), (11, T + 13, 11), (7, T + 24, 10)]
    for ti, (hw, y0, h) in enumerate(tiers):
        for x in range(kx - hw, kx + hw + 1):
            for z in range(kz - hw, kz + hw + 1):
                m = max(abs(x - kx), abs(z - kz))
                Wd.set(x, y0, z, PBB if ti else PBAS)
                for yy in range(y0 + 1, y0 + h):
                    if m == hw:
                        corner = abs(x - kx) == hw and abs(z - kz) == hw
                        b = PBAS if corner else (RNBR if (yy - y0) % 5 == 0 else PBB)
                        if (yy - y0) % 5 == 3 and (x + z) % 3 == 0 and not corner:
                            b = ORANGE_GLASS
                        Wd.set(x, yy, z, b)
                    else:
                        Wd.set(x, yy, z, AIR)
                Wd.set(x, y0 + h, z, PBB)
                if m == hw and (x + z) % 2 == 0:
                    Wd.set(x, y0 + h + 1, z, PBB)
    # doors: north gate of the keep
    for x in range(kx - 1, kx + 2):
        for yy in range(T + 1, T + 5):
            Wd.set(x, yy, kz - 15, AIR)
    Wd.set(kx - 2, T + 4, kz - 16, 'ember_lantern')
    Wd.set(kx + 2, T + 4, kz - 16, 'ember_lantern')
    # the forge: a walled lava pool under hanging chains, blast furnaces and anvils round it
    for x in range(kx - 3, kx + 4):
        for z in range(kz + 1, kz + 8):
            m = max(abs(x - kx), abs(z - kz - 4))
            if m <= 2:
                Wd.set(x, T, z, LAVA)
                Wd.set(x, T - 1, z, BS)
            elif m == 3:
                Wd.set(x, T, z, BS)
                Wd.set(x, T + 1, z, CHPB if (x + z) % 2 else GILD)
    for (x, z) in ((kx - 5, kz + 2), (kx + 5, kz + 2), (kx - 5, kz + 6), (kx + 5, kz + 6)):
        Wd.set(x, T + 1, z, BLAST('east' if x < kx else 'west'))
    Wd.set(kx, T + 1, kz + 10, ANVIL)
    for (x, z) in ((kx - 2, kz + 2), (kx + 2, kz + 6), (kx, kz + 4)):
        for yy in range(T + 5, T + 12):
            Wd.set(x, yy, z, CHAIN)
        Wd.set(x, T + 4, z, LANTERN)
    M.chest(Wd, kx - 12, T + 1, kz + 12, 'abyss_forge', 'north')
    M.chest(Wd, kx + 12, T + 1, kz + 12, 'abyss_forge', 'north')
    # the geyser shaft (north-west of the forge) through every tier to the roof
    sx, sz = kx - 5, kz - 5                           # inside even the top tier's walls
    for ti, (hw, y0, h) in enumerate(tiers):
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1):
                if ti == 0:
                    Wd.set(sx + dx, y0, sz + dz, 'geyser_vent')
                else:
                    Wd.set(sx + dx, y0, sz + dz, AIR)
                Wd.set(sx + dx, y0 + h, sz + dz, AIR)
    # the third tier's roof: the vault and the crown brazier
    ry = tiers[2][1] + tiers[2][2]
    M.chest(Wd, kx + 4, ry + 1, kz + 4, 'abyss_forge_vault', 'north')
    M.chest(Wd, kx - 4, ry + 1, kz + 4, 'abyss_forge_vault', 'north')
    for x in range(kx - 1, kx + 2):
        for z in range(kz - 1, kz + 2):
            Wd.set(x, ry + 1, z, GILD if (x - kx) * (z - kz) else CHPB)
    Wd.set(kx, ry + 2, kz, MAGMA)
    Wd.set(kx, ry + 3, kz, SOUL_FIRE_CAMP)
    for (dx, dz) in ((6, -6), (-6, 6), (6, 6)):      # (the fourth corner is the shaft's mouth)
        brazier(Wd, kx + dx, ry + 1, kz + dz)
    # second tier: a gallery of chests round the shaft, lanterns
    y2 = tiers[1][1]
    M.chest(Wd, kx + 8, y2 + 1, kz - 8, 'abyss_forge', 'west')
    Wd.set(kx + 8, y2 + 1, kz - 7, BARREL)
    for (dx, dz) in ((-8, 8), (8, 8)):
        Wd.set(kx + dx, y2 + 1, kz + dz, BLAST('north'))
    hanging_lantern(Wd, kx, y2 + 10, kz, 3, LANTERN)
    # courtyard braziers and obelisks; Slagback posts
    for (dx, dz) in ((-22, -22), (22, -22), (-22, 26), (22, 26), (-14, 0), (14, 0)):
        brazier(Wd, cx + dx, T + 1, cz + dz)
    for (dx, dz) in ((-28, 2), (28, 2)):
        obsidian_obelisk(Wd, cx + dx, T + 1, cz + dz, 8)
    posts = [[cx - 20, T + 1, cz - 20], [cx + 20, T + 1, cz - 20], [cx - 20, T + 1, cz + 30], [cx + 20, T + 1, cz + 30],
             [cx, tiers[1][1] + 1, kz - 8]]
    # outside the walls: ember spikes and basalt on the rim of the plateau
    for _ in range(18):
        x, z = cx + rnd.randint(-54, 54), cz + rnd.randint(-54, 54)
        if (x, z) in tops and max(abs(x - cx), abs(z - cz)) > W + 6:
            if math.hypot(x - land[0], z - land[2]) > 8 and abs(x - cx) > 6:
                (ember_spike if rnd.random() < 0.5 else basalt_spire)(Wd, x, tops[(x, z)] + 1, z, rnd.randint(4, 9), rnd)
    sanitize_liquids(Wd)
    tiles = tiles_grid('dravkhar', -32, 256, 2, 2, 40, 124, names=[['dravkhar_nw', 'dravkhar_ne'],
                                                                   ['dravkhar_sw', 'dravkhar_se']])
    M.extra.update(centre=[cx, T + 1, cz], gate=[cx, T + 1, gz - 3], catapult=[land[0], T + 1, land[2]], posts=posts,
                   keep=[kx, T + 1, kz], vault=[kx, ry + 1, kz])
    return tiles, Wd, M


# ----------------------------------------------------------------------------------------------- the Molten Sea
SEA_C = (-256, -160)
SEA_T = 72
SEA_LAVA = 68            # lava surface (blocks 66..68); bridges form at 69


def rune_platform(Wd, x, z, y=SEA_LAVA + 1):
    """a 5 x 5 blackstone landing at bridge height with the rune in the middle"""
    for dx in range(-2, 3):
        for dz in range(-2, 3):
            Wd.set(x + dx, y, z + dz, PBB if max(abs(dx), abs(dz)) < 2 else CHPB)
            for yy in range(y + 1, y + 6):
                Wd.set(x + dx, yy, z + dz, AIR)
            support(Wd, x + dx, y - 1, z + dz, BS, 8)
    Wd.set(x, y, z, 'bridge_rune')
    for (dx, dz) in ((-2, -2), (2, 2)):
        Wd.set(x + dx, y + 1, z + dz, PBB)
        Wd.set(x + dx, y + 2, z + dz, 'ember_lantern')


def build_dreadnought(Wd, M, rnd):
    """an iron-and-blackstone dreadnought moored in the lava: a hull sunk to the lava line, a deck of polished
    blackstone, cannons along both rails, two smoking stacks, an engine room with a caged furnace heart, a hold of
    chests and a stern castle with the captain's vault. Returns (hatch, deck, vault)"""
    X0, X1, Zc = -300, -212, -205
    K, D = 58, 76
    L = X1 - X0

    def half_w(x, y):
        t = (x - X0) / L                          # 0 stern .. 1 bow (the bow points east)
        if t < 0.06:
            along = 0.8 + t / 0.06 * 0.2
        elif t < 0.72:
            along = 1.0
        else:
            along = max(0.0, (1 - t) / 0.28) ** 0.75
        up = max(0.0, (y - K) / (D - K)) ** 0.45
        return 11.0 * along * (0.3 + 0.7 * up)
    hull = set()
    for x in range(X0, X1 + 1):
        for y in range(K, D + 1):
            w = half_w(x, y)
            if w < 0.6:
                continue
            for dz in range(-int(w), int(w) + 1):
                hull.add((x, y, Zc + dz))
    for (x, y, z) in hull:
        outer = any((x + a, y + b, z + c) not in hull for a, b, c in
                    ((1, 0, 0), (-1, 0, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)))
        if y == D:
            Wd.set(x, y, z, PBB if not outer else GILD if (x % 7 == 0) else CHPB)
        elif outer:
            if y <= SEA_LAVA + 1:
                b = BS if (x + y) % 5 else CPBB
            elif y == SEA_LAVA + 2:
                b = IRON
            elif (y - K) % 5 == 1 and x % 6 == 0 and y < D - 1:
                b = ORANGE_GLASS
            else:
                b = PBB if (x + y + z) % 9 else RNBR
            Wd.set(x, y, z, b)
        else:
            Wd.set(x, y, z, AIR)
    deck = {(x, z) for (x, y, z) in hull if y == D}
    for (x, z) in deck:
        if edge_of(deck, x, z):
            Wd.set(x, D + 1, z, PBB if (x + z) % 2 else IRON_BARS)
    # decks inside: the hold floor (K + 3) and the gun deck (K + 10)
    for (x, y, z) in hull:
        if y in (K + 3, K + 10) and all((x + a, y, z + c) in hull for a, c in ((1, 0), (-1, 0), (0, 1), (0, -1))):
            Wd.set(x, y, z, PBB if y == K + 10 else SBAS)
    # stairs: the boarding hatch (south side, just above the lava) -> gun deck -> top deck
    hx = -258
    hatch_z = max(z for (x, y, z) in hull if x == hx and y == SEA_LAVA + 1)
    for yy in (SEA_LAVA + 2, SEA_LAVA + 3):
        Wd.set(hx, yy, hatch_z, AIR)
        Wd.set(hx + 1, yy, hatch_z, AIR)
    # a geyser in the hold lifts you through the decks (3 x 3 shafts)
    lx, lz = -252, Zc
    for y in (K + 3, K + 10, D):
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1):
                Wd.set(lx + dx, y, lz + dz, 'geyser_vent' if y == K + 3 else AIR)
    for dx in (-1, 0, 1):
        for dz in (-1, 0, 1):
            Wd.set(lx + dx, D + 1, lz + dz, AIR)
    # a gangway from the hatch down into the gun deck level
    for k in range(7):
        y = SEA_LAVA + 2 - (k // 2)
        z = hatch_z - 1 - k
        for dx in (0, 1):
            Wd.set(hx + dx, y - 1, z, PBB)
            Wd.set(hx + dx, y, z, AIR)
            Wd.set(hx + dx, y + 1, z, AIR)
    # the hold: chests and barrels in rows
    i = 0
    for x in range(X0 + 14, X1 - 18, 5):
        if abs(x - lx) < 3 or abs(x - hx) < 3:
            continue
        for side in (-1, 1):
            z = Zc + side * 5
            if (x, K + 4, z) in hull and (x, K + 4, z + side) in hull:
                if i % 3 == 0:
                    M.chest(Wd, x, K + 4, z, 'abyss_dreadnought', 'north' if side > 0 else 'south')
                else:
                    Wd.set(x, K + 4, z, BARREL)
                i += 1
    # the engine room (aft, on the hold floor): the furnace heart caged in iron bars, blast furnaces round it
    ex = X0 + 10
    for dx in (-1, 0, 1):
        for dz in (-1, 0, 1):
            Wd.set(ex + dx, K + 3, Zc + dz, MAGMA)
            Wd.set(ex + dx, K + 4, Zc + dz, SHROOM if dx == dz == 0 else IRON_BARS)
            Wd.set(ex + dx, K + 5, Zc + dz, IRON_BARS if (dx or dz) else MAGMA)
    for dz in (-3, 3):
        for dx in (-2, 0, 2):
            Wd.set(ex + dx, K + 4, Zc + dz, BLAST('north' if dz > 0 else 'south'))
    # the gun deck: cannons through the hull (iron muzzles), lanterns
    for x in range(X0 + 12, X1 - 14, 6):
        for side in (-1, 1):
            zz = [z for (xx, yy, z) in hull if xx == x and yy == K + 12]
            if not zz:
                continue
            z = max(zz) if side > 0 else min(zz)
            Wd.set(x, K + 12, z, IRON)
            Wd.set(x, K + 11, z - side, PBB)
            Wd.set(x, K + 12, z - side, mc('polished_blackstone_wall'))
    for x in range(X0 + 9, X1 - 10, 8):
        if abs(x - lx) < 3:
            continue                                  # not over the geyser shaft
        hanging_lantern(Wd, x, K + 15, Zc, 1, LANTERN)
        hanging_lantern(Wd, x, K + 9, Zc, 1, LANTERN)
    # top deck: cannons on the rails, two stacks, a bow ram
    for x in range(X0 + 16, X1 - 14, 7):
        for side in (-1, 1):
            zz = [z for (xx, z) in deck if xx == x]
            if not zz:
                continue
            z = (max(zz) - 1) if side > 0 else (min(zz) + 1)
            Wd.set(x, D + 1, z, CHPB)
            Wd.set(x, D + 2, z, IRON)
            Wd.set(x, D + 2, z + side, IRON)
    for sx in (-276, -240):
        for dx in range(-2, 2):
            for dz in range(-2, 2):
                edge = dx in (-2, 1) or dz in (-2, 1)
                for yy in range(D + 1, D + 17):
                    Wd.set(sx + dx, yy, Zc + dz, (RNBR if yy % 4 == 0 else NBR) if edge else AIR)
        for dx in (-1, 0):
            for dz in (-1, 0):
                Wd.set(sx + dx, D + 16, Zc + dz, CAMPFIRE)
                Wd.set(sx + dx, D, Zc + dz, MAGMA)
        for dx in range(-3, 3):
            for dz in range(-3, 3):
                if dx in (-3, 2) or dz in (-3, 2):
                    Wd.set(sx + dx, D + 12, Zc + dz, IRON_BARS)
    for k in range(8):
        for dz in (-1, 0, 1):
            if abs(dz) <= 1 - k // 6:
                Wd.set(X1 + k - 1, K + 6 + k // 3, Zc + dz, GILD if k % 2 else IRON)
    # the stern castle: two storeys, the captain's vault on top
    for x in range(X0 + 1, X0 + 16):
        for z in range(Zc - 10, Zc + 11):
            if (x, z) not in deck:
                continue
            wall = x in (X0 + 1, X0 + 15) or edge_of(deck, x, z) or abs(z - Zc) >= 10
            for yy in range(D + 1, D + 13):
                if yy in (D + 6, D + 12):
                    Wd.set(x, yy, z, PBB)
                elif wall:
                    Wd.set(x, yy, z, ORANGE_GLASS if yy in (D + 3, D + 9) and (x + z) % 3 == 0 else PBB)
                else:
                    Wd.set(x, yy, z, AIR)
            if wall and (x + z) % 2 == 0:
                Wd.set(x, D + 13, z, PBB)
    for yy in (D + 1, D + 2, D + 3):
        Wd.set(X0 + 15, yy, Zc, AIR)
    for k in range(5):                                    # a stair to the upper storey
        Wd.set(X0 + 13 - k, D + 1 + k, Zc - 6, PBB)
        Wd.set(X0 + 13 - k, D + 6, Zc - 6, AIR)
        Wd.set(X0 + 13 - k, D + 6, Zc - 7, AIR)
    vault = (X0 + 4, D + 7, Zc)
    M.chest(Wd, X0 + 4, D + 7, Zc - 2, 'abyss_dreadnought_vault', 'east')
    M.chest(Wd, X0 + 4, D + 7, Zc + 2, 'abyss_dreadnought_vault', 'east')
    Wd.set(X0 + 4, D + 7, Zc, GILD)
    Wd.set(X0 + 4, D + 8, Zc, 'ember_lantern')
    hanging_lantern(Wd, X0 + 8, D + 5, Zc, 1, LANTERN)
    hanging_lantern(Wd, X0 + 8, D + 11, Zc, 1, LANTERN)
    Wd.set(X0 + 1, D + 14, Zc, CHPB)
    Wd.set(X0 + 1, D + 15, Zc, SOUL_FIRE_CAMP)
    return (hx, SEA_LAVA + 2, hatch_z), (-252, D + 1, Zc), vault


def build_molten_sea():
    """a vast lava lake in a ring of basalt cliffs, three islands with forge ruins, bridge runes that raise
    obsidian bridges across the lava, a forge tower on the biggest island and the dreadnought moored in the north"""
    Wd, M = W3(), Meta()
    rnd = random.Random(9901)
    cx, cz = SEA_C
    T, LV = SEA_T, SEA_LAVA
    tops = landmass(Wd, cx, cz, 84, T, 30, 9901, 'abyss', amp=0.1, scale=30, hills=0.0, flat_r=0, min_y=lambda x, z: 41,
                    tiers=2, tier_h=4)

    def lake_r(x, z):
        return 64 * (1 + 0.12 * fbm(9902, x, z, 22))
    for (x, z) in list(tops):
        d = math.hypot(x - cx, z - cz)
        r = lake_r(x, z)
        if d < r:
            for y in range(LV + 1, T + 14):
                Wd.pop(x, y, z)
            for y in (LV - 2, LV - 1, LV):
                Wd.set(x, y, z, LAVA)
            Wd.set(x, LV - 3, z, BAS)
            Wd.set(x, LV - 4, z, BS)
            tops[(x, z)] = LV
        elif d < r + 4:
            # a shelving shore of smooth basalt
            sy = LV + 1 + int((d - r) * 0.9)
            for y in range(sy + 1, T + 14):
                Wd.pop(x, y, z)
            Wd.set(x, sy, z, SBAS if (x + z) % 4 else MAGMA)
            tops[(x, z)] = sy
    # islands
    isles = {'i1': (-250, -120, 9, 72), 'i2': (-290, -150, 10, 73), 'i3': (-230, -178, 8, 71)}
    for k, (ix, iz, R, top) in isles.items():
        for x in range(ix - R - 3, ix + R + 4):
            for z in range(iz - R - 3, iz + R + 4):
                d = math.hypot(x - ix, z - iz)
                r = R * (1 + 0.2 * fbm(9920 + int(k[1]), x, z, 7))
                if d >= r:
                    continue
                kk = 1 - d / r
                ty = LV + 1 + int((top - LV - 1) * min(1.0, kk * 2.2))
                for y in range(LV - 4, ty + 1):
                    Wd.set(x, y, z, column_palette_abyss(x, y, z, ty, kk, rnd, 9910 + len(k)))
                tops[(x, z)] = ty
    # the forge tower on the second island, ruins on the others
    ix, iz, _, top = isles['i2']
    round_tower(Wd, M, ix, iz, top, 4.6, 16, rnd, chest='abyss_forge')
    ix, iz, _, top = isles['i1']
    for x in range(ix - 4, ix + 5):
        for z in range(iz - 4, iz + 5):
            if max(abs(x - ix), abs(z - iz)) == 4 and rnd.random() < 0.7:
                for yy in range(top + 1, top + 1 + rnd.randint(1, 4)):
                    Wd.set(x, yy, z, PBB if yy % 2 else CPBB)
    M.chest(Wd, ix, top + 1, iz, 'abyss_cache', 'south')
    brazier(Wd, ix + 2, top + 1, iz + 2)
    ix, iz, _, top = isles['i3']
    obsidian_obelisk(Wd, ix - 1, top + 1, iz - 1, 8)
    M.chest(Wd, ix + 3, top + 1, iz, 'abyss_cache', 'west')
    # the dreadnought (moored on the north side)
    hatch, deck, vault = build_dreadnought(Wd, M, rnd)
    # bridge runes: (a, b) world (x, z) pairs; a bridge forms between them at y LV + 1
    pairs = [((-250, -92), (-250, -109)), ((-259, -124), (-279, -146)), ((-246, -129), (-232, -168)),
             ((-230, -186), (hatch[0], hatch[2] + 3)), ((-301, -150), (-326, -150))]
    for a, b in pairs:
        rune_platform(Wd, *a)
        rune_platform(Wd, *b)
    # the south rim: the landing geyser from Kilnreach, a lookout
    land = (-256, T, -80)
    for xx in range(land[0] - 4, land[0] + 5):
        for zz in range(land[2] - 4, land[2] + 5):
            Wd.clear(xx, T + 1, zz, xx, T + 14, zz)
            Wd.set(xx, T, zz, PBAS)
            support(Wd, xx, T - 1, zz, BS, 14)
    geyser_pad(Wd, *land)
    path(Wd, (-256, -84), (-250, -92), T, 1, [PBB, PBAS], rnd,
         top_follow=lambda x, z: (Wd.top(x, z, T + 8, LV) or T))
    # cliff-top decoration
    for _ in range(26):
        x, z = cx + rnd.randint(-90, 90), cz + rnd.randint(-90, 90)
        if (x, z) in tops and tops[(x, z)] >= T and math.hypot(x - cx, z - cz) > 72:
            if math.hypot(x - land[0], z - land[2]) > 8:
                (ember_spike if rnd.random() < 0.6 else basalt_spire)(Wd, x, tops[(x, z)] + 1, z, rnd.randint(4, 10), rnd)
    hangers(Wd, tops, rnd, 260, 'ember_crystal_block', BAS, min_y=lambda x, z: 41, maxlen=8)
    sanitize_liquids(Wd)
    tiles = tiles_grid('molten_sea', -352, -256, 3, 3, 40, 72,
                       names=[['molten_sea_nw', 'molten_sea_n', 'molten_sea_ne'],
                              ['molten_sea_w', 'molten_sea_c', 'molten_sea_e'],
                              ['molten_sea_sw', 'molten_sea_s', 'molten_sea_se']])
    bridges = [{'a': [a[0], LV + 1, a[1]], 'b': [b[0], LV + 1, b[1]]} for a, b in pairs]
    M.extra.update(centre=[cx, LV + 1, cz], catapult=[land[0], T + 1, land[2]], bridges=bridges, lava=LV,
                   hatch=list(hatch), deck=list(deck), vault=list(vault), radius=96,
                   isles={k: [v[0], v[3] + 1, v[1]] for k, v in isles.items()})
    return tiles, Wd, M


# ----------------------------------------------------------------------------------------------- the Abyss's scatter
def build_abyss_scatter():
    """bigger basalt mesas (abyss_isle_4..7, up to 60 wide) and an ash bank (abyss_cloud_2), local coordinates"""
    out = {}
    specs = [('abyss_isle_4', 25, 28, 7404, 'forge'), ('abyss_isle_5', 22, 24, 7405, 'spires'),
             ('abyss_isle_6', 27, 30, 7406, 'pool'), ('abyss_isle_7', 20, 22, 7407, 'geyser')]
    for name, R, depth, seed, kind in specs:
        Wd, M = W3(), Meta()
        rnd = random.Random(seed)
        c, T = 31, 44
        tops = landmass(Wd, c, c, R, T, depth, seed, 'abyss', amp=0.2, scale=14, hills=0.0, tiers=2, tier_h=4,
                        keep=lambda x, z: 1 <= x <= 61 and 1 <= z <= 61, min_y=lambda x, z: 2)
        hangers(Wd, tops, rnd, R * 3, 'ember_crystal_block', BAS, min_y=lambda x, z: 0)
        keys = [k for k in tops if math.hypot(k[0] - c, k[1] - c) < R * 0.75]
        for _ in range(5):
            x, z = rnd.choice(keys)
            (ember_spike if rnd.random() < 0.5 else basalt_spire)(Wd, x, tops[(x, z)] + 1, z, rnd.randint(3, 8), rnd)
        y = tops.get((c, c), T)
        if kind == 'forge':
            for x in range(c - 5, c + 6):
                for z in range(c - 4, c + 5):
                    Wd.set(x, y, z, PBB if (x + z) % 3 else CPBB)
                    Wd.clear(x, y + 1, z, x, y + 7, z)
                    if (abs(x - c) == 5 or abs(z - c) == 4) and rnd.random() < 0.7:
                        for yy in range(y + 1, y + 1 + rnd.randint(1, 5)):
                            Wd.set(x, yy, z, PBB if yy % 3 else NBR)
            Wd.set(c, y + 1, c, BLAST('south'))
            Wd.set(c + 2, y + 1, c, ANVIL)
            M.chest(Wd, c - 2, y + 1, c, 'abyss_cache', 'east')
        elif kind == 'spires':
            for i in range(6):
                a = i / 6 * math.tau
                x, z = int(c + math.cos(a) * 8), int(c + math.sin(a) * 8)
                if (x, z) in tops:
                    basalt_spire(Wd, x, tops[(x, z)] + 1, z, 8 + i, rnd)
            obsidian_obelisk(Wd, c, y + 1, c, 7)
            M.chest(Wd, c + 3, y + 1, c, 'abyss_cache', 'west')
        elif kind == 'pool':
            for x in range(c - 4, c + 5):
                for z in range(c - 4, c + 5):
                    if math.hypot(x - c, z - c) < 3.6:
                        Wd.set(x, y, z, LAVA)
                        Wd.set(x, y - 1, z, BS)
                    elif math.hypot(x - c, z - c) < 4.8:
                        Wd.set(x, y, z, PBB)
                        Wd.clear(x, y + 1, z, x, y + 4, z)
            brazier(Wd, c + 6, y + 1, c)
            M.chest(Wd, c - 6, y + 1, c, 'abyss_cache', 'east')
        elif kind == 'geyser':
            geyser_pad(Wd, c, y, c)
            Wd.clear(c - 2, y + 1, c - 2, c + 2, y + 30, c + 2)
            ledge = landmass(Wd, c + 10, c - 10, 6, y + 20, 8, seed + 3, 'abyss', amp=0.2, scale=6, hills=0.0,
                             keep=lambda x, z: 1 <= x <= 61 and 1 <= z <= 61)
            M.chest(Wd, c + 10, ledge.get((c + 10, c - 10), y + 20) + 1, c - 10, 'abyss_cache', 'south')
        sanitize_liquids(Wd)
        G = Grid((64, 96, 64))
        for (x, yy, z), b in Wd.b.items():
            if 0 <= x < 64 and 0 <= yy < 96 and 0 <= z < 64:
                G.b[(x, yy, z)] = b
        out[name] = (G, M)
    G = Grid((64, 12, 64))
    rnd = random.Random(7502)
    for i in range(6):
        px, pz = rnd.randint(12, 52), rnd.randint(12, 52)
        r = rnd.uniform(7, 12)
        for x in range(int(px - r * 1.5), int(px + r * 1.5) + 1):
            for z in range(int(pz - r), int(pz + r) + 1):
                d = math.hypot((x - px) / 1.5, z - pz)
                if d < r and 0 <= x < 64 and 0 <= z < 64:
                    th = int((1 - d / r) * 3 + fbm(7502, x, z, 5) * 1.5)
                    for yy in range(5 - th // 2, 6 + th):
                        if 0 <= yy < 12:
                            G.b[(x, yy, z)] = 'ash_cloud'
    out['abyss_cloud_2'] = (G, None)
    return out


# =============================================================================================== everything
FIXED = {'rift_arrival', 'abyss_arrival'}       # the old centre tiles keep their box (portals and sims rely on it)


def crop(G):
    """crop a Grid to the cells it sets: (offset, new Grid)"""
    xs = [k[0] for k in G.b]
    ys = [k[1] for k in G.b]
    zs = [k[2] for k in G.b]
    x0, y0, z0 = min(xs), min(ys), min(zs)
    out = Grid((max(xs) - x0 + 1, max(ys) - y0 + 1, max(zs) - z0 + 1))
    out.b = {(x - x0, y - y0, z - z0): b for (x, y, z), b in G.b.items()}
    return (x0, y0, z0), out


def fit_tiles(S, tiles):
    out = []
    for name, (ox, oy, oz), size in tiles:
        G = S[name]
        if name in FIXED:
            out.append((name, (ox, oy, oz), size))
            continue
        if not any(b != AIR for b in G.b.values()):
            del S[name]
            continue
        (dx, dy, dz), G2 = crop(G)
        S[name] = G2
        out.append((name, (ox + dx, oy + dy, oz + dz), G2.size))
    return out


def _owner(tiles, x, y, z):
    for name, (ox, oy, oz), (sx, sy, sz) in tiles:
        if ox <= x < ox + sx and oy <= y < oy + sy and oz <= z < oz + sz:
            return name
    return None


def vent_centres(Wd):
    """the middle of every 3 x 3 vent pad: [x, y + 1 (where you stand), z, 'u' updraft | 'g' geyser, top] where top is
    how high its blast carries you: just under the shaft's ceiling, else just over the tower round it, else 30 up"""
    out = []
    for (x, y, z), b in Wd.b.items():
        if b not in ('updraft_vent', 'geyser_vent'):
            continue
        if not all(Wd.b.get((x + dx, y, z + dz)) == b for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1))):
            continue
        top = None
        for yy in range(y + 2, y + 90):
            if any(Wd.solid(x + dx, yy, z + dz) for dx in (-1, 0, 1) for dz in (-1, 0, 1)):
                top = yy - 2
                break
        if top is None:
            ring = [yy for yy in range(y + 1, y + 90) for dx in range(-3, 4) for dz in range(-3, 4)
                    if max(abs(dx), abs(dz)) >= 2 and Wd.solid(x + dx, yy, z + dz)]
            top = max(ring) + 2 if ring and max(ring) > y + 4 else y + 31
        out.append([x, y + 1, z, 'u' if b == 'updraft_vent' else 'g', top])
    return sorted(out)


def build_all():
    """-> (S {tile name: Grid}, DATA) DATA = {sites: {realm: [site]}, meta: {tile: {chests, folk}}, scatter: {...}}"""
    S, sites, meta = {}, {'rift': [], 'abyss': []}, {}
    plan = [('rift', 'rift_arrival', build_rift_arrival, dict(kind='arrival', first=True)),
            ('rift', 'veilhaven', build_veilhaven, dict(kind='village', near=260, name='Veilhaven')),
            ('rift', 'spirehold', build_spirehold, dict(kind='city', near=260, name='Spirehold')),
            ('rift', 'rift_galleon', build_galleon, dict(kind='ship', near=230, name='the Void Galleon')),
            ('abyss', 'abyss_arrival', build_abyss_arrival, dict(kind='arrival', first=True)),
            ('abyss', 'kilnreach', build_kilnreach, dict(kind='village', near=260, name='Kilnreach')),
            ('abyss', 'dravkhar', build_dravkhar, dict(kind='city', near=260, name='Dravkhar')),
            ('abyss', 'molten_sea', build_molten_sea, dict(kind='sea', near=280, name='the Molten Sea'))]
    for realm, sid, fn, info in plan:
        tiles, Wd, M = fn()
        T = cut(Wd, tiles)
        S.update(T)
        tiles = fit_tiles(S, tiles)
        for name, o, size in tiles:
            meta.setdefault(name, {})
        for (x, y, z, loot) in M.chests:
            meta[_owner(tiles, x, y, z)].setdefault('chests', []).append([x, y, z, loot])
        for (x, y, z, role) in M.folk:
            meta[_owner(tiles, x, y, z)].setdefault('folk', []).append([x, y, z, role])
        xs = [t[1][0] for t in tiles] + [t[1][0] + t[2][0] for t in tiles]
        zs = [t[1][2] for t in tiles] + [t[1][2] + t[2][2] for t in tiles]
        site = dict(id=sid, realm=realm, tiles=[[n, list(o)] for n, o, _ in tiles],
                    box=[min(xs), min(zs), max(xs) - 1, max(zs) - 1], **info, **M.extra)
        site['vents'] = vent_centres(Wd)
        if sid in FIXED:       # the centre tile is already a site of its own (lib.js SITES)
            site['tiles'] = [t for t in site['tiles'] if t[0] != sid]
        sites[realm].append(site)
    meta = {k: v for k, v in meta.items() if v}
    scatter = {'rift': {'isles': [], 'clouds': [], 'chests': {}}, 'abyss': {'isles': [], 'clouds': [], 'chests': {}}}
    for realm, fn in (('rift', build_rift_scatter), ('abyss', build_abyss_scatter)):
        for name, (G, M) in fn().items():
            _, G = crop(G)
            S[name] = G
            (scatter[realm]['clouds'] if 'cloud' in name else scatter[realm]['isles']).append(name)
            if M and M.chests:
                scatter[realm]['chests'][name] = sorted({c[3] for c in M.chests})[0]
    return S, dict(sites=sites, meta=meta, scatter=scatter)


if __name__ == '__main__':
    import time
    t = time.time()
    S, D = build_all()
    vox = sum(g.size[0] * g.size[1] * g.size[2] for g in S.values())
    print(len(S), 'tiles', f'{vox / 1e6:.1f} M voxels', f'{time.time() - t:.1f}s')
    for k, g in sorted(S.items()):
        assert g.size[0] <= 64 and g.size[2] <= 64, k
    for realm, L in D['sites'].items():
        for s in L:
            print(realm, s['id'], len(s['tiles']), 'tiles', s['box'])
