"""Dev looks at the Tidewake Sea and Glowscar Wastes creatures (realm4_mobs): the shipped models, textures and
animations, posed and rendered.

  python3 realm4_look.py sheet NAME       -> preview/dev/r4_NAME.png (rest from four sides + key poses)
  python3 realm4_look.py all              -> every creature's sheet"""
import sys, os, math, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw
import paths as P
import scene
import realm4_mobs as RM
from geo import bone_matrices, to3
from molang import pose_from_anims
from render import Renderer, model_mesh, world_matrix


class Atlas:
    """every creature's texture stacked into one image for texture slot 0 (meshes remap their v)"""

    def __init__(self, names=RM.ORDER):
        self.M, self.A, self.off = {}, {}, {}
        ims = []
        y = 0
        for n in names:
            M = RM.build(n)
            self.M[n] = M
            self.A[n] = RM.anims(n)
            im = RM.paint(n, M)
            self.off[n] = y
            ims.append(im)
            y += im.height
        self.img = Image.new('RGBA', (128, y), (0, 0, 0, 255))
        for n, im in zip(names, ims):
            self.img.paste(im, (0, self.off[n]))
        self.H = y

    def pose(self, n, lst, lt=1.0, speed=0.0):
        A = self.A[n]
        base = [(A['move' if (speed > 0 or n in RM.ALWAYS_MOVING) else 'idle'], lt)]
        return pose_from_anims(base + [(A[a], t) for a, t in lst], {'Q': {'life_time': lt, 'modified_move_speed': speed}})

    def mesh(self, n, lst=(), pos=(0, 0, 0), yaw=0.0, lt=1.0, scale=1.0, speed=0.0, pose=None):
        M = self.M[n]
        pose = self.pose(n, list(lst), lt, speed) if pose is None else pose
        mats = bone_matrices(M, pose)
        Wm = world_matrix(np.array(pos, float), yaw, scale / 16.0)
        d = model_mesh(M, mats, Wm, 0)
        d[:, 7] = (d[:, 7] * M.tex_h + self.off[n]) / self.H

        def at(bone, loc):
            p = M.bones[bone].locators[loc] if isinstance(loc, str) else loc
            return (Wm @ (mats[bone] @ np.r_[to3(p), 1.0]))[:3]
        return d, at


def env_look(realm):
    if realm == 'tide':
        return dict(sun=(0.42, 0.74, 0.52), sun_col=(1.22, 1.16, 1.04), amb_top=(0.50, 0.66, 0.78), amb_bot=(0.26, 0.34, 0.38),
                    fog_col=(0.62, 0.86, 0.86), fog_near=60, fog_far=260, sky_top=(0.18, 0.48, 0.78),
                    sky_hor=(0.64, 0.88, 0.86), sky_bot=(0.6, 0.8, 0.8), stars=0.0, rim=(0.30, 0.52, 0.62),
                    shadow_radius=16, vignette=0.3, grade=(0.98, 1.0, 1.02), glow_gain=1.4, sun_disc=(1.1, 1.05, 0.9),
                    clouds=0.5, cloud_col=(0.94, 0.97, 1.0))
    return dict(sun=(0.45, 0.62, -0.55), sun_col=(1.2, 1.18, 0.95), amb_top=(0.46, 0.54, 0.36), amb_bot=(0.22, 0.25, 0.17),
                fog_col=(0.66, 0.74, 0.46), fog_near=60, fog_far=260, sky_top=(0.30, 0.42, 0.14),
                sky_hor=(0.76, 0.84, 0.52), sky_bot=(0.30, 0.34, 0.20), stars=0.0, rim=(0.45, 0.62, 0.32),
                shadow_radius=16, vignette=0.38, grade=(1.0, 1.02, 0.96), glow_gain=1.6, sun_disc=(1.2, 1.15, 0.8),
                clouds=0.5, cloud_col=(0.62, 0.68, 0.42))


def floor(realm, R=14):
    blocks = {}
    for x in range(-R, R + 1):
        for z in range(-R, R + 1):
            blocks[(x, -1, z)] = 'end_stone' if realm == 'tide' else 'deepslate'
    return blocks


class Look:
    def __init__(self, realm, W=480, H=360):
        self.R = Renderer(W, H)
        self.at = Atlas()
        self.R.load_texture(0, self.at.img)
        atlas, idx = scene.block_atlas()
        self.R.load_texture(1, atlas)
        self.R.add_static(scene.voxel_mesh(floor(realm), idx, scene.tex_of))
        self.env = env_look(realm)

    def shot(self, n, lst, eye, tgt, lt=1.0, pos=(0, 0, 0), label=None, fov=45, speed=0.0):
        d, _ = self.at.mesh(n, lst, pos, 0.0, lt, speed=speed)
        img = Image.fromarray(self.R.render(eye, tgt, d, self.env, fov=fov, t=lt))
        if label:
            ImageDraw.Draw(img).text((6, 4), label, fill=(255, 255, 255))
        return img


def sheet(imgs, cols, out):
    W, H = imgs[0].size
    rows = (len(imgs) + cols - 1) // cols
    S = Image.new('RGB', (W * cols, H * rows))
    for i, im in enumerate(imgs):
        S.paste(im, ((i % cols) * W, (i // cols) * H))
    S.save(out)
    return out


# camera distance per creature (blocks) and the look-at height
FRAME = {'reef_clacker': (2.6, 0.45), 'lantern_eel': (3.6, 0.4), 'tide_sentinel': (4.6, 1.3), 'gale_ray': (4.4, 0.6),
         'glowmaw_stalker': (3.2, 0.6), 'sludge_bloater': (3.2, 0.7), 'scrap_walker': (4.6, 1.3), 'fission_mite': (1.4, 0.2)}


def creature_sheet(n, out=None):
    L = Look(RM.REALM[n])
    d, h = FRAME[n]
    imgs = []
    for k, a in enumerate((200, 135, 90, 20)):
        r = math.radians(a)
        eye = (math.sin(r) * d, h + d * 0.45, -math.cos(r) * d)
        imgs.append(L.shot(n, [], eye, (0, h, 0), label=f'{n} rest {a}'))
    A = L.at.A[n]
    for an in A:
        if an == 'idle':
            continue
        L_ = A[an]['animation_length']
        for t in (L_ * 0.3, L_ * 0.6):
            eye = (-d * 0.8, h + d * 0.35, -d * 0.7)
            sp = 0.3 if an == 'move' else 0.0
            imgs.append(L.shot(n, [] if an == 'move' else [(an, t)], eye, (0, h, 0), lt=t, label=f'{an} {t:.2f}', speed=sp))
    out = out or os.path.join(P.PREVIEW, 'dev', f'r4_{n}.png')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    return sheet(imgs, 4, out)


if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if what == 'sheet':
        for n in sys.argv[2:]:
            print(creature_sheet(n))
    else:
        for n in RM.ORDER:
            print(creature_sheet(n))
