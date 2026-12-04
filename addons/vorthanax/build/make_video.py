"""Cinematic preview video for VORTHANAX (rendered with the real model,
textures and animation data shipped in the add-on)."""
import sys, os, math, subprocess, numpy as np
import paths as P
from PIL import Image
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import stills, scene, fx
from geo import bone_matrices
from render import model_mesh, world_matrix

W, H, FPS = 1280, 720, 30
OUTDIR = P.PREVIEW
os.makedirs(OUTDIR, exist_ok=True)
DT = 1.0 / FPS


def smooth(a, b, t):
    t = min(max(t, 0.0), 1.0)
    t = t * t * (3 - 2 * t)
    return a + (b - a) * t


def lerp3(a, b, t):
    return np.asarray(a, float) + (np.asarray(b, float) - np.asarray(a, float)) * t


def ss(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


class Director:
    def __init__(self):
        self.w = stills.World(W, H, 'over')
        self.gy = self.w.ground(0, 0)
        self.L = np.array([0.0, self.gy, 0.0])
        self.base_env = scene.env_dusk()
        man, mtex = scene.mannequin()
        self.man = man
        self.w.R.load_texture(2, mtex)
        self.P = self.w.parts
        self.crystals = [np.array([22.0, self.w.ground(22, 10), 10.0]), np.array([-20.0, self.w.ground(-20, 14), 14.0])]
        self.pools = []

    # ------------------------------------------------------------ hydra state at time t
    def hydra(self, t):
        L = self.L
        yaw = 180.0   # faces the camera side (+z) in three space
        ph = 1
        if t < 7.0:
            return None
        if t < 9.0:      # dive down out of the rift
            k = (t - 7.0) / 2.0
            pos = L + np.array([0, smooth(44, 20, k), 0])
            return dict(pos=pos, yaw=yaw, anims=[('dive', 0, 1.0)], ph=ph)
        if t < 11.0:     # wings burst open, hover down
            k = (t - 9.0) / 2.0
            pos = L + np.array([0, smooth(20, 0, k ** 1.2), 0])
            wb = ss((t - 9.0) / 0.45)
            return dict(pos=pos, yaw=yaw, anims=[('dive', 0, 1 - wb), ('hover', t - 9.0, wb)], ph=ph)
        if t < 12.0:     # landing slam
            wb = ss((t - 11.0) / 0.4)
            return dict(pos=L.copy(), yaw=yaw, anims=[('hover', t - 9.0, 1 - wb), ('ground', 0, wb),
                                                      ('stomp', max(0, t - 11.0 + 0.7), 1.0)], ph=ph)
        if t < 15.5:     # three-head roar
            return dict(pos=L.copy(), yaw=yaw, anims=[('ground', 0, 1), ('roar', t - 12.0, 1)], ph=ph)
        if t < 20.0:     # hero phase roar
            return dict(pos=L.copy(), yaw=yaw, anims=[('ground', 0, 1), ('phase_roar', t - 15.7, 1)], ph=ph)
        if t < 25.0:     # stage I: take off, bank, hellfire
            k = (t - 20.0)
            up = smooth(0, 16, k / 1.5)
            ang = smooth(0, 0.9, (k - 1.0) / 3.0)
            pos = L + np.array([math.sin(ang) * 14, up, -math.cos(ang) * 14 + 14])
            yw = yaw - math.degrees(ang) * 0.8
            fly_w = ss((k - 0.3) / 0.6)
            anims = [('ground', 0, 1 - fly_w), ('hover', k, fly_w)]
            if k > 2.0:
                anims.append(('breath_r', k - 2.0, ss((k - 2.0) / 0.3)))
            return dict(pos=pos, yaw=yw, anims=anims, ph=1)
        if t < 30.0:     # stage II
            k = t - 25.0
            pos = L + np.array([10 + math.sin(k * 0.5) * 3, 15 + math.sin(k * 1.3) * 1.0, 6])
            yw = 160
            anims = [('hover', k, 1.0)]
            if k < 1.6:
                anims.append(('roar', k + 0.6, 1.0))
            elif k < 3.2:
                anims.append(('spit', k - 1.6, 1.0))
            else:
                anims.append(('breath_l', k - 3.2, ss((k - 3.2) / 0.3)))
            return dict(pos=pos, yaw=yw, anims=anims, ph=2)
        if t < 36.0:     # stage III: lands and fires the tri-beam
            k = t - 30.0
            land = ss(k / 1.2)
            pos = L + np.array([6, smooth(12, 0, k / 1.2), 2])
            anims = [('hover', k, 1 - land), ('ground', 0, land)]
            if k < 1.4:
                anims.append(('phase_roar', k + 1.2, 1.0))
            else:
                anims.append(('tri_beam', k - 1.4, ss((k - 1.4) / 0.4)))
            return dict(pos=pos, yaw=184, anims=anims, ph=3)
        if t < 41.6:     # death
            k = t - 36.0
            return dict(pos=L + np.array([6, 0, 2]), yaw=184, anims=[('ground', 0, 1), ('death', k, 1)], ph=3,
                        dead=k)
        return None

    # ------------------------------------------------------------ camera at time t
    def camera(self, t, hs):
        L = self.L
        gy = self.gy
        player = L + np.array([0, 0, 16])
        if t < 4.5:
            k = t / 4.5
            eye = lerp3(player + np.array([-3, 2.2, 7]), player + np.array([-2, 1.8, 3.5]), ss(k))
            tgt = L + np.array([0, 4 + 3 * k, 0])
            return eye, tgt, 55
        if t < 7.0:
            k = (t - 4.5) / 2.5
            eye = player + np.array([-2, 1.8, 3.5]) + np.array([0, 0, 2 * k])
            tgt = lerp3(L + np.array([0, 7, 0]), L + np.array([0, 40, 0]), ss(k * 1.2))
            return eye, tgt, smooth(55, 62, k)
        if t < 12.0:
            k = (t - 7.0) / 5.0
            eye = lerp3(L + np.array([-34, 3, 46]), L + np.array([-30, 2.5, 40]), ss(k))
            tgt = (hs['pos'] + np.array([0, 9, 0])) if hs else L + np.array([0, 30, 0])
            return eye, tgt, 50
        if t < 15.5:
            # close ups on each head (mouth positions come from the posed model)
            m = hs['mats']
            side = 'l' if t < 13.0 else ('r' if t < 14.0 else 'c')
            t0 = {'l': 12.0, 'r': 13.0, 'c': 14.0}[side]
            mouth = self.w.mouth(m, hs['pos'], hs['yaw'], side)
            fwd = np.array([-math.sin(math.radians(hs['yaw'])), 0, -math.cos(math.radians(hs['yaw']))])
            right = np.array([fwd[2], 0, -fwd[0]])
            sgn = {'l': -1, 'r': 1, 'c': 0.4}[side]
            k = (t - t0)
            eye = mouth + fwd * (10.5 - k * 1.4) + right * sgn * 5.5 + np.array([0, 0.4, 0])
            return eye, mouth + np.array([0, -0.5, 0]), 48
        if t < 20.0:
            k = (t - 15.5) / 4.5
            a = smooth(-0.55, 0.35, k)
            r = smooth(44, 36, k)
            eye = L + np.array([math.sin(a) * r, 2.0 + 4 * k, math.cos(a) * r])
            return eye, L + np.array([0, 12, 0]), 52
        if t < 25.0:
            k = (t - 20.0) / 5.0
            eye = lerp3(L + np.array([-26, 3, 40]), L + np.array([-34, 6, 26]), ss(k))
            return eye, hs['pos'] + np.array([0, 8, 0]), 52
        if t < 30.0:
            k = (t - 25.0) / 5.0
            eye = lerp3(L + np.array([38, 6, 40]), L + np.array([28, 9, 44]), ss(k))
            return eye, hs['pos'] + np.array([-4, 6, 0]), 54
        if t < 36.0:
            k = (t - 30.0) / 6.0
            eye = lerp3(L + np.array([-36, 5, 30]), L + np.array([-30, 3.5, 40]), ss(k))
            return eye, L + np.array([2, 9 - 3 * k, 18]), 58
        if t < 41.6:
            k = (t - 36.0) / 5.6
            a = smooth(0.9, 0.2, k)
            eye = L + np.array([6 + math.sin(a) * 40, 5 + 6 * k, 2 + math.cos(a) * 40])
            return eye, L + np.array([6, 6 - 2 * k, 2]), 50
        return L + np.array([0, 10, 40]), L, 50

    # ------------------------------------------------------------ effects + env
    def effects(self, t, hs, env):
        P = self.P
        L = self.L
        flash, shake, title, sub = 0.0, 0.0, None, None
        rift = 0.0
        if t < 7.0:
            if int(t * FPS) % 2 == 0:
                fx.vortex(P, L + np.array([0, 0.5, 0]), R=8, n=8)
            if t > 1.0 and int(t * FPS) % 2 == 0:
                fx.pillar(P, L, 40)
            shake = 0.04 + 0.05 * t / 7
            if 0.4 < t < 4.0:
                a = ss((t - 0.4) / 0.4) * (1 - ss((t - 3.4) / 0.6))
                title, sub = ('ABYSSAL HYDRA EGG', 'Dragon Egg + Nether Star + Blaze Rod  >  use it under open sky'), a
            rift = ss((t - 4.6) / 1.6)
            if 5.9 < t < 6.3:
                flash = 0.6 * (1 - abs(t - 6.05) / 0.25)
            if 4.8 < t < 6.0 and int(t * FPS) % 6 == 0:
                fx.bolt(P, L + np.array([math.cos(t * 7) * 10, 0, math.sin(t * 7) * 10]))
        elif t < 12.0:
            rift = 1.0 - ss((t - 9.5) / 2.0)
            if 9.0 <= t < 9.1:
                fx.burst(P, hs['pos'] + np.array([0, 8, 0]), 1.5)
                shake = 0.3
            if 11.0 <= t < 11.04:
                fx.dust_ring(P, L + np.array([0, 0.5, 0]), 5, 90, 18)
                fx.burst(P, L + np.array([0, 2, 0]), 1.2)
            if 11.0 <= t < 11.8:
                fx.shock_ring(P, L, 2 + (t - 11.0) * 26)
                shake = 0.6 * (1 - (t - 11.0) / 0.8)
        if 12.0 <= t < 15.5:
            side = 'l' if t < 13.0 else ('r' if t < 14.0 else 'c')
            if int(t * FPS) % 2 == 0:
                m = self.w.mouth(hs['mats'], hs['pos'], hs['yaw'], side)
                P.emit(m, (0, 1.5, 0), 0.4, 0.6, 0.1, (1.6, 0.8, 2.0, 1) if side != 'r' else (2.0, 1.0, 0.5, 1),
                       (0.4, 0.1, 0.6, 0), kind=1, n=3, spread=0.8, vspread=2)
            shake = 0.12
        if 15.5 <= t < 20.0:
            k = t - 15.7
            if 0.9 < k < 3.2:
                shake = 0.22
                if int(t * FPS) % 3 == 0:
                    fx.ember_rise(P, L + np.array([0, 2, 0]), 14, 4)
            if 16.6 < t < 19.6:
                a = ss((t - 16.6) / 0.5) * (1 - ss((t - 19.1) / 0.5))
                title, sub = ('VORTHANAX', 'THE ENDER HYDRA  -  KAIJU OF THE VOID'), a
        if 20.0 <= t < 25.0:
            k = t - 20.0
            if k < 0.5 and int(t * FPS) % 2 == 0:
                fx.dust_ring(P, L + np.array([0, 0.5, 0]), 4, 20, 10)
            if 0.3 < k < 2.3:
                a = ss((k - 0.3) / 0.3) * (1 - ss((k - 1.9) / 0.4))
                title, sub = ('STAGE I', 'THE AWAKENING'), a
            if k > 2.3:
                m = self.w.mouth(hs['mats'], hs['pos'], hs['yaw'], 'r')
                tgt = L + np.array([-8 + (k - 2.3) * 6, 0, 30])
                tgt[1] = self.w.ground(tgt[0], tgt[2])
                fx.breath(P, m, tgt, 'hell', n=10)
                if int(t * FPS) % 3 == 0:
                    fx.splash(P, tgt, 'hell', 4)
                shake = 0.06
        if 25.0 <= t < 30.0:
            k = t - 25.0
            if k < 0.25:
                flash = 0.8 * (1 - k / 0.25)
            if 0.2 < k < 2.4:
                a = ss((k - 0.2) / 0.3) * (1 - ss((k - 2.0) / 0.4))
                title, sub = ('STAGE II', 'THE VOID AWAKENS'), a
            body = hs['pos'] + np.array([0, 8, 0])
            for c in self.crystals:
                if int(t * FPS) % 2 == 0:
                    fx.crystal_beam(P, c + np.array([0, 3.0, 0]), body)
            if 1.6 <= k < 3.2:
                kk = k - 1.6
                for side, ts in (('l', 0.27), ('c', 0.67), ('r', 1.07)):
                    if abs(kk - ts) < DT / 2:
                        m = self.w.mouth(hs['mats'], hs['pos'], hs['yaw'], side)
                        tg = L + np.array([-14 + (ord(side) % 5) * 4, 0, 30])
                        tg[1] = self.w.ground(tg[0], tg[2])
                        self.orbs.append([m, (tg - m) / np.linalg.norm(tg - m) * 32, tg])
            if k >= 3.2:
                m = self.w.mouth(hs['mats'], hs['pos'], hs['yaw'], 'l')
                tgt = L + np.array([-6 - (k - 3.2) * 5, 0, 26])
                tgt[1] = self.w.ground(tgt[0], tgt[2])
                fx.breath(P, m, tgt, 'void', n=10)
                if int(t * FPS) % 10 == 0:
                    self.pools.append([tgt.copy(), 0.0])
        if 30.0 <= t < 36.0:
            k = t - 30.0
            if k < 0.25:
                flash = 0.9 * (1 - k / 0.25)
            if 0.2 < k < 2.4:
                a = ss((k - 0.2) / 0.3) * (1 - ss((k - 2.0) / 0.4))
                title, sub = ('STAGE III', 'APOCALYPSE OF THE THREE MAWS'), a
            if 1.4 < k:
                kk = k - 1.4
                mouths = [self.w.mouth(hs['mats'], hs['pos'], hs['yaw'], s) for s in 'lcr']
                conv = sum(mouths) / 3
                if kk < 1.2:
                    for m in mouths:
                        P.emit(m + (np.random.random(3) - 0.5) * 6, (m - (m + 0)) * 0, 0.3, 0.4, 0.1,
                               (1.8, 1.2, 2.0, 1), (1, 0.5, 1.6, 0), kind=1)
                else:
                    sweep = (kk - 1.2) / 3.0
                    end = L + np.array([-14 + sweep * 30, 0, 46 - sweep * 4])
                    end[1] = self.w.ground(end[0], end[2]) + 0.2
                    for m in mouths:
                        fx.beam(P, m, conv, 0.9)
                    fx.beam(P, conv, end, 1.6)
                    if int(t * FPS) % 6 == 0:
                        fx.burst(P, end, 0.6, n=16)
                    shake = 0.18
                    env['plight'] = tuple(end + np.array([0, 2, 0]))
                    env['plight_col'] = (2.2, 1.0, 2.6)
                    env['plight_rad'] = 22.0
            if int(t * FPS) % 20 == 0 and k > 0.5:
                fx.bolt(P, L + np.array([np.random.uniform(-30, 30), 0, np.random.uniform(10, 40)]) * np.array([1, 0, 1])
                        + np.array([0, self.gy, 0]))
        if 36.0 <= t < 41.6:
            k = t - 36.0
            body = self.L + np.array([6, 5 - min(k, 3) * 1.2, 2])
            if 0.6 < k < 4.6 and int(t * FPS) % 2 == 0:
                fx.death_rays(P, body, 2)
            if 4.6 <= k < 4.64:
                fx.burst(P, body, 2.5, n=80)
            if 4.55 < k < 5.2:
                flash = max(0, 1 - abs(k - 4.7) / 0.5)
            shake = 0.1 if k < 4.6 else 0.0
            if k > 4.9:
                a = ss((k - 4.9) / 0.4)
                title, sub = ('VORTHANAX HAS FALLEN', 'Hydra Egg  +  Hydra Scales  +  Void Heart  +  Rift Shards  +  60,000 XP'), a
        # acid pools + orbs
        for pool in self.pools:
            pool[1] += DT
            if pool[1] < 4 and int(t * FPS) % 3 == 0:
                P.emit(pool[0] + np.array([np.random.uniform(-2.5, 2.5), 0.3, np.random.uniform(-2.5, 2.5)]),
                       (0, 0.6, 0), 1.6, 1.4, 3.2, (0.7, 0.15, 0.95, 0.6), (0.15, 0.02, 0.3, 0), kind=0)
        for o in list(self.orbs):
            o[0] = o[0] + o[1] * DT
            fx.orb(P, o[0], o[1])
            if np.linalg.norm(o[0] - o[2]) < 1.5 or o[0][1] < o[2][1]:
                fx.burst(P, o[2], 0.8, n=24)
                shake = max(shake, 0.15)
                self.orbs.remove(o)
        return flash, shake, title, sub, rift

    def run(self, t0=0.0, t1=41.6, write=True, still_times=()):
        self.orbs = []
        frames_dir = f'{OUTDIR}/frames'
        os.makedirs(frames_dir, exist_ok=True)
        n0, n1 = int(t0 * FPS), int(t1 * FPS)
        stills_out = {}
        for fi in range(n0, n1):
            t = fi * DT
            env = dict(self.base_env)
            # the boss darkens the sky
            dark = ss((t - 9.0) / 6.0) * 0.45 + ss((t - 30.0) / 2.0) * 0.4
            for k in ('sky_top', 'sky_hor', 'sun_col', 'amb_top', 'fog_col', 'cloud_col', 'sun_disc'):
                env[k] = tuple(np.array(env[k]) * (1 - dark))
            env['sky_hor'] = tuple(np.array(env['sky_hor']) + np.array([0.10, 0.02, 0.18]) * dark)
            env['stars'] = 0.15 + dark
            hs = self.hydra(t)
            dyn = None
            if hs:
                self.w.set_phase(hs['ph'])
                mesh, mats = self.w.hydra_mesh_w(hs['pos'], hs['yaw'], hs['anims'], t, base=not hs.get('dead'))
                hs['mats'] = mats
                dyn = mesh
            # player mannequin during the ritual
            if t < 12.0:
                pm = model_mesh(self.man, bone_matrices(self.man, {}), world_matrix(self.L + np.array([0, 0, 16]), 0, 1 / 16), 2)
                dyn = pm if dyn is None else np.vstack([dyn, pm])
            for c in self.crystals:
                if 25.0 <= t < 36.0:
                    cm = model_mesh(self.w.CM, bone_matrices(self.w.CM, {'spin': {'rot': [0, t * 60, 0], 'pos': [0, math.sin(t * 2) * 1.2, 0]}}),
                                    world_matrix(c, 0, 1 / 16), 3)
                    dyn = cm if dyn is None else np.vstack([dyn, cm])
            eye, tgt, fov = self.camera(t, hs)
            flash, shake, title, sub, rift = self.effects(t, hs, env)
            env['rift_amt'] = rift
            env['rift_dir'] = tuple((self.L + np.array([0, 44, 0]) - np.asarray(eye)) /
                                    np.linalg.norm(self.L + np.array([0, 44, 0]) - np.asarray(eye)))
            env['shadow_center'] = tuple(self.L)
            self.P.step(DT)
            parts = self.P.array()
            sh = (np.random.uniform(-1, 1) * shake, np.random.uniform(-1, 1) * shake)
            bars = 0.09 if (t < 20.0 or t > 36.0) else 0.0
            img = self.w.R.render(eye, tgt, dyn, env, particles=parts, fov=fov, t=t, flash=flash, bars=bars, shake=sh)
            if title:
                sz = 104 if len(title[0]) < 12 else 78
                img = stills.overlay(img, title[0], title[1], alpha=sub, y=0.80 if t > 4.5 else 0.86, size=sz)
            for name, ts in still_times:
                if abs(t - ts) < DT / 2:
                    stills_out[name] = img.copy()
            if write:
                Image.fromarray(img).save(f'{frames_dir}/f{fi:05d}.png', compress_level=1)
            if fi % 60 == 0:
                print('frame', fi, 't=%.2f' % t, 'particles', len(self.P.p), flush=True)
        return stills_out


if __name__ == '__main__':
    t0 = float(sys.argv[1]) if len(sys.argv) > 1 else 0.0
    t1 = float(sys.argv[2]) if len(sys.argv) > 2 else 41.6
    D = Director()
    D.run(t0, t1)
