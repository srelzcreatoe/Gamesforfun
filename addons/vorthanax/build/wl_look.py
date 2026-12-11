"""Dev preview stills for THE WITHER LORD: the rest pose from all sides and a sheet of key poses, rendered with the
shipped model, stage textures and animations (the soul-fire glow is in the stage textures: alpha < 255 is lit).

  python3 wl_look.py rest|poses|all            -> preview/dev/wl_*.png
  python3 wl_look.py quick OUT.png anim:t ...  -> one sheet of the given poses"""
import sys, os, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw
import paths as P
import scene
import wl_model, wl_paint
from geo import bone_matrices, to3
from molang import pose_from_anims
from render import Renderer, model_mesh, world_matrix

S = wl_model.SCALE / 16


def env_soul():
    """the Soulspire Expanse: a cold teal-grey sky, ash haze, a pale sun low through it"""
    return dict(sun=(0.4, 0.6, -0.5), sun_col=(0.95, 0.98, 1.05), amb_top=(0.30, 0.38, 0.42), amb_bot=(0.10, 0.12, 0.14),
                fog_col=(0.20, 0.33, 0.35), fog_near=60, fog_far=260, sky_top=(0.06, 0.16, 0.18),
                sky_hor=(0.26, 0.42, 0.44), sky_bot=(0.08, 0.12, 0.13), stars=0.15, rim=(0.25, 0.6, 0.6),
                shadow_radius=60, vignette=0.45, grade=(0.98, 1.0, 1.02), glow_gain=1.8, sun_disc=(0.5, 0.7, 0.7),
                clouds=0.35, cloud_col=(0.22, 0.30, 0.32))


def plain_ground(R=40):
    blocks = {}
    r = np.random.default_rng(5)
    for x in range(-R, R + 1):
        for z in range(-R, R + 1):
            if x * x + z * z > R * R:
                continue
            blocks[(x, -1, z)] = 'deepslate' if r.random() > 0.2 else 'obsidian'
    return blocks


class WL:
    def __init__(self, anims=True, stage=1):
        self.M = wl_model.build()
        self.M.pack(width=256)
        self.tex = {ph: wl_paint.paint(self.M, ph) for ph in (1, 2, 3)}
        self.tex['dead'] = wl_paint.dead(self.tex[3])
        self.A = None
        if anims:
            import wl_anims
            self.A = wl_anims.build_all(self.M)

    def pose(self, lst, lt=1.0, still=False):
        if self.A is None:
            return {}
        under = [] if still else [(self.A['base'], lt)]
        return pose_from_anims(under + [(self.A[n], t) for n, t in lst], {'Q': {'life_time': lt}})

    def mesh(self, lst=(), pos=(0, 0, 0), yaw=0.0, lt=1.0, pose=None, still=False, tex_id=0):
        pose = self.pose(list(lst), lt, still) if pose is None else pose
        mats = bone_matrices(self.M, pose)
        Wm = world_matrix(np.array(pos, float), yaw, S)
        dyn = model_mesh(self.M, mats, Wm, tex_id)

        def at(bone, loc):
            p = self.M.bones[bone].locators[loc] if isinstance(loc, str) else loc
            return (Wm @ (mats[bone] @ np.r_[to3(p), 1.0]))[:3]
        return dyn, at


class Look:
    def __init__(self, W=640, H=400, stage=1, ground=True, anims=True):
        self.R = Renderer(W, H)
        self.wl = WL(anims)
        atlas, idx = scene.block_atlas()
        self.R.load_texture(1, atlas)
        if ground:
            self.R.add_static(scene.voxel_mesh(plain_ground(), idx, scene.tex_of))
        self.env = env_soul()
        self.R.load_texture(0, self.wl.tex[stage])

    def shot(self, lst, eye, tgt, lt=1.0, fov=50, label=None, still=False):
        dyn, at = self.wl.mesh(lst, lt=lt, still=still)
        img = Image.fromarray(self.R.render(eye, tgt, dyn, self.env, fov=fov, t=lt))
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


REST_VIEWS = [((0, 7, -22), (0, 6, 0)), ((-16, 8, -16), (0, 6, 0)), ((-22, 7, 1), (0, 6, 0)),
              ((14, 9, 18), (0, 6, 0)), ((-7, 13, -9), (0, 10, -1)), ((0, 26, 2), (0, 4, 0))]


def rest(out, stage=1, anims=False):
    L = Look(640, 400, stage, anims=anims)
    imgs = [L.shot([], e, t) for e, t in REST_VIEWS]
    return sheet(imgs, 3, out)


def poses(out, which, stage=1):
    L = Look(480, 320, stage)
    imgs = []
    for name, t in which:
        eye, tgt = (-17, 8, -18), (0, 6, -1)
        imgs.append(L.shot([(name, t)] if name != 'rest' else [], eye, tgt, lt=t, still=name == 'death',
                           label=f'{name} {t:.2f}s'))
    return sheet(imgs, 4, out)


if __name__ == '__main__':
    D = os.path.join(P.PREVIEW, 'dev')
    os.makedirs(D, exist_ok=True)
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if what == 'quick':
        lst = [(a.split(':')[0], float(a.split(':')[1])) for a in sys.argv[3:]]
        print(poses(sys.argv[2], lst))
    if what in ('restraw',):
        print(rest(os.path.join(D, 'wl_rest.png'), anims=False))
    if what in ('rest', 'all'):
        print(rest(os.path.join(D, 'wl_rest.png'), anims=True))
        print(rest(os.path.join(D, 'wl_rest3.png'), 3, anims=True))
    if what in ('poses', 'all'):
        import wl_anims
        print(poses(os.path.join(D, 'wl_poses.png'), wl_anims.LOOK))
