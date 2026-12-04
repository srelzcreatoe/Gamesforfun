#!/usr/bin/env python3
"""Vanilla-style 16x16 textures for the Vorthanax add-on.

Four dimensions:
  * The Shattered Rift  - floating sky islands (Aether clouds + End voidstone + Nether embers)
  * The Ember Abyss     - black cinder rock, molten cracks, red-grey ash
  * The Tidewake Sea    - bright tropical sea: grey-teal reef stone, barnacles, glowing anemones
  * The Glowscar Wastes - irradiated ruins: ashen soil, green-grey scarstone, rust, toxic crystal

Writes
  assets_src/textures/blocks/*.png   block textures (16x16; portals and glow_sludge are 16x256 flipbooks)
  assets_src/textures/items/*.png    16x16 item icons (transparent background)
  preview/dev/texture_sheet.png      8x nearest-neighbour contact sheet for review

Style rules (vanilla look):
  * every texture is drawn from a small hand-picked palette (4-8 shades per material, see
    PALETTES), no gradients / blur / anti-aliasing. Noise is only used as an intermediate
    field that is quantised by rank, so each shade gets an exact share of the pixels and
    forms 2-4 px clusters
  * light comes from the top-left (bright top/left bevels, dark bottom/right)
  * items: hand-written pixel maps (or small (s,t) diagonal constructions for long tools),
    1 px outline in a very dark tint of the material; tools run bottom-left -> top-right
  * deterministic: all randomness comes from numpy Generators seeded with crc32(name)

Run:  python3 gen_textures.py
"""
import os
import zlib

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
BLOCK_DIR = os.path.join(ROOT, 'assets_src', 'textures', 'blocks')
ITEM_DIR = os.path.join(ROOT, 'assets_src', 'textures', 'items')
SHEET = os.path.join(ROOT, 'preview', 'dev', 'texture_sheet.png')
FONT = os.path.join(ROOT, '.ext', 'gfonts', 'ofl', 'pixelifysans', 'PixelifySans[wght].ttf')
N = 16


# =====================================================================================
# PALETTES  (dark -> light; reuse these for anything else in the two dimensions)
# =====================================================================================
# --- The Shattered Rift ---------------------------------------------------------------
VOID = ['1a1424', '261f35', '312944', '3b3251', '463c5f', '554a70', '8f80bd', 'c4b6ea']
#        0 pit     1 dark    2 shade   3 base    4 light   5 rim     6 lilac   7 pale lilac speck
SOIL = ['2e1f2a', '3c2935', '4b3443', '5a4052', '6b4e60', '7e5f71']           # rift soil
TURF = ['56808a', '6a9894', '82ae9e', '9cc2b2', 'b6cad6', 'cdd0ee', 'f2fffb']  # 6 = glint
CLOUD = [('dcc0d6', 158), ('e8cee2', 170), ('f2dcec', 182), ('fbe9f4', 194), ('fff7fb', 208)]
STORM = [('211830', 205), ('2b2040', 196), ('362a50', 186), ('443664', 177), ('544478', 168),
         ('b896f0', 232), ('f2e8ff', 245)]
AMETH = ['2c1450', '45216f', '5d2f92', '7840b4', '9a5fd4', 'c193ef', 'ead8ff']  # rift crystal
EMBER = ['5a1206', '8e1e0c', 'c8360e', 'f06a16', 'ffa22a', 'ffd660', 'fff2b4']  # ember crystal
BARK = ['1e1122', '2c1a32', '3a2442', '482e52', '5a3c68', '7a5490']           # riftwood bark
PLANK = ['3a263e', '4e3654', '5e4464', '6c5072', '7a5e80', '8a6c90']          # riftwood planks
CORE = ['a58cc4', 'c8b4e4']                                                    # log-top core
LEAF = ['6a1650', '8c2a6c', 'ae3e8a', 'cc58a6', 'e67cc0', 'ffc8ec']           # 5 = glow speck
PORTAL = [('12061e', 230), ('260b40', 224), ('42136c', 214), ('64209c', 202), ('8c32c4', 190),
          ('b84ed8', 178), ('e084f0', 166), ('ffe8ff', 230)]
SHELL = ['07050b', '130f1c', '211a30', '302644', '44365e', '5c3e8e', '8c66cc']  # hydra egg shell
CRACK = ['4e2088', '9c56ec', 'e0c4ff', 'fff6ff']                               # glowing cracks
# --- The Ember Abyss ------------------------------------------------------------------
CINDER = ['0f0d0f', '191618', '231f21', '2e292a', '3a3434', '4a4342', '5c5452']
MOLTEN = ['4a0e06', '8a1c08', 'cc3a0c', 'f46c14', 'ffa632', 'ffdc72', 'fff4c0']
ASH = [('584242', 152), ('6a5250', 164), ('7c6260', 176), ('907472', 188), ('a68886', 200),
       ('ff8a3a', 228)]
ESOIL = ['200d0c', '2c1310', '3a1915', '48211a', '582a20', '6a3628']
CRIMSON = ['4c0b14', '68111a', '841a22', 'a0262a', 'ba3632', 'd24c3a']
ASHFLECK = ['5c5658', '78706f', '948c8a', 'b2aaa6']
FIRE_PORTAL = [('0c0404', 230), ('2a0806', 224), ('520e08', 214), ('8a1c0a', 202), ('c2360e', 190),
               ('ea6416', 178), ('ffa030', 166), ('fff0b0', 230)]
# --- The Tidewake Sea -----------------------------------------------------------------
REEF = ['223234', '2e4244', '3b5355', '4a6566', '587676', '688886', '7b9a96', '96b2ac']
#        0 pit     1 dark    2 shade   3 base    4 light   5 rim     6 pale    7 speck
BARNACLE = ['4e4a3e', '9a9478', 'cfc8aa', 'f4f0dc']           # opening, shaded, cream, white top
ALGAE = ['3c6c30', '62a044']
ANEMONE = ['0c3a62', '1468a4', '22a0dc', '5cd0f4', 'aef0ff', 'f6ffff']  # deep rim .. hot core
CORAL = ['6e1e32', 'a8344c', 'dc5c70', 'fa8c8e', 'ffc2b0']    # coral pink (items)
PRISM = ['143836', '22564e', '33766a', '4c9a88', '6ebaa6', '9cdac4']  # prismarine teal (items)
TIDE_PORTAL = [('03213a', 230), ('063a58', 224), ('095674', 214), ('0d7888', 202), ('199e9c', 190),
               ('3cc6b6', 178), ('88ead6', 166), ('f6fffc', 235)]
# --- The Glowscar Wastes --------------------------------------------------------------
ASHEN = ['3a3832', '57544c', '646158', '716e64', '7e7b70', '8b887c', '9a978a', 'b2afa2']
OLIVE = ['3a3a2c', '56553f', '636249', '706f53', '7d7b5d', '8a8767', '9a9672', 'b2ad86']  # same values, olive cast
SCAR = ['171c1a', '222a26', '2d3631', '39433d', '454f48', '515d55', '606c63', '748177']
FISSION = ['0a2a0a', '1a5a12', '2e8a1a', '4cb424', '7ad832', 'b8f45c', 'f0ffc4']
STEEL = ['191c1e', '25292c', '33383b', '42484b', '545b5e', '6c7477', '8c9497']
RUST = ['32160c', '532410', '783616', '9c4a1c', 'bc6426', 'd8863a']
SLUDGE = ['0a1c06', '12300a', '1c480e', '2a6612', '3e8a16', '5cae1c', '94d62a', 'dcfc78']
SCAR_PORTAL = [('041206', 230), ('0a2a0c', 224), ('124a12', 214), ('1e701a', 202), ('3a981e', 190),
               ('72c426', 178), ('baec4c', 166), ('f6ffcc', 235)]


def C(h, a=255):
    h = h.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def pal(entries):
    """palette list -> (n,4) uint8. entry = 'rrggbb' or ('rrggbb', alpha)."""
    return np.array([C(*e) if isinstance(e, tuple) else C(e) for e in entries], np.uint8)


# =====================================================================================
# helpers
# =====================================================================================
def rng(name):
    return np.random.default_rng(zlib.crc32(name.encode('utf-8')))


def wrap_blur(a, rx=1, ry=1):
    """Box blur with wrap-around (keeps textures tileable). Only used BEFORE quantising."""
    out = np.zeros(a.shape, float)
    for dy in range(-ry, ry + 1):
        for dx in range(-rx, rx + 1):
            out += np.roll(a, (dy, dx), (0, 1))
    return out / ((2 * rx + 1) * (2 * ry + 1))


def cluster(r, rx=1, ry=1, grain=0.35, shape=(N, N)):
    """White noise lightly blurred: quantising this gives 2-4 px clusters + a little dither."""
    n = r.random(shape)
    return wrap_blur(n, rx, ry) * (1 - grain) + n * grain


def relief(f, k=0.8):
    """Emboss lit from the top-left: slopes that face up-left get brighter."""
    tl = (np.roll(f, 1, 0) + np.roll(f, 1, 1)) / 2
    return f + k * (f - tl)


def levels(f, weights, mask=None):
    """Quantise by rank: level i receives weights[i] share of the (masked) pixels."""
    w = np.asarray(weights, float)
    w = w / w.sum()
    out = np.zeros(f.shape, int)
    sel = np.ones(f.shape, bool) if mask is None else mask
    vals = f[sel]
    order = np.argsort(vals, kind='stable')
    cuts = np.round(np.cumsum(w) * vals.size).astype(int)
    lev = np.zeros(vals.size, int)
    start = 0
    for i, c in enumerate(cuts):
        lev[order[start:c]] = i
        start = c
    out[sel] = lev
    return out


def paint(idx, palette):
    return pal(palette)[idx]


def neighbours4(mask):
    return (np.roll(mask, 1, 0) | np.roll(mask, -1, 0) | np.roll(mask, 1, 1) | np.roll(mask, -1, 1)) & ~mask


PIT_SHAPES = [[(0, 0)], [(0, 0), (1, 0)], [(0, 0), (0, 1)], [(0, 0), (1, 0), (0, 1)],
              [(0, 0), (1, 0), (1, 1)], [(0, 0), (1, 0), (0, 1), (1, 1)]]


def stamp_pits(idx, r, count, dark, mid, rim, taken=None, shapes=PIT_SHAPES, region=None):
    """Small holes: darkest pixel top-left, lit rim on their lower-right edge. Wraps."""
    H, W = idx.shape
    taken = np.zeros((H, W), bool) if taken is None else taken
    placed = 0
    for _ in range(600):
        if placed >= count:
            break
        sh = shapes[int(r.integers(len(shapes)))]
        x0, y0 = int(r.integers(W)), int(r.integers(H))
        cells = [((x0 + dx) % W, (y0 + dy) % H) for dx, dy in sh]
        if region is not None and not all(region[y, x] for x, y in cells):
            continue
        halo = {((x + dx) % W, (y + dy) % H) for x, y in cells for dx in (-1, 0, 1, 2) for dy in (-1, 0, 1, 2)}
        if any(taken[y, x] for x, y in halo):
            continue
        first = min(cells, key=lambda p: (p[0] + p[1], p[1]))
        for (x, y) in cells:
            idx[y, x] = dark if (x, y) == first else mid
        cs = set(cells)
        for x, y in cells:
            for dx, dy in ((1, 0), (0, 1)):
                p = ((x + dx) % W, (y + dy) % H)
                if p not in cs and (region is None or region[p[1], p[0]]):
                    idx[p[1], p[0]] = rim
        for x, y in halo:
            taken[y, x] = True
        placed += 1
    return taken


def scatter(idx, r, count, value, taken=None, region=None, spacing=1):
    H, W = idx.shape
    taken = np.zeros((H, W), bool) if taken is None else taken
    placed = 0
    for _ in range(600):
        if placed >= count:
            break
        x, y = int(r.integers(W)), int(r.integers(H))
        if taken[y, x] or (region is not None and not region[y, x]):
            continue
        idx[y, x] = value
        for dy in range(-spacing, spacing + 1):
            for dx in range(-spacing, spacing + 1):
                taken[(y + dy) % H, (x + dx) % W] = True
        placed += 1
    return taken


def brick_masks(rows):
    """rows: list of (height, [joint x columns]). Mortar = last line of each row + joints.
    Returns mortar, top, left, bottom, right edge masks and a per-pixel brick id."""
    mortar = np.zeros((N, N), bool)
    bid = np.zeros((N, N), int)
    y = 0
    for i, (h, js) in enumerate(rows):
        mortar[y + h - 1, :] = True
        for j in js:
            mortar[y:y + h - 1, j] = True
        for x in range(N):
            seg = sum(1 for j in js if j < x) % max(1, len(js))
            bid[y:y + h, x] = i * 10 + seg
        y += h
    m = mortar
    top = ~m & np.roll(m, 1, 0)
    left = ~m & np.roll(m, 1, 1)
    bottom = ~m & np.roll(m, -1, 0)
    right = ~m & np.roll(m, -1, 1)
    return m, top, left, bottom, right, bid


def wrapped_voronoi(seeds, metric='l2', aspect=1.0):
    """Tileable voronoi. Returns cell id and the wrapped offset of each pixel to its seed."""
    yy, xx = np.mgrid[0:N, 0:N]
    best = np.full((N, N), 1e9)
    cell = np.zeros((N, N), int)
    ox = np.zeros((N, N))
    oy = np.zeros((N, N))
    for i, (sx, sy) in enumerate(seeds):
        dx = (xx - sx + N / 2) % N - N / 2
        dy = (yy - sy + N / 2) % N - N / 2
        if metric == 'l1':
            d = np.abs(dx) + np.abs(dy) * aspect
        else:
            d = dx * dx + dy * dy * aspect
        d = d + i * 1e-3
        closer = d < best
        best[closer] = d[closer]
        cell[closer] = i
        ox[closer] = dx[closer]
        oy[closer] = dy[closer]
    return cell, ox, oy


# =====================================================================================
# THE SHATTERED RIFT - blocks
# =====================================================================================
def voidstone_idx(name='voidstone'):
    """End-stone structure in slate violet: soft low-contrast base, pits with lit rims,
    and pale lilac specks."""
    r = rng(name)
    f = relief(cluster(r, 1, 1, 0.4), 0.7)
    idx = levels(f, [0.16, 0.42, 0.30, 0.12]) + 2           # VOID 2..5
    taken = stamp_pits(idx, r, 9, 0, 1, 5)
    scatter(idx, r, 5, 6, taken=taken)
    scatter(idx, r, 2, 7, taken=taken)
    return idx


def tex_voidstone():
    return paint(voidstone_idx(), VOID)


def tex_voidstone_bricks():
    """Vanilla stone-brick layout: two 8px courses, running bond (joint at x=15 / x=7)."""
    r = rng('voidstone_bricks')
    m, top, left, bottom, right, bid = brick_masks([(8, [15]), (8, [7])])
    f = relief(cluster(r, 1, 1, 0.45), 0.5)
    idx = levels(f, [0.2, 0.55, 0.25]) + 2                    # 2..4 interior
    for b in np.unique(bid):                                  # some bricks a shade darker
        if r.random() < 0.35:
            idx[(bid == b) & (idx > 2)] -= 1
    idx[top | left] = 5
    idx[bottom | right] = 2
    idx[top & right] = 3
    idx[bottom & left] = 3
    interior = ~(m | top | left | bottom | right)
    stamp_pits(idx, r, 4, 1, 1, 4, region=interior,
               shapes=[[(0, 0)], [(0, 0), (1, 0)], [(0, 0), (0, 1)]])
    idx[m] = 0
    mm = np.argwhere(m)                                       # mortar not uniform black
    for k in r.choice(len(mm), 6, replace=False):
        idx[tuple(mm[k])] = 1
    return paint(idx, VOID)


def tex_polished_voidstone():
    r = rng('polished_voidstone')
    f = cluster(r, 1, 1, 0.3)
    idx = levels(f, [0.18, 0.62, 0.20]) + 2                   # mostly flat base
    idx[0, :] = 5                                             # outer bevel
    idx[:, 0] = 5
    idx[15, :] = 1
    idx[:, 15] = 1
    idx[0, 15] = 3
    idx[15, 0] = 3
    idx[1, 1:15] = 4                                          # inner bevel
    idx[1:15, 1] = 4
    idx[14, 1:15] = 2
    idx[1:14, 14] = 2
    idx[1, 14] = 3
    idx[14, 1] = 3
    region = np.zeros((N, N), bool)
    region[2:14, 2:14] = True
    scatter(idx, r, 3, 6, region=region, spacing=2)
    return paint(idx, VOID)


HYDRA_GLYPH = [          # raised relief inside the chiseled panel; E = glowing eye
    "...ggg...",
    "...gEg...",
    "gg..g..gg",
    "gEg.g.gEg",
    ".g..g..g.",
    ".gg.g.gg.",
    "..ggggg..",
    "...ggg...",
    "..gg.gg..",
]


def tex_chiseled_voidstone():
    """2px brick frame around a recessed panel carrying a raised three-headed hydra sigil
    with glowing purple eyes."""
    r = rng('chiseled_voidstone')
    noise = levels(cluster(r, 1, 1, 0.5), [0.3, 0.5, 0.2])
    idx = np.full((N, N), 3)
    m = np.zeros((N, N), bool)                     # mortar: tile edges + brick joints
    m[15, :] = True
    m[:, 15] = True
    for (x, y) in [(7, 0), (7, 1), (8, 13), (8, 14), (0, 6), (1, 6), (13, 9), (14, 9)]:
        m[y, x] = True
    band = np.zeros((N, N), bool)
    band[0:2, 0:15] = True
    band[13:15, 0:15] = True
    band[0:15, 0:2] = True
    band[0:15, 13:15] = True
    band &= ~m
    idx[band] = 3 + (noise[band] > 1)
    edge = m | ~band
    top = band & np.roll(edge, 1, 0)
    left = band & np.roll(edge, 1, 1)
    bottom = band & np.roll(edge, -1, 0)
    right = band & np.roll(edge, -1, 1)
    idx[top | left] = 5
    idx[bottom | right] = 2
    idx[top & right] = 3
    idx[bottom & left] = 3
    idx[m] = 0
    # recessed panel x,y = 2..12
    panel = np.zeros((N, N), bool)
    panel[2:13, 2:13] = True
    idx[panel] = 1 + (noise[panel] == 2)
    idx[2, 2:13] = 0                               # shadow under the upper lip
    idx[2:13, 2] = 0
    idx[12, 3:13] = 3                              # lit lower lip
    idx[3:13, 12] = 3
    gm = np.zeros((N, N), bool)
    eyes = []
    for gy, rw in enumerate(HYDRA_GLYPH):
        for gx, ch in enumerate(rw):
            if ch in 'gE':
                gm[gy + 3, gx + 3] = True
            if ch == 'E':
                eyes.append((gx + 3, gy + 3))
    for y, x in np.argwhere(gm):
        idx[y, x] = 4
    for y, x in np.argwhere(gm):
        if not gm[y - 1, x] or not gm[y, x - 1]:
            idx[y, x] = 5                          # lit top/left of the relief
        for dx, dy in ((1, 0), (0, 1), (1, 1)):
            if panel[y + dy, x + dx] and not gm[y + dy, x + dx] and idx[y + dy, x + dx] != 3:
                idx[y + dy, x + dx] = 0            # drop shadow toward bottom-right
    rgba = paint(idx, VOID)
    for (x, y) in eyes:
        rgba[y, x] = C('f0dcff')
        rgba[y + 1, x] = C('a060f0') if gm[y + 1, x] else rgba[y + 1, x]
    return rgba


def tex_rift_soil():
    r = rng('rift_soil')
    f = cluster(r, 1, 1, 0.4)
    idx = levels(f, [0.06, 0.17, 0.30, 0.27, 0.14, 0.06])
    stamp_pits(idx, r, 3, 0, 1, 4, shapes=[[(0, 0)], [(0, 0), (1, 0)]])
    return paint(idx, SOIL)


def turf_idx(name='rift_turf_top'):
    r = rng(name)
    f = relief(cluster(r, 1, 1, 0.5), 0.4)
    idx = levels(f, [0.06, 0.16, 0.30, 0.26, 0.15, 0.07])
    scatter(idx, r, 4, 6, spacing=3)
    return idx


def tex_rift_turf_top():
    return paint(turf_idx(), TURF)


FRINGE = [3, 4, 3, 3, 4, 5, 4, 3, 3, 3, 4, 3, 5, 4, 3, 4]   # vanilla-like grass_side drip


def overhang(base_rgba, top_rgba, top_dark, below_dark, depth=FRINGE, light=None):
    """vanilla grass_side: base block with an irregular fringe of the top material."""
    out = base_rgba.copy()
    for x in range(N):
        d = depth[x]
        for y in range(d):
            out[y, x] = top_rgba[y, x]
        out[d - 1, x] = top_dark
        if light is not None and light[x % len(light)] is not None:
            out[0, x] = light[x % len(light)]
        out[d, x] = below_dark
    return out


def tex_rift_turf_side():
    soil = tex_rift_soil()
    top = paint(np.clip(turf_idx('rift_turf_side'), 1, 5), TURF)
    return overhang(soil, top, C(TURF[1]), C(SOIL[1]))


def tex_rift_cloud():
    r = rng('rift_cloud')
    f = cluster(r, 2, 1, 0.3)
    idx = levels(f, [0.12, 0.22, 0.32, 0.24, 0.10])
    for _ in range(3):                                         # brighter puffs
        x, y = int(r.integers(N)), int(r.integers(N))
        for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1), (1, -1)):
            idx[(y + dy) % N, (x + dx) % N] = 4
    return paint(idx, CLOUD)


def tex_storm_cloud():
    r = rng('storm_cloud')
    f = cluster(r, 2, 1, 0.3)
    idx = levels(f, [0.10, 0.22, 0.32, 0.24, 0.12])
    for _ in range(3):                                         # tiny sparks
        x, y = int(r.integers(N)), int(r.integers(N))
        idx[y, x] = 6
        for dx, dy in ((1, 0), (0, 1), (-1, 0), (0, -1)):
            if r.random() < 0.6:
                idx[(y + dy) % N, (x + dx) % N] = 5
    return paint(idx, STORM)


SHARDS = {
    # ember crystal shards stamped into the voidstone (k dark rim, 1..6 = EMBER index)
    'tall': ["..6.",
             ".56.",
             ".453",
             "4532",
             "k32k",
             ".kk."],
    'lean': ["...6",
             "..54",
             ".542",
             "k43k",
             ".kk."],
    'small': [".5.",
              "443",
              "k2k"],
}


def stamp_shard(rgba, shape, x0, y0):
    for dy, rw in enumerate(shape):
        for dx, ch in enumerate(rw):
            if ch == '.':
                continue
            col = C('3a1410') if ch == 'k' else C(EMBER[int(ch)])
            rgba[(y0 + dy) % N, (x0 + dx) % N] = col


def tex_ember_crystal_ore():
    rgba = paint(voidstone_idx(), VOID)          # same stone as voidstone, like vanilla ores
    stamp_shard(rgba, SHARDS['tall'], 2, 2)
    stamp_shard(rgba, SHARDS['lean'], 9, 7)
    stamp_shard(rgba, SHARDS['small'], 4, 11)
    return rgba


def crystal_block(name, palette, n_seeds=6, base=(2, 3, 3)):
    """Amethyst-like faceted block: L1 voronoi gives 45-degree facet edges; each facet has a
    lit upper-left half; facet edges bevelled (lit top/left, dark bottom/right)."""
    r = rng(name)
    seeds = r.random((n_seeds, 2)) * N
    cell, ox, oy = wrapped_voronoi(seeds, 'l1')
    shade = r.choice(list(base), n_seeds)
    idx = shade[cell] + ((ox + oy) < 0)
    top = cell != np.roll(cell, 1, 0)
    left = cell != np.roll(cell, 1, 1)
    bottom = cell != np.roll(cell, -1, 0)
    right = cell != np.roll(cell, -1, 1)
    idx[bottom | right] = 1
    idx[top | left] = 5
    idx[(top | left) & (bottom | right)] = 2
    scatter(idx, r, 3, 6, region=top | left, spacing=4)
    return paint(idx, palette)


def tex_rift_crystal_block():
    return crystal_block('rift_crystal_block', AMETH)


def tex_riftwood_log():
    r = rng('riftwood_log')
    col = wrap_blur(r.random((1, N)), 1, 0)
    streak = wrap_blur(r.random((N, N)), 0, 3)
    f = np.repeat(col, N, 0) * 0.55 + streak * 0.45
    idx = levels(f, [0.14, 0.24, 0.30, 0.22, 0.10])          # 0..4
    for _ in range(7):        # furrows: dark vertical cracks with a lit violet ridge on their left
        x, y0, ln = int(r.integers(N)), int(r.integers(N)), int(r.integers(3, 8))
        for y in range(y0, y0 + ln):
            idx[y % N, x] = 0
            if idx[y % N, (x - 1) % N] > 0:
                idx[y % N, (x - 1) % N] = 5
    return paint(idx, BARK)


def tex_riftwood_log_top():
    """Bark rim, a dark cambium line, warped rings and a pale lilac heart."""
    r = rng('riftwood_log_top')
    rgba = np.zeros((N, N, 4), np.uint8)
    bark = levels(cluster(r, 1, 1, 0.5), [0.3, 0.4, 0.3]) + 1
    warp = wrap_blur(r.random((N, N)), 2, 2)
    warp = (warp - warp.mean()) / (warp.std() + 1e-9)
    for y in range(N):
        for x in range(N):
            dx, dy = abs(x - 7.5), abs(y - 7.5)
            cheb = max(dx, dy)
            if cheb >= 7.5:
                rgba[y, x] = C(BARK[bark[y, x]])
                continue
            if cheb >= 6.5:
                rgba[y, x] = C(PLANK[1] if (x * 7 + y * 3) % 5 else PLANK[0])
                continue
            d = 0.5 * cheb + 0.5 * np.hypot(dx, dy) + 0.22 * warp[y, x]
            ring = (d - 1.9) / 1.55
            if d < 1.35:
                rgba[y, x] = C(CORE[1] if (x + y) % 2 else CORE[0])
            elif d < 1.9:
                rgba[y, x] = C(CORE[0])
            elif ring % 1.0 < 0.28:
                rgba[y, x] = C(PLANK[1])                # dark ring line
            else:
                rgba[y, x] = C(PLANK[4] if int(ring) % 2 == 0 else PLANK[3])
    return rgba


def tex_riftwood_planks():
    """Vanilla plank layout: four 4px boards, dark seam under each, staggered end joints,
    long horizontal grain."""
    r = rng('riftwood_planks')
    joints = [[12], [5], [14], [8]]
    m, top, left, bottom, right, bid = brick_masks([(4, j) for j in joints])
    grain = wrap_blur(r.random((N, N)), 2, 0) * 0.8 + r.random((N, N)) * 0.2
    idx = levels(grain, [0.10, 0.34, 0.42, 0.14], mask=~m) + 1   # 1..4
    for b in np.unique(bid):
        if r.random() < 0.35:
            idx[(bid == b) & (idx > 1)] -= 1
        elif r.random() < 0.3:
            idx[(bid == b) & (idx == 4)] = 5
    for _ in range(5):                                           # dark grain streaks
        x0, y0, ln = int(r.integers(N)), int(r.integers(N)), int(r.integers(3, 6))
        for k in range(ln):
            if not m[y0, (x0 + k) % N]:
                idx[y0, (x0 + k) % N] = 1
    idx[m] = 0
    return paint(idx, PLANK)


def tex_riftwood_leaves():
    r = rng('riftwood_leaves')
    f = cluster(r, 1, 1, 0.55)
    hole = levels(f, [0.24, 0.76]) == 0
    g = relief(cluster(r, 1, 1, 0.5), 0.5)
    idx = levels(g, [0.12, 0.25, 0.33, 0.20, 0.10], mask=~hole)
    up = np.roll(hole, 1, 0) | np.roll(hole, 1, 1)
    dn = np.roll(hole, -1, 0) | np.roll(hole, -1, 1)
    idx[~hole & up & (idx < 4)] += 1
    idx[~hole & dn & ~up & (idx > 0)] -= 1
    scatter(idx, r, 3, 5, region=~hole & ~dn, spacing=3)
    rgba = paint(idx, LEAF)
    rgba[hole] = 0
    return rgba


def portal_frames(name, palette, spin=1, frames=16):
    """Tileable swirl: a central vortex (2 arms, half a turn per loop) blended into a
    periodic flow field that is 0 at the tile border, plus orbiting sparks."""
    r = rng(name)
    grain = r.random((N, N))
    yy, xx = np.mgrid[0:N, 0:N].astype(float)
    dx, dy = xx - 7.5, yy - 7.5
    rad = np.hypot(dx, dy)
    th = np.arctan2(dy, dx) * spin
    w = np.clip((6.8 - rad) / 3.2, 0, 1)
    sparks = [(r.random() * 2 * np.pi, 2.2 + r.random() * 3.8) for _ in range(4)]
    out = []
    for f in range(frames):
        t = f / frames
        spiral = np.sin(2 * th + 0.95 * rad - 2 * np.pi * t)
        flow = 0.5 * np.sin(2 * np.pi * (xx + yy) / N + 2 * np.pi * t) + \
            0.5 * np.sin(2 * np.pi * (2 * xx - yy) / N - 2 * np.pi * t)
        v = w * spiral + (1 - w) * flow + (grain - 0.5) * 0.35
        v -= 1.1 * np.exp(-(rad ** 2) / 5.0)                   # dark depth in the eye
        idx = levels(v, [0.10, 0.14, 0.18, 0.18, 0.16, 0.14, 0.10])
        for a0, rr in sparks:
            a = a0 + 2 * np.pi * t * spin
            sx = int(round(7.5 + rr * np.cos(a))) % N
            sy = int(round(7.5 + rr * np.sin(a))) % N
            idx[sy, sx] = 7
        out.append(paint(idx, palette))
    return np.concatenate(out, 0)


def tex_rift_portal():
    return portal_frames('rift_portal', PORTAL, spin=1)


SCALE_DEPTH = {0: 3, 1: 3, 2: 2, 3: 1, 4: 0}   # arc profile of one 8px scale (by |dx| from centre)


def shell_idx():
    """Overlapping dragon scales: rows 4px apart, odd rows offset 4px; each scale is pointed
    at the top (tucked under the row above) and rounded at the bottom: dark arc, lit lower
    rim, shadowed top. Some scales a shade darker; faint purple sheen on the rims."""
    r = rng('hydra_egg')
    dim = r.random((2, 2, 4)) < 0.3
    idx = np.zeros((N, N), int)
    for x in range(N):
        uA = (x - 4 + 4) % 8 - 4                 # row A: centres at x = 4 (mod 8), arcs y = 0..3
        uB = (x + 4) % 8 - 4                     # row B: centres at x = 0 (mod 8), arcs y = 4..7
        arcs = sorted([(SCALE_DEPTH[abs(uA)], uA, 0), (4 + SCALE_DEPTH[abs(uB)], uB, 1)])
        for y in range(N):
            yy = y % 8
            below = [a for a in arcs if a[0] >= yy] or [(arcs[0][0] + 8, arcs[0][1], arcs[0][2])]
            ay, u, row = below[0]
            v = ay - yy
            if v == 0:
                idx[y, x] = 0 if abs(u) == 4 else 1
                continue
            if v == 1:                           # lit lower rim
                val = 4 if u <= 0 else 3
            elif v >= 4:                         # tip, tucked under the row above
                val = 2 if u <= 0 else 1
            else:
                val = 3 if u <= -1 else 2
            if dim[row, ((x + 4 * row) // 8) % 2, (y // 4) % 4] and val >= 3:
                val -= 1
            idx[y, x] = val
    for y in range(N):                      # sheen on the lit rims inside a diagonal band
        for x in range(N):
            if idx[y, x] == 4 and 9 <= (x + y) % 16 <= 12:
                idx[y, x] = 6 if (x, y) == (6, 5) else 5
    return idx


CRACKS = [
    [(9, 0), (9, 1), (8, 2), (8, 3), (9, 4), (9, 5), (10, 6)],
    [(10, 7), (11, 8), (11, 9), (12, 10), (7, 4), (6, 5), (6, 6), (5, 7)],
    [(0, 11), (1, 11), (2, 12), (3, 12), (4, 13), (4, 14), (12, 11), (13, 12), (14, 12), (15, 13),
     (4, 8), (3, 9), (5, 15), (3, 7), (13, 3), (14, 2), (12, 4), (11, 5)],
]


def tex_hydra_egg(stage=0):
    rgba = paint(shell_idx(), SHELL)
    pts = [p for s in CRACKS[:stage] for p in s]
    ps = set(pts)
    for x, y in pts:
        for dx, dy in ((1, 0), (0, 1)):
            q = ((x + dx) % N, (y + dy) % N)
            if q not in ps:
                rgba[q[1], q[0]] = C(CRACK[0])
    for i, (x, y) in enumerate(pts):
        rgba[y, x] = C(CRACK[3] if i % 3 == 1 else CRACK[2])
    return rgba


# =====================================================================================
# THE EMBER ABYSS - blocks
# =====================================================================================
def cinder_idx(name='cinder_stone'):
    r = rng(name)
    f = relief(cluster(r, 1, 1, 0.45), 0.8)
    idx = levels(f, [0.08, 0.20, 0.34, 0.24, 0.10, 0.04]) + 1      # 1..6
    taken = stamp_pits(idx, r, 7, 0, 0, 5)
    for _ in range(2):                                             # hairline cracks
        x0, y0, ln = int(r.integers(N)), int(r.integers(N)), int(r.integers(3, 6))
        for k in range(ln):
            x = (x0 + k) % N
            y = (y0 + (k // 3)) % N
            if not taken[y, x]:
                idx[y, x] = 1
                if idx[(y + 1) % N, x] > 2:
                    idx[(y + 1) % N, x] = 4
    return idx


def tex_cinder_stone():
    return paint(cinder_idx(), CINDER)


def tex_cinder_bricks():
    """Small bricks (8x4 courses offset by 4) like deepslate / nether bricks."""
    r = rng('cinder_bricks')
    m, top, left, bottom, right, bid = brick_masks([(4, [7, 15]), (4, [3, 11]), (4, [7, 15]), (4, [3, 11])])
    f = relief(cluster(r, 1, 1, 0.5), 0.4)
    idx = levels(f, [0.25, 0.5, 0.25], mask=~m) + 2
    for b in np.unique(bid):
        if r.random() < 0.3:
            idx[(bid == b) & (idx > 2)] -= 1
    idx[top | left] = 5
    idx[bottom | right] = 2
    idx[top & right] = 3
    idx[bottom & left] = 3
    idx[m] = 0
    return paint(idx, CINDER)


def wiggle(r, amp1=1.4, amp2=0.7):
    """Periodic offsets (period 16) -> tileable wavy line."""
    p1, p2 = r.random() * 2 * np.pi, r.random() * 2 * np.pi
    k = np.arange(N)
    return np.round(amp1 * np.sin(2 * np.pi * k / N + p1) + amp2 * np.sin(4 * np.pi * k / N + p2)).astype(int)


def vein_mask(r, horizontal=(4,), vertical=(10,)):
    """4-connected tileable wavy veins."""
    v = np.zeros((N, N), bool)
    for y0 in horizontal:
        off = wiggle(r)
        for x in range(N):
            y, yn = y0 + off[x], y0 + off[(x + 1) % N]
            for yy in range(min(y, yn), max(y, yn) + 1):
                v[yy % N, x if yy == y else (x + 1) % N] = True
            v[y % N, x] = True
    for x0 in vertical:
        off = wiggle(r)
        for y in range(N):
            x, xn = x0 + off[y], x0 + off[(y + 1) % N]
            for xx in range(min(x, xn), max(x, xn) + 1):
                v[y if xx == x else (y + 1) % N, xx % N] = True
            v[y, x % N] = True
    return v


def tex_molten_crust():
    """Cinder plates split by bright molten veins with a dark-red glow."""
    r = rng('molten_crust')
    rgba = paint(cinder_idx('molten_crust_base'), CINDER)
    vein = vein_mask(r, horizontal=(5,), vertical=(10,))
    # two short branches hanging off the main veins (4-connected walks)
    for col, steps in ((3, [(0, 1), (0, 1), (-1, 0), (0, 1), (0, 1), (-1, 0), (0, 1)]),):
        y = int(np.argwhere(vein[:, col])[-1][0])
        x = col
        for dx, dy in steps:
            x, y = (x + dx) % N, (y + dy) % N
            vein[y, x] = True
    for rowy, steps in ((13, [(1, 0), (1, 0), (0, 1), (1, 0), (1, 0), (0, 1)]),):
        x = int(np.argwhere(vein[rowy, :])[-1][0])
        y = rowy
        for dx, dy in steps:
            x, y = (x + dx) % N, (y + dy) % N
            vein[y, x] = True
    heat = r.random((N, N))
    glow = neighbours4(vein)
    for y, x in np.argwhere(glow):
        below_right = vein[(y - 1) % N, x] or vein[y, (x - 1) % N]     # glow spills down/right
        if heat[y, x] < (0.55 if below_right else 0.25):
            rgba[y, x] = C(MOLTEN[1] if heat[y, x] < 0.3 else MOLTEN[0])
    cross = vein & (np.roll(vein, 1, 0) | np.roll(vein, -1, 0)) & (np.roll(vein, 1, 1) | np.roll(vein, -1, 1))
    for y, x in np.argwhere(vein):
        h = heat[y, x]
        col = MOLTEN[5] if h > 0.72 else MOLTEN[4] if h > 0.2 else MOLTEN[3]
        if cross[y, x]:
            col = MOLTEN[6]
        rgba[y, x] = C(col)
    return rgba


def tex_magma_vent():
    """Cinder stone with a raised rim around a glowing vent; heat rings, radiating cracks."""
    r = rng('magma_vent')
    rgba = paint(cinder_idx('magma_vent_base'), CINDER)
    jit = r.random((N, N))
    cx, cy = 7.5, 7.5
    for y in range(N):
        for x in range(N):
            dx, dy = x - cx, y - cy
            d = np.hypot(dx, dy) + (jit[y, x] - 0.5) * 0.6
            if d < 1.3:
                col = MOLTEN[6]
            elif d < 2.2:
                col = MOLTEN[5]
            elif d < 3.0:
                col = MOLTEN[4] if jit[y, x] > 0.3 else MOLTEN[3]
            elif d < 3.6:
                col = MOLTEN[2] if (dx + dy) > 0 else MOLTEN[1]   # far wall glows brighter
            elif d < 4.6:                                         # raised rim, lit top-left
                col = CINDER[6] if (dx + dy) < -2 else CINDER[5] if (dx + dy) < 1.5 else CINDER[2]
            elif d < 5.3 and (dx + dy) > 2:
                col = CINDER[1]                                   # rim shadow
            else:
                continue
            rgba[y, x] = C(col)
    cracks = [[(12, 11), (13, 12), (13, 13), (14, 14)], [(3, 10), (2, 11), (2, 12), (1, 13)],
              [(11, 3), (12, 2), (13, 2)]]
    for crack in cracks:
        for i, (x, y) in enumerate(crack):
            rgba[y, x] = C(MOLTEN[4] if i == 0 else MOLTEN[3] if i < 2 else MOLTEN[2])
    return rgba


def tex_ember_crystal_block():
    return crystal_block('ember_crystal_block', EMBER, n_seeds=6, base=(2, 3, 3))


def tex_ash_cloud():
    r = rng('ash_cloud')
    f = cluster(r, 2, 1, 0.3)
    idx = levels(f, [0.12, 0.22, 0.32, 0.24, 0.10])
    scatter(idx, r, 3, 5, spacing=3)
    return paint(idx, ASH)


def tex_ember_soil():
    r = rng('ember_soil')
    f = cluster(r, 1, 1, 0.4)
    idx = levels(f, [0.06, 0.17, 0.30, 0.27, 0.14, 0.06])
    stamp_pits(idx, r, 4, 0, 0, 4, shapes=[[(0, 0)], [(0, 0), (1, 0)], [(0, 0), (0, 1)]])
    return paint(idx, ESOIL)


def nylium_rgba(name):
    """Crimson fungal ground (like crimson nylium) dusted with grey ash flecks."""
    r = rng(name)
    f = relief(cluster(r, 1, 1, 0.35), 0.6)
    idx = levels(f, [0.08, 0.20, 0.34, 0.26, 0.12])
    rgba = paint(idx, CRIMSON)
    ash = cluster(r, 1, 1, 0.55)
    al = levels(ash, [0.80, 0.09, 0.07, 0.04])
    for y, x in np.argwhere(al > 0):
        rgba[y, x] = C(ASHFLECK[al[y, x]])
    return rgba


def tex_ember_turf_top():
    return nylium_rgba('ember_turf_top')


def tex_ember_turf_side():
    soil = tex_ember_soil()
    top = nylium_rgba('ember_turf_side')
    return overhang(soil, top, C(CRIMSON[0]), C(ESOIL[0]),
                    light=[C(ASHFLECK[2]), None, None, C(ASHFLECK[1]), None])


def tex_cinder_portal():
    return portal_frames('cinder_portal', FIRE_PORTAL, spin=-1)


def stamp_map(rgba, shape, x0, y0, colors):
    """Stamp a small pixel map (wrapping). colors: char -> 'rrggbb' or callable(old_rgba)."""
    for dy, rw in enumerate(shape):
        for dx, ch in enumerate(rw):
            if ch in '. ':
                continue
            y, x = (y0 + dy) % N, (x0 + dx) % N
            c = colors[ch]
            rgba[y, x] = c(rgba[y, x]) if callable(c) else C(c)


def shade_by(palette, steps):
    """colour callable for stamp_map: moves an existing palette colour `steps` shades."""
    cols = pal(palette)

    def f(px):
        i = int(np.argmin(np.abs(cols[:, :3].astype(int) - px[:3].astype(int)).sum(1)))
        return cols[int(np.clip(i + steps, 0, len(cols) - 1))]
    return f


# =====================================================================================
# THE TIDEWAKE SEA - blocks
# =====================================================================================
BARNACLES = {   # w white top, c cream, b shaded side, o dark opening, s cast shadow on the stone
    'trio': [".w....",
             "wob.w.",
             ".bswob",
             "....bs",
             ".wc...",
             ".bos..",
             "..s..."],
    'pair': [".w...",
             "wobwc",
             ".bsbo",
             "....s"],
    'one': [".w.",
            "wob",
            ".bs"],
}


def barnacle_colors(stone):
    return {'w': BARNACLE[3], 'c': BARNACLE[2], 'b': BARNACLE[1], 'o': BARNACLE[0],
            's': shade_by(stone, -2), 'g': ALGAE[1], 'G': ALGAE[0]}


def reef_idx(name='reef_stone'):
    """Tuff/andesite-like sea-worn stone in grey-teal: soft base, worn pits with lit rims,
    a few pale salt specks."""
    r = rng(name)
    f = relief(cluster(r, 1, 1, 0.45), 0.6)
    idx = levels(f, [0.08, 0.30, 0.36, 0.20, 0.06]) + 2          # REEF 2..6
    taken = stamp_pits(idx, r, 6, 0, 1, 5)
    scatter(idx, r, 3, 7, taken=taken, spacing=2)
    return idx


def tex_reef_stone():
    rgba = paint(reef_idx(), REEF)
    cols = barnacle_colors(REEF)
    stamp_map(rgba, BARNACLES['trio'], 9, 2, cols)
    stamp_map(rgba, BARNACLES['pair'], 1, 10, cols)
    stamp_map(rgba, BARNACLES['one'], 12, 12, cols)
    for (x, y, ch) in [(4, 4, 'g'), (5, 4, 'G'), (8, 13, 'g')]:     # algae specks
        rgba[y, x] = C(cols[ch])
    return rgba


def tex_reef_bricks():
    """Prismarine-brick-like courses (4 rows of 4 px, staggered joints) cut from reef stone;
    darker teal mortar, a few bricks a shade darker, barnacles on some bricks."""
    r = rng('reef_bricks')
    m, top, left, bottom, right, bid = brick_masks([(4, [3, 11]), (4, [7, 15]), (4, [1, 10]), (4, [5, 13])])
    f = relief(cluster(r, 1, 1, 0.45), 0.5)
    idx = levels(f, [0.25, 0.5, 0.25], mask=~m) + 3                # 3..5 faces
    for b in np.unique(bid):
        if r.random() < 0.3:
            idx[(bid == b) & (idx > 3)] -= 1
    idx[top | left] = 6
    idx[bottom | right] = 2
    idx[top & right] = 4
    idx[bottom & left] = 3
    idx[m] = 1
    mm = np.argwhere(m)                                          # mortar not uniform
    for k in r.choice(len(mm), 7, replace=False):
        idx[tuple(mm[k])] = 0
    rgba = paint(idx, REEF)
    cols = barnacle_colors(REEF)
    stamp_map(rgba, ["wcw", "cos"], 12, 1, cols)
    stamp_map(rgba, ["wc", "co"], 8, 9, cols)
    stamp_map(rgba, ["w"], 2, 5, cols)
    stamp_map(rgba, ["wc"], 3, 13, cols)
    rgba[6, 13] = C(ALGAE[1])
    return rgba


ANEMONES = {   # 0..5 = ANEMONE index (deep rim .. hot core), k = dark stone under the rim
    'big': [".2.3.",
            "23432",
            ".454.",
            "13431",
            ".1.1k"],
    'mid': [".3.2",
            "3542",
            ".421",
            "2.1k"],
    'small': [".3.",
              "352",
              ".1k"],
}


def tex_reef_stone_glow():
    """Reef stone (same base as reef_stone, like vanilla ores) with three glowing anemones."""
    rgba = paint(reef_idx(), REEF)
    cols = {str(i): ANEMONE[i] for i in range(len(ANEMONE))}
    cols['k'] = REEF[1]
    stamp_map(rgba, ANEMONES['big'], 2, 2, cols)
    stamp_map(rgba, ANEMONES['mid'], 10, 7, cols)
    stamp_map(rgba, ANEMONES['small'], 3, 11, cols)
    stamp_map(rgba, BARNACLES['one'], 12, 1, barnacle_colors(REEF))
    return rgba


def tex_tide_portal():
    return portal_frames('tide_portal', TIDE_PORTAL, spin=1)


# =====================================================================================
# THE GLOWSCAR WASTES - blocks
# =====================================================================================
def tex_ashen_soil():
    """Dusty grey-brown ash over soil: dirt-like clusters, olive-cast patches, dark cinders,
    pale ash flecks."""
    r = rng('ashen_soil')
    f = cluster(r, 1, 1, 0.4)
    idx = levels(f, [0.06, 0.16, 0.30, 0.28, 0.14, 0.06]) + 1     # 1..6
    olive = levels(cluster(r, 2, 2, 0.25), [0.76, 0.24]) == 1
    stamp_pits(idx, r, 5, 0, 1, 5, shapes=[[(0, 0)], [(0, 0), (1, 0)], [(0, 0), (0, 1)]])
    scatter(idx, r, 3, 7, spacing=2)
    rgba = paint(idx, ASHEN)
    rgba[olive] = paint(idx, OLIVE)[olive]
    return rgba


def scarstone_idx(name='scarstone'):
    """Deepslate-like layered stone: horizontally stretched clusters, a few dark strata
    grooves with a lit lower lip."""
    r = rng(name)
    f = relief(cluster(r, 2, 0, 0.35), 0.5)
    idx = levels(f, [0.06, 0.18, 0.32, 0.28, 0.12, 0.04]) + 1    # 1..6
    for _ in range(4):
        x0, y0, ln = int(r.integers(N)), int(r.integers(N)), int(r.integers(3, 7))
        for k in range(ln):
            x = (x0 + k) % N
            idx[y0, x] = 1
            if idx[(y0 + 1) % N, x] > 2:
                idx[(y0 + 1) % N, x] = 5
    scatter(idx, r, 2, 7, spacing=3)
    return idx


def tex_scarstone():
    return paint(scarstone_idx(), SCAR)


def scar_bricks_idx():
    """Vanilla stone-brick layout (two 8px courses) in scarstone, layered face grain."""
    r = rng('scarstone_bricks')
    m, top, left, bottom, right, bid = brick_masks([(8, [15]), (8, [7])])
    f = relief(cluster(r, 2, 0, 0.4), 0.5)
    idx = levels(f, [0.2, 0.55, 0.25], mask=~m) + 4               # 4..6 faces
    for b in np.unique(bid):
        if r.random() < 0.35:
            idx[(bid == b) & (idx > 4)] -= 1
    idx[top | left] = 7
    idx[bottom | right] = 3
    idx[top & right] = 5
    idx[bottom & left] = 5
    interior = ~(m | top | left | bottom | right)
    stamp_pits(idx, r, 4, 2, 3, 6, region=interior,
               shapes=[[(0, 0)], [(0, 0), (1, 0)], [(0, 0), (0, 1)]])
    idx[m] = 1
    mm = np.argwhere(m)
    for k in r.choice(len(mm), 6, replace=False):
        idx[tuple(mm[k])] = 2
    return idx, m


def tex_scarstone_bricks():
    return paint(scar_bricks_idx()[0], SCAR)


SCAR_CRACKS = [   # (x, y) crack paths; they cross mortar like vanilla cracked stone bricks
    [(2, 0), (2, 1), (3, 2), (3, 3), (4, 4), (4, 5), (3, 6), (3, 7), (4, 8), (5, 9), (5, 10)],
    [(4, 5), (5, 5), (6, 6)],
    [(11, 2), (12, 3), (12, 4), (13, 5), (14, 5)],
    [(9, 8), (10, 9), (10, 10), (11, 11), (11, 12), (12, 13), (13, 13), (14, 14)],
    [(11, 11), (10, 12), (9, 13)],
    [(0, 13), (1, 13), (1, 14)],
]
SCAR_CHIPS = [(0, 0), (1, 0), (0, 1), (14, 8), (13, 8), (8, 14), (7, 14), (6, 7)]   # knocked-off corners


def tex_cracked_scarstone_bricks():
    idx, m = scar_bricks_idx()
    pts = [p for c in SCAR_CRACKS for p in c]
    ps = set(pts)
    for x, y in pts:                     # the broken edge below/right of a crack catches light
        for dx, dy in ((1, 0), (0, 1)):
            q = ((x + dx) % N, (y + dy) % N)
            if q not in ps and not m[q[1], q[0]] and idx[q[1], q[0]] < 6:
                idx[q[1], q[0]] = 6 if dy else 5
    for x, y in pts:
        idx[y, x] = 0
    for x, y in SCAR_CHIPS:
        idx[y, x] = 2
    return paint(idx, SCAR)


def tex_fission_crystal():
    return crystal_block('fission_crystal', FISSION, n_seeds=6, base=(2, 3, 3))


def tex_rust_plating():
    """Corrugated sheet steel: 4 px ridges (lit left slope, dark right slope), rust patches
    with dark peeling edges, rust streaks bleeding down from the rivets of the lap seam
    (row 15 = lit lower edge of the sheet, row 0 = its shadow on the sheet below)."""
    r = rng('rust_plating')
    xx = np.arange(N)
    prof = np.array([1, 2, 0, -1])[xx % 4][None, :]      # lit slope, crest, falling slope, trough
    dent = levels(cluster(r, 1, 1, 0.6), [0.1, 0.8, 0.1]) - 1      # -1/0/+1 dents
    sidx = np.clip(3 + prof + dent, 1, 6)                 # STEEL
    ridx = np.clip(3 + prof + dent, 1, 5)                 # RUST
    patch = wrap_blur(r.random((N, N)), 1, 3) * 0.6 + wrap_blur(r.random((N, N)), 2, 2) * 0.4
    rust = levels(patch, [0.58, 0.42]) == 1
    for x, y0, ln in [(3, 1, 7), (11, 1, 5)]:            # streaks bleeding down from the rivets
        rust[y0:y0 + ln, x] = True
    idx = np.where(rust, ridx, sidx)
    rgba = paint(sidx, STEEL)
    rgba[rust] = paint(ridx, RUST)[rust]
    flake = rust & ~np.roll(rust, 1, 0)                   # paint lifting at the top of a patch
    rgba[flake & (idx > 1)] = C(RUST[1])
    rgba[0, :] = np.where((xx % 4 == 1)[:, None], C(STEEL[2]), C(STEEL[0]))   # shadow of the lap
    rgba[15, :] = np.where((xx % 4 < 2)[:, None], C(STEEL[6]), C(STEEL[4]))   # lit sheet edge
    for x, y in ((2, 12), (10, 12)):                      # rivet heads in dark sockets on the lap
        rgba[y - 1, x:x + 2] = C(STEEL[1])
        rgba[y:y + 2, x - 1] = C(STEEL[1])
        rgba[y + 2, x:x + 2] = C(STEEL[0])
        rgba[y:y + 2, x + 2] = C(STEEL[0])
        rgba[y, x] = C(STEEL[6])
        rgba[y, x + 1] = C(STEEL[5])
        rgba[y + 1, x] = C(STEEL[5])
        rgba[y + 1, x + 1] = C(STEEL[3])
    return rgba


BUBBLE_STAGES = [   # one bubble's life (frames): rise, swell, pop, settle. digits = SLUDGE index
    ["....",
     ".6..",
     "..1.",
     "...."],
    ["....",
     ".76.",
     ".51.",
     "...."],
    [".66.",
     "6775",
     "6551",
     ".11."],
    [".66.",
     "6346",
     "6335",
     ".551"],
    ["7..7",
     ".11.",
     ".11.",
     "6..6"],
    ["....",
     ".55.",
     ".5..",
     "...."],
]


def tex_glow_sludge(frames=16):
    """Bubbling toxic sludge: slow churning liquid made from noise moved round a circle (so it
    loops), with bubbles that rise, swell and pop on a staggered schedule."""
    r = rng('glow_sludge')
    A, B, Cc, D = (wrap_blur(wrap_blur(r.random((N, N)), 2, 2), 1, 1) for _ in range(4))
    A, B, Cc, D = ((a - a.mean()) / a.std() for a in (A, B, Cc, D))
    grain = r.random((N, N)) - 0.5
    bubbles = [(2, 2, 0), (10, 1, 3), (5, 9, 6), (12, 10, 9), (0, 12, 11), (8, 5, 14)]
    out = []
    for f in range(frames):
        th = 2 * np.pi * f / frames
        v = A * np.cos(th) + B * np.sin(th) + 0.35 * (Cc * np.cos(2 * th) + D * np.sin(2 * th))
        idx = levels(relief(v, 0.6) + 0.25 * grain, [0.08, 0.22, 0.30, 0.22, 0.13, 0.05]) + 1   # 1..6
        for bx, by, t0 in bubbles:
            age = (f - t0) % frames
            if age < len(BUBBLE_STAGES):
                for dy, rw in enumerate(BUBBLE_STAGES[age]):
                    for dx, ch in enumerate(rw):
                        if ch != '.':
                            idx[(by + dy) % N, (bx + dx) % N] = int(ch)
        out.append(paint(idx, SLUDGE))
    return np.concatenate(out, 0)


def tex_glowscar_portal():
    return portal_frames('glowscar_portal', SCAR_PORTAL, spin=-1)


# =====================================================================================
# ITEMS - hand-written pixel maps
# =====================================================================================
def row(*segs):
    """row((x, 'abc'), (x2, 'de')) -> 16-char string, '.' elsewhere."""
    cells = ['.'] * N
    for x, s in segs:
        for i, ch in enumerate(s):
            if ch != ' ':
                cells[x + i] = ch
    return ''.join(cells)


def grid(spec):
    """spec: {y: [(x, 'chars'), ...]} -> list of 16 rows."""
    return [row(*spec.get(y, [])) for y in range(N)]


def icon(rows, colors, outline, outline_by=None):
    """Render a pixel map. Transparent pixels 4-adjacent to a coloured pixel become the
    outline colour (outline_by lets a material carry its own dark outline)."""
    assert len(rows) == N and all(len(r) == N for r in rows), rows
    outline_by = outline_by or {}
    a = np.zeros((N, N, 4), np.uint8)
    for y, rw in enumerate(rows):
        for x, ch in enumerate(rw):
            if ch != '.':
                a[y, x] = C(colors[ch])
    for y in range(N):
        for x in range(N):
            if rows[y][x] != '.':
                continue
            for dx, dy in ((0, -1), (-1, 0), (1, 0), (0, 1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < N and 0 <= ny < N and rows[ny][nx] != '.':
                    a[y, x] = C(outline_by.get(rows[ny][nx], outline))
                    break
    return a


def canvas():
    return [['.'] * N for _ in range(N)]


def rows_of(cv):
    return [''.join(rw) for rw in cv]


def disc_rows(widths, y0):
    """centered silhouette: widths per row -> list of (y, x0, x1)."""
    out = []
    for i, w in enumerate(widths):
        x0 = 8 - w // 2
        out.append((y0 + i, x0, x0 + w - 1))
    return out


# shared item colour sets ------------------------------------------------------------
HYDRA = {  # black dragon scale + purple trim + blood red (armor, scale, hilts)
    'z': '15101c', 'k': '201828', 'K': '2c2238', 'm': '3a2e4a', 'l': '4f4262', 'L': '6c5d84',
    'p': '6a2fb0', 'P': '9b55e6', 'q': 'd2a8ff', 'r': '8e1622', 'R': 'cf2f3c', 'S': 'ff7a72',
}
HYDRA_OUT = '0c0812'
CRYSTAL = {'a': AMETH[0], 'b': AMETH[1], 'c': AMETH[2], 'd': AMETH[3], 'e': AMETH[4],
           'f': AMETH[5], 'g': AMETH[6]}
CRYSTAL_OUT = '1c0a34'
BASALT = {'k': '1c1819', 'm': '2e292a', 'l': '443e3d', 'L': '5e5653', 'E': '8a807a'}
LAVA = {'r': MOLTEN[1], 'o': MOLTEN[3], 'y': MOLTEN[4], 'Y': MOLTEN[5], 'W': MOLTEN[6]}
BASALT_OUT = '0c0808'


# ---- eggs ---------------------------------------------------------------------------
def item_abyssal_egg():
    cols = {'a': '170c20', 'b': '23142e', 'c': '332040', 'd': '4a3260', 'D': '6e5490',
            'r': '9a1626', 'R': 'e8404c', 'p': '7a32c8', 'P': 'd49cff'}
    g = grid({
        2: [(6, "cddc")],
        3: [(5, "cdDdcb")],
        4: [(5, "dDdcbb")],
        5: [(4, "cdDppcba")],
        6: [(4, "cdpPPpba")],
        7: [(3, "bcddppcbba")],
        8: [(3, "bcdcbbbbba")],
        9: [(3, "bRcbRbbrba")],
        10: [(3, "RbRRbRrbra")],
        11: [(3, "bcbbbbbbaa")],
        12: [(4, "abbrbrba")],
        13: [(5, "aabbaa")],
    })
    return icon(g, cols, '0a0510')


EGG_ROWS = {3: (6, 9), 4: (5, 10), 5: (5, 10), 6: (4, 11), 7: (4, 11), 8: (4, 11), 9: (4, 11),
            10: (4, 11), 11: (4, 11), 12: (5, 10), 13: (6, 9)}


def item_hydra_egg():
    """Item version of the pet egg: the block's scale pattern on an egg silhouette."""
    sh = shell_idx()
    cv = canvas()
    keys = 'abcdefg'
    cols = {keys[i]: SHELL[i] for i in range(len(SHELL))}
    cols['x'] = 'c99cff'
    for y, (x0, x1) in EGG_ROWS.items():
        for x in range(x0, x1 + 1):
            v = sh[(y + 2) % N, (x + 4) % N]
            if 1 <= v < 4:
                v += 1
            if v < 5:
                if x <= x0 + 1 and y <= 9:
                    v = min(v + 1, 4)
                if x >= x1 - 1 or y >= 12:
                    v = max(v - 1, 0)
            cv[y][x] = keys[v]
    cv[4][7] = 'g'
    cv[5][6] = 'f'
    cv[9][9] = 'x'
    return icon(rows_of(cv), cols, '050308')


# ---- scales / hearts / keys (shared shapes, two material sets) -----------------------
SCALE_MAP = grid({
    2: [(5, "lLLLlm")],
    3: [(4, "lPqLmmmK")],
    4: [(3, "lPpPLmmKKk")],
    5: [(3, "lpllLmKmKk")],
    6: [(3, "lmllLmmKKk")],
    7: [(3, "RmlmLmKKkr")],
    8: [(4, "RmmLKKkr")],
    9: [(4, "RmmLKkkr")],
    10: [(5, "RmLKkr")],
    11: [(6, "RRrr")],
    12: [(7, "Rr")],
})


def item_hydra_scale():
    return icon(SCALE_MAP, HYDRA, HYDRA_OUT, {'R': '3a0610', 'r': '3a0610'})


def item_ember_scale():
    cols = {'k': '1a1617', 'K': '262122', 'm': '332d2e', 'l': '474040', 'L': '645b58',
            'p': '8a3a1c', 'P': 'c86a2a', 'q': 'ffc070', 'R': 'ffa632', 'r': 'f06a16'}
    return icon(SCALE_MAP, cols, '0c0808', {'R': '4a1206', 'r': '4a1206'})


HEART_MAP = grid({
    3: [(3, "cddb"), (9, "cdcb")],
    4: [(2, "cDdcbb"), (8, "cDdcba")],
    5: [(2, "cDcbbccbbbba")],
    6: [(2, "dcbbpPPpbbba")],
    7: [(2, "cbbpPQQPpbaa")],
    8: [(3, "bbpPQPPpba")],
    9: [(4, "bbpPpbaa")],
    10: [(5, "bbpbaa")],
    11: [(6, "bbaa")],
    12: [(7, "aa")],
})


def item_void_heart():
    cols = {'a': '1a0a2c', 'b': '2c1248', 'c': '42206a', 'd': '5e3494', 'D': '8e68c8',
            'p': '7c36d0', 'P': 'b072ff', 'Q': 'f0deff'}
    return icon(HEART_MAP, cols, '0e0518')


def item_ember_heart():
    cols = {'a': '360806', 'b': '5a1008', 'c': '8a1a0c', 'd': 'b8300e', 'D': 'e8602a',
            'p': 'f07a18', 'P': 'ffb030', 'Q': 'fff0b0', 'o': MOLTEN[3], 'y': MOLTEN[4], 'Y': MOLTEN[5]}
    g = [list(r) for r in HEART_MAP]
    for (x, y, ch) in [(4, 2, 'o'), (5, 2, 'y'), (5, 1, 'Y'), (10, 2, 'y'), (11, 2, 'o'), (10, 1, 'Y'),
                       (7, 3, 'o'), (8, 3, 'y'), (8, 2, 'Y')]:
        g[y][x] = ch
    return icon(rows_of(g), cols, '240402')


KEY_MAP = grid({
    2: [(12, "Vv")],
    3: [(11, "Vv")],
    4: [(10, "Vvww")],
    5: [(9, "Vv"), (13, "w")],
    6: [(8, "Vvww")],
    7: [(7, "Vv"), (11, "w")],
    8: [(6, "Vv")],
    9: [(2, "BBb"), (5, "pp")],
    10: [(1, "BbPbo")],
    11: [(1, "BPxPo")],
    12: [(1, "bbpoo")],
    13: [(2, "ooo")],
})


def item_rift_key():
    cols = {'o': '1e1230', 'b': '2e1e44', 'B': '4a3466',
            'v': VOID[4], 'V': '7d70a0', 'w': '9486c0',
            'p': '7c36d0', 'P': 'c88cff', 'x': '120818'}
    return icon(KEY_MAP, cols, '0a0612', {'v': '1a1428', 'V': '1a1428', 'w': '1a1428'})


def item_cinder_key():
    cols = {'o': '161213', 'b': '262122', 'B': '3a3434',
            'v': '4a4342', 'V': '6e6562', 'w': '5c5452',
            'p': MOLTEN[2], 'P': MOLTEN[4], 'x': MOLTEN[6]}
    return icon(KEY_MAP, cols, '0a0707')


# ---- crystals -------------------------------------------------------------------------
def item_rift_shard():
    """Jagged two-facet crystal shard (lit left facet, bright ridge, dark right facet)."""
    g = grid({
        1: [(12, "g")],
        2: [(11, "fg")],
        3: [(10, "fgdc")],
        4: [(9, "fgedc")],
        5: [(8, "fgedc")],
        6: [(7, "ffgddc")],
        7: [(6, "ffgdcb"), (13, "g")],
        8: [(6, "fgedc"), (12, "fg")],
        9: [(5, "fgedc"), (12, "gd")],
        10: [(4, "ffgdc"), (11, "fgc")],
        11: [(4, "fgdc"), (11, "fdc")],
        12: [(3, "fgdb"), (11, "dc")],
        13: [(3, "edc"), (10, "dcb")],
    })
    return icon(g, CRYSTAL, CRYSTAL_OUT)


def item_ember_crystal():
    cols = {str(i): EMBER[i] for i in range(7)}
    g = grid({
        2: [(7, "66")],
        3: [(6, "6653")],
        4: [(6, "6543")],
        5: [(6, "6542")],
        6: [(2, "6"), (6, "6542"), (13, "4")],
        7: [(2, "65"), (6, "5542"), (12, "43")],
        8: [(2, "654"), (6, "5532"), (11, "431")],
        9: [(3, "542"), (6, "5432"), (10, "431")],
        10: [(3, "542"), (6, "5432"), (10, "321")],
        11: [(4, "42"), (6, "5432"), (10, "21")],
        12: [(4, "32"), (6, "4321"), (10, "21")],
        13: [(5, "2"), (6, "4321"), (10, "1")],
    })
    return icon(g, cols, '3c0c04')


# ---- misc rift items -------------------------------------------------------------------
def item_bond_horn():
    cols = {'W': 'f2ead8', 'w': 'd8ccb2', 'b': 'b4a486', 'B': '8a7a64', 'k': '3c2e2a',
            'p': '7c36d0', 'P': 'b072ff', 'h': '5a4a3e'}
    g = grid({
        2: [(10, "WWw")],
        3: [(8, "WWwwbk")],
        4: [(6, "WWwbbBkk")],
        5: [(5, "Wwwb"), (11, "Bkk")],
        6: [(4, "Wwb"), (12, "kh")],
        7: [(3, "PPp")],
        8: [(3, "pPp")],
        9: [(3, "wb")],
        10: [(2, "wbB")],
        11: [(2, "bB")],
        12: [(2, "hh")],
    })
    return icon(g, cols, '2a1e18', {'p': '24103e', 'P': '24103e'})


def item_riftfruit():
    cols = {'a': '6e1a64', 'b': '96287e', 'c': 'c0429e', 'd': 'e070c0', 'D': 'ffb6ec', 'W': 'fff0fc',
            's': '3e2636', 'g': '5a9aa0', 'G': '8ccac8'}
    g = grid({
        1: [(9, "gG")],
        2: [(7, "s"), (8, "gGG")],
        3: [(7, "s")],
        4: [(5, "cdsdcb")],
        5: [(4, "cDWdccbb")],
        6: [(3, "cdDdccccba")],
        7: [(3, "cddcccDcba")],
        8: [(3, "ccccccccba")],
        9: [(3, "cccDccccba")],
        10: [(3, "bccccccbaa")],
        11: [(4, "bbccbbaa")],
        12: [(5, "abbaaa")],
    })
    return icon(g, cols, '2c0828', {'g': '1a3436', 'G': '1a3436', 's': '1a0c14'})


CIRCLE12 = {2: (5, 10), 3: (4, 11), 4: (3, 12), 5: (2, 13), 6: (2, 13), 7: (2, 13), 8: (2, 13),
            9: (2, 13), 10: (2, 13), 11: (3, 12), 12: (4, 11), 13: (5, 10)}


def circle_mask():
    m = np.zeros((N, N), bool)
    for y, (x0, x1) in CIRCLE12.items():
        m[y, x0:x1 + 1] = True
    return m


def erode(m):
    return m & np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1)


def item_rift_compass():
    """Vanilla-compass layout: voidstone ring, dark violet face, violet needle to the NE."""
    cols = {'F': VOID[6], 'f': VOID[4], 'g': VOID[2], 'e': '0e0818', 'd': '1e1430', 'D': '2a1e42',
            't': '9a7ad0', 'n': '7a7090', 'N': '4a4060', 'p': '7c36d0', 'P': 'b072ff', 'Q': 'f0deff',
            'c': 'e8c8ff'}
    m = circle_mask()
    ring = m & ~erode(m)
    inner = erode(m)
    rim = inner & ~erode(inner)
    cv = canvas()
    for y, x in np.argwhere(m):
        s = (x - 7.5) + (y - 7.5)
        if ring[y, x]:
            cv[y][x] = 'F' if s < -6 else 'f' if s < 4 else 'g'
        elif rim[y, x]:
            cv[y][x] = 'e' if s < 0 else 'd'
        else:
            cv[y][x] = 'D' if (x + 2 * y) % 7 == 0 else 'd'
    for (x, y) in [(7, 4), (8, 4), (7, 11), (8, 11), (4, 7), (4, 8), (11, 7), (11, 8)]:
        cv[y][x] = 't'
    for (x, y, ch) in [(8, 7, 'P'), (9, 6, 'P'), (10, 5, 'Q'), (9, 7, 'p'), (10, 6, 'p'), (8, 6, 'P'),
                       (7, 8, 'n'), (6, 9, 'n'), (6, 8, 'N'), (7, 9, 'N')]:
        cv[y][x] = ch
    cv[7][7] = 'c'
    cv[8][8] = 'N'
    return icon(rows_of(cv), cols, '0a0612')


def item_titan_core():
    """Round molten core showing through cracked black basalt plates."""
    cols = dict(BASALT)
    cols.update(LAVA)
    m = circle_mask()
    r = rng('titan_core')
    tone = r.random((N, N))
    cv = canvas()
    for y, x in np.argwhere(m):
        s = (x - 7.5) + (y - 7.5)
        if s < -7:
            ch = 'L'
        elif s < -2:
            ch = 'l' if tone[y, x] > 0.25 else 'L'
        elif s < 5:
            ch = 'm' if tone[y, x] > 0.2 else 'l'
        else:
            ch = 'k'
        cv[y][x] = ch
    cracks = [(7, 2), (7, 3), (8, 4), (8, 5), (9, 6), (9, 7), (10, 8), (11, 9), (11, 10), (12, 11),
              (7, 5), (6, 6), (5, 6), (4, 7), (3, 8), (2, 8),
              (10, 6), (11, 5), (12, 5), (13, 4),
              (5, 10), (6, 11), (6, 12), (7, 13)]
    crack_set = set(cracks)
    for (x, y) in cracks:
        for dx, dy in ((1, 0), (0, 1)):
            q = (x + dx, y + dy)
            if q not in crack_set and m[q[1], q[0]] and cv[q[1]][q[0]] in 'kml':
                cv[q[1]][q[0]] = 'r'
    for i, (x, y) in enumerate(cracks):
        cv[y][x] = 'o' if i % 3 else 'y'
    for (x, y, ch) in [(8, 6, 'Y'), (9, 5, 'y'), (8, 7, 'y'), (9, 8, 'Y'), (10, 7, 'W')]:
        cv[y][x] = ch                          # broken plate: the core shows through
    return icon(rows_of(cv), cols, BASALT_OUT, {'o': '3c0c04', 'y': '3c0c04', 'r': '3c0c04'})


# ---- hydra armor ----------------------------------------------------------------------
def item_hydra_helmet():
    """the Hydra Dragon Head in profile: long Ender-Dragon muzzle, magenta eye, purple horns swept back"""
    g = grid({
        0: [(12, "q")],
        1: [(11, "pP"), (14, "pq")],
        2: [(10, "pP"), (13, "pP")],
        3: [(9, "pP"), (12, "pP")],
        4: [(8, "pp"), (11, "pp")],
        5: [(7, "LLLLLLLL")],
        6: [(7, "zzzlllmK")],
        7: [(1, "mm"), (7, "eElmmmmK")],
        8: [(1, "LLLLLLlmmmmmmK")],
        9: [(1, "lllllllmmmKmmK")],
        10: [(1, "pPPPPPpmmmmmmK")],
        11: [(1, "KKKKKKmmmmmmKk")],
        12: [(1, "kkkkkk"), (9, "kKKKk")],
        13: [(9, "pPPPp")],
        14: [(9, "kKKKk")],
        15: [(9, "zkkkz")],
    })
    return icon(g, dict(HYDRA, e='cc00fa', E='ff9cff'), HYDRA_OUT)


def item_hydra_chestplate():
    g = grid({
        2: [(1, "zzLl"), (11, "mkzz")],
        3: [(1, "RzLlP"), (10, "PmkzR")],
        4: [(1, "RrLlmPPPPPmkrR")],
        5: [(1, "zRLlmmmqmmmkRz")],
        6: [(1, "Rr"), (4, "lmmPmmmk"), (13, "rR")],
        7: [(1, "rz"), (4, "lmmmmmmk"), (13, "zr")],
        8: [(1, "r"), (4, "lmmmmmKk"), (14, "r")],
        9: [(4, "lmKmmKmk")],
        10: [(4, "lmmmmmmk")],
        11: [(4, "rRRRRRrr")],
        12: [(4, "lmmmmmkk")],
        13: [(4, "lmmmmkkk")],
    })
    return icon(g, HYDRA, HYDRA_OUT)


def item_hydra_leggings():
    g = grid({
        2: [(3, "LLLllllmmk")],
        3: [(3, "rRRpPPpRrr")],
        4: [(3, "LlmmmmmmKk")],
        5: [(3, "Llmm"), (9, "mmKk")],
        6: [(3, "LlmK"), (9, "mmKk")],
        7: [(3, "LlKm"), (9, "mKmk")],
        8: [(3, "Llmm"), (9, "mmKk")],
        9: [(3, "LlmK"), (9, "mmKk")],
        10: [(3, "LlKm"), (9, "mKmk")],
        11: [(3, "pPPp"), (9, "pPPp")],
        12: [(3, "rRRr"), (9, "rRRr")],
    })
    return icon(g, HYDRA, HYDRA_OUT)


def item_hydra_boots():
    g = grid({
        7: [(3, "LLm"), (10, "Llm")],
        8: [(3, "pPp"), (10, "pPp")],
        9: [(3, "Llk"), (10, "Llk")],
        10: [(2, "LlmK"), (10, "lmKk")],
        11: [(1, "LlmmKk"), (10, "lmmKkk")],
        12: [(1, "rRRRrr"), (10, "rRRrrr")],
    })
    return icon(g, HYDRA, HYDRA_OUT)


# ---- weapons (bottom-left handle -> top-right tip) --------------------------------------
def item_fang_greatsword():
    cols = {'W': 'f6f0e0', 'w': 'dcd0b8', 'b': 'b6a68a', 'B': '8c7c66', 'e': 'b878ff', 'E': '7e3ed6',
            'k': '1e1828', 'K': '3a2e4c', 'h': '2c2238', 'H': '564870', 'r': 'c42c3a',
            'p': '7a32c8', 'P': 'd4a0ff'}
    g = [
        "................",
        "..............w.",
        ".............We.",
        "............Wwe.",
        "...........Wwbe.",
        "..........Wwbe..",
        "........WWwbe...",
        "...rh..Wwwbe....",
        "....hHBwbbe.....",
        ".....hH.........",
        "....kKhH........",
        "...kK..hr.......",
        "..kK............",
        ".pP.............",
        ".pp.............",
        "................",
    ]
    return icon(g, cols, '0c0812', {'W': '3a2a44', 'w': '3a2a44', 'b': '3a2a44', 'B': '3a2a44',
                                    'e': '2a1046', 'E': '2a1046'})


def item_abyssal_maul():
    """s = x - y runs along the haft, t = x + y across it; the head is a rotated block."""
    cols = {'h': '2a1c30', 'H': '4a3454', 'g': '6a2fb0',
            '1': VOID[1], '2': VOID[2], '3': VOID[3], '4': VOID[4], '5': VOID[5], '6': '6e6290',
            'c': AMETH[3], 'C': AMETH[5], 'Q': AMETH[6]}
    cv = canvas()
    for y in range(N):
        for x in range(N):
            s, t = x - y, x + y
            if 3 <= s <= 8 and 10 <= t <= 21:
                if t <= 11:
                    ch = '6'
                elif t >= 20:
                    ch = '1'
                elif s >= 8:
                    ch = '5'
                elif s <= 3:
                    ch = '2'
                else:
                    ch = '4' if (x * 3 + y) % 5 else '3'
                if 5 <= s <= 6 and 13 <= t <= 18:
                    ch = 'Q' if (s, t) == (5, 15) else 'C' if t <= 15 else 'c'
                cv[y][x] = ch
            elif t in (15, 16) and -13 <= s <= 2:
                ch = 'H' if t == 15 else 'h'
                if s in (-9, -8) or s in (-1, 0):
                    ch = 'g'
                cv[y][x] = ch
    return icon(rows_of(cv), cols, '120c1c', {'h': '140a14', 'H': '140a14', 'g': '140a14'})


def item_riftspear():
    cols = {'h': '2e1c34', 'H': '503a5c', 'g': '7c36d0', 'G': 'b072ff',
            'c': AMETH[3], 'd': AMETH[4], 'f': AMETH[5], 'Q': AMETH[6]}
    cv = canvas()
    for y in range(N):
        for x in range(N):
            s, t = x - y, x + y
            if t in (15, 16) and -13 <= s <= 3:
                cv[y][x] = 'H' if t == 15 else 'h'
                if s in (-12, -11) or s in (2, 3):
                    cv[y][x] = 'g' if t == 16 else 'G'
            if 4 <= s <= 13:
                half = {4: 1, 5: 2, 6: 2, 7: 2, 8: 2, 9: 1, 10: 1, 11: 1, 12: 0, 13: 0}[s]
                d = t - 15.5
                if abs(d) <= half + 0.5:
                    cv[y][x] = 'Q' if s >= 12 else 'f' if d < 0 else 'c' if d > 0.6 else 'd'
    return icon(rows_of(cv), cols, '140a20')


def item_trimaw_staff():
    """Three small hydra heads (red eyes) on necks cradling a glowing rift orb."""
    cols = {'h': '2e1c34', 'H': '503a5c', 'g': '7c36d0',
            'm': HYDRA['m'], 'l': HYDRA['l'], 'L': HYDRA['L'], 'e': 'ff4a5a',
            'o': AMETH[3], 'd': AMETH[2], 'P': AMETH[5], 'Q': AMETH[6]}
    g = grid({
        1: [(7, "Le"), (12, "Le")],
        2: [(7, "l"), (12, "m")],
        3: [(7, "m"), (10, "QP"), (12, "m")],
        4: [(7, "m"), (9, "PQPo"), (14, "e")],
        5: [(7, "m"), (9, "PPoo"), (13, "mL")],
        6: [(7, "m"), (10, "od"), (13, "mm")],
        7: [(7, "m"), (12, "mm")],
        8: [(7, "ggmmmm")],
        9: [(6, "Hh")],
        10: [(5, "Hh")],
        11: [(4, "Hg")],
        12: [(3, "Hh")],
        13: [(2, "Hh")],
        14: [(1, "gg")],
    })
    return icon(g, cols, '100a18', {'o': '1c0a34', 'd': '1c0a34', 'P': '1c0a34', 'Q': '1c0a34'})


SCYTHE_BLADE = {  # column x: (top y, bottom y)
    1: (7, 8), 2: (5, 7), 3: (4, 7), 4: (3, 6), 5: (2, 6), 6: (2, 5), 7: (1, 5), 8: (1, 5),
    9: (1, 4), 10: (1, 3), 11: (1, 2)}


def item_voidreaver_scythe():
    cols = {'h': '2e1c34', 'H': '503a5c', 'g': '7c36d0',
            'k': '2a0a10', 'r': '641220', 'R': '941c2a', 'S': 'c8343e',
            'e': 'a060f0', 'E': 'e8ccff'}
    cv = canvas()
    for x, (y0, y1) in SCYTHE_BLADE.items():
        for y in range(y0, y1 + 1):
            if y == y0:
                ch = 'k'
            elif y == y1:
                ch = 'E' if x in (3, 6, 9) else 'e'
            elif y == y0 + 1 and 3 <= x <= 8:
                ch = 'S'
            elif y == y1 - 1:
                ch = 'r'
            else:
                ch = 'R'
            cv[y][x] = ch
    for y in range(N):
        for x in range(N):
            s, t = x - y, x + y
            if t in (14, 15) and -13 <= s <= 11 and cv[y][x] == '.':
                cv[y][x] = 'H' if t == 14 else 'h'
                if s in (-6, -5) or s in (-12, -11):
                    cv[y][x] = 'g'
    cv[1][12] = 'k'
    return icon(rows_of(cv), cols, '12060a', {'e': '2a0c3e', 'E': '2a0c3e'})


AXE_BITS = {  # t = x + y (across the haft) -> s = x - y range (along the haft); fans flare outward
    8: (-2, 6), 9: (-3, 7), 10: (-2, 6), 11: (-1, 5), 12: (0, 4), 13: (1, 3),     # upper-left bit
    17: (1, 3), 18: (0, 4), 19: (-1, 5), 20: (-2, 6), 21: (-3, 7), 22: (-2, 6)}   # lower-right bit


def item_molten_greataxe():
    """Double-bit axe: two flaring crescent bits straddling the haft; basalt with lava cracks."""
    cols = dict(BASALT)
    cols.update(LAVA)
    cols.update({'h': '2a1a1a', 'H': '4a3030', 'g': MOLTEN[2]})
    cv = canvas()
    for y in range(N):
        for x in range(N):
            s, t = x - y, x + y
            if t in (15, 16) and -13 <= s <= 6:                       # haft
                cv[y][x] = 'H' if t == 15 else 'h'
                if s in (-12, -11) or s in (-8, -7):
                    cv[y][x] = 'g'
            if 14 <= t <= 16 and 1 <= s <= 3:                          # socket
                cv[y][x] = 'l' if t == 14 else 'm'
            if t in AXE_BITS:
                lo, hi = AXE_BITS[t]
                if lo <= s <= hi:
                    upper = t < 15
                    edge = t in (8, 22) or (t in (9, 21) and s in (lo, hi))
                    if upper:
                        ch = 'E' if edge else ('L' if s < 2 else 'l')
                    else:
                        ch = 'L' if edge else ('l' if s < 2 else 'm')
                    cv[y][x] = ch
    for (s, t, ch) in [(0, 10, 'o'), (1, 11, 'y'), (2, 12, 'o'), (3, 13, 'r'), (-1, 9, 'r'),   # cracks
                       (2, 18, 'o'), (3, 19, 'y'), (2, 20, 'o'), (3, 21, 'r'), (1, 19, 'r'),
                       (2, 16, 'Y'), (2, 14, 'o')]:
        cv[(t - s) // 2][(t + s) // 2] = ch
    return icon(rows_of(cv), cols, BASALT_OUT, {'h': '140808', 'H': '140808', 'g': '140808'})


# =====================================================================================
# THE TIDEWAKE SEA / THE GLOWSCAR WASTES - items
# =====================================================================================
def diag(cv, fn):
    """(s, t) construction for long tools: s = x - y runs along the tool (bottom-left ->
    top-right), t = x + y across it. fn(s, t) -> char or None; keeps a 1 px outline margin."""
    for y in range(1, N - 1):
        for x in range(1, N - 1):
            ch = fn(x - y, x + y)
            if ch:
                cv[y][x] = ch


def put(cv, pts):
    for (x, y, ch) in pts:
        cv[y][x] = ch


def key_variant(cols, edits, outline, outline_by=None):
    """The realm-key family shares KEY_MAP; each key recolours it and edits a few pixels."""
    cv = [list(r) for r in KEY_MAP]
    put(cv, edits)
    return icon(rows_of(cv), cols, outline, outline_by)


# ---- Tidewake Sea ----------------------------------------------------------------------
def item_tide_key():
    """Prismarine shaft and teeth, coral-pink bow holding a pearl."""
    cols = {'o': CORAL[1], 'b': CORAL[2], 'B': CORAL[3],
            'v': PRISM[2], 'V': PRISM[4], 'w': PRISM[3], 'p': PRISM[1],
            'P': 'e2eeec', 'x': 'ffffff', 'q': '94b2ba'}
    edits = [(2, 10, 'x'), (3, 10, 'P'), (4, 10, 'P'),         # 3x3 pearl inside a coral ring
             (2, 11, 'P'), (3, 11, 'P'), (4, 11, 'q'),
             (2, 12, 'P'), (3, 12, 'q'), (4, 12, 'q')]
    return key_variant(cols, edits, '081a1c', {'o': '360a16', 'b': '360a16', 'B': '360a16'})


def item_sunken_bell():
    """Verdigris bronze bell: crown loop, barnacles on the body, worn bronze lip, dark mouth
    with the clapper hanging below."""
    cols = {'k': '1c3630', 'd': '2a584c', 'm': '3a7866', 'l': '509882', 'L': '7cc2a6', 'H': 'b6e8cc',
            'z': '6a4420', 'Z': 'a8743a', 'Y': 'dcac5e', 'n': '0c1614',
            'c': BARNACLE[2], 'w': BARNACLE[3], 'o': BARNACLE[0]}
    g = grid({
        1: [(7, "Lm")],
        2: [(6, "L"), (9, "d")],
        3: [(6, "LLmd")],
        4: [(5, "LHLmmd")],
        5: [(4, "lHLmmmdk")],
        6: [(4, "lLlmwcdk")],
        7: [(4, "lLlmcodk")],
        8: [(4, "lLlmmmdk")],
        9: [(3, "lLwlmmmddk")],
        10: [(2, "zYYZZZZZZZzz")],
        11: [(3, "nnnnZznnnn")],
        12: [(7, "Zz")],
    })
    return icon(g, cols, '081412')


def item_leviathan_pearl():
    """Big glowing pearl: white-hot heart, cyan body, deep-blue rim, star sparkle."""
    cols = {'r': '142c74', 'R': '2450a4', 'a': '3a90cc', 'b': '6cc8ea', 'c': 'a6e8f8',
            'd': 'dcfaff', 'W': 'ffffff', 'p': 'c8d4f8'}
    m = circle_mask()
    ring = m & ~erode(m)
    cv = canvas()
    for y, x in np.argwhere(m):
        s = (x - 7.5) + (y - 7.5)
        if ring[y, x]:
            cv[y][x] = 'R' if s < -4 else 'r'
            continue
        d = np.hypot(x - 8.0, y - 8.0)
        cv[y][x] = 'd' if d < 2.2 else 'c' if d < 3.6 else 'b' if d < 4.8 or s < 2 else 'a'
    put(cv, [(5, 3, 'd'), (5, 4, 'W'), (3, 5, 'd'), (4, 5, 'W'), (5, 5, 'W'), (6, 5, 'W'), (5, 6, 'W'),
             (5, 7, 'd'), (7, 5, 'd'),                                     # four-point sparkle
             (11, 10, 'p'), (10, 11, 'p'), (12, 9, 'p')])                 # pearly sheen
    return icon(rows_of(cv), cols, '060c26')


def item_tide_scale():
    """Navy scale on the shared SCALE_MAP, cyan glowing lower edge."""
    cols = {'k': '0c1430', 'K': '142040', 'm': '1c2c54', 'l': '28406e', 'L': '3a5a92',
            'p': '2a86b4', 'P': '52c0e0', 'q': 'c0f4ff', 'R': '6cf4ff', 'r': '24b4e0'}
    return icon(SCALE_MAP, cols, '060a18', {'R': '0a3048', 'r': '0a3048'})


LANCE_HEAD = {1: 1, 2: 2, 3: 2, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, 9: 1, 10: 0, 11: 0, 12: 0, 13: 0}


def item_cinder_lance():
    """Long lance: navy shaft with teal bands, teal vamplate, long glowing cyan crystal head."""
    cols = {'h': '141c34', 'H': '28365c', 'g': PRISM[3], 'G': PRISM[5], 'm': PRISM[1],
            'c': '1a84b2', 'd': '4cc8ec', 'f': 'a4f2fc', 'Q': 'f2ffff'}

    def f(s, t):
        d = t - 15.5
        if s in LANCE_HEAD and abs(d) <= LANCE_HEAD[s] + 0.5:
            if s >= 11:
                return 'Q'
            return 'f' if d < 0 else 'c' if d > 0.6 else 'd'
        if s in (-1, 0) and 13 <= t <= 18:                    # vamplate
            return 'G' if t <= 14 else 'g' if t <= 16 else 'm'
        if t in (15, 16) and -13 <= s <= -2:
            if s in (-11, -10, -6, -5):
                return 'G' if t == 15 else 'g'
            return 'H' if t == 15 else 'h'
    cv = canvas()
    diag(cv, f)
    return icon(rows_of(cv), cols, '050a18', {'c': '06283c', 'd': '06283c', 'f': '06283c', 'Q': '06283c'})


def item_reefsplitter():
    """Double-bit axe hewn from reef stone (the molten_greataxe / AXE_BITS silhouette, finished
    by hand): cyan glow seam inlaid in both bits, pink and fire coral on the tips, teal-grey haft."""
    cols = {'k': REEF[1], 'm': REEF[3], 'l': REEF[4], 'L': REEF[5], 'E': REEF[7],
            'h': '2a3a38', 'H': '4e605c', 'g': PRISM[3],
            'o': ANEMONE[2], 'y': ANEMONE[3], 'Y': ANEMONE[5],
            'n': CORAL[1], 'p': CORAL[2], 'P': CORAL[3], 'O': 'ffac64', 'q': 'e0703a'}

    g = [                      # molten_greataxe silhouette (AXE_BITS), finished by hand
        "................",
        ".......EPp......",
        "......ElPn......",
        ".....Elyl.......",
        "....ELYll.......",
        "...ELyLll.Hh....",
        "...ELLLLlmh.....",
        "........mmmmmmL.",
        ".......HhlmmmyL.",
        "......Hh.llmYL..",
        ".....Hh..lylL...",
        "....gh...OlL....",
        "...Hg...OqO.....",
        "..gh............",
        ".Hg.............",
        "................",
    ]
    return icon(g, cols, '081614', {'h': '0a1210', 'H': '0a1210', 'g': '0a1210'})


def item_tidecaller():
    """Driftwood staff with prismarine bands; two coral prongs cradle a glowing pearl orb."""
    cols = {'h': '4e4436', 'H': '8a7c64', 'g': PRISM[3], 'G': PRISM[5],
            'n': CORAL[1], 'p': CORAL[2], 'P': CORAL[3], 'Q': CORAL[4],
            'a': '1e78b8', 'b': '42b4e4', 'c': '8ae2f8', 'q': 'd8f8ff', 'W': 'ffffff'}
    g = grid({
        1: [(10, "Wqc")],
        2: [(9, "Wqqcb")],
        3: [(7, "Q"), (9, "qccba"), (14, "P")],
        4: [(7, "P"), (9, "ccbba"), (14, "p")],
        5: [(7, "P"), (10, "bba"), (14, "n")],
        6: [(8, "Ppppnn")],
        7: [(8, "pn")],
        8: [(7, "Hh")],
        9: [(6, "Hh")],
        10: [(5, "Gg")],
        11: [(4, "Hh")],
        12: [(3, "Hh")],
        13: [(2, "Gg")],
        14: [(1, "hh")],
    })
    return icon(g, cols, '0a1418', {'a': '06203c', 'b': '06203c', 'c': '06203c', 'q': '06203c',
                                    'W': '06203c'})


# ---- Glowscar Wastes -------------------------------------------------------------------
SCRAP = {'k': STEEL[1], 'K': STEEL[2], 'm': STEEL[3], 'l': STEEL[4], 'L': STEEL[5], 'H': STEEL[6],
         'u': RUST[1], 'r': RUST[2], 'R': RUST[4],
         'd': FISSION[1], 'g': FISSION[2], 'G': FISSION[4], 'Y': FISSION[5], 'W': FISSION[6]}
SCRAP_OUT = '0a0c0c'


def item_scar_key():
    """Rusted iron key (KEY_MAP) with a glowing fission crystal set in its bow."""
    cols = {'o': '24201e', 'b': '3e3834', 'B': '645c54',
            'v': '544c46', 'V': '867b70', 'w': RUST[3], 'p': RUST[2],
            'r': RUST[2], 'R': RUST[4], 'P': FISSION[4], 'x': FISSION[6], 'g': FISSION[2]}
    edits = [(3, 12, 'g'), (2, 10, 'g'), (4, 10, 'g'), (2, 12, 'g'), (4, 12, 'd'),   # crystal glow
             (11, 3, 'R'), (9, 5, 'r'), (2, 9, 'R'), (5, 11, 'r')]                    # rust spots
    cols['d'] = FISSION[1]
    return key_variant(cols, edits, '0a0808')


def item_tyrant_lure():
    """Cracked reactor canister: rusty steel cylinder, a window onto the glowing crystal core,
    green light leaking from the cracks."""
    g = grid({
        1: [(6, "lHLm")],
        2: [(3, "lHHHLLLmmK")],
        3: [(3, "KkkkkkkkkK")],
        4: [(4, "lLlmmmKk")],
        5: [(4, "lLdYGdKk")],
        6: [(4, "rLYWGgGk")],
        7: [(4, "lLGWGgKY")],
        8: [(4, "lgGYggKk")],
        9: [(4, "GLdGgdRk")],
        10: [(4, "lLlmmrKk")],
        11: [(4, "rLlmmmuk")],
        12: [(3, "lLLLLmmmKk")],
        13: [(3, "kKKKKKKKKk")],
    })
    return icon(g, SCRAP, SCRAP_OUT)


def item_fission_core():
    """Glowing green core held in a dark steel cage (two meridian bars + equator band)."""
    cols = dict(SCRAP)
    cols.update({'y': FISSION[3]})
    m = circle_mask()
    ring = m & ~erode(m)
    cv = canvas()
    for y, x in np.argwhere(m):
        s = (x - 7.5) + (y - 7.5)
        if ring[y, x] or x in (5, 10) or y == 8:
            cv[y][x] = 'H' if s < -6 else 'l' if s < -1 else 'm' if s < 4 else 'k'
            continue
        d = np.hypot(x - 7.0, y - 6.5)
        cv[y][x] = 'W' if d < 1.3 else 'Y' if d < 2.4 else 'G' if d < 3.6 else 'y' if d < 4.8 else 'g'
    put(cv, [(6, 1, 'l'), (7, 1, 'H'), (8, 1, 'L'), (9, 1, 'm'),
             (6, 14, 'm'), (7, 14, 'K'), (8, 14, 'K'), (9, 14, 'k')])
    return icon(rows_of(cv), cols, SCRAP_OUT)


def item_tyrant_scale():
    """Jagged charcoal scale: three spikes on top, serrated sides, toxic-green glowing rim."""
    cols = {'z': '0e100f', 'k': '161917', 'K': '202422', 'm': '2b302d', 'l': '3a403c', 'L': '50574f',
            'p': FISSION[2], 'P': FISSION[4], 'r': FISSION[3], 'R': FISSION[5], 'W': FISSION[6]}
    g = grid({
        1: [(4, "L"), (8, "L"), (12, "m")],
        2: [(4, "Ll"), (7, "LLl"), (11, "mK")],
        3: [(3, "LLllllmmKk")],
        4: [(3, "LPpllmmmKk")],
        5: [(2, "rLplllmmmKkr")],
        6: [(3, "RlllmmmKkr")],
        7: [(4, "RmlmmKkr")],
        8: [(3, "rRmmmKKkrr")],
        9: [(4, "RmmKKkkr")],
        10: [(5, "RmKkkr")],
        11: [(6, "RKkr")],
        12: [(7, "RW")],
    })
    return icon(g, cols, '060806', {'r': '0e2a08', 'R': '0e2a08', 'W': '0e2a08'})


CLEAVER_SPIKES = [(5, 8, 2), (7, 6, 3), (10, 3, 2)]   # (x, y) spine pixel, shard height


def item_tyrant_cleaver():
    """Massive cleaver: wide charcoal blade with a bright bevelled edge, a jagged spine of
    upright green crystal shards, steel crossguard, dark wrapped grip with a crystal pommel."""
    cols = {'z': '101211', 'k': '1a1d1c', 'K': '252928', 'm': '323735', 'l': '464d49', 'E': '96a098',
            'h': '1c1614', 'H': '3a302a', 'b': RUST[2], 'S': STEEL[4], 's': STEEL[2],
            'n': FISSION[1], 'c': FISSION[3], 'C': FISSION[5], 'Q': FISSION[6]}

    def f(s, t):
        if -13 <= s <= -8 and t in (15, 16):                      # grip
            if s == -13:
                return 'C'
            if s in (-11, -9):
                return 'b'
            return 'H' if t == 15 else 'h'
        if s in (-7, -6) and 12 <= t <= 19:                       # crossguard
            return 'S' if t <= 15 else 's'
        if -5 <= s <= 11 and 13 <= t <= 19:                       # blade
            return {13: 'l', 14: 'm', 15: 'm', 16: 'K', 17: 'K', 18: 'k', 19: 'E'}[t]
    cv = canvas()
    diag(cv, f)
    for x, y, h in CLEAVER_SPIKES:                     # shards stand straight up off the spine
        put(cv, [(x - 1, y, 'c'), (x, y - 1, 'n')])
        for k in range(1, h + 1):
            cv[y - k][x - 1] = 'Q' if k == h else 'C'
        cv[y][x] = 'c'
    return icon(rows_of(cv), cols, '060807', {'c': '0e2a08', 'C': '0e2a08', 'Q': '0e2a08', 'n': '0e2a08'})


def item_fission_blaster():
    """Chunky crystal launcher: rusty receiver with a glowing fuel cell on top, coil-ringed
    barrel, green crystal emitter at the muzzle, angled grip and trigger."""
    cols = dict(SCRAP)
    cols.update({'h': '2c2420', 'j': '4e4036', 'c': FISSION[3], 'C': FISSION[4], 'Q': FISSION[6]})
    g = [
        "................",
        "................",
        "................",
        "..kHHk..........",
        ".kGYWGk.....C...",
        ".lLLLLLLrLrcCQ..",
        ".lmmmmmmrmrcYWQ.",
        ".lmRrmmmuKucCQ..",
        ".KKKKKKK....C...",
        "..jhk.k.........",
        "..jhkk..........",
        ".jhk............",
        ".jhk............",
        ".hh.............",
        "................",
        "................",
    ]
    return icon(g, cols, SCRAP_OUT)


def item_meltdown_maul():
    """Two-handed maul: dark steel head with a glowing green core band, long haft with a
    rust-wrapped grip."""
    cols = dict(SCRAP)
    cols.update({'h': '2c2622', 'H': '4c423a', 'E': STEEL[6], 'b': RUST[2], 'B': RUST[4]})

    def f(s, t):
        if 1 <= s <= 7 and 9 <= t <= 22:                          # head
            if 14 <= t <= 17:
                return 'W' if t in (15, 16) and 3 <= s <= 5 else 'Y' if t in (15, 16) else 'G'
            if t in (13, 18):
                return 'k'
            if t <= 10:
                return 'E' if t == 9 else 'L'
            if t >= 21:
                return 'K' if t == 21 else 'k'
            if s == 7:
                return 'L'
            if s == 1:
                return 'K'
            return 'l' if t < 15 else 'm'
        if t in (15, 16) and -13 <= s <= 0:                        # haft
            if -12 <= s <= -8:
                return 'B' if (s + (t == 16)) % 2 else 'b'
            return 'H' if t == 15 else 'h'
    cv = canvas()
    diag(cv, f)
    return icon(rows_of(cv), cols, SCRAP_OUT, {'G': '0e2a08', 'Y': '0e2a08', 'W': '0e2a08'})


# ---- shared ------------------------------------------------------------------------------
def item_clash_horn():
    """Kaiju-horn war horn: thick bone horn curling from a red-and-gold wrapped mouthpiece
    (bottom-left) round to a flared bell (top-right), dark growth bands across it."""
    cols = {'W': 'f6eedc', 'w': 'dfd3b6', 'b': 'bcac8c', 'B': '908064', 'k': '4a3a30',
            'n': '1e1412', 'N': '3a2a22', 'r': '8e1a1a', 'R': 'd43a2c', 'y': 'b8841c', 'Y': 'f2c84a'}
    g = [
        "................",
        "...........wWw..",
        "..........WnnNw.",
        ".........WnnnNB.",
        ".........WwnNbB.",
        "..........WwbB..",
        "..........kkkk..",
        "..........WwbB..",
        ".........Wwbb...",
        "........WwwbB...",
        ".......kkkkB....",
        "......WwwbB.....",
        "....YWwbbB......",
        ".YRRYrbB........",
        ".yrryB..........",
        "................",
    ]
    return icon(g, cols, '201612', {'r': '2a0606', 'R': '2a0606'})


# =====================================================================================
# registry + output
# =====================================================================================
RIFT_BLOCKS = [
    ('rift_turf_top', tex_rift_turf_top), ('rift_turf_side', tex_rift_turf_side),
    ('rift_soil', tex_rift_soil), ('voidstone', tex_voidstone),
    ('voidstone_bricks', tex_voidstone_bricks), ('polished_voidstone', tex_polished_voidstone),
    ('chiseled_voidstone', tex_chiseled_voidstone), ('rift_cloud', tex_rift_cloud),
    ('storm_cloud', tex_storm_cloud), ('ember_crystal_ore', tex_ember_crystal_ore),
    ('rift_crystal_block', tex_rift_crystal_block), ('riftwood_log', tex_riftwood_log),
    ('riftwood_log_top', tex_riftwood_log_top), ('riftwood_planks', tex_riftwood_planks),
    ('riftwood_leaves', tex_riftwood_leaves), ('rift_portal', tex_rift_portal),
    ('hydra_egg', lambda: tex_hydra_egg(0)), ('hydra_egg_crack1', lambda: tex_hydra_egg(1)),
    ('hydra_egg_crack2', lambda: tex_hydra_egg(2)), ('hydra_egg_crack3', lambda: tex_hydra_egg(3)),
]
ABYSS_BLOCKS = [
    ('cinder_stone', tex_cinder_stone), ('cinder_bricks', tex_cinder_bricks),
    ('molten_crust', tex_molten_crust), ('magma_vent', tex_magma_vent),
    ('ember_crystal_block', tex_ember_crystal_block), ('ash_cloud', tex_ash_cloud),
    ('ember_soil', tex_ember_soil), ('ember_turf_top', tex_ember_turf_top),
    ('ember_turf_side', tex_ember_turf_side), ('cinder_portal', tex_cinder_portal),
]
RIFT_ITEMS = [
    ('abyssal_egg', item_abyssal_egg), ('hydra_egg', item_hydra_egg),
    ('hydra_scale', item_hydra_scale), ('void_heart', item_void_heart),
    ('rift_shard', item_rift_shard), ('ember_crystal', item_ember_crystal),
    ('rift_key', item_rift_key), ('bond_horn', item_bond_horn), ('riftfruit', item_riftfruit),
    ('rift_compass', item_rift_compass),
    ('hydra_helmet', item_hydra_helmet), ('hydra_chestplate', item_hydra_chestplate),
    ('hydra_leggings', item_hydra_leggings), ('hydra_boots', item_hydra_boots),
    ('fang_greatsword', item_fang_greatsword), ('abyssal_maul', item_abyssal_maul),
    ('trimaw_staff', item_trimaw_staff), ('riftspear', item_riftspear),
    ('voidreaver_scythe', item_voidreaver_scythe),
]
ABYSS_ITEMS = [
    ('ember_heart', item_ember_heart), ('titan_core', item_titan_core),
    ('cinder_key', item_cinder_key), ('ember_scale', item_ember_scale),
    ('molten_greataxe', item_molten_greataxe),
]
SEA_BLOCKS = [
    ('reef_stone', tex_reef_stone), ('reef_bricks', tex_reef_bricks),
    ('reef_stone_glow', tex_reef_stone_glow), ('tide_portal', tex_tide_portal),
]
SCAR_BLOCKS = [
    ('ashen_soil', tex_ashen_soil), ('scarstone', tex_scarstone),
    ('scarstone_bricks', tex_scarstone_bricks), ('cracked_scarstone_bricks', tex_cracked_scarstone_bricks),
    ('fission_crystal', tex_fission_crystal), ('rust_plating', tex_rust_plating),
    ('glow_sludge', tex_glow_sludge), ('glowscar_portal', tex_glowscar_portal),
]
SEA_ITEMS = [
    ('tide_key', item_tide_key), ('sunken_bell', item_sunken_bell),
    ('leviathan_pearl', item_leviathan_pearl), ('tide_scale', item_tide_scale),
    ('cinder_lance', item_cinder_lance), ('reefsplitter', item_reefsplitter),
    ('tidecaller', item_tidecaller), ('clash_horn', item_clash_horn),
]
SCAR_ITEMS = [
    ('scar_key', item_scar_key), ('tyrant_lure', item_tyrant_lure),
    ('fission_core', item_fission_core), ('tyrant_scale', item_tyrant_scale),
    ('tyrant_cleaver', item_tyrant_cleaver), ('fission_blaster', item_fission_blaster),
    ('meltdown_maul', item_meltdown_maul),
]


def save(arr, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.fromarray(np.ascontiguousarray(arr), 'RGBA').save(path, optimize=True)


# ------------------------------------------------------------------ contact sheet
BG = (118, 118, 118, 255)
INK = (240, 240, 240, 255)


def font(size):
    try:
        return ImageFont.truetype(FONT, size)
    except OSError:
        return ImageFont.load_default(size)


def checker(w, h, s=8):
    yy, xx = np.mgrid[0:h, 0:w]
    c = ((xx // s + yy // s) % 2).astype(bool)
    a = np.zeros((h, w, 4), np.uint8)
    a[...] = (150, 150, 150, 255)
    a[c] = (95, 95, 95, 255)
    return Image.fromarray(a, 'RGBA')


def up(arr, s):
    return Image.fromarray(np.ascontiguousarray(arr), 'RGBA').resize(
        (arr.shape[1] * s, arr.shape[0] * s), Image.NEAREST)


def on_bg(img, translucent):
    base = checker(*img.size) if translucent else Image.new('RGBA', img.size, BG)
    base.alpha_composite(img)
    return base


def block_cell(name, arr):
    translucent = bool((arr[..., 3] < 255).any())
    lab = font(16)
    if arr.shape[0] > N:                      # flipbook: first 4 frames
        frames = [arr[i * N:(i + 1) * N] for i in range(4)]
        parts = [on_bg(up(f, 8), translucent) for f in frames]
        cell = Image.new('RGBA', (4 * 128 + 3 * 6, 128 + 24), BG)
        for i, p in enumerate(parts):
            cell.paste(p, (i * 134, 0))
        ImageDraw.Draw(cell).text((0, 130), '%s  (frames 1-4 of %d)' % (name, arr.shape[0] // N),
                                  font=lab, fill=INK)
        return cell
    big = on_bg(up(arr, 8), translucent)
    tl = on_bg(up(np.tile(arr, (3, 3, 1)), 3), translucent)
    cell = Image.new('RGBA', (128 + 8 + 144, 144 + 24), BG)
    cell.paste(big, (0, 0))
    cell.paste(tl, (136, 0))
    ImageDraw.Draw(cell).text((0, 146), name, font=lab, fill=INK)
    return cell


def item_cell(name, arr):
    lab = font(16)
    cell = Image.new('RGBA', (128 + 8 + 48, 128 + 24), BG)
    cell.alpha_composite(up(arr, 8), (0, 0))
    cell.alpha_composite(up(arr, 3), (136, 0))
    cell.alpha_composite(up(arr, 2), (136, 56))
    cell.alpha_composite(up(arr, 1), (136, 96))
    ImageDraw.Draw(cell).text((0, 130), name, font=lab, fill=INK)
    return cell


def flow(cells, width, gap=14):
    rows, cur, cw = [], [], 0
    for c in cells:
        if cur and cw + c.width > width:
            rows.append(cur)
            cur, cw = [], 0
        cur.append(c)
        cw += c.width + gap
    if cur:
        rows.append(cur)
    h = sum(max(c.height for c in r) for r in rows) + gap * (len(rows) - 1)
    out = Image.new('RGBA', (width, h), BG)
    y = 0
    for r in rows:
        x = 0
        for c in r:
            out.paste(c, (x, y))
            x += c.width + gap
        y += max(c.height for c in r) + gap
    return out


def make_sheet(groups, width=1500):
    head = font(24)
    pad = 20
    sections = [(title, flow([cellf(n, a) for n, a in entries], width)) for title, cellf, entries in groups]
    H = pad + sum(36 + s.height + pad for _, s in sections)
    sheet = Image.new('RGBA', (width + 2 * pad, H), BG)
    d = ImageDraw.Draw(sheet)
    y = pad
    for title, img in sections:
        d.text((pad, y), title, font=head, fill=INK)
        y += 36
        sheet.paste(img, (pad, y))
        y += img.height + pad
    os.makedirs(os.path.dirname(SHEET), exist_ok=True)
    sheet.convert('RGB').save(SHEET)
    return sheet


def main():
    rift = [(n, f()) for n, f in RIFT_BLOCKS]
    abyss = [(n, f()) for n, f in ABYSS_BLOCKS]
    sea = [(n, f()) for n, f in SEA_BLOCKS]
    scar = [(n, f()) for n, f in SCAR_BLOCKS]
    ritems = [(n, f()) for n, f in RIFT_ITEMS]
    aitems = [(n, f()) for n, f in ABYSS_ITEMS]
    sitems = [(n, f()) for n, f in SEA_ITEMS]
    gitems = [(n, f()) for n, f in SCAR_ITEMS]
    blocks = rift + abyss + sea + scar
    items = ritems + aitems + sitems + gitems
    for n, a in blocks:
        save(a, os.path.join(BLOCK_DIR, n + '.png'))
    for n, a in items:
        save(a, os.path.join(ITEM_DIR, n + '.png'))
    make_sheet([
        ('THE SHATTERED RIFT - blocks (8x + 3x3 tiling)', block_cell, rift),
        ('THE EMBER ABYSS - blocks', block_cell, abyss),
        ('THE TIDEWAKE SEA - blocks', block_cell, sea),
        ('THE GLOWSCAR WASTES - blocks', block_cell, scar),
        ('ITEMS - Shattered Rift / Vorthanax (8x, 3x, 2x, 1x)', item_cell, ritems),
        ('ITEMS - Ember Abyss', item_cell, aitems),
        ('ITEMS - Tidewake Sea (+ clash horn)', item_cell, sitems),
        ('ITEMS - Glowscar Wastes', item_cell, gitems),
    ])
    print('wrote %d block textures -> %s' % (len(blocks), BLOCK_DIR))
    print('wrote %d item icons     -> %s' % (len(items), ITEM_DIR))
    print('sheet -> %s' % SHEET)


if __name__ == '__main__':
    main()
