"""Preview helpers for Gorgauth: an Ember-Abyss scene, posed meshes and contact sheets."""
import sys, os, math, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
import titan_model, titan_paint, titan_anims, scene
from geo import bone_matrices, to3
from molang import pose_from_anims
from render import Renderer, model_mesh, world_matrix

SCALE = titan_anims.SCALE
S = SCALE / 16


def env_abyss():
    return dict(sun=(0.45, 0.55, -0.6), sun_col=(1.35, 0.95, 0.75), amb_top=(0.52, 0.34, 0.30), amb_bot=(0.26, 0.14, 0.10),
                fog_col=(0.50, 0.20, 0.10), fog_near=80, fog_far=320, sky_top=(0.20, 0.04, 0.02),
                sky_hor=(0.78, 0.30, 0.12), sky_bot=(0.20, 0.06, 0.03), stars=0.05, rim=(0.75, 0.35, 0.15),
                shadow_radius=70, vignette=0.45, grade=(1.06, 0.98, 0.95), glow_gain=1.5, sun_disc=(1.4, 0.6, 0.3),
                clouds=0.5, cloud_col=(0.45, 0.18, 0.12))


def abyss_ground(R=60):
    blocks = {}
    r = np.random.default_rng(5)
    for x in range(-R, R + 1):
        for z in range(-R, R + 1):
            if x * x + z * z > R * R:
                continue
            n = scene._noise2(np.array([float(x)]), np.array([float(z)]), 0.05, 3)[0]
            top = int(round((n - 0.5) * 3))
            for y in range(top - 3, top + 1):
                blocks[(x, y, z)] = 'deepslate' if r.random() > 0.12 else 'obsidian'
    return blocks


class TitanWorld:
    def __init__(self, W=1280, H=720, phase=1, ground=True):
        self.R = Renderer(W, H)
        self.M = titan_model.build()
        self.M.pack()
        self.tex = titan_paint.paint_model(self.M, (1, 2, 3))
        self.A = titan_anims.build_all()
        atlas, idx = scene.block_atlas()
        self.R.load_texture(1, atlas)
        if ground:
            self.R.add_static(scene.voxel_mesh(abyss_ground(), idx, scene.tex_of))
        self.env = env_abyss()
        self.R.load_texture(0, self.tex[phase])

    def set_phase(self, ph):
        self.R.load_texture(0, self.tex[ph])

    def pose(self, lst, lt=1.0):
        return pose_from_anims([(self.A['base'], lt)] + [(self.A[n], t) for n, t in lst], {'Q': {'life_time': lt}})

    def mesh(self, lst, pos=(0, 0, 0), yaw=0, lt=1.0):
        mats = bone_matrices(self.M, self.pose(lst, lt))
        return model_mesh(self.M, mats, world_matrix(np.array(pos, float), yaw, S), 0), mats

    def anchor(self, mats, pos, yaw, bone, point):
        q = mats[bone] @ np.r_[to3(point), 1.0]
        return (world_matrix(np.array(pos, float), yaw, S) @ q)[:3]


def sheet(out, shots, W=640, H=400, cols=3, phase=1):
    w = TitanWorld(W, H, phase)
    imgs = []
    for lst, eye, tgt, lt in shots:
        dyn, _ = w.mesh(lst, lt=lt)
        imgs.append(Image.fromarray(w.R.render(eye, tgt, dyn, w.env, fov=50, t=lt)))
    rows = (len(imgs) + cols - 1) // cols
    Sh = Image.new('RGB', (W * cols, H * rows))
    for i, im in enumerate(imgs):
        Sh.paste(im, ((i % cols) * W, (i // cols) * H))
    Sh.save(out)


if __name__ == '__main__':
    out = sys.argv[1]
    ph = int(sys.argv[2]) if len(sys.argv) > 2 else 1
    idle = [('idle', 0.0)]
    shots = [
        (idle, (0, 12, -60), (0, 11, 0), 1.0),
        (idle, (-46, 12, -40), (0, 11, 0), 1.0),
        (idle, (-60, 10, 4), (0, 11, 4), 1.0),
        (idle, (40, 30, 50), (0, 10, 0), 1.0),
        (idle, (-12, 18, -30), (0, 16, -12), 1.0),
        (idle, (0, 60, 1), (0, 0, 0), 1.0),
    ]
    sheet(out, shots, phase=ph)
