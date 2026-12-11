"""Procedural pixel-art painter. Every texel is painted from its model-space
position, so cracks / veins run continuously across neighbouring cubes."""
import math
import numpy as np
from PIL import Image
from geo import face_texel_points, FACES

# ----------------------------------------------------------------- noise
def _hash(ix, iy, iz, seed):
    h = (ix.astype(np.int64) * 73856093) ^ (iy.astype(np.int64) * 19349663) ^ \
        (iz.astype(np.int64) * 83492791) ^ (seed * 2654435761)
    h = h & 0xFFFFFFFF
    h = (h ^ (h >> 13)) * 1274126177 & 0xFFFFFFFF
    h = h ^ (h >> 16)
    return (h & 0xFFFF) / 65535.0


def vnoise(P, freq=1.0, seed=0):
    p = P * freq
    i = np.floor(p).astype(np.int64)
    f = p - i
    u = f * f * (3 - 2 * f)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (u[..., 0] if dx else 1 - u[..., 0]) * (u[..., 1] if dy else 1 - u[..., 1]) * \
                    (u[..., 2] if dz else 1 - u[..., 2])
                out = out + w * _hash(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz, seed)
    return out


def fbm(P, freq=1.0, oct=4, seed=0):
    a, s, tot = 1.0, 0.0, 0.0
    for o in range(oct):
        s = s + a * vnoise(P, freq * (2 ** o), seed + o * 17)
        tot += a
        a *= 0.5
    return s / tot


def rnd2(i, j, seed=0):
    z = np.zeros_like(i)
    return _hash(i, j, z, seed)


def C(*rgb):
    return np.array(rgb, dtype=float)


def mix(a, b, t):
    t = np.asarray(t, float)[..., None] if np.ndim(t) else t
    return a + (b - a) * t


# ----------------------------------------------------------------- palettes (vanilla-style: few, hand-picked shades)
def hexs(*hx):
    return np.array([[int(h[i:i + 2], 16) for i in (1, 3, 5)] for h in hx], float)


PAL = {
    'scale': hexs('#08070b', '#0f0d14', '#16131d', '#1e1a27', '#272233', '#322b41', '#3f3653', '#4f4468'),
    'plate': hexs('#060508', '#0c0a10', '#131018', '#1b1722', '#25202e', '#30293c', '#3e3550'),
    'belly': hexs('#3e3942', '#4f4954', '#615a66', '#746c79', '#887f8c', '#9d949f', '#b3aab3'),
    'horn': hexs('#141117', '#241f29', '#373039', '#4d4550', '#675e69', '#857b86', '#a69ca5', '#c8bfc6', '#e6dfe3'),
    'claw': hexs('#0d0b10', '#1a171e', '#2a262f', '#3e3943', '#56505b', '#726b75', '#928a93'),
    # void-black wing membranes with violet depth (the old blood-red read as a fire dragon)
    'membrane': hexs('#0d0714', '#140a1e', '#1c0e2a', '#251237', '#2f1745', '#3b1c56', '#4a2369'),
    'membrane_hot': hexs('#b23cf0', '#d86aff', '#f6b8ff'),
    'membrane_vein': hexs('#3e1a5c', '#552478', '#6c2f96'),
    'frill': hexs('#0a080d', '#130f18', '#1d1824', '#2a2233', '#3a2f47'),
    'teeth': hexs('#8f8783', '#b2aaa3', '#d1cac0', '#ebe6dc', '#faf7f0'),
    'tongue': hexs('#3b0d22', '#53132f', '#6c1a3d', '#86234c'),
    'crack2': hexs('#5b1d8a', '#7d2fb8', '#a24bdf', '#c779f5'),
    'crack3': hexs('#9a3ae0', '#bb5cf5', '#d88aff', '#f0c2ff', '#ffeaff'),
}
_VOID_MEMBRANE = PAL['membrane']        # (re-palettes such as the ember pet swap this array out)
# mouth interiors per head: (dark, mid, glow, hot)
MOUTH = {
    'l': hexs('#1c0626', '#3b0c52', '#7d22b8', '#c068ff', '#f2c8ff'),     # void head - violet
    'c': hexs('#240617', '#4a0c36', '#9c2c86', '#f07ad8', '#ffe0fa'),     # alpha head - magenta-white
    'r': hexs('#0a0626', '#1a0c4e', '#3a24a8', '#8c7cff', '#e2dcff'),     # rift head - indigo
}


# Pyrathrax, the Cinder Hydra: same skeleton, basalt-and-magma hide
EMBER_PAL = {
    'scale': hexs('#0b0605', '#140a08', '#1e0f0b', '#2a140e', '#381a12', '#482117', '#5c2a1c', '#743622'),
    'plate': hexs('#070403', '#0f0806', '#180c09', '#22110c', '#2d1710', '#3a1e15', '#4b271b'),
    'belly': hexs('#3a2e2a', '#4b3c36', '#5e4b43', '#715a50', '#866a5d', '#9b7b6b', '#b18e7b'),
    'horn': hexs('#110b0a', '#1f1410', '#302016', '#442d1c', '#5c3d24', '#784f2e', '#97663b', '#ba834c', '#dda463'),
    'claw': hexs('#0c0807', '#18100d', '#271a15', '#3a2820', '#51392d', '#6c4c3c', '#8b624d'),
    'membrane': hexs('#4a0e02', '#661704', '#842206', '#a32f09', '#c2410d', '#df5712', '#f5731b'),
    'membrane_hot': hexs('#ff5a2a', '#ff8a3c', '#ffc070'),
    'frill': hexs('#0c0706', '#150c09', '#21130d', '#2e1b12', '#3f2518'),
    'teeth': hexs('#8c8076', '#b0a294', '#cfc1b0', '#e9dccb', '#f9f0e3'),
    'tongue': hexs('#3b0d08', '#55140b', '#6f1c0f', '#8a2614'),
    'crack2': hexs('#8a2a06', '#c2410c', '#ea6a16', '#ff9a2e'),
    'crack3': hexs('#ff6a10', '#ff9a2e', '#ffc24a', '#ffe58a', '#fff6d0'),
}
EMBER_MOUTH = {
    'l': hexs('#2a0a02', '#5a1806', '#b0360c', '#ff7a1e', '#ffe2a0'),
    'c': hexs('#2a0602', '#601006', '#c8300a', '#ff5a10', '#ffd080'),
    'r': hexs('#2a0703', '#561208', '#a8300c', '#ff9a2e', '#fff0b0'),
}
EYES = {'void': ((204, 102, 255), (244, 196, 255), (255, 230, 255)),
        'ember': ((255, 160, 30), (255, 226, 130), (255, 250, 215))}
_EYE = EYES['void']


def snap(rgb, pal):
    """quantise every texel to the nearest palette colour (crisp pixel-art look)"""
    flat = rgb.reshape(-1, 3)
    d = ((flat[:, None, :] - pal[None, :, :]) ** 2).sum(-1)
    return pal[d.argmin(1)].reshape(rgb.shape)


def shade(pal, idx):
    idx = np.clip(np.round(idx).astype(int), 0, len(pal) - 1)
    return pal[idx]


# ----------------------------------------------------------------- patterns
def shingles(fw, fh, seed, pal, base=3, cw=4, ch=3, jitter=1):
    """Overlapping shingle scales built from palette indices: lit crown, mid body,
    dark lower edge - the classic hand-pixelled dragon scale."""
    jj, ii = np.mgrid[0:fh, 0:fw]
    row = jj // ch
    off = (row % 2) * (cw // 2)
    cell = (ii + off) // cw
    lx = (ii + off) % cw
    ly = jj % ch
    r = rnd2(cell + 31 * seed, row + 7 * seed, seed)
    var = np.round((r - 0.5) * 2 * jitter)
    idx = np.full((fh, fw), float(base))
    mid = (lx > 0) & (lx < cw - 1)
    idx[(ly == 0) & mid] += 2
    idx[(ly == 0) & ~mid] += 1
    idx[(ly == ch - 1)] -= 2
    idx[(ly == ch - 1) & mid] -= 0
    idx[(lx == 0) & (ly > 0)] -= 1
    idx += var
    rare = rnd2(ii + 3 * seed, jj + 11, seed + 5) > 0.985
    idx[rare] += 2
    return shade(pal, idx)


def plates(fw, fh, seed, pal, pw=6, ph=4, base=2):
    jj, ii = np.mgrid[0:fh, 0:fw]
    row = jj // ph
    off = (row % 2) * (pw // 2)
    cell = (ii + off) // pw
    lx = (ii + off) % pw
    ly = jj % ph
    r = rnd2(cell + 5 * seed, row, seed + 1)
    idx = np.full((fh, fw), float(base)) + np.round(r - 0.4)
    idx[ly == 0] += 3
    idx[(lx == 0) & (ly > 0)] += 1
    idx[ly == ph - 1] -= 2
    return shade(pal, idx)


def bands(fw, fh, pal, along_w=True, period=3, seed=0):
    jj, ii = np.mgrid[0:fh, 0:fw]
    k = (ii if along_w else jj) % period
    r = rnd2(ii // 2 + seed, jj // 2, seed + 9)
    idx = 4 + np.round(r - 0.5)
    idx = np.where(k == 0, idx + 1, idx)
    idx = np.where(k == period - 1, idx - 2, idx)
    return shade(pal, idx)


def grad_index(cube, P, n_steps):
    g = 0.5 * np.ones(P.shape[:2])
    if cube.grad:
        ax, g0, g1 = cube.grad
        k = {'x': 0, 'y': 1, 'z': 2}[ax]
        g = np.clip((P[..., k] - g0) / (g1 - g0 + 1e-6), 0, 1)
    return g * (n_steps - 1)


def cracks_mask(P, width, scale=0.09, sd=3):
    f = fbm(P, scale, 3, sd)
    return np.abs(f - 0.5) < width


def apply_cracks(rgb, a, P, phase, region=None, w2=0.024, w3=0.022):
    """stage glow: purple fissures (stage 2 = chest/spine only, stage 3 = everywhere, emissive)"""
    if phase < 2:
        return rgb, a
    cr = cracks_mask(P, w2 if phase == 2 else w3)
    if region is not None:
        cr &= region
    f2 = fbm(P, 0.3, 2, 9)
    if phase == 2:
        col = shade(PAL['crack2'], 1 + f2 * 2.5)
        rgb[cr] = col[cr]
        a[cr] = 110
    else:
        col = shade(PAL['crack3'], 1 + f2 * 3.5)
        rgb[cr] = col[cr]
        a[cr] = 0
        halo = cracks_mask(P, 0.04) & ~cr
        rgb[halo] = shade(PAL['crack2'], np.zeros(halo.shape))[halo]
    return rgb, a


def stage2_region(P):
    d = np.sqrt(P[..., 0] ** 2 + ((P[..., 1] - 45) * 1.2) ** 2 + ((P[..., 2] + 20) * 0.8) ** 2)
    return d < 34


def mouth_interior(P, n, fw, fh, side, phase, a):
    pal = MOUTH.get(side, MOUTH['c'])
    jj, ii = np.mgrid[0:fh, 0:fw]
    ridge = (ii % 3 == 1) if fw > fh else (jj % 3 == 1)
    idx = np.where(ridge, 2.0, 1.0)
    edge = (ii == 0) | (ii == fw - 1)
    idx = np.where(edge, 0.0, idx)
    rgb = shade(pal, idx)
    glow = {1: 200, 2: 120, 3: 40}[phase]
    a[ridge & ~edge] = glow
    if phase == 3:
        rgb[ridge & ~edge] = pal[3]
    return rgb, a


def paint_face(mat, phase, P, n, s, t, fw, fh, cube, info):
    """returns rgb (fh,fw,3) float 0..255 and alpha (fh,fw) 0..255 (alpha < 255 = emissive glow)"""
    a = np.full((fh, fw), 255.0)
    up = n[1] > 0.6
    down = n[1] < -0.6
    north = n[2] < -0.6
    seed = (hash((round(cube.origin[0], 1), round(cube.origin[1], 1), round(cube.origin[2], 1))) & 0xFFFF)
    side = cube.tag if cube.tag else 'c'

    if mat in ('scale', 'wingbone', 'skull', 'snout', 'jaw'):
        pal = PAL['scale']
        small = mat in ('skull', 'snout', 'jaw')
        base = 3 if mat != 'wingbone' else 4
        if up:
            base -= 1
        rgb = shingles(fw, fh, seed, pal, base=base, cw=3 if small else 4, ch=2 if small else 3)
        if mat == 'snout' and down:
            return mouth_interior(P, n, fw, fh, side, phase, a)
        if mat == 'jaw' and up:
            return mouth_interior(P, n, fw, fh, side, phase, a)
        if mat == 'jaw' and down:
            rgb = bands(fw, fh, PAL['belly'], along_w=False, seed=seed)
        if mat == 'skull' and north:
            # the throat glows only inside the mouth (between the jaws): a glowing patch on the
            # skull's front corners beside the snout read as a second pair of eyes
            py, px = cube.bone.pivot[1], cube.bone.pivot[0]
            throat = (P[..., 1] < py - 3) & (np.abs(P[..., 0] - px) < 4.5)
            pal_m = MOUTH.get(side, MOUTH['c'])
            jj, ii = np.mgrid[0:fh, 0:fw]
            tr = shade(pal_m, np.where((jj + ii) % 4 == 0, 3, 2))
            rgb[throat] = tr[throat]
            a[throat] = {1: 150, 2: 90, 3: 10}[phase]
        if down and mat == 'scale':
            rgb = bands(fw, fh, PAL['belly'], along_w=fw > fh, seed=seed) * 0.8
        region = None if phase == 3 else stage2_region(P)
        return apply_cracks(rgb, a, P, phase, region)

    if mat == 'scale_back':
        rgb = plates(fw, fh, seed, PAL['plate'], base=2)
        region = None if phase == 3 else stage2_region(P)
        return apply_cracks(rgb, a, P, phase, region, w2=0.02, w3=0.02)

    if mat == 'belly':
        rgb = bands(fw, fh, PAL['belly'], along_w=fw > fh, seed=seed)
        if phase == 3:
            rgb = rgb * 0.85
        return rgb, a

    if mat in ('bone', 'horn', 'claw', 'frill'):
        pal = {'bone': PAL['horn'], 'horn': PAL['horn'], 'claw': PAL['claw'], 'frill': PAL['frill']}[mat]
        gi = grad_index(cube, P, len(pal))
        if mat == 'bone':
            gi = gi * 0.75 + len(pal) * 0.2
        jj, ii = np.mgrid[0:fh, 0:fw]
        # ring bands along horns (every 3 texels of the gradient axis) + a dark seam row
        r = rnd2(ii, jj, seed + 2)
        gi = gi + np.round(r - 0.5) * 0.6
        if mat == 'frill':
            spines = (ii % 3 == 0)
            gi = np.where(spines, gi + 1.5, gi)
        rgb = shade(pal, gi)
        if phase == 3 and mat in ('bone', 'horn'):
            tip = gi > len(pal) - 2.2
            rgb[tip] = shade(PAL['crack3'], np.full(tip.shape, 3.0))[tip]
            a[tip] = 60
        return rgb, a

    if mat == 'membrane':
        bn = cube.bone.name
        x0 = 63 if bn.endswith('_tip') else 16
        dx = np.abs(P[..., 0]) - x0
        dz = P[..., 2] + 18
        ang = np.arctan2(dz, dx + 1e-6)
        dist = np.sqrt(dx ** 2 + dz ** 2)
        nv = 6 if x0 == 16 else 8
        vein = (np.abs(((ang / (math.pi / 2)) * nv + 0.12 * fbm(P, 0.15, 2, 3) * nv) % 1.0 - 0.5) > 0.43) & (dist > 4)
        arcs = (np.abs((dist / 10.0 + 0.25 * fbm(P, 0.2, 2, 8)) % 1.0 - 0.5) > 0.465) & (dist > 6)
        depth = np.clip(dist / 46.0, 0, 1)
        pal = PAL['membrane']
        jj, ii = np.mgrid[0:fh, 0:fw]
        r = rnd2(ii, jj, seed + 4)
        idx = 2 + depth * 3 + np.round(r - 0.5) * 0.8
        if down:
            idx = idx - 1
        rgb = shade(pal, idx)
        rgb[arcs] = shade(pal, idx - 1)[arcs]
        if 'membrane_vein' in PAL and PAL['membrane'] is _VOID_MEMBRANE:   # Vorthanax: violet veins on black
            rgb[vein] = shade(PAL['membrane_vein'], 1 + fbm(P, 0.3, 2, 21) * 1.2)[vein]
        else:
            rgb[vein] = shade(pal, np.zeros(vein.shape))[vein]
        if phase >= 2:
            hot = PAL.get('membrane_hot', hexs('#ff5a2a', '#ff8a3c', '#ffc070'))
            v2 = vein & (fbm(P, 0.25, 2, 13) > (0.55 if phase == 2 else 0.35))
            rgb[v2] = shade(hot, np.full(v2.shape, 1 if phase == 2 else 2))[v2]
            a[v2] = 150 if phase == 2 else 20
        return rgb, a

    if mat == 'eye':
        jj, ii = np.mgrid[0:fh, 0:fw]
        if phase == 3:
            rgb = np.broadcast_to(C(*_EYE[2]), (fh, fw, 3)).copy()
        else:
            rgb = np.broadcast_to(C(*_EYE[0]), (fh, fw, 3)).copy()
            rgb[(jj == 0)] = C(*_EYE[1])
            rgb[(ii == fw // 2) & (fw > 2)] = C(255, 255, 255)
        a[:] = 0
        return rgb, a

    if mat == 'tongue':
        jj, ii = np.mgrid[0:fh, 0:fw]
        rgb = shade(PAL['tongue'], 2 + ((ii + jj) % 3 == 0) - (ii == 0))
        return rgb, a

    if mat == 'teeth':
        jj, ii = np.mgrid[0:fh, 0:fw]
        rgb = shade(PAL['teeth'], 4 - jj * 1.2 / max(fh - 1, 1) - (ii == 0))
        return rgb, a

    if mat == 'nostril':
        return np.broadcast_to(C(6, 4, 8), (fh, fw, 3)).copy(), a

    if mat == 'core':
        jj, ii = np.mgrid[0:fh, 0:fw]
        cx, cy = (fw - 1) / 2, (fh - 1) / 2
        r = np.sqrt((ii - cx) ** 2 + (jj - cy) ** 2) / max(cx, 1)
        pal = PAL['crack3'] if phase == 3 else PAL['crack2']
        rgb = shade(pal, (1 - np.clip(r, 0, 1)) * (len(pal) - 1))
        a[:] = {1: 210, 2: 80, 3: 0}[phase]
        ring = r > 0.85
        rgb[ring] = PAL['plate'][1]
        a[ring] = 255
        return rgb, a

    if mat == 'crystal':
        f = fbm(P, 0.4, 3, 91)
        rgb = shade(PAL['crack3'], f * 4)
        a[:] = 30
        return rgb, a
    if mat == 'obsidian':
        rgb = plates(fw, fh, seed, hexs('#0c0814', '#140d20', '#1c132c', '#261a3a', '#33234c', '#46305f'), 4, 3, base=2)
        return rgb, a
    if mat == 'gold':
        rgb = shade(hexs('#6b4a0e', '#97701a', '#c99a2c', '#efc94a', '#fff08a'), fbm(P, 0.7, 2, 3) * 4)
        return rgb, a
    if mat == 'gem':
        jj, ii = np.mgrid[0:fh, 0:fw]
        rgb = np.broadcast_to(C(200, 110, 255), (fh, fw, 3)).copy()
        rgb[(jj == 0) | (ii == 0)] = C(250, 210, 255)
        return rgb, a
    if mat == 'red':
        rgb = shingles(fw, fh, seed, PAL['membrane'], base=3)
        return rgb, a

    raise ValueError(mat)


def paint_model(model, phases=(1, 2, 3), palette='void'):
    """palette: 'void' (Vorthanax) or 'ember' (Pyrathrax)"""
    global PAL, MOUTH, _EYE
    saved = (PAL, MOUTH, _EYE)
    if palette == 'ember':
        PAL, MOUTH, _EYE = EMBER_PAL, EMBER_MOUTH, EYES['ember']
    try:
        return _paint_model(model, phases)
    finally:
        PAL, MOUTH, _EYE = saved


def _paint_model(model, phases):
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
                rgb, a = paint_face(c.mat, ph, P, n3, s, t, fw, fh, c, None)
                fx, fy = int(fx), int(fy)
                img[fy:fy + fh, fx:fx + fw, :3] = np.clip(rgb, 0, 255)
                img[fy:fy + fh, fx:fx + fw, 3] = np.clip(a, 0, 255)
        out[ph] = Image.fromarray(img.round().astype(np.uint8), 'RGBA')
    return out
