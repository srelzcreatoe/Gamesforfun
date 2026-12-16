"""Previews of THE SOULSPIRE EXPANSE and THE WITHER LORD, rendered from what the pack ships: the realm's structures
(soul_world.py) with their block textures, the Lord's model, stage textures and animations (wl_model / wl_paint /
wl_anims), his effect models (gen_witherlord.fx_model: skulls, rings, pillars, flares, the eclipse, sigils), the
realm's creatures (soul_mobs.py), the armour (wl_gear_models.py) and the pack's own sounds. Layered particles stand
in for the wl_* / soul_* particle effects; vanilla blocks are painted look-alikes (the game draws its own), and the
legion's wither skeletons are a plain vanilla-shaped stand-in (the game uses the vanilla mob).

  python3 wl_video.py                    -> every still and the video
  python3 wl_video.py hero realm armor   -> preview/witherlord_hero.png, realm_soulspire.png, witherlord_armor.png
  python3 wl_video.py video              -> preview/witherlord_preview.mp4 (about 43 s, with the pack's sounds)
  STEP=6 python3 wl_video.py video       -> a quick look: every 6th frame of each shot, no mp4
  ONLY=v4,v7 STEP=6 ...                  -> a quick look at some shots
  python3 wl_video.py test               -> preview/dev/wl_cams.png (camera checks)"""
import os, sys, math, random, shutil, subprocess, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
import scene, realm3_shots as R3
import soul_world as SW, soul_blocks as SB, soul_mobs as SM
import wl_paint, wl_anims as WA, wl_gear_models as WG, gen_witherlord as GW
from wl_look import WL, env_soul
from geo import Model, bone_matrices, model_quads
from molang import pose_from_anims
from render import Renderer, model_mesh, world_matrix

W, H, FPS = 1280, 720, 30
DT = 1 / FPS
STEP = int(os.environ.get('STEP', '1'))
ONLY = [s for s in os.environ.get('ONLY', '').split(',') if s]
FRAMES = os.path.join(P.PREVIEW, 'frames_wl')
rng = np.random.default_rng(11)

# ---------------------------------------------------------------- the realm's blocks in realm3_shots' block renderer
R3.SEE |= {'soulfall', 'soul_portal', 'ash_mist_cloud', 'purple_stained_glass'}
R3.SKIP |= {'chain', 'dark_oak_fence', 'crimson_fence'}
SOULC = (0.45, 1.5, 1.9)
R3.LIGHTS.update({'soul_lantern': SOULC, 'soul_torch': SOULC, 'soul_fire': SOULC, 'soul_campfire': SOULC})
R3.GLOW.update({'soul_ember_ore': 0.3, 'chiseled_soulspire': 0.12, 'soul_well_top': 0.75, 'soul_well_side': 0.35,
                'soulfall': 0.8, 'soul_portal': 0.75, 'shroomlight': 0.65})
R3.VAN.update({
    'black_wool': ((26, 24, 30), 0.08, None, 0.0, None), 'gray_wool': ((70, 72, 76), 0.08, None, 0.0, None),
    'dark_oak_planks': ((64, 44, 26), 0.12, (42, 28, 16), 0.15, 'stripe'),
    'soul_soil': ((74, 58, 46), 0.2, (52, 40, 30), 0.25, None),
    'nether_wart_block': ((116, 18, 20), 0.2, (80, 10, 12), 0.25, None),
    'bone_block': ((222, 216, 190), 0.06, (190, 184, 160), 0.15, 'frame'),
    'polished_blackstone': ((54, 48, 58), 0.08, None, 0.0, 'frame'),
})
_face0 = R3.face_tex


def face_tex(name, face):
    spec = SB.BLOCKS.get(name)
    if spec is None:
        return _face0(name, face)
    t = spec['tex']
    if isinstance(t, str):
        return t
    return t.get(face, t['*']) if face in ('up', 'down') else t['*']


R3.face_tex = face_tex

# lib.js SITES (soulArrival, soulCauseway.tiles, soulGalleon, soulVillage, soulTown.tiles, soulThrone.tiles)
SITES = [('soul_arrival', (-24, 52, -24)), ('soul_causeway_0', (-16, 52, 24)), ('soul_causeway_1', (-32, 52, 88)),
         ('soul_causeway_2', (-16, 52, 152)), ('soul_galleon', (32, 60, 90)), ('soul_village', (-96, 52, 88)),
         ('soul_town_w', (-64, 52, 216)), ('soul_town_e', (0, 52, 216)), ('soul_throne_nw', (-64, 52, 280)),
         ('soul_throne_ne', (0, 52, 280)), ('soul_throne_sw', (-64, 52, 344)), ('soul_throne_se', (0, 52, 344))]
HALL = [s for s, _ in SITES if s.startswith('soul_throne')] + ['soul_town_w', 'soul_town_e']
# where the previews set a few scatter isles (realm.js places them at random round explorers in the game)
DECOR = [('soul_isle_2', (96, 58, 20)), ('soul_isle_1', (-170, 64, 40)), ('soul_isle_0', (120, 82, 200)),
         ('soul_isle_3', (-160, 92, 230)), ('soul_isle_1', (150, 70, 330)), ('soul_isle_2', (-150, 100, 380)),
         ('soul_cloud_1', (40, 128, 150)), ('soul_cloud_0', (-110, 134, 250)), ('soul_cloud_1', (90, 122, 400)),
         ('soul_isle_3', (-110, 60, -80)), ('soul_isle_0', (110, 74, -60)), ('soul_cloud_0', (-40, 124, 60))]
CENTER = np.array([0.5, 100.0, 344.5])
THRONE = np.array([0.5, 102.0, 380.5])
HALL_WELLS = [CENTER + np.array([dx, 0.0, dz]) for dx, dz in SW.WELL_POS]
_WORLD = {}


def world():
    if not _WORLD:
        _WORLD['S'], _WORLD['M'] = SW.build()
    return _WORLD['S'], _WORLD['M']


# ---------------------------------------------------------------- the creatures, the Lord and his effects
def skeleton():
    """a stand-in shaped like the vanilla wither skeleton (the legion summons the vanilla mob)"""
    M = Model('geometry.preview.wither_skeleton')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 24, 0))
    b.box((-4, 12, -2), (8, 12, 4), 'blackbone')
    h = M.bone('head', 'body', (0, 24, 0))
    h.box((-4, 24, -4), (8, 8, 8), 'blackbone')
    h.box((-3, 27, -4.5), (2, 1, 0.5), 'eye')
    h.box((1, 27, -4.5), (2, 1, 0.5), 'eye')
    for nm, sx in (('rightArm', -1), ('leftArm', 1)):
        a = M.bone(nm, 'body', (sx * 5, 22, 0))
        a.box((sx * 5 - 1, 12, -1), (2, 12, 2), 'blackbone')
    M.bones['rightArm'].box((-6, 10, -9), (1, 1, 10), 'iron')                # a stone sword held out
    for nm, sx in (('rightLeg', -1), ('leftLeg', 1)):
        lg = M.bone(nm, 'root', (sx * 2, 12, 0))
        lg.box((sx * 2 - 1, 0, -1), (2, 12, 2), 'blackbone')
    M.pack(width=64, pad=1)
    return M


FXB = {'skull': ('skull', 'skull_tail'), 'ring': ('ring',), 'pillar': ('pillar',), 'flare': ('flare',),
       'eclipse': ('eclipse', 'corona'), 'sigil': ('sigil',)}
_ENTS = {}


def ents_data():
    """built once: models, animations and one texture atlas for everything drawn on slot 0 (glow = 1 - alpha)"""
    if _ENTS:
        return _ENTS
    E = _ENTS
    E['wl'] = WL(anims=True)
    tex = dict(E['wl'].tex)
    tex[0] = wl_paint.dead(tex[1])                          # the cold skin he waits in (witherlord_stage0)
    items = [(f'wl{k}', im) for k, im in tex.items()]
    E['fxm'] = GW.fx_model()
    E['fxa'] = {k.rsplit('.', 1)[-1]: v for k, v in GW.fx_anims()['animations'].items()}
    items.append(('fx', wl_paint.paint(E['fxm'], stage=3, glow=0.0)))
    E['mobs'] = {}
    for key, fn in SM.BUILDERS.items():
        M = fn()
        M.pack(width=64, pad=1)
        E['mobs'][key] = (M, {n: {'loop': True, 'bones': b} for n, b in SM.anims(key).items()})
        items.append((key, wl_paint.paint(M, stage=1, glow=70.0)))
    E['wsk'] = skeleton()
    items.append(('wsk', wl_paint.paint(E['wsk'], stage=1, glow=70.0)))
    E['arm'] = WG.models()
    E['arm_tex'] = WG.textures(E['arm'])
    items.append(('arm', E['arm_tex'][1]))
    core, _ = GW.beam_textures()
    items.append(('beam', core))
    AW = sum(im.size[0] for _, im in items)
    AH = max(im.size[1] for _, im in items)
    atlas = Image.new('RGBA', (AW, AH), (0, 0, 0, 0))
    E['uv'] = {}
    x = 0
    for k, im in items:
        atlas.paste(im, (x, 0))
        E['uv'][k] = (x, im.size[0], im.size[1])
        x += im.size[0]
    E['atlas'], E['AW'], E['AH'] = atlas, AW, AH
    E['man'], E['man_tex'] = scene.mannequin()
    P_, UV, N, META = model_quads(E['man'], bone_matrices(E['man'], {}))
    E['man_fwd'] = next(n / np.linalg.norm(n) for (c, f), n in zip(META, N) if c.mat == 'skin_head' and f == 'north')
    return E


class Stage:
    """a renderer with some of the realm's structures loaded, the light points and the entity atlas"""

    def __init__(self, w=W, h=H, sites=None, decor=DECOR):
        self.R = Renderer(w, h)
        S, M = world()
        self.blocks, self.lights = {}, []
        for name, o in SITES:
            if sites is None or name in sites:
                self._add(S[name].b.items(), o)
        for name, o in decor:
            self._add(S[name].b.items(), o)
        names = {R3.face_tex(n, f) for n in set(self.blocks.values()) for _, f in R3.FACES}
        (op, em, tr), self.idx = R3.atlases(names)
        self.R.load_texture(1, op)
        self.R.load_texture(3, em)
        self.R.load_texture(4, tr)
        solid, see = R3.voxel_meshes(self.blocks, self.idx)
        if solid is not None:
            self.R.add_static(solid)
        if see is not None:
            self.R.add_translucent(see)
        self.E = ents_data()
        self.R.load_texture(0, self.E['atlas'])
        self.R.load_texture(2, self.E['man_tex'])

    def _add(self, items, o):
        ox, oy, oz = o
        for (x, y, z), b in items:
            n = R3.bname(b)
            if n in R3.SKIP:
                continue
            if n in R3.LIGHTS:
                self.lights.append(((x + ox + 0.5, y + oy + 0.5, z + oz + 0.5), R3.LIGHTS[n], n))
                continue
            self.blocks[(x + ox, y + oy, z + oz)] = n

    def ground(self, x, z, y0=140):
        for y in range(int(y0), -64, -1):
            n = self.blocks.get((int(math.floor(x)), y, int(math.floor(z))))
            if n is not None and n not in R3.SEE:
                return y + 1
        return 0

    def visible(self, eye, p):
        e, q = np.array(eye, float), np.array(p, float)
        for u in np.linspace(0.02, 0.97, 300):
            r = e + (q - e) * u
            n = self.blocks.get((math.floor(r[0]), math.floor(r[1]), math.floor(r[2])))
            if n is not None and n not in R3.SEE:
                return False
        return True

    # --- entity meshes (all on slot 0, their UVs moved into the atlas)
    def _remap(self, mesh, key, M):
        x0, _, _ = self.E['uv'][key]
        mesh[:, 6] = (mesh[:, 6] * M.tex_w + x0) / self.E['AW']
        mesh[:, 7] = mesh[:, 7] * M.tex_h / self.E['AH']
        return mesh

    def lord(self, lst, pos, yaw, lt, stage=1, still=False):
        wl = self.E['wl']
        dyn, at = wl.mesh(lst, pos, yaw, lt, still=still, tex_id=0)
        return self._remap(dyn, f'wl{stage}', wl.M), at

    def mob(self, key, pos, yaw, t, acts=(), moving=0.0, look=(0, 0), attack=None):
        M, A = self.E['mobs'][key]
        lst = [(A['idle'], t)] + ([(A['walk'], t)] if moving and 'walk' in A else [])
        lst += [(A[n], t) for n in acts if n in A]
        if attack is not None and 'attack' in A:
            lst.append((A['attack'], t))
        if 'look' in A:
            lst.append((A['look'], t))
        ctx = {'Q': {'life_time': t, 'target_x_rotation': look[0], 'target_y_rotation': look[1],
                     'modified_distance_moved': t * 4.0 * moving, 'modified_move_speed': moving},
               'V': {'attack_time': attack or 0.0}}
        mesh = model_mesh(M, bone_matrices(M, pose_from_anims(lst, ctx)), world_matrix(np.array(pos, float), yaw, 1 / 16), 0)
        return self._remap(mesh, key, M)

    def skel(self, pos, yaw, rise=1.0, t=0.0):
        M = self.E['wsk']
        sw = math.sin(t * 7)
        pose = {'rightArm': {'rot': (-80 + 6 * sw, 0, 0)}, 'leftArm': {'rot': (-70 - 6 * sw, 0, 0)},
                'head': {'rot': (-10 * (1 - rise), 0, 0)}, 'body': {'rot': (25 * (1 - rise), 0, 0)}}
        return self._remap(model_mesh(M, bone_matrices(M, pose), world_matrix(np.array(pos, float), yaw, 1.2 / 16), 0),
                           'wsk', M)

    def fx(self, kind, pos, yaw, lt):
        M = self.E['fxm']
        pose = pose_from_anims([(self.E['fxa'][kind], lt)], {'Q': {'life_time': lt}})
        hidden = [b for b in M.order if b not in FXB[kind]]
        mesh = model_mesh(M, bone_matrices(M, pose), world_matrix(np.array(pos, float), yaw, 1 / 16), 0, hidden)
        return self._remap(mesh, 'fx', M) if len(mesh) else None

    def man(self, pos, face_dir, pose=None, armor=False, pitch=0.0):
        """the player stand-in (mannequin, slot 2), optionally in the Wither Lord armour (slot 0)"""
        E = self.E
        fwd = E['man_fwd']
        yaw = math.degrees(math.atan2(face_dir[0], face_dir[2]) - math.atan2(fwd[0], fwd[2]))
        Wm = world_matrix(np.array(pos, float), yaw, 0.9375 / 16)
        pose = pose or {}
        out = [model_mesh(E['man'], bone_matrices(E['man'], pose), Wm, 2)]
        if armor:
            for k, m in E['arm'].items():
                out.append(self._remap(model_mesh(m, bone_matrices(m, pose), Wm, 0), 'arm', m))
        return out

    def beam(self, a, b, w):
        """the soul beam's white-hot core: a long box from a to b (its haze is drawn with particles)"""
        a, b = np.array(a, float), np.array(b, float)
        d = b - a
        L = np.linalg.norm(d)
        if L < 0.1:
            return None
        f = d / L
        up = np.array([0.0, 1.0, 0.0]) if abs(f[1]) < 0.95 else np.array([1.0, 0.0, 0.0])
        r = np.cross(f, up)
        r /= np.linalg.norm(r)
        u = np.cross(r, f)
        x0, tw, th = self.E['uv']['beam']
        u0, u1, v1 = x0 / self.E['AW'], (x0 + tw) / self.E['AW'], th / self.E['AH']
        rows = []
        hw = w / 2
        for n, t in ((r, u), (-r, u), (u, r), (-u, r)):
            c = [a + (n + t) * hw, b + (n + t) * hw, b + (n - t) * hw, a + (n - t) * hw]
            uv = [(u0, 0), (u0, v1), (u1, v1), (u1, 0)]
            for i in (0, 1, 2, 0, 2, 3):
                rows.append(list(c[i]) + list(n) + list(uv[i]) + [0.0])
        return np.array(rows, 'f4')

    def render(self, eye, tgt, meshes, env, Pt=None, fov=55, t=0.0, flash=0.0, shake=0.0):
        meshes = [m for m in meshes if m is not None and len(m)]
        dyn = np.concatenate(meshes) if meshes else None
        if shake:
            j = np.array([math.sin(t * 61.0), math.sin(t * 47.0 + 1.3), math.sin(t * 53.0 + 2.1)]) * shake
            eye, tgt = np.array(eye, float) + j, np.array(tgt, float) + j * 0.6
        return self.R.render(tuple(eye), tuple(tgt), dyn, env, particles=Pt.array() if Pt else None, fov=fov, t=t,
                             flash=flash)


# ---------------------------------------------------------------- looks
def env_realm(**k):
    e = env_soul()
    e.update(fog_near=130, fog_far=560, shadow_radius=150, clouds=0.45, glow_gain=1.7)
    e.update(k)
    return e


def env_hall(**k):
    e = env_soul()
    e.update(fog_near=70, fog_far=300, shadow_radius=70, glow_gain=1.9, plight_col=(0.25, 0.9, 1.0), plight_rad=26)
    e.update(k)
    return e


def env_eclipse(k, plight=None):
    """the eclipse: k 0 (the hall's own light) .. 1 (the black sun overhead)"""
    e = env_hall()
    m = lambda key, f: tuple(np.array(e[key]) * (1 - f * k))
    e.update(sky_top=m('sky_top', 0.9), sky_hor=m('sky_hor', 0.85), sky_bot=m('sky_bot', 0.85), sun_col=m('sun_col', 0.85),
             amb_top=m('amb_top', 0.55), amb_bot=m('amb_bot', 0.4), fog_col=m('fog_col', 0.75), sun_disc=m('sun_disc', 1.0),
             clouds=e['clouds'] * (1 - 0.6 * k), stars=0.15 + 0.6 * k, glow_gain=1.9 + 0.6 * k)
    if plight is not None:
        e.update(plight=tuple(plight))
    return e


CAP = dict(glow=(60, 220, 210), fill=(226, 255, 250), sub_col=(206, 238, 236))
SOUL, PALE, DEEP = (0.45, 1.8, 1.9, 1.0), (1.5, 2.2, 2.2, 1.0), (0.12, 0.6, 0.7, 1.0)
VIOL, MISTC, GOLD = (0.9, 0.35, 1.5, 1.0), (0.05, 0.035, 0.07, 0.8), (2.0, 1.5, 0.5, 1.0)
ASHC, XP = (0.3, 0.33, 0.34, 0.8), (1.0, 2.0, 0.3, 1.0)


def caption(img, title, sub, a=1.0, y=0.86, size=70):
    return R3.caption(img, title, sub, a, y=y, size=size, **CAP)


def tag(img, text, a=1.0):
    """a small stage tag in the top-left corner"""
    if a <= 0 or not text:
        return img
    im = Image.fromarray(img)
    d = ImageDraw.Draw(im, 'RGBA')
    f = ImageFont.truetype(P.FONT_TITLE, int(30 * im.size[0] / 1280))
    x, y = int(28 * im.size[0] / 1280), int(22 * im.size[0] / 1280)
    d.text((x + 2, y + 2), text, font=f, fill=(0, 0, 0, int(170 * a)))
    d.text((x, y), text, font=f, fill=(150, 240, 232, int(255 * a)))
    return np.asarray(im)


# ---------------------------------------------------------------- layered effects (stand-ins for wl_* / soul_*)
def lamp_glow(Pt, st, near=None, r=200, life=0.55, scale=1.0):
    for (p, col, n) in st.lights:
        if near is not None and not 7 < math.dist(p, near) < r:      # (none right in the lens)
            continue
        Pt.emit(p, (0, 0, 0), life, 1.0 * scale, 1.0 * scale, col + (0.5,), col + (0.5,), kind=0)
        if n in ('soul_fire', 'soul_campfire'):
            Pt.emit(p, (0, 1.6, 0), 0.9, 0.3, 0.08, SOUL, SOUL[:3] + (0,), kind=1, n=2, spread=0.35, vspread=0.3)


def motes(Pt, c, r, n, col=SOUL, up=0.6, y_span=10, kind=1, size=(0.22, 0.08), life=3.0):
    for _ in range(n):
        a, d = rng.random() * 6.283, r * math.sqrt(rng.random())
        p = (c[0] + math.cos(a) * d, c[1] + rng.random() * y_span, c[2] + math.sin(a) * d)
        Pt.emit(p, (0, up, 0), life, size[0], size[1], col, col[:3] + (0,), kind=kind, vspread=0.15)


def ash(Pt, c, r, n, y_span=30):
    for _ in range(n):
        p = (c[0] + rng.uniform(-r, r), c[1] + rng.random() * y_span, c[2] + rng.uniform(-r, r))
        Pt.emit(p, (0.6, -0.9, 0.2), 6.0, 0.12, 0.1, ASHC, ASHC[:3] + (0.3,), kind=1, vspread=0.2)


def burst(Pt, p, col=SOUL, n=30, speed=6.0, size=0.3, life=0.8, flash=1.0):
    for _ in range(n):
        v = rng.normal(0, 1, 3)
        v = v / (np.linalg.norm(v) + 1e-6) * speed * (0.4 + rng.random())
        Pt.emit(p, tuple(v), life, size, 0.05, col, col[:3] + (0,), kind=1, grav=-6, drag=1.5)
    if flash:
        Pt.emit(p, (0, 0, 0), 0.4, 2.4 * flash, 4.4 * flash, col[:3] + (1.0,), col[:3] + (0,), kind=0)


def ring(Pt, c, r, col=SOUL, life=0.6, n=48):
    for i in range(n):
        a = i / n * 6.283
        p = (c[0] + math.cos(a) * r, c[1], c[2] + math.sin(a) * r)
        Pt.emit(p, (math.cos(a) * 9, 0.4, math.sin(a) * 9), life, 0.34, 0.1, col, col[:3] + (0,), kind=1, drag=0.8)


def column(Pt, base, top, col=SOUL, n=40, r=1.2, rings=4):
    for _ in range(n):
        a, d = rng.random() * 6.283, r * math.sqrt(rng.random())
        y = base[1] + rng.random() * (top - base[1])
        Pt.emit((base[0] + math.cos(a) * d, y, base[2] + math.sin(a) * d), (0, 3.0, 0), 1.2, 0.26, 0.08, col,
                col[:3] + (0,), kind=1)
    for k in range(rings):
        y = base[1] + (top - base[1]) * (k + rng.random()) / max(1, rings)
        Pt.emit((base[0], y, base[2]), (0, 2.0, 0), 1.0, 1.4, 2.2, col[:3] + (0.6,), col[:3] + (0,), kind=2)


def smoke(Pt, p, n=3, size=2.0):
    for _ in range(n):
        Pt.emit(p, (0, 1.4, 0), 2.5, size, size * 2.2, (0.10, 0.16, 0.17, 0.5), (0.05, 0.08, 0.08, 0.0), kind=0,
                spread=0.8, vspread=0.3)


def debris(Pt, c, n=40, r=3.0):
    for _ in range(n):
        a = rng.random() * 6.283
        v = (math.cos(a) * rng.uniform(2, 7), rng.uniform(5, 11), math.sin(a) * rng.uniform(2, 7))
        Pt.emit((c[0] + math.cos(a) * r * rng.random(), c[1] + 0.3, c[2] + math.sin(a) * r * rng.random()), v, 1.3, 0.3,
                0.25, (0.5, 0.55, 0.6, 1.0), (0.3, 0.33, 0.36, 0.0), kind=1, grav=-24)


def mist(Pt, c, r=4.0, n=1):
    for _ in range(n):
        a, d = rng.random() * 6.283, r * math.sqrt(rng.random())
        p = (c[0] + math.cos(a) * d, c[1] + 0.3 + rng.random() * 1.6, c[2] + math.sin(a) * d)
        Pt.emit(p, (rng.normal(0, 0.3), 0.15, rng.normal(0, 0.3)), 1.8, 2.2, 3.6, MISTC, MISTC[:3] + (0,), kind=0)
    Pt.emit((c[0] + rng.uniform(-r, r), c[1] + 0.2, c[2] + rng.uniform(-r, r)), (0, 0.5, 0), 1.6, 0.18, 0.06,
            VIOL, VIOL[:3] + (0,), kind=1)


def trail(Pt, p, col=SOUL):
    Pt.emit(tuple(p), (0, 0, 0), 0.45, 0.7, 0.1, col, col[:3] + (0,), kind=0)
    Pt.emit(tuple(p + rng.normal(0, 0.25, 3)), (0, 0.6, 0), 0.6, 0.2, 0.05, PALE, PALE[:3] + (0,), kind=1)


def chain_pts(a, b, n=36, sag=1.0):
    a, b = np.array(a, float), np.array(b, float)
    return [a + (b - a) * u - np.array([0, sag * 4 * u * (1 - u), 0]) for u in np.linspace(0, 1, n)]


def warm(Pt, dt=0.4, steps=4):
    for _ in range(steps):
        Pt.step(dt / steps)


def ss(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def lerp(a, b, u):
    return np.array(a, float) + (np.array(b, float) - np.array(a, float)) * u


def title_a(t, t0, t1, fade=0.4):
    return ss((t - t0) / fade) * (1 - ss((t - t1) / fade))


def yaw_to(src, dst):
    return math.degrees(math.atan2(-(dst[0] - src[0]), -(dst[2] - src[2])))


def fwd_of(yaw):
    a = math.radians(yaw)
    return np.array([-math.sin(a), 0.0, -math.cos(a)])


def save(img, name):
    path = os.path.join(P.PREVIEW, name)
    Image.fromarray(img).save(path)
    print(path, flush=True)
    return path


# ---------------------------------------------------------------- the fight's layout in the Throne Hall
B = np.array([0.5, 100.0, 352.0])          # where he fights (in front of the altar)
P0 = np.array([0.5, 100.0, 331.0])         # his prey, twenty blocks north of him
YAW = yaw_to(B, P0)


def wells_glow(Pt, st, n=2):
    for w in HALL_WELLS:
        g = st.ground(w[0], w[2], 110)
        motes(Pt, (w[0], g, w[2]), 1.4, n, SOUL, up=1.6, y_span=3)


# ================================================================================================ the video
def shots(hall, realm):
    """[(fn, dur, seg)]: fn(t, u, Pt) -> (eye, tgt, meshes, (a, title, sub), extra dict)"""
    st = hall
    E = st.E
    state = {}

    # ---- 1. the realm from the air: the arrival isle, the causeway, Lanternreach, the Citadel beyond
    def v1(t, u, Pt):
        eye = lerp((-96, 136, -84), (-58, 118, -34), ss(u))
        tgt = lerp((10, 84, 60), (0, 88, 150), ss(u))
        motes(Pt, (0, 80, 40), 70, 4, SOUL, y_span=24, up=0.4)
        ash(Pt, eye + np.array([30, -20, 40]), 50, 3)
        m = [realm.mob('soul_wisp', (14 + 4 * math.sin(t), 96, 30 + 3 * t), 160, t),
             realm.mob('soul_wisp', (-20 + 3 * math.sin(t * 1.3), 92, 70 + 2 * t), 200, t + 1)]
        return eye, tgt, m, (title_a(t, 0.5, 3.6), 'THE SOULSPIRE EXPANSE', 'a haunted sky realm  ·  soul wells  ·  wither mist  ·  the Hollow Crown\'s ruins'), {}

    # ---- 2. the Soul Galleon at its dock, the Citadel's spires, an Ashbound patrol on the causeway
    def v2(t, u, Pt):
        eye = lerp((1.6, 83.5, 161), (1.2, 83.2, 165), ss(u))
        tgt = lerp((-0.5, 85.0, 214), (-0.5, 86.5, 216), ss(u))
        motes(Pt, (0, 80, 200), 30, 4, SOUL, y_span=24, up=0.4)
        ash(Pt, (0, 82, 190), 20, 2, 16)
        m = []
        for key, x, z0, v, ph in (('ashbound', 0.5, 176.0, 1.1, 0.0), ('soul_sentinel', -2.0, 179.0, 0.9, 0.7),
                                  ('gloom_hound', 2.4, 177.0, 1.5, 1.3), ('ashbound', -1.4, 183.0, 1.0, 2.1)):
            z = z0 - v * t
            m.append(realm.mob(key, (x, realm.ground(x, z, 84), z), 0, t + ph, moving=0.8))
        m.append(realm.mob('soul_wisp', (-4.5 + math.sin(t), 87 + 0.5 * math.sin(t * 2), 192 - 0.8 * t), 10, t))
        return eye, tgt, m, (title_a(t, 0.4, 2.9), 'THE CITADEL', 'the causeway to the Hollow Crown\'s ruins  ·  its dead still keep watch'), {}

    # ---- 3. the guardian on his throne: he wakes
    def v3(t, u, Pt):
        at = max(0.0, t - 0.3)
        lst = [('dormant', t)] if t < 0.3 else [('awaken', at)]
        lit = at >= WA.AWAKEN_EYES
        dyn, A = st.lord(lst, THRONE, yaw_to(THRONE, CENTER), t, stage=1 if lit else 0)
        eye = lerp((-9, 103.5, 352), (-5, 106.5, 364), ss(u))
        tgt = lerp((0.5, 107, 380), (0.5, 110, 380), ss(u))
        flash = 0.0
        if lit and at - DT < WA.AWAKEN_EYES:
            burst(Pt, A('head', 'eyes'), PALE, n=30, speed=3, flash=0.4)
            burst(Pt, A('chest', 'heart'), SOUL, n=30, speed=4, flash=0.5)
        for i, w in enumerate(HALL_WELLS):
            tw = WA.AWAKEN_EYES + 0.3 + i * 0.25
            if at >= tw and at - DT < tw:
                g = st.ground(w[0], w[2], 110)
                column(Pt, (w[0], g, w[2]), g + 9, SOUL, n=50)
        if lit:
            motes(Pt, A('chest', 'heart'), 0.6, 2, SOUL, up=0.8, y_span=0.6)
            for loc in (('head', 'mouth'), ('shead_l', 'mouth_l'), ('shead_r', 'mouth_r')):
                motes(Pt, A(*loc), 0.2, 1, PALE, up=1.2, y_span=0.3, size=(0.16, 0.05), life=0.8)
        if at >= WA.AWAKEN_ROAR and at - DT < WA.AWAKEN_ROAR:
            g = THRONE.copy()
            ring(Pt, g + (0, 0.3, 0), 2.0, SOUL)
            burst(Pt, A('head', 'crown'), PALE, n=60, speed=8)
            for loc in (('head', 'mouth'), ('shead_l', 'mouth_l'), ('shead_r', 'mouth_r')):
                burst(Pt, A(*loc), SOUL, n=20, speed=5)
            state['roar'] = t
        meshes = [dyn]
        if 'roar' in state and t - state['roar'] < 0.6:
            meshes.append(st.fx('ring', THRONE + (0, 0.2, 0), 0, t - state['roar']))
            flash = 0.25 * (1 - (t - state['roar']) / 0.6)
        shake = 0.25 if at >= WA.AWAKEN_ROAR and at < WA.AWAKEN_ROAR + 1.2 else 0.0
        wells_glow(Pt, st, 1)
        return eye, tgt, meshes, (title_a(t, 4.1, 9.0), 'THE WITHER LORD', 'guardian of the Soulspire  ·  already on his throne the first time you come'), dict(flash=flash, shake=shake, plight=A('chest', 'heart'))

    # ---- 4. Skull Barrage: left, right, then the crowned skull (stage I: one each)
    def v4(t, u, Pt):
        at = t + 0.2
        dyn, A = st.lord([('skulls', at)], B, YAW, at, stage=1)
        sk = state.setdefault('skulls', [])
        for (bone, loc), key in ((('shead_l', 'mouth_l'), 'l'), (('shead_r', 'mouth_r'), 'r'), (('head', 'mouth'), 'c')):
            ts = WA.SKULL_AT[key]
            if at >= ts and at - DT < ts:
                p = A(bone, loc)
                aim = P0 + np.array([{'l': -2.5, 'r': 2.2, 'c': 0.3}[key], 0.0, 2.5])
                sk.append(dict(p=p.copy(), d=(aim - p) / np.linalg.norm(aim - p), t0=t, live=True))
                burst(Pt, p, SOUL, n=24, speed=4)
        meshes = [dyn]
        for s in sk:
            if not s['live']:
                continue
            s['p'] = s['p'] + s['d'] * 20 * DT
            trail(Pt, s['p'])
            if s['p'][1] <= 100.4 or np.linalg.norm(s['p'] - P0) < 1.5 or s['p'][2] < P0[2] + 1:
                s['live'] = False
                hit = np.array([s['p'][0], 100.2, s['p'][2]])
                burst(Pt, hit + (0, 0.6, 0), SOUL, n=50, speed=7)
                ring(Pt, hit, 1.2, SOUL, life=0.4, n=24)
                smoke(Pt, hit + (0, 0.5, 0), n=3)
                s['hit'] = (hit, t)
                continue
            meshes.append(st.fx('skull', s['p'], yaw_to(s['p'], s['p'] + s['d']), t - s['t0']))
        for s in sk:
            if 'hit' in s and t - s['hit'][1] < 0.45:
                meshes.append(st.fx('flare', s['hit'][0], 0, t - s['hit'][1]))
        meshes += st.man(P0 + (3.5, 0, -1.5), B - P0, {'rightArm': {'rot': (-30, 0, 0)}})
        eye = lerp((8, 103.2, 321), (6.5, 103.6, 323), ss(u))
        return eye, (0.5, 106, 346), meshes, (title_a(t, 0.1, 2.1), 'SKULL BARRAGE', 'three skulls spit wither skulls in turn  ·  more each stage, homing in III'), dict(tag='STAGE I', plight=A('head', 'mouth'))

    # ---- 5. Reaping Sweep: the scepter rakes a wide arc in front of him
    def v5(t, u, Pt):
        at = t + 0.1
        dyn, A = st.lord([('reap', at)], B, YAW, at, stage=1)
        tip, orb = A('scepter', 'tip'), A('scepter', 'orb')
        if 0.55 < at < 1.15:
            for q in np.linspace(0, 1, 4):
                p = tip + (orb - tip) * q
                Pt.emit(tuple(p), (0, 0, 0), 0.35, 0.8, 0.1, SOUL, SOUL[:3] + (0,), kind=0)
            Pt.emit(tuple(tip), (0, 0, 0), 0.5, 0.25, 0.05, PALE, PALE[:3] + (0,), kind=1, n=3, spread=0.3)
        if at >= WA.REAP_HIT and at - DT < WA.REAP_HIT:
            burst(Pt, tip, PALE, n=40, speed=6)
        eye = lerp((-19, 104.4, 337), (-18, 104.8, 340), ss(u))
        return eye, (0.5, 106.2, 347), [dyn] + st.man(P0 + (0, 0, 6), B - P0, {'leftArm': {'rot': (-20, 0, 0)}}), (title_a(t, 0.1, 1.6), 'REAPING SWEEP', 'the scepter sweeps a wide arc  ·  get behind him, or out of reach'), dict(tag='STAGE I', plight=orb)

    # ---- 6. Grave Slam: his claw drives into the floor and a shockwave ring runs out (jump it)
    def v6(t, u, Pt):
        at = t + 0.3
        dyn, A = st.lord([('slam', at)], B, YAW, at, stage=1)
        palm = A('hand_l', 'palm')
        meshes = [dyn]
        flash, shake = 0.0, 0.0
        if at >= WA.SLAM_HIT and at - DT < WA.SLAM_HIT:
            g = np.array([palm[0], 100.15, palm[2]])
            state['slam'] = (g, t)
            burst(Pt, g + (0, 0.5, 0), PALE, n=60, speed=9)
            debris(Pt, g, 60)
            smoke(Pt, g + (0, 0.5, 0), n=6, size=3)
        if 'slam' in state:
            g, ts = state['slam']
            k = t - ts
            if k < 0.65:
                meshes.append(st.fx('ring', g, 0, k))
                ring(Pt, g + (0, 0.3, 0), 1 + k * 22, SOUL, life=0.25, n=30)
            if k < 0.45:
                meshes.append(st.fx('flare', g, 0, k))
            flash = max(0.0, 0.3 * (1 - k / 0.3))
            shake = 0.35 * max(0.0, 1 - k / 0.8)
        # the prey hops the ring
        hop = 0.0
        if 'slam' in state:
            k = t - state['slam'][1]
            hop = max(0.0, 1.25 * math.sin(min(1.0, max(0.0, (k - 0.15) / 0.5)) * math.pi))
        meshes += st.man(P0 + (-4, hop, 2), B - P0, {'rightArm': {'rot': (-40 * min(1, hop), 0, 0)}, 'leftArm': {'rot': (-40 * min(1, hop), 0, 0)}})
        eye = lerp((-13, 102.0, 333), (-12, 102.6, 335), ss(u))
        return eye, (0.5, 104.8, 349), meshes, (title_a(t, 0.1, 1.9), 'GRAVE SLAM', 'a shockwave ring to jump  ·  two in II, soul pillars in III'), dict(tag='STAGE I', flash=flash, shake=shake, plight=palm)

    # ---- 7. Soulfire Beam: the crowned skull draws the light in, then the beam rakes the floor
    def v7(t, u, Pt):
        at = t + 0.4
        dyn, A = st.lord([('beam', at)], B, YAW, at, stage=1)
        mouth = A('head', 'mouth')
        meshes = [dyn]
        if at < WA.BEAM_CHARGE:
            k = at / WA.BEAM_CHARGE
            for _ in range(5):
                v = rng.normal(0, 1, 3)
                v = v / (np.linalg.norm(v) + 1e-6) * rng.uniform(4, 8)
                Pt.emit(tuple(mouth + v), tuple(-v * 2.2), 0.45, 0.3, 0.05, SOUL, PALE, kind=1)
            Pt.emit(tuple(mouth), (0, 0, 0), 0.12, 0.8 + 1.6 * k, 0.8 + 1.6 * k, PALE, PALE[:3] + (0,), kind=0)
        flash = 0.0
        if WA.BEAM_CHARGE <= at < WA.BEAM_END:
            k = (at - WA.BEAM_CHARGE) / (WA.BEAM_END - WA.BEAM_CHARGE)
            sweep = -11 + 22 * ss(k)
            hit = np.array([P0[0] + sweep, 100.05, P0[2] + 3 + 4 * math.sin(k * 3.1)])
            meshes.append(st.beam(mouth, hit, 0.55 * (1 + 0.09 * math.sin(t * 31))))
            for q in np.linspace(0.05, 1, 10):
                p = mouth + (hit - mouth) * q
                Pt.emit(tuple(p), (0, 0, 0), 0.1, 1.5, 1.8, SOUL[:3] + (0.55,), SOUL[:3] + (0,), kind=0)
            Pt.emit(tuple(mouth), (0, 0, 0), 0.1, 2.4, 2.6, PALE, PALE[:3] + (0,), kind=0)
            burst(Pt, hit + (0, 0.3, 0), PALE, n=6, speed=5, life=0.5)
            Pt.emit(tuple(hit + (0, 0.1, 0)), (0, 0.3, 0), 1.6, 0.9, 0.5, SOUL[:3] + (0.8,), DEEP[:3] + (0,), kind=0)
            if at - DT < WA.BEAM_CHARGE:
                flash = 0.3
        eye = lerp((19, 112, 322), (16, 110, 324), ss(u))
        return eye, (1, 102, 340), meshes, (title_a(t, 0.2, 3.6), 'SOULFIRE BEAM', 'the crown draws the light in  ·  then a beam rakes the floor'), dict(tag='STAGE I', flash=flash, plight=mouth)

    # ---- 8. Legion: sigils open round his prey; wither skeletons claw out of them
    def v8(t, u, Pt):
        at = t + 0.2
        dyn, A = st.lord([('legion', at)], B, YAW, at, stage=1)
        spots = [P0 + (-4.5, 0, -1.5), P0 + (4, 0, -2.5)]
        meshes = [dyn]
        for i, s in enumerate(spots):
            if at > 0.3:
                meshes.append(st.fx('sigil', s + (0, 0.06, 0), 40 * i, at - 0.3))
                if rng.random() < 0.5:
                    motes(Pt, s, 1.4, 1, VIOL, up=0.8, y_span=0.4, size=(0.12, 0.04))
            rise = ss((at - WA.LEGION_AT) / 0.7)
            if at >= WA.LEGION_AT:
                meshes.append(st.skel(s + (0, -2.5 * (1 - rise), 0), yaw_to(s, P0 + (0, 0, 8)) + 180 * 0, rise, t))
                if rise < 0.8:
                    column(Pt, s, s[1] + 3, SOUL, n=1, r=0.9, rings=0)
            if at >= WA.LEGION_AT and at - DT < WA.LEGION_AT:
                burst(Pt, s + (0, 0.4, 0), VIOL, n=18, speed=4, size=0.14, flash=0.5)
        if at >= WA.LEGION_AT - 0.3 and at - DT < WA.LEGION_AT - 0.3:
            burst(Pt, A('scepter', 'orb'), PALE, n=40, speed=5)
        meshes += st.man(P0 + (0, 0, 3), (0, 0, -1), {'head': {'rot': (0, 25 * math.sin(t * 2), 0)}})
        eye = lerp((-7, 102.4, 321), (-6, 102.1, 322.5), ss(u))
        return eye, (0.5, 102.6, 332), meshes, (title_a(t, 0.1, 2.0), 'LEGION OF THE DAMNED', 'the dead climb out of sigils round you  ·  wither skeletons, 2 / 3 / 4 by stage'), dict(tag='STAGE I', plight=A('scepter', 'orb'))

    # ---- 9 / 12. a stage change: the war cry, the soul fire flares hotter
    def stage_cut(ph):
        def fn(t, u, Pt):
            at = t + 0.2
            lit = ph if at >= WA.ROAR_AT else ph - 1
            dyn, A = st.lord([('roar', at)], B, YAW, at, stage=lit)
            meshes = [dyn]
            flash, shake = 0.0, 0.0
            if at >= WA.ROAR_AT and at - DT < WA.ROAR_AT:
                for loc in (('head', 'crown'), ('chest', 'heart')):
                    burst(Pt, A(*loc), PALE, n=45, speed=9, flash=0.6)
                state[f'st{ph}'] = t
            if f'st{ph}' in state:
                k = t - state[f'st{ph}']
                if k < 0.6:
                    meshes.append(st.fx('ring', B + (0, 0.2, 0), 0, k))
                    meshes.append(st.fx('flare', A('chest', 'heart'), 0, min(k, 0.44)))
                flash = max(0.0, 0.3 * (1 - k / 0.3))
                shake = 0.3 * max(0.0, 1 - k / 0.8)
                motes(Pt, A('chest', 'core'), 3, 6, SOUL if ph == 2 else PALE, up=2.4, y_span=6)
            eye = (-6, 106.5, 337) if ph == 2 else (6, 101.2, 336)
            tgt = (0.5, 108.5, 352) if ph == 2 else (0.5, 109, 352)
            name = 'STAGE II' if ph == 2 else 'STAGE III'
            sub = 'two thirds of his health gone: mist and chains join in' if ph == 2 else 'one third left: the eclipse'
            return eye, tgt, meshes, (title_a(t, at and 0.5, 1.6), name, sub), dict(flash=flash, shake=shake, plight=A('chest', 'heart'))
        return fn

    # ---- 10. Wither Mist: all three skulls exhale; banks of mist settle round his prey
    def v10(t, u, Pt):
        at = t + 0.3
        dyn, A = st.lord([('mist', at)], B, YAW, at, stage=2)
        if WA.MIST_AT - 0.3 < at < WA.MIST_AT + 0.6:
            for loc in (('head', 'mouth'), ('shead_l', 'mouth_l'), ('shead_r', 'mouth_r')):
                p = A(*loc)
                v = (P0 - p) / np.linalg.norm(P0 - p) * 6
                Pt.emit(tuple(p), tuple(v + rng.normal(0, 1.0, 3)), 1.0, 0.8, 2.6, MISTC, MISTC[:3] + (0,), kind=0)
                Pt.emit(tuple(p), tuple(v * 0.8 + rng.normal(0, 0.8, 3)), 0.8, 0.2, 0.06, VIOL, VIOL[:3] + (0,), kind=1)
        fields = [P0 + (0, 0, 0), P0 + (-7, 0, 3), P0 + (6.5, 0, 4)]
        if at > WA.MIST_AT:
            for f in fields:
                mist(Pt, f, 3.6, 1)
        # a warded player (a Soul Well's ward) walks through and burns the mist away
        wp = P0 + np.array([-9 + 5 * u, 0, 1])
        if at > WA.MIST_AT + 0.4:
            if rng.random() < 0.6:
                motes(Pt, wp, 0.9, 1, PALE, up=1.6, y_span=1.8, size=(0.1, 0.03), life=0.7)
            if rng.random() < 0.3:
                burst(Pt, wp + (rng.uniform(-1.5, 1.5), 0.6, rng.uniform(-1.5, 1.5)), SOUL, n=4, speed=2.5, size=0.12, life=0.5, flash=0)
        meshes = [dyn] + st.man(wp, (1, 0, 0.3), {'rightArm': {'rot': (25 * math.sin(t * 6), 0, 0)}, 'leftArm': {'rot': (-25 * math.sin(t * 6), 0, 0)},
                                                    'rightLeg': {'rot': (-25 * math.sin(t * 6), 0, 0)}, 'leftLeg': {'rot': (25 * math.sin(t * 6), 0, 0)}})
        eye = lerp((13, 106, 319), (11, 105.5, 320), ss(u))
        return eye, (-1, 101.5, 336), meshes, (title_a(t, 0.1, 2.0), 'WITHER MIST', 'banks of mist wither you  ·  a Soul Well\'s ward burns them away'), dict(tag='STAGE II', plight=A('head', 'mouth'))

    # ---- 11. Chains of the Damned: a soul mark, then a chain from his claw hauls in whoever still stands on it
    def v11(t, u, Pt):
        at = t + 0.1
        dyn, A = st.lord([('grip', at)], B, YAW, at, stage=2)
        palm = A('hand_l', 'palm')
        mark = P0 + np.array([0, 0, 2])
        pull = ss((at - WA.GRIP_PULL) / 0.35) if at > WA.GRIP_PULL else 0.0
        pp = mark + (B - mark) * 0.32 * pull + np.array([0, 1.1 * math.sin(pull * math.pi), 0])
        if 0.2 < at < WA.GRIP_PULL:
            for i in range(3):
                a = rng.random() * 6.283
                Pt.emit((mark[0] + math.cos(a) * 1.6, 100.2, mark[2] + math.sin(a) * 1.6), (0, 0.8, 0), 0.6, 0.25, 0.06,
                        VIOL, VIOL[:3] + (0,), kind=1)
        meshes = [dyn]
        if WA.GRIP_AT <= at <= WA.GRIP_PULL + 0.35:
            k = min(1.0, (at - WA.GRIP_AT) / 0.2)
            end = palm + (pp + (0, 1.1, 0) - palm) * k
            for p in chain_pts(palm, end, 28, 0.6 * (1 - k)):
                Pt.emit(tuple(p), (0, 0, 0), DT * 1.5, 0.22, 0.22, (0.6, 1.4, 1.5, 1.0), (0.6, 1.4, 1.5, 1.0), kind=1)
            if k >= 1 and at - DT < WA.GRIP_AT + 0.2:
                burst(Pt, pp + (0, 1.1, 0), PALE, n=30, speed=4)
        meshes += st.man(pp, B - pp, {'rightArm': {'rot': (-30 - 50 * pull, 0, 10)}, 'leftArm': {'rot': (-30 - 50 * pull, 0, -10)}})
        eye = lerp((-17, 103.5, 335), (-16, 104, 338), ss(u))
        return eye, (0.5, 103.5, 341), meshes, (title_a(t, 0.1, 1.7), 'CHAINS OF THE DAMNED', 'a soul mark under you: still on it, and his chain hauls you in'), dict(tag='STAGE II', plight=palm)

    # ---- 13. The Eclipse: he rises, a black sun eats the light, pillars rain; a Soul Well's light keeps you safe
    def v13(t, u, Pt):
        at = t
        dyn, A = st.lord([('eclipse', at)], B, YAW, at, stage=3)
        k = ss((at - WA.ECLIPSE_RISE + 0.4) / 0.9) * (1 - ss((at - WA.ECLIPSE_FALL) / 0.35))
        meshes = [dyn]
        if WA.ECLIPSE_RISE <= at < WA.ECLIPSE_FALL + 0.4:
            meshes.append(st.fx('eclipse', CENTER + (0, 34, 0), 0, at - WA.ECLIPSE_RISE))
            motes(Pt, CENTER + (0, 30, 0), 14, 3, PALE, up=-2.0, y_span=6, size=(0.3, 0.1))
        pil = state.setdefault('pillars', [])
        if WA.ECLIPSE_RISE + 0.3 < at < WA.ECLIPSE_FALL - 0.6 and rng.random() < 0.12:
            a, d = rng.random() * 6.283, rng.uniform(8, 30)
            g = CENTER + np.array([math.cos(a) * d, 0.05, math.sin(a) * d])
            if math.hypot(g[0] + 12, g[2] - 326) > 16:          # (none on top of the camera)
                pil.append((g, t))
        for g, t0 in pil:
            kk = t - t0
            if kk < 0.8:
                if rng.random() < 0.5:
                    ring(Pt, g + (0, 0.2, 0), 1.6, SOUL, life=0.2, n=14)
            elif kk < 0.8 + 1.55:
                meshes.append(st.fx('pillar', g, 0, kk - 0.8))
                if kk - 0.8 < DT * 1.5:
                    column(Pt, g, g[1] + 7, PALE, n=40, r=0.8)
                    burst(Pt, g + (0, 0.5, 0), SOUL, n=20, speed=5)
        flash, shake = 0.0, 0.0
        if at >= WA.ECLIPSE_FALL and at - DT < WA.ECLIPSE_FALL:
            state['ecl'] = t
            burst(Pt, B + (0, 1, 0), PALE, n=80, speed=12)
            debris(Pt, B, 60, 4)
            for w in HALL_WELLS:
                g = st.ground(w[0], w[2], 110)
                column(Pt, (w[0], g, w[2]), g + 12, PALE, n=60)
        if 'ecl' in state:
            kk = t - state['ecl']
            if kk < 0.65:
                meshes.append(st.fx('ring', B + (0, 0.2, 0), 0, kk))
            flash = max(0.0, 0.6 * (1 - kk / 0.4))
            shake = 0.4 * max(0.0, 1 - kk / 0.9)
        wells_glow(Pt, st, 2)
        eye = lerp((-13, 102.4, 324), (-11, 103.4, 327), ss(u))
        env = env_eclipse(k, A('chest', 'heart'))
        return eye, lerp((0.5, 107, 352), (0.5, 118, 352), ss(u * 1.5)), meshes, (title_a(t, 0.4, 4.4), 'THE ECLIPSE', 'a black sun over the hall, soul pillars rain  ·  stand in a Soul Well\'s light'), dict(tag='STAGE III', flash=flash, shake=shake, env=env)

    # ---- 14. Death: the soul fire leaves him skull by skull, then the court's souls burst free; the loot
    def v14(t, u, Pt):
        at = min(WA.DEATH_LEN, t * 1.4)
        blast = 7.0 / 1.4
        gone = t > blast + 0.15
        meshes = []
        A = None
        if not gone:
            dyn, A = st.lord([('death', at)], B, YAW, at, stage='dead' if at > 6.0 else 3, still=True)
            meshes.append(dyn)
            for loc, gt in ((('shead_l', 'mouth_l'), 1.7), (('shead_r', 'mouth_r'), 2.8), (('head', 'mouth'), 4.2)):
                if at >= gt and at - DT * 1.4 < gt:
                    burst(Pt, A(*loc), PALE, n=40, speed=6)
                    smoke(Pt, A(*loc), n=3, size=1.5)
            if 0.8 < at < 6.0 and rng.random() < 0.5:
                loc = [('head', 'crown'), ('chest', 'heart'), ('shead_l', 'mouth_l'), ('shead_r', 'mouth_r'), ('scepter', 'orb'), ('chest', 'core')][rng.integers(0, 6)]
                on = rng.random() > (at - 0.8) / 5.2
                (motes if on else smoke)(Pt, A(*loc), *((0.4, 4, SOUL) if on else (2, 1.2)))
            if 5.0 < at < 7.0:
                motes(Pt, A('chest', 'core'), 2, 4, PALE, up=3, y_span=4)
        flash, shake = 0.0, 0.0
        if t >= blast and t - DT < blast:
            state['blast'] = t
            core = B + (0, 6.5, 0)
            burst(Pt, core, PALE, n=120, speed=14)
            column(Pt, B, B[1] + 30, PALE, n=120, r=2.0, rings=6)
            for _ in range(8):
                smoke(Pt, core + rng.uniform(-4, 4, 3), n=1, size=4)
            for w in HALL_WELLS:
                g = st.ground(w[0], w[2], 110)
                column(Pt, (w[0], g, w[2]), g + 12, PALE, n=50)
        if 'blast' in state:
            kk = t - state['blast']
            if kk < 0.65:
                meshes.append(st.fx('ring', B + (0, 0.2, 0), 0, kk))
            flash = max(0.0, 0.7 * (1 - kk / 0.5))
            shake = 0.45 * max(0.0, 1 - kk / 1.0)
            if 0.15 < kk < 1.2:      # the loot fountain: XP orbs and the drops
                for _ in range(2):
                    a = rng.random() * 6.283
                    v = (math.cos(a) * rng.uniform(2, 5), rng.uniform(6, 11), math.sin(a) * rng.uniform(2, 5))
                    Pt.emit(tuple(B + (0, 1.5, 0)), v, 2.2, 0.16, 0.12, XP, XP[:3] + (0.4,), kind=1, grav=-14, drag=0.3)
                for col in (SOUL, (0.35, 0.3, 0.45, 1.0), GOLD):
                    if rng.random() < 0.2:
                        a = rng.random() * 6.283
                        v = (math.cos(a) * rng.uniform(1, 3), rng.uniform(7, 10), math.sin(a) * rng.uniform(1, 3))
                        Pt.emit(tuple(B + (0, 1.5, 0)), v, 2.6, 0.45, 0.4, col, col, kind=1, grav=-14, drag=0.3)
        ang = -38 + 52 * ss(u)
        eye = B + np.array([math.sin(math.radians(ang)) * -19, 6.0 - 2 * u, math.cos(math.radians(ang)) * -19])
        cap = (title_a(t, blast + 0.25, 9.0), 'THE WITHER LORD HAS FALLEN',
               'Dread Plates  ·  Soul Embers  ·  a Nether Star  ·  a piece of the Wither Lord armour')
        return eye, B + (0, 5.5 - 1.5 * u, 0), meshes, cap, dict(tag='STAGE III' if not gone else '', flash=flash, shake=shake,
                                                                plight=A('chest', 'heart') if A is not None else B + (0, 4, 0))

    return [(v1, 4.0, 'v1'), (v2, 3.2, 'v2'), (v3, 5.2, 'v3'), (v4, 2.3, 'v4'), (v5, 1.7, 'v5'), (v6, 2.1, 'v6'),
            (v7, 4.0, 'v7'), (v8, 2.4, 'v8'), (stage_cut(2), 1.5, 'v9'), (v10, 2.3, 'v10'), (v11, 2.0, 'v11'),
            (stage_cut(3), 1.5, 'v12'), (v13, 5.2, 'v13'), (v14, 7.0, 'v14')], state


SOUND = {
    'v1': [(0.0, 'soul_ambient', 0.8, 4.0), (0.3, 'soul_portal', 0.5), (2.0, 'soul_well', 0.4, None, 0.8)],
    'v2': [(0.0, 'soul_ambient', 0.7, 3.2), (1.0, 'wl_aura', 0.25, None, 1.3)],
    'v3': [(0.0, 'soul_ambient', 0.4, 5.2), (0.3, 'quake', 0.7, None, 0.6), (0.3 + WA.AWAKEN_EYES, 'wl_awaken', 1.0)] +
          [(0.3 + WA.AWAKEN_EYES + 0.3 + i * 0.25, 'soul_well', 0.45, None, 0.7 + i * 0.1) for i in range(4)] +
          [(0.3 + WA.AWAKEN_ROAR, 'wl_roar', 1.0, None, 0.8), (0.3 + WA.AWAKEN_ROAR + 0.5, 'death_blast', 0.4, None, 0.6),
           (0.3 + WA.AWAKEN_ROAR, 'quake', 0.5, None, 0.7)],
    'v4': [(WA.SKULL_AT[k] - 0.2, 'wl_skull', 0.8, None, r) for k, r in (('l', 1.1), ('r', 0.95), ('c', 0.85))] +
          [(WA.SKULL_AT[k] - 0.2 + 0.88, 'wl_blast', 0.8, None, r) for k, r in (('l', 1.05), ('r', 0.95), ('c', 0.9))],
    'v5': [(0.2, 'wl_swing', 0.7, None, 0.7), (WA.REAP_HIT - 0.1, 'wl_swing', 1.0, None, 0.9)],
    'v6': [(0.1, 'wl_swing', 0.6, None, 0.6), (WA.SLAM_HIT - 0.3, 'wl_slam', 1.0, None, 0.9), (WA.SLAM_HIT - 0.3, 'quake', 0.8, None, 0.7)],
    'v7': [(0.0, 'wl_beam_charge', 0.9), (WA.BEAM_CHARGE - 0.4, 'wl_beam', 1.0), (WA.BEAM_CHARGE + 1.6, 'wl_beam', 0.7, None, 1.05)],
    'v8': [(0.0, 'wl_summon', 0.8, None, 0.8), (WA.LEGION_AT - 0.2, 'wl_summon', 1.0)],
    'v9': [(0.0, 'wl_roar', 1.0, None, 0.9), (WA.ROAR_AT - 0.2, 'wl_aura', 0.9, None, 0.9), (WA.ROAR_AT - 0.2, 'death_blast', 0.35, None, 0.7)],
    'v10': [(0.0, 'soul_ambient', 0.3, 2.3), (WA.MIST_AT - 0.3, 'wl_mist', 1.0, None, 0.8), (1.4, 'soul_well', 0.4, None, 1.4)],
    'v11': [(0.1, 'wl_summon', 0.6, None, 1.6), (WA.GRIP_AT - 0.1, 'wl_swing', 0.9, None, 1.3), (WA.GRIP_PULL - 0.1, 'wl_swing', 0.9, None, 0.8)],
    'v12': [(0.0, 'wl_roar', 1.0, None, 0.8), (WA.ROAR_AT - 0.2, 'wl_aura', 0.9, None, 0.7), (WA.ROAR_AT - 0.2, 'death_blast', 0.4, None, 0.6)],
    'v13': [(WA.ECLIPSE_RISE, 'wl_eclipse', 1.0), (2.4, 'wl_blast', 0.5, None, 1.1), (3.1, 'wl_blast', 0.5, None, 0.95),
            (3.8, 'wl_blast', 0.5), (WA.ECLIPSE_FALL, 'death_blast', 0.8, None, 0.6), (WA.ECLIPSE_FALL, 'wl_eclipse', 0.7, None, 0.6),
            (WA.ECLIPSE_FALL, 'quake', 0.6, None, 0.7)],
    'v14': [(0.0, 'wl_death', 1.0), (0.0, 'wl_roar', 0.7, None, 0.6), (1.7 / 1.4, 'wl_hurt', 0.6, None, 0.6 + 34 / 200),
            (2.8 / 1.4, 'wl_hurt', 0.6, None, 0.6 + 56 / 200), (4.2 / 1.4, 'wl_hurt', 0.6, None, 0.6 + 84 / 200),
            (5.0, 'death_blast', 1.0, None, 0.5), (5.0, 'wl_eclipse', 0.8, None, 1.4), (5.6, 'soul_ambient', 0.5, 7.0)],
}


def video():
    import make_trailer as MT
    print('building the stages ...', flush=True)
    hall = Stage(W, H, HALL, DECOR)
    realm = Stage(W, H, None, DECOR)
    lst, state = shots(hall, realm)
    out = os.path.join(FRAMES, 'all')
    shutil.rmtree(out, ignore_errors=True)
    os.makedirs(out)
    seq, audio = [], []
    for fn, dur, seg in lst:
        if ONLY and seg not in ONLY:
            continue
        st = realm if seg in ('v1', 'v2') else hall
        Pt = scene.Particles()
        state.clear()
        for _ in range(12):                             # pre-roll the ambient effects
            fn(0.0, 0.0, Pt)
            Pt.step(DT)
        Pt.p = [q for q in Pt.p if q['life'] > 1.5]     # ... but none of the attack's own
        state.clear()
        n = int(round(dur * FPS))
        for i in range(n):
            t = i / FPS
            eye, tgt, meshes, (a, title, sub), ex = fn(t, i / max(1, n - 1), Pt)
            if i % 15 == 0:
                lamp_glow(Pt, st, near=tuple(eye), r=170)
            Pt.step(DT)
            if i % STEP:
                continue
            env = ex.get('env') or (env_realm() if st is realm else env_hall())
            if 'plight' in ex and 'env' not in ex:
                env = dict(env, plight=tuple(ex['plight']))
            img = st.render(eye, tgt, meshes, env, Pt, fov=60, t=t, flash=ex.get('flash', 0.0), shake=ex.get('shake', 0.0))
            fade = min(1.0, (t + DT) / 0.2, (dur - t) / 0.2) if seg in ('v1', 'v14') else min(1.0, (t + DT) / 0.08 + 0.3)
            if seg == 'v1':
                fade = min(1.0, (t + DT) / 0.5)
            if seg == 'v14':
                fade = min(1.0, (dur - t) / 0.5)
            img = (img.astype(np.float32) * max(0.0, fade)).astype(np.uint8)
            img = tag(img, ex.get('tag'), 0.85)
            img = caption(img, title, sub, a, y=0.87, size=64)
            f = os.path.join(out, f'f{len(seq):05d}.png')
            Image.fromarray(img).save(f, compress_level=1)
            seq.append(f)
        audio.append(MT.mix_segment(n, SOUND.get(seg, [])))
        print(seg, len(seq), flush=True)
    if STEP > 1 or ONLY:
        print('quick look:', out)
        return out
    a = np.concatenate(audio)
    f = int(0.6 * MT.SR)
    a[-f:] *= np.linspace(1, 0, f)[:, None]
    a = np.tanh(a * 1.1) * 0.95
    wav = os.path.join(out, 'mix.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(MT.SR)
        w.writeframes((a * 32767).astype(np.int16).tobytes())
    mp4 = os.path.join(P.PREVIEW, 'witherlord_preview.mp4')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', str(FPS), '-i', os.path.join(out, 'f%05d.png'), '-i', wav,
                    '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k',
                    '-movflags', '+faststart', '-shortest', mp4], check=True)
    shutil.rmtree(out)
    print(mp4, f'{len(seq) / FPS:.1f}s')
    return mp4


# ================================================================================================ the stills
def hero(w=1920, h=1080):
    """the Lord at stage III in his Throne Hall, mid war cry before the throne, the wells and soulfalls burning"""
    st = Stage(w, h, HALL, DECOR)
    Pt = scene.Particles()
    pos = np.array([0.5, 100.0, 358.0])
    eye = np.array([-12.5, 102.6, 334.0])
    lt = WA.ROAR_AT + 0.35
    dyn, A = st.lord([('roar', lt)], pos, yaw_to(pos, eye) - 12, lt, stage=3)
    lamp_glow(Pt, st, life=9.0, scale=1.2)
    for _ in range(14):
        motes(Pt, A('chest', 'heart'), 0.8, 1, SOUL, up=0.8, y_span=0.8, size=(0.14, 0.05))
        for loc in (('head', 'mouth'), ('shead_l', 'mouth_l'), ('shead_r', 'mouth_r')):
            motes(Pt, A(*loc), 0.25, 1, PALE, up=1.4, y_span=0.4, size=(0.14, 0.05), life=0.8)
        motes(Pt, A('head', 'crown'), 0.8, 1, PALE, up=1.8, y_span=1.0, size=(0.16, 0.05))
        motes(Pt, pos, 22, 6, SOUL, up=0.5, y_span=16, size=(0.14, 0.05))
        wells_glow(Pt, st, 3)
        ash(Pt, pos + (0, 0, -10), 30, 3, 24)
        Pt.step(0.1)
    meshes = [dyn, st.fx('ring', pos + (0, 0.2, 0), 0, 0.18)]
    env = env_hall(plight=tuple(A('chest', 'heart')), plight_rad=30)
    img = st.render(eye, pos + (1.5, 7.2, 0), meshes, env, Pt, fov=58, t=1.3)
    im = Image.fromarray(img)
    d = ImageDraw.Draw(im)
    f_t = ImageFont.truetype(P.FONT_TITLE, int(140 * w / 1920))
    f_s = ImageFont.truetype(P.FONT_SUB, int(38 * w / 1920))
    try:
        f_s.set_variation_by_axes([650])
    except Exception:
        pass
    x0, y0 = int(80 * w / 1920), int(h * 0.71)
    for dx, col in ((4, (0, 0, 0)), (0, (150, 246, 236))):
        d.text((x0 + dx, y0 + dx), 'THE WITHER LORD', font=f_t, fill=col)
    for dx, col in ((2, (0, 0, 0)), (0, (226, 246, 244))):
        d.text((x0 + 6 + dx, y0 + int(176 * w / 1920) + dx), 'GUARDIAN OF THE SOULSPIRE EXPANSE  -  THE FINAL KAIJU', font=f_s, fill=col)
    path = os.path.join(P.PREVIEW, 'witherlord_hero.png')
    im.save(path)
    print(path, flush=True)
    return path


def realm_still(w=1920, h=1080):
    """the whole Soulspire Expanse from the south-west: the arrival isle, the causeway, Lanternreach, the galleon,
    the Citadel and the Throne Hall at the end of it all"""
    st = Stage(w, h, None, DECOR)
    Pt = scene.Particles()
    lamp_glow(Pt, st, life=9.0)
    for _ in range(10):
        motes(Pt, (0, 80, 180), 160, 30, SOUL, y_span=40, up=0.4)
        Pt.step(0.15)
    for w_ in HALL_WELLS:
        column(Pt, (w_[0], 100, w_[2]), 112, SOUL, n=30)
    S, M = world()
    meshes = [st.mob('soul_wisp', (-30, 96, 60), 140, 0.3), st.mob('soul_wisp', (24, 102, 180), 200, 1.1),
              st.mob('ashbound', (0.5, 81, 170), 180, 0.4, moving=0.6), st.mob('soul_sentinel', (-1.5, 81, 166), 180, 0.9, moving=0.5)]
    dyn, A = st.lord([('dormant', 1.0)], THRONE, yaw_to(THRONE, CENTER), 1.0, stage=0)
    meshes.append(dyn)
    img = st.render((-190, 168, -40), (-2, 82, 210), meshes, env_realm(fog_near=220, fog_far=760), Pt, fov=56, t=2.0)
    img = caption(img, 'THE SOULSPIRE EXPANSE', 'arrival isle  ·  causeway  ·  Lanternreach  ·  Soul Galleon  ·  Citadel  ·  Throne Hall',
                  y=0.12, size=78)
    return save(img, 'realm_soulspire.png')


def armor_still(w=1920, h=1080):
    """the Wither Lord armour on the hall floor: front, back (the half-cape), and in a fight with the set's soul-fire
    aura lit; the four items below"""
    st = Stage(w, h, HALL, DECOR)
    Pt = scene.Particles()
    lamp_glow(Pt, st, life=9.0)
    base = np.array([0.5, 100.0, 336.0])
    eye = base + np.array([0.0, 1.7, -7.4])
    cam = eye - base
    poses = [
        (base + (-2.3, 0, 0), (cam[0] + 2.3, 0, cam[2]), {'rightArm': {'rot': (6, 0, 6)}, 'leftArm': {'rot': (-6, 0, -6)}}),
        (base + (0, 0, 0.6), (0.35, 0, 1), {'rightArm': {'rot': (4, 0, 4)}, 'leftArm': {'rot': (-4, 0, -4)}, 'head': {'rot': (0, 20, 0)}}),
        (base + (2.4, 0, 0), (cam[0] - 2.4 - 1.5, 0, cam[2]), {'rightArm': {'rot': (-80, 0, 10)}, 'leftArm': {'rot': (-30, 0, -20)},
                                                         'rightLeg': {'rot': (-20, 0, 0)}, 'leftLeg': {'rot': (14, 0, 0)}}),
    ]
    meshes = []
    for pos, fd, pose in poses:
        meshes += st.man(pos, fd, pose, armor=True)
    aura = poses[2][0]
    for _ in range(12):           # Soulfire Aura (four pieces): a ring of soul fire round the wearer
        for i in range(10):
            a = rng.random() * 6.283
            Pt.emit((aura[0] + math.cos(a) * 1.5, aura[1] + 0.1, aura[2] + math.sin(a) * 1.5), (0, 1.2, 0), 1.0, 0.05, 0.02,
                    SOUL, SOUL[:3] + (0,), kind=1)
        Pt.step(0.08)
    Pt.emit(tuple(aura + (0, 0.9, 0)), (0, 0, 0), 9, 1.8, 1.8, SOUL[:3] + (0.12,), SOUL[:3] + (0.12,), kind=0)
    wells_glow(Pt, st, 3)
    env = env_hall(fog_near=40, fog_far=200, shadow_radius=12, plight=tuple(aura + (0, 1.2, 0)), plight_rad=5,
                   amb_top=(0.46, 0.47, 0.50), amb_bot=(0.20, 0.20, 0.22), sun_col=(1.0, 0.98, 0.95), rim=(0.25, 0.4, 0.42))
    img = st.render(eye, base + (0, 1.15, 0), meshes, env, Pt, fov=40, t=0.5)
    im = Image.fromarray(img).convert('RGBA')
    d = ImageDraw.Draw(im, 'RGBA')
    f_t = ImageFont.truetype(P.FONT_TITLE, int(72 * w / 1920))
    f_s = ImageFont.truetype(P.FONT_SUB, int(24 * w / 1920))
    try:
        f_s.set_variation_by_axes([650])
    except Exception:
        pass
    d.rectangle([0, int(h * 0.80), w, h], fill=(4, 10, 12, 200))
    band = Image.new('RGBA', im.size, (0, 0, 0, 0))
    ImageDraw.Draw(band).rectangle([0, 0, w, int(h * 0.195)], fill=(4, 10, 12, 165))
    im.alpha_composite(band)
    d.text((40, 30), 'THE WITHER LORD ARMOUR', font=f_t, fill=(150, 246, 236))
    lines = ['Hydra-grade protection, tougher plate   ·   2+ pieces: Witherproof   ·   4 pieces: Resistance I, Soulfire Aura (burns foes within 4 blocks),',
             'Last Rite (under 3 hearts: a soul nova hurls foes back, then Absorption II and Regeneration II; every 2 minutes)']
    for i, s in enumerate(lines):
        d.text((42, 40 + int(86 * w / 1920) + i * int(34 * w / 1920)), s, font=f_s, fill=(222, 244, 242))
    icons = [('witherlord_helmet', 'Crown-Helm'), ('witherlord_chestplate', 'Cuirass'), ('witherlord_leggings', 'Greaves'),
             ('witherlord_boots', 'Sabatons')]
    x = int(w * 0.5 - 2 * 340 + 40)
    for name, label in icons:
        p = os.path.join(P.OUT, 'Vorthanax_RP', 'textures', 'items', f'vorthanax_{name}.png')
        if os.path.exists(p):
            ic = Image.open(p).convert('RGBA').resize((96, 96), Image.NEAREST)
            im.alpha_composite(ic, (x, int(h * 0.80) + 54))
        d.text((x + 110, int(h * 0.80) + 82), label, font=f_s, fill=(226, 246, 244))
        x += 340
    path = os.path.join(P.PREVIEW, 'witherlord_armor.png')
    im.convert('RGB').save(path)
    print(path, flush=True)
    return path


def test():
    """camera checks at low resolution -> preview/dev/wl_cams.png"""
    hall = Stage(480, 270, HALL, DECOR)
    lst, state = shots(hall, hall)
    imgs = []
    for fn, dur, seg in lst:
        if seg in ('v1', 'v2'):
            continue
        Pt = scene.Particles()
        state.clear()
        for k in range(int(dur * 0.6 * FPS)):
            res = fn(k * DT, k / max(1, int(dur * FPS) - 1), Pt)
            Pt.step(DT)
        eye, tgt, meshes, cap, ex = res
        env = ex.get('env') or env_hall()
        img = hall.render(eye, tgt, meshes, env, Pt, fov=60, t=1.0)
        im = Image.fromarray(img)
        ImageDraw.Draw(im).text((6, 6), seg, fill=(255, 255, 255))
        imgs.append(im)
    from wl_look import sheet
    os.makedirs(os.path.join(P.PREVIEW, 'dev'), exist_ok=True)
    print(sheet(imgs, 4, os.path.join(P.PREVIEW, 'dev', 'wl_cams.png')))


if __name__ == '__main__':
    random.seed(5)
    os.makedirs(P.PREVIEW, exist_ok=True)
    args = sys.argv[1:] or ['hero', 'realm', 'armor', 'video']
    for a in args:
        {'hero': hero, 'realm': realm_still, 'armor': armor_still, 'video': video, 'test': test}[a]()
