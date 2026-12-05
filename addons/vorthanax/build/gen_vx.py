"""Vorthanax's visual effects: a hand-drawn (procedural) pixel-art particle atlas, the vx_* particles,
the void-beam entity (real geometry: an emissive core inside additive, scrolling glow sleeves, scaled to
its length by entity properties), the vx_* sound events and scripts/vx_data.js (the Throne layout).

Every texture here is drawn by this file - nothing is copied from anywhere.
Called from gen_pack.build(); returns {'lang': ..., 'sounds': ...} like the other generators."""
import json
import math
import os

import numpy as np
from PIL import Image

NS = 'vorthanax'
ATLAS = f'textures/particle/{NS}_vfx'
AW = 256                                       # atlas size (16 px cells, 32 px for the big decals)

# ------------------------------------------------------------------ the Ender palette (pixel-art ramps)
WHITE = (255, 255, 255)
PINK = (255, 214, 255)
LILAC = (240, 150, 255)
MAGENTA = (206, 84, 244)
VIOLET = (146, 52, 214)
PURPLE = (92, 28, 150)
DUSK = (48, 14, 80)
INK = (20, 6, 32)
RAMP = [WHITE, PINK, LILAC, MAGENTA, VIOLET, PURPLE, DUSK]


def _hash(x, y, seed=0):
    h = (np.asarray(x, np.int64) * 73856093) ^ (np.asarray(y, np.int64) * 19349663) ^ (seed * 83492791)
    h &= 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def _cell(w=16, h=16):
    return np.zeros((h, w, 4), np.uint8)


def _put(img, mask, col, a=255):
    img[mask, 0], img[mask, 1], img[mask, 2] = col
    img[mask, 3] = a


def _grid(w=16, h=16):
    yy, xx = np.mgrid[0:h, 0:w]
    return xx + 0.5, yy + 0.5


def _ramp_fill(img, t, ramp=RAMP, dither=True, seed=1):
    """t in [0,1) -> ramp index (0 = hottest); t >= 1 stays transparent. Ordered-dither the band edges."""
    h, w = t.shape
    xx, yy = np.mgrid[0:w, 0:h]
    bayer = (np.array([[0, 2], [3, 1]])[yy % 2, xx % 2].T + 0.5) / 4.0 if dither else 0.5
    k = t * len(ramp)
    idx = np.floor(k + (bayer - 0.5) * 0.8).astype(int)
    for i, col in enumerate(ramp):
        _put(img, (idx == i) & (t < 1), col)


# ------------------------------------------------------------------ 16 px sprites
def glow():
    img = _cell(); x, y = _grid()
    d = np.hypot(x - 8, y - 8) / 7.6
    _ramp_fill(img, d, [WHITE, WHITE, PINK, LILAC, MAGENTA, VIOLET, PURPLE])
    return img


def flash():
    img = _cell(); x, y = _grid()
    ax, ay = np.abs(x - 8), np.abs(y - 8)
    ray = ((ax < 1) & (ay < 8)) | ((ay < 1) & (ax < 8))
    ray2 = ((ax < 2) & (ay < 5)) | ((ay < 2) & (ax < 5))
    diag = (np.abs(ax - ay) < 0.8) & (ax < 4.5)
    core = np.hypot(x - 8, y - 8) < 2.2
    _put(img, diag, LILAC)
    _put(img, ray, PINK)
    _put(img, ray2, WHITE)
    _put(img, core, WHITE)
    return img


def spark():
    img = _cell(); x, y = _grid()
    ax, ay = np.abs(x - 8), np.abs(y - 8)
    _put(img, (ax < 3) & (ay < 1) | (ay < 3) & (ax < 1), PINK)
    _put(img, (ax < 1.5) & (ay < 1.5), WHITE)
    return img


def mote():
    img = _cell(); x, y = _grid()
    d = np.abs(x - 8) + np.abs(y - 8)
    _ramp_fill(img, d / 5.5, [WHITE, PINK, LILAC, MAGENTA])
    return img


def ring(r0, r1, ramp, w=16, ticks=False, dotted=None):
    img = _cell(w, w); x, y = _grid(w, w)
    c = w / 2
    d = np.hypot(x - c, y - c)
    band = (d >= r0) & (d < r1)
    t = np.where(band, (d - r0) / (r1 - r0), 9)
    _ramp_fill(img, t, ramp)
    if ticks:
        ax, ay = np.abs(x - c), np.abs(y - c)
        tick = (((ax < 1) & (ay > r0 - 2.5) & (ay < r0)) | ((ay < 1) & (ax > r0 - 2.5) & (ax < r0)))
        _put(img, tick, WHITE)
    if dotted:
        rd, col = dotted
        ang = np.degrees(np.arctan2(y - c, x - c))
        dots = (np.abs(d - rd) < 0.7) & ((np.floor(ang / 15) % 2) == 0)
        _put(img, dots, col)
    return img


def shard():
    """a void crystal shard lying along u (points right)"""
    img = _cell(); x, y = _grid()
    half = np.clip(np.minimum((x - 1) * 0.55, (15 - x) * 0.9), 0, 3.2)
    inside = np.abs(y - 8) < half
    t = np.clip((y - 8 + half) / (2 * half + 1e-6), 0, 0.999)
    _ramp_fill(img, np.where(inside, t * 0.86, 9), [WHITE, PINK, LILAC, MAGENTA, VIOLET], dither=False)
    _put(img, inside & (np.abs(y - 8) < 0.6) & (x > 4), WHITE)
    return img


def dark_disc():
    img = _cell(); x, y = _grid()
    d = np.hypot(x - 8, y - 8)
    m = d < 7.4
    _put(img, m, INK, 235)
    _put(img, m & (d > 6.2), PURPLE, 200)
    return img


def swirl():
    img = _cell(); x, y = _grid()
    d = np.hypot(x - 8, y - 8)
    a = np.arctan2(y - 8, x - 8)
    arm = ((a / math.tau * 3 + d * 0.16) % 1.0) < 0.36
    t = np.where(arm & (d < 7.6) & (d > 1.2), d / 8.0, 9)
    _ramp_fill(img, t, [WHITE, PINK, LILAC, MAGENTA, VIOLET])
    return img


def tear():
    """a vertical rift tear: black slit with a glowing jagged rim (alpha-blended)"""
    img = _cell(); x, y = _grid()
    jag = (_hash(np.floor(y), 3, 7) - 0.5) * 1.6
    half = 3.0 * np.sin(np.pi * y / 16) ** 0.8
    dx = np.abs(x - 8 - jag)
    _put(img, dx < half + 1.0, MAGENTA)
    _put(img, dx < half + 0.4, PINK)
    _put(img, dx < half - 0.4, INK)
    _put(img, (dx < 0.6) & (np.abs(y - 8) < 5), PURPLE)
    return img


def streak():
    img = _cell(); x, y = _grid()
    m = (np.abs(y - 8) < 1) & (x > 2)
    _put(img, m & (x < 7), VIOLET)
    _put(img, m & (x >= 7) & (x < 11), LILAC)
    _put(img, m & (x >= 11), WHITE)
    _put(img, (np.abs(y - 8) < 2) & (x > 12) & (x < 15), PINK)
    _put(img, (np.abs(y - 8) < 1) & (x > 12) & (x < 15), WHITE)
    return img


def chunk(cols, seed):
    img = _cell(); x, y = _grid()
    m = (np.abs(x - 8) < 3.5) & (np.abs(y - 8) < 3.5)
    r = _hash(np.floor(x), np.floor(y), seed)
    shade = np.where(y < 7, 0, np.where(y > 9, 2, 1)) + (r > 0.75)
    for i, col in enumerate(cols):
        _put(img, m & (np.clip(shade, 0, len(cols) - 1) == i), col)
    return img


def smoke_frame(k, n=8, seed=5, col=((214, 196, 226), (168, 148, 186), (118, 100, 140), (74, 60, 96))):
    """a pixel puff: swells, then breaks up into specks (frame k of n)"""
    img = _cell(); x, y = _grid()
    f = k / (n - 1)
    r = 2.6 + 4.6 * f ** 0.55
    d = np.hypot(x - 8, y - 8.5)
    nz = _hash(np.floor(x), np.floor(y), seed)
    edge = r * (0.82 + 0.3 * _hash(np.floor(x / 2), np.floor(y / 2), seed + 3))
    keep = (d < edge) & (nz > max(0.0, f - 0.42) * 1.35)
    light = (x - 8) * -0.5 + (y - 8.5) * -0.7          # lit from the top left
    t = np.clip(0.5 - light / 9 + d / (2.2 * r + 1e-6), 0, 0.999)
    idx = np.floor(t * len(col)).astype(int)
    for i, c in enumerate(col):
        _put(img, keep & (idx == i), c)
    return img


def flame_frame(k, n=6, seed=9):
    """a void-fire tongue: white-hot root, magenta body, violet tips that break off as it dies"""
    img = _cell(); x, y = _grid()
    f = k / (n - 1)
    h = 13.5 - 5 * f
    base = 15.0
    t = (base - y) / h                                   # 0 at the root, 1 at the tip
    sway = 1.3 * math.sin(k * 1.7) * t
    w = 5.2 * (1 - 0.3 * f) * np.sqrt(np.clip(t, 0, 1)) * np.clip(1 - t, 0, 1) ** 0.7 * 2.0
    dx = np.abs(x - 8 - sway)
    inside = (t > 0) & (t < 1) & (dx < w)
    rr = _hash(np.floor(x), np.floor(y), seed + k)
    inside &= ~((t > 0.55) & (rr < 0.25 + 0.4 * f))
    heat = np.clip(dx / (w + 1e-6) * 0.6 + t * 0.55, 0, 0.999)
    _ramp_fill(img, np.where(inside, heat, 9), [WHITE, PINK, LILAC, MAGENTA, VIOLET], dither=False)
    specks = (rr > 0.985 - 0.02 * f) & (y < base - h * 0.6) & (np.abs(x - 8) < 5)
    _put(img, specks, LILAC)
    return img


def breath_frame(k, n=8):
    img = smoke_frame(k, n, seed=13, col=(PINK, LILAC, MAGENTA, VIOLET))
    x, y = _grid()
    sp = (_hash(np.floor(x), np.floor(y), 40 + k) > 0.94) & (img[..., 3] > 0)
    _put(img, sp, WHITE)
    return img


def bolt_strip(kind):
    """u runs along the bolt, v across it. Rounded caps so overlapping pieces join cleanly."""
    img = _cell(); x, y = _grid()
    dv = np.abs(y - 8)
    cap = np.clip(np.minimum(x, 16 - x) / 3.0, 0, 1) ** 0.5
    if kind == 'glow':
        t = dv / (7.6 * cap + 1e-6)
        _ramp_fill(img, np.where(cap > 0, t, 9), [WHITE, PINK, LILAC, MAGENTA, MAGENTA, VIOLET, PURPLE])
    else:
        t = dv / (3.2 * cap + 1e-6)
        _ramp_fill(img, np.where(cap > 0, t, 9), [WHITE, WHITE, PINK, LILAC], dither=False)
    return img


def arc_strip(seed):
    """a crackling arc across the cell: a jagged 1 px hot line with a soft violet halo"""
    img = _cell(); x, y = _grid()
    knots = [8.0] + [8 + (_hash(i, seed, 2) - 0.5) * 9 for i in range(1, 5)] + [8.0]
    xs = np.linspace(0, 16, len(knots))
    line = np.interp(x, xs, knots)
    d = np.abs(y - line)
    _ramp_fill(img, np.where(d < 3.2, d / 3.2, 9), [WHITE, PINK, MAGENTA, VIOLET])
    return img


# ------------------------------------------------------------------ 32 px decals
def scorch(seed):
    img = _cell(32, 32); x, y = _grid(32, 32)
    d = np.hypot(x - 16, y - 16)
    a = np.arctan2(y - 16, x - 16)
    wob = 1 + 0.18 * np.sin(a * 5 + seed) + 0.12 * np.sin(a * 9 + seed * 2)
    r = _hash(np.floor(x), np.floor(y), seed)
    burnt = d < 10.5 * wob
    soot = (d < 14 * wob) & (r > (d / (14 * wob)) ** 2)
    _put(img, soot, DUSK, 200)
    _put(img, burnt, INK, 235)
    _put(img, burnt & (r > 0.9), DUSK, 235)
    rays = [(seed * 1.7 + i * (math.tau / 7) + _hash(i, seed, 1) * 0.6) for i in range(7)]
    for ang in rays:
        L = 7 + _hash(int(ang * 10), seed, 4) * 6
        for s in np.linspace(1.5, L, 40):
            jx = 16 + math.cos(ang) * s + (_hash(int(s), int(ang * 7), seed) - 0.5) * 1.2
            jy = 16 + math.sin(ang) * s + (_hash(int(s), int(ang * 9), seed + 1) - 0.5) * 1.2
            ix, iy = int(jx), int(jy)
            if 0 <= ix < 32 and 0 <= iy < 32:
                img[iy, ix] = (*(MAGENTA if s > L * 0.55 else LILAC), 255)
    core = d < 2.5
    _put(img, core, PINK)
    return img


def pool():
    img = _cell(32, 32); x, y = _grid(32, 32)
    d = np.hypot(x - 16, y - 16)
    a = np.arctan2(y - 16, x - 16)
    wob = 1 + 0.12 * np.sin(a * 4) + 0.08 * np.sin(a * 7 + 1)
    m = d < 13.5 * wob
    sw = ((a / math.tau * 2 + d * 0.09) % 1.0) < 0.2
    _put(img, m, PURPLE, 210)
    _put(img, m & (d < 11 * wob), VIOLET, 210)
    _put(img, m & sw & (d > 3), MAGENTA, 220)
    _put(img, m & (np.abs(d - 13 * wob) < 0.8), LILAC, 230)
    bub = (_hash(np.floor(x), np.floor(y), 77) > 0.975) & m
    _put(img, bub, PINK, 255)
    return img


def rune_ring():
    img = ring(12.4, 15.4, [WHITE, LILAC, MAGENTA, VIOLET], w=32, dotted=(9.5, MAGENTA))
    x, y = _grid(32, 32)
    a = (np.degrees(np.arctan2(y - 16, x - 16)) + 360) % 360
    d = np.hypot(x - 16, y - 16)
    glyph = (np.abs(d - 11) < 1.1) & ((a % 45) < 6)
    _put(img, glyph, WHITE)
    cross = ((np.abs(x - 16) < 1) | (np.abs(y - 16) < 1)) & (d < 5) | (np.abs(d - 5) < 0.7)
    _put(img, cross, LILAC)
    return img


def portal_ring():
    img = _cell(32, 32); x, y = _grid(32, 32)
    d = np.hypot(x - 16, y - 16)
    a = np.arctan2(y - 16, x - 16)
    jag = 1.2 * np.sin(a * 11) + 0.8 * np.sin(a * 17 + 2)
    r0 = 10.5 + jag * 0.5
    t = np.where((d > r0) & (d < 15.2), (d - r0) / (15.2 - r0), 9)
    _ramp_fill(img, t, [WHITE, PINK, LILAC, MAGENTA, VIOLET, PURPLE])
    return img


# ------------------------------------------------------------------ atlas layout (x, y, w, h) in px
CELLS = {}


def atlas():
    A = np.zeros((AW, AW, 4), np.uint8)

    def put(name, img, cx, cy):
        h, w = img.shape[:2]
        A[cy:cy + h, cx:cx + w] = img
        CELLS[name] = (cx, cy, w, h)

    row0 = [('glow', glow()), ('flash', flash()), ('spark', spark()), ('mote', mote()),
            ('ring', ring(5.4, 7.6, [WHITE, PINK, LILAC, MAGENTA])),
            ('shock', ring(3.8, 7.8, [WHITE, PINK, LILAC, MAGENTA, VIOLET, PURPLE])),
            ('warn', ring(6.0, 7.8, [WHITE, MAGENTA, VIOLET], ticks=True, dotted=(3.6, MAGENTA))),
            ('shard', shard()), ('dark', dark_disc()), ('swirl', swirl()), ('tear', tear()), ('streak', streak()),
            ('endstone', chunk([(232, 232, 170), (206, 208, 146), (166, 166, 110), (120, 118, 80)], 3)),
            ('amethyst', chunk([(216, 160, 250), (170, 104, 222), (122, 68, 170), (84, 44, 120)], 4)),
            ('obsidian', chunk([(70, 40, 110), (34, 22, 54), (18, 12, 30), (10, 6, 18)], 5))]
    for i, (n, im) in enumerate(row0):
        put(n, im, i * 16, 0)
    for k in range(8):
        put(f'smoke{k}', smoke_frame(k), k * 16, 16)
    for k in range(6):
        put(f'fire{k}', flame_frame(k), 128 + k * 16, 16)
    for k in range(8):
        put(f'breath{k}', breath_frame(k), k * 16, 32)
    put('bolt_glow', bolt_strip('glow'), 0, 48)
    put('bolt_core', bolt_strip('core'), 16, 48)
    put('arc0', arc_strip(1), 32, 48)
    put('arc1', arc_strip(2), 48, 48)
    for i in range(4):
        put(f'scorch{i}', scorch(i * 3 + 1), i * 32, 64)
    put('pool', pool(), 128, 64)
    put('rune', rune_ring(), 160, 64)
    put('bigshock', ring(9.5, 15.6, [WHITE, PINK, LILAC, MAGENTA, VIOLET, PURPLE], w=32), 192, 64)
    put('portal', portal_ring(), 224, 64)
    return Image.fromarray(A, 'RGBA')


def beam_textures():
    """core (opaque, fully emissive) + glow sleeves (additive, tiles along v: u 0-15 inner glow, 16-31 haze)"""
    core = np.zeros((16, 16, 4), np.uint8)
    yy, xx = np.mgrid[0:16, 0:16]
    r = _hash(xx, yy, 31)
    core[..., :3] = np.where((r > 0.8)[..., None], np.array(PINK), np.array(WHITE))
    core[..., 3] = 0                                    # alpha 0 = full emissive (entity_emissive_alpha)
    G = np.zeros((64, 32, 4), np.uint8)
    yy, xx = np.mgrid[0:64, 0:32]
    u = (xx % 16) + 0.5
    prof = np.clip(1 - np.abs(u - 8) / 8.0, 0, 1)        # bright down the middle of every face
    band = ((yy + (xx % 16) * 0.5) % 16) < 5             # diagonal energy bands
    sparkle = _hash(xx, yy, 77) > 0.93
    flow = 0.55 + 0.3 * band + 0.25 * sparkle
    inner = xx < 16
    lvl = np.where(inner, prof ** 0.8 * flow, prof ** 1.6 * (0.45 + 0.2 * band))
    q = np.floor(np.clip(lvl, 0, 0.999) * 5).astype(int)
    pal_in = np.array([(0, 0, 0), PURPLE, VIOLET, MAGENTA, LILAC])
    pal_out = np.array([(0, 0, 0), DUSK, PURPLE, VIOLET, MAGENTA])
    rgb = np.where(inner[..., None], pal_in[q], pal_out[q])
    G[..., :3] = rgb
    G[..., 3] = np.where(q > 0, 255, 0)
    return Image.fromarray(core, 'RGBA'), Image.fromarray(G, 'RGBA')


# ------------------------------------------------------------------ the beam entity
def _face_uv(u, v, w, h, faces=('north', 'south', 'east', 'west')):
    return {f: {"uv": [u, v], "uv_size": [w, h]} for f in faces}


def beam_geo():
    """bones: root > aim (pitch) > beam_core / beam_glow (scaled to [width, length, width]); orb_* at the mouth.
    The beam is built along +y and the aim bone turns it to face forward (90 + pitch)."""
    six = ('north', 'south', 'east', 'west', 'up', 'down')
    bones = [
        {"name": "root", "pivot": [0, 0, 0]},
        {"name": "aim", "parent": "root", "pivot": [0, 0, 0]},
        {"name": "beam_core", "parent": "aim", "pivot": [0, 0, 0],
         "cubes": [{"origin": [-4, 0, -4], "size": [8, 16, 8], "uv": _face_uv(0, 0, 32, 64)}]},
        {"name": "beam_glow", "parent": "aim", "pivot": [0, 0, 0],
         "cubes": [{"origin": [-8, 0, -8], "size": [16, 16, 16], "uv": _face_uv(0, 0, 16, 64)},
                   {"origin": [-15, 0, -15], "size": [30, 16, 30], "uv": _face_uv(16, 0, 16, 64)}]},
        {"name": "orb_core", "parent": "root", "pivot": [0, 0, 0],
         "cubes": [{"origin": [-4, -4, -4], "size": [8, 8, 8], "uv": _face_uv(0, 0, 32, 64, six)}]},
        {"name": "orb_glow", "parent": "root", "pivot": [0, 0, 0],
         "cubes": [{"origin": [-9, -9, -9], "size": [18, 18, 18], "uv": _face_uv(0, 0, 16, 16, six)},
                   {"origin": [-15, -15, -15], "size": [30, 30, 30], "uv": _face_uv(16, 0, 16, 16, six)}]},
    ]
    return {"format_version": "1.12.0", "minecraft:geometry": [{
        "description": {"identifier": f"geometry.{NS}.void_beam_fx", "texture_width": 32, "texture_height": 64,
                        "visible_bounds_width": 160, "visible_bounds_height": 160, "visible_bounds_offset": [0, 0, 0]},
        "bones": bones}]}


def beam_anim():
    P = lambda k: f"q.property('{NS}:{k}')"
    w1 = f"{P('width')} * (1 + 0.09 * math.sin(q.life_time * 1800))"
    w2 = f"{P('width')} * (1 + 0.16 * math.sin(q.life_time * 1260 + 90))"
    return {"format_version": "1.8.0", "animations": {f"animation.{NS}.void_beam_fx": {
        "loop": True,
        "bones": {
            "aim": {"rotation": [f"90 + {P('pitch')}", 0, 0]},
            "beam_core": {"scale": [w1, P('len'), w1]},
            "beam_glow": {"scale": [w2, P('len'), w2]},
            "orb_core": {"rotation": ["q.life_time * 360", "q.life_time * 500", 0],
                         "scale": f"{P('charge')} * (1 + 0.15 * math.sin(q.life_time * 2200))"},
            "orb_glow": {"rotation": ["q.life_time * -240", "q.life_time * 300", "q.life_time * 120"],
                         "scale": f"{P('charge')} * (1 + 0.22 * math.sin(q.life_time * 1500))"},
        }}}}


def beam_entities():
    props = {f"{NS}:len": {"type": "float", "range": [0.0, 96.0], "default": 0.0, "client_sync": True},
             f"{NS}:pitch": {"type": "float", "range": [-90.0, 90.0], "default": 0.0, "client_sync": True},
             f"{NS}:width": {"type": "float", "range": [0.0, 4.0], "default": 1.0, "client_sync": True},
             f"{NS}:charge": {"type": "float", "range": [0.0, 3.0], "default": 0.0, "client_sync": True}}
    bp = {"format_version": "1.21.100", "minecraft:entity": {
        "description": {"identifier": f"{NS}:void_beam", "is_spawnable": False, "is_summonable": True,
                        "properties": props},
        "components": {
            "minecraft:type_family": {"family": ["vorthanax_fx", "inanimate"]},
            "minecraft:health": {"value": 100, "max": 100},
            "minecraft:collision_box": {"width": 0.1, "height": 0.1},
            "minecraft:physics": {"has_gravity": False, "has_collision": False},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:fire_immune": {},
            "minecraft:body_rotation_always_follows_head": {},
            "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_air": True, "breathes_water": True,
                                     "breathes_lava": True},
            "minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]},
            "minecraft:conditional_bandwidth_optimization": {"default_values": {
                "max_optimized_distance": 192.0, "max_dropped_ticks": 0, "use_motion_prediction_hints": False}},
            "minecraft:experience_reward": {"on_death": "0"},
        }}}
    rp = {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": f"{NS}:void_beam",
        "materials": {"core": "entity_emissive_alpha", "glow": "charged_creeper"},
        "textures": {"core": f"textures/entity/{NS}/void_beam_core", "glow": f"textures/entity/{NS}/void_beam_glow"},
        "geometry": {"default": f"geometry.{NS}.void_beam_fx"},
        "scripts": {"animate": ["beam"]},
        "animations": {"beam": f"animation.{NS}.void_beam_fx"},
        "render_controllers": [f"controller.render.{NS}.void_beam_core", f"controller.render.{NS}.void_beam_glow"],
        "enable_attachables": False}}}
    rc = {"format_version": "1.10.0", "render_controllers": {
        f"controller.render.{NS}.void_beam_core": {
            "geometry": "Geometry.default", "materials": [{"*": "Material.core"}], "textures": ["Texture.core"],
            "part_visibility": [{"*": True}, {"beam_glow": False}, {"orb_glow": False}]},
        f"controller.render.{NS}.void_beam_glow": {
            "geometry": "Geometry.default", "materials": [{"*": "Material.glow"}], "textures": ["Texture.glow"],
            "part_visibility": [{"*": True}, {"beam_core": False}, {"orb_core": False}],
            # the glow sleeves tile once per 4 blocks of beam and stream away from the maw
            "uv_anim": {"offset": [0.0, "q.life_time * -2.5"],
                        "scale": [1.0, f"math.max(0.25, q.property('{NS}:len') / 4)"]}},
    }}
    return bp, rp, rc


# ------------------------------------------------------------------ particles
AGE = "v.particle_age / v.particle_lifetime"


def _uv(name, frames=None, fps=12, stretch=True):
    x, y, w, h = CELLS[name]
    if frames:
        return {"texture_width": AW, "texture_height": AW,
                "flipbook": {"base_UV": [x, y], "size_UV": [w, h], "step_UV": [w, 0], "frames_per_second": fps,
                             "max_frame": frames, "stretch_to_lifetime": stretch}}
    return {"texture_width": AW, "texture_height": AW, "uv": [x, y], "uv_size": [w, h]}


def _uv_pick(names):
    """one of several same-size cells in a row, picked per particle"""
    x, y, w, h = CELLS[names[0]]
    n = len(names)
    return {"texture_width": AW, "texture_height": AW,
            "uv": [f"{x} + math.floor(v.particle_random_2 * {n}) * {w}", y], "uv_size": [w, h]}


def _tint(*stops):
    return {"color": {"gradient": {f"{t:.2f}": c for t, c in stops}, "interpolant": AGE}}


FADE = _tint((0, "#FFFFFFFF"), (0.7, "#FFFFFFFF"), (1, "#00FFFFFF"))


def _p(ident, comps, material='particles_add'):
    return {"format_version": "1.10.0", "particle_effect": {
        "description": {"identifier": f"{NS}:{ident}",
                        "basic_render_parameters": {"material": material, "texture": ATLAS}},
        "components": comps}}


def _size(a, b):
    s = f"{a} + ({b} - {a}) * {AGE}"
    return [s, s]


def burst(n, life, speed, s0, s1, uv, tint=FADE, radius=0.3, accel=(0, 0, 0), drag=1.5, facing='rotate_xyz',
          spin=True, direction='outwards', collide=None, rate=None, active=0.05, shape='sphere', extra=None,
          size=None, local=False):
    c = {"minecraft:emitter_lifetime_once": {"active_time": active},
         "minecraft:particle_lifetime_expression": {"max_lifetime": life},
         "minecraft:particle_initial_speed": speed,
         "minecraft:particle_motion_dynamic": {"linear_acceleration": list(accel), "linear_drag_coefficient": drag},
         "minecraft:particle_appearance_billboard": {"size": size or _size(s0, s1), "facing_camera_mode": facing,
                                                     "uv": uv},
         "minecraft:particle_appearance_tinting": tint}
    if shape == 'sphere':
        c["minecraft:emitter_shape_sphere"] = {"radius": radius, "direction": direction}
    elif shape == 'disc':
        c["minecraft:emitter_shape_disc"] = {"radius": radius, "plane_normal": "y", "direction": direction}
    else:
        c["minecraft:emitter_shape_point"] = {"direction": direction} if direction != 'outwards' else {}
    if rate:
        c["minecraft:emitter_rate_steady"] = {"spawn_rate": rate, "max_particles": 100}
    else:
        c["minecraft:emitter_rate_instant"] = {"num_particles": n}
    if spin:
        c["minecraft:particle_initial_spin"] = {"rotation": "math.random(0, 360)", "rotation_rate": "math.random(-90, 90)"}
    if collide:
        c["minecraft:particle_motion_collision"] = {"collision_drag": 4.0, "coefficient_of_restitution": collide,
                                                    "collision_radius": 0.05}
    if local:
        c["minecraft:emitter_local_space"] = {"position": True, "rotation": False}
    if extra:
        c.update(extra)
    return c


def flat(s0, s1, life, uv, tint=FADE, spin=False, lift=0.0):
    c = {"minecraft:emitter_rate_instant": {"num_particles": 1},
         "minecraft:emitter_lifetime_once": {"active_time": 0.05},
         "minecraft:emitter_shape_point": {"offset": [0, lift, 0]} if lift else {},
         "minecraft:particle_lifetime_expression": {"max_lifetime": life},
         "minecraft:particle_appearance_billboard": {"size": _size(s0, s1), "facing_camera_mode": "emitter_transform_xz",
                                                     "uv": uv},
         "minecraft:particle_appearance_tinting": tint}
    if spin:
        c["minecraft:particle_initial_spin"] = {"rotation": "math.random(0, 360)", "rotation_rate": spin if spin is not True else 0}
    return c


def seg(life, uv, wk=1.0, flicker=True, tint=FADE):
    """one stretched piece between two points: the script passes v.dir (unit), v.len and v.width"""
    w = f"v.width * {0.5 * wk} * (1.0 - 0.45 * {AGE})"
    if flicker:
        w = f"v.width * {0.5 * wk} * (0.75 + 0.25 * math.sin(v.particle_age * 3000 + v.particle_random_1 * 360)) * (1.0 - 0.4 * {AGE})"
    return {"minecraft:emitter_rate_instant": {"num_particles": 1},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_point": {},
            "minecraft:particle_lifetime_expression": {"max_lifetime": life},
            "minecraft:particle_appearance_billboard": {
                "size": ["v.len * 0.5", w], "facing_camera_mode": "lookat_direction",
                "direction": {"mode": "custom", "custom_direction": ["v.dir.x", "v.dir.y", "v.dir.z"]}, "uv": uv},
            "minecraft:particle_appearance_tinting": tint}


def particles():
    P = {}
    hot = _tint((0, "#FFFFFFFF"), (0.4, "#FFFFE8FF"), (1, "#00C860FF"))
    # --- lightning
    P['vx_bolt_glow'] = (seg(0.24, _uv('bolt_glow'), 1.0), 'particles_add')
    P['vx_bolt_core'] = (seg(0.16, _uv('bolt_core'), 1.0), 'particles_add')
    arc = seg(0.1, _uv('arc0'), 1.0)
    arc["minecraft:particle_appearance_billboard"]["uv"] = {
        "texture_width": AW, "texture_height": AW, "flipbook": {"base_UV": list(CELLS['arc0'][:2]), "size_UV": [16, 16],
                                                              "step_UV": [16, 0], "frames_per_second": 30, "max_frame": 2,
                                                              "loop": True}}
    P['vx_arc'] = (arc, 'particles_add')
    P['vx_node'] = (burst(1, 0.2, 0, 0.55, 0.25, _uv('glow'), hot, 0.0, spin=False), 'particles_add')
    P['vx_flash'] = (burst(1, 0.18, 0, 2.2, 3.4, _uv('flash'), hot, 0.0), 'particles_add')
    P['vx_flash_big'] = (burst(1, 0.26, 0, 4.0, 6.5, _uv('flash'), hot, 0.0), 'particles_add')
    P['vx_glow_big'] = (burst(1, 0.35, 0, 3.5, 1.0, _uv('glow'), _tint((0, "#FFFFFFFF"), (1, "#00B040FF")), 0.0,
                              spin=False), 'particles_add')
    P['vx_shock'] = (flat(0.8, 7.0, 0.45, _uv('bigshock'), _tint((0, "#FFFFFFFF"), (0.6, "#C0FFFFFF"), (1, "#00FFFFFF")),
                          lift=0.15), 'particles_add')
    P['vx_shock_big'] = (flat(1.5, 15.0, 0.7, _uv('bigshock'), _tint((0, "#FFFFFFFF"), (0.6, "#B0FFFFFF"), (1, "#00FFFFFF")),
                              lift=0.15), 'particles_add')
    P['vx_shock_air'] = (burst(1, 0.4, 0, 0.6, 5.0, _uv('bigshock'), _tint((0, "#FFFFFFFF"), (1, "#00FFFFFF")), 0.0,
                               spin=False), 'particles_add')
    P['vx_sparks'] =(burst(16, "math.random(0.45, 0.9)", "math.random(6, 15)", 0, 0, _uv('streak'),
                            _tint((0, "#FFFFFFFF"), (0.5, "#FFFFD8FF"), (1, "#00B050F0")), 0.2, (0, -16, 0), 1.2,
                            'lookat_direction', spin=False, collide=0.45,
                            size=[f"0.34 * (1 - {AGE})", f"0.06"]), 'particles_add')
    P['vx_sparks'][0]["minecraft:particle_appearance_billboard"]["direction"] = {"mode": "derive_from_velocity",
                                                                                 "min_speed_threshold": 0.01}
    P['vx_pixels'] = (burst(12, "math.random(0.5, 1.1)", "math.random(3, 9)", 0.09, 0.05, _uv('spark'),
                            _tint((0, "#FFFFFFFF"), (1, "#00D070FF")), 0.3, (0, -9, 0), 1.0, collide=0.35),
                      'particles_add')
    P['vx_embers'] = (burst(6, "math.random(1.0, 1.8)", "math.random(0.4, 1.6)", 0.08, 0.03, _uv('mote'),
                            _tint((0, "#FFFFFFFF"), (0.6, "#FFFFFFFF"), (1, "#00FFFFFF")), 1.2, (0, 1.4, 0), 0.6),
                      'particles_add')
    smoke_t = _tint((0, "#00FFFFFF"), (0.08, "#C8B8A8C8"), (0.6, "#A0806C90"), (1, "#00403050"))
    P['vx_smoke'] = (burst(5, "math.random(1.4, 2.2)", "math.random(0.6, 1.8)", 1.1, 2.4,
                           _uv('smoke0', 8, stretch=True), smoke_t, 0.8, (0, 0.9, 0), 1.6), 'particles_blend')
    P['vx_smoke_big'] = (burst(10, "math.random(1.8, 2.8)", "math.random(1.5, 3.5)", 1.8, 3.8,
                               _uv('smoke0', 8, stretch=True), smoke_t, 1.6, (0, 1.1, 0), 1.6), 'particles_blend')
    P['vx_dust'] = (burst(6, "math.random(0.9, 1.5)", "math.random(2, 5)", 0.9, 2.2, _uv('smoke0', 8),
                          _tint((0, "#00FFFFFF"), (0.08, "#B0E6E2B0"), (1, "#00B8B080")), 1.0, (0, 0.6, 0), 2.5,
                          shape='disc', direction='outwards'), 'particles_blend')
    P['vx_scorch'] = (flat(1.7, 1.7, 7.0, _uv_pick([f'scorch{i}' for i in range(4)]),
                           _tint((0, "#FFFFFFFF"), (0.7, "#FFFFFFFF"), (1, "#00FFFFFF")), spin=True, lift=0.06),
                      'particles_blend')
    P['vx_scorch_small'] = (flat(0.9, 0.9, 3.5, _uv_pick([f'scorch{i}' for i in range(4)]),
                                 _tint((0, "#FFFFFFFF"), (0.6, "#FFFFFFFF"), (1, "#00FFFFFF")), spin=True, lift=0.06),
                            'particles_blend')
    P['vx_fire'] = (burst(2, "math.random(0.55, 0.9)", "math.random(0.3, 1.0)", 0.45, 0.9, _uv('fire0', 6),
                          FADE, 0.5, (0, 2.2, 0), 1.5, spin=False, facing='lookat_y'), 'particles_add')
    P['vx_charge'] = (burst(6, 0.42, 11.0, 0, 0, _uv('streak'), _tint((0, "#00FFFFFF"), (0.3, "#FFFFFFFF"), (1, "#FFFFFFFF")),
                            4.6, (0, 0, 0), 0.0, 'lookat_direction', spin=False, direction='inwards',
                            size=["0.5", "0.07"]), 'particles_add')
    P['vx_charge'][0]["minecraft:particle_appearance_billboard"]["direction"] = {"mode": "derive_from_velocity",
                                                                                 "min_speed_threshold": 0.01}
    P['vx_charge_ring'] = (burst(1, 0.35, 0, 3.4, 0.3, _uv('ring'), _tint((0, "#00FFFFFF"), (0.25, "#FFFFFFFF"),
                                                                           (1, "#FFFFFFFF")), 0.0, spin=False),
                           'particles_add')
    P['vx_beam_hit'] = (burst(1, 0.1, 0, 1.7, 2.6, _uv('flash'), hot, 0.0), 'particles_add')
    # --- orbs / bursts (Vorthanax's palette for the shared attacks)
    P['vx_orb'] = (burst(1, 0.1, 0, 1.0, 0.85, _uv('glow'), _tint((0, "#FFFFFFFF"), (1, "#FFFFFFFF")), 0.0, spin=False),
                   'particles_add')
    P['vx_trail'] = (burst(2, "math.random(0.35, 0.6)", "math.random(0.1, 0.5)", 0.55, 0.1, _uv('glow'),
                           _tint((0, "#FFFFFFFF"), (1, "#00A040FF")), 0.25, (0, 0.2, 0), 1.0, spin=False), 'particles_add')
    P['vx_burst'] = (burst(14, "math.random(0.5, 0.9)", "math.random(3, 8)", 0.9, 2.4, _uv('fire0', 6), FADE, 0.6,
                           (0, 1.5, 0), 3.0), 'particles_add')
    P['vx_burst_small'] = (burst(6, "math.random(0.3, 0.55)", "math.random(2, 4)", 0.5, 1.3, _uv('fire0', 6), FADE, 0.3,
                                 (0, 1.5, 0), 3.0), 'particles_add')
    P['vx_phase'] = (burst(36, "math.random(0.8, 1.4)", "math.random(9, 18)", 0.0, 0.0, _uv('streak'),
                           _tint((0, "#FFFFFFFF"), (0.5, "#FFFFE0FF"), (1, "#00B040FF")), 1.0, (0, 0, 0), 2.0,
                           'lookat_direction', spin=False, size=[f"1.4 * (1 - {AGE})", "0.12"]), 'particles_add')
    P['vx_phase'][0]["minecraft:particle_appearance_billboard"]["direction"] = {"mode": "derive_from_velocity",
                                                                                "min_speed_threshold": 0.01}
    P['vx_warn'] = (flat(2.0, 2.6, 0.4, _uv('warn'), _tint((0, "#00FFFFFF"), (0.3, "#FFFFFFFF"), (1, "#00FFFFFF")),
                         lift=0.12), 'particles_add')
    P['vx_warn_big'] = (flat(4.5, 5.2, 0.4, _uv('warn'), _tint((0, "#00FFFFFF"), (0.3, "#FFFFFFFF"), (1, "#00FFFFFF")),
                             lift=0.12), 'particles_add')
    # --- breath and pools
    P['vx_breath'] = (burst(3, "math.random(0.8, 1.2)", "math.random(12, 18)", 0.4, 2.2, _uv('breath0', 8), FADE, 0.15,
                            (0, 0.2, 0), 2.2, shape='point',
                            direction=["v.dir.x + math.random(-0.14, 0.14)", "v.dir.y + math.random(-0.14, 0.14)",
                                       "v.dir.z + math.random(-0.14, 0.14)"], collide=0.0), 'particles_blend')
    P['vx_pool'] = (flat(2.6, 2.8, 0.75, _uv('pool'), _tint((0, "#00FFFFFF"), (0.2, "#FFFFFFFF"), (0.8, "#FFFFFFFF"),
                                                            (1, "#00FFFFFF")), spin=20, lift=0.08), 'particles_blend')
    P['vx_pool_motes'] = (burst(4, "math.random(0.8, 1.4)", "math.random(0.2, 0.6)", 0.12, 0.04, _uv('mote'), FADE, 2.4,
                                (0, 1.6, 0), 0.8, shape='disc', direction=[0, 1, 0]), 'particles_add')
    # --- rift portals, blink, gravity
    P['vx_portal_ring'] = (burst(1, 0.32, 0, 3.3, 3.5, _uv('portal'), _tint((0, "#00FFFFFF"), (0.2, "#FFFFFFFF"),
                                                                             (0.8, "#FFFFFFFF"), (1, "#00FFFFFF")),
                                 0.0, facing='lookat_y', extra={"minecraft:particle_initial_spin": {
                                     "rotation": "math.random(0, 360)", "rotation_rate": 240}}, spin=False),
                           'particles_add')
    P['vx_portal_core'] = (burst(1, 0.32, 0, 2.5, 2.6, _uv('dark'), _tint((0, "#00FFFFFF"), (0.2, "#FFFFFFFF"),
                                                                           (0.8, "#FFFFFFFF"), (1, "#00FFFFFF")),
                                 0.0, facing='lookat_y', spin=False), 'particles_blend')
    P['vx_portal_swirl'] = (burst(1, 0.32, 0, 2.4, 2.4, _uv('swirl'), _tint((0, "#00FFFFFF"), (0.2, "#FFFFFFFF"),
                                                                             (1, "#00FFFFFF")), 0.0, facing='lookat_y',
                                  extra={"minecraft:particle_initial_spin": {"rotation": "math.random(0, 360)",
                                                                             "rotation_rate": -420}}, spin=False),
                            'particles_add')
    P['vx_tear'] = (burst(1, 0.7, 0, 0, 0, _uv('tear'), _tint((0, "#00FFFFFF"), (0.15, "#FFFFFFFF"), (0.75, "#FFFFFFFF"),
                                                              (1, "#00FFFFFF")), 0.0, facing='lookat_y', spin=False,
                          size=[f"0.6 + 0.9 * math.sin({AGE} * 180)", f"2.6 + 1.6 * math.sin({AGE} * 180)"]),
                    'particles_blend')
    P['vx_implode'] = (burst(22, 0.42, 22.0, 0, 0, _uv('streak'), _tint((0, "#00FFFFFF"), (0.3, "#FFFFFFFF"),
                                                                        (1, "#FFFFFFFF")), 9.0, (0, 0, 0), 0.0,
                             'lookat_direction', spin=False, direction='inwards', size=["0.9", "0.1"]), 'particles_add')
    P['vx_implode'][0]["minecraft:particle_appearance_billboard"]["direction"] = {"mode": "derive_from_velocity",
                                                                                  "min_speed_threshold": 0.01}
    P['vx_rune'] = (flat(9.0, 9.0, 0.55, _uv('rune'), _tint((0, "#00FFFFFF"), (0.25, "#FFFFFFFF"), (0.75, "#FFFFFFFF"),
                                                            (1, "#00FFFFFF")), spin=36, lift=0.1), 'particles_add')
    P['vx_vortex'] = (burst(12, 1.0, 9.0, 0.16, 0.05, _uv('mote'), _tint((0, "#00FFFFFF"), (0.3, "#FFFFFFFF"),
                                                                         (1, "#00FFFFFF")), 13.0, (0, 3.0, 0), 0.4,
                            shape='disc', direction='inwards'), 'particles_add')
    P['vx_debris'] = (burst(6, "math.random(1.6, 2.4)", "math.random(1.0, 3.0)", 0.22, 0.22,
                            _uv_pick(['endstone', 'amethyst', 'obsidian']), FADE, 12.0, (0, 1.6, 0), 0.5,
                            shape='disc', direction=[0, 1, 0]), 'particles_alpha')
    P['vx_debris_fall'] = (burst(12, "math.random(1.0, 1.8)", "math.random(5, 11)", 0.2, 0.2,
                                 _uv_pick(['endstone', 'amethyst', 'obsidian']), FADE, 1.0, (0, -22, 0), 0.4,
                                 direction=["math.random(-1, 1)", "math.random(0.4, 1.2)", "math.random(-1, 1)"],
                                 shape='point', collide=0.3), 'particles_alpha')
    P['vx_shard'] = (seg(0.07, _uv('shard'), 1.0, flicker=False, tint=_tint((0, "#FFFFFFFF"), (1, "#FFFFFFFF"))),
                     'particles_add')
    P['vx_shatter'] = (burst(10, "math.random(0.5, 1.0)", "math.random(3, 8)", 0.2, 0.08, _uv('shard'),
                             FADE, 0.3, (0, -14, 0), 0.8, collide=0.4), 'particles_add')
    # --- wing gust
    P['vx_gust'] = (burst(3, 0.6, "math.random(16, 24)", 0, 0, _uv('streak'),
                          _tint((0, "#00FFFFFF"), (0.2, "#C0FFFFFF"), (1, "#00FFFFFF")), 0.8, (0, 0, 0), 1.2,
                          'lookat_direction', spin=False, shape='sphere',
                          direction=["v.dir.x + math.random(-0.2, 0.2)", "v.dir.y + math.random(-0.1, 0.1)",
                                     "v.dir.z + math.random(-0.2, 0.2)"], size=["1.4", "0.07"]), 'particles_add')
    P['vx_gust'][0]["minecraft:particle_appearance_billboard"]["direction"] = {"mode": "derive_from_velocity",
                                                                               "min_speed_threshold": 0.01}
    # --- the Throne: brazier void-fire and crystal motes
    P['vx_brazier'] = (burst(0, "math.random(0.6, 1.0)", "math.random(0.2, 0.8)", 0.55, 0.9, _uv('fire0', 6), FADE, 0.45,
                             (0, 2.0, 0), 1.5, spin=False, facing='lookat_y', rate=7, active=1.05), 'particles_add')
    P['vx_brazier_motes'] = (burst(0, "math.random(1.0, 1.6)", "math.random(0.3, 0.9)", 0.08, 0.03, _uv('mote'), FADE,
                                   0.6, (0, 1.4, 0), 0.6, rate=3, active=1.05), 'particles_add')
    for s, (a, b) in (('l', ("#FFF0B8FF", "#00A040F0")), ('c', ("#FFFFE0FF", "#00D060E0")),
                      ('r', ("#FFD0C8FF", "#006040E0"))):
        P[f'vx_mouth_glow_{s}'] = ({
            "minecraft:emitter_local_space": {"position": True, "rotation": False},
            "minecraft:emitter_rate_steady": {"spawn_rate": 14, "max_particles": 24},
            "minecraft:emitter_lifetime_once": {"active_time": 1.0},
            "minecraft:emitter_shape_sphere": {"radius": 0.9, "direction": "outwards"},
            "minecraft:particle_lifetime_expression": {"max_lifetime": 0.4},
            "minecraft:particle_initial_speed": 0.8,
            "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 1.0, 0]},
            "minecraft:particle_appearance_billboard": {"size": [f"0.7 - 0.5 * {AGE}", f"0.7 - 0.5 * {AGE}"],
                                                        "facing_camera_mode": "rotate_xyz", "uv": _uv('glow')},
            "minecraft:particle_appearance_tinting": _tint((0, a), (1, b))}, 'particles_add')
    return {k: _p(k, c, m) for k, (c, m) in P.items()}


# ------------------------------------------------------------------ sounds (vx_sounds.py renders the files)
VX_SOUNDS = {
    "vx_bolt": ("hostile", 192.0, 32.0, 1.0), "vx_arc": ("hostile", 96.0, 16.0, 0.8),
    "vx_beam_charge": ("hostile", 128.0, 24.0, 1.0), "vx_beam_fire": ("hostile", 160.0, 32.0, 1.0),
    "vx_beam_loop": ("hostile", 128.0, 24.0, 0.9), "vx_blink": ("hostile", 128.0, 24.0, 1.0),
    "vx_portal": ("hostile", 128.0, 24.0, 1.0), "vx_gravity": ("hostile", 128.0, 32.0, 1.0),
    "vx_slam": ("hostile", 192.0, 32.0, 1.0), "vx_gust": ("hostile", 128.0, 24.0, 1.0),
    "vx_shatter": ("hostile", 64.0, 12.0, 0.8),
}


def sound_defs():
    return {f"{NS}.{k}": {"category": cat, "max_distance": maxd, "min_distance": mind,
                          "sounds": [{"name": f"sounds/{NS}/{k}", "volume": vol}]}
            for k, (cat, maxd, mind, vol) in VX_SOUNDS.items()}


def throne_js():
    import gen_world
    if not gen_world.THRONE:
        gen_world.build_throne(gen_world.THEMES['rift'])
    T = gen_world.THRONE
    return ("// generated by gen_vx.py from gen_world.build_throne: the Throne of Vorthanax (world coordinates)\n"
            "export const THRONE = " + json.dumps({k: T[k] for k in ('center', 'floor_y', 'radius', 'pillars', 'braziers')})
            + ";\n")


def _W(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        if isinstance(obj, str):
            f.write(obj)
        else:
            json.dump(obj, f, indent=2)


def build(BP, RP):
    atlas().save(f'{RP}/{ATLAS}.png')
    core, glow_ = beam_textures()
    os.makedirs(f'{RP}/textures/entity/{NS}', exist_ok=True)
    core.save(f'{RP}/textures/entity/{NS}/void_beam_core.png')
    glow_.save(f'{RP}/textures/entity/{NS}/void_beam_glow.png')
    _W(f'{RP}/models/entity/{NS}_void_beam.geo.json', beam_geo())
    _W(f'{RP}/animations/{NS}_void_beam.animation.json', beam_anim())
    bp, rp, rc = beam_entities()
    _W(f'{BP}/entities/{NS}_void_beam.json', bp)
    _W(f'{RP}/entity/{NS}_void_beam.entity.json', rp)
    _W(f'{RP}/render_controllers/{NS}_void_beam.render_controllers.json', rc)
    for k, v in particles().items():
        _W(f'{RP}/particles/{NS}_{k}.json', v)
    _W(f'{BP}/scripts/vx_data.js', throne_js())
    return {'lang': {f"entity.{NS}:void_beam.name": "Void Beam"}, 'sounds': sound_defs()}


if __name__ == '__main__':
    import sys
    out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/vx_atlas.png'
    img = atlas()
    img.resize((AW * 3, AW * 3), Image.NEAREST).save(out)
    print('atlas ->', out, len(particles()), 'particles')
