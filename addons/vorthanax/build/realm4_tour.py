"""Tidewake Sea + Glowscar Wastes v4: stills and two ~30 s tours, rendered offline from what ships in the pack - the
v4 structures (sea4.py / scar4.py) placed at realm4_sites.js's coordinates, the block textures, the eight creature
models and animations (realm4_mobs.py), the hazards' particle looks (gen_realms4.py) and the add-on's own sounds.

  python3 realm4_tour.py stills [tide scar mobs mech]  -> preview/realm_tide_v4.png, realm_scar_v4.png, ...
  python3 realm4_tour.py tide | scar                    -> preview/frames_r4/<realm>_#####.png + preview/realm_<realm>_v4.mp4
  python3 realm4_tour.py encode tide | scar             -> only mux the frames already rendered + the soundtrack
  ONLY=10,200 python3 realm4_tour.py tide               -> render just those frames (a quick look)
"""
import os, sys, math, glob, wave, subprocess, time, numpy as np
from PIL import Image, ImageDraw, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
import cw_world as CW
import cw_video as CV
import sk_video as SV
import gen_sea as GS
import gen_scar as GZ
import sea4, scar4
import realm4_look as RL
from render import Renderer

W, H, FPS = 1280, 720, 30
DT = 1.0 / FPS
OUT = os.path.join(P.PREVIEW, 'frames_r4')
SURF = CW.SURFACE_Y
PLAIN_Y = 47


# ===================================================================== small maths
def ss(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def fade(t, t_in, t_out, f=0.5):
    return ss((t - t_in) / f) * (1 - ss((t - t_out) / f))


def cr(pts, u):
    """Catmull-Rom through pts (k x 3) at u in 0..1 (uniform knots): smooth, passes every point"""
    pts = np.asarray(pts, float)
    n = len(pts) - 1
    u = min(max(u, 0.0), 1.0) * n
    i = min(int(u), n - 1)
    f = u - i
    p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, n)]
    return 0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f ** 3)


yaw_to = CV.yaw_to          # the creature models face -Z at yaw 0, like the leviathan's
fwd = CV.fwd_of


# ===================================================================== titles, captions, the action bar
MC = {'0': (0, 0, 0), '1': (0, 0, 170), '2': (0, 170, 0), '3': (0, 170, 170), '4': (170, 0, 0), '5': (170, 0, 170),
      '6': (255, 170, 0), '7': (170, 170, 170), '8': (85, 85, 85), '9': (85, 85, 255), 'a': (85, 255, 85),
      'b': (85, 255, 255), 'c': (255, 85, 85), 'd': (255, 85, 255), 'e': (255, 255, 85), 'f': (255, 255, 255)}
LOOK = {'tide': dict(title=(96, 246, 255), glow=(40, 190, 235), sub=(170, 238, 244), shade=(2, 18, 30)),
        'scar': dict(title=(176, 255, 92), glow=(110, 210, 40), sub=(226, 240, 180), shade=(16, 22, 6))}


def card(img, realm, title, sub=None, a=1.0, y=0.80, size=88, sub_size=30):
    """the pack's title style in the realm's colours: a bold title with a soft glow and a subtitle under it"""
    im = Image.fromarray(img) if isinstance(img, np.ndarray) else img
    if a <= 0.01:
        return np.asarray(im)
    c = LOOK[realm]
    Wd, Hd = im.size
    k = Wd / 1280
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
    g = Image.new('L', (1, Hd), 0)
    for yy in range(Hd):
        d = abs(yy / Hd - (y - 0.02)) / 0.17
        g.putpixel((0, yy), int(150 * a * max(0.0, 1 - d * d)))
    shade = Image.new('RGBA', im.size, c['shade'] + (255,))
    shade.putalpha(g.resize(im.size))
    layer = Image.alpha_composite(layer, shade)
    ft = CV._font(P.FONT_TITLE, int(size * k))
    d = ImageDraw.Draw(layer)
    tw = d.textlength(title, font=ft)
    x, yy = (Wd - tw) / 2, Hd * y - size * k
    glow = Image.new('RGBA', im.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).text((x, yy), title, font=ft, fill=c['glow'] + (int(255 * a),))
    glow = glow.filter(ImageFilter.GaussianBlur(14 * k))
    layer = Image.alpha_composite(Image.alpha_composite(layer, glow), glow)
    d = ImageDraw.Draw(layer)
    d.text((x + 3 * k, yy + 4 * k), title, font=ft, fill=(0, 0, 0, int(170 * a)))
    d.text((x, yy), title, font=ft, fill=c['title'] + (int(255 * a),))
    if sub:
        fs = CV._font(P.FONT_SUB, int(sub_size * k), 700)
        sw = d.textlength(sub, font=fs)
        bottom = d.textbbox((x, yy), title, font=ft)[3]
        sx, sy = (Wd - sw) / 2, max(Hd * y + 14 * k, bottom + 6 * k)
        for ox, oy in ((2, 2), (-1, 1), (1, -1), (0, 2)):
            d.text((sx + ox * k, sy + oy * k), sub, font=fs, fill=(0, 0, 0, int(190 * a)))
        d.text((sx, sy), sub, font=fs, fill=c['sub'] + (int(255 * a),))
    return np.asarray(Image.alpha_composite(im.convert('RGBA'), layer).convert('RGB'))


def caption(img, realm, text, a=1.0, y=0.075, size=30):
    """a smaller heading at the top of the frame"""
    im = Image.fromarray(img) if isinstance(img, np.ndarray) else img
    if a <= 0.01:
        return np.asarray(im)
    c = LOOK[realm]
    k = im.size[0] / 1280
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    fs = CV._font(P.FONT_SUB, int(size * k), 800)
    tw = d.textlength(text, font=fs)
    x, yy = (im.size[0] - tw) / 2, im.size[1] * y
    d.rounded_rectangle((x - 18 * k, yy - 8 * k, x + tw + 18 * k, yy + size * k * 1.3), 10 * k, fill=c['shade'] + (int(150 * a),))
    d.text((x + 2 * k, yy + 2 * k), text, font=fs, fill=(0, 0, 0, int(200 * a)))
    d.text((x, yy), text, font=fs, fill=c['sub'] + (int(255 * a),))
    return np.asarray(Image.alpha_composite(im.convert('RGBA'), layer).convert('RGB'))


def actionbar(img, text, a=1.0, y=0.80):
    """Bedrock's action bar: a line of section-coloured text on a dark translucent strip above the hotbar"""
    im = Image.fromarray(img) if isinstance(img, np.ndarray) else img
    if a <= 0.01:
        return np.asarray(im)
    k = im.size[0] / 1280
    fs = CV._font(P.FONT_PIXEL, int(24 * k), 600)
    segs, col, i = [], MC['f'], 0
    cur = ''
    while i < len(text):
        if text[i] == '§' and i + 1 < len(text):
            if cur:
                segs.append((cur, col))
                cur = ''
            col = MC.get(text[i + 1], col) if text[i + 1] not in 'lr' else (col if text[i + 1] == 'l' else MC['f'])
            i += 2
            continue
        cur += text[i]
        i += 1
    if cur:
        segs.append((cur, col))
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    tw = sum(d.textlength(s, font=fs) for s, _ in segs)
    x, yy = (im.size[0] - tw) / 2, im.size[1] * y
    d.rectangle((x - 8 * k, yy - 4 * k, x + tw + 8 * k, yy + 30 * k), fill=(0, 0, 0, int(110 * a)))
    for s, c in segs:
        d.text((x + 2 * k, yy + 2 * k), s, font=fs, fill=(c[0] // 4, c[1] // 4, c[2] // 4, int(255 * a)))
        d.text((x, yy), s, font=fs, fill=tuple(c) + (int(255 * a),))
        x += d.textlength(s, font=fs)
    return np.asarray(Image.alpha_composite(im.convert('RGBA'), layer).convert('RGB'))


def rad_text(rads, why=''):
    """scar_life.js meter(): the same bands, colours and bar"""
    bands = [(85, '§4', 'SEVERE'), (65, '§c', 'HIGH'), (40, '§6', 'RAISED'), (0, '§a', 'LOW')]
    b = next(x for x in bands if rads >= x[0])
    n = int(round(rads / 5))
    bar = f"{b[1]}{'|' * n}§8{'|' * (20 - n)}"
    return f"§7RADS {bar} {b[1]}{round(rads)}§7 {b[2]}" + (f" §8- {why}" if why else '')


def _pts(v):
    """META values are a spot (x, y, z), a list of spots, or a list of dicts with a pos"""
    if not v:
        return []
    if isinstance(v, (tuple, list)) and len(v) >= 3 and all(isinstance(a, (int, float)) for a in v[:3]):
        return [v]
    out = []
    for p in v:
        if isinstance(p, dict):
            p = p.get('pos', p.get('at'))
        if p is not None and len(p) >= 3 and all(isinstance(a, (int, float)) for a in p[:3]):
            out.append(p)
    return out


# ===================================================================== the creatures
class Creatures:
    """the eight v4 creatures' shipped models + animations, posed into one dynamic mesh per frame (texture slot 0)"""

    def __init__(self, R):
        self.at = RL.Atlas()
        R.load_texture(0, self.at.img)
        CW.tune_texture(R.textures[0], 2)

    def mesh(self, n, anims, pos, yaw, lt, speed=0.0, scale=1.0):
        return self.at.mesh(n, anims, pos, yaw, lt, scale=scale, speed=speed)

    @staticmethod
    def join(parts):
        parts = [p for p in parts if p is not None and len(p)]
        return np.concatenate(parts) if parts else None


# ===================================================================== Tidewake Sea
TIDE_SITES = [('tide_arrival', (-32, 40, -32)), ('brinewatch_east', (32, 40, -32)), ('brinewatch_west', (-96, 40, -32)),
              ('brinewatch_north', (-32, 40, -96)), ('galleon_flagship', (-352, 40, -32)),
              ('galleon_escort', (-440, 40, -100))] + \
             [(n, (sea4.SPIRE_ORIGIN[0] + ox, 40, sea4.SPIRE_ORIGIN[2] + oz)) for n, (ox, oz) in sea4.SPIRE_TILES.items()] + \
             [('tide_isle_large', (-232, 40, 8)), ('tide_sandbar', (-200, 40, -110)), ('tide_reef_atoll', (64, 40, 70)),
              ('tide_stack_arch', (-160, 40, -190)), ('lighthouse_rock', (150, 40, 60)), ('sea_stack_1', (-80, 40, 150))]
# (the scatter pieces sit where planCell could put them; in game their spots are rolled per world)


class TideStage:
    """the renderer with Brinewatch, the Coralspire, the fleet and a few scatter pieces on the open sea"""

    def __init__(self, w=W, h=H):
        t0 = time.time()
        self.R = CW.fix_depth_mask(Renderer(w, h))
        R = self.R
        op, em, self.idx = CW.build_block_atlas()
        R.load_texture(1, op)
        CW.tune_texture(R.textures[1])
        R.load_texture(3, em)
        CW.tune_texture(R.textures[3])
        R.load_texture(2, CW.seabed_texture())
        CW.tune_texture(R.textures[2], 6, True)
        self.water = []
        for k in range(CV.NF_WATER):
            R.load_texture(4, CW.trans_atlas(k, CV.NF_WATER))
            CW.tune_texture(R.textures[4], 5, True)
            self.water.append(R.textures[4])
        S, META, _ = GS.build_sea_structures()
        self.world, self.meta = {}, {}
        for name, o in TIDE_SITES:
            CW.place(self.world, S[name], o)
            self.meta[name] = (o, META.get(name, {}))
        R.add_static(CW.mesh_blocks(self.world, self.idx))
        bed, surf = CW.sea_meshes(-180, -60, R=720)
        R.add_static(bed)
        self.surf = R.upload(surf)
        self.solid = CW.solid_set(self.world)
        self.mobs = Creatures(R)
        print(f'tide stage: {len(self.world)} blocks, {time.time() - t0:.1f}s', flush=True)

    def spots(self, key):
        """world positions of a META key (vents, chests, ...) over every placed site"""
        out = []
        for name, (o, m) in self.meta.items():
            for p in _pts(m.get(key)):
                out.append(np.array([o[0] + p[0] + 0.5, o[1] + p[1], o[2] + p[2] + 0.5]))
        return out

    def floor(self, x, z):
        return CW.floor_at(self.world, x, z)

    render = CV.Stage.render


def tide_env(**kw):
    e = CW.env_tide()
    e.update(kw)
    return e


# ===================================================================== Glowscar Wastes
# the voxel mesher only draws full cubes: thin blocks get boxes of their own (sk_video leaves them out, which leaves
# the tops of masts and railings floating)
THIN = {'iron_bars': 'iron_bars', 'spruce_fence': 'spruce_planks', 'oak_fence': 'oak_planks', 'lantern': 'lantern',
        'campfire': 'campfire', 'chest': 'chest'}
SV.GLOW.setdefault('lantern', 0.75)
SV.GLOW.setdefault('campfire', 0.6)


def _box(out, x0, y0, z0, x1, y1, z1, tile, idx):
    u0, v0 = idx[tile]
    Pq, UV, N, T = out
    for (dx, dy, dz), _ in SV.FACES:
        if dy == 1:
            c = [(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)]
        elif dy == -1:
            c = [(x0, y0, z1), (x1, y0, z1), (x1, y0, z0), (x0, y0, z0)]
        elif dx == 1:
            c = [(x1, y1, z1), (x1, y1, z0), (x1, y0, z0), (x1, y0, z1)]
        elif dx == -1:
            c = [(x0, y1, z0), (x0, y1, z1), (x0, y0, z1), (x0, y0, z0)]
        elif dz == 1:
            c = [(x0, y1, z1), (x1, y1, z1), (x1, y0, z1), (x0, y0, z1)]
        else:
            c = [(x1, y1, z0), (x0, y1, z0), (x0, y0, z0), (x1, y0, z0)]
        Pq.append(c)
        UV.append([(u0, v0), (u0 + 16, v0), (u0 + 16, v0 + 16), (u0, v0 + 16)])
        N.append((dx, dy, dz))
        T.append(3 if tile in SV.GLOW else 1)


def thin_mesh(thin, blocks, idx):
    """posts, panes and rails for bars and fences (joined to their neighbours), small boxes for lanterns and the rest"""
    out = ([], [], [], [])
    for (x, y, z), n in thin.items():
        tile = THIN[n]
        if n in ('iron_bars', 'spruce_fence', 'oak_fence'):
            w = 1 / 16 if n == 'iron_bars' else 2 / 16
            _box(out, x + .5 - w, y, z + .5 - w, x + .5 + w, y + 1, z + .5 + w, tile, idx)
            for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                if (x + dx, y, z + dz) not in thin and (x + dx, y, z + dz) not in blocks:
                    continue
                h = w * .6
                xa, xb = {1: (x + .5, x + 1), -1: (x, x + .5), 0: (x + .5 - h, x + .5 + h)}[dx]
                za, zb = {1: (z + .5, z + 1), -1: (z, z + .5), 0: (z + .5 - h, z + .5 + h)}[dz]
                if n == 'iron_bars':
                    _box(out, xa, y, za, xb, y + 1, zb, tile, idx)
                else:
                    for ya, yb in ((y + 6 / 16, y + 9 / 16), (y + 12 / 16, y + 15 / 16)):
                        _box(out, xa, ya, za, xb, yb, zb, tile, idx)
        elif n == 'lantern':
            _box(out, x + 5 / 16, y, z + 5 / 16, x + 11 / 16, y + 9 / 16, z + 11 / 16, tile, idx)
        elif n == 'campfire':
            _box(out, x, y, z, x + 1, y + 7 / 16, z + 1, tile, idx)
        else:
            _box(out, x + 1 / 16, y, z + 1 / 16, x + 15 / 16, y + 14 / 16, z + 15 / 16, tile, idx)
    return SV._pack(*out)


def scar_world():
    """world (x, y, z) -> block name: Last Light (the arrival + its three wards), the Reactor Spire, the crawler and a
    few scatter pieces, each with its own patch of ground; the plain between them is filled in. Also the thin blocks,
    the footprint of every site and the sites' META spots."""
    v4, tiles, metas, spire = scar4.sites_v4()
    arr = GZ.build_arrival()
    sites = [(arr, -32, -32),
             (v4['lastlight_east'], 32, -32), (v4['lastlight_west'], -96, -32), (v4['lastlight_north'], -32, -96),
             (spire, scar4.SPIRE_ORIGIN[0], scar4.SPIRE_ORIGIN[2]), (v4['crawler_wreck'], 200, -40),
             (v4['scar_mesa'], 120, 56), (v4['scar_crater'], -200, 30), (v4['scar_city_block'], 180, -200),
             (v4['scar_geyser_field'], 104, -110)]
    blocks, thin, foot, meta = {}, {}, set(), []
    for site, ox, oz in sites:
        gy = site.gy
        for (x, y, z), b in GZ.preview_blocks(site.G, gy, ground=True).items():
            if y < gy - 2:
                continue
            n = SV.block_name(b)
            k = (x + ox, y + 40, z + oz)
            if n in THIN:
                thin[k] = n
            elif n not in SV.SKIP:
                blocks[k] = n
        sx, _, sz = site.G.size
        for x in range(sx):
            for z in range(sz):
                foot.add((x + ox, z + oz))
        meta.append(((ox, 40, oz), site.meta()))
    return blocks, thin, foot, meta


class ScarStage:
    def __init__(self, w=W, h=H, R_vox=240, centre=(150, -60)):
        t0 = time.time()
        self.R = Renderer(w, h)
        self.blocks, self.thin, foot, self.meta = scar_world()
        cx, cz = centre
        self.centre = centre
        for x in range(cx - R_vox, cx + R_vox + 1):
            for z in range(cz - R_vox, cz + R_vox + 1):
                if (x - cx) ** 2 + (z - cz) ** 2 <= R_vox ** 2 and (x, z) not in foot:
                    self.blocks[(x, PLAIN_Y - 1, z)] = SV._plain_name(x, z)
        names = set(self.blocks.values()) | {'ashen_soil', 'gravel', 'coarse_dirt'} | set(THIN.values())
        (op, em, tr), idx = SV.atlases(names)
        self.R.load_texture(1, op)
        self.R.load_texture(3, em)
        self.R.load_texture(4, tr)
        solid, see = SV.voxel_meshes(self.blocks, idx)
        self.R.add_static(solid)
        self.R.add_static(self._far(idx, R_vox, 640))
        self.R.add_static(thin_mesh(self.thin, self.blocks, idx))
        if see is not None:
            self.R.add_translucent(see)
        self.top = {}
        for (x, y, z), n in self.blocks.items():
            if n not in SV.SEE and y + 1 > self.top.get((x, z), -99):
                self.top[(x, z)] = y + 1
        self.mobs = Creatures(self.R)
        print(f'scar stage: {len(self.blocks)} blocks, {len(solid) // 6} faces, {time.time() - t0:.1f}s', flush=True)

    def _far(self, idx, r0, r1):
        Pq, UV, N, T = [], [], [], []
        cx, cz = self.centre
        for s, ra, rb in ((2, r0, r0 + 60), (8, r0 + 60, r0 + 180), (16, r0 + 180, r1)):
            for gx in range(cx - rb - s, cx + rb + s, s):
                for gz in range(cz - rb - s, cz + rb + s, s):
                    d = math.hypot(gx + s / 2 - cx, gz + s / 2 - cz)
                    if not (ra <= d < rb):
                        continue
                    if s == 2 and any((x - cx) ** 2 + (z - cz) ** 2 <= r0 ** 2 for x in (gx, gx + 1) for z in (gz, gz + 1)):
                        continue
                    u0, v0 = idx[SV._plain_name(gx, gz)]
                    y = PLAIN_Y
                    Pq.append([(gx, y, gz), (gx + s, y, gz), (gx + s, y, gz + s), (gx, y, gz + s)])
                    UV.append([(u0, v0), (u0 + 16, v0), (u0 + 16, v0 + 16), (u0, v0 + 16)])
                    N.append((0, 1, 0))
                    T.append(1)
        return SV._pack(Pq, UV, N, T)

    def spots(self, key):
        out = []
        for (ox, oy, oz), m in self.meta:
            for p in _pts(m.get(key)):
                out.append(np.array([ox + p[0] + 0.5, oy + p[1], oz + p[2] + 0.5]))
        return out

    def ground(self, x, z):
        return self.top.get((int(math.floor(x)), int(math.floor(z))), PLAIN_Y)

    def render(self, eye, tgt, dyn, env, G=None, fov=60, t=0.0, flash=0.0, shake=(0, 0)):
        return self.R.render(tuple(eye), tuple(tgt), dyn, env, particles=G.array() if G is not None else None, fov=fov, t=t,
                             flash=flash, shake=shake)


def scar_env(**kw):
    e = SV.env_video()
    e.update(dict(fog_near=90, fog_far=420, shadow_radius=90, vignette=0.4, amb_top=(0.58, 0.64, 0.44), sun_col=(1.3, 1.26, 0.98)))
    e.update(kw)
    return e


# ===================================================================== layered particle looks (gen_realms4's, offline)
def burst(G, at, hot, cold, n=24, speed=6.0, life=0.6, size=(0.35, 0.05), kind=1, grav=-6.0, up=0.0):
    """a spark burst: pixel sparks flung out + a soft core flash"""
    r = G.rng
    d = r.normal(size=(n, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9
    d[:, 1] = np.abs(d[:, 1]) * 0.8 + up
    G.emit(np.broadcast_to(np.asarray(at, float), (n, 3)), d * speed * (0.5 + r.random((n, 1))), life, size[0], size[1], hot,
           cold, kind=kind, grav=grav, drag=1.5)
    G.emit(at, (0, 0, 0), life * 0.5, size[0] * 4.5, size[0], tuple(np.array(hot) * (1, 1, 1, 0.5)), cold, kind=0)


def ring_pts(c, r, n=None):
    n = n or max(24, int(r * 10))
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    return np.c_[c[0] + np.cos(a) * r, np.full(n, c[1]), c[2] + np.sin(a) * r]


def shockwave(c, k, r1, hot, cold, size=0.5):
    """one frame of a ground shockwave at k (0..1) of its life: a bright ring rolling out and fading"""
    col = tuple(np.array(hot) * (1 - k) + np.array(cold) * k)
    rows = [CW.glow_points(ring_pts(c, 0.4 + r1 * ss(k ** 0.7)), size * (1.3 - 0.6 * k), col, kind=0)]
    rows.append(CW.glow_points(ring_pts(np.asarray(c) + (0, 0.25, 0), 0.2 + r1 * 0.85 * ss(k ** 0.7)), size * 0.5, col, kind=1))
    return np.concatenate(rows)


def segment(a, b, step=0.25, jitter=0.0, rng=None):
    a, b = np.asarray(a, float), np.asarray(b, float)
    n = max(2, int(np.linalg.norm(b - a) / step))
    pts = a + (b - a) * np.linspace(0, 1, n)[:, None]
    if jitter:
        pts[1:-1] += (rng.random((n - 2, 3)) - 0.5) * 2 * jitter
    return pts


def bolt(a, b, rng, col=(1.4, 1.8, 2.2, 1.0), size=0.18, jag=0.6):
    """a jagged arc (the lantern eel's zap): a few kinked segments, a thin hot core and a wide faint halo"""
    a, b = np.asarray(a, float), np.asarray(b, float)
    ks = np.linspace(0, 1, 6)
    knots = a + (b - a) * ks[:, None]
    knots[1:-1] += (rng.random((4, 3)) - 0.5) * 2 * jag
    pts = np.concatenate([segment(knots[i], knots[i + 1], 0.12) for i in range(5)])
    return np.concatenate([CW.glow_points(pts, size, col, kind=0),
                           CW.glow_points(pts[::3], size * 4, (col[0] * .25, col[1] * .3, col[2] * .4, .5), kind=0)])


# ===================================================================== the tours
class Tour:
    """renders one realm's shots in order: particles are stepped for every frame (ONLY= frames are just not drawn)"""

    def __init__(self, realm, st, only=None):
        self.realm, self.st, self.only = realm, st, only
        self.G = CW.Glow(7)
        self.S = CW.Sprites(8) if realm == 'tide' else None
        self.rng = np.random.default_rng(11)
        self.i = 0
        self.frames = []

    def want(self):
        return self.only is None or self.i in self.only

    def out(self, img):
        if img is not None:
            path = os.path.join(OUT, f'{self.realm}_{self.i:05d}.png')
            Image.fromarray(img).save(path, compress_level=1)
        self.i += 1
        self.G.step(DT)
        if self.S is not None:
            self.S.step(DT)

    def render(self, eye, tgt, dyn=None, extra=None, env=None, fov=60, t=0.0, shake=0.0, flash=0.0):
        st = self.st
        sh = ((self.rng.random() - .5) * shake, (self.rng.random() - .5) * shake) if shake else (0, 0)
        if self.realm == 'tide':
            return st.render(eye, tgt, dyn, env or tide_env(), t, glow=self.G, extra=extra, spr=self.S, fov=fov, shake=shake,
                             flash=flash, rng=self.rng)
        rows = self.G.array(extra)
        return st.R.render(tuple(eye), tuple(tgt), dyn, env or scar_env(), particles=rows, fov=fov, t=t, flash=flash, shake=sh)


def frames(dur):
    return range(int(round(dur * FPS)))


# --------------------------------------------------------------------- Tidewake Sea
WARM = (1.9, 1.35, 0.7, 0.9)
WARM_F = (0.6, 0.25, 0.05, 0.0)
CYAN = (0.8, 1.7, 1.9, 0.85)
CYAN_F = (0.05, 0.35, 0.6, 0.0)
ZAP = (1.5, 1.9, 2.3, 1.0)
WESTRUN = [(-100, -16), (-190, -16), (-274, -18)]


def lane_point(pts, u):
    """a point u (0..1) along a current's polyline, and the direction of flow there (flood: outward)"""
    pts = np.asarray(pts, float)
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    s = u * seg.sum()
    i = 0
    while i < len(seg) - 1 and s > seg[i]:
        s -= seg[i]
        i += 1
    d = (pts[i + 1] - pts[i]) / seg[i]
    return pts[i] + d * min(s, seg[i]), d


def current_fx(c, pts, n=10, flood=True, speed=5.0):
    """tw_current: streaks running along the lane on the surface, with foam riding them"""
    r = c.rng
    for _ in range(n):
        p, d = lane_point(pts, r.random())
        d = d if flood else -d
        side = np.array([-d[1], d[0]])
        q = p + side * (r.random() - .5) * 2 * 4.5
        v = np.array([d[0], 0, d[1]]) * speed * (0.8 + 0.4 * r.random())
        c.G.emit((q[0], SURF + 0.15, q[1]), v, 1.3, 0.32, 0.12, CYAN, CYAN_F, kind=0, drag=0.2)
        c.G.emit((q[0] - d[0] * 0.5, SURF + 0.15, q[1] - d[1] * 0.5), v, 1.3, 0.16, 0.06, (1.6, 2.0, 2.0, 0.9), CYAN_F, kind=1)
    for _ in range(max(1, n // 3)):
        p, d = lane_point(pts, r.random())
        d = d if flood else -d
        c.S.emit((p[0] + (r.random() - .5) * 8, SURF + 0.06, p[1] + (r.random() - .5) * 8), (d[0] * speed, 0, d[1] * speed),
                 1.6, 0.6, 1.8, kind='foam', a0=1, flat=True)


def motes(c, centre, rad, y0, y1, n=2, col=WARM, colf=WARM_F, size=0.22, rise=0.6, life=2.4, kind=0):
    r = c.rng
    for _ in range(n):
        a, d = r.random() * 6.283, math.sqrt(r.random()) * rad
        c.G.emit((centre[0] + math.cos(a) * d, y0 + (y1 - y0) * r.random(), centre[2] + math.sin(a) * d), (0, rise, 0), life,
                 size, size * 0.3, col, colf, kind=kind, drag=0.3, vspread=0.2)


def vent_fx(c, at, n=2):
    """tw_vent: a bubble column from the seabed to the surface, with a pale glow at its foot"""
    r = c.rng
    for _ in range(n):
        c.S.emit(at + (r.random() * 1.4 - .7, 0.2, r.random() * 1.4 - .7), (0, 3.2 + r.random(), 0), 6.0, 0.25, 0.4, kind='spray',
                 a0=1, drag=0.1, spread=0.3)
    c.G.emit(at + (0, 0.4, 0), (0, 1.2, 0), 1.2, 0.5, 0.1, (0.5, 1.4, 1.6, 0.6), CYAN_F, kind=0)


def tide_brine(c, dur=7.0):
    st = c.st
    eyes = [(128, 120, 118), (78, 100, 78), (40, 86, 48)]
    tgts = [(-14, 62, -44), (-12, 64, -38), (-14, 66, -32)]
    beacon = (st.spots('beacon') or [np.array([-10.0, 93.0, -84.0])])
    for k in frames(dur):
        t = k * DT
        u = 0.5 - 0.5 * math.cos(math.pi * t / dur)
        motes(c, (0, 0, -32), 90, 63, 72, n=3)
        for b in beacon:
            if k % 2 == 0:
                c.G.emit(b + (0, 1.2, 0), (0, 14, 0), 2.6, 0.7, 0.5, (0.9, 1.6, 2.0, 0.55), (0.2, 0.5, 0.9, 0.0), kind=0)
        if c.want():
            img = c.render(cr(eyes, u), cr(tgts, u), None, t=t, fov=58)
            img = card(img, 'tide', 'TIDEWAKE SEA', 'Brinewatch: a harbour town of four islands and a beacon',
                       fade(t, 0.6, 5.8), y=0.82)
            c.out(img)
        else:
            c.out(None)


def tide_westrun(c, dur=5.5):
    st = c.st
    for k in frames(dur):
        t = k * DT
        x = -96 - 72 * (t / dur)
        eye = np.array([x, 68.5 + 0.6 * math.sin(t * 0.9), 4.0])
        tgt = eye + (-30, -4.5, -12)
        current_fx(c, WESTRUN, n=14)
        dyn = []
        for j, (dx, h, dz, ph) in enumerate(((-26, 77, -26, 0.0), (-40, 81, -10, 0.6))):
            p = (x + dx - 3 * t, h + 0.8 * math.sin(t * 1.3 + ph), dz + 2 * math.sin(t * 0.7 + j))
            d, _ = st.mobs.mesh('gale_ray', [], p, 90.0 + 8 * math.sin(t * 0.8 + j), t + ph, speed=0.4)
            dyn.append(d)
        if c.want():
            img = c.render(eye, tgt, Creatures.join(dyn), t=t, fov=62)
            img = caption(img, 'tide', 'THE CURRENTS', fade(t, 0.3, 5.0))
            img = actionbar(img, '§bThe Westrun§7 carries you out toward the Coralspire and the Drowned Armada', fade(t, 0.9, 5.1))
            c.out(img)
        else:
            c.out(None)


def tide_spire(c, dur=6.5):
    st = c.st
    eyes = [(-214, 70, 6), (-262, 82, 22), (-258, 118, -26), (-246, 150, -66)]
    tgts = [(-318, 66, -18), (-320, 76, -34), (-320, 108, -82), (-322, 128, -98)]
    vents = st.spots('vents')
    spire = np.array([-320.0, 64.0, -96.0])
    for k in frames(dur):
        t = k * DT
        u = ss(t / dur) * 0.85 + 0.15 * t / dur
        motes(c, spire, 46, 62, 150, n=4, col=(1.2, 1.9, 1.9, 0.8), colf=(0.4, 0.2, 0.8, 0.0), size=0.3, rise=1.4, life=3.0)
        motes(c, spire, 30, 70, 160, n=1, col=(1.9, 1.0, 1.7, 0.8), colf=(0.3, 0.1, 0.5, 0.0), size=0.18, rise=2.0, kind=1)
        motes(c, (-320, 0, -18), 26, 66, 74, n=1)
        for v in vents:
            if abs(v[0] + 320) < 70 and k % 2 == 0:
                vent_fx(c, v, n=1)
        dyn = []
        for j in range(3):
            a = t * 0.35 + j * 2.1
            p = (-320 + math.cos(a) * (34 + 6 * j), 96 + 14 * j + math.sin(t + j) * 2, -96 + math.sin(a) * (34 + 6 * j))
            d, _ = st.mobs.mesh('gale_ray', [], p, math.degrees(-a) + 180, t + j, speed=0.4)
            dyn.append(d)
        if c.want():
            img = c.render(cr(eyes, u), cr(tgts, u), Creatures.join(dyn), t=t, fov=60)
            img = card(img, 'tide', 'THE CORALSPIRE', 'A coral city of pods and sky-bridges - and the Drowned Armada with its treasure hold',
                       fade(t, 0.5, 6.0), y=0.86, size=70, sub_size=26)
            c.out(img)
        else:
            c.out(None)


def tide_reef(c, dur=5.5):
    st = c.st
    S0 = np.array([-209.5, float(st.floor(-210, 22)), 22.5])    # the open meadow of the big isle (west of Brinewatch)

    def run(a, rmax=24):
        """how far the dry ground runs from S0 at angle a with nothing in the way at eye height"""
        d = np.array([math.sin(a), 0, math.cos(a)])
        for r in range(2, rmax):
            q = S0 + d * r
            f = st.floor(q[0], q[2])
            if f is None or f < SURF + 0.5 or any((int(math.floor(q[0])), int(S0[1]) + h, int(math.floor(q[2]))) in st.solid
                                                  for h in (1, 2, 3, 4)):
                return r
        return rmax
    # the camera stands on the sand where the bar runs longest; the eel swims in the nearest water off to one side
    look = max(np.linspace(0, 2 * math.pi, 36, endpoint=False), key=run)
    A0, A1 = math.degrees(look) - 16, math.degrees(look) + 16
    toward = np.array([math.sin(look), 0, math.cos(look)])
    side = np.array([toward[2], 0, -toward[0]])
    # the eel: in open water that shows in the right half of the frame at mid-shot, as near as possible
    am = math.radians((A0 + A1) / 2)
    rm = min(10.0, run(am) - 1.0)
    eye_m = S0 + (math.sin(am) * rm, 3.2, math.cos(am) * rm)
    V = _viewproj(eye_m, S0 + (0, 1.2, 0) + toward * 1.5, 58, (W, H))
    best = None
    for x in range(int(S0[0]) - 26, int(S0[0]) + 27):
        for z in range(int(S0[2]) - 26, int(S0[2]) + 27):
            if any((st.floor(x + dx, z + dz) or 0) >= SURF - 2.5 for dx in (-4, 0, 4) for dz in (-4, 0, 4)):
                continue          # open water all round (it swims about a little)
            q = np.array([x + 0.5, SURF - 0.4, z + 0.5])
            if (q - eye_m) @ (S0 - eye_m) <= 0:
                continue
            u, v = V(q)
            if 0.55 * W < u < 0.76 * W and 0.3 * H < v < 0.7 * H:
                dd = np.linalg.norm(q - eye_m)
                if best is None or dd < best[0]:
                    best = (dd, q)
    eel0 = best[1] if best else S0 - toward * 12
    cl = [S0 + toward * 3.0 + side * 3.2, S0 + toward * 2.2 - side * 3.4]
    for q in cl:
        q[1] = st.floor(q[0], q[2]) or S0[1]
    T_SLAM, T_ZAP, T_GUARD = 1.1, 2.9, 3.4
    for k in frames(dur):
        t = k * DT
        a = math.radians(A0 + (A1 - A0) * t / dur)
        rr = min(10.0, run(math.radians(a)) - 1.0)
        eye = S0 + (math.sin(a) * rr, 3.4 - 0.5 * t / dur, math.cos(a) * rr)
        tgt = S0 + (0, 1.2, 0) + toward * 1.5
        dyn, extra, shake = [], [], 0.0
        ts = t - T_SLAM
        d, at = st.mobs.mesh('tide_sentinel', [('slam', ts)] if 0 <= ts < 1.6 else [], S0, yaw_to(S0, eye), t)
        dyn.append(d)
        if 0.88 <= ts < 0.92:
            for f in ('fist_l', 'fist_r'):
                burst(c.G, at(*{'fist_l': ('fore_l', 'fist_l'), 'fist_r': ('fore_r', 'fist_r')}[f]), (1.6, 2.0, 2.0, 1), CYAN_F, n=26,
                      speed=7)
            for _ in range(10):
                c.S.emit(S0 + (0, 0.3, 0), (0, 2, 0), 1.2, 1.5, 3.5, kind='steam', a0=1, spread=(2.5, 0.2, 2.5), vspread=(3, 1, 3))
        if 0.9 <= ts < 1.5:
            extra.append(shockwave(S0 + (0, 0.15, 0), (ts - 0.9) / 0.6, 6.0, (1.4, 2.0, 2.1, 1.0), (0.1, 0.5, 0.8, 0.0)))
            shake = 0.5 * (1 - (ts - 0.9) / 0.6)
        if (k % 3) == 0:
            c.G.emit(at('torso', 'core'), (0, 0.6, 0), 0.6, 0.28, 0.1, (0.6, 1.6, 1.9, 0.45), CYAN_F, kind=0)
        # two reef clackers: one scuttles about, one raises its guard
        p1 = cl[0] + (math.sin(t * 1.4) * 1.8, 0, math.cos(t * 1.1) * 0.8)
        p1[1] = st.floor(p1[0], p1[2]) or p1[1]
        d, _ = st.mobs.mesh('reef_clacker', [], p1, yaw_to(p1, p1 + (math.cos(t * 1.4) * 1.8, 0, -math.sin(t * 1.1) * 0.8)), t, speed=0.3)
        dyn.append(d)
        tg = t - T_GUARD
        d, at2 = st.mobs.mesh('reef_clacker', [('guard', min(tg, 0.49))] if tg >= 0 else [], cl[1], yaw_to(cl[1], eye), t)
        dyn.append(d)
        if 0 <= tg < 1.6 and k % 2 == 0:
            c.G.emit(at2('body', 'top'), (0, 0.4, 0), 0.5, 0.35, 0.5, (0.7, 1.3, 1.6, 0.35), CYAN_F, kind=2)
        # the lantern eel: swims along the shore, then zaps the water round it
        tz = t - T_ZAP
        ep = eel0 + (math.sin(t * 0.6) * 2.0, 0, math.cos(t * 0.5) * 1.2)
        d, ate = st.mobs.mesh('lantern_eel', [('zap', tz)] if 0 <= tz < 1.4 else [], ep, yaw_to(ep, S0), t)
        dyn.append(d)
        lamp = ate('lamp', 'lamp')
        c.G.emit(lamp, (0, 0.2, 0), 0.3, 0.45, 0.15, (1.4, 1.9, 1.6, 0.8), (0.2, 0.6, 0.4, 0.0), kind=0)
        if 0 <= tz < 0.8 and k % 2 == 0:
            c.G.emit(lamp, (0, 0, 0), 0.25, 0.2 + tz * 0.5, 0.1, ZAP, CYAN_F, kind=0)
        if 0.8 <= tz < 1.25:
            for j in range(4):
                ang = c.rng.random() * 6.283
                end = ep + (math.cos(ang) * 4.5 * c.rng.random(), 0.1 - SURF + SURF, math.sin(ang) * 4.5 * c.rng.random())
                extra.append(bolt(lamp, end, c.rng))
            if k % 2 == 0:
                burst(c.G, ep + (0, 0.2, 0), ZAP, CYAN_F, n=12, speed=5, life=0.4, size=(0.2, 0.04))
        ra = t * 0.8
        rp = S0 + (math.cos(ra) * 7, 8.5 + math.sin(t * 1.7) * 0.6, math.sin(ra) * 7) - toward * 4
        d, _ = st.mobs.mesh('gale_ray', [], rp, math.degrees(-ra), t, speed=0.4)
        dyn.append(d)
        if c.want():
            img = c.render(eye, tgt, Creatures.join(dyn), extra=np.concatenate(extra) if extra else None, t=t, fov=58,
                           shake=shake)
            img = caption(img, 'tide', 'TIDE SENTINEL  ·  REEF CLACKER  ·  LANTERN EEL  ·  GALE RAY', fade(t, 0.3, 5.0), size=26)
            c.out(img)
        else:
            c.out(None)


def tide_whirl(c, dur=4.5):
    W0 = np.array([-150.0, SURF, 74.0])
    T_TOSS = 3.0
    for k in frames(dur):
        t = k * DT
        a = math.radians(30 + 50 * t / dur)
        eye = W0 + (math.sin(a) * 17, 9.5 - 2.0 * t / dur, math.cos(a) * 17)
        tgt = W0 + (0, -0.5, 0)
        r = c.rng
        # tw_whirl: foam arms spiralling in, faster near the eye; a mist over the middle
        for arm in range(4):
            for j in range(14):
                rr = 1.2 + j * 0.6
                ang = arm * math.pi / 2 + t * (5.5 / (0.6 + rr * 0.35)) + rr * 0.55
                c.S.emit(W0 + (math.cos(ang) * rr, 0.05, math.sin(ang) * rr), (0, 0, 0), DT * 1.05, 0.9 + rr * 0.12,
                         0.9 + rr * 0.12, kind='foam', a0=(0 if rr < 5 else 1), flat=True)
        pts = []
        for arm in range(3):
            for j in range(30):
                rr = 0.5 + j * 0.28
                ang = arm * 2.094 + t * (6.0 / (0.5 + rr * 0.3)) + rr * 0.7
                pts.append(W0 + (math.cos(ang) * rr, 0.12, math.sin(ang) * rr))
        extra = [CW.glow_points(pts, 0.2, (0.35, 0.8, 1.0, 0.3), kind=0)]
        if k % 2 == 0:
            c.S.emit(W0 + (0, 0.3, 0), (0, 1.2, 0), 1.6, 1.5, 4.0, kind='steam', a0=1, spread=(1.2, 0.1, 1.2))
            ang = r.random() * 6.283
            c.S.emit(W0 + (math.cos(ang) * 7, 0.2, math.sin(ang) * 7), (-math.sin(ang) * 4, 2.5, math.cos(ang) * 4), 0.8, 0.4, 0.9,
                     kind='spray', grav=-12)
        tt = t - T_TOSS
        if 0 <= tt < 0.4:
            for _ in range(6):
                c.S.emit(W0 + (0, 0.4, 0), (r.normal() * 2, 11 + r.random() * 5, r.normal() * 2), 1.6, 0.6, 1.2, kind='spray',
                         grav=-18, spread=0.6)
        if 0 <= tt < DT * 1.5:
            burst(c.G, W0 + (0, 1.0, 0), (2.0, 1.7, 0.8, 1.0), (0.6, 0.3, 0.0, 0.0), n=40, speed=8, life=1.0, grav=-12, up=0.8)
        if tt >= 0:      # the haul: a golden glint thrown up out of the whirlpool and falling back towards the camera side
            p = W0 + (tt * 2.0, 1.0 + 12 * tt - 9 * tt * tt, tt * 3.0)
            if p[1] > SURF:
                extra.append(CW.glow_points([p], 0.9, (2.0, 1.6, 0.6, 0.9), kind=0))
                c.G.emit(p, (0, 0, 0), 0.4, 0.3, 0.05, (2.0, 1.7, 0.7, 1.0), (0.6, 0.3, 0.0, 0.0), kind=1)
        if c.want():
            img = c.render(eye, tgt, None, extra=np.concatenate(extra), t=t, fov=62)
            img = caption(img, 'tide', 'THE TIDES TURN  ·  THE EBB OPENS WHIRLPOOLS', fade(t, 0.3, 4.0))
            msg = '§bThe ebb tide opens a whirlpool nearby...' if t < T_TOSS + 0.1 else '§bThe whirlpool throws you clear - and something with you!'
            img = actionbar(img, msg, fade(t, 0.5, 4.2))
            c.out(img)
        else:
            c.out(None)


def tide_end(c, dur=3.5):
    for k in frames(dur):
        t = k * DT
        eye = np.array([74.0 - 8 * t / dur, 116.0 - 4 * t / dur, 128.0 - 8 * t / dur])
        tgt = np.array([-120.0, 62.0, -50.0])
        current_fx(c, WESTRUN, n=6)
        motes(c, (0, 0, -32), 90, 63, 72, n=2)
        if c.want():
            img = c.render(eye, tgt, None, t=t, fov=58)
            img = card(img, 'tide', 'TIDEWAKE SEA', 'Brinewatch  ·  the Coralspire  ·  the Drowned Armada  ·  tides, currents and whirlpools',
                       fade(t, 0.3, 9.0), y=0.30, size=96, sub_size=28)
            c.out(img)
        else:
            c.out(None)


TIDE_SHOTS = [('brine', 7.0, tide_brine), ('westrun', 5.5, tide_westrun), ('spire', 6.5, tide_spire), ('reef', 5.5, tide_reef),
              ('whirl', 4.5, tide_whirl), ('end', 3.5, tide_end)]


# --------------------------------------------------------------------- Glowscar Wastes
TOX = (1.0, 2.0, 0.5, 0.9)          # sc_* greens: hot core -> fade
TOX_F = (0.15, 0.45, 0.05, 0.0)
YEL = (2.0, 1.9, 0.6, 1.0)
EMBER = (2.0, 1.2, 0.4, 0.9)
EMBER_F = (0.5, 0.15, 0.0, 0.0)


def hot_fx(c, at, r=6.0, n=3):
    """sc_rad: motes boiling up off hot ground, a faint ring marking the edge"""
    motes(c, at, r, at[1] + 0.1, at[1] + 1.0, n=n, col=TOX, colf=TOX_F, size=0.28, rise=1.1, life=1.8)
    motes(c, at, r, at[1] + 0.1, at[1] + 0.6, n=1, col=(1.6, 2.0, 0.8, 1.0), colf=TOX_F, size=0.12, rise=2.2, life=1.0, kind=1)


def geyser_fx(c, at, k):
    """sc_geyser: k < 0 warns (bubbling, steam), 0..1 erupts (a column of glowing spray, sparks, a ring at the foot)"""
    r = c.rng
    if k < 0:
        c.G.emit(at + (r.random() - .5, 0.2, r.random() - .5), (0, 1.5 + r.random(), 0), 0.7, 0.35, 0.1, TOX, TOX_F, kind=0)
        return None
    for _ in range(10):
        c.G.emit(at + (0, 0.5, 0), (r.normal() * 1.2, 15 + r.random() * 7, r.normal() * 1.2), 1.4, 0.5, 0.2,
                 (1.0, 1.6, 0.5, 0.6), TOX_F, kind=0, grav=-16, drag=0.3)
        c.G.emit(at + (0, 0.5, 0), (r.normal() * 2, 12 + r.random() * 8, r.normal() * 2), 1.4, 0.18, 0.05, YEL, TOX_F, kind=1, grav=-18)
    if k < 0.08:
        burst(c.G, at + (0, 0.4, 0), YEL, TOX_F, n=30, speed=7, life=0.7)
    return shockwave(at + (0, 0.15, 0), min(k * 2.5, 1.0), 4.5, (1.6, 2.0, 0.7, 1.0), TOX_F, 0.4) if k < 0.4 else None


def storm_env(k):
    """the acid storm's fog (vorthanax:acid_storm): k 0..1 blends the clear haze into the storm"""
    e = scar_env()
    s = dict(fog_col=(0.80, 0.80, 0.36), fog_near=8, fog_far=120, sky_top=(0.42, 0.44, 0.12), sky_hor=(0.80, 0.80, 0.38),
             sky_bot=(0.40, 0.40, 0.16), sun_col=(0.8, 0.85, 0.5), clouds=0.9, cloud_col=(0.55, 0.58, 0.25))
    for key, v in s.items():
        a = np.array(e.get(key, v), float)
        e[key] = tuple(a + (np.array(v, float) - a) * k) if np.ndim(a) else float(a + (v - a) * k)
    return e


def rain(c, eye, k):
    """sc_acid: green streaks falling hard round the camera, a hiss of droplets where they land"""
    r = c.rng
    n = int(40 * k)
    if n:
        pos = np.asarray(eye, float) + np.c_[(r.random(n) - .5) * 36, 6 + r.random(n) * 10, (r.random(n) - .5) * 36]
        c.G.emit(pos, (1.5, -26, 0.8), 0.7, 0.12, 0.1, (0.9, 1.5, 0.5, 0.55), (0.3, 0.6, 0.1, 0.2), kind=1)


def scar_town(c, dur=7.0):
    eyes = [(88, 94, 80), (54, 80, 52), (30, 70, 36)]
    tgts = [(-18, 46, -40), (-12, 47, -34), (-8, 48, -30)]
    for k in frames(dur):
        t = k * DT
        u = 0.5 - 0.5 * math.cos(math.pi * t / dur)
        motes(c, (0, 0, -32), 80, 48, 56, n=2, col=EMBER, colf=EMBER_F, size=0.18, rise=1.0, kind=1)
        motes(c, (0, 0, -32), 110, 47, 60, n=1, col=TOX, colf=TOX_F, size=0.3, rise=0.4, life=3.0)
        if c.want():
            img = c.render(cr(eyes, u), cr(tgts, u), None, t=t, fov=58)
            img = card(img, 'scar', 'GLOWSCAR WASTES', 'Last Light: a walled settlement of four wards and watchtowers',
                       fade(t, 0.6, 5.8), y=0.82)
            c.out(img)
        else:
            c.out(None)


def scar_rads(c, dur=5.5):
    st = c.st
    hot = [h for h in st.spots('hot') if 150 < h[0] < 280 and -80 < h[2] < 40] or [np.array([232.0, 47.0, -16.0])]
    for k in frames(dur):
        t = k * DT
        x = 100 + 62 * ss(t / dur)
        eye = np.array([x, 50.6 + 0.15 * math.sin(t * 9), -10.0 + 4 * t / dur])
        tgt = np.array([232.0, 50.0, -20.0])
        for h in hot:
            hot_fx(c, h, 6.0, 3)
        motes(c, (232, 0, -16), 40, 48, 64, n=2, col=TOX, colf=TOX_F, size=0.35, rise=0.6, life=3.0)
        rads = min(47.0, max(0.0, (t - 0.8) * 11.0))
        if c.want():
            img = c.render(eye, tgt, None, t=t, fov=64)
            img = caption(img, 'scar', 'RADIATION  ·  HOT GROUND AND OPEN STORMS BUILD RADS', fade(t, 0.3, 5.0), size=26)
            if t > 0.8:
                img = actionbar(img, rad_text(rads, 'hot ground' if rads < 47 else 'hot ground - find shelter or a tonic'), 1.0)
            c.out(img)
        else:
            c.out(None)


def scar_spire(c, dur=6.5):
    st = c.st
    eyes = [(186, 62, 34), (262, 76, -50), (300, 112, -114), (306, 150, -140)]
    tgts = [(232, 52, -14), (330, 72, -140), (352, 108, -160), (352, 136, -160)]
    core = np.array([352.0, 47.0, -160.0])
    hot = [h for h in st.spots('hot') if h[0] > 280]
    for k in frames(dur):
        t = k * DT
        u = ss(t / dur) * 0.8 + 0.2 * t / dur
        motes(c, core, 7, 50, 140, n=5, col=(1.2, 2.0, 0.6, 0.9), colf=TOX_F, size=0.4, rise=4.0, life=2.5)
        motes(c, core, 4, 120, 150, n=2, col=YEL, colf=TOX_F, size=0.15, rise=3.0, life=1.2, kind=1)
        motes(c, core, 60, 48, 110, n=2, col=TOX, colf=TOX_F, size=0.3, rise=0.5, life=3.0)
        for h in hot:
            hot_fx(c, h, 5.0, 2)
        motes(c, (232, 0, -16), 22, 48, 58, n=1, col=EMBER, colf=EMBER_F, size=0.2, rise=1.4, kind=1)
        if c.want():
            img = c.render(cr(eyes, u), cr(tgts, u), None, t=t, fov=60)
            img = card(img, 'scar', 'THE REACTOR SPIRE', 'The ruined district round a still-hot core - and the Iron Behemoth, a crashed land-crawler',
                       fade(t, 0.5, 6.0), y=0.86, size=70, sub_size=26)
            c.out(img)
        else:
            c.out(None)


def scar_creatures(c, dur=6.0):
    st = c.st
    C0 = np.array([150.5, PLAIN_Y, 22.5])
    WK = C0 + (-2.5, 0, -2.5)            # scrap walker
    BL = C0 + (3.2, 0, -0.8)             # sludge bloater
    T_VOLLEY, T_INFL, T_BURST, T_POUNCE = 0.5, 1.2, 3.4, 2.2
    aim = C0 + (6.0, 0.8, 5.0)
    st_from, st_to = C0 + (-5.5, 0, 5.0), C0 + (-0.8, 0, 1.6)
    mites = [C0 + (1.6, 0, 3.0), C0 + (-1.2, 0, 4.0), C0 + (3.8, 0, 2.2)]
    for k in frames(dur):
        t = k * DT
        a = math.radians(160 - 30 * t / dur)
        eye = C0 + (math.sin(a) * 9.5, 3.2, math.cos(a) * 9.5)
        tgt = C0 + (0, 0.9, 0)
        dyn, extra, shake = [], [], 0.0
        # scrap walker: locks on, then three rivets down the locked line
        tv = t - T_VOLLEY
        d, atw = st.mobs.mesh('scrap_walker', [('volley', tv)] if 0 <= tv < 1.6 else [], WK, yaw_to(WK, aim), t)
        dyn.append(d)
        m = atw('gun', 'muzzle')
        if 0 <= tv < 0.6 and k % 2 == 0:
            c.G.emit(atw('cabin', 'lens'), (0, 0, 0), 0.15, 0.35, 0.2, (2.0, 0.6, 0.3, 0.9), (0.6, 0.1, 0.0, 0.0), kind=0)
            extra.append(CW.glow_points(segment(m, aim, 0.4), 0.06, (2.0, 0.4, 0.2, 0.6), kind=0))
        for j, tr in enumerate((0.8, 1.0, 1.2)):
            q = tv - tr
            if 0 <= q < 0.25:
                p = m + (aim - m) * min(q / 0.2, 1.0)
                extra.append(CW.glow_points(segment(m + (p - m) * 0.6, p, 0.15), 0.16, EMBER, kind=0))
                if q < DT:
                    burst(c.G, m, YEL, EMBER_F, n=10, speed=4, life=0.3)
                if 0.2 <= q < 0.2 + DT:
                    burst(c.G, aim, EMBER, EMBER_F, n=18, speed=5, life=0.5)
        if k % 4 == 0:
            c.G.emit(atw('cabin', 'stack'), (0.2, 1.6, 0), 1.2, 0.3, 0.8, (0.16, 0.16, 0.13, 0.2), (0.04, 0.04, 0.04, 0.0), kind=0)
        # sludge bloater: inflates, then bursts into an acid cloud
        ti, tb = t - T_INFL, t - T_BURST
        if tb >= 0.8:
            pass       # gone: only the cloud is left
        else:
            lst = [('burst', tb)] if tb >= 0 else ([('inflate', min(ti, 1.59))] if ti >= 0 else [])
            d, atb = st.mobs.mesh('sludge_bloater', lst, BL, yaw_to(BL, eye), t, speed=0.0 if ti >= 0 else 0.2)
            dyn.append(d)
            if ti >= 0 and k % 2 == 0:
                c.G.emit(atb('sac', 'valve'), (0, 1.0, 0), 0.5, 0.3, 0.1, TOX, TOX_F, kind=1, vspread=0.6)
        if 0.25 <= tb < 0.25 + DT:
            burst(c.G, BL + (0, 1.0, 0), (1.4, 2.0, 0.5, 1.0), TOX_F, n=50, speed=8, life=0.8, grav=-10, size=(0.22, 0.04))
            shake = 0.4
        if tb >= 0.25:
            motes(c, BL, 3.5, PLAIN_Y + 0.1, PLAIN_Y + 1.4, n=2, col=(0.5, 1.1, 0.25, 0.22), colf=TOX_F, size=0.45, rise=0.15,
                  life=1.8)
            if tb < 0.9:
                extra.append(shockwave(BL + (0, 0.2, 0), (tb - 0.25) / 0.65, 3.5, (1.4, 2.0, 0.6, 1.0), TOX_F, 0.45))
        # glowmaw stalker: prowls in, pounces
        tp = t - T_POUNCE
        if tp < 0:
            p = st_from + (st_to - st_from) * 0.3 * (t / T_POUNCE)
            d, ats = st.mobs.mesh('glowmaw_stalker', [], p, yaw_to(p, st_to), t, speed=0.25)
        else:
            q = min(tp / 0.6, 1.0)
            p0 = st_from + (st_to - st_from) * 0.3
            p = p0 + (st_to - p0) * ss(q) + (0, 1.6 * math.sin(math.pi * q), 0)
            d, ats = st.mobs.mesh('glowmaw_stalker', [('pounce', tp)] if tp < 1.0 else [], p, yaw_to(st_from, st_to), t)
            if q < 1 and k % 1 == 0:
                c.G.emit(p + (0, 0.8, 0), (0, 0.3, 0), 0.5, 0.5, 0.1, TOX, TOX_F, kind=0)
            if 0.6 <= tp < 0.6 + DT:
                burst(c.G, st_to + (0, 0.5, 0), TOX, TOX_F, n=20, speed=5, life=0.5)
        dyn.append(d)
        c.G.emit(ats('jaw', 'mouth'), (0, 0.4, 0), 0.4, 0.25, 0.05, TOX, TOX_F, kind=0)
        # fission mites skitter about, cores pulsing
        for j, m0 in enumerate(mites):
            ang = t * (2.2 + j * 0.4) + j * 2
            p = m0 + (math.cos(ang) * 1.1, 0, math.sin(ang) * 1.1)
            d, atm = st.mobs.mesh('fission_mite', [], p, yaw_to(p, p + (-math.sin(ang), 0, math.cos(ang))), t + j, speed=0.4)
            dyn.append(d)
            if k % 3 == j % 3:
                c.G.emit(atm('body', 'core'), (0, 0.3, 0), 0.4, 0.3, 0.1, YEL, TOX_F, kind=0)
        if c.want():
            img = c.render(eye, tgt, Creatures.join(dyn), extra=np.concatenate(extra) if extra else None, t=t, fov=58,
                           shake=shake)
            img = caption(img, 'scar', 'GLOWMAW STALKER  ·  SLUDGE BLOATER  ·  SCRAP WALKER  ·  FISSION MITE', fade(t, 0.3, 5.5), size=26)
            c.out(img)
        else:
            c.out(None)


def scar_storm(c, dur=5.5):
    st = c.st
    gs = [g for g in st.spots('geysers') if 100 <= g[0] <= 156 and -112 <= g[2] <= -60]
    gs = sorted(gs, key=lambda g: g[0])[:3] or [np.array([128.0, 47.0, -86.0])]
    mid = np.mean(gs, axis=0)
    ERUPT = [1.2, 2.4, 3.3]
    for k in frames(dur):
        t = k * DT
        a = math.radians(160 + 30 * t / dur)
        eye = mid + (math.sin(a) * 22, 7.0 - 1.5 * t / dur, math.cos(a) * 22)
        tgt = mid + (0, 4.0, 0)
        sk = ss((t - 1.6) / 2.4)
        extra = []
        for g, te in zip(gs, ERUPT):
            q = (t - te) / 1.8
            if -0.9 <= q < 0:
                geyser_fx(c, g, q)
            elif 0 <= q < 1:
                w = geyser_fx(c, g, q)
                if w is not None:
                    extra.append(w)
        rain(c, eye, sk)
        if c.want():
            img = c.render(eye, tgt, None, extra=np.concatenate(extra) if extra else None, env=storm_env(sk), t=t, fov=62)
            img = caption(img, 'scar', 'GLOWING GEYSERS  ·  ACID STORMS', fade(t, 0.3, 5.0))
            if 1.4 < t < 3.6:
                img = card(img, 'scar', '', 'An acid storm is rolling in - get under a roof', fade(t, 1.5, 3.4), y=0.62, size=10,
                           sub_size=28)
            if t >= 3.4:
                img = actionbar(img, rad_text(min(30 + (t - 3.4) * 6, 42), 'acid rain'), 1.0)
            c.out(img)
        else:
            c.out(None)


def scar_end(c, dur=3.5):
    for k in frames(dur):
        t = k * DT
        eye = np.array([30.0 + 10 * t / dur, 150.0 - 6 * t / dur, 150.0 - 10 * t / dur])
        tgt = np.array([170.0, 60.0, -90.0])
        motes(c, (352, 0, -160), 7, 50, 140, n=4, col=(1.2, 2.0, 0.6, 0.9), colf=TOX_F, size=0.6, rise=4.0, life=2.5)
        if c.want():
            img = c.render(eye, tgt, None, t=t, fov=58)
            img = card(img, 'scar', 'GLOWSCAR WASTES', 'Last Light  ·  the Reactor Spire  ·  the Iron Behemoth  ·  rads, acid storms and geysers',
                       fade(t, 0.3, 9.0), y=0.30, size=96, sub_size=28)
            c.out(img)
        else:
            c.out(None)


SCAR_SHOTS = [('town', 7.0, scar_town), ('rads', 5.5, scar_rads), ('spire', 6.5, scar_spire), ('creatures', 6.0, scar_creatures),
              ('storm', 5.5, scar_storm), ('end', 3.5, scar_end)]
SHOTS = {'tide': TIDE_SHOTS, 'scar': SCAR_SHOTS}


# ===================================================================== sound (the add-on's own .ogg files)
def sound_events(realm):
    """(time, sound, gain, loop-until, rate) over the whole tour"""
    T, t0 = {}, 0.0
    for n, d, _ in SHOTS[realm]:
        T[n] = t0
        t0 += d
    total = t0
    if realm == 'tide':
        ev = [(0.0, 'sea_ambient', 0.6, total)]
        ev += [(T['brine'] + 1.0, 'cw_bell', 0.6, None, 1.0), (T['brine'] + 3.2, 'cw_bell', 0.5, None, 0.9)]
        ev += [(T['westrun'] + 0.1, 'cw_wave', 0.45, None, 1.2), (T['westrun'] + 0.4, 'glide_wind', 0.5),
               (T['westrun'] + 2.8, 'cw_wave', 0.35, None, 1.3)]
        ev += [(T['spire'] + 0.2, 'tide_portal', 0.45, None, 0.8), (T['spire'] + 1.5, 'glide_wind', 0.4, None, 0.85),
               (T['spire'] + 3.6, 'portal_ambient', 0.35)]
        R = T['reef']
        ev += [(R + 1.1, 'cw_growl', 0.35, None, 1.4), (R + 2.0, 'tide_slam', 0.9), (R + 2.02, 'stomp', 0.5, None, 1.2),
               (R + 3.65, 'rift_zap', 0.6, None, 1.3), (R + 3.85, 'vx_arc', 0.4, None, 1.2), (R + 3.4, 'cw_bite', 0.35, None, 1.6)]
        Wt = T['whirl']
        ev += [(Wt, 'cw_vent', 0.45, Wt + 4.4, 0.7), (Wt + 0.2, 'cw_wave', 0.4, None, 0.8), (Wt + 3.0, 'vx_gust', 0.6),
               (Wt + 3.0, 'cw_wave', 0.6, None, 1.1)]
        ev += [(T['end'] + 0.3, 'cw_bell', 0.5, None, 0.8)]
    else:
        ev = [(0.0, 'scar_ambient', 0.7, total)]
        ev += [(T['town'] + 0.8, 'quake', 0.15, None, 0.6), (T['town'] + 3.0, 'staff_cast', 0.2, None, 0.6)]
        Rt = T['rads']
        for j in range(26):     # the geiger: faster as the meter climbs
            tt = 0.9 + j * max(0.12, 0.42 - j * 0.013)
            if tt < 5.4:
                ev.append((Rt + tt, 'vx_arc', 0.12, None, 2.2))
        ev += [(Rt + 4.6, 'sk_growl', 0.2, None, 1.5)]
        ev += [(T['spire'] + 0.2, 'sk_pulse', 0.5, None, 0.7), (T['spire'] + 2.5, 'quake', 0.3, None, 0.7),
               (T['spire'] + 4.0, 'sk_breath_loop', 0.3, T['spire'] + 6.4, 0.8)]
        C = T['creatures']
        ev += [(C + 0.5, 'beam_charge', 0.3, None, 1.6)]
        for tr in (0.8, 1.0, 1.2):
            ev.append((C + 0.5 + tr, 'lance_shot', 0.55, None, 1.3))
        ev += [(C + 1.2, 'py_charge', 0.3, None, 1.6), (C + 2.2, 'sk_growl', 0.5, None, 1.3), (C + 2.8, 'slash', 0.5),
               (C + 3.65, 'fission_blast', 0.7, None, 1.2), (C + 3.65, 'py_spit', 0.5), (C + 1.0, 'pet_chirp2', 0.25, None, 0.6)]
        S = T['storm']
        for te in (1.2, 2.4, 3.3):
            ev += [(S + te - 0.9, 'cw_vent', 0.3, None, 1.2), (S + te, 'py_geyser', 0.7)]
        ev += [(S + 1.6, 'quake', 0.3, None, 0.5), (S + 2.2, 'glide_wind', 0.5, S + 5.5, 0.7), (S + 2.4, 'cw_vent', 0.25, S + 5.5, 1.6)]
        ev += [(T['end'] + 0.3, 'sk_pulse', 0.4, None, 0.6)]
    return ev, total


def soundtrack(realm, path):
    import make_trailer as MT
    ev, total = sound_events(realm)
    a = MT.mix_segment(int(round(total * FPS)), ev)
    SR = MT.SR
    env = np.ones(len(a), np.float32)
    f = int(0.6 * SR)
    env[:f] = np.linspace(0, 1, f)
    env[-f:] *= np.linspace(1, 0, f)
    a = np.tanh(a * env[:, None] * 1.1) * 0.92
    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((a * 32767).astype(np.int16).tobytes())
    return path


def encode(realm):
    n = int(sum(round(d * FPS) for _, d, _ in SHOTS[realm]))
    fr = sorted(glob.glob(os.path.join(OUT, f'{realm}_*.png')))
    if len(fr) != n:
        raise SystemExit(f'{realm}: {len(fr)} frames, expected {n}')
    wav = soundtrack(realm, os.path.join(OUT, f'{realm}.wav'))
    out = os.path.join(P.PREVIEW, f'realm_{realm}_v4.mp4')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', str(FPS), '-i', os.path.join(OUT, f'{realm}_%05d.png'),
                    '-i', wav, '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-maxrate', '6M', '-bufsize', '12M', '-pix_fmt', 'yuv420p', '-profile:v', 'high',
                    '-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-ar', '44100', '-movflags', '+faststart', '-shortest', out],
                   check=True)
    return out


def tour(realm, only=None):
    os.makedirs(OUT, exist_ok=True)
    if only is None:
        for f in glob.glob(os.path.join(OUT, f'{realm}_*.png')):
            os.remove(f)
    st = TideStage() if realm == 'tide' else ScarStage()
    c = Tour(realm, st, only)
    for name, dur, fn in SHOTS[realm]:
        t0 = time.time()
        fn(c, dur)
        print(f'{realm} {name}: {int(round(dur * FPS))} frames in {time.time() - t0:.0f}s', flush=True)
    return c.i


# ===================================================================== stills
def _still(realm, shots):
    st = TideStage(1920, 1080) if realm == 'tide' else ScarStage(1920, 1080)
    out = []
    for fn, eye, tgt, title, sub, fx in shots:
        c = Tour(realm, st)
        for k in range(45):      # let the particles fill in
            fx(c)
            c.G.step(DT)
            if c.S is not None:
                c.S.step(DT)
        img = c.render(eye, tgt, None, t=1.5, fov=58)
        img = card(img, realm, title, sub, 1.0, y=0.17, size=76, sub_size=22)
        path = os.path.join(P.PREVIEW, fn)
        Image.fromarray(img).save(path)
        out.append(path)
    return out


def stills_tide():
    def town(c):
        motes(c, (0, 0, -32), 90, 63, 72, n=4)
        current_fx(c, WESTRUN, n=10)

    def spire(c):
        motes(c, (-320, 0, -96), 46, 62, 150, n=6, col=(1.2, 1.9, 1.9, 0.8), colf=(0.4, 0.2, 0.8, 0.0), size=0.35, rise=1.4, life=3.0)
        motes(c, (-320, 0, -18), 26, 66, 74, n=2)
    return _still('tide', [
        ('realm_tide_v4.png', (96, 104, 92), (-24, 62, -40), 'BRINEWATCH',
         'Harbour town of the Tidewake Sea: four islands, a boatyard, a chapel and a beacon', town),
        ('realm_tide_spire_v4.png', (-206, 98, 40), (-326, 92, -84), 'THE CORALSPIRE  &  THE DROWNED ARMADA',
         'A coral-and-prismarine spire city, the flagship with its treasure hold and its escort', spire)])


def stills_scar():
    def town(c):
        motes(c, (0, 0, -32), 80, 48, 56, n=3, col=EMBER, colf=EMBER_F, size=0.18, rise=1.0, kind=1)
        motes(c, (0, 0, -32), 110, 47, 60, n=2, col=TOX, colf=TOX_F, size=0.3, rise=0.4, life=3.0)

    def spire(c):
        motes(c, (352, 0, -160), 7, 50, 140, n=8, col=(1.2, 2.0, 0.6, 0.9), colf=TOX_F, size=0.5, rise=4.0, life=2.5)
        for h in c.st.spots('hot'):
            hot_fx(c, h, 5.0, 3)
    return _still('scar', [
        ('realm_scar_v4.png', (98, 100, 88), (-16, 46, -40), 'LAST LIGHT',
         'Walled settlement of the Glowscar Wastes: four wards, gatehouses, watchtowers and a clinic', town),
        ('realm_scar_spire_v4.png', (178, 96, 40), (318, 84, -150), 'THE REACTOR SPIRE  &  THE IRON BEHEMOTH',
         'A ruined reactor district round a still-hot core, and the crashed land-crawler with its cargo hold', spire)])


LINEUP = {'tide': [('reef_clacker', 'Reef Clacker', 'guard', 0.3), ('lantern_eel', 'Lantern Eel', 'zap', 0.5),
                   ('tide_sentinel', 'Tide Sentinel', None, 0), ('gale_ray', 'Gale Ray', None, 0)],
          'scar': [('fission_mite', 'Fission Mite', 'attack', 0.15), ('glowmaw_stalker', 'Glowmaw Stalker', None, 0),
                   ('sludge_bloater', 'Sludge Bloater', 'inflate', 1.2), ('scrap_walker', 'Scrap Walker', None, 0)]}


def stills_mobs():
    """the eight creatures on their realms' floors, in a row each, with their names"""
    rows = []
    for realm in ('tide', 'scar'):
        L = RL.Look(realm, 1920, 600)
        L.env.update(fog_near=80, fog_far=300, vignette=0.25)
        dyn, xs = [], []
        x = -6.2
        for n, label, anim, at in LINEUP[realm]:
            w = {'reef_clacker': 2.4, 'lantern_eel': 3.0, 'tide_sentinel': 2.4, 'gale_ray': 3.6, 'fission_mite': 1.4,
                 'glowmaw_stalker': 2.8, 'sludge_bloater': 2.2, 'scrap_walker': 2.4}[n]
            x += w / 2
            y = 0.9 if n == 'gale_ray' else (0.35 if n == 'lantern_eel' else 0.0)
            d, _ = L.at.mesh(n, [(anim, at)] if anim else [], (x, y, 0), 232.0, 1.0)
            dyn.append(d)
            xs.append((x, label))
            x += w / 2 + 1.1
        mid = (xs[0][0] + xs[-1][0]) / 2
        eye, tgt = (mid + 0.8, 2.3, 8.6), (mid, 0.85, 0)
        img = Image.fromarray(L.R.render(eye, tgt, np.concatenate(dyn), L.env, fov=40, t=1.0))
        d = ImageDraw.Draw(img)
        fs = CV._font(P.FONT_SUB, 30, 800)
        V = _viewproj(eye, tgt, 40, img.size)
        for x, label in xs:
            u, v = V((x, -0.15, 0.9))
            tw = d.textlength(label, font=fs)
            d.text((u - tw / 2 + 2, v + 2), label, font=fs, fill=(0, 0, 0))
            d.text((u - tw / 2, v), label, font=fs, fill=LOOK[realm]['sub'])
        img = card(img, realm, 'TIDEWAKE SEA' if realm == 'tide' else 'GLOWSCAR WASTES', None, 1.0, y=0.15, size=44)
        rows.append(Image.fromarray(img) if isinstance(img, np.ndarray) else img)
    S = Image.new('RGB', (1920, 1200))
    S.paste(rows[0], (0, 0))
    S.paste(rows[1], (0, 600))
    path = os.path.join(P.PREVIEW, 'mobs_tide_scar.png')
    S.save(path)
    return [path]


def _viewproj(eye, tgt, fov, size):
    eye, tgt = np.asarray(eye, float), np.asarray(tgt, float)
    f = tgt - eye
    f /= np.linalg.norm(f)
    r = np.cross(f, (0, 1, 0))
    r /= np.linalg.norm(r)
    u = np.cross(r, f)
    t = math.tan(math.radians(fov) / 2)
    Wd, Hd = size

    def proj(p):
        q = np.asarray(p, float) - eye
        z = q @ f
        return Wd / 2 + (q @ r) / (z * t * Wd / Hd) * Wd / 2, Hd / 2 - (q @ u) / (z * t) * Hd / 2
    return proj


MECH = [('tide', 'westrun', 3.2), ('tide', 'whirl', 3.4), ('scar', 'rads', 4.6), ('scar', 'storm', 3.8)]


def stills_mech():
    """four tour frames, one per hazard (render the tours first)"""
    S = Image.new('RGB', (1920, 1080))
    for i, (realm, shot, tt) in enumerate(MECH):
        t0 = 0.0
        for n, d, _ in SHOTS[realm]:
            if n == shot:
                break
            t0 += round(d * FPS) / FPS
        f = os.path.join(OUT, f'{realm}_{int(round((t0 + tt) * FPS)):05d}.png')
        im = Image.open(f).resize((960, 540), Image.LANCZOS)
        S.paste(im, ((i % 2) * 960, (i // 2) * 540))
    path = os.path.join(P.PREVIEW, 'realm_mechanics_v4.png')
    S.save(path)
    return [path]


STILLS = {'tide': stills_tide, 'scar': stills_scar, 'mobs': stills_mobs, 'mech': stills_mech}


if __name__ == '__main__':
    a = sys.argv[1:] or ['tide', 'scar']
    only = os.environ.get('ONLY')
    only = {int(x) for x in only.split(',')} if only else None
    if a[0] == 'stills':
        for k in a[1:] or ['tide', 'scar', 'mobs']:
            for pth in STILLS[k]():
                print(pth, flush=True)
    elif a[0] == 'encode':
        for r in a[1:]:
            print(encode(r))
    else:
        for r in a:
            n = tour(r, only)
            if only is None:
                print(encode(r))
            else:
                print(f'{r}: {n} frames stepped, {len(only)} drawn')
