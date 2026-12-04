"""Procedural pixel-art textures for GORGAUTH (stage 1/2/3).
Vanilla-style: every texel snapped to a small hand-picked palette, crisp per-face patterns
(basalt columns, osteoderm plates, banded belly), and glowing magma seams that are
painted with alpha < 255 so entity_emissive_alpha makes them light up in the dark."""
import math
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
    'basalt': hexs('#151418', '#1d1c21', '#26242b', '#302d35', '#3b3841', '#47434e', '#55515c', '#65606c', '#77727e'),
    'plate': hexs('#0f0b0c', '#181213', '#221a1b', '#2d2324', '#3a2e2e', '#4a3b39', '#5e4b47', '#765f58'),
    'belly': hexs('#3a2b27', '#4a3631', '#5a433c', '#6b5048', '#7d5f55', '#916f63', '#a58173'),
    'horn': hexs('#060409', '#0d0814', '#150d20', '#1f132e', '#2a1a3e', '#382352', '#4a2f6a', '#5f3e86', '#7a55a6'),
    'spike': hexs('#231d1b', '#2f2725', '#3d3331', '#4d413d', '#5f514c', '#72625c', '#88766e', '#a08d83'),
    'knuckle': hexs('#2a2321', '#372e2b', '#463b37', '#564944', '#685953', '#7c6c65'),
    'magma': hexs('#4a0b03', '#7a1705', '#b03008', '#e05a10', '#ff8a1e', '#ffbb3a', '#ffe27a', '#fff6c8'),
    'teeth': hexs('#7d7266', '#a0958a', '#c2b8aa', '#ddd5c6', '#f2ecdf'),
    'tongue': hexs('#3a0a06', '#560f08', '#741a0c', '#922812'),
}


def _seed(c):
    return hash((round(c.origin[0], 1), round(c.origin[1], 1), round(c.origin[2], 1))) & 0xFFFF


def basalt_cols(fw, fh, seed, pal, vertical=True, base=4):
    """basalt-column hide: 3-texel wide columns with lit edges and random blocky breaks"""
    jj, ii = np.mgrid[0:fh, 0:fw]
    a, b = (ii, jj) if vertical else (jj, ii)
    col = a // 3
    lx = a % 3
    shift = (rnd2(col, col * 7, seed) * 11).astype(int)
    brk = (b + shift) % 11
    r = rnd2(col + seed, (b + shift) // 11, seed + 3)
    idx = np.full((fh, fw), float(base)) + np.round((r - 0.5) * 1.8)
    idx[lx == 0] += 1
    idx[lx == 2] -= 1
    idx[(brk == 0) & (lx != 0)] -= 1
    rare = rnd2(ii + seed, jj + 5, seed + 11) > 0.975
    idx[rare] += 2
    return shade(pal, idx)


def osteoderms(fw, fh, seed, pal, pw=5, ph=4, base=3):
    """ankylosaur armour: offset rows of thick plates with a bright rim and a raised boss"""
    jj, ii = np.mgrid[0:fh, 0:fw]
    row = jj // ph
    off = (row % 2) * (pw // 2)
    lx = (ii + off) % pw
    ly = jj % ph
    cell = (ii + off) // pw
    r = rnd2(cell + 13 * seed, row, seed + 1)
    idx = np.full((fh, fw), float(base)) + np.round(r - 0.45)
    idx[ly == 0] += 2
    idx[lx == 0] += 1
    idx[(ly == ph - 1) | (lx == pw - 1)] -= 2
    boss = (lx == pw // 2) & (ly == ph // 2)
    idx[boss] += 3
    return shade(pal, idx)


def bands(fw, fh, pal, along_w=True, period=3, seed=0):
    jj, ii = np.mgrid[0:fh, 0:fw]
    k = (ii if along_w else jj) % period
    r = rnd2(ii // 2 + seed, jj // 2, seed + 9)
    idx = 3 + np.round(r - 0.5)
    idx = np.where(k == 0, idx + 1, idx)
    idx = np.where(k == period - 1, idx - 2, idx)
    return shade(pal, idx)


def seams(P, phase, scale=0.055):
    """magma seams through the hide: wider and brighter each stage"""
    w = {1: 0.011, 2: 0.019, 3: 0.03}[phase]
    f = fbm(P, scale, 3, 17)
    cr = np.abs(f - 0.5) < w
    halo = (np.abs(f - 0.5) < w * 2.1) & ~cr
    if phase == 1:
        # stage 1: only a few smouldering patches
        patch = fbm(P, 0.03, 2, 41) > 0.52
        cr &= patch
        halo &= patch
    return cr, halo


def glow_paint(rgb, a, P, phase, region=None, scale=0.055):
    cr, halo = seams(P, phase, scale)
    if region is not None:
        cr &= region
        halo &= region
    heat = fbm(P, 0.3, 2, 5)
    lvl = {1: 3.0, 2: 4.0, 3: 5.2}[phase] + heat * 2
    rgb[cr] = shade(PAL['magma'], lvl)[cr]
    a[cr] = {1: 110, 2: 40, 3: 0}[phase]
    rgb[halo] = shade(PAL['magma'], np.full(halo.shape, 1.0 if phase < 3 else 2.0))[halo]
    if phase == 3:
        a[halo] = 150
    return rgb, a


def maw(fw, fh, phase, a):
    """the open mouth: ridged magma throat"""
    jj, ii = np.mgrid[0:fh, 0:fw]
    ridge = (jj % 3 == 1) if fh > fw else (ii % 3 == 1)
    idx = np.where(ridge, 5.0, 3.0)
    edge = (ii == 0) | (ii == fw - 1) | (jj == 0) | (jj == fh - 1)
    idx = np.where(edge, 1.0, idx)
    rgb = shade(PAL['magma'], idx + (phase - 1) * 0.6)
    a[~edge] = {1: 60, 2: 20, 3: 0}[phase]
    return rgb, a


def paint_face(c, fname, phase, P, n, fw, fh):
    mat = c.mat
    a = np.full((fh, fw), 255.0)
    up, down = n[1] > 0.6, n[1] < -0.6
    north = n[2] < -0.6
    side = abs(n[0]) > 0.6
    seed = _seed(c)

    if mat in ('basalt', 'skull', 'snout', 'jaw', 'brow', 'rib'):
        base = {'basalt': 4, 'skull': 4, 'snout': 4, 'jaw': 3, 'brow': 3, 'rib': 2}[mat]
        if up:
            base += 1
        if down:
            base -= 1
        vertical = not (up or down)
        rgb = basalt_cols(fw, fh, seed, PAL['basalt'], vertical=vertical, base=base)
        if mat == 'snout' and down:
            return maw(fw, fh, phase, a)
        if mat == 'jaw' and up:
            return maw(fw, fh, phase, a)
        if mat == 'jaw' and down:
            rgb = bands(fw, fh, PAL['belly'], along_w=False, seed=seed)
        if mat == 'skull' and north:
            # throat glow visible under the brow when the jaw drops
            low = P[..., 1] < 60
            m, a2 = maw(fw, fh, phase, a.copy())
            rgb[low] = m[low]
            a[low] = a2[low]
        if mat == 'basalt' and down:
            rgb = bands(fw, fh, PAL['belly'], along_w=fw > fh, seed=seed) * 0.85
        if mat == 'rib':
            return rgb * 0.8, a
        return glow_paint(rgb, a, P, phase)

    if mat in ('plate', 'club'):
        rgb = osteoderms(fw, fh, seed, PAL['plate'], 6 if mat == 'club' else 5, 4, base=3)
        if phase == 3:
            # the plate rims heat up in the final stage
            jj, ii = np.mgrid[0:fh, 0:fw]
            rim = (fbm(P, 0.12, 2, 23) > 0.62) & ((jj % 4) == 0)
            rgb[rim] = shade(PAL['magma'], np.full(rim.shape, 4.0))[rim]
            a[rim] = 40
        return glow_paint(rgb, a, P, phase, scale=0.04) if phase >= 2 else (rgb, a)

    if mat == 'belly':
        rgb = bands(fw, fh, PAL['belly'], along_w=fw > fh, seed=seed)
        return glow_paint(rgb, a, P, phase, scale=0.07) if phase == 3 else (rgb, a)

    if mat in ('horn', 'spike', 'claw'):
        pal = {'horn': PAL['horn'], 'spike': PAL['spike'], 'claw': PAL['knuckle']}[mat]
        gi = grad_index(c, P, len(pal))
        if not c.grad:
            gi = np.full(P.shape[:2], len(pal) * 0.5)
        jj, ii = np.mgrid[0:fh, 0:fw]
        r = rnd2(ii, jj, seed + 2)
        gi = gi * 0.85 + np.round(r - 0.5) * 0.7 + 0.6
        if mat == 'horn':
            # obsidian sheen: a bright streak down one edge of every face
            gi = np.where(ii == 0, gi + 2, gi)
        rgb = shade(pal, gi)
        if mat == 'horn' and phase >= 2:
            tip = gi > len(pal) - (2.4 if phase == 3 else 1.6)
            rgb[tip] = shade(PAL['magma'], np.full(tip.shape, 5.0))[tip]
            a[tip] = 30 if phase == 3 else 90
        return rgb, a

    if mat == 'rock':
        rgb = basalt_cols(fw, fh, seed, PAL['spike'], vertical=not (up or down), base=3)
        cr, halo = seams(P, 3, 0.09)
        rgb[cr] = shade(PAL['magma'], np.full(cr.shape, 4.0))[cr]
        a[cr] = 40
        return rgb, a

    if mat == 'knuckle':
        jj, ii = np.mgrid[0:fh, 0:fw]
        r = rnd2(ii // 2 + seed, jj // 2, seed + 4)
        idx = 2 + np.round((r - 0.5) * 2.4)
        idx = np.where((ii % 4 == 0) | (jj % 4 == 0), idx - 1, idx)
        return shade(PAL['knuckle'], idx), a

    if mat == 'core':
        jj, ii = np.mgrid[0:fh, 0:fw]
        cx, cy = (fw - 1) / 2, (fh - 1) / 2
        rr = np.sqrt(((ii - cx) / max(cx, 1)) ** 2 + ((jj - cy) / max(cy, 1)) ** 2)
        swirl = fbm(P, 0.35, 2, 31)
        idx = (1 - np.clip(rr, 0, 1)) * 6 + swirl * 2 + (phase - 1) * 0.6
        rgb = shade(PAL['magma'], idx)
        a[:] = {1: 40, 2: 10, 3: 0}[phase]
        return rgb, a

    if mat == 'eye':
        jj, ii = np.mgrid[0:fh, 0:fw]
        rgb = np.broadcast_to(C(255, 196, 60) if phase < 3 else C(255, 245, 190), (fh, fw, 3)).copy()
        rgb[(ii == fw // 2)] = C(255, 250, 220)
        rgb[jj == fh - 1] = C(230, 110, 20)
        a[:] = 0
        return rgb, a

    if mat == 'nostril':
        rgb = np.broadcast_to(C(40, 8, 2), (fh, fw, 3)).copy()
        a[:] = 160
        return rgb, a

    if mat == 'teeth':
        jj, ii = np.mgrid[0:fh, 0:fw]
        rgb = shade(PAL['teeth'], 4 - jj * 1.3 / max(fh - 1, 1) - (ii == 0))
        return rgb, a

    if mat == 'tongue':
        jj, ii = np.mgrid[0:fh, 0:fw]
        rgb = shade(PAL['tongue'], 2 + ((ii + jj) % 3 == 0) - (ii == 0))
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
