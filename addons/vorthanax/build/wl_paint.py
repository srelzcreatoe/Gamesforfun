"""Procedural vanilla-style pixel-art painter for the Soulspire Expanse's creatures, the Wither Lord and its
armour. Every texel is painted from its model-space position (noise runs on across neighbouring cubes) and snapped
to a small hand-picked palette per material:

  bone       pale ash-bone (ribs, jaws, the hounds' skulls)          blackbone  charred black bone (the Lord's frame)
  iron       blackened steel with a violet sheen (plates, helms)     gild       tarnished gold trim and crowns
  cloth      imperial violet cloth (banners, the Lord's mantle)      ash        ash-grey rags and fur
  horn       dark ram horn with growth rings                         void       the dark inside skulls and mouths
  soul       soul fire (emissive: painted with alpha < 255 so entity_emissive_alpha lights it)
  eye        white-cyan eye fire (fully emissive)                    rune       soul-lit runes cut into iron

Faces get the vanilla treatment: the top lit, the bottom in shadow, a darker rim on plates; cube.grad (axis, a, b)
ramps a material along an axis (soul fire fading up a flame, a horn darkening to its tip).

paint(model, glow=1.0) -> RGBA image;  GLOW_ALPHA: alpha of the soul fire per stage (lower = brighter)."""
import numpy as np
from PIL import Image
from geo import face_texel_points, FACES
from paint import fbm, hexs, shade, rnd2

PAL = {
    'bone': hexs('#2e2a24', '#3d3830', '#4e483e', '#605a4d', '#736c5d', '#877f6e', '#9a9280', '#ada593', '#bfb8a6'),
    'blackbone': hexs('#0b0a0c', '#121014', '#19161c', '#211d25', '#2a252f', '#342e3a', '#403846', '#4d4454', '#5c5264'),
    'iron': hexs('#0e0e14', '#15151d', '#1c1c27', '#252532', '#2f2f3e', '#3a3a4b', '#47475a', '#56566b', '#68687e'),
    'gild': hexs('#2e200a', '#463112', '#62461a', '#7f5d22', '#9c772c', '#b9923a', '#d4ae52', '#e8cb76', '#f6e6a8'),
    'cloth': hexs('#12081a', '#1a0c25', '#231131', '#2d163e', '#381c4c', '#44235b', '#512b6a', '#5f347a', '#6e3f8a'),
    'ash': hexs('#191717', '#211f1e', '#2a2726', '#34302f', '#3f3a38', '#4a4542', '#57514d', '#655e59', '#746c66'),
    'horn': hexs('#0f0c0b', '#171311', '#201a17', '#2a221e', '#352b25', '#41352d', '#4e4036', '#5c4c40'),
    'void': hexs('#040306', '#08060b', '#0c0a10', '#110e16'),
    'soul': hexs('#04262a', '#073a40', '#0b5258', '#106c70', '#178a8a', '#22aaa6', '#3cc6be', '#6ce0d6', '#a8f2ea',
                 '#e6fffb'),
}
EMISSIVE = {'soul', 'eye', 'rune', 'ember'}
GLOW_ALPHA = {1: 120.0, 2: 70.0, 3: 0.0}


def _seed(c):
    return int(abs(round(c.origin[0] * 7.0)) * 131 + abs(round(c.origin[1] * 3.0)) * 17
               + abs(round(c.origin[2] * 5.0)) + 3 * len(c.mat)) & 0xFFFF


def _gradt(c, P):
    if not c.grad:
        return None
    ax, a, b = c.grad
    k = {'x': 0, 'y': 1, 'z': 2}[ax]
    return np.clip((P[..., k] - a) / (b - a + 1e-6), 0, 1)


def face_light(n3):
    """vanilla-ish face shading: top 1.0, sides 0.8 / 0.6, bottom 0.5"""
    up = n3[1]
    side = abs(n3[0]) * 0.55 + abs(n3[2]) * 0.75
    return 0.5 + 0.5 * max(up, 0) + side * 0.35 - max(-up, 0) * 0.15


def rim(fw, fh, width=1):
    jj, ii = np.mgrid[0:fh, 0:fw]
    return (ii < width) | (jj < width) | (ii >= fw - width) | (jj >= fh - width)


def paint_face(c, fname, P, n3, fw, fh, stage=1, glow=None):
    mat = c.mat
    jj, ii = np.mgrid[0:fh, 0:fw]
    sd = _seed(c)
    r = rnd2(ii + sd, jj, sd % 97)
    f = fbm(P, 0.18, 3, 7 + len(mat))
    lit = face_light(n3)
    a = np.full((fh, fw), 255.0)
    gt = _gradt(c, P)
    small = fw <= 2 or fh <= 2
    edge = rim(fw, fh) if not small else np.zeros((fh, fw), bool)
    if mat in ('soul', 'eye', 'rune', 'ember'):
        if mat == 'eye':
            idx = np.full((fh, fw), 9.0)
        elif mat == 'rune':
            idx = 7.0 + np.round(r * 1.6 - 0.6)
        else:
            base = 7.6 - (gt * 5.0 if gt is not None else 0) + (f - 0.5) * 3.0 + np.round(r * 1.4 - 0.7)
            idx = np.where(edge & ~small, base - 1.2, base)
        rgb = shade(PAL['soul'], np.clip(idx, 0, 9)).astype(float)
        a[:] = GLOW_ALPHA[stage] if glow is None else glow
        if mat == 'eye':
            a[:] = 0.0
        return rgb, a
    pal = PAL.get(mat, PAL['iron'])
    n = len(pal)
    idx = (n - 1) * (0.25 + 0.55 * lit) + (f - 0.5) * 3.2 + np.round(r * 1.2 - 0.6)
    if gt is not None:
        idx = idx - gt * 2.5
    if mat == 'bone' or mat == 'blackbone':
        # growth lines and the odd crack
        cr = np.abs(fbm(P, 0.35, 2, 31 + sd % 5) - 0.5) < 0.025
        idx = np.where(cr, idx - 2.5, idx)
        idx = np.where(edge, idx - 1.2, idx)
    elif mat == 'iron':
        idx = np.where(edge, idx - 1.6, idx)
        # plate seams every ~4 px and rivets in the corners
        if fw >= 6 and fh >= 6:
            seam = ((jj + sd) % 5 == 0) & ~edge
            idx = np.where(seam, idx - 1.0, idx)
            corner = ((ii == 1) | (ii == fw - 2)) & ((jj == 1) | (jj == fh - 2))
            idx = np.where(corner, n - 1.5, idx)
        # a cold violet sheen on the upper faces
        idx = idx + 0.8 * max(n3[1], 0)
    elif mat == 'gild':
        idx = np.where(edge, idx - 1.5, idx + 0.6)
        idx = idx + np.where(r > 0.9, 2.0, 0.0)
    elif mat == 'cloth':
        fold = np.sin((ii + 0.5) * 1.3 + sd) * 1.2
        idx = idx + fold
        idx = np.where(edge, idx - 1.0, idx)
        hem = jj >= fh - 2
        idx = np.where(hem & (fh > 4), idx - 1.5, idx)
    elif mat == 'ash':
        streak = rnd2(ii + sd, jj // 3, 5) > 0.7
        idx = np.where(streak, idx + 1.0, idx)
    elif mat == 'horn':
        ring = (np.floor(P[..., 1] * 0.7 + P[..., 0] * 0.2 + P[..., 2] * 0.2) % 2) == 0
        idx = np.where(ring, idx - 1.0, idx)
    elif mat == 'void':
        idx = np.clip(idx * 0.3, 0, 3)
    rgb = shade(pal, np.clip(idx, 0, n - 1)).astype(float)
    return rgb, a


def paint(model, stage=1, glow=None):
    W, H = model.tex_w, model.tex_h
    img = np.zeros((H, W, 4))
    done = set()
    for c in model.cubes():
        key = c.uvkey if c.uvkey is not None else id(c)
        if key in done:
            continue
        done.add(key)
        for fname in FACES:
            rr = face_texel_points(c, fname)
            if rr is None:
                continue
            (fx, fy, fw, fh), P, n3, s, t = rr
            rgb, a = paint_face(c, fname, P, n3, fw, fh, stage, glow)
            fx, fy = int(fx), int(fy)
            img[fy:fy + fh, fx:fx + fw, :3] = np.clip(rgb, 0, 255)
            img[fy:fy + fh, fx:fx + fw, 3] = np.clip(a, 0, 255)
    return Image.fromarray(img.round().astype(np.uint8), 'RGBA')


def dead(img):
    """the corpse once the soul fire has gone out: emissive texels turn to cold ash"""
    a = np.asarray(img, dtype=float).copy()
    litm = a[..., 3] < 255
    g = a[..., :3].mean(axis=-1, keepdims=True)
    a[..., :3] = np.where(litm[..., None], g * 0.25 + np.array([18.0, 20.0, 22.0]), a[..., :3])
    a[..., 3] = np.where(litm & (a[..., 3] > 0), 255, np.where(litm, 255, a[..., 3]))
    return Image.fromarray(np.clip(a, 0, 255).round().astype(np.uint8), 'RGBA')
