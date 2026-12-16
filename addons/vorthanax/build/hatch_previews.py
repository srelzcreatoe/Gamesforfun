"""Hatchling previews, rendered with the shipped pup models, textures, animations, Skarnox crystal overlay, egg
shapes and egg textures, with the pack's own sounds.

  python3 hatch_previews.py lineup   -> preview/hatchlings.png          (1920x1080: egg, baby, juvenile, adult per boss,
                                                                        five boss cards and a title card)
  python3 hatch_previews.py video    -> preview/hatchlings_preview.mp4  (each egg hatching, each pet's ability)
  python3 hatch_previews.py frames <segment> [step]  -> dev frames only (intro, pyrathrax, ..., outro)"""
import os, sys, math, glob, shutil, subprocess, wave, random
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import paths as P
import scene
import gen_hatch as GH
import hatch_anims as HA
import hatch_model
from hatch_look import Pup, KEYS
from render import Renderer, look_at, perspective

FPS = 30
ABILITY = {'pyrathrax': 'Magma Spit', 'gorgauth': 'Ground Pound', 'cinderwake': 'Water Jet', 'skarnox': 'Fission Spit',
           'witherlord': 'Soul Skulls'}
BLURB = {'pyrathrax': 'three little mouths lob burning magma',
         'gorgauth': 'a hop, then a slam that throws foes back',
         'cinderwake': 'a fast swimmer: ride it in water, blast foes with a jet',
         'skarnox': 'its crystals light up one by one, then a fission bolt',
         'witherlord': 'homing soul skulls that wither; grown, it flies you'}
TINT = {'pyrathrax': (255, 120, 32), 'gorgauth': (255, 176, 72), 'cinderwake': (90, 230, 255), 'skarnox': (130, 240, 90),
        'witherlord': (110, 240, 226)}
THEME = {'pyrathrax': 'ember', 'gorgauth': 'titan', 'cinderwake': 'tide', 'skarnox': 'scar', 'witherlord': 'soul'}
VOICE = {'pyrathrax': 'py_growl', 'gorgauth': 'roar_hell', 'cinderwake': 'cw_growl', 'skarnox': 'sk_growl', 'witherlord': 'wl_roar'}
EGG_VOICE = {'pyrathrax': ('py_spit', 1.9), 'gorgauth': ('stomp', 1.8), 'cinderwake': ('cw_vent', 1.6), 'skarnox': ('sk_charge', 1.9),
             'witherlord': ('soul_well', 1.7)}


def font(path, size, weight=None):
    f = ImageFont.truetype(path, size)
    if weight:
        try:
            f.set_variation_by_axes([weight])
        except Exception:
            pass
    return f


def ease(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def lerp(a, b, k):
    return np.asarray(a, float) + (np.asarray(b, float) - np.asarray(a, float)) * k


# ===================================================================== blocks
def _rings(seed):
    t = scene._tile((232, 226, 214), 0.08, None, 0, seed)
    jj, ii = np.mgrid[0:16, 0:16]
    r = np.hypot(ii - 7.5, jj - 7.5)
    red = ((r >= 5.6) & (r < 7.6)) | ((r >= 2.2) & (r < 3.9)) | (r < 1.1)
    t[red] = np.array((196, 34, 30)) * (0.9 + 0.2 * np.random.default_rng(seed).random((red.sum(), 1)))
    return t


def _shipped(name):
    """a shipped block texture's first 16x16 frame"""
    im = Image.open(os.path.join(P.OUT, 'Vorthanax_RP', 'textures', 'blocks', 'vorthanax', f'{name}.png')).convert('RGB')
    return np.asarray(im.crop((0, 0, 16, 16)), float)


def _skull_tile():
    """a little soul skull (the Soul Skulls volley): pale bone, black sockets with teal fire, a row of teeth"""
    t = scene._tile((214, 220, 206), 0.1, (176, 184, 170), 0.2, 38)
    t[11:, :] *= 0.86
    for x0 in (3, 9):                                   # the sockets, a soul flame in each
        t[5:9, x0:x0 + 4] = (18, 16, 22)
        t[6:8, x0 + 1:x0 + 3] = (140, 255, 240)
    t[9:11, 7:9] = (40, 36, 44)                         # the nasal hole
    t[12, 3:13] = (40, 36, 44)
    t[12, 4:12:2] = (226, 230, 218)                     # teeth
    return t


ATLAS_W, ATLAS_H = 64, 128


def block_atlas():
    """a 64x128 atlas (up to 32 tiles) for the preview grounds; alpha < 255 marks emissive texels (texture slot 3)"""
    T, G = {}, {}
    T['blackstone'] = scene._tile((40, 33, 37), 0.4, (66, 54, 58), 0.18, 21)
    gb = scene._tile((40, 33, 37), 0.4, (70, 56, 60), 0.12, 22)
    m = np.random.default_rng(3).random((16, 16)) < 0.12
    gb[m] = (214, 160, 40)
    T['gilded'] = gb
    T['magma'] = scene._tile((150, 52, 14), 0.5, (255, 170, 60), 0.3, 23)
    G['magma'] = 120
    T['basalt'] = scene._tile((76, 74, 80), 0.25, (52, 50, 56), 0.3, 24)
    bs = scene._tile((72, 70, 76), 0.2, None, 0, 25)
    bs[:, ::5] *= 0.72
    T['basalt_side'] = bs
    T['obsidian'] = scene._tile((22, 15, 32), 0.5, (64, 40, 96), 0.12, 26)
    T['sand'] = scene._tile((222, 208, 160), 0.18, (196, 182, 136), 0.25, 27)
    T['prismarine'] = scene._tile((84, 150, 140), 0.35, (40, 96, 96), 0.25, 28)
    T['deepslate'] = scene._tile((68, 68, 74), 0.3, (48, 48, 54), 0.2, 29)
    sc = scene._tile((44, 50, 44), 0.35, (30, 34, 30), 0.25, 30)
    cr = np.random.default_rng(31).random((16, 16)) < 0.07
    sc[cr] = (110, 230, 80)
    T['scar'] = sc
    G['scar'] = 225
    T['moss'] = scene._tile((70, 94, 46), 0.35, (52, 74, 34), 0.3, 32)
    T['crystal'] = scene._tile((110, 236, 86), 0.3, (200, 255, 170), 0.2, 33)
    G['crystal'] = 215
    T['target'] = _rings(34)
    lg = scene._tile((102, 80, 50), 0.35, (70, 54, 34), 0.3, 35)
    lg[:, ::4] *= 0.8
    T['log'] = lg
    T['stone'] = scene._tile((120, 120, 124), 0.25, (96, 96, 100), 0.2, 36)
    T['gravel'] = scene._tile((128, 120, 116), 0.5, (90, 84, 80), 0.3, 37)
    # the Soulspire Expanse: its own block textures
    T['soul_tiles'] = _shipped('soulspire_tiles')
    T['soul_bricks'] = _shipped('soulspire_bricks')
    T['soul_stone'] = _shipped('soulspire_stone')
    T['soul_chiseled'] = _shipped('chiseled_soulspire')
    G['soul_chiseled'] = 150
    T['soul_well'] = _shipped('soul_well_top')
    G['soul_well'] = 120
    T['skull'] = _skull_tile()
    G['skull'] = 200
    wt = _rings(34) * np.array((0.2, 0.2, 0.24))        # a target the soul skulls withered: ashen, rotted black
    wt[np.random.default_rng(39).random((16, 16)) < 0.3] *= 0.45
    T['target_wither'] = wt
    atlas = np.zeros((ATLAS_H, ATLAS_W, 4), np.uint8)
    idx = {}
    assert len(T) <= (ATLAS_W // 16) * (ATLAS_H // 16)
    for i, n in enumerate(T):
        x, y = (i % 4) * 16, (i // 4) * 16
        atlas[y:y + 16, x:x + 16, :3] = np.clip(T[n], 0, 255)
        a = np.full((16, 16), 255, np.uint8)
        if n == 'skull':                # only the soul fire in its sockets glows
            a[(T[n][..., 1] > 200) & (T[n][..., 0] < 180)] = G[n]
        elif n in G:                    # the bright texels glow
            lum = T[n].mean(2)
            a[lum > np.percentile(lum, 55)] = G[n]
        atlas[y:y + 16, x:x + 16, 3] = a
        idx[n] = (x, y)
    return Image.fromarray(atlas), idx


SIDE = {'basalt': 'basalt_side'}


def tex_of(name, kind):
    return SIDE.get(name, name) if kind == 'side' else name


def _n2(x, z, f, s):
    return (np.sin(x * f + s) * np.cos(z * f * 1.3 - s * 0.7) + np.sin((x + z) * f * 0.7 + s * 2.1)) * 0.25 + 0.5


def ground(theme, R=26, seed=4):
    """blocks dict for one theme: the pup stands at the origin, facing -z"""
    r = np.random.default_rng(seed)
    B = {}
    for x in range(-R, R + 1):
        for z in range(-R, R + 1):
            if x * x + z * z > R * R:
                continue
            n = _n2(x, z, 0.35, seed)
            if theme == 'ember':
                top = 'magma' if n > 0.9 and abs(x) + abs(z) > 6 else ('gilded' if r.random() < 0.12 else 'blackstone')
                under = 'blackstone'
            elif theme == 'titan':
                top = 'magma' if n > 0.9 and abs(x) + abs(z) > 6 else ('obsidian' if r.random() < 0.1 else 'basalt')
                under = 'basalt'
            elif theme == 'tide':
                top, under = ('sand', 'sand')
            elif theme == 'scar':
                top = 'moss' if n < 0.2 else ('scar' if r.random() < 0.12 else 'deepslate')
                under = 'deepslate'
            elif theme == 'soul':          # the Throne Hall's floor: tiles, chiseled runes, a soul well here and there
                top = 'soul_well' if n > 0.93 and abs(x) + abs(z) > 7 else (
                    'soul_chiseled' if (x % 6 == 0 and z % 6 == 0) else ('soul_stone' if r.random() < 0.12 else 'soul_tiles'))
                under = 'soul_stone'
            else:
                top = 'gravel' if n > 0.8 else ('moss' if n < 0.18 else ('stone' if r.random() < 0.1 else 'deepslate'))
                under = 'deepslate'
            if theme == 'tide' and z <= -2:            # the sea: a sandy bed four blocks down
                B[(x, -5, z)] = 'sand'
                B[(x, -4, z)] = 'sand' if r.random() < 0.8 else 'prismarine'
                continue
            B[(x, -1, z)] = top
            B[(x, -2, z)] = under
            if theme == 'tide':
                for y in (-3, -4, -5):
                    B[(x, y, z)] = 'sand'
    # background props, kept out of the stage (|x| < 7, -12 < z < 4) and the camera side
    for _ in range(46):
        a = r.random() * 2 * math.pi
        d = 9 + r.random() * 14
        x, z = int(round(math.cos(a) * d)), int(round(math.sin(a) * d))
        if abs(x) < 8 and -13 < z < 5:
            continue
        if theme in ('ember', 'titan'):
            h = int(2 + r.random() * 3)
            mat = 'basalt' if theme == 'titan' else 'blackstone'
            for y in range(h):
                B[(x, y, z)] = mat
                if r.random() < 0.4:
                    B[(x + 1, y, z)] = mat
            if r.random() < 0.3:
                B[(x, h, z)] = 'magma'
        elif theme == 'scar':
            h = int(1 + r.random() * 2.5)
            for y in range(h):
                B[(x, y, z)] = 'crystal' if y == h - 1 and r.random() < 0.3 else 'deepslate'
        elif theme == 'soul':              # soulspire pillars, a chiseled band and cap
            h = int(2 + r.random() * 4)
            for y in range(h):
                B[(x, y, z)] = 'soul_chiseled' if y == h - 1 or y == 1 else 'soul_bricks'
        elif theme == 'plain':
            h = int(1 + r.random() * 3)
            for y in range(h):
                B[(x, y, z)] = 'stone' if r.random() < 0.6 else 'deepslate'
    return B


def water_mesh(y=-0.15, z1=-1.5, R=40):
    """the sea surface (translucent slot 4) over the tide pool"""
    q = np.array([[-R, y, -R], [R, y, -R], [R, y, z1], [-R, y, z1]], float)
    uv = np.array([[0, 0], [2 * R, 0], [2 * R, (z1 + R)], [0, (z1 + R)]], float)
    idx = [0, 1, 2, 0, 2, 3]
    pos = q[idx]
    return np.hstack([pos, np.tile((0, 1, 0), (6, 1)), uv[idx], np.full((6, 1), 4.0)]).astype('f4')


def water_tex():
    t = scene._tile((40, 120, 170), 0.25, (120, 200, 230), 0.08, 41)
    a = np.full((16, 16, 1), 150.0)
    return Image.fromarray(np.clip(np.concatenate([t, a], 2), 0, 255).astype(np.uint8), 'RGBA')


ENVS = {
    'ember': dict(sun=(0.4, 0.55, -0.75), sun_col=(1.5, 1.2, 1.0), amb_top=(0.66, 0.54, 0.5), amb_bot=(0.38, 0.24, 0.18),
                  fog_col=(0.5, 0.2, 0.09), fog_near=22, fog_far=80, sky_top=(0.22, 0.05, 0.04), sky_hor=(0.86, 0.34, 0.12),
                  sky_bot=(0.3, 0.1, 0.05), stars=0.0, rim=(0.55, 0.22, 0.1), shadow_radius=14, vignette=0.35,
                  grade=(1.0, 1.0, 1.0), glow_gain=1.2, sun_disc=(0.0, 0.0, 0.0), clouds=0.12, cloud_col=(0.5, 0.18, 0.08)),
    'titan': dict(sun=(-0.45, 0.6, -0.6), sun_col=(1.5, 1.1, 0.88), amb_top=(0.66, 0.54, 0.52), amb_bot=(0.36, 0.24, 0.2),
                  fog_col=(0.42, 0.24, 0.17), fog_near=22, fog_far=82, sky_top=(0.16, 0.09, 0.11), sky_hor=(0.72, 0.4, 0.22),
                  sky_bot=(0.26, 0.12, 0.08), stars=0.0, rim=(0.45, 0.25, 0.45), shadow_radius=14, vignette=0.35,
                  grade=(1.0, 1.0, 1.0), glow_gain=1.15, sun_disc=(0.0, 0.0, 0.0), clouds=0.15, cloud_col=(0.45, 0.24, 0.16)),
    'tide': dict(sun=(0.45, 0.8, -0.4), sun_col=(1.2, 1.12, 1.0), amb_top=(0.55, 0.64, 0.78), amb_bot=(0.3, 0.3, 0.3),
                 fog_col=(0.62, 0.78, 0.92), fog_near=22, fog_far=54, sky_top=(0.26, 0.5, 0.88), sky_hor=(0.74, 0.86, 0.96),
                 sky_bot=(0.4, 0.5, 0.6), stars=0.0, rim=(0.25, 0.3, 0.36), shadow_radius=14, vignette=0.28,
                 grade=(1.0, 1.0, 1.0), glow_gain=1.0, sun_disc=(1.2, 1.1, 0.9), clouds=0.45, cloud_col=(1.0, 1.0, 1.0)),
    'scar': dict(sun=(0.35, 0.6, -0.6), sun_col=(1.35, 1.35, 1.12), amb_top=(0.6, 0.66, 0.56), amb_bot=(0.28, 0.3, 0.24),
                 fog_col=(0.4, 0.46, 0.34), fog_near=22, fog_far=85, sky_top=(0.14, 0.2, 0.14), sky_hor=(0.56, 0.64, 0.46),
                 sky_bot=(0.2, 0.26, 0.16), stars=0.0, rim=(0.25, 0.45, 0.2), shadow_radius=14, vignette=0.35,
                 grade=(1.0, 1.0, 1.0), glow_gain=1.0, sun_disc=(0.5, 0.6, 0.4), clouds=0.25, cloud_col=(0.5, 0.6, 0.4)),
    'soul': dict(sun=(0.3, 0.65, -0.55), sun_col=(0.95, 1.2, 1.25), amb_top=(0.42, 0.6, 0.66), amb_bot=(0.2, 0.26, 0.3),
                 fog_col=(0.16, 0.34, 0.36), fog_near=20, fog_far=78, sky_top=(0.04, 0.1, 0.12), sky_hor=(0.2, 0.44, 0.46),
                 sky_bot=(0.08, 0.14, 0.16), stars=0.6, rim=(0.2, 0.55, 0.55), shadow_radius=14, vignette=0.38,
                 grade=(1.0, 1.0, 1.0), glow_gain=1.3, sun_disc=(0.0, 0.0, 0.0), clouds=0.12, cloud_col=(0.3, 0.55, 0.56)),
    'plain': dict(sun=(0.35, 0.5, -0.7), sun_col=(1.3, 1.1, 1.0), amb_top=(0.55, 0.55, 0.7), amb_bot=(0.26, 0.24, 0.28),
                  fog_col=(0.32, 0.3, 0.44), fog_near=24, fog_far=90, sky_top=(0.08, 0.08, 0.2), sky_hor=(0.62, 0.42, 0.46),
                  sky_bot=(0.15, 0.13, 0.2), stars=0.4, rim=(0.35, 0.3, 0.5), shadow_radius=14, vignette=0.38,
                  grade=(1.0, 1.0, 1.0), glow_gain=1.2, sun_disc=(1.0, 0.7, 0.5), clouds=0.2, cloud_col=(0.5, 0.36, 0.42)),
}


# ===================================================================== cast: every pup + every egg in one atlas
FACES = {  # name: (normal, corners TL TR BR BL as (x, y, z) picks of lo/hi)
    'north': ((0, 0, -1), [(1, 1, 0), (0, 1, 0), (0, 0, 0), (1, 0, 0)]),
    'south': ((0, 0, 1), [(0, 1, 1), (1, 1, 1), (1, 0, 1), (0, 0, 1)]),
    'east': ((1, 0, 0), [(1, 1, 1), (1, 1, 0), (1, 0, 0), (1, 0, 1)]),
    'west': ((-1, 0, 0), [(0, 1, 0), (0, 1, 1), (0, 0, 1), (0, 0, 0)]),
    'up': ((0, 1, 0), [(0, 1, 0), (1, 1, 0), (1, 1, 1), (0, 1, 1)]),
    'down': ((0, -1, 0), [(0, 0, 1), (1, 0, 1), (1, 0, 0), (0, 0, 0)]),
}


def _rot(yaw=0.0, tx=0.0, tz=0.0):
    a, b, c = math.radians(yaw), math.radians(tx), math.radians(tz)
    Ry = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
    Rx = np.array([[1, 0, 0], [0, math.cos(b), -math.sin(b)], [0, math.sin(b), math.cos(b)]])
    Rz = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
    return Ry @ Rx @ Rz


def box_mesh(lo, hi, uvf, R, pos, tex_id):
    """one box (local coords, rotated by R about the local origin, then moved to pos); uvf(face) -> (u0, v0, u1, v1) normalised"""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    rows = []
    for fname, (nrm, cs) in FACES.items():
        q = np.array([[hi[0] if i else lo[0], hi[1] if j else lo[1], hi[2] if k else lo[2]] for i, j, k in cs])
        q = q @ R.T + np.asarray(pos, float)
        u0, v0, u1, v1 = uvf(fname)
        uv = np.array([[u0, v0], [u1, v0], [u1, v1], [u0, v1]])
        n = R @ np.array(nrm, float)
        for i in (0, 1, 2, 0, 2, 3):
            rows.append([*q[i], *n, *uv[i], float(tex_id)])
    return np.array(rows, 'f4')


class Cast:
    def __init__(self, keys=KEYS):
        self.keys = list(keys)
        self.pups = {k: Pup(k) for k in self.keys}
        self.loc = {k: {ln: bn for bn, b in p.M.bones.items() for ln in b.locators} for k, p in self.pups.items()}
        W = max(64, max(p.atlas.width for p in self.pups.values()))
        H = sum(p.atlas.height for p in self.pups.values()) + 16 * len(self.keys)
        atlas = Image.new('RGBA', (W, H), (0, 0, 0, 255))
        self.off, y = {}, 0
        for k, p in self.pups.items():
            atlas.paste(p.atlas, (0, y))
            self.off[k] = y
            y += p.atlas.height
        self.egg_v = {}
        for k in self.keys:
            egg = GH.INFO[k]['egg']
            for s in range(4):
                atlas.paste(egg_tex(egg, s), (s * 16, y))
            self.egg_v[k] = y
            y += 16
        self.atlas, self.W, self.H = atlas, W, H
        self.blocks, self.bidx = block_atlas()

    def load(self, R):
        R.load_texture(0, self.atlas)
        R.load_texture(3, self.blocks)
        R.load_texture(4, water_tex())

    def pup(self, key, lst=(), pos=(0, 0, 0), yaw=0.0, lt=1.0, growth=1.0, charge=0, props=None):
        p = self.pups[key]
        dyn, at = p.mesh(lst, pos=pos, yaw=yaw, lt=lt, growth=growth, charge=charge, props=props)
        dyn = dyn.copy()
        dyn[:, 6] *= p.atlas.width / self.W
        dyn[:, 7] = (dyn[:, 7] * p.atlas.height + self.off[key]) / self.H
        L = self.loc[key]
        return dyn, (lambda name: at(L[name], name))

    def egg(self, key, stage, pos=(0, 0, 0), yaw=0.0, tilt=(0.0, 0.0), scale=1.0):
        g = GH.egg_geo(GH.INFO[key]['egg'])['minecraft:geometry'][0]['bones'][0]['cubes']
        R = _rot(yaw, *tilt) * (scale / 16)
        u_off, v_off = stage * 16, self.egg_v[key]
        out = []
        for c in g:
            (ox, oy, oz), (sx, sy, sz) = c['origin'], c['size']

            def uvf(f, c=c):
                u, v = c['uv'][f]['uv']
                w, h = c['uv'][f]['uv_size']
                return ((u_off + u) / self.W, (v_off + v) / self.H, (u_off + u + w) / self.W, (v_off + v + h) / self.H)
            out.append(box_mesh((ox, oy, oz), (ox + sx, oy + sy, oz + sz), uvf, R, pos, 0))
        return np.vstack(out)

    def block(self, tile, center, size=1.0, R=None):
        """a loose block (a target, a fragment) from the ground atlas"""
        x0, y0 = self.bidx[tile]
        uv = ((x0 + 0.02) / ATLAS_W, (y0 + 0.02) / ATLAS_H, (x0 + 15.98) / ATLAS_W, (y0 + 15.98) / ATLAS_H)
        h = size / 2
        return box_mesh((-h, -h, -h), (h, h, h), lambda f: uv, np.eye(3) if R is None else R, center, 3)


def egg_tex(egg, stage):
    """the shipped egg texture, with its cracks and veins marked emissive for the renderer"""
    im = np.asarray(GH.egg_texture(egg, stage)).copy()
    glow = GH.EGG_PAL[egg]['glow']
    rgb = im[..., :3].astype(float)
    hot = np.zeros(rgb.shape[:2], bool)
    for g in glow[1:]:
        hot |= np.abs(rgb - g).sum(2) < 6
    im[..., 3] = np.where(hot, 110, 255)
    return Image.fromarray(im, 'RGBA')


def static_scene(R, cast, theme):
    R.static, R.trans = [], []
    m = scene.voxel_mesh(ground(theme, R=48 if theme == 'tide' else 26), cast.bidx, tex_of)
    m[:, 6] *= 64.0 / ATLAS_W                 # (voxel_mesh assumes a 64x64 atlas)
    m[:, 7] *= 64.0 / ATLAS_H
    m[:, 8] = 3
    R.add_static(m)
    if theme == 'tide':
        R.add_translucent(water_mesh(R=48))


def project(eye, tgt, fov, W, H, p):
    vp = perspective(fov, W / H, 0.3, 900) @ look_at(eye, tgt)
    c = vp @ np.r_[np.asarray(p, float), 1.0]
    return ((c[0] / c[3] + 1) / 2 * W, (1 - c[1] / c[3]) / 2 * H)


# ===================================================================== the line-up still
HERO_CROP = {'pyrathrax': (0.44, 0.40, 0.56), 'gorgauth': (0.52, 0.38, 0.6), 'cinderwake': (0.46, 0.42, 0.56),
             'skarnox': (0.55, 0.4, 0.5), 'witherlord': (0.52, 0.42, 0.44)}


def parent_card(key, w, h):
    """the parent's in-game icon on a crop of its hero render"""
    src = os.path.join(P.PREVIEW, f'{key}_hero.png')
    card = Image.new('RGB', (w, h), (20, 18, 24))
    if os.path.exists(src):
        im = Image.open(src).convert('RGB')
        cx, cy, fw = HERO_CROP[key]
        cw = fw * im.width
        ch = cw * h / w
        box = (int(cx * im.width - cw / 2), int(max(0, cy * im.height - ch / 2)), 0, 0)
        box = (box[0], box[1], int(box[0] + cw), int(box[1] + ch))
        card = im.crop(box).resize((w, h), Image.LANCZOS)
    icon = os.path.join(P.OUT, 'Vorthanax_RP', 'textures', 'ui', 'vorthanax', f'wp_{key}.png')
    if os.path.exists(icon):
        ic = Image.open(icon).convert('RGBA').resize((48, 48), Image.NEAREST)
        plate = Image.new('RGBA', (56, 56), (12, 10, 14, 230))
        plate.alpha_composite(ic, (4, 4))
        card = card.convert('RGBA')
        card.alpha_composite(plate, (6, h - 62))
        card = card.convert('RGB')
    return card


def wrap(d, text, f, width):
    lines, cur = [], ''
    for w in text.split():
        t = f'{cur} {w}'.strip()
        if cur and d.textlength(t, font=f) > width:
            lines.append(cur)
            cur = w
        else:
            cur = t
    return lines + ([cur] if cur else [])


LINE_X = {'egg': 4.7, 'baby': 2.8, 'juvenile': 0.6, 'adult': -2.6}
PANEL = 300           # the info column on the left of a boss card


def fit_camera(cw, ch, key):
    """frame egg ... adult in the part of the card right of the info column"""
    fov = 33
    eye = np.array((-0.3, 2.4, -10.2)) if key == 'skarnox' else np.array((-0.3, 2.4, -9.6))
    tgt = np.array((0.45, 1.25 if key == 'skarnox' else 1.1, 0.0))
    want = PANEL + (cw - PANEL) * 0.5            # the middle of the line-up, on screen
    mid = ((LINE_X['egg'] + 0.4 + LINE_X['adult'] - 1.4) / 2, 0.5, 0.0)   # (egg edge .. the adult's far side)
    for _ in range(30):                          # pan until it sits there
        x, _y = project(eye, tgt, fov, cw, ch, mid)
        d = (x - want) / cw * 6.0                # (+x is screen-left: pan the other way)
        eye[0] -= d
        tgt[0] -= d
        if abs(x - want) < 1:
            break
    return tuple(eye), tuple(tgt), fov


def title_card(R, cast, cw, ch):
    static_scene(R, cast, 'plain')
    env = dict(ENVS['plain'])
    env['shadow_center'], env['shadow_radius'] = (0, 0, 0), 7
    env['plight'], env['plight_col'], env['plight_rad'] = (0, 1.6, -2.4), (1.0, 0.92, 0.86), 8
    n = len(KEYS)
    xs = [(n - 1) / 2 * 1.75 - i * 1.75 for i in range(n)]
    meshes = [cast.egg(k, 1, pos=(x, 0, 0), yaw=18 - x * 5, scale=1.45) for k, x in zip(KEYS, xs)]
    eye, tgt, fov = (0.0, 1.75, -7.0), (0.0, 1.25, 0.0), 30
    img = Image.fromarray(R.render(eye, tgt, np.vstack(meshes), env, fov=fov, t=0.4)).convert('RGBA')
    shade = Image.new('RGBA', img.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shade)
    for y in range(ch):                          # darken the top for the words
        sd.line([(0, y), (cw, y)], fill=(8, 6, 12, int(200 * max(0.0, 1 - y / (ch * 0.62)))))
    img = Image.alpha_composite(img, shade)
    d = ImageDraw.Draw(img)
    ft = font(P.FONT_TITLE, 78)
    d.text((24, 6), 'HATCHLINGS', font=ft, fill=(255, 236, 208, 255))
    f1, f2 = font(P.FONT_SUB, 22, 600), font(P.FONT_SUB, 18, 500)
    tx = 24 + d.textlength('HATCHLINGS', font=ft) + 22
    d.text((tx, 22), 'every boss you defeat leaves an egg:', font=f1, fill=(232, 222, 210, 255))
    d.text((tx, 52), 'hatch it, raise it, ride it, fight beside it', font=f1, fill=(232, 222, 210, 255))
    d.text((24, 108), 'baby > juvenile > adult  -  Bond Horn menu: follow, stay, call, rename, switch companion',
           font=f2, fill=(176, 168, 166, 255))
    fl = font(P.FONT_SUB, 17, 700)
    for k, x in zip(KEYS, xs):
        sx, _ = project(eye, tgt, fov, cw, ch, (x, 0, 0))
        lab = GH.INFO[k]['egg_name'][2:]
        tw = d.textlength(lab, font=fl)
        d.rounded_rectangle((sx - tw / 2 - 8, ch - 40, sx + tw / 2 + 8, ch - 14), 7, fill=(10, 8, 12, 170))
        d.text((sx - tw / 2, ch - 38), lab, font=fl, fill=TINT[k] + (255,))
    return img.convert('RGB')


def boss_card(R, cast, key, cw, ch):
    I = GH.INFO[key]
    static_scene(R, cast, THEME[key])
    env = dict(ENVS[THEME[key]])
    env['shadow_center'] = (0, 0, 0)
    env['shadow_radius'] = 9
    env['plight'], env['plight_col'], env['plight_rad'] = (0.6, 3.2, -4.2), (1.3, 1.2, 1.1), 11
    xs = LINE_X
    stages = [('baby', 0.0, -38), ('juvenile', 0.35, -36), ('adult', 1.0, 28 if key == 'skarnox' else -34)]
    meshes = [cast.egg(key, 1, pos=(xs['egg'], 0, 0), yaw=20)]
    for nm, g, yaw in stages:
        dyn, _ = cast.pup(key, [('idle', 0.4)], pos=(xs[nm], 0, 0), yaw=yaw, lt=0.4, growth=g,
                          charge=(6 if key == 'skarnox' and nm == 'adult' else 0))
        meshes.append(dyn)
    eye, tgt, fov = fit_camera(cw, ch, key)
    img = Image.fromarray(R.render(eye, tgt, np.vstack(meshes), env, fov=fov, t=0.4)).convert('RGBA')
    cd = ImageDraw.Draw(img, 'RGBA')
    f_lab, f_sub = font(P.FONT_SUB, 20, 700), font(P.FONT_SUB, 15, 500)
    labels = [('Egg', xs['egg'], I['egg_name'][2:])] + [(nm.capitalize(), xs[nm], f'{I["hp"][j]} HP' + (
        ' - rideable' if nm == 'adult' else '')) for j, (nm, _, _) in enumerate(stages)]
    for lab, x, sub in labels:
        sx, _ = project(eye, tgt, fov, cw, ch, (x, -0.15, 0))
        sy = ch - 50
        tw = cd.textlength(lab, font=f_lab)
        sw = cd.textlength(sub, font=f_sub)
        bw = max(tw, sw) + 16
        cd.rounded_rectangle((sx - bw / 2, sy - 3, sx + bw / 2, sy + 43), 7, fill=(10, 8, 12, 170))
        cd.text((sx - tw / 2, sy), lab, font=f_lab, fill=TINT[key] + (255,))
        cd.text((sx - sw / 2, sy + 24), sub, font=f_sub, fill=(232, 226, 218, 255))
    # the info column: the parent, the pup's name, its ability
    panel = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ImageDraw.Draw(panel).rounded_rectangle((6, 6, PANEL - 6, ch - 6), 10, fill=(8, 6, 10, 168))
    img = Image.alpha_composite(img, panel)
    pw, ph = PANEL - 24, 138
    card = parent_card(key, pw, ph)
    img.paste((16, 12, 18), (10, 10, 10 + pw + 4, 10 + ph + 4))
    img.paste(card, (12, 12))
    cd = ImageDraw.Draw(img, 'RGBA')
    f_name = font(P.FONT_TITLE, 36)
    nx, ny = 16, ph + 20
    cd.text((nx + 2, ny + 2), I['name'].upper(), font=f_name, fill=(0, 0, 0, 160))
    cd.text((nx, ny), I['name'].upper(), font=f_name, fill=TINT[key] + (255,))
    cd.text((nx, ny + 50), f'hatched from {I["parent"]}\'s egg', font=font(P.FONT_SUB, 15, 500), fill=(236, 230, 222, 255))
    cd.text((nx, ny + 72), f'Ability: {ABILITY[key]}', font=font(P.FONT_SUB, 18, 700), fill=(255, 255, 255, 255))
    fb = font(P.FONT_SUB, 15, 500)
    for j, line in enumerate(wrap(cd, BLURB[key], fb, PANEL - 34)):
        cd.text((nx, ny + 98 + j * 20), line, font=fb, fill=(222, 216, 208, 255))
    return img.convert('RGB')


def lineup(out=None, W=1920, H=1080):
    """a title card and one card per boss (egg, baby, juvenile, adult beside the parent's icon), two columns x three rows"""
    out = out or os.path.join(P.PREVIEW, 'hatchlings.png')
    cast = Cast()
    gap = 12
    cols, rows = 2, 3
    cw, ch = (W - (cols + 1) * gap) // cols, (H - (rows + 1) * gap) // rows
    R = Renderer(cw, ch)
    cast.load(R)
    canvas = Image.new('RGB', (W, H), (14, 12, 18))
    cards = [title_card(R, cast, cw, ch)] + [boss_card(R, cast, k, cw, ch) for k in KEYS]
    for i, img in enumerate(cards):
        x0 = gap + (i % cols) * (cw + gap)
        y0 = gap + (i // cols) * (ch + gap)
        canvas.paste(img, (x0, y0))
    canvas.save(out)
    return out


# ===================================================================== the clip
class Fx:
    """CPU particles (scene.Particles) plus per-frame sprites (beams), and flying globs/bolts"""

    def __init__(self):
        self.P = scene.Particles()
        self.extra = []
        self.shots = []      # dict(pos, vel, grav, life, kind, on_land)

    def sprite(self, p, size, col, kind=0):
        self.extra.append([*p, size, *col, random.random() * 6.28, kind])

    def beam(self, a, b, core, halo, w):
        a, b = np.asarray(a, float), np.asarray(b, float)
        n = max(2, int(np.linalg.norm(b - a) / 0.11))
        for i in range(n + 1):
            p = a + (b - a) * i / n
            j = (np.random.random(3) - 0.5) * 0.05
            self.sprite(p + j, w * (0.9 + 0.2 * random.random()), core, 0)
            if i % 2 == 0:
                self.sprite(p + j * 3, w * 2.4, halo, 0)

    def step(self, dt):
        self.P.step(dt)
        keep = []
        for s in self.shots:
            s['age'] += dt
            s['vel'][1] += s['grav'] * dt
            s['pos'] = s['pos'] + s['vel'] * dt
            s['trail'](self, s)
            if s['age'] >= s['life']:
                s['land'](self, s)
            else:
                keep.append(s)
        self.shots = keep

    def array(self):
        a = self.P.array()
        e = np.array(self.extra, 'f4') if self.extra else None
        self.extra = []
        if a is None:
            return e
        return a if e is None else np.vstack([a, e])


def lob(a, b, T, g):
    a, b = np.asarray(a, float), np.asarray(b, float)
    return (b - a - 0.5 * np.array([0, g, 0]) * T * T) / T


def burst(fx, p, cols, n=36, speed=3.0, up=2.0, life=0.9, size=0.09, grav=-9.0):
    for _ in range(n):
        v = np.random.normal(0, 1, 3)
        v[1] = abs(v[1]) * up
        v = v / (np.linalg.norm(v) + 1e-6) * speed * (0.5 + random.random())
        c = random.choice(cols)
        fx.P.emit(p, v, life, size, size * 0.4, c, (c[0] * 0.3, c[1] * 0.3, c[2] * 0.3, 0.0), kind=1, grav=grav, drag=0.8)


EGG_GLOW = {k: tuple(GH.EGG_PAL[GH.INFO[k]['egg']]['glow'][2] / 255 * 2.2) for k in KEYS}
EGG_SHELL = {k: tuple(GH.EGG_PAL[GH.INFO[k]['egg']]['base'][3] / 255 * 1.4) for k in KEYS}
EGG_ACC = {k: tuple(GH.EGG_PAL[GH.INFO[k]['egg']]['accent'][1] / 255 * 1.4) for k in KEYS}
SEG = 5.0
T_CRACK = (0.3, 0.75, 1.2)
T_HATCH, T_GROW, T_ADULT = 1.6, 2.7, 3.25
LANDED = {}           # segment -> the times its shots landed (the clip's impact sounds follow them)


def cam_path(keys, t):
    for i in range(len(keys) - 1):
        t0, e0, g0, f0 = keys[i]
        t1, e1, g1, f1 = keys[i + 1]
        if t <= t1:
            k = ease((t - t0) / max(1e-6, t1 - t0))
            return lerp(e0, e1, k), lerp(g0, g1, k), f0 + (f1 - f0) * k
    return np.asarray(keys[-1][1], float), np.asarray(keys[-1][2], float), keys[-1][3]


class Segment:
    """one boss's egg -> hatch -> grow -> ability, five seconds"""

    def __init__(self, cast, key):
        self.cast, self.key = cast, key
        self.fx = Fx()
        self.theme = THEME[key]
        self.env = dict(ENVS[self.theme])
        self.env['shadow_radius'] = 10
        k = key
        tgt_z = {'pyrathrax': -6.5, 'gorgauth': -3.1, 'cinderwake': -10.5, 'skarnox': -7.5, 'witherlord': -6.5}[k]
        self.target = dict(pos=np.array([0.0, 1.5, tgt_z]), vel=np.zeros(3), rot=0.0, spin=0.0, alive=True, frags=[])
        if k == 'cinderwake':
            self.target['pos'] = np.array([0.0, 0.5, tgt_z])
        self.post = k != 'cinderwake'
        self.pup_pos = np.zeros(3)
        self.charge = 0
        self.shake = 0.0
        self.flash = 0.0
        self.light = None
        self.fired = set()
        if k == 'cinderwake':
            self.cam = [(0.0, (1.5, 1.0, 2.6), (0, 0.42, 0), 44), (T_HATCH, (1.4, 1.0, 2.4), (0, 0.4, 0), 44),
                        (T_GROW, (2.0, 1.1, 2.6), (0, 0.4, -0.4), 46), (T_ADULT, (5.8, 2.6, 1.2), (0, 0.2, -3.6), 50),
                        (SEG, (7.4, 3.2, -2.6), (0, 0.2, -6.4), 52)]
        else:
            far = {'pyrathrax': ((6.6, 2.7, -5.4), (0, 0.9, -3.2)), 'gorgauth': ((-4.9, 2.3, -3.9), (0, 0.8, -1.5)),
                   'skarnox': ((6.8, 2.7, -6.6), (0, 1.1, -4.3)), 'witherlord': ((6.4, 2.9, -5.0), (0, 1.15, -3.2))}[k]
            sx = -1 if k == 'gorgauth' else 1
            self.cam = [(0.0, (1.3, 1.0, -2.2), (0, 0.45, 0), 44), (T_HATCH, (1.0, 0.95, -2.3), (0, 0.42, 0), 44),
                        (T_GROW, (1.4 * sx, 1.1, -2.7), (0, 0.45, 0), 46),
                        (T_ADULT, (-4.6, 2.1, -1.2) if k == 'gorgauth' else (3.6, 2.2, -4.8), (0, 1.0, -0.6), 48),
                        (T_ADULT + 0.35, far[0], far[1], 50), (SEG, lerp(far[0], (0, 0, 0), 0.06), far[1], 50)]

    # ---- the pieces of one frame
    def egg_state(self, t):
        st = sum(1 for c in T_CRACK if t >= c)
        tilt = (0.0, 0.0)
        for c in T_CRACK:
            if c <= t < c + 0.5:
                a = (t - c) / 0.5
                w = math.sin(a * math.pi * 5) * (1 - a) * (6 + 3 * st)
                tilt = (w * 0.4, w)
        if T_CRACK[-1] + 0.4 < t < T_HATCH:   # the last shudder
            w = math.sin(t * 60) * 4 * ((t - T_CRACK[-1] - 0.4) / (T_HATCH - T_CRACK[-1] - 0.4))
            tilt = (0.0, w)
        return st, tilt

    def growth(self, t):
        if t < T_GROW:
            return 0.0
        return ease((t - T_GROW) / (T_ADULT - T_GROW - 0.1))

    def events(self, t0, t1):
        k, fx = self.key, self.fx
        egg_top = np.array([0, 0.55, 0])
        for c in T_CRACK:
            if t0 < c <= t1:
                burst(fx, egg_top, [EGG_GLOW[k] + (1.0,), EGG_SHELL[k] + (1.0,)], n=10, speed=1.4, up=1.5, life=0.6, size=0.06)
        if t0 < T_HATCH <= t1:
            burst(fx, egg_top * 0.7, [EGG_SHELL[k] + (1.0,), EGG_ACC[k] + (1.0,)], n=50, speed=3.0, up=1.6, life=1.1, size=0.1)
            burst(fx, egg_top * 0.7, [EGG_GLOW[k] + (1.0,)], n=26, speed=2.0, up=2.2, life=0.8, size=0.07, grav=-2)
            fx.P.emit(egg_top * 0.7, (0, 0.4, 0), 0.45, 0.5, 1.5, EGG_GLOW[k] + (0.45,), EGG_GLOW[k][:3] + (0.0,), kind=0)
            self.flash = 0.35
        if T_GROW < t1 < T_ADULT:     # growing: rising motes
            if random.random() < 0.9:
                g = self.growth(t1)
                r = 0.5 + 1.2 * g
                a = random.random() * 6.28
                p = self.pup_pos + np.array([math.cos(a) * r, 0.1, math.sin(a) * r])
                fx.P.emit(p, (0, 1.6, 0), 0.8, 0.07, 0.02, EGG_GLOW[k] + (1.0,), EGG_GLOW[k][:3] + (0.0,), kind=1, drag=0.5)

    def frame(self, t, dt):
        k, cast, fx = self.key, self.cast, self.fx
        self.t = t
        meshes, at = [], None
        self.light = None
        self.events(t - dt, t)
        lt = t
        if t < T_HATCH:
            st, tilt = self.egg_state(t)
            meshes.append(cast.egg(k, st, pos=(0, 0, 0), yaw=25, tilt=tilt))
            pulse = 0.5 + 0.5 * math.sin(t * 6)
            self.light = ((0, 0.6, 0), tuple(np.array(EGG_GLOW[k]) * (0.25 + 0.2 * st * pulse)), 5)
        else:
            g = self.growth(t)
            ta = t - T_ADULT
            if k == 'cinderwake':
                kk = ease((t - T_GROW) / (T_ADULT + 0.2 - T_GROW))
                self.pup_pos = lerp((0, 0, 0), (0, -0.62, -3.4), kk)
            lst = [('swim' if (k == 'cinderwake' and t > T_GROW + 0.25) else 'idle', lt)]
            if t < T_HATCH + HA.TESTS[k][0][1]:
                lst.append(('roar', t - T_HATCH))
            elif ta >= 0 and ta < HA.ABILITY_LEN[k]:
                lst.append(('ability', ta))
            elif T_GROW < t < T_ADULT:
                pass
            self.charge = 0
            if k == 'skarnox' and 0 <= ta:
                if ta <= HA.CHARGE_END:
                    self.charge = min(6, int(ta / HA.CHARGE_END * 6) + 1)
                elif ta < 1.7:
                    self.charge = 7
            dyn, at = cast.pup(k, lst, pos=tuple(self.pup_pos), yaw=0, lt=lt, growth=g, charge=self.charge)
            meshes.append(dyn)
            if ta >= 0:
                self.ability(t, ta, dt, at)
            if k == 'witherlord':
                if T_HATCH < t and random.random() < 0.5:        # a little soul fire licks from its wisp
                    w = at('wisp')
                    fx.P.emit(w, (0, -0.4, 0), 0.4, 0.09, 0.02, (0.5, 2.0, 1.9, 1.0), (0.1, 0.4, 0.4, 0.0), kind=1, spread=0.12)
                meshes += [self.skull_mesh(s) for s in fx.shots]
        meshes += self.target_mesh(dt)
        fx.step(dt)
        self.shake *= 0.82
        eye, tgt, fov = cam_path(self.cam, t)
        env = dict(self.env)
        if self.light:
            env['plight'], env['plight_col'], env['plight_rad'] = self.light
        sh = (random.uniform(-1, 1) * self.shake, random.uniform(-1, 1) * self.shake)
        fl, self.flash = self.flash, self.flash * 0.6
        return dict(eye=eye, tgt=tgt, fov=fov, dyn=np.vstack(meshes), env=env, parts=fx.array(), shake=sh, flash=fl)

    # ---- targets
    def skull_mesh(self, s):
        """a flying soul skull: its face toward where it flies, plain bone all round"""
        x0, y0 = self.cast.bidx['skull']
        face = ((x0 + 0.02) / ATLAS_W, (y0 + 0.02) / ATLAS_H, (x0 + 15.98) / ATLAS_W, (y0 + 15.98) / ATLAS_H)
        bone = ((x0 + 1) / ATLAS_W, (y0 + 0.5) / ATLAS_H, (x0 + 15) / ATLAS_W, (y0 + 4) / ATLAS_H)
        v = s['vel']
        R = _rot(math.degrees(math.atan2(-v[0], -v[2])), -math.degrees(math.atan2(v[1], math.hypot(v[0], v[2]))) * 0.6)
        h = 0.18
        return box_mesh((-h, -h, -h), (h, h, h), lambda f: face if f == 'north' else bone, R, s['pos'], 3)

    def target_mesh(self, dt):
        T = self.target
        out = []
        if self.post:
            out.append(self.cast.block('log', (0, 0.5, T['home_z'] if 'home_z' in T else T['pos'][2]), 1.0))
            T.setdefault('home_z', T['pos'][2])
        if self.key == 'cinderwake':
            for y in (-3.5, -2.5, -1.5):
                out.append(self.cast.block('prismarine', (0, y, T.setdefault('home_z', T['pos'][2])), 1.0))
            out.append(self.cast.block('prismarine', (0, -0.5, T['home_z']), 1.0))
        if T['alive']:
            if np.any(T['vel']) or T['spin']:
                T['vel'][1] += -14 * dt
                T['pos'] = T['pos'] + T['vel'] * dt
                floor = -3.5 if (self.key == 'cinderwake' and abs(T['pos'][2] - T['home_z']) > 0.7) else 0.5
                if T['pos'][1] < floor:
                    if self.key == 'cinderwake' and T['vel'][1] < -2:
                        burst(self.fx, T['pos'] + (0, 3.8, 0) if False else np.array([T['pos'][0], -0.1, T['pos'][2]]),
                              [(0.8, 0.95, 1.1, 1.0), (0.4, 0.8, 1.0, 1.0)], n=24, speed=2.2, up=2.5, life=0.8)
                    T['pos'][1] = floor
                    T['vel'] *= np.array([0.5, -0.25, 0.5])
                    T['spin'] *= 0.5
                    if abs(T['vel'][1]) < 0.8:
                        T['vel'] = np.zeros(3)
                        T['spin'] = 0.0
                T['rot'] += T['spin'] * dt
            out.append(self.cast.block('target_wither' if T.get('withered') else 'target', T['pos'], 1.0,
                                       _rot(0, T['rot'], T['rot'] * 0.3)))
        for f in T['frags']:
            f['vel'][1] += -14 * dt
            f['pos'] = f['pos'] + f['vel'] * dt
            if f['pos'][1] < 0.15:
                f['pos'][1] = 0.15
                f['vel'] *= np.array([0.4, -0.2, 0.4])
            f['rot'] += f['spin'] * dt
            out.append(self.cast.block('target', f['pos'], 0.3, _rot(f['rot'] * 40, f['rot'] * 70, f['rot'] * 20)))
        return out

    # ---- the abilities
    def once(self, name, cond):
        if cond and name not in self.fired:
            self.fired.add(name)
            return True
        return False

    def ability(self, t, ta, dt, at):
        k, fx, T = self.key, self.fx, self.target
        F = HA.FIRE[k]
        if k == 'pyrathrax':
            if ta < F:
                for m in ('mouth_l', 'mouth_c', 'mouth_r'):
                    fx.P.emit(at(m), (0, 0.6, 0), 0.25, 0.14, 0.04, (2.4, 1.2, 0.3, 1), (0.6, 0.1, 0.0, 0.0), kind=0)
                self.light = (tuple(at('mouth_c')), (1.4 * ta / F, 0.55 * ta / F, 0.1), 7)
            if self.once('spit', ta >= F):
                tz = T['home_z'] + 0.5
                aims = {'mouth_l': (1.2, 0.05, tz + 0.2), 'mouth_c': (0.0, 1.5, tz), 'mouth_r': (-1.2, 0.05, tz + 0.2)}
                for m, aim in aims.items():
                    a = at(m)
                    flight = 0.62 + 0.06 * random.random()
                    fx.shots.append(dict(pos=np.array(a), vel=lob(a, aim, flight, -12.0), grav=-12.0, life=flight, age=0.0,
                                         trail=self._glob_trail, land=self._glob_land, hit=m == 'mouth_c'))
                self.flash = 0.08
            for s in fx.shots:
                fx.sprite(s['pos'], 0.32, (2.6, 1.5, 0.4, 1.0), 0)
                fx.sprite(s['pos'], 0.6, (1.2, 0.35, 0.05, 0.6), 0)
                self.light = (tuple(s['pos']), (1.3, 0.5, 0.1), 7)
            if T.get('burning', 0) > 0:
                T['burning'] -= dt
                fx.P.emit(T['pos'] + (0, 0.4, 0), (0, 1.5, 0), 0.45, 0.22, 0.05, (2.4, 1.1, 0.25, 1), (0.5, 0.05, 0, 0),
                          kind=0, spread=0.35)
                self.light = (tuple(T['pos']), (1.2, 0.45, 0.1), 6)
        elif k == 'gorgauth':
            if self.once('pound', ta >= F):
                c = (at('fist_l') + at('fist_r')) / 2
                c[1] = 0.05
                for i in range(28):
                    a = i / 28 * 6.283
                    v = np.array([math.cos(a), 0.15, math.sin(a)]) * (4.5 + random.random() * 1.5)
                    fx.P.emit(c + (0, 0.15, 0), v, 0.8, 0.3, 0.8, (0.34, 0.24, 0.17, 0.35), (0.12, 0.08, 0.06, 0.0), kind=0, drag=2.2)
                burst(fx, c, [(0.3, 0.27, 0.3, 1), (0.45, 0.4, 0.4, 1), (2.2, 0.9, 0.25, 1)], n=40, speed=4.0, up=2.6, life=1.0,
                      size=0.12, grav=-14)
                fx.P.emit(c + (0, 0.3, 0), (0, 0.5, 0), 0.22, 0.6, 1.8, (1.6, 0.7, 0.22, 0.45), (0.4, 0.1, 0.0, 0.0), kind=0)
                for i in range(40):                       # the shock ring racing over the ground
                    a = i / 40 * 6.283
                    v = np.array([math.cos(a), 0.0, math.sin(a)]) * 7.0
                    fx.P.emit(c + v * 0.05 + (0, 0.08, 0), v, 0.45, 0.16, 0.08, (1.8, 0.8, 0.25, 0.9), (0.5, 0.1, 0.0, 0.0),
                              kind=1, drag=1.5)
                self.shake = 0.28
                self.flash = 0.12
                d = T['pos'] - c
                d[1] = 0
                d /= np.linalg.norm(d) + 1e-6
                T['vel'] = d * 3.0 + np.array([0, 5.2, 0])
                T['spin'] = 260.0
                self.light = (tuple(c + (0, 0.6, 0)), (1.6, 0.7, 0.2), 7)
            elif F <= ta < F + 0.3:
                c = (at('fist_l') + at('fist_r')) / 2
                self.light = (tuple(c + (0, 0.6, 0)), (1.6 * (1 - (ta - F) / 0.3), 0.7 * (1 - (ta - F) / 0.3), 0.2), 7)
        elif k == 'cinderwake':
            if ta < F:
                fx.P.emit(at('mouth'), (0, 0.3, 0), 0.3, 0.1, 0.25, (0.5, 1.4, 1.8, 0.8), (0.2, 0.5, 0.7, 0.0), kind=0)
            if F <= ta < HA.JET_END:
                m = at('mouth')
                end = T['pos'] + np.array([0, 0.0, 0.52])
                if not T['alive']:
                    end = np.array([0, -0.1, T['home_z'] + 0.5])
                w = 0.22 + 0.04 * math.sin(ta * 40)
                fx.beam(m, end, (0.75, 1.3, 1.5, 0.8), (0.05, 0.3, 0.5, 0.18), w * 0.85)
                fx.P.emit(end, (0, 1.2, 1.2), 0.6, 0.16, 0.36, (0.8, 0.95, 1.0, 0.45), (0.3, 0.4, 0.5, 0.0), kind=0,
                          spread=0.25, vspread=1.0, n=2)
                fx.P.emit(end, (0, 2.0, 0.8), 0.7, 0.07, 0.03, (0.9, 1.3, 1.6, 1), (0.3, 0.5, 0.6, 0), kind=1, grav=-10,
                          vspread=1.5, n=3)
                self.light = (tuple(m + (end - m) * 0.3), (0.35, 0.9, 1.3), 8)
                if T['alive'] and ta > F + 0.35:
                    T['pos'][2] -= 1.1 * dt
                    T['rot'] = math.sin(ta * 30) * 6
                    if T['pos'][2] < T['home_z'] - 0.75 and not np.any(T['vel']):
                        T['vel'] = np.array([0.0, 1.5, -1.6])
                        T['spin'] = 160.0
        elif k == 'skarnox':
            if 0 < self.charge <= 6:
                name = hatch_model.CRYSTALS[self.charge - 1][0] + '_top'
                p = at(name)
                if self.once(f'c{self.charge}', True):
                    fx.P.emit(p, (0, 0.2, 0), 0.5, 0.2, 0.7, (1.2, 2.6, 0.9, 1.0), (0.2, 0.6, 0.1, 0.0), kind=0)
                    burst(fx, p, [(1.0, 2.4, 0.7, 1.0)], n=6, speed=1.0, up=2.0, life=0.5, size=0.05, grav=-1)
            if self.charge:
                lvl = min(self.charge, 6) / 6
                for i in range(min(self.charge, 6)):
                    if random.random() < 0.3:
                        p = at(hatch_model.CRYSTALS[i][0] + '_top')
                        fx.P.emit(p, (0, 0.8, 0), 0.4, 0.07, 0.02, (1.0, 2.4, 0.7, 1.0), (0.2, 0.6, 0.1, 0.0), kind=1)
                self.light = (tuple(at('cr_back_top')), (0.5 * lvl, 1.5 * lvl, 0.35 * lvl), 7)
            if self.charge == 7:
                fx.P.emit(at('mouth'), (0, 0.2, 0), 0.2, 0.18, 0.05, (1.4, 2.6, 1.0, 1), (0.2, 0.6, 0.1, 0), kind=0)
            if self.once('bolt', ta >= F):
                a = at('mouth')
                b = T['pos'] + np.array([0, 0, 0.45])
                fl = 0.26
                fx.shots.append(dict(pos=np.array(a), vel=(b - a) / fl, grav=0.0, life=fl, age=0.0, trail=self._bolt_trail,
                                     land=self._bolt_land))
                self.flash = 0.1
            for s in fx.shots:
                fx.sprite(s['pos'], 0.42, (1.6, 2.8, 1.2, 1.0), 0)
                fx.sprite(s['pos'], 0.9, (0.3, 1.0, 0.2, 0.6), 0)
                self.light = (tuple(s['pos']), (0.5, 1.6, 0.4), 8)
            if T.get('glow', 0) > 0:
                T['glow'] -= dt
                self.light = (tuple(T['home'] + (0, 0.4, 0)), (0.6 * T['glow'] * 2, 2.0 * T['glow'] * 2, 0.5 * T['glow'] * 2), 9)
        elif k == 'witherlord':
            if ta < F:                                    # the orb flares, soul fire gathers in all three mouths
                for m in ('mouth', 'mouth_l', 'mouth_r'):
                    if random.random() < 0.7:
                        fx.P.emit(at(m), (0, 0.5, 0), 0.3, 0.08, 0.02, (0.6, 2.2, 2.0, 1), (0.1, 0.5, 0.5, 0), kind=1, spread=0.08)
                orb = at('orb')
                fx.P.emit(orb, (0, 0.2, 0), 0.2, 0.1 + 0.1 * ta / F, 0.3, (0.6, 2.2, 2.0, 0.8), (0.1, 0.5, 0.5, 0.0), kind=0)
                self.light = (tuple(orb), (0.3 * ta / F, 1.4 * ta / F, 1.3 * ta / F), 7)
            if self.once('skulls', ta >= F):
                goal = T['pos'] + np.array([0.0, 0.0, 0.5])
                for i, m in enumerate(('mouth_l', 'mouth', 'mouth_r')):
                    a = np.array(at(m))
                    d = goal - a
                    d /= np.linalg.norm(d)
                    side = np.array([d[2], 0.0, -d[0]])
                    d = d + side * (i - 1) * 0.6 + np.array([0, 0.25 + 0.45 * (i == 1), 0])   # the volley fans out, weaves in
                    d /= np.linalg.norm(d)
                    sp = (7.4, 8.4, 6.6)[i]
                    fx.shots.append(dict(pos=a, vel=d * sp, speed=sp, grav=0.0, life=3.0, age=0.0, goal=goal,
                                         trail=self._skull_trail, land=self._skull_land))
                    burst(fx, a, [(0.6, 2.2, 2.0, 1.0), (0.9, 1.6, 1.5, 1.0)], n=6, speed=1.2, up=1.0, life=0.3, size=0.05, grav=0)
                self.flash = 0.06
            for s in fx.shots:
                back = s['pos'] - s['vel'] / np.linalg.norm(s['vel']) * 0.2
                fx.sprite(back, 0.3, (0.3, 1.4, 1.3, 0.45), 0)
                self.light = (tuple(s['pos']), (0.25, 1.1, 1.0), 6)
            if T.get('wither', 0) > 0:                    # the target withers: black smoke, soul sparks
                T['wither'] -= dt
                fx.P.emit(T['pos'] + (0, 0.4, 0), (0, 1.1, 0), 0.8, 0.2, 0.5, (0.08, 0.07, 0.1, 0.8), (0.02, 0.02, 0.03, 0.0),
                          kind=0, spread=0.4)
                if random.random() < 0.5:
                    fx.P.emit(T['pos'] + (0, 0.2, 0), (0, 1.4, 0), 0.5, 0.06, 0.02, (0.6, 2.2, 2.0, 1), (0.1, 0.4, 0.4, 0), kind=1,
                              spread=0.45)

    def _skull_trail(self, fx, s):
        d = s['goal'] - s['pos']
        n = np.linalg.norm(d)
        v = s['vel'] / np.linalg.norm(s['vel'])
        v = v * 0.82 + d / max(n, 1e-6) * 0.18              # homing in
        s['vel'] = v / np.linalg.norm(v) * s['speed']
        tail = s['pos'] - s['vel'] / s['speed'] * 0.22
        fx.P.emit(tail, (0, 0.2, 0), 0.3, 0.13, 0.03, (0.5, 2.0, 1.9, 1.0), (0.1, 0.4, 0.4, 0.0), kind=0)
        if random.random() < 0.6:
            fx.P.emit(tail, (0, 0.4, 0), 0.7, 0.1, 0.32, (0.06, 0.05, 0.08, 0.7), (0.03, 0.03, 0.04, 0.0), kind=0)
        if n < 0.3:
            s['age'] = s['life']

    def _skull_land(self, fx, s):
        T = self.target
        p = s['pos']
        LANDED.setdefault(self.key, []).append(self.t)
        burst(fx, p, [(0.6, 2.2, 2.0, 1), (0.3, 1.4, 1.3, 1), (0.12, 0.1, 0.14, 1)], n=30, speed=3.0, up=1.4, life=0.7, size=0.08, grav=-3)
        fx.P.emit(p, (0, 0.2, 0), 0.3, 0.3, 1.4, (0.5, 2.0, 1.9, 0.7), (0.1, 0.4, 0.4, 0.0), kind=0)
        T['withered'] = True
        T['wither'] = 1.4
        T['rot'] = 6.0 * (1 if random.random() < 0.5 else -1)
        self.shake = max(self.shake, 0.05)
        self.flash = 0.08

    def _glob_trail(self, fx, s):
        fx.P.emit(s['pos'], (0, 0.3, 0), 0.35, 0.16, 0.05, (2.4, 1.0, 0.2, 1), (0.4, 0.05, 0.0, 0.0), kind=0)
        if random.random() < 0.6:
            fx.P.emit(s['pos'], (0, 0.6, 0), 0.8, 0.12, 0.35, (0.2, 0.17, 0.16, 0.6), (0.1, 0.1, 0.1, 0.0), kind=0)

    def _glob_land(self, fx, s):
        p = s['pos']
        burst(fx, p, [(2.6, 1.4, 0.35, 1), (2.2, 0.7, 0.15, 1), (0.25, 0.2, 0.18, 1)], n=26, speed=2.6, up=2.0, life=0.8)
        fx.P.emit(p + (0, 0.2, 0), (0, 0.6, 0), 0.35, 0.5, 1.4, (2.4, 1.2, 0.3, 0.9), (0.5, 0.08, 0.0, 0.0), kind=0)
        for _ in range(8):
            fx.P.emit(p + (0, 0.1, 0), (0, 1.0, 0), 1.0, 0.2, 0.05, (2.2, 0.9, 0.2, 1), (0.4, 0.05, 0, 0), kind=0, spread=0.3)
        if s.get('hit'):
            self.target['burning'] = 1.3
            self.target['rot'] = 8.0

    def _bolt_trail(self, fx, s):
        fx.P.emit(s['pos'], (0, 0, 0), 0.3, 0.25, 0.05, (1.2, 2.6, 0.8, 1), (0.1, 0.4, 0.05, 0.0), kind=0)
        fx.P.emit(s['pos'], (0, 0.3, 0), 0.5, 0.06, 0.02, (1.4, 2.8, 1.0, 1), (0.2, 0.6, 0.1, 0.0), kind=1, vspread=0.6)

    def _bolt_land(self, fx, s):
        T = self.target
        p = T['pos'].copy()
        burst(fx, p, [(1.0, 2.2, 0.7, 1), (0.5, 1.5, 0.35, 1), (1.6, 2.0, 1.5, 1)], n=44, speed=4.5, up=1.6, life=1.0,
              size=0.09, grav=-6)
        fx.P.emit(p, (0, 0.3, 0), 0.35, 0.4, 2.0, (0.8, 1.8, 0.6, 0.5), (0.2, 0.5, 0.1, 0.0), kind=0)
        fx.P.emit(p, (0, 0, 0), 0.5, 0.4, 2.0, (0.4, 1.2, 0.3, 0.6), (0.1, 0.3, 0.05, 0.0), kind=2)
        T['alive'] = False
        T['home'] = p
        T['glow'] = 0.5
        for i in range(8):
            v = np.random.normal(0, 1, 3)
            v[1] = abs(v[1]) + 1.0
            v[2] -= 1.2
            T['frags'].append(dict(pos=p + (np.random.random(3) - 0.5) * 0.5, vel=v * 2.6, rot=0.0, spin=random.uniform(-6, 6)))
        self.shake = 0.12
        self.flash = 0.16


class Intro:
    """the five eggs side by side"""

    def __init__(self, cast, dur):
        self.cast, self.dur = cast, dur
        self.theme = 'plain'
        self.fx = Fx()
        self.env = dict(ENVS['plain'])
        self.env['shadow_radius'] = 8

    def frame(self, t, dt):
        meshes = []
        xs = [2.9, 1.45, 0.0, -1.45, -2.9]
        for k, x in zip(KEYS, xs):
            w = math.sin(t * 9 + x * 3) * 3 * max(0.0, math.sin(t * 2.2 + x))
            meshes.append(self.cast.egg(k, 1 if t > 1.2 else 0, pos=(x, 0, 0), yaw=18 - x * 6, tilt=(0, w)))
            if random.random() < 0.25:
                self.fx.P.emit((x + random.uniform(-0.3, 0.3), 0.2, random.uniform(-0.3, 0.3)), (0, 0.7, 0), 1.0, 0.06, 0.02,
                               EGG_GLOW[k] + (1.0,), EGG_GLOW[k][:3] + (0.0,), kind=1)
        self.fx.step(dt)
        k = ease(t / self.dur)
        eye = lerp((0.5, 1.45, -5.6), (0.15, 1.1, -4.6), k)
        env = dict(self.env)
        env['plight'], env['plight_col'], env['plight_rad'] = (0, 1.4, -1.6), (0.9, 0.8, 0.75), 7
        return dict(eye=eye, tgt=np.array([0, 0.5, 0]), fov=46, dyn=np.vstack(meshes), env=env, parts=self.fx.array(),
                    shake=(0, 0), flash=0.0)


class Outro:
    """the five adults together"""

    def __init__(self, cast, dur):
        self.cast, self.dur = cast, dur
        self.theme = 'plain'
        self.fx = Fx()
        self.env = dict(ENVS['plain'])
        self.env['shadow_radius'] = 12

    def frame(self, t, dt):
        meshes = []
        xs = [6.5, 3.2, 0.0, -3.3, -6.3]
        zs = [1.5, 0.2, -0.7, 0.2, 1.3]          # a shallow arc, the ends a step back
        for i, (k, x) in enumerate(zip(KEYS, xs)):
            lst = [('idle', t + i * 0.3)]
            r0 = 0.3 + i * 0.35
            if r0 <= t < r0 + HA.TESTS[k][0][1]:
                lst.append(('roar', t - r0))
            dyn, _ = self.cast.pup(k, lst, pos=(x, 0, zs[i]), yaw=-24 + i * 12, lt=t + i * 0.3, growth=1.0,
                                   charge=4 if k == 'skarnox' else 0)
            meshes.append(dyn)
        self.fx.step(dt)
        k = ease(t / self.dur)
        eye = lerp((0.0, 3.0, -11.6), (0.0, 2.6, -10.6), k)
        env = dict(self.env)
        env['plight'], env['plight_col'], env['plight_rad'] = (0, 3.2, -4.0), (1.1, 1.0, 0.95), 12
        return dict(eye=eye, tgt=np.array([0, 1.15, 0]), fov=52, dyn=np.vstack(meshes), env=env,
                    parts=self.fx.array(), shake=(0, 0), flash=0.0)


def caption(img, title, sub, a, col, y=0.84, size=70):
    if a <= 0.01:
        return img
    im = img.convert('RGBA')
    Wd, Hd = im.size
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
    k = Wd / 1280
    if title:
        f = font(P.FONT_TITLE, int(size * k))
        tw = ImageDraw.Draw(layer).textlength(title, font=f)
        x, yy = (Wd - tw) / 2, Hd * y - size * k
        glow = Image.new('RGBA', im.size, (0, 0, 0, 0))
        ImageDraw.Draw(glow).text((x, yy), title, font=f, fill=col + (int(255 * a),))
        layer = Image.alpha_composite(layer, glow.filter(ImageFilter.GaussianBlur(12)))
        d = ImageDraw.Draw(layer)
        d.text((x + 3, yy + 4), title, font=f, fill=(0, 0, 0, int(170 * a)))
        d.text((x, yy), title, font=f, fill=(255, 244, 228, int(255 * a)))
    if sub:
        d = ImageDraw.Draw(layer)
        f2 = font(P.FONT_SUB, int(28 * k), 700)
        tw = d.textlength(sub, font=f2)
        x, yy = (Wd - tw) / 2, Hd * y + 12 * k
        d.text((x + 2, yy + 2), sub, font=f2, fill=(0, 0, 0, int(190 * a)))
        d.text((x, yy), sub, font=f2, fill=(246, 240, 230, int(255 * a)))
    return Image.alpha_composite(im, layer).convert('RGB')


def seg_caption(key, t):
    I = GH.INFO[key]
    spans = [(0.15, T_HATCH - 0.1, I['egg_name'][2:].upper(), f'dropped where {I["parent"]} falls'),
             (T_HATCH + 0.25, T_GROW - 0.05, I['name'].upper(), 'hatched, and bonded to you'),
             (T_GROW + 0.05, T_ADULT - 0.05, 'BABY  >  JUVENILE  >  ADULT', 'it grows up beside you'),
             (T_ADULT + 0.15, SEG - 0.1, ABILITY[key].upper(), BLURB[key])]
    for a, b, title, sub in spans:
        if a <= t <= b:
            al = min(1.0, (t - a) / 0.2, (b - t) / 0.2)
            return title, sub, al
    return None, None, 0.0


def seg_sounds(key):
    v = VOICE[key]
    ev, rate = EGG_VOICE[key]
    amb = {'ember': 'realm_ambient', 'titan': 'realm_ambient', 'tide': 'sea_ambient', 'scar': 'scar_ambient',
           'soul': 'soul_ambient'}[THEME[key]]
    S = [(0.0, amb, 0.3, SEG), (T_CRACK[0], 'egg_crack', 0.9), (T_CRACK[1], 'egg_crack', 0.9, None, 1.1),
         (T_CRACK[2], 'egg_crack', 1.0, None, 0.95), (T_CRACK[2] + 0.1, ev, 0.5, None, rate),
         (T_HATCH, 'egg_hatch', 1.0), (T_HATCH + 0.2, v, 0.7, None, 1.75), (T_GROW + 0.3, v, 0.8, None, 1.3)]
    a = T_ADULT
    F = HA.FIRE[key]
    if key == 'pyrathrax':
        S += [(a + 0.1, 'py_charge', 0.35, None, 1.5), (a + F, 'py_spit', 1.0, None, 1.45), (a + F + 0.64, 'py_impact', 0.8, None, 1.6),
              (a + F + 0.7, 'py_breath_loop', 0.25, a + F + 1.8, 1.4)]
    elif key == 'gorgauth':
        S += [(a + 0.2, v, 0.6, None, 1.3), (a + F, 'stomp', 1.0, None, 1.35), (a + F, 'quake', 0.7, None, 1.35)]
    elif key == 'cinderwake':
        S += [(a + F, 'cw_lance_fire', 0.9, None, 1.5), (a + F + 0.1, 'cw_lance_loop', 0.35, a + HA.JET_END, 1.4)]
        S += [(a + F + 0.25 + 0.2 * i, 'cw_bite', 0.45, None, 1.4) for i in range(5)]
    elif key == 'skarnox':
        S += [(a, 'sk_charge', 0.8, None, 1.6), (a + F, 'sk_pulse', 0.9, None, 1.5), (a + F + 0.26, 'fission_blast', 0.9, None, 1.5)]
    elif key == 'witherlord':
        S += [(a + 0.05, 'wl_beam_charge', 0.45, None, 1.6), (a + F, 'wl_skull', 1.0, None, 1.5)]
        S += [(tl, 'wl_blast', 0.6, None, 1.7) for tl in LANDED.get(key, [a + F + 0.8])]
    return S


SEGMENTS = [('intro', 2.0)] + [(k, SEG) for k in KEYS] + [('outro', 2.8)]
SOUNDS = {'intro': [(0.0, 'portal_ambient', 0.35, 2.0), (0.5, 'egg_crack', 0.5, None, 1.2), (1.2, 'pet_chirp1', 0.5)],
          'outro': [(0.0, 'realm_ambient', 0.3, 2.8), (0.3, 'py_growl', 0.6, None, 1.3), (0.65, 'roar_hell', 0.5, None, 1.3),
                    (1.0, 'cw_growl', 0.6, None, 1.3), (1.35, 'sk_growl', 0.6, None, 1.3), (1.7, 'wl_roar', 0.5, None, 1.6)]}


def render_segment(name, dur, R, cast, out_dir, W, H, step=1):
    random.seed(hash(name) % 1000)
    np.random.seed(abs(hash(name)) % 1000)
    seg = Intro(cast, dur) if name == 'intro' else Outro(cast, dur) if name == 'outro' else Segment(cast, name)
    static_scene(R, cast, seg.theme)
    n = int(round(dur * FPS))
    dt = 1.0 / FPS
    for i in range(n):
        t = (i + 1) * dt
        f = seg.frame(t, dt)
        if i % step:
            continue
        img = Image.fromarray(R.render(tuple(f['eye']), tuple(f['tgt']), f['dyn'], f['env'], particles=f['parts'], fov=f['fov'],
                                       t=t, flash=f['flash'], shake=f['shake']))
        if name == 'intro':
            a = min(1.0, (t - 0.2) / 0.3, (dur - t) / 0.25)
            img = caption(img, 'HATCHLINGS', 'every boss you defeat leaves an egg', a, (255, 170, 90), y=0.8, size=96)
        elif name == 'outro':
            a = min(1.0, (t - 0.4) / 0.3, (dur - t) / 0.3)
            img = caption(img, 'RAISE THEM ALL', 'follow, stay, defend, ride: the Bond Horn calls them', a, (255, 200, 120))
        else:
            ti, su, a = seg_caption(name, t)
            img = caption(img, ti, su, a, TINT[name])
        img.save(os.path.join(out_dir, f'{name}_{i:04d}.png'))
    return n


def video(W=1280, H=720, keep=False):
    import make_trailer as MT
    out_dir = os.path.join(P.PREVIEW, 'frames_hatch')
    shutil.rmtree(out_dir, ignore_errors=True)
    os.makedirs(out_dir)
    cast = Cast()
    R = Renderer(W, H)
    cast.load(R)
    audio = []
    for name, dur in SEGMENTS:
        n = render_segment(name, dur, R, cast, out_dir, W, H)
        audio.append(MT.mix_segment(n, SOUNDS.get(name) or seg_sounds(name)))
        print(name, n, 'frames', flush=True)
    seq = []
    for name, _ in SEGMENTS:
        seq += sorted(glob.glob(os.path.join(out_dir, f'{name}_*.png')))
    tmp = os.path.join(out_dir, 'seq')
    os.makedirs(tmp)
    for i, src in enumerate(seq):
        os.symlink(src, os.path.join(tmp, f'f{i:05d}.png'))
    a = np.concatenate(audio)
    f = int(0.5 * MT.SR)
    a[-f:] *= np.linspace(1, 0, f)[:, None]
    a = np.tanh(a * 1.5) * 0.95
    wav = os.path.join(out_dir, 'hatch.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(MT.SR)
        w.writeframes((a * 32767).astype(np.int16).tobytes())
    out = os.path.join(P.PREVIEW, 'hatchlings_preview.mp4')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', str(FPS), '-i', os.path.join(tmp, 'f%05d.png'), '-i', wav,
                    '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k',
                    '-movflags', '+faststart', '-shortest', out], check=True)
    if not keep:
        shutil.rmtree(out_dir)
    print(out, f'{len(seq) / FPS:.1f}s')
    return out


def dev_frames(name, step=10, W=1280, H=720):
    out_dir = os.environ.get('HATCH_FRAMES') or os.path.join(P.PREVIEW, 'frames_hatch_dev')
    shutil.rmtree(out_dir, ignore_errors=True)
    os.makedirs(out_dir)
    cast = Cast([name] if name in KEYS else KEYS)
    R = Renderer(W, H)
    cast.load(R)
    dur = dict(SEGMENTS)[name]
    render_segment(name, dur, R, cast, out_dir, W, H, step)
    return out_dir


if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'lineup'
    if what == 'lineup':
        print(lineup())
    elif what == 'video':
        video(keep='--keep' in sys.argv)
    elif what == 'frames':
        print(dev_frames(sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 10))
