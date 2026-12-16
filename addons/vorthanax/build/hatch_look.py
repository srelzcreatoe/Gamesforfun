"""Dev preview stills for the boss hatchlings, rendered with the shipped models, textures, animations and the
Skarnox pup's crystal overlay.

  python3 hatch_look.py rest [key ...]          -> preview/dev/hatch_<key>_rest.png  (six views, grown, at rest)
  python3 hatch_look.py poses [key ...]         -> preview/dev/hatch_<key>_poses.png (stages, gaits, ability)
  python3 hatch_look.py lineup                  -> preview/hatchlings.png (1920x1080 line-up)"""
import sys, os, math, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont
import paths as P
import scene
import hatch_model, hatch_paint
from geo import bone_matrices, to3
from molang import pose_from_anims
from render import Renderer, model_mesh, world_matrix
from py_look import combine, plain_ground, sheet

KEYS = ['pyrathrax', 'gorgauth', 'cinderwake', 'skarnox', 'witherlord']


def growth_scale(key, g):
    s = hatch_model.SCALE[key]
    return s[0] + s[1] * g


class Pup:
    """model + texture (+ glow overlay) + animations, posed into meshes at any growth"""

    def __init__(self, key, anims=True):
        self.key = key
        self.M = hatch_model.build(key)
        self.tex = hatch_paint.paint(key, self.M)
        g = hatch_paint.glow(key, self.M)
        if g:
            self.G, self.gtex, leaves = g
            self.leaves = [(leaf, i + 1) for i, (leaf, *_r) in enumerate(leaves)]
        else:
            self.G, self.gtex, self.leaves = None, Image.new('RGBA', (16, 16), (0, 0, 0, 255)), []
        self.atlas = combine(self.tex, self.gtex)
        self.AH = self.atlas.height
        self.A = None
        if anims:
            import hatch_anims
            self.A = hatch_anims.build_all(key, self.M)

    def pose(self, lst, lt=1.0, growth=1.0, props=None):
        if self.A is None:
            return {}
        pp = {'vorthanax:growth': growth}
        pp.update(props or {})
        return pose_from_anims([(self.A['base'], lt)] + [(self.A[n], t) for n, t in lst],
                               {'Q': {'life_time': lt}, 'P': pp})

    def mesh(self, lst=(), pos=(0, 0, 0), yaw=0.0, lt=1.0, growth=1.0, charge=0, scale=None, props=None, saddle=None):
        pose = self.pose(list(lst), lt, growth, props)
        mats = bone_matrices(self.M, pose)
        sc = growth_scale(self.key, growth) if scale is None else scale
        Wm = world_matrix(np.array(pos, float), yaw, sc / 16)
        show_saddle = growth >= 0.999 if saddle is None else saddle
        hidden = [] if show_saddle else ['saddle']
        dyn = model_mesh(self.M, mats, Wm, 0, hidden=hidden)
        dyn[:, 7] = dyn[:, 7] * self.M.tex_h / self.AH
        dyn[:, 6] = dyn[:, 6] * self.M.tex_w / self.atlas.width
        if charge > 0 and self.G is not None:
            hide = [leaf for leaf, lvl in self.leaves if charge < lvl]
            gm = bone_matrices(self.G, pose)
            g = model_mesh(self.G, gm, Wm, 0, hidden=hide)
            if len(g):
                g[:, 6] = g[:, 6] * self.G.tex_w / self.atlas.width
                g[:, 7] = (g[:, 7] * self.G.tex_h + self.M.tex_h) / self.AH
                dyn = np.vstack([dyn, g])

        def at(bone, loc):
            p = self.M.bones[bone].locators[loc] if isinstance(loc, str) else loc
            return (Wm @ (mats[bone] @ np.r_[to3(p), 1.0]))[:3]
        return dyn, at


def env_day():
    return dict(sun=(0.45, 0.8, -0.35), sun_col=(1.15, 1.08, 0.98), amb_top=(0.55, 0.6, 0.72), amb_bot=(0.28, 0.26, 0.24),
                fog_col=(0.62, 0.72, 0.86), fog_near=80, fog_far=320, sky_top=(0.32, 0.5, 0.82),
                sky_hor=(0.72, 0.8, 0.9), sky_bot=(0.4, 0.42, 0.45), stars=0.0, rim=(0.3, 0.3, 0.35),
                shadow_radius=40, vignette=0.3, grade=(1.0, 1.0, 1.0), glow_gain=1.2, sun_disc=(0.9, 0.85, 0.7),
                clouds=0.3, cloud_col=(0.95, 0.95, 1.0))


class Look:
    def __init__(self, key, W=640, H=400, anims=True, env=None):
        self.R = Renderer(W, H)
        self.pup = Pup(key, anims)
        atlas, idx = scene.block_atlas()
        self.R.load_texture(1, atlas)
        self.R.add_static(scene.voxel_mesh(plain_ground(24), idx, scene.tex_of))
        self.R.load_texture(0, self.pup.atlas)
        self.env = env or env_day()

    def shot(self, lst, eye, tgt, lt=1.0, growth=1.0, charge=0, fov=50, label=None, scale=None, props=None):
        dyn, at = self.pup.mesh(lst, lt=lt, growth=growth, charge=charge, scale=scale, props=props)
        img = Image.fromarray(self.R.render(eye, tgt, dyn, self.env, fov=fov, t=lt))
        if label:
            ImageDraw.Draw(img).text((8, 6), label, fill=(255, 255, 255))
        return img


def views(r, h):
    return [((0, h, -r), (0, h * 0.55, 0)), ((-r * 0.75, h * 1.1, -r * 0.6), (0, h * 0.5, 0)), ((-r, h * 0.7, 0), (0, h * 0.5, 0)),
            ((r * 0.6, h * 1.3, r * 0.8), (0, h * 0.5, 0)), ((-r * 0.35, h * 1.7, -r * 0.5), (0, h * 0.7, 0)), ((0.01, r * 1.1, 0.5), (0, 0, 0))]


def rest(key, out, anims=True, growth=1.0):
    L = Look(key, 640, 400, anims)
    sc = 1.0
    imgs = [L.shot([('idle', 0.0)] if anims else [], e, t, growth=growth, scale=sc) for e, t in views(3.2, 1.6)]
    return sheet(imgs, 3, out)


def poses(key, out):
    import hatch_anims
    L = Look(key, 480, 320, True)
    imgs = []
    for nm, t, g, ch, props in hatch_anims.SHEET[key]:
        eye, tgt = ((-3.2, 2.0, -3.2), (0, 1.1, 0)) if key == 'witherlord' else ((-2.6, 1.6, -2.6), (0, 0.6, 0))
        imgs.append(L.shot([(nm, t)], eye, tgt, lt=t, growth=g, charge=ch, scale=1.0, props=props,
                           label=f'{nm} {t:.2f}s  growth {g}  charge {ch}'))
    return sheet(imgs, 4, out)


if __name__ == '__main__':
    D = os.path.join(P.PREVIEW, 'dev')
    os.makedirs(D, exist_ok=True)
    what = sys.argv[1] if len(sys.argv) > 1 else 'rest'
    keys = sys.argv[2:] or KEYS
    if what == 'rawrest':
        for k in keys:
            print(rest(k, os.path.join(D, f'hatch_{k}_rest.png'), anims=False))
    if what == 'rest':
        for k in keys:
            print(rest(k, os.path.join(D, f'hatch_{k}_rest.png')))
    if what == 'poses':
        for k in keys:
            print(poses(k, os.path.join(D, f'hatch_{k}_poses.png')))
    if what == 'lineup':
        import hatch_previews
        print(hatch_previews.lineup())
