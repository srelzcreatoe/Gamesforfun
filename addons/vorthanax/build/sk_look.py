"""Dev preview stills for SKARNOX: the rest pose from all sides, a sheet of key poses and the fission beam,
rendered with the shipped model, stage textures, animations and the charge-glow overlay.

  python3 sk_look.py rest|poses|beam|stages|all   -> preview/dev/sk_*.png
  python3 sk_look.py quick OUT.png [anim:t ...]    -> one sheet of the given poses (anim:t, any number)"""
import sys, os, math, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw
import paths as P
import scene, fx
import sk_model, sk_paint
from geo import bone_matrices, to3
from molang import pose_from_anims
from render import Renderer, model_mesh, world_matrix

SCALE = 3.4
S = SCALE / 16


def env_scar():
    """the Glowscar Wastes: a sickly green sky, yellow-green haze, a pale sun through the fallout"""
    return dict(sun=(0.45, 0.62, -0.55), sun_col=(1.2, 1.18, 0.95), amb_top=(0.46, 0.54, 0.36), amb_bot=(0.22, 0.25, 0.17),
                fog_col=(0.66, 0.74, 0.46), fog_near=70, fog_far=330, sky_top=(0.30, 0.42, 0.14),
                sky_hor=(0.76, 0.84, 0.52), sky_bot=(0.30, 0.34, 0.20), stars=0.0, rim=(0.45, 0.62, 0.32),
                shadow_radius=70, vignette=0.42, grade=(1.0, 1.02, 0.96), glow_gain=1.7, sun_disc=(1.2, 1.15, 0.8),
                clouds=0.55, cloud_col=(0.62, 0.68, 0.42))


def scar_ground(R=64):
    blocks = {}
    r = np.random.default_rng(5)
    for x in range(-R, R + 1):
        for z in range(-R, R + 1):
            if x * x + z * z > R * R:
                continue
            n = scene._noise2(np.array([float(x)]), np.array([float(z)]), 0.05, 3)[0]
            top = int(round((n - 0.5) * 2))
            for y in range(top - 2, top + 1):
                blocks[(x, y, z)] = 'deepslate' if r.random() > 0.08 else 'stone'
    return blocks


def combine(base, glow):
    """one texture for slot 0: the stage texture on top, the glow overlay texture below it"""
    W = max(base.width, glow.width)
    im = Image.new('RGBA', (W, base.height + glow.height), (0, 0, 0, 255))
    im.paste(base, (0, 0))
    im.paste(glow, (0, base.height))
    return im


class SK:
    """model + stage textures + glow overlay + animations, posed into renderer meshes"""

    def __init__(self, anims=True):
        import gen_kaiju
        self.M = sk_model.build()
        self.M.pack()
        self.tex = sk_paint.paint_model(self.M, (1, 2, 3))
        try:
            import gen_skarnox
        except ImportError:
            gen_skarnox = None
        if gen_skarnox is not None:
            self.spec = gen_skarnox.spec()
            self.G = gen_kaiju.glow_model(self.spec, self.M)
            self.gtex = gen_kaiju.paint_glow_model(self.spec, self.G)
            self.levels = dict(gen_skarnox.LEVELS)
        else:
            self.G, self.levels = None, {}
            self.gtex = Image.new('RGBA', (64, 64), (0, 0, 0, 255))
        self.A = None
        if anims:
            import sk_anims
            self.A = sk_anims.build_all(self.M)
        self.atlas = {ph: combine(self.tex[ph], self.gtex) for ph in (1, 2, 3)}
        self.AH = self.atlas[1].height

    def pose(self, lst, lt=1.0):
        if self.A is None:
            return {}
        return pose_from_anims([(self.A['base'], lt)] + [(self.A[n], t) for n, t in lst], {'Q': {'life_time': lt}})

    def mesh(self, lst=(), pos=(0, 0, 0), yaw=0.0, lt=1.0, charge=0, pose=None):
        pose = self.pose(list(lst), lt) if pose is None else pose
        mats = bone_matrices(self.M, pose)
        Wm = world_matrix(np.array(pos, float), yaw, S)
        dyn = model_mesh(self.M, mats, Wm, 0)
        dyn[:, 7] = dyn[:, 7] * self.M.tex_h / self.AH                   # remap v into the combined atlas
        dyn[:, 6] = dyn[:, 6] * self.M.tex_w / self.atlas[1].width
        if charge > 0 and self.G is not None:
            hidden = [leaf for leaf, lvl in self.levels.items() if charge < lvl]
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
        self.sk = SK(anims)
        atlas, idx = scene.block_atlas()
        self.R.load_texture(1, atlas)
        if ground:
            self.R.add_static(scene.voxel_mesh(scar_ground(), idx, scene.tex_of))
        self.env = env_scar()
        self.set_phase(phase)

    def set_phase(self, ph):
        self.R.load_texture(0, self.sk.atlas[ph])

    def shot(self, lst, eye, tgt, lt=1.0, charge=0, fov=50, particles=None, label=None):
        dyn, at = self.sk.mesh(lst, lt=lt, charge=charge)
        img = Image.fromarray(self.R.render(eye, tgt, dyn, self.env, particles=particles, fov=fov, t=lt))
        if label:
            d = ImageDraw.Draw(img)
            d.text((8, 6), label, fill=(255, 255, 255))
        return img


def sheet(imgs, cols, out):
    W, H = imgs[0].size
    rows = (len(imgs) + cols - 1) // cols
    Sh = Image.new('RGB', (W * cols, H * rows))
    for i, im in enumerate(imgs):
        Sh.paste(im, ((i % cols) * W, (i // cols) * H))
    Sh.save(out)
    return out


REST_VIEWS = [((0, 17, -72), (0, 15, 0)), ((-58, 18, -46), (0, 15, 2)), ((-80, 15, 8), (0, 14, 8)),
              ((50, 32, 66), (0, 13, 6)), ((-18, 30, -30), (0, 24, -6)), ((0, 92, 6), (0, 0, 7))]


def rest(out, phase=1, charge=0, anims=False):
    L = Look(640, 400, phase, anims=anims)
    imgs = [L.shot([], e, t, charge=charge) for e, t in REST_VIEWS]
    return sheet(imgs, 3, out)


POSES = [('idle', 1.0, 0), ('walk', 0.3, 0), ('walk', 1.5, 0), ('roar', 1.2, 8), ('stomp', 0.9, 0), ('stomp', 1.3, 0),
         ('claw', 0.5, 0), ('claw', 0.9, 0), ('tail_whip', 1.0, 0), ('tail_whip', 1.3, 0), ('eruption', 0.9, 5),
         ('eruption', 1.4, 8), ('breath', 1.2, 4), ('breath', 3.6, 8), ('pulse', 1.2, 7), ('pulse', 1.75, 8),
         ('emerge', 2.0, 0), ('emerge', 5.0, 8), ('death', 3.0, 0), ('death', 8.0, 0)]


def poses(out, which=None, phase=1):
    L = Look(480, 320, phase)
    imgs = []
    for name, t, ch in (which or POSES):
        eye, tgt = (-48, 20, -52), (0, 13, 0)
        if name == 'death':
            eye, tgt = (-50, 22, -40), (0, 4, 4)
        if name == 'tail_whip':
            eye, tgt = (-40, 34, 50), (0, 8, 6)
        imgs.append(L.shot([(name, t)], eye, tgt, lt=t, charge=ch, label=f'{name} {t:.2f}s  charge {ch}'))
    return sheet(imgs, 4, out)


def beam_still(out, W=1280, H=720):
    """the fission beam at full blast"""
    import sk_anims
    L = Look(W, H, 2)
    Pt = scene.Particles()
    t = 3.4
    dyn, at = L.sk.mesh([('breath', t)], lt=t, charge=8)
    m, aim = at('head', 'mouth'), at('head', 'aim')
    d = (aim - m) / np.linalg.norm(aim - m)
    end = m + d * 46
    end[1] = max(end[1], 0.5)
    import sk_fx
    for k in range(8):
        sk_fx.ambient(Pt, (0, 0, 0), 40, n=6)
        Pt.step(0.05)
    sk_fx.fission_beam(Pt, m, end, t)
    sk_fx.impact(Pt, end)
    env = dict(L.env)
    env['plight'] = tuple(m)
    env['plight_col'] = (0.6, 1.6, 0.5)
    env['plight_rad'] = 30
    img = L.R.render((-40, 14, -30), (0, 16, -20), dyn, env, particles=Pt.array(), fov=60, t=t)
    Image.fromarray(img).save(out)
    return out


def views(out, shots, W=960, H=640, phase=1, anims=False, cols=2):
    """shots: [(pose list, eye, target, charge)]"""
    L = Look(W, H, phase, anims=anims)
    imgs = [L.shot(lst, e, t, lt=(lst[0][1] if lst else 1.0), charge=ch) for lst, e, t, ch in shots]
    return sheet(imgs, cols, out)


if __name__ == '__main__':
    D = os.path.join(P.PREVIEW, 'dev')
    os.makedirs(D, exist_ok=True)
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if what == 'quick':
        out = sys.argv[2]
        lst = []
        for a in sys.argv[3:]:
            nm, t = a.split(':')[:2]
            ch = int(a.split(':')[2]) if a.count(':') > 1 else 0
            lst.append((nm, float(t), ch))
        print(poses(out, lst))
    if what == 'restraw':
        print(rest(sys.argv[2] if len(sys.argv) > 2 else os.path.join(D, 'sk_rest.png'), anims=False))
    if what in ('rest', 'all'):
        print(rest(os.path.join(D, 'sk_rest.png'), anims=True))
        print(rest(os.path.join(D, 'sk_rest_charged.png'), 3, 8, anims=True))
    if what in ('poses', 'all'):
        print(poses(os.path.join(D, 'sk_poses.png')))
    if what in ('beam', 'all'):
        print(beam_still(os.path.join(D, 'sk_beam.png')))
