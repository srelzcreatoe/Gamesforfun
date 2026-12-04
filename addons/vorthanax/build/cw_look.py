"""Quick-look contact sheets for Cinderwake (rest pose or animated, any stage)."""
import sys, os, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
import cw_model, cw_paint, scene
from geo import bone_matrices
from render import Renderer, model_mesh, world_matrix
from titan_look import abyss_ground

SCALE = 2.5
S = SCALE / 16


def env_sea():
    return dict(sun=(0.4, 0.7, -0.55), sun_col=(1.25, 1.2, 1.1), amb_top=(0.45, 0.6, 0.75), amb_bot=(0.2, 0.28, 0.32),
                fog_col=(0.62, 0.86, 0.88), fog_near=90, fog_far=360, sky_top=(0.18, 0.45, 0.78),
                sky_hor=(0.66, 0.88, 0.9), sky_bot=(0.2, 0.4, 0.45), stars=0.0, rim=(0.35, 0.6, 0.75),
                shadow_radius=70, vignette=0.35, grade=(0.98, 1.0, 1.04), glow_gain=1.6, sun_disc=(1.2, 1.1, 0.9),
                clouds=0.6, cloud_col=(0.9, 0.95, 1.0))


class CWWorld:
    def __init__(self, W=1280, H=720, phase=1, ground=True, anims=None):
        self.R = Renderer(W, H)
        self.M = cw_model.build()
        self.M.pack()
        self.tex = cw_paint.paint_model(self.M, (1, 2, 3))
        self.glow = cw_paint.paint_glow(self.M)
        self.A = anims
        atlas, idx = scene.block_atlas()
        self.R.load_texture(1, atlas)
        if ground:
            self.R.add_static(scene.voxel_mesh(abyss_ground(), idx, scene.tex_of))
        self.env = env_sea()
        self.R.load_texture(0, self.tex[phase])

    def pose(self, lst, lt=1.0):
        if self.A is None:
            return None
        from molang import pose_from_anims
        return pose_from_anims([(self.A['base'], lt)] + [(self.A[n], t) for n, t in lst], {'Q': {'life_time': lt}})

    def mesh(self, lst=(), pos=(0, 0, 0), yaw=0, lt=1.0):
        mats = bone_matrices(self.M, self.pose(list(lst), lt))
        return model_mesh(self.M, mats, world_matrix(np.array(pos, float), yaw, S), 0), mats


def sheet(out, shots, W=640, H=400, cols=3, phase=1, anims=None):
    w = CWWorld(W, H, phase, anims=anims)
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
    shots = [((), (0, 14, -62), (0, 9, -2), 1.0), ((), (-50, 14, -40), (0, 9, 0), 1.0),
             ((), (-64, 10, 6), (0, 9, 6), 1.0), ((), (42, 32, 54), (0, 8, 2), 1.0),
             ((), (-14, 16, -34), (0, 10, -16), 1.0), ((), (0, 70, 1), (0, 0, 0), 1.0)]
    sheet(out, shots, phase=ph)
