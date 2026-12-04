"""Scene kit for the Cinderwake preview (cw_video.py): the Tidewake Sea built from the pack's real
structures (gen_sea), shaded with procedural 16x16 tiles for the vanilla blocks (from gen_sea's own
colour table) and the pack's real textures for its custom blocks; a seabed and an animated
translucent sea surface; foam / steam / spray sprites; a vectorised additive particle system; and
the shipped Cinderwake model, textures, animations and charge-glow overlay.

Texture slots (render.py): 0 = Cinderwake + its glow overlay (one stacked atlas), 1 = opaque blocks,
2 = seabed sand (tiled), 3 = emissive blocks, 4 = sea surface + sprites (translucent pass)."""
import os, sys, math, re, zlib, numpy as np
import moderngl
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
import nbt
import gen_sea as GS

TEXDIR = os.path.join(P.ROOT, 'assets_src', 'textures', 'blocks')
SURFACE_Y = 61.88        # top of the water (source water is a little under a full block)
SEABED_Y = 43.92         # sand 41-43 laid by the realm script
WATER_RGB = (0x2F, 0xC4, 0xD8)
SKY_RGB = (0x3C, 0x9B, 0xD6)
FOG_RGB = (0xA8, 0xE6, 0xE0)


def c01(rgb):
    return tuple(v / 255.0 for v in rgb)


# ===================================================================== procedural block tiles
def _rng(key):
    return np.random.default_rng(zlib.crc32(key.encode()))


def _col(c):
    return np.array(c, float)[None, None, :]


def _fine(r, var):
    return 1 + var * (r.random((16, 16)) - 0.5)


def _blotch(r, var, cell=2):
    n = 16 // cell
    return 1 + var * (np.kron(r.random((n, n)), np.ones((cell, cell))) - 0.5)


def t_noise(c, key, var=0.16, blot=0.10):
    r = _rng(key)
    return _col(c) * (_fine(r, var) * _blotch(r, blot))[..., None]


def t_speck(c, key, var=0.12, dots=None, p=0.12):
    t = t_noise(c, key, var, 0.08)
    if dots is not None:
        r = _rng(key + 'd')
        m = r.random((16, 16)) < p
        t[m] = np.array(dots, float) * (0.9 + 0.2 * r.random((m.sum(), 1)))
    return t


def t_planks(c, key):
    r = _rng(key)
    k = np.ones((16, 16))
    for b in range(4):
        k[b * 4:b * 4 + 4] *= 1 + (r.random() - 0.5) * 0.14
        j = (b * 7 + int(r.integers(0, 5))) % 16
        k[b * 4:b * 4 + 3, j] *= 0.74
    k[3::4, :] *= 0.68
    k *= 1 + 0.07 * (np.kron(r.random((16, 4)), np.ones((1, 4))) - 0.5)
    k *= _fine(r, 0.06)
    return _col(c) * k[..., None]


def t_bricks(c, key, bw=8, bh=4, mortar=0.7, var=0.12, mortar_rgb=None):
    r = _rng(key)
    yy, xx = np.mgrid[0:16, 0:16]
    row = yy // bh
    off = (row % 2) * (bw // 2)
    col = ((xx + off) // bw) % (16 // bw)
    cb = 1 + var * (r.random((16 // bh, 16 // bw)) - 0.5)
    k = cb[row, col] * _fine(r, 0.08)
    # bevel: lit top edge of each brick
    k = np.where(yy % bh == 0, k * 1.08, k)
    t = _col(c) * k[..., None]
    m = (yy % bh == bh - 1) | ((xx + off) % bw == bw - 1)
    t[m] = (np.array(mortar_rgb, float) if mortar_rgb else np.array(c, float) * mortar)
    return t


def _voronoi(key, n, size=16):
    r = _rng(key)
    pts = r.random((n, 2)) * size
    yy, xx = np.mgrid[0:size, 0:size] + 0.5
    d = []
    for (px, py) in pts:
        dx = np.abs(xx - px)
        dy = np.abs(yy - py)
        dx = np.minimum(dx, size - dx)
        dy = np.minimum(dy, size - dy)
        d.append(np.sqrt(dx * dx + dy * dy))
    d = np.array(d)
    o = np.argsort(d, axis=0)
    d1 = np.take_along_axis(d, o[:1], 0)[0]
    d2 = np.take_along_axis(d, o[1:2], 0)[0]
    return o[0], d1, d2, r


def t_cobble(c, key, moss=None):
    idx, d1, d2, r = _voronoi(key, 9)
    cb = 0.82 + 0.36 * r.random(9)
    k = cb[idx] * _fine(r, 0.1)
    k = np.where(d2 - d1 < 1.0, 0.55, k)
    k = np.where((d2 - d1 >= 1.0) & (d1 < 1.6), k * 1.08, k)
    t = _col(c) * k[..., None]
    if moss is not None:
        m = (_rng(key + 'm').random((16, 16)) < 0.35) & (np.kron(_rng(key + 'M').random((4, 4)), np.ones((4, 4))) > 0.5)
        t[m] = np.array(moss, float) * (0.85 + 0.3 * _rng(key + 'q').random((m.sum(), 1)))
    return t


def t_gravel(c, key):
    idx, d1, d2, r = _voronoi(key, 22)
    cb = 0.7 + 0.6 * r.random(22)
    k = cb[idx] * _fine(r, 0.08)
    k = np.where(d2 - d1 < 0.7, 0.6, k)
    return _col(c) * k[..., None]


def t_coral(c, key, dot):
    t = t_noise(c, key, 0.14, 0.12)
    r = _rng(key + 'c')
    for _ in range(16):
        x, y = r.integers(0, 16, 2)
        col = np.array(dot if r.random() < 0.6 else np.array(c) * 0.7, float)
        t[y, x] = col
        if r.random() < 0.5:
            t[y, (x + 1) % 16] = col * 0.92
    return t


def t_logside(c, key, light=False):
    r = _rng(key)
    k = np.ones((16, 16)) * (1 + 0.18 * (r.random(16)[None, :] - 0.5))
    for x in r.choice(16, 4, replace=False):
        k[:, x] *= 0.72 if not light else 0.9
    k *= 1 + 0.12 * (np.kron(r.random((4, 16)), np.ones((4, 1))) - 0.5)
    k *= _fine(r, 0.06)
    return _col(c) * k[..., None]


def t_logtop(bark, inner, key):
    yy, xx = np.mgrid[0:16, 0:16]
    d = np.maximum(np.abs(xx - 7.5), np.abs(yy - 7.5))
    k = np.where(np.floor(d) % 3 == 0, 0.86, 1.0) * _fine(_rng(key), 0.06)
    t = _col(inner) * k[..., None]
    t[d >= 7] = np.array(bark, float)
    return t


def t_frame(c, key, edge=0.7):
    t = t_noise(c, key, 0.08, 0.05)
    t[0, :] *= edge; t[15, :] *= edge; t[:, 0] *= edge; t[:, 15] *= edge
    return t


def t_bevel(c, key):
    t = t_noise(c, key, 0.06, 0.04)
    t[0, :] *= 1.12; t[:, 0] *= 1.12; t[15, :] *= 0.8; t[:, 15] *= 0.8
    return t


def t_grid(c, key, cell=8, line=0.66):
    t = t_noise(c, key, 0.10, 0.08)
    yy, xx = np.mgrid[0:16, 0:16]
    m = (yy % cell == cell - 1) | (xx % cell == cell - 1)
    t[m] *= line
    t[(yy % cell == 0) & ~m] *= 1.1
    return t


def t_chiseled(c, key):
    t = t_noise(c, key, 0.06, 0.04)
    yy, xx = np.mgrid[0:16, 0:16]
    d = np.maximum(np.abs(xx - 7.5), np.abs(yy - 7.5))
    t[(np.floor(d) == 7) | (np.floor(d) == 4) | (np.floor(d) == 1)] *= 0.7
    return t


def t_sandstone_side(c, key):
    t = t_noise(c, key, 0.08, 0.05)
    t[0:3] *= 1.06
    t[3] *= 0.86
    t[10] *= 0.9
    t[12:] *= 0.95
    return t


def t_bookshelf(key):
    t = t_planks((168, 135, 82), key + 'p')
    r = _rng(key)
    pal = [(150, 40, 40), (50, 70, 140), (60, 110, 60), (140, 110, 40), (90, 50, 110), (180, 160, 120)]
    for y0 in (2, 9):
        x = 1
        while x < 15:
            w = int(r.integers(1, 3))
            col = np.array(pal[int(r.integers(0, len(pal)))], float)
            h = int(r.integers(4, 6))
            t[y0 + 5 - h:y0 + 5, x:x + w] = col * (0.85 + 0.2 * r.random())
            x += w
        t[y0 + 5:y0 + 6, :] = np.array((110, 80, 46), float)
    return t


def t_barrel_side(key):
    t = t_logside((138, 100, 58), key, light=True)
    t[2] = t[13] = np.array((58, 54, 52), float)
    return t


def t_barrel_top(key):
    t = t_planks((150, 112, 66), key)
    yy, xx = np.mgrid[0:16, 0:16]
    d = np.hypot(xx - 7.5, yy - 7.5)
    t[(d > 6.2) & (d < 7.6)] = np.array((70, 52, 34), float)
    t[(d < 1.6)] = np.array((60, 44, 28), float)
    return t


def t_lantern():
    t = np.zeros((16, 16, 3)) + np.array((52, 54, 64), float)
    g = np.zeros((16, 16))
    yy, xx = np.mgrid[0:16, 0:16]
    core = (xx >= 3) & (xx <= 12) & (yy >= 3) & (yy <= 13) & ~((xx == 7) | (xx == 8))
    t[core] = np.array((255, 206, 120), float)
    g[core] = 1.0
    return t, g


def t_torch():
    t = np.zeros((16, 16, 3)) + np.array((112, 84, 50), float)
    g = np.zeros((16, 16))
    t[:6] = np.array((255, 214, 110), float)
    t[:3, 5:11] = np.array((255, 246, 200), float)
    g[:6] = 1.0
    return t, g


def t_campfire():
    r = _rng('campfire')
    t = t_logside((96, 70, 40), 'campfire_l')
    g = np.zeros((16, 16))
    fl = r.random((16, 16)) < 0.45
    t[fl] = np.array((255, 150, 40), float) * (0.8 + 0.4 * r.random((fl.sum(), 1)))
    g[fl] = 1.0
    return t, g


def t_glowstone():
    t = t_cobble((200, 160, 80), 'glowstone')
    g = np.clip((t.mean(-1) - 140) / 80, 0, 1)
    t = t * 1.15
    return t, g


def t_sea_lantern():
    t = t_noise((206, 230, 228), 'sea_lantern', 0.08, 0.05)
    yy, xx = np.mgrid[0:16, 0:16]
    cross = (np.abs(xx - 7.5) < 2.5) | (np.abs(yy - 7.5) < 2.5)
    t[cross] = np.array((240, 252, 250), float)
    corner = (np.abs(xx - 7.5) > 5) & (np.abs(yy - 7.5) > 5)
    t[corner] = np.array((150, 190, 200), float)
    g = np.where(corner, 0.45, 0.9)
    return t, g


def t_glass():
    t = np.zeros((16, 16, 3)) + np.array((214, 238, 246), float)
    a = np.zeros((16, 16))
    a[0, :] = a[15, :] = a[:, 0] = a[:, 15] = 1
    for k in range(4):
        a[3 + k, 10 - k] = 1
        a[9 + k, 6 - k] = 1
    return t, a


def t_bars():
    t = np.zeros((16, 16, 3)) + np.array((150, 152, 150), float)
    a = np.zeros((16, 16))
    for x in (1, 2, 7, 8, 13, 14):
        a[:, x] = 1
    a[0, :] = a[15, :] = 1
    return t, a


VANILLA_DOTS = {'tube_coral_block': (90, 140, 240), 'brain_coral_block': (240, 140, 196),
                'bubble_coral_block': (214, 80, 210), 'fire_coral_block': (220, 70, 80),
                'horn_coral_block': (250, 230, 110), 'dead_brain_coral_block': (150, 144, 140),
                'dead_tube_coral_block': (156, 150, 144)}
LOG_INNER = {'oak_log': 'stripped_oak_log', 'spruce_log': 'stripped_spruce_log', 'dark_oak_log': (92, 70, 44),
             'stripped_spruce_log': 'stripped_spruce_log', 'stripped_oak_log': 'stripped_oak_log'}


def vanilla_tile(name):
    """16x16 float RGB (+ alpha mask, + glow mask) for a vanilla block from gen_sea's colour table"""
    c = GS._RGB.get(name, (255, 0, 255))
    a = None
    g = None
    if name.endswith('_planks') or name in ('crafting_table', 'fletching_table'):
        t = t_planks(c, name)
        if name != name.replace('_planks', ''):
            pass
    elif name in ('cobblestone',):
        t = t_cobble(c, name)
    elif name == 'mossy_cobblestone':
        t = t_cobble((118, 118, 118), name, moss=(86, 120, 62))
    elif name == 'stone_bricks':
        t = t_bricks(c, name, mortar=0.68)
    elif name == 'mossy_stone_bricks':
        t = t_bricks((126, 125, 126), name, mortar=0.68)
        m = (_rng('msb').random((16, 16)) < 0.4) & (np.kron(_rng('msb2').random((4, 4)), np.ones((4, 4))) > 0.45)
        t[m] = np.array((90, 118, 66), float) * (0.85 + 0.3 * _rng('msb3').random((m.sum(), 1)))
    elif name == 'cracked_stone_bricks':
        t = t_bricks(c, name, mortar=0.68)
        for k in range(9):
            t[3 + k, 5 + (k % 3) - (k // 4)] *= 0.55
    elif name == 'chiseled_stone_bricks':
        t = t_chiseled(c, name)
    elif name == 'prismarine_bricks':
        t = t_bricks(c, name, mortar=0.62, var=0.08)
    elif name == 'prismarine':
        t = t_noise(c, name, 0.12, 0.22)
        r = _rng('prism')
        m = r.random((16, 16)) < 0.18
        t[m] = np.array((120, 150, 170), float)
    elif name == 'dark_prismarine':
        t = t_grid(c, name, 8, 0.6)
    elif name in ('sand', 'clay', 'calcite'):
        t = t_speck(c, name, 0.10, np.array(c) * 0.86, 0.10)
    elif name == 'gravel':
        t = t_gravel(c, name)
    elif name == 'andesite':
        t = t_speck(c, name, 0.16, (168, 168, 166), 0.14)
    elif name == 'polished_andesite':
        t = t_bevel(c, name)
    elif name == 'sandstone':
        t = t_sandstone_side(c, name)
    elif name in ('smooth_sandstone', 'cut_sandstone'):
        t = t_frame(c, name, 0.9)
    elif name in VANILLA_DOTS:
        t = t_coral(c, name, VANILLA_DOTS[name])
    elif name.endswith('_wool'):
        t = t_noise(c, name, 0.10, 0.04)
        yy, xx = np.mgrid[0:16, 0:16]
        t[(xx + yy) % 4 == 0] *= 0.93
    elif name.endswith('_concrete'):
        t = t_noise(c, name, 0.04, 0.02)
    elif name in ('copper_block', 'oxidized_copper'):
        t = t_noise(c, name, 0.12, 0.16)
    elif name in ('cut_copper', 'oxidized_cut_copper'):
        t = t_grid(c, name, 8, 0.75)
    elif name in LOG_INNER:
        t = t_logside(c, name, light=name.startswith('stripped'))
    elif name == 'bookshelf':
        t = t_bookshelf(name)
    elif name == 'barrel':
        t = t_barrel_side(name)
    elif name in ('cartography_table', 'smithing_table'):
        t = t_frame(c, name, 0.6)
    elif name == 'chest':
        t = t_frame(c, name, 0.55)
        t[6:9, 7:9] = np.array((200, 200, 200), float)
    elif name == 'bell':
        t = t_noise(c, name, 0.10, 0.06)
        t[:, 3:5] *= 1.2
    elif name == 'lantern':
        t, g = t_lantern()
    elif name == 'torch':
        t, g = t_torch()
    elif name == 'campfire':
        t, g = t_campfire()
    elif name == 'glowstone':
        t, g = t_glowstone()
    elif name == 'sea_lantern':
        t, g = t_sea_lantern()
    elif name in ('glass', 'glass_pane'):
        t, a = t_glass()
    elif name == 'iron_bars':
        t, a = t_bars()
    else:
        t = t_noise(c, name)
    return np.clip(t, 0, 255), a, g


def custom_tile(name):
    im = np.array(Image.open(os.path.join(TEXDIR, name + '.png')).convert('RGBA'))[:16, :16].astype(float)
    g = None
    if name == 'reef_stone_glow':
        lum = im[..., :3].mean(-1) / 255.0
        g = np.clip((lum - 0.35) * 2.2, 0, 1) * 0.85
    elif name == 'tide_portal':
        g = np.full((16, 16), 0.8)
    return im[..., :3], (im[..., 3] / 255.0 if name == 'tide_portal' else None), g


def block_tiles():
    """name -> (rgb, alpha or None, glow or None) for every tile the sea structures need"""
    names = set(GS._RGB) | {'reef_stone', 'reef_bricks', 'reef_stone_glow', 'tide_portal'}
    out = {}
    for n in sorted(names):
        if n in GS.CUSTOM:
            out[n] = custom_tile(n)
        else:
            out[n] = vanilla_tile(n)
    # face variants
    for lg, inner in LOG_INNER.items():
        ic = GS._RGB[inner] if isinstance(inner, str) else inner
        out[lg + '_top'] = (t_logtop(GS._RGB[lg], ic, lg + 't'), None, None)
    out['sandstone_top'] = (t_noise(GS._RGB['sandstone'], 'sst', 0.08, 0.05), None, None)
    out['barrel_top'] = (t_barrel_top('barrel_t'), None, None)
    out['crafting_table_top'] = (t_grid((160, 120, 72), 'ctt', 8, 0.7), None, None)
    out['seabed_sand'] = (t_speck((222, 210, 166), 'seabed', 0.10, (190, 178, 140), 0.12), None, None)
    return out


UNDERWATER = [(1.0, 1.0, 1.0), (0.70, 0.88, 0.94), (0.52, 0.74, 0.86), (0.38, 0.58, 0.74)]   # by depth band
BAND_DEPTH = (2.0, 6.5)       # face top deeper than these -> band 2, 3 (any depth under the surface -> band 1)


def build_block_atlas():
    """(opaque atlas for slot 1, emissive atlas for slot 3, idx name -> (u, v) texel origin).
    512x512: four 256x256 quadrants with the same tile layout; quadrant k is tinted for water depth band k."""
    tiles = block_tiles()
    names = sorted(tiles)
    assert len(names) <= 256
    op = np.zeros((256, 256, 4), np.uint8)
    em = np.zeros((256, 256, 4), np.uint8)
    idx = {}
    for i, n in enumerate(names):
        x, y = (i % 16) * 16, (i // 16) * 16
        rgb, a, g = tiles[n]
        op[y:y + 16, x:x + 16, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
        op[y:y + 16, x:x + 16, 3] = 255 if a is None else (np.clip(a, 0, 1) * 255).astype(np.uint8)
        em[y:y + 16, x:x + 16, :3] = op[y:y + 16, x:x + 16, :3]
        em[y:y + 16, x:x + 16, 3] = 255 if g is None else (255 * (1 - np.clip(g, 0, 1))).astype(np.uint8)
        idx[n] = (x, y)
    out = []
    for A in (op, em):
        big = np.zeros((512, 512, 4), np.uint8)
        for k, tint in enumerate(UNDERWATER):
            qx, qy = (k % 2) * 256, (k // 2) * 256
            q = A.astype(float)
            q[..., :3] *= np.array(tint)
            big[qy:qy + 256, qx:qx + 256] = np.clip(q, 0, 255).astype(np.uint8)
        out.append(Image.fromarray(big))
    return out[0], out[1], idx


EMISSIVE = {'sea_lantern', 'glowstone', 'lantern', 'torch', 'campfire', 'reef_stone_glow', 'tide_portal'}
CUTOUT = {'glass', 'glass_pane', 'iron_bars'}


# ===================================================================== voxel mesher (block shapes from gen_sea._boxes)
DIRS = [((0, 1, 0), 'up'), ((0, -1, 0), 'down'), ((1, 0, 0), 'side'), ((-1, 0, 0), 'side'), ((0, 0, 1), 'side'),
        ((0, 0, -1), 'side')]


def _parse(b):
    name, st = nbt.parse_block(b if ':' in b else 'x:' + b)
    return name.split(':')[-1], st


def tile_for(s, st, n):
    """atlas tile for block short name s with states st, face normal n"""
    if s.endswith('_stairs'):
        s = GS._STAIR_RGB[s[:-7]]
    elif s.endswith('_slab'):
        s = GS._SLAB_RGB[s[:-5]]
    elif s == 'oak_fence':
        s = 'oak_planks'
    elif s == 'spruce_fence':
        s = 'spruce_planks'
    vert = n[1] != 0
    if s in LOG_INNER:
        ax = st.get('pillar_axis', 'y')
        end = (ax == 'y' and n[1] != 0) or (ax == 'x' and n[0] != 0) or (ax == 'z' and n[2] != 0)
        return s + '_top' if end else s
    if s == 'sandstone' and vert:
        return 'sandstone_top'
    if s == 'barrel' and vert:
        return 'barrel_top'
    if s == 'bookshelf' and vert:
        return 'oak_planks'
    if s == 'crafting_table' and n[1] > 0:
        return 'crafting_table_top'
    return s


def _quad(x0, y0, z0, x1, y1, z1, n):
    """corners TL, TR, BR, BL of the box face with normal n, plus (u0, v0, u1, v1) in 0..1 of a tile"""
    dx, dy, dz = n
    if dy == 1:
        return [(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], (x0 % 1, z0 % 1, x0 % 1 + x1 - x0, z0 % 1 + z1 - z0)
    if dy == -1:
        return [(x0, y0, z1), (x1, y0, z1), (x1, y0, z0), (x0, y0, z0)], (x0 % 1, z0 % 1, x0 % 1 + x1 - x0, z0 % 1 + z1 - z0)
    fy0 = 1 - ((y1 - math.floor(y0 + 1e-6)) if y1 - math.floor(y0 + 1e-6) <= 1 else 1)
    v0, v1 = max(0.0, fy0), max(0.0, fy0) + (y1 - y0)
    if dx == 1:
        return [(x1, y1, z1), (x1, y1, z0), (x1, y0, z0), (x1, y0, z1)], (1 - z1 % 1 if z1 % 1 else 0, v0, (1 - z1 % 1 if z1 % 1 else 0) + z1 - z0, v1)
    if dx == -1:
        return [(x0, y1, z0), (x0, y1, z1), (x0, y0, z1), (x0, y0, z0)], (z0 % 1, v0, z0 % 1 + z1 - z0, v1)
    if dz == 1:
        return [(x0, y1, z1), (x1, y1, z1), (x1, y0, z1), (x0, y0, z1)], (x0 % 1, v0, x0 % 1 + x1 - x0, v1)
    return [(x1, y1, z0), (x0, y1, z0), (x0, y0, z0), (x1, y0, z0)], (1 - x1 % 1 if x1 % 1 else 0, v0, (1 - x1 % 1 if x1 % 1 else 0) + x1 - x0, v1)


def _band(top):
    if top > SURFACE_Y - 0.01:
        return 0
    d = SURFACE_Y - top
    return 1 if d < BAND_DEPTH[0] else (2 if d < BAND_DEPTH[1] else 3)


def mesh_blocks(blocks, idx, atlas=512.0, floor_y=43):
    """blocks: dict (x,y,z) -> block string (vanilla 'minecraft:...' with states, or a custom short name).
    Returns renderer vertex data (slots 1 / 3). Blocks under the seabed are skipped."""
    parsed = {}
    full = set()
    for p, b in blocks.items():
        if p[1] < floor_y:
            continue
        s, st = _parse(b)
        if s == 'air':
            continue
        parsed[p] = (s, st)
        if GS.is_full(b) and s not in ('glass',) and s not in CUTOUT:
            full.add(p)
    Pq, UV, N, T = [], [], [], []
    for (x, y, z), (s, st) in parsed.items():
        tex = 3 if s in EMISSIVE else 1
        if (x, y, z) in full:
            for (dx, dy, dz), _ in DIRS:
                if (x + dx, y + dy, z + dz) in full:
                    continue
                if dy == -1 and y <= floor_y:
                    continue
                n = (dx, dy, dz)
                c, (u0, v0, u1, v1) = _quad(x, y, z, x + 1, y + 1, z + 1, n)
                tu, tv = idx[tile_for(s, st, n)]
                k = _band(y + 1 if dy >= 0 else y)
                tu, tv = tu + (k % 2) * 256, tv + (k // 2) * 256
                Pq.append(c)
                UV.append([(tu, tv), (tu + 16, tv), (tu + 16, tv + 16), (tu, tv + 16)])
                N.append(n)
                T.append(tex)
            continue

        def nb(dx, dy, dz, x=x, y=y, z=z):
            q = parsed.get((x + dx, y + dy, z + dz))
            return q[0] if q else None
        for bx in GS._boxes(None, s, st, nb):
            x0, y0, z0, x1, y1, z1 = x + bx[0], y + bx[1], z + bx[2], x + bx[3], y + bx[4], z + bx[5]
            for (dx, dy, dz), _ in DIRS:
                n = (dx, dy, dz)
                # skip faces lying flat against a full neighbour
                edge = (dx == 1 and bx[3] == 1) or (dx == -1 and bx[0] == 0) or (dy == 1 and bx[4] == 1) or \
                       (dy == -1 and bx[1] == 0) or (dz == 1 and bx[5] == 1) or (dz == -1 and bx[2] == 0)
                if edge and (x + dx, y + dy, z + dz) in full:
                    continue
                c, (u0, v0, u1, v1) = _quad(x0, y0, z0, x1, y1, z1, n)
                tu, tv = idx[tile_for(s, st, n)]
                k = _band(y1)
                tu, tv = tu + (k % 2) * 256, tv + (k // 2) * 256
                Pq.append(c)
                UV.append([(tu + 16 * u0, tv + 16 * v0), (tu + 16 * u1, tv + 16 * v0), (tu + 16 * u1, tv + 16 * v1),
                           (tu + 16 * u0, tv + 16 * v1)])
                N.append(n)
                T.append(tex)
    Pq = np.array(Pq, np.float32)
    UV = np.array(UV, np.float32) / atlas
    ii = [0, 1, 2, 0, 2, 3]
    pos = Pq[:, ii, :].reshape(-1, 3)
    uv = UV[:, ii, :].reshape(-1, 2)
    nrm = np.repeat(np.array(N, np.float32), 6, axis=0)
    tid = np.repeat(np.array(T, np.float32), 6)[:, None]
    return np.hstack([pos, nrm, uv, tid]).astype('f4')


# ===================================================================== world assembly
def place(world, grid, origin):
    ox, oy, oz = origin
    for (x, y, z), b in grid.b.items():
        world[(ox + x, oy + y, oz + z)] = b


ARENA_ORIGIN = (-64, 40, 256)          # the four tiles' shared corner is the lagoon centre (0, 320)
EMERGE = (0.5, 56.0, 320.5)
SCATTER_AROUND_ARENA = [('sea_stack_0', (96, 40, 236)), ('sea_stack_1', (-150, 40, 300)),
                        ('lighthouse_rock', (-118, 40, 404)), ('fishing_islet', (104, 40, 410)),
                        ('sea_stack_0', (30, 40, 168)), ('coral_reef_0', (74, 40, 330))]


def arena_world(scatter=True):
    C, (bx, by, bz) = GS.build_reef_arena_full()
    world = {}
    place(world, C, ARENA_ORIGIN)
    altar = (ARENA_ORIGIN[0] + bx + 0.5, ARENA_ORIGIN[1] + by, ARENA_ORIGIN[2] + bz + 0.5)
    if scatter:
        for name, o in SCATTER_AROUND_ARENA:
            G, _ = getattr(GS, 'build_' + name)()
            place(world, G, o)
    return world, altar


HARBOR_ORIGIN = (-32, 40, -32)
SCATTER_AROUND_HARBOR = [('lighthouse_rock', (70, 40, 40)), ('sea_stack_1', (-120, 40, 10)), ('fishing_islet', (40, 40, 110)),
                         ('sea_stack_0', (-60, 40, 120)), ('harbor_town_1', (-150, 40, -110))]


def harbor_world(scatter=True):
    G, M = GS.build_tide_arrival()
    world = {}
    place(world, G, HARBOR_ORIGIN)
    if scatter:
        for name, o in SCATTER_AROUND_HARBOR:
            g, _ = getattr(GS, 'build_' + name)()
            place(world, g, o)
    return world, M


def solid_set(world):
    return {p for p, b in world.items() if not b.endswith(':air') and p[1] >= 40}


def floor_at(world, x, z, top=120, bottom=40):
    """y of the top of the highest solid block in the column (the seabed if none)"""
    xi, zi = int(math.floor(x)), int(math.floor(z))
    for y in range(top, bottom, -1):
        b = world.get((xi, y, zi))
        if b is not None and not b.endswith(':air'):
            return y + 1
    return 44


# ===================================================================== sea: seabed, surface, sprites
def _seamless_noise(n, seed, octaves=4, base=4):
    r = np.random.default_rng(seed)
    out = np.zeros((n, n))
    amp = 1.0
    f = base
    for _ in range(octaves):
        g = r.random((f, f))
        up = np.kron(g, np.ones((n // f, n // f)))
        # smooth by rolling average (keeps it seamless)
        k = n // f
        for ax in (0, 1):
            acc = np.zeros_like(up)
            for s in range(-k // 2, k // 2 + 1):
                acc += np.roll(up, s, axis=ax)
            up = acc / (2 * (k // 2) + 1)
        out += up * amp
        amp *= 0.5
        f *= 2
    out -= out.min()
    return out / (out.max() + 1e-9)


def seabed_texture():
    """64x64 = 4x4 blocks of sea-floor sand seen through 18 blocks of water (pre-darkened toward teal)"""
    n = 64
    big = _seamless_noise(n, 5, 3, 2)
    t = np.zeros((n, n, 3))
    for by in range(4):
        for bx in range(4):
            r = np.random.default_rng(by * 4 + bx)
            k = 1 + 0.14 * (r.random((16, 16)) - 0.5)
            t[by * 16:by * 16 + 16, bx * 16:bx * 16 + 16] = k[..., None]
    sand = np.array((172, 170, 136), float)
    grav = np.array((120, 128, 118), float)
    m = (big > 0.72)[..., None]
    col = np.where(m, grav, sand) * t * (0.9 + 0.2 * big[..., None])
    return Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)).convert('RGBA')


SPRITES = ('foam', 'steam', 'spray', 'chunk')
SPRITE_ALPHA = (1.0, 0.66, 0.4, 0.18)
WATER_TILE = 128                       # texels per 32 blocks
WATER_PAD = 64


def _sprite(kind, a):
    n = 32
    yy, xx = np.mgrid[0:n, 0:n] + 0.5
    r = np.random.default_rng(SPRITES.index(kind) + 3)
    d = np.hypot(xx - n / 2, yy - n / 2) / (n / 2)
    if kind == 'foam':
        nz = _seamless_noise(32, 9, 3, 4)
        al = np.clip((1 - d) * 1.6 - 0.25 + (nz - 0.5) * 0.9, 0, 1) ** 0.8
        rgb = np.ones((n, n, 3)) * np.array((236, 248, 250))
    elif kind == 'steam':
        nz = _seamless_noise(32, 11, 3, 4)
        al = np.clip(np.clip(1 - d, 0, 1) ** 1.4 * (0.6 + 0.6 * nz), 0, 1) * 0.85
        rgb = np.ones((n, n, 3)) * np.array((226, 240, 244))
    elif kind == 'spray':
        al = np.zeros((n, n))
        for _ in range(14):
            cx, cy = r.random(2) * 24 + 4
            rr = r.random() * 2.2 + 1.0
            al = np.maximum(al, np.clip(1.5 - np.hypot(xx - cx, yy - cy) / rr, 0, 1))
        rgb = np.ones((n, n, 3)) * np.array((228, 248, 252))
    else:   # chunk: a dense water clump (wave crest spray)
        nz = _seamless_noise(32, 13, 3, 4)
        al = np.clip((1 - d) * 2.0 - 0.3 + (nz - 0.5) * 0.6, 0, 1)
        rgb = np.ones((n, n, 3)) * np.array((150, 226, 236)) * (0.85 + 0.3 * nz[..., None])
    return rgb, np.clip(al * a, 0, 1)


_WAVES = None


def water_frame(k, nf):
    """seamless 128x128 ripple tile (32 blocks), frame k of a loop of nf: many small looping waves"""
    global _WAVES
    n = WATER_TILE
    if _WAVES is None:
        r = np.random.default_rng(77)
        _WAVES = []
        while len(_WAVES) < 18:
            a, b = (int(v) for v in r.integers(-9, 10, 2))
            if a == 0 and b == 0:
                continue
            kk = math.hypot(a, b)
            _WAVES.append((a, b, int(r.choice([-2, -1, 1, 2])), 0.5 / kk ** 0.7, r.random() * 6.283))
    yy, xx = np.mgrid[0:n, 0:n] / n
    h = np.zeros((n, n))
    ph = 2 * math.pi * k / nf
    for (a, b, m, w, p0) in _WAVES:
        h += w * np.sin(2 * math.pi * (a * xx + b * yy) + m * ph + p0)
    h = (h - h.min()) / (h.max() - h.min())
    base = np.array(WATER_RGB, float) * np.array((0.50, 0.60, 0.64))
    rgb = base[None, None, :] * (0.86 + 0.28 * h[..., None])
    hi = np.clip((h - 0.80) / 0.20, 0, 1) ** 2
    rgb = rgb + hi[..., None] * np.array((60, 54, 48))
    alpha = 0.62 + 0.12 * h + 0.08 * hi
    return rgb, alpha


def trans_atlas(k, nf):
    """slot-4 atlas (512x256): the ripple tile with wrap padding at (0..256), sprites at (256..384, 0..128),
    the wave-crest strip at (256..512, 128..256)"""
    A = np.zeros((256, 512, 4))
    rgb, al = water_frame(k, nf)
    tile = np.dstack([rgb, al * 255])
    big = np.tile(tile, (3, 3, 1))
    A[0:256, 0:256] = big[WATER_TILE - WATER_PAD:WATER_TILE - WATER_PAD + 256, WATER_TILE - WATER_PAD:WATER_TILE - WATER_PAD + 256]
    for i, kind in enumerate(SPRITES):
        for j, a in enumerate(SPRITE_ALPHA):
            rgb, al = _sprite(kind, a)
            A[i * 32:i * 32 + 32, 256 + j * 32:256 + j * 32 + 32] = np.dstack([rgb, al * 255])
    # wave crest: u along the wave, v top -> bottom
    n = 128
    yy, xx = np.mgrid[0:n, 0:256]
    v = yy / n
    nz = np.tile(_seamless_noise(128, 21 + k % 3, 3, 4), (1, 2))
    foam = np.clip(1 - v / (0.28 + 0.12 * nz), 0, 1)
    body = np.array(WATER_RGB, float) * 0.8 * (0.85 + 0.25 * (1 - v))[..., None]
    rgb = body * (1 - foam[..., None]) + np.array((236, 250, 252)) * foam[..., None]
    al = np.clip(0.95 - v * 0.55, 0.25, 1) * np.clip((1 - v) * 6, 0, 1)
    A[128:256, 256:512] = np.dstack([rgb, al * 255])
    # fully transparent texels keep the neighbouring colour (no dark fringes when filtered)
    return Image.fromarray(np.clip(A, 0, 255).astype(np.uint8), 'RGBA')


def sprite_uv(kind, alpha_level):
    i, j = SPRITES.index(kind), alpha_level
    return (256 + j * 32 + 1) / 512, (i * 32 + 1) / 256, (256 + j * 32 + 31) / 512, (i * 32 + 31) / 256


def _verts(P4, uv4, n):
    """P4 (k,4,3), uv4 (k,4,2) -> vertex data (slot 4)"""
    ii = [0, 1, 2, 0, 2, 3]
    pos = P4[:, ii, :].reshape(-1, 3)
    uv = uv4[:, ii, :].reshape(-1, 2)
    nrm = np.broadcast_to(np.array(n, np.float32), (len(pos), 3))
    return np.hstack([pos, nrm, uv, np.full((len(pos), 1), 4.0)]).astype('f4')


def plane(y, cx, cz, R, cell, tex_slot, uv_fn):
    xs = np.arange(cx - R, cx + R, cell)
    zs = np.arange(cz - R, cz + R, cell)
    X, Z = np.meshgrid(xs, zs, indexing='ij')
    X, Z = X.ravel(), Z.ravel()
    k = len(X)
    P4 = np.zeros((k, 4, 3), np.float32)
    P4[:, 0] = np.c_[X, np.full(k, y), Z]
    P4[:, 1] = np.c_[X + cell, np.full(k, y), Z]
    P4[:, 2] = np.c_[X + cell, np.full(k, y), Z + cell]
    P4[:, 3] = np.c_[X, np.full(k, y), Z + cell]
    uv4 = uv_fn(P4)
    d = _verts(P4, uv4, (0, 1, 0))
    d[:, 8] = tex_slot
    return d


def sea_meshes(cx, cz, R=640):
    """(seabed data for slot 2, surface data for slot 4)"""
    def seabed_uv(P4):
        return (P4[:, :, [0, 2]] / 4.0).astype(np.float32)          # 64 px texture = 4 blocks

    def water_uv(P4):
        u0 = WATER_PAD / 512.0
        v0 = WATER_PAD / 256.0
        uv = np.zeros((len(P4), 4, 2), np.float32)
        uv[:, [0, 3], 0] = u0
        uv[:, [1, 2], 0] = u0 + WATER_TILE / 512.0
        uv[:, [0, 1], 1] = v0
        uv[:, [2, 3], 1] = v0 + WATER_TILE / 256.0
        return uv
    bed = plane(SEABED_Y, cx, cz, R, 64, 2, seabed_uv)
    surf = plane(SURFACE_Y, cx, cz, R, 32, 4, water_uv)
    return bed, surf


def tune_texture(tex, mip=4, linear=False, aniso=8.0):
    tex.build_mipmaps(0, mip)
    tex.filter = (moderngl.LINEAR_MIPMAP_LINEAR if linear else moderngl.NEAREST_MIPMAP_LINEAR,
                  moderngl.LINEAR if linear else moderngl.NEAREST)
    try:
        tex.anisotropy = aniso
    except Exception:
        pass


class Sprites:
    """translucent sprites (alpha blended, lit): billboards or quads lying flat on the water.
    Vectorised: every attribute is an array."""
    F = ('px', 'py', 'pz', 'vx', 'vy', 'vz', 'age', 'life', 's0', 's1', 'kind', 'a0', 'grav', 'drag', 'flat', 'rot', 'spin')

    def __init__(self, seed=3):
        self.d = {f: np.zeros(0) for f in self.F}
        self.rng = np.random.default_rng(seed)

    def emit(self, pos, vel, life, s0, s1, kind='foam', a0=0, grav=0.0, drag=0.0, flat=False, n=1, spread=0.0,
             vspread=0.0):
        r = self.rng
        pos = np.broadcast_to(np.asarray(pos, float), (n, 3)) + (r.random((n, 3)) - 0.5) * 2 * np.asarray(spread, float)
        vel = np.broadcast_to(np.asarray(vel, float), (n, 3)) + (r.random((n, 3)) - 0.5) * 2 * np.asarray(vspread, float)
        new = dict(px=pos[:, 0], py=pos[:, 1], pz=pos[:, 2], vx=vel[:, 0], vy=vel[:, 1], vz=vel[:, 2],
                   age=np.zeros(n), life=life * (0.8 + 0.4 * r.random(n)), s0=np.full(n, s0), s1=np.full(n, s1),
                   kind=np.full(n, SPRITES.index(kind)), a0=np.full(n, a0), grav=np.full(n, grav), drag=np.full(n, drag),
                   flat=np.full(n, 1.0 if flat else 0.0), rot=r.random(n) * 6.283, spin=(r.random(n) - 0.5) * 1.5)
        for f in self.F:
            self.d[f] = np.concatenate([self.d[f], new[f]])

    def step(self, dt, floor_fn=None):
        d = self.d
        d['age'] = d['age'] + dt
        keep = d['age'] < d['life']
        for f in self.F:
            d[f] = d[f][keep]
        d['vy'] = d['vy'] + d['grav'] * dt
        k = np.maximum(0.0, 1 - d['drag'] * dt)
        for a in ('vx', 'vy', 'vz'):
            d[a] = d[a] * k
        d['px'] = d['px'] + d['vx'] * dt
        d['py'] = d['py'] + d['vy'] * dt
        d['pz'] = d['pz'] + d['vz'] * dt
        d['rot'] = d['rot'] + d['spin'] * dt
        # water drops that fall back into the sea vanish
        gone = (d['grav'] < 0) & (d['vy'] < 0) & (d['py'] < SURFACE_Y)
        if gone.any():
            for f in self.F:
                d[f] = d[f][~gone]

    def mesh(self, eye, above=True):
        """vertex data (slot 4), back to front, for sprites above (or below) the surface"""
        d = self.d
        if not len(d['px']):
            return None
        sel = (d['py'] >= SURFACE_Y - 0.05) if above else (d['py'] < SURFACE_Y - 0.05)
        if not sel.any():
            return None
        pos = np.c_[d['px'], d['py'], d['pz']][sel]
        k = (d['age'] / d['life'])[sel]
        size = (d['s0'][sel] + (d['s1'][sel] - d['s0'][sel]) * k) * 0.5
        lvl = np.clip(np.floor(d['a0'][sel] + k * (4 - d['a0'][sel])), 0, 3).astype(int)
        kind = d['kind'][sel].astype(int)
        flat = d['flat'][sel] > 0.5
        rot = d['rot'][sel]
        eye = np.asarray(eye, float)
        order = np.argsort(-np.linalg.norm(pos - eye, axis=1))
        pos, size, lvl, kind, flat, rot = pos[order], size[order], lvl[order], kind[order], flat[order], rot[order]
        fwd = pos - eye
        fwd /= np.linalg.norm(fwd, axis=1, keepdims=True) + 1e-9
        right = np.cross(fwd, np.array([0.0, 1.0, 0.0]))
        right /= np.linalg.norm(right, axis=1, keepdims=True) + 1e-9
        up = np.cross(right, fwd)
        c, s = np.cos(rot)[:, None], np.sin(rot)[:, None]
        R1 = c * right + s * up
        U1 = s * right - c * up          # wound counter-clockwise towards the eye (front face: lit from above)
        # flat sprites lie on the water
        fx = np.c_[c[:, 0], np.zeros(len(c)), s[:, 0]]
        fz = np.c_[-s[:, 0], np.zeros(len(c)), c[:, 0]]
        R1 = np.where(flat[:, None], fx, R1)
        U1 = np.where(flat[:, None], fz, U1)
        sz = size[:, None]
        P4 = np.stack([pos - R1 * sz + U1 * sz, pos + R1 * sz + U1 * sz, pos + R1 * sz - U1 * sz, pos - R1 * sz - U1 * sz], 1)
        u0 = (256 + lvl * 32 + 1) / 512.0
        v0 = (kind * 32 + 1) / 256.0
        u1 = u0 + 30 / 512.0
        v1 = v0 + 30 / 256.0
        uv4 = np.stack([np.c_[u0, v0], np.c_[u1, v0], np.c_[u1, v1], np.c_[u0, v1]], 1)
        return _verts(P4.astype(np.float32), uv4.astype(np.float32), (0, 1, 0))


def wave_arc(center, fwd, r, height, half_angle=55, n=26, thick=2.6):
    """the tidal wave: a curved translucent wall (front face + crest) rolling out over the water"""
    c = np.asarray(center, float)
    f = np.asarray(fwd, float)
    f = f / np.linalg.norm(f)
    side = np.array([-f[2], 0, f[0]])
    angs = np.radians(np.linspace(-half_angle, half_angle, n))
    dirs = np.cos(angs)[:, None] * f + np.sin(angs)[:, None] * side
    taper = np.clip(np.cos(angs * 90 / half_angle * 0.0) * (1 - (np.abs(angs) / np.radians(half_angle)) ** 4), 0.15, 1)
    base_y = SURFACE_Y + 0.02
    hgt = height * taper
    front = c + dirs * r
    back = c + dirs * (r - thick)
    top = c + dirs * (r - thick * 0.35)
    fq, fu, bq, bu = [], [], [], []
    for i in range(n - 1):
        u0, u1 = (256 + i / (n - 1) * 255) / 512, (256 + (i + 1) / (n - 1) * 255) / 512
        a0 = np.r_[front[i][0], base_y, front[i][2]]
        a1 = np.r_[front[i + 1][0], base_y, front[i + 1][2]]
        t0 = np.r_[top[i][0], base_y + hgt[i], top[i][2]]
        t1 = np.r_[top[i + 1][0], base_y + hgt[i + 1], top[i + 1][2]]
        b0 = np.r_[back[i][0], base_y, back[i][2]]
        b1 = np.r_[back[i + 1][0], base_y, back[i + 1][2]]
        fq.append([t0, t1, a1, a0])
        fu.append([(u0, 128.5 / 256), (u1, 128.5 / 256), (u1, 255 / 256), (u0, 255 / 256)])
        bq.append([b0, b1, t1, t0])
        bu.append([(u0, 200 / 256), (u1, 200 / 256), (u1, 130 / 256), (u0, 130 / 256)])
    # blended without depth writes: the far (back) slope first, then the face rolling towards the viewer
    return _verts(np.array(bq + fq, np.float32), np.array(bu + fu, np.float32), (0, 1, 0))


# ===================================================================== additive particles (vectorised)
class Glow:
    """additive glowing particles, the same instance layout as scene.Particles.array()"""
    F = ('px', 'py', 'pz', 'vx', 'vy', 'vz', 'age', 'life', 's0', 's1', 'r0', 'g0', 'b0', 'a0', 'r1', 'g1', 'b1', 'a1',
         'kind', 'grav', 'drag', 'rot')

    def __init__(self, seed=5):
        self.d = {f: np.zeros(0) for f in self.F}
        self.rng = np.random.default_rng(seed)

    def emit(self, pos, vel, life, s0, s1, c0, c1, kind=0, grav=0.0, drag=0.0, n=1, spread=0.0, vspread=0.0):
        r = self.rng
        pos = np.asarray(pos, float)
        vel = np.asarray(vel, float)
        if pos.ndim == 1:
            pos = np.broadcast_to(pos, (n, 3))
        if vel.ndim == 1:
            vel = np.broadcast_to(vel, (len(pos), 3))
        n = len(pos)
        pos = pos + (r.random((n, 3)) - 0.5) * 2 * np.asarray(spread, float)
        vel = vel + (r.random((n, 3)) - 0.5) * 2 * np.asarray(vspread, float)
        new = dict(px=pos[:, 0], py=pos[:, 1], pz=pos[:, 2], vx=vel[:, 0], vy=vel[:, 1], vz=vel[:, 2], age=np.zeros(n),
                   life=np.asarray(life, float) * (0.8 + 0.4 * r.random(n)) if np.ndim(life) == 0 else np.asarray(life, float),
                   s0=np.full(n, s0), s1=np.full(n, s1), kind=np.full(n, kind), grav=np.full(n, grav), drag=np.full(n, drag),
                   rot=r.random(n) * 6.283)
        for i, ch in enumerate('rgba'):
            new[ch + '0'] = np.full(n, c0[i])
            new[ch + '1'] = np.full(n, c1[i])
        for f in self.F:
            self.d[f] = np.concatenate([self.d[f], new[f]])

    def step(self, dt):
        d = self.d
        d['age'] = d['age'] + dt
        keep = d['age'] < d['life']
        for f in self.F:
            d[f] = d[f][keep]
        d['vy'] = d['vy'] + d['grav'] * dt
        k = np.maximum(0.0, 1 - d['drag'] * dt)
        for a in ('vx', 'vy', 'vz'):
            d[a] = d[a] * k
        d['px'] = d['px'] + d['vx'] * dt
        d['py'] = d['py'] + d['vy'] * dt
        d['pz'] = d['pz'] + d['vz'] * dt

    def array(self, extra=None):
        d = self.d
        n = len(d['px'])
        out = np.zeros((n, 10), 'f4')
        if n:
            k = d['age'] / d['life']
            out[:, 0], out[:, 1], out[:, 2] = d['px'], d['py'], d['pz']
            out[:, 3] = d['s0'] + (d['s1'] - d['s0']) * k
            for i, ch in enumerate('rgba'):
                out[:, 4 + i] = d[ch + '0'] + (d[ch + '1'] - d[ch + '0']) * k
            out[:, 8] = d['rot'] + d['age'] * 1.5
            out[:, 9] = d['kind']
        if extra is not None and len(extra):
            out = np.concatenate([out, np.asarray(extra, 'f4')])
        return out if len(out) else None


def glow_points(pts, size, col, kind=0, rot=0.0):
    """one-frame additive points (beams, rings): (k,10) instance rows"""
    pts = np.asarray(pts, float)
    out = np.zeros((len(pts), 10), 'f4')
    out[:, :3] = pts
    out[:, 3] = size
    out[:, 4:8] = col
    out[:, 8] = rot
    out[:, 9] = kind
    return out


# ===================================================================== renderer fix-up
class _CtxProxy:
    """render.py sets ctx.depth_mask around its translucent and particle passes, but on moderngl 5.x the depth
    mask belongs to the framebuffer (a Context attribute is silently ignored), so those passes still write depth
    and overlapping particles clip each other. This proxy forwards everything to the real context and routes
    depth_mask to the main framebuffer (the only place render.py toggles it)."""

    def __init__(self, ctx, fbo):
        object.__setattr__(self, '_ctx', ctx)
        object.__setattr__(self, '_fbo', fbo)

    def __getattr__(self, k):
        return getattr(self._ctx, k)

    def __setattr__(self, k, v):
        if k == 'depth_mask':
            self._fbo.depth_mask = v
        else:
            setattr(self._ctx, k, v)


def fix_depth_mask(R):
    if not isinstance(R.ctx, _CtxProxy):
        R.ctx = _CtxProxy(R.ctx, R.fbo)
    return R


# ===================================================================== environment
def env_tide():
    """the Tidewake Sea: sky #3C9BD6, fog #A8E6E0 (pushed out for cinematic distance), water #2FC4D8"""
    sky = np.array(c01(SKY_RGB))
    fog = np.array(c01(FOG_RGB))
    return dict(sun=(0.42, 0.74, 0.52), sun_col=(1.22, 1.16, 1.04), amb_top=(0.50, 0.66, 0.78), amb_bot=(0.26, 0.34, 0.38),
                fog_col=tuple(fog * 0.96), fog_near=110, fog_far=520, sky_top=tuple(sky * np.array((0.78, 0.86, 0.95))),
                sky_hor=tuple(fog * 0.96), sky_bot=tuple(fog * 0.96), stars=0.0, rim=(0.30, 0.52, 0.62),
                shadow_radius=90, vignette=0.32, grade=(0.98, 1.0, 1.02), glow_gain=1.5, sun_disc=(1.1, 1.05, 0.9),
                clouds=0.55, cloud_col=(0.94, 0.97, 1.0), bloom=0.9)


# ===================================================================== Cinderwake
class Leviathan:
    """the shipped Cinderwake model + stage textures + animations, and the charge-glow overlay geometry
    (gen_kaiju.glow_model from gen_cinderwake's GLOW_LEAVES): a leaf is shown when charge >= its threshold."""

    def __init__(self, phases=(1, 2, 3)):
        import cw_model, cw_paint, cw_anims, gen_cinderwake, gen_kaiju
        from render import model_mesh, world_matrix
        self._mm, self._wm = model_mesh, world_matrix
        self.S = cw_anims.SCALE / 16
        self.M = cw_model.build()
        self.M.pack()
        self.A = cw_anims.build_all(self.M)
        self.tex = cw_paint.paint_model(self.M, phases)
        spec = gen_cinderwake.spec()
        self.G = gen_kaiju.glow_model(spec, self.M)
        self.gtex = gen_kaiju.paint_glow_model(spec, self.G)
        self.leaves = [(leaf, int(re.search(r'>=\s*(\d+)', expr).group(1))) for leaf, _, _, expr in spec.glow['leaves']]
        self.W, self.H = self.M.tex_w, self.M.tex_h
        self.AW = max(self.W, self.G.tex_w)
        self.AH = self.H + self.G.tex_h

    def atlas(self, phase):
        """[body texture; glow overlay] on top, the same tinted for under the water below"""
        im = Image.new('RGBA', (self.AW, self.AH), (0, 0, 0, 255))
        im.paste(self.tex[phase], (0, 0))
        im.paste(self.gtex, (0, self.H))
        a = np.asarray(im).astype(float)
        u = a.copy()
        u[..., :3] *= np.array(UNDERWATER[2])
        return Image.fromarray(np.clip(np.concatenate([a, u], 0), 0, 255).astype(np.uint8), 'RGBA')

    def pose(self, lst, lt, weights=None):
        from molang import pose_from_anims
        anims = [(self.A['base'], lt)] + [(self.A[n], t) for n, t in lst]
        ws = None if weights is None else [1.0] + list(weights)
        return pose_from_anims(anims, {'Q': {'life_time': lt}}, ws)

    def build(self, lst, pos, yaw, lt, charge=0, weights=None, extra_pose=None):
        """-> (vertex data for slot 0, locator fn at(bone, loc_name), world matrix, bone mats)"""
        from geo import bone_matrices, to3
        pose = self.pose(lst, lt, weights)
        if extra_pose:
            for b, p in extra_pose.items():
                q = pose.setdefault(b, {'rot': [0, 0, 0], 'pos': [0, 0, 0]})
                q['rot'] = [a + c for a, c in zip(q['rot'], p.get('rot', (0, 0, 0)))]
                q['pos'] = [a + c for a, c in zip(q['pos'], p.get('pos', (0, 0, 0)))]
        mats = bone_matrices(self.M, pose)
        Wm = self._wm(np.array(pos, float), yaw, self.S)
        body = self._mm(self.M, mats, Wm, 0)
        body[:, 6] *= self.W / self.AW
        body[:, 7] *= self.H / self.AH
        parts = [body]
        hidden = tuple(l for l, th in self.leaves if charge < th)
        if len(hidden) < len(self.leaves):
            gm = bone_matrices(self.G, pose)
            g = self._mm(self.G, gm, Wm, 0, hidden=hidden + tuple(self.M.order))
            if len(g):
                g[:, 6] *= self.G.tex_w / self.AW
                g[:, 7] = (g[:, 7] * self.G.tex_h + self.H) / self.AH
                parts.append(g)

        data = np.concatenate(parts)
        data[:, 7] *= 0.5
        tri = data.reshape(-1, 3, 9)
        under = tri[:, :, 1].max(1) < SURFACE_Y - 0.05
        tri[under, :, 7] += 0.5

        def at(bone, loc):
            p = self.M.bones[bone].locators[loc]
            return (Wm @ (mats[bone] @ np.r_[to3(p), 1.0]))[:3]

        def pt(bone, p):
            return (Wm @ (mats[bone] @ np.r_[to3(p), 1.0]))[:3]
        at.pt = pt
        return data, at, Wm, mats

    def lowest(self, data):
        return float(data[:, 1].min())
