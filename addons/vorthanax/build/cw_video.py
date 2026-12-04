"""Preview video + stills for CINDERWAKE, THE REEF LEVIATHAN, rendered offline from what ships in the pack:
the Leviathan Reef arena and Brinewatch harbour (gen_sea structures, placed at the realm script's
coordinates), the Cinderwake model, stage textures, animations and charge-glow overlay, and the add-on's
own sounds. Scene kit: cw_world.py.

  python3 cw_video.py frames [a b1 b2 c d1 d2 e f]   -> preview/frames_cw/<shot>_####.png
  python3 cw_video.py audio                          -> preview/frames_cw/soundtrack.wav
  python3 cw_video.py encode                         -> preview/cinderwake_preview.mp4
  python3 cw_video.py stills [hero lance harbor arena] -> preview/*.png
  python3 cw_video.py all
ONLY=3,40,80 renders just those frames of each shot (quick look)."""
import os, sys, math, glob, wave, shutil, subprocess, zlib, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
import cw_world as CW
from cw_world import SURFACE_Y
from render import Renderer

W, H, FPS = 1280, 720, 30
DT = 1.0 / FPS
OUT = os.path.join(P.PREVIEW, 'frames_cw')
NF_WATER = 30                      # ripple loop frames
WATER_LOOP = 3.0                   # seconds per ripple loop
SHOTS = [('a', 4.5), ('b1', 3.0), ('b2', 3.2), ('c', 3.6), ('d1', 2.4), ('d2', 3.4), ('e', 3.6), ('f', 3.5)]
START = {}
_t = 0.0
for _n, _d in SHOTS:
    START[_n] = _t
    _t += _d
TOTAL = _t

TITLE_RGB = (96, 246, 255)          # the pack's title colour (aqua, bold)
TITLE_GLOW = (40, 190, 235)
SUB_RGB = (150, 236, 240)


def ss(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def ease(x):
    """easeInOut used by cinderwake.js for the rise"""
    x = min(1.0, max(0.0, x))
    return 2 * x * x if x < 0.5 else 1 - (-2 * x + 2) ** 2 / 2


def lerp(a, b, k):
    return np.asarray(a, float) + (np.asarray(b, float) - np.asarray(a, float)) * k


def title_alpha(t, t_in, t_out, fade=0.45):
    return ss((t - t_in) / fade) * (1 - ss((t - t_out) / fade))


def yaw_to(src, dst):
    return math.degrees(math.atan2(-(dst[0] - src[0]), -(dst[2] - src[2])))


def fwd_of(yaw):
    a = math.radians(yaw)
    return np.array([-math.sin(a), 0.0, -math.cos(a)])


def unit(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v) + 1e-9)


# ===================================================================== stage
class Stage:
    def __init__(self, w=W, h=H, where='arena', phase=1):
        self.R = CW.fix_depth_mask(Renderer(w, h))
        self.w, self.h = w, h
        R = self.R
        op, em, self.idx = CW.build_block_atlas()
        R.load_texture(1, op)
        CW.tune_texture(R.textures[1])
        R.load_texture(3, em)
        CW.tune_texture(R.textures[3])
        R.load_texture(2, CW.seabed_texture())
        CW.tune_texture(R.textures[2], 6, True)
        self.water = []
        for k in range(NF_WATER):
            R.load_texture(4, CW.trans_atlas(k, NF_WATER))
            CW.tune_texture(R.textures[4], 5, True)
            self.water.append(R.textures[4])
        if where == 'arena':
            self.world, self.altar = CW.arena_world()
            cx, cz = 0, 320
        else:
            self.world, self.meta = CW.harbor_world()
            cx, cz = 0, 0
        R.add_static(CW.mesh_blocks(self.world, self.idx))
        bed, surf = CW.sea_meshes(cx, cz)
        R.add_static(bed)
        self.surf = R.upload(surf)
        self.solid = CW.solid_set(self.world)
        self.L = CW.Leviathan()
        self.phase = None
        self.set_phase(phase)

    def set_phase(self, ph):
        if ph != self.phase:
            if 0 in self.R.textures:
                self.R.textures[0].release()
            self.R.load_texture(0, self.L.atlas(ph))
            CW.tune_texture(self.R.textures[0], 2)
            self.phase = ph

    def floor(self, x, z):
        return CW.floor_at(self.world, x, z)

    def ray(self, a, d, maxd=64.0, step=0.25):
        a = np.asarray(a, float)
        d = unit(d)
        s = 0.0
        while s < maxd:
            p = a + d * s
            if (int(math.floor(p[0])), int(math.floor(p[1])), int(math.floor(p[2]))) in self.solid:
                return s
            s += step
        return maxd

    def render(self, eye, tgt, dyn, env, t, glow=None, extra=None, spr=None, wave=None, fov=55, shake=0.0, flash=0.0,
               rng=None):
        R = self.R
        R.textures[4] = self.water[int(t / WATER_LOOP * NF_WATER) % NF_WATER]
        temp = []
        below = spr.mesh(eye, above=False) if spr is not None else None
        above = spr.mesh(eye, above=True) if spr is not None else None
        trans = []
        if below is not None:
            temp.append(R.upload(below))
            trans.append(temp[-1])
        trans.append(self.surf)
        if wave is not None and len(wave):
            temp.append(R.upload(wave))
            trans.append(temp[-1])
        if above is not None:
            temp.append(R.upload(above))
            trans.append(temp[-1])
        R.trans = trans
        parts = glow.array(extra) if glow is not None else (extra if extra is not None and len(extra) else None)
        rng = rng or np.random.default_rng(int(t * 1000))
        sh = (float((rng.random() - .5) * shake), float((rng.random() - .5) * shake)) if shake > 0 else (0, 0)
        img = R.render(tuple(eye), tuple(tgt), dyn, env, particles=parts, fov=fov, t=t, shake=sh)
        if flash > 0:   # a cyan-white flash (the renderer's own flash is tinted pink)
            img = (img.astype(np.float32) * (1 - flash) + np.array([225, 250, 255], np.float32) * flash).astype(np.uint8)
        for vbo, vm, vs, n in temp:
            vm.release()
            vs.release()
            vbo.release()
        R.trans = []
        return img


def env_for(**kw):
    e = CW.env_tide()
    e.update(kw)
    return e


# ===================================================================== text
def _font(path, size, wght=None):
    f = ImageFont.truetype(path, size)
    if wght:
        try:
            f.set_variation_by_axes([wght])
        except Exception:
            pass
    return f


def title_card(img, title, sub=None, alpha=1.0, y=0.80, size=96, sub_size=32, band=True):
    """the pack's title style: bold aqua CINDERWAKE with a cyan glow, pale-teal subtitle"""
    im = Image.fromarray(img) if isinstance(img, np.ndarray) else img
    if alpha <= 0:
        return np.asarray(im)
    Wd, Hd = im.size
    k = Wd / 1280
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
    if band:   # soft dark band behind the text so it reads over bright water and sky
        g = Image.new('L', (1, Hd), 0)
        for yy in range(Hd):
            d = abs(yy / Hd - (y - 0.02)) / 0.16
            g.putpixel((0, yy), int(150 * alpha * max(0.0, 1 - d * d)))
        shade = Image.new('RGBA', im.size, (2, 18, 30, 255))
        shade.putalpha(g.resize(im.size))
        layer = Image.alpha_composite(layer, shade)
    ft = _font(P.FONT_TITLE, int(size * k))
    d = ImageDraw.Draw(layer)
    tw = d.textlength(title, font=ft)
    x, yy = (Wd - tw) / 2, Hd * y - size * k
    glow = Image.new('RGBA', im.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).text((x, yy), title, font=ft, fill=TITLE_GLOW + (int(255 * alpha),))
    glow = glow.filter(ImageFilter.GaussianBlur(14 * k))
    layer = Image.alpha_composite(layer, glow)
    layer = Image.alpha_composite(layer, glow)
    d = ImageDraw.Draw(layer)
    d.text((x + 3 * k, yy + 4 * k), title, font=ft, fill=(0, 20, 32, int(190 * alpha)))
    d.text((x, yy), title, font=ft, fill=TITLE_RGB + (int(255 * alpha),))
    if sub:
        fs = _font(P.FONT_SUB, int(sub_size * k), 700)
        sw = d.textlength(sub, font=fs)
        bottom = d.textbbox((x, yy), title, font=ft)[3]          # keep clear of the title's descent at large sizes
        sx, sy = (Wd - sw) / 2, max(Hd * y + 16 * k, bottom + 6 * k)
        for ox, oy in ((2, 2), (-1, 1), (1, -1), (0, 2)):
            d.text((sx + ox * k, sy + oy * k), sub, font=fs, fill=(0, 22, 34, int(200 * alpha)))
        d.text((sx, sy), sub, font=fs, fill=SUB_RGB + (int(255 * alpha),))
    out = Image.alpha_composite(im.convert('RGBA'), layer).convert('RGB')
    return np.asarray(out)


# ===================================================================== effects
BELL_C = [(0.0, (1.7, 1.55, 1.05, 1.0)), (0.4, (0.35, 1.0, 1.15, 0.8)), (1.0, (0.04, 0.23, 0.35, 0.0))]
RING_C = [(0.0, (1.9, 2.0, 2.0, 1.0)), (0.3, (0.6, 1.1, 1.3, 0.85)), (1.0, (0.05, 0.4, 0.6, 0.0))]
CYAN_HOT = (1.9, 2.0, 2.0, 1.0)
CYAN_FADE = (0.05, 0.45, 0.75, 0.0)


def grad(stops, k):
    for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
        if k <= t1:
            return lerp(c0, c1, (k - t0) / (t1 - t0 + 1e-9))
    return np.asarray(stops[-1][1], float)


def ring_rows(c, r, col, size=None, gain=0.55):
    n = int(28 + r * 7)
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    pts = np.c_[c[0] + np.cos(a) * r, np.full(n, c[1]), c[2] + np.sin(a) * r]
    col = np.asarray(col, float) * np.array([gain, gain, gain, 1.0])
    return CW.glow_points(pts, size or (0.55 + r * 0.05), col)


class RingFx:
    """flat expanding rings of light (cw_bell_ring: 1 -> 18 blocks over 1.6 s; cw_ring: 3 -> 30 over 0.9 s)"""

    def __init__(self):
        self.rings = []

    def add(self, t, c, d0, d1, life, stops, gain=0.55):
        self.rings.append((t, np.asarray(c, float), d0, d1, life, stops, gain))

    def rows(self, t):
        out = []
        for (t0, c, d0, d1, life, stops, gain) in self.rings:
            k = (t - t0) / life
            if 0 <= k <= 1:
                r = 0.5 * (d0 + (d1 - d0) * (1 - (1 - k) ** 1.6))
                out.append(ring_rows(c, r, grad(stops, k), gain=gain))
        return np.concatenate(out) if out else np.zeros((0, 10), 'f4')


def splash(spr, at, n=14, up=(4, 8), r=1.6, size=(0.5, 0.9)):
    """cw_splash: water flakes thrown up out of a disc"""
    rng = spr.rng
    for _ in range(n):
        a = rng.random() * 6.283
        rr = rng.random() * r
        p = np.array([at[0] + math.cos(a) * rr, SURFACE_Y + 0.15, at[2] + math.sin(a) * rr])
        sp = rng.uniform(*up)
        v = np.array([math.cos(a) * sp * 0.45, sp, math.sin(a) * sp * 0.45])
        spr.emit(p, v, rng.uniform(0.7, 1.2), rng.uniform(*size), size[0] * 0.6, 'spray', a0=0, grav=-16, drag=0.8)
    spr.emit((at[0], SURFACE_Y + 0.05, at[2]), (0, 0, 0), 1.1, r * 1.2, r * 2.6, 'foam', a0=0, flat=True, n=3, spread=(r * 0.6, 0, r * 0.6))


def foam_line(spr, dyn, n=6, band=0.7, life=0.9, size=(1.4, 2.8)):
    """foam where the body breaks the water"""
    if dyn is None or not len(dyn):
        return
    ys = dyn[:, 1]
    sel = np.nonzero(np.abs(ys - SURFACE_Y) < band)[0]
    if not len(sel):
        return
    pick = spr.rng.choice(sel, min(n, len(sel)))
    for i in pick:
        p = dyn[i, :3]
        spr.emit((p[0], SURFACE_Y + 0.04, p[2]), (0, 0, 0), life, size[0], size[1], 'foam', a0=1, flat=True, spread=(0.6, 0, 0.6))


def runoff(spr, dyn, n=6, life=0.7):
    """sea water streaming off the body as it lifts out"""
    if dyn is None or not len(dyn):
        return
    sel = np.nonzero((dyn[:, 1] > SURFACE_Y + 1.0) & (dyn[:, 4] > 0.2))[0]
    if not len(sel):
        return
    pick = spr.rng.choice(sel, min(n, len(sel)))
    for i in pick:
        p = dyn[i, :3]
        nrm = dyn[i, 3:6]
        spr.emit(p + nrm * 0.3, (nrm[0] * 1.5, -1.0, nrm[2] * 1.5), life, 0.7, 0.35, 'spray', a0=1, grav=-18, drag=0.3)


def steam(spr, at, n=3, size=(1.2, 3.8)):
    spr.emit(at, (0, 1.0, 0), 1.4, size[0], size[1], 'steam', a0=1, grav=2.2, drag=1.2, n=n, spread=0.8, vspread=0.9)


def vent_puff(G, at):
    """cw_vent (sparks up) + cw_vent_glow (a flash at the vent)"""
    G.emit(at, (0, 3.0, 0), 0.85, 0.7, 0.15, CYAN_HOT, CYAN_FADE, kind=1, grav=3.5, drag=1.5, n=6, spread=0.6, vspread=(1.8, 1.5, 1.8))
    G.emit(at, (0, 0, 0), 0.6, 2.4, 0.8, (0.55, 0.95, 1.1, 0.7), (0.03, 0.3, 0.5, 0.0), kind=0)


def charge_in(G, m, n=5, r=5.0):
    rng = G.rng
    d = rng.normal(size=(n, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    G.emit(np.asarray(m) + d * r, -d * 10.0, 0.5, 0.35, 0.3, (0.1, 0.5, 0.8, 0.3), (1.8, 2.0, 2.0, 1.0), kind=1)


def maw_glow(G, m, n=1):
    G.emit(m, (0, 0.8, 0), 0.5, 0.9, 0.3, (0.45, 0.8, 0.9, 0.45), (0.02, 0.2, 0.35, 0.0), kind=0, grav=1.5, n=n, spread=1.0, vspread=0.8)


def beam_rows(m, end, t, rng, width=1.0, aim=False):
    """the Cinder Lance: thick flickering cyan halo + white-hot core (+ the faint aiming line while charging)"""
    m, end = np.asarray(m, float), np.asarray(end, float)
    Lb = np.linalg.norm(end - m)
    if aim:
        k = max(2, int(Lb / 0.6))
        pts = m + (end - m) * np.linspace(0, 1, k)[:, None]
        return CW.glow_points(pts, 0.35, (0.05, 0.35, 0.55, 0.5))
    k = max(2, int(Lb / 0.55))
    s = np.linspace(0, 1, k)[:, None]
    pts = m + (end - m) * s
    fl = 0.8 + 0.2 * math.sin(t * 130) * math.sin(t * 57 + 1)
    halo = CW.glow_points(pts + (rng.random((k, 3)) - 0.5) * 0.25, 3.4 * width * fl, (0.04, 0.40, 0.72, 0.14))
    outer = CW.glow_points(pts[::2] + (rng.random((len(pts[::2]), 3)) - 0.5) * 0.6, 5.5 * width * fl, (0.02, 0.22, 0.45, 0.07))
    k2 = max(2, int(Lb / 0.3))
    pts2 = m + (end - m) * np.linspace(0, 1, k2)[:, None]
    core = CW.glow_points(pts2, 0.8 * width, (0.45, 0.85, 0.95, 0.30))
    hot = CW.glow_points(pts2[::2], 0.38 * width, (1.3, 1.4, 1.4, 0.45))
    return np.concatenate([outer, halo, core, hot])


# ===================================================================== shots
class Shot:
    """one shot: frames are rendered to OUT/<name>_####.png (or handed to a sink)"""

    def __init__(self, st, name, dur, sink=None, only=None):
        self.st, self.name, self.dur = st, name, dur
        self.n = int(round(dur * FPS))
        self.sink = sink
        env_only = os.environ.get('ONLY')
        self.only = only if only is not None else ({int(x) for x in env_only.split(',')} if env_only else None)
        seed = zlib.crc32(name.encode())
        self.G = CW.Glow(seed=seed & 0xFFFF)
        self.S = CW.Sprites(seed=(seed >> 8) & 0xFFFF)
        self.rings = RingFx()
        self.rng = np.random.default_rng(seed % 9973)

    def want(self, i):
        return self.only is None or i in self.only

    def out(self, i, img):
        if self.sink:
            self.sink(i, img)
        else:
            Image.fromarray(img).save(os.path.join(OUT, f'{self.name}_{i:04d}.png'), compress_level=1)

    def step(self):
        self.G.step(DT)
        self.S.step(DT)


# ---------------------------------------------------------------- a. establishing: flyover, the bell tolls
def shot_a(st, sink=None, only=None):
    sh = Shot(st, 'a', 4.5, sink, only)
    bell = np.array(st.altar, float)
    L = np.array(CW.EMERGE)
    tolls = [0.7, 1.95, 3.2]
    for tt in tolls:
        sh.rings.add(tt, (bell[0], bell[1] + 1.0, bell[2]), 1, 18, 1.6, BELL_C, gain=0.7)
        sh.rings.add(tt + 0.05, (L[0], SURFACE_Y + 0.3, L[2]), 1, 18, 1.6, BELL_C, gain=0.7)
    for i in range(sh.n):
        t = i * DT
        k = ss(t / sh.dur * 0.92 + 0.04)
        eye = lerp((-40.0, 104.0, 226.0), (-16.0, 84.0, 300.0), k)
        tgt = lerp((2.0, 58.0, 330.0), (8.0, 64.0, 366.0), ss(t / sh.dur))
        # the lagoon stirs after the second toll: bubbles and a glow from the deep
        if t > 1.4 and i % 2 == 0:
            for _ in range(1 + int(t > 2.6) * 2):
                a, r = sh.rng.random() * 6.283, sh.rng.uniform(1, 6 + t * 2)
                p = (L[0] + math.cos(a) * r, SURFACE_Y - 0.4, L[2] + math.sin(a) * r)
                sh.G.emit(p, (0, 1.2, 0), 0.9, 0.22, 0.32, (0.7, 0.95, 1.0, 0.7), (0.3, 0.6, 0.8, 0.0), kind=2, grav=3, n=3,
                          spread=(1.4, 0.2, 1.4))
                sh.S.emit((p[0], SURFACE_Y + 0.04, p[2]), (0, 0, 0), 1.0, 0.8, 2.0, 'foam', a0=1, flat=True)
        for tt in tolls:   # a flash of light at the bell as it is struck
            if abs(t - tt) < DT / 2:
                sh.G.emit((bell[0], bell[1] + 0.6, bell[2]), (0, 0, 0), 0.5, 3.0, 5.0, (1.6, 1.5, 1.1, 0.9), (0.1, 0.5, 0.7, 0.0))
                sh.G.emit((bell[0], bell[1] + 0.6, bell[2]), (0, 1.5, 0), 1.2, 0.35, 0.1, (1.8, 1.7, 1.2, 1), (0.2, 0.7, 0.9, 0),
                          kind=1, n=14, vspread=(3, 2, 3), drag=1.2)
        sh.step()
        glow = 0.0 if t < 1.4 else min(1.0, (t - 1.4) / 2.5)
        env = env_for(shadow_center=tuple(lerp((0, 60, 330), (8, 64, 360), k)), shadow_radius=110,
                      plight=(L[0], 50.0, L[2]), plight_col=(0.2 * glow, 1.2 * glow, 1.5 * glow), plight_rad=26)
        if not sh.want(i):
            continue
        img = st.render(eye, tgt, None, env, t, glow=sh.G, extra=sh.rings.rows(t), spr=sh.S, fov=58,
                        shake=0.12 * max(0.0, t - 3.4))
        a = ss(t / 0.6)
        if a < 1:
            img = (img.astype(np.float32) * a).astype(np.uint8)
        sh.out(i, img)
    return sh.n


# ---------------------------------------------------------------- b. the rise (emerge) and the roar
def lev_pose_rise(st, te):
    """root height while it surfaces: cinderwake.js lifts it RISE_DEPTH=24 over 90 ticks (easeInOut)"""
    top = float(st.floor(CW.EMERGE[0], CW.EMERGE[2]))
    k = ease(te / 4.5)
    return np.array([CW.EMERGE[0], top - 24 * (1 - k), CW.EMERGE[2]])


def rise_fx(sh, st, te, dyn, at, prev_top):
    """the emerge particles (tickIntro) + water boiling up, foam where it breaks the surface, run-off"""
    L = np.array(CW.EMERGE)
    tick = te * 20
    rng = sh.rng
    if tick <= 100:
        for _ in range(2):
            a, r = rng.random() * 6.283, rng.uniform(2, 16)
            p = (L[0] + math.cos(a) * r, SURFACE_Y, L[2] + math.sin(a) * r)
            if tick > 40:
                splash(sh.S, p, n=6, up=(3, 6), r=1.2)
            else:
                sh.G.emit((p[0], SURFACE_Y - 0.4, p[2]), (0, 1.2, 0), 0.9, 0.22, 0.32, (0.7, 0.95, 1.0, 0.7), (0.3, 0.6, 0.8, 0.0),
                          kind=2, grav=3, n=4, spread=(2.0, 0.2, 2.0))
                sh.S.emit((p[0], SURFACE_Y + 0.04, p[2]), (0, 0, 0), 1.2, 1.2, 3.0, 'foam', a0=0, flat=True, n=2, spread=(1.5, 0, 1.5))
        if tick > 40:
            a, r = rng.random() * 6.283, rng.uniform(8, 18)
            sh.S.emit((L[0] + math.cos(a) * r, SURFACE_Y + 0.3, L[2] + math.sin(a) * r), (0, 2.5, 0), 1.0, 1.6, 3.8, 'chunk',
                      a0=0, grav=-6, n=2, spread=(1.2, 0, 1.2), vspread=(0.5, 1.0, 0.5))
            if int(tick) % 4 == 0:
                steam(sh.S, at('torso', 'core') + rng.uniform(-5, 5, 3) * np.array([1, 0.4, 1]) + np.array([0, 4, 0]), n=2)
    top = dyn[:, 1].max()
    if prev_top is not None and prev_top < SURFACE_Y <= top:      # the first stack breaks the surface
        splash(sh.S, at('stack3', 'stack3_top'), n=40, up=(6, 12), r=4)
    if top > SURFACE_Y and te < 6.0:
        foam_line(sh.S, dyn, n=10 if te < 4.8 else 4)
    if te < 5.6:
        runoff(sh.S, dyn, n=int(14 * max(0.0, 1 - max(0.0, te - 4.0) / 1.6)) + 1)
    return top


def shot_b1(st, sink=None, only=None):
    sh = Shot(st, 'b1', 3.0, sink, only)
    st.set_phase(1)
    L = np.array(CW.EMERGE)
    yaw = yaw_to(L, st.altar)
    te0 = 1.5
    prev = None
    # warm up the water: bubbles already boiling when the shot opens
    for j in range(int(0.8 * FPS)):
        te = te0 - 0.8 + j * DT
        dyn, at, _, _ = st.L.build([('emerge', te)], lev_pose_rise(st, te), yaw, te + 8)
        prev = rise_fx(sh, st, te, dyn, at, prev)
        sh.step()
    for i in range(sh.n):
        t = i * DT
        te = te0 + t
        pos = lev_pose_rise(st, te)
        dyn, at, _, _ = st.L.build([('emerge', te)], pos, yaw, te + 8)
        prev = rise_fx(sh, st, te, dyn, at, prev)
        sh.step()
        k = ss(t / sh.dur)
        # low in the open lagoon, front-left of where the head breaks the surface
        eye = lerp((-23.0, 63.3, 355.0), (-19.0, 63.5, 351.0), k)
        hy = max(at('head', 'eye')[1], SURFACE_Y + 1)
        tgt = np.array([lerp(0.0, 1.5, k), lerp(64.5, hy - 0.5, ss(t / 2.6)), lerp(334.0, 336.0, k)])
        env = env_for(shadow_center=tuple(pos + np.array([0, 14, 0])), shadow_radius=60,
                      plight=(L[0], 52.0, L[2]), plight_col=(0.2, 1.1, 1.4), plight_rad=24)
        if not sh.want(i):
            continue
        img = st.render(eye, tgt, dyn, env, t + 10, glow=sh.G, spr=sh.S, fov=60, shake=0.35 if te < 4.5 else 0.15)
        sh.out(i, img)
    return sh.n


def shot_b2(st, sink=None, only=None):
    sh = Shot(st, 'b2', 3.2, sink, only)
    st.set_phase(1)
    L = np.array(CW.EMERGE)
    yaw = yaw_to(L, st.altar)
    te0 = 4.4
    prev = None
    for j in range(int(0.6 * FPS)):
        te = te0 - 0.6 + j * DT
        dyn, at, _, _ = st.L.build([('emerge', te)], lev_pose_rise(st, te), yaw, te + 8)
        prev = rise_fx(sh, st, te, dyn, at, prev)
        sh.step()
    roared = False
    for i in range(sh.n):
        t = i * DT
        te = te0 + t
        charge = 8 if 4.6 <= te < 5.9 else 0
        pos = lev_pose_rise(st, te)
        dyn, at, _, _ = st.L.build([('emerge', te)], pos, yaw, te + 8, charge=charge)
        prev = rise_fx(sh, st, te, dyn, at, prev)
        m = at('head', 'mouth')
        if te >= 4.6 and not roared:          # t=92: the roar, a ring of light, every vent puffs
            roared = True
            sh.rings.add(t, m, 3, 30, 0.9, RING_C, gain=0.6)
            for v in range(7):
                vent_puff(sh.G, at(f'stack{v}', f'stack{v}_top'))
                steam(sh.S, at(f'stack{v}', f'stack{v}_top'), n=2)
        if 4.6 <= te < 5.8 and i % 3 == 0:
            steam(sh.S, m + np.array([0, 0.5, 0]), n=1, size=(1.0, 3.0))
        if 4.6 <= te < 6.4:                    # maw_glow (anim fx at 4.6 s)
            maw_glow(sh.G, m, n=1)
        if 4.6 <= te < 5.9 and i % 4 == 0:
            for v in range(7):
                sh.G.emit(at(f'stack{v}', f'stack{v}_top'), (0, 2.5, 0), 0.6, 0.45, 0.1, CYAN_HOT, CYAN_FADE, kind=1, grav=3, n=1,
                          vspread=1.0)
        sh.step()
        hd = at('head', 'eye')
        f = fwd_of(yaw)
        left = np.array([f[2], 0.0, -f[0]])
        if left[0] > 0:
            left = -left
        k = ss(t / sh.dur)
        # low, in front and to the left of the head, looking up at the roar (the lagoon interior is open water here)
        base = np.array([3.7, 0.0, 337.4])
        eye = base + f * lerp(12.5, 10.5, k) + left * lerp(19.0, 17.5, k)
        eye[1] = lerp(63.3, 63.6, k)
        tgt = lerp(hd + np.array([0, -1.5, -3]), hd + np.array([0, -0.5, -4]), k)
        env = env_for(shadow_center=tuple(pos + np.array([0, 12, 0])), shadow_radius=50, glow_gain=1.05,
                      plight=tuple(m), plight_col=(0.25, 1.4, 1.8) if charge else (0, 0, 0), plight_rad=18)
        if not sh.want(i):
            continue
        shake = 0.5 if 4.6 <= te < 5.6 else 0.12
        img = st.render(eye, tgt, dyn, env, t + 20, glow=sh.G, extra=sh.rings.rows(t), spr=sh.S, fov=62, shake=shake)
        img = title_card(img, 'CINDERWAKE', 'The Reef Leviathan  ·  Boss of the Tidewake Sea', title_alpha(t, 0.75, 2.75),
                         y=0.82, size=104)
        sh.out(i, img)
    return sh.n


# ---------------------------------------------------------------- c. the walk: a low stalk across the lagoon
WALK_SPEED = None


def walk_speed(Lv):
    """blocks/s that keeps the planted feet still: measured from the shipped walk animation"""
    from geo import bone_matrices, to3
    ts = np.arange(0, 2.4, 0.02)
    zs, ys = [], []
    for t in ts:
        mats = bone_matrices(Lv.M, Lv.pose([('walk', t)], 1.0))
        p = mats['foot_fl'] @ np.r_[to3(Lv.M.bones['foot_fl'].locators['foot_fl']), 1.0]
        zs.append(p[2])
        ys.append(p[1])
    zs, ys = np.array(zs), np.array(ys)
    dz = np.gradient(zs, ts)
    stance = ys < ys.min() + 0.8
    return float(np.median(dz[stance])) * Lv.S


def shot_c(st, sink=None, only=None):
    sh = Shot(st, 'c', 3.6, sink, only)
    st.set_phase(1)
    v = walk_speed(st.L)
    d = unit((1.0, 0, -0.35))
    yaw = yaw_to((0, 0, 0), d)
    p0 = np.array([-26.0, 0.0, 335.0])
    side = np.array([-d[2], 0.0, d[0]])           # its right-hand side (towards the south reef)
    if side[2] > 0:
        side = -side
    cam0 = p0 + d * 44 + side * 18                # ahead of it, off its right shoulder, in open water
    feet = {0.02: 'fl', 0.6: 'hl', 1.2: 'fr', 1.8: 'hr'}
    wt0 = 0.9
    last = wt0
    for i in range(-int(0.5 * FPS), sh.n):
        t = i * DT
        wt = wt0 + t
        p = p0 + d * v * t
        pos = np.array([p[0], 56.5, p[2]])       # the lagoon floor is a steady 56-57 along this line
        dyn, at, _, _ = st.L.build([('walk', wt)], pos, yaw, wt + 30)
        for ft, tag in feet.items():   # footfalls (the walk anim's step_splash / step sound keys)
            for cyc in range(-1, 4):
                tk = ft + cyc * 2.4
                if last < tk <= wt:
                    f = at(f'foot_{tag}', f'foot_{tag}')
                    splash(sh.S, (f[0], SURFACE_Y, f[2]), n=26, up=(5, 10), r=2.4, size=(1.2, 2.2))
                    sh.S.emit((f[0], SURFACE_Y + 0.4, f[2]), (0, 4.5, 0), 1.0, 1.6, 3.6, 'chunk', a0=0, grav=-12, n=6,
                              spread=(1.6, 0, 1.6), vspread=(1.6, 1.5, 1.6))
        last = wt
        foam_line(sh.S, dyn, n=7, band=0.6)
        if i % 3 == 0:
            vt = int(sh.rng.integers(0, 7))
            sh.S.emit(at(f'stack{vt}', f'stack{vt}_top'), (0, 1.2, 0), 1.6, 0.8, 2.6, 'steam', a0=2, grav=1.5, drag=1.0)
        sh.step()
        if i < 0:
            continue
        k = t / sh.dur
        hd = at('head', 'eye')
        # low over the water, ahead of it and off to the side: it stalks towards (and past) the lens
        eye = cam0 + d * lerp(0.0, 4.0, ss(k)) + np.array([0, lerp(63.5, 63.8, k), 0])
        tgt = pos + d * lerp(17.0, 19.0, ss(k)) + np.array([0, lerp(7.0, 8.5, ss(k)), 0])
        env = env_for(shadow_center=tuple(pos + np.array([0, 10, 0])), shadow_radius=55)
        if not sh.want(i):
            continue
        img = st.render(eye, tgt, dyn, env, t + 40, glow=sh.G, spr=sh.S, fov=64, shake=0.06)
        sh.out(i, img)
    return sh.n


# ---------------------------------------------------------------- d. the Cinder Lance
LANCE_POS = np.array([-7.5, 0.0, 335.5])
LANCE_AIM = np.array([30.0, 60.0, 286.0])      # a point on the far reef (the beam sweeps along it with the head)
D2_CAM = dict(side=(27.0, 25.0), fwd=(-1.0, 0.5), up=(14.5, 13.5), tgt=(21.0, 65.0, 301.0), fov=60)


class Lance:
    """lanceGeometry() from cinderwake.js against the real reef blocks"""

    def __init__(self, st):
        self.st = st
        self.aim = LANCE_AIM.copy()

    def geo(self, at):
        m = at('head', 'mouth')
        a = at('head', 'aim')
        hd = unit((a[0] - m[0], 0, a[2] - m[2]))
        reach = min(64.0, max(8.0, math.hypot(self.aim[0] - m[0], self.aim[2] - m[2])))
        goal = np.array([m[0], self.aim[1] + 1.0, m[2]]) + hd * reach
        d = unit(goal - m)
        Lb = self.st.ray(m, d, 64.0)
        return m, d, Lb, m + d * Lb, Lb < 63.5


def lance_frame(sh, st, bt, lance, at, i):
    """per-tick effects of the breath attack at anim time bt; returns (beam rows, plight, charge)"""
    rows = []
    plight = None
    tick = bt * 20
    G, S, rng = sh.G, sh.S, sh.rng
    if bt < 2.4:
        lvl = min(8, 1 + int(tick * 7 / 48) + (1 if tick >= 45 else 0))
        while sh.lit < min(lvl, 7):           # the charge wave: vents light from the tail to the head
            v = at(f'stack{6 - sh.lit}', f'stack{6 - sh.lit}_top')
            vent_puff(G, v)
            steam(S, v, n=3)
            sh.lit += 1
        if tick > 18 and i % 3 == 0:
            charge_in(G, at('head', 'mouth'))
        if bt >= 1.6:
            charge_in(G, at('head', 'mouth'), n=2, r=3.0)
        if 2.0 <= bt:
            maw_glow(G, at('head', 'mouth'))
        if tick >= 30:
            m, d, Lb, end, blocked = lance.geo(at)
            rows.append(beam_rows(m, end, bt, rng, aim=True))
        return rows, plight, lvl
    if bt <= 5.2:
        m, d, Lb, end, blocked = lance.geo(at)
        rows.append(beam_rows(m, end, bt, rng))
        if i % 3 == 0:     # cw_lance_muzzle
            G.emit(m, (0, 0, 0), 0.12, 3.4, 2.6, (0.9, 1.4, 1.5, 0.7), (0.1, 0.5, 0.75, 0.5))
        side = unit((-d[2], 0, d[0]))
        for j in range(3):  # sparks spiralling along the beam
            kk = rng.random()
            ang = math.radians(tick * 40 + j * 120)
            off = side * math.cos(ang) * 1.6 + np.array([0, math.sin(ang) * 1.6, 0])
            G.emit(m + d * Lb * kk + off, (0, 0, 0), rng.uniform(0.25, 0.5), 0.45, 0.05, (2.0, 2.0, 2.0, 1.0), (0.13, 0.69, 0.87, 0.0),
                   kind=1, drag=2.0, n=2, vspread=2.5)
        # impact: cyan blast, sparks and rock flung up, steam, scorched glow
        G.emit(end, (0, 0, 0), rng.uniform(0.4, 0.8), 1.4, 3.6, (0.7, 1.3, 1.5, 0.55), (0.02, 0.2, 0.35, 0.0), kind=0, grav=2.5,
               drag=3.0, n=3, vspread=7)
        G.emit(end, (0, 4, 0), 0.9, 0.35, 0.1, (2.0, 2.0, 1.9, 1), (0.2, 0.7, 0.9, 0), kind=1, grav=-16, drag=0.4, n=5,
               vspread=(7, 6, 7))
        G.emit(end, (0, 0, 0), 0.1, 4.0 + rng.random() * 1.5, 3.0, (0.9, 1.4, 1.6, 0.6), (0.1, 0.5, 0.7, 0.0), kind=0)
        if i % 3 == 0:
            steam(S, end + np.array([0, 0.5, 0]), n=2, size=(1.5, 4.5))
        # the water under the beam boils
        if i % 2 == 0:
            kk = rng.uniform(0.15, 0.95)
            p = m + d * Lb * kk
            if p[1] > SURFACE_Y:
                S.emit((p[0], SURFACE_Y + 0.2, p[2]), (0, 1.6, 0), 1.2, 1.0, 3.0, 'steam', a0=2, grav=1.0, drag=1.0)
                S.emit((p[0], SURFACE_Y + 0.04, p[2]), (0, 0, 0), 0.8, 1.0, 2.2, 'foam', a0=1, flat=True)
        plight = (end + np.array([0, 1.5, 0]), (0.3, 1.6, 2.0))
        return rows, plight, 8
    if not sh.vented:
        sh.vented = True
        for v in range(7):
            steam(S, at(f'stack{v}', f'stack{v}_top'), n=3)
        steam(S, at('head', 'mouth'), n=4)
    return rows, plight, 3 if bt < 5.5 else 0


def lance_setup(st):
    pos = LANCE_POS.copy()
    pos[1] = max(st.floor(pos[0] + dx, pos[2] + dz) for dx in (-6, 6) for dz in (-6, 6))
    yaw = yaw_to(pos, LANCE_AIM)
    return pos, yaw


def shot_d1(st, sink=None, only=None):
    sh = Shot(st, 'd1', 2.4, sink, only)
    st.set_phase(2)
    pos, yaw = lance_setup(st)
    f = fwd_of(yaw)
    side = np.array([-f[2], 0, f[0]])          # its sun-lit flank
    if side[2] < 0:
        side = -side
    lance = Lance(st)
    sh.lit, sh.vented = 0, False
    for i in range(sh.n):
        t = i * DT
        bt = t
        dyn, at, _, _ = st.L.build([('breath', bt)], pos, yaw, bt + 60, charge=0)
        rows, pl, lvl = lance_frame(sh, st, bt, lance, at, i)
        dyn, at, _, _ = st.L.build([('breath', bt)], pos, yaw, bt + 60, charge=lvl)
        foam_line(sh.S, dyn, n=4, band=0.5)
        sh.step()
        k = ss(t / sh.dur)
        # front three-quarter, above the water: the face and maw, with the vents lighting up towards us along the back
        hd = pos + f * 25
        eye = hd + f * lerp(17, 14, k) + side * lerp(15, 13, k) + np.array([0, lerp(19.5, 18.0, k), 0])
        tgt = pos + f * lerp(13, 15, k) + np.array([0, lerp(9.5, 10.5, k), 0])
        m = at('head', 'mouth')
        env = env_for(shadow_center=tuple(pos + np.array([0, 10, 0])), shadow_radius=55,
                      plight=tuple(m), plight_col=tuple(np.array((0.2, 1.2, 1.5)) * (lvl / 8) ** 2), plight_rad=16)
        if not sh.want(i):
            continue
        extra = np.concatenate(rows) if rows else None
        img = st.render(eye, tgt, dyn, env, t + 60, glow=sh.G, extra=extra, spr=sh.S, fov=58, shake=0.1 + t / 8)
        sh.out(i, img)
    return sh.n


def shot_d2(st, sink=None, only=None, stage=None):
    sh = Shot(st, 'd2', 3.4, sink, only)
    st.set_phase(2)
    pos, yaw = lance_setup(st)
    lance = Lance(st)
    sh.lit, sh.vented = 7, False
    bt0 = 2.4
    # warm-up so the charge sparks are still in the air at the cut
    for j in range(int(0.4 * FPS)):
        bt = bt0 - 0.4 + j * DT
        dyn, at, _, _ = st.L.build([('breath', bt)], pos, yaw, bt + 60, charge=8)
        lance_frame(sh, st, bt, lance, at, j)
        sh.step()
    for i in range(sh.n):
        t = i * DT
        bt = bt0 + t
        dyn, at, _, _ = st.L.build([('breath', bt)], pos, yaw, bt + 60, charge=8)
        rows, pl, lvl = lance_frame(sh, st, bt, lance, at, i)
        if lvl != 8:
            dyn, at, _, _ = st.L.build([('breath', bt)], pos, yaw, bt + 60, charge=lvl)
        foam_line(sh.S, dyn, n=4, band=0.5)
        sh.step()
        m, d, Lb, end, _ = lance.geo(at)
        f = fwd_of(yaw)
        perp = np.array([-f[2], 0.0, f[0]])
        if perp[2] < 0:
            perp = -perp                          # the sun-lit side, inside the lagoon
        k = ss(t / sh.dur)
        c = D2_CAM
        # three-quarter rear, off its right shoulder: the maw, the beam and the impact sweeping along the far reef
        eye = pos + perp * lerp(*c['side'], k) + f * lerp(*c['fwd'], k) + np.array([0, lerp(*c['up'], k), 0])
        tgt = np.array(c['tgt'])
        mid = (m + end) / 2
        env = env_for(shadow_center=tuple(mid + np.array([0, 4, 0])), shadow_radius=70)
        if pl is not None:
            env.update(plight=tuple(pl[0]), plight_col=pl[1], plight_rad=26, bloom=1.0)
        if not sh.want(i):
            continue
        extra = np.concatenate(rows) if rows else None
        firing = bt <= 5.2
        shake = (0.55 * max(0.0, 1 - t / 0.5) + 0.22) if firing else 0.08
        img = st.render(eye, tgt, dyn, env, t + 70, glow=sh.G, extra=extra, spr=sh.S, fov=D2_CAM['fov'], shake=shake,
                        flash=0.35 * max(0.0, 1 - t / 0.18))
        sh.out(i, img)
    return sh.n


# ---------------------------------------------------------------- e. the tidal crash
CRASH_POS = np.array([-1.5, 0.0, 337.5])


def shot_e(st, sink=None, only=None):
    sh = Shot(st, 'e', 3.6, sink, only)
    st.set_phase(3)
    pos = CRASH_POS.copy()
    pos[1] = max(st.floor(pos[0] + dx, pos[2] + dz) for dx in (-6, 6) for dz in (-6, 6))
    yaw = 0.0
    f = fwd_of(yaw)
    wave_r, wave_at, landed = None, None, False
    for i in range(sh.n):
        t = i * DT
        at_t = min(t, 3.4)
        dyn, at, _, _ = st.L.build([('tidal_crash', at_t)], pos, yaw, t + 80, charge=0)
        if 0.3 <= t < 1.5 and i % 4 == 0:
            maw_glow(sh.G, at('head', 'mouth'))
        if t >= 1.6 and not landed:          # a.t == 32: the front feet land
            landed = True
            ff = (at('foot_fl', 'foot_fl') + at('foot_fr', 'foot_fr')) / 2
            wave_at = np.array([ff[0], SURFACE_Y, ff[2]])
            wave_r = 6.0
            sh.rings.add(t, (ff[0], SURFACE_Y + 0.2, ff[2]), 3, 30, 0.9, RING_C, gain=0.7)
            for kk in range(6):
                a = math.radians(kk * 60)
                rr = sh.rng.uniform(1, 6)
                splash(sh.S, wave_at + np.array([math.cos(a) * rr, 0, math.sin(a) * rr]), n=26, up=(6, 13), r=2.6)
            for tag in ('fl', 'fr'):
                fp = at(f'foot_{tag}', f'foot_{tag}')
                splash(sh.S, (fp[0], SURFACE_Y, fp[2]), n=40, up=(8, 16), r=3.5)
        if wave_r is not None and wave_r < 46:
            wave_r += 0.9 * 20 * DT
            if i % 2 == 0:                     # cw_wave puffs along the crest (13 over +-55 deg)
                for kk in range(13):
                    ang = math.radians(-55 + 110 * kk / 12)
                    dd = np.array([f[0] * math.cos(ang) - f[2] * math.sin(ang), 0, f[0] * math.sin(ang) + f[2] * math.cos(ang)])
                    p = wave_at + dd * wave_r
                    sh.S.emit((p[0], SURFACE_Y + 0.6, p[2]), dd * 4 + np.array([0, 2.5, 0]), 0.9, 1.6, 3.8, 'chunk', a0=0,
                              grav=-6, spread=(0.8, 0.2, 0.8), vspread=(0.4, 1.0, 0.4))
                    if kk % 2 == 0:
                        sh.S.emit((p[0], SURFACE_Y + 1.5, p[2]), dd * 6 + np.array([0, 5, 0]), 0.8, 0.7, 0.4, 'spray', a0=0,
                                  grav=-16, n=2, spread=0.6, vspread=1.5)
                    sh.S.emit((p[0] - dd[0] * 1.5, SURFACE_Y + 0.05, p[2] - dd[2] * 1.5), (0, 0, 0), 1.6, 2.4, 3.6, 'foam', a0=1,
                              flat=True)
        foam_line(sh.S, dyn, n=5, band=0.5)
        sh.step()
        wave = None
        if wave_r is not None and wave_r < 46:
            hgt = 3.2 * (1 - (wave_r - 6) / 48) + 0.6
            wave = CW.wave_arc(wave_at, f, wave_r, hgt)
        k = ss(t / sh.dur)
        eye = np.array([pos[0] + lerp(11, 9, k), 63.3, pos[2] - 44 + 3 * k])
        hd = at('head', 'eye')
        tgt = np.array([pos[0] + 1, lerp(70, 68, k) if t < 1.6 else lerp(69, 66, ss((t - 1.6) / 1.2)), pos[2] - 8])
        env = env_for(shadow_center=tuple(pos + np.array([0, 10, -8])), shadow_radius=65)
        if not sh.want(i):
            continue
        shake = 0.1
        if 1.6 <= t < 2.4:
            shake = 0.9 * (1 - (t - 1.6) / 0.8) + 0.15
        if wave_r is not None and abs(np.linalg.norm((eye - wave_at)[[0, 2]]) - wave_r) < 4:
            shake = max(shake, 0.4)
        img = st.render(eye, tgt, dyn, env, t + 90, glow=sh.G, extra=sh.rings.rows(t), spr=sh.S, wave=wave, fov=64,
                        shake=shake, flash=0.25 * max(0.0, 1 - (t - 1.6) / 0.2) if t >= 1.6 else 0.0)
        # the wave washes over the camera: foam white-out into the end card
        if wave_r is not None:
            dist = np.linalg.norm((eye - wave_at)[[0, 2]])
            wo = ss((wave_r - dist + 1.5) / 3.0)
            if wo > 0:
                foam = np.array([226, 246, 250], np.float32)
                img = (img.astype(np.float32) * (1 - wo) + foam * wo).astype(np.uint8)
        sh.out(i, img)
    return sh.n


# ---------------------------------------------------------------- f. end card
def end_background():
    p = os.path.join(OUT, 'endcard_bg.png')
    if os.path.exists(p):
        return Image.open(p).convert('RGB')
    return Image.new('RGB', (W, H), (6, 40, 56))


def shot_f(st=None, sink=None, only=None):
    n = int(round(3.5 * FPS))
    bg = end_background().resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(9))
    bg = np.asarray(bg).astype(np.float32) * np.array([0.42, 0.5, 0.55], np.float32)
    yy = np.linspace(-1, 1, H)[:, None]
    bg *= (1 - 0.35 * yy ** 2)[..., None]
    icon = None
    ip = os.path.join(P.ROOT, 'assets_src', 'textures', 'items', 'sunken_bell.png')
    if os.path.exists(ip):
        icon = Image.open(ip).convert('RGBA').resize((64, 64), Image.NEAREST)
    f_line = _font(P.FONT_SUB, 30, 700)
    only = only if only is not None else ({int(x) for x in os.environ['ONLY'].split(',')} if os.environ.get('ONLY') else None)
    for i in range(n):
        t = i * DT
        if only is not None and i not in only:
            continue
        foam = np.array([226, 246, 250], np.float32)
        wo = 1 - ss(t / 0.5)
        a_bg = bg * (1 - wo) + foam * wo
        fade_out = 1 - ss((t - 3.05) / 0.45)
        img = (a_bg * fade_out).clip(0, 255).astype(np.uint8)
        a = title_alpha(t, 0.25, 9.0, 0.5) * fade_out
        img = title_card(img, 'CINDERWAKE', 'The Reef Leviathan', a, y=0.47, size=128, sub_size=36, band=False)
        a2 = title_alpha(t, 0.7, 9.0, 0.5) * fade_out
        if a2 > 0:
            im = Image.fromarray(img).convert('RGBA')
            lay = Image.new('RGBA', im.size, (0, 0, 0, 0))
            d = ImageDraw.Draw(lay)
            line = 'Ring the Sunken Bell at the Leviathan Reef'
            lw = d.textlength(line, font=f_line)
            gap = 18 if icon else 0
            iw = icon.width if icon else 0
            x0 = (W - (lw + iw + gap)) / 2
            y0 = int(H * 0.66)
            if icon:
                ic = icon.copy()
                ic.putalpha(Image.eval(ic.getchannel('A'), lambda v: int(v * a2)))
                lay.alpha_composite(ic, (int(x0), y0 - 14))
            tx = x0 + iw + gap
            for ox, oy in ((2, 2), (0, 2)):
                d.text((tx + ox, y0 + oy), line, font=f_line, fill=(0, 20, 30, int(200 * a2)))
            d.text((tx, y0), line, font=f_line, fill=(236, 250, 252, int(255 * a2)))
            img = np.asarray(Image.alpha_composite(im, lay).convert('RGB'))
        if sink:
            sink(i, img)
        else:
            Image.fromarray(img).save(os.path.join(OUT, f'f_{i:04d}.png'), compress_level=1)
    return n


SHOT_FN = {'a': shot_a, 'b1': shot_b1, 'b2': shot_b2, 'c': shot_c, 'd1': shot_d1, 'd2': shot_d2, 'e': shot_e, 'f': shot_f}


# ===================================================================== soundtrack (the add-on's own .ogg sounds)
def soundtrack_events():
    """(absolute time, sound, gain, loop-until, rate)"""
    A, B1, B2, C, D1, D2, E, F = (START[k] for k in ('a', 'b1', 'b2', 'c', 'd1', 'd2', 'e', 'f'))
    ev = [(0.0, 'sea_ambient', 0.55, TOTAL)]
    for tt in (0.7, 1.95, 3.2):
        ev.append((A + tt - 0.02, 'cw_bell', 0.9 if tt < 3 else 0.8, None, 0.9 if tt < 3 else 0.8))
    ev += [(A + 3.0, 'quake', 0.45, None, 0.5), (A + 3.6, 'cw_growl', 0.55, None, 0.6)]
    # the rise (emerge sound at the cut, quakes every second, the breach wave)
    ev += [(B1 - 0.3, 'cw_emerge', 1.0), (B1 + 0.2, 'quake', 0.5, None, 0.6), (B1 + 1.1, 'quake', 0.5, None, 0.65),
           (B1 + 0.9, 'cw_wave', 0.75, None, 0.7), (B1 + 2.2, 'cw_wave', 0.55, None, 0.8)]
    ev += [(B2 + 0.2, 'cw_roar', 1.0, None, 0.9), (B2 + 0.2, 'cw_growl', 0.6, None, 0.72), (B2 + 0.25, 'quake', 0.5, None, 0.55)]
    # the walk: one step sound per footfall
    for ft in (0.02, 0.6, 1.2, 1.8, 2.42, 3.0, 3.6, 4.2):
        tt = ft - 0.9
        if 0 <= tt < 3.6:
            ev.append((C + tt, 'cw_step', 0.9, None, 0.85))
    ev += [(C + 0.3, 'cw_growl', 0.45, None, 0.8)]
    # the Cinder Lance
    ev += [(D1, 'cw_charge', 1.0), (D1 + 0.05, 'cw_growl', 0.6, None, 0.7)]
    for v in range(7):
        ev.append((D1 + v * 2.4 / 7 + 0.02, 'cw_vent', 0.22, None, 1.3 + v * 0.06))
    ev += [(D2, 'cw_lance_fire', 1.0), (D2, 'cw_lance_loop', 0.85, D2 + 2.85), (D2 + 0.02, 'cw_roar', 0.55, None, 1.25),
           (D2 + 0.4, 'quake', 0.35, None, 0.8), (D2 + 2.9, 'cw_vent', 0.6, None, 0.8)]
    # the tidal crash
    ev += [(E + 0.3, 'cw_roar', 0.85, None, 1.1), (E + 0.3, 'cw_growl', 0.45, None, 0.88), (E + 1.58, 'cw_wave', 1.0, None, 0.8),
           (E + 1.6, 'quake', 0.7, None, 0.6), (E + 2.1, 'cw_wave', 0.6, None, 1.2), (E + 2.6, 'cw_wave', 0.6, None, 1.2),
           (E + 3.15, 'cw_wave', 0.95, None, 0.85)]          # the wave washes over the camera
    # end card: the bell, and the leviathan far off
    ev += [(F + 0.3, 'cw_bell', 0.85, None, 0.8), (F + 0.9, 'cw_roar', 0.35, None, 0.75)]
    return ev


def audio(path):
    import make_trailer as MT
    n_frames = int(round(TOTAL * FPS))
    a = MT.mix_segment(n_frames, soundtrack_events())
    # quieter ambience under the end card, a fade in and out
    SR = MT.SR
    env = np.ones(len(a), np.float32)
    fi = int(0.6 * SR)
    env[:fi] = np.linspace(0, 1, fi)
    fo = int(0.6 * SR)
    env[-fo:] *= np.linspace(1, 0, fo)
    a = a * env[:, None]
    a = np.tanh(a * 1.1) * 0.92
    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((a * 32767).astype(np.int16).tobytes())
    return path


def encode(out):
    seq = []
    for name, dur in SHOTS:
        fr = sorted(glob.glob(os.path.join(OUT, f'{name}_*.png')))
        want = int(round(dur * FPS))
        if len(fr) != want:
            raise SystemExit(f'shot {name}: {len(fr)} frames, expected {want}')
        seq += fr
    tmp = os.path.join(OUT, 'seq')
    shutil.rmtree(tmp, ignore_errors=True)
    os.makedirs(tmp)
    for i, src in enumerate(seq):
        os.symlink(src, os.path.join(tmp, f'{i:05d}.png'))
    wav = os.path.join(OUT, 'soundtrack.wav')
    audio(wav)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', str(FPS), '-i', os.path.join(tmp, '%05d.png'), '-i', wav,
                    '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-profile:v', 'high',
                    '-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-ar', '44100', '-movflags', '+faststart', '-shortest', out],
                   check=True)
    shutil.rmtree(tmp)
    return out


# ===================================================================== stills (1920x1080)
def still_sink(store):
    def f(i, img):
        store['img'] = img
    return f


SS = 2     # stills are rendered at 2x and downsampled (cheap: one frame each)


class _BloomAtScale:
    """render.py's bloom blur radii are in pixels; while a supersampled still renders, widen them by SS so the
    glow looks the same as in the 1280x720 video (patches cv2 in this process only)"""

    def __enter__(self):
        import cv2
        self.cv2, self.gb = cv2, cv2.GaussianBlur
        cv2.GaussianBlur = lambda src, ks, sx, *a, **k: self.gb(src, ks, sx * SS, *a, **k)
        return self

    def __exit__(self, *exc):
        self.cv2.GaussianBlur = self.gb


def still_stage(where='arena', phase=2):
    return Stage(1920 * SS, 1080 * SS, where, phase=phase)


def down(img):
    im = Image.fromarray(img) if isinstance(img, np.ndarray) else img
    return np.asarray(im.resize((1920, 1080), Image.LANCZOS))


def still_hero(path):
    st = still_stage('arena', 2)
    L = np.array(CW.EMERGE)
    pos = np.array([L[0] - 4, float(st.floor(L[0], L[2])), L[2] + 6])
    yaw = yaw_to(pos, (pos[0] - 14, 0, pos[2] + 40))
    G = CW.Glow(1)
    S = CW.Sprites(2)
    dyn, at, _, _ = st.L.build([('roar', 1.0)], pos, yaw, 31.0, charge=8)
    for k in range(24):
        if k % 2 == 0:
            for v in range(7):
                G.emit(at(f'stack{v}', f'stack{v}_top'), (0, 2.5, 0), 0.7, 0.45, 0.1, CYAN_HOT, CYAN_FADE, kind=1, grav=3, vspread=1.0)
        maw_glow(G, at('head', 'mouth'))
        foam_line(S, dyn, n=10, band=0.6)
        if k % 4 == 0:
            steam(S, at('head', 'mouth') + np.array([0, 0.6, 0]), n=1)
        G.step(DT)
        S.step(DT)
    hd = at('head', 'eye')
    core = at('torso', 'core')
    f = fwd_of(yaw)
    side = np.array([-f[2], 0, f[0]])
    if side[0] < 0:
        side = -side                         # the sun-lit flank (open lagoon water on that side)
    # low over the water, three-quarter side: the raised head mid-roar and the blazing vents along the back
    eye = core + f * 16 + side * 35
    eye[1] = 63.3
    tgt = core * 0.5 + hd * 0.5 - f * 2 + np.array([0, 1.5, 0])
    env = env_for(shadow_center=tuple(pos + np.array([0, 10, 0])), shadow_radius=60, plight=tuple(at('head', 'mouth')),
                  plight_col=(0.25, 1.4, 1.8), plight_rad=18, glow_gain=1.15)
    with _BloomAtScale():
        img = down(st.render(eye, tgt, dyn, env, 31.0, glow=G, spr=S, fov=60))
    img = title_card(img, 'CINDERWAKE', 'The Reef Leviathan  ·  Boss of the Tidewake Sea', 1.0, y=0.86, size=96)
    Image.fromarray(img).save(path)
    return path


def still_lance(path):
    st = still_stage('arena', 2)
    store = {}
    i = int(1.3 * FPS)
    with _BloomAtScale():
        shot_d2(st, sink=still_sink(store), only={i})
    Image.fromarray(down(store['img'])).save(path)
    return path


def still_arena(path):
    st = still_stage('arena', 2)
    L = np.array(CW.EMERGE)
    pos = np.array([L[0] + 2, float(st.floor(L[0], L[2])), L[2] + 2])
    eye = np.array([-50.0, 96.0, 248.0])
    yaw = yaw_to(pos, eye) + 62                  # three-quarter view: the head turned across the lagoon
    G = CW.Glow(3)
    S = CW.Sprites(4)
    dyn, at, _, _ = st.L.build([('idle', 1.3)], pos, yaw, 12.0, charge=0)
    for k in range(30):
        foam_line(S, dyn, n=8, band=0.6)
        if k % 6 == 0:
            vt = k // 6 % 7
            S.emit(at(f'stack{vt}', f'stack{vt}_top'), (0, 1.2, 0), 1.6, 0.8, 2.6, 'steam', a0=2, grav=1.5, drag=1.0)
        S.step(DT)
    tgt = (4.0, 61.0, 333.0)
    env = env_for(shadow_center=(0, 60, 325), shadow_radius=95)
    with _BloomAtScale():
        img = down(st.render(eye, tgt, dyn, env, 12.0, glow=G, spr=S, fov=55))
    # the end card's backdrop (same view, no text, 1280x720)
    os.makedirs(OUT, exist_ok=True)
    Image.fromarray(img).resize((W, H), Image.LANCZOS).save(os.path.join(OUT, 'endcard_bg.png'))
    img = title_card(img, 'THE LEVIATHAN REEF', 'Ring atoll, lagoon and the Bell Altar  ·  the Tidewake Sea', 1.0, y=0.14,
                     size=72, sub_size=28)
    Image.fromarray(img).save(path)
    return path


def still_harbor(path):
    st = still_stage('harbor', 1)
    S = CW.Sprites(5)
    G = CW.Glow(6)
    eye = (-17.0, 77.0, 59.0)            # from the south-south-west: quays in front, the lighthouse to the right
    tgt = (4.0, 67.5, 0.0)
    env = env_for(shadow_center=(0, 62, 4), shadow_radius=70, sun=(0.5, 0.78, 0.38))
    with _BloomAtScale():
        img = down(st.render(eye, tgt, None, env, 5.0, glow=G, spr=S, fov=58))
    img = title_card(img, 'BRINEWATCH', 'Arrival harbour of the Tidewake Sea  ·  lighthouse, quays and the Tide Gateway', 1.0,
                     y=0.14, size=72, sub_size=28)
    Image.fromarray(img).save(path)
    return path


STILLS = {'hero': ('cinderwake_hero.png', still_hero), 'lance': ('cinderwake_lance.png', still_lance),
          'harbor': ('realm_tide_harbor.png', still_harbor), 'arena': ('realm_reef_arena.png', still_arena)}


def main(argv):
    os.makedirs(OUT, exist_ok=True)
    cmd = argv[0] if argv else 'all'
    if cmd in ('stills', 'all'):
        which = argv[1:] if cmd == 'stills' and len(argv) > 1 else ['arena', 'hero', 'lance', 'harbor']
        for k in which:
            fn, f = STILLS[k]
            print(f(os.path.join(P.PREVIEW, fn)), flush=True)
    if cmd in ('frames', 'all'):
        which = argv[1:] if cmd == 'frames' and len(argv) > 1 else [n for n, _ in SHOTS]
        st = None
        for name in which:
            if name != 'f' and st is None:
                st = Stage(W, H, 'arena')
            import time
            t0 = time.time()
            n = SHOT_FN[name](st)
            print(f'shot {name}: {n} frames in {time.time() - t0:.0f}s', flush=True)
    if cmd == 'audio':
        print(audio(os.path.join(OUT, 'soundtrack.wav')))
    if cmd in ('encode', 'all'):
        print(encode(os.path.join(P.PREVIEW, 'cinderwake_preview.mp4')))


if __name__ == '__main__':
    main(sys.argv[1:])
