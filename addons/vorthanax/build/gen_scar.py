"""The Glowscar Wastes: procedurally built structures (.mcstructure voxel grids) for the irradiated
wasteland dimension - the ruins of a fallen city under a sickly green sky.

  build_scar_structures() -> (S, META, SCATTER)
  python3 gen_scar.py     -> runs the checks and renders preview/dev/scar_structs_*.png

Fixed sites
  scar_arrival            the Last Light Outpost: walled survivor camp around the return gateway
  ground_zero_{nw,ne,sw,se}  Ground Zero: the 110-block blast crater where Skarnox bursts out of the
                          ruined reactor; the Tyrant's Altar (summoning console) stands on the south rim
  reactor_vault           the Fission Vault: entrance hut, long stairwell, a deep complex with a
                          crystal-lit reactor hall and a sealed vault
Scatter pieces (footprint <= 48x48): ruined towers, rubble fields, crystal fields, a sludge pool,
a bunker and a survivor camp.

World conventions: local y=0 is world y=40 unless META[name]['oy'] says otherwise. The script lays
the ground first (bedrock / scarstone / ashen_soil, ground top = world 46, feet = world 47), then
places the structure with void=True: unset voxels keep the world, explicit minecraft:air carves.
Anything below world 40 (crater floor, vault) builds its own shell because below it is the void."""
import math, os, random, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen_world import Grid, fbm  # noqa: E402

SQ2 = math.sqrt(2.0)


# ===================================================================== BLOCK PALETTE
def mc(n):
    return 'minecraft:' + n


AIR = mc('air')
# custom blocks of the add-on (namespace added by Grid.bytes)
SOIL, STONE, BRICK, CBRICK = 'ashen_soil', 'scarstone', 'scarstone_bricks', 'cracked_scarstone_bricks'
CRYSTAL, RUST, SLUDGE, PORTAL = 'fission_crystal', 'rust_plating', 'glow_sludge', 'glowscar_portal'
CUSTOM = (SOIL, STONE, BRICK, CBRICK, CRYSTAL, RUST, SLUDGE, PORTAL)

_STATELESS = '''cobblestone mossy_cobblestone stone_bricks mossy_stone_bricks cracked_stone_bricks polished_andesite
andesite tuff_bricks deepslate_bricks polished_deepslate blackstone polished_blackstone_bricks
cracked_polished_blackstone_bricks smooth_basalt calcite obsidian crying_obsidian glowstone shroomlight gray_concrete
light_gray_concrete black_concrete green_concrete lime_concrete cyan_concrete green_stained_glass lime_stained_glass
gray_stained_glass glass_pane iron_bars copper_block oxidized_copper cut_copper oxidized_cut_copper
waxed_oxidized_copper spruce_planks dark_oak_planks oak_fence spruce_fence crafting_table smithing_table
cartography_table fletching_table bookshelf white_wool gray_wool red_wool slime gravel coarse_dirt air'''.split()

COBBLE, MCOBBLE, SBRICK, CSBRICK = mc('cobblestone'), mc('mossy_cobblestone'), mc('stone_bricks'), mc('cracked_stone_bricks')
PANDESITE, ANDESITE, TUFFB = mc('polished_andesite'), mc('andesite'), mc('tuff_bricks')
DEEPB, PDEEP, BLACKSTONE = mc('deepslate_bricks'), mc('polished_deepslate'), mc('blackstone')
PBB, CPBB, SBASALT = mc('polished_blackstone_bricks'), mc('cracked_polished_blackstone_bricks'), mc('smooth_basalt')
CALCITE, OBSIDIAN, CRYING, GLOWSTONE, SHROOM = (mc('calcite'), mc('obsidian'), mc('crying_obsidian'),
                                                 mc('glowstone'), mc('shroomlight'))
GCON, LGCON, BCON = mc('gray_concrete'), mc('light_gray_concrete'), mc('black_concrete')
GRCON, LCON, CCON = mc('green_concrete'), mc('lime_concrete'), mc('cyan_concrete')
GRGLASS, LGLASS, GYGLASS, PANE, BARS = (mc('green_stained_glass'), mc('lime_stained_glass'), mc('gray_stained_glass'),
                                        mc('glass_pane'), mc('iron_bars'))
COPPER, OXCOPPER, CUTCOPPER, OXCUT, WOXCOPPER = (mc('copper_block'), mc('oxidized_copper'), mc('cut_copper'),
                                                 mc('oxidized_cut_copper'), mc('waxed_oxidized_copper'))
SPLANKS, DPLANKS, OFENCE, SFENCE = mc('spruce_planks'), mc('dark_oak_planks'), mc('oak_fence'), mc('spruce_fence')
CRAFT, SMITH, CARTO, FLETCH, BOOKS = (mc('crafting_table'), mc('smithing_table'), mc('cartography_table'),
                                      mc('fletching_table'), mc('bookshelf'))
WWOOL, GWOOL, RWOOL, SLIME, GRAVEL, CDIRT = (mc('white_wool'), mc('gray_wool'), mc('red_wool'), mc('slime'),
                                            mc('gravel'), mc('coarse_dirt'))
BASALT = mc('basalt[pillar_axis=y]')
VERDANT = mc('verdant_froglight[pillar_axis=y]')
OCHRE = mc('ochre_froglight[pillar_axis=y]')
LANTERN = mc('lantern[hanging=false]')
HLANTERN = mc('lantern[hanging=true]')
TORCH = mc('torch[torch_facing_direction=top]')
CAMPFIRE = mc('campfire[minecraft:cardinal_direction=north,extinguished=false]')
BARREL = mc('barrel[facing_direction=1,open_bit=false]')
BELL = mc('bell[attachment=standing,direction=0,toggle_bit=false]')

# Bedrock stair weirdo_direction: the high/back side points toward +x / -x / +z / -z
DE, DW, DS, DN = 0, 1, 2, 3
DVEC = {DE: (1, 0), DW: (-1, 0), DS: (0, 1), DN: (0, -1)}
OPP = {DE: DW, DW: DE, DS: DN, DN: DS}
FACE = {DE: 'east', DW: 'west', DS: 'south', DN: 'north'}


def slog(axis='y'):
    return mc(f'spruce_log[pillar_axis={axis}]')


def dlog(axis='y'):
    return mc(f'dark_oak_log[pillar_axis={axis}]')


def stair(kind, d, up=False):
    """kind: stone_brick | polished_blackstone_brick | deepslate_brick | spruce | dark_oak"""
    return mc(f'{kind}_stairs[weirdo_direction={d},upside_down_bit={"true" if up else "false"}]')


def slab(kind, top=False):
    """kind: stone_brick | spruce | polished_blackstone_brick"""
    return mc(f'{kind}_slab[minecraft:vertical_half={"top" if top else "bottom"}]')


def chest_block(face):
    return mc(f'chest[minecraft:cardinal_direction={face}]')


def allowed_blocks():
    A = {mc(n) for n in _STATELESS} | set(CUSTOM)
    A |= {BASALT, VERDANT, OCHRE, LANTERN, HLANTERN, TORCH, CAMPFIRE, BARREL, BELL}
    for a in 'xyz':
        A |= {slog(a), dlog(a)}
    for k in ('stone_brick', 'polished_blackstone_brick', 'deepslate_brick', 'spruce', 'dark_oak'):
        for d in range(4):
            A |= {stair(k, d, False), stair(k, d, True)}
    for k in ('stone_brick', 'spruce', 'polished_blackstone_brick'):
        A |= {slab(k, False), slab(k, True)}
    A |= {chest_block(f) for f in ('north', 'south', 'east', 'west')}
    return A


def base_name(b):
    return b.split('[')[0].split(':')[-1]


# blocks a mob or villager cannot stand on (for the spot checks)
NOT_FLOOR = {'air', 'torch', 'lantern', 'campfire', 'chest', 'bell', 'glass_pane', 'iron_bars', 'spruce_fence',
             'oak_fence', 'glow_sludge', 'glowscar_portal', 'stone_brick_slab', 'spruce_slab',
             'polished_blackstone_brick_slab'}

PROFESSIONS = set('farmer fisherman shepherd fletcher librarian cartographer cleric armorer weaponsmith toolsmith '
                  'butcher leatherworker mason'.split())
GUARD_MOBS = {'husk', 'zombie', 'skeleton', 'stray', 'iron_golem'}
LOOT = {'scar_common', 'scar_rare', 'scar_vault'}


# ===================================================================== SMALL HELPERS
def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def wpick(rnd, items):
    if isinstance(items, str):
        return items
    tot = sum(w for _, w in items)
    r = rnd.random() * tot
    for b, w in items:
        r -= w
        if r <= 0:
            return b
    return items[-1][0]


def ang_noise(seed, th, k=20.0, s=8.0, o=3):
    """smooth periodic noise around a circle (th in radians), roughly in [-0.6, 0.6]"""
    return fbm(seed, 300 + math.cos(th) * k, 300 + math.sin(th) * k, s, o)


def dir_of(dx, dz):
    if abs(dx) >= abs(dz):
        return DE if dx > 0 else DW
    return DS if dz > 0 else DN


RUBBLE = [(GRAVEL, 3), (COBBLE, 3), (CSBRICK, 2), (GCON, 2), (LGCON, 1.5), (STONE, 2), (CBRICK, 1), (RUST, 1),
          (CDIRT, 1), (ANDESITE, 1)]
ROCKS = [(STONE, 5), (SBASALT, 2), (BLACKSTONE, 1), (CBRICK, 1), (COBBLE, 1)]
FOUND = [(BRICK, 4), (CBRICK, 2), (COBBLE, 2), (STONE, 2)]


class Site:
    """A structure under construction: the voxel grid, a surface height map, and its META lists."""

    def __init__(self, size, seed, oy=40):
        self.G = Grid(size)
        self.size = size
        self.seed = seed
        self.rnd = random.Random(seed)
        self.oy = oy
        self.gy = 46 - oy          # local y of the ground top block (ashen_soil)
        self.fy = self.gy + 1      # feet on flat ground
        self.H = {}                # (x, z) -> top solid y where the surface was changed
        self.chests, self.villagers, self.guards, self.npcs = [], [], [], []
        self.extra = {}

    def inb(self, x, y, z):
        sx, sy, sz = self.size
        return 0 <= x < sx and 0 <= y < sy and 0 <= z < sz

    def set(self, x, y, z, b, force=True):
        self.G.set(x, y, z, b, force)

    def put(self, x, y, z, b):
        """place only into empty space (unset or carved air)"""
        if self.G.b.get((x, y, z)) in (None, AIR):
            self.G.set(x, y, z, b)

    def fill(self, x0, y0, z0, x1, y1, z1, b, force=True):
        for x in range(min(x0, x1), max(x0, x1) + 1):
            for y in range(min(y0, y1), max(y0, y1) + 1):
                for z in range(min(z0, z1), max(z0, z1) + 1):
                    self.G.set(x, y, z, b if isinstance(b, str) else wpick(self.rnd, b), force)

    def top(self, x, z):
        return self.H.get((x, z), self.gy)

    def get(self, x, y, z):
        """what will be there in the world: explicit block, 'ground', or None (air / void)"""
        b = self.G.b.get((x, y, z))
        if b is not None:
            return b
        if self.gy - 6 <= y <= self.gy and self.inb(x, y, z):
            return 'ground'
        return None

    def chest(self, x, y, z, face, table):
        self.set(x, y, z, chest_block(face))
        self.chests.append((x, y, z, table))

    def villager(self, x, y, z, prof):
        self.villagers.append((x, y, z, prof))

    def guard(self, x, y, z, mob):
        self.guards.append((x, y, z, mob))

    def standable(self, x, y, z):
        def air(b, yy):
            return b == AIR or (b is None and yy > self.gy)
        if not (self.inb(x, y, z) and self.inb(x, y + 1, z) and y > 0):
            return False
        below = self.get(x, y - 1, z)
        return air(self.get(x, y, z), y) and air(self.get(x, y + 1, z), y + 1) and below is not None and \
            (below == 'ground' or base_name(below) not in NOT_FLOOR)

    def near_stand(self, x, z, r=6, ymax=None):
        """the highest standable spot (at or below ymax) in the nearest column around (x, z)"""
        for d in range(r + 1):
            for dx in range(-d, d + 1):
                for dz in range(-d, d + 1):
                    if max(abs(dx), abs(dz)) != d:
                        continue
                    for y in range(min(self.size[1] - 2, ymax or 999), 0, -1):
                        if self.standable(x + dx, y, z + dz):
                            return (x + dx, y, z + dz)
        raise ValueError(f'no standable spot near {(x, z)}')

    def guard_auto(self, x, z, mob, ymax=None):
        self.guards.append(self.near_stand(x, z, ymax=ymax) + (mob,))

    def meta(self):
        m = {}
        if self.oy != 40:
            m['oy'] = self.oy
        for k in ('chests', 'villagers', 'npcs', 'guards'):
            v = getattr(self, k)
            if v:
                m[k] = list(v)
        m.update(self.extra)
        return m


# ===================================================================== BUILDING BLOCKS
def mound(S, cx, cz, r, h, mats=RUBBLE, seed=0):
    """a rubble / rock mound sitting on the current surface"""
    rnd = S.rnd
    for x in range(int(cx - r - 2), int(cx + r + 3)):
        for z in range(int(cz - r - 2), int(cz + r + 3)):
            d = math.hypot(x + 0.5 - cx, z + 0.5 - cz) / (r * (1 + 0.3 * fbm(seed, x, z, 4)))
            if d >= 1:
                continue
            hh = int(round(h * (1 - d * d) + fbm(seed + 5, x, z, 3) * 0.9))
            if hh <= 0:
                continue
            t = S.top(x, z)
            for k in range(1, hh + 1):
                S.set(x, t + k, z, wpick(rnd, mats))
            S.H[(x, z)] = t + hh


def boulder(S, cx, cy, cz, r, mats=ROCKS):
    """a roughly round blob (half buried when cy is at the surface)"""
    rnd = S.rnd
    R = int(math.ceil(r)) + 1
    for x in range(int(cx) - R, int(cx) + R + 1):
        for y in range(int(cy) - R, int(cy) + R + 1):
            for z in range(int(cz) - R, int(cz) + R + 1):
                d = math.sqrt((x + 0.5 - cx) ** 2 + ((y + 0.5 - cy) * 1.2) ** 2 + (z + 0.5 - cz) ** 2)
                if d < r * (0.85 + 0.3 * rnd.random()):
                    S.set(x, y, z, wpick(rnd, mats))
                    if y > S.top(x, z):
                        S.H[(x, z)] = y


def spike(S, x, z, h, r0, tilt=(0.0, 0.0), y0=None, mat=CRYSTAL):
    """a tapering crystal spike rising from the surface, optionally tilted (blocks of drift per block of height)"""
    base = S.top(x, z) if y0 is None else y0
    S.set(x, base, z, mat)              # rooted in the ground
    prev = (x, z)
    for i in range(h):
        t = i / max(1, h)
        rad = max(0.0, r0 * (1 - t) ** 0.85)
        cx, cz = x + 0.5 + tilt[0] * i, z + 0.5 + tilt[1] * i
        y = base + 1 + i
        cells = set()
        for px in range(int(math.floor(cx - rad - 1)), int(math.ceil(cx + rad + 1))):
            for pz in range(int(math.floor(cz - rad - 1)), int(math.ceil(cz + rad + 1))):
                if math.hypot(px + 0.5 - cx, pz + 0.5 - cz) <= rad + 0.3:
                    cells.add((px, pz))
        c = (int(math.floor(cx)), int(math.floor(cz)))
        if rad < 0.5:
            cells = set()
        cells.add(c)
        if abs(c[0] - prev[0]) + abs(c[1] - prev[1]) > 1:
            cells.add(prev)                 # keeps steep tilts connected
        for px, pz in cells:
            S.set(px, y, pz, mat)
        prev = c


def crystal_cluster(S, x, z, size, rnd, ground=True, lights=True):
    """a main spike with thin tilted shards bursting out of cracked, heaved-up ground"""
    t = S.top(x, z)
    if ground:
        R = size * 0.45 + 1.5
        for px in range(int(x - R - 1), int(x + R + 2)):
            for pz in range(int(z - R - 1), int(z + R + 2)):
                d = math.hypot(px - x, pz - z)
                if d > R or S.top(px, pz) != t:
                    continue
                r = rnd.random()
                if r < 0.3:
                    S.set(px, t, pz, wpick(rnd, [(CBRICK, 1), (SBASALT, 2), (STONE, 3), (GRAVEL, 1)]))
                elif r < 0.36 and d > 1.5:
                    S.set(px, t + 1, pz, wpick(rnd, [(STONE, 3), (SBASALT, 1), (CBRICK, 1)]))   # heaved slab
                elif r < 0.40:
                    S.set(px, t, pz, CRYSTAL)                                                 # vein
    a0 = rnd.random() * math.tau
    lean = 0.08 + rnd.random() * 0.14
    spike(S, x, z, max(2, int(size * rnd.uniform(1.0, 1.3))), max(0.55, size * 0.14),
          (math.cos(a0) * lean, math.sin(a0) * lean))
    n = rnd.randint(3, 5) if size > 3 else 2
    for k in range(n):
        a = a0 + math.pi + (k - (n - 1) / 2) * (math.tau / (n + 1)) + rnd.uniform(-0.35, 0.35)
        dist = rnd.uniform(0.8, max(1.2, size * 0.25))
        sx, sz = int(round(x + math.cos(a) * dist)), int(round(z + math.sin(a) * dist))
        tl = rnd.uniform(0.35, 0.85)
        spike(S, sx, sz, max(1, int(size * rnd.uniform(0.35, 0.8))), rnd.uniform(0.3, 0.55) if size < 7 else 0.75,
              (math.cos(a) * tl, math.sin(a) * tl))
    if lights:
        for _ in range(rnd.randint(1, 3)):
            a = rnd.random() * math.tau
            d = rnd.uniform(1.5, size * 0.4 + 1.5)
            px, pz = int(round(x + math.cos(a) * d)), int(round(z + math.sin(a) * d))
            if S.top(px, pz) == t:
                S.set(px, t, pz, VERDANT)


def puddle(S, cx, cz, r, seed, crust=True):
    """flush glow-sludge puddle: the surface block becomes sludge, a crusty ring around it"""
    rnd = S.rnd
    t0 = S.top(int(cx), int(cz))
    for x in range(int(cx - r - 3), int(cx + r + 4)):
        for z in range(int(cz - r - 3), int(cz + r + 4)):
            if S.top(x, z) != t0:
                continue
            d = math.hypot(x + 0.5 - cx, z + 0.5 - cz) / (r * (1 + 0.35 * fbm(seed, x, z, 3)))
            if d < 1:
                S.set(x, t0, z, SLUDGE)
                S.put(x, t0 + 1, z, AIR)
            elif crust and d < 1.45 and rnd.random() < 0.7:
                S.set(x, t0, z, wpick(rnd, [(CDIRT, 3), (GRAVEL, 2), (GRCON, 1), (SBASALT, 1), (LCON, 0.4)]))


def dead_tree(S, x, z, rnd, h=None):
    t = S.top(x, z)
    h = h or rnd.randint(4, 7)
    for k in range(1, h + 1):
        S.set(x, t + k, z, dlog('y'))
    for _ in range(rnd.randint(1, 3)):
        y = t + rnd.randint(h // 2 + 1, h)
        dx, dz = rnd.choice([(1, 0), (-1, 0), (0, 1), (0, -1)])
        L = rnd.randint(1, 2)
        for i in range(1, L + 1):
            S.set(x + dx * i, y + (1 if i == 2 else 0), z + dz * i, dlog('x' if dx else 'z'))


def car(S, x0, z0, axis, rnd, burnt=True):
    """a burnt-out car hulk: 2 wide, 4 long, wheels of black concrete"""
    def P(i, j):    # i along the car, j across
        return (x0 + i, z0 + j) if axis == 'x' else (x0 + j, z0 + i)
    t = S.top(*P(0, 0))
    for i in range(4):
        for j in range(2):
            x, z = P(i, j)
            S.set(x, t + 1, z, BCON if i in (0, 3) else RUST)
            S.set(x, t + 2, z, RUST if rnd.random() > 0.15 else OXCOPPER)
            if i in (1, 2):
                S.set(x, t + 3, z, RUST if (burnt and rnd.random() > 0.3) else (GYGLASS if not burnt else BCON))
    if burnt and rnd.random() < 0.5:
        x, z = P(rnd.randint(1, 2), rnd.randint(0, 1))
        S.set(x, t + 3, z, CRYSTAL)


def lamp(S, x, z, h=2, y=None, post=SFENCE):
    t = S.top(x, z) if y is None else y
    for k in range(1, h + 1):
        S.set(x, t + k, z, post)
    S.set(x, t + h + 1, z, LANTERN)


def path(S, pts, w, mats, seed):
    rnd = random.Random(seed)
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        n = int(max(abs(bx - ax), abs(bz - az)) * 2) + 1
        for i in range(n + 1):
            t = i / n
            px, pz = ax + (bx - ax) * t, az + (bz - az) * t
            for dx in range(-w, w + 1):
                for dz in range(-w, w + 1):
                    x, z = int(round(px + dx * 0.5)), int(round(pz + dz * 0.5))
                    if math.hypot(dx * 0.5, dz * 0.5) <= w * 0.5 and S.G.b.get((x, S.gy, z)) in (None, GRAVEL, CDIRT):
                        S.set(x, S.gy, z, wpick(rnd, mats))


def gateway(S, x0, y0, z0, axis='x', frame=BRICK):
    """3 wide x 4 tall glowscar portal in a scarstone-brick frame; (x0, y0, z0) = lowest-left portal cell"""
    for i in range(-1, 4):
        for j in range(-1, 5):
            b = frame if (i in (-1, 3) or j in (-1, 4)) else PORTAL
            if axis == 'x':
                S.set(x0 + i, y0 + j, z0, b)
            else:
                S.set(x0, y0 + j, z0 + i, b)


def hut(S, x0, z0, x1, z1, h, doors, style='scrap', roof='flat', windows=True, seed=0):
    """scrap / concrete shelter on the rectangle x0..x1, z0..z1 (walls included). Floor at ground level,
    interior air from gy+1 to the roof. doors: wall cells (x, z) that get a 1x2 opening.
    roof: 'flat' (overhanging slab of plating) or 'gable' (dark-oak stairs, ridge along x)."""
    g, rnd = S.gy, random.Random(seed)
    mats = {'scrap': [(RUST, 10), (OXCOPPER, 1.0), (SPLANKS, 1.5), (GCON, 0.8), (CUTCOPPER, 0.5)],
            'concrete': [(LGCON, 8), (GCON, 3), (RUST, 1.4), (CSBRICK, 0.6), (PANDESITE, 0.5)],
            'plank': [(SPLANKS, 8), (RUST, 2), (DPLANKS, 1)]}[style]
    corner = {'scrap': slog('y'), 'concrete': GCON, 'plank': dlog('y')}[style]
    base = {'scrap': [(COBBLE, 2), (STONE, 1)], 'concrete': [(SBRICK, 2), (CSBRICK, 1)],
            'plank': [(COBBLE, 2), (STONE, 1)]}[style]
    win = PANE if style == 'concrete' else BARS
    mid = (z0 + z1) / 2.0

    def roof_y(z):
        if roof == 'gable':
            return g + h + 1 + min(z - (z0 - 1), (z1 + 1) - z)
        return g + h + 1

    for x in range(x0, x1 + 1):
        for z in range(z0, z1 + 1):
            wall = x in (x0, x1) or z in (z0, z1)
            ry = roof_y(z)
            S.set(x, g, z, wpick(rnd, base) if wall else (SPLANKS if style != 'concrete' else
                                                          wpick(rnd, [(PANDESITE, 3), (GCON, 1)])))
            for y in range(g + 1, ry):
                if not wall:
                    S.set(x, y, z, AIR)
                elif (x, z) in ((x0, z0), (x0, z1), (x1, z0), (x1, z1)) and y <= g + h:
                    S.set(x, y, z, corner)
                elif y == g + 1:
                    S.set(x, y, z, wpick(rnd, base))
                else:
                    S.set(x, y, z, wpick(rnd, mats))
            if wall and windows and y_ok(x, z, x0, z0, x1, z1):
                S.set(x, g + 2, z, win)
    for (dx_, dz_) in doors:
        S.set(dx_, g + 1, dz_, AIR)
        S.set(dx_, g + 2, dz_, AIR)
        S.set(dx_, g, dz_, wpick(rnd, base))
    # roof
    for x in range(x0 - 1, x1 + 2):
        for z in range(z0 - 1, z1 + 2):
            if roof == 'gable':
                if z < mid - 0.25:
                    b = stair('dark_oak', DS)
                elif z > mid + 0.25:
                    b = stair('dark_oak', DN)
                else:
                    b = DPLANKS
                S.set(x, roof_y(z), z, b)
            else:
                if style == 'concrete':
                    b = wpick(rnd, [(LGCON, 6), (GCON, 2), (RUST, 1)])
                else:
                    b = wpick(rnd, [(RUST, 8), (OXCOPPER, 1), (SPLANKS, 1)])
                S.set(x, g + h + 1, z, b)


def y_ok(x, z, x0, z0, x1, z1):
    """window positions: every third cell along a wall, never at corners"""
    if (x, z) in ((x0, z0), (x0, z1), (x1, z0), (x1, z1)):
        return False
    if z in (z0, z1):
        return (x - x0) % 3 == 2 and x < x1 - 1
    return (z - z0) % 3 == 2 and z < z1 - 1


def bed(S, x, y, z, dx, dz, blanket=RWOOL):
    """a wool bed: pillow at (x, z), blanket one cell along (dx, dz)"""
    S.set(x, y, z, WWOOL)
    S.set(x + dx, y, z + dz, blanket)


def rotate_voxels(src, pivot, deg, plane='x'):
    """Voxelise src (dict (x,y,z)->block) rotated about a horizontal axis through pivot.
    plane 'x': positive deg tips +y toward +x; plane 'z': tips +y toward +z."""
    if not src:
        return {}
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    hi = 0 if plane == 'x' else 2
    oi = 2 - hi
    ph, pv = pivot[hi], pivot[1]
    hs = [k[hi] for k in src]
    vs = [k[1] for k in src]
    os_ = [k[oi] for k in src]
    corners = []
    for h in (min(hs), max(hs) + 1):
        for v in (min(vs), max(vs) + 1):
            u, w = h - ph, v - pv
            corners.append((u * c + w * s + ph, -u * s + w * c + pv))
    out = {}
    for H in range(int(math.floor(min(p[0] for p in corners))) - 1, int(math.ceil(max(p[0] for p in corners))) + 1):
        for V in range(int(math.floor(min(p[1] for p in corners))) - 1,
                       int(math.ceil(max(p[1] for p in corners))) + 1):
            u, w = H + 0.5 - ph, V + 0.5 - pv
            sh, sv = u * c - w * s + ph, u * s + w * c + pv
            ih, iv = int(math.floor(sh)), int(math.floor(sv))
            for o in range(min(os_), max(os_) + 1):
                key = (ih, iv, o) if plane == 'x' else (o, iv, ih)
                b = src.get(key)
                if b is not None:
                    out[(H, V, o) if plane == 'x' else (o, V, H)] = b
    return out


def skyscraper(S, x0, z0, w, d, H, seed, cut=(0.0, 0.0), cut_noise=3.0, lean=None, fall=None, chest=None,
               holes=0.22, glass=0.3, crystals=6, rubble=True, fh=4, bites=4):
    """Broken skyscraper skeleton standing on the ground at (x0..x0+w-1, z0..z0+d-1).
    A switchback stair core climbs every floor. cut: top cut slope (height lost per block in +x / +z).
    lean=(plane, deg): the upper ~45% tilts over. fall=(plane, deg, keep_floors): everything above keep_floors
    lies toppled and crumbling beside the stump. chest: loot table for a chest on the highest floor the stairs
    reach intact. Returns the chest floor y."""
    rnd = random.Random(seed)
    g = S.top(x0, z0)
    x1, z1 = x0 + w - 1, z0 + d - 1
    xc, zc = x0 + w // 2 - 1, z0 + d // 2 - 3
    core = {(x, z) for x in (xc, xc + 1) for z in range(zc + 1, zc + 5)}
    cwall = {(x, z) for x in (xc - 1, xc + 2) for z in range(zc + 1, zc + 5)}
    keep = {(x, z) for x in range(xc - 3, xc + 5) for z in range(zc - 1, zc + 7)}
    nfl = H // fh
    colx = sorted(set(range(x0, x1 + 1, 4)) | {x1})
    colz = sorted(set(range(z0, z1 + 1, 4)) | {z1})
    T = {}
    top_y = g + nfl * fh

    def is_col(x, z):
        if (x, z) in keep:
            return False
        return x in colx and z in colz

    for k in range(nfl + 1):
        yf = g + k * fh
        for x in range(x0, x1 + 1):
            for z in range(z0, z1 + 1):
                if (x, z) in core and k > 0:
                    continue
                edge = x in (x0, x1) or z in (z0, z1)
                if k == 0:
                    if (x, z) not in core:
                        T[(x, yf, z)] = LGCON if (x + z) % 2 else PANDESITE
                    continue
                if not edge and (x, z) not in keep and fbm(seed + k * 13, x, z, 3.5) > 0.42 - holes:
                    continue
                if edge and rnd.random() < holes * 0.5 and (x, z) not in keep and not is_col(x, z):
                    continue
                T[(x, yf, z)] = GCON if edge else wpick(rnd, [(LGCON, 8), (ANDESITE, 1), (GCON, 1)])
        if k == nfl:
            break
        # facade bays between the floors: mostly gutted, some glazing and cladding left
        for x in range(x0, x1 + 1):
            for z in range(z0, z1 + 1):
                if not (x in (x0, x1) or z in (z0, z1)) or is_col(x, z):
                    continue
                bay = random.Random(seed * 7 + k * 101 + (x // 4) * 13 + (z // 4) * 17 + (x in (x0, x1)) * 5)
                r = bay.random()
                mode = 'open' if k == 0 else ('glass' if r < glass else ('clad' if r < glass + 0.14 else 'open'))
                for y in range(yf + 1, yf + fh):
                    if y == yf + fh - 1 and k > 0 and rnd.random() < 0.4:
                        T[(x, y, z)] = RUST if rnd.random() < 0.7 else GCON          # spandrel band
                    elif mode == 'glass' and rnd.random() < 0.62:
                        T[(x, y, z)] = PANE
                    elif mode == 'clad' and rnd.random() > 0.2:
                        T[(x, y, z)] = RUST if rnd.random() > 0.15 else OXCOPPER
    stub = {}
    for x in range(x0, x1 + 1):
        for z in range(z0, z1 + 1):
            if is_col(x, z) or (x, z) in ((x0, z0), (x0, z1), (x1, z0), (x1, z1)):
                stub[(x, z)] = rnd.choice((0, 0, 1, 2, 3, 5, 7))
                for y in range(g + 1, top_y + 1 + stub[(x, z)]):
                    T[(x, y, z)] = LGCON if rnd.random() > 0.1 else wpick(rnd, [(GCON, 1), (CSBRICK, 1)])
    for (x, z) in cwall:
        for y in range(g + 1, top_y + 1):
            if rnd.random() > 0.06:
                T[(x, y, z)] = LGCON if rnd.random() > 0.2 else GCON
    for k in range(nfl):
        yb = g + k * fh
        for i in range(fh):
            if k % 2 == 0:
                T[(xc, yb + 1 + i, zc + 1 + i)] = stair('stone_brick', DS)
            else:
                T[(xc + 1, yb + 1 + i, zc + 4 - i)] = stair('stone_brick', DN)

    # ---- damage: slanted broken crown with column stubs and rebar, gashes torn out of the faces
    def cut_y(x, z):
        return g + H - cut[0] * (x - x0) - cut[1] * (z - z0) + cut_noise * fbm(seed + 5, x, z, 4)
    kc = 1
    for k in range(1, nfl + 1):
        if all(g + k * fh + 4 <= cut_y(x, z) for (x, z) in keep):
            kc = k
    if lean:
        kl = max(2, int(nfl * 0.55))
        kc = min(kc, kl - 1)
    if fall:
        kc = min(kc, fall[2] - 1)
    yc = g + kc * fh
    for key in list(T):
        x, y, z = key
        lim = cut_y(x, z) + stub.get((x, z), 0)
        if y > lim:
            del T[key]
    for (x, z), extra in stub.items():
        ys = [k[1] for k in T if k[0] == x and k[2] == z]
        if ys and extra >= 2 and max(ys) > g + 8:
            T[(x, max(ys) + 1, z)] = BARS
            if extra >= 5:
                T[(x, max(ys) + 2, z)] = BARS
    for _ in range(bites):
        face = rnd.randint(0, 3)
        if face < 2:
            bx, bz = rnd.uniform(x0, x1), (z0, z1)[face]
        else:
            bx, bz = (x0, x1)[face - 2], rnd.uniform(z0, z1)
        by = rnd.uniform(g + 10, max(g + 12, top_y - 4))
        br = rnd.uniform(3.0, 6.0)
        for key in list(T):
            x, y, z = key
            if (x, z) in keep and y <= yc + 4:
                continue
            if ((x - bx) ** 2 + ((y - by) * 0.55) ** 2 + (z - bz) ** 2) < br * br:
                del T[key]
    # ---- lean / fall of the upper part
    if lean or fall:
        yl = g + kl * fh if lean else g + fall[2] * fh
        jag = {(x, z): int(abs(fbm(seed + 21, x, z, 3)) * 6) for x in range(x0, x1 + 1) for z in range(z0, z1 + 1)}
        src = {k: v for k, v in T.items() if k[1] > yl - (jag[(k[0], k[2])] if fall else 0) and '_stairs' not in v}
        for k in [k for k in T if k[1] > yl - (jag[(k[0], k[2])] if fall else 0)]:
            del T[k]
        if lean:
            plane, deg = lean
            pv = (x1 + 1 if deg > 0 else x0, yl + 1, z1 + 1 if deg > 0 else z0)
            rot = rotate_voxels(src, pv, deg, plane)
            for k, v in rot.items():
                if k[1] > yl - 1:
                    T.setdefault(k, v)
        else:
            plane, deg, _ = fall
            drop = yl - g - 1
            src = {(k[0], k[1] - drop, k[2]): v for k, v in src.items()}
            if plane == 'x':
                pv = (x1 + 2 if deg > 0 else x0 - 1, g + 1, 0)
            else:
                pv = (0, g + 1, z1 + 2 if deg > 0 else z0 - 1)
            rot = rotate_voxels(src, pv, deg, plane)
            for (x, y, z), v in rot.items():
                if y < g or fbm(seed + 31, x * 1.3 + y, z * 1.3 - y, 3) > 0.36 or \
                        y > g + 7 + 3 * fbm(seed + 33, x, z, 4):
                    continue                    # crumbled away
                if v == PANE and rnd.random() < 0.7:
                    continue
                S.set(x, y, z, v)
                if y > S.top(x, z):
                    S.H[(x, z)] = y
            pts = list(rot)
            for _ in range(9):
                kx, ky, kz = rnd.choice(pts)
                mound(S, kx + rnd.uniform(-2, 2), kz + rnd.uniform(-3, 3), rnd.uniform(2, 3.5), rnd.uniform(1.5, 3),
                      seed=seed + kx * 3 + kz)
    for (x, y, z), v in T.items():
        S.set(x, y, z, v)
    # ---- crystal growth on ledges, up a column, and bursting through the lobby
    floors = [k for k, v in T.items() if v in (GCON, LGCON) and (k[0], k[1] + 1, k[2]) not in T and k[1] > g + 2]
    rnd.shuffle(floors)
    n = 0
    for (x, y, z) in floors:
        if (x, z) in keep or n >= crystals:
            continue
        n += 1
        a = rnd.random() * math.tau
        spike(S, x, z, rnd.randint(2, 4), 0.4, (math.cos(a) * 0.4, math.sin(a) * 0.4), y0=y)
    if rubble:
        ex, ez = rnd.choice([(x0 + 1, z0 - 1), (x1 - 1, z1 + 1), (x0 - 1, z1 - 1), (x1 + 1, z0 + 1)])
        crystal_cluster(S, ex, ez, rnd.uniform(4, 6), rnd)
        for _ in range(rnd.randint(6, 8)):
            side = rnd.randint(0, 3)
            if side == 0:
                cx, cz = rnd.uniform(x0, x1), z0 - rnd.uniform(1, 4)
            elif side == 1:
                cx, cz = rnd.uniform(x0, x1), z1 + rnd.uniform(1, 4)
            elif side == 2:
                cx, cz = x0 - rnd.uniform(1, 4), rnd.uniform(z0, z1)
            else:
                cx, cz = x1 + rnd.uniform(1, 4), rnd.uniform(z0, z1)
            mound(S, cx, cz, rnd.uniform(2.5, 5.0), rnd.uniform(2.0, 4.0),
                  [(LGCON, 4), (GCON, 3), (GRAVEL, 3), (CSBRICK, 1), (RUST, 1.5), (ANDESITE, 1)],
                  seed=seed + side * 7 + int(cx))
        for _ in range(3):                      # fallen floor slabs leaning on the rubble
            sx_, sz_ = rnd.choice([(x0 - 3, rnd.randint(z0, z1)), (x1 + 3, rnd.randint(z0, z1)),
                                   (rnd.randint(x0, x1), z0 - 3), (rnd.randint(x0, x1), z1 + 3)])
            for i in range(4):
                for j in range(3):
                    x, z = sx_ + i - 1, sz_ + j - 1
                    S.set(x, S.top(x, z) + (1 if i < 2 else 2), z, LGCON if rnd.random() > 0.2 else GCON)
        for _ in range(int((w + d) * 1.8)):
            x = rnd.randint(x0 - 9, x1 + 9)
            z = rnd.randint(z0 - 9, z1 + 9)
            if x0 - 1 <= x <= x1 + 1 and z0 - 1 <= z <= z1 + 1:
                continue
            S.put(x, S.top(x, z) + 1, z, wpick(rnd, [(LGCON, 3), (GCON, 2), (RUST, 2), (CSBRICK, 1), (BARS, 1),
                                                     (PANE, 1)]))
    if chest:
        S.set(xc - 2, yc, zc + 2, LGCON)
        S.set(xc - 2, yc + 1, zc + 2, AIR)
        S.chest(xc - 2, yc + 1, zc + 2, 'west', chest)
        S.set(xc - 2, yc, zc + 1, LGCON)
        S.set(xc - 2, yc + 1, zc + 1, LANTERN)
        S.set(xc - 2, yc + 2, zc + 2, AIR)
    return yc


class Hollow:
    """Underground rooms carved out of the void: register open boxes per zone, then carve() builds an
    automatic shell (floor / wall / ceiling materials per zone, plus an optional second outer layer)."""
    N26 = [(dx, dy, dz) for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1) if (dx, dy, dz) != (0, 0, 0)]

    def __init__(self):
        self.open = {}

    def box(self, x0, y0, z0, x1, y1, z1, zone):
        for x in range(min(x0, x1), max(x0, x1) + 1):
            for y in range(min(y0, y1), max(y0, y1) + 1):
                for z in range(min(z0, z1), max(z0, z1) + 1):
                    self.open[(x, y, z)] = zone

    def carve(self, S, mats):
        op, rnd = self.open, S.rnd
        shell = {}
        for (x, y, z), zone in op.items():
            if not mats.get(zone):
                continue
            for dx, dy, dz in self.N26:
                n = (x + dx, y + dy, z + dz)
                if n not in op and n not in shell:
                    shell[n] = zone
        kinds = {}
        for n, zone in shell.items():
            x, y, z = n
            up, dn = op.get((x, y + 1, z)), op.get((x, y - 1, z))
            if up is not None and mats.get(up):
                kind, zone = 'floor', up
            elif dn is not None and mats.get(dn):
                kind, zone = 'ceil', dn
            else:
                kind = 'wall'
            spec = mats[zone][kind]
            S.set(x, y, z, spec(x, y, z, rnd) if callable(spec) else wpick(rnd, spec))
            kinds[n] = (zone, kind)
        outer = {}
        for n, zone in shell.items():
            if not mats[zone].get('outer'):
                continue
            for dx, dy, dz in self.N26:
                m = (n[0] + dx, n[1] + dy, n[2] + dz)
                if m not in op and m not in shell and m not in outer:
                    outer[m] = zone
        for m, zone in outer.items():
            if S.gy - 6 <= m[1] <= S.gy:
                continue                    # the world's ground is already there
            S.set(*m, wpick(rnd, mats[zone]['outer']))
        for n in op:
            S.set(*n, AIR)
        return kinds


# ===================================================================== 1. LAST LIGHT OUTPOST
def watchtower(S, x0, z0, rnd):
    """7x7 lookout: spruce legs, braced, a spiral stair round a log mast up to a roofed platform"""
    g = S.gy
    cx, cz = x0 + 3, z0 + 3
    P = g + 16
    for x in range(x0, x0 + 7):
        for z in range(z0, z0 + 7):
            S.set(x, g, z, SPLANKS)
            for y in range(g + 1, P):
                S.set(x, y, z, AIR)
    for lx in (x0, x0 + 6):
        for lz in (z0, z0 + 6):
            for y in range(g + 1, P + 4):
                S.set(lx, y, lz, slog('y'))
    for y in (g + 5, g + 10):
        for i in range(1, 6):
            S.set(x0 + i, y, z0, dlog('x'))
            S.set(x0 + i, y, z0 + 6, dlog('x'))
            S.set(x0, y, z0 + i, dlog('z'))
            S.set(x0 + 6, y, z0 + i, dlog('z'))
    for i in range(1, 6):            # plated base with a door on the west side
        for y in range(g + 1, g + 4):
            for (x, z) in ((x0 + i, z0), (x0 + i, z0 + 6), (x0, z0 + i), (x0 + 6, z0 + i)):
                S.set(x, y, z, RUST if rnd.random() > 0.12 else OXCOPPER)
    S.set(x0, g + 1, cz, AIR)
    S.set(x0, g + 2, cz, AIR)
    S.set(x0, g + 3, cz, dlog('z'))
    for y in range(g + 1, P + 1):
        S.set(cx, y, cz, slog('y'))
    ring = [(-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0)]
    for k in range(16):
        ox, oz = ring[k % 8]
        nx, nz = ring[(k + 1) % 8]
        S.set(cx + ox, g + 1 + k, cz + oz, stair('spruce', dir_of(nx - ox, nz - oz)))
    holes = {(cx + ring[i][0], cz + ring[i][1]) for i in (4, 5, 6, 7)}
    for x in range(x0 - 1, x0 + 8):
        for z in range(z0 - 1, z0 + 8):
            if (x, z) not in holes and (x, z) != (cx, cz):
                S.set(x, P, z, SPLANKS if rnd.random() > 0.1 else DPLANKS)
            for y in range(P + 1, P + 4):
                S.set(x, y, z, AIR)
            edge = x in (x0 - 1, x0 + 7) or z in (z0 - 1, z0 + 7)
            if edge:
                S.set(x, P + 1, z, SFENCE)
            S.set(x, P + 4, z, RUST if rnd.random() > 0.15 else OXCOPPER)
    for (x, z) in ((x0 - 1, z0 - 1), (x0 + 7, z0 - 1), (x0 - 1, z0 + 7), (x0 + 7, z0 + 7)):
        for y in range(P + 1, P + 4):
            S.set(x, y, z, SFENCE)
    for x in range(x0 + 1, x0 + 6):
        for z in range(z0 + 1, z0 + 6):
            S.set(x, P + 5, z, RUST)
    S.set(cx, P + 6, cz, RUST)
    S.set(cx, P + 3, cz, HLANTERN)
    S.set(cx + 2, P + 3, cz + 2, HLANTERN)
    # searchlight on the south rail, aimed at the wastes
    S.set(cx, P + 1, z0 + 7, OCHRE)
    S.set(cx - 1, P + 1, z0 + 7, GLOWSTONE)
    S.set(cx + 1, P + 1, z0 + 7, BARS)
    # flag pole
    for y in range(P + 6, P + 11):
        S.set(x0 + 6, y, z0, SFENCE)
    S.set(x0 + 6, P + 5, z0, RUST)
    for y in (P + 9, P + 10):
        S.set(x0 + 7, y, z0, RWOOL)
        S.set(x0 + 8, y, z0, RWOOL if y == P + 10 else GWOOL)
    S.chest(cx + 2, P + 1, cz - 2, 'west', 'scar_common')
    S.set(cx + 2, P + 1, cz - 1, BARREL)
    return P


def water_tower(S, cx, cz, rnd):
    g = S.gy
    legs = [(cx - 2, cz - 2), (cx + 1, cz - 2), (cx - 2, cz + 1), (cx + 1, cz + 1)]
    for (x, z) in legs:
        for y in range(g + 1, g + 9):
            S.set(x, y, z, slog('y'))
    for y in (g + 4,):
        for i in range(-1, 1):
            S.set(cx + i, y, cz - 2, dlog('x'))
            S.set(cx + i, y, cz + 1, dlog('x'))
            S.set(cx - 2, y, cz + i, dlog('z'))
            S.set(cx + 1, y, cz + i, dlog('z'))
    for x in range(cx - 4, cx + 4):
        for z in range(cz - 4, cz + 4):
            r = math.hypot(x + 0.5 - cx, z + 0.5 - cz)
            for y in range(g + 9, g + 14):
                if r < 2.7 and (r > 1.6 or y in (g + 9, g + 13)):
                    S.set(x, y, z, OXCOPPER if y == g + 11 else (CCON if rnd.random() > 0.1 else OXCUT))
            if r < 2.2:
                S.set(x, g + 14, z, RUST)
            if r < 1.2:
                S.set(x, g + 15, z, RUST)


def garden(S, x0, z0, x1, z1, rnd, greenhouse=False):
    """raised garden box: spruce frame, coarse dirt, bare bean poles (nothing grows here any more)"""
    g = S.gy
    for x in range(x0, x1 + 1):
        for z in range(z0, z1 + 1):
            frame = x in (x0, x1) or z in (z0, z1)
            S.set(x, g + 1, z, SPLANKS if frame else CDIRT)
            if not frame and rnd.random() < 0.08:
                S.set(x, g + 2, z, SFENCE)
    if greenhouse:
        for (x, z) in ((x0, z0), (x1, z0), (x0, z1), (x1, z1)):
            for y in (g + 2, g + 3):
                S.set(x, y, z, SFENCE)
        for x in range(x0, x1 + 1):
            for z in range(z0, z1 + 1):
                S.set(x, g + 4, z, GRGLASS if (x + z) % 5 else SPLANKS)
        for z in range(z0 + 2, z1 - 1, 3):
            S.set((x0 + x1) // 2, g + 3, z, VERDANT)


def build_arrival():
    S = Site((64, 34, 64), 4100)
    g, rnd = S.gy, S.rnd
    C, R = 32, 28.0

    def doct(x, z, cx=C, cz=C):
        dx, dz = abs(x + 0.5 - cx), abs(z + 0.5 - cz)
        return max(dx, dz, (dx + dz) / SQ2)

    # ---- trampled ground
    for x in range(64):
        for z in range(64):
            n = fbm(4101, x, z, 7)
            if n > 0.28:
                S.set(x, g, z, GRAVEL)
            elif n < -0.32:
                S.set(x, g, z, CDIRT)

    # ---- paths (drawn first: buildings overwrite their own floors)
    PM = [(GRAVEL, 4), (CDIRT, 2), (COBBLE, 1)]
    path(S, [(32, 63), (32, 40)], 5, PM, 1)
    path(S, [(32, 23), (32, 19)], 3, PM, 2)
    path(S, [(23, 28), (21, 24)], 3, PM, 3)
    path(S, [(23, 34), (17, 37), (11, 41)], 3, PM, 4)
    path(S, [(30, 44), (24, 44)], 3, PM, 5)
    path(S, [(34, 44), (41, 44)], 3, PM, 6)
    path(S, [(40, 31), (50, 30)], 3, PM, 7)
    path(S, [(38, 23), (41, 20), (41, 15)], 3, PM, 8)

    # ---- the ring wall: octagon of scrap plating over a stone bank, wall walk on the inside
    def in_gate(x, z):
        return z > C + 20 and 26 <= x <= 38
    for x in range(64):
        for z in range(64):
            d = doct(x, z)
            if not (R - 2 <= d < R) or in_gate(x, z):
                continue
            S.set(x, g, z, STONE)
            S.set(x, g + 1, z, wpick(rnd, FOUND))
            ang = math.atan2(z + 0.5 - C, x + 0.5 - C)
            idx = int((ang + math.pi) * R)
            if d >= R - 1:
                for y in range(g + 2, g + 6):
                    p = fbm(4102, x * 1.3 + y * 0.5, z * 1.3 - y * 0.5, 5)
                    b = RUST
                    if p > 0.34:
                        b = OXCOPPER
                    elif p < -0.38:
                        b = SPLANKS
                    elif rnd.random() < 0.05:
                        b = GCON
                    elif rnd.random() < 0.04:
                        b = CUTCOPPER
                    if y == g + 3 and idx % 9 == 4:
                        b = BARS
                    S.set(x, y, z, b)
                if idx % 2 == 0:
                    S.set(x, g + 6, z, RUST if rnd.random() < 0.75 else BRICK)
                    if idx % 10 == 0:
                        S.set(x, g + 7, z, SFENCE)
            else:
                for y in range(g + 2, g + 4):
                    S.set(x, y, z, wpick(rnd, [(STONE, 3), (COBBLE, 2), (SBRICK, 1)]))
                S.set(x, g + 4, z, SPLANKS)
    # bastion pillars at the octagon's corners
    Rc = (R - 1) / math.cos(math.pi / 8)
    for k in range(8):
        a = math.pi / 8 + k * math.pi / 4
        vx, vz = int(round(C - 0.5 + Rc * math.cos(a))), int(round(C - 0.5 + Rc * math.sin(a)))
        hgt = 8 + (k % 2)
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1):
                for y in range(g + 1, g + hgt + 1):
                    S.set(vx + dx, y, vz + dz, BRICK if rnd.random() > 0.25 else CBRICK)
                if (dx + dz) % 2 == 0 and (dx, dz) != (0, 0):
                    S.set(vx + dx, g + hgt + 1, vz + dz, BRICK)
        S.set(vx, g + hgt + 1, vz, CAMPFIRE if k % 2 else LANTERN)
    # stairs up to the wall walk either side of the gate
    for i in range(4):
        S.set(21 + i, g + 1 + i, 57, stair('spruce', DE))
        S.set(43 - i, g + 1 + i, 57, stair('spruce', DW))
        for y in range(g + 1, g + 1 + i):
            S.set(21 + i, y, 57, SPLANKS)
            S.set(43 - i, y, 57, SPLANKS)
    # ---- gatehouse (south, toward the wastes and Ground Zero)
    for tx0 in (26, 35):
        for x in range(tx0, tx0 + 4):
            for z in range(56, 62):
                for y in range(g + 1, g + 11):
                    S.set(x, y, z, BRICK if rnd.random() > 0.18 else CBRICK)
                if (x + z) % 2 == 0 and (x in (tx0, tx0 + 3) or z in (56, 61)):
                    S.set(x, g + 11, z, BRICK)
        for y in (g + 5, g + 6):
            S.set(tx0 + 1, y, 61, BARS)
            S.set(tx0 + 2, y, 61, BARS)
        S.set(tx0 + 1, g + 11, 58, CAMPFIRE)
        S.set(tx0 + 2, g + 11, 59, CAMPFIRE)
        for y in range(g + 5, g + 9):          # red banners on both faces
            for bx in (tx0 + 1, tx0 + 2):
                S.set(bx, y, 55, RWOOL)
                S.set(bx, y, 62, RWOOL if y > g + 5 else GWOOL)
    for z in range(56, 62):
        for x in (30, 34):
            for y in range(g + 1, g + 5):
                S.set(x, y, z, BRICK if z in (58, 59) else AIR)
        for x in range(31, 34):
            S.set(x, g, z, wpick(rnd, [(COBBLE, 2), (GRAVEL, 1)]))
            for y in range(g + 1, g + 5):
                S.set(x, y, z, AIR)
    for x in range(30, 35):
        for z in (58, 59):
            S.set(x, g + 5, z, dlog('x'))
            for y in range(g + 6, g + 9):
                S.set(x, y, z, RUST if rnd.random() > 0.3 else BRICK)
            if (x + z) % 2 == 0:
                S.set(x, g + 9, z, RUST)
    for x in range(31, 34):
        S.set(x, g + 4, 59, BARS)               # the raised portcullis
    for (x, z) in ((30, 56), (34, 56), (30, 61), (34, 61)):
        for y in range(g + 1, g + 3):
            S.set(x, y, z, SFENCE)
        S.set(x, g + 3, z, LANTERN)

    # ---- outside the wall: stakes, wire, a wreck on the road
    for x in range(64):
        for z in range(64):
            d = doct(x, z)
            if d < R + 0.5 or (abs(x + 0.5 - C) < 5 and z > C) or z < 49:
                continue                       # (north of z 49 lie the v4 wards: no wire inside the town)
            ang = math.atan2(z + 0.5 - C, x + 0.5 - C)
            r = rnd.random()
            if R + 1.5 <= d < R + 2.5 and int((ang + math.pi) * 30) % 7 < 3:
                S.set(x, g + 1, z, BARS)
            elif r < 0.006:
                S.set(x, g + 1, z, SFENCE)                 # the odd lone marker post
    # cheval-de-frise barricades and stake bundles, grouped in the open corners
    for (kx, kz) in ((5, 58), (58, 58), (54, 61), (61, 53)):
        cx, cz = kx + rnd.randint(-1, 1), kz + rnd.randint(-1, 1)
        if doct(cx, cz) < R + 3:
            continue
        diag = (1, -1) if (kx < 32) == (kz < 32) else (1, 1)   # beam runs along the wall
        L_ = rnd.randint(3, 5)
        for i in range(-(L_ // 2), L_ - L_ // 2):
            x, z = cx + diag[0] * i, cz + diag[1] * i
            if 0 <= x < 64 and 0 <= z < 64 and doct(x, z) >= R + 2.5:
                S.set(x, g + 1, z, dlog('x' if abs(diag[0]) else 'z'))
                if i % 2 == 0:
                    S.set(x, g + 2, z, SFENCE)
                    for (ox, oz) in ((diag[1], -diag[0]), (-diag[1], diag[0])):
                        if doct(x + ox, z + oz) >= R + 2.5 and 0 <= x + ox < 64 and 0 <= z + oz < 64:
                            S.set(x + ox, g + 1, z + oz, SFENCE)
        for _ in range(rnd.randint(2, 4)):                 # a bundle of sharpened stakes beside it
            x, z = cx + rnd.randint(-3, 3), cz + rnd.randint(-3, 3)
            if 0 <= x < 64 and 0 <= z < 64 and doct(x, z) >= R + 2.5 and (x, g + 1, z) not in S.G.b:
                for y in range(g + 1, g + 1 + rnd.randint(1, 2)):
                    S.set(x, y, z, SFENCE)
    car(S, 23, 60, 'x', rnd)

    # ---- central plaza with the return gateway
    pc = (32, 31.5)
    for x in range(20, 45):
        for z in range(19, 45):
            dp = doct(x, z, *pc)
            if dp < 9:
                b = PANDESITE if dp >= 8 else (CBRICK if rnd.random() < 0.18 else BRICK)
                if dp < 8 and rnd.random() < 0.03:
                    b = VERDANT
                S.set(x, g, z, b)
    for x in range(29, 36):
        for z in range(25, 28):
            S.set(x, g + 1, z, BRICK if (x + z) % 3 else CBRICK)
        S.set(x, g + 1, 28, stair('stone_brick', DN))
        S.set(x, g + 1, 24, stair('stone_brick', DS))
    gateway(S, 31, g + 2, 26, 'x')
    for ox in (27, 37):                           # crystal-crowned obelisks
        for y in range(g + 1, g + 5):
            S.set(ox, y, 26, BRICK if y % 2 else CBRICK)
        S.set(ox, g + 5, 26, VERDANT)
        S.set(ox, g + 6, 26, CRYSTAL)
        S.set(ox, g + 7, 26, CRYSTAL)
    for (x, z) in ((24, 24), (40, 24), (24, 38), (40, 38)):
        lamp(S, x, z, 2)
    S.set(36, g + 1, 33, PBB)
    S.set(36, g + 2, 33, BELL)
    for x in (27, 28):                            # benches
        S.set(x, g + 1, 36, stair('spruce', DS))
    for x in (36, 37):
        S.set(x, g + 1, 36, stair('spruce', DS))
    S.extra['spot'] = (32, g + 1, 31)
    S.npcs.append((29, g + 1, 32, 'outpost_warden'))
    S.guard_auto(34, 38, 'iron_golem')
    S.guard_auto(32, 50, 'iron_golem')

    # ---- command post (map room) behind the gateway
    hut(S, 25, 9, 39, 18, 4, [(32, 18)], 'concrete', 'flat', seed=11)
    for x in range(26, 31):
        for y in (g + 1, g + 2):
            S.set(x, y, 10, BOOKS)
    S.set(36, g + 1, 10, CARTO)
    S.set(37, g + 1, 10, CRAFT)
    for (x, y, z) in ((38, g + 1, 10), (38, g + 1, 11), (38, g + 2, 10)):
        S.set(x, y, z, BARREL)
    for x in range(30, 35):
        for z in (13, 14):
            S.set(x, g + 1, z, slab('spruce', True))
    S.set(32, g + 1, 13, CARTO)
    for x in (30, 34):
        S.set(x, g + 1, 15, stair('spruce', DS))
    S.set(38, g + 1, 14, COPPER)                 # radio set
    S.set(38, g + 2, 14, BARS)
    S.set(38, g + 1, 15, CUTCOPPER)
    S.set(29, g + 4, 13, HLANTERN)
    S.set(35, g + 4, 13, HLANTERN)
    S.set(30, g + 1, 19, LANTERN)
    S.set(34, g + 1, 19, LANTERN)
    for y in range(g + 6, g + 13):               # antenna mast with a warning light
        S.set(37, y, 11, BARS)
    S.set(37, g + 13, 11, SHROOM)
    S.set(27, g + 6, 11, BARREL)
    S.set(28, g + 6, 11, BARREL)
    S.villager(35, g + 1, 12, 'cartographer')
    S.villager(28, g + 1, 12, 'librarian')

    # ---- bunkhouse (NW)
    hut(S, 9, 20, 20, 27, 3, [(20, 24)], 'scrap', 'gable', seed=12)
    for x in (11, 13, 15, 17):
        bed(S, x, g + 1, 21, 0, 1, RWOOL)
    for x in (11, 13, 15):
        bed(S, x, g + 1, 26, 0, -1, GWOOL)
    S.chest(19, g + 1, 21, 'south', 'scar_common')
    for (x, y, z) in ((10, g + 1, 23), (10, g + 1, 24), (10, g + 2, 23)):
        S.set(x, y, z, BARREL)
    S.set(19, g + 1, 26, CRAFT)
    S.set(12, g + 6, 23, HLANTERN)
    S.set(17, g + 6, 24, HLANTERN)
    S.set(21, g + 1, 23, LANTERN)
    # clothesline
    for x in (12, 19):
        for y in range(g + 1, g + 4):
            S.set(x, y, 29, SFENCE)
    for x in range(13, 19):
        S.set(x, g + 3, 29, SFENCE)
    for x in (14, 15, 17):
        S.set(x, g + 2, 29, WWOOL if x != 15 else GWOOL)

    # ---- medic tent (W): white wool A-frame with red crosses
    tx0, tx1, tz0, tz1 = 6, 15, 31, 39
    for x in range(tx0, tx1 + 1):
        k = min(x - tx0, tx1 - x)
        for z in range(tz0, tz1 + 1):
            S.set(x, g, z, SPLANKS)
            for y in range(g + 1, g + 1 + k):
                S.set(x, y, z, AIR)
            S.set(x, g + 1 + k, z, WWOOL)
            if k > 0:
                S.set(x, g + k, z, WWOOL)
        for z in (tz0,):
            for y in range(g + 1, g + 1 + k):
                S.set(x, y, z, WWOOL)
        if x not in (10, 11):
            for y in range(g + 1, g + 1 + k):
                S.set(x, y, tz1, WWOOL)
    for x in (tx0 + 2, tx1 - 2):                  # red crosses on both slopes
        k = min(x - tx0, tx1 - x)
        for z in (34, 35, 36):
            S.set(x, g + 1 + k, z, RWOOL)
    for x in (tx0 + 1, tx0 + 3, tx1 - 1, tx1 - 3):
        k = min(x - tx0, tx1 - x)
        S.set(x, g + 1 + k, 35, RWOOL)
    for x in range(10, 12):
        S.set(x, g + 6, tz0 - 0, WWOOL)
    for z in range(tz0, tz1 + 1):
        S.set(10, g + 6, z, slog('z'))
        S.set(11, g + 6, z, slog('z'))
    for z in (33, 35, 37):
        bed(S, 8, g + 1, z, 0, 1, WWOOL)
        bed(S, 13, g + 1, z, 0, 1, RWOOL if z == 35 else WWOOL)
    S.set(9, g + 1, 32, BARREL)
    S.set(12, g + 1, 32, BARREL)
    S.set(10, g + 1, 32, RWOOL)
    S.set(11, g + 1, 32, WWOOL)
    S.set(10, g + 3, 35, HLANTERN)
    for (x, z) in ((8, 42), (13, 42)):            # awning
        for y in range(g + 1, g + 4):
            S.set(x, y, z, SFENCE)
    for x in range(8, 14):
        for z in range(40, 43):
            S.set(x, g + 4, z, WWOOL if (x + z) % 4 else RWOOL)
    S.villager(10, g + 1, 36, 'cleric')

    # ---- campfire circle
    S.set(19, g + 1, 34, CAMPFIRE)
    for x in range(18, 21):
        S.set(x, g + 1, 32, slog('x'))
        S.set(x, g + 1, 36, slog('x'))
    for z in range(33, 36):
        S.set(17, g + 1, z, slog('z'))
        S.set(21, g + 1, z, slog('z'))
    for x in range(17, 22):
        for z in range(32, 37):
            if (x, z) != (19, 34) and S.G.b.get((x, g, z)) is None:
                S.set(x, g, z, GRAVEL)

    # ---- forge (SW, by the gate): open shed with a hearth
    for x in range(13, 25):
        for z in range(39, 49):
            S.set(x, g + 5, z, RUST if rnd.random() > 0.12 else OXCOPPER)
    for x in range(14, 24):
        for z in range(40, 48):
            S.set(x, g, z, wpick(rnd, [(COBBLE, 3), (PBB, 1), (GRAVEL, 1)]))
            for y in range(g + 1, g + 5):
                S.set(x, y, z, AIR)
    for z in range(40, 48):
        for y in range(g + 1, g + 5):
            S.set(14, y, z, wpick(rnd, [(COBBLE, 3), (BLACKSTONE, 2), (STONE, 1)]))
    for x in range(15, 24):
        for y in range(g + 1, g + 5):
            S.set(x, y, 40, RUST if y > g + 1 else COBBLE)
    for (x, z) in ((23, 40), (23, 47), (14, 47), (18, 47)):
        for y in range(g + 1, g + 5):
            S.set(x, y, z, slog('y'))
    for z in (42, 44):
        for y in (g + 1, g + 2):
            S.set(15, y, z, BLACKSTONE)
    S.set(15, g + 1, 43, CAMPFIRE)
    for z in (42, 43, 44):
        S.set(15, g + 3, z, PBB)
        S.set(16, g + 4, z, PBB)
    for y in range(g + 4, g + 10):
        S.set(15, y, 43, PBB if y < g + 9 else CPBB)
    S.set(18, g + 1, 41, SMITH)
    S.set(20, g + 1, 41, PBB)
    S.set(20, g + 2, 41, slab('polished_blackstone_brick'))
    S.set(22, g + 1, 41, BARREL)
    S.set(22, g + 2, 41, BARREL)
    for x in (16, 17):
        S.set(x, g + 1, 47, SFENCE)
        S.set(x, g + 2, 47, BARS)
    S.set(21, g + 1, 46, COPPER)
    S.set(22, g + 1, 46, OXCOPPER)
    S.set(22, g + 2, 46, CUTCOPPER)
    S.set(18, g + 4, 44, HLANTERN)
    S.set(21, g + 4, 44, HLANTERN)
    S.villager(18, g + 1, 43, 'weaponsmith')
    S.villager(20, g + 1, 45, 'armorer')

    # ---- workshop (SE)
    hut(S, 41, 40, 50, 47, 4, [(41, 44)], 'scrap', 'flat', seed=13)
    S.set(49, g + 1, 41, CRAFT)
    S.set(49, g + 1, 42, FLETCH)
    for x in (45, 46, 47):
        S.set(x, g + 1, 41, slab('spruce', True))
    for (x, y, z) in ((42, g + 1, 41), (42, g + 1, 46), (43, g + 1, 46), (42, g + 2, 46)):
        S.set(x, y, z, BARREL)
    S.set(49, g + 1, 46, COPPER)
    S.set(48, g + 1, 46, CUTCOPPER)
    S.set(49, g + 2, 46, OXCOPPER)
    S.set(45, g + 4, 43, HLANTERN)
    S.set(47, g + 4, 45, HLANTERN)
    S.set(40, g + 1, 43, LANTERN)
    S.villager(45, g + 1, 43, 'toolsmith')
    # generator behind the workshop
    for (x, z) in ((52, 41), (53, 41), (52, 42), (53, 42)):
        S.set(x, g + 1, z, COPPER if (x + z) % 2 else CUTCOPPER)
    S.set(52, g + 2, 41, OCHRE)
    S.set(53, g + 2, 42, BARS)
    S.set(53, g + 3, 42, BARS)

    # ---- garden with a greenhouse (E)
    garden(S, 46, 25, 49, 34, rnd)
    garden(S, 51, 25, 54, 34, rnd, greenhouse=True)
    S.set(48, g + 2, 29, SFENCE)                  # scarecrow
    S.set(48, g + 3, 29, SFENCE)
    S.set(48, g + 4, 29, GWOOL)
    S.set(47, g + 3, 29, SFENCE)
    for (x, y, z) in ((55, g + 1, 26), (55, g + 1, 27), (55, g + 2, 26)):
        S.set(x, y, z, BARREL)
    S.villager(50, g + 1, 30, 'farmer')

    # ---- watchtower + water tower (NE)
    watchtower(S, 42, 12, rnd)
    water_tower(S, 17, 15, rnd)

    # ---- supply yard by the gate (E) and a parked scrap truck
    for (x, z, hgt) in ((36, 50, 2), (37, 50, 1), (36, 51, 1), (39, 52, 2), (38, 53, 1), (36, 53, 1)):
        for y in range(g + 1, g + 1 + hgt):
            S.set(x, y, z, BARREL if (x + z + y) % 3 else SPLANKS)
    for x in range(41, 44):
        for z in range(49, 55):
            S.set(x, g + 1, z, BCON if z in (49, 54) and x in (41, 43) else RUST)
            S.set(x, g + 2, z, RUST if z > 50 else (PANE if z == 49 else RUST))
        S.set(x, g + 3, 50, RUST)
        S.set(x, g + 3, 49, PANE)
    S.set(42, g + 3, 53, BARREL)
    # lamps along the main street
    for z in (44, 50):
        lamp(S, 29, z, 2)
        lamp(S, 35, z, 2)
    import scar4
    scar4.keep_gates(S, rnd)
    return S


def stripes(x, y, z, rnd=None):
    return BCON if (x + y + z) % 2 else OCHRE


# ===================================================================== 2. GROUND ZERO
def build_ground_zero():
    """the 128x128 crater (centre = the shared tile corner), split into four 64x64 tiles afterwards"""
    S = Site((128, 64, 128), 1300, oy=30)
    g, rnd = S.gy, S.rnd
    C = 64.0
    FL = -7                                   # crater floor relative to the ground top

    def polar(x, z):
        dx, dz = x + 0.5 - C, z + 0.5 - C
        return math.hypot(dx, dz), math.atan2(dz, dx), dx, dz

    def rim_params(th):
        A = max(1.5, min(5.5, 3.4 + 4.0 * ang_noise(1301, th)))          # rim lip height
        rc = 55.0 + 5.0 * ang_noise(1302, th)                             # crest radius
        cl = max(0.0, min(1.0, ang_noise(1303, th, k=16) * 3.5 + 0.2))    # cliffiness
        rin = rc - lerp(15.0, 5.5, cl)                                     # foot of the slope
        wo = 6.5 + 3.0 * ang_noise(1304, th)                              # outer apron
        return A, rc, rin, wo, cl

    def prof(x, z):
        r, th, _, _ = polar(x, z)
        A, rc, rin, wo, cl = rim_params(th)
        if r <= rin:
            n = fbm(1305, x, z, 12)
            return FL + (round(n * 1.5) if r > 22 and abs(n) > 0.38 else 0)
        if r < rc:
            t = (r - rin) / (rc - rin)
            return lerp(FL, A, smooth(t)) + 0.5 * fbm(1306, x, z, 5)
        if r < rc + wo:
            return A * (1 - smooth((r - rc) / wo)) + 0.5 * fbm(1306, x, z, 5)
        return 0.0

    # --- the Tyrant's Altar footprint (south rim, toward world z~440)
    AX0, AX1, AZ0, AZ1 = 61, 79, 111, 123
    ACX, ACZ = 70, 119
    T = g + 2 + max(int(round(prof(x, z))) for x in range(AX0, AX1 + 1) for z in range(AZ0, AZ1 + 1))
    T = max(T, g + 4)

    # --- ramps in and out: north (toward the outpost), east, west, and the grand stair to the altar
    ramps = []
    for th in (-math.pi / 2, 0.0, math.pi):
        A, rc, rin, wo, cl = rim_params(th)
        s0 = min(rin - 2, rc - 2.4 * (7 + A))
        ramps.append(dict(u=(math.cos(th), math.sin(th)), s0=s0, s1=rc, h1=A, s2=rc + min(wo, 6) + 1, h2=0.0,
                          hw=2.6))
    ux, uz = ACX + 0.5 - C, AZ0 - 0.5 - C
    L = math.hypot(ux, uz)
    ramps.append(dict(u=(ux / L, uz / L), s0=L - 1.6 * (T - 1 - g - FL), s1=L, h1=T - 1 - g, s2=L + 1,
                      h2=T - 1 - g, hw=3.6, altar=True))     # the grand stair up to the altar

    def ramp_h(rp, s):
        if s <= rp['s0']:
            return FL
        if s <= rp['s1']:
            return lerp(FL, rp['h1'], (s - rp['s0']) / (rp['s1'] - rp['s0']))
        if s <= rp['s2']:
            return lerp(rp['h1'], rp['h2'], (s - rp['s1']) / max(0.01, rp['s2'] - rp['s1']))
        return rp['h2']

    def ramp_at(x, z):
        _, _, dx, dz = polar(x, z)
        for i, rp in enumerate(ramps):
            ux_, uz_ = rp['u']
            s = dx * ux_ + dz * uz_
            across = abs(dx * uz_ - dz * ux_)
            if rp['s0'] <= s <= rp['s2'] + 0.5 and across < rp['hw'] + 1.2:
                return i, s, across
        return None

    def near_ramp(x, z, m, smin=10):
        _, _, dx, dz = polar(x, z)
        for rp in ramps:
            s = dx * rp['u'][0] + dz * rp['u'][1]
            if s > smin and abs(dx * rp['u'][1] - dz * rp['u'][0]) < rp['hw'] + m:
                return True
        return False

    # --- terrain columns
    Hh, rampcell = {}, {}
    for x in range(128):
        for z in range(128):
            h = prof(x, z)
            ra = ramp_at(x, z)
            if ra:
                i, s, across = ra
                rh = ramp_h(ramps[i], s)
                rampcell[(x, z)] = (i, s, 'deck' if across < ramps[i]['hw'] else 'curb')
                h = rh
            Hh[(x, z)] = int(round(h)) + g
    for x in range(AX0, AX1 + 1):
        for z in range(AZ0, AZ1 + 1):
            Hh[(x, z)] = T
            rampcell.pop((x, z), None)
    for (x, z), Hc in Hh.items():
        r, th, _, _ = polar(x, z)
        S.H[(x, z)] = Hc
        if Hc < g:
            for y in range(Hc + 1, g + 1):
                S.set(x, y, z, AIR)
            if Hc <= g - 6:                       # below the world's ground: own shell
                S.set(x, Hc - 4, z, OBSIDIAN)
                for y in range(Hc - 3, Hc):
                    S.set(x, y, z, STONE if rnd.random() > 0.2 else SBASALT)
        elif Hc > g:
            for y in range(g + 1, Hc):
                S.set(x, y, z, wpick(rnd, [(STONE, 4), (CDIRT, 1), (GRAVEL, 1)]))
        if (x, z) in rampcell:
            b = BRICK if rnd.random() > 0.25 else CBRICK
            if rampcell[(x, z)][2] == 'curb':
                b = PBB if rnd.random() > 0.2 else CPBB
        elif Hc == g and r > 66:
            continue
        else:
            ray = fbm(1310, 400 + math.cos(th) * 90, 400 + math.sin(th) * 90, 2.5, 2)   # blast rays
            p = fbm(1311, x, z, 11)
            if r < 30:                                   # fused, scorched core
                b = SBASALT
                if ray > 0.18:
                    b = BLACKSTONE
                elif p > 0.4:
                    b = OBSIDIAN
                elif p < -0.3:
                    b = STONE
            elif Hc < g:
                b = STONE
                if ray > 0.24:
                    b = SBASALT
                elif p > 0.36:
                    b = GRAVEL
                elif p < -0.36:
                    b = CDIRT
            else:
                b = SOIL if p > -0.2 else (GRAVEL if ray > 0 else CDIRT)
                if ray > 0.3 and r < 60:
                    b = STONE
            if 22 < r < 50 and rnd.random() < 0.006:
                b = CRYSTAL
        S.set(x, Hc, z, b)
    # stairs where a ramp steps up, lamp posts along its curbs
    for (x, z), (i, s, kind) in rampcell.items():
        rp = ramps[i]
        out = dir_of(*rp['u'])
        Hc = Hh[(x, z)]
        if kind == 'deck':
            hin = int(round(ramp_h(rp, s - 1))) + g
            hout = int(round(ramp_h(rp, s + 1))) + g
            if s <= rp['s1'] and Hc > hin and hout >= Hc:
                S.set(x, Hc, z, stair('stone_brick', out))
            elif s > rp['s1'] and Hc > hout and hin >= Hc:
                S.set(x, Hc, z, stair('stone_brick', OPP[out]))
        elif int(s) % 6 == 0 and rp['s0'] + 2 < s < rp['s2'] - 1:
            if not any(S.G.b.get((x + a, Hc + k, z + b_)) == SFENCE
                       for a in (-1, 0, 1) for b_ in (-2, -1, 0, 1, 2) for k in (1, 2)):
                lamp(S, x, z, 2, y=Hc)

    # --- the shattered reactor at the centre: everything inside the central 20x20 stays <= 2 high
    for x in range(40, 88):
        for z in range(40, 88):
            r, th, dx, dz = polar(x, z)
            F = Hh[(x, z)]
            sector = int((th + math.pi) / math.tau * 14) % 14
            if r < 15:                                    # cracked reactor-hall floor
                b = PDEEP if int(r) % 5 else GCON
                if int(r) % 5 == 0 and r > 9:
                    b = BCON
                if abs(((th + math.pi) * 6 / math.pi) % 2 - 1) < 0.07:
                    b = SBASALT                             # radial cracks
                if rnd.random() < 0.05:
                    b = wpick(rnd, [(CRYING, 1), (CRYSTAL, 1), (GRAVEL, 2)])
                S.set(x, F, z, b)
            if r < 6.6:                                   # the dark pit, terraced so nobody gets stuck
                depth = 1 if r >= 5.1 else (2 if r >= 3.7 else (3 if r >= 2.3 else 4))
                for y in range(F - depth + 1, F + 1):
                    S.set(x, y, z, AIR)
                if depth == 4:
                    b = SLUDGE if (x + z) % 3 else CRYING
                else:
                    b = BCON if rnd.random() > 0.25 else wpick(rnd, [(BLACKSTONE, 2), (CRYING, 1)])
                S.set(x, F - depth, z, b)
                for y in range(F - depth - 3, F - depth):
                    S.set(x, y, z, BCON)
                S.H[(x, z)] = F - depth
            elif r < 8.2:                                 # torn stub of the copper reactor vessel
                hv = 2 if ang_noise(1320, th, k=7, s=2.5) > -0.05 else 1
                if ang_noise(1321, th, k=9, s=2) < -0.22:
                    hv = 0
                for y in range(F + 1, F + 1 + hv):
                    S.set(x, y, z, wpick(rnd, [(OXCUT, 4), (CUTCOPPER, 2), (WOXCOPPER, 1)]))
            elif 15.5 <= r < 17.6:                        # containment ring: broken concrete walls
                srnd = random.Random(1330 + sector)
                hgt = 0 if srnd.random() < 0.35 else srnd.randint(3, 7)
                edge = ((th + math.pi) / math.tau * 14) % 1
                if edge < 0.12 or edge > 0.88:
                    hgt = min(hgt, 2)                       # stepped breaks between segments
                hgt += int(round(fbm(1331, x, z, 2) * 2)) if hgt > 2 else 0
                for y in range(F + 1, F + 1 + max(0, hgt)):
                    S.set(x, y, z, LGCON if rnd.random() > 0.3 else GCON)
                if hgt >= 3 and rnd.random() < 0.25:
                    S.set(x, F + 1 + hgt, z, BARS)
    # six steel plates peeled back from the vessel, curling up at the tips (max 2 high)
    for k in range(6):
        a = k / 6 * math.tau + 0.25 + rnd.uniform(-0.12, 0.12)
        for i in range(8):
            rr = 8.2 + i * 0.8
            half = 1.6 - i * 0.15
            for wv in [j * 0.5 for j in range(-4, 5)]:
                if abs(wv) > half:
                    continue
                x = int(math.floor(C + math.cos(a) * rr - math.sin(a) * wv))
                z = int(math.floor(C + math.sin(a) * rr + math.cos(a) * wv))
                lift = 1 if i < 6 else 2
                S.set(x, Hh[(x, z)] + lift, z, RUST if rnd.random() > 0.15 else OXCOPPER)
    for _ in range(8):                                   # low rubble between the plates
        a = rnd.random() * math.tau
        rr = rnd.uniform(9.5, 14)
        mound(S, C + math.cos(a) * rr, C + math.sin(a) * rr, rnd.uniform(1.0, 1.6), 1.4, seed=rnd.randint(0, 999))
    for k in range(7):                                   # control rods flung out across the floor
        a = rnd.random() * math.tau
        for i in range(rnd.randint(5, 9)):
            rr = 19 + i
            x, z = int(math.floor(C + math.cos(a) * rr)), int(math.floor(C + math.sin(a) * rr))
            if not near_ramp(x, z, 1):
                S.set(x, S.top(x, z) + 1, z, RUST if i % 3 else OXCUT)
    for k in range(6):                                   # crystals erupting just outside the ring
        a = k / 6 * math.tau + 0.75 + rnd.uniform(-0.2, 0.2)
        rr = rnd.uniform(19, 23)
        x, z = int(C + math.cos(a) * rr), int(C + math.sin(a) * rr)
        if near_ramp(x, z, 3, smin=15):
            a += 0.35
            x, z = int(C + math.cos(a) * rr), int(C + math.sin(a) * rr)
        spike(S, x, z, rnd.randint(8, 13), rnd.uniform(1.1, 1.6), (math.cos(a) * 0.24, math.sin(a) * 0.24))
        spike(S, x + int(math.cos(a) * 2), z + int(math.sin(a) * 2), rnd.randint(3, 5), 0.4,
              (math.cos(a) * 0.6, math.sin(a) * 0.6))
    for _ in range(8):                                   # wall slabs blown outward
        a = rnd.random() * math.tau
        rr = rnd.uniform(18.5, 24)
        L_ = rnd.randint(3, 5)
        for i in range(L_):
            for j in range(2):
                x = int(C + math.cos(a) * (rr + j) - math.sin(a) * (i - L_ / 2))
                z = int(C + math.sin(a) * (rr + j) + math.cos(a) * (i - L_ / 2))
                if not near_ramp(x, z, 1):
                    S.set(x, S.top(x, z) + 1, z, LGCON if (i + j) % 3 else GCON)

    # --- features on the floor edges (never on ramps, never in the open middle)
    placed = []

    def free_spot(rmin, rmax, margin, spacing, tries=300):
        for _ in range(tries):
            a = rnd.random() * math.tau
            rr = rnd.uniform(rmin, rmax)
            x, z = int(C + math.cos(a) * rr), int(C + math.sin(a) * rr)
            if not (2 <= x < 126 and 2 <= z < 126):
                continue
            if near_ramp(x, z, margin) or any(math.hypot(x - px, z - pz) < spacing for px, pz in placed):
                continue
            if AX0 - 6 <= x <= AX1 + 6 and AZ0 - 12 <= z <= AZ1 + 4:
                continue
            placed.append((x, z))
            return x, z
        return None
    for _ in range(9):
        p = free_spot(35, 48, 7, 12)
        if p:
            crystal_cluster(S, p[0], p[1], rnd.uniform(5, 10), rnd)
    for _ in range(8):
        p = free_spot(28, 47, 5, 9)
        if p:
            puddle(S, p[0] + 0.5, p[1] + 0.5, rnd.uniform(1.8, 3.6), rnd.randint(0, 999))
    for _ in range(9):                                   # twisted girders sticking out of slopes and rim
        p = free_spot(46, 62, 4, 6)
        if not p:
            continue
        x, z = p
        a = rnd.random() * math.tau
        el = math.radians(rnd.uniform(25, 55))
        L_ = rnd.randint(6, 11)
        t = S.top(x, z)
        for i in range(L_):
            px = int(math.floor(x + 0.5 + math.cos(a) * math.cos(el) * i))
            pz = int(math.floor(z + 0.5 + math.sin(a) * math.cos(el) * i))
            py = int(math.floor(t + math.sin(el) * i))
            S.set(px, py, pz, RUST if i % 4 else BARS)
    for _ in range(10):                                  # concrete chunks
        p = free_spot(44, 80, 3, 5)
        if p:
            boulder(S, p[0] + 0.5, S.top(*p) + 0.6, p[1] + 0.5, rnd.uniform(1.3, 2.4),
                    [(LGCON, 3), (GCON, 2), (CSBRICK, 1), (BARS, 0.3)])
    for _ in range(40):                                  # ejecta boulders on and beyond the rim
        p = free_spot(53, 84, 2, 3)
        if p:
            boulder(S, p[0] + 0.5, S.top(*p) + 0.4, p[1] + 0.5, rnd.uniform(0.7, 1.7))
    for (x, z, ax) in ((95, 100, 'x'), (30, 24, 'z'), (104, 40, 'z')):
        car(S, x, z, ax, rnd)

    # --- skyscraper stumps around the rim (silhouette)
    skyscraper(S, 5, 7, 12, 12, 42, 1350, cut=(0.6, 0.2), chest='scar_common', crystals=7)
    skyscraper(S, 109, 6, 12, 14, 32, 1351, cut=(-0.2, 0.7), crystals=6, bites=4)
    skyscraper(S, 6, 109, 14, 12, 24, 1352, cut=(0.4, -0.5), crystals=6, holes=0.3)

    # --- the Tyrant's Altar: a raised brick dais with a ruined control console facing the crater
    for x in range(AX0, AX1 + 1):
        for z in range(AZ0, AZ1 + 1):
            border = x in (AX0, AX1) or z in (AZ0, AZ1)
            lo = min(Hh[(x, z)], int(round(prof(x, z))) + g, S.top(x, z))
            for y in range(min(lo, g), T):
                S.set(x, y, z, BRICK if rnd.random() > 0.2 else CBRICK)
            b = PBB if border else (BRICK if rnd.random() > 0.15 else CBRICK)
            if border and (x + z) % 4 == 0:
                b = stripes(x, 0, z)
            S.set(x, T, z, b)
            for y in range(T + 1, T + 10):
                S.set(x, y, z, AIR)
            S.H[(x, z)] = T
    # summoning ring inlaid in front of the console
    for x in range(AX0 + 2, AX1 - 1):
        for z in range(AZ0 + 2, ACZ - 1):
            dd = math.hypot(x - ACX, (z - 114.5) * 1.15)
            if abs(dd - 4.2) < 0.55:
                S.set(x, T, z, CRYSTAL if (x + z) % 2 else VERDANT)
            elif dd < 1.2:
                S.set(x, T, z, CRYING)
    for x in range(AX0 + 3, AX1 - 2):                     # grand stair from the ramp
        S.set(x, T, AZ0, stair('stone_brick', DS))
    for x in range(ACX - 2, ACX + 3):                     # back stair down to the outer rim
        S.set(x, T, AZ1, stair('stone_brick', DN))
        for i in range(1, 9):
            y, z = T - i, AZ1 + i
            if z >= 128 or S.top(x, z) >= y:
                break
            for yy in range(S.top(x, z) + 1, y):
                S.set(x, yy, z, BRICK)
            S.set(x, y, z, stair('stone_brick', DN))
            S.H[(x, z)] = y
    for z in range(AZ0, AZ1 + 1):                          # side walls of the foundation get buttresses
        for x in (AX0 - 1, AX1 + 1):
            if z % 3 == 0:
                for y in range(min(S.top(x, z), g), T):
                    S.set(x, y, z, CBRICK if y % 2 else BRICK)
    # the console: copper desk, terminal, glowing screens, antennae
    for i, b in enumerate((CUTCOPPER, OXCUT, COPPER, CRAFT, COPPER, OXCUT, CUTCOPPER)):
        S.set(ACX - 3 + i, T + 1, ACZ, b)
    S.set(ACX - 1, T + 2, ACZ, BARS)
    S.set(ACX + 1, T + 2, ACZ, LANTERN)
    S.set(ACX - 2, T + 2, ACZ, LGLASS)
    S.set(ACX + 2, T + 2, ACZ, LGLASS)
    for x in range(ACX - 4, ACX + 5):
        for y in range(T + 1, T + 6):
            edge = x in (ACX - 4, ACX + 4) or y in (T + 1, T + 5)
            S.set(x, y, ACZ + 1, BCON if edge else (GRGLASS if (x + y) % 5 else LGLASS))
            if not edge:
                S.set(x, y, ACZ + 2, VERDANT)
            elif y > T + 1:
                S.set(x, y, ACZ + 2, BCON)
        S.set(x, T + 6, ACZ + 1, slab('polished_blackstone_brick'))
    for (x, top) in ((ACX - 4, 11), (ACX + 4, 13)):       # antenna masts
        for y in range(T + 6, T + top):
            S.set(x, y, ACZ + 1, BARS)
        S.set(x, T + top, ACZ + 1, VERDANT)
    for i in range(3):                                     # a bent antenna dish
        S.set(ACX + 4 - i, T + 13 - (i > 1), ACZ + 1, BARS)
    for (x, z) in ((ACX - 1, ACZ - 1), (ACX - 2, ACZ - 2), (ACX + 2, ACZ - 1), (ACX + 3, ACZ - 2)):
        S.set(x, T, z, OXCUT)                             # conduits in the floor
    pyl = ((AX0 + 1, AZ0 + 1, 9), (AX1 - 1, AZ0 + 1, 6), (AX0 + 1, AZ1 - 1, 7), (AX1 - 1, AZ1 - 1, 10))
    for (x, z, hgt) in pyl:                                # pylons crowned with glowing crystal
        for y in range(T + 1, T + 1 + hgt):
            S.set(x, y, z, BRICK if y % 3 else CBRICK)
            if y < T + 3:
                for (ax_, az_) in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    if AX0 <= x + ax_ <= AX1 and AZ0 <= z + az_ <= AZ1:
                        S.set(x + ax_, y, z + az_, CBRICK if y == T + 1 else BRICK)
        S.set(x, T + 1 + hgt, z, VERDANT)
        S.set(x, T + 2 + hgt, z, CRYSTAL)
        if hgt > 8:
            S.set(x, T + 3 + hgt, z, CRYSTAL)
    for i in range(5):                                     # a pylon knocked flat across the dais
        S.set(AX1 - 3 - i, T + 1, AZ0 + 4, CBRICK if i < 4 else VERDANT)
    S.extra['altar'] = (ACX, T + 1, ACZ)

    # --- split into the four 64x64 tiles
    tiles = {'ground_zero_nw': (0, 0), 'ground_zero_ne': (64, 0), 'ground_zero_sw': (0, 64),
             'ground_zero_se': (64, 64)}
    out, meta = {}, {}
    for name, (ox, oz) in tiles.items():
        Gt = Grid((64, 64, 64))
        for (x, y, z), b in S.G.b.items():
            if ox <= x < ox + 64 and oz <= z < oz + 64:
                Gt.b[(x - ox, y, z - oz)] = b
        m = {'oy': S.oy}
        ch = [(x - ox, y, z - oz, t) for (x, y, z, t) in S.chests if ox <= x < ox + 64 and oz <= z < oz + 64]
        if ch:
            m['chests'] = ch
        ax, ay, az = S.extra['altar']
        if ox <= ax < ox + 64 and oz <= az < oz + 64:
            m['altar'] = (ax - ox, ay, az - oz)
        out[name] = Gt
        meta[name] = m
    return out, meta, S


# ===================================================================== 3. THE FISSION VAULT
def checker(a, b):
    return lambda x, y, z, rnd: a if (x + z) % 2 else b


def cooling_tower(S, cx, cz, g, rnd):
    """the cracked hyperboloid cooling tower standing over the buried reactor: the vault's landmark"""
    HT, WAIST, YW, BASE = 25, 5.3, 17.0, 8.6
    B = YW / math.sqrt((BASE / WAIST) ** 2 - 1)

    def rad(y):
        return WAIST * math.sqrt(1 + ((y - YW) / B) ** 2)
    breach = 0.35                                         # collapsed flank, facing east
    for x in range(cx - 11, cx + 12):
        for z in range(cz - 11, cz + 12):
            dx, dz = x - cx, z - cz
            d = math.hypot(dx, dz)
            th = math.atan2(dz, dx)
            top = HT - 1.2 * (1 + ang_noise(5150, th, k=9, s=3)) - 3 * max(0.0, ang_noise(5151, th, k=5, s=1.5))
            dth = abs((th - breach + math.pi) % math.tau - math.pi)
            if dth < 0.62:                                # the torn-open side
                top = min(top, 2 + 17 * (dth / 0.62) ** 1.5)
            seg = int((th + math.pi) / math.tau * 16)
            for y in range(0, HT + 1):
                if y > top:
                    break
                if abs(d - rad(y)) > 0.6:
                    continue
                if y < 2 and seg % 2:
                    continue                              # the open ring of legs at the base
                b = LGCON
                if fbm(5152, th * 9, y * 0.12, 2.5) > 0.25:
                    b = GCON                              # rain streaks running down the shell
                if y == HT - 3:
                    b = OCHRE if seg % 2 else BCON        # hazard band under the lip
                elif y < 2:
                    b = SBRICK
                if top - y < 1 and dth < 0.7:
                    b = GCON if rnd.random() < 0.5 else CDIRT
                S.set(x, g + 1 + y, z, b)
            if d < rad(0) - 1 and rnd.random() < 0.09:
                S.set(x, g, z, wpick(rnd, [(GRAVEL, 2), (CRYSTAL, 1), (SBASALT, 1)]))
    # rubble spilled out of the breach, crystal growing through the floor inside
    for i in range(7):
        a = breach + rnd.uniform(-0.5, 0.5)
        rr = rnd.uniform(7, 11)
        boulder(S, cx + 0.5 + math.cos(a) * rr, g + 1.0, cz + 0.5 + math.sin(a) * rr, rnd.uniform(1.0, 1.8),
                [(LGCON, 4), (GCON, 2), (BCON, 0.5)])
    S.set(cx, g + 1, cz, RUST)                            # the reactor's main air shaft
    for (ox, oz) in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        S.set(cx + ox, g, cz + oz, BARS)
    spike(S, cx - 2, cz + 1, 7, 1.1, (-0.1, 0.12))
    spike(S, cx - 3, cz - 2, 4, 0.7, (-0.3, -0.2))
    spike(S, cx + 1, cz + 3, 3, 0.5, (0.2, 0.3))
    puddle(S, cx + 2.5, cz - 1.5, 1.6, 5153)


def build_vault():
    S = Site((64, 64, 64), 5100, oy=10)
    g, rnd = S.gy, S.rnd               # g = 36: ground top; feet 37
    LV = 19                             # level-1 floor block (feet 20)
    HV = Hollow()
    # surface hut and the long stairwell
    HV.box(27, g + 1, 5, 37, g + 5, 12, 'hut')
    HV.box(31, g + 1, 4, 33, g + 3, 4, None)              # doorway (no shell)
    for k in range(16):
        HV.box(31, g - k, 9 + k, 33, g + 3 - k, 9 + k, 'stair')
    # level 1
    HV.box(26, LV + 1, 25, 38, LV + 4, 33, 'hall')
    HV.box(12, LV + 1, 28, 25, LV + 3, 30, 'corr')
    HV.box(39, LV + 1, 28, 52, LV + 3, 30, 'corr')
    HV.box(31, LV + 1, 34, 33, LV + 3, 42, 'corr')
    HV.box(12, LV + 1, 17, 22, LV + 4, 25, 'lab')
    HV.box(16, LV + 1, 26, 17, LV + 2, 27, 'lab')
    HV.box(12, LV + 1, 33, 22, LV + 4, 40, 'barracks')
    HV.box(16, LV + 1, 31, 17, LV + 2, 32, 'barracks')
    HV.box(42, LV + 1, 17, 52, LV + 4, 25, 'store')
    HV.box(46, LV + 1, 26, 47, LV + 2, 27, 'store')
    HV.box(42, LV + 1, 33, 52, LV + 4, 39, 'control')
    HV.box(46, LV + 1, 31, 47, LV + 2, 32, 'control')
    HV.box(49, LV + 4, 28, 51, LV + 5, 30, 'collapse')      # caved-in corridor ceiling
    # the reactor hall (floor 11, catwalk at level 1) and the vault below
    RF = 11
    HV.box(22, RF + 1, 43, 42, 27, 61, 'reactor')
    HV.box(22, 28, 43, 28, 29, 49, 'collapse')               # collapsed corner of the roof
    HV.box(14, RF + 1, 51, 21, RF + 3, 53, 'vcorr')
    HV.box(3, RF + 1, 45, 13, RF + 6, 59, 'vault')
    deep = [(DEEPB, 6), (PDEEP, 2), (TUFFB, 1)]
    mats = {
        'hut': dict(floor=[(GCON, 3), (LGCON, 1)], wall=[(RUST, 8), (OXCOPPER, 1), (GCON, 1)],
                    ceil=[(RUST, 5), (GCON, 1)]),
        'stair': dict(floor=PDEEP, wall=deep, ceil=[(DEEPB, 3), (GCON, 1)], outer=[(STONE, 1)]),
        'hall': dict(floor=checker(PDEEP, GCON), wall=[(GCON, 3), (LGCON, 2), (DEEPB, 1)], ceil=[(DEEPB, 4), (GCON, 1)],
                     outer=[(STONE, 1)]),
        'corr': dict(floor=[(PDEEP, 4), (GCON, 1)], wall=deep + [(RUST, 1)], ceil=[(RUST, 2), (DEEPB, 3)],
                     outer=[(STONE, 1)]),
        'lab': dict(floor=checker(CALCITE, LGCON), wall=[(LGCON, 4), (CALCITE, 1)], ceil=[(LGCON, 1)],
                    outer=[(STONE, 1)]),
        'barracks': dict(floor=[(GCON, 3), (SPLANKS, 1)], wall=[(GCON, 3), (RUST, 1)], ceil=[(GCON, 1)],
                         outer=[(STONE, 1)]),
        'store': dict(floor=[(GCON, 3), (PDEEP, 1)], wall=[(RUST, 3), (DEEPB, 2)], ceil=[(RUST, 1)],
                      outer=[(STONE, 1)]),
        'control': dict(floor=checker(BCON, GCON), wall=[(GCON, 2), (DEEPB, 1)], ceil=[(DEEPB, 1)],
                        outer=[(STONE, 1)]),
        'reactor': dict(floor=[(PDEEP, 4), (BCON, 1), (SBASALT, 1)], wall=deep + [(RUST, 1), (CBRICK, 1)],
                        ceil=[(DEEPB, 3), (RUST, 1)], outer=[(STONE, 1)]),
        'collapse': dict(floor=[(GRAVEL, 1)], wall=[(GRAVEL, 2), (COBBLE, 2), (STONE, 2)],
                         ceil=[(STONE, 2), (GRAVEL, 1), (COBBLE, 1)], outer=[(STONE, 1)]),
        'vcorr': dict(floor=[(PDEEP, 1)], wall=[(PBB, 3), (CPBB, 1)], ceil=[(PBB, 1)], outer=[(OBSIDIAN, 1)]),
        'vault': dict(floor=[(PDEEP, 1)], wall=[(PDEEP, 4), (OBSIDIAN, 1), (CRYING, 0.4)], ceil=[(DEEPB, 1)],
                      outer=[(OBSIDIAN, 1)]),
        None: None,
    }
    HV.carve(S, mats)

    # ---- surface: entrance hut with hazard stripes
    for x in range(26, 39):
        for z in range(4, 14):
            if x in (26, 38) or z in (4, 13):
                S.set(x, g + 1, z, stripes(x, 0, z))
    for y in range(g + 1, g + 5):
        S.set(30, y, 4, stripes(0, y, 0))
        S.set(34, y, 4, stripes(0, y, 1))
    for x in range(30, 35):
        S.set(x, g + 4, 4, stripes(x, 0, 0))
        S.set(x, g, 3, GCON)
    S.set(30, g + 5, 3, OCHRE)
    S.set(34, g + 5, 3, OCHRE)
    S.set(32, g + 5, 3, BCON)
    for x in range(27, 38):                       # roof trim + vents
        for z in (4, 13):
            S.set(x, g + 7, z, slab('polished_blackstone_brick') if x % 2 else BCON)
    for (x, z) in ((28, 7), (36, 10)):
        for y in range(g + 7, g + 9):
            S.set(x, y, z, RUST)
        S.set(x, g + 9, z, BARS)
    for y in range(g + 7, g + 13):
        S.set(35, y, 6, BARS)
    S.set(35, g + 13, 6, SHROOM)
    for z in range(9, 13):                        # railing round the stair opening
        S.set(30, g + 1, z, BARS)
        S.set(34, g + 1, z, BARS)
    S.set(28, g + 4, 8, HLANTERN)
    S.set(36, g + 4, 8, HLANTERN)
    for (x, z) in ((27, 5), (27, 6), (28, 5), (37, 5), (37, 6)):
        S.set(x, g + 1, z, BARREL)
    S.set(36, g + 1, 12, CRAFT)
    S.set(27, g + 1, 12, CARTO)
    # perimeter fence, signs, wreck, leaking crystals
    for x in range(16, 49):
        for z in range(0, 24):
            if not (x in (16, 48) or z in (0, 23)):
                continue
            if 29 <= x <= 35 and z == 0:
                continue
            r = rnd.random()
            if (x + z) % 5 == 0:
                S.set(x, g + 1, z, SFENCE)
                S.set(x, g + 2, z, SFENCE)
            elif r < 0.7:
                S.set(x, g + 1, z, BARS)
                if r < 0.4:
                    S.set(x, g + 2, z, BARS)
    for (x, z) in ((28, 0), (36, 0)):
        for y in range(g + 1, g + 4):
            S.set(x, y, z, SBRICK)
        S.set(x, g + 4, z, OCHRE)
        S.set(x, g + 3, z + 1 if z == 0 else z, stripes(x, g + 3, z))
    car(S, 40, 3, 'z', rnd)
    for (x, z, sz) in ((12, 16, 6), (52, 12, 7), (22, 40, 5), (47, 50, 6), (8, 56, 5)):
        crystal_cluster(S, x, z, sz, rnd)
    puddle(S, 50.5, 33.5, 3.0, 5110)
    puddle(S, 14.5, 46.5, 2.4, 5111)
    dead_tree(S, 10, 30, rnd)
    dead_tree(S, 56, 24, rnd)
    for (x, z) in ((20, 28), (46, 22)):                    # air vents of the complex below
        S.set(x, g + 1, z, RUST)
        S.set(x, g + 2, z, BARS)
    cooling_tower(S, 32, 52, g, rnd)
    S.guard_auto(23, 9, 'husk')
    S.guard_auto(42, 16, 'husk')

    # ---- entrance hall (decontamination)
    for x in (27, 37):
        for z in (26, 28, 30, 32):
            S.set(x, LV + 1, z, BARREL)
            S.set(x, LV + 2, z, BARREL if z % 4 == 0 else BARS)
    for y in range(LV + 1, LV + 4):
        for x in (30, 34):
            S.set(x, y, 34, stripes(x, y, 34))
    for x in range(30, 35):
        S.set(x, LV + 4, 34, stripes(x, LV + 4, 34))
    for (x, z) in ((29, 27), (35, 27), (29, 31), (35, 31)):
        S.set(x, LV + 5, z, VERDANT)
    S.set(32, LV + 1, 31, CRAFT)
    S.set(31, LV + 1, 31, slab('stone_brick', True))
    S.set(33, LV + 1, 31, slab('stone_brick', True))
    S.guard(28, LV + 1, 29, 'husk')
    # corridors: hanging lanterns (some broken), guards
    for x in range(13, 26, 5):
        S.set(x, LV + 3, 29, HLANTERN)
    for x in range(41, 53, 5):
        S.set(x, LV + 3, 29, HLANTERN)
    for z in (36, 40):
        S.set(32, LV + 3, z, HLANTERN)
    S.guard(20, LV + 1, 29, 'zombie')
    S.guard(42, LV + 1, 29, 'skeleton')
    S.guard(32, LV + 1, 37, 'husk')
    # the cave-in: a rubble hump in the east corridor
    for x in range(49, 52):
        for z in range(28, 31):
            hgt = 1 if z == 29 else 2
            for y in range(LV + 1, LV + 1 + hgt):
                S.set(x, y, z, wpick(rnd, [(GRAVEL, 2), (COBBLE, 2), (DEEPB, 1), (RUST, 1)]))
        S.set(x, LV + 4, 29, GRAVEL)
    # ---- lab
    for z in range(18, 25, 2):
        S.set(13, LV + 1, z, GRGLASS)               # specimen jars
        S.set(13, LV + 2, z, CRYSTAL)
        S.set(13, LV + 3, z, GRGLASS)
    for x in range(15, 21):
        S.set(x, LV + 1, 18, slab('stone_brick', True))
    S.set(17, LV + 1, 18, CARTO)
    for x in range(18, 22):
        for y in (LV + 1, LV + 2):
            S.set(x, y, 17, BOOKS)
    S.set(21, LV + 1, 24, CRAFT)
    S.chest(21, LV + 1, 21, 'west', 'scar_rare')
    for (x, z) in ((15, 21), (19, 23)):
        S.set(x, LV + 5, z, VERDANT)
    puddle_cells = [(17, 22), (18, 22), (18, 23), (16, 23)]
    for (x, z) in puddle_cells:
        S.set(x, LV, z, SLUDGE)
    S.set(19, LV + 1, 20, PANE)
    # ---- barracks
    for x in (13, 15, 19, 21):
        bed(S, x, LV + 1, 39, 0, -1, GWOOL)
        S.set(x, LV + 2, 39, SFENCE)
        S.set(x, LV + 3, 39, WWOOL)
        S.set(x, LV + 3, 38, GWOOL)
    for z in (34, 35, 36):
        S.set(22, LV + 1, z, BARREL)
        S.set(22, LV + 2, z, BARS)
    S.chest(12, LV + 1, 34, 'east', 'scar_rare')
    S.set(17, LV + 3, 36, HLANTERN)
    S.guard(17, LV + 1, 37, 'zombie')
    # ---- storage
    for x in (43, 45, 49, 51):
        for z in range(18, 24):
            for y in range(LV + 1, LV + 1 + (2 if (x + z) % 3 else 3)):
                S.set(x, y, z, BARREL if (y + z) % 2 else SPLANKS)
    S.chest(47, LV + 1, 18, 'south', 'scar_rare')
    mound(S, 51, 24.5, 2.2, 2.5, [(GRAVEL, 3), (COBBLE, 2), (DEEPB, 1)], seed=5120)
    S.set(47, LV + 4, 21, HLANTERN)
    S.guard(47, LV + 1, 22, 'skeleton')
    # ---- control room
    for x in range(43, 52):
        S.set(x, LV + 1, 39, CUTCOPPER if x % 2 else OXCUT)
        S.set(x, LV + 2, 39, LGLASS if x % 3 else GRGLASS)
        S.set(x, LV + 2, 40, VERDANT)
    S.set(45, LV + 1, 38, stair('spruce', DN))
    S.set(49, LV + 1, 38, stair('spruce', DN))
    S.set(47, LV + 1, 39, CRAFT)
    S.set(51, LV + 1, 34, CARTO)
    S.chest(43, LV + 1, 34, 'east', 'scar_rare')
    S.set(47, LV + 4, 36, HLANTERN)
    S.guard(48, LV + 1, 35, 'husk')

    # ---- the reactor hall
    cx, cz = 32, 52
    for x in range(22, 43):                       # catwalk ring at level 1
        for z in range(43, 62):
            ring = x <= 23 or x >= 41 or z <= 44 or z >= 60
            inner_edge = (x in (24, 40) and 45 <= z <= 59) or (z in (45, 59) and 24 <= x <= 40)
            if ring:
                S.set(x, LV, z, RUST if (x + z) % 5 else PBB)
            elif inner_edge and not (39 <= x <= 40 and z == 45) and not (31 <= x <= 33 and z == 45):
                S.set(x, LV, z, AIR)
                S.set(x, LV + 1, z, AIR)
    for x in range(22, 43):
        for z in range(43, 62):
            ring = x <= 23 or x >= 41 or z <= 44 or z >= 60
            if not ring:
                continue
            nb_open = (24 <= x <= 40 and 45 <= z <= 59)
            edge = any(24 <= x + a <= 40 and 45 <= z + b <= 59 for a in (-1, 0, 1) for b in (-1, 0, 1))
            if edge and not nb_open and not (39 <= x <= 40 and z <= 44) and not (31 <= x <= 33 and z <= 44):
                S.set(x, LV + 1, z, BARS)
    for k in range(8):                            # stairs down from the catwalk
        z = 45 + k
        y = LV - 1 - k
        for x in (39, 40):
            S.set(x, y, z, stair('deepslate_brick', DN))
            for yy in range(RF + 1, y):
                S.set(x, yy, z, PDEEP)
    for z in range(45, 53):
        S.set(38, LV - (z - 45), z, BARS)
    # core: plinth, copper vessel, crystal heart blown open at the top
    for x in range(cx - 7, cx + 8):
        for z in range(cz - 7, cz + 8):
            r = math.hypot(x + 0.5 - cx - 0.5, z + 0.5 - cz - 0.5)
            th = math.atan2(z - cz, x - cx)
            if r < 5.6:
                S.set(x, RF + 1, z, PBB if r > 4.4 else (CPBB if rnd.random() < 0.2 else PBB))
            elif r < 6.6 and rnd.random() < 0.5:
                S.set(x, RF + 1, z, stair('polished_blackstone_brick', dir_of(cx - x, cz - z)))
            if r < 3.6:
                vtop = 23 + int(round(ang_noise(5130, th, k=5, s=2) * 7))
                for y in range(RF + 2, 26):
                    if r >= 2.5:
                        if y <= vtop:
                            if (y - RF) % 4 == 0:
                                S.set(x, y, z, WOXCOPPER)
                            elif int((th + math.pi) * 4) % 3 == 0 and y % 3 == 1:
                                S.set(x, y, z, BARS)
                            else:
                                S.set(x, y, z, OXCUT if rnd.random() > 0.3 else CUTCOPPER)
                    elif y <= 24:
                        S.set(x, y, z, CRYSTAL)
    for a_ in range(5):                            # crystals erupting from the top to the roof
        a = a_ / 5 * math.tau + 0.3
        spike(S, cx + int(round(math.cos(a) * 1.5)), cz + int(round(math.sin(a) * 1.5)), 4, 1.0,
              (math.cos(a) * 0.4, math.sin(a) * 0.4), y0=24)
    for _ in range(14):                            # crystal growth hanging from the roof
        x, z = rnd.randint(24, 40), rnd.randint(45, 59)
        for k in range(rnd.randint(1, 3)):
            S.set(x, 27 - k, z, CRYSTAL)
    for (dx, dz) in ((1, 0), (-1, 0), (0, 1), (0, -1)):   # coolant pipes
        for i in range(4, 12):
            x, z = cx + dx * i, cz + dz * i
            if 22 <= x <= 42 and 43 <= z <= 61:
                S.set(x, 16, z, OXCOPPER if i % 3 else COPPER)
    for _ in range(6):                             # sludge leaks
        x, z = rnd.randint(24, 40), rnd.randint(46, 59)
        if math.hypot(x - cx, z - cz) > 6.5:
            for (a, b) in ((0, 0), (1, 0), (0, 1), (-1, 0), (0, -1)):
                if rnd.random() < 0.8 and not (38 <= x + a <= 40):
                    S.set(x + a, RF, z + b, SLUDGE)
    for x in range(22, 29):                        # collapsed NW corner: rubble cone up to the catwalk
        for z in range(43, 50):
            hgt = int(round(9 - 0.9 * math.hypot(x - 22, z - 43) + rnd.uniform(-1, 1)))
            for y in range(RF + 1, RF + 1 + max(0, hgt)):
                S.set(x, y, z, wpick(rnd, [(GRAVEL, 3), (COBBLE, 2), (DEEPB, 2), (RUST, 1), (CBRICK, 1)]))
            if RF + hgt < LV - 1 and 2 < math.hypot(x - 22, z - 43) < 5.5:
                S.set(x, LV, z, AIR)                 # the catwalk broke away here
                S.set(x, LV + 1, z, AIR)
    for (x, z) in ((25, 47), (39, 58), (25, 58), (32, 44)):
        S.set(x, 27, z, VERDANT)
    S.guard_auto(35, 47, 'husk', ymax=RF + 2)
    S.guard_auto(37, 57, 'stray', ymax=RF + 2)
    S.guard_auto(26, 57, 'skeleton', ymax=RF + 2)
    # ---- the sealed vault
    for y in range(RF + 1, RF + 4):
        for z in range(51, 54):
            S.set(14, y, z, PBB if (y + z) % 3 else CPBB)
            S.set(15, y, z, PBB)
    for y in range(RF, RF + 5):
        for z in (50, 54):
            S.set(16, y, z, stripes(16, y, z))
    for z in range(50, 55):
        S.set(16, RF + 4, z, stripes(16, RF + 4, z))
    S.set(18, RF + 3, 52, HLANTERN)
    S.guard(19, RF + 1, 52, 'zombie')
    for x in range(4, 13):                         # verdant inlay floor
        for z in range(46, 59):
            if (x - 8) % 4 == 0 and (z - 52) % 3 == 0:
                S.set(x, RF, z, VERDANT)
    for x in (4, 5, 6):
        for z in range(48, 57):
            S.set(x, RF + 1, z, PBB if x < 6 else stair('polished_blackstone_brick', DW))
    S.chest(5, RF + 2, 50, 'east', 'scar_vault')
    S.chest(5, RF + 2, 54, 'east', 'scar_vault')
    S.set(4, RF + 2, 52, CRYSTAL)
    S.set(4, RF + 3, 52, CRYSTAL)
    S.set(5, RF + 2, 52, VERDANT)
    for (x, z) in ((8, 47), (8, 57), (12, 47), (12, 57)):
        for y in range(RF + 1, RF + 7):
            S.set(x, y, z, OBSIDIAN if y % 3 else CRYING)
    for x in range(8, 11):                          # crystal under glass in the middle
        for z in range(51, 54):
            for y in range(RF + 1, RF + 4):
                edge = x in (8, 10) or z in (51, 53) or y == RF + 3
                S.set(x, y, z, GRGLASS if edge else CRYSTAL)
    for (x, z) in ((6, 47), (6, 57)):
        S.set(x, RF + 6, z, HLANTERN)
    S.guard(11, RF + 1, 48, 'husk')
    return S


# ===================================================================== 4. SCATTER PIECES
def build_towers():
    out = {}
    # 0: the tall one - a 60-block skeleton with a slanted, broken crown; loot near the top
    S = Site((40, 80, 40), 6100)
    skyscraper(S, 13, 13, 14, 14, 62, 6100, cut=(0.7, 0.3), cut_noise=4.0, chest='scar_common', crystals=9, bites=5)
    S.guard_auto(9, 22, 'husk')
    out['ruined_tower_0'] = S
    # 1: a wide block whose upper floors tip over to the east
    S = Site((46, 58, 38), 6200)
    skyscraper(S, 8, 13, 18, 12, 44, 6200, cut=(0.15, 0.0), cut_noise=2.0, lean=('x', 21), chest='scar_common',
               crystals=8, glass=0.3, holes=0.25, bites=1)
    S.guard_auto(7, 30, 'skeleton')
    out['ruined_tower_1'] = S
    # 2: snapped in half - the top lies toppled and crumbling beside the stump
    S = Site((48, 40, 32), 6300)
    skyscraper(S, 4, 10, 12, 12, 44, 6300, fall=('x', 86, 5), crystals=7, glass=0.35, cut_noise=2.0, bites=2)
    S.guard_auto(22, 4, 'husk')
    out['ruined_tower_2'] = S
    return out


def wall_fragment(S, x0, z0, axis, L, hmax, rnd, mats=None, seed=0):
    """a broken building wall: ragged top, window holes"""
    mats = mats or [(SBRICK, 4), (CSBRICK, 3), (LGCON, 2), (BRICK, 1)]
    for i in range(L):
        x, z = (x0 + i, z0) if axis == 'x' else (x0, z0 + i)
        hgt = int(max(1, hmax * (0.45 + 0.55 * (fbm(seed, i, 0, 4) + 0.5)) + rnd.uniform(-1, 1)))
        t = S.top(x, z)
        for y in range(t + 1, t + 1 + hgt):
            if (i % 4 in (1, 2)) and (y - t) in (2, 3) and hgt > 3:
                if rnd.random() < 0.3:
                    S.set(x, y, z, PANE)
                continue
            S.set(x, y, z, wpick(rnd, mats))


def road(S, x0, z0, x1, z1, axis, rnd):
    """asphalt with a dashed line and cracked sidewalks"""
    for x in range(x0, x1 + 1):
        for z in range(z0, z1 + 1):
            side = (z in (z0, z1)) if axis == 'x' else (x in (x0, x1))
            mid = (z == (z0 + z1) // 2) if axis == 'x' else (x == (x0 + x1) // 2)
            along = x if axis == 'x' else z
            if side:
                b = wpick(rnd, [(PANDESITE, 3), (SBRICK, 1), (CSBRICK, 1)])
            elif mid and along % 4 < 2:
                b = LGCON
            else:
                b = BCON if rnd.random() > 0.12 else wpick(rnd, [(GRAVEL, 2), (CDIRT, 1), (GCON, 2)])
            if fbm(S.seed + 9, x, z, 4) > 0.42:
                b = wpick(rnd, [(GRAVEL, 2), (CDIRT, 1)])
            S.set(x, S.gy, z, b)


def build_rubble_fields():
    out = {}
    # 0: a crossroads of the dead city
    S = Site((40, 18, 40), 7100)
    g, rnd = S.gy, S.rnd
    road(S, 0, 16, 39, 22, 'x', rnd)
    road(S, 17, 0, 23, 39, 'z', rnd)
    wall_fragment(S, 3, 9, 'x', 11, 6, rnd, seed=7101)
    wall_fragment(S, 3, 3, 'z', 7, 5, rnd, seed=7102)
    wall_fragment(S, 27, 27, 'x', 9, 5, rnd, [(LGCON, 4), (GCON, 2), (RUST, 1)], seed=7103)
    wall_fragment(S, 35, 27, 'z', 10, 7, rnd, [(LGCON, 4), (GCON, 2), (RUST, 1)], seed=7104)
    wall_fragment(S, 28, 4, 'x', 6, 3, rnd, seed=7105)
    for x in range(4, 13):                         # a floor slab remnant
        for z in range(4, 9):
            if fbm(7106, x, z, 3) > -0.15:
                S.set(x, g + 4, z, LGCON if rnd.random() > 0.2 else GCON)
    car(S, 5, 18, 'x', rnd)
    car(S, 19, 27, 'z', rnd)
    car(S, 29, 17, 'x', rnd, burnt=False)
    for _ in range(9):
        mound(S, rnd.uniform(3, 37), rnd.uniform(3, 37), rnd.uniform(1.5, 3.5), rnd.uniform(1.2, 2.8),
              seed=rnd.randint(0, 999))
    for (x, z, s) in ((10, 30, 5), (33, 9, 4), (25, 36, 3)):
        crystal_cluster(S, x, z, s, rnd)
    for (x, z) in ((15, 15), (25, 23)):            # bent street lamps
        for y in range(g + 1, g + 5):
            S.set(x, y, z, BARS)
        S.set(x + 1, g + 5, z, BARS)
        S.set(x + 2, g + 5, z, BARS)
        S.set(x + 2, g + 4, z, LANTERN if x == 15 else HLANTERN)
    puddle(S, 31.5, 33.5, 2.2, 7107)
    S.guard_auto(12, 25, 'husk')
    out['rubble_field_0'] = S
    # 1: a collapsed shopfront, a bus on its side, and a stash under the last bit of roof
    S = Site((44, 20, 36), 7200)
    g, rnd = S.gy, S.rnd
    road(S, 0, 22, 43, 28, 'x', rnd)
    wall_fragment(S, 4, 4, 'x', 16, 8, rnd, [(LGCON, 4), (GCON, 1), (SBRICK, 2)], seed=7201)
    wall_fragment(S, 4, 5, 'z', 12, 7, rnd, [(LGCON, 4), (GCON, 1), (SBRICK, 2)], seed=7202)
    for x in range(5, 12):                         # the shop corner with its roof still on
        for z in range(5, 11):
            S.set(x, g, z, PANDESITE if (x + z) % 2 else LGCON)
            if x < 10 and z < 9:
                S.set(x, g + 5, z, LGCON if rnd.random() > 0.15 else RUST)
    for y in range(g + 1, g + 5):
        S.set(10, y, 9, LGCON)
    for x in range(6, 10):
        S.set(x, g + 1, 5, slab('spruce', True))
    S.chest(6, g + 1, 7, 'east', 'scar_common')
    S.set(6, g + 1, 8, BARREL)
    S.set(8, g + 4, 7, HLANTERN)
    # the bus, lying on its side
    for i in range(11):
        for j in range(3):
            x, z = 22 + i, 13 + j
            for y in range(g + 1, g + 3):
                if j == 1 and i % 3 != 0 and y == g + 2:
                    S.set(x, y, z, PANE if rnd.random() > 0.3 else AIR)
                else:
                    S.set(x, y, z, RUST if rnd.random() > 0.15 else OXCOPPER)
            if j == 0:
                S.set(x, g + 3, z, RUST)
    for i in (1, 8):
        S.set(22 + i, g + 1, 16, BCON)
        S.set(22 + i, g + 2, 16, BCON)
    car(S, 34, 25, 'x', rnd)
    car(S, 6, 23, 'x', rnd)
    for _ in range(10):
        mound(S, rnd.uniform(3, 41), rnd.uniform(3, 33), rnd.uniform(1.5, 3.8), rnd.uniform(1.2, 3.2),
              seed=rnd.randint(0, 999))
    for (x, z, s) in ((38, 8, 6), (16, 31, 4)):
        crystal_cluster(S, x, z, s, rnd)
    dead_tree(S, 30, 4, rnd)
    S.guard_auto(15, 18, 'zombie')
    out['rubble_field_1'] = S
    return out


def build_crystal_fields():
    out = {}
    # 0: a giant spire ringed by smaller spikes over a fissured glowing floor
    S = Site((40, 34, 40), 8100)
    g, rnd = S.gy, S.rnd
    for x in range(40):
        for z in range(40):
            d = math.hypot(x - 20, z - 20)
            n = fbm(8101, x, z, 5)
            if d < 17 and n > 0.2:
                S.set(x, g, z, wpick(rnd, [(STONE, 5), (SBASALT, 2), (CBRICK, 1)]))
            ang = math.atan2(z - 20, x - 20)
            if 3 < d < 17 and abs(ang_noise(8102, ang, k=40, s=2.5)) < 0.03:
                S.set(x, g, z, CRYSTAL if rnd.random() > 0.3 else VERDANT)    # radial fissures
    crystal_cluster(S, 20, 20, 6, rnd)
    spike(S, 20, 20, 22, 2.3, (0.07, -0.05))
    for k in range(6):
        a = k / 6 * math.tau + rnd.uniform(-0.25, 0.25)
        rr = rnd.uniform(9, 14)
        x, z = int(20 + math.cos(a) * rr), int(20 + math.sin(a) * rr)
        crystal_cluster(S, x, z, rnd.uniform(4, 9), rnd)
    for _ in range(18):
        x, z = rnd.randint(2, 37), rnd.randint(2, 37)
        a = rnd.random() * math.tau
        spike(S, x, z, rnd.randint(1, 3), 0.4, (math.cos(a) * 0.5, math.sin(a) * 0.5))
    for (x, z, r) in ((8, 30, 2.6), (31, 9, 2.0), (30, 31, 2.2)):
        puddle(S, x + 0.5, z + 0.5, r, rnd.randint(0, 999))
    S.guard_auto(6, 8, 'stray')
    out['crystal_field_0'] = S
    # 1: a glowing rift - a long fissure with crystals bursting out of both lips
    S = Site((44, 26, 34), 8200)
    g, rnd = S.gy, S.rnd
    for x in range(2, 42):
        c = 17 + 4.5 * fbm(8201, x, 0, 12) * 2
        wdt = 1.2 + 1.0 * (1 - abs(x - 22) / 20)
        for z in range(34):
            dz = abs(z + 0.5 - c)
            if dz < wdt:
                depth = 3 if dz < wdt * 0.5 else 2
                for y in range(g - depth + 1, g + 1):
                    S.set(x, y, z, AIR)
                S.set(x, g - depth, z, SLUDGE if rnd.random() > 0.2 else CRYSTAL)
                S.H[(x, z)] = g - depth
            elif dz < wdt + 2.0:
                if rnd.random() < 0.55:
                    S.set(x, g + 1, z, wpick(rnd, [(STONE, 3), (SBASALT, 2), (CBRICK, 1)]))   # heaved lips
                    S.H[(x, z)] = g + 1
                elif rnd.random() < 0.2:
                    S.set(x, g, z, CRYSTAL)
        if x % 5 == 2:
            for side in (-1, 1):
                z = int(c + side * (wdt + 1.5))
                h = rnd.randint(3, 9)
                tilt = rnd.uniform(0.15, 0.45) * side
                spike(S, x, z, h, rnd.uniform(0.6, 1.4), (rnd.uniform(-0.15, 0.15), tilt))
    for (x, z) in ((6, 5), (37, 29), (12, 28)):
        crystal_cluster(S, x, z, rnd.uniform(3, 5), rnd)
    for x in range(4, 41, 6):
        z = int(17 + 4.5 * fbm(8201, x, 0, 12) * 2)
        S.set(x, S.top(x, z), z, VERDANT)
    out['crystal_field_1'] = S
    return out


def build_sludge_pool():
    S = Site((34, 22, 30), 9100)
    g, rnd = S.gy, S.rnd
    cx, cz = 16.0, 15.0
    pool = set()
    for x in range(34):
        for z in range(30):
            d = math.hypot((x + 0.5 - cx) / 11.0, (z + 0.5 - cz) / 8.5) * (1 + 0.28 * fbm(9101, x, z, 5))
            if d < 1:
                pool.add((x, z))
                S.set(x, g, z, AIR)
                S.set(x, g - 1, z, SLUDGE)
                S.set(x, g - 2, z, SLUDGE if d < 0.6 else wpick(rnd, [(GRAVEL, 1), (CDIRT, 1)]))
                S.H[(x, z)] = g - 1
            elif d < 1.3:
                S.set(x, g, z, wpick(rnd, [(CDIRT, 3), (GRAVEL, 2), (GRCON, 1.2), (LCON, 0.5), (CALCITE, 0.8),
                                           (SBASALT, 1)]))
                if rnd.random() < 0.25:
                    S.set(x, g + 1, z, wpick(rnd, [(CDIRT, 2), (GRAVEL, 1), (CALCITE, 1)]))
    # an islet with a crystal
    for (x, z) in ((19, 14), (20, 14), (19, 15), (20, 15), (21, 15)):
        S.set(x, g - 1, z, SBASALT)
        S.set(x, g, z, CDIRT)
        S.H[(x, z)] = g
    spike(S, 20, 15, 5, 1.0, (0.1, 0.0))
    # dead trees, one fallen into the pool
    for (x, z) in ((3, 4), (29, 6), (27, 25), (5, 24)):
        dead_tree(S, x, z, rnd)
    for i in range(6):
        S.set(5 + i, g, 12, dlog('x'))
    # the bones of something big
    sx, sz = 22, 24
    for i in range(10):
        S.set(sx - i, g + 1, sz, CALCITE)
        if i % 2 == 0 and 1 <= i <= 7:
            for side in (-1, 1):
                S.set(sx - i, g + 2, sz + side, CALCITE)
                S.set(sx - i, g + 3, sz + side * 2, CALCITE)
                S.set(sx - i, g + 4, sz + side * 2, CALCITE)
                S.set(sx - i, g + 5, sz + side, CALCITE)
    for x in range(sx + 1, sx + 4):
        for z in range(sz - 1, sz + 2):
            for y in (g + 1, g + 2):
                if not (x == sx + 3 and y == g + 2 and z != sz):
                    S.set(x, y, z, CALCITE)
    S.set(sx + 3, g + 2, sz - 1, BCON)
    S.set(sx + 3, g + 2, sz + 1, BCON)
    # leaking waste barrels and a warning post
    for (x, z) in ((28, 13), (29, 14), (28, 15)):
        S.set(x, g + 1, z, BARREL)
    S.set(29, g + 2, 14, BARREL)
    puddle(S, 30.5, 17.5, 1.5, 9102)
    for y in range(g + 1, g + 4):
        S.set(9, y, 26, SFENCE)
    S.set(9, g + 4, 26, OCHRE)
    S.set(10, g + 4, 26, BCON)
    S.guard_auto(4, 15, 'husk')
    return S


def build_bunker():
    S = Site((26, 26, 26), 9200, oy=30)
    g, rnd = S.gy, S.rnd          # g = 16
    RF = 4                         # room floor block (feet 5)
    HV = Hollow()
    HV.box(12, g + 1, 2, 14, g + 3, 5, 'hut')
    HV.box(12, g + 1, 1, 14, g + 2, 1, None)
    for k in range(11):
        HV.box(12, g - k, 3 + k, 14, g + 3 - k, 3 + k, 'stair')
    HV.box(7, RF + 1, 14, 19, RF + 4, 22, 'room')
    mats = {
        'hut': dict(floor=[(GCON, 1)], wall=[(GCON, 3), (LGCON, 2), (RUST, 1)], ceil=[(GCON, 3), (RUST, 1)]),
        'stair': dict(floor=[(GCON, 1)], wall=[(GCON, 3), (DEEPB, 1)], ceil=[(GCON, 1)], outer=[(STONE, 1)]),
        'room': dict(floor=checker(GCON, PDEEP), wall=[(GCON, 3), (LGCON, 1), (RUST, 1)], ceil=[(GCON, 2), (RUST, 1)],
                     outer=[(STONE, 1)]),
        None: None,
    }
    HV.carve(S, mats)
    for y in range(g + 1, g + 4):                   # hazard-striped door frame
        S.set(11, y, 1, stripes(11, y, 1))
        S.set(15, y, 1, stripes(15, y, 1))
    for x in range(11, 16):
        S.set(x, g + 3, 1, stripes(x, g + 3, 1))
    # half-buried look: a mound over the room with vents and a periscope
    for x in range(5, 22):
        for z in range(12, 25):
            d = math.hypot((x - 13) / 8.5, (z - 18) / 6.5)
            if d < 1:
                hgt = 1 if d > 0.55 else 2
                for y in range(g + 1, g + 1 + hgt):
                    S.set(x, y, z, SOIL if y == g + hgt else CDIRT)
                if d < 0.4 and rnd.random() < 0.35:
                    S.set(x, g + hgt, z, GCON)
                S.H[(x, z)] = g + hgt
    for (x, z) in ((10, 17), (16, 19)):
        S.set(x, g + 3, z, RUST)
        S.set(x, g + 4, z, BARS)
    S.set(13, g + 3, 21, SFENCE)
    S.set(13, g + 4, 21, GYGLASS)
    # sandbags and wire
    for x in range(8, 19):
        if x not in range(11, 16):
            S.set(x, g + 1, 0, wpick(rnd, [(CDIRT, 2), (GRAVEL, 1)]))
    for z in range(0, 12):
        if rnd.random() < 0.6:
            S.set(5, g + 1, z, BARS)
            S.set(21, g + 1, z, BARS)
    dead_tree(S, 3, 8, rnd)
    crystal_cluster(S, 22, 22, 4, rnd)
    # the room
    for x in (8, 10):
        bed(S, x, RF + 1, 21, 0, -1, GWOOL)
        S.set(x, RF + 2, 21, SFENCE)
        S.set(x, RF + 3, 21, WWOOL)
    S.chest(18, RF + 1, 21, 'west', 'scar_rare')
    S.chest(18, RF + 1, 15, 'west', 'scar_rare')
    S.set(18, RF + 1, 18, CRAFT)
    S.set(18, RF + 1, 17, COPPER)                    # radio
    S.set(18, RF + 2, 17, BARS)
    for (x, z) in ((8, 15), (9, 15), (8, 16)):
        S.set(x, RF + 1, z, BARREL)
    for x in (12, 13, 14):
        S.set(x, RF + 1, 19, slab('spruce', True))
    S.set(13, RF + 4, 18, HLANTERN)
    S.set(13, RF + 4, 15, HLANTERN)
    S.guard(12, RF + 1, 17, 'zombie')
    S.guard(15, RF + 1, 21, 'husk')
    return S


def build_survivor_camp():
    S = Site((36, 24, 36), 9300)
    g, rnd = S.gy, S.rnd
    for x in range(36):
        for z in range(36):
            if math.hypot(x - 18, z - 18) < 15 and fbm(9301, x, z, 5) > 0.05:
                S.set(x, g, z, wpick(rnd, [(GRAVEL, 2), (CDIRT, 3)]))
    # campfire and log seats
    S.set(18, g + 1, 18, CAMPFIRE)
    for i in (-1, 0, 1):
        S.set(18 + i, g + 1, 15, slog('x'))
        S.set(18 + i, g + 1, 21, slog('x'))
    S.set(15, g + 1, 18, slog('z'))
    S.set(21, g + 1, 17, slog('z'))
    # shelter A: rust lean-to
    hut(S, 4, 4, 11, 10, 3, [(8, 10)], 'scrap', 'flat', seed=9302)
    bed(S, 5, g + 1, 5, 1, 0, GWOOL)
    S.set(10, g + 1, 5, FLETCH)
    S.set(10, g + 1, 6, BARREL)
    S.set(7, g + 3, 7, HLANTERN)
    S.villager(8, g + 1, 8, 'fletcher')
    # shelter B: a wool tent
    for x in range(23, 31):
        k = min(x - 23, 30 - x)
        for z in range(4, 11):
            S.set(x, g + 1 + k, z, GWOOL if (z + k) % 3 else WWOOL)
            if k > 0:
                S.set(x, g + k, z, GWOOL)
            for y in range(g + 1, g + k):
                S.set(x, y, z, AIR)
            if z == 4:
                for y in range(g + 1, g + 1 + k):
                    S.set(x, y, z, GWOOL)
    bed(S, 25, g + 1, 5, 0, 1, RWOOL)
    S.set(28, g + 1, 5, BARREL)
    S.villager(27, g + 1, 8, 'leatherworker')
    # shelter C: plank shack with the stash
    hut(S, 4, 24, 12, 31, 3, [(12, 27)], 'plank', 'gable', seed=9303)
    S.chest(5, g + 1, 25, 'south', 'scar_common')
    S.set(5, g + 1, 30, CRAFT)
    S.set(6, g + 1, 30, BARREL)
    bed(S, 9, g + 1, 30, 0, -1, RWOOL)
    S.set(8, g + 5, 27, HLANTERN)
    # garden boxes
    garden(S, 21, 23, 24, 31, rnd)
    garden(S, 26, 23, 29, 31, rnd)
    S.villager(25, g + 1, 27, 'farmer')
    # lookout platform
    for (x, z) in ((30, 15), (32, 15), (30, 17), (32, 17)):
        for y in range(g + 1, g + 5):
            S.set(x, y, z, slog('y'))
    for x in range(30, 33):
        for z in range(15, 18):
            S.set(x, g + 5, z, SPLANKS)
            if (x, z) != (31, 16):
                S.set(x, g + 6, z, SFENCE)
    S.set(31, g + 6, 16, LANTERN)
    # scrap fence ring with gaps
    for k in range(80):
        a = k / 80 * math.tau
        x, z = int(18 + math.cos(a) * 16.5), int(18 + math.sin(a) * 16.5)
        if ang_noise(9304, a, k=8, s=2) > 0.12 or not (0 <= x < 36 and 0 <= z < 36):
            continue
        S.set(x, g + 1, z, RUST if k % 4 else SFENCE)
        if k % 4 == 0:
            S.set(x, g + 2, z, SFENCE)
    for (x, z) in ((14, 12), (23, 20)):
        lamp(S, x, z, 2)
    S.villager(20, g + 1, 20, 'butcher')
    return S


# ===================================================================== ENTRY POINT
SCATTER_LIST = [('ruined_tower_0', 2), ('ruined_tower_1', 3), ('ruined_tower_2', 3),
                ('rubble_field_0', 5), ('rubble_field_1', 4), ('crystal_field_0', 4), ('crystal_field_1', 4),
                ('sludge_pool', 3), ('bunker', 2), ('survivor_camp', 2)]


def _sites():
    """all structures as Site objects (ground zero as its combined 128x128 site)"""
    sites = {'scar_arrival': build_arrival()}
    gz_tiles, gz_meta, gz_site = build_ground_zero()
    sites['reactor_vault'] = build_vault()
    sites.update(build_towers())
    sites.update(build_rubble_fields())
    sites.update(build_crystal_fields())
    sites['sludge_pool'] = build_sludge_pool()
    sites['bunker'] = build_bunker()
    sites['survivor_camp'] = build_survivor_camp()
    return sites, gz_tiles, gz_meta, gz_site


def build_scar_structures():
    """returns (S, META, SCATTER)"""
    sites, gz_tiles, gz_meta, _ = _sites()
    S, META = {}, {}
    for name, site in sites.items():
        S[name] = site.G
        META[name] = site.meta()
    S.update(gz_tiles)
    META.update(gz_meta)
    import scar4
    v4, tiles, metas, _ = scar4.sites_v4()
    for name, site in v4.items():
        S[name] = site.G
        META[name] = site.meta()
    S.update(tiles)
    META.update(metas)
    return S, META, list(SCATTER_LIST) + list(scar4.SCATTER4)


# ===================================================================== CHECKS
def check(S, META, SCATTER):
    import scar4
    A = allowed_blocks() | scar4.EXTRA_BLOCKS
    for name, G in S.items():
        sx, sy, sz = G.size
        assert sx <= 64 and sz <= 64 and sy <= (128 if name.startswith(scar4.TILED) else 96), (name, G.size)
        bad = sorted({b for b in G.b.values() if b not in A})
        assert not bad, (name, bad[:8])
        m = META.get(name, {})
        gy = 46 - m.get('oy', 40)

        def inside(x, y, z):
            return 0 <= x < sx and 0 <= y < sy and 0 <= z < sz

        def world(x, y, z):
            b = G.b.get((x, y, z))
            if b is not None:
                return b
            return 'ground' if gy - 6 <= y <= gy else None

        def is_air(x, y, z):
            b = world(x, y, z)
            return (b is None and y > gy) or b == AIR

        def stand(p, what):
            x, y, z = p[:3]
            assert inside(x, y, z), (name, what, p)
            below = world(x, y - 1, z)
            ok = is_air(x, y, z) and is_air(x, y + 1, z) and below is not None and \
                (below == 'ground' or base_name(below) not in NOT_FLOOR)
            assert ok, (name, what, p, world(x, y, z), world(x, y + 1, z), below)
        for c in m.get('chests', []):
            assert inside(*c[:3]) and c[3] in LOOT | scar4.LOOTS, (name, c)
            assert G.b.get(c[:3], '').startswith('minecraft:chest['), (name, 'chest', c, G.b.get(c[:3]))
        for v in m.get('villagers', []):
            assert v[3] in PROFESSIONS, (name, v)
            stand(v, 'villager')
        for n in m.get('npcs', []):
            assert n[3] in scar4.NPCS, (name, n)
            stand(n, 'npc')
        for gd in m.get('guards', []):
            assert gd[3] in GUARD_MOBS | scar4.MOBS, (name, gd)
            stand(gd, 'guard')
        if 'spot' in m:
            stand(m['spot'], 'spot')
        if 'altar' in m:
            assert inside(*m['altar']) and G.b.get(tuple(m['altar'])) not in (None, AIR), (name, 'altar')
        data = G.bytes(void=True)
        assert len(data) > 100
    names = {n for n, _ in SCATTER}
    assert names <= set(S), names - set(S)
    for n, w in SCATTER:
        assert w > 0 and S[n].size[0] <= 64 and S[n].size[2] <= 64, (n, S[n].size)
    return True


# ===================================================================== PREVIEWS
COLORS = {
    'ashen_soil': (124, 121, 112), 'scarstone': (74, 84, 77), 'scarstone_bricks': (92, 101, 92),
    'cracked_scarstone_bricks': (80, 88, 80), 'fission_crystal': (120, 255, 96), 'rust_plating': (150, 80, 44),
    'glow_sludge': (160, 245, 40), 'glowscar_portal': (70, 255, 150), 'bedrock': (36, 36, 38),
    'cobblestone': (122, 122, 122), 'mossy_cobblestone': (100, 118, 90), 'stone_bricks': (124, 124, 124),
    'mossy_stone_bricks': (104, 118, 96), 'cracked_stone_bricks': (112, 112, 112), 'polished_andesite': (134, 138, 136),
    'andesite': (138, 138, 138), 'tuff_bricks': (98, 102, 92), 'deepslate_bricks': (70, 70, 72),
    'polished_deepslate': (74, 74, 76), 'blackstone': (42, 36, 44), 'polished_blackstone_bricks': (50, 44, 52),
    'cracked_polished_blackstone_bricks': (46, 40, 48), 'smooth_basalt': (72, 72, 78), 'calcite': (222, 224, 220),
    'obsidian': (22, 18, 34), 'crying_obsidian': (70, 24, 120), 'glowstone': (250, 214, 130), 'shroomlight': (242, 150, 72),
    'gray_concrete': (56, 59, 63), 'light_gray_concrete': (128, 128, 118), 'black_concrete': (10, 12, 16),
    'green_concrete': (73, 91, 36), 'lime_concrete': (94, 168, 24), 'cyan_concrete': (21, 119, 136),
    'green_stained_glass': (110, 140, 60), 'lime_stained_glass': (140, 210, 40), 'gray_stained_glass': (90, 90, 90),
    'glass_pane': (190, 214, 222), 'iron_bars': (104, 104, 108), 'copper_block': (192, 107, 79),
    'oxidized_copper': (82, 162, 132), 'cut_copper': (191, 106, 80), 'oxidized_cut_copper': (80, 154, 128),
    'waxed_oxidized_copper': (82, 162, 132), 'spruce_planks': (114, 84, 48), 'dark_oak_planks': (66, 43, 20),
    'oak_fence': (162, 130, 78), 'spruce_fence': (104, 76, 44), 'crafting_table': (130, 86, 50),
    'smithing_table': (60, 60, 74), 'cartography_table': (104, 78, 54), 'fletching_table': (196, 180, 124),
    'bookshelf': (112, 88, 58), 'white_wool': (232, 234, 234), 'gray_wool': (66, 72, 75), 'red_wool': (164, 40, 34),
    'slime': (110, 192, 90), 'gravel': (132, 126, 124), 'coarse_dirt': (119, 85, 59), 'basalt': (82, 82, 88),
    'verdant_froglight': (206, 244, 170), 'ochre_froglight': (250, 228, 150), 'spruce_log': (62, 46, 28),
    'dark_oak_log': (58, 44, 26), 'lantern': (240, 176, 84), 'torch': (250, 204, 90), 'campfire': (230, 120, 40),
    'chest': (200, 140, 40), 'barrel': (132, 98, 58), 'bell': (236, 196, 60),
    'iron_block': (220, 220, 220), 'yellow_concrete': (240, 175, 21), 'orange_concrete': (224, 97, 1),
    'white_concrete': (207, 213, 214), 'red_concrete': (142, 33, 33),
}
EMIT = {'fission_crystal', 'glow_sludge', 'glowscar_portal', 'glowstone', 'shroomlight', 'verdant_froglight',
        'ochre_froglight', 'lantern', 'torch', 'campfire', 'crying_obsidian'}
PART_BASE = {'stone_brick_stairs': 'stone_bricks', 'polished_blackstone_brick_stairs': 'polished_blackstone_bricks',
             'deepslate_brick_stairs': 'deepslate_bricks', 'spruce_stairs': 'spruce_planks',
             'dark_oak_stairs': 'dark_oak_planks', 'stone_brick_slab': 'stone_bricks', 'spruce_slab': 'spruce_planks',
             'polished_blackstone_brick_slab': 'polished_blackstone_bricks'}


def _col(b):
    n = base_name(b)
    n = PART_BASE.get(n, n)
    return COLORS.get(n, (255, 0, 255)), n in EMIT


def preview_blocks(G, gy, ground=True, ymax=None, rot=0, drop=()):
    sx, sy, sz = G.size
    blocks = {}
    if ground:
        for x in range(sx):
            for z in range(sz):
                blocks[(x, gy - 6, z)] = 'bedrock'
                for y in range(gy - 5, gy):
                    blocks[(x, y, z)] = 'scarstone'
                blocks[(x, gy, z)] = 'ashen_soil'
    for k, v in G.b.items():
        if v == AIR or base_name(v) in drop:
            blocks.pop(k, None)
        else:
            blocks[k] = v
    if ymax is not None:
        blocks = {k: v for k, v in blocks.items() if k[1] <= ymax}
    if rot:
        blocks = {(sx - 1 - x, y, sz - 1 - z): v for (x, y, z), v in blocks.items()}
    return blocks


def iso_image(blocks, A=4, bg=(20, 24, 30)):
    from PIL import Image, ImageDraw
    vis = []
    for (x, y, z), b in blocks.items():
        t = (x, y + 1, z) not in blocks
        e = (x + 1, y, z) not in blocks
        s = (x, y, z + 1) not in blocks
        if t or e or s:
            vis.append((x + z, y, x, z, b, t, e, s))
    if not vis:
        return Image.new('RGB', (64, 64), bg)
    vis.sort(key=lambda v: (v[0], v[1], v[2]))
    umin = min((v[2] - v[3] - 1) for v in vis) * A
    umax = max((v[2] - v[3] + 1) for v in vis) * A
    vmin = min((v[0] * A / 2 - (v[1] + 1) * A) for v in vis)
    vmax = max(((v[0] + 2) * A / 2 - v[1] * A) for v in vis)
    W, Hh = int(umax - umin) + 8, int(vmax - vmin) + 8
    img = Image.new('RGB', (W, Hh), bg)
    dr = ImageDraw.Draw(img)

    def P(x, y, z):
        return ((x - z) * A - umin + 4, (x + z) * A / 2 - y * A - vmin + 4)

    for (_, y, x, z, b, t, e, s) in vis:
        col, emit = _col(b)
        j = 1.0 + (((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) % 13 - 6) * 0.012

        def sh(f):
            f = f * j if not emit else (0.45 + 0.6 * f) * j
            return tuple(max(0, min(255, int(c * f))) for c in col)
        if t:
            dr.polygon([P(x, y + 1, z), P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)], fill=sh(1.0))
        if e:
            dr.polygon([P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x + 1, y, z + 1), P(x + 1, y, z)], fill=sh(0.76))
        if s:
            dr.polygon([P(x, y + 1, z + 1), P(x + 1, y + 1, z + 1), P(x + 1, y, z + 1), P(x, y, z + 1)], fill=sh(0.58))
    return img


def map_image(blocks, size, scale, meta=None, ycut=None):
    from PIL import Image, ImageDraw
    sx, _, sz = size
    top = {}
    for (x, y, z), b in blocks.items():
        if ycut is not None and y > ycut:
            continue
        if y > top.get((x, z), (-999,))[0]:
            top[(x, z)] = (y, b)
    ys = [v[0] for v in top.values()] or [0]
    y0, y1 = min(ys), max(ys)
    img = Image.new('RGB', (sx * scale, sz * scale), (12, 14, 18))
    dr = ImageDraw.Draw(img)
    for (x, z), (y, b) in top.items():
        col, emit = _col(b)
        f = 1.0 if emit else 0.55 + 0.45 * (y - y0) / max(1, y1 - y0)
        dr.rectangle([x * scale, z * scale, (x + 1) * scale - 1, (z + 1) * scale - 1],
                     fill=tuple(int(c * f) for c in col))
    if meta:
        marks = [(c, (255, 220, 0)) for c in meta.get('chests', [])] + \
                [(v, (60, 140, 255)) for v in meta.get('villagers', [])] + \
                [(n, (255, 255, 255)) for n in meta.get('npcs', [])] + \
                [(gd, (255, 50, 50)) for gd in meta.get('guards', [])]
        if 'spot' in meta:
            marks.append((meta['spot'], (255, 0, 255)))
        if 'altar' in meta:
            marks.append((meta['altar'], (0, 255, 255)))
        for p, c in marks:
            x, z = p[0], p[2]
            r = max(2, scale)
            dr.rectangle([x * scale - r + scale // 2, z * scale - r + scale // 2, x * scale + r + scale // 2,
                          z * scale + r + scale // 2], outline=c, width=2)
    return img


def sheet(panels, title, path):
    from PIL import Image, ImageDraw
    pad = 10
    W = sum(p.width for p in panels) + pad * (len(panels) + 1)
    H = max(p.height for p in panels) + 2 * pad + 18
    img = Image.new('RGB', (W, H), (14, 16, 20))
    x = pad
    for p in panels:
        img.paste(p, (x, pad + 18))
        x += p.width + pad
    ImageDraw.Draw(img).text((pad, 4), title, fill=(220, 230, 220))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)
    return path


def render_previews(outdir=None, only=None):
    from PIL import Image
    outdir = outdir or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'preview', 'dev')
    sites, gz_tiles, gz_meta, gz_site = _sites()
    paths = []
    sites = dict(sites)
    sites['ground_zero'] = gz_site
    for name, st in sites.items():
        if only and name not in only:
            continue
        G, gy = st.G, st.gy
        meta = st.meta()
        big = max(G.size[0], G.size[2])
        A = 4 if big > 100 else (7 if big >= 60 else 9)
        se = iso_image(preview_blocks(G, gy), A)
        nw = iso_image(preview_blocks(G, gy, rot=1), A)
        mscale = 5 if big > 100 else (8 if big >= 60 else 10)
        panels = [se, nw]
        if name in ('reactor_vault', 'bunker'):
            ycut = 23 if name == 'reactor_vault' else 8
            cut = preview_blocks(G, gy, ground=False, ymax=ycut)
            panels[1] = iso_image(cut, A)
            panels.append(map_image(preview_blocks(G, gy, ground=False), G.size, mscale, meta, ycut=ycut - 2))
            panels.append(iso_image(preview_blocks(G, gy, ground=False, ymax=16 if name == 'reactor_vault' else 7,
                                                   rot=1), A))
        else:
            panels.append(map_image(preview_blocks(G, gy), G.size, mscale, meta))
            cut = preview_blocks(G, gy, ymax=gy + 4, drop=('glass_pane',))
            panels.append(iso_image(cut, A))
        top = Image.new('RGB', (panels[0].width + panels[1].width + 10, max(panels[0].height, panels[1].height)),
                        (14, 16, 20))
        top.paste(panels[0], (0, 0))
        top.paste(panels[1], (panels[0].width + 10, 0))
        bot = Image.new('RGB', (panels[2].width + panels[3].width + 10, max(panels[2].height, panels[3].height)),
                        (14, 16, 20))
        bot.paste(panels[2], (0, 0))
        bot.paste(panels[3], (panels[2].width + 10, 0))
        both = Image.new('RGB', (max(top.width, bot.width), top.height + bot.height + 10), (14, 16, 20))
        both.paste(top, (0, 0))
        both.paste(bot, (0, top.height + 10))
        panels = [both]
        title = f'{name} {G.size} oy={st.oy} blocks={len(G.b)}  (SE | NW / plan | cut)'
        paths.append(sheet(panels, title, os.path.join(outdir, f'scar_structs_{name}.png')))
    return paths


if __name__ == '__main__':
    import time
    t0 = time.time()
    S, META, SC = build_scar_structures()
    check(S, META, SC)
    print(f'built + checked {len(S)} structures in {time.time() - t0:.1f}s')
    for n, G in S.items():
        m = META[n]
        print(f'  {n:18s} {str(G.size):14s} blocks={len(G.b):6d} ' +
              ' '.join(f'{k}={len(v) if isinstance(v, list) else v}' for k, v in m.items()))
    if '--no-render' not in sys.argv:
        for p in render_previews(only=[a for a in sys.argv[1:] if not a.startswith('-')] or None):
            print('  ', p)
