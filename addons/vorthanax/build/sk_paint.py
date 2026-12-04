"""Procedural pixel-art textures for SKARNOX (stage 1/2/3) and its charge-glow overlay paint.
Vanilla-style: every texel snapped to small hand-picked palettes - charcoal / ash-grey shingle scales
with mossy dark-green patches, paler banded scutes on the belly and throat, near-black armour plates,
yellowed tusks - and toxic-green fission light (crystals, fissures, eyes, the back of the throat)
painted with alpha < 255 so entity_emissive_alpha lights it in the dark. Stage 2 opens glowing
cracks around the crystals and across the chest, stage 3 splits the whole hide and the crystals burn
brighter.

paint_model(M) -> {1: img, 2: img, 3: img};  glow_paint(cube, face, P, n, w, h) -> rgba for gen_kaiju's
overlay (bright, fully emissive green on the crystals, fissures, eyes and maw)."""
import numpy as np
from PIL import Image
from geo import face_texel_points, FACES
from paint import fbm, shade, hexs, C, grad_index
from paint import rnd2 as _rnd2


def rnd2(i, j, seed=0):
    i = np.asarray(i, dtype=np.int64)
    j = np.asarray(j, dtype=np.int64)
    i, j = np.broadcast_arrays(i, j)
    return _rnd2(i, j, seed)


PAL = {
    'hide': hexs('#111113', '#18181b', '#1f2023', '#27282c', '#303135', '#3a3b3f', '#46474b', '#535458', '#626366'),
    'moss': hexs('#12160e', '#181e12', '#1e2616', '#252f1a', '#2c381e', '#344223', '#3d4c28'),
    'pale': hexs('#323234', '#3d3d40', '#49494c', '#56565a', '#646468', '#737377', '#838387', '#959599'),
    'plate': hexs('#0a0c0b', '#101311', '#161a17', '#1d221e', '#252b26', '#2e352f', '#394139', '#454e45'),
    'crust': hexs('#1a1c1a', '#232623', '#2d312c', '#373c35', '#41473f', '#4c5349', '#585f53'),
    'crystal': hexs('#0b3410', '#105014', '#18701a', '#22921f', '#33b42a', '#4fd23a', '#78e858', '#a8f684', '#dcffc2'),
    'glow': hexs('#062a0a', '#0c4410', '#126618', '#1c8c20', '#2eb02a', '#4ed23a', '#7ceb5a', '#b2f98e', '#ecffdc'),
    'teeth': hexs('#5e5748', '#7c735e', '#9a8f74', '#b6ab8c', '#cdc4a6', '#e1dbc2', '#efebd9'),
    'claw': hexs('#0d0d0e', '#171718', '#222223', '#303030', '#404040', '#545452', '#6a6a66'),
    'mouth': hexs('#0d0a0c', '#171114', '#22181c', '#2e1f24', '#3b272c'),
}


def _seed(c):
    return int(abs(round(c.origin[0] * 7.0)) * 131 + abs(round(c.origin[1] * 3.0)) * 17 + abs(round(c.origin[2] * 5.0))) & 0xFFFF


def shingles(fw, fh, seed, base=4, cw=4, ch=3):
    """pebbled reptile scales on a diamond lattice: each scale gets its own shade, a lit upper rim and a
    shadowed lower rim, with the odd bigger, paler scale scattered through"""
    jj, ii = np.mgrid[0:fh, 0:fw]
    u = ii + jj + seed % 4
    v = ii - jj + 4096
    cu, cv = u // cw, v // cw
    lu, lv = u % cw, v % cw
    r = rnd2(cu + 31 * seed, cv + 7 * seed, seed)
    idx = np.full((fh, fw), float(base)) + np.round((r - 0.5) * 1.8)
    idx[(lu == cw - 1) | (lv == 0)] -= 1                     # shadowed lower rims
    idx[(lu == 0) & (lv == cw - 1)] += 1                     # lit crown
    big = rnd2(cu // 2 + 3 * seed, cv // 2 + 11, seed + 5) > 0.93
    idx[big & (lu < cw - 1) & (lv > 0)] += 1
    rare = rnd2(ii + 3 * seed, jj + 11, seed + 5) > 0.985
    idx[rare] -= 2                                           # pits and nicks
    return idx


def bands(fw, fh, along_w, period=3, seed=0, base=4):
    jj, ii = np.mgrid[0:fh, 0:fw]
    k = (ii if along_w else jj) % period
    r = rnd2(ii // 2 + seed, jj // 2, seed + 9)
    idx = base + np.round(r - 0.5)
    idx = np.where(k == 0, idx + 1, idx)
    idx = np.where(k == period - 1, idx - 2, idx)
    return idx


def plates_idx(fw, fh, seed, pw=6, ph=4, base=3):
    jj, ii = np.mgrid[0:fh, 0:fw]
    row = jj // ph
    off = (row % 2) * (pw // 2)
    cell = (ii + off) // pw
    lx = (ii + off) % pw
    ly = jj % ph
    r = rnd2(cell + 5 * seed, row, seed + 1)
    idx = np.full((fh, fw), float(base)) + np.round(r - 0.4)
    idx[ly == 0] += 2
    idx[(lx == 0) & (ly > 0)] += 1
    idx[(ly == ph - 1) | (lx == pw - 1)] -= 2
    return idx


def moss_mask(P):
    """mossy patches in model space (more of them low on the flanks, legs and tail)"""
    f = fbm(P, 0.045, 3, 71)
    low = np.clip((90 - P[..., 1]) / 120, 0, 0.1)
    speck = fbm(P, 0.5, 1, 72) * 0.08
    return f + low + speck > 0.66


def cracks(P, phase):
    """stage 2: glowing cracks near the chest and the crystal rows; stage 3: everywhere, wider"""
    if phase < 2:
        z = np.zeros(P.shape[:2], bool)
        return z, z
    f = fbm(P, 0.07, 3, 29)
    w = 0.012 if phase == 2 else 0.018
    cr = np.abs(f - 0.5) < w
    halo = (np.abs(f - 0.5) < w * 2.4) & ~cr
    if phase == 2:
        y, z = P[..., 1], P[..., 2]
        region = ((y > 92) & (y < 128) & (z < -2)) | (z > 14) | (fbm(P, 0.03, 2, 77) > 0.62)
    else:
        region = fbm(P, 0.025, 2, 78) > 0.36
    return cr & region, halo & region


def apply_cracks(rgb, a, P, phase):
    cr, halo = cracks(P, phase)
    rgb[halo] = shade(PAL['glow'], np.full(halo.shape, 2.0))[halo]
    a[halo] = np.minimum(a[halo], 200 if phase == 2 else 150)
    rgb[cr] = shade(PAL['glow'], np.full(cr.shape, 6.0 if phase == 2 else 7.0))[cr]
    a[cr] = 70 if phase == 2 else 0
    return rgb, a


def crystal_face(fw, fh, fname, phase, seed):
    """faceted crystal: each side face has its own base shade, a bright leading edge, a dark seam and
    a few inner flaws; the cap is brightest. Emissive (alpha < 255), brighter every stage."""
    jj, ii = np.mgrid[0:fh, 0:fw]
    base = {'up': 7.0, 'north': 6.0, 'west': 5.0, 'south': 4.0, 'east': 5.0, 'down': 3.0}[fname]
    idx = np.full((fh, fw), base)
    idx = idx + np.round((rnd2(ii // 2 + seed, jj // 2, seed + 4) - 0.5) * 1.2)
    if fname not in ('up', 'down'):
        idx[:, 0] += 1.5                                  # bright leading edge
        if fw > 2:
            idx[:, -1] -= 1.5                             # dark seam on the far edge
        diag = (ii + jj // 2 + seed) % max(3, fw + 1) == 0
        idx[diag] += 1.0                                  # a facet line running up the shard
        idx[jj == 0] += 1.0
    flaw = rnd2(ii + seed * 3, jj * 7, seed + 9) > 0.9
    idx[flaw] -= 2
    rgb = shade(PAL['crystal'], idx + (phase - 1) * 0.6)
    a = np.full((fh, fw), {1: 120.0, 2: 70.0, 3: 0.0}[phase])
    a[idx < 4.5] = {1: 220.0, 2: 170.0, 3: 90.0}[phase]
    return rgb, a


def paint_face(c, fname, phase, P, n, fw, fh):
    mat = c.mat
    a = np.full((fh, fw), 255.0)
    up, down = n[1] > 0.6, n[1] < -0.6
    seed = _seed(c)
    jj, ii = np.mgrid[0:fh, 0:fw]

    if mat in ('hide', 'skull', 'snout', 'jaw'):
        idx = shingles(fw, fh, seed, base=4 if not up else 5)
        if not (up or down):
            idx = idx - np.clip((P[..., 1] - 110) / 40, 0, 1.0)     # a darker back and shoulders
        rgb = shade(PAL['hide'], idx)
        mm = moss_mask(P)
        if mat in ('hide', 'jaw'):
            rgb[mm] = shade(PAL['moss'], shingles(fw, fh, seed + 1, base=3))[mm]
        if down:
            rgb = shade(PAL['pale'], bands(fw, fh, fw > fh, seed=seed, base=3))
        if mat == 'jaw' and up:
            rgb = shade(PAL['mouth'], 1 + (ii % 3 == 0))
        if mat == 'snout' and n[2] < -0.6:                         # scarred, pitted nose
            rgb = shade(PAL['hide'], idx - 1)
        return apply_cracks(rgb, a, P, phase)

    if mat in ('belly', 'pad'):
        along = fw > fh
        idx = bands(fw, fh, along, period=3 if mat == 'belly' else 2, seed=seed, base=4 if mat == 'belly' else 2)
        rgb = shade(PAL['pale'], idx)
        if mat == 'belly':
            mm = moss_mask(P + 13)
            rgb[mm] = shade(PAL['moss'], idx - 1)[mm]
            return apply_cracks(rgb, a, P, phase)
        return rgb, a

    if mat in ('plate', 'brow'):
        idx = plates_idx(fw, fh, seed, base=3 if mat == 'plate' else 4)
        rgb = shade(PAL['plate'], idx)
        mm = moss_mask(P + 5) & (rnd2(ii, jj, seed) > 0.35)
        rgb[mm] = shade(PAL['moss'], idx)[mm]
        if mat == 'brow' and not down:
            scar = np.abs(fbm(P, 0.4, 2, 5) - 0.5) < 0.03
            rgb[scar] = shade(PAL['plate'], np.full(scar.shape, 0.0))[scar]
        if phase == 3:
            rim = (jj == 0) & (rnd2(ii, jj, seed + 2) > 0.5)
            rgb[rim] = shade(PAL['glow'], np.full(rim.shape, 4.0))[rim]
            a[rim] = 100
        return rgb, a

    if mat == 'crust':
        idx = 3 + np.round((rnd2(ii, jj, seed) - 0.5) * 3) + (jj == 0)
        rgb = shade(PAL['crust'], idx)
        mm = rnd2(ii + 5, jj, seed + 3) > 0.62
        rgb[mm] = shade(PAL['moss'], idx)[mm]
        vein = rnd2(ii, jj * 3, seed + 7) > 0.9
        rgb[vein] = shade(PAL['glow'], np.full(vein.shape, 5.0))[vein]
        a[vein] = {1: 160, 2: 100, 3: 30}[phase]
        return rgb, a

    if mat == 'crystal':
        return crystal_face(fw, fh, fname, phase, seed % 7)

    if mat == 'club':
        # the fused bone-and-crystal mass of the tail club: dark plates riddled with green veins
        idx = plates_idx(fw, fh, seed, pw=5, ph=3, base=3)
        rgb = shade(PAL['plate'], idx)
        vein = np.abs(fbm(P, 0.25, 2, 19) - 0.5) < (0.04 + phase * 0.012)
        rgb[vein] = shade(PAL['glow'], np.full(vein.shape, 5.0 + phase * 0.6))[vein]
        a[vein] = {1: 120, 2: 60, 3: 0}[phase]
        return rgb, a

    if mat == 'fissure':
        # a split in the hide: charred lips, a white-green core of fission light
        across = ii if fw <= fh else jj
        wdt = fw if fw <= fh else fh
        mid = np.abs(across - (wdt - 1) / 2) < max(0.6, wdt * 0.25)
        rgb = shade(PAL['plate'], np.full((fh, fw), 1.0))
        core = mid | (rnd2(ii, jj, seed) > 0.75)
        rgb[core] = shade(PAL['glow'], np.full(core.shape, 5.0 + phase * 0.8) + (rnd2(ii, jj, seed + 1) > 0.6))[core]
        a[core] = {1: 90, 2: 40, 3: 0}[phase]
        a[~core] = {1: 255, 2: 200, 3: 140}[phase]
        rgb[~core & (phase >= 2)] = shade(PAL['glow'], np.full((fh, fw), 2.0))[~core & (phase >= 2)]
        return rgb, a

    if mat == 'mouth':
        ridge = (ii % 3 == 1) if fh > fw else (jj % 3 == 1)
        rgb = shade(PAL['mouth'], np.where(ridge, 3.0, 1.0))
        deep = P[..., 2] > -30
        lit = deep & ridge
        rgb[lit] = shade(PAL['glow'], np.full(lit.shape, 4.0))[lit]
        a[lit] = {1: 150, 2: 90, 3: 30}[phase]
        return rgb, a

    if mat == 'eye':
        rgb = np.broadcast_to(shade(PAL['glow'], np.full((1, 1), 5.0))[0, 0], (fh, fw, 3)).copy()
        slit = (ii == fw // 2) if fw > 1 else (jj == fh // 2)
        rgb[slit] = C(8, 20, 6)
        a[:] = 0
        a[slit] = 255
        return rgb, a

    if mat == 'nostril':
        return np.broadcast_to(C(6, 8, 6), (fh, fw, 3)).copy(), a

    if mat in ('teeth', 'tusk'):
        if mat == 'tusk':
            idx = 5 - jj * 3.0 / max(fh - 1, 1) * (0 if up else 1) + (ii == 0) - (ii == fw - 1)
            if c.uvkey == 'tusk':
                idx = idx - 1.5 * (jj > fh * 0.7)
            ring = (jj % 4 == 3) & ~(up | down)
            idx = np.where(ring, idx - 1.5, idx)
        else:
            idx = 4 - jj * 1.5 / max(fh - 1, 1) - (ii == 0)
        return shade(PAL['teeth'], idx), a

    if mat == 'claw':
        gi = grad_index(c, P, len(PAL['claw'])) if c.grad else np.full(P.shape[:2], 3.0)
        rgb = shade(PAL['claw'], gi * 0.9 + np.round(rnd2(ii, jj, seed) - 0.5) * 0.6 + (ii == 0))
        return rgb, a

    raise ValueError(mat)


def paint_model(model, phases=(1, 2, 3)):
    W, H = model.tex_w, model.tex_h
    out = {}
    for ph in phases:
        img = np.zeros((H, W, 4))
        done = set()
        for c in model.cubes():
            key = c.uvkey if c.uvkey is not None else id(c)
            if key in done:
                continue
            done.add(key)
            for fname in FACES:
                r = face_texel_points(c, fname)
                if r is None:
                    continue
                (fx, fy, fw, fh), P, n3, s, t = r
                rgb, a = paint_face(c, fname, ph, P, n3, fw, fh)
                fx, fy = int(fx), int(fy)
                img[fy:fy + fh, fx:fx + fw, :3] = np.clip(rgb, 0, 255)
                img[fy:fy + fh, fx:fx + fw, 3] = np.clip(a, 0, 255)
        out[ph] = Image.fromarray(img.round().astype(np.uint8), 'RGBA')
    return out


def dead_texture(img):
    """the corpse once its light has gone out: every emissive texel (crystals, fissures, cracks, eyes, veins)
    becomes dull, opaque, ash-dimmed glass"""
    a = np.asarray(img, dtype=float).copy()
    lit = a[..., 3] < 255
    rgb = a[..., :3]
    grey = rgb.mean(axis=-1, keepdims=True)
    dull = (grey * 0.55 + rgb * 0.45) * 0.42 + np.array([4.0, 9.0, 5.0])
    a[..., :3] = np.where(lit[..., None], dull, rgb)
    a[..., 3] = np.where(lit, 255, a[..., 3])
    return Image.fromarray(np.clip(a, 0, 255).round().astype(np.uint8), 'RGBA')


GLOW_MATS = {'crystal', 'fissure', 'eye', 'mouth', 'club'}


def glow_paint(c, fname, P, n3, fw, fh):
    """the charge overlay (gen_kaiju paints every face of the inflated glow cubes with this): bright fission
    green, fully emissive"""
    jj, ii = np.mgrid[0:fh, 0:fw]
    out = np.zeros((fh, fw, 4))
    r = rnd2(np.asarray(ii, np.int64), np.asarray(jj, np.int64), 11)
    if c.mat == 'crystal':
        base = {'up': 8.0, 'north': 7.0, 'west': 6.4, 'south': 6.0, 'east': 6.4, 'down': 5.5}.get(fname, 6.5)
        idx = base + np.round(r - 0.6) + (ii == 0)
    elif c.mat == 'fissure':
        idx = 7 + np.round(r * 1.5)
    elif c.mat == 'eye':
        idx = np.full((fh, fw), 8.0)
    elif c.mat == 'club':
        idx = 5 + np.round(r * 2.2)
    else:
        idx = 5.5 + np.round(r * 2.4)
    out[..., :3] = shade(PAL['glow'], idx)
    out[..., 3] = 0
    return out
