"""Realm preview stills: the Shattered Rift and the Ember Abyss, rendered from the real
structures that ship in the pack (gen_world), with the real block textures, under each
realm's own sky, with its boss in the scene.

  python3 realm_shots.py            -> preview/realm_*.png
"""
import os, sys, math, random, numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
import gen_world, hydra_model, paint, anims, scene, fx, stills
from geo import bone_matrices, to3
from molang import pose_from_anims
from render import Renderer, model_mesh, world_matrix

TEXDIR = os.path.join(P.ROOT, 'assets_src', 'textures', 'blocks')
GLOW = {'rift_crystal_block': 0.55, 'ember_crystal_block': 0.6, 'magma_vent': 0.55, 'molten_crust': 0.45,
        'ember_crystal_ore': 0.25, 'chiseled_voidstone': 0.15, 'crying_obsidian': 0.3, 'pearlescent_froglight': 0.6,
        'amethyst_block': 0.08, 'magenta_stained_glass': 0.35}
TRANSLUCENT = {'rift_cloud', 'storm_cloud', 'ash_cloud', 'rift_portal', 'cinder_portal', 'magenta_stained_glass',
               'purple_stained_glass'}
SEE_THROUGH = TRANSLUCENT | {'riftwood_leaves'}
FACES = [((0, 1, 0), 'up'), ((0, -1, 0), 'down'), ((1, 0, 0), 'side'), ((-1, 0, 0), 'side'),
         ((0, 0, 1), 'side'), ((0, 0, -1), 'side')]


# ---------------------------------------------------------------- vanilla blocks the Throne is built from
# (pixel look-alikes painted here: the game draws its own textures for these)
def _vanilla_tile(name, seed):
    r = np.random.default_rng(seed)
    n = r.random((16, 16))
    yy, xx = np.mgrid[0:16, 0:16]

    def base(col, var):
        return np.array(col, float)[None, None, :] * (1 - var / 2 + var * n)[..., None]
    if name in ('obsidian', 'crying_obsidian'):
        t = base((22, 15, 34), 0.55)
        streak = (np.abs(((xx + yy * 0.6 + r.integers(0, 16)) % 9) - 4) < 0.6) & (r.random((16, 16)) < 0.5)
        t[streak] = (54, 36, 86)
        if name == 'crying_obsidian':
            tears = np.zeros((16, 16), bool)
            for _ in range(7):
                x0, y0 = r.integers(0, 16), r.integers(0, 12)
                tears[y0:y0 + r.integers(2, 5), x0] = True
            t[tears] = (164, 64, 236)
            t[tears & (r.random((16, 16)) < 0.4)] = (230, 150, 255)
    elif name == 'purpur_block':
        t = base((168, 122, 168), 0.12)
        t[(xx % 8 == 7) | (yy % 8 == 7)] *= 0.78
        t[(xx % 8 == 0) | (yy % 8 == 0)] *= 1.08
    elif name == 'end_stone':
        t = base((219, 222, 158), 0.14)
        t[r.random((16, 16)) < 0.16] = (186, 188, 128)
        t[r.random((16, 16)) < 0.05] = (160, 160, 104)
    elif name == 'end_bricks':
        t = base((222, 226, 164), 0.1)
        mort = (yy % 8 == 7) | ((xx + (yy // 8) * 8) % 16 == 15)
        t[mort] = (178, 180, 124)
    elif name == 'amethyst_block':
        t = base((134, 96, 194), 0.18)
        t[((xx + yy) % 5 == 0)] = (174, 130, 230)
        t[((xx - yy) % 7 == 0)] = (104, 72, 158)
    elif name == 'pearlescent_froglight':
        t = base((240, 214, 236), 0.1)
        t[(xx % 15 == 0) | (yy % 15 == 0)] = (206, 160, 214)
    elif name in ('magenta_stained_glass', 'purple_stained_glass'):
        t = base((186, 80, 220) if name.startswith('magenta') else (126, 62, 178), 0.06)
    elif name == 'blackstone':
        t = base((42, 36, 46), 0.4)
    elif name == 'polished_blackstone_bricks':
        t = base((50, 44, 54), 0.18)
        mort = (yy % 8 == 7) | ((xx + (yy // 8) * 8) % 16 == 15)
        t[mort] = (28, 24, 30)
    else:
        t = base((128, 128, 128), 0.3)
    a = np.full((16, 16, 1), 255.0)
    if 'glass' in name:
        a[:] = 110
        a[0, :] = a[-1, :] = a[:, 0] = a[:, -1] = 210
    return np.concatenate([np.clip(t, 0, 255), a], -1).astype(np.uint8)


def face_tex(block, face):
    if block not in gen_world.BLOCKS:
        return block                               # a vanilla block: one texture on every face
    t = gen_world.BLOCKS[block]['tex']
    if isinstance(t, str):
        return t
    return t.get(face, t['*']) if face in ('up', 'down') else t['*']


VANILLA = ('obsidian', 'crying_obsidian', 'purpur_block', 'end_stone', 'end_bricks', 'amethyst_block',
           'pearlescent_froglight', 'magenta_stained_glass', 'purple_stained_glass', 'blackstone',
           'polished_blackstone_bricks')


def atlases():
    """three 256x256 atlases: opaque (slot 1), emissive (slot 3), translucent (slot 4)"""
    names = sorted({face_tex(b, f) for b in gen_world.BLOCKS for _, f in FACES} | set(VANILLA))
    idx = {n: ((i % 16) * 16, (i // 16) * 16) for i, n in enumerate(names)}
    op = np.zeros((256, 256, 4), np.uint8)
    em = np.zeros((256, 256, 4), np.uint8)
    tr = np.zeros((256, 256, 4), np.uint8)
    for k, (n, (x, y)) in enumerate(idx.items()):
        f = os.path.join(TEXDIR, n + '.png')
        im = (np.array(Image.open(f).convert('RGBA'))[:16, :16] if os.path.exists(f) else _vanilla_tile(n, 300 + k))
        op[y:y + 16, x:x + 16] = im
        lum = im[..., :3].astype(float).mean(-1) / 255.0
        g = GLOW.get(n, 0.0)
        e = im.copy()
        e[..., 3] = (255 * (1 - np.clip(g * (0.5 + lum), 0, 1))).astype(np.uint8)   # alpha = 1 - glow
        em[y:y + 16, x:x + 16] = e
        t = im.copy()
        t[..., 3] = (im[..., 3].astype(float) * 0.85).astype(np.uint8)
        tr[y:y + 16, x:x + 16] = t
    return [Image.fromarray(a) for a in (op, em, tr)], idx


def voxel_meshes(blocks, idx):
    """blocks: dict (x,y,z)->custom block name. Returns (solid mesh, translucent mesh)."""
    out = {False: ([], [], [], []), True: ([], [], [], [])}
    for (x, y, z), name in blocks.items():
        see = name in TRANSLUCENT
        for (dx, dy, dz), face in FACES:
            nb = blocks.get((x + dx, y + dy, z + dz))
            if nb is not None and (nb not in SEE_THROUGH or nb == name):
                continue
            u0, v0 = idx[face_tex(name, face)]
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
            T.append(4 if see else (3 if name in GLOW else 1))
    res = []
    for see in (False, True):
        Pq, UV, N, T = out[see]
        if not Pq:
            res.append(None)
            continue
        Pq = np.array(Pq, float)
        UV = np.array(UV, float) / 256.0
        ii = [0, 1, 2, 0, 2, 3]
        pos = Pq[:, ii, :].reshape(-1, 3)
        uv = UV[:, ii, :].reshape(-1, 2)
        nrm = np.repeat(np.array(N, float), 6, axis=0)
        tid = np.repeat(np.array(T, float), 6)[:, None]
        res.append(np.hstack([pos, nrm, uv, tid]).astype('f4'))
    return res


def place(world_blocks, grid, origin):
    ox, oy, oz = origin
    for (x, y, z), n in grid.b.items():
        world_blocks[(ox + x, oy + y, oz + z)] = n.split('[')[0].split(':')[-1]


def top_at(blocks, x, z, y0=200):
    for y in range(y0, 0, -1):
        n = blocks.get((x, y, z))
        if n is not None and n not in TRANSLUCENT:
            return y + 1
    return 0


def env_rift():
    # violet End night with an Aether-bright horizon and soft pink cloud banks
    return dict(sun=(0.45, 0.8, 0.35), sun_col=(1.15, 1.05, 1.2), amb_top=(0.55, 0.48, 0.70), amb_bot=(0.28, 0.22, 0.36),
                fog_col=(0.44, 0.31, 0.72), fog_near=150, fog_far=560, sky_top=(0.07, 0.02, 0.17),
                sky_hor=(0.64, 0.44, 0.94), sky_bot=(0.30, 0.18, 0.46), stars=0.8, rim=(0.6, 0.38, 0.9),
                shadow_radius=110, vignette=0.42, grade=(1.02, 0.98, 1.06), glow_gain=1.4, sun_disc=(0.9, 0.7, 1.1),
                clouds=0.5, cloud_col=(0.95, 0.80, 0.98), rift_dir=(-0.35, 0.55, 0.75), rift_amt=0.9)


def env_abyss():
    # smouldering crimson sky over the ash: Nether heat, End void
    return dict(sun=(-0.4, 0.65, 0.55), sun_col=(1.35, 0.72, 0.45), amb_top=(0.50, 0.28, 0.24), amb_bot=(0.30, 0.12, 0.08),
                fog_col=(0.42, 0.11, 0.05), fog_near=80, fog_far=330, sky_top=(0.12, 0.02, 0.02),
                sky_hor=(0.68, 0.18, 0.06), sky_bot=(0.20, 0.04, 0.02), stars=0.15, rim=(0.85, 0.35, 0.12),
                shadow_radius=110, vignette=0.5, grade=(1.08, 0.96, 0.9), glow_gain=1.6, sun_disc=(1.6, 0.6, 0.2),
                clouds=0.65, cloud_col=(0.30, 0.20, 0.18), plight_col=(1.6, 0.6, 0.2), plight_rad=40)


class Shot:
    def __init__(self, W, H, palette):
        self.R = Renderer(W, H)
        (op, em, tr), self.idx = atlases()
        self.R.load_texture(1, op)
        self.R.load_texture(3, em)
        self.R.load_texture(4, tr)
        self.M = hydra_model.build()
        self.M.pack()
        self.tex = paint.paint_model(self.M, (1, 2, 3), palette=palette)
        self.A = anims.build_all()
        self.blocks = {}

    def build(self):
        solid, see = voxel_meshes(self.blocks, self.idx)
        if solid is not None:
            self.R.add_static(solid)
        if see is not None:
            self.R.add_translucent(see)

    def hydra(self, pos, yaw, weighted, lt, scale, phase=1):
        self.R.load_texture(0, self.tex[phase])
        lst = [(self.A['base'], lt)] + [(self.A[n], t) for n, t, w in weighted]
        ws = [1.0] + [w for n, t, w in weighted]
        pose = pose_from_anims(lst, {'Q': {'life_time': lt}}, ws)
        mats = bone_matrices(self.M, pose)
        Wm = world_matrix(np.array(pos, float), yaw, scale)
        mouths = {}
        for s in ('l', 'c', 'r'):
            loc = self.M.bones[f'head_{s}'].locators[f'mouth_{s}']
            mouths[s] = (Wm @ (mats[f'head_{s}'] @ np.r_[to3(loc), 1.0]))[:3]
        return model_mesh(self.M, mats, Wm, 0), mouths


def yaw_to(src, dst):
    return math.degrees(math.atan2(-(dst[0] - src[0]), -(dst[2] - src[2])))


THRONE_TILES = (('rift_throne_nw', (-64, 52, 196)), ('rift_throne_ne', (0, 52, 196)),
                ('rift_throne_sw', (-64, 52, 260)), ('rift_throne_se', (0, 52, 260)))   # lib.js SITES.riftThrone.tiles
RIFT_SCATTER = (('rift_isle_3', (92, 58, 300)), ('rift_isle_2', (-150, 52, 236)), ('rift_isle_1', (-96, 92, 368)),
                ('rift_isle_0', (100, 104, 170)), ('rift_isle_4', (-118, 84, 148)), ('rift_isle_2', (126, 70, 118)),
                ('rift_cloud_2', (-44, 134, 346)), ('rift_cloud_1', (64, 140, 214)), ('rift_cloud_0', (-110, 122, 200)),
                ('rift_cloud_1', (-20, 128, 130)), ('rift_cloud_2', (96, 150, 356)), ('rift_cloud_0', (140, 112, 260)))


def throne_scene(sh, scatter=True):
    """the Throne of Vorthanax (four 64-block tiles) at its real coordinates, with isles and cloud banks around it"""
    R = gen_world.build_rift_structures()
    for name, o in THRONE_TILES:
        place(sh.blocks, R[name], o)
    if scatter:
        for name, o in RIFT_SCATTER:
            place(sh.blocks, R[name], o)
    sh.build()
    return top_at(sh.blocks, 3, 266)


def caldera_scene(sh):
    """the Caldera of the Ember Abyss at its real coordinates, with ash clouds and isles"""
    A = gen_world.build_abyss_structures()
    place(sh.blocks, A['abyss_caldera'], (-32, 61, -272))
    for name, o in (('abyss_isle_2', (44, 50, -230)), ('abyss_isle_1', (-104, 58, -250)), ('abyss_isle_3', (-70, 74, -330)),
                    ('abyss_isle_0', (60, 88, -320)), ('abyss_cloud_1', (-40, 110, -300)), ('abyss_cloud_0', (30, 118, -250)),
                    ('abyss_cloud_1', (-80, 104, -200)), ('abyss_isle_2', (-20, 40, -370))):
        place(sh.blocks, A[name], o)
    sh.build()
    return top_at(sh.blocks, 0, -248)


def rift_shot(out, W=1920, H=1080):
    """the Throne of Vorthanax: drawn by vx_video.py with Vorthanax's own effects (a void sweep)"""
    import vx_video
    return vx_video.realm_still(out, W, H)


def rift_vista(out, W=1920, H=1080):
    """the arrival isle and its gateway, seen across a translucent cloud bank"""
    sh = Shot(W, H, 'void')
    R = gen_world.build_rift_structures()
    place(sh.blocks, R['rift_arrival'], (-24, 56, -24))
    for name, o in (('rift_cloud_2', (-30, 76, -70)), ('rift_cloud_1', (12, 82, -64)), ('rift_isle_1', (60, 70, 20)),
                    ('rift_isle_3', (-110, 40, 10)), ('rift_isle_0', (30, 100, 70)), ('rift_isle_4', (-60, 96, 80)),
                    ('rift_cloud_0', (-50, 120, 40)), ('rift_cloud_2', (40, 132, -10))):
        place(sh.blocks, R[name], o)
    sh.build()
    Pt = scene.Particles()
    for i in range(60):
        Pt.emit((random.uniform(-30, 30), 81 + random.uniform(0, 20), random.uniform(-30, 30)), (0, 0.3, 0), 6, 0.3, 0.2,
                (1.4, 1.0, 1.8, 1), (0.6, 0.3, 1.0, 0), kind=1)
    Pt.step(0.2)
    # no boss in this one: the hydra texture slot still needs something
    sh.R.load_texture(0, sh.tex[1])
    img = sh.R.render((-14.0, 92.0, -86.0), (0.0, 84.0, 0.0), None, env_rift(), particles=Pt.array(), fov=55, t=2.0)
    im = stills.overlay(Image.fromarray(img), 'ARRIVAL ISLE', 'Rift Gateway  ·  translucent Rift Cloud platforms', y=0.15, size=84)
    Image.fromarray(im).save(out)
    return out


def abyss_shot(out, W=1920, H=1080):
    sh = Shot(W, H, 'ember')
    floor = caldera_scene(sh)
    hp = (2.0, float(floor), -252.0)
    eye = (-22.0, floor + 21.0, -204.0)
    dyn, mouths = sh.hydra(hp, yaw_to(hp, eye) - 14, [('ground', 0.0, 1.0), ('roar', 0.9, 1.0)], 1.2, 3.6 / 16, 2)
    Pt = scene.Particles()
    for s in ('l', 'c', 'r'):
        fx.breath(Pt, mouths[s], np.array(mouths[s]) + np.array([-6, 4, 20]), kind='hell', n=10, speed=10)
    for i in range(90):   # embers + ash
        Pt.emit((random.uniform(-45, 45), floor + random.uniform(0, 34), random.uniform(-290, -200)), (0, 1.2, 0), 5, 0.3, 0.12,
                (1.8, 0.9, 0.35, 1), (0.8, 0.15, 0.02, 0), kind=1)
    for _ in range(6):
        Pt.step(0.06)
    env = env_abyss()
    env['plight'] = (0.0, floor + 2.0, -238.0)
    img = sh.R.render(eye, (2.0, floor + 14.0, -252.0), dyn, env, particles=Pt.array(), fov=64, t=1.0)
    im = stills.overlay(Image.fromarray(img), 'THE EMBER ABYSS', 'Pyrathrax at the Caldera  ·  sky #5A1208', y=0.84, size=84,
                        color=(255, 150, 70))
    Image.fromarray(im).save(out)
    return out


if __name__ == '__main__':
    random.seed(4)
    os.makedirs(P.PREVIEW, exist_ok=True)
    which = sys.argv[1:] or ['rift', 'vista', 'abyss']
    if 'rift' in which:
        print(rift_shot(os.path.join(P.PREVIEW, 'realm_rift_throne.png')))
    if 'vista' in which:
        print(rift_vista(os.path.join(P.PREVIEW, 'realm_rift_arrival.png')))
    if 'abyss' in which:
        print(abyss_shot(os.path.join(P.PREVIEW, 'realm_abyss_caldera.png')))
