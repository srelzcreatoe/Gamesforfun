import sys, math, time, numpy as np
import paths as P
from PIL import Image, ImageDraw, ImageFont, ImageFilter
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import hydra_model, paint, anims, scene, gen_assets
from geo import bone_matrices, to3
from molang import pose_from_anims
from render import Renderer, model_mesh, world_matrix

S = 3.0 / 16
FONT_T = P.FONT_TITLE
FONT_S = P.FONT_SUB


class World:
    def __init__(self, W=1280, H=720, kind='end'):
        self.R = Renderer(W, H)
        self.M = hydra_model.build(); self.M.pack()
        self.tex = paint.paint_model(self.M, (1, 2, 3))
        self.A = anims.build_all()
        atlas, idx = scene.block_atlas()
        if kind == 'end':
            blocks, self.pillars = scene.end_island()
            self.env = scene.env_end()
        else:
            blocks, _ = scene.overworld()
            self.pillars = []
            self.env = scene.env_dusk()
        self.ground = scene.ground_height_fn(blocks)
        self.R.load_texture(1, atlas)
        self.R.add_static(scene.voxel_mesh(blocks, idx, scene.tex_of))
        self.phase_loaded = None
        self.set_phase(1)
        CM = gen_assets.crystal_model()
        self.crystal_tex = gen_assets.crystal_textures(CM)
        self.CM = CM
        self.R.load_texture(3, self.crystal_tex)
        self.parts = scene.Particles()

    def set_phase(self, ph):
        if self.phase_loaded != ph:
            self.R.load_texture(0, self.tex[ph])
            self.phase_loaded = ph

    def hydra_mesh(self, pos, yaw, anim_list, lt, hidden=()):
        pose = pose_from_anims([(self.A['base'], lt)] + [(self.A[n], t) for n, t in anim_list] if anim_list and isinstance(anim_list[0], tuple) and len(anim_list[0]) == 2 else [(self.A['base'], lt)],
                               {'Q': {'life_time': lt}})
        return model_mesh(self.M, bone_matrices(self.M, pose), world_matrix(pos, yaw, S), 0, hidden)

    def hydra_mesh_w(self, pos, yaw, weighted, lt, base=True):
        """weighted: list of (anim_name, time, weight)"""
        lst = ([(self.A['base'], lt)] if base else []) + [(self.A[n], t) for n, t, w in weighted]
        ws = ([1.0] if base else []) + [w for n, t, w in weighted]
        pose = pose_from_anims(lst, {'Q': {'life_time': lt}}, ws)
        mats = bone_matrices(self.M, pose)
        return model_mesh(self.M, mats, world_matrix(pos, yaw, S), 0), mats

    def anchor(self, mats, pos, yaw, bone, point):
        q = mats[bone] @ np.r_[to3(point), 1.0]
        Wm = world_matrix(pos, yaw, S)
        return (Wm @ q)[:3]

    def mouth(self, mats, pos, yaw, s):
        loc = self.M.bones[f'head_{s}'].locators[f'mouth_{s}']
        return self.anchor(mats, pos, yaw, f'head_{s}', loc)


def overlay(img, title=None, sub=None, alpha=1.0, y=0.78, size=96, color=(205, 120, 255), sub_color=(235, 225, 240)):
    im = Image.fromarray(img) if isinstance(img, np.ndarray) else img
    if not title and not sub:
        return np.asarray(im)
    W, H = im.size
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    if title:
        f = ImageFont.truetype(FONT_T, int(size * W / 1280))
        tw = d.textlength(title, font=f)
        x, yy = (W - tw) / 2, H * y - size * W / 1280
        glow = Image.new('RGBA', im.size, (0, 0, 0, 0))
        dg = ImageDraw.Draw(glow)
        dg.text((x, yy), title, font=f, fill=color + (int(255 * alpha),))
        glow = glow.filter(ImageFilter.GaussianBlur(12))
        layer = Image.alpha_composite(layer, glow)
        d = ImageDraw.Draw(layer)
        d.text((x + 3, yy + 4), title, font=f, fill=(0, 0, 0, int(160 * alpha)))
        d.text((x, yy), title, font=f, fill=(245, 230, 255, int(255 * alpha)))
    if sub:
        f2 = ImageFont.truetype(FONT_S, int(30 * W / 1280))
        try:
            f2.set_variation_by_axes([700])
        except Exception:
            pass
        tw = d.textlength(sub, font=f2)
        x, yy = (W - tw) / 2, H * y + 14 * W / 1280
        d.text((x + 2, yy + 2), sub, font=f2, fill=(0, 0, 0, int(170 * alpha)))
        d.text((x, yy), sub, font=f2, fill=sub_color + (int(255 * alpha),))
    out = Image.alpha_composite(im.convert('RGBA'), layer).convert('RGB')
    return np.asarray(out)


if __name__ == '__main__':
    t0 = time.time()
    w = World(1280, 720, 'end')
    print('setup', time.time() - t0)
    gy = w.ground(0, 0)
    pos = np.array([0.0, gy, 0.0])
    t1 = time.time()
    dyn, mats = w.hydra_mesh_w(pos, 30, [('ground', 0.0, 1), ('roar', 1.5, 1)], 1.2)
    img = w.R.render((-30, gy + 6, -38), (0, gy + 11, 0), dyn, w.env, fov=50, t=1.0)
    print('frame', time.time() - t1)
    Image.fromarray(img).save('/tmp/still_test.png')
