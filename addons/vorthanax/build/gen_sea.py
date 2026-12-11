"""The Tidewake Sea: procedurally built .mcstructure voxel grids for the ocean dimension.

Brinewatch (the arrival harbour town), the Leviathan Reef (Cinderwake's ring-atoll arena, four
64x64 tiles), the Sunken Citadel, and the scatter pieces (harbour towns, a fishing islet, a
lighthouse rock, sea stacks, sunken ruins, coral reefs and a shipwreck).

World conventions (all structures): local y=0 is world y=40. The script lays the seabed at local
0..3 and sea water at local 4..21, so local 22 is the first air layer (dock decks sit there).
Structures are saved with void=True: every voxel left unset keeps what the world already has
(sea water below 22, open air above). Explicit 'minecraft:air' carves dry pockets; every dry
pocket below the surface is sealed by blocks (verify() checks it), and only full blocks (plus
chests) are placed where they touch sea water, so nothing shows unwaterlogged air gaps.

    python3 gen_sea.py            -> verify everything + preview/dev/sea_structs_*.png
"""
import math, os, random, re
from gen_world import Grid, fbm
import nbt

SEABED = 3        # top seabed layer laid by the script
WATER = 21        # top water layer
SURF = 22         # first air layer above the sea (dock decks, beaches)


# ===================================================================== BLOCK NAMES
def mc(i):
    return 'minecraft:' + i


AIR = mc('air')
VEC2CODE = {(1, 0): 0, (-1, 0): 1, (0, 1): 2, (0, -1): 3}     # stairs: the high/back side points this way
CARD = {(0, -1): 'north', (0, 1): 'south', (1, 0): 'east', (-1, 0): 'west'}


def sgn(v):
    return (v > 0) - (v < 0)


def stair(mat, d, up=False):
    return f'minecraft:{mat}_stairs[weirdo_direction={d},upside_down_bit={"true" if up else "false"}]'


def slab(mat, top=False):
    return f'minecraft:{mat}_slab[minecraft:vertical_half={"top" if top else "bottom"}]'


def log(kind, axis='y'):
    return f'minecraft:{kind}[pillar_axis={axis}]'


def lantern(hanging=False):
    return f'minecraft:lantern[hanging={"true" if hanging else "false"}]'


def chest(facing='south'):
    return f'minecraft:chest[minecraft:cardinal_direction={facing}]'


TORCH = 'minecraft:torch[torch_facing_direction=top]'
BARREL = 'minecraft:barrel[facing_direction=1,open_bit=false]'
BELL = 'minecraft:bell[attachment=standing,direction=0,toggle_bit=false]'
CAMPFIRE = 'minecraft:campfire[minecraft:cardinal_direction=north,extinguished=false]'
SEA_LANTERN = mc('sea_lantern')
CORALS = [mc('tube_coral_block'), mc('brain_coral_block'), mc('bubble_coral_block'), mc('fire_coral_block'),
          mc('horn_coral_block')]

WOODS = {
    'oak': dict(planks=mc('oak_planks'), log=log('oak_log'), strip='stripped_oak_log', stairs='oak', slab='oak',
                fence=mc('oak_fence')),
    'spruce': dict(planks=mc('spruce_planks'), log=log('spruce_log'), strip='stripped_spruce_log', stairs='spruce',
                   slab='spruce', fence=mc('spruce_fence')),
    'dark_oak': dict(planks=mc('dark_oak_planks'), log=log('dark_oak_log'), strip='stripped_spruce_log',
                     stairs='dark_oak', slab='spruce', fence=mc('spruce_fence')),
    'birch': dict(planks=mc('birch_planks'), log=log('stripped_oak_log'), strip='stripped_oak_log', stairs='oak',
                  slab='oak', fence=mc('oak_fence')),
}


def base_id(b):
    return b.split('[', 1)[0]


# ===================================================================== GRID HELPERS
def fill(G, x0, y0, z0, x1, y1, z1, b, force=True):
    for x in range(min(x0, x1), max(x0, x1) + 1):
        for y in range(min(y0, y1), max(y0, y1) + 1):
            for z in range(min(z0, z1), max(z0, z1) + 1):
                G.set(x, y, z, b, force)


def unset(G, x, y, z):
    """back to 'keep the world' (sea water below the surface, open air above)"""
    G.b.pop((x, y, z), None)


def is_solid(b):
    return b is not None and b != AIR


def top_y(G, x, z, below=None):
    """highest non-air block in the column (optionally at or below a height), or -1"""
    hi = G.size[1] - 1 if below is None else below
    for y in range(hi, -1, -1):
        if is_solid(G.get(x, y, z)):
            return y
    return -1


def foundation(G, x, z, y, b):
    """fill from y downward until something solid (so nothing floats)"""
    while y >= 0 and not is_solid(G.get(x, y, z)):
        G.set(x, y, z, b)
        y -= 1


def new_meta():
    return {'chests': [], 'villagers': [], 'guards': []}


def stand(G, M, x, y, z, key, what):
    """register a mob spot (feet position) and keep feet + head clear"""
    G.set(x, y, z, AIR)
    G.set(x, y + 1, z, AIR)
    M.setdefault(key, []).append((x, y, z, what))


def place_chest(G, M, x, y, z, loot, facing='south'):
    G.set(x, y, z, chest(facing))
    M['chests'].append((x, y, z, loot))


class Frame:
    """Local building frame. +v points `facing` (the front / door side), +u is the right-hand side
    when looking out of the door. Stair/chest directions are given locally: f, b, r, l."""
    FWD = {'N': (0, -1), 'S': (0, 1), 'E': (1, 0), 'W': (-1, 0)}
    RIGHT = {'N': (1, 0), 'E': (0, 1), 'S': (-1, 0), 'W': (0, -1)}

    def __init__(self, G, ox, oz, facing):
        self.G, self.ox, self.oz, self.facing = G, ox, oz, facing
        self.f, self.r = self.FWD[facing], self.RIGHT[facing]

    @classmethod
    def box(cls, G, x0, z0, w, d, facing):
        """frame whose local box u 0..w-1, v 0..d-1 covers a world box with min corner (x0, z0)
        (w x d along x/z when facing N/S, d x w when facing E/W)"""
        fr = cls(G, 0, 0, facing)
        pts = [fr.xz(u, v) for u in (0, w - 1) for v in (0, d - 1)]
        fr.ox, fr.oz = x0 - min(p[0] for p in pts), z0 - min(p[1] for p in pts)
        return fr

    def xz(self, u, v):
        return (self.ox + u * self.r[0] + v * self.f[0], self.oz + u * self.r[1] + v * self.f[1])

    def p(self, u, y, v):
        x, z = self.xz(u, v)
        return (x, y, z)

    def set(self, u, y, v, b, force=True):
        x, z = self.xz(u, v)
        self.G.set(x, y, z, b, force)

    def get(self, u, y, v):
        x, z = self.xz(u, v)
        return self.G.get(x, y, z)

    def vec(self, d):
        f, r = self.f, self.r
        return {'f': f, 'b': (-f[0], -f[1]), 'r': r, 'l': (-r[0], -r[1])}[d]

    def stair(self, mat, d, up=False):
        return stair(mat, VEC2CODE[self.vec(d)], up)

    def card(self, d):
        return CARD[self.vec(d)]

    def axis(self, d):
        """log pillar axis running along local direction d"""
        return 'x' if self.vec(d)[0] else 'z'


# ===================================================================== TERRAIN
def blob_t(x, z, cx, cz, rx, rz, seed, amp=0.22, scale=12.0):
    """> 0 inside a noisy elliptical island outline, 0 on the shore line, < 0 out at sea"""
    d = math.hypot((x - cx) / rx, (z - cz) / rz)
    return 1 - d / (1 + amp * fbm(seed, x, z, scale))


def apron_h(t, apron=0.3):
    """underwater island flank: steep far out, a shallow shelf near the beach"""
    if t <= -apron:
        return None
    u = (t + apron) / apron
    return min(WATER, int(SEABED + 18.6 * u ** 0.6))


def raise_column(G, x, z, top, topb, rnd, sub=None, core=None, y0=0):
    """solid column from the seabed up to `top` (topb on top, then 3 of sub, then a rock core)"""
    if sub is None:
        sub = mc('sandstone') if base_id(topb) in (mc('sand'), mc('gravel')) else topb
    for y in range(y0, top + 1):
        if y == top:
            b = topb
        elif y >= top - 3:
            b = sub
        else:
            b = core or strata(x, y, z, 7, rnd, tidal=False)
        G.set(x, y, z, b)


STRATA = [mc('andesite'), 'reef_stone', mc('andesite'), mc('cobblestone'), 'reef_stone', mc('andesite'),
          mc('polished_andesite'), 'reef_stone']


def strata(x, y, z, seed, rnd, tidal=True, guano=0.0):
    """layered sea-cliff rock: coherent strata with a little speckle, a mossy tide band, and
    white guano toward the top of bird rocks"""
    if tidal and 19 <= y <= 23 and fbm(seed + 5, x + y * 3, z, 3) > -0.25:
        return mc('mossy_cobblestone') if rnd.random() < 0.6 else 'reef_stone'
    if guano and rnd.random() < guano:
        return mc('calcite')
    layer = (y + int(round(1.6 * fbm(seed, x, z, 5)))) // 3
    b = STRATA[layer % len(STRATA)]
    r = rnd.random()
    if r < 0.06:
        b = mc('cobblestone')
    elif r < 0.09 and y < 19:
        b = 'reef_stone_glow'
    return b


def edge_cap(G, x, z, h, slope=2.0):
    """keep island flanks inside the grid: heights fall to the seabed at the structure border"""
    sx, _, sz = G.size
    e = min(x, sx - 1 - x, z, sz - 1 - z)
    return min(h, SEABED + int(e * slope))


def seabed_top(rnd, x, z, seed):
    n = fbm(seed, x, z, 7)
    if n > 0.38:
        return mc('gravel')
    if n < -0.45:
        return mc('clay')
    return mc('sand') if rnd.random() > 0.04 else 'reef_stone'


def rock_mat(rnd, mossy=0.12, glow=0.0, calcite=0.1):
    r = rnd.random()
    if r < glow:
        return 'reef_stone_glow'
    if r < glow + mossy:
        return mc('mossy_cobblestone')
    if r < glow + mossy + calcite:
        return mc('calcite')
    return rnd.choice([mc('andesite'), mc('andesite'), 'reef_stone', 'reef_stone', mc('cobblestone')])


def island_terrain(G, rnd, cx, cz, rx, rz, seed, land=23, beach=0.12, apron=0.3, amp=0.22, rock=None,
                   inland=None, H=None):
    """a sea island rising from the seabed: underwater flank, sand beach at SURF, land at `land`.
    rock(x, z, t) may return an extra height for rocky knolls. inland(x, z, t, rnd) -> top block.
    Returns the heightmap dict (x, z) -> top y."""
    H = {} if H is None else H
    sx, _, sz = G.size
    for x in range(sx):
        for z in range(sz):
            t = blob_t(x, z, cx, cz, rx, rz, seed, amp)
            if t <= -apron:
                continue
            if t <= 0 and (x, z) in H and H[(x, z)] >= (apron_h(t, apron) or 0):
                continue
            if t <= 0:
                h = edge_cap(G, x, z, apron_h(t, apron))
                if h <= SEABED:
                    continue
                raise_column(G, x, z, h, seabed_top(rnd, x, z, seed), rnd)
            elif t < beach:
                h = SURF
                raise_column(G, x, z, h, mc('sand'), rnd)
            else:
                h = land
                extra = rock(x, z, t) if rock else 0
                if extra > 0:
                    h += extra
                    raise_column(G, x, z, h, rock_mat(rnd), rnd, sub=mc('andesite'))
                else:
                    raise_column(G, x, z, h, inland(x, z, t, rnd) if inland else mc('sand'), rnd)
            H[(x, z)] = h
    return H


def sandy_ground(seed):
    def f(x, z, t, rnd):
        n = fbm(seed, x, z, 6)
        if n > 0.42:
            return mc('gravel')
        if n < -0.5:
            return mc('mossy_cobblestone') if rnd.random() < 0.3 else mc('sand')
        return mc('sand') if rnd.random() > 0.05 else mc('smooth_sandstone')
    return f


def pave(G, x, z, y, b):
    """replace the top block of the ground (keeps the column solid)"""
    G.set(x, y, z, b)


def path_line(G, H, pts, rnd, width=1, mats=None):
    """a footpath along a polyline of (x, z) points, laid on the existing ground tops"""
    mats = mats or [mc('gravel'), mc('cobblestone'), mc('gravel'), mc('andesite')]
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        n = max(abs(bx - ax), abs(bz - az))
        for i in range(n + 1):
            x = round(ax + (bx - ax) * i / max(1, n))
            z = round(az + (bz - az) * i / max(1, n))
            for dx in range(-(width // 2), width - width // 2):
                for dz in range(-(width // 2), width - width // 2):
                    p = (x + dx, z + dz)
                    if p in H and H[p] >= SURF and G.get(p[0], H[p], p[1]) in (mc('sand'), mc('gravel'),
                                                                             mc('smooth_sandstone'),
                                                                             mc('mossy_cobblestone')):
                        G.set(p[0], H[p], p[1], rnd.choice(mats))


# ===================================================================== BUILDINGS
def slab_for(mat):
    """ridge cap for a stair material (a full block where no matching slab exists)"""
    return {'oak': slab('oak'), 'spruce': slab('spruce'), 'dark_oak': mc('dark_oak_planks'),
            'stone_brick': slab('stone_brick'), 'mossy_stone_brick': mc('mossy_stone_bricks'),
            'prismarine_bricks': slab('prismarine_brick'), 'dark_prismarine': mc('dark_prismarine'),
            'sandstone': mc('cut_sandstone')}[mat]


FULL_OF = {'oak': mc('oak_planks'), 'spruce': mc('spruce_planks'), 'dark_oak': mc('dark_oak_planks'),
           'stone_brick': mc('stone_bricks'), 'mossy_stone_brick': mc('mossy_stone_bricks'),
           'prismarine_bricks': mc('prismarine_bricks'), 'dark_prismarine': mc('dark_prismarine'),
           'sandstone': mc('sandstone')}
ROOFS = ['dark_oak', 'spruce', 'oak', 'prismarine_bricks', 'dark_prismarine', 'stone_brick', 'sandstone']


def gable_roof(fr, w, d, yt, mat, ridge='u', gable=None, over=1):
    """gable roof over the local box u 0..w-1, v 0..d-1 with its eaves at height yt.
    ridge='u': the ridge runs along u (slopes face front/back); 'v': along v (gables front/back).
    Fills the attic with air and the gable triangles with `gable`. Returns the ridge height."""
    span, length = (d, w) if ridge == 'u' else (w, d)
    up, down = ('f', 'b') if ridge == 'u' else ('r', 'l')

    def S(k, y, s, b):
        if ridge == 'u':
            fr.set(k, y, s, b)
        else:
            fr.set(s, y, k, b)
    i = 0
    while True:
        a, b = -over + i, span - 1 + over - i
        y = yt + i
        for k in range(-over, length + over):
            if a == b:
                S(k, y, a, slab_for(mat))
            else:
                S(k, y, a, fr.stair(mat, up))
                S(k, y, b, fr.stair(mat, down))
            if i >= 1 and 0 <= k <= length - 1:
                for s in range(max(a + 1, 0), min(b - 1, span - 1) + 1):
                    S(k, y, s, gable if k in (0, length - 1) else AIR)
        if b - a <= 1:
            return y
        i += 1


ROLE_ITEMS = {
    'home': ['bed', 'bed', 'table', 'crafting_table', 'barrel'],
    'fisher': ['bed', 'table', 'barrel', 'barrel', 'chest'],
    'cartographer': ['cartography_table', 'table', 'shelf', 'shelf', 'chest', 'shelf'],
    'smith': ['bed', 'smithing_table', 'barrel', 'crafting_table'],
    'fletcher': ['bed', 'fletching_table', 'table', 'barrel'],
    'librarian': ['bed', 'shelf', 'shelf', 'table', 'shelf', 'crafting_table'],
}


def house(G, M, x0, z0, y0, w, d, facing, rnd, wood='spruce', roof='dark_oak', ridge='u', h=4, role='home',
          found=None, plinth=True, chimney=False, loot=None, villager=None, gable=None, stilts=False,
          trim=None):
    """A cosy cottage. Local box: w along the front wall, d deep; the world box has min corner
    (x0, z0) and is w x d (facing N/S) or d x w (facing E/W). Floor block at y0, door in the middle
    of the front wall, rooms are explicit air. Returns dict(door=(x, y0, z) just outside the door)."""
    fr = Frame.box(G, x0, z0, w, d, facing)
    Wd = WOODS[wood]
    fr.wood = Wd
    found = found or mc('cobblestone')
    du = w // 2
    yt = y0 + h                               # eaves + ceiling
    # floor + foundation / stilts
    for u in range(w):
        for v in range(d):
            edge = u in (0, w - 1) or v in (0, d - 1)
            x, z = fr.xz(u, v)
            G.set(x, y0, z, found if edge else Wd['planks'])
            if stilts:
                if u in (0, w - 1, du) and v in (0, d - 1, d // 2) and edge:
                    for y in range(0, y0):
                        G.set(x, y, z, log(Wd['strip']))
            else:
                foundation(G, x, z, y0 - 1, found if edge else mc('cobblestone'))
    # walls, ceiling, room air
    for u in range(w):
        for v in range(d):
            corner = u in (0, w - 1) and v in (0, d - 1)
            edge = u in (0, w - 1) or v in (0, d - 1)
            for y in range(y0 + 1, yt + 1):
                if corner:
                    b = Wd['log']
                elif edge:
                    if y == y0 + 1 and plinth:
                        b = found
                    elif y == yt:
                        b = log(trim or Wd['strip'], fr.axis('r') if v in (0, d - 1) else fr.axis('f'))
                    else:
                        b = Wd['planks']
                else:
                    b = Wd['planks'] if y == yt else AIR
                fr.set(u, y, v, b)
    # windows
    wins = [y0 + 2] + ([y0 + 3] if h >= 5 else [])
    walls = [('b', [(u, 0) for u in range(w)]), ('f', [(u, d - 1) for u in range(w)]),
             ('l', [(0, v) for v in range(d)]), ('r', [(w - 1, v) for v in range(d)])]
    for side, cells in walls:
        L = len(cells)
        if L <= 5:
            pos = [L // 2]
        elif L % 2:
            pos = list(range(2, L - 2, 2))
        else:
            pos = [2, L - 3]
        for p in pos:
            u, v = cells[p]
            if side == 'f' and abs(u - du) <= 1:
                continue
            for y in wins:
                fr.set(u, y, v, mc('glass_pane'))
    # doorway
    fr.set(du, y0 + 1, d - 1, AIR)
    fr.set(du, y0 + 2, d - 1, AIR)
    ridge_y = gable_roof(fr, w, d, yt, roof, ridge, gable or Wd['planks'])
    if ridge == 'v' and w >= 5:
        fr.set(du, yt + 1, d - 1, mc('glass_pane'))          # attic window in the front gable
    # porch light
    lu = du + 1 if du + 1 < w - 1 else du - 1
    if ridge == 'u':
        fr.set(lu, yt - 1, d, lantern(True))
    else:
        fr.set(lu, y0 + 1, d, Wd['fence'])
        fr.set(lu, y0 + 2, d, lantern(False))
    if chimney:
        if ridge == 'u':
            cu, cv = (-1 if rnd.random() < 0.5 else w), d // 2
        else:
            cu, cv = (1 if rnd.random() < 0.5 else w - 2), -1
        for y in range(y0 - (0 if stilts else 0), ridge_y + 2):
            fr.set(cu, y, cv, mc('cobblestone') if rnd.random() < 0.8 else mc('mossy_cobblestone'))
        x, z = fr.xz(cu, cv)
        if stilts:
            for y in range(0, y0):
                G.set(x, y, z, mc('cobblestone'))
        else:
            foundation(G, x, z, y0 - 1, mc('cobblestone'))
        fr.set(cu, ridge_y + 2, cv, CAMPFIRE)
    free = furnish(G, M, fr, w, d, y0, h, du, role, rnd, loot)
    if villager and free:
        free.sort(key=lambda c: abs(c[0] - du) + abs(c[1] - (d - 1) / 2))
        u, v = free[0]
        x, z = fr.xz(u, v)
        stand(G, M, x, y0 + 1, z, 'villagers', villager)
    dx, dz = fr.xz(du, d)
    return dict(door=(dx, y0, dz), frame=fr, free=free, ridge=ridge_y)


def furnish(G, M, fr, w, d, y0, h, du, role, rnd, loot):
    """wool mattresses, a slab table with stair chairs, job-site blocks, shelves, barrels, a chest,
    a wool rug set into the floor and a hanging lantern. Returns the free floor cells."""
    Wd = fr.wood
    y = y0 + 1
    U0, U1, V0, V1 = 1, w - 2, 1, d - 2
    used = {(du, V1)}
    if V1 - 1 >= V0:
        used.add((du, V1 - 1))
    lane = set(used)

    def ok(u, v):
        return U0 <= u <= U1 and V0 <= v <= V1 and (u, v) not in used

    def put(u, v, b):
        fr.set(u, y, v, b)
        used.add((u, v))

    colour = rnd.choice(['red_wool', 'blue_wool', 'light_blue_wool', 'cyan_wool', 'yellow_wool'])
    rug = rnd.choice(['red_wool', 'blue_wool', 'cyan_wool', 'yellow_wool', 'light_blue_wool'])
    for u in range(max(U0, du - 1), min(U1, du + 1) + 1):
        for v in range(V0 + 1, V1):
            fr.set(u, y0, v, mc(rug if (u + v) % 2 else 'white_wool'))
    items = list(ROLE_ITEMS[role])
    bed_cols = [U0, U1] if U1 > U0 + 1 else [U0]
    table = None
    for it in items:
        if it == 'bed':
            for u in bed_cols:
                if ok(u, V0) and ok(u, V0 + 1) and V0 + 1 <= V1:
                    put(u, V0, mc('white_wool'))
                    put(u, V0 + 1, mc(colour))
                    bed_cols.remove(u)
                    colour = rnd.choice(['red_wool', 'blue_wool', 'yellow_wool', 'cyan_wool'])
                    break
            continue
        if it == 'table':
            cands = [(u, v) for v in range(V0, V1 + 1) for u in range(U0, U1 + 1) if ok(u, v)]
            cands.sort(key=lambda c: (abs(c[0] - du) + abs(c[1] - (V0 + V1) / 2), c[1]))
            for (u, v) in cands:
                put(u, v, slab(Wd['slab'], top=True))
                table = (u, v)
                for su, sd in ((u - 1, 'l'), (u + 1, 'r')):
                    if ok(su, v):
                        put(su, v, fr.stair(Wd['stairs'], sd))     # backrest away from the table
                break
            continue
        # wall items: back wall first (middle out), then the side walls back to front
        slots = sorted([(u, V0) for u in range(U0, U1 + 1)], key=lambda c: abs(c[0] - du)) + \
            [(c, v) for v in range(V0, V1 + 1) for c in (U0, U1)]
        for (u, v) in slots:
            if not ok(u, v):
                continue
            if it == 'barrel':
                put(u, v, BARREL)
            elif it == 'chest':
                face = fr.card('f') if v == V0 and U0 < u < U1 else (fr.card('r') if u == U0 else fr.card('l'))
                put(u, v, chest(face))
                if loot:
                    x, z = fr.xz(u, v)
                    M['chests'].append((x, y, z, loot))
            elif it == 'shelf':
                put(u, v, mc('bookshelf'))
                if h >= 4:
                    fr.set(u, y + 1, v, mc('bookshelf'))
            else:
                put(u, v, mc(it))
            break
    lu, lv = table or (du, (V0 + V1) // 2)
    fr.set(lu, y0 + h - 1, lv, lantern(True))
    free = [(u, v) for u in range(U0, U1 + 1) for v in range(V0, V1 + 1) if (u, v) not in used]
    if not free:
        free = sorted(lane)
    return free


RING = [(-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0)]
EDGE_IDX = {(0, -1): 1, (1, 0): 3, (0, 1): 5, (-1, 0): 7}


def spiral(G, cx, cz, y_floor, L, door_vec, mat, under=None):
    """spiral stair round a central pillar at (cx, cz). The player enters from the door side onto the
    ring cell next to the door (floor block y_floor) and climbs to a landing floor at height L; the
    last step sits in the landing floor layer. Call after the landing floor is placed: the headroom
    clearing opens the stairwell. Returns the landing ring offset."""
    start = (EDGE_IDX[door_vec] + 1) % 8
    n = L - y_floor
    for k in range(n):
        i = (start + k) % 8
        (px, pz), (qx, qz) = RING[i], RING[i - 1]
        d = VEC2CODE[(px - qx, pz - qz)]
        y = y_floor + 1 + k
        G.set(cx + px, y, cz + pz, stair(mat, d))
        if under and k > 0:
            G.set(cx + px, y - 1, cz + pz, stair(under, d ^ 1, True))
        for hy in (1, 2):
            G.set(cx + px, y + hy, cz + pz, AIR)
    return RING[(start + n) % 8]


def _in(dx, dz, r, c):
    return max(abs(dx), abs(dz)) <= r and abs(dx) + abs(dz) <= c


def _inward(dx, dz):
    """stair code whose high side points back toward the centre"""
    if abs(dx) >= abs(dz):
        return VEC2CODE[(-sgn(dx), 0)]
    return VEC2CODE[(0, -sgn(dz))]


def lighthouse(G, M, cx, cz, base, L, rnd, door='S', loot=None, bands=None, stair_mat='spruce'):
    """chamfered round tower (radius 3) on a stone plinth, banded white/red, with a spiral stair,
    a railed gallery and a glazed lamp room around a sea-lantern lamp, under a prismarine cap.
    base: ground floor block level. L: lamp-room floor level. Returns (beacon, chest position)."""
    bands = bands or (mc('white_concrete'), mc('red_wool'))
    fv = Frame.FWD[door]
    for dx in range(-4, 5):
        for dz in range(-4, 5):
            if _in(dx, dz, 4, 6):
                foundation(G, cx + dx, cz + dz, base - 1, mc('stone_bricks'))
                G.set(cx + dx, base, cz + dz, mc('stone_bricks') if _in(dx, dz, 3, 5) else
                      stair('stone_brick', _inward(dx, dz)))
    for y in range(base + 1, L):
        k = y - base - 1
        band = mc('stone_bricks') if k < 2 else (bands[1] if (k // 3) % 2 else bands[0])
        for dx in range(-3, 4):
            for dz in range(-3, 4):
                if _in(dx, dz, 3, 5):
                    G.set(cx + dx, y, cz + dz, AIR if _in(dx, dz, 1, 2) else band)
        G.set(cx, y, cz, mc('stone_bricks'))
    for dx in range(-1, 2):
        for dz in range(-1, 2):
            G.set(cx + dx, base, cz + dz, mc('spruce_planks'))
    G.set(cx, base, cz, mc('stone_bricks'))
    faces = [(0, -1), (1, 0), (0, 1), (-1, 0)]
    for j, y in enumerate(range(base + 5, L - 2, 4)):
        fx, fz = faces[(j + 1) % 4]
        for r in (2, 3):
            G.set(cx + fx * r, y, cz + fz * r, mc('glass'))
    # gallery + lamp-room floor, corbels, railing
    for dx in range(-4, 5):
        for dz in range(-4, 5):
            if not _in(dx, dz, 4, 6):
                continue
            G.set(cx + dx, L, cz + dz, mc('polished_andesite') if _in(dx, dz, 3, 5) else mc('stone_bricks'))
            if not _in(dx, dz, 3, 5):
                G.set(cx + dx, L + 1, cz + dz, mc('spruce_fence'))
                G.set(cx + dx, L - 1, cz + dz, stair('stone_brick', _inward(dx, dz), True))
    # lamp room
    door_cell = (fv[0] * 3, fv[1] * 3)
    for y in range(L + 1, L + 4):
        for dx in range(-3, 4):
            for dz in range(-3, 4):
                if not _in(dx, dz, 3, 5):
                    continue
                if _in(dx, dz, 2, 3):
                    b = AIR
                elif y == L + 3:
                    b = mc('stone_bricks')
                elif (dx, dz) == door_cell:
                    b = AIR
                elif (abs(dx) == 3 and abs(dz) == 2) or (abs(dz) == 3 and abs(dx) == 2):
                    b = mc('white_concrete')
                else:
                    b = mc('glass_pane')
                G.set(cx + dx, y, cz + dz, b)
    G.set(cx, L, cz, mc('glowstone'))
    G.set(cx, L + 1, cz, SEA_LANTERN)
    G.set(cx, L + 2, cz, SEA_LANTERN)
    G.set(cx, L + 3, cz, mc('glowstone'))
    # cap
    for i, (r, c) in enumerate(((3, 5), (2, 3), (1, 1))):
        y = L + 4 + i
        for dx in range(-r, r + 1):
            for dz in range(-r, r + 1):
                if _in(dx, dz, r, c):
                    edge = not _in(dx, dz, r - 1, max(0, c - 2))
                    G.set(cx + dx, y, cz + dz, stair('dark_prismarine', _inward(dx, dz)) if edge
                          else mc('dark_prismarine'))
    G.set(cx, L + 6, cz, mc('dark_prismarine'))
    G.set(cx, L + 7, cz, mc('oxidized_cut_copper'))
    G.set(cx, L + 8, cz, lantern(False))
    # stair + door tunnel (after the floors so the headroom clearing opens the stairwell)
    spiral(G, cx, cz, base, L, fv, stair_mat, under=stair_mat)
    for r in (2, 3):
        G.set(cx + fv[0] * r, base, cz + fv[1] * r, mc('spruce_planks'))
        for y in (base + 1, base + 2):
            G.set(cx + fv[0] * r, y, cz + fv[1] * r, AIR)
    G.set(cx + fv[0] * 4, base, cz + fv[1] * 4, mc('stone_bricks'))
    side = (fv[1], -fv[0])
    lamp = None
    if loot:
        lx, lz = cx - fv[0] * 2 + side[0], cz - fv[1] * 2 + side[1]
        place_chest(G, M, lx, L + 1, lz, loot, CARD[fv])
        lamp = (lx, L + 1, lz)
    return (cx, L + 2, cz), lamp


def bell_tower(G, M, cx, cz, base, rnd, door='S', wall=None, roof='dark_prismarine', L=None):
    """5x5 stone tower with a spiral stair up to an open belfry; the bell stands on the central
    pillar so it can be rung from the belfry floor. Returns the bell position."""
    wall = wall or mc('stone_bricks')
    L = L or base + 8
    fv = Frame.FWD[door]
    for dx in range(-2, 3):
        for dz in range(-2, 3):
            foundation(G, cx + dx, cz + dz, base - 1, mc('cobblestone'))
            G.set(cx + dx, base, cz + dz, mc('stone_bricks') if max(abs(dx), abs(dz)) == 2 else mc('spruce_planks'))
            for y in range(base + 1, L):
                corner = abs(dx) == 2 and abs(dz) == 2
                if corner:
                    b = mc('chiseled_stone_bricks') if (y - base) % 4 == 0 else log('stripped_spruce_log')
                elif max(abs(dx), abs(dz)) == 2:
                    b = wall if rnd.random() > 0.15 else mc('mossy_stone_bricks')
                else:
                    b = AIR
                G.set(cx + dx, y, cz + dz, b)
    for y in range(base + 1, L + 1):
        G.set(cx, y, cz, mc('stone_bricks'))
    for (fx, fz) in ((0, -1), (1, 0), (0, 1), (-1, 0)):
        if (fx, fz) != fv:
            G.set(cx + fx * 2, base + 5, cz + fz * 2, mc('glass_pane'))
    # belfry floor, arches, roof
    for dx in range(-2, 3):
        for dz in range(-2, 3):
            G.set(cx + dx, L, cz + dz, mc('polished_andesite') if max(abs(dx), abs(dz)) < 2 else mc('stone_bricks'))
    for dx in range(-3, 4):
        for dz in range(-3, 4):
            if max(abs(dx), abs(dz)) == 3:
                G.set(cx + dx, L, cz + dz, stair('stone_brick', _inward(dx, dz) ^ 1, True))
    for y in range(L + 1, L + 5):
        for dx in range(-2, 3):
            for dz in range(-2, 3):
                if max(abs(dx), abs(dz)) < 2:
                    G.set(cx + dx, y, cz + dz, AIR)
                elif abs(dx) == 2 and abs(dz) == 2:
                    G.set(cx + dx, y, cz + dz, mc('stone_bricks') if y < L + 4 else mc('chiseled_stone_bricks'))
                elif y == L + 4:
                    G.set(cx + dx, y, cz + dz, wall)
                elif y == L + 3:
                    to_corner = (sgn(dx), 0) if abs(dz) == 2 else (0, sgn(dz))
                    G.set(cx + dx, y, cz + dz, stair('stone_brick', VEC2CODE[to_corner], True)
                          if abs(dx) + abs(dz) == 3 else AIR)
                elif y == L + 1:
                    G.set(cx + dx, y, cz + dz, mc('spruce_fence'))
                else:
                    G.set(cx + dx, y, cz + dz, AIR)
    G.set(cx, L + 1, cz, BELL)
    for (dx, dz) in ((1, 1), (-1, -1)):
        G.set(cx + dx, L + 4, cz + dz, mc('stone_bricks'))
        G.set(cx + dx, L + 3, cz + dz, lantern(True))
    for i, r in enumerate((3, 2, 1)):
        y = L + 5 + i
        for dx in range(-r, r + 1):
            for dz in range(-r, r + 1):
                edge = max(abs(dx), abs(dz)) == r
                G.set(cx + dx, y, cz + dz, stair(roof, _inward(dx, dz)) if edge else FULL_OF[roof])
    G.set(cx, L + 8, cz, FULL_OF[roof])
    G.set(cx, L + 9, cz, mc('oxidized_cut_copper'))
    G.set(cx, L + 10, cz, lantern(False))
    spiral(G, cx, cz, base, L, fv, 'spruce', under='spruce')
    G.set(cx, L + 1, cz, BELL)
    G.set(cx + fv[0] * 2, base + 1, cz + fv[1] * 2, AIR)
    G.set(cx + fv[0] * 2, base + 2, cz + fv[1] * 2, AIR)
    return (cx, L + 1, cz)


def dock(G, x0, z0, x1, z1, rnd, tip=None, y=SURF, wood='spruce', every=4, lamps=True, lattice=False):
    """plank deck at y on log piles driven into the seabed; fence bollards, lanterns at the tip.
    tip: 'N'/'S'/'E'/'W' = the seaward end"""
    Wd = WOODS[wood]
    xa, xb, za, zb = min(x0, x1), max(x0, x1), min(z0, z1), max(z0, z1)
    for x in range(xa, xb + 1):
        for z in range(za, zb + 1):
            G.set(x, y, z, Wd['planks'] if rnd.random() > 0.1 else mc('oak_planks'))
    along_x = (xb - xa) >= (zb - za)
    pts = set()
    if along_x:
        for x in list(range(xa, xb + 1, every)) + [xb]:
            pts |= {(x, za), (x, zb)}
    else:
        for z in list(range(za, zb + 1, every)) + [zb]:
            pts |= {(xa, z), (xb, z)}
    tipcells = set()
    if tip == 'S':
        tipcells = {(xa, zb), (xb, zb)}
    elif tip == 'N':
        tipcells = {(xa, za), (xb, za)}
    elif tip == 'E':
        tipcells = {(xb, za), (xb, zb)}
    elif tip == 'W':
        tipcells = {(xa, za), (xa, zb)}
    pts |= tipcells
    if lattice:
        pts = {(x, z) for x in list(range(xa, xb + 1, every)) + [xb] for z in list(range(za, zb + 1, every)) + [zb]}
    for (x, z) in sorted(pts):
        foundation(G, x, z, y - 1, log(Wd['strip']))
        if lattice and not (x in (xa, xb) or z in (za, zb)):
            continue
        if (x, z) in tipcells or rnd.random() < 0.35:
            G.set(x, y + 1, z, Wd['fence'])
            if lamps and ((x, z) in tipcells or rnd.random() < 0.3):
                G.set(x, y + 2, z, lantern(False))
    return pts


def rowboat(G, x, z, axis, rnd, wood='spruce', sail=False, y=WATER):
    """a moored boat: full-block hull in the water line, stair bow/stern and slab gunwales above"""
    Wd = WOODS[wood]
    L = 7 if sail else 5

    def P(i, j):
        return (x + i, z + j) if axis == 'x' else (x + j, z + i)
    fwd = (1, 0) if axis == 'x' else (0, 1)
    for i in range(L):
        for j in (-1, 0, 1):
            if i in (0, L - 1) and j != 0:
                continue
            px, pz = P(i, j)
            G.set(px, y, pz, Wd['planks'])
            if i == 0:
                G.set(px, y + 1, pz, stair(Wd['stairs'], VEC2CODE[(-fwd[0], -fwd[1])]))
            elif i == L - 1:
                G.set(px, y + 1, pz, stair(Wd['stairs'], VEC2CODE[fwd]))
            elif j != 0:
                G.set(px, y + 1, pz, slab(Wd['slab']))
            else:
                G.set(px, y + 1, pz, AIR)
    mx, mz = P(L // 2, 0)
    G.set(mx, y + 1, mz, slab(Wd['slab']))
    if sail:
        G.set(mx, y + 1, mz, Wd['fence'])
        for k in range(2, 7):
            G.set(mx, y + k, mz, Wd['fence'])
        col = rnd.choice(['red_wool', 'blue_wool', 'yellow_wool'])
        for k in range(3, 6):
            for s in (-2, -1, 1):
                if k == 5 and s == -2:
                    continue
                px, pz = P(L // 2 + s, 0)
                G.set(px, y + k, pz, mc(col if k == 4 else 'white_wool'))
        G.set(mx, y + 7, mz, mc(col))


def lamp_post(G, x, y, z, wood='spruce', h=2):
    """fence post with a lantern on top, standing on the block at y-1"""
    for k in range(h):
        G.set(x, y + k, z, WOODS[wood]['fence'])
    G.set(x, y + h, z, lantern(False))


def stall(G, M, x0, z0, y, facing, rnd, cloth=('red_wool', 'white_wool'), wood='spruce', goods=None,
          villager=None):
    """market stall (4 wide, 3 deep) on the ground block y: plank floor, counter at the front,
    goods at the back, striped wool awning on fence posts, a vendor spot behind the counter"""
    fr = Frame.box(G, x0, z0, 4, 3, facing)
    Wd = WOODS[wood]
    for u in range(4):
        for v in range(3):
            fr.set(u, y, v, Wd['planks'])
            for yy in range(y + 1, y + 4):
                fr.set(u, yy, v, AIR)
    for (u, v) in ((0, 0), (3, 0), (0, 2), (3, 2)):
        for yy in range(y + 1, y + 4):
            fr.set(u, yy, v, Wd['fence'])
    goods = goods or [BARREL, mc('crafting_table')]
    fr.set(1, y + 1, 2, slab(Wd['slab'], top=True))
    fr.set(2, y + 1, 2, goods[0])
    fr.set(1, y + 1, 0, goods[1])
    fr.set(2, y + 1, 0, BARREL)
    fr.set(2, y + 2, 0, BARREL)
    for u in range(4):
        for v in range(4):
            fr.set(u, y + 4 if v < 3 else y + 3, v, mc(cloth[u % 2]))
    fr.set(2, y + 3, 1, lantern(True))
    if villager:
        x, z = fr.xz(1, 1)
        stand(G, M, x, y + 1, z, 'villagers', villager)
    return fr


def well(G, cx, cz, y, rnd, wood='spruce'):
    """3x3 stone well over a shaft dug below the sea line (so it fills itself with sea water)"""
    for dx in range(-1, 2):
        for dz in range(-1, 2):
            if (dx, dz) == (0, 0):
                for yy in range(WATER - 2, y + 4):
                    unset(G, cx, yy, cz)
                continue
            for yy in range(WATER - 3, y + 1):
                G.set(cx + dx, yy, cz + dz, mc('cobblestone'))
            G.set(cx + dx, y + 1, cz + dz, mc('mossy_cobblestone') if rnd.random() < 0.3 else mc('stone_bricks'))
    for (dx, dz) in ((-1, -1), (1, 1)):
        G.set(cx + dx, y + 2, cz + dz, WOODS[wood]['fence'])
        G.set(cx + dx, y + 3, cz + dz, WOODS[wood]['fence'])
    for dx in range(-1, 2):
        for dz in range(-1, 2):
            G.set(cx + dx, y + 4, cz + dz, slab(WOODS[wood]['slab']))
    G.set(cx, y + 4, cz, WOODS[wood]['planks'])
    G.set(cx, y + 3, cz, lantern(True))


def fish_rack(G, x, z, y, axis, n, wood='spruce'):
    """drying rack: two posts, a fence rail and 'fish' (alternating hanging lanterns)"""
    F = WOODS[wood]['fence']
    for i in range(n):
        px, pz = (x + i, z) if axis == 'x' else (x, z + i)
        if i in (0, n - 1):
            G.set(px, y + 1, pz, F)
        G.set(px, y + 2, pz, F)


def barrels(G, pts, y, rnd):
    for (x, z) in pts:
        G.set(x, y, z, BARREL)
        if rnd.random() < 0.4:
            G.set(x, y + 1, z, BARREL)


def campfire_ring(G, cx, cz, y, wood='spruce'):
    """campfire with four log benches around it, on the ground block y"""
    G.set(cx, y + 1, cz, CAMPFIRE)
    for (dx, dz, ax) in ((2, 0, 'z'), (-2, 0, 'z'), (0, 2, 'x'), (0, -2, 'x')):
        G.set(cx + dx, y + 1, cz + dz, log(WOODS[wood]['strip'], ax))


# ===================================================================== VERIFY (whitelist + physics)
_PLAIN = set('''oak_planks spruce_planks dark_oak_planks birch_planks cobblestone mossy_cobblestone stone_bricks
mossy_stone_bricks cracked_stone_bricks chiseled_stone_bricks prismarine prismarine_bricks dark_prismarine sea_lantern
sand sandstone cut_sandstone smooth_sandstone gravel clay tube_coral_block brain_coral_block bubble_coral_block
fire_coral_block horn_coral_block dead_brain_coral_block dead_tube_coral_block white_wool blue_wool light_blue_wool
cyan_wool red_wool yellow_wool glass glass_pane bookshelf crafting_table cartography_table smithing_table
fletching_table oak_fence spruce_fence polished_andesite andesite calcite white_concrete light_blue_concrete
cyan_concrete copper_block oxidized_copper cut_copper oxidized_cut_copper iron_bars glowstone air
light_blue_stained_glass cyan_stained_glass pink_concrete magenta_concrete purple_concrete light_gray_concrete
moss_block gold_block polished_blackstone light_gray_wool dark_oak_fence'''.split())
_LOGS = {'oak_log', 'spruce_log', 'dark_oak_log', 'stripped_spruce_log', 'stripped_oak_log', 'jungle_log',
         'bone_block', 'hay_block'}
_STAIRS = {'oak', 'spruce', 'dark_oak', 'stone_brick', 'mossy_stone_brick', 'prismarine_bricks', 'dark_prismarine',
           'sandstone'}
_SLABS = {'oak', 'spruce', 'stone_brick', 'prismarine_brick'}
CUSTOM = {'tide_portal', 'reef_stone', 'reef_bricks', 'reef_stone_glow'}
_STATEFUL = [
    (re.compile(r'(%s)\[pillar_axis=[xyz]\]' % '|'.join(_LOGS))),
    (re.compile(r'(%s)_stairs\[weirdo_direction=[0-3],upside_down_bit=(true|false)\]' % '|'.join(_STAIRS))),
    (re.compile(r'(%s)_slab\[minecraft:vertical_half=(top|bottom)\]' % '|'.join(_SLABS))),
    re.compile(r'lantern\[hanging=(true|false)\]'),
    re.compile(r'torch\[torch_facing_direction=top\]'),
    re.compile(r'chest\[minecraft:cardinal_direction=(north|south|east|west)\]'),
    re.compile(r'barrel\[facing_direction=1,open_bit=false\]'),
    re.compile(r'bell\[attachment=standing,direction=0,toggle_bit=false\]'),
    re.compile(r'campfire\[minecraft:cardinal_direction=north,extinguished=false\]'),
    re.compile(r'jungle_leaves\[persistent_bit=true,update_bit=false\]'),
]
LIVING_CORAL = {'tube_coral_block', 'brain_coral_block', 'bubble_coral_block', 'fire_coral_block', 'horn_coral_block'}
NON_FULL = {'glass_pane', 'oak_fence', 'spruce_fence', 'dark_oak_fence', 'iron_bars', 'air', 'lantern', 'torch', 'chest', 'bell',
            'campfire', 'tide_portal'}


def allowed(name):
    if ':' not in name:
        return name in CUSTOM
    if not name.startswith('minecraft:'):
        return False
    rest = name[len('minecraft:'):]
    if '[' not in rest:
        return rest in _PLAIN
    return any(p.fullmatch(rest) for p in _STATEFUL)


def short(b):
    return base_id(b).split(':')[-1]


def is_full(b):
    """a full opaque-ish cube (solid to stand on, seals water)"""
    if b is None or b == AIR:
        return False
    s = short(b)
    return not (s in NON_FULL or s.endswith('_stairs') or s.endswith('_slab'))


def solid_top(b):
    if is_full(b):
        return True
    if b is None:
        return False
    s = short(b)
    if s.endswith('_slab'):
        return 'vertical_half=top' in b
    if s.endswith('_stairs'):
        return 'upside_down_bit=true' in b
    return False


def _cell(G, x, y, z):
    """what the world holds there after placement: a block name, 'water', 'seabed' or 'open'"""
    sx, sy, sz = G.size
    if 0 <= x < sx and 0 <= y < sy and 0 <= z < sz:
        b = G.get(x, y, z)
        if b is not None:
            return b
    if y <= SEABED:
        return 'seabed'
    return 'water' if y <= WATER else 'open'


def verify(S, META, SCATTER):
    import sea4
    errs, notes = [], []
    LOOTS = {'sea_common', 'sea_rare', 'sea_vault', 'sea_spire', 'sea_galleon'}
    PROF = set('farmer fisherman shepherd fletcher librarian cartographer cleric armorer weaponsmith toolsmith butcher '
               'leatherworker mason'.split())
    for name, G in S.items():
        sx, sy, sz = G.size
        if sx > 64 or sz > 64 or sy > (128 if name in sea4.TALL else 80):
            errs.append(f'{name}: size {G.size}')
        bad = sorted({b for b in G.b.values() if not allowed(b)})
        if bad:
            errs.append(f'{name}: blocks not allowed {bad[:6]}')
        m = META.get(name, {})

        def inside(x, y, z):
            return 0 <= x < sx and 0 <= y < sy and 0 <= z < sz

        def airy(x, y, z):
            c = _cell(G, x, y, z)
            return c in (AIR, 'open')
        for (x, y, z, loot) in m.get('chests', []):
            if not inside(x, y, z) or short(G.get(x, y, z) or '') != 'chest' or loot not in LOOTS:
                errs.append(f'{name}: chest {(x, y, z, loot)} -> {G.get(x, y, z)}')
        for key in ('villagers', 'npcs'):
            for (x, y, z, what) in m.get(key, []):
                if not inside(x, y, z) or not airy(x, y, z) or not airy(x, y + 1, z) or not \
                        solid_top(G.get(x, y - 1, z)):
                    errs.append(f'{name}: {key} spot {(x, y, z)} feet={G.get(x, y, z)} head={G.get(x, y + 1, z)} '
                                f'below={G.get(x, y - 1, z)}')
                if key == 'villagers' and what not in PROF:
                    errs.append(f'{name}: profession {what}')
        if 'spot' in m:
            x, y, z = m['spot']
            if not (inside(x, y, z) and airy(x, y, z) and airy(x, y + 1, z) and solid_top(G.get(x, y - 1, z))):
                errs.append(f'{name}: spot {m["spot"]}')
        if 'altar' in m:
            x, y, z = m['altar']
            if short(G.get(x, y, z) or '') != 'bell':
                errs.append(f'{name}: altar {m["altar"]} holds {G.get(x, y, z)}')
        for (x, y, z, what) in m.get('guards', []):
            c, h = _cell(G, x, y, z), _cell(G, x, y + 1, z)
            if not inside(x, y, z) or is_full(c if c not in ('water', 'open', 'seabed') else None) or c == 'seabed':
                errs.append(f'{name}: guard {(x, y, z, what)} in {c}')
            if what == 'guardian' and c != 'water':
                errs.append(f'{name}: guardian spot not in water {(x, y, z)} {c}')
        for k in ('beacon',):
            if k in m and not inside(*m[k]):
                errs.append(f'{name}: {k} outside')
        # physics: dry pockets sealed, no falling sand, no unwaterlogged non-full blocks in the sea
        for (x, y, z), b in G.b.items():
            if b == AIR and SEABED < y <= WATER:
                for (dx, dy, dz) in ((1, 0, 0), (-1, 0, 0), (0, 0, 1), (0, 0, -1), (0, 1, 0)):
                    c = _cell(G, x + dx, y + dy, z + dz)
                    if c == 'water':
                        errs.append(f'{name}: dry pocket at {(x, y, z)} leaks to water at {(x + dx, y + dy, z + dz)}')
                        break
            s = short(b)
            if s in LIVING_CORAL and not any(_cell(G, x + dx, y + dy, z + dz) == 'water' for (dx, dy, dz) in
                                             ((1, 0, 0), (-1, 0, 0), (0, 0, 1), (0, 0, -1), (0, 1, 0), (0, -1, 0))):
                errs.append(f'{name}: living coral without water would die at {(x, y, z)}')
            if s in ('sand', 'gravel') and y > 0:
                c = _cell(G, x, y - 1, z)
                if c in ('water', 'open', AIR) or (c not in ('seabed',) and not is_full(c)):
                    errs.append(f'{name}: unsupported {s} at {(x, y, z)} over {c}')
            if y <= WATER and not is_full(b) and b != AIR and s != 'chest':
                for (dx, dy, dz) in ((1, 0, 0), (-1, 0, 0), (0, 0, 1), (0, 0, -1), (0, 1, 0), (0, -1, 0)):
                    if _cell(G, x + dx, y + dy, z + dz) == 'water':
                        errs.append(f'{name}: non-full {s} touches sea water at {(x, y, z)}')
                        break
        if not name.startswith(('reef_arena',) + sea4.TILED):
            walls = 0
            for x in range(sx):
                for z in range(sz):
                    if x in (0, sx - 1) or z in (0, sz - 1):
                        hh = SEABED
                        while is_full(G.get(x, hh + 1, z)) and hh < WATER:
                            hh += 1
                        if hh > SEABED + 4:
                            walls += 1
            if walls > 6:
                errs.append(f'{name}: {walls} border columns stand > 4 above the seabed (cut-off flank)')
        data = G.bytes(void=True)
        root = nbt.loads(data)
        if list(root['size']) != list(G.size):
            errs.append(f'{name}: serialised size mismatch')
    for (n, wgt, kind) in SCATTER:
        if n not in S or kind not in ('surface', 'seabed') or wgt <= 0:
            errs.append(f'scatter entry {(n, wgt, kind)}')
        else:
            sx, _, sz = S[n].size
            if sx > 64 or sz > 64:
                errs.append(f'scatter piece {n} footprint {sx}x{sz} > 64')
    return errs, notes


# ===================================================================== PREVIEWS (flat-colour isometric)
_RGB = {
    'oak_planks': (168, 135, 82), 'spruce_planks': (118, 86, 50), 'dark_oak_planks': (70, 46, 22),
    'birch_planks': (200, 183, 126), 'cobblestone': (118, 118, 118), 'mossy_cobblestone': (98, 118, 86),
    'stone_bricks': (126, 125, 126), 'mossy_stone_bricks': (106, 122, 96), 'cracked_stone_bricks': (112, 111, 111),
    'chiseled_stone_bricks': (138, 137, 138), 'prismarine': (99, 163, 153), 'prismarine_bricks': (104, 176, 160),
    'dark_prismarine': (52, 94, 78), 'sea_lantern': (222, 240, 234), 'sand': (222, 210, 166),
    'sandstone': (214, 200, 152), 'cut_sandstone': (218, 206, 160), 'smooth_sandstone': (226, 216, 170),
    'gravel': (136, 130, 128), 'clay': (160, 166, 180), 'tube_coral_block': (50, 90, 212),
    'brain_coral_block': (214, 92, 162), 'bubble_coral_block': (168, 28, 166), 'fire_coral_block': (178, 36, 48),
    'horn_coral_block': (222, 204, 66), 'dead_brain_coral_block': (124, 117, 114),
    'dead_tube_coral_block': (130, 124, 119), 'white_wool': (236, 238, 238), 'blue_wool': (54, 60, 160),
    'light_blue_wool': (64, 178, 220), 'cyan_wool': (22, 140, 148), 'red_wool': (168, 40, 36),
    'yellow_wool': (248, 198, 40), 'glass': (196, 232, 244), 'glass_pane': (180, 222, 236),
    'bookshelf': (120, 92, 56), 'crafting_table': (140, 104, 62), 'cartography_table': (108, 88, 72),
    'smithing_table': (60, 62, 76), 'fletching_table': (200, 182, 126), 'oak_fence': (168, 135, 82),
    'spruce_fence': (118, 86, 50), 'polished_andesite': (134, 137, 136), 'andesite': (140, 140, 140),
    'calcite': (226, 227, 223), 'white_concrete': (212, 218, 219), 'light_blue_concrete': (36, 140, 200),
    'cyan_concrete': (22, 122, 140), 'copper_block': (194, 108, 80), 'oxidized_copper': (84, 164, 134),
    'cut_copper': (192, 108, 82), 'oxidized_cut_copper': (80, 156, 128), 'iron_bars': (150, 152, 150),
    'glowstone': (252, 220, 120), 'oak_log': (104, 82, 48), 'spruce_log': (60, 40, 18), 'dark_oak_log': (62, 48, 28),
    'stripped_spruce_log': (122, 94, 56), 'stripped_oak_log': (180, 146, 88), 'lantern': (240, 176, 80),
    'torch': (255, 214, 96), 'chest': (170, 124, 48), 'barrel': (138, 100, 58), 'bell': (246, 206, 60),
    'campfire': (236, 110, 30), 'tide_portal': (50, 222, 206), 'reef_stone': (96, 126, 124),
    'reef_bricks': (84, 118, 116), 'reef_stone_glow': (84, 170, 222),
    'light_blue_stained_glass': (120, 186, 230), 'cyan_stained_glass': (60, 150, 170), 'pink_concrete': (214, 101, 143),
    'magenta_concrete': (169, 48, 159), 'purple_concrete': (100, 32, 156), 'light_gray_concrete': (125, 125, 115),
    'moss_block': (89, 110, 45), 'gold_block': (246, 208, 62), 'polished_blackstone': (53, 49, 57),
    'light_gray_wool': (142, 142, 135), 'dark_oak_fence': (70, 46, 22), 'jungle_log': (85, 68, 25),
    'jungle_leaves': (48, 140, 32), 'bone_block': (229, 225, 207), 'hay_block': (166, 136, 38),
}
_STAIR_RGB = {'oak': 'oak_planks', 'spruce': 'spruce_planks', 'dark_oak': 'dark_oak_planks',
              'stone_brick': 'stone_bricks', 'mossy_stone_brick': 'mossy_stone_bricks',
              'prismarine_bricks': 'prismarine_bricks', 'dark_prismarine': 'dark_prismarine', 'sandstone': 'sandstone'}
_SLAB_RGB = {'oak': 'oak_planks', 'spruce': 'spruce_planks', 'stone_brick': 'stone_bricks',
             'prismarine_brick': 'prismarine_bricks'}
_GLOW = {'sea_lantern', 'glowstone', 'lantern', 'torch', 'campfire', 'tide_portal', 'reef_stone_glow',
         'gold_block'}


def _rgb(s):
    if s.endswith('_stairs'):
        s = _STAIR_RGB[s[:-7]]
    elif s.endswith('_slab'):
        s = _SLAB_RGB[s[:-5]]
    return _RGB.get(s, (255, 0, 255))


def _boxes(b, s, st, nb):
    """sub-boxes (x0, y0, z0, x1, y1, z1) in voxel units for a block's rough shape"""
    if s.endswith('_stairs'):
        d, up = st['weirdo_direction'], st['upside_down_bit']
        lo = (0, .5, 0, 1, 1, 1) if up else (0, 0, 0, 1, .5, 1)
        y0, y1 = (0, .5) if up else (.5, 1)
        hx = {0: (.5, 0, 1, 1), 1: (0, 0, .5, 1), 2: (0, .5, 1, 1), 3: (0, 0, 1, .5)}[d]
        return [lo, (hx[0], y0, hx[1], hx[2], y1, hx[3])]
    if s.endswith('_slab'):
        return [(0, .5, 0, 1, 1, 1)] if st.get('minecraft:vertical_half') == 'top' else [(0, 0, 0, 1, .5, 1)]
    if s.endswith('_fence'):
        out = [(.375, 0, .375, .625, 1, .625)]
        for (dx, dz) in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = nb(dx, 0, dz)
            if n and (n.endswith('_fence') or (is_full(n) and n != AIR)):
                x0, x1 = (.5, 1) if dx > 0 else ((0, .5) if dx < 0 else (.44, .56))
                z0, z1 = (.5, 1) if dz > 0 else ((0, .5) if dz < 0 else (.44, .56))
                out.append((x0, .45, z0, x1, .9, z1))
        return out
    if s in ('glass_pane', 'iron_bars', 'tide_portal'):
        cx = any(nb(dx, 0, 0) for dx in (1, -1))
        cz = any(nb(0, 0, dz) for dz in (1, -1))
        out = []
        if cx or not cz:
            out.append((0, 0, .44, 1, 1, .56))
        if cz:
            out.append((.44, 0, 0, .56, 1, 1))
        return out
    if s == 'lantern':
        return [(.31, .06, .31, .69, .56, .69)] if st.get('hanging') else [(.31, 0, .31, .69, .5, .69)]
    if s == 'torch':
        return [(.44, 0, .44, .56, .62, .56)]
    if s == 'chest':
        return [(.06, 0, .06, .94, .88, .94)]
    if s == 'bell':
        return [(.25, .15, .25, .75, .85, .75)]
    if s == 'campfire':
        return [(0, 0, 0, 1, .44, 1)]
    return [(0, 0, 0, 1, 1, 1)]


def render_iso(blocks, size, s=6, water=True, flip=False, cut=None, seabed=True, bg=(22, 26, 36)):
    """isometric view from the south-east (flip=True: from the north-west) with flat per-block colours,
    face shading, an optional pale water band (local y 4..21) and an optional horizontal cut."""
    from PIL import Image, ImageDraw
    sx, sy, sz = size
    B = {}
    for (x, y, z), b in blocks.items():
        if b == AIR or (seabed and y <= SEABED) or (cut is not None and y > cut):
            continue
        if flip:
            name, st = nbt.parse_block(b if ':' in b else 'x:' + b)
            if 'weirdo_direction' in st:
                b = b.replace(f'weirdo_direction={st["weirdo_direction"]}', f'weirdo_direction={st["weirdo_direction"] ^ 1}')
            x, z = sx - 1 - x, sz - 1 - z
        B[(x, y, z)] = b
    W = (sx + sz) * s + 2 * s
    Hh = int((sx + sz) * s / 2 + sy * s) + 4 * s
    ox, oy = sz * s + s, sy * s + 2 * s

    def P(x, y, z):
        return (ox + (x - z) * s, oy + (x + z) * s * 0.5 - y * s)
    img = Image.new('RGB', (W, Hh), bg)
    dr = ImageDraw.Draw(img)

    def face_polys(x, y, z, bx):
        x0, y0, z0, x1, y1, z1 = bx
        X0, X1, Y0, Y1, Z0, Z1 = x + x0, x + x1, y + y0, y + y1, z + z0, z + z1
        top = [P(X0, Y1, Z0), P(X1, Y1, Z0), P(X1, Y1, Z1), P(X0, Y1, Z1)]
        east = [P(X1, Y0, Z0), P(X1, Y1, Z0), P(X1, Y1, Z1), P(X1, Y0, Z1)]
        south = [P(X0, Y0, Z1), P(X1, Y0, Z1), P(X1, Y1, Z1), P(X0, Y1, Z1)]
        return top, east, south
    if seabed:
        for poly, sh in zip(face_polys(0, 0, 0, (0, 0, 0, sx, SEABED + 1, sz)), (1.0, 0.8, 0.64)):
            dr.polygon(poly, fill=tuple(int(c * sh) for c in (176, 166, 128)))
    items = []
    for (x, y, z), b in B.items():
        sname = short(b)
        _, st = nbt.parse_block(b if ':' in b else 'x:' + b)

        def nb(dx, dy, dz, x=x, y=y, z=z):
            n = B.get((x + dx, y + dy, z + dz))
            return short(n) if n else None
        full = is_full(b) and sname not in ('glass',)
        for bx in _boxes(b, sname, st, nb):
            c = (x + (bx[0] + bx[3]) / 2) + (y + (bx[1] + bx[4]) / 2) + (z + (bx[2] + bx[5]) / 2)
            items.append((c, x, y, z, bx, sname, full))
    items.sort(key=lambda t: t[0])

    def opaque(p):
        n = B.get(p)
        return n is not None and is_full(n) and short(n) != 'glass'

    def draw(sel):
        for (c, x, y, z, bx, sname, full) in items:
            if not sel(y):
                continue
            base = _rgb(sname)
            h = ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & 255
            j = 0.94 + 0.12 * h / 255
            glow = sname in _GLOW
            shades = (1.0, 0.95, 0.88) if glow else (1.0, 0.80, 0.64)
            polys = face_polys(x, y, z, bx)
            nbrs = ((x, y + 1, z), (x + 1, y, z), (x, y, z + 1))
            for poly, sh, n in zip(polys, shades, nbrs):
                if full and opaque(n):
                    continue
                col = tuple(max(0, min(255, int(ch * sh * j))) for ch in base)
                dr.polygon(poly, fill=col)
                if s >= 5 and full:
                    dr.line(poly + [poly[0]], fill=tuple(int(ch * 0.82) for ch in col), width=1)
    if water:
        draw(lambda y: y <= WATER)
        ov = Image.new('RGBA', img.size, (0, 0, 0, 0))
        od = ImageDraw.Draw(ov)
        for poly, a in zip(face_polys(0, 0, 0, (0, SEABED + 1, 0, sx, WATER + 1, sz)), (70, 95, 110)):
            od.polygon(poly, fill=(70, 160, 230, a))
        img = Image.alpha_composite(img.convert('RGBA'), ov).convert('RGB')
        dr = ImageDraw.Draw(img)
        draw(lambda y: y > WATER)
    else:
        draw(lambda y: True)
    bbox = Image.eval(img, lambda v: 0 if v < 40 else 255).getbbox()
    if bbox:
        img = img.crop((max(0, bbox[0] - 8), max(0, bbox[1] - 8), min(img.width, bbox[2] + 8),
                        min(img.height, bbox[3] + 8)))
    return img


def render_plan(blocks, size, meta=None, s=6, below=None):
    """top-down map (highest block per column, height shaded, sea tint) with META markers"""
    from PIL import Image, ImageDraw
    sx, sy, sz = size
    top = {}
    for (x, y, z), b in blocks.items():
        if b == AIR or (below is not None and y > below):
            continue
        if (x, z) not in top or y > top[(x, z)][0]:
            top[(x, z)] = (y, b)
    img = Image.new('RGB', (sx * s, sz * s), (40, 90, 140))
    dr = ImageDraw.Draw(img)
    for (x, z), (y, b) in top.items():
        c = _rgb(short(b))
        k = 0.55 + 0.45 * min(1.0, y / 40.0)
        c = tuple(int(ch * k) for ch in c)
        if y <= WATER:
            c = tuple(int(ch * 0.55 + w * 0.45) for ch, w in zip(c, (50, 130, 200)))
        dr.rectangle([x * s, z * s, x * s + s - 1, z * s + s - 1], fill=c)
    if meta:
        for (x, y, z, _) in meta.get('chests', []):
            dr.rectangle([x * s - 1, z * s - 1, x * s + s, z * s + s], outline=(255, 230, 0), width=2)
        for key, col in (('villagers', (60, 255, 90)), ('npcs', (255, 120, 255)), ('guards', (255, 120, 30))):
            for (x, y, z, _) in meta.get(key, []):
                dr.ellipse([x * s, z * s, x * s + s - 1, z * s + s - 1], fill=col)
        for key, col in (('spot', (255, 0, 255)), ('altar', (255, 30, 30)), ('beacon', (255, 255, 255))):
            if key in meta:
                x, y, z = meta[key]
                dr.rectangle([x * s - 2, z * s - 2, x * s + s + 1, z * s + s + 1], outline=col, width=2)
    return img


def contact(name, G, meta, out, s=None, cut=None):
    from PIL import Image, ImageDraw
    sx, sy, sz = G.size
    s = s or (6 if max(sx, sz) <= 40 else 5)
    a = render_iso(G.b, G.size, s=s)
    b = render_iso(G.b, G.size, s=s, flip=True, water=False)
    c = render_plan(G.b, G.size, meta, s=max(4, s + 1))
    panels = [a, b, c]
    if cut is not None:
        panels.append(render_iso(G.b, G.size, s=s, water=False, cut=cut))
    cols = 2
    rows = (len(panels) + 1) // 2
    cw = max(p.width for p in panels)
    ch = [max(p.height for p in panels[r * cols:(r + 1) * cols]) for r in range(rows)]
    sheet = Image.new('RGB', (cw * cols, sum(ch) + 24), (14, 16, 22))
    y = 24
    for r in range(rows):
        for k, p in enumerate(panels[r * cols:(r + 1) * cols]):
            sheet.paste(p, (k * cw, y))
        y += ch[r]
    ImageDraw.Draw(sheet).text((8, 6), f'{name}  {G.size}  blocks={len(G.b)}  (SE+water | NW dry | plan | cut)',
                               fill=(230, 230, 230))
    sheet.save(out)
    return out


# ===================================================================== BRINEWATCH (arrival town)
def gateway(G, x0, y0, z, frame='reef_bricks'):
    """3 wide x 4 tall tide_portal pane in a reef_bricks frame; x0..x0+4 frame columns, y0 = bottom frame row"""
    for i in range(5):
        for j in range(6):
            edge = i in (0, 4) or j in (0, 5)
            G.set(x0 + i, y0 + j, z, frame if edge else 'tide_portal')


def quay_wall(G, rnd, x0, x1, z0, z1, top=23, face='S'):
    """stone harbour quay rising from the seabed: paved top, stone-brick sea face"""
    for x in range(x0, x1 + 1):
        for z in range(z0, z1 + 1):
            facecell = (face == 'S' and z == z1) or (face == 'N' and z == z0) or \
                       (face == 'E' and x == x1) or (face == 'W' and x == x0)
            for y in range(0, top + 1):
                if facecell or y == top:
                    r = rnd.random()
                    b = mc('stone_bricks')
                    if y < WATER - 1 and r < 0.35:
                        b = mc('mossy_stone_bricks')
                    elif r < 0.12:
                        b = mc('cracked_stone_bricks')
                    if y == top and not facecell:
                        b = mc('polished_andesite') if (x + z) % 2 else mc('stone_bricks')
                else:
                    b = mc('cobblestone')
                G.set(x, y, z, b)


def build_tide_arrival():
    G = Grid((64, 56, 64))
    M = new_meta()
    M['npcs'] = []
    rnd = random.Random(1201)
    LAND = 23

    def tfun(x, z):
        a, b = abs(x - 32) / 29.0, abs(z - 25) / 23.0
        d = (a ** 3.2 + b ** 3.2) ** (1 / 3.2)
        return 1 - d / (1 + 0.1 * fbm(11, x, z, 11))

    # ---- terrain
    H = {}
    ground = sandy_ground(17)
    for x in range(64):
        for z in range(64):
            t = tfun(x, z)
            harbour = z >= 49 and 6 <= x <= 57
            if t <= -0.3:
                continue
            if t <= 0 or harbour:
                h = apron_h(min(t, 0))
                if harbour:
                    h = min(h or 0, int(14 - (z - 49) * 0.8))
                h = edge_cap(G, x, z, h or 0)
                if h <= SEABED:
                    continue
                raise_column(G, x, z, h, seabed_top(rnd, x, z, 11), rnd)
            elif t < 0.1:
                h = SURF
                raise_column(G, x, z, h, mc('sand'), rnd)
            else:
                h = LAND
                if z <= 12 and t > 0.14:
                    h = 25
                knoll = max(0.0, 1 - math.hypot(x - 52, z - 9) / 8.0)
                if knoll > 0 and t > 0.12:
                    h += int(knoll * 4 + fbm(5, x, z, 4) * 1.5)
                    raise_column(G, x, z, h, rock_mat(rnd, mossy=0.25), rnd, sub=mc('andesite'))
                else:
                    raise_column(G, x, z, h, ground(x, z, t, rnd), rnd)
            H[(x, z)] = h
    # retaining walls / cliffs where the terrace drops to the town
    for (x, z), h in list(H.items()):
        if h >= 25:
            lower = [H.get((x + dx, z + dz), 0) for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1))]
            if min(lower) < h:
                for y in range(h - 2, h + 1):
                    if min(lower) >= LAND:
                        G.set(x, y, z, mc('stone_bricks') if rnd.random() > 0.3 else mc('mossy_stone_bricks'))
                    else:
                        G.set(x, y, z, rock_mat(rnd, mossy=0.2))
    # ---- quay, breakwater, lighthouse rock
    quay_wall(G, rnd, 9, 54, 44, 48, top=LAND)
    for x in range(9, 55):
        for z in range(44, 49):
            H[(x, z)] = LAND
    for z in range(42, 52):
        for x in range(51, 58):
            if abs(x - 54.0) <= 2.2 + 0.6 * fbm(3, x, z, 3):
                h = LAND - (1 if abs(x - 54.0) > 1.5 else 0)
                raise_column(G, x, z, h, rock_mat(rnd, mossy=0.2, calcite=0.15), rnd, sub=mc('andesite'))
                H[(x, z)] = h
    for x in range(45, 64):
        for z in range(45, 64):
            d = math.hypot(x - 54, z - 54)
            if d < 7.2 + fbm(8, x, z, 3) * 1.2:
                h = LAND if d < 5.2 else (SURF if d < 6.2 else WATER - 1)
                h = edge_cap(G, x, z, h, slope=3.0)
                raise_column(G, x, z, h, rock_mat(rnd, mossy=0.25, calcite=0.15), rnd, sub=mc('andesite'))
                H[(x, z)] = h
    for z in range(43, 49):
        G.set(54, H.get((54, z), LAND), z, rnd.choice([mc('gravel'), mc('cobblestone')]))
    # ---- plaza with the Tide Gate
    PX0, PX1, PZ0, PZ1 = 23, 41, 18, 34
    for x in range(PX0, PX1 + 1):
        for z in range(PZ0, PZ1 + 1):
            if (x in (PX0, PX1)) and (z in (PZ0, PZ1)):
                continue
            d = max(abs(x - 32), abs(z - 26))
            edge = x in (PX0, PX1) or z in (PZ0, PZ1)
            b = mc('cobblestone') if edge else (mc('stone_bricks') if d % 3 == 0 else mc('polished_andesite'))
            if not edge and rnd.random() < 0.06:
                b = mc('cracked_stone_bricks')
            G.set(x, LAND, z, b)
            H[(x, z)] = LAND
    DX0, DX1, DZ0, DZ1 = 28, 36, 22, 29
    for x in range(DX0, DX1 + 1):
        for z in range(DZ0, DZ1 + 1):
            corner = x in (DX0, DX1) and z in (DZ0, DZ1)
            if corner:
                b = mc('prismarine_bricks')
            elif x == DX0:
                b = stair('prismarine_bricks', 0)
            elif x == DX1:
                b = stair('prismarine_bricks', 1)
            elif z == DZ0:
                b = stair('prismarine_bricks', 2)
            elif z == DZ1:
                b = stair('prismarine_bricks', 3)
            else:
                b = 'reef_bricks' if (x + z) % 2 else mc('prismarine_bricks')
            G.set(x, LAND + 1, z, b)
            G.set(x, LAND + 2, z, AIR)
            G.set(x, LAND + 3, z, AIR)
    for (x, z) in ((DX0, DZ0), (DX1, DZ0), (DX0, DZ1), (DX1, DZ1)):
        G.set(x, LAND + 2, z, mc('dark_prismarine'))
        G.set(x, LAND + 3, z, SEA_LANTERN)
    G.set(32, LAND + 1, 24, SEA_LANTERN)
    gateway(G, 30, LAND + 1, 25)
    for (x, z) in ((29, 25), (35, 25)):
        G.set(x, LAND + 2, z, 'reef_stone_glow')
    M['spot'] = (32, LAND + 2, 27)
    G.set(32, LAND + 2, 27, AIR)
    G.set(32, LAND + 3, 27, AIR)
    # ---- bell tower on the axis behind the gate
    bell = bell_tower(G, M, 32, 14, LAND, rnd, door='S', roof='dark_prismarine')
    for x in (26, 27, 37, 38):                              # terrace steps beside the tower
        G.set(x, LAND + 1, 13, stair('stone_brick', 3))
        G.set(x, LAND + 2, 12, stair('stone_brick', 3))
        for y in (LAND + 2, LAND + 3):
            G.set(x, y, 13, AIR)
        for y in (LAND + 3, LAND + 4):
            G.set(x, y, 12, AIR)
    # ---- houses
    hs = []
    hs.append(house(G, M, 6, 19, LAND, 7, 6, 'E', rnd, wood='spruce', roof='dark_oak', ridge='u', role='librarian',
                    chimney=True, villager='librarian'))
    hs.append(house(G, M, 9, 4, 25, 7, 6, 'S', rnd, wood='oak', roof='prismarine_bricks', ridge='v', role='fletcher',
                    villager='fletcher'))
    hs.append(house(G, M, 15, 3, 25, 9, 7, 'S', rnd, wood='dark_oak', roof='spruce', ridge='u', h=5, role='smith',
                    chimney=True, villager='toolsmith', found=mc('stone_bricks')))
    hs.append(house(G, M, 41, 3, 25, 7, 7, 'S', rnd, wood='birch', roof='dark_prismarine', ridge='v', role='home',
                    villager='shepherd'))
    hs.append(house(G, M, 48, 18, LAND, 7, 6, 'W', rnd, wood='spruce', roof='sandstone', ridge='u', role='home',
                    chimney=True, villager='cleric'))
    hs.append(house(G, M, 44, 35, LAND, 7, 6, 'S', rnd, wood='oak', roof='dark_oak', ridge='u', role='fisher',
                    loot='sea_common', villager='fisherman'))
    office = house(G, M, 11, 35, LAND, 9, 7, 'S', rnd, wood='dark_oak', roof='stone_brick', ridge='u', h=5,
                   role='cartographer', found=mc('stone_bricks'), loot='sea_common', chimney=True)
    fr = office['frame']
    free = sorted(office['free'], key=lambda c: (abs(c[0] - 4), -c[1]))
    u, v = free[0]
    x, z = fr.xz(u, v)
    stand(G, M, x, LAND + 1, z, 'npcs', 'harbor_master')
    # flag pole by the office
    fx, fz = fr.xz(-2, 6)
    for y in range(LAND + 1, LAND + 9):
        G.set(fx, y, fz, mc('spruce_fence'))
    for y in range(LAND + 6, LAND + 9):
        for k in (1, 2, 3):
            G.set(fx + k, y, fz, mc('blue_wool') if (y + k) % 2 else mc('white_wool'))
    # ---- market street
    stall(G, M, 25, 36, LAND, 'E', rnd, ('red_wool', 'white_wool'), villager='fisherman')
    stall(G, M, 25, 40, LAND, 'E', rnd, ('yellow_wool', 'white_wool'), villager='butcher',
          goods=[BARREL, mc('smithing_table')])
    stall(G, M, 37, 36, LAND, 'W', rnd, ('blue_wool', 'white_wool'), villager='leatherworker')
    stall(G, M, 37, 40, LAND, 'W', rnd, ('cyan_wool', 'white_wool'), villager='mason',
          goods=[BARREL, mc('fletching_table')])
    for x in range(28, 37):
        for z in range(35, 44):
            G.set(x, LAND, z, mc('cobblestone') if (x in (28, 36)) else
                  (mc('stone_bricks') if (x + z) % 3 else mc('gravel')))
    # ---- paths
    for h_ in hs:
        dx_, _, dz_ = h_['door']
        path_line(G, H, [(dx_, dz_), (dx_, 16 if dz_ < 18 else dz_), (32, 16 if dz_ < 18 else dz_)], rnd)
    path_line(G, H, [(10, 11), (10, 12), (26, 12)], rnd)
    path_line(G, H, [(45, 11), (45, 12), (38, 12)], rnd)
    path_line(G, H, [(15, 43), (15, 44)], rnd)
    # ---- harbour: docks, boats, quay furniture
    dock(G, 31, 49, 33, 61, rnd, tip='S')
    dock(G, 26, 59, 38, 61, rnd, tip='S')
    for x in (31, 32, 33):
        G.set(x, LAND, 49, stair('spruce', 3))
    dock(G, 16, 49, 17, 58, rnd, tip='S', wood='oak')
    for x in (16, 17):
        G.set(x, LAND, 49, stair('oak', 3))
    dock(G, 41, 49, 42, 55, rnd, tip='S')
    for x in (41, 42):
        G.set(x, LAND, 49, stair('spruce', 3))
    rowboat(G, 35, 54, 'x', rnd, wood='spruce', sail=True)
    rowboat(G, 21, 53, 'x', rnd, wood='oak')
    rowboat(G, 44, 50, 'z', rnd, wood='dark_oak')
    for x in range(10, 54, 7):
        if x in (31, 32, 33, 16, 17, 41, 42):
            continue
        G.set(x, LAND + 1, 48, log('stripped_spruce_log'))
    for x in (12, 26, 40, 52):
        lamp_post(G, x, LAND + 1, 47)
    barrels(G, [(20, 46), (21, 46), (20, 45), (41, 45), (42, 45), (42, 46)], LAND + 1, rnd)
    place_chest(G, M, 21, LAND + 1, 45, 'sea_common', 'east')
    fish_rack(G, 23, 45, LAND, 'x', 4)
    fish_rack(G, 48, 46, LAND, 'x', 4)
    # ---- plaza furniture
    for (x, z) in ((PX0 + 1, PZ0 + 1), (PX1 - 1, PZ0 + 1), (PX0 + 1, PZ1 - 1), (PX1 - 1, PZ1 - 1), (28, 35), (36, 35)):
        lamp_post(G, x, LAND + 1, z)
    for (x, z, d) in ((25, 24, 0), (25, 28, 0), (39, 24, 1), (39, 28, 1)):
        G.set(x, LAND + 1, z, stair('spruce', d))
        G.set(x, LAND + 1, z + 1, stair('spruce', d))
    campfire_ring(G, 17, 28, LAND)
    lamp_post(G, 20, LAND + 1, 15)
    lamp_post(G, 44, LAND + 1, 15)
    # ---- village life: laundry lines, crates, boulders on the open sand
    def laundry(x0, z0, n, axis, y):
        F = mc('spruce_fence')
        for i in range(n):
            px, pz = (x0 + i, z0) if axis == 'x' else (x0, z0 + i)
            if i in (0, n - 1):
                G.set(px, y + 1, pz, F)
                G.set(px, y + 2, pz, F)
            G.set(px, y + 3, pz, F)
            if 0 < i < n - 1 and i % 2 == 1:
                G.set(px, y + 2, pz, mc(rnd.choice(['white_wool', 'light_blue_wool', 'red_wool', 'yellow_wool'])))
    laundry(14, 13, 7, 'x', 25)
    laundry(47, 26, 6, 'z', LAND)
    laundry(8, 29, 6, 'x', LAND)
    for (x, z) in ((45, 31), (46, 31), (45, 32), (13, 31), (19, 18)):
        G.set(x, LAND + 1, z, BARREL if (x + z) % 2 else mc('spruce_planks'))
    G.set(45, LAND + 2, 31, mc('spruce_planks'))
    for _ in range(40):
        x, z = rnd.randint(3, 60), rnd.randint(3, 46)
        h = H.get((x, z))
        if h is None or h < SURF or G.get(x, h + 1, z) is not None or G.get(x, h, z) not in (mc('sand'), mc('gravel')):
            continue
        if any(G.get(x + dx, h + 1, z + dz) is not None for dx in (-1, 0, 1) for dz in (-1, 0, 1)):
            continue
        G.set(x, h + 1, z, rock_mat(rnd, mossy=0.35, calcite=0.2))
        if rnd.random() < 0.4:
            dx, dz = rnd.choice(((1, 0), (0, 1), (-1, 0), (0, -1)))
            G.set(x + dx, h + 1, z + dz, mc('mossy_cobblestone') if rnd.random() < 0.5 else mc('andesite'))
    # ---- lighthouse on the harbour rock
    beacon, _ = lighthouse(G, M, 54, 54, LAND + 1, LAND + 18, rnd, door='N')
    M['beacon'] = beacon
    import sea4
    sea4.brinewatch_core_bridges(G)
    # ---- people
    stand(G, M, 32, SURF + 1, 60, 'villagers', 'fisherman')
    stand(G, M, 33, LAND + 1, 20, 'villagers', 'cartographer')
    M['guards'] += [(26, LAND + 1, 31, 'iron_golem'), (38, LAND + 1, 21, 'iron_golem')]
    M['bell'] = bell
    return G, M


# ===================================================================== CORAL / RUIN PIECES
def touches_water(G, x, y, z):
    return any(_cell(G, x + dx, y + dy, z + dz) == 'water' for (dx, dy, dz) in
               ((1, 0, 0), (-1, 0, 0), (0, 0, 1), (0, 0, -1), (0, 1, 0), (0, -1, 0)))


def coral_or_dead(G, x, y, z, rnd, pal=None):
    """living coral where it touches sea water, bleached (dead) coral where it would dry out"""
    G.set(x, y, z, rnd.choice(pal or CORALS))


def bleach(G):
    """final pass: living coral that ended up with no water neighbour becomes dead coral"""
    dead = [mc('dead_brain_coral_block'), mc('dead_tube_coral_block')]
    for (x, y, z), b in list(G.b.items()):
        if short(b) in LIVING_CORAL and not touches_water(G, x, y, z):
            G.b[(x, y, z)] = dead[(x * 7 + z * 3 + y) % 2]


def coral_head(G, x, y, z, rnd, r=1.6, h=3, pal=None):
    """a rounded coral head sitting on the block at y-1"""
    pal = pal or CORALS
    main = rnd.choice(pal)
    for dx in range(-3, 4):
        for dz in range(-3, 4):
            for dy in range(0, h):
                rr = r * (1 - 0.55 * dy / max(1, h))
                if dx * dx + dz * dz <= rr * rr + 0.3 and rnd.random() < 0.88:
                    G.set(x + dx, y + dy, z + dz, main if rnd.random() < 0.7 else rnd.choice(pal))
    for dy in range(h):
        G.set(x, y + dy, z, main)


def coral_branch(G, x, y, z, rnd, h=5, pal=None):
    """a branching coral 'tree': a stem with short side branches (tube/horn/fire style)"""
    pal = pal or CORALS
    b = rnd.choice(pal)
    px, pz = x, z
    for k in range(h):
        G.set(px, y + k, pz, b)
        if k >= 1 and rnd.random() < 0.55:
            dx, dz = rnd.choice([(1, 0), (-1, 0), (0, 1), (0, -1)])
            G.set(px + dx, y + k, pz + dz, b)
            if rnd.random() < 0.5:
                G.set(px + dx, y + k + 1, pz + dz, b)
        if rnd.random() < 0.25:
            px += rnd.choice((-1, 0, 1))
            pz += rnd.choice((-1, 0, 1))


def coral_fan(G, x, y, z, rnd, w=4, h=4, axis='x', pal=None):
    """flat 'sea fan': a ragged vertical disc one block thick"""
    b = rnd.choice(pal or CORALS)
    for i in range(-w, w + 1):
        for k in range(h + 1):
            if (i / (w + .5)) ** 2 + ((k - h * 0.45) / (h * 0.6 + .5)) ** 2 <= 1 and rnd.random() < 0.85:
                G.set(x + (i if axis == 'x' else 0), y + k, z + (i if axis == 'z' else 0), b)
    G.set(x, y, z, b)


def ruin_pillar(G, x, y, z, h, rnd, mat=None, w=1, broken=True, cap=None):
    """a (2x2 when w=2) column standing on the block at y-1; broken pillars lose their top and
    shed a few blocks around their foot"""
    mats = mat or [mc('prismarine_bricks'), mc('prismarine_bricks'), mc('prismarine'), mc('dark_prismarine')]
    hh = h if not broken else max(2, h - rnd.randint(0, h // 2))
    for k in range(hh):
        for dx in range(w):
            for dz in range(w):
                if broken and k == hh - 1 and rnd.random() < 0.4:
                    continue
                G.set(x + dx, y + k, z + dz, rnd.choice(mats) if k not in (0,) else mats[0])
    if cap and (not broken or hh == h):
        for dx in range(w):
            for dz in range(w):
                G.set(x + dx, y + hh, z + dz, cap)
    if broken and hh < h:
        for _ in range(h - hh):
            G.set(x + rnd.randint(-2, w + 1), y, z + rnd.randint(-2, w + 1), rnd.choice(mats), force=False)
    return hh


def arch(G, p1, p2, base, h, rnd, mats=None, broken=0.0, thick=2):
    """two 2x2 pillars at p1/p2 (x, z) joined by a round arch; `broken` removes a chunk of the span"""
    mats = mats or [mc('prismarine_bricks'), mc('prismarine_bricks'), mc('prismarine'), mc('dark_prismarine')]
    (x1, z1), (x2, z2) = p1, p2
    for (px, pz) in (p1, p2):
        for k in range(h):
            for dx in range(2):
                for dz in range(2):
                    G.set(px + dx, base + k, pz + dz, mats[3] if k in (0, h - 1) else rnd.choice(mats[:3]))
    gap0 = rnd.uniform(0.25, 0.6) if broken else 2
    n = int(max(abs(x2 - x1), abs(z2 - z1)) * 3) + 1
    for i in range(n + 1):
        t = i / n
        if gap0 <= t <= gap0 + broken:
            continue
        x = x1 + (x2 - x1) * t
        z = z1 + (z2 - z1) * t
        yy = base + h - 1 + int(round(2.2 * math.sin(math.pi * t)))
        for dx in range(2):
            for dz in range(2):
                for k in range(thick):
                    G.set(int(round(x)) + dx, yy + k, int(round(z)) + dz, mats[3] if k == thick - 1 else mats[0])
    if broken:
        for _ in range(4):
            t = rnd.uniform(0.3, 0.7)
            x = int(x1 + (x2 - x1) * t) + rnd.randint(-2, 2)
            z = int(z1 + (z2 - z1) * t) + rnd.randint(-2, 2)
            G.set(x, base, z, rnd.choice(mats), force=False)


# ===================================================================== THE LEVIATHAN REEF (boss arena)
ARENA_TILES = {'reef_arena_nw': (0, 0), 'reef_arena_ne': (64, 0), 'reef_arena_sw': (0, 64), 'reef_arena_se': (64, 64)}


def build_reef_arena_full():
    """the whole 128x128 atoll in one grid (centre = the shared tile corner at (64, 64))"""
    C = Grid((128, 40, 128))
    rnd = random.Random(3101)
    c = 64.0
    LAG = 15
    gaps = [(-6.0, 8.0), (-95.0, 8.5), (170.0, 8.0), (126.0, 6.5)]     # (angle, half width in blocks)
    ALTAR = (73, 111)
    arches = [36, 112, 158, -150, -122, -58, -30]

    def angdist(a, b):
        return abs((a - b + 180) % 360 - 180)
    H, KIND = {}, {}
    for x in range(128):
        for z in range(128):
            dx, dz = x + 0.5 - c, z + 0.5 - c
            r = math.hypot(dx, dz)
            ang = math.degrees(math.atan2(dz, dx))
            rj = r + 3.4 * fbm(31, x, z, 18)
            if rj < 37:
                h, k = LAG + int(round(1.2 * fbm(32, x, z, 9) + 0.3)), 'lagoon'
            elif rj < 42.5:
                t = (rj - 37) / 5.5
                h, k = int(LAG + (SURF - LAG) * (t * t * (3 - 2 * t))), 'inner'
            elif rj < 53:
                bump = 2.4 * fbm(33, x, z, 6) + (1.3 if rj > 49 else 0.1)
                h, k = SURF + max(0, int(bump)), 'top'
            elif rj < 59.5:
                t = (rj - 53) / 6.5
                h, k = int(SURF - (SURF - SEABED) * t ** 0.8), 'outer'
                if h <= SEABED:
                    continue
            else:
                continue
            gd, gw = min((angdist(ang, g) * math.pi / 180 * r - hw, hw) for (g, hw) in gaps)
            if gd < 3.5 and rj >= 35:
                chan = LAG if rj < 48 else LAG - (rj - 48) * 1.7
                g = min(1.0, max(0.0, gd / 3.5))
                if h > chan:
                    h = int(chan + (h - chan) * g)
                    k = 'gap' if g < 0.5 else k
            if h <= SEABED:
                continue
            H[(x, z)], KIND[(x, z)] = h, k
    # altar footing: flatten the ring there
    ax, az = ALTAR
    for x in range(ax - 9, ax + 10):
        for z in range(az - 8, az + 9):
            if (x, z) in H and math.hypot((x - ax) / 9.6, (z - az) / 8.6) <= 1 + 0.08 * fbm(45, x, z, 3):
                H[(x, z)], KIND[(x, z)] = SURF, 'altar'
    # tide pools (on the reef flat, clear of the altar and arches)
    pools = []
    for _ in range(400):
        a = rnd.uniform(-180, 180)
        rr = rnd.uniform(44.5, 51.0)
        px, pz = int(c + rr * math.cos(math.radians(a))), int(c + rr * math.sin(math.radians(a)))
        if KIND.get((px, pz)) != 'top' or math.hypot(px - ax, pz - az) < 14:
            continue
        if min(angdist(a, g) for (g, _) in gaps) < 18 or min(angdist(a, g) for g in arches) < 6:
            continue
        if any(math.hypot(px - qx, pz - qz) < 7 for (qx, qz, _) in pools):
            continue
        pools.append((px, pz, rnd.uniform(1.4, 2.8)))
        if len(pools) >= 18:
            break
    POOL = {}
    for (px, pz, pr) in pools:
        for x in range(px - 4, px + 5):
            for z in range(pz - 4, pz + 5):
                d = math.hypot(x - px, z - pz) + 0.6 * fbm(41, x, z, 2)
                if d < pr and (x, z) in H:
                    POOL[(x, z)] = 'pool'
                    H[(x, z)] = WATER - 1 - (1 if d < pr * 0.5 else 0)
                elif d < pr + 1.2 and (x, z) in H and (x, z) not in POOL:
                    POOL[(x, z)] = 'rim'
                    H[(x, z)] = max(H[(x, z)], SURF)
    # columns
    for (x, z), h in H.items():
        k = KIND[(x, z)]
        n = fbm(44, x, z, 5)
        if POOL.get((x, z)) == 'pool':
            top = rnd.choice([mc('sand'), mc('sand'), 'reef_stone', 'reef_stone_glow'] + CORALS)
        elif POOL.get((x, z)) == 'rim':
            top = 'reef_stone' if rnd.random() < 0.7 else mc('calcite')
        elif k == 'lagoon':
            top = mc('sand') if n > -0.35 else mc('gravel')
            if rnd.random() < 0.012:
                top = 'reef_stone_glow'
            elif rnd.random() < 0.004:
                top = SEA_LANTERN
        elif k in ('inner', 'gap'):
            top = mc('sand') if rnd.random() > 0.15 else 'reef_stone'
        elif k == 'outer':
            top = 'reef_stone' if n > -0.2 else mc('andesite')
            if rnd.random() < 0.03:
                top = 'reef_stone_glow'
        elif k == 'altar':
            top = mc('sand')
        else:  # reef flat
            if h > SURF:
                top = rnd.choice(['reef_stone', 'reef_stone', mc('calcite'), mc('dead_brain_coral_block'),
                                  mc('dead_tube_coral_block'), mc('andesite')])
            else:
                top = mc('sand') if n < 0.3 else ('reef_stone' if rnd.random() < 0.6 else mc('gravel'))
                if rnd.random() < 0.02:
                    top = 'reef_stone_glow'
        sub = 'reef_stone' if k in ('outer',) or h > SURF else None
        raise_column(C, x, z, h, top, rnd, sub=sub, core=None)
    # living coral on the flanks and in the lagoon, bleached knolls on the flat
    for _ in range(900):
        x, z = rnd.randint(0, 127), rnd.randint(0, 127)
        k = KIND.get((x, z))
        if k is None or POOL.get((x, z)):
            continue
        h = H[(x, z)]
        if k == 'outer' and h <= WATER - 2:
            if rnd.random() < 0.5:
                coral_head(C, x, h + 1, z, rnd, r=rnd.uniform(1.0, 2.2), h=rnd.randint(2, 4))
            else:
                coral_branch(C, x, h + 1, z, rnd, h=min(WATER - h - 1, rnd.randint(3, 6)))
        elif k == 'inner' and h <= WATER - 2 and rnd.random() < 0.6:
            coral_head(C, x, h + 1, z, rnd, r=rnd.uniform(0.8, 1.6), h=rnd.randint(1, 3))
        elif k == 'lagoon' and rnd.random() < 0.16:
            coral_head(C, x, h + 1, z, rnd, r=rnd.uniform(0.8, 1.8), h=rnd.randint(1, 2))
        elif k == 'top' and h == SURF and rnd.random() < 0.18:
            for dx in range(-1, 2):
                for dz in range(-1, 2):
                    if rnd.random() < 0.6 and KIND.get((x + dx, z + dz)) == 'top' and not POOL.get((x + dx, z + dz)):
                        C.set(x + dx, H[(x + dx, z + dz)] + 1, z + dz, rnd.choice(
                            [mc('dead_brain_coral_block'), mc('dead_tube_coral_block'), mc('calcite'), 'reef_stone']),
                            force=False)
    # coral overhanging the tide pools (alive: water underneath)
    for (x, z), kind in POOL.items():
        if kind == 'rim' and rnd.random() < 0.25:
            for (dx, dz) in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                if POOL.get((x + dx, z + dz)) == 'pool':
                    C.set(x + dx, SURF, z + dz, rnd.choice(CORALS))
                    break
    # sea-lantern beacons on reef-brick stubs round the ring
    for a in range(-180, 180, 24):
        if min(angdist(a, g) for (g, _) in gaps) < 16 or min(angdist(a, g) for g in arches) < 8 or angdist(a, 80) < 16:
            continue
        rr = 47.0
        x, z = int(c + rr * math.cos(math.radians(a))), int(c + rr * math.sin(math.radians(a)))
        if (x, z) in H and not POOL.get((x, z)):
            y = H[(x, z)]
            C.set(x, y + 1, z, 'reef_bricks')
            C.set(x, y + 2, z, 'reef_bricks')
            C.set(x, y + 3, z, SEA_LANTERN)
    # broken ancient arches
    for i, a in enumerate(arches):
        rr = 48.0 + (1.5 if i % 2 else -1.0)
        ux, uz = math.cos(math.radians(a)), math.sin(math.radians(a))
        tx, tz = -uz, ux
        span = 4.0 + (i % 3)
        mx, mz = c + rr * ux, c + rr * uz
        p1 = (int(round(mx - tx * span)) - 1, int(round(mz - tz * span)) - 1)
        p2 = (int(round(mx + tx * span)) - 1, int(round(mz + tz * span)) - 1)
        base = max(H.get(p1, SURF), H.get(p2, SURF)) + 1
        for (px, pz) in (p1, p2):
            for dx in range(2):
                for dz in range(2):
                    foundation(C, px + dx, pz + dz, base - 1, mc('prismarine_bricks'))
        if i % 3 == 2:          # only one pillar still stands
            hh = ruin_pillar(C, p1[0], base, p1[1], 8, rnd, w=2, broken=False, cap=SEA_LANTERN)
            ruin_pillar(C, p2[0], base, p2[1], 3, rnd, w=2, broken=True)
            for k in range(5):  # the fallen shaft lying on the reef
                fx = int(round(p2[0] + ux * (k + 2)))
                fz = int(round(p2[1] + uz * (k + 2)))
                if (fx, fz) in H:
                    C.set(fx, H[(fx, fz)] + 1, fz, rnd.choice([mc('prismarine_bricks'), mc('prismarine')]))
        else:
            arch(C, p1, p2, base, 7 + (i % 2), rnd, broken=(0.25 if i % 2 else 0.0))
            mid = (int(mx), int(mz))
            C.set(mid[0], base - 1, mid[1], 'reef_stone_glow')
    # the Bell Altar (south side, facing the lagoon)
    altar = bell_altar(C, ax, SURF, az, rnd)
    bleach(C)
    return C, altar


def bell_altar(G, cx, y0, cz, rnd):
    """raised reef-brick dais (three chamfered tiers) with a grand stair toward the lagoon (north),
    four prismarine pillars carrying a lintel ring, a glowing back screen, two fire braziers and the
    summoning bell on a chiselled pedestal. Returns the bell position."""
    for x in range(cx - 9, cx + 10):
        for z in range(cz - 8, cz + 9):
            if _in(x - cx, z - cz, 8, 12):
                foundation(G, x, z, y0, 'reef_bricks')
                G.set(x, y0, z, 'reef_bricks' if _in(x - cx, z - cz, 7, 11) else mc('prismarine_bricks'))
    tiers = [(7, 10, 'reef_bricks', 'prismarine_bricks'), (5, 7, mc('prismarine_bricks'), 'prismarine_bricks'),
             (3, 4, mc('dark_prismarine'), 'dark_prismarine')]
    for i, (r, ch, mat, smat) in enumerate(tiers):
        y = y0 + 1 + i
        for x in range(cx - r, cx + r + 1):
            for z in range(cz - r, cz + r + 1):
                ddx, ddz = x - cx, z - cz
                if not _in(ddx, ddz, r, ch):
                    continue
                edge = not _in(ddx, ddz, r - 1, ch - 1)
                if edge:
                    G.set(x, y, z, stair(smat, _inward(ddx, ddz)))
                else:
                    b = mat
                    if i == 0 and (x + z) % 4 == 0:
                        b = 'reef_stone_glow'
                    G.set(x, y, z, b)
    top = y0 + 3
    # grand stair on the lagoon side
    for i, (r, ch, mat, smat) in enumerate(tiers):
        for x in range(cx - 2, cx + 3):
            G.set(x, y0 + 1 + i, cz - r, stair(smat, 2))
            for k in range(i):
                G.set(x, y0 + 1 + k, cz - r, mat if ':' in mat else mat)
    for x in range(cx - 2, cx + 3):
        G.set(x, y0, cz - 8, stair('prismarine_bricks', 2))
    # braziers flanking the stair foot
    for x in (cx - 4, cx + 4):
        G.set(x, y0 + 1, cz - 7, 'reef_bricks')
        G.set(x, y0 + 2, cz - 7, mc('dark_prismarine'))
        G.set(x, y0 + 3, cz - 7, CAMPFIRE)
    # pillars + lintel ring
    for (px, pz) in ((cx - 3, cz - 3), (cx + 3, cz - 3), (cx - 3, cz + 3), (cx + 3, cz + 3)):
        G.set(px, top, pz, mc('dark_prismarine'))
        for k in range(1, 6):
            G.set(px, top + k, pz, mc('prismarine_bricks') if k % 3 else mc('dark_prismarine'))
        G.set(px, top + 6, pz, SEA_LANTERN)
    for x in range(cx - 3, cx + 4):
        for z in range(cz - 3, cz + 4):
            if (abs(x - cx) == 3 or abs(z - cz) == 3) and not (abs(x - cx) == 3 and abs(z - cz) == 3):
                G.set(x, top + 5, z, stair('dark_prismarine', _inward(x - cx, z - cz) ^ 1, True))
    for (x, z) in ((cx, cz - 3), (cx - 3, cz), (cx + 3, cz)):
        G.set(x, top + 4, z, lantern(True))
    for y in range(top + 1, top + 5):
        for x in range(cx - 2, cx + 3):
            for z in range(cz - 2, cz + 3):
                G.set(x, y, z, AIR)
    # back screen (south): a stepped prismarine stele with glowing anemone bands
    for x in range(cx - 2, cx + 3):
        hh = 9 - abs(x - cx) * 2
        for k in range(1, hh + 1):
            G.set(x, top + k, cz + 3, mc('dark_prismarine') if k % 4 else 'reef_stone_glow')
    G.set(cx, top + 10, cz + 3, SEA_LANTERN)
    # pedestal + bell
    G.set(cx, top + 1, cz, mc('chiseled_stone_bricks'))
    G.set(cx, top + 2, cz, BELL)
    for (x, z) in ((cx - 1, cz + 1), (cx + 1, cz + 1)):
        G.set(x, top + 1, z, 'reef_stone_glow')
    return (cx, top + 2, cz)


def build_reef_arena():
    C, (bx, by, bz) = build_reef_arena_full()
    S, M = {}, {}
    for name, (ox, oz) in ARENA_TILES.items():
        G = Grid((64, C.size[1], 64))
        for (x, y, z), b in C.b.items():
            if ox <= x < ox + 64 and oz <= z < oz + 64:
                G.b[(x - ox, y, z - oz)] = b
        S[name] = G
        M[name] = new_meta()
        if ox <= bx < ox + 64 and oz <= bz < oz + 64:
            M[name]['altar'] = (bx - ox, by, bz - oz)
    return S, M


# ===================================================================== THE SUNKEN CITADEL
def build_sunken_citadel():
    """a drowned prismarine temple-keep on a broad platform: ruined curtain wall and corner towers,
    a flooded great hall of (partly collapsed) pillars, a sealed dry vault reached by swimming
    through a doorway and up a moon-pool, and a ruined spire whose sea-lantern beacon breaks the
    surface above a walkable roof terrace."""
    G = Grid((64, 48, 64))
    M = new_meta()
    rnd = random.Random(5150)
    PB, P, DP = mc('prismarine_bricks'), mc('prismarine'), mc('dark_prismarine')

    def pris():
        r = rnd.random()
        return PB if r < 0.58 else (P if r < 0.88 else DP)
    FLOOR = 6
    # ---- platform (y 4..6), eroded edges, sand drifts
    for x in range(4, 60):
        for z in range(4, 60):
            e = min(x - 4, 59 - x, z - 4, 59 - z)
            n = fbm(71, x, z, 5)
            if e < 2 and n < 0.0:
                continue
            top = FLOOR if not (e < 4 and n < 0.2) else FLOOR - 1
            for y in range(0, top + 1):
                b = pris() if y >= SEABED + 1 else mc('sandstone')
                if y == top and (x % 8 == 0 or z % 8 == 0) and e >= 4:
                    b = DP
                G.set(x, y, z, b)
            if y == FLOOR and e >= 4 and rnd.random() < 0.012:
                G.set(x, FLOOR, z, SEA_LANTERN)
    # ---- curtain wall + corner towers
    for x in range(8, 56):
        for z in range(8, 56):
            if not (x in (8, 55) or z in (8, 55)):
                continue
            if 28 <= x <= 35 and z == 55:
                continue                                       # gate
            n = fbm(72, x, z, 4)
            hh = int(5 + 4 * n + rnd.random() * 1.5)
            if n < -0.3:
                hh = rnd.randint(0, 1)
            for y in range(FLOOR + 1, FLOOR + 1 + hh):
                G.set(x, y, z, pris() if y < FLOOR + hh else DP)
    for (tx, tz) in ((6, 6), (51, 6), (6, 51), (51, 51)):
        top = FLOOR + rnd.randint(8, 13)
        for x in range(tx, tx + 7):
            for z in range(tz, tz + 7):
                shell = x in (tx, tx + 6) or z in (tz, tz + 6)
                for y in range(FLOOR + 1, top + 1):
                    jag = top - int(3 * max(0.0, fbm(73, x, z + y, 2)))
                    if shell and y <= jag:
                        G.set(x, y, z, DP if (y - FLOOR) % 5 == 0 else pris())
        for y in (FLOOR + 1, FLOOR + 2, FLOOR + 3):               # doorway toward the keep
            G.b.pop((tx + 3, y, tz + (6 if tz < 30 else 0)), None)
    place_chest(G, M, 9, FLOOR + 1, 9, 'sea_rare', 'south')
    # ---- the keep
    K0, K1, TOP = 18, 45, 21
    for x in range(K0, K1 + 1):
        for z in range(K0, K1 + 1):
            wall = min(x - K0, K1 - x, z - K0, K1 - z) < 2
            for y in range(FLOOR + 1, TOP + 1):
                if wall or y >= 19:
                    b = pris()
                    if wall and y in (FLOOR + 1, 18) or y == TOP and (x in (K0, K1) or z in (K0, K1)):
                        b = DP
                    G.set(x, y, z, b)
    for i in range(K0 + 3, K1 - 1, 5):                       # windows + buttresses
        for (wx, wz, ox, oz) in ((i, K0, 0, -1), (i, K1, 0, 1), (K0, i, -1, 0), (K1, i, 1, 0)):
            for y in range(12, 15):
                for k in (0, 1):
                    G.b.pop((wx - ox * k, y, wz - oz * k), None)
            for y in range(FLOOR + 1, 17 - (i % 3)):
                G.set(wx + ox, y, wz + oz, DP)
            G.set(wx + ox, 17 - (i % 3), wz + oz, SEA_LANTERN if i % 2 else DP)
    for x in range(29, 35):                                   # grand doorway (south)
        for y in range(FLOOR + 1, FLOOR + 8 - (1 if x in (29, 34) else 0)):
            for z in (K1 - 1, K1):
                G.b.pop((x, y, z), None)
    for x in (28, 35):
        for y in range(FLOOR + 1, FLOOR + 9):
            G.set(x, y, K1 + 1, DP)
        G.set(x, FLOOR + 9, K1 + 1, SEA_LANTERN)
    # hall floor pattern
    for x in range(K0 + 2, K1 - 1):
        for z in range(K0 + 2, K1 - 1):
            if x in (K0 + 2, K1 - 2) or z in (K0 + 2, K1 - 2):
                G.set(x, FLOOR, z, DP)
            elif (x - 31) % 6 == 0 and (z - 31) % 6 == 0:
                G.set(x, FLOOR, z, SEA_LANTERN)
    # ---- the dry vault (NE quadrant, one chunk: x 32..47, z 16..31)
    VX0, VX1, VZ0, VZ1, VF, VC = 33, 45, 18, 29, 10, 16
    for x in range(VX0, VX1 + 1):
        for z in range(VZ0, VZ1 + 1):
            for y in range(FLOOR + 1, VC + 1):
                G.set(x, y, z, DP if (y in (VF, VC) or x == VX0 or z == VZ1) else pris())
    for x in range(VX0 + 1, K1 - 1):
        for z in range(K0 + 2, VZ1):
            for y in range(VF + 1, VC):
                G.set(x, y, z, AIR)
    # flooded crawlway: hall doorway (west wall) -> moon pool under the vault floor
    for x in range(VX0, 39):
        for z in (23, 24):
            for y in range(FLOOR + 1, VF):
                G.b.pop((x, y, z), None)
    for z in (23, 24):
        G.b.pop((37, VF, z), None)
        G.b.pop((38, VF, z), None)
    for z in (22, 25):
        G.set(VX0, FLOOR + 4, z, SEA_LANTERN)                   # doorway lamps (hall side)
    G.set(VX0 - 1, FLOOR + 5, 23, DP)
    for (x, z) in ((36, 22), (36, 25), (39, 22), (39, 25)):
        G.set(x, VF, z, SEA_LANTERN)                             # moon-pool rim lights
    # vault furnishings (dry)
    for x in range(VX0 + 1, K1 - 1):
        for z in range(K0 + 2, VZ1):
            if (x + z) % 2 == 0 and (x, z) not in ((37, 23), (38, 23), (37, 24), (38, 24)):
                G.set(x, VF, z, mc('cut_copper'))
    for (x, z) in ((36, 22), (36, 25), (39, 22), (39, 25)):
        G.set(x, VF, z, SEA_LANTERN)
    for x in range(VX0 + 1, K1 - 1):
        for z in range(K0 + 2, VZ1):
            if x in (35, 41) and z in (21, 26):
                G.set(x, VC, z, SEA_LANTERN)
    # treasure dais against the east wall
    for z in range(21, 27):
        G.set(43, VF + 1, z, DP)
        G.set(42, VF + 1, z, stair('dark_prismarine', 0))
    place_chest(G, M, 43, VF + 2, 22, 'sea_vault', 'west')
    place_chest(G, M, 43, VF + 2, 25, 'sea_vault', 'west')
    for z in (23, 24):
        G.set(43, VF + 2, z, mc('copper_block'))
        G.set(43, VF + 3, z, mc('glowstone'))
    for (x, z) in ((40, 20), (40, 27)):
        G.set(x, VF + 1, z, mc('cut_copper'))
        G.set(x, VF + 2, z, slab('prismarine_brick'))
        G.set(x, VF + 1, z + (1 if z < 24 else -1), mc('copper_block'))
    for z in range(20, 29):
        if z not in (23, 24):
            G.set(34, VF + 1, z, mc('bookshelf'))
            G.set(34, VF + 2, z, mc('bookshelf') if z % 2 else mc('iron_bars'))
    for (x, z) in ((37, 21), (38, 26)):
        G.set(x, VC - 1, z, lantern(True))
    # ---- great hall: pillars (some fallen), central dais, coral, chests
    pillars = [(22, 22, 0), (28, 22, 2), (22, 29, 0), (28, 29, 1), (22, 36, 2), (28, 36, 0), (35, 36, 1), (41, 36, 0),
               (35, 32, 0), (41, 32, 2)]
    for (px, pz, state) in pillars:
        if state == 0:
            for y in range(FLOOR + 1, 19):
                for dx in (0, 1):
                    for dz in (0, 1):
                        G.set(px + dx, y, pz + dz, DP if y in (FLOOR + 1, 18) else (PB if y % 4 else P))
        elif state == 1:
            ruin_pillar(G, px, FLOOR + 1, pz, 11, rnd, w=2, broken=True)
        else:
            stub = rnd.randint(2, 3)
            for y in range(FLOOR + 1, FLOOR + 1 + stub):
                for dx in (0, 1):
                    for dz in (0, 1):
                        G.set(px + dx, y, pz + dz, PB)
            ddx, ddz = rnd.choice([(1, 0), (0, 1), (-1, 0)])
            for k in range(2, 9):                                  # the fallen shaft
                for s_ in (0, 1):
                    fx = px + ddx * k + (s_ if ddx == 0 else 0)
                    fz = pz + ddz * k + (s_ if ddz == 0 else 0)
                    if K0 + 2 <= fx <= K1 - 2 and K0 + 2 <= fz <= K1 - 2 and not (VX0 <= fx and fz <= VZ1):
                        G.set(fx, FLOOR + 1, fz, PB if k % 4 else DP)
                        if k % 3 == 0:
                            G.set(fx, FLOOR + 2, fz, PB)
    for x in range(29, 35):
        for z in range(31, 35):
            G.b.pop((x, FLOOR + 1, z), None)
    for x in range(30, 34):                                    # central dais under the spire
        for z in range(31, 35):
            G.set(x, FLOOR + 1, z, DP if x in (30, 33) or z in (31, 34) else SEA_LANTERN)
    for _ in range(14):
        x, z = rnd.randint(K0 + 3, K1 - 3), rnd.randint(K0 + 3, K1 - 3)
        if VX0 - 1 <= x and z <= VZ1 + 1 or G.get(x, FLOOR + 1, z) is not None:
            continue
        if rnd.random() < 0.5:
            coral_head(G, x, FLOOR + 1, z, rnd, r=1.2, h=rnd.randint(1, 3))
        else:
            coral_branch(G, x, FLOOR + 1, z, rnd, h=rnd.randint(3, 6))
    for (x, z, face) in ((K0 + 1, 26, 'east'), (25, K1 - 1, 'north'), (K1 - 1, 40, 'west')):
        for y in (FLOOR + 1, FLOOR + 2):
            G.b.pop((x, y, z), None)
        place_chest(G, M, x, FLOOR + 1, z, 'sea_rare', face)
    # clear the crawlway approach in the hall
    for x in range(29, VX0):
        for z in (23, 24):
            for y in range(FLOOR + 1, VF):
                G.b.pop((x, y, z), None)
    # ---- roof terrace, oculi, parapet, crown ruins and the spire
    for (ox, oz) in ((24, 31), (24, 38), (38, 39)):
        for x in (ox, ox + 1):
            for z in (oz, oz + 1):
                for y in range(19, TOP + 1):
                    G.b.pop((x, y, z), None)
    for x in range(K0, K1 + 1):
        for z in range(K0, K1 + 1):
            if (x in (K0, K1) or z in (K0, K1)) and (x + z) % 2 == 0 and fbm(74, x, z, 4) > -0.25:
                G.set(x, TOP + 1, z, PB)
    # crown: a ruined colonnade ring round the spire, above the surface
    C0, C1 = 23, 40
    for x in range(C0, C1 + 1):
        for z in range(C0, C1 + 1):
            if not (x in (C0, C1) or z in (C0, C1)):
                continue
            along = x if z in (C0, C1) else z
            if (along - C0) % 4 == 0:
                hh = 6 if fbm(77, x, z, 3) > -0.35 else rnd.randint(1, 3)
                for y in range(TOP + 1, TOP + 1 + hh):
                    G.set(x, y, z, DP if y in (TOP + 1, TOP + hh) else PB)
                if hh == 6:
                    G.set(x, TOP + 7, z, SEA_LANTERN if (along - C0) % 8 == 0 else DP)
            else:
                G.set(x, TOP + 1, z, PB if rnd.random() < 0.8 else P)
                k = (along - C0) % 4
                if fbm(78, x, z, 5) > -0.2:
                    G.set(x, TOP + 6 - (0 if k == 2 else 1) + (1 if k == 2 else 0), z, PB)
    # the ruined spire (a bite torn out of its south-east flank) with its beacon
    SX, SZ = 31, 31          # spire occupies SX-2..SX+3 at the base (even width)
    tiers = ((TOP + 1, TOP + 7, 3), (TOP + 8, TOP + 14, 2), (TOP + 15, TOP + 19, 1))
    for (lo, hi, r) in tiers:
        for y in range(lo, hi + 1):
            for dx in range(-r + 1, r + 1):
                for dz in range(-r + 1, r + 1):
                    x, z = SX + dx, SZ + dz
                    edge = dx in (-r + 1, r) or dz in (-r + 1, r)
                    corner = dx in (-r + 1, r) and dz in (-r + 1, r)
                    b = DP if corner or y == lo else PB
                    if edge and not corner and (y - lo) % 3 == 2:
                        b = SEA_LANTERN
                    if math.hypot(x - 34.5, z - 34.5) + abs(y - (TOP + 11)) * 0.7 < 4.2 + fbm(75, x, z + y, 2):
                        continue
                    G.set(x, y, z, b)
    for (x, z) in ((33, 37), (35, 36), (36, 34), (34, 38), (37, 37)):
        G.set(x, TOP + 1, z, rnd.choice([PB, DP, P]))
    for dx in (0, 1):
        for dz in (0, 1):
            G.set(SX + dx, TOP + 20, SZ + dz, SEA_LANTERN)
    G.set(SX, TOP + 21, SZ, DP)
    G.set(SX, TOP + 22, SZ, SEA_LANTERN)
    M['beacon'] = (SX, TOP + 22, SZ)
    # ---- coral on the courtyard, walls and terrace edges
    for _ in range(40):
        x, z = rnd.randint(5, 58), rnd.randint(5, 58)
        if K0 - 2 <= x <= K1 + 2 and K0 - 2 <= z <= K1 + 2:
            continue
        y = top_y(G, x, z, below=WATER - 3)
        if y < FLOOR - 1 or y > FLOOR + 3:
            continue
        r = rnd.random()
        if r < 0.45:
            coral_head(G, x, y + 1, z, rnd, r=rnd.uniform(1.0, 2.0), h=rnd.randint(1, 3))
        elif r < 0.8:
            coral_branch(G, x, y + 1, z, rnd, h=rnd.randint(3, 7))
        else:
            coral_fan(G, x, y + 1, z, rnd, w=rnd.randint(2, 3), h=rnd.randint(3, 4), axis=rnd.choice('xz'))
    for _ in range(30):                                          # coral crusting the keep walls
        side = rnd.choice(((K0 - 1, None), (K1 + 1, None), (None, K0 - 1), (None, K1 + 1)))
        y = rnd.randint(FLOOR + 1, 18)
        x = side[0] if side[0] is not None else rnd.randint(K0, K1)
        z = side[1] if side[1] is not None else rnd.randint(K0, K1)
        if G.get(x, y, z) is None:
            G.set(x, y, z, rnd.choice(CORALS))
            if rnd.random() < 0.5 and G.get(x, y + 1, z) is None:
                G.set(x, y + 1, z, rnd.choice(CORALS))
    for x in range(4, 60):                                       # sand drifts against the walls
        for z in range(4, 60):
            if G.get(x, FLOOR, z) is not None and G.get(x, FLOOR + 1, z) is None and fbm(76, x, z, 4) > 0.35:
                G.set(x, FLOOR + 1, z, mc('sand'))
    # ---- guardians in the hall, drowned in the courtyard
    for (x, y, z) in ((25, 12, 33), (38, 11, 40), (30, 14, 26), (31, 10, 39), (24, 15, 41), (40, 14, 33)):
        M['guards'].append((x, y, z, 'guardian'))
    for (x, z) in ((12, 30), (50, 21), (41, 51), (14, 47), (31, 50)):
        y = top_y(G, x, z, below=WATER) + 1
        M['guards'].append((x, y, z, 'drowned'))
    bleach(G)
    M['vault'] = (40, VF + 1, 24)
    return G, M


# ===================================================================== SCATTER: HARBOUR TOWNS
def shore_z(H, x, z0, step=1, level=SURF):
    """walk from z0 in `step` until the ground drops below `level`; returns that z"""
    z = z0
    while (x, z) in H and H[(x, z)] >= level:
        z += step
    return z


def build_harbor_town_0():
    """Saltmere: a fishing village round a little square with a well and a meeting bell,
    a pier with boats, fish racks and a market stall"""
    G = Grid((48, 40, 48))
    M = new_meta()
    rnd = random.Random(2201)

    def knoll(x, z, t):
        k = max(0.0, 1 - math.hypot(x - 38, z - 7) / 7.0)
        return int(k * 4.5 + fbm(9, x, z, 3)) if k > 0 else 0
    H = island_terrain(G, rnd, 24, 20, 20, 17, 23, land=23, beach=0.1, amp=0.14, rock=knoll,
                       inland=sandy_ground(29))
    L = 23
    for x in range(17, 32):
        for z in range(14, 25):
            if (x in (17, 31)) and (z in (14, 24)):
                continue
            edge = x in (17, 31) or z in (14, 24)
            G.set(x, L, z, mc('stone_bricks') if edge else rnd.choice([mc('cobblestone'), mc('gravel'),
                                                                        mc('cobblestone'), mc('andesite')]))
    well(G, 21, 19, L, rnd)
    G.set(27, L + 1, 19, mc('chiseled_stone_bricks'))
    G.set(27, L + 2, 19, BELL)
    M['bell'] = (27, L + 2, 19)
    for (x, z) in ((18, 15), (30, 15), (18, 23), (30, 23)):
        lamp_post(G, x, L + 1, z)
    hs = [house(G, M, 8, 13, L, 7, 6, 'E', rnd, wood='spruce', roof='dark_oak', role='home', chimney=True,
                villager='farmer'),
          house(G, M, 18, 5, L, 7, 6, 'S', rnd, wood='oak', roof='prismarine_bricks', ridge='v', role='home',
                villager='shepherd'),
          house(G, M, 33, 14, L, 7, 6, 'W', rnd, wood='dark_oak', roof='sandstone', role='librarian',
                villager='cleric', found=mc('stone_bricks')),
          house(G, M, 31, 26, L, 5, 5, 'S', rnd, wood='spruce', roof='spruce', ridge='v', role='fisher',
                loot='sea_common', villager='fisherman'),
          house(G, M, 9, 23, L, 7, 5, 'S', rnd, wood='birch', roof='dark_prismarine', role='fletcher',
                villager='fletcher', chimney=True)]
    for h_ in hs:
        dx_, _, dz_ = h_['door']
        path_line(G, H, [(dx_, dz_), (24 if abs(dx_ - 24) > 6 else dx_, dz_), (24, 19)], rnd)
    stall(G, M, 18, 26, L, 'E', rnd, ('red_wool', 'white_wool'), villager='butcher')
    zs = shore_z(H, 23, 25)
    dock(G, 23, zs - 1, 24, 46, rnd, tip='S')
    path_line(G, H, [(24, 25), (24, zs - 1)], rnd, width=2)
    rowboat(G, 26, 40, 'x', rnd, wood='oak')
    rowboat(G, 15, 41, 'x', rnd, wood='spruce', sail=True)
    fish_rack(G, 26, zs - 3, L, 'x', 4)
    barrels(G, [(21, zs - 2), (20, zs - 2), (20, zs - 3)], L + 1, rnd)
    place_chest(G, M, 21, L + 1, zs - 3, 'sea_common', 'east')
    campfire_ring(G, 13, 31, H.get((13, 31), L) if H.get((13, 31), 0) >= SURF else L)
    return G, M


def build_harbor_town_1():
    """Driftmoor: a stilt village on a boardwalk plaza between two rocky islets"""
    G = Grid((48, 40, 48))
    M = new_meta()
    rnd = random.Random(2301)

    def knoll_w(x, z, t):
        return int(max(0.0, t - 0.45) * 7 + fbm(4, x, z, 3)) if t > 0.45 else 0
    H = island_terrain(G, rnd, 9, 10, 8, 7, 51, land=23, beach=0.18, amp=0.2, rock=knoll_w,
                       inland=sandy_ground(52))
    island_terrain(G, rnd, 39, 37, 7, 6, 53, land=23, beach=0.2, amp=0.2, rock=knoll_w,
                   inland=sandy_ground(54), H=H)
    D = SURF
    dock(G, 17, 17, 31, 28, rnd, lattice=True, every=4)
    G.set(24, D + 1, 22, log('stripped_spruce_log'))
    G.set(24, D + 2, 22, BELL)
    M['bell'] = (24, D + 2, 22)
    for (x, z) in ((17, 17), (31, 17), (17, 28), (31, 28)):
        lamp_post(G, x, D + 1, z)
    dock(G, 12, 21, 16, 22, rnd, tip=None)                          # to the west islet
    dock(G, 32, 26, 35, 27, rnd)                                     # to the east islet
    dock(G, 34, 28, 35, 31, rnd)
    dock(G, 23, 29, 24, 46, rnd, tip='S')                            # fishing pier
    hs = [house(G, M, 18, 7, D, 7, 6, 'S', rnd, wood='spruce', roof='dark_oak', role='fisher', stilts=True,
                loot='sea_common', villager='fisherman'),
          house(G, M, 27, 8, D, 7, 5, 'S', rnd, wood='oak', roof='prismarine_bricks', ridge='v', role='home',
                stilts=True, villager='leatherworker'),
          house(G, M, 34, 17, D, 7, 6, 'W', rnd, wood='dark_oak', roof='spruce', role='smith', stilts=True,
                villager='armorer'),
          house(G, M, 4, 4, 23, 7, 6, 'S', rnd, wood='birch', roof='dark_prismarine', role='librarian',
                chimney=True, villager='librarian')]
    for (x0, x1, z0, z1) in ((20, 22, 13, 16), (29, 31, 13, 16), (32, 33, 19, 21)):
        dock(G, x0, z0, x1, z1, rnd, lamps=False)
    path_line(G, H, [(7, 11), (7, 14), (12, 21)], rnd)
    stall(G, M, 18, 23, D, 'E', rnd, ('blue_wool', 'white_wool'), villager='weaponsmith',
          goods=[BARREL, mc('smithing_table')])
    barrels(G, [(29, 26), (30, 26), (30, 25)], D + 1, rnd)
    place_chest(G, M, 29, D + 1, 25, 'sea_common', 'west')
    fish_rack(G, 25, 33, D, 'z', 5)
    fish_rack(G, 22, 38, D, 'z', 4)
    rowboat(G, 26, 41, 'z', rnd, wood='spruce')
    rowboat(G, 13, 31, 'x', rnd, wood='oak', sail=True)
    # lookout hut on the east islet
    house(G, M, 37, 33, 23, 5, 5, 'N', rnd, wood='spruce', roof='spruce', ridge='v', role='home', h=4)
    stand(G, M, 24, D + 1, 45, 'villagers', 'fisherman')
    return G, M


def build_fishing_islet():
    """a tiny sandy islet: one fisherman's hut, a jetty, a rowboat, a campfire and a drying rack"""
    G = Grid((32, 34, 32))
    M = new_meta()
    rnd = random.Random(2401)
    H = island_terrain(G, rnd, 15, 12, 9, 8, 61, land=23, beach=0.22, amp=0.18, inland=sandy_ground(62))
    house(G, M, 12, 6, 23, 5, 5, 'S', rnd, wood='spruce', roof='spruce', ridge='v', role='fisher', loot='sea_common')
    zs = shore_z(H, 15, 13)
    dock(G, 14, zs - 1, 15, zs + 8, rnd, tip='S')
    path_line(G, H, [(14, 11), (14, zs - 1)], rnd)
    rowboat(G, 17, zs + 2, 'z', rnd, wood='oak')
    cx_, cz_ = 9, 13
    campfire_ring(G, cx_, cz_, H.get((cx_, cz_), 23))
    fish_rack(G, 18, 10, 23, 'x', 4)
    barrels(G, [(11, 12), (10, 11)], H.get((11, 12), 23) + 1, rnd)
    stand(G, M, 15, SURF + 1, zs + 7, 'villagers', 'fisherman')
    return G, M


# ===================================================================== SCATTER: ROCKS AND LIGHTS
def rock_stack(G, rnd, cx, cz, R, top, seed, lean=(0.0, 0.0), taper=0.45, ledges=3, M=None):
    """a natural sea stack from the seabed: tidal moss band, guano-streaked top, nesting ledges"""
    nests = []
    for y in range(0, top + 1):
        f = y / top
        r = R * (1 - taper * f ** 1.6)
        ox, oz = cx + lean[0] * f, cz + lean[1] * f
        for x in range(int(ox - R - 3), int(ox + R + 4)):
            for z in range(int(oz - R - 3), int(oz + R + 4)):
                d = math.hypot(x - ox, z - oz) + 1.7 * fbm(seed, x + y * 7.3, z - y * 3.1, 3.5)
                if d >= r:
                    continue
                if y > top - 2 and d > r - 1.5 and rnd.random() < 0.5:
                    continue
                b = strata(x, y, z, seed, rnd, guano=max(0.0, (f - 0.55)) * 0.9 if y > 23 else 0.0)
                G.set(x, y, z, b)
    for i in range(ledges):
        y = 25 + int((top - 27) * (i + 0.5) / ledges)
        a = rnd.uniform(0, math.tau)
        f = y / top
        r = R * (1 - taper * f ** 1.6)
        ox, oz = cx + lean[0] * f, cz + lean[1] * f
        lx, lz = int(round(ox + math.cos(a) * (r + 0.5))), int(round(oz + math.sin(a) * (r + 0.5)))
        for dx in range(-2, 3):
            for dz in range(-2, 3):
                if abs(dx) + abs(dz) <= 3:
                    G.set(lx + dx, y, lz + dz, mc('calcite') if rnd.random() < 0.5 else mc('andesite'))
                    for k in (1, 2, 3):
                        if not is_solid(G.get(lx + dx, y + k, lz + dz)) or k == 1:
                            pass
        for (dx, dz) in ((-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0)):
            G.set(lx + dx, y + 1, lz + dz, slab('spruce'))
            G.set(lx + dx, y + 2, lz + dz, AIR)
        G.set(lx, y + 1, lz, mc('white_wool'))
        G.set(lx, y + 2, lz, AIR)
        nests.append((lx, y + 1, lz))
    return nests


def seabed_coral(G, rnd, cx, cz, R0, R1, n, ymax=WATER - 2):
    """coral heads, branches and fans on the seabed in a ring round (cx, cz)"""
    sx, _, sz = G.size
    for _ in range(n):
        a, r = rnd.uniform(0, math.tau), rnd.uniform(R0, R1)
        x, z = int(cx + math.cos(a) * r), int(cz + math.sin(a) * r)
        if not (1 <= x < sx - 1 and 1 <= z < sz - 1):
            continue
        y = top_y(G, x, z, below=ymax - 3)
        y = max(y, SEABED) + 1
        k = rnd.random()
        if k < 0.45:
            coral_head(G, x, y, z, rnd, r=rnd.uniform(0.8, 1.8), h=rnd.randint(1, 3))
        elif k < 0.8:
            coral_branch(G, x, y, z, rnd, h=min(ymax - y, rnd.randint(2, 6)))
        else:
            coral_fan(G, x, y, z, rnd, w=rnd.randint(1, 3), h=min(ymax - y, rnd.randint(2, 4)), axis=rnd.choice('xz'))


def build_lighthouse_rock():
    """a rocky sea stack crowned by a lighthouse; a landing jetty and a stair cut into the rock"""
    G = Grid((24, 56, 24))
    M = new_meta()
    rnd = random.Random(2501)
    cx, cz, TOP = 12, 10, 28
    for x in range(24):
        for z in range(24):
            d = math.hypot(x - cx, (z - cz) * 1.05) + 1.2 * fbm(81, x, z, 4)
            if d < 6.6:
                h = TOP + (1 if d > 5.6 and fbm(83, x, z, 2) > 0.3 else 0)
            elif d < 11.8:
                h = int(TOP - (d - 6.6) ** 1.25 * 3.4 + 3.0 * fbm(84, x, z, 2.5))
            else:
                continue
            h = edge_cap(G, x, z, h)
            if h <= SEABED:
                continue
            for y in range(0, h + 1):
                if y == h and h == TOP:
                    b = rock_mat(rnd, mossy=0.15, calcite=0.25)
                else:
                    b = strata(x, y, z, 82, rnd, guano=0.06 if y > 24 else 0.0)
                G.set(x, y, z, b)
    # landing jetty + a stair flight cut into the rock face
    dock(G, 11, 20, 12, 23, rnd, tip='S')
    for k in range(TOP - SURF):
        z, y = 19 - k, SURF + 1 + k
        for x in (11, 12):
            G.set(x, y, z, stair('stone_brick', 3))
            foundation(G, x, z, y - 1, mc('cobblestone'))
            for hy in (1, 2, 3):
                G.set(x, y + hy, z, AIR)
        for x in (10, 13):
            if not is_solid(G.get(x, y, z)):
                G.set(x, y, z, mc('cobblestone'))
                foundation(G, x, z, y - 1, mc('cobblestone'))
            G.set(x, y + 1, z, mc('spruce_fence') if k % 2 == 0 else G.get(x, y + 1, z) or mc('spruce_fence'))
            G.set(x, y + 2, z, AIR)
    lamp_post(G, 13, SURF + 1, 23)
    beacon, ch = lighthouse(G, M, 12, 8, TOP + 1, TOP + 15, rnd, door='S', loot='sea_rare',
                            bands=(mc('calcite'), mc('red_wool')))
    M['beacon'] = beacon
    for x in (11, 12):                                       # walk from the stair head to the door
        for z in (13, 14):
            G.set(x, TOP + 1, z, AIR) if G.get(x, TOP + 1, z) == mc('spruce_fence') else None
    seabed_coral(G, rnd, cx, cz, 9, 12, 22)
    bleach(G)
    return G, M


def build_sea_stack_0():
    """a single tall sea stack with nesting ledges and coral round its foot"""
    G = Grid((24, 46, 24))
    rnd = random.Random(2601)
    nests = rock_stack(G, rnd, 12, 12, 6.2, 40, 91, lean=(1.5, -1.0), ledges=4)
    seabed_coral(G, rnd, 12, 12, 6, 11, 26)
    bleach(G)
    return G, {'nests': nests}


def build_sea_stack_1():
    """twin sea stacks joined by a natural rock arch"""
    G = Grid((24, 40, 24))
    rnd = random.Random(2701)
    rock_stack(G, rnd, 6, 17, 4.6, 34, 92, lean=(0.5, -0.5), ledges=2, taper=0.3)
    rock_stack(G, rnd, 17, 6, 4.0, 29, 93, lean=(-0.3, 0.3), ledges=1, taper=0.3)
    for i in range(0, 25):
        t = i / 24
        x = 6.5 + (16.7 - 6.5) * t
        z = 16.7 + (6.5 - 16.7) * t
        y = 25 + int(round(3.5 * math.sin(math.pi * t)))
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1):
                for dy in (0, 1):
                    if abs(dx) + abs(dz) + dy <= 2:
                        G.set(int(round(x)) + dx, y + dy, int(round(z)) + dz,
                              strata(int(x), y + dy, int(z), 94, rnd, guano=0.25 if dy else 0.0))
    seabed_coral(G, rnd, 11, 12, 4, 11, 24)
    bleach(G)
    return G, {}


# ===================================================================== SCATTER: SEABED PIECES
def sand_mound(G, rnd, cx, cz, rx, rz, hmax, seed, top=None):
    """a low sandbank on the seabed; returns its heightmap"""
    H = {}
    sx, _, sz = G.size
    for x in range(sx):
        for z in range(sz):
            d = math.hypot((x - cx) / rx, (z - cz) / rz) * (1 + 0.18 * fbm(seed, x, z, 7))
            if d >= 1:
                continue
            h = edge_cap(G, x, z, SEABED + 1 + int((hmax - SEABED - 1) * (1 - d) ** 0.7 + 0.8 * fbm(seed + 1, x, z, 4)))
            if h <= SEABED:
                continue
            tb = top(x, z, h) if top else (mc('sand') if fbm(seed + 2, x, z, 6) > -0.3 else mc('gravel'))
            for y in range(0, h + 1):
                G.set(x, y, z, tb if y == h else (mc('sandstone') if y >= h - 2 else strata(x, y, z, seed, rnd)))
            H[(x, z)] = h
    return H


def build_sunken_ruin_0():
    """a drowned stone colonnade: a half-buried temple floor, toppled columns, a broken arch and a
    roofless cella with a chest, all overgrown with coral"""
    G = Grid((32, 20, 32))
    M = new_meta()
    rnd = random.Random(2801)
    H = sand_mound(G, rnd, 16, 16, 15, 13, 6, 101)
    SB = [mc('stone_bricks'), mc('mossy_stone_bricks'), mc('mossy_stone_bricks'), mc('cracked_stone_bricks')]
    F = 6
    for x in range(6, 27):
        for z in range(10, 22):
            if fbm(102, x, z, 3) < -0.45:
                continue
            for y in range(0, F + 1):
                if y >= F - 1:
                    G.set(x, y, z, rnd.choice(SB) if not (x in (6, 26) or z in (10, 21)) else mc('chiseled_stone_bricks')
                          if (x + z) % 4 == 0 else rnd.choice(SB))
                elif G.get(x, y, z) is None:
                    G.set(x, y, z, mc('cobblestone'))
    cols = [(x, z) for x in range(7, 26, 3) for z in (11, 20)]
    for i, (x, z) in enumerate(cols):
        h = [11, 4, 8, 2, 12, 6, 3, 9, 1, 7, 10, 5, 3, 8][i % 14]
        for k in range(1, h + 1):
            G.set(x, F + k, z, mc('stone_bricks') if k % 3 else mc('mossy_stone_bricks'))
        if h >= 8:
            G.set(x, F + h + 1, z, mc('chiseled_stone_bricks'))
            if h >= 10:
                G.set(x + 1, F + h + 1, z, mc('stone_bricks'))
                G.set(x - 1, F + h + 1, z, mc('stone_bricks'))
    for k in range(7):                                     # a toppled column across the floor
        G.set(14 + (k // 3), F + 1, 13 + k, mc('stone_bricks') if k % 3 else mc('chiseled_stone_bricks'))
    for x in range(7, 10):                                 # broken entrance arch (west)
        pass
    for z in (13, 18):
        for k in range(1, 10):
            G.set(7, F + k, z, rnd.choice(SB))
    for z in range(13, 17):
        G.set(7, F + 10 + (1 if z in (15, 16) else 0), z, mc('stone_bricks'))
    # roofless cella with the chest
    for x in range(19, 25):
        for z in range(13, 19):
            if x in (19, 24) or z in (13, 18):
                top = F + 2 + int(3 * (fbm(103, x, z, 2) + 1))
                if x == 19 and z in (15, 16):
                    continue                               # doorway
                for y in range(F + 1, top):
                    G.set(x, y, z, rnd.choice(SB))
    G.set(22, F + 1, 16, mc('chiseled_stone_bricks'))
    place_chest(G, M, 22, F + 2, 16, 'sea_common', 'west')
    G.set(23, F + 1, 14, 'reef_stone_glow')
    G.set(23, F + 1, 17, SEA_LANTERN)
    for _ in range(26):
        x, z = rnd.randint(3, 28), rnd.randint(3, 28)
        y = top_y(G, x, z, below=17) + 1
        if y > 14 or y <= SEABED:
            continue
        r = rnd.random()
        if r < 0.5:
            coral_head(G, x, y, z, rnd, r=rnd.uniform(0.8, 1.5), h=rnd.randint(1, 2))
        elif r < 0.85:
            coral_branch(G, x, y, z, rnd, h=min(18 - y, rnd.randint(2, 5)))
        else:
            coral_fan(G, x, y, z, rnd, w=2, h=3, axis=rnd.choice('xz'))
    for (x, z) in cols:                                     # coral crowns on the stumps
        y = top_y(G, x, z, below=17)
        if y < 16 and rnd.random() < 0.6:
            G.set(x, y + 1, z, rnd.choice(CORALS))
    bleach(G)
    M['guards'].append((12, F + 1, 16, 'drowned'))
    return G, M


def build_sunken_ruin_1():
    """an ocean ruin: a prismarine shrine with a half-fallen dome on a sandbank, broken pillars at its
    door, scattered blocks, coral, a chest inside and another half-buried in the sand"""
    G = Grid((32, 20, 32))
    M = new_meta()
    rnd = random.Random(2901)
    H = sand_mound(G, rnd, 16, 15, 14, 14, 5, 111)
    PB, P, DP = mc('prismarine_bricks'), mc('prismarine'), mc('dark_prismarine')
    cx, cz, F = 16, 15, 5
    for x in range(cx - 8, cx + 9):
        for z in range(cz - 8, cz + 9):
            d = math.hypot(x - cx, z - cz)
            if d < 7.6:
                for y in range(0, F + 1):
                    G.set(x, y, z, (DP if d > 6.5 else PB) if y == F else (G.get(x, y, z) or mc('sandstone')))
    for x in range(cx - 8, cx + 9):
        for z in range(cz - 8, cz + 9):
            for y in range(F + 1, 19):
                d3 = math.sqrt((x - cx) ** 2 + (z - cz) ** 2 + (max(0, y - 10) * 1.0) ** 2)
                d2 = math.hypot(x - cx, z - cz)
                shell = (6.4 <= d2 < 7.5 and y <= 10) or (y > 10 and 6.4 <= d3 < 7.5)
                if not shell:
                    continue
                if (x - cx) + (z - cz) * 0.4 > 1.5 and y > 8 + 2 * fbm(112, x, z, 2):
                    continue                               # the collapsed side
                if y > 16:
                    continue
                b = DP if y in (F + 1, 10) else (P if rnd.random() < 0.3 else PB)
                G.set(x, y, z, b)
    for y in range(F + 1, F + 5):                           # doorway (south) + windows
        for x in (cx - 1, cx, cx + 1):
            for z in range(cz + 6, cz + 8):
                G.b.pop((x, y, z), None)
    for (x, z) in ((cx - 7, cz), (cx + 7, cz - 1), (cx, cz - 7)):
        for y in (F + 3, F + 4):
            G.b.pop((x, y, z), None)
    for y in range(F + 1, F + 3):
        G.set(cx, y, cz - 4, DP)
    place_chest(G, M, cx, F + 3, cz - 4, 'sea_rare', 'south')
    G.set(cx - 1, F + 1, cz - 4, SEA_LANTERN)
    G.set(cx + 1, F + 1, cz - 4, SEA_LANTERN)
    G.set(cx, 15, cz, SEA_LANTERN)
    for (px, pz, h) in ((cx - 3, cz + 9, 7), (cx + 3, cz + 9, 4)):
        ruin_pillar(G, px, F + 1 - (1 if H.get((px, pz), F) < F else 0), pz, h, rnd, broken=(h < 6),
                    cap=SEA_LANTERN if h >= 6 else None)
        foundation(G, px, pz, F, mc('sandstone'))
    for _ in range(14):                                     # tumbled blocks
        x, z = rnd.randint(cx + 2, cx + 12), rnd.randint(cz - 6, cz + 10)
        if 2 <= x < 30 and 2 <= z < 30 and math.hypot(x - cx, z - cz) > 7.6:
            y = top_y(G, x, z, below=12) + 1
            G.set(x, y, z, rnd.choice([PB, P, DP]))
    x, z = 7, 24                                            # half-buried chest by a broken wall
    for k in range(4):
        G.set(x + k, F, z - 1, PB)
        G.set(x + k, F + 1, z - 1, rnd.choice([PB, P]) if k < 3 else DP)
    y = top_y(G, x + 1, z, below=12) + 1
    place_chest(G, M, x + 1, y, z, 'sea_common', 'south')
    G.set(x, y, z, mc('sand'))
    G.set(x + 2, y, z, mc('sand'))
    for _ in range(24):
        x, z = rnd.randint(3, 28), rnd.randint(3, 28)
        if math.hypot(x - cx, z - cz) < 8.2:
            continue
        y = top_y(G, x, z, below=14) + 1
        if y <= SEABED or y > 12:
            continue
        r = rnd.random()
        if r < 0.45:
            coral_head(G, x, y, z, rnd, r=rnd.uniform(0.8, 1.6), h=rnd.randint(1, 3))
        elif r < 0.8:
            coral_branch(G, x, y, z, rnd, h=rnd.randint(2, 5))
        else:
            coral_fan(G, x, y, z, rnd, w=rnd.randint(1, 2), h=3, axis=rnd.choice('xz'))
    bleach(G)
    M['guards'] += [(cx + 5, F + 2, cz + 9, 'drowned'), (cx, F + 2, cz, 'drowned')]
    return G, M


def build_coral_reef_0():
    """a coral garden on a raised sandbank: brain domes, tube and horn thickets, fire fans, glowing
    anemone rocks and a few sea lanterns"""
    G = Grid((40, 20, 40))
    rnd = random.Random(3001)
    H = sand_mound(G, rnd, 20, 20, 18, 15, 9, 121)
    cells = sorted(H)
    rnd.shuffle(cells)
    taken = set()
    n = 0
    for (x, z) in cells:
        if n >= 70:
            break
        if any((x + dx, z + dz) in taken for dx in range(-2, 3) for dz in range(-2, 3)):
            continue
        y = H[(x, z)] + 1
        k = rnd.random()
        if k < 0.32:
            coral_head(G, x, y, z, rnd, r=rnd.uniform(1.0, 2.2), h=rnd.randint(2, 4),
                       pal=[mc('brain_coral_block'), mc('bubble_coral_block'), mc('brain_coral_block')])
        elif k < 0.62:
            coral_branch(G, x, y, z, rnd, h=rnd.randint(3, 7),
                         pal=[mc('tube_coral_block'), mc('horn_coral_block'), mc('fire_coral_block')])
        elif k < 0.82:
            coral_fan(G, x, y, z, rnd, w=rnd.randint(2, 3), h=rnd.randint(3, 5), axis=rnd.choice('xz'),
                      pal=[mc('fire_coral_block'), mc('horn_coral_block'), mc('bubble_coral_block')])
        elif k < 0.92:
            for dx in range(-1, 2):
                for dz in range(-1, 2):
                    if abs(dx) + abs(dz) < 2 or rnd.random() < 0.4:
                        G.set(x + dx, y, z + dz, 'reef_stone_glow' if rnd.random() < 0.4 else 'reef_stone')
            G.set(x, y + 1, z, 'reef_stone')
        else:
            G.set(x, y, z, SEA_LANTERN)
        taken.add((x, z))
        n += 1
    for (x, z) in cells[:40]:
        if (x, z) not in taken and G.get(x, H[(x, z)] + 1, z) is None:
            G.set(x, H[(x, z)], z, rnd.choice(CORALS + ['reef_stone_glow']))
    for (x, y, z), b in list(G.b.items()):
        if y > 18:
            del G.b[(x, y, z)]
    bleach(G)
    return G, {}


def build_coral_reef_1():
    """a horseshoe reef wall crusted with coral round a sandy clearing, where a ring of sea lanterns
    circles one giant brain-coral dome"""
    G = Grid((40, 20, 40))
    rnd = random.Random(3011)
    H = sand_mound(G, rnd, 20, 20, 18, 18, 6, 131)
    cx, cz = 20, 20
    for x in range(40):
        for z in range(40):
            a = math.degrees(math.atan2(z - cz, x - cx))
            if abs(a) < 38:
                continue                                   # the open side (east)
            d = math.hypot(x - cx, z - cz) + 1.5 * fbm(132, x, z, 4)
            if 11 <= d <= 16:
                k = 1 - abs(d - 13.5) / 2.5
                base = H.get((x, z), SEABED)
                top = edge_cap(G, x, z, base + int(2 + 7 * k + 2 * fbm(133, x, z, 3)))
                for y in range(0, top + 1):
                    G.set(x, y, z, strata(x, y, z, 134, rnd, tidal=False) if y < top else 'reef_stone')
                H[(x, z)] = top
    for (x, z), h in H.items():
        d = math.hypot(x - cx, z - cz)
        if 10 <= d <= 17 and rnd.random() < 0.45:
            G.set(x, h + 1, z, rnd.choice(CORALS))
            if rnd.random() < 0.4:
                G.set(x, h + 2, z, rnd.choice(CORALS))
        elif d < 9 and rnd.random() < 0.05:
            coral_branch(G, x, h + 1, z, rnd, h=rnd.randint(2, 4))
    for i in range(12):
        a = i / 12 * math.tau
        x, z = int(round(cx + 6 * math.cos(a))), int(round(cz + 6 * math.sin(a)))
        G.set(x, H.get((x, z), SEABED) + 1, z, SEA_LANTERN)
    hy = H.get((cx, cz), SEABED) + 1
    for x in range(cx - 4, cx + 5):
        for z in range(cz - 4, cz + 5):
            for y in range(hy, hy + 5):
                if (x - cx) ** 2 + (z - cz) ** 2 + ((y - hy) * 1.3) ** 2 <= 12.5:
                    G.set(x, y, z, mc('brain_coral_block'))
    for _ in range(18):
        a, r = rnd.uniform(0, math.tau), rnd.uniform(16.5, 19)
        x, z = int(cx + r * math.cos(a)), int(cz + r * math.sin(a))
        if (x, z) in H:
            coral_fan(G, x, H[(x, z)] + 1, z, rnd, w=rnd.randint(1, 2), h=rnd.randint(2, 4), axis=rnd.choice('xz'))
    for (x, y, z), b in list(G.b.items()):
        if y > 18:
            del G.b[(x, y, z)]
    bleach(G)
    return G, {}


def build_shipwreck():
    """a merchant ship lying on the seabed, rolled onto her side and down at the bow, her mainmast
    snapped and fallen beside her and a hole stove in her port bilge; a chest in the captain's cabin
    and another in the hold"""
    G = Grid((40, 20, 24))
    M = new_meta()
    rnd = random.Random(3101)
    L, B, DECK = 32, 4.6, 6.0
    th, ph = math.radians(24), math.radians(5)
    X0, Z0 = 4, 9

    def hw(u, w):
        t = u / (L - 1)
        prof = 1.0
        if t < 0.14:
            prof = 0.78 + t / 0.14 * 0.22
        if t > 0.66:
            prof = math.sqrt(max(0.0, 1 - ((t - 0.66) / 0.34) ** 2))
        sec = max(0.0, min(1.0, w / DECK)) ** 0.45 if w < DECK else 1.0
        return max(0.45, B * prof * sec) if w >= 0 else -1

    def ship(u, v, w):
        """block at ship coordinates (u int, v/w float) or None"""
        if not (0 <= u < L) or w < -0.5:
            return None
        h = hw(u, w)
        av = abs(v)
        castle = u <= 7
        fore = u >= L - 8
        if w < DECK + 1:
            if av > h + 0.5:
                return None
            if w < 0.5 and av < 0.8:
                return log('dark_oak_log', 'x')
            edge = av > h - 0.75 or w < 0.6 or u == 0 or hw(u + 1, w) < av
            if DECK <= w < DECK + 1:
                if (10 <= u <= 12 and av < 1.3) or (19 <= u <= 22 and 0.4 < v < 3.0 and (u + int(v)) % 3):
                    return None                                 # open hatch / broken deck
                return mc('spruce_planks') if not edge else mc('oak_planks')
            if edge:
                if 1.6 < w < 4.2 and v < 0 and math.hypot(u - 20, w - 2.8) < 2.6:
                    return None                                 # stove-in planking
                return mc('dark_oak_planks') if w < 2.5 else mc('spruce_planks')
            return None
        top_h = hw(u, DECK)
        if av > top_h + 0.5:
            return None
        rim = av > top_h - 0.75 or u == 0
        if castle and w < DECK + 4:
            if w >= DECK + 3:
                return mc('dark_oak_planks')                       # quarterdeck over the cabin
            if rim or u == 7:
                if DECK + 1.5 < w < DECK + 2.5 and u in (2, 4) and rim:
                    return None                                 # cabin windows
                if u == 7 and av < 0.8 and w < DECK + 3:
                    return None                                 # cabin door
                return mc('spruce_planks')
            return None
        if fore and w < DECK + 2:
            if w >= DECK + 1:
                return mc('spruce_planks')                         # forecastle deck
            return mc('oak_planks') if rim else None
        if w < DECK + 2 and rim:
            return mc('oak_planks')                                # gunwale
        if (u == 15 and av < 0.5 and w < DECK + 8) or (u == 24 and av < 0.5 and w < DECK + 3):
            return log('oak_log')                                  # mast stumps (stand upright here)
        return None
    tmp = {}
    for x in range(40):
        u = x - X0
        if not (0 <= u < L):
            continue
        for y in range(-6, 30):
            for z in range(24):
                yp = y + (u - L / 2) * math.tan(ph)
                zp = z - Z0
                v = zp * math.cos(th) - yp * math.sin(th)
                w = zp * math.sin(th) + yp * math.cos(th)
                b = ship(u, v, w)
                if b:
                    tmp[(x, y, z)] = b
    low = min(y for (_, y, _) in tmp)
    shift = 2 - low
    for (x, y, z), b in tmp.items():
        if 0 <= y + shift <= 19:
            G.set(x, y + shift, z, b)
    # the snapped mainmast and its sail lying on the seabed beside her
    for k in range(16):
        G.set(9 + k, SEABED + 1, 20, log('oak_log', 'x'))
    for k in range(4, 12):
        for dz in (21, 22):
            if rnd.random() < 0.75:
                G.set(9 + k, SEABED + 1, dz, mc('white_wool'))
    G.set(26, SEABED + 1, 19, log('oak_log', 'x'))
    # sand piled against the low side
    for x in range(X0, X0 + L):
        for z in range(24):
            if G.get(x, SEABED + 1, z) is None and fbm(141, x, z, 4) > 0.1 and \
                    any(G.get(x + dx, SEABED + 1, z + dz) for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                G.set(x, SEABED + 1, z, mc('sand'))

    def to_world(u, v, w):
        yp = v * math.sin(th) + w * math.cos(th)
        zp = v * math.cos(th) + w * math.sin(th)
        zp = v * math.cos(th) + w * math.sin(th)
        yp = w * math.cos(th) - v * math.sin(th)
        return (X0 + u, int(round(yp - (u - L / 2) * math.tan(ph))) + shift, int(round(Z0 + zp)))
    for (u, v, w, loot, face) in ((3, 0.0, DECK + 1, 'sea_rare', 'east'), (18, -1.0, 1.6, 'sea_common', 'north')):
        x, y, z = to_world(u, v, w)
        G.b.pop((x, y + 1, z), None)
        place_chest(G, M, x, y, z, loot, face)
    G.set(X0 + 2, to_world(2, 0, DECK + 2.6)[1], to_world(2, 0, DECK + 2.6)[2], mc('glowstone'))
    for _ in range(10):
        x, z = rnd.randint(2, 37), rnd.randint(1, 22)
        y = top_y(G, x, z, below=15)
        if y >= SEABED and not is_solid(G.get(x, y + 1, z)):
            G.set(x, y + 1, z, rnd.choice(CORALS))
    bleach(G)
    M['guards'] += [(20, 6, 6, 'drowned'), (30, 5, 18, 'drowned')]
    return G, M


# ===================================================================== ASSEMBLY
SCATTER = [
    ('harbor_town_0', 3, 'surface'),
    ('harbor_town_1', 3, 'surface'),
    ('fishing_islet', 5, 'surface'),
    ('lighthouse_rock', 3, 'surface'),
    ('sea_stack_0', 4, 'surface'),
    ('sea_stack_1', 3, 'surface'),
    ('sunken_ruin_0', 4, 'seabed'),
    ('sunken_ruin_1', 4, 'seabed'),
    ('coral_reef_0', 5, 'seabed'),
    ('coral_reef_1', 4, 'seabed'),
    ('shipwreck', 3, 'seabed'),
]
META_KEYS = ('chests', 'villagers', 'npcs', 'guards', 'spot', 'altar', 'beacon', 'vents')


def build_sea_structures():
    """returns (S, META, SCATTER): S name -> Grid, META name -> spots (local coords), SCATTER entries"""
    import sea4
    S, META = {}, {}

    def add(name, G, M):
        S[name] = G
        META[name] = {k: M[k] for k in META_KEYS if k in M and M[k] not in ([], None)}
    add('tide_arrival', *build_tide_arrival())
    tiles, tm = build_reef_arena()
    for name in tiles:
        add(name, tiles[name], tm[name])
    add('sunken_citadel', *build_sunken_citadel())
    for name, *_ in SCATTER:
        add(name, *globals()['build_' + name]())
    sea4.add_v4(S, META, add)
    return S, META, list(SCATTER) + list(sea4.SCATTER4)


def write_previews(S, META, outdir):
    """one contact sheet per structure (the arena as one 128x128 sheet) + an overview sheet"""
    from PIL import Image, ImageDraw
    os.makedirs(outdir, exist_ok=True)
    paths = []
    cuts = {'tide_arrival': 26, 'harbor_town_0': 26, 'harbor_town_1': 25, 'fishing_islet': 26, 'sunken_citadel': 15,
            'lighthouse_rock': 45, 'shipwreck': 9, 'sunken_ruin_1': 10}
    for name, G in S.items():
        if name.startswith('reef_arena'):
            continue
        paths.append(contact(name, G, META.get(name, {}), os.path.join(outdir, f'sea_structs_{name}.png'),
                             cut=cuts.get(name)))
    C = Grid((128, S['reef_arena_nw'].size[1], 128))
    cm = {'chests': [], 'villagers': [], 'guards': []}
    for name, (ox, oz) in ARENA_TILES.items():
        for (x, y, z), b in S[name].b.items():
            C.b[(x + ox, y, z + oz)] = b
        if 'altar' in META.get(name, {}):
            x, y, z = META[name]['altar']
            cm['altar'] = (x + ox, y, z + oz)
    paths.append(contact('reef_arena (nw+ne+sw+se)', C, cm, os.path.join(outdir, 'sea_structs_reef_arena.png'), s=4))
    tiles = []
    for name, G in S.items():
        if name.startswith('reef_arena'):
            continue
        im = render_iso(G.b, G.size, s=4 if max(G.size[0], G.size[2]) > 40 else 6, water=True)
        tiles.append((name, im))
    tiles.append(('reef_arena', render_iso(C.b, C.size, s=2, water=True)))
    cw = max(t[1].width for t in tiles)
    ch = max(t[1].height for t in tiles) + 16
    cols = 4
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new('RGB', (cw * cols, ch * rows), (14, 16, 22))
    dr = ImageDraw.Draw(sheet)
    for i, (name, im) in enumerate(tiles):
        x, y = (i % cols) * cw, (i // cols) * ch
        sheet.paste(im, (x + (cw - im.width) // 2, y + 16))
        dr.text((x + 6, y + 2), name, fill=(230, 230, 230))
    out = os.path.join(outdir, 'sea_structs_overview.png')
    sheet.save(out)
    paths.append(out)
    return paths


if __name__ == '__main__':
    import paths as P
    S, META, SC = build_sea_structures()
    errs, _ = verify(S, META, SC)
    for name, G in S.items():
        m = META[name]
        print(f'{name:16s} {str(G.size):14s} blocks={len(G.b):6d} ' +
              ' '.join(f'{k}={len(v) if isinstance(v, list) else v}' for k, v in m.items()))
    print('errors:', len(errs))
    for e in errs[:40]:
        print('  ', e)
    for p_ in write_previews(S, META, os.path.join(P.PREVIEW, 'dev')):
        print('wrote', p_)
