"""Dev preview stills for PYRATHRAX: the rest pose from all sides, a sheet of key poses and the molten breath,
rendered with the shipped model, stage textures, animations and the charge-glow / beam overlay.

  python3 py_look.py rest|poses|beam|stages|all   -> preview/dev/py_*.png
  python3 py_look.py quick OUT.png [anim:t[:charge[:heads[:beam]]] ...]   -> one sheet of the given poses"""
import sys, os, math, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw
import paths as P
import scene
import py_model, py_paint
from geo import bone_matrices, to3
from molang import pose_from_anims
from render import Renderer, model_mesh, world_matrix

SCALE = 2.75
S = SCALE / 16


def env_abyss():
    """the Ember Abyss: a smouldering red-black sky, ash haze, a low dim sun through the smoke"""
    return dict(sun=(0.35, 0.55, -0.6), sun_col=(1.15, 0.78, 0.55), amb_top=(0.42, 0.26, 0.22), amb_bot=(0.20, 0.10, 0.08),
                fog_col=(0.42, 0.16, 0.08), fog_near=70, fog_far=300, sky_top=(0.10, 0.03, 0.03),
                sky_hor=(0.55, 0.20, 0.08), sky_bot=(0.16, 0.06, 0.04), stars=0.0, rim=(0.75, 0.32, 0.16),
                shadow_radius=70, vignette=0.45, grade=(1.04, 0.98, 0.94), glow_gain=1.6, sun_disc=(0.9, 0.45, 0.2),
                clouds=0.45, cloud_col=(0.36, 0.14, 0.08))


def plain_ground(R=64):
    blocks = {}
    r = np.random.default_rng(5)
    for x in range(-R, R + 1):
        for z in range(-R, R + 1):
            if x * x + z * z > R * R:
                continue
            for y in range(-2, 0):
                blocks[(x, y, z)] = 'deepslate' if r.random() > 0.15 else 'obsidian'
    return blocks


def combine(base, glow):
    """one texture for slot 0: the stage texture on top, the glow overlay texture below it"""
    W = max(base.width, glow.width)
    im = Image.new('RGBA', (W, base.height + glow.height), (0, 0, 0, 255))
    im.paste(base, (0, 0))
    im.paste(glow, (0, base.height))
    return im


class PY:
    """model + stage textures + glow overlay (charge glow and the breath beam) + animations, posed into meshes"""

    def __init__(self, anims=True):
        self.M = py_model.build()
        self.M.pack()
        self.tex = py_paint.paint_model(self.M, (1, 2, 3))
        self.tex['dead'] = py_paint.dead_texture(self.tex[3])
        try:
            import gen_pyrathrax
        except ImportError:
            gen_pyrathrax = None
        if gen_pyrathrax is not None:
            self.spec = gen_pyrathrax.spec()
            self.G, self.gtex = gen_pyrathrax.glow_geometry(self.spec, self.M)
            self.vis = gen_pyrathrax.leaf_visibility
        else:
            self.G, self.vis = None, None
            self.gtex = Image.new('RGBA', (64, 64), (0, 0, 0, 255))
        self.A = None
        if anims:
            import py_anims
            self.A = py_anims.build_all(self.M)
        self.atlas = {ph: combine(self.tex[ph], self.gtex) for ph in (1, 2, 3, 'dead')}
        self.AH = self.atlas[1].height

    def pose(self, lst, lt=1.0, still=False):
        if self.A is None:
            return {}
        under = [] if still else [(self.A['base'], lt)]
        return pose_from_anims(under + [(self.A[n], t) for n, t in lst], {'Q': {'life_time': lt}})

    def mesh(self, lst=(), pos=(0, 0, 0), yaw=0.0, lt=1.0, charge=0, heads=0, beam=0, pose=None, still=False):
        pose = self.pose(list(lst), lt, still) if pose is None else pose
        mats = bone_matrices(self.M, pose)
        Wm = world_matrix(np.array(pos, float), yaw, S)
        dyn = model_mesh(self.M, mats, Wm, 0)
        dyn[:, 7] = dyn[:, 7] * self.M.tex_h / self.AH                   # remap v into the combined atlas
        dyn[:, 6] = dyn[:, 6] * self.M.tex_w / self.atlas[1].width
        if (charge > 0 or beam > 0) and self.G is not None:
            hidden = [leaf for leaf in self.vis if not self.vis[leaf](charge, heads, beam)]
            gm = bone_matrices(self.G, pose)
            g = model_mesh(self.G, gm, Wm, 0, hidden=hidden)
            if len(g):
                g[:, 6] = g[:, 6] * self.G.tex_w / self.atlas[1].width
                g[:, 7] = (g[:, 7] * self.G.tex_h + self.M.tex_h) / self.AH
                dyn = np.vstack([dyn, g])

        def at(bone, loc):
            p = self.M.bones[bone].locators[loc] if isinstance(loc, str) else loc
            return (Wm @ (mats[bone] @ np.r_[to3(p), 1.0]))[:3]
        return dyn, at


class Look:
    def __init__(self, W=640, H=400, phase=1, ground=True, anims=True):
        self.R = Renderer(W, H)
        self.py = PY(anims)
        atlas, idx = scene.block_atlas()
        self.R.load_texture(1, atlas)
        if ground:
            self.R.add_static(scene.voxel_mesh(plain_ground(), idx, scene.tex_of))
        self.env = env_abyss()
        self.set_phase(phase)

    def set_phase(self, ph):
        self.R.load_texture(0, self.py.atlas[ph])

    def shot(self, lst, eye, tgt, lt=1.0, charge=0, heads=0, beam=0, fov=50, particles=None, label=None):
        dyn, at = self.py.mesh(lst, lt=lt, charge=charge, heads=heads, beam=beam)
        img = Image.fromarray(self.R.render(eye, tgt, dyn, self.env, particles=particles, fov=fov, t=lt))
        if label:
            ImageDraw.Draw(img).text((8, 6), label, fill=(255, 255, 255))
        return img


def sheet(imgs, cols, out):
    W, H = imgs[0].size
    rows = (len(imgs) + cols - 1) // cols
    Sh = Image.new('RGB', (W * cols, H * rows))
    for i, im in enumerate(imgs):
        Sh.paste(im, ((i % cols) * W, (i // cols) * H))
    Sh.save(out)
    return out


REST_VIEWS = [((0, 9, -34), (0, 8, -4)), ((-28, 11, -22), (0, 8, -2)), ((-36, 8, 3), (0, 7, 2)),
              ((24, 15, 30), (0, 6, 2)), ((-12, 16, -18), (0, 11, -8)), ((0, 44, 4), (0, 0, 2))]


def rest(out, phase=1, charge=0, heads=0, anims=False):
    L = Look(640, 400, phase, anims=anims)
    imgs = [L.shot([], e, t, charge=charge, heads=heads) for e, t in REST_VIEWS]
    return sheet(imgs, 3, out)


POSES = [('idle', 1.0, 0, 0, 0), ('walk', 0.4, 0, 0, 0), ('walk', 1.2, 0, 0, 0), ('roar', 1.3, 6, 15, 0),
         ('bite', 0.55, 0, 0, 0), ('bite', 1.0, 0, 0, 0), ('volley', 0.9, 8, 2, 0), ('volley', 1.9, 8, 4, 0),
         ('sweep', 1.6, 6, 1, 0), ('sweep', 3.2, 8, 1, 10), ('geysers', 0.9, 0, 0, 0), ('geysers', 1.25, 0, 0, 0),
         ('wave', 1.2, 0, 0, 0), ('wave', 1.75, 0, 0, 0), ('meteor', 1.0, 6, 8, 0), ('meteor', 1.8, 8, 15, 0),
         ('burrow', 1.0, 0, 0, 0), ('surface', 0.6, 4, 15, 0), ('emerge', 3.0, 0, 0, 0), ('emerge', 6.4, 8, 15, 0),
         ('death', 3.0, 0, 0, 0), ('death', 8.0, 0, 0, 0)]


def poses(out, which=None, phase=1):
    L = Look(480, 320, phase)
    imgs = []
    for name, t, ch, hd, bm in (which or POSES):
        eye, tgt = (-27, 12, -27), (0, 8, -4)
        if name == 'death':
            eye, tgt = (-28, 12, -22), (0, 3, 0)
        if name in ('wave', 'meteor', 'emerge'):
            eye, tgt = (-32, 14, -26), (0, 10, -4)
        imgs.append(L.shot([(name, t)], eye, tgt, lt=t, charge=ch, heads=hd, beam=bm,
                           label=f'{name} {t:.2f}s  charge {ch} heads {hd} beam {bm}'))
    return sheet(imgs, 4, out)


if __name__ == '__main__':
    D = os.path.join(P.PREVIEW, 'dev')
    os.makedirs(D, exist_ok=True)
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if what == 'quick':
        out = sys.argv[2]
        lst = []
        for a in sys.argv[3:]:
            f = a.split(':')
            lst.append((f[0], float(f[1]), *(int(x) for x in (f[2:] + ['0', '0', '0'])[:3])))
        print(poses(out, lst))
    if what == 'restraw':
        print(rest(sys.argv[2] if len(sys.argv) > 2 else os.path.join(D, 'py_rest.png'), anims=False))
    if what in ('rest', 'all'):
        print(rest(os.path.join(D, 'py_rest.png'), anims=True))
        print(rest(os.path.join(D, 'py_rest_charged.png'), 3, 8, 15, anims=True))
    if what in ('poses', 'all'):
        print(poses(os.path.join(D, 'py_poses.png')))
