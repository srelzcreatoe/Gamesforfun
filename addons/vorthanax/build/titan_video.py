"""Trailer segment b3: Gorgauth claws its way up out of the Colossus Pit, roars, then ground-pounds.
Rendered from the real Colossus Pit structure (gen_world), the real block textures, and the titan's
shipped model, textures and animations.

  python3 titan_video.py   -> preview/frames_b/b3_titan_#####.png
"""
import os, sys, math, random, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import realm_shots as RS
import gen_world, scene, fx, stills
import titan_model, titan_paint, titan_anims
from geo import bone_matrices, to3
from molang import pose_from_anims
from render import Renderer, model_mesh, world_matrix
from realm_video import ss, title_alpha, save, W, H, FPS, DT, OUT

S = titan_anims.SCALE / 16
PIT = (240.5, 0.5)                      # the altar: where the Ember Heart makes it rise (SITES.colossusPit.altar)
RISE_DEPTH = 26                         # titan.js spawns it this far below the floor and lifts it out
HELL_SPARK = ((2.0, 1.2, 0.4, 1.0), (0.9, 0.2, 0.02, 0.0))
DUST = ((0.42, 0.34, 0.30, 0.6), (0.16, 0.12, 0.10, 0.0))


def pit_scene(R, idx):
    A = gen_world.build_abyss_structures()
    blocks = {}
    RS.place(blocks, A['abyss_colossus_pit'], (208, 58, -32))
    for name, o in (('abyss_isle_2', (272, 56, 66)), ('abyss_isle_1', (166, 64, 56)), ('abyss_isle_3', (300, 82, 8)),
                    ('abyss_isle_0', (204, 94, 112)), ('abyss_cloud_1', (226, 116, 52)), ('abyss_cloud_0', (282, 124, -20)),
                    ('abyss_cloud_1', (160, 110, -30)), ('abyss_isle_2', (150, 40, -60))):
        RS.place(blocks, A[name], o)
    solid, see = RS.voxel_meshes(blocks, idx)
    R.add_static(solid)
    if see is not None:
        R.add_translucent(see)
    return RS.top_at(blocks, int(PIT[0]), int(PIT[1]))


class Titan:
    def __init__(self):
        self.M = titan_model.build()
        self.M.pack()
        self.tex = titan_paint.paint_model(self.M, (1, 2, 3))
        self.A = titan_anims.build_all()

    def mesh(self, lst, pos, yaw, lt):
        pose = pose_from_anims([(self.A['base'], lt)] + [(self.A[n], t) for n, t in lst], {'Q': {'life_time': lt}})
        mats = bone_matrices(self.M, pose)
        Wm = world_matrix(np.array(pos, float), yaw, S)

        def at(bone, loc):
            return (Wm @ (mats[bone] @ np.r_[to3(self.M.bones[bone].locators[loc]), 1.0]))[:3]
        return model_mesh(self.M, mats, Wm, 0, hidden=('boulder',)), at


def seg_titan(dur=8.6):
    random.seed(13)
    R = Renderer(W, H)
    (op, em, tr), idx = RS.atlases()
    R.load_texture(1, op)
    R.load_texture(3, em)
    R.load_texture(4, tr)
    floor = pit_scene(R, idx)
    T = Titan()
    R.load_texture(0, T.tex[1])
    Pt = scene.Particles()
    env0 = RS.env_abyss()
    env0['plight'] = (PIT[0], floor + 1.0, PIT[1])
    base = np.array([PIT[0], float(floor), PIT[1]])
    impact_done = False
    only = {int(x) for x in os.environ['ONLY'].split(',')} if os.environ.get('ONLY') else None   # quick look: render just these frames
    for i in range(int(dur * FPS)):
        t = i * DT
        tau = t - 0.6
        if tau < 5.8:                                       # rising: claw up, then the roar (rise anim 0.6 .. 6.4)
            k = min(1.0, max(0.0, tau / 3.6))
            lift = -RISE_DEPTH * (1 - k) ** 1.7
            lst = [('rise', 0.6 + max(0.0, tau))]
        else:                                               # the first ground pound (shockwave at 1.05 s)
            lift = 0.0
            lst = [('idle', t), ('ground_pound', min(2.35, t - 6.4))]
        pos = base + np.array([0.0, lift, 0.0])
        dyn, at = T.mesh(lst, pos, 0.0, t)
        if t > 5.0:
            R.load_texture(0, T.tex[2 if t < 7.4 else 3])   # the magma veins flare as it rages
        # the ground splits: warning glows and dust where it will break through
        if t < 4.2 and i % 2 == 0:
            for _ in range(3):
                a, r = random.uniform(0, math.tau), random.uniform(2, 13)
                p = base + np.array([math.cos(a) * r, 0.2, math.sin(a) * r])
                Pt.emit(p, (0, random.uniform(2, 6), 0), 0.9, 0.5, 0.15, *HELL_SPARK, kind=1, grav=4)
                if random.random() < 0.5:
                    Pt.emit(p, (random.uniform(-2, 2), 2.5, random.uniform(-2, 2)), 1.6, 1.2, 3.5, *DUST, kind=0, drag=1.2)
        if 0.6 <= t < 4.4 and i % 3 == 0:                  # rock and magma thrown up as it breaks the surface
            fx.splash(Pt, base + np.array([random.uniform(-6, 6), 0.5, random.uniform(-6, 6)]), kind='hell', n=6)
        for _ in range(2):                                  # drifting embers + ash everywhere
            Pt.emit((PIT[0] + random.uniform(-50, 50), floor + random.uniform(0, 14), PIT[1] + random.uniform(-40, 60)),
                    (0, 2.2, 0), 4, 0.3, 0.12, (1.8, 0.9, 0.35, 1), (0.8, 0.15, 0.02, 0), kind=1)
        if 4.6 <= t < 5.7 and i % 2 == 0:                   # roar: heat shimmer and sparks from the maw
            m = at('head', 'mouth')
            Pt.emit(m, (random.uniform(-3, 3), 3, -8), 0.6, 0.8, 2.4, (2.0, 1.4, 0.5, 0.9), (0.9, 0.2, 0.02, 0), kind=0, n=3, spread=0.6)
        if t >= 7.45 and not impact_done:                   # both fists land: shockwave, dust, magma
            impact_done = True
            for s in ('l', 'r'):
                f = at(f'fist_{s}', f'fist_{s}')
                g = np.array([f[0], floor + 0.2, f[2]])
                fx.dust_ring(Pt, g, r=2.5, n=70, speed=16)
                Pt.emit(g + np.array([0, 1, 0]), (0, 0, 0), 0.9, 1.6, 5.0, *HELL_SPARK, kind=0, drag=3.0, n=40, spread=0.6, vspread=12)
                Pt.emit(g + np.array([0, 1, 0]), (0, 0, 0), 1.3, 0.5, 0.1, *HELL_SPARK, kind=1, grav=-14, drag=0.5, n=24, vspread=16)
            mid = (at('fist_l', 'fist_l') + at('fist_r', 'fist_r')) / 2
            for r in (4, 8, 12):   # a magma shockwave racing out over the plateau
                for j in range(int(18 + r * 3)):
                    a = j / (18 + r * 3) * math.tau
                    Pt.emit((mid[0] + math.cos(a) * r, floor + 0.3, mid[2] + math.sin(a) * r), (math.cos(a) * 6, 1.5, math.sin(a) * 6),
                            0.4, 1.6, 2.4, (2.0, 1.1, 0.4, 0.9), (0.7, 0.12, 0.02, 0.0), kind=0)
        Pt.step(DT)
        # camera: low, in front and to the left, easing in as it rises
        k = ss(t / dur)
        eye = base + np.array([-25 + 3 * k, 10.5 - 2 * k, -30 + 4 * k])   # just above the plateau's rim
        look_y = floor + min(11.5, 3 + 0.5 * (lift + RISE_DEPTH))
        tgt = np.array([PIT[0] + 2, look_y, PIT[1] - 6])
        env = dict(env0)
        glow = 1.0 + 0.8 * (t < 4.4) + 1.5 * max(0.0, 1 - abs(t - 7.5) / 0.4)
        env['plight_col'] = tuple(np.array(env0['plight_col']) * glow)
        sh = 0.0
        if t < 4.4:
            sh = 0.12 + 0.1 * min(1.0, t / 2)
        if 4.6 <= t < 5.7:
            sh = 0.18
        if 7.45 <= t < 8.1:
            sh = 0.55 * (1 - (t - 7.45) / 0.65)
        if only is not None and i not in only:
            continue
        img = R.render(tuple(eye), tuple(tgt), dyn, env, particles=Pt.array(), fov=64, t=t,
                       flash=max(0.0, 0.15 * (1 - (t - 7.45) / 0.25)) if t >= 7.45 else 0.0,
                       shake=((random.random() - .5) * sh, (random.random() - .5) * sh))
        al = title_alpha(t, 4.8, 8.2)
        if al > 0:
            img = stills.overlay(img, 'GORGAUTH', 'THE CINDER COLOSSUS  ·  an original kaiju titan of the Ember Abyss', alpha=al,
                                 y=0.86, size=84, color=(255, 160, 60))
        save(img, 'b3_titan', i)
        if i % 30 == 0:
            print('titan', i, flush=True)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    seg_titan()
