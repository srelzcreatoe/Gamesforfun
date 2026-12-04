"""Procedural pixel-art textures for CINDERWAKE (stage 1/2/3 + the charge-glow overlay).
Vanilla-style: every texel snapped to small hand-picked palettes - deep navy shingle scales,
pale banded belly scutes, white reef-rock chimneys with barnacles and coral, translucent-looking
fins - and cyan bioluminescence (gills, throat sac, vents, eyes, palate) painted with alpha < 255
so entity_emissive_alpha lights it up in the dark. Stage 2 adds glowing spot rows along the
flanks, stage 3 glowing cracks across the hide.

paint_model(M) -> {1: img, 2: img, 3: img}; paint_glow(M) -> the overlay drawn while it charges the
Cinder Lance (bright cyan on the vents, gills, sac, palate and eyes; everything else transparent)."""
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
    'hide': hexs('#0a1029', '#0f1838', '#142146', '#1b2a56', '#223468', '#2b407b', '#364e8f', '#445fa3', '#5674b8'),
    'pale': hexs('#3e4c6c', '#4d5d80', '#5e6f93', '#7183a6', '#8698b8', '#9cadca', '#b4c3dc', '#ccd7ea'),
    'plate': hexs('#080b1c', '#0d122a', '#131a38', '#1a2348', '#232e5a', '#2d3a6c', '#3a4980', '#4b5c95'),
    'stone': hexs('#5f5d58', '#78756d', '#8f8b81', '#a5a195', '#bab6a9', '#cdc9bc', '#ddd9cd', '#ebe8de', '#f6f4ec'),
    'moss': hexs('#173a38', '#1f4a46', '#2a5e56', '#357266', '#428676', '#55998a'),
    'coral': hexs('#7a2238', '#a3354d', '#c84d5f', '#e66f6c', '#f39878', '#f9bf8c'),
    'glow': hexs('#06283f', '#0a3a5a', '#0e5f8a', '#1288b8', '#22b0dd', '#4ad2f2', '#8ae8ff', '#c8f6ff', '#f0fdff'),
    'teeth': hexs('#7d786b', '#a19b8b', '#c2bcaa', '#dcd6c4', '#efeadb', '#faf7ee'),
    'claw': hexs('#1b1e26', '#2a2e3a', '#3c4150', '#525868', '#6e7485', '#949aab'),
    'fin': hexs('#1f3863', '#2b4a7a', '#3b6194', '#557eaf', '#7499c6', '#97b6da', '#bcd3ec', '#dde9f7'),
    'mouth': hexs('#12081a', '#1e0d27', '#2c1236', '#3f1846', '#561f55'),
}


def _seed(c):
    return hash((round(c.origin[0], 1), round(c.origin[1], 1), round(c.origin[2], 1))) & 0xFFFF


def shingles(fw, fh, seed, pal, base=4, cw=4, ch=3):
    """overlapping scales: lit crown, mid body, dark lower edge (rows offset by half a scale)"""
    jj, ii = np.mgrid[0:fh, 0:fw]
    row = jj // ch
    off = (row % 2) * (cw // 2)
    cell = (ii + off) // cw
    lx = (ii + off) % cw
    ly = jj % ch
    r = rnd2(cell + 31 * seed, row + 7 * seed, seed)
    idx = np.full((fh, fw), float(base)) + np.round((r - 0.5) * 1.6)
    mid = (lx > 0) & (lx < cw - 1)
    idx[(ly == 0) & mid] += 2
    idx[(ly == 0) & ~mid] += 1
    idx[ly == ch - 1] -= 2
    idx[(lx == 0) & (ly > 0)] -= 1
    rare = rnd2(ii + 3 * seed, jj + 11, seed + 5) > 0.986
    idx[rare] += 2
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


def glow_spots(P, phase):
    """stage 2+: rows of bioluminescent spots along the flanks / neck / tail (model-space, so rows run on)"""
    if phase < 2:
        return np.zeros(P.shape[:2], bool)
    y, z = P[..., 1], P[..., 2]
    row = (np.abs(((y - 50) % 7) - 3.5) < 0.6) & (y > 44) & (y < 74)
    dots = (np.floor(z / 3) % 2 == 0) & ((np.floor(z) % 3) == 0)
    patch = fbm(P, 0.05, 2, 61) > (0.5 if phase == 2 else 0.4)
    return row & dots & patch


def glow_cracks(P, phase):
    if phase < 3:
        return np.zeros(P.shape[:2], bool), np.zeros(P.shape[:2], bool)
    f = fbm(P, 0.06, 3, 29)
    cr = np.abs(f - 0.5) < 0.012
    halo = (np.abs(f - 0.5) < 0.028) & ~cr
    keep = fbm(P, 0.025, 2, 77) > 0.45
    return cr & keep, halo & keep


def apply_bio(rgb, a, P, phase):
    sp = glow_spots(P, phase)
    rgb[sp] = shade(PAL['glow'], np.full(sp.shape, 6.0 if phase == 2 else 7.0))[sp]
    a[sp] = 90 if phase == 2 else 30
    cr, halo = glow_cracks(P, phase)
    rgb[cr] = shade(PAL['glow'], np.full(cr.shape, 7.0))[cr]
    a[cr] = 10
    rgb[halo] = shade(PAL['glow'], np.full(halo.shape, 3.0))[halo]
    a[halo] = 170
    return rgb, a


def paint_face(c, fname, phase, P, n, fw, fh):
    mat = c.mat
    a = np.full((fh, fw), 255.0)
    up, down = n[1] > 0.6, n[1] < -0.6
    north = n[2] < -0.6
    seed = _seed(c)
    jj, ii = np.mgrid[0:fh, 0:fw]

    if mat in ('hide', 'skull', 'snout', 'jaw'):
        base = 4 if not up else 3
        idx = shingles(fw, fh, seed, PAL['hide'], base=base)
        # lighter toward the underside, darkest along the spine
        if not (up or down):
            yy = P[..., 1]
            idx += np.clip((48 - yy) / 10, 0, 1.2)
        rgb = shade(PAL['hide'], idx)
        if down or (mat == 'jaw' and not up):
            rgb = shade(PAL['pale'], bands(fw, fh, fw > fh, seed=seed, base=3))
        if mat == 'skull' and north:
            rgb = shade(PAL['hide'], idx - 1)
        if mat == 'jaw' and up:
            rgb = shade(PAL['mouth'], 2 + (ii % 3 == 0))
        return apply_bio(rgb, a, P, phase)

    if mat in ('belly', 'scute', 'pad'):
        along = fw > fh
        idx = bands(fw, fh, along, period=3 if mat != 'pad' else 2, seed=seed, base=3 if mat != 'pad' else 2)
        return shade(PAL['pale'], idx), a

    if mat == 'plate':
        idx = plates_idx(fw, fh, seed)
        rgb = shade(PAL['plate'], idx)
        if phase == 3:
            rim = (jj % 4 == 0) & (fbm(P, 0.12, 2, 23) > 0.6)
            rgb[rim] = shade(PAL['glow'], np.full(rim.shape, 4.0))[rim]
            a[rim] = 120
        return rgb, a

    if mat in ('stack', 'stack_rim'):
        # layered limestone: rings every few texels, barnacle specks, moss creeping up from the base
        gi = grad_index(c, P, 8) if c.grad else np.full(P.shape[:2], 5.0)
        y = P[..., 1]
        ring = (np.floor(y) % 4 == 0)
        idx = 3 + gi * 0.45 + np.round(rnd2(ii // 2 + seed, jj // 2, seed + 3) - 0.5) - ring * 1.2
        if mat == 'stack_rim':
            idx = idx + 1.2 - (jj == fh - 1) * 2
        rgb = shade(PAL['stone'], idx)
        barn = rnd2(ii + seed, jj * 3, seed + 8) > 0.93
        rgb[barn] = shade(PAL['stone'], np.full(barn.shape, 1.0))[barn]
        if c.grad:
            moss = (gi < 2.2) & (fbm(P, 0.25, 2, 41) > 0.45)
            rgb[moss] = shade(PAL['moss'], 2 + np.round(rnd2(ii, jj, seed) * 2))[moss]
        if phase >= 2 and c.grad:
            vein = (np.abs(fbm(P, 0.18, 2, 9) - 0.5) < (0.02 if phase == 2 else 0.035)) & (gi > 3)
            rgb[vein] = shade(PAL['glow'], np.full(vein.shape, 6.0))[vein]
            a[vein] = 60 if phase == 2 else 0
        return rgb, a

    if mat == 'vent':
        rr = np.maximum(np.abs(ii - (fw - 1) / 2) / max(fw / 2, 1), np.abs(jj - (fh - 1) / 2) / max(fh / 2, 1))
        idx = (1 - rr) * 6 + 1 + phase * 0.5
        rgb = shade(PAL['glow'], idx)
        a[:] = {1: 140, 2: 70, 3: 10}[phase]
        if up:
            return rgb, a
        return shade(PAL['stone'], np.full((fh, fw), 1.0)), np.full((fh, fw), 255.0)

    if mat == 'coral':
        idx = 2 + np.round(rnd2(ii, jj, seed) * 3) + (jj == 0)
        return shade(PAL['coral'], idx), a
    if mat == 'moss':
        idx = 2 + np.round(rnd2(ii, jj, seed + 1) * 2.4) + (jj == 0)
        return shade(PAL['moss'], idx), a

    if mat == 'frill':
        # fin membrane with darker ribs fanning along its length
        along_w = fw >= fh
        k = (ii if along_w else jj)
        rib = (k % 4 == 0)
        idx = 4 + np.round(rnd2(ii // 2, jj // 2, seed) - 0.5) - rib * 2
        edge = (jj == 0) if not (up or down) else np.zeros_like(rib)
        idx = np.where(edge, idx + 2, idx)
        rgb = shade(PAL['fin'], idx)
        if phase >= 2:
            tipg = edge & (rnd2(ii, jj, seed + 2) > 0.4)
            rgb[tipg] = shade(PAL['glow'], np.full(tipg.shape, 6.0))[tipg]
            a[tipg] = 60
        return rgb, a

    if mat == 'gill':
        rgb = shade(PAL['glow'], 3 + (ii % 2) + phase * 0.6)
        rgb[(jj == 0)] = shade(PAL['hide'], np.full((fh, fw), 1.0))[(jj == 0)]
        a[:] = {1: 170, 2: 110, 3: 40}[phase]
        a[jj == 0] = 255
        return rgb, a

    if mat == 'sac':
        # stretched throat skin: pale with glowing veins
        idx = bands(fw, fh, fw > fh, period=4, seed=seed, base=4)
        rgb = shade(PAL['pale'], idx)
        vein = np.abs(fbm(P, 0.3, 2, 13) - 0.5) < 0.05
        rgb[vein] = shade(PAL['glow'], np.full(vein.shape, 5.0))[vein]
        a[vein] = {1: 160, 2: 90, 3: 20}[phase]
        return rgb, a

    if mat == 'mouth':
        # ridged dark palate / tongue bed with cyan light welling up from the throat
        ridge = (ii % 3 == 1) if fh > fw else (jj % 3 == 1)
        rgb = shade(PAL['mouth'], np.where(ridge, 3.0, 1.0))
        z = P[..., 2]
        deep = z > -132
        rgb[deep & ridge] = shade(PAL['glow'], np.full(deep.shape, 4.0))[deep & ridge]
        a[deep & ridge] = {1: 150, 2: 90, 3: 30}[phase]
        return rgb, a

    if mat == 'eye':
        rgb = np.broadcast_to(shade(PAL['glow'], np.full((1, 1), 7.0))[0, 0], (fh, fw, 3)).copy()
        slit = (ii == fw // 2) if fw > 1 else (jj == fh // 2)
        rgb[slit] = C(10, 20, 40)
        rgb[jj == 0] = shade(PAL['glow'], np.full((1, 1), 4.0))[0, 0]
        a[:] = 0
        a[slit] = 255
        return rgb, a

    if mat == 'nostril':
        return np.broadcast_to(C(6, 10, 22), (fh, fw, 3)).copy(), a

    if mat == 'teeth':
        rgb = shade(PAL['teeth'], 4 - jj * 1.5 / max(fh - 1, 1) - (ii == 0))
        return rgb, a

    if mat in ('claw', 'barbel', 'web'):
        if mat == 'barbel':
            gi = grad_index(c, P, len(PAL['fin']))
            rgb = shade(PAL['hide'], 3 + gi * 0.6)
            tip = gi > len(PAL['fin']) - 2
            rgb[tip] = shade(PAL['glow'], np.full(tip.shape, 5.0))[tip]
            a[tip] = {1: 180, 2: 100, 3: 40}[phase]
            return rgb, a
        if mat == 'web':
            return shade(PAL['fin'], 1 + (ii % 3 == 0)), a
        gi = grad_index(c, P, len(PAL['claw']))
        rgb = shade(PAL['claw'], gi * 0.9 + np.round(rnd2(ii, jj, seed) - 0.5) * 0.6 + (ii == 0))
        return rgb, a

    raise ValueError(mat)


GLOW_MATS = {'vent', 'gill', 'sac', 'mouth', 'eye'}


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


def paint_glow(model):
    """overlay for the charge-up: opaque bright cyan where it glows, fully transparent elsewhere
    (drawn with entity_alphatest + ignore_lighting by its own render controller)"""
    W, H = model.tex_w, model.tex_h
    img = np.zeros((H, W, 4))
    done = set()
    for c in model.cubes():
        key = c.uvkey if c.uvkey is not None else id(c)
        if key in done or c.mat not in GLOW_MATS:
            continue
        done.add(key)
        for fname in FACES:
            r = face_texel_points(c, fname)
            if r is None:
                continue
            (fx, fy, fw, fh), P, n3, s, t = r
            jj, ii = np.mgrid[0:fh, 0:fw]
            if c.mat == 'vent' and n3[1] < 0.6:
                continue
            if c.mat == 'mouth':
                lit = ((ii % 3 == 1) if fh > fw else (jj % 3 == 1)) | (rnd2(ii, jj, 5) > 0.6)
            elif c.mat == 'sac':
                lit = (np.abs(fbm(P, 0.3, 2, 13) - 0.5) < 0.09) | (rnd2(ii, jj, 7) > 0.75)
            elif c.mat == 'gill':
                lit = jj > 0
            else:
                lit = np.ones((fh, fw), bool)
            col = shade(PAL['glow'], 6 + np.round(rnd2(ii, jj, 3) * 2.4))
            fx, fy = int(fx), int(fy)
            img[fy:fy + fh, fx:fx + fw, :3] = np.where(lit[..., None], col, 0)
            img[fy:fy + fh, fx:fx + fw, 3] = np.where(lit, 255, 0)
    return Image.fromarray(img.round().astype(np.uint8), 'RGBA')
