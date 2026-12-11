"""Preview video for PYRATHRAX, THE CALDERA HYDRA, rendered in the Caldera of the Ember Abyss - built from the
real structure (py_world, at its SITES.abyssCaldera tiles) with the add-on's own block textures and vanilla
look-alikes - with the boss's shipped model, stage textures, glow overlay (the charge climbing the necks, the
molten-breath beam) and animations, and the vorthanax:py_fx effect models (magma bombs, meteors, lava pillars,
shockwave rings, the lava wave, impact flares) layered with particles like the py_* ones. The timing of each
shot follows pyrathrax.js (the rise, the volley, the breath, the geysers, the crown eruption, the lava wave).

  python3 py_video.py                 -> every shot, the soundtrack and preview/pyrathrax_preview.mp4
  python3 py_video.py rise sweep      -> just those shots (preview/frames_py/<shot>_#####.png)
  python3 py_video.py mux             -> only assemble the frames already rendered + the soundtrack
  python3 py_video.py hero            -> preview/pyrathrax_hero.png (1920x1080)
  ONLY=12,40 python3 py_video.py rise -> render just those frames of a shot (a quick look)
"""
import os, sys, glob, math, random, shutil, subprocess, time, wave, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
import scene, py_world, py_anims, py_look, gen_pyrathrax
from geo import bone_matrices
from molang import pose_from_anims
from render import Renderer, model_mesh, world_matrix

W, H, FPS = 1280, 720, 30
DT = 1.0 / FPS
OUT = os.path.join(P.PREVIEW, 'frames_py')
TEXDIR = os.path.join(P.ROOT, 'assets_src', 'textures', 'blocks')
rng = np.random.default_rng(31)

# ---------------------------------------------------------------- the arena (SITES.abyssCaldera)
ORIGIN = py_world.ORIGIN                       # world position of the combined 128 x 128 grid's local (0, 0, 0)
EMERGE = (0.5, -239.5)                         # SITES.abyssCaldera.emerge + 0.5: the middle of the magma lake
ALTAR = np.array([0.5, 87.0, -205.5])          # the altar dais (SITES.abyssCaldera.altar)
SPOT = np.array([0.5, 87.0, -203.5])           # where the summoner stands
RISE_DEPTH, RISE = 12, py_anims.RISE           # pyrathrax.js RISE_DEPTH / RISE_TICKS (3.5 s)
BEAM_SEG, BEAM_N = 4.125, 14                   # blocks per breath-beam segment, segments

# vanilla blocks the Caldera uses: (rgb, variation, speck rgb, speck chance, pattern)
VANILLA = {
    'blackstone': ((44, 38, 44), 0.24, (26, 22, 28), 0.25, None),
    'polished_blackstone': ((60, 54, 64), 0.08, None, 0.0, None),
    'polished_blackstone_bricks': ((52, 46, 56), 0.12, None, 0.0, 'brick'),
    'cracked_polished_blackstone_bricks': ((48, 42, 52), 0.16, (24, 20, 26), 0.14, 'brick'),
    'gilded_blackstone': ((44, 38, 44), 0.22, (228, 170, 54), 0.16, None),
    'basalt': ((80, 80, 88), 0.14, (54, 54, 60), 0.2, 'stripe'),
    'polished_basalt': ((100, 100, 108), 0.08, (72, 72, 78), 0.1, 'stripe'),
    'smooth_basalt': ((68, 68, 74), 0.1, None, 0.0, None),
    'magma': ((128, 46, 16), 0.25, (255, 150, 40), 0.24, None),
    'lava': ((226, 92, 16), 0.2, (255, 198, 72), 0.3, None),
    'shroomlight': ((240, 148, 70), 0.14, (255, 214, 140), 0.2, None),
    'orange_stained_glass': ((232, 118, 28), 0.05, None, 0.0, 'glass'),
    'red_stained_glass': ((178, 40, 30), 0.05, None, 0.0, 'glass'),
    'nether_bricks': ((48, 24, 30), 0.14, None, 0.0, 'brick'),
    'red_nether_bricks': ((88, 12, 14), 0.14, None, 0.0, 'brick'),
    'blast_furnace': ((92, 92, 98), 0.12, (50, 50, 56), 0.15, None),
    'anvil': ((62, 62, 66), 0.08, None, 0.0, None),
    'smithing_table': ((64, 46, 40), 0.16, (36, 26, 24), 0.2, None),
}
SKIP = {'chain', 'lantern', 'iron_bars', 'air'}
GLOW = {'lava': 0.6, 'magma': 0.45, 'shroomlight': 0.65, 'molten_crust': 0.5, 'magma_vent': 0.6}
SEE = {'orange_stained_glass', 'red_stained_glass'}
FACES = [((0, 1, 0), 'up'), ((0, -1, 0), 'down'), ((1, 0, 0), 'side'), ((-1, 0, 0), 'side'),
         ((0, 0, 1), 'side'), ((0, 0, -1), 'side')]


def block_name(b):
    return b.split('[')[0].split(':')[-1]


def _tile(name, seed):
    """16x16 RGBA: the add-on's own texture, or a procedural vanilla look-alike"""
    f = os.path.join(TEXDIR, name + '.png')
    if os.path.exists(f):
        return np.array(Image.open(f).convert('RGBA'))[:16, :16]
    col, var, speck, sp, pat = VANILLA.get(name, ((120, 120, 120), 0.2, None, 0.0, None))
    t = scene._tile(col, var, speck, sp, seed)
    a = np.full((16, 16), 255, np.uint8)
    if pat == 'brick':
        for y in range(16):
            if y % 4 == 3:
                t[y] *= 0.66
            else:
                t[y, (0 if (y // 4) % 2 else 8) % 16] *= 0.7
    elif pat == 'stripe':
        for x in range(0, 16, 4):
            t[:, x] *= 0.78
    elif pat == 'glass':
        a[:] = 90
        a[0, :] = a[-1, :] = a[:, 0] = a[:, -1] = 210
    return np.dstack([np.clip(t, 0, 255).astype(np.uint8), a])


def atlases(names):
    """256x256 atlases: opaque (slot 1), emissive (slot 3: alpha = 1 - glow), translucent (slot 4)"""
    names = sorted(names)
    idx = {n: ((i % 16) * 16, (i // 16) * 16) for i, n in enumerate(names)}
    op, em, tr = (np.zeros((256, 256, 4), np.uint8) for _ in range(3))
    for i, n in enumerate(names):
        x, y = idx[n]
        im = _tile(n, 200 + i)
        op[y:y + 16, x:x + 16] = im
        lum = im[..., :3].astype(float).mean(-1) / 255.0
        e = im.copy()
        e[..., 3] = (255 * (1 - np.clip(GLOW.get(n, 0.0) * (0.5 + lum), 0, 1))).astype(np.uint8)
        em[y:y + 16, x:x + 16] = e
        tr[y:y + 16, x:x + 16] = im
    return [Image.fromarray(a) for a in (op, em, tr)], idx


def caldera_blocks():
    """world (x, y, z) -> block name for the whole Caldera"""
    G = py_world.grid()
    ox, oy, oz = ORIGIN
    out = {}
    for (x, y, z), b in G.b.items():
        n = block_name(b)
        if n not in SKIP:
            out[(x + ox, y + oy, z + oz)] = n
    return out


def _pack(Pq, UV, N, T):
    if not Pq:
        return None
    Pq = np.array(Pq, float)
    UV = np.array(UV, float) / 256.0
    ii = [0, 1, 2, 0, 2, 3]
    pos = Pq[:, ii, :].reshape(-1, 3)
    uv = UV[:, ii, :].reshape(-1, 2)
    nrm = np.repeat(np.array(N, float), 6, axis=0)
    tid = np.repeat(np.array(T, float), 6)[:, None]
    return np.hstack([pos, nrm, uv, tid]).astype('f4')


def voxel_meshes(blocks, idx):
    """(solid mesh, translucent mesh); faces between two solid blocks are culled, and every underside (the camera
    never looks up at the floating crater)"""
    out = {False: ([], [], [], []), True: ([], [], [], [])}
    for (x, y, z), name in blocks.items():
        see = name in SEE
        u0, v0 = idx[name]
        for (dx, dy, dz), face in FACES:
            if dy == -1:
                continue
            nb = blocks.get((x + dx, y + dy, z + dz))
            if nb is not None and (nb not in SEE or nb == name):
                continue
            if dy == 1:
                c = [(x, y + 1, z), (x + 1, y + 1, z), (x + 1, y + 1, z + 1), (x, y + 1, z + 1)]
            elif dx == 1:
                c = [(x + 1, y + 1, z + 1), (x + 1, y + 1, z), (x + 1, y, z), (x + 1, y, z + 1)]
            elif dx == -1:
                c = [(x, y + 1, z), (x, y + 1, z + 1), (x, y, z + 1), (x, y, z)]
            elif dz == 1:
                c = [(x, y + 1, z + 1), (x + 1, y + 1, z + 1), (x + 1, y, z + 1), (x, y, z + 1)]
            else:
                c = [(x + 1, y + 1, z), (x, y + 1, z), (x, y, z), (x + 1, y, z)]
            Pq, UV, N, T = out[see]
            Pq.append(c)
            UV.append([(u0, v0), (u0 + 16, v0), (u0 + 16, v0 + 16), (u0, v0 + 16)])
            N.append((dx, dy, dz))
            T.append(4 if see else (3 if name in GLOW else 1))
    return [_pack(*out[k]) for k in (False, True)]


def env_video():
    """the Abyss's ash-red haze, pushed back so the whole crater reads"""
    e = py_look.env_abyss()
    e.update(fog_near=110, fog_far=390, shadow_radius=80, glow_gain=1.25, vignette=0.42, clouds=0.3,
             sun_col=(0.98, 0.64, 0.46), amb_top=(0.32, 0.19, 0.16), amb_bot=(0.15, 0.07, 0.06))
    return e


GLOW_DIM = 0.62     # the charge glow and the breath beam, dimmed: the game shows them flat, this renderer adds bloom
FX_BONES = {'bomb': {'bomb'}, 'meteor': {'meteor', 'meteor_tail'}, 'pillar': {'pillar'}, 'ring': {'ring'},
            'flare': {'flare'}, 'wave': {f'wseg{k}' for k in range(gen_pyrathrax.WAVE_SEGS)}}


class Stage:
    """the renderer with the Caldera loaded, the boss, the effect models and ground queries"""

    def __init__(self, w=W, h=H):
        t0 = time.time()
        self.R = Renderer(w, h)
        self.blocks = caldera_blocks()
        (op, em, tr), idx = atlases(set(self.blocks.values()))
        self.R.load_texture(1, op)
        self.R.load_texture(3, em)
        self.R.load_texture(4, tr)
        solid, see = voxel_meshes(self.blocks, idx)
        self.R.add_static(solid)
        if see is not None:
            self.R.add_translucent(see)
        self.solid = {k for k, n in self.blocks.items() if n not in SEE}
        self.top = {}
        for (x, y, z) in self.solid:
            if y + 1 > self.top.get((x, z), -99):
                self.top[(x, z)] = y + 1
        self.py = py_look.PY(True)
        self.fxM = gen_pyrathrax.fx_model()
        fxtex = gen_pyrathrax.fx_paint(self.fxM)
        self.fxA = {k.split('.')[-1]: v for k, v in gen_pyrathrax.fx_anims()['animations'].items()}
        a1 = self.py.atlas[1]
        self.pw, self.ph = a1.width, a1.height
        self.fw, self.fh = fxtex.width, fxtex.height
        self.AW, self.AH = max(self.pw, self.fw), self.ph + self.fh
        self.atlas = {}
        for ph in (1, 2, 3, 'dead'):
            im = Image.new('RGBA', (self.AW, self.AH), (0, 0, 0, 255))
            a = np.array(self.py.atlas[ph])
            a[self.py.M.tex_h:, :, :3] = (a[self.py.M.tex_h:, :, :3] * GLOW_DIM).astype(np.uint8)
            im.paste(Image.fromarray(a), (0, 0))
            im.paste(fxtex, (0, self.ph))
            self.atlas[ph] = im
        self.phase = None
        self.set_phase(1)
        self.env = env_video()
        print(f'stage: {len(self.blocks)} blocks, {len(solid) // 6} faces, {time.time() - t0:.1f}s', flush=True)

    def set_phase(self, ph):
        if ph != self.phase:
            self.R.load_texture(0, self.atlas[ph])
            self.phase = ph

    def ground(self, x, z):
        return self.top.get((int(math.floor(x)), int(math.floor(z))), 86)

    def floor(self, x, z, r=3.0):
        """where the boss stands: the median ground under its footprint (like kaiju_core's footprint rows)"""
        return float(np.median([self.ground(x + dx, z + dz) for dx in np.linspace(-r, r, 5) for dz in np.linspace(-r, r, 5)]))

    def cam_clear(self, eye, clear=2.0):
        e = np.array(eye, float)
        g = max(self.ground(e[0] + dx, e[2] + dz) for dx in (-1, 0, 1) for dz in (-1, 0, 1))
        e[1] = max(e[1], g + clear)
        return e

    def ray(self, a, d, L=60.0, step=0.25):
        """first solid block along a ray (pyrathrax.js rayDist); None if nothing within L"""
        a = np.asarray(a, float)
        d = np.asarray(d, float) / np.linalg.norm(d)
        s = 0.0
        while s < L:
            p = a + d * s
            if (int(math.floor(p[0])), int(math.floor(p[1])), int(math.floor(p[2]))) in self.solid:
                return p
            s += step
        return None

    def boss(self, lst, pos, yaw, lt, charge=0, heads=0, beam=0, still=False):
        dyn, at = self.py.mesh(lst, pos, yaw, lt, charge, heads, beam, still=still)
        dyn[:, 6] *= self.pw / self.AW
        dyn[:, 7] *= self.ph / self.AH
        return dyn, at

    def fx(self, kind, pos, yaw, life):
        """one vorthanax:py_fx entity of `kind`, `life` seconds after it was spawned"""
        life = max(life, 0.02)        # at 0 the pillar and the wave have zero height: a degenerate matrix, NaN normals
        pose = pose_from_anims([(self.fxA[kind], life)], {'Q': {'life_time': life}})
        mats = bone_matrices(self.fxM, pose)
        hidden = [b for b in self.fxM.order if b not in FX_BONES[kind]]
        m = model_mesh(self.fxM, mats, world_matrix(np.array(pos, float), yaw, 1 / 16), 0, hidden=hidden)
        if len(m):
            # a bone scaled flat (the ring at the end of its life) has no normals: drop those quads, the game shows nothing
            q = m.reshape(-1, 6, m.shape[1])
            nl = np.linalg.norm(q[:, 0, 3:6], axis=1)
            m = q[np.isfinite(q).all(axis=(1, 2)) & (nl > 0.5)].reshape(-1, m.shape[1])
            m[:, 6] *= self.fw / self.AW
            m[:, 7] = (m[:, 7] * self.fh + self.ph) / self.AH
        return m

    def render(self, eye, tgt, dyn, env=None, P=None, fov=60, t=0.0, flash=0.0, shake=(0, 0)):
        if isinstance(dyn, list):
            dyn = [d for d in dyn if d is not None and len(d)]
            dyn = np.vstack(dyn) if dyn else None
        return self.R.render(tuple(eye), tuple(tgt), dyn, env or self.env, particles=P.array() if P is not None else None,
                             fov=fov, t=t, flash=flash, shake=shake)


# ---------------------------------------------------------------- fire, smoke and stone (the py_* particles)
F_HOT = (2.4, 1.9, 1.1, 1.0)       # white-hot
F_MID = (2.1, 0.9, 0.22, 1.0)      # orange flame
F_OUT = (0.45, 0.06, 0.0, 0.0)     # dying to dark red
EMB = (2.6, 1.3, 0.35, 1.0)
SMOKE0, SMOKE1 = (0.30, 0.22, 0.19, 0.6), (0.07, 0.05, 0.04, 0.0)
ROCK0, ROCK1 = (0.24, 0.20, 0.20, 1.0), (0.10, 0.08, 0.08, 0.0)


def embers(P, pos, n=6, spread=1.0, up=3.0):
    P.emit(pos, (0, up, 0), 1.6, 0.28, 0.08, EMB, F_OUT, kind=1, grav=-0.6, drag=0.8, n=n, spread=spread, vspread=1.4)


def flame(P, pos, n=3, size=1.4, up=2.2, spread=0.6):
    P.emit(pos, (0, up, 0), 0.55, size, size * 0.3, F_MID, F_OUT, kind=0, drag=1.2, n=n, spread=spread, vspread=0.8)


def smoke(P, pos, n=2, size=2.6, up=2.0, spread=1.0):
    P.emit(pos, (0, up, 0), 2.6, size * 0.6, size * 1.6, SMOKE0, SMOKE1, kind=0, drag=0.6, n=n, spread=spread, vspread=0.6)


def splash(P, pos, n=8, speed=5.0):
    P.emit(pos, (0, speed, 0), 1.0, 0.45, 0.15, F_HOT, F_OUT, kind=1, grav=-14, drag=0.2, n=n, spread=0.5, vspread=speed * 0.55)


def debris(P, pos, n=6, speed=6.0):
    P.emit(pos, (0, speed, 0), 1.2, 0.5, 0.3, ROCK0, ROCK1, kind=1, grav=-16, drag=0.3, n=n, spread=0.8, vspread=speed * 0.6)


def ground_ring(P, g, r0=1.0, speed=16.0, n=28, col=F_MID):
    for k in range(n):
        a = k / n * math.tau
        d = np.array([math.cos(a), 0, math.sin(a)])
        P.emit(np.asarray(g, float) + d * r0 + (0, 0.3, 0), d * speed, 0.7, 1.0, 0.3, col, F_OUT, kind=0, drag=1.0)


def warn_circle(P, st, g, r=2.5, n=14, col=(1.8, 0.5, 0.1, 1.0)):
    for k in range(n):
        a = k / n * math.tau + random.random() * 0.2
        p = np.asarray(g, float) + (math.cos(a) * r, 0, math.sin(a) * r)
        P.emit((p[0], st.ground(p[0], p[2]) + 0.15, p[2]), (0, 0.3, 0), 0.25, 0.5, 0.3, col, F_OUT, kind=1)


def blast(P, g, big=False):
    """pyrathrax.js blast(): a white flare, a ring of fire, embers, sparks, lava splash, debris, big smoke"""
    g = np.asarray(g, float)
    k = 1.6 if big else 1.0
    P.emit(g + (0, 1, 0), (0, 0, 0), 0.35, 5 * k, 7 * k, F_HOT, F_OUT, kind=0)
    ground_ring(P, g, 1.0, 14 * k, n=int(24 * k))
    embers(P, g + (0, 1, 0), n=int(14 * k), spread=1.5, up=5)
    splash(P, g + (0, 0.5, 0), n=int(12 * k), speed=7 * k)
    debris(P, g + (0, 0.5, 0), n=int(8 * k), speed=7 * k)
    smoke(P, g + (0, 1.5, 0), n=int(4 * k), size=3.5 * k, up=2.5, spread=1.5)


def mouth_burst(P, m, d, n=4):
    """flame thrown out of an open maw along d"""
    d = np.asarray(d, float)
    P.emit(m, d * 6 + (0, 1, 0), 0.4, 0.6, 1.5, F_MID, F_OUT, kind=0, drag=1.5, n=n, spread=0.3, vspread=1.2)
    P.emit(m, d * 7, 0.6, 0.18, 0.08, EMB, F_OUT, kind=1, grav=-3, drag=0.5, n=n, spread=0.6, vspread=2.0)


# ---------------------------------------------------------------- helpers
def ss(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def ease_in_out(x):
    """kaiju_core.easeInOut"""
    x = min(1.0, max(0.0, x))
    return 2 * x * x if x < 0.5 else 1 - (-2 * x + 2) ** 2 / 2


def title_alpha(t, t_in, t_out, fade=0.5):
    return ss((t - t_in) / fade) * (1 - ss((t - t_out) / fade))


def yaw_to(src, dst):
    return math.degrees(math.atan2(-(dst[0] - src[0]), -(dst[2] - src[2])))


def fwd_of(yaw):
    a = math.radians(yaw)
    return np.array([-math.sin(a), 0.0, -math.cos(a)])


def right_of(f):
    return np.array([-f[2], 0.0, f[0]])


def save(img, seg, i):
    Image.fromarray(np.asarray(img)).save(os.path.join(OUT, f'{seg}_{i:05d}.png'), compress_level=1)


def only_frames():
    s = os.environ.get('ONLY')
    return {int(x) for x in s.split(',')} if s else None


def shake(amt):
    return ((random.random() - .5) * amt, (random.random() - .5) * amt)


def caption(img, title, sub, a, y=0.86, size=78, color=(255, 120, 30), fill=(255, 236, 208), sub_color=(250, 220, 190)):
    """a title with an ember glow behind it and a subtitle (like stills.overlay, in the Caldera's colours)"""
    if a <= 0:
        return img
    im = Image.fromarray(img) if isinstance(img, np.ndarray) else img
    Wd, Hd = im.size
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
    if title:
        f = ImageFont.truetype(P.FONT_TITLE, int(size * Wd / 1280))
        tw = ImageDraw.Draw(layer).textlength(title, font=f)
        x, yy = (Wd - tw) / 2, Hd * y - size * Wd / 1280
        glow = Image.new('RGBA', im.size, (0, 0, 0, 0))
        ImageDraw.Draw(glow).text((x, yy), title, font=f, fill=color + (int(255 * a),))
        layer = Image.alpha_composite(layer, glow.filter(ImageFilter.GaussianBlur(14)))
        d = ImageDraw.Draw(layer)
        d.text((x + 3, yy + 4), title, font=f, fill=(0, 0, 0, int(170 * a)))
        d.text((x, yy), title, font=f, fill=fill + (int(255 * a),))
    if sub:
        d = ImageDraw.Draw(layer)
        f2 = ImageFont.truetype(P.FONT_SUB, int(30 * Wd / 1280))
        try:
            f2.set_variation_by_axes([700])
        except Exception:
            pass
        tw = d.textlength(sub, font=f2)
        x, yy = (Wd - tw) / 2, Hd * y + 14 * Wd / 1280
        d.text((x + 2, yy + 2), sub, font=f2, fill=(0, 0, 0, int(180 * a)))
        d.text((x, yy), sub, font=f2, fill=sub_color + (int(255 * a),))
    return np.asarray(Image.alpha_composite(im.convert('RGBA'), layer).convert('RGB'))


def fire_light(env, at, k, where=('body', 'chest'), rad=40):
    """the boss's own magma glow on its surroundings, k = 0..1+"""
    e = dict(env)
    e['plight'] = tuple(at(*where))
    e['plight_col'] = (1.6 * k, 0.6 * k, 0.15 * k)
    e['plight_rad'] = rad
    return e


def lake(st):
    return np.array([EMERGE[0], st.floor(*EMERGE, r=2.0), EMERGE[1]])


def boil(P, st, L, n=2, R=7.0):
    """the magma lake boiling (pyrathrax.js startSummon)"""
    for _ in range(n):
        a, r = random.uniform(0, math.tau), random.uniform(0, R)
        p = L + np.array([math.cos(a) * r, 0, math.sin(a) * r])
        g = (p[0], st.ground(p[0], p[2]) + 0.2, p[2])
        splash(P, g, n=4, speed=4)
        if random.random() < 0.5:
            smoke(P, g, n=1, size=2.2)
        if random.random() < 0.3:
            embers(P, g, n=3)


# ---------------------------------------------------------------- shot 1: the Caldera
def shot_open(st, dur=3.0, seg='py1_open'):
    random.seed(11)
    Pt = scene.Particles()
    st.set_phase(1)
    only = only_frames()
    L = lake(st)
    egg = ALTAR + np.array([0, 1.4, 0])
    for i in range(int(dur * FPS)):
        t = i * DT
        k = ss(t / dur)
        eye = np.array([38 - 30 * k, 136 - 24 * k, -148 - 10 * k])
        tgt = np.array([0 + 2 * k, 84, -238 + 10 * k])
        if i % 3 == 0:
            for _ in range(2):    # ash and cinders drifting over the crater
                p = L + np.array([random.uniform(-60, 60), random.uniform(4, 30), random.uniform(-60, 60)])
                P_ = Pt
                P_.emit(p, (random.uniform(-.5, .5), -0.4, random.uniform(-.5, .5)), 3.0, 0.3, 0.1, EMB, F_OUT, kind=1, drag=0.4)
        if abs(t - 1.8) < DT / 2:       # the Abyssal Hydra Egg is used at the altar
            Pt.emit(egg, (0, 0, 0), 0.8, 3, 9, (2.2, 1.0, 2.2, 1.0), (0.4, 0.1, 0.5, 0.0), kind=0)
            ground_ring(Pt, ALTAR, 0.8, 10, n=24, col=(2.0, 0.8, 2.0, 1.0))
        if t > 2.0 and i % 2 == 0:      # ...and the magma lake begins to boil
            boil(Pt, st, L, n=2 + int((t - 2.0) * 3))
        Pt.step(DT)
        if only is not None and i not in only:
            continue
        env = dict(st.env)
        if t > 1.8:
            env['plight'] = tuple(egg)
            env['plight_col'] = (1.4, 0.5, 1.6) if t < 2.3 else (0.6, 0.25, 0.7)
            env['plight_rad'] = 18
        img = st.render(eye, tgt, None, env, Pt, fov=56, t=t)
        img = caption(img, 'THE CALDERA', 'Ember Abyss  -  the forge of the Caldera Hydra', title_alpha(t, 0.25, dur - 0.35),
                      y=0.84, size=74)
        save(img, seg, i)


# ---------------------------------------------------------------- shot 2: it rises out of the magma lake and roars
NECK_T = {1: py_anims.NECK_RISE[1], 2: py_anims.NECK_RISE[2], 0: py_anims.NECK_RISE[0]}
ROAR_T = py_anims.EMERGE_ROAR


def shot_rise(st, dur=7.6, seg='py2_rise', T0=0.4):
    random.seed(12)
    Pt = scene.Particles()
    st.set_phase(1)
    only = only_frames()
    L = lake(st)
    yaw = yaw_to(L, SPOT)
    f = fwd_of(yaw)
    Rr = right_of(f)
    hd0 = None
    burst = set()
    for i in range(int(dur * FPS)):
        t = i * DT
        e = t - T0
        dyn, at, ch, heads = None, None, 0, 0
        if e >= 0:
            y = L[1] - RISE_DEPTH * (1 - ease_in_out(e / RISE))
            lit = sum(b for h, b in ((1, 2), (2, 4), (0, 1)) if e >= NECK_T[h])
            heads = 15 if ROAR_T <= e < 7.4 else lit
            ch = 8 if ROAR_T <= e < 7.4 else (6 if lit else 0)
            dyn, at = st.boss([('idle', t), ('emerge', e)], (L[0], y, L[2]), yaw, t, charge=ch, heads=heads)
            if hd0 is None and e >= NECK_T[0]:
                hd0 = at('head0', 'eye0')
            for h in (1, 2, 0):        # each neck bursts up out of the lava
                if e >= NECK_T[h] and h not in burst:
                    burst.add(h)
                    m = at(f'head{h}', f'mouth{h}')
                    g = np.array([m[0], L[1] + 0.2, m[2]])
                    splash(Pt, g, n=30, speed=9)
                    debris(Pt, g, n=8, speed=8)
                    embers(Pt, g + (0, 1, 0), n=12, spread=1.5, up=6)
                    smoke(Pt, g + (0, 1.5, 0), n=3, size=3.0, up=3, spread=1.5)
            if 1.4 < e < RISE + 0.6 and i % 2 == 0:      # lava pouring off the shell as it breaks the surface
                for _ in range(3):
                    a = random.uniform(0, math.tau)
                    p = L + np.array([math.cos(a) * 7, 0, math.sin(a) * 9])
                    splash(Pt, (p[0], L[1] + 0.3, p[2]), n=3, speed=3)
            if e >= ROAR_T - 0.1 and abs(e - ROAR_T) < DT / 2:     # the roar: a ring of heat
                ground_ring(Pt, L, 4.0, 26, n=48, col=F_HOT)
                for h in (0, 1, 2):
                    mouth_burst(Pt, at(f'head{h}', f'mouth{h}'), f, n=5)
            if ROAR_T <= e < 7.2 and i % 3 == 0:
                for h in (0, 1, 2):
                    mouth_burst(Pt, at(f'head{h}', f'mouth{h}'), f, n=1)
                embers(Pt, at('vent0', 'crown'), n=4, up=6)
            if e > 2.0 and i % 4 == 0:
                smoke(Pt, at('vent0', 'crown'), n=1, size=3.0, up=3)
        if e < RISE + 0.5 and i % 2 == 0:
            boil(Pt, st, L, n=3 if e < 0 else 2, R=7.5)
        Pt.step(DT)
        if only is not None and i not in only:
            continue
        # camera: low on the floor south of the lake, then onto the heads as they roar
        u = ss(t / 5.0)
        eyeA = np.array([L[0] + 18 - 6 * u, L[1] + 7 + 3 * u, L[2] + 40 - 6 * u])
        tgtA = L + np.array([0, 3 + 11 * ss((e - 1.0) / 3.5), 0])
        if hd0 is None:
            eye, tgt = eyeA, tgtA
        else:
            w = ss((e - NECK_T[0]) / 1.2)
            eyeB = hd0 + f * 36 + Rr * 13 + np.array([0, -7, 0])
            tgtB = hd0 + np.array([0, -6.5, 0])
            eye, tgt = eyeA * (1 - w) + eyeB * w, tgtA * (1 - w) + tgtB * w
        eye = st.cam_clear(eye)
        sh = 0.0
        if 0 <= e < RISE:
            sh = 0.1 + 0.1 * min(1.0, e / 2)
        if ROAR_T <= e < 7.2:
            sh = 0.55 * (1 - (e - ROAR_T) / 1.4) + 0.08
        env = fire_light(st.env, at, ch / 8 * (1.5 if ROAR_T <= e < ROAR_T + 0.5 else 1.0)) if at is not None else st.env
        img = st.render(eye, tgt, dyn, env, Pt, fov=56, t=t, flash=0.12 * max(0.0, 1 - abs(e - ROAR_T) / 0.2), shake=shake(sh))
        img = caption(img, 'PYRATHRAX', 'THE CALDERA HYDRA  -  rises from the magma lake', title_alpha(t, 6.2, dur + 1),
                      y=0.86, size=96)
        save(img, seg, i)


# ---------------------------------------------------------------- shot 3: the magma volley
VOLLEY_POS, VOLLEY_YAW = (18.0, -258.0), 90.0      # on the open north floor, spitting west


def shot_volley(st, dur=3.0, seg='py3_volley'):
    random.seed(13)
    Pt = scene.Particles()
    st.set_phase(1)
    only = only_frames()
    pos = np.array([VOLLEY_POS[0], st.floor(*VOLLEY_POS), VOLLEY_POS[1]])
    f = fwd_of(VOLLEY_YAW)
    Rr = right_of(f)
    bombs = []           # [t0, from, to, landed]
    pools = []           # [t0, g]
    order = sorted(py_anims.VOLLEY_AT.items(), key=lambda kv: kv[1])
    targets = {1: pos + f * 21 - Rr * 8, 0: pos + f * 25, 2: pos + f * 21 + Rr * 8}
    for i in range(int(dur * FPS)):
        t = i * DT
        heads, ch = 0, 0
        for h, ts in order:          # the glow climbs each neck in turn (pyrathrax.js volley: VOLLEY_CHG)
            if ts - py_anims.VOLLEY_CHARGE <= t < ts + 0.1:
                heads = 1 << h
                ch = min(8, 1 + int((t - (ts - py_anims.VOLLEY_CHARGE)) / py_anims.VOLLEY_CHARGE * 8))
        dyn, at = st.boss([('idle', t), ('volley', t)], pos, VOLLEY_YAW, t, charge=ch, heads=heads)
        for h, ts in order:
            if abs(t - ts) < DT / 2:
                m = at(f'head{h}', f'mouth{h}')
                g = targets[h].copy()
                g[1] = st.ground(g[0], g[2])
                bombs.append([t, m, g, False])
                mouth_burst(Pt, m, f, n=10)
            if ts - py_anims.VOLLEY_CHARGE <= t < ts and i % 2 == 0:
                Pt.emit(at(f'head{h}', f'mouth{h}'), (0, 0.5, 0), 0.3, 1.2, 0.4, F_HOT, F_OUT, kind=0)
        meshes = [dyn]
        for b in bombs:
            u = (t - b[0]) / 0.9
            if u < 0:
                continue
            a, g = b[1], b[2]
            if u < 1:
                p = a + (g - a) * u + np.array([0, 4 * (7 + np.linalg.norm(g - a) / 6) * u * (1 - u), 0])
                meshes.append(st.fx('bomb', p - np.array([0, 0.5, 0]), 0, t - b[0]))
                flame(Pt, p, n=2, size=1.2, up=0.5)
                if i % 2 == 0:
                    smoke(Pt, p, n=1, size=1.6, up=0.5)
            elif not b[3]:
                b[3] = True
                blast(Pt, g)
                pools.append([t, g])
        for t0, g in pools:
            life = t - t0
            if life < 0.45:
                meshes.append(st.fx('flare', g + np.array([0, 0.5, 0]), 0, life))
            if life < 0.62:
                meshes.append(st.fx('ring', g + np.array([0, 0.15, 0]), 0, life))
            if i % 2 == 0:         # burning ground
                flame(Pt, g + np.array([random.uniform(-1.5, 1.5), 0.3, random.uniform(-1.5, 1.5)]), n=2, size=1.3)
                if i % 6 == 0:
                    smoke(Pt, g + np.array([0, 1, 0]), n=1)
        Pt.step(DT)
        if only is not None and i not in only:
            continue
        k = ss(t / dur)
        eye = st.cam_clear(pos + f * (35 - 3 * k) + Rr * (15 + 4 * k) + np.array([0, 13 - 2 * k, 0]))
        tgt = pos + f * 11 + np.array([0, 8, 0])
        env = fire_light(st.env, at, 0.4 + ch / 8, ('head0', 'mouth0'), 30)
        sh = 0.18 * sum(max(0.0, 1 - (t - t0) / 0.3) for t0, _ in pools)
        img = st.render(eye, tgt, meshes, env, Pt, fov=60, t=t, shake=shake(sh))
        img = caption(img, 'MAGMA VOLLEY', 'the glow climbs each neck before it spits', title_alpha(t, 0.15, dur - 0.3),
                      y=0.88, size=60)
        save(img, seg, i)


# ---------------------------------------------------------------- shot 4: the molten breath
SWEEP_POS, SWEEP_YAW = (-22.0, -246.0), 0.0       # west of the lake, raking the floor to the north


def shot_sweep(st, dur=5.4, seg='py4_sweep', a0=0.5):
    random.seed(14)
    Pt = scene.Particles()
    st.set_phase(1)
    only = only_frames()
    pos = np.array([SWEEP_POS[0], st.floor(*SWEEP_POS), SWEEP_POS[1]])
    f = fwd_of(SWEEP_YAW)
    Rr = right_of(f)
    C, F = py_anims.SWEEP_CHARGE, py_anims.SWEEP_FIRE
    burn = []
    for i in range(int(dur * FPS)):
        t = i * DT
        a = t + a0                               # animation time
        if a < C:                                # the glow climbs the centre neck segment by segment
            heads, ch, beam = 1, min(7, 1 + int(a / C * 7)), 0
        elif a < F:
            heads, ch = 9, 8
        else:
            heads, ch, beam = 0, 0, 0
        pre_dyn, at = st.boss([('idle', a), ('sweep', a)], pos, SWEEP_YAW, a, charge=ch, heads=heads)
        hit = None
        if C <= a < F:
            m, aim = at('head0', 'mouth0'), at('head0', 'aim0')
            hit = st.ray(m, aim - m, BEAM_SEG * BEAM_N)
            Lb = np.linalg.norm(hit - m) if hit is not None else BEAM_SEG * BEAM_N
            beam = min(BEAM_N, int(math.ceil(Lb / BEAM_SEG)))
            dyn, at = st.boss([('idle', a), ('sweep', a)], pos, SWEEP_YAW, a, charge=ch, heads=heads, beam=beam)
            P_m = m
            Pt.emit(P_m, (0, 0, 0), 0.08, 3.0, 2.4, F_HOT, F_MID, kind=0)            # muzzle
            if hit is not None:
                g = np.array([hit[0], st.ground(hit[0], hit[2]), hit[2]])
                Pt.emit(g + (0, 0.6, 0), (0, 0, 0), 0.12, 4.0, 3.0, F_HOT, F_OUT, kind=0)
                splash(Pt, g + (0, 0.3, 0), n=3, speed=6)
                embers(Pt, g + (0, 0.5, 0), n=2, up=4)
                if i % 3 == 0:
                    smoke(Pt, g + (0, 1.0, 0), n=1, size=3.0, up=3)
                if i % 4 == 0:
                    burn.append([t, g])
        else:
            dyn = pre_dyn
            if a < C and i % 3 == 0:          # heat shimmering in the jaws
                Pt.emit(at('head0', 'mouth0'), (0, 0.4, 0), 0.3, 0.9 + ch * 0.15, 0.3, F_MID, F_OUT, kind=0)
        for t0, g in burn:                  # the ground it raked keeps burning
            if t - t0 < 2.5 and i % 3 == 0:
                flame(Pt, g + np.array([random.uniform(-1, 1), 0.3, random.uniform(-1, 1)]), n=1, size=1.4)
        Pt.step(DT)
        if only is not None and i not in only:
            continue
        k = ss(t / dur)
        eye = st.cam_clear(pos + Rr * (32 - 3 * k) + f * (12 + 5 * k) + np.array([0, 15 - 3 * k, 0]))
        tgt = pos + f * 16 + np.array([0, 7.5, 0])
        firing = C <= a < F
        env = fire_light(st.env, at, (0.5 + ch / 8) * (1.6 if firing else 1.0), ('head0', 'mouth0'), 46 if firing else 30)
        img = st.render(eye, tgt, dyn, env, Pt, fov=62, t=t, shake=shake(0.2 if firing else 0.03 * ch / 8))
        img = caption(img, 'MOLTEN BREATH', 'the centre neck glows segment by segment, then the beam rakes the floor',
                      title_alpha(t, 0.2, dur - 0.3), y=0.88, size=60)
        save(img, seg, i)


# ---------------------------------------------------------------- shot 5: the lava geysers
GEY_POS, GEY_YAW = (0.0, -257.0), 0.0          # north of the lake, the geysers burst on the open floor
GEY_WARN = 18 / 20       # pyrathrax.js GEY_WARN (ticks)


def shot_geysers(st, dur=3.0, seg='py5_geysers'):
    random.seed(15)
    Pt = scene.Particles()
    st.set_phase(1)
    only = only_frames()
    pos = np.array([GEY_POS[0], st.floor(*GEY_POS), GEY_POS[1]])
    f = fwd_of(GEY_YAW)
    Rr = right_of(f)
    slam = py_anims.GEYSER_SLAM
    spots = [pos + f * d + Rr * s for d, s in ((14, 0), (19, 7), (19, -7), (25, 2), (24, -11))]
    feet = None
    for i in range(int(dur * FPS)):
        t = i * DT
        rearing = t < slam + 0.5
        dyn, at = st.boss([('idle', t), ('geysers', t)], pos, GEY_YAW, t, charge=4 if rearing else 0, heads=8 if rearing else 0)
        meshes = [dyn]
        if abs(t - slam) < DT / 2:          # both front feet crash down
            feet = [at(f'foot_{s}0', f'foot_{s}0') for s in 'lr']
            for p in feet:
                g = np.array([p[0], st.ground(p[0], p[2]), p[2]])
                debris(Pt, g + (0, 0.3, 0), n=14, speed=7)
                smoke(Pt, g + (0, 0.5, 0), n=3, size=3)
            ground_ring(Pt, pos, 5, 18, n=40)
        if t >= slam:
            life = t - slam
            if life < 0.62:
                meshes.append(st.fx('ring', pos + np.array([0, 0.15, 0]), 0, life))
            for k, sp in enumerate(spots):
                g = np.array([sp[0], st.ground(sp[0], sp[2]), sp[2]])
                tl = life - 0.05 * k
                if 0 <= tl < GEY_WARN:       # a crack races out from the feet, the spot glows
                    src = feet[k % 2]
                    c = src + (g - src) * min(1.0, tl / GEY_WARN * 1.5)
                    Pt.emit((c[0], st.ground(c[0], c[2]) + 0.12, c[2]), (0, 0.2, 0), 0.5, 0.7, 0.3, F_MID, F_OUT, kind=1)
                    if i % 2 == 0:
                        warn_circle(Pt, st, g, r=2.2)
                elif tl >= GEY_WARN:
                    pl = tl - GEY_WARN
                    if pl < 1.55:
                        meshes.append(st.fx('pillar', g, 30 * k, pl))
                    if pl < DT:
                        blast(Pt, g)
                        splash(Pt, g + (0, 1, 0), n=20, speed=12)
                    if pl < 1.2 and i % 2 == 0:
                        splash(Pt, g + (0, 9, 0), n=4, speed=4)
                        smoke(Pt, g + (0, 9, 0), n=1, size=2.6, up=3)
        Pt.step(DT)
        if only is not None and i not in only:
            continue
        k = ss(t / dur)
        eye = st.cam_clear(pos + Rr * (30 - 3 * k) - f * (2 - 5 * k) + np.array([0, 14, 0]))
        tgt = pos + f * 15 + np.array([0, 5, 0])
        sh = 0.5 * max(0.0, 1 - (t - slam) / 0.5) if t >= slam else 0.04
        img = st.render(eye, tgt, meshes, fire_light(st.env, at, 0.6, ('vent0', 'crown'), 30), Pt, fov=62, t=t, shake=shake(sh))
        img = caption(img, 'LAVA GEYSERS', 'cracks race out - lava bursts from the glowing circles', title_alpha(t, 0.15, dur - 0.3),
                      y=0.88, size=60)
        save(img, seg, i)


# ---------------------------------------------------------------- shot 6: stage II, the crown erupts
MET_POS, MET_YAW = (-2.0, -257.0), 0.0          # the rocks rain on the north floor and terraces
MET_WARN, MET_FALL, MET_H = 30 / 20, 12 / 20, 40


def shot_meteor(st, dur=3.8, seg='py6_meteor'):
    random.seed(16)
    Pt = scene.Particles()
    st.set_phase(2)
    only = only_frames()
    pos = np.array([MET_POS[0], st.floor(*MET_POS), MET_POS[1]])
    f = fwd_of(MET_YAW)
    Rr = right_of(f)
    rocks = []           # [t_burst, g, drift, landed]
    for j, tb in enumerate(py_anims.METEOR_AT):
        for k in range(3):
            d = 12 + 9 * random.random() + j * 3
            g = pos + f * d + Rr * random.uniform(-16, 16)
            g[1] = st.ground(g[0], g[2])
            rocks.append([tb, g, np.array([random.uniform(-6, 6), 0, random.uniform(-6, 6)]), False])
    for i in range(int(dur * FPS)):
        t = i * DT
        up = 0.4 <= t < 3.0
        dyn, at = st.boss([('idle', t), ('meteor', t)], pos, MET_YAW, t, charge=8 if up else 0, heads=8 if up else 0)
        meshes = [dyn]
        crown = at('vent0', 'crown')
        for tb in py_anims.METEOR_AT:
            if abs(t - tb) < DT / 2:        # the crater blows
                Pt.emit(crown + (0, 1, 0), (0, 0, 0), 0.4, 5, 8, F_HOT, F_OUT, kind=0)
                for _ in range(16):
                    Pt.emit(crown, (random.uniform(-4, 4), random.uniform(14, 22), random.uniform(-4, 4)), 1.2, 0.9, 0.5,
                            F_HOT, F_OUT, kind=1, grav=-6)
                smoke(Pt, crown + (0, 2, 0), n=5, size=4, up=6, spread=1.5)
        if up and i % 2 == 0:
            embers(Pt, crown, n=3, up=7)
        for r in rocks:
            tb, g, drift = r[0], r[1], r[2]
            lt = t - tb
            if 0 <= lt < MET_WARN and i % 3 == 0:
                warn_circle(Pt, st, g, r=4.5, n=18, col=(2.2, 0.4, 0.1, 1.0))
            t0 = MET_WARN - MET_FALL
            if t0 <= lt < MET_WARN:
                u = (lt - t0) / MET_FALL
                p = g + drift * (1 - u) + np.array([0, MET_H * (1 - u), 0])
                meshes.append(st.fx('meteor', p, 40, lt - t0))
                flame(Pt, p + (0, 1.0, 0), n=3, size=2.0, up=4)
                smoke(Pt, p + (0, 2.0, 0), n=1, size=2.4, up=3)
            elif lt >= MET_WARN:
                life = lt - MET_WARN
                if not r[3]:
                    r[3] = True
                    blast(Pt, g, big=True)
                if life < 0.7:
                    meshes.append(st.fx('flare', g + np.array([0, 0.5, 0]), 0, life))
                if life < 0.6:
                    meshes.append(st.fx('ring', g + np.array([0, 0.15, 0]), 0, life))
                if i % 3 == 0:
                    flame(Pt, g + np.array([random.uniform(-2, 2), 0.3, random.uniform(-2, 2)]), n=1, size=1.6)
        Pt.step(DT)
        if only is not None and i not in only:
            continue
        k = ss(t / dur)
        eye = st.cam_clear(pos - f * (6 + 6 * k) + Rr * (36 - 4 * k) + np.array([0, 22 + 4 * k, 0]))
        tgt = pos + f * 14 + np.array([0, 8 - 2 * k, 0])
        lands = [t - (r[0] + MET_WARN) for r in rocks if t >= r[0] + MET_WARN]
        sh = 0.4 * sum(max(0.0, 1 - x / 0.35) for x in lands) + (0.12 if up else 0.0)
        img = st.render(eye, tgt, meshes, fire_light(st.env, at, 1.3 if up else 0.5, ('vent0', 'crown'), 44), Pt, fov=64, t=t,
                        shake=shake(min(0.7, sh)))
        img = caption(img, 'STAGE II  -  CROWN ERUPTION', 'burning rocks fall on the marked spots', title_alpha(t, 0.2, dur - 0.3),
                      y=0.88, size=60)
        save(img, seg, i)


# ---------------------------------------------------------------- shot 7: stage III, the lava wave
WAVE_POS, WAVE_YAW = (0.0, -262.0), 180.0        # the wave rolls out over the whole north floor


def shot_wave(st, dur=3.4, seg='py7_wave'):
    random.seed(17)
    Pt = scene.Particles()
    st.set_phase(3)
    only = only_frames()
    pos = np.array([WAVE_POS[0], st.floor(*WAVE_POS), WAVE_POS[1]])
    f = fwd_of(WAVE_YAW)
    Rr = right_of(f)
    slam = py_anims.WAVE_SLAM
    for i in range(int(dur * FPS)):
        t = i * DT
        ch = min(8, 1 + int(t * 8 / (slam - 0.2))) if t < slam + 0.5 else 0
        dyn, at = st.boss([('idle', t), ('wave', t)], pos, WAVE_YAW, t, charge=ch, heads=8 if ch else 0)
        meshes = [dyn]
        crown = at('vent0', 'crown')
        if i % 3 == 0:                       # stage III: cinders pour off the crown
            embers(Pt, crown, n=2, up=5)
        if t < slam and i % 4 == 0:
            for v in ('chim1', 'chim2'):
                embers(Pt, at('vent1' if v == 'chim1' else 'vent2', v), n=3, up=5)
        if abs(t - slam) < DT / 2:
            g = pos + np.array([0, 0.1, 0])
            blast(Pt, g, big=True)
            ground_ring(Pt, pos, 3, 20, n=60, col=F_HOT)
        if t >= slam:
            life = t - slam
            if life < gen_pyrathrax.WAVE_LIFE:
                meshes.append(st.fx('wave', pos + np.array([0, 0.1, 0]), WAVE_YAW, life))
                r = gen_pyrathrax.WAVE_R0 + gen_pyrathrax.WAVE_SPEED * life
                if i % 2 == 0:
                    n = min(22, 8 + int(r / 2))
                    for k in range(n):
                        a = k / n * math.tau + life * 2
                        p = pos + np.array([math.cos(a) * r, 0, math.sin(a) * r])
                        g = (p[0], st.ground(p[0], p[2]) + 0.4, p[2])
                        splash(Pt, g, n=2, speed=5) if k % 2 else embers(Pt, g, n=2, up=3)
            if life < 0.62:
                meshes.append(st.fx('ring', pos + np.array([0, 0.15, 0]), 0, life))
        Pt.step(DT)
        if only is not None and i not in only:
            continue
        k = ss(t / dur)
        eye = st.cam_clear(pos + f * (24 + 8 * k) + Rr * (30 + 6 * k) + np.array([0, 12 + 8 * k, 0]))
        tgt = pos + f * 5 + np.array([0, 10 - 4 * k, 0])
        sh = 0.65 * max(0.0, 1 - (t - slam) / 0.7) if t >= slam else 0.05 + 0.12 * t / slam
        img = st.render(eye, tgt, meshes, fire_light(st.env, at, 0.5 + ch / 8, ('body', 'chest'), 40), Pt, fov=64, t=t,
                        flash=0.25 * max(0.0, 1 - (t - slam) / 0.25) if t >= slam else 0.0, shake=shake(sh))
        if i == int(dur * FPS) - 1:
            save(img, 'pybg', 0)              # the end card's background, without the caption
        img = caption(img, 'STAGE III  -  LAVA WAVE', 'a ring of lava rolls across the Caldera: jump it',
                      title_alpha(t, 0.15, dur + 1), y=0.88, size=60)
        save(img, seg, i)


# ---------------------------------------------------------------- shot 8: the end card
def shot_end(st, dur=2.8, seg='py9_end'):
    """over a darkened, blurred last frame of the wave"""
    src = sorted(glob.glob(os.path.join(OUT, 'pybg_*.png'))) or sorted(glob.glob(os.path.join(OUT, 'py7_wave_*.png')))
    bg = Image.open(src[-1]).convert('RGB') if src else Image.new('RGB', (W, H), (30, 10, 4))
    bg = bg.resize((W, H)).filter(ImageFilter.GaussianBlur(14))
    f_t = ImageFont.truetype(P.FONT_TITLE, 140)
    f_s = ImageFont.truetype(P.FONT_SUB, 40)
    f_l = ImageFont.truetype(P.FONT_SUB, 27)
    for f_, wgt in ((f_s, 600), (f_l, 500)):
        try:
            f_.set_variation_by_axes([wgt])
        except Exception:
            pass
    lines = [('PYRATHRAX', f_t, (255, 168, 80), 178), ('The Caldera Hydra', f_s, (255, 140, 60), 352),
             ('Use an Abyssal Hydra Egg at the Caldera altar in the Ember Abyss', f_l, (246, 226, 206), 452)]
    halo = Image.new('RGB', (W, H), (0, 0, 0))
    ImageDraw.Draw(halo).ellipse((W / 2 - 420, 150, W / 2 + 420, 430), fill=(130, 40, 8))
    halo = np.asarray(halo.filter(ImageFilter.GaussianBlur(90)), float)
    for i in range(int(dur * FPS)):
        t = i * DT
        a = title_alpha(t, 0.15, dur + 1, 0.6)
        im = Image.blend(bg, Image.new('RGB', (W, H), (14, 5, 2)), 0.55 + 0.25 * ss(t / 0.8))
        im = Image.fromarray(np.clip(np.asarray(im, float) + halo * 0.6 * a, 0, 255).astype(np.uint8)).convert('RGBA')
        layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        for text, font, col, y in lines:      # faded in with the halo
            tw = d.textlength(text, font=font)
            d.text(((W - tw) / 2 + 2, y + 3), text, font=font, fill=(0, 0, 0, int(170 * a)))
            d.text(((W - tw) / 2, y), text, font=font, fill=col + (int(255 * a),))
        save(np.asarray(Image.alpha_composite(im, layer).convert('RGB')), seg, i)


# ---------------------------------------------------------------- soundtrack (the add-on's own sounds)
SHOTS = [('py1_open', shot_open), ('py2_rise', shot_rise), ('py3_volley', shot_volley), ('py4_sweep', shot_sweep),
         ('py5_geysers', shot_geysers), ('py6_meteor', shot_meteor), ('py7_wave', shot_wave), ('py9_end', shot_end)]
# segment -> (time, sound, gain, loop-until, playback rate)
SOUND = {
    'py1_open': [(0.0, 'realm_ambient', 0.55, 3.0), (1.8, 'py_charge', 0.5, None, 0.7), (2.0, 'quake', 0.4, None, 0.6),
                 (2.3, 'py_emerge', 0.35, None, 0.8)],
    'py2_rise': [(0.0, 'realm_ambient', 0.3, 7.6), (0.0, 'py_emerge', 0.8), (0.0, 'quake', 0.55, None, 0.6),
                 (1.4, 'quake', 0.55, None, 0.7), (2.4, 'py_growl', 0.6, None, 0.7), (2.8, 'quake', 0.5, None, 0.7),
                 (0.4 + NECK_T[1], 'py_geyser', 0.6, None, 1.1), (0.4 + NECK_T[2], 'py_geyser', 0.6, None, 1.0),
                 (0.4 + NECK_T[0], 'py_geyser', 0.7, None, 0.9), (0.4 + NECK_T[0], 'py_growl', 0.6, None, 0.9),
                 (0.4 + ROAR_T - 0.3, 'py_charge', 0.6, None, 1.1), (0.4 + ROAR_T, 'py_roar', 1.0),
                 (0.4 + ROAR_T, 'death_blast', 0.3, None, 0.8)],
    'py3_volley': [(0.0, 'realm_ambient', 0.25, 3.0)] +
                  [(ts - py_anims.VOLLEY_CHARGE, 'py_charge', 0.45, None, 1.3) for ts in py_anims.VOLLEY_AT.values()] +
                  [(ts, 'py_spit', 0.9) for ts in py_anims.VOLLEY_AT.values()] +
                  [(ts + 0.9, 'py_impact', 0.8) for ts in py_anims.VOLLEY_AT.values()],
    'py4_sweep': [(0.0, 'realm_ambient', 0.25, 5.4), (0.0, 'py_charge', 0.9, None, 0.8), (0.3, 'py_growl', 0.5, None, 0.8),
                  (py_anims.SWEEP_CHARGE - 0.5, 'py_roar', 0.7, None, 1.2),
                  (py_anims.SWEEP_CHARGE - 0.5, 'py_breath_loop', 0.9, py_anims.SWEEP_FIRE - 0.5),
                  (py_anims.SWEEP_CHARGE - 0.4, 'py_impact', 0.5), (3.2, 'quake', 0.4)],
    'py5_geysers': [(0.0, 'realm_ambient', 0.25, 3.0), (0.2, 'py_growl', 0.6, None, 0.9), (py_anims.GEYSER_SLAM, 'py_step', 1.0, None, 0.8),
                    (py_anims.GEYSER_SLAM, 'quake', 0.7, None, 0.7), (py_anims.GEYSER_SLAM + GEY_WARN, 'py_geyser', 1.0),
                    (py_anims.GEYSER_SLAM + GEY_WARN + 0.2, 'py_geyser', 0.7, None, 1.15)],
    'py6_meteor': [(0.0, 'realm_ambient', 0.25, 3.8), (0.0, 'py_charge', 0.6, None, 0.9), (0.4, 'py_roar', 0.6, None, 0.8)] +
                  [(tb, 'death_blast', 0.45, None, 1.1) for tb in py_anims.METEOR_AT] +
                  [(tb + MET_WARN, 'py_impact', 0.9, None, 0.85) for tb in py_anims.METEOR_AT],
    'py7_wave': [(0.0, 'realm_ambient', 0.25, 3.4), (0.0, 'py_charge', 0.8, None, 0.7), (0.5, 'py_growl', 0.6, None, 0.7),
                 (py_anims.WAVE_SLAM, 'py_impact', 1.0, None, 0.6), (py_anims.WAVE_SLAM, 'quake', 0.8, None, 0.6),
                 (py_anims.WAVE_SLAM, 'py_roar', 0.8, None, 1.25), (py_anims.WAVE_SLAM + 0.1, 'death_blast', 0.4, None, 0.7)],
    'py9_end': [(0.15, 'py_roar', 0.7, None, 0.8), (0.15, 'quake', 0.35, None, 0.6)],
}


def mux():
    import make_trailer as MT
    tmp = os.path.join(P.PREVIEW, 'frames_py_all')
    shutil.rmtree(tmp, ignore_errors=True)
    os.makedirs(tmp)
    seq, audio = [], []
    for seg, _ in SHOTS:
        frames = sorted(glob.glob(os.path.join(OUT, f'{seg}_*.png')))
        if not frames:
            print('missing shot:', seg)
            continue
        seq += frames
        audio.append(MT.mix_segment(len(frames), SOUND.get(seg, [])))
    for i, src in enumerate(seq):
        os.symlink(src, os.path.join(tmp, f'f{i:05d}.png'))
    a = np.concatenate(audio)
    f = int(0.5 * MT.SR)
    a[-f:] *= np.linspace(1, 0, f)[:, None]
    a = np.tanh(a * 1.1) * 0.95
    wav = os.path.join(tmp, 'py.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(MT.SR)
        w.writeframes((a * 32767).astype(np.int16).tobytes())
    out = os.path.join(P.PREVIEW, 'pyrathrax_preview.mp4')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', str(FPS), '-i', os.path.join(tmp, 'f%05d.png'), '-i', wav,
                    '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k',
                    '-movflags', '+faststart', '-shortest', out], check=True)
    shutil.rmtree(tmp)
    print(out, f'{len(seq) / FPS:.1f}s')


# ---------------------------------------------------------------- the hero still
def hero(path=None, w=1920, h=1080):
    """the roar on the Caldera floor at stage II, three-quarter from the front, every neck and the crown ablaze"""
    path = path or os.path.join(P.PREVIEW, 'pyrathrax_hero.png')
    st = Stage(w, h)
    st.set_phase(2)
    random.seed(18)
    Pt = scene.Particles()
    pos = np.array([0.0, st.floor(0.0, -262.0), -262.0])
    eye = pos + np.array([-26, 13, 30])
    yaw = yaw_to(pos, eye) - 20
    f = fwd_of(yaw)
    lt = 1.3
    dyn, at = st.boss([('idle', lt), ('roar', lt)], pos, yaw, lt, charge=8, heads=15)
    for k in range(36):
        if k % 2 == 0:
            embers(Pt, at('vent0', 'crown'), n=5, up=6)
            smoke(Pt, at('vent0', 'crown') + (0, 2, 0), n=1, size=3.5, up=3)
        if k > 24:
            for hh in (0, 1, 2):
                mouth_burst(Pt, at(f'head{hh}', f'mouth{hh}'), f, n=2)
        if k % 3 == 0:
            p = pos + np.array([random.uniform(-40, 40), random.uniform(3, 26), random.uniform(-40, 40)])
            Pt.emit(p, (0, -0.4, 0), 3.0, 0.3, 0.1, EMB, F_OUT, kind=1, drag=0.4, n=6, spread=6)
        Pt.step(DT)
    img = st.render(st.cam_clear(eye), pos + np.array([0, 11, 0]), dyn, fire_light(st.env, at, 1.2), Pt, fov=58, t=lt)
    im = Image.fromarray(img)
    d = ImageDraw.Draw(im)
    f_t = ImageFont.truetype(P.FONT_TITLE, int(150 * w / 1920))
    f_s = ImageFont.truetype(P.FONT_SUB, int(40 * w / 1920))
    try:
        f_s.set_variation_by_axes([650])
    except Exception:
        pass
    x0, y0 = int(90 * w / 1920), int(h * 0.70)
    for dx, col in ((4, (0, 0, 0)), (0, (255, 176, 96))):
        d.text((x0 + dx, y0 + dx), 'PYRATHRAX', font=f_t, fill=col)
    for dx, col in ((2, (0, 0, 0)), (0, (250, 228, 206))):
        d.text((x0 + 6 + dx, y0 + int(185 * w / 1920) + dx), 'THE CALDERA HYDRA  -  KAIJU OF THE EMBER ABYSS', font=f_s, fill=col)
    im.save(path)
    print(path)


def realm_still(out, w=1920, h=1080):
    """the Ember Abyss realm still (realm_shots.py abyss): the whole Caldera from the south-west rim, Pyrathrax on its
    floor north of the lake, the crown smoking, heads up"""
    st = Stage(w, h)
    st.set_phase(1)
    random.seed(19)
    Pt = scene.Particles()
    pos = np.array([-4.0, st.floor(-4.0, -258.0), -258.0])
    eye = np.array([-46.0, 120.0, -196.0])
    yaw = yaw_to(pos, eye) + 25
    lt = 2.2
    dyn, at = st.boss([('idle', lt)], pos, yaw, lt, charge=3, heads=8)
    L = lake(st)
    for k in range(40):
        if k % 2 == 0:
            embers(Pt, at('vent0', 'crown'), n=4, up=5)
            smoke(Pt, at('vent0', 'crown') + (0, 2, 0), n=1, size=3.5, up=3)
            boil(Pt, st, L, n=2)
        p = L + np.array([random.uniform(-60, 60), random.uniform(4, 34), random.uniform(-60, 60)])
        Pt.emit(p, (0, -0.4, 0), 3.0, 0.35, 0.1, EMB, F_OUT, kind=1, drag=0.4, n=3, spread=4)
        Pt.step(DT)
    img = st.render(st.cam_clear(eye), np.array([0.0, 84.0, -246.0]), dyn, fire_light(st.env, at, 0.6, ('vent0', 'crown'), 30), Pt,
                    fov=58, t=lt)
    img = caption(img, 'THE EMBER ABYSS', 'Pyrathrax at the Caldera  -  sky #5A1208', 1.0, y=0.86, size=84)
    Image.fromarray(img).save(out)
    return out


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    args = sys.argv[1:]
    if args == ['hero']:
        hero()
        sys.exit(0)
    if args == ['mux']:
        mux()
        sys.exit(0)
    names = {seg.split('_', 1)[1]: (seg, fn) for seg, fn in SHOTS}
    which = [names[a] for a in args if a in names] or SHOTS
    st = Stage() if any(seg != 'py9_end' for seg, _ in which) else None
    for seg, fn in which:
        t0 = time.time()
        if only_frames() is None:
            for old in glob.glob(os.path.join(OUT, f'{seg}_*.png')):
                os.remove(old)
        fn(st)
        print(seg, f'{time.time() - t0:.1f}s', flush=True)
    if not args:
        mux()
