"""Preview video for SKARNOX, THE GLOWSCAR TYRANT, rendered in Ground Zero - the blast crater of the
Glowscar Wastes - built from the real structure (gen_scar.build_ground_zero, at its SITES.groundZero
tiles) with the add-on's own block textures, a few of the wastes' ruined towers and crystal fields on the
plain around it, and the boss's shipped model, stage textures, glow overlay and animations. The timing of
each shot follows skarnox.js (the rise, the charge wave, the beam, the pulse).

  python3 sk_video.py                 -> every shot, the soundtrack and preview/skarnox_preview.mp4
  python3 sk_video.py rise beam       -> just those shots (preview/frames_sk/<shot>_#####.png)
  python3 sk_video.py mux             -> only assemble the frames already rendered + the soundtrack
  python3 sk_video.py hero            -> preview/skarnox_hero.png (1920x1080)
  ONLY=12,40 python3 sk_video.py rise -> render just those frames of a shot (a quick look)
"""
import os, sys, glob, math, random, shutil, subprocess, time, wave, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
import gen_scar, scene, stills, sk_look, sk_anims, sk_fx
from render import Renderer

W, H, FPS = 1280, 720, 30
DT = 1.0 / FPS
OUT = os.path.join(P.PREVIEW, 'frames_sk')
TEXDIR = os.path.join(P.ROOT, 'assets_src', 'textures', 'blocks')

# ---------------------------------------------------------------- the arena (SITES.groundZero)
GZ_CORNER = (-64, 30, 320)            # world position of the combined 128x128 site's local (0, 0, 0)
CENTER = np.array([0.0, 0.0, 384.0])  # the crater's centre (the shared corner of the four tiles)
EMERGE = (0.5, 384.5)                 # SITES.groundZero.emerge + 0.5: where the lure makes it rise
ALTAR = np.array([6.5, 55.0, 439.5])  # the Tyrant's Altar dais (SITES.groundZero.altar)
SPOT = np.array([6.5, 55.0, 437.5])   # where the summoner stands
PLAIN_Y = 47                          # the wastes plain: ashen soil top at 46, feet at 47
RISE_DEPTH, RISE = 24, sk_anims.RISE  # skarnox.js RISE_DEPTH / RISE_TICKS (4.5 s)
CRY_LVL = [1, 2, 3, 4, 5, 6, 7, 7, 7, 7]   # skarnox.js: the charge level that lights each cluster (tail -> head)
SCATTER = [('ruined_tower_0', (-138, 40, 268)), ('ruined_tower_1', (84, 40, 262)), ('ruined_tower_2', (-128, 40, 452)),
           ('ruined_tower_0', (96, 40, 452)), ('crystal_field_0', (-40, 40, 238)), ('crystal_field_1', (-118, 40, 360)),
           ('crystal_field_0', (100, 40, 366)), ('crystal_field_1', (20, 40, 480))]

SKIP = {'iron_bars', 'spruce_fence', 'oak_fence', 'lantern', 'torch', 'chest', 'bell', 'campfire', 'air'}
GLOW = {'fission_crystal': 0.55, 'glow_sludge': 0.5, 'glowscar_portal': 0.6, 'verdant_froglight': 0.5,
        'ochre_froglight': 0.55, 'crying_obsidian': 0.3, 'glowstone': 0.6, 'shroomlight': 0.5}
SEE = {'glass_pane', 'green_stained_glass', 'lime_stained_glass', 'gray_stained_glass', 'glowscar_portal'}
FACES = [((0, 1, 0), 'up'), ((0, -1, 0), 'down'), ((1, 0, 0), 'side'), ((-1, 0, 0), 'side'),
         ((0, 0, 1), 'side'), ((0, 0, -1), 'side')]


def block_name(b):
    n = gen_scar.base_name(b)
    return gen_scar.PART_BASE.get(n, n)


def _tile(name, seed):
    """16x16 RGBA for a block: the add-on's own texture, or a procedural vanilla look-alike"""
    f = os.path.join(TEXDIR, name + '.png')
    if os.path.exists(f):
        return np.array(Image.open(f).convert('RGBA'))[:16, :16]
    col = np.array(gen_scar.COLORS.get(name, (128, 128, 128)), float)
    a = np.full((16, 16), 255, np.uint8)
    if 'concrete' in name:
        t = scene._tile(col, 0.08, None, 0.0, seed)
    elif 'obsidian' in name:
        t = scene._tile(col, 0.5, (150, 60, 230) if 'crying' in name else (60, 38, 92), 0.12, seed)
    elif 'brick' in name or name in ('polished_deepslate', 'tuff_bricks'):
        t = scene._tile(col, 0.16, col * 0.8, 0.15, seed)
        for y in range(16):
            if y % 4 == 3:
                t[y] *= 0.68
            else:
                off = 0 if (y // 4) % 2 else 8
                t[y, off % 16] *= 0.72
    elif 'glass' in name:
        t = scene._tile(col, 0.05, None, 0.0, seed)
        a[:] = 70
        a[0, :] = a[-1, :] = a[:, 0] = a[:, -1] = 200
    elif 'froglight' in name or name in ('glowstone', 'shroomlight'):
        t = scene._tile(col, 0.12, col * 1.1, 0.2, seed)
    else:
        t = scene._tile(col, 0.24, col * 0.75, 0.2, seed)
    return np.dstack([np.clip(t, 0, 255).astype(np.uint8), a])


def atlases(names):
    """256x256 atlases: opaque (slot 1), emissive (slot 3: alpha = 1 - glow), translucent (slot 4)"""
    names = sorted(names)
    idx = {n: ((i % 16) * 16, (i // 16) * 16) for i, n in enumerate(names)}
    op, em, tr = (np.zeros((256, 256, 4), np.uint8) for _ in range(3))
    for i, n in enumerate(names):
        x, y = idx[n]
        im = _tile(n, 100 + i)
        op[y:y + 16, x:x + 16] = im
        lum = im[..., :3].astype(float).mean(-1) / 255.0
        e = im.copy()
        e[..., 3] = (255 * (1 - np.clip(GLOW.get(n, 0.0) * (0.5 + lum), 0, 1))).astype(np.uint8)
        em[y:y + 16, x:x + 16] = e
        t = im.copy()
        if n == 'glowscar_portal':
            t[..., 3] = 150
        tr[y:y + 16, x:x + 16] = t
    return [Image.fromarray(a) for a in (op, em, tr)], idx


def _plain_name(x, z):
    h = ((x * 73856093) ^ (z * 19349663)) & 0xffff
    n = scene._noise2(np.array([float(x)]), np.array([float(z)]), 0.06, 41)[0]
    if n > 0.62 and h % 3:
        return 'gravel'
    if n < 0.36 and h % 4 == 0:
        return 'coarse_dirt'
    return 'ashen_soil'


def arena_blocks(R_vox=150):
    """world (x, y, z) -> block name: Ground Zero, the plain around it out to R_vox, the scatter pieces"""
    _, _, S = gen_scar.build_ground_zero()
    ox, oy, oz = GZ_CORNER
    blocks = {}
    for (x, y, z), b in gen_scar.preview_blocks(S.G, S.gy, ground=True).items():
        n = block_name(b)
        if n not in SKIP:
            blocks[(x + ox, y + oy, z + oz)] = n
    cx, cz = int(CENTER[0]), int(CENTER[2])
    for x in range(cx - R_vox, cx + R_vox + 1):
        for z in range(cz - R_vox, cz + R_vox + 1):
            if (x - cx) ** 2 + (z - cz) ** 2 > R_vox ** 2:
                continue
            if ox <= x < ox + 128 and oz <= z < oz + 128:
                continue
            blocks[(x, PLAIN_Y - 1, z)] = _plain_name(x, z)
    towers, fields = gen_scar.build_towers(), gen_scar.build_crystal_fields()
    for name, (px, py, pz) in SCATTER:
        site = towers.get(name) or fields[name]
        for (x, y, z), b in gen_scar.preview_blocks(site.G, site.gy, ground=False).items():
            n = block_name(b)
            if n not in SKIP:
                blocks[(x + px, y + py, z + pz)] = n
    return blocks


def voxel_meshes(blocks, idx, see_down=PLAIN_Y + 1):
    """(solid mesh, translucent mesh); faces between two solid blocks are culled, and so are the undersides of
    anything at ground level (the camera never looks up at them)"""
    out = {False: ([], [], [], []), True: ([], [], [], [])}
    for (x, y, z), name in blocks.items():
        see = name in SEE
        u0, v0 = idx[name]
        for (dx, dy, dz), face in FACES:
            if dy == -1 and y < see_down:
                continue
            nb = blocks.get((x + dx, y + dy, z + dz))
            if nb is not None and (nb not in SEE or nb == name):
                continue
            if dy == 1:
                c = [(x, y + 1, z), (x + 1, y + 1, z), (x + 1, y + 1, z + 1), (x, y + 1, z + 1)]
            elif dy == -1:
                c = [(x, y, z + 1), (x + 1, y, z + 1), (x + 1, y, z), (x, y, z)]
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


def far_plain(idx, r0=150, r1=440):
    """the plain beyond the voxel ring as coarse flat cells (fogged out long before the texels show)"""
    Pq, UV, N, T = [], [], [], []
    cx, cz = int(CENTER[0]), int(CENTER[2])
    for s, ra, rb in ((2, r0, 220), (8, 220, 320), (16, 320, r1)):
        for gx in range(cx - rb - s, cx + rb + s, s):
            for gz in range(cz - rb - s, cz + rb + s, s):
                d = math.hypot(gx + s / 2 - cx, gz + s / 2 - cz)
                if not (ra <= d < rb):
                    continue
                if s == 2 and any((x - cx) ** 2 + (z - cz) ** 2 <= r0 ** 2 for x in (gx, gx + 1) for z in (gz, gz + 1)):
                    continue
                u0, v0 = idx[_plain_name(gx, gz)]
                y = PLAIN_Y
                Pq.append([(gx, y, gz), (gx + s, y, gz), (gx + s, y, gz + s), (gx, y, gz + s)])
                UV.append([(u0, v0), (u0 + 16, v0), (u0 + 16, v0 + 16), (u0, v0 + 16)])
                N.append((0, 1, 0))
                T.append(1)
    return _pack(Pq, UV, N, T)


def env_video():
    """the wastes' own haze (RP fogs/vorthanax_scar_fog: #C7D98A), pushed back a little so the crater reads"""
    e = sk_look.env_scar()
    e.update(fog_near=55, fog_far=240, shadow_radius=70, fog_col=(0.70, 0.77, 0.47), sky_top=(0.22, 0.32, 0.10),
             sky_hor=(0.72, 0.79, 0.48), vignette=0.5, sun_col=(1.1, 1.08, 0.86), glow_gain=1.3)
    return e


MOUTH_GLOW = 0.5      # the open maw faces the camera in the roar: at full strength the bloom burns it out to white


def dim_mouth(sk):
    """repaint the charge overlay with the inside of the jaws at MOUTH_GLOW (the game shows it as plain bright
    green - it has no bloom)"""
    import copy, gen_kaiju
    if sk.G is None:
        return
    paint = sk.spec.glow['paint']

    def p(c, fname, *a):
        out = paint(c, fname, *a)
        if c.mat == 'mouth':
            out[..., :3] *= MOUTH_GLOW
        return out
    spec = copy.copy(sk.spec)
    spec.glow = dict(spec.glow, paint=p)
    sk.gtex = gen_kaiju.paint_glow_model(spec, sk.G)
    sk.atlas = {ph: sk_look.combine(sk.tex[ph], sk.gtex) for ph in (1, 2, 3)}


class Stage:
    """the renderer with the arena loaded, the boss, and ground queries"""

    def __init__(self, w=W, h=H):
        t0 = time.time()
        self.R = Renderer(w, h)
        self.blocks = arena_blocks()
        names = set(self.blocks.values()) | {'ashen_soil', 'gravel', 'coarse_dirt'}
        (op, em, tr), idx = atlases(names)
        self.R.load_texture(1, op)
        self.R.load_texture(3, em)
        self.R.load_texture(4, tr)
        solid, see = voxel_meshes(self.blocks, idx)
        self.R.add_static(solid)
        self.R.add_static(far_plain(idx))
        if see is not None:
            self.R.add_translucent(see)
        self.solid = {k for k, n in self.blocks.items() if n not in SEE}
        self.top = {}
        for (x, y, z) in self.solid:
            if y + 1 > self.top.get((x, z), -99):
                self.top[(x, z)] = y + 1
        self.sk = sk_look.SK(True)
        dim_mouth(self.sk)
        self.phase = None
        self.set_phase(1)
        self.env = env_video()
        print(f'stage: {len(self.blocks)} blocks, {len(solid) // 6} faces, {time.time() - t0:.1f}s', flush=True)

    def set_phase(self, ph):
        if ph != self.phase:
            self.R.load_texture(0, self.sk.atlas[ph])
            self.phase = ph

    def ground(self, x, z):
        return self.top.get((int(math.floor(x)), int(math.floor(z))), PLAIN_Y)

    def floor(self, x, z, r=3.0):
        """where the boss stands: the median ground under its footprint (like kaiju_core's footprint rows)"""
        hs = [self.ground(x + dx, z + dz) for dx in np.linspace(-r, r, 5) for dz in np.linspace(-r, r, 5)]
        return float(np.median(hs))

    def cam_clear(self, eye, clear=2.0):
        e = np.array(eye, float)
        g = max(self.ground(e[0] + dx, e[2] + dz) for dx in (-1, 0, 1) for dz in (-1, 0, 1))
        e[1] = max(e[1], g + clear)
        return e

    def ray(self, a, d, L=64.0, step=0.25):
        """first solid block along a ray (or the plain), like skarnox.js rayDist"""
        a = np.asarray(a, float)
        d = np.asarray(d, float) / np.linalg.norm(d)
        s = 0.0
        while s < L:
            p = a + d * s
            k = (int(math.floor(p[0])), int(math.floor(p[1])), int(math.floor(p[2])))
            if k in self.solid or p[1] < PLAIN_Y - 1 and (k[0], k[2]) not in self.top:
                return p
            s += step
        return a + d * L

    def boss(self, lst, pos, yaw, lt, charge=0):
        return self.sk.mesh(lst, pos, yaw, lt, charge)

    def render(self, eye, tgt, dyn, env=None, P=None, fov=60, t=0.0, flash=0.0, shake=(0, 0)):
        return self.R.render(tuple(eye), tuple(tgt), dyn, env or self.env, particles=P.array() if P is not None else None,
                             fov=fov, t=t, flash=flash, shake=shake)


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
    """lib.js rotY(fwd, 90): the entity's right"""
    return np.array([-f[2], 0.0, f[0]])


def save(img, seg, i):
    Image.fromarray(np.asarray(img)).save(os.path.join(OUT, f'{seg}_{i:05d}.png'), compress_level=1)


def only_frames():
    s = os.environ.get('ONLY')
    return {int(x) for x in s.split(',')} if s else None


def shake(amt):
    return ((random.random() - .5) * amt, (random.random() - .5) * amt)


def caption(img, title, sub, a, y=0.86, size=78, color=(120, 255, 90)):
    if a <= 0:
        return img
    return stills.overlay(img, title, sub, alpha=a, y=y, size=size, color=color, sub_color=(226, 244, 214))


def emerge_point(st):
    return np.array([EMERGE[0], st.floor(*EMERGE), EMERGE[1]])


def cry_points(at):
    return [at(c, f'{c}_top') for c in sk_anims.CLUSTERS]


def flare(P, pos, n=7):
    """sk_fx.crystal_flare with a smaller halo: on camera the halos of a dozen clusters at once burn out to white"""
    p = np.asarray(pos, float)
    P.emit(p, (0, 3.5, 0), 0.8, 0.6, 0.1, sk_fx.G_HOT, sk_fx.G_OUT, kind=1, grav=3.0, drag=1.6, n=n, spread=0.6, vspread=2.5)
    P.emit(p, (0, 0, 0), 0.45, 1.2, 0.5, (0.25, 0.85, 0.22, 1.0), sk_fx.G_OUT, kind=0)


def maw(P, pos, n=2):
    """the roar: sparks thrown up out of the open jaws"""
    p = np.asarray(pos, float)
    P.emit(p, (0, 3.0, 0), 0.7, 0.5, 0.1, sk_fx.G_MID, sk_fx.G_OUT, kind=1, grav=3.0, drag=1.6, n=n, spread=0.6, vspread=2.5)


def light_to(P, at, lit, lvl):
    """the charge wave: flare every cluster whose level has just been reached (skarnox.js breath / intro)"""
    cries = cry_points(at)
    while lit < lvl:
        lit += 1
        if lit == 1:
            flare(P, at('club', 'tail_tip'), n=5)
        for i, c in enumerate(cries):
            if CRY_LVL[i] == lit:
                flare(P, c)
    return lit


def green_light(env, at, k):
    """the boss's own glow on its surroundings (from the chest), k = 0..1+"""
    e = dict(env)
    e['plight'] = tuple(at('chest', 'chest'))
    e['plight_col'] = (0.35 * k, 1.3 * k, 0.3 * k)
    e['plight_rad'] = 36
    return e


# ---------------------------------------------------------------- shot 1: the wastes and the crater
def shot_open(st, dur=3.4, seg='sk1_open'):
    random.seed(11)
    P = scene.Particles()
    st.set_phase(1)
    only = only_frames()
    L = emerge_point(st)
    flare_at = ALTAR + np.array([0, 1.5, 0])
    for i in range(int(dur * FPS)):
        t = i * DT
        k = ss(t / dur)
        eye = np.array([-30 + 16 * k, 112 - 26 * k, 250 + 70 * k])
        tgt = np.array([0 + 3 * k, 40 + 4 * k, 384 + 20 * k])
        if i % 2 == 0:
            sk_fx.ambient(P, (eye[0] * 0.5, 58, eye[2] * 0.5 + 200), 50, n=4)
        if abs(t - 2.3) < DT / 2:          # a Tyrant Lure drops at the altar
            P.emit(flare_at, (0, 0, 0), 0.9, 4, 16, sk_fx.G_HOT, sk_fx.G_OUT, kind=0)
            sk_fx.ring(P, ALTAR + np.array([0, 1.0, 0]), 1.0, 40, 16)
            sk_fx.crystal_flare(P, flare_at, n=14)
        if t > 2.5 and i % 2 == 0:           # ...and the crater floor begins to split
            sk_fx.crack(P, L + np.array([0, 0.1, 0]), n=2, R=2 + (t - 2.5) * 6)
        P.step(DT)
        if only is not None and i not in only:
            continue
        env = dict(st.env)
        if t > 2.3:
            env['plight'] = tuple(flare_at)
            env['plight_col'] = (0.6, 2.2, 0.5) if t < 2.9 else (0.3, 1.0, 0.25)
            env['plight_rad'] = 30
        img = st.render(eye, tgt, None, env, P, fov=55, t=t)
        img = caption(img, 'THE GLOWSCAR WASTES', 'Ground Zero  -  the blast crater at the heart of the wastes',
                      title_alpha(t, 0.25, dur - 0.35), y=0.84, size=74)
        save(img, seg, i)


# ---------------------------------------------------------------- shot 2: it claws its way out of the crater and roars
def shot_rise(st, dur=8.0, seg='sk2_rise', T0=1.0):
    random.seed(12)
    P = scene.Particles()
    st.set_phase(1)
    only = only_frames()
    L = emerge_point(st)
    yaw = yaw_to(L, SPOT)
    f = fwd_of(yaw)
    R = right_of(f)
    lit, hd0 = 0, None
    ya0, ya1 = st.ground(6.5, 432) + 5.0, st.ground(7.5, 421) + 4.0     # on the stair deck
    for i in range(int(dur * FPS)):
        t = i * DT
        e = t - T0
        dyn, at, ch = None, None, 0
        if e >= 0:
            y = L[1] - RISE_DEPTH * (1 - ease_in_out(e / RISE))
            ch = 0 if e < 4.2 else (min(7, 1 + int((e - 4.2) / 0.1)) if e < 4.9 else 8)
            dyn, at = st.boss([('idle', t), ('emerge', e)], (L[0], y, L[2]), yaw, t, charge=ch)
            lit = light_to(P, at, lit, ch)
            if hd0 is None and e >= 4.2:
                hd0 = at('head', 'eye')
        # before it breaks the surface: cracks leaking green light and smoke; it bursts out at T0
        if e < 4.9:
            if i % 2 == 0:
                for _ in range(1 + int(min(t, 3.0))):
                    a, r = random.uniform(0, math.tau), random.uniform(1, 4 + min(t, 3) * 5)
                    p = L + np.array([math.cos(a) * r, 0, math.sin(a) * r])
                    sk_fx.crack(P, (p[0], st.ground(p[0], p[2]) + 0.1, p[2]), n=1, R=0.5)
            if i % 4 == 0:
                a, r = random.uniform(0, math.tau), random.uniform(3, 14)
                p = L + np.array([math.cos(a) * r, 0, math.sin(a) * r])
                P.emit((p[0], st.ground(p[0], p[2]) + 0.6, p[2]), (0, 1.6, 0), 2.4, 2.0, 5.0, sk_fx.ASH0, sk_fx.ASH1,
                       kind=0, drag=0.8)
        if 0 <= e < 4.9 and i % 2 == 0:
            a, r = random.uniform(0, math.tau), random.uniform(3, 15)
            p = L + np.array([math.cos(a) * r, 0, math.sin(a) * r])
            sk_fx.debris(P, (p[0], st.ground(p[0], p[2]) + 0.2, p[2]), n=5, scale=1.2)
        if abs(t - (T0 - 0.2)) < DT / 2 or abs(e - 1.5) < DT / 2 or abs(e - 3.0) < DT / 2:
            for k in range(6):
                a = k * math.pi / 3 + random.random() * 0.5
                p = L + np.array([math.cos(a) * 6, 0, math.sin(a) * 6])
                sk_fx.dust(P, (p[0], st.ground(p[0], p[2]) + 0.3, p[2]), n=6, scale=1.4)
                sk_fx.debris(P, (p[0], st.ground(p[0], p[2]) + 0.3, p[2]), n=8, scale=1.5)
        if at is not None and abs(e - 4.9) < DT / 2:                      # the roar: every crystal flares
            for c in cry_points(at):
                flare(P, c, n=9)
            P.emit(at('head', 'mouth'), (0, 0, 0), 0.4, 2, 8, sk_fx.G_MID, sk_fx.G_OUT, kind=2)
        if at is not None and 4.9 <= e < 6.6 and i % 3 == 0:
            maw(P, at('head', 'mouth'), n=2)
        if at is not None and e >= 4.9 and i % 5 == 0:
            for c in cry_points(at)[::3]:
                P.emit(c, (0, 1.2, 0), 1.0, 1.6, 0.4, (0.4, 1.4, 0.35, 1.0), sk_fx.G_OUT, kind=0)
        P.step(DT)
        if only is not None and i not in only:
            continue
        # camera: by the grand stair on the crater's south side, then onto the head as the crystals light
        u = ss(t / 5.4)
        eyeA = np.array([6.5 + 1.0 * u, 0.0, 432 - 11 * u])
        eyeA[1] = ya0 + (ya1 - ya0) * u
        tgtA = L + np.array([0, 8 + 10 * ss((e - 1.5) / 3.0), 0])
        if hd0 is None:
            eye, tgt = eyeA, tgtA
        else:
            w = ss((e - 4.2) / 1.2)
            eyeB = hd0 + f * 27 + R * 12 + np.array([0, -1, 0])
            tgtB = hd0 + np.array([0, -5, 0])
            eye, tgt = eyeA * (1 - w) + eyeB * w, tgtA * (1 - w) + tgtB * w
        eye = st.cam_clear(eye)
        sh = 0.0
        if e < 4.4:
            sh = 0.08 + 0.12 * min(1.0, max(0.0, t) / 2)
        if 4.9 <= e < 6.6:
            sh = 0.5 * (1 - (e - 4.9) / 1.7) + 0.1
        env = green_light(st.env, at, ch / 8 * (1.6 if 4.9 <= e < 5.4 else 1.0)) if at is not None else st.env
        img = st.render(eye, tgt, dyn, env, P, fov=54 if hd0 is None else 54 + 4 * ss((e - 4.2) / 1.2), t=t,
                        flash=0.12 * max(0.0, 1 - abs(e - 4.92) / 0.2), shake=shake(sh))
        img = caption(img, 'SKARNOX', 'THE GLOWSCAR TYRANT  -  bursts out of Ground Zero', title_alpha(t, 6.1, dur + 1),
                      y=0.86, size=96)
        save(img, seg, i)


# ---------------------------------------------------------------- shot 3: the walk
WALK_FROM, WALK_Z = -5.0, 384.5


def shot_walk(st, dur=2.6, seg='sk3_walk', speed=3.6, t_off=0.3):
    random.seed(13)
    P = scene.Particles()
    st.set_phase(1)
    only = only_frames()
    yaw = 90.0                                    # heading west (-x) along the crater floor
    feet = {0.02: 'foot_l', 1.2: 'foot_r'}        # gen_skarnox anim_fx: the walk's footfalls
    ys = []
    for i in range(int(dur * FPS)):
        t = i * DT
        wt = t + t_off
        x = WALK_FROM - speed * t
        ys.append(st.floor(x, WALK_Z))
        pos = np.array([x, float(np.mean(ys[-6:])), WALK_Z])
        dyn, at = st.boss([('walk', wt)], pos, yaw, wt)
        prev, cur = (wt - DT) % sk_anims.WALK_LEN, wt % sk_anims.WALK_LEN
        for ft, bone in feet.items():
            if prev < ft <= cur or (prev > cur and (ft > prev or ft <= cur)):
                fp = at(bone, bone)
                g = np.array([fp[0], st.ground(fp[0], fp[2]) + 0.2, fp[2]])
                sk_fx.dust(P, g, n=12, scale=1.3)
                sk_fx.debris(P, g, n=8)
        if i % 3 == 0:
            sk_fx.ambient(P, pos, 30, n=2)
        P.step(DT)
        if only is not None and i not in only:
            continue
        since = min(((wt - ft) % sk_anims.WALK_LEN) for ft in feet)
        sh = 0.32 * max(0.0, 1 - since / 0.3)
        k = ss(t / dur)
        eye = st.cam_clear(np.array([-49 + 3 * k, 49.0, 364 + 2 * k]))
        tgt = pos + np.array([-3, 13.5, 0])
        img = st.render(eye, tgt, dyn, None, P, fov=60, t=t, shake=shake(sh))
        save(img, seg, i)


# ---------------------------------------------------------------- shot 4: the tail whip
WHIP_AT, WHIP_YAW = (-16.0, 386.0), 20.0


def shot_whip(st, dur=2.6, seg='sk4_whip'):
    random.seed(14)
    P = scene.Particles()
    st.set_phase(1)
    only = only_frames()
    pos = np.array([WHIP_AT[0], st.floor(*WHIP_AT), WHIP_AT[1]])
    S0, S1 = sk_anims.TAIL_SPIN
    prev_tip = None
    for i in range(int(dur * FPS)):
        t = i * DT
        yaw = WHIP_YAW + 360 * ease_in_out((t - S0) / (S1 - S0))
        dyn, at = st.boss([('idle', t), ('tail_whip', t)], pos, yaw, t)
        tip = at('club', 'tail_tip')
        # wherever the swinging tail meets the ground or the rubble it ploughs it up
        if S0 - 0.1 <= t <= S1 + 0.2:
            for p in [at(b, st.sk.M.bones[b].pivot) for b in sk_anims.TAILS[2:]] + [tip]:
                g = st.ground(p[0], p[2])
                if p[1] - g < 2.5:
                    q = np.array([p[0], g + 0.3, p[2]])
                    sk_fx.dust(P, q, n=3, scale=1.1)
                    sk_fx.debris(P, q, n=4, scale=1.2)
            if prev_tip is not None:
                for k in np.linspace(0, 1, 3):
                    q = prev_tip * (1 - k) + tip * k
                    P.emit((q[0], st.ground(q[0], q[2]) + 0.4, q[2]), (0, 1.0, 0), 1.2, 1.6, 4.0, sk_fx.ASH0, sk_fx.ASH1,
                           kind=0, drag=1.0)
        prev_tip = tip
        P.step(DT)
        if only is not None and i not in only:
            continue
        sh = 0.25 if S0 <= t <= S1 else 0.0
        k = ss(t / dur)
        eye = st.cam_clear(pos + np.array([-44 + 3 * k, 25 - 2 * k, -12 + 4 * k]))     # from the crater's west side
        tgt = pos + np.array([0, 7, 0])
        img = st.render(eye, tgt, dyn, None, P, fov=60, t=t, shake=shake(sh))
        img = caption(img, 'TAIL WHIP', 'stand behind it and the club comes round', title_alpha(t, 0.15, dur - 0.3),
                      y=0.88, size=60)
        save(img, seg, i)


# ---------------------------------------------------------------- shot 5: the fission beam
BEAM_AT, BEAM_YAW = (22.0, 384.0), 120.0
BEAM_REACH = 30.0          # where its foe stands


def beam_dir(st, m, aim, reach=BEAM_REACH):
    """skarnox.js beamGeometry: the head's animated sweep sideways, pitched at its foe's height (a player
    standing `reach` blocks out)"""
    hd = np.array([aim[0] - m[0], 0.0, aim[2] - m[2]])
    hd /= np.linalg.norm(hd) + 1e-9
    goal = np.array([m[0], 0.0, m[2]]) + hd * reach
    goal[1] = st.ground(goal[0], goal[2]) + 1.0
    d = goal - m
    return d / np.linalg.norm(d)


def beam_fx(P, m, end, t):
    """the beam for one frame at the game's proportions (skarnox.js: a 5.2-block green halo strip and a 1.9-block
    white core, alpha-blended - sk_fx.fission_beam's stacked additive glows burn out to a white bar on camera)"""
    a, b = np.asarray(m, float), np.asarray(end, float)
    L = np.linalg.norm(b - a)
    d = (b - a) / max(L, 1e-6)
    side = sk_fx.unit(np.cross(d, (0, 1, 0))) if abs(d[1]) < 0.98 else np.array([1.0, 0, 0])
    up = np.cross(side, d)
    k = max(2, int(L / 1.1))
    for i in range(k + 1):
        p = a + (b - a) * i / k
        wob = 1.0 + 0.1 * np.sin(i * 0.9 + t * 40)
        P.emit(p, (0, 0, 0), 0.06, 2.7 * wob, 2.5, (0.10, 0.55, 0.09, 1.0), (0.03, 0.25, 0.03, 0.6), kind=0)
        P.emit(p, (0, 0, 0), 0.06, 1.0, 0.9, (0.75, 1.15, 0.7, 1.0), (0.4, 1.0, 0.35, 0.8), kind=0)
        if i % 3 == 0:
            ang = t * 14 + i * 0.7
            off = (side * np.cos(ang) + up * np.sin(ang)) * 1.8
            P.emit(p + off, (sk_fx.rng.random(3) - 0.5) * 3 + off * 0.8, 0.35, 0.4, 0.05, sk_fx.G_HOT, sk_fx.G_OUT,
                   kind=1)
    P.emit(a, (0, 0, 0), 0.08, 3.0, 2.4, (1.1, 1.6, 1.0, 1.0), (0.3, 1.0, 0.3, 0.5), kind=0)    # muzzle


BEAM_EYE, BEAM_TGT = np.array([36.0, 58.0, 430.0]), np.array([-2.0, 51.0, 394.0])   # from beside the altar


def shot_beam(st, dur=5.8, seg='sk5_beam', a0=0.8):
    random.seed(15)
    P = scene.Particles()
    st.set_phase(2)
    only = only_frames()
    pos = np.array([BEAM_AT[0], st.floor(*BEAM_AT), BEAM_AT[1]])
    f = fwd_of(BEAM_YAW)
    left = np.array([f[2], 0, -f[0]])
    C, F = sk_anims.BREATH_CHARGE, sk_anims.BREATH_FIRE
    lit = 0
    scorch = []
    for i in range(int(dur * FPS)):
        t = i * DT
        a = t + a0
        if a < C:
            ch = min(8, 1 + int(a * 20 * 8 / 50))        # skarnox.js: 1 + floor(t * 8 / CHARGE_T)
        elif a <= F:
            ch = 8
        else:
            ch = 3 if a < F + 0.3 else 0
        dyn, at = st.boss([('idle', a), ('breath', a)], pos, BEAM_YAW, a, charge=ch)
        lit = light_to(P, at, lit, ch)
        m = at('head', 'mouth')
        d = beam_dir(st, m, at('head', 'aim'))
        if 1.0 < a < C and i % 2 == 0:
            sk_fx.charge_in(P, m, n=6)
        if a > F and i % 3 == 0:
            P.emit(m, (0, 1.5, 0), 1.6, 1.2, 3.5, sk_fx.ASH0, sk_fx.ASH1, kind=0, drag=0.6)
            if a < F + 0.2:
                for c in cry_points(at)[::2]:
                    P.emit(c, (0, 1.2, 0), 1.6, 1.0, 3.0, sk_fx.ASH0, sk_fx.ASH1, kind=0, drag=0.6)
        for p in scorch:                       # the ground keeps burning where the beam has swept
            if random.random() < 0.08:
                P.emit(p + np.array([random.uniform(-1, 1), 0.2, random.uniform(-1, 1)]), (0, 1.4, 0), 0.8, 0.9, 0.3,
                       (0.5, 1.7, 0.4, 1.0), sk_fx.G_OUT, kind=0)
        P.step(DT)
        end = None
        if C - 0.6 <= a < C:                    # the faint aiming line in the last of the charge
            sk_fx.aim_line(P, m, st.ray(m, d))
        if C <= a <= F:                         # the beam (its particles live one frame, so they go in after the step)
            end = st.ray(m, d)
            beam_fx(P, m, end, a)
            if i % 2 == 0:
                sk_fx.impact(P, end, 1.1)
            if i % 6 == 0:
                sk_fx.debris(P, end, n=6, scale=1.3)
                scorch.append(end.copy())
        if only is not None and i not in only:
            continue
        sh = 0.05 + 0.1 * a / C if a < C else (0.45 * max(0.0, 1 - (a - C) / 0.5) + 0.18 if a <= F else 0.0)
        k = ss(t / dur)
        eye = st.cam_clear(BEAM_EYE + np.array([-2, -1, -3]) * k)
        tgt = BEAM_TGT + np.array([3, 1, -1]) * k
        env = green_light(st.env, at, ch / 8 * (1.6 if C <= a <= F else 1.0))
        if end is not None:
            env['plight'] = tuple(m)
            env['plight_col'] = (0.5, 1.6, 0.45)
            env['plight_rad'] = 44
        img = st.render(eye, tgt, dyn, env, P, fov=60, t=t, flash=0.18 * max(0.0, 1 - abs(a - C) / 0.15),
                        shake=shake(sh))
        img = caption(img, 'FISSION BEAM', 'its crystals light from tail to head... then it fires',
                      title_alpha(t, 0.2, C - a0 + 0.4), y=0.88, size=60)
        save(img, seg, i)


# ---------------------------------------------------------------- shot 6: stage III, the fission pulse
PULSE_AT, PULSE_YAW = (18.0, 370.0), 90.0


def shot_pulse(st, dur=3.2, seg='sk6_pulse'):
    random.seed(16)
    P = scene.Particles()
    st.set_phase(3)
    only = only_frames()
    pos = np.array([PULSE_AT[0], st.floor(*PULSE_AT), PULSE_AT[1]])
    f = fwd_of(PULSE_YAW)
    left = np.array([f[2], 0, -f[0]])
    B = sk_anims.PULSE_BURST
    burst = False
    for i in range(int(dur * FPS)):
        t = i * DT
        dyn, at = st.boss([('idle', t), ('pulse', t)], pos, PULSE_YAW, t, charge=8)
        chest = at('chest', 'chest')
        if i % 2 == 0:
            sk_fx.fallout(P, pos + np.array([0, 14, 0]), n=5, r=14)       # stage III: it sheds green fallout
            sk_fx.ambient(P, pos, 36, n=3)
        if 0.4 <= t < B and i % 2 == 0:
            sk_fx.pulse_warn(P, chest, r=3 + 6 * (t - 0.4) / (B - 0.4))
            for c in cry_points(at)[::2]:
                P.emit(c, (0, 0, 0), 0.2, 2.2, 3.0, (0.4, 1.5, 0.35, 1.0), sk_fx.G_OUT, kind=0)
        if t >= B and not burst:
            burst = True
            g = np.array([pos[0], pos[1] + 0.4, pos[2]])
            sk_fx.pulse(P, chest, g)
            for c in cry_points(at):
                sk_fx.crystal_flare(P, c, n=6)
            sk_fx.dust(P, g, n=24, scale=2.0)
        P.step(DT)
        if only is not None and i not in only:
            continue
        sh = 0.06 + 0.1 * min(1.0, t / B) if t < B else 0.75 * max(0.0, 1 - (t - B) / 0.9)
        k = ss(t / dur)
        eye = st.cam_clear(pos + f * (50 - 5 * k) - left * (3 * k) + np.array([0, 22 - 2 * k, 0]))   # face on, above the pit
        tgt = pos + np.array([0, 9, 0])
        glow = 1.0 + 1.2 * min(1.0, max(0.0, (t - 0.4) / (B - 0.4))) if t < B else 1.0 + 3.0 * max(0.0, 1 - (t - B) / 0.6)
        img = st.render(eye, tgt, dyn, green_light(st.env, at, glow), P, fov=62, t=t,
                        flash=0.35 * max(0.0, 1 - (t - B) / 0.25) if t >= B else 0.0, shake=shake(sh))
        if i == int(dur * FPS) - 1:
            save(img, 'skbg', 0)                 # the end card's background, without the caption
        img = caption(img, 'STAGE III  -  CRITICAL MASS', 'the fission pulse', title_alpha(t, 0.15, dur + 1), y=0.88,
                      size=60)
        save(img, seg, i)


# ---------------------------------------------------------------- shot 7: the end card
def shot_end(st, dur=3.2, seg='sk9_end'):
    """over a darkened, blurred last frame of the pulse"""
    src = sorted(glob.glob(os.path.join(OUT, 'skbg_*.png'))) or sorted(glob.glob(os.path.join(OUT, 'sk6_pulse_*.png')))
    bg = Image.open(src[-1]).convert('RGB') if src else Image.new('RGB', (W, H), (16, 24, 10))
    bg = bg.resize((W, H)).filter(ImageFilter.GaussianBlur(14))
    f_t = ImageFont.truetype(P.FONT_TITLE, 140)
    f_s = ImageFont.truetype(P.FONT_SUB, 40)
    f_l = ImageFont.truetype(P.FONT_SUB, 27)
    for f_, wgt in ((f_s, 600), (f_l, 500)):
        try:
            f_.set_variation_by_axes([wgt])
        except Exception:
            pass
    lines = [('SKARNOX', f_t, (190, 255, 150), 178), ('The Glowscar Tyrant', f_s, (150, 235, 120), 352),
             ('Drop a Tyrant Lure at the Ground Zero crater of the Glowscar Wastes', f_l, (220, 236, 206), 452)]
    halo = Image.new('RGB', (W, H), (0, 0, 0))
    ImageDraw.Draw(halo).ellipse((W / 2 - 420, 150, W / 2 + 420, 430), fill=(40, 110, 20))
    halo = np.asarray(halo.filter(ImageFilter.GaussianBlur(90)), float)
    for i in range(int(dur * FPS)):
        t = i * DT
        a = title_alpha(t, 0.15, dur + 1, 0.6)
        im = Image.blend(bg, Image.new('RGB', (W, H), (6, 12, 4)), 0.55 + 0.25 * ss(t / 0.8))
        im = Image.fromarray(np.clip(np.asarray(im, float) + halo * 0.6 * a, 0, 255).astype(np.uint8))
        d = ImageDraw.Draw(im)
        for text, font, col, y in lines:
            tw = d.textlength(text, font=font)
            d.text(((W - tw) / 2 + 2, y + 3), text, font=font, fill=tuple(int(8 * (1 - a)) for _ in range(3)))
            d.text(((W - tw) / 2, y), text, font=font, fill=tuple(int(c * a + 10 * (1 - a)) for c in col))
        save(np.asarray(im), seg, i)


# ---------------------------------------------------------------- soundtrack (the add-on's own sounds, make_trailer.mix_segment)
SHOTS = [('sk1_open', shot_open), ('sk2_rise', shot_rise), ('sk3_walk', shot_walk), ('sk4_whip', shot_whip),
         ('sk5_beam', shot_beam), ('sk6_pulse', shot_pulse), ('sk9_end', shot_end)]
# segment -> (time, sound, gain, loop-until, playback rate)
SOUND = {
    'sk1_open': [(0.0, 'scar_ambient', 0.55, 3.4), (2.3, 'fission_blast', 0.5, None, 0.7), (2.6, 'quake', 0.35, None, 0.6)],
    'sk2_rise': [(0.0, 'scar_ambient', 0.35, 8.0), (0.0, 'quake', 0.55, None, 0.6), (0.6, 'sk_growl', 0.6, None, 0.6),
                 (0.8, 'fission_blast', 0.6, None, 0.6), (1.0, 'quake', 0.6, None, 0.65), (2.0, 'quake', 0.55, None, 0.7),
                 (2.5, 'sk_stomp', 0.7, None, 0.8), (3.0, 'quake', 0.55, None, 0.7), (4.0, 'sk_stomp', 0.7, None, 0.8),
                 (4.1, 'quake', 0.5, None, 0.7), (5.2, 'sk_charge', 0.8), (5.9, 'sk_roar', 1.0),
                 (5.92, 'death_blast', 0.3, None, 0.8)],
    'sk3_walk': [(0.0, 'scar_ambient', 0.3, 2.6), (0.0, 'sk_growl', 0.35, None, 0.8),
                 (0.9, 'sk_stomp', 0.75), (2.12, 'sk_stomp', 0.75)],     # the footfalls (walk anim_fx at 0.02 / 1.2 s)
    'sk4_whip': [(0.0, 'scar_ambient', 0.3, 2.6), (0.1, 'sk_growl', 0.6, None, 0.9), (0.75, 'sk_tail', 1.0),
                 (0.8, 'quake', 0.4, None, 0.8), (1.25, 'sk_tail', 0.6, None, 0.85)],
    'sk5_beam': [(0.0, 'scar_ambient', 0.25, 5.8), (0.0, 'sk_charge', 0.9, None, 0.9), (0.1, 'sk_growl', 0.5, None, 0.7),
                 (1.7, 'fission_blast', 0.9, None, 0.8), (1.7, 'sk_roar', 0.7, None, 1.2), (1.7, 'sk_breath_loop', 0.9, 4.8),
                 (2.3, 'quake', 0.5), (3.0, 'fission_blast', 0.4, None, 1.2), (3.9, 'fission_blast', 0.4, None, 1.2),
                 (4.85, 'sk_growl', 0.6, None, 0.7)],
    'sk6_pulse': [(0.0, 'scar_ambient', 0.3, 3.2), (0.0, 'sk_charge', 0.8, None, 1.1), (1.75, 'sk_pulse', 1.0),
                  (1.75, 'death_blast', 0.45, None, 0.9), (1.8, 'quake', 0.6, None, 0.7)],
    'sk9_end': [(0.15, 'sk_roar', 0.7, None, 0.8), (0.15, 'fission_blast', 0.35, None, 0.6)],
}


def mux():
    import make_trailer as MT
    tmp = os.path.join(P.PREVIEW, 'frames_sk_all')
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
    wav = os.path.join(tmp, 'sk.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(MT.SR)
        w.writeframes((a * 32767).astype(np.int16).tobytes())
    out = os.path.join(P.PREVIEW, 'skarnox_preview.mp4')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', str(FPS), '-i', os.path.join(tmp, 'f%05d.png'), '-i', wav,
                    '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k',
                    '-movflags', '+faststart', '-shortest', out], check=True)
    shutil.rmtree(tmp)
    print(out, f'{len(seq) / FPS:.1f}s')


# ---------------------------------------------------------------- the hero still
def hero(path=None, w=1920, h=1080):
    """the roar on the crater floor, seen three-quarter from above the west rim, the altar behind it (stage II:
    the stage III fissures at full charge read as one green blur at this distance)"""
    path = path or os.path.join(P.PREVIEW, 'skarnox_hero.png')
    st = Stage(w, h)
    st.set_phase(2)
    random.seed(17)
    Pt = scene.Particles()
    pos = np.array([WHIP_AT[0], st.floor(*WHIP_AT), WHIP_AT[1]])
    eye = pos + np.array([-44, 20, -20])
    lt = 1.15
    dyn, at = st.boss([('idle', lt), ('roar', lt)], pos, yaw_to(pos, eye) + 40, lt, charge=8)
    for k in range(30):
        sk_fx.fallout(Pt, pos + np.array([0, 14, 0]), n=6, r=16)
        sk_fx.ambient(Pt, pos, 40, n=4)
        if k > 22:
            maw(Pt, at('head', 'mouth'), n=2)
        Pt.step(DT)
    img = st.render(st.cam_clear(eye), pos + np.array([0, 17, 0]), dyn, green_light(st.env, at, 1.0), Pt, fov=58, t=lt)
    im = Image.fromarray(img)
    d = ImageDraw.Draw(im)
    f_t = ImageFont.truetype(P.FONT_TITLE, int(150 * w / 1920))
    f_s = ImageFont.truetype(P.FONT_SUB, int(40 * w / 1920))
    try:
        f_s.set_variation_by_axes([650])
    except Exception:
        pass
    x0, y0 = int(90 * w / 1920), int(h * 0.70)
    for dx, col in ((4, (0, 0, 0)), (0, (200, 255, 160))):
        d.text((x0 + dx, y0 + dx), 'SKARNOX', font=f_t, fill=col)
    for dx, col in ((2, (0, 0, 0)), (0, (226, 244, 214))):
        d.text((x0 + 6 + dx, y0 + int(185 * w / 1920) + dx), 'THE GLOWSCAR TYRANT  -  KAIJU OF GROUND ZERO', font=f_s, fill=col)
    im.save(path)
    print(path)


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
    st = Stage() if any(seg != 'sk9_end' for seg, _ in which) else None
    for seg, fn in which:
        t0 = time.time()
        if only_frames() is None:
            for old in glob.glob(os.path.join(OUT, f'{seg}_*.png')):
                os.remove(old)
        fn(st)
        print(seg, f'{time.time() - t0:.1f}s', flush=True)
    if not args:
        mux()
