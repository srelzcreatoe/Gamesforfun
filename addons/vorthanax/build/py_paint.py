"""Procedural pixel-art textures for PYRATHRAX (stage 1/2/3 + the dead corpse) and its charge-glow paint.
Vanilla-style: every texel snapped to small hand-picked palettes - blackstone plates with a warm brown
undertone, a gilded rim (gold flecks like gilded blackstone), cool grey basalt columns, dark leathery
red-brown hide on the necks and legs, an ashen banded plastron, obsidian-black horns and claws - and the
magma light (cracks, veins, the crater, the throats, eyes and mouths) painted with alpha < 255 so
entity_emissive_alpha lights it in the dark. Stage 2 opens more cracks across the shell and the hide and
the magma burns brighter; stage 3 splits the plates along their seams and the cracks run white-hot.

paint_model(M) -> {1: img, 2: img, 3: img};  dead_texture(img) for the cooled corpse;
glow_paint(cube, face, P, n, w, h) -> rgba for gen_kaiju's overlay (the charge glow and the breath beam)."""
import numpy as np
from PIL import Image
from geo import face_texel_points, FACES
from paint import fbm, shade, hexs, C, grad_index
from sk_paint import rnd2, shingles, bands, plates_idx

PAL = {
    'shell': hexs('#0f0b0c', '#161011', '#1d1516', '#251b1b', '#2e2221', '#382a27', '#43322e', '#503c36', '#5e463e'),
    'basalt': hexs('#151519', '#1c1c21', '#24242a', '#2d2d34', '#37373f', '#42424a', '#4e4e57', '#5c5c66', '#6c6c76'),
    'hide': hexs('#140b0a', '#1c100e', '#251512', '#2f1b16', '#3a221a', '#46291f', '#523125', '#5f3a2b', '#6d4433'),
    'belly': hexs('#211b19', '#2a2320', '#342b27', '#3f342f', '#4a3e37', '#564840', '#63534a', '#715f55'),
    'gild': hexs('#4a3008', '#6b460c', '#8c6012', '#b0801c', '#d4a42a', '#ecc444', '#fbe27a', '#fff6c0'),
    'horn': hexs('#09080b', '#100e13', '#17141b', '#201c25', '#2a2530', '#352f3c', '#423a4a', '#51475a'),
    'magma': hexs('#2a0602', '#4c0e03', '#741a05', '#a02a06', '#cc420a', '#ec6612', '#ff9426', '#ffc252', '#ffe89a',
                  '#fffbe6'),
    'teeth': hexs('#5a4e3e', '#75684f', '#918262', '#ab9b77', '#c4b48e', '#dacca8', '#ebe0c4'),
    'mouth': hexs('#120607', '#1d0a0a', '#2a0f0d', '#381511', '#471b14'),
    'claw': hexs('#0b0a0c', '#141215', '#1e1b20', '#29252c', '#36313a', '#454049', '#57515c'),
}
GLOW_A = {1: 150.0, 2: 80.0, 3: 0.0}        # alpha of the magma (lower = brighter) per stage


def _seed(c):
    return int(abs(round(c.origin[0] * 7.0)) * 131 + abs(round(c.origin[1] * 3.0)) * 17 + abs(round(c.origin[2] * 5.0))) & 0xFFFF


def magma(n, idx):
    return shade(PAL['magma'], np.full(n, float(idx)) if np.isscalar(idx) else idx)


def cracks(P, phase, scale=0.07, seed=29):
    """(crack, halo) masks: a few hairline cracks in stage 1, a web of them in stage 2, wide molten ones in 3"""
    f = fbm(P, scale, 3, seed)
    w = {1: 0.007, 2: 0.013, 3: 0.02}[phase]
    cr = np.abs(f - 0.5) < w
    halo = (np.abs(f - 0.5) < w * 2.4) & ~cr
    region = fbm(P, 0.03, 2, seed + 48) > {1: 0.62, 2: 0.45, 3: 0.3}[phase]
    return cr & region, halo & region


def apply_cracks(rgb, a, P, phase, scale=0.07):
    cr, halo = cracks(P, phase, scale)
    sh = rgb.shape[:2]
    rgb[halo] = magma(sh, 2.0 + phase * 0.5)[halo]
    a[halo] = np.minimum(a[halo], {1: 230, 2: 190, 3: 140}[phase])
    rgb[cr] = magma(sh, 5.0 + phase)[cr]
    a[cr] = GLOW_A[phase]
    return rgb, a


def plate_seams(fw, fh, seed, pw=7, ph=5):
    """seam mask of a staggered plate lattice (stage 3: they glow)"""
    jj, ii = np.mgrid[0:fh, 0:fw]
    row = jj // ph
    off = (row % 2) * (pw // 2)
    return ((jj % ph) == ph - 1) | (((ii + off) % pw) == pw - 1)


def paint_face(c, fname, phase, P, n, fw, fh):
    mat = c.mat
    a = np.full((fh, fw), 255.0)
    up, down = n[1] > 0.6, n[1] < -0.6
    side = not (up or down)
    seed = _seed(c)
    jj, ii = np.mgrid[0:fh, 0:fw]
    sh = (fh, fw)

    if mat == 'shell':
        # stepped blackstone plates: lit upper rows, dark seams, gold flecks; stage 3 seams glow
        idx = plates_idx(fw, fh, seed, pw=7, ph=5, base=4 if up else 3)
        idx = idx + np.round((rnd2(ii, jj, seed + 3) - 0.5) * 1.2)
        rgb = shade(PAL['shell'], idx)
        fleck = rnd2(ii * 3 + 1, jj * 5, seed + 7) > 0.965
        rgb[fleck] = shade(PAL['gild'], np.full(sh, 4.0) + (rnd2(ii, jj, seed) > 0.5))[fleck]
        if side:
            rgb[jj == 0] = shade(PAL['shell'], np.full(sh, 6.0))[jj == 0]
        if phase == 3:
            seam = plate_seams(fw, fh, seed) & (fbm(P, 0.05, 2, 61) > 0.42)
            rgb[seam] = magma(sh, 6.0)[seam]
            a[seam] = 40
        return apply_cracks(rgb, a, P, phase)

    if mat == 'rim':
        # the gilded rim band: blackstone with a band of gold along the edge, gold veins dripping down
        idx = plates_idx(fw, fh, seed, pw=6, ph=4, base=3)
        rgb = shade(PAL['shell'], idx)
        if side:
            band = (jj <= 1) | ((jj == 2) & (rnd2(ii, jj, seed) > 0.4))
            rgb[band] = shade(PAL['gild'], np.where(jj == 0, 5.0, 3.0) + np.round(rnd2(ii, jj, seed + 1) - 0.5))[band]
            drip = (rnd2(ii, np.zeros_like(jj), seed + 2) > 0.8) & (jj < 2 + (rnd2(ii, jj // 3, seed + 4) * 5).astype(int))
            rgb[drip] = shade(PAL['gild'], np.full(sh, 3.0))[drip]
            rgb[jj == fh - 1] = shade(PAL['shell'], np.full(sh, 1.0))[jj == fh - 1]
        elif up:
            edge = (ii == 0) | (ii == fw - 1) | (jj == 0) | (jj == fh - 1)
            rgb[edge] = shade(PAL['gild'], np.full(sh, 4.0))[edge]
        return apply_cracks(rgb, a, P, phase)

    if mat == 'plate':
        idx = plates_idx(fw, fh, seed, pw=4, ph=3, base=4)
        rgb = shade(PAL['shell'], idx + 1)
        edge = (ii == 0) | (jj == 0)
        rgb[edge & (rnd2(ii, jj, seed + 5) > 0.45)] = shade(PAL['gild'], np.full(sh, 3.0))[edge & (rnd2(ii, jj, seed + 5) > 0.45)]
        if phase == 3:
            rim = (jj == fh - 1) | (ii == fw - 1)
            rgb[rim] = magma(sh, 5.0)[rim]
            a[rim] = 90
        return rgb, a

    if mat == 'basalt':
        # vertical basalt columns: streaky, cool grey, a darker bottom, a pale cap
        if side:
            stripe = (ii % 3 == 0)
            idx = 3 + np.round((rnd2(ii, jj // 2, seed) - 0.5) * 2) + stripe * 1.0 - (jj > fh * 0.75)
        else:
            idx = 5 + np.round((rnd2(ii, jj, seed) - 0.5) * 2) - ((ii % 2) ^ (jj % 2)) * 0.6
        rgb = shade(PAL['basalt'], idx)
        if phase >= 2 and side:
            vein = (np.abs(fbm(P, 0.3, 2, 17) - 0.5) < 0.02 * phase)
            rgb[vein] = magma(sh, 4.0 + phase)[vein]
            a[vein] = GLOW_A[phase]
        return rgb, a

    if mat == 'gild':
        idx = 4 + np.round((rnd2(ii, jj, seed) - 0.5) * 2.5) + (jj == 0)
        return shade(PAL['gild'], idx), a

    if mat in ('vent', 'crack', 'vein', 'throat'):
        # magma: boiling bright core, dark crust flecks
        r = rnd2(ii, jj, seed + 11)
        if mat == 'vent':
            cx, cy = (fw - 1) / 2, (fh - 1) / 2
            rr = np.maximum(np.abs(ii - cx) / max(fw / 2, 1), np.abs(jj - cy) / max(fh / 2, 1))
            idx = 7.5 - rr * 3 + np.round(r - 0.5) + phase * 0.5
            crust = (rnd2(ii // 2, jj // 2, seed) > 0.78) & (rr > 0.3)
        elif mat == 'throat':
            idx = 5.5 + np.round(r * 1.6) - (jj % 3 == 0) + phase * 0.4
            crust = (jj % 3 == 0) & (r > 0.5)
        else:
            across = ii if fw <= fh else jj
            wdt = fw if fw <= fh else fh
            mid = np.abs(across - (wdt - 1) / 2) < max(0.6, wdt * 0.3)
            idx = np.where(mid, 5.6, 4.0) + np.round(r - 0.5) + (phase - 1) * 0.9
            if mat == 'vein':      # stage I: crusted over, a broken thread of light; it opens up as it is hurt
                crust = (~mid & (r > (0.35, 0.7, 0.9)[phase - 1])) | (mid & (r > (0.55, 0.85, 1.0)[phase - 1]))
            else:
                crust = (r > 0.85) & ~mid
        rgb = magma(sh, idx)
        rgb[crust] = shade(PAL['shell'], np.full(sh, 1.0))[crust]
        a[:] = GLOW_A[phase]
        a[crust] = 255
        return rgb, a

    if mat in ('hide', 'skull', 'snout', 'jaw'):
        idx = shingles(fw, fh, seed, base=5 if up else 4)
        if down:
            idx = bands(fw, fh, fw > fh, seed=seed, base=3)
            rgb = shade(PAL['belly'], idx)
        else:
            rgb = shade(PAL['hide'], idx)
            dark = fbm(P, 0.06, 2, 91) > 0.6                  # sooty patches
            rgb[dark] = shade(PAL['hide'], idx - 2)[dark]
        if mat == 'jaw' and up:
            rgb = shade(PAL['mouth'], 1 + (ii % 3 == 0))
        if mat in ('skull', 'snout') and up:
            rgb = shade(PAL['shell'], plates_idx(fw, fh, seed, pw=5, ph=3, base=4))
        return apply_cracks(rgb, a, P, phase, scale=0.11)

    if mat == 'belly':
        idx = bands(fw, fh, fw > fh, period=4, seed=seed, base=4)
        rgb = shade(PAL['belly'], idx)
        return apply_cracks(rgb, a, P, phase)

    if mat == 'pad':
        return shade(PAL['belly'], bands(fw, fh, True, period=2, seed=seed, base=2)), a

    if mat == 'horn':
        gi = 5 - jj * 2.0 / max(fh - 1, 1) if side else np.full(sh, 5.0)
        idx = gi + (ii == 0) - (ii == fw - 1) + np.round((rnd2(ii, jj, seed) - 0.5) * 1.2)
        rgb = shade(PAL['horn'], idx)
        if phase == 3:
            tip = rnd2(ii, jj, seed + 1) > 0.9
            rgb[tip] = magma(sh, 5.0)[tip]
            a[tip] = 100
        return rgb, a

    if mat == 'mouth':
        ridge = (ii % 3 == 1) if fh > fw else (jj % 3 == 1)
        rgb = shade(PAL['mouth'], np.where(ridge, 3.0, 1.0))
        lit = ridge | (rnd2(ii, jj, seed) > 0.7)
        rgb[lit] = magma(sh, 4.0 + phase * 0.6)[lit]
        a[lit] = {1: 140, 2: 80, 3: 20}[phase]
        return rgb, a

    if mat == 'eye':
        rgb = np.broadcast_to(magma((1, 1), 8.0)[0, 0], (fh, fw, 3)).copy()
        slit = (ii == fw // 2) if fw > 1 else (jj == fh // 2)
        rgb[slit] = C(40, 6, 2)
        a[:] = 0
        a[slit] = 255
        return rgb, a

    if mat == 'nostril':
        rgb = np.broadcast_to(C(10, 4, 3), (fh, fw, 3)).copy()
        return rgb, a

    if mat == 'teeth':
        idx = 5 - jj * 1.5 / max(fh - 1, 1) - (ii == 0)
        return shade(PAL['teeth'], idx), a

    if mat == 'claw':
        gi = grad_index(c, P, len(PAL['claw'])) if c.grad else np.full(sh, 3.0)
        return shade(PAL['claw'], gi * 0.9 + np.round(rnd2(ii, jj, seed) - 0.5) * 0.6 + (ii == 0)), a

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
    """the corpse once the magma has cooled: every emissive texel turns to dull, opaque cooled slag"""
    a = np.asarray(img, dtype=float).copy()
    lit = a[..., 3] < 255
    rgb = a[..., :3]
    grey = rgb.mean(axis=-1, keepdims=True)
    slag = (grey * 0.6 + rgb * 0.4) * 0.32 + np.array([14.0, 8.0, 7.0])
    a[..., :3] = np.where(lit[..., None], slag, rgb)
    a[..., 3] = np.where(lit, 255, a[..., 3])
    return Image.fromarray(np.clip(a, 0, 255).round().astype(np.uint8), 'RGBA')


def glow_paint(c, fname, P, n3, fw, fh):
    """the charge overlay: white-hot magma, fully emissive; the breath beam pieces (beam_*) are painted as
    layered fire: a white core line, yellow, orange and red bands toward the edges, flickering flecks"""
    jj, ii = np.mgrid[0:fh, 0:fw]
    out = np.zeros((fh, fw, 4))
    r = rnd2(np.asarray(ii, np.int64), np.asarray(jj, np.int64), 11)
    if c.mat.startswith('beam'):
        along_w = fw > fh
        across = jj if along_w else ii
        wdt = fh if along_w else fw
        d = np.abs(across - (wdt - 1) / 2) / max(wdt / 2, 1)            # 0 centre .. 1 edge
        if c.mat == 'beam_core':
            idx = 9.2 - d * 4.2 + np.round(r - 0.6)
        elif c.mat == 'beam_ring':
            idx = 6.6 - d * 3.0 + np.round(r * 1.4 - 0.7) - ((ii + jj) % 3 == 0)
        else:   # beam_bulb: the muzzle fireball
            d2 = np.maximum(np.abs(ii - (fw - 1) / 2) / max(fw / 2, 1), np.abs(jj - (fh - 1) / 2) / max(fh / 2, 1))
            idx = 9.0 - d2 * 3.5 + np.round(r - 0.5)
        out[..., :3] = shade(PAL['magma'], np.clip(idx, 2, 9))
    else:
        if c.mat == 'eye':
            idx = np.full((fh, fw), 9.0)
        elif c.mat in ('vent', 'throat'):
            idx = 7.5 + np.round(r * 1.5 - 0.5)
        elif c.mat == 'mouth':
            idx = 6.5 + np.round(r * 2 - 0.5)
        else:
            idx = 7 + np.round(r * 2.2 - 0.6)
        out[..., :3] = shade(PAL['magma'], idx)
    out[..., 3] = 0
    return out
