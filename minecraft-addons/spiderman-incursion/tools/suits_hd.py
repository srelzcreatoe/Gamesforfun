"""HD (4x) suit textures: smooth anti-aliased webbing, muscle shading, shaped lenses, raised emblems.

The 64x64 humanoid layout is painted on a 256x256 canvas. The inner layer (head, body, arms, legs) is
the fabric; the outer layer (hat, jacket, sleeves, pants) is transparent except for the parts that sit
proud of the suit: lenses, emblem, belts, cuffs and armour plates. geo.suit_piece draws both layers.

All artwork is original and procedural (seeded: a re-run gives the same pixels).

Local coordinates per part (see art.texel_to_local): x in [-w/2, w/2] (+x = the character's right),
y in [0, h] bottom to top, z in [-d/2, d/2] (-z = front).

Run:  python3 tools/suits_hd.py [suit ...]
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from art import Canvas, PARTS, FACES, face_rect, texel_to_local, hexc, mix, noise2, norm, dot, cross  # noqa: E402

S = 4
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.path.join(ROOT, 'packs', 'RP')
INNER = ('head', 'body', 'rarm', 'larm', 'rleg', 'lleg')
OUTER = {'hat': 'head', 'jacket': 'body', 'rsleeve': 'rarm', 'lsleeve': 'larm', 'rpants': 'rleg', 'lpants': 'lleg'}
ARMS, LEGS = ('rarm', 'larm'), ('rleg', 'lleg')


def C(h):
    return hexc(h)


def clamp(v, a=0.0, b=1.0):
    return a if v < a else b if v > b else v


def smooth(a, b, v):
    t = clamp((v - a) / (b - a))
    return t * t * (3 - 2 * t)


def lit(c, f):
    """Brighten (f > 1) or darken a colour, keeping the hue of highlights."""
    if f <= 1:
        return (int(c[0] * f), int(c[1] * f), int(c[2] * f), c[3])
    return mix(c, (255, 255, 255, c[3]), min(0.85, (f - 1) * 0.8))


# ------------------------------------------------------------------ shapes
def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy + 1e-9))
    return math.hypot(px - ax - dx * t, py - ay - dy * t)


def poly_sd(px, py, pts):
    """Signed distance to a polygon (negative inside)."""
    d = 1e9
    inside = False
    n = len(pts)
    for k in range(n):
        ax, ay = pts[k]
        bx, by = pts[(k + 1) % n]
        d = min(d, seg_dist(px, py, ax, ay, bx, by))
        if (ay > py) != (by > py) and px < (bx - ax) * (py - ay) / (by - ay) + ax:
            inside = not inside
    return -d if inside else d


def rounded(pts, steps=4):
    """Chaikin corner cutting: turns a rough polygon into a smooth lens."""
    for _ in range(steps):
        out = []
        n = len(pts)
        for k in range(n):
            (ax, ay), (bx, by) = pts[k], pts[(k + 1) % n]
            out += [(ax * 0.8 + bx * 0.2, ay * 0.8 + by * 0.2), (ax * 0.2 + bx * 0.8, ay * 0.2 + by * 0.8)]
        pts = out
    return pts


# spider emblems: capsules (ax, ay, bx, by, radius) for x >= 0, mirrored; the origin is the thorax
def spider(scale=1.0, legs=1.0, wide=1.0, thick=0.17, body=1.0):
    b = [(0, 0.05, 0, 0.5, 0.42 * body), (0, 0.95, 0, 1.0, 0.27 * body), (0, -0.75, 0, -1.55, 0.36 * body), (0, -2.0, 0, -2.2, 0.16 * body)]
    l = [
        (0.3, 0.55, 1.25, 1.35), (1.25, 1.35, 1.45, 2.9),
        (0.35, 0.3, 1.75, 0.75), (1.75, 0.75, 2.35, 1.95),
        (0.35, 0.0, 1.7, -0.55), (1.7, -0.55, 2.2, -1.9),
        (0.3, -0.3, 1.0, -1.35), (1.0, -1.35, 1.25, -3.1),
    ]
    out = [(ax, ay * scale, bx, by * scale, r * scale) for ax, ay, bx, by, r in b]
    out += [(ax * scale * wide, ay * scale * legs, bx * scale * wide, by * scale * legs, thick) for ax, ay, bx, by in l]
    return out


def spider_long(scale=1.0, thick=0.24):
    """The big spider whose legs wrap over the shoulders and round the ribs."""
    b = [(0, 0.3, 0, 0.9, 0.62), (0, 1.5, 0, 1.6, 0.42), (0, -0.7, 0, -2.6, 0.55), (0, -3.2, 0, -3.8, 0.24)]
    l = [
        (0.4, 0.9, 1.9, 2.2), (1.9, 2.2, 2.6, 4.6),
        (0.5, 0.5, 2.4, 0.9), (2.4, 0.9, 4.3, 2.3),
        (0.5, 0.0, 2.3, -0.6), (2.3, -0.6, 4.3, -1.9),
        (0.4, -0.6, 1.8, -1.9), (1.8, -1.9, 2.5, -5.4),
    ]
    return [(a * scale, bb * scale, c * scale, d * scale, r * scale) for a, bb, c, d, r in b] + \
           [(a * scale, bb * scale, c * scale, d * scale, thick) for a, bb, c, d in l]


def emblem_sd(x, y, shape):
    ax = abs(x)
    return min(seg_dist(ax, y, a, b, c, d) - r for a, b, c, d, r in shape)


# lenses: polygons for |x| (0 = middle of the face), y from the chin
LENS = {
    'raimi': rounded([(0.75, 3.55), (1.75, 2.55), (3.0, 3.1), (3.55, 5.7), (2.1, 5.05)], 3),
    'bnd': rounded([(0.55, 3.8), (1.3, 2.75), (2.9, 2.7), (3.6, 4.1), (3.55, 5.55), (2.2, 5.15)], 3),
    'amazing': rounded([(0.5, 3.55), (1.7, 2.3), (3.1, 3.3), (3.7, 6.2), (2.0, 5.3)], 3),
    'symbiote': [(0.55, 3.55), (1.4, 2.35), (2.6, 2.7), (3.3, 3.9), (3.95, 6.4), (3.0, 5.75), (2.45, 5.7), (1.4, 4.75)],
    'anti': [(0.6, 3.7), (1.5, 2.6), (2.7, 2.85), (3.4, 4.2), (3.8, 5.9), (2.6, 5.2), (1.6, 4.6)],
    'plate': [(0.65, 3.6), (1.5, 2.9), (3.1, 3.3), (3.6, 5.1), (2.1, 4.7)],
}


# ------------------------------------------------------------------ webbing (returns the distance to a line)
def web_head(p, spokes=16, ring=0.30):
    q = norm((p[0] / 4, (p[1] - 3.75) / 4.4, p[2] / 4))
    f = norm((0, -0.05, -1))
    cosd = clamp(dot(q, f), -1, 1)
    d = math.acos(cosd)
    up = norm(cross(cross(f, (0, 1, 0)), f))
    rt = norm(cross(f, up))
    t = tuple(q[k] - f[k] * cosd for k in range(3))
    b = math.atan2(dot(t, up), dot(t, rt)) * spokes / math.tau
    fr = b - math.floor(b)
    d_sp = min(fr, 1 - fr) * math.tau / spokes * math.sin(d) * 4.2
    sag = d * (1 - 0.17 * math.sin(math.pi * fr))
    k = sag / ring
    d_ring = abs(k - round(k)) * ring * 4.2 if round(k) >= 1 else 9
    return min(d_sp if d > 0.14 else 9, d_ring)


def web_body(p, spokes=14, ring=1.35, cy=8.3):
    x, y = p[0], p[1] - cy
    if abs(p[2]) < 1.99 and abs(x) > 3.9:       # the sides carry on from the front
        x = (4 + (p[2] + 2)) * (1 if x > 0 else -1)
    r = math.hypot(x, y)
    a = math.atan2(y, x) * spokes / math.tau + 0.25
    fr = a - math.floor(a)
    d_sp = min(fr, 1 - fr) * math.tau / spokes * r
    k = r * (1 - 0.14 * math.sin(math.pi * fr)) / ring
    d_ring = abs(k - round(k)) * ring if round(k) >= 1 else 9
    return min(d_sp if r > 0.5 else 9, d_ring)


def web_limb(p, spokes=8, ring=1.55, sag=0.5, phase=0.0):
    a = math.atan2(p[0] / 2, -p[2] / 2) / math.tau * spokes + phase
    fr = a - math.floor(a)
    d_sp = min(fr, 1 - fr) * 14 / spokes
    k = (p[1] + sag * math.sin(math.pi * fr)) / ring
    return min(d_sp, abs(k - round(k)) * ring)


def web_dist(part, face, p, st):
    if part == 'head':
        return web_head(p, st.get('head_spokes', 16), st.get('head_ring', 0.30))
    if part == 'body':
        if face in ('top', 'bottom'):
            return web_limb((p[0], p[2] * 2 + 4, -1), 6, 1.5)
        return web_body(p, st.get('body_spokes', 14), st.get('body_ring', 1.35))
    return web_limb(p, st.get('limb_spokes', 8), st.get('limb_ring', 1.55))


# ------------------------------------------------------------------ muscle relief
FRONT_BODY = [(1.95, 8.9, 2.0, 1.7, 0.9), (0.95, 6.15, 0.95, 0.85, 0.5), (0.95, 4.35, 0.95, 0.9, 0.5), (0.95, 2.45, 0.95, 1.0, 0.45),
              (3.2, 5.2, 0.8, 2.6, 0.4), (3.3, 11.0, 1.2, 1.0, 0.4)]
BACK_BODY = [(2.2, 9.1, 1.8, 2.4, 0.8), (2.4, 5.8, 1.4, 2.4, 0.5), (1.1, 3.0, 1.0, 2.2, 0.45), (1.2, 11.4, 1.6, 0.9, 0.4)]


def bumps(x, y, items):
    h = 0.0
    for cx, cy, rx, ry, k in items:
        q = 1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2
        if q > 0:
            h += k * math.sqrt(q)
    return h


def relief(part, face, p):
    """Height of the muscles under the fabric at a point (about 0..1)."""
    x, y, z = p
    if part == 'body':
        if face == 'front':
            return bumps(abs(x), y, FRONT_BODY)
        if face == 'back':
            return bumps(abs(x), y, BACK_BODY)
        if face in ('left', 'right'):
            return bumps(z, y, [(0, 8.6, 1.9, 2.4, 0.5), (0, 5.4, 1.7, 1.0, 0.35), (0, 3.4, 1.6, 1.0, 0.3), (0, 1.6, 1.6, 0.9, 0.3)])
        return 0
    a = x if face in ('front', 'back') else z
    if part in ARMS:
        if face == 'back':
            return bumps(a, y, [(0, 10.4, 2.0, 1.7, 0.7), (0, 7.4, 1.7, 2.0, 0.7), (0, 3.6, 1.6, 2.2, 0.5)])
        return bumps(a, y, [(0, 10.3, 2.0, 1.8, 0.8), (0, 7.2, 1.6, 1.7, 0.7), (0, 3.7, 1.7, 2.3, 0.55)])
    if part in LEGS:
        if face == 'back':
            return bumps(a, y, [(0, 9.0, 1.8, 2.9, 0.6), (0, 3.7, 1.6, 2.2, 0.75)])
        return bumps(a, y, [(0, 9.0, 1.8, 2.7, 0.7), (0, 5.7, 1.1, 0.9, 0.6), (0, 3.1, 1.4, 2.0, 0.4)])
    # head: cheekbones, brow and the bridge of the nose
    if face == 'front':
        return bumps(abs(x), y, [(0, 3.3, 0.8, 1.6, 0.35), (2.0, 5.9, 2.0, 0.9, 0.3), (2.3, 2.0, 1.4, 1.2, 0.3)])
    if face in ('left', 'right'):
        return bumps(z, y, [(0.3, 3.8, 1.2, 1.5, 0.25)])
    return 0


def light(part, face, p, strength=0.17):
    e = 0.3
    x, y, z = p
    side = (lambda d: (x + d, y, z)) if face in ('front', 'back') else (lambda d: (x, y, z + d))
    if face in ('top', 'bottom'):
        return 0.0
    dy = (relief(part, face, (x, y + e, z)) - relief(part, face, (x, y - e, z))) / (2 * e)
    dx = (relief(part, face, side(e)) - relief(part, face, side(-e))) / (2 * e)
    return clamp(-dy * 0.8 * strength + dx * 0.25 * strength, -0.3, 0.26) + relief(part, face, p) * strength * 0.35


def ambient(part, face, p):
    """Baked shadows: undersides, armpits, the bottom of each part and the box corners."""
    x, y, z = p
    w, h, d = PARTS[part][2:]
    f = 0.0
    if face == 'top':
        f += 0.05
    if face == 'bottom':
        f -= 0.22
    if part in ARMS or part in LEGS:
        f -= 0.10 * (1 - y / h)
        inner = (part in ('rarm', 'rleg') and face == 'left') or (part in ('larm', 'lleg') and face == 'right')
        if inner:
            f -= 0.12
    if part == 'body':
        f -= 0.08 * (1 - y / h)
        if face in ('left', 'right'):
            f -= 0.12
    if part == 'head':
        f -= 0.13 * smooth(2.6, 0.0, y)
    a = x if face in ('front', 'back', 'top', 'bottom') else z
    lim = (w if face in ('front', 'back', 'top', 'bottom') else d) / 2
    f -= 0.10 * smooth(lim - 0.75, lim, abs(a))
    return f


# ------------------------------------------------------------------ the painter
def paint(spec):
    cv = Canvas(64 * S, 64 * S)
    region, cols, seed = spec['region'], spec['colors'], spec.get('seed', 1)
    st = spec.get('web', {})
    lw = st.get('lw', 0.12)
    seam = spec.get('seam')
    for part in INNER:
        for face in FACES:
            fx, fy, fw, fh = face_rect(part, face)
            X, Y, W, H = fx * S, fy * S, fw * S, fh * S
            for j in range(H):
                for i in range(W):
                    p = texel_to_local(part, face, i, j, S)
                    key = region(part, face, p)
                    c = cols[key]
                    base = c['base'](part, face, p) if callable(c['base']) else c['base']
                    f = 1.0 + ambient(part, face, p) + light(part, face, p, spec.get('muscle', 0.17))
                    n = noise2(X + i, Y + j, seed)
                    f += (n - 0.5) * c.get('grain', spec.get('grain', 0.05))
                    if 'tex' in c:
                        f += c['tex'](part, face, i, j, p)
                    out = base
                    if c.get('web'):
                        d = web_dist(part, face, p, st)
                        cover = clamp((lw + 0.125 - d) / 0.25)
                        # emboss: a lit edge above each web line, a soft shadow under it
                        q = texel_to_local(part, face, i, j + 1, S)
                        d2 = web_dist(part, face, q, st)
                        edge = clamp((lw + 0.125 - d2) / 0.25) * (1 - cover)
                        out = mix(out, c['hi'], edge * 0.45) if c.get('hi') else out
                        out = mix(out, c['line'], cover * c.get('alpha', 0.92))
                    out = lit(out, f)
                    if seam and _edge(region, part, face, i, j, key):
                        out = mix(out, seam, 0.6)
                    cv.px[X + i, Y + j] = out
    for part, inner in OUTER.items():
        for face in FACES:
            fx, fy, fw, fh = face_rect(part, face)
            X, Y, W, H = fx * S, fy * S, fw * S, fh * S
            for j in range(H):
                for i in range(W):
                    p = texel_to_local(part, face, i, j, S)
                    for layer in spec['raised']:
                        c = layer(inner, face, p, i, j)
                        if c is None:
                            continue
                        glow = len(c) == 2
                        c = c[0] if glow else lit(c, 1.0 + ambient(inner, face, p) * 0.7 + (noise2(X + i, Y + j, seed + 5) - 0.5) * 0.04)
                        cv.px[X + i, Y + j] = c[:3] + (255,)
                        if layer in spec.get('both', ()):  # painted on the fabric too (no gap when seen from the side)
                            ix, iy, _, _ = face_rect(inner, face)
                            cv.px[ix * S + i, iy * S + j] = c[:3] + (255,)
    return cv.img


def _edge(region, part, face, i, j, key):
    for di, dj in ((1, 0), (0, 1)):
        q = texel_to_local(part, face, i + di, j + dj, S)
        w, h, d = PARTS[part][2:]
        if abs(q[0]) > w / 2 or abs(q[2]) > d / 2 or not 0 <= q[1] <= h:
            continue
        if region(part, face, q) != key:
            return True
    return False


# ------------------------------------------------------------------ raised layers
def lenses(kind, frame, glass, frame_w=0.42, shine=C('#ffffff')):
    """Lenses with a thick frame; `glass` is (top colour, bottom colour)."""
    pts = LENS[kind]

    def fn(part, face, p, i, j):
        if part != 'head' or face != 'front':
            return None
        ax, y = abs(p[0]), p[1]
        d = poly_sd(ax, y, pts)
        if d > frame_w:
            return None
        if d > -0.05:
            # the frame catches light on its top edge
            up = poly_sd(ax, y + 0.35, pts)
            return lit(frame, 1.35 if up > d + 0.18 else 0.9)
        t = clamp((y - 2.4) / 3.6)
        c = mix(glass[1], glass[0], smooth(0, 1, t))
        # a curved reflection and a darker inner rim make the glass look domed
        c = mix(c, shine, 0.65 * clamp(1 - abs((y - 3.0) - (ax - 1.0) * 0.75 - 0.9) / 0.32))
        c = lit(c, 1 - 0.22 * clamp(1 + (d + 0.05) / 0.4))
        return (c, 'g')
    return fn


def emblem(shape, col, cy=8.4, face_='front', edge=None, cx=0.0):
    def fn(part, face, p, i, j):
        if part != 'body' or face != face_:
            return None
        d = emblem_sd(p[0] - cx, p[1] - cy, shape)
        if d > 0.10:
            return None
        up = emblem_sd(p[0] - cx, p[1] - cy + 0.3, shape)
        if edge is not None and d > -0.08:
            return edge
        return lit(col, 1.25 if up > d + 0.14 else 1.0)
    return fn


def wrap_legs(shape_col, top=True):
    """Emblem legs that run over the shoulders and round the sides (the black suit's spider)."""
    def fn(part, face, p, i, j):
        if part != 'body':
            return None
        x, y, z = p
        if face == 'top' and abs(abs(x) - 2.75) < 0.34:
            return shape_col
        if face in ('left', 'right'):
            t = (z + 2) / 4
            for y0, y1 in ((10.7, 10.7), (6.5, 6.5)):
                if abs(y - (y0 + (y1 - y0) * t) - 0.5 * math.sin(t * math.pi)) < 0.3:
                    return shape_col
        return None
    return fn


def band(parts, y0, y1, col, hi=None):
    """A cuff or strap round a limb."""
    def fn(part, face, p, i, j):
        if part not in parts or face in ('top', 'bottom') or not y0 <= p[1] < y1:
            return None
        if hi and (p[1] > y1 - 0.26 or p[1] < y0 + 0.26):
            return hi
        return col
    return fn


def gloves_tip(col):
    def fn(part, face, p, i, j):
        return None
    return fn


# ------------------------------------------------------------------ fabrics
def hexweave(k=0.05):
    def fn(part, face, i, j, p):
        return k if (i + (j // 2) * 2) % 4 == 0 and j % 2 == 0 else -k * 0.25
    return fn


def ribbed(k=0.05, n=3):
    return lambda part, face, i, j, p: k if j % n == 0 else 0.0


def gloss(k=0.3, a=0.5, b=0.28, pw=10):
    """Wet organic sheen that follows the muscles."""
    def fn(part, face, i, j, p):
        v = max(0.0, math.sin(i * a * 0.5 + j * b * 0.5 + relief(part, face, p) * 3.2)) ** pw
        return k * v
    return fn


def outer_side(part, face):
    return (part in ('rarm', 'rleg') and face == 'right') or (part in ('larm', 'lleg') and face == 'left')


def across(face, p):
    return p[0] if face in ('front', 'back', 'top', 'bottom') else p[2]


# ------------------------------------------------------------------ the suits
def web_col(base, line, hi):
    return {'base': base, 'web': True, 'line': line, 'hi': hi}


def region_film(panel=2.35, taper=0.12, glove=5.0, boot=5.2, sleeve=True, belt=False):
    """Red mask, chest and gloves over blue: the panel narrows to the waist, boots rise to a point."""
    def fn(part, face, p):
        x, y, z = p
        if part == 'head':
            return 'red'
        if part == 'body':
            if belt and 0.9 < y < 2.1:
                return 'red'
            if face in ('right', 'left'):
                return 'blue' if y < 9.7 + 0.35 * abs(z) else 'red'
            if face in ('front', 'back'):
                lim = panel + taper * max(0, y - 3.4) - 0.10 * max(0, 3.4 - y)
                if face == 'back':
                    lim -= 0.9 * smooth(8.5, 3.5, y)
                return 'blue' if abs(x) > lim and y < 9.7 + (4 - abs(x)) * 0.5 else 'red'
            return 'red'
        a = across(face, p)
        if part in ARMS:
            if y < glove + 0.45 * (1 - abs(a) / 2):
                return 'red'
            if face == 'top' or y > 9.6 + 0.5 * abs(a):
                return 'red'
            if sleeve and outer_side(part, face) and abs(a) < 0.55 + 0.25 * max(0, y - 6) * 0.6:
                return 'red'
            return 'blue'
        return 'red' if y < boot + 0.9 * (1 - abs(a) / 2) * (1 if face == 'front' else 0.35) else 'blue'
    return fn


def suit_classic():
    red, blue = C('#b3131d'), C('#20419b')
    line, silver = C('#2a0a0e'), C('#ff8d8d')
    return paint({
        'seed': 11, 'region': region_film(2.5, 0.10, 4.6, 5.0, belt=True), 'seam': C('#0d0610'),
        'colors': {'red': web_col(red, line, silver), 'blue': {'base': blue, 'tex': hexweave(0.05)}},
        'web': {'lw': 0.12}, 'muscle': 0.2,
        'raised': [lenses('raimi', C('#16161a'), (C('#eef3f8'), C('#8f9cab')), 0.36),
                   emblem(spider(0.82, 1.0, 1.0, 0.13), C('#0c0c10')),
                   emblem(spider(1.25, 0.95, 1.05, 0.22, 1.25), C('#d3202b'), 7.6, 'back')],
    })


def suit_bnd():
    red, blue = C('#d01a24'), C('#15296f')
    return paint({
        'seed': 22, 'region': region_film(2.85, 0.13, 4.2, 5.4, sleeve=False), 'seam': C('#08080c'),
        'colors': {'red': dict(web_col(red, C('#0a0a0d'), C('#ff7a80')), tex=ribbed(0.03, 4)),
                   'blue': {'base': blue, 'tex': hexweave(0.07)}},
        'web': {'lw': 0.16, 'body_ring': 1.5, 'limb_ring': 1.7}, 'muscle': 0.19,
        'raised': [lenses('bnd', C('#08080b'), (C('#ffffff'), C('#c9d6e4')), 0.5),
                   emblem(spider(1.12, 1.05, 1.1, 0.2, 1.05), C('#060609'), 8.2),
                   emblem(spider(1.2, 1.05, 1.1, 0.2, 1.1), C('#060609'), 7.8, 'back'),
                   band(ARMS, 3.9, 4.4, C('#0b0b10')), band(LEGS, 5.0, 5.4, C('#0b0b10'))],
    })


def suit_homemade():
    hood, red, dk = C('#b5222b'), C('#c62a33'), C('#8d161d')

    def region(part, face, p):
        x, y, z = p
        if part == 'head':
            return 'mask' if face == 'front' and abs(x) < 3.4 and 0.4 < y < 7.2 else 'hood'
        if part == 'body':
            if y < 0.9:
                return 'cuff'
            if face == 'front' and 1.6 < y < 4.8 and abs(x) < 3.2 - 0.28 * max(0, y - 2.6):
                return 'pocket'
            return 'hoodie'
        if part in ARMS:
            return 'glove' if y < 2.6 else 'cuff' if y < 3.4 else 'hoodie'
        return 'sole' if y < 0.7 else 'shoe' if y < 2.8 else 'sock' if y < 3.4 else 'pants'

    def goggles(part, face, p, i, j):
        if part != 'head':
            return None
        x, y, z = p
        if face != 'front':
            return C('#141418') if face not in ('top', 'bottom') and 3.6 < y < 4.7 else None
        d = math.hypot(abs(x) - 1.9, (y - 4.15) * 1.05)
        if d < 1.05:
            c = mix(C('#9fb4c6'), C('#f4f9ff'), smooth(3.1, 5.0, y))
            if abs((y - 4.0) - (abs(x) - 1.9) * 0.8) < 0.2:
                c = C('#ffffff')
            return (c, 'g')
        if d < 1.55:
            return lit(C('#1b1b20'), 1.5 if y > 4.9 else 1.0)
        return C('#141418') if 3.7 < y < 4.6 else None

    def cords(part, face, p, i, j):
        if part != 'body' or face != 'front':
            return None
        x, y, _ = p
        if abs(abs(x) - 1.35) < 0.14 and 8.2 < y < 11.4:
            return C('#ded9cf')
        if abs(abs(x) - 1.35) < 0.22 and 7.8 < y <= 8.2:
            return C('#9d978c')
        if y > 11.2:
            return dk
        return None

    folds = lambda k: lambda part, face, i, j, p: -k * max(0, math.sin(p[1] * 2.3 + across(face, p) * 1.1)) ** 6
    return paint({
        'seed': 33, 'region': region, 'seam': C('#3a0a0e'), 'muscle': 0.09, 'grain': 0.07,
        'colors': {
            'mask': {'base': C('#bf222b'), 'tex': ribbed(0.03, 2)}, 'hood': {'base': hood, 'tex': folds(0.05)},
            'hoodie': {'base': red, 'tex': folds(0.09)}, 'pocket': {'base': lit(red, 0.88)}, 'cuff': {'base': dk, 'tex': ribbed(0.10, 2)},
            'glove': {'base': C('#1d1d22')}, 'pants': {'base': C('#2c4478'), 'tex': folds(0.12)}, 'sock': {'base': C('#e6e2da')},
            'shoe': {'base': C('#a81c25')}, 'sole': {'base': C('#efefef')},
        },
        'raised': [goggles, cords, emblem(spider(0.72, 0.9, 1.1, 0.16), C('#121215'), 7.2)],
    })


def suit_black():
    base = C('#0f1018')
    white = C('#eef2f8')
    return paint({
        'seed': 44, 'region': lambda part, face, p: 'black', 'muscle': 0.42, 'grain': 0.035,
        'colors': {'black': {
            'base': lambda part, face, p: mix(base, C('#262c4a'), clamp(relief(part, face, p) * 0.55)),
            'tex': gloss(0.34)}},
        'raised': [lenses('symbiote', C('#05050a'), (C('#ffffff'), C('#d7deea')), 0.2),
                   emblem(spider_long(0.98), white, 7.7), emblem(spider_long(0.98), white, 7.7, 'back'), wrap_legs(white),
                   band(ARMS, 1.1, 2.1, white)],
    })


def cracks(seed, key_test, hot=C('#ffb03a'), core=C('#fff2c0')):
    """Glowing incursion cracks: thin bright lines wandering over the dark panels."""
    def fn(part, face, i, j, p):
        a = across(face, p)
        v = math.sin(a * 2.1 + math.sin(p[1] * 1.3 + seed) * 1.7 + seed) * math.cos(p[1] * 0.9 - a * 1.2 + seed * 2)
        return abs(v)
    return fn


def suit_multiverse():
    red, black, gold = C('#ab1420'), C('#14141b'), C('#d9a63c')
    crack = cracks(3.1, None)

    def region(part, face, p):
        k = region_film(2.4, 0.14, 4.6, 5.0)(part, face, p)
        return 'red' if k == 'red' else 'black'

    def dark(part, face, p):
        v = crack(part, face, 0, 0, p)
        if v < 0.035:
            return C('#ffe7a0')
        if v < 0.10:
            return C('#ff9a2a')
        return mix(C('#3a1a12'), black, smooth(0.10, 0.3, v))
    return paint({
        'seed': 55, 'region': region, 'seam': gold, 'muscle': 0.2,
        'colors': {'red': web_col(red, C('#e2b04a'), None), 'black': {'base': dark, 'tex': hexweave(0.04)}},
        'web': {'lw': 0.07, 'head_ring': 0.33},
        'raised': [lenses('raimi', gold, (C('#fff8e0'), C('#a9b7c8')), 0.34),
                   emblem(spider(1.15, 1.05, 1.1, 0.2, 1.1), C('#0a0a0d'), 8.1, edge=gold),
                   emblem(spider(1.2, 1.05, 1.1, 0.2, 1.1), gold, 7.8, 'back'),
                   band(ARMS, 4.3, 4.9, gold, C('#fff0b0')), band(LEGS, 4.9, 5.5, gold, C('#fff0b0'))],
    })


def suit_amazing():
    red, blue = C('#c71723'), C('#1b55bd')
    return paint({
        'seed': 66, 'region': region_film(2.1, 0.16, 3.8, 4.4), 'seam': C('#0a0c18'),
        'colors': {'red': dict(web_col(red, C('#101015'), C('#ff8086')), tex=hexweave(0.05)),
                   'blue': {'base': blue, 'tex': hexweave(0.10)}},
        'web': {'lw': 0.085, 'head_spokes': 20, 'head_ring': 0.26, 'body_ring': 1.1, 'limb_ring': 1.25}, 'muscle': 0.24,
        'raised': [lenses('amazing', C('#c9ced8'), (C('#ffe9a8'), C('#c07a18')), 0.3, C('#fff9e6')),
                   emblem(spider(0.95, 1.45, 0.85, 0.12, 0.8), C('#08080c'), 7.7),
                   emblem(spider(1.0, 1.4, 0.95, 0.15, 0.9), C('#d92a35'), 7.4, 'back')],
    })


def suit_antivenom():
    white, dark = C('#e6ecf3'), C('#0d0d14')

    def region(part, face, p):
        x, y, z = p
        a = across(face, p)
        if part == 'head':
            if face == 'front' and abs(x) < 3.75 and 0.9 + abs(x) * 0.4 < y < 6.8 + 0.6 * math.sin(abs(x) * 2.6):
                return 'black'
            if face in ('front', 'top') and abs(x) < 0.7 + 0.35 * math.sin(z * 2 + y * 2):
                return 'black'
            return 'white'
        if part in ARMS:
            return 'black' if y < 3.6 + 0.9 * math.sin(a * 2.4 + 1) else 'white'
        if part in LEGS:
            return 'black' if y < 3.2 + 1.0 * math.sin(a * 2.2 - 1) else 'white'
        return 'white'
    return paint({
        'seed': 77, 'region': region, 'muscle': 0.3, 'grain': 0.03,
        'colors': {'white': {'base': lambda part, face, p: mix(C('#bcc8da'), white, clamp(0.35 + relief(part, face, p))), 'tex': gloss(0.22)},
                   'black': {'base': dark, 'tex': gloss(0.3)}},
        'raised': [lenses('anti', C('#050508'), (C('#ffffff'), C('#cfe2f5')), 0.22),
                   emblem(spider_long(0.98), dark, 7.7), emblem(spider_long(0.98), dark, 7.7, 'back'), wrap_legs(dark)],
    })


def suit_integrated():
    gold, black = C('#dcae45'), C('#111118')

    def region(part, face, p):
        x, y, z = p
        a = across(face, p)
        if part == 'body' and face in ('front', 'back') and abs(abs(x) - (3.1 - 0.16 * max(0, 8 - y))) < 0.16 and y < 10.4:
            return 'gold'
        if part in LEGS and outer_side(part, face) and abs(a) < 0.16 and y > 5.4:
            return 'gold'
        return 'black'
    return paint({
        'seed': 88, 'region': region, 'muscle': 0.24,
        'colors': {'black': {'base': black, 'web': True, 'line': C('#c2933a'), 'hi': None, 'tex': gloss(0.16)},
                   'gold': {'base': gold}},
        'web': {'lw': 0.045, 'head_ring': 0.34, 'body_ring': 1.7, 'limb_ring': 1.9},
        'raised': [lenses('bnd', gold, (C('#fffdf2'), C('#d9c184')), 0.34),
                   emblem(spider(1.3, 1.1, 1.1, 0.22, 1.1), gold, 8.0, edge=C('#fff0b8')),
                   emblem(spider(1.3, 1.05, 1.1, 0.22, 1.1), gold, 7.7, 'back'),
                   band(ARMS, 3.9, 4.7, gold, C('#fff0b8')), band(LEGS, 4.6, 5.4, gold, C('#fff0b8'))],
    })


# ---- 3.0 suits
def suit_doombreaker():
    """Saga 6 reward: a suit plated with metal from broken Doombots (dark green cloth, steel, brass rivets)."""
    steel, steel_dk, green, brass = C('#8d97a3'), C('#4b535e'), C('#1f5233'), C('#d7a640')

    def region(part, face, p):
        x, y, z = p
        a = across(face, p)
        if part == 'head':
            return 'cloth' if face in ('top', 'back') or (face in ('left', 'right') and z > -1.2) else 'steel'
        if part == 'body':
            if face in ('front', 'back') and y > 6.9 + 0.35 * abs(x):
                return 'steel'
            if face == 'front' and abs(x) < 1.6 and 2.2 < y <= 6.9:
                return 'dark'
            return 'cloth'
        if part in ARMS:
            return 'steel' if y < 5.4 or y > 9.0 or face == 'top' else 'cloth'
        return 'steel' if y < 6.4 else 'cloth'

    def plate(part, face, i, j, p):
        a = across(face, p)
        f = 0.0
        if abs((p[1] % 2.6) - 1.3) > 1.18:
            f -= 0.25
        if abs((p[1] % 2.6) - 0.35) < 0.14 and abs(abs(a) - 1.55) < 0.16:
            f += 0.4
        return f + 0.12 * math.sin(a * 1.4 + p[1] * 0.5) ** 8
    return paint({
        'seed': 99, 'region': region, 'seam': C('#0b0f0d'), 'muscle': 0.15,
        'colors': {'steel': {'base': steel, 'tex': plate}, 'dark': {'base': steel_dk, 'tex': ribbed(0.12, 3)},
                   'cloth': {'base': green, 'tex': hexweave(0.07)}},
        'raised': [lenses('plate', C('#2a2f36'), (C('#d8ffe2'), C('#38e07a')), 0.42, C('#ffffff')),
                   emblem(spider(1.1, 1.05, 1.1, 0.2, 1.1), C('#0c1410'), 8.4, edge=C('#7dffb0')),
                   emblem(spider(1.2, 1.05, 1.1, 0.2, 1.1), brass, 7.8, 'back'),
                   band(ARMS, 4.9, 5.5, brass, C('#fff0b8')), band(LEGS, 5.9, 6.5, brass, C('#fff0b8')),
                   band(('body',), 0.8, 1.8, brass, C('#fff0b8'))],
    })


def suit_cosmic():
    """Saga 7 reward: woven by the alien machine on Battleworld. White over a moving field of stars."""
    white, ink = C('#eef1f8'), C('#0a0a1e')

    def region(part, face, p):
        x, y, z = p
        a = across(face, p)
        if part == 'head':
            return 'space' if face in ('back', 'top') and z > -1 or (face in ('left', 'right') and z > 0.2 + 0.4 * math.sin(y)) else 'white'
        if part == 'body':
            if face in ('left', 'right'):
                return 'space'
            if face == 'back':
                return 'space'
            return 'space' if abs(x) > 1.5 + 0.26 * max(0, y - 2) or y < 1.6 else 'white'
        if part in ARMS:
            return 'white' if y < 4.6 + 0.6 * abs(a) else 'space'
        return 'white' if y < 5.0 + 0.7 * abs(a) else 'space'

    def space(part, face, p):
        a = across(face, p)
        n = noise2(int((a + 9) * 4), int(p[1] * 4 + (hash_part(part) * 31)), 7)
        if n > 0.975:
            return C('#ffffff')
        if n > 0.955:
            return C('#9fd4ff')
        neb = 0.5 + 0.5 * math.sin(a * 0.9 + p[1] * 0.55 + math.sin(p[1] * 0.8) * 1.4)
        return mix(ink, mix(C('#3a1f86'), C('#0f6f9c'), 0.5 + 0.5 * math.sin(p[1] * 0.4 + a)), 0.62 * neb ** 2)
    return paint({
        'seed': 111, 'region': region, 'seam': C('#7fe3ff'), 'muscle': 0.2, 'grain': 0.03,
        'colors': {'white': {'base': white, 'web': True, 'line': C('#8a93b8'), 'hi': None, 'alpha': 0.7},
                   'space': {'base': space}},
        'web': {'lw': 0.05, 'head_ring': 0.33},
        'raised': [lenses('amazing', C('#1a1c44'), (C('#e6fbff'), C('#3fb8ff')), 0.34),
                   emblem(spider(1.2, 1.15, 1.1, 0.2, 1.05), C('#15163a'), 8.0, edge=C('#6fdcff')),
                   emblem(spider_long(0.9), white, 7.7, 'back'),
                   band(ARMS, 5.0, 5.35, C('#7fe3ff')), band(LEGS, 5.6, 5.95, C('#7fe3ff'))],
    })


def hash_part(part):
    return {'head': 1, 'body': 2, 'rarm': 3, 'larm': 4, 'rleg': 5, 'lleg': 6}[part]


SUITS = {
    'homemade': suit_homemade, 'classic': suit_classic, 'bnd': suit_bnd, 'black': suit_black,
    'multiverse': suit_multiverse, 'amazing': suit_amazing, 'antivenom': suit_antivenom,
    'integrated': suit_integrated, 'doombreaker': suit_doombreaker, 'cosmic': suit_cosmic,
}


def build(only=None):
    for sid, fn in SUITS.items():
        if only and sid not in only:
            continue
        img = fn()
        path = os.path.join(RP, 'textures', 'spidey', 'suits', f'{sid}.png')
        img.save(path)
        print('suit', sid, img.size)


if __name__ == '__main__':
    build(sys.argv[1:] or None)
