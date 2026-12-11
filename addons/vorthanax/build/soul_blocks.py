"""Blocks of THE SOULSPIRE EXPANSE (the fifth realm). gen_world.py merges these tables into its own BLOCKS,
FLIPBOOKS and BLOCK_NAMES, so the block files, terrain textures, flipbooks and blocks.json entries are written
with every other realm block. The 16 x 16 textures are painted by textures() below and kept in
assets_src/textures/blocks (python3 soul_blocks.py rewrites them).

  soulspire_stone      the dark blue-grey rock of the isles          soulspire_bricks / _tiles / chiseled_soulspire
  ashen_turf / ashen_loam   grey ash over soul-teal loam             ashwood_log / _planks / _leaves (ashen trees)
  soul_ember_ore       soul-fire seams: drops 1-2 Soul Embers        soul_well (the well cores of soulspire.js)
  soulfall             a falling sheet of soul fire (no collision)   soul_portal (the Soul Gateway)
  ash_mist_cloud       the realm's grey-teal clouds"""
import os, sys, math
import numpy as np
from PIL import Image

NS = 'vorthanax'


def _b(tex, hard, blast, sound, color, **kw):
    d = dict(tex=tex, hard=hard, blast=blast, sound=sound, color=color)
    d.update(kw)
    return d


BLOCKS = {
    'soulspire_stone': _b('soulspire_stone', 2.5, 8, 'stone', '#2C3440', cat='nature'),
    'soulspire_bricks': _b('soulspire_bricks', 3.0, 9, 'stone', '#262634', cat='construction'),
    'soulspire_tiles': _b('soulspire_tiles', 3.0, 9, 'stone', '#2E2C3E', cat='construction'),
    'chiseled_soulspire': _b('chiseled_soulspire', 3.0, 9, 'stone', '#36345A', cat='construction', light=6),
    'ashen_turf': _b({'*': 'ashen_turf_side', 'up': 'ashen_turf_top', 'down': 'ashen_loam'}, 0.9, 1, 'gravel',
                     '#7A8486', loot='ashen_loam', cat='nature'),
    'ashen_loam': _b('ashen_loam', 0.75, 1, 'gravel', '#3E4A4C', cat='nature'),
    'ashwood_log': _b({'*': 'ashwood_log', 'up': 'ashwood_log_top', 'down': 'ashwood_log_top'}, 2.0, 2, 'wood',
                      '#4C4A4E', flammable=True, cat='nature'),
    'ashwood_planks': _b('ashwood_planks', 2.0, 3, 'wood', '#6A666C', flammable=True, cat='construction'),
    'ashwood_leaves': _b('ashwood_leaves', 0.3, 0.3, 'grass', '#B4C0C0', render='alpha_test', dampen=1, light=1,
                         loot='none', flammable=True, cat='nature'),
    'soul_ember_ore': _b('soul_ember_ore', 3.5, 9, 'stone', '#3AD0DA', light=8, loot='soul_ember_ore', cat='nature'),
    'soul_well': _b({'*': 'soul_well_side', 'up': 'soul_well_top', 'down': 'soulspire_tiles'}, 4.0, 30, 'stone',
                    '#5CE6F0', light=15, cat='construction'),
    'soulfall': _b('soulfall', -1, 3600000, 'cloth', '#48D8E8', render='blend', light=13, dampen=0, portal=True,
                   loot='none', cat='none'),
    'soul_portal': _b('soul_portal', -1, 3600000, 'glass', '#3CC8D8', render='blend', light=11, dampen=0,
                      portal=True, loot='none', cat='none'),
    'ash_mist_cloud': _b('ash_mist_cloud', 0.2, 0.5, 'cloth', '#8A9C9E', render='blend', light=2, dampen=0,
                         loot='none', cat='nature', friction=0.6),
}
FLIPBOOKS = {'soul_portal': 16, 'soulfall': 16}
NAMES = {
    'soulspire_stone': 'Soulspire Stone', 'soulspire_bricks': 'Soulspire Bricks', 'soulspire_tiles': 'Soulspire Tiles',
    'chiseled_soulspire': 'Chiseled Soulspire', 'ashen_turf': 'Ashen Turf', 'ashen_loam': 'Ashen Loam',
    'ashwood_log': 'Ashwood Log', 'ashwood_planks': 'Ashwood Planks', 'ashwood_leaves': 'Ashwood Leaves',
    'soul_ember_ore': 'Soul Ember Ore', 'soul_well': 'Soul Well', 'soulfall': 'Soulfall', 'soul_portal': 'Soul Gateway',
    'ash_mist_cloud': 'Ash Mist',
}
# self-drops are implicit; these drop something else (gen_soul writes the tables)
LOOT = {'ashen_loam': ('ashen_loam', 1, 1), 'soul_ember_ore': ('soul_ember', 1, 2)}


# ------------------------------------------------------------------------------------------------ textures
def _h(x, y, s):
    n = (x * 374761393 + y * 668265263 + s * 2147483647) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def _grid(f):
    a = np.zeros((16, 16, 4), np.uint8)
    for y in range(16):
        for x in range(16):
            c = f(x, y)
            a[y, x] = (*[int(max(0, min(255, v))) for v in c[:3]], c[3] if len(c) > 3 else 255)
    return a


def _mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


STONE = (44, 52, 64)
BRICK = (36, 36, 52)
MORTAR = (20, 18, 28)
VIOLET = (92, 60, 150)
SOUL = (92, 230, 240)
SOUL_HI = (200, 255, 255)
ASH = (122, 132, 134)
LOAM = (62, 74, 76)
BARK = (70, 66, 72)
WOOD = (106, 102, 108)


def stone(x, y, s=1, base=STONE):
    r = _h(x, y, s)
    k = 0.82 + 0.3 * r + 0.12 * _h(x // 3, y // 3, s + 5)
    c = tuple(v * k for v in base)
    if _h(x, y, s + 9) > 0.93:
        c = _mix(c, (90, 110, 130), 0.5)
    return c


def textures():
    T = {}
    T['soulspire_stone'] = _grid(lambda x, y: stone(x, y, 3))

    def bricks(x, y, s=4, base=BRICK, tile=False):
        if tile:
            if x % 8 == 0 or y % 8 == 0:
                return MORTAR
            k = 0.9 + 0.18 * _h(x, y, s) - (0.12 if (x % 8 == 7 or y % 8 == 7) else 0)
            return tuple(v * k for v in base)
        row = y // 4
        off = 4 if row % 2 else 0
        if y % 4 == 3 or (x + off) % 8 == 0:
            return MORTAR
        k = 0.86 + 0.24 * _h(x, y, s) + (0.08 if y % 4 == 0 else 0)
        c = tuple(v * k for v in base)
        if _h(x // 2, y, s + 3) > 0.94:
            c = _mix(c, VIOLET, 0.6)
        return c
    T['soulspire_bricks'] = _grid(lambda x, y: bricks(x, y))
    T['soulspire_tiles'] = _grid(lambda x, y: bricks(x, y, 6, (46, 44, 62), True))

    def chisel(x, y):
        if x in (0, 15) or y in (0, 15):
            return MORTAR
        if x in (1, 14) or y in (1, 14):
            return (60, 56, 84)
        # a soul-fire rune: a crowned diamond
        cx, cy = x - 7.5, y - 7.5
        d = abs(cx) + abs(cy)
        if 3.2 < d < 4.6 or (abs(cx) < 0.6 and -5.5 < cy < 5.5 and abs(cy) > 3.5):
            return (*SOUL, 255)
        if d < 1.6:
            return (*SOUL_HI, 255)
        return tuple(v * (0.9 + 0.15 * _h(x, y, 11)) for v in (48, 46, 72))
    T['chiseled_soulspire'] = _grid(chisel)

    def turf_top(x, y):
        r = _h(x, y, 21)
        c = tuple(v * (0.84 + 0.26 * r) for v in ASH)
        if r > 0.9:
            c = _mix(c, SOUL, 0.55)
        return c
    T['ashen_turf_top'] = _grid(turf_top)

    def turf_side(x, y):
        edge = 3 + int(_h(x, 0, 23) * 2.5)
        if y < edge:
            return turf_top(x, y)
        r = _h(x, y, 24)
        c = tuple(v * (0.82 + 0.3 * r) for v in LOAM)
        if r > 0.95:
            c = _mix(c, SOUL, 0.5)
        return c
    T['ashen_turf_side'] = _grid(turf_side)
    T['ashen_loam'] = _grid(lambda x, y: tuple(v * (0.82 + 0.3 * _h(x, y, 25)) for v in LOAM))

    def log_side(x, y):
        k = 0.78 + 0.22 * _h(x, y // 3, 31) + (0.12 if x % 4 == 1 else 0) - (0.2 if x % 4 == 3 else 0)
        c = tuple(v * k for v in BARK)
        if _h(x, y, 33) > 0.97:
            c = _mix(c, SOUL, 0.4)
        return c
    T['ashwood_log'] = _grid(log_side)

    def log_top(x, y):
        d = math.hypot(x - 7.5, y - 7.5)
        if d > 7.0:
            return log_side(x, y)
        ring = int(d) % 2
        return tuple(v * (0.9 + 0.1 * ring) for v in (138, 132, 136))
    T['ashwood_log_top'] = _grid(log_top)

    def planks(x, y):
        if y % 4 == 3:
            return tuple(v * 0.62 for v in WOOD)
        k = 0.88 + 0.16 * _h(x // 4 + y // 4 * 7, 0, 41) + 0.08 * _h(x, y, 42)
        if (x + (y // 4) * 5) % 16 == 0:
            k *= 0.75
        return tuple(v * k for v in WOOD)
    T['ashwood_planks'] = _grid(planks)

    def leaves(x, y):
        r = _h(x, y, 51)
        if r < 0.22:
            return (0, 0, 0, 0)
        c = tuple(v * (0.74 + 0.34 * r) for v in (176, 188, 188))
        if r > 0.93:
            c = _mix(c, SOUL, 0.7)
        return c
    T['ashwood_leaves'] = _grid(leaves)

    def ore(x, y):
        c = stone(x, y, 3)
        if _h(x // 2, y // 2, 61) > 0.72 or _h(x, y, 62) > 0.9:
            k = _h(x, y, 63)
            return SOUL_HI if k > 0.75 else SOUL
        return c
    T['soul_ember_ore'] = _grid(ore)

    def well_top(x, y):
        d = math.hypot(x - 7.5, y - 7.5)
        if d > 7.0:
            return (54, 52, 74)
        if d > 5.6:
            return (34, 32, 48)
        k = 0.7 + 0.3 * _h(x, y, 71)
        return _mix(SOUL, SOUL_HI, k * (1 - d / 6))
    T['soul_well_top'] = _grid(well_top)

    def well_side(x, y):
        if y < 2:
            return (64, 60, 90)
        if y > 13:
            return MORTAR
        if 5 <= y <= 9 and 3 <= x <= 12:
            return _mix(SOUL, SOUL_HI, 0.5 if (x + y) % 3 else 0.0)
        return bricks(x, y, 7, (44, 42, 60))
    T['soul_well_side'] = _grid(well_side)

    def cloud(x, y):
        r = _h(x, y, 81)
        return (*[v * (0.92 + 0.12 * r) for v in (138, 156, 158)], 190)
    T['ash_mist_cloud'] = _grid(cloud)

    # animated sheets (16 frames, 16 x 256): the soul gateway swirls, the soulfall pours down
    def portal_frame(f):
        def px(x, y):
            a = math.atan2(y - 7.5, x - 7.5) + f * 0.39
            d = math.hypot(x - 7.5, y - 7.5)
            w = 0.5 + 0.5 * math.sin(a * 3 + d * 0.9)
            c = _mix((18, 60, 74), SOUL, w)
            if _h(x, y + f * 16, 91) > 0.92:
                c = SOUL_HI
            return (*c, 200)
        return _grid(px)
    T['soul_portal'] = np.concatenate([portal_frame(f) for f in range(16)], 0)

    def fall_frame(f):
        def px(x, y):
            yy = (y - f * 2) % 16
            band = 0.5 + 0.5 * math.sin((yy + x * 0.6) * 0.8)
            streak = _h(x, (y - f * 2) // 3, 95)
            c = _mix((40, 150, 170), SOUL_HI, band * 0.6 + streak * 0.4)
            return (*c, 150 + int(80 * band))
        return _grid(px)
    T['soulfall'] = np.concatenate([fall_frame(f) for f in range(16)], 0)
    return {k: Image.fromarray(v, 'RGBA') for k, v in T.items()}


def write_textures(dst):
    os.makedirs(dst, exist_ok=True)
    for k, im in textures().items():
        im.save(os.path.join(dst, f'{k}.png'))


if __name__ == '__main__':
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import paths as P
    out = os.path.join(P.ROOT, 'assets_src', 'textures', 'blocks')
    write_textures(out)
    print('wrote', len(textures()), 'textures to', out)
