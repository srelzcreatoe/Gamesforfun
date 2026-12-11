"""Previews of the Shattered Rift's and the Ember Abyss's new lands (realm3_world.py), their creatures and folk
(realm3_mobs.py) and their ways, rendered from the real block maps, block textures, models, textures and
animations the pack ships, with layered particles standing in for the rl_* effects. Vanilla blocks are painted
look-alikes (the game draws its own).

  python3 realm3_shots.py                 -> every still in preview/ (realm_rift_v4.png, realm_abyss_v4.png, ...)
  python3 realm3_shots.py rift abyss mobs  -> only those stills
  python3 realm3_shots.py video rift       -> preview/realm_rift_tour.mp4  (about 30 s, the pack's own sounds)
  python3 realm3_shots.py video abyss      -> preview/realm_abyss_tour.mp4"""
import os, sys, math, random, glob, shutil, subprocess, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
import gen_world, gen_realm3, realm3_world as RW, realm3_mobs as RM, realm_shots as RS, scene
from geo import bone_matrices
from molang import pose_from_anims
from render import Renderer, model_mesh, world_matrix

RPTEX = os.path.join(P.ROOT, 'out', 'Vorthanax_RP', 'textures', 'blocks', 'vorthanax')
TEXDIR = os.path.join(P.ROOT, 'assets_src', 'textures', 'blocks')
FACES = [((0, 1, 0), 'up'), ((0, -1, 0), 'down'), ((1, 0, 0), 'side'), ((-1, 0, 0), 'side'),
         ((0, 0, 1), 'side'), ((0, 0, -1), 'side')]
SKIP = {'air', 'chain', 'iron_bars', 'nether_wart', 'bell', 'cave_vines'}
LIGHTS = {'lantern': (1.9, 1.3, 0.6), 'end_rod': (1.7, 1.5, 2.0), 'campfire': (2.0, 1.0, 0.3),
          'soul_campfire': (0.6, 1.4, 2.0)}                   # small blocks drawn as a glow instead of a cube
SEE = {'magenta_stained_glass', 'orange_stained_glass', 'purple_stained_glass', 'water', 'rift_portal', 'cinder_portal',
       'rift_cloud', 'storm_cloud', 'ash_cloud'}
GLOW = {'rift_crystal_block': 0.55, 'ember_crystal_block': 0.6, 'magma_vent': 0.55, 'molten_crust': 0.45,
        'ember_crystal_ore': 0.25, 'chiseled_voidstone': 0.15, 'crying_obsidian': 0.3, 'amethyst_block': 0.08,
        'lava': 0.3, 'magma': 0.3, 'shroomlight': 0.65, 'void_lantern': 0.75, 'ember_lantern': 0.75,
        'drift_crystal': 0.55, 'updraft_vent_top': 0.5, 'geyser_vent_top': 0.55, 'bridge_rune_top': 0.5,
        'rift_portal': 0.7, 'cinder_portal': 0.7, 'gilded_blackstone': 0.05}
# vanilla look-alikes: (rgb, variation, speck rgb, speck chance, pattern)
VAN = {
    'basalt': ((80, 80, 88), 0.14, (54, 54, 60), 0.2, 'stripe'), 'polished_basalt': ((100, 100, 108), 0.08, (72, 72, 78), 0.1, 'stripe'),
    'smooth_basalt': ((68, 68, 74), 0.1, None, 0.0, None),
    'chiseled_polished_blackstone': ((58, 52, 62), 0.1, (30, 26, 32), 0.2, 'frame'),
    'cracked_polished_blackstone_bricks': ((48, 42, 52), 0.16, (24, 20, 26), 0.14, 'brick'),
    'gilded_blackstone': ((44, 38, 44), 0.22, (228, 170, 54), 0.16, None), 'polished_blackstone_wall': ((60, 54, 64), 0.08, None, 0.0, None),
    'lava': ((196, 70, 12), 0.3, (255, 160, 50), 0.28, None), 'magma': ((128, 46, 16), 0.25, (255, 150, 40), 0.24, None),
    'shroomlight': ((240, 148, 70), 0.14, (255, 214, 140), 0.2, None), 'nether_brick': ((48, 24, 30), 0.14, None, 0.0, 'brick'),
    'red_nether_brick': ((88, 12, 14), 0.14, None, 0.0, 'brick'), 'blast_furnace': ((92, 92, 98), 0.12, (50, 50, 56), 0.15, 'frame'),
    'anvil': ((62, 62, 66), 0.08, None, 0.0, None), 'smithing_table': ((64, 46, 40), 0.16, (36, 26, 24), 0.2, 'frame'),
    'barrel': ((120, 84, 48), 0.14, (80, 54, 30), 0.15, 'stripe'), 'chest': ((150, 104, 44), 0.1, (90, 60, 24), 0.1, 'frame'),
    'bookshelf': ((120, 84, 48), 0.2, (150, 40, 60), 0.25, 'stripe'), 'crafting_table': ((140, 100, 60), 0.14, (90, 60, 34), 0.2, 'frame'),
    'cartography_table': ((110, 80, 56), 0.14, (200, 190, 160), 0.2, 'frame'), 'crimson_stem': ((110, 36, 50), 0.2, (60, 140, 130), 0.1, 'stripe'),
    'iron_block': ((210, 210, 214), 0.06, None, 0.0, 'frame'), 'soul_sand': ((84, 64, 50), 0.22, (60, 44, 34), 0.25, None),
    'water': ((44, 70, 200), 0.08, None, 0.0, 'glass'), 'purpur_pillar': ((168, 122, 168), 0.1, None, 0.0, 'stripe'),
    'magenta_wool': ((190, 70, 180), 0.08, None, 0.0, None), 'purple_wool': ((120, 44, 170), 0.08, None, 0.0, None),
    'white_wool': ((232, 232, 232), 0.06, None, 0.0, None), 'orange_wool': ((236, 116, 20), 0.08, None, 0.0, None),
    'red_wool': ((160, 38, 34), 0.08, None, 0.0, None), 'orange_stained_glass': ((232, 118, 28), 0.05, None, 0.0, 'glass'),
}
rng = np.random.default_rng(7)


# ---------------------------------------------------------------- blocks and textures
def bname(b):
    return b.split('[')[0].split(':')[-1]


def face_tex(name, face):
    spec = gen_world.BLOCKS.get(name) or gen_realm3.BLOCKS3.get(name)
    if not spec:
        return name
    t = spec['tex']
    if isinstance(t, str):
        return t
    return t.get(face, t['*']) if face in ('up', 'down') else t['*']


def tile(name, seed):
    for d in (RPTEX, TEXDIR):
        f = os.path.join(d, name + '.png')
        if os.path.exists(f):
            return np.array(Image.open(f).convert('RGBA'))[:16, :16]
    if name not in VAN:
        return RS._vanilla_tile(name, seed)
    col, var, speck, sp, pat = VAN[name]
    t = scene._tile(col, var, speck, sp, seed)
    a = np.full((16, 16), 255, np.uint8)
    if pat == 'brick':
        for y in range(16):
            if y % 4 == 3:
                t[y] *= 0.66
            else:
                t[y, (0 if (y // 4) % 2 else 8)] *= 0.7
    elif pat == 'stripe':
        for x in range(0, 16, 4):
            t[:, x] *= 0.78
    elif pat == 'frame':
        t[0, :] *= 0.7; t[-1, :] *= 0.7; t[:, 0] *= 0.7; t[:, -1] *= 0.7
    elif pat == 'glass':
        a[:] = 110
        a[0, :] = a[-1, :] = a[:, 0] = a[:, -1] = 200
    return np.dstack([np.clip(t, 0, 255).astype(np.uint8), a])


def atlases(names):
    names = sorted(names)
    assert len(names) <= 256, len(names)
    idx = {n: ((i % 16) * 16, (i // 16) * 16) for i, n in enumerate(names)}
    op, em, tr = (np.zeros((256, 256, 4), np.uint8) for _ in range(3))
    for i, n in enumerate(names):
        x, y = idx[n]
        im = tile(n, 300 + i)
        op[y:y + 16, x:x + 16] = im
        lum = im[..., :3].astype(float).mean(-1) / 255.0
        e = im.copy()
        e[..., 3] = (255 * (1 - np.clip(GLOW.get(n, 0.0) * (0.5 + lum), 0, 1))).astype(np.uint8)
        em[y:y + 16, x:x + 16] = e
        t = im.copy()
        t[..., 3] = (im[..., 3].astype(float) * (0.55 if n == 'water' else 0.85)).astype(np.uint8)
        tr[y:y + 16, x:x + 16] = t
    return [Image.fromarray(a) for a in (op, em, tr)], idx


def _pack(Pq, UV, N, T):
    if not Pq:
        return None
    Pq = np.array(Pq, float)
    UV = np.array(UV, float) / 256.0
    ii = [0, 1, 2, 0, 2, 3]
    return np.hstack([Pq[:, ii, :].reshape(-1, 3), np.repeat(np.array(N, float), 6, 0), UV[:, ii, :].reshape(-1, 2),
                      np.repeat(np.array(T, float), 6)[:, None]]).astype('f4')


def voxel_meshes(blocks, idx):
    out = {False: ([], [], [], []), True: ([], [], [], [])}
    for (x, y, z), name in blocks.items():
        see = name in SEE
        for (dx, dy, dz), face in FACES:
            nb = blocks.get((x + dx, y + dy, z + dz))
            if nb is not None and (nb not in SEE or nb == name):
                continue
            tn = face_tex(name, face)
            u0, v0 = idx[tn]
            if dy == 1:
                c = [(x, y + 1, z), (x + 1, y + 1, z), (x + 1, y + 1, z + 1), (x, y + 1, z + 1)]
            elif dy == -1:
                c = [(x, y, z + 1), (x + 1, y, z + 1), (x + 1, y, z), (x, y, z)]
            elif dx == 1:
                c = [(x + 1, y + 1, z + 1), (x + 1, y + 1, z), (x + 1, y, z), (x + 1, y, z + 1)]
            elif dx == -1:
                c = [(x, y + 1, z), (x, y + 1, z + 1), (x, y, z + 1), (x, y, z)]
            elif dz == 1:
                c = [(x, y + 1, z + 1), (x + 1, y + 1, z + 1), (x + 1, y, z + 1), (x, y, z + 1)]
            else:
                c = [(x + 1, y + 1, z), (x, y + 1, z), (x, y, z), (x + 1, y, z)]
            Pq, UV, N, T = out[see]
            Pq.append(c)
            UV.append([(u0, v0), (u0 + 16, v0), (u0 + 16, v0 + 16), (u0, v0 + 16)])
            N.append((dx, dy, dz))
            T.append(4 if see else (3 if tn in GLOW else 1))
    return [_pack(*out[k]) for k in (False, True)]


BUILD = {'rift_arrival': RW.build_rift_arrival, 'veilhaven': RW.build_veilhaven, 'spirehold': RW.build_spirehold,
         'rift_galleon': RW.build_galleon, 'abyss_arrival': RW.build_abyss_arrival, 'kilnreach': RW.build_kilnreach,
         'dravkhar': RW.build_dravkhar, 'molten_sea': RW.build_molten_sea}
_SITES = {}


def site(sid):
    if sid not in _SITES:
        _SITES[sid] = BUILD[sid]()[1:]
    return _SITES[sid]


_SCATTER = {}


def scatter(realm):
    if realm not in _SCATTER:
        _SCATTER[realm] = (RW.build_rift_scatter if realm == 'rift' else RW.build_abyss_scatter)()
    return _SCATTER[realm]


# where the stills and the tours set a few of the scatter isles (realm.js places them at random in the game)
RIFT_DECOR = (('rift_isle_5', (90, 62, 60)), ('rift_isle_8', (-150, 70, -70)), ('rift_isle_6', (120, 96, -170)),
              ('rift_isle_9', (-120, 104, 90)), ('rift_cloud_3', (40, 128, -110)), ('rift_cloud_4', (150, 118, 40)),
              ('rift_isle_7', (-250, 86, 60)), ('rift_cloud_3', (-300, 140, 90)), ('rift_isle_5', (300, 70, -40)))
ABYSS_DECOR = (('abyss_isle_5', (-120, 60, 40)), ('abyss_isle_6', (90, 66, 120)), ('abyss_isle_7', (-140, 58, -80)),
               ('abyss_isle_4', (100, 54, -110)), ('abyss_cloud_2', (-60, 118, -60)), ('abyss_cloud_2', (60, 124, 160)))


class Stage:
    """the renderer with some sites (and scatter isles) loaded, the creatures' texture atlas and the light points"""

    def __init__(self, W, H, sites, decor=()):
        self.R = Renderer(W, H)
        self.blocks, self.lights, self.chests = {}, [], []
        for sid in sites:
            Wd, M = site(sid)
            self._add(Wd.b.items(), (0, 0, 0))
            self.chests += [c[:3] for c in M.chests]
        for name, o in decor:
            realm = 'rift' if name.startswith('rift') else 'abyss'
            S = scatter(realm)
            if name not in S:
                continue
            G = S[name][0]
            self._add(G.b.items(), o)
        names = {face_tex(n, f) for n in set(self.blocks.values()) for _, f in FACES}
        (op, em, tr), self.idx = atlases(names)
        self.R.load_texture(1, op)
        self.R.load_texture(3, em)
        self.R.load_texture(4, tr)
        solid, see = voxel_meshes(self.blocks, self.idx)
        if solid is not None:
            self.R.add_static(solid)
        if see is not None:
            self.R.add_translucent(see)
        self._mobs()

    def _add(self, items, o):
        ox, oy, oz = o
        for (x, y, z), b in items:
            n = bname(b)
            if n in SKIP:
                continue
            if n in LIGHTS:
                self.lights.append(((x + ox + 0.5, y + oy + 0.5, z + oz + 0.5), LIGHTS[n], n))
                continue
            self.blocks[(x + ox, y + oy, z + oz)] = n

    def _mobs(self):
        self.models = RM.models()
        texs = []
        for name, M in self.models.items():
            for k, im in RM.textures(M, name).items():
                texs.append((k, name, im))
        AW = sum(im.size[0] for _, _, im in texs)
        AH = max(im.size[1] for _, _, im in texs)
        atlas = Image.new('RGBA', (AW, AH), (0, 0, 0, 0))
        self.uv = {}
        x = 0
        for k, name, im in texs:
            atlas.paste(im, (x, 0))
            self.uv[k] = (x, AW, AH)
            x += im.size[0]
        self.R.load_texture(0, atlas)
        self.anims = {n: RM.anims_for(n)['animations'] for n in self.models}

    def ground(self, x, z, y0=200):
        for y in range(y0, -64, -1):
            n = self.blocks.get((int(math.floor(x)), y, int(math.floor(z))))
            if n is not None and n not in SEE:
                return y + 1
        return 0

    def visible(self, eye, p):
        """nothing solid between the camera and p"""
        e, q = np.array(eye, float), np.array(p, float)
        for u in np.linspace(0.02, 0.97, 300):
            r = e + (q - e) * u
            n = self.blocks.get((math.floor(r[0]), math.floor(r[1]), math.floor(r[2])))
            if n is not None and n not in SEE:
                return False
        return True

    def mob(self, name, pos, yaw, t, act=None, at=0.0, moving=0.0, look=(0, 0), skin=None):
        """the creature's mesh: idle at time t, walking at speed `moving` (0..1), an act ('attack'/'special') at at"""
        M = self.models[name]
        A = self.anims[name]
        L = lambda k: A[f'animation.{RM.NS}.{name}.{k}']
        lst = [(L('idle'), t)]
        Q = {'life_time': t, 'target_x_rotation': look[0], 'target_y_rotation': look[1],
             'modified_distance_moved': t * 4.0 * moving, 'modified_move_speed': moving}
        if moving:
            lst.append((L('walk'), t))
        if act:
            lst.append((L(act), at))
        pose = pose_from_anims(lst, {'Q': Q})
        mats = bone_matrices(M, pose)
        mesh = model_mesh(M, mats, world_matrix(np.array(pos, float), yaw, 1 / 16), 0)
        key = skin or (f'rl_{name}' if f'rl_{name}' in self.uv else next(k for k in self.uv if k.startswith(f'rl_{name}_')))
        x0, AW, AH = self.uv[key]
        mesh[:, 6] = (mesh[:, 6] * M.tex_w + x0) / AW
        mesh[:, 7] = mesh[:, 7] * M.tex_h / AH
        return mesh

    def render(self, eye, tgt, meshes, env, Pt=None, fov=55, t=0.0, flash=0.0):
        dyn = np.concatenate(meshes) if meshes else None
        return self.R.render(tuple(eye), tuple(tgt), dyn, env, particles=Pt.array() if Pt else None, fov=fov, t=t,
                             flash=flash)


# ---------------------------------------------------------------- looks
def env_rift(**k):
    e = RS.env_rift()
    e.update(fog_near=170, fog_far=620, shadow_radius=140, clouds=0.55, rift_amt=1.0, glow_gain=1.5)
    e.update(k)
    return e


def env_abyss(**k):
    e = RS.env_abyss()
    e.update(fog_near=110, fog_far=420, shadow_radius=130, glow_gain=1.5, clouds=0.55,
             amb_top=(0.46, 0.27, 0.23), amb_bot=(0.26, 0.11, 0.08))
    e.update(k)
    return e


def env_storm(k):
    """the ash storm closing in: k 0 (clear) .. 1 (full haze, fog 4..44 like vorthanax:ash_storm)"""
    e = env_abyss()
    e.update(fog_near=110 + (4 - 110) * k, fog_far=420 + (60 - 420) * k,
             fog_col=tuple(np.array(e['fog_col']) * (1 - k) + np.array((0.37, 0.23, 0.17)) * k),
             sun_col=tuple(np.array(e['sun_col']) * (1 - 0.6 * k)), clouds=0.55 + 0.4 * k)
    return e


def caption(img, title, sub, a=1.0, y=0.86, size=78, glow=(205, 120, 255), fill=(245, 232, 255), sub_col=(236, 226, 244)):
    if a <= 0:
        return img
    im = Image.fromarray(img) if isinstance(img, np.ndarray) else img
    Wd, Hd = im.size
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
    if title:
        f = ImageFont.truetype(P.FONT_TITLE, int(size * Wd / 1280))
        tw = ImageDraw.Draw(layer).textlength(title, font=f)
        x, yy = (Wd - tw) / 2, Hd * y - size * Wd / 1280
        g = Image.new('RGBA', im.size, (0, 0, 0, 0))
        ImageDraw.Draw(g).text((x, yy), title, font=f, fill=glow + (int(255 * a),))
        layer = Image.alpha_composite(layer, g.filter(ImageFilter.GaussianBlur(14)))
        d = ImageDraw.Draw(layer)
        d.text((x + 3, yy + 4), title, font=f, fill=(0, 0, 0, int(170 * a)))
        d.text((x, yy), title, font=f, fill=fill + (int(255 * a),))
    if sub:
        d = ImageDraw.Draw(layer)
        f2 = ImageFont.truetype(P.FONT_SUB, int(28 * Wd / 1280))
        try:
            f2.set_variation_by_axes([700])
        except Exception:
            pass
        tw = d.textlength(sub, font=f2)
        x, yy = (Wd - tw) / 2, Hd * y + 14 * Wd / 1280
        d.text((x + 2, yy + 2), sub, font=f2, fill=(0, 0, 0, int(180 * a)))
        d.text((x, yy), sub, font=f2, fill=sub_col + (int(255 * a),))
    return np.asarray(Image.alpha_composite(im.convert('RGBA'), layer).convert('RGB'))


RIFT_CAP = dict(glow=(205, 120, 255), fill=(245, 232, 255), sub_col=(236, 226, 244))
ABYSS_CAP = dict(glow=(255, 110, 30), fill=(255, 236, 214), sub_col=(250, 222, 196))


# ---------------------------------------------------------------- layered effects (stand-ins for the rl_* particles)
VIOLET, LILAC, CYAN = (1.3, 0.7, 2.0, 1.0), (1.8, 1.4, 2.2, 1.0), (0.7, 1.7, 2.0, 1.0)
EMBER, FLAME, ASH = (2.2, 0.9, 0.25, 1.0), (2.4, 1.4, 0.4, 1.0), (0.32, 0.27, 0.25, 0.85)


def lamp_glow(Pt, st, near=None, r=260, scale=1.0, life=9.0):
    for (p, col, n) in st.lights:
        if near is not None and math.dist(p, near) > r:
            continue
        Pt.emit(p, (0, 0, 0), life, 1.1 * scale, 1.1 * scale, col + (0.55,), col + (0.55,), kind=0)
        if n in ('campfire', 'soul_campfire'):
            Pt.emit(p, (0, 1.4, 0), 1.2, 0.35, 0.1, col + (1,), col + (0,), kind=1, n=3, spread=0.3, vspread=0.3)


def motes(Pt, c, r, n, col=VIOLET, up=0.6, y_span=10, kind=1, size=(0.22, 0.08)):
    for _ in range(n):
        a, d = rng.random() * 6.283, r * math.sqrt(rng.random())
        p = (c[0] + math.cos(a) * d, c[1] + rng.random() * y_span, c[2] + math.sin(a) * d)
        Pt.emit(p, (0, up, 0), 3.0, size[0], size[1], col, col[:3] + (0,), kind=kind, vspread=0.15)


def ring(Pt, c, r, col, size=None, life=0.6):
    """a shockwave ring lying flat (kind 2 sprites face the camera, so it is drawn as a circle of sparks too)"""
    for i in range(36):
        a = i / 36 * 6.283
        p = (c[0] + math.cos(a) * r, c[1], c[2] + math.sin(a) * r)
        Pt.emit(p, (math.cos(a) * 1.5, 0.2, math.sin(a) * 1.5), life, 0.28, 0.1, col, col[:3] + (0,), kind=1)
    Pt.emit(c, (0, 0, 0), life, size or r * 0.6, (size or r * 0.6) * 1.6, col[:3] + (0.8,), col[:3] + (0,), kind=2)


def column(Pt, base, top, col, n=40, r=1.2, kind=1, rings=4):
    for _ in range(n):
        a, d = rng.random() * 6.283, r * math.sqrt(rng.random())
        y = base[1] + rng.random() * (top - base[1])
        Pt.emit((base[0] + math.cos(a) * d, y, base[2] + math.sin(a) * d), (0, 3.0, 0), 1.2, 0.26, 0.08, col,
                col[:3] + (0,), kind=kind)
    for k in range(rings):
        y = base[1] + (top - base[1]) * (k + rng.random()) / max(1, rings)
        Pt.emit((base[0], y, base[2]), (0, 2.0, 0), 1.0, 1.4, 2.2, col[:3] + (0.6,), col[:3] + (0,), kind=2)


def arc_pts(a, b, lift, n=60):
    a, b = np.array(a, float), np.array(b, float)
    m = (a + b) / 2 + np.array([0, lift, 0])
    return [((1 - u) ** 2) * a + 2 * (1 - u) * u * m + u * u * b for u in np.linspace(0, 1, n)]


def streak(Pt, pts, col, every=1, size=0.5):
    for i, q in enumerate(pts[::every]):
        Pt.emit(tuple(q), (0, 0, 0), 2.0, size, size * 0.4, col[:3] + (0.9,), col[:3] + (0,), kind=0)
        Pt.emit(tuple(q + rng.normal(0, 0.6, 3)), (0, 0.2, 0), 2.0, 0.18, 0.06, col, col[:3] + (0,), kind=1)


def embers(Pt, c, r, n, up=1.4, y_span=8):
    motes(Pt, c, r, n, EMBER, up=up, y_span=y_span)


def ash(Pt, c, r, n, y_span=30, fall=-1.2):
    for _ in range(n):
        p = (c[0] + rng.uniform(-r, r), c[1] + rng.random() * y_span, c[2] + rng.uniform(-r, r))
        Pt.emit(p, (0.8, fall, 0.3), 6.0, 0.12, 0.1, ASH, ASH[:3] + (0.4,), kind=1, vspread=0.2)


def smoke(Pt, p, n=4, size=2.0):
    for _ in range(n):
        Pt.emit(p, (0, 1.6, 0), 3.0, size, size * 2.4, (0.18, 0.15, 0.15, 0.55), (0.12, 0.1, 0.1, 0.0), kind=0,
                spread=0.6, vspread=0.3)


def burst(Pt, p, col, n=30, speed=6.0, size=0.3):
    for _ in range(n):
        v = rng.normal(0, 1, 3)
        v = v / (np.linalg.norm(v) + 1e-6) * speed * (0.4 + rng.random())
        Pt.emit(p, tuple(v), 0.8, size, 0.05, col, col[:3] + (0,), kind=1, grav=-6, drag=1.5)
    Pt.emit(p, (0, 0, 0), 0.4, 2.2, 4.0, col[:3] + (1.0,), col[:3] + (0,), kind=0)


def skin(name, role):
    r = role.split('_', 1)[-1] if '_' in role else role
    key = f'rl_{name}_{r}'
    return key if any(v[0] == r for v in RM.VARIANTS[name]) else f'rl_{name}_{name}'


def yaw_to(src, dst):
    return math.degrees(math.atan2(-(dst[0] - src[0]), -(dst[2] - src[2])))


def warm(Pt, dt=0.4, steps=4):
    for _ in range(steps):
        Pt.step(dt / steps)


# ---------------------------------------------------------------- the stills
def save(img, name):
    path = os.path.join(P.PREVIEW, name)
    Image.fromarray(img).save(path)
    print(path)
    return path


def still_rift(W=1920, H=1080):
    st = Stage(W, H, ['rift_arrival', 'veilhaven'], RIFT_DECOR)
    Pt = scene.Particles()
    lamp_glow(Pt, st)
    D = RW  # noqa
    lift = (0.5, 81, -43.5)
    column(Pt, lift, 111, LILAC, n=60)
    motes(Pt, (0, 81, 0), 60, 160, VIOLET, y_span=26)
    motes(Pt, (224, 79, -96), 50, 120, LILAC, y_span=16)
    streak(Pt, arc_pts((66.5, 82, -3.5), (168.5, 80, -95.5), 30), CYAN, every=1)
    for p in ((44, 82, -38), (48, 83, -34)):
        motes(Pt, p, 5, 20, CYAN, up=0.2, y_span=6)
    meshes = []
    for i, (x, z) in enumerate(((8, 6), (-6, 10), (12, -10))):
        g = st.ground(x, z)
        meshes.append(st.mob('riftkin', (x, g, z), 30 + 50 * i, 1.0 + i, skin=None))
    meshes.append(st.mob('driftray', (40, 104, -60), -60, 0.7))
    meshes.append(st.mob('driftray', (58, 110, -48), -70, 1.4))
    warm(Pt)
    img = st.render((-78, 132, 92), (70, 74, -40), meshes, env_rift(), Pt, fov=60, t=2.0)
    img = caption(img, 'THE SHATTERED RIFT', 'the arrival isles  ·  an ender current to Veilhaven  ·  the skyward updraft',
                  y=0.14, size=80, **RIFT_CAP)
    return save(img, 'realm_rift_v4.png')


def still_veilhaven(W=1920, H=1080):
    st = Stage(W, H, ['veilhaven'], (('rift_cloud_4', (200, 112, -40)), ('rift_isle_9', (300, 96, -180))))
    Wd, M = site('veilhaven')
    Pt = scene.Particles()
    lamp_glow(Pt, st)
    ward = (224.5, 80, -95.5)
    motes(Pt, ward, 6, 50, LILAC, y_span=12)
    for r in (58, 59):
        for i in range(90):
            a = i / 90 * 6.283
            Pt.emit((ward[0] + math.cos(a) * r, 80 + rng.random() * 3, ward[2] + math.sin(a) * r), (0, 0.4, 0), 3, 0.3, 0.1,
                    VIOLET, VIOLET[:3] + (0,), kind=1)
    column(Pt, (266.5, 79, -91.5), 104, LILAC, n=50)
    meshes = []
    eye = np.array([226.0, 99.0, -58.0])
    for i, (x, y, z, role) in enumerate(M.folk):
        g = st.ground(x + 0.5, z + 0.5, y + 6)
        meshes.append(st.mob('riftkin', (x + 0.5, g, z + 0.5), yaw_to((x, 0, z), eye) + rng.uniform(-30, 30), 0.5 + i * 0.37,
                             act='attack' if i % 4 == 1 else None, at=0.3, skin=skin('riftkin', role)))
    warm(Pt)
    img = st.render(eye, (224, 79, -100), meshes, env_rift(fog_near=220, fog_far=700), Pt, fov=58, t=3.0)
    img = caption(img, 'VEILHAVEN', 'the Riftkin village  ·  a ward crystal keeps monsters out  ·  trades and lore',
                  y=0.14, size=80, **RIFT_CAP)
    return save(img, 'rift_veilhaven.png')


def still_spirehold(W=1920, H=1080):
    st = Stage(W, H, ['spirehold'], (('rift_isle_8', (-250, 60, -90)), ('rift_cloud_4', (-300, 150, -80))))
    Pt = scene.Particles()
    lamp_glow(Pt, st, scale=1.3)
    Wd, M = site('spirehold')
    for v in RW.vent_centres(Wd):
        column(Pt, (v[0] + 0.5, v[1], v[2] + 0.5), v[4], LILAC, n=24)
    motes(Pt, (-352, 73, 0), 50, 140, VIOLET, y_span=60)
    meshes = []
    for i, (x, y, z) in enumerate(((-338, 77, -14), (-366, 77, 12), (-322, 78, 0))):
        meshes.append(st.mob('obelith', (x + 0.5, y + 0.6, z + 0.5), 90 * i, 0.4 + i, act='attack' if i == 0 else None, at=0.5))
    meshes.append(st.mob('driftray', (-300, 104, 40), 160, 0.3))
    meshes.append(st.mob('driftray', (-312, 110, 52), 170, 1.1))
    warm(Pt)
    img = st.render((-262, 112, 92), (-352, 100, 0), meshes, env_rift(fog_near=200, fog_far=700), Pt, fov=60, t=4.0)
    img = caption(img, 'SPIREHOLD', 'purpur and obsidian spires  ·  lifts in their hearts  ·  a vault at the top',
                  y=0.14, size=80, **RIFT_CAP)
    return save(img, 'rift_spirehold.png')


def still_galleon(W=1920, H=1080):
    st = Stage(W, H, ['rift_galleon', 'spirehold'], (('rift_cloud_3', (-430, 92, 150)), ('rift_cloud_4', (-300, 84, 230))))
    Pt = scene.Particles()
    lamp_glow(Pt, st, scale=1.2)
    column(Pt, (-351.5, 123, 152.5), 135, LILAC, n=30)
    motes(Pt, (-352, 110, 160), 30, 80, VIOLET, y_span=40)
    meshes = [st.mob('driftray', (-372, 128, 140), 120, 0.2), st.mob('driftray', (-332, 134, 176), -60, 0.9)]
    warm(Pt)
    img = st.render((-292, 146, 244), (-356, 120, 150), meshes, env_rift(fog_near=200, fog_far=700), Pt, fov=58, t=5.0)
    img = caption(img, 'THE VOID GALLEON', 'a treasure hold under the deck  ·  moored by Spirehold\'s sky dock',
                  y=0.14, size=80, **RIFT_CAP)
    return save(img, 'rift_galleon.png')


def still_rift_ways(W=1920, H=1080):
    st = Stage(W, H, ['rift_arrival'], RIFT_DECOR[:5])
    Pt = scene.Particles()
    lamp_glow(Pt, st)
    gate_w, gate_e = (-65.5, 81, 8.5), (66.5, 81, -3.5)
    # an ender current, charged: the rider is carried along the arc
    pts = arc_pts((66.5, 82, -3.5), (168.5, 80, -95.5), 30, 80)
    streak(Pt, pts, CYAN)
    ring(Pt, (66.5, 81.2, -3.5), 3.0, CYAN)
    # the updraft: a column of motes and rings up to the skyward isle
    column(Pt, (0.5, 81, -43.5), 111, LILAC, n=120, r=1.4)
    ring(Pt, (0.5, 81.2, -43.5), 2.4, LILAC)
    # the drift field: glittering crystals, slow-falling motes
    motes(Pt, (44, 81, -38), 9, 120, CYAN, up=-0.3, y_span=14, size=(0.3, 0.1))
    meshes = [st.mob('driftray', (30, 96, -50), 50, 0.6), st.mob('shardback', (20, st.ground(20, -20), -20), 140, 1.0),
              st.mob('blinkhound', (14, st.ground(14, -28), -28), 170, 0.4, act='special', at=0.12)]
    burst(Pt, (14, st.ground(14, -28) + 0.6, -28), CYAN, n=40)
    warm(Pt)
    img = st.render((84, 104, 36), (20, 90, -40), meshes, env_rift(), Pt, fov=62, t=6.0)
    img = caption(img, 'THE RIFT\'S WAYS', 'ender currents between isles  ·  updrafts (sneak to sink)  ·  drift fields',
                  y=0.14, size=80, **RIFT_CAP)
    return save(img, 'rift_ways.png')


def still_abyss(W=1920, H=1080):
    st = Stage(W, H, ['abyss_arrival', 'kilnreach'], ABYSS_DECOR)
    Pt = scene.Particles()
    lamp_glow(Pt, st)
    embers(Pt, (0, 78, 0), 90, 260, y_span=40)
    ash(Pt, (-60, 80, 40), 110, 300, y_span=50)
    pts = arc_pts((-61.5, 82, 12.5), (-177.5, 78, 92.5), 34, 70)
    streak(Pt, pts, FLAME)
    for v in ((40.5, 81, -19.5),):
        column(Pt, v, 87, FLAME, n=30)
    smoke(Pt, (-224, 84, 96), 8, 3)
    meshes = [st.mob('pyremoth', (-20, 96, 30), 40, 0.3), st.mob('pyremoth', (-28, 100, 22), 60, 0.9)]
    for i, (x, z) in enumerate(((-30, 50), (-40, 60))):
        meshes.append(st.mob('scorch_skink', (x, st.ground(x, z), z), 200 + 30 * i, 0.5 + i, moving=0.8))
    warm(Pt)
    img = st.render((60, 128, -70), (-120, 70, 80), meshes, env_abyss(fog_far=480), Pt, fov=62, t=2.0)
    img = caption(img, 'THE EMBER ABYSS', 'basalt plateaus  ·  a geyser catapult to Kilnreach  ·  ash on the wind',
                  y=0.14, size=80, **ABYSS_CAP)
    return save(img, 'realm_abyss_v4.png')


def still_kilnreach(W=1920, H=1080):
    st = Stage(W, H, ['kilnreach'], (('abyss_isle_6', (-160, 60, 180)),))
    Wd, M = site('kilnreach')
    Pt = scene.Particles()
    lamp_glow(Pt, st)
    embers(Pt, (-224, 77, 96), 40, 160, y_span=14)
    motes(Pt, (-224, 77, 96), 4, 30, (0.6, 1.4, 2.2, 1.0), up=0.8, y_span=4)        # the quench well
    for (p, col, n) in st.lights:
        if n == 'campfire':
            smoke(Pt, p, 1, 1.2)
    eye = np.array([-246.0, 90.0, 128.0])
    meshes = []
    for i, (x, y, z, role) in enumerate(M.folk):
        g = st.ground(x + 0.5, z + 0.5, y + 6)
        meshes.append(st.mob('cinderfolk', (x + 0.5, g, z + 0.5), yaw_to((x, 0, z), eye) + rng.uniform(-25, 25), 0.4 + 0.3 * i,
                             act='attack' if i % 3 == 0 else None, at=0.25, skin=skin('cinderfolk', role)))
    warm(Pt)
    img = st.render(eye, (-222, 78, 96), meshes, env_abyss(fog_near=160, fog_far=520), Pt, fov=60, t=3.0)
    img = caption(img, 'KILNREACH', 'the Cinderfolk village  ·  the quench well  ·  forges and trades',
                  y=0.14, size=80, **ABYSS_CAP)
    return save(img, 'abyss_kilnreach.png')


def still_dravkhar(W=1920, H=1080):
    st = Stage(W, H, ['dravkhar'], (('abyss_isle_4', (100, 60, 250)), ('abyss_cloud_2', (-20, 130, 380))))
    Pt = scene.Particles()
    lamp_glow(Pt, st, scale=1.3)
    embers(Pt, (32, 75, 320), 60, 220, y_span=50)
    smoke(Pt, (32, 112, 324), 10, 4)
    Wd, M = site('dravkhar')
    for v in RW.vent_centres(Wd):
        column(Pt, (v[0] + 0.5, v[1], v[2] + 0.5), v[4], FLAME, n=16)
    meshes = []
    for i, (x, y, z) in enumerate(((12, 75, 300), (52, 75, 300), (32, 75, 290))):
        g = st.ground(x + 0.5, z + 0.5, y + 5)
        meshes.append(st.mob('slagback', (x + 0.5, g, z + 0.5), 180 + 15 * i, 0.5 + i, act='special' if i == 2 else None, at=0.7))
    g = st.ground(32.5, 290.5, 80)
    ring(Pt, (32.5, g + 0.2, 290.5), 4.0, FLAME)
    warm(Pt)
    img = st.render((78, 112, 236), (30, 86, 318), meshes, env_abyss(fog_near=160, fog_far=520), Pt, fov=58, t=4.0)
    img = caption(img, 'DRAVKHAR', 'the forge-fortress city  ·  geyser lifts in its towers  ·  the keep\'s vault',
                  y=0.14, size=80, **ABYSS_CAP)
    return save(img, 'abyss_dravkhar.png')


def still_sea(W=1920, H=1080):
    st = Stage(W, H, ['molten_sea'], ())
    Wd, M = site('molten_sea')
    Pt = scene.Particles()
    lamp_glow(Pt, st, scale=1.2)
    # a bridge growing: obsidian cells over the lava, crying obsidian where it is still warm
    a, b = np.array([-259, 69, -124]), np.array([-279, 69, -146])
    n = int(np.linalg.norm(b - a))
    for i in range(n):
        q = a + (b - a) * i / n
        for dx in (-1, 0, 1):
            k = (int(q[0]) + dx, 69, int(q[2]))
            st.blocks[k] = 'obsidian' if i < n * 0.7 else 'crying_obsidian'
        if i > n * 0.6:
            burst(Pt, (q[0], 70, q[2]), FLAME, n=4, speed=3)
    st.R.static.clear()
    solid, see = voxel_meshes(st.blocks, st.idx)
    st.R.add_static(solid)
    if see is not None:
        st.R.add_translucent(see)
    embers(Pt, (-256, 69, -160), 90, 360, y_span=16)
    smoke(Pt, (-262, 84, -205), 8, 4)
    meshes = [st.mob('pyremoth', (-282, 82, -122), 130, 0.2), st.mob('pyremoth', (-276, 86, -116), 150, 0.7),
              st.mob('scorch_skink', (-250, st.ground(-250, -120), -120), 220, 0.4, act='special', at=0.45)]
    warm(Pt)
    img = st.render((-302, 90, -102), (-264, 70, -146), meshes, env_abyss(fog_near=150, fog_far=520), Pt, fov=62, t=5.0)
    img = caption(img, 'THE MOLTEN SEA', 'step on a rune: an obsidian bridge grows  ·  the dreadnought',
                  y=0.14, size=80, **ABYSS_CAP)
    return save(img, 'abyss_molten_sea.png')


def still_abyss_ways(W=1920, H=1080):
    st = Stage(W, H, ['abyss_arrival'], ABYSS_DECOR[:3])
    Pt = scene.Particles()
    lamp_glow(Pt, st)
    pad = (-61.5, 81, 12.5)
    column(Pt, pad, 98, FLAME, n=90, r=1.3)
    ring(Pt, (pad[0], 81.2, pad[2]), 3.2, FLAME)
    smoke(Pt, (pad[0], 84, pad[2]), 8, 2.4)
    streak(Pt, arc_pts((-61.5, 84, 12.5), (-177.5, 78, 92.5), 34, 70), FLAME)
    ash(Pt, (-40, 70, 10), 70, 900, y_span=40)
    meshes = []
    eye = (-34, 94, -18)
    for i, (x, z) in enumerate(((-63.5, 3.5), (-66.5, 9.5), (-57.5, 0.5))):
        g = st.ground(x, z)
        assert st.visible(eye, (x, g + 1.6, z)), (x, z)
        meshes.append(st.mob('ash_shade', (x, g + 0.4, z), yaw_to((x, 0, z), eye) + 15 * i, 0.4 + i * 0.6,
                             act='attack' if i == 1 else None, at=0.25))
        motes(Pt, (x, g + 1, z), 1.0, 14, ASH, up=0.5, y_span=2.4)
    warm(Pt)
    img = st.render(eye, (-60, 86, 10), meshes, env_storm(0.62), Pt, fov=60, t=6.0)
    img = caption(img, 'THE ABYSS\'S WAYS', 'geyser catapults  ·  ash storms: heat and Ash Shades  ·  tonics and water cool you',
                  y=0.14, size=80, **ABYSS_CAP)
    return save(img, 'abyss_ways.png')


def lineup_panel(W, H, realm):
    """five creatures (or folk) on a stage of their realm's stone, under their realm's sky"""
    st = Stage(W, H, [], ())
    floor = ('polished_voidstone', 'voidstone') if realm == 'rift' else ('cinder_bricks', 'cinder_stone')
    for x in range(-14, 15):
        for z in range(-4, 3):
            st.blocks[(x, 63, z)] = floor[0]
            st.blocks[(x, 62, z)] = floor[1]
    (op, em, tr), st.idx = atlases({face_tex(n, f) for n in set(st.blocks.values()) for _, f in FACES})
    st.R.load_texture(1, op)
    st.R.load_texture(3, em)
    st.R.load_texture(4, tr)
    st.R.add_static(voxel_meshes(st.blocks, st.idx)[0])
    order = (['riftkin', 'shardback', 'blinkhound', 'obelith', 'driftray'] if realm == 'rift'
             else ['cinderfolk', 'slagback', 'scorch_skink', 'ash_shade', 'pyremoth'])
    xs = [-8.0, -4.0, 0.0, 4.0, 8.0]
    Pt = scene.Particles()
    col = LILAC if realm == 'rift' else EMBER
    meshes = []
    for k, (name, x) in enumerate(zip(order, xs)):
        y = 64 + {'driftray': 1.3, 'pyremoth': 1.1, 'obelith': 0.35, 'ash_shade': 0.3}.get(name, 0.0)
        meshes.append(st.mob(name, (x, y, 0.5), 25 - 12 * k, 1.3 + k * 0.4, skin=skin(name, 'elder') if name == 'riftkin'
                             else (skin(name, 'forgemother') if name == 'cinderfolk' else None)))
        motes(Pt, (x, 64, 0.5), 1.4, 6, col, up=0.35, y_span=2.6, size=(0.07, 0.03))
    warm(Pt)
    env = (env_rift if realm == 'rift' else env_abyss)(fog_near=200, fog_far=600, shadow_radius=24, shadow_center=(0, 64, 0))
    eye, tgt, fov = np.array([0.0, 66.3, 12.0]), np.array([0.0, 65.1, 0.0]), 32
    img = st.render(eye, tgt, meshes, env, Pt, fov=fov, t=1.0)
    from render import look_at, perspective
    VP = perspective(fov, W / H, 0.1, 1000) @ look_at(eye, tgt)
    labels = {'riftkin': 'Riftkin (folk)', 'shardback': 'Shardback', 'blinkhound': 'Blinkhound', 'obelith': 'Obelith',
              'driftray': 'Driftray (neutral)', 'cinderfolk': 'Cinderfolk (folk)', 'slagback': 'Slagback',
              'scorch_skink': 'Scorch Skink', 'ash_shade': 'Ash Shade (storms)', 'pyremoth': 'Pyremoth'}
    im = Image.fromarray(img)
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(P.FONT_SUB, int(24 * W / 1280))
    try:
        f.set_variation_by_axes([700])
    except Exception:
        pass
    for name, x in zip(order, xs):
        q = VP @ np.array([x, 64.0, 0.5, 1.0])
        sx, sy = (q[0] / q[3] * 0.5 + 0.5) * W, H - 44 * H / 540
        lab = labels[name]
        tw = d.textlength(lab, font=f)
        c = (232, 210, 255) if realm == 'rift' else (255, 214, 176)
        d.text((sx - tw / 2 + 2, sy + 2), lab, font=f, fill=(0, 0, 0))
        d.text((sx - tw / 2, sy), lab, font=f, fill=c)
    title = 'THE SHATTERED RIFT' if realm == 'rift' else 'THE EMBER ABYSS'
    return caption(np.asarray(im), title, None, y=0.2, size=44, **(RIFT_CAP if realm == 'rift' else ABYSS_CAP))


def still_mobs(W=1920, H=1080):
    top = lineup_panel(W, H // 2, 'rift')
    bot = lineup_panel(W, H // 2, 'abyss')
    return save(np.concatenate([top, bot], 0), 'mobs_rift_abyss.png')


STILLS = {'rift': still_rift, 'veilhaven': still_veilhaven, 'spirehold': still_spirehold, 'galleon': still_galleon,
          'riftways': still_rift_ways, 'abyss': still_abyss, 'kilnreach': still_kilnreach, 'dravkhar': still_dravkhar,
          'sea': still_sea, 'abyssways': still_abyss_ways, 'mobs': still_mobs}


# ---------------------------------------------------------------- the tours (about 30 s each)
VW, VH, FPS = 1280, 720, 30
STEP = int(os.environ.get('R3_STEP', '1'))     # R3_STEP=15: a quick look (every 15th frame, no video)
FRAMES = os.path.join(P.PREVIEW, 'frames_r3')


def ss(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def lerp(a, b, u):
    return np.array(a, float) + (np.array(b, float) - np.array(a, float)) * u


def title_a(t, t0, t1, fade=0.5):
    return ss((t - t0) / fade) * (1 - ss((t - t1) / fade))


def tour_rift():
    st = Stage(VW, VH, ['rift_arrival', 'veilhaven', 'spirehold', 'rift_galleon'], RIFT_DECOR)
    Wv, Mv = site('veilhaven')
    folk = Mv.folk[:10]
    skins = {'elder': 'rl_riftkin_elder', 'weaver': 'rl_riftkin_weaver', 'lanternkeeper': 'rl_riftkin_lanternkeeper'}
    Pt = scene.Particles()
    shots = []
    dt = 1 / FPS
    current = arc_pts((-65.5, 82, 8.5), (-300.5, 74, 0.5), 30, 200)

    def s1(t, u):   # the arrival ring at dawn, the updraft and the gate
        eye = lerp((-90, 140, 110), (-40, 112, 60), ss(u))
        tgt = lerp((40, 80, -30), (0, 92, -40), ss(u))
        column(Pt, (0.5, 81, -43.5), 111, LILAC, n=2, rings=1 if rng.random() < 0.12 else 0)
        motes(Pt, (0, 81, 0), 60, 4, VIOLET, y_span=26)
        m = [st.mob('driftray', (40 - 20 * u, 104, -60 + 10 * u), -60, t, moving=1)]
        return eye, tgt, m, caption_args(t, 0.6, 4.6, 'THE SHATTERED RIFT', 'bigger isles  ·  updrafts  ·  ender currents')

    def s2(t, u):   # Veilhaven
        eye = lerp((170, 102, -30), (196, 92, -58), ss(u))
        tgt = (226, 82, -100)
        motes(Pt, (224.5, 80, -95.5), 6, 2, LILAC, y_span=12)
        m = []
        for i, (x, y, z, role) in enumerate(folk):
            g = st.ground(x + 0.5, z + 0.5, y + 6)
            talk = (i % 4 == 1) and (t % 2.0) < 0.8
            m.append(st.mob('riftkin', (x + 0.5, g, z + 0.5), yaw_to((x, 0, z), eye), t + i, act='attack' if talk else None,
                            at=t % 2.0, skin=skins.get(role, 'rl_riftkin_riftkin')))
        return eye, tgt, m, caption_args(t, 0.4, 5.2, 'VEILHAVEN', 'the Riftkin village: trades, lore, a ward against monsters')

    def s3(t, u):   # an ender current from the west gate to Spirehold
        k = min(len(current) - 2, int(ss(u) * (len(current) - 2)))
        p, q = current[k], current[k + 1]
        eye = p + np.array([0, 3.0, 0]) - (q - p) / (np.linalg.norm(q - p) + 1e-6) * 6
        tgt = p + (q - p) / (np.linalg.norm(q - p) + 1e-6) * 30
        d = (q - p) / (np.linalg.norm(q - p) + 1e-6)
        for j in range(3):
            Pt.emit(tuple(p + d * rng.uniform(4, 9) + rng.normal(0, 0.8, 3)), (0, 0, 0), 0.5, 0.12, 0.04, CYAN, CYAN[:3] + (0,),
                    kind=1)
        streak(Pt, current[k + 4:k + 40:4], CYAN, size=0.3)
        return eye, tgt, [], caption_args(t, 0.3, 4.0, 'ENDER CURRENT', 'stand in a gate to be carried to the next isle')

    def s4(t, u):   # Spirehold, its lifts and the Obeliths
        eye = lerp((-250, 130, 110), (-290, 112, 70), ss(u))
        tgt = (-352, 100, 0)
        m = []
        for i, (x, y, z) in enumerate(((-338, 77, -14), (-366, 77, 12), (-322, 78, 0))):
            att = i == 0 and 1.5 < t < 2.5
            m.append(st.mob('obelith', (x + 0.5, y + 0.6, z + 0.5), 90 * i + t * 20, t + i, act='attack' if att else None, at=t - 1.5))
        if 2.4 < t < 2.45:
            burst(Pt, (-337.5, 80, -13.5), VIOLET, n=40)
        Wd, M = site('spirehold')
        for v in RW.vent_centres(Wd)[:4]:
            column(Pt, (v[0] + 0.5, v[1], v[2] + 0.5), v[4], LILAC, n=2, rings=1 if rng.random() < 0.08 else 0)
        return eye, tgt, m, caption_args(t, 0.4, 5.0, 'SPIREHOLD', 'purpur spires, lifts, Obelith sentinels and a vault')

    def s5(t, u):   # the Void Galleon with Driftrays, then a Blinkhound blinks
        eye = lerp((-300, 150, 116), (-318, 138, 128), ss(u))
        tgt = (-352, 124, 165)
        m = [st.mob('driftray', (-372 + 6 * u, 128, 140 + 8 * u), 120, t, moving=1),
             st.mob('driftray', (-332 - 4 * u, 134, 176 - 6 * u), -60, t + 0.6, moving=1)]
        motes(Pt, (-352, 110, 160), 30, 3, VIOLET, y_span=40)
        return eye, tgt, m, caption_args(t, 0.4, 5.4, 'THE VOID GALLEON', 'a treasure hold beneath the deck')

    def s6(t, u):   # the creatures of the isles
        g = st.ground(10.5, 14.5)
        eye = lerp((15, g + 2.4, 19.5), (13.8, g + 1.9, 18), ss(u))    # close enough that the creatures read
        tgt = (9.8, g + 0.7, 15)
        m = [st.mob('shardback', (10.5, g, 14.5), 35, t, act='special' if 1.0 < t < 2.2 else None, at=t - 1.0)]
        hx, hz = (7.0, 16.5) if t < 2.6 else (12.5, 12.5)
        m.append(st.mob('blinkhound', (hx, st.ground(hx, hz), hz), 60 if t < 2.6 else 200, t, moving=0.6))
        if 2.55 < t < 2.6:
            burst(Pt, (7.0, g + 0.6, 16.5), CYAN, n=40)
            burst(Pt, (12.5, g + 0.6, 12.5), CYAN, n=40)
        if 1.7 < t < 1.74:
            for k in range(5):
                Pt.emit((10.5, g + 2.0, 14.5), (rng.uniform(-3, 3), 4, rng.uniform(2, 6)), 1.0, 0.3, 0.12, LILAC, LILAC[:3] + (0,),
                        kind=0, grav=-9)
        return eye, tgt, m, caption_args(t, 0.3, 4.4, 'SHARDBACK  ·  BLINKHOUND', 'not too many, never in arenas or towns')

    shots = [(s1, 5.4, 'r1'), (s2, 5.6, 'r2'), (s3, 4.6, 'r3'), (s4, 5.4, 'r4'), (s5, 5.6, 'r5'), (s6, 4.8, 'r6')]
    return st, Pt, shots, env_rift(), RIFT_CAP


def tour_abyss():
    st = Stage(VW, VH, ['abyss_arrival', 'kilnreach', 'dravkhar', 'molten_sea'], ABYSS_DECOR)
    Wk, Mk = site('kilnreach')
    folk = Mk.folk[:12]
    skins = {'forgemother': 'rl_cinderfolk_forgemother', 'quenchwarden': 'rl_cinderfolk_quenchwarden',
             'ashsmith': 'rl_cinderfolk_ashsmith'}
    Pt = scene.Particles()
    cat = arc_pts((-61.5, 84, 12.5), (-177.5, 78, 92.5), 34, 160)
    bridge = (np.array([-259, 69, -124]), np.array([-279, 69, -146]))
    state = {'bridge': 0, 'cells': {}}
    dt = 1 / FPS

    def s1(t, u):
        eye = lerp((70, 130, -80), (30, 112, -40), ss(u))
        tgt = lerp((-100, 70, 60), (-60, 80, 20), ss(u))
        embers(Pt, (0, 78, 0), 80, 6, y_span=30)
        m = [st.mob('pyremoth', (-20 + 3 * math.sin(t), 96, 30), 40, t, moving=1)]
        return eye, tgt, m, caption_args(t, 0.6, 4.6, 'THE EMBER ABYSS', 'basalt plateaus  ·  geysers  ·  ash storms')

    def s2(t, u):   # a geyser catapult: rumble, then the throw
        if t < 1.2:
            eye, tgt = np.array([-46.0, 90.0, -6.0]), np.array([-61.5, 84.0, 12.5])
            if rng.random() < 0.7:
                Pt.emit((-61.5 + rng.uniform(-1.5, 1.5), 81.3, 12.5 + rng.uniform(-1.5, 1.5)), (0, 0.6, 0), 0.6, 0.3, 0.1, EMBER,
                        EMBER[:3] + (0,), kind=1, n=4)
            return eye, tgt, [], caption_args(t, 0.2, 3.8, 'GEYSER CATAPULT', 'it rumbles, then throws you to the next plateau')
        if t - dt < 1.2:
            column(Pt, (-61.5, 81, 12.5), 100, FLAME, n=80)
            ring(Pt, (-61.5, 81.2, 12.5), 3.0, FLAME)
        k = min(len(cat) - 2, int(ss((t - 1.2) / (u_len := 3.2)) * (len(cat) - 2)))
        p, q = cat[k], cat[k + 1]
        fwd = (q - p) / (np.linalg.norm(q - p) + 1e-6)
        side = np.cross(fwd, (0, 1, 0))
        side = side / (np.linalg.norm(side) + 1e-6)
        eye = p + side * 9 + np.array([0, 3.5, 0]) - fwd * 5    # a chase camera off to the side, never inside the trail
        tgt = p + fwd * 8
        streak(Pt, [p], FLAME, size=0.35)                         # the rider's fiery trail
        return eye, tgt, [], caption_args(t, 0.2, 3.8, 'GEYSER CATAPULT', 'it rumbles, then throws you to the next plateau')

    def s3(t, u):
        eye = lerp((-262, 100, 140), (-246, 92, 126), ss(u))
        tgt = (-222, 78, 92)
        embers(Pt, (-224, 77, 96), 40, 4, y_span=14)
        m = []
        for i, (x, y, z, role) in enumerate(folk):
            g = st.ground(x + 0.5, z + 0.5, y + 6)
            hammer = (i % 3 == 0) and (t % 1.6) < 0.8
            m.append(st.mob('cinderfolk', (x + 0.5, g, z + 0.5), yaw_to((x, 0, z), eye), t + i, act='attack' if hammer else None,
                            at=t % 1.6, skin=skins.get(role, 'rl_cinderfolk_cinderfolk')))
            if hammer and abs((t % 1.6) - 0.3) < dt:
                burst(Pt, (x + 0.5, g + 1.2, z - 0.5), FLAME, n=10, speed=4, size=0.18)
        return eye, tgt, m, caption_args(t, 0.4, 5.2, 'KILNREACH', 'the Cinderfolk village: forges, trades and a quench well')

    def s4(t, u):
        eye = lerp((90, 116, 230), (70, 104, 250), ss(u))
        tgt = (30, 86, 312)
        g = st.ground(32.5, 290.5, 80)
        sl = 1.2 < t < 2.6
        m = [st.mob('slagback', (32.5, g, 290.5), 180, t, act='special' if sl else None, at=t - 1.2),
             st.mob('slagback', (12.5, st.ground(12.5, 300.5, 80), 300.5), 160, t + 1),
             st.mob('scorch_skink', (44, st.ground(44, 288, 80), 288), 200, t, act='special' if 3.0 < t < 3.9 else None, at=t - 3.0)]
        if abs(t - 1.95) < dt:
            ring(Pt, (32.5, g + 0.2, 290.5), 4.5, FLAME, life=0.8)
            burst(Pt, (32.5, g + 0.5, 288.5), FLAME, n=40)
        if abs(t - 3.45) < dt:
            for k in range(6):
                Pt.emit((44, st.ground(44, 288, 80) + 0.6, 287), (rng.uniform(-1, 1), 5, -7), 1.2, 0.5, 0.25, FLAME, EMBER[:3] + (0,),
                        kind=0, grav=-10)
        embers(Pt, (32, 75, 320), 50, 5, y_span=40)
        return eye, tgt, m, caption_args(t, 0.4, 5.2, 'DRAVKHAR', 'the forge-fortress: Slagbacks guard it, Skinks spit fire')

    def s5(t, u):   # the Molten Sea: a bridge grows
        eye = lerp((-306, 92, -98), (-298, 86, -106), ss(u))
        tgt = (-264, 70, -146)
        n = int(np.linalg.norm(bridge[1] - bridge[0]))
        want = int(min(1.0, max(0.0, (t - 0.8) / 2.2)) * n)
        if want > state['bridge']:
            for i in range(state['bridge'], want):
                q = bridge[0] + (bridge[1] - bridge[0]) * i / n
                for dx in (-1, 0, 1):
                    state['cells'][(int(q[0]) + dx, 69, int(q[2]))] = 'obsidian'
                burst(Pt, (q[0], 70, q[2]), FLAME, n=5, speed=3, size=0.2)
            state['bridge'] = want
        cells = {k: (v if i < len(state['cells']) - 9 else 'crying_obsidian') for i, (k, v) in enumerate(state['cells'].items())}
        embers(Pt, (-256, 69, -150), 60, 6, y_span=12)
        m = [st.mob('pyremoth', (-282 + 2 * math.sin(t), 82, -122), 130, t, moving=1)]
        if cells:
            m.append(voxel_meshes(cells, st.idx)[0])
        return eye, tgt, m, caption_args(t, 0.4, 5.2, 'THE MOLTEN SEA', 'step on a rune: an obsidian bridge grows over the lava')

    def s6(t, u):   # the ash storm rolls in, Ash Shades rise
        k = ss(u * 1.4)
        st_env = env_storm(k)
        eye = lerp((-10, 96, -40), (-20, 92, -24), ss(u))
        tgt = (-50, 86, 24)
        ash(Pt, (-30, 80, 0), 40, int(10 + 40 * k), y_span=30)
        m = []
        if t > 1.6:
            for i, (x, z) in enumerate(((-40, 30), (-48, 24), (-34, 20))):
                g = st.ground(x, z)
                rise = min(1.0, (t - 1.6 - i * 0.4) / 0.8)
                if rise > 0:
                    m.append(st.mob('ash_shade', (x, g - 2.2 + 2.6 * rise, z), 140, t, act='attack' if t > 3.6 and i == 1 else None,
                                    at=t - 3.6))
                    motes(Pt, (x, g + 1, z), 1.0, 2, ASH, up=0.5, y_span=2.4)
        return eye, tgt, m, caption_args(t, 0.4, 5.2, 'ASH STORM', 'heat rises in the open: take cover, drink a tonic, find water'), st_env

    shots = [(s1, 5.0, 'a1'), (s2, 4.4, 'a2'), (s3, 5.4, 'a3'), (s4, 5.4, 'a4'), (s5, 5.2, 'a5'), (s6, 5.4, 'a6')]
    return st, Pt, shots, env_abyss(), ABYSS_CAP


def caption_args(t, t0, t1, title, sub):
    return (title_a(t, t0, t1), title, sub)


SOUND = {
    'r1': [(0.0, 'realm_ambient', 0.5, 5.4), (0.4, 'rl_updraft', 0.6), (2.0, 'rl_ray_call', 0.5)],
    'r2': [(0.0, 'realm_ambient', 0.35, 5.6), (0.3, 'rl_ward', 0.5), (0.9, 'rl_riftkin_1', 0.7), (2.9, 'rl_riftkin_2', 0.6),
           (4.4, 'rl_riftkin_1', 0.5, None, 1.1)],
    'r3': [(0.0, 'rl_current', 0.9), (0.0, 'glide_wind', 0.5, 4.6), (2.2, 'rl_current', 0.4, None, 1.2)],
    'r4': [(0.0, 'realm_ambient', 0.35, 5.4), (0.3, 'rl_obelith_hum', 0.6), (1.5, 'rl_obelith_bolt', 0.8), (2.4, 'rift_zap', 0.4)],
    'r5': [(0.0, 'realm_ambient', 0.35, 5.6), (0.5, 'rl_ray_call', 0.6), (3.0, 'rl_ray_call', 0.45, None, 0.9)],
    'r6': [(0.0, 'realm_ambient', 0.3, 4.8), (0.2, 'rl_shardback_idle', 0.6), (1.0, 'rl_shard_volley', 0.9), (2.55, 'rl_blink', 0.9),
           (3.1, 'rl_hound_growl', 0.6)],
    'a1': [(0.0, 'realm_ambient', 0.5, 5.0), (1.0, 'rl_moth_flutter', 0.5), (3.0, 'rl_skink_idle', 0.4)],
    'a2': [(0.0, 'rl_geyser_rumble', 0.9), (1.2, 'rl_geyser_blast', 1.0), (1.4, 'glide_wind', 0.5, 4.4)],
    'a3': [(0.0, 'realm_ambient', 0.35, 5.4), (0.3, 'rl_cinderfolk_1', 0.7), (2.6, 'rl_cinderfolk_2', 0.6)],
    'a4': [(0.0, 'realm_ambient', 0.35, 5.4), (0.4, 'rl_slag_idle', 0.7), (1.95, 'rl_slag_slam', 1.0), (1.95, 'quake', 0.5, None, 0.8),
           (3.4, 'rl_skink_spit', 0.9)],
    'a5': [(0.0, 'realm_ambient', 0.35, 5.2), (0.8, 'rl_bridge_form', 1.0), (2.6, 'rl_moth_flutter', 0.4)],
    'a6': [(0.0, 'rl_ash_storm', 0.9, 5.4), (1.8, 'rl_shade_wail', 0.7), (3.6, 'rl_shade_wail', 0.6, None, 0.9)],
}


def tour(realm):
    import make_trailer as MT
    st, Pt, shots, env0, capk = (tour_rift if realm == 'rift' else tour_abyss)()
    out = os.path.join(FRAMES, realm)
    shutil.rmtree(out, ignore_errors=True)
    os.makedirs(out)
    seq, audio = [], []
    for fn, dur, seg in shots:
        n = int(round(dur * FPS))
        Pt.p = []
        for _ in range(10):                              # pre-roll the effects
            fn(0.0, 0.0)
            Pt.step(1 / FPS)
        for i in range(n):
            t = i / FPS
            res = fn(t, i / max(1, n - 1))
            eye, tgt, meshes, (a, title, sub) = res[:4]
            env = res[4] if len(res) > 4 else env0
            if i % 15 == 0:
                lamp_glow(Pt, st, near=tuple(eye), r=160, life=0.5)
            Pt.step(1 / FPS)
            if i % STEP:
                continue
            img = st.render(eye, tgt, meshes, env, Pt, fov=60, t=t)
            fade = min(1.0, t / 0.25, (dur - t) / 0.25)
            img = (img.astype(np.float32) * max(0.0, fade)).astype(np.uint8)
            img = caption(img, title, sub, a, y=0.86, size=70, **capk)
            f = os.path.join(out, f'f{len(seq):05d}.png')
            Image.fromarray(img).save(f, compress_level=1)
            seq.append(f)
        sounds = [s for s in SOUND.get(seg, []) if s[2] > 0]
        audio.append(MT.mix_segment(n, sounds))
        print(realm, seg, len(seq), flush=True)
    if STEP > 1:
        print('quick look:', out)
        return
    a = np.concatenate(audio)
    f = int(0.5 * MT.SR)
    a[-f:] *= np.linspace(1, 0, f)[:, None]
    a = np.tanh(a * 1.1) * 0.95
    wav = os.path.join(out, 'mix.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(MT.SR)
        w.writeframes((a * 32767).astype(np.int16).tobytes())
    mp4 = os.path.join(P.PREVIEW, f'realm_{realm}_tour.mp4')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', str(FPS), '-i', os.path.join(out, 'f%05d.png'), '-i', wav,
                    '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k',
                    '-movflags', '+faststart', '-shortest', mp4], check=True)
    shutil.rmtree(out)
    print(mp4, f'{len(seq) / FPS:.1f}s')


if __name__ == '__main__':
    random.seed(4)
    os.makedirs(P.PREVIEW, exist_ok=True)
    args = sys.argv[1:]
    if args[:1] == ['video']:
        for r in args[1:] or ['rift', 'abyss']:
            tour(r)
    else:
        for k in args or list(STILLS):
            STILLS[k]()
