"""Textures for the boss hatchlings: each pup is painted by its parent's own painter (stage I look), so the
scales, plates, crystals and glow match the boss it hatched from; only the riding gear (saddle, strap,
gilded buckle) is painted here (the Wither Lord's pup keeps its parent's tarnished gold for its trim and buckle). Skarnox's pup also gets a crystal charge overlay (gen_kaiju-style glow
model whose leaf bones light up cluster by cluster, tail to shoulders, as its fission spit charges).

paint(key, M) -> RGBA image;  glow(key, M) -> (G, img, leaves) or None"""
import numpy as np
from PIL import Image
from geo import Model, FACES, face_texel_points
from paint import shade, hexs
import py_paint, titan_paint, cw_paint, sk_paint, wl_paint


class _WL:
    """wl_paint.paint_face takes the soul-fire stage where the kaiju painters take a phase"""
    @staticmethod
    def paint_face(c, fname, ph, P, n3, fw, fh):
        return wl_paint.paint_face(c, fname, P, n3, fw, fh, stage=ph)


PAINTERS = {'pyrathrax': py_paint, 'gorgauth': titan_paint, 'cinderwake': cw_paint, 'skarnox': sk_paint,
            'witherlord': _WL}
LEATHER = hexs('#24140c', '#311c10', '#3f2515', '#4e2f1b', '#5e3a22', '#6e462b', '#7f5334')
GOLD = hexs('#4a3008', '#6b460c', '#8c6012', '#b0801c', '#d4a42a', '#ecc444', '#fbe27a')
STRAP = {'pyrathrax': hexs('#1a0d0a', '#2a140e', '#3c1d12', '#4f2817'),
         'gorgauth': hexs('#120f16', '#1d1824', '#2a2334', '#3a3046'),
         'cinderwake': hexs('#0b1820', '#12252f', '#1b3441', '#264555'),
         'skarnox': hexs('#0e120c', '#171d13', '#22291b', '#2e3824'),
         'witherlord': hexs('#0e0814', '#170d20', '#22132e', '#2e1a3e')}
OWN = {'saddle', 'strap', 'gild'}
OWN_KEY = {'witherlord': {'saddle', 'strap'}}     # its gold is the parent's (wl_paint 'gild')
# the Ember Abyss light makes Gorgauth's basalt read warm brown; in daylight the raw palette is too pale for a pup
TINT = {'gorgauth': ({'basalt', 'skull', 'snout', 'jaw', 'brow', 'rib'}, (0.78, 0.7, 0.66))}
# the parent painters work in the parent's (much bigger) model space: map the pup's points into a matching
# range so cracks, spots and shading bands land at the same density and on the same body regions
PHASE = {'pyrathrax': 1, 'gorgauth': 1, 'cinderwake': 2, 'skarnox': 1, 'witherlord': 2}
# (wl_paint shades in texel space and reads cube.grad in the model's own coordinates: no remap for the Wither Lord's pup)
PMAP = {'pyrathrax': (1.4, (0, 0, 0)), 'gorgauth': (1.1, (0, 70, 0)), 'cinderwake': (2.5, (0, 40, 0)),
        'skarnox': (2.5, (0, 60, 0)), 'witherlord': (1.0, (0, 0, 0))}


def _rnd(i, j, seed):
    h = (np.asarray(i, np.int64) * 374761393 + np.asarray(j, np.int64) * 668265263 + seed * 2654435761) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return (h & 0xFFFF) / 65535.0


def own_face(key, c, fname, n, fw, fh):
    jj, ii = np.mgrid[0:fh, 0:fw]
    a = np.full((fh, fw), 255.0)
    seed = int(abs(c.origin[0] * 7) + abs(c.origin[1] * 13) + abs(c.origin[2] * 3)) & 0xFF
    if c.mat == 'gild':
        return shade(GOLD, 4 + np.round((_rnd(ii, jj, seed) - 0.5) * 2) + (jj == 0)), a
    if c.mat == 'strap':
        idx = 2 + np.round(_rnd(ii // 2, jj, seed) - 0.5) - ((jj == 0) | (jj == fh - 1)) * 1.0
        return shade(STRAP[key], idx), a
    # saddle: worn leather, a darker rolled edge, a stitched seam one texel in
    idx = 4 + np.round((_rnd(ii, jj // 2, seed) - 0.5) * 1.6)
    edge = (ii == 0) | (jj == 0) | (ii == fw - 1) | (jj == fh - 1)
    idx = np.where(edge, idx - 2, idx)
    stitch = (((ii == 1) | (ii == fw - 2)) & (jj % 2 == 0) & (fh > 3)) | (((jj == 1) | (jj == fh - 2)) & (ii % 2 == 0) & (fw > 3))
    rgb = shade(LEATHER, idx)
    rgb[stitch & ~edge] = shade(GOLD, np.full((fh, fw), 2.0))[stitch & ~edge]
    return rgb, a


def paint(key, M):
    pf = PAINTERS[key].paint_face
    ph = PHASE[key]
    k, off = PMAP[key]
    own = OWN_KEY.get(key, OWN)
    img = np.zeros((M.tex_h, M.tex_w, 4))
    done = set()
    for c in M.cubes():
        uk = c.uvkey if c.uvkey is not None else id(c)
        if uk in done:
            continue
        done.add(uk)
        for fname in FACES:
            r = face_texel_points(c, fname)
            if r is None:
                continue
            (fx, fy, fw, fh), P, n3, s, t = r
            if c.mat in own:
                rgb, a = own_face(key, c, fname, n3, fw, fh)
            else:
                rgb, a = pf(c, fname, ph, P * k + np.array(off, float), n3, fw, fh)
                if key in TINT and c.mat in TINT[key][0]:
                    rgb = np.where((a >= 255)[..., None], rgb * np.array(TINT[key][1]), rgb)
            fx, fy = int(fx), int(fy)
            img[fy:fy + fh, fx:fx + fw, :3] = np.clip(rgb, 0, 255)
            img[fy:fy + fh, fx:fx + fw, 3] = np.clip(a, 0, 255)
    return Image.fromarray(img.round().astype(np.uint8), 'RGBA')


# ------------------------------------------------------------------ Skarnox pup crystal charge overlay
def glow_leaves(M):
    """(leaf bone, parent bone, materials, molang visibility) - one leaf per crystal cluster, lit in
    order tail -> shoulders as vorthanax:charge climbs 1..7; the eyes and mouth light at full charge"""
    import hatch_model
    out = []
    for i, (name, *_r) in enumerate(hatch_model.CRYSTALS):
        out.append((f'g_{name}', name, {'crystal'}, f"q.property('vorthanax:charge') >= {i + 1}"))
    out.append(('g_head', 'head', {'eye', 'mouth'}, "q.property('vorthanax:charge') >= 7"))
    return out


def glow(key, M):
    if key != 'skarnox':
        return None
    leaves = glow_leaves(M)
    G = Model(M.identifier + '_glow')
    for n in M.order:
        b = M.bones[n]
        G.bone(n, b.parent, b.pivot, b.rot)
    for leaf, bone, mats, _ in leaves:
        g = G.bone(leaf, bone, M.bones[bone].pivot)
        for c in M.bones[bone].cubes:
            if c.mat in mats:
                g.box(c.origin, c.size, c.mat, rot=c.rot, pivot=c.pivot, inflate=0.2)
    G.pack(width=64)
    img = np.zeros((G.tex_h, G.tex_w, 4))
    for c in G.cubes():
        for fname in FACES:
            r = face_texel_points(c, fname)
            if r is None:
                continue
            (fx, fy, fw, fh), P, n3, s, t = r
            rgba = sk_paint.glow_paint(c, fname, P, n3, fw, fh)
            img[int(fy):int(fy) + fh, int(fx):int(fx) + fw] = rgba
    return G, Image.fromarray(np.clip(img, 0, 255).round().astype(np.uint8), 'RGBA'), leaves
