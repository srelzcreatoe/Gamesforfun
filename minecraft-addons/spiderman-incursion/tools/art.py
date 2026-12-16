"""Pixel-art helpers shared by the texture generators.

Everything here is procedural: no external art is used. Skins follow the
standard 64x64 humanoid UV layout, painted at SCALE x resolution (HD skins).
"""
import math
import random
from PIL import Image

SCALE = 2  # 2x HD: a 64x64 layout painted on a 128x128 canvas


def hexc(h, a=255):
    h = h.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def mix(c1, c2, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(round(c1[i] + (c2[i] - c1[i]) * t)) for i in range(4))


def shade(c, f):
    """Multiply rgb by f (f>1 lightens toward white)."""
    if f >= 1:
        return mix(c, (255, 255, 255, c[3]), f - 1)
    return (int(c[0] * f), int(c[1] * f), int(c[2] * f), c[3])


def noise2(x, y, seed=0):
    n = (x * 374761393 + y * 668265263 + seed * 2246822519) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


# ---------------------------------------------------------------------------
# Humanoid skin layout
# (u, v, w, h, d) in 64x64 layout units
PARTS = {
    'head': (0, 0, 8, 8, 8), 'hat': (32, 0, 8, 8, 8),
    'body': (16, 16, 8, 12, 4), 'jacket': (16, 32, 8, 12, 4),
    'rarm': (40, 16, 4, 12, 4), 'rsleeve': (40, 32, 4, 12, 4),
    'larm': (32, 48, 4, 12, 4), 'lsleeve': (48, 48, 4, 12, 4),
    'rleg': (0, 16, 4, 12, 4), 'rpants': (0, 32, 4, 12, 4),
    'lleg': (16, 48, 4, 12, 4), 'lpants': (0, 48, 4, 12, 4),
}
FACES = ('top', 'bottom', 'right', 'front', 'left', 'back')


def face_rect(part, face):
    u, v, w, h, d = PARTS[part] if isinstance(part, str) else part
    return {
        'top': (u + d, v, w, d),
        'bottom': (u + d + w, v, w, d),
        'right': (u, v + d, d, h),
        'front': (u + d, v + d, w, h),
        'left': (u + d + w, v + d, d, h),
        'back': (u + 2 * d + w, v + d, w, h),
    }[face]


def texel_to_local(part, face, i, j, S=SCALE):
    """Map texel (i, j) inside a face rect to a point on the part's box.

    Local coords: x in [-w/2, w/2] (+x = character's RIGHT side, as seen in
    the skin layout), y in [0, h] bottom->top, z in [-d/2, d/2] (-z = front).
    """
    u, v, w, h, d = PARTS[part] if isinstance(part, str) else part
    fi = (i + 0.5) / S
    fj = (j + 0.5) / S
    if face == 'front':
        return (w / 2 - fi, h - fj, -d / 2)
    if face == 'back':
        return (-w / 2 + fi, h - fj, d / 2)
    if face == 'right':
        return (w / 2, h - fj, d / 2 - fi)
    if face == 'left':
        return (-w / 2, h - fj, -d / 2 + fi)
    if face == 'top':
        return (w / 2 - fi, h, d / 2 - fj)
    return (w / 2 - fi, 0, -d / 2 + fj)  # bottom


class Canvas:
    def __init__(self, w, h, fill=(0, 0, 0, 0)):
        self.img = Image.new('RGBA', (w, h), fill)
        self.px = self.img.load()
        self.w, self.h = w, h

    def set(self, x, y, c):
        if 0 <= x < self.w and 0 <= y < self.h and c is not None:
            if len(c) == 4 and c[3] < 255 and c[3] > 0:
                base = self.px[x, y]
                a = c[3] / 255
                c = tuple(int(base[k] * (1 - a) + c[k] * a) for k in range(3)) + (max(base[3], c[3]),)
            self.px[x, y] = c

    def get(self, x, y):
        return self.px[x, y]

    def rect(self, x, y, w, h, c):
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                self.set(xx, yy, c)

    def save(self, path):
        self.img.save(path)


def paint_part(cv, part, fn, S=SCALE, faces=FACES):
    """Call fn(face, i, j, W, H, (x, y, z)) -> color for every texel of part."""
    for face in faces:
        fx, fy, fw, fh = face_rect(part, face)
        X, Y, W, H = fx * S, fy * S, fw * S, fh * S
        for j in range(H):
            for i in range(W):
                c = fn(face, i, j, W, H, texel_to_local(part, face, i, j, S))
                if c is not None:
                    cv.px[X + i, Y + j] = c


def stamp(cv, x0, y0, art, pal, flip=False):
    """Draw ascii art. '.' and ' ' are transparent (skipped)."""
    rows = [r for r in art.strip('\n').split('\n')]
    for j, row in enumerate(rows):
        row = row.rstrip()
        if flip:
            row = row[::-1]
        for i, ch in enumerate(row):
            if ch in '. ':
                continue
            c = pal[ch]
            if callable(c):
                c = c(i, j)
            cv.set(x0 + i, y0 + j, c)


def art_size(art):
    rows = art.strip('\n').split('\n')
    return max(len(r.rstrip()) for r in rows), len(rows)


def face_origin(part, face, S=SCALE):
    fx, fy, fw, fh = face_rect(part, face)
    return fx * S, fy * S, fw * S, fh * S


# ---------------------------------------------------------------------------
# Web patterns

def norm(v):
    l = math.sqrt(sum(a * a for a in v)) or 1.0
    return tuple(a / l for a in v)


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def sphere_web(p, center, scale, front, spokes=16, ring=0.34, spoke_w=0.075, ring_w=0.075, sag=0.10):
    """Return (on_line, d) for a globe web centred on `front` direction.

    p: local point; center/scale normalise the box into a unit-ish sphere.
    """
    q = norm(tuple((p[k] - center[k]) / scale[k] for k in range(3)))
    f = norm(front)
    cosd = max(-1.0, min(1.0, dot(q, f)))
    d = math.acos(cosd)
    upv = norm(cross(cross(f, (0, 1, 0)), f)) if abs(f[1]) < 0.9 else (0, 0, 1)
    rightv = norm(cross(f, upv))
    t = tuple(q[k] - f[k] * cosd for k in range(3))
    bearing = math.atan2(dot(t, upv), dot(t, rightv))
    frac = bearing * spokes / (2 * math.pi)
    df = frac - math.floor(frac)
    dsp = min(df, 1 - df) * (2 * math.pi / spokes) * math.sin(d)
    on_spoke = dsp < spoke_w and d > 0.18
    deff = d * (1.0 - sag * math.sin(math.pi * df))
    k = deff / ring
    on_ring = abs(k - round(k)) * ring < ring_w and round(k) >= 1 and d < math.pi - 0.15
    return on_spoke or on_ring, d


def limb_web(p, w, d, spokes=8, ring=3.0, sag=0.9, thick=0.26, phase=0.0):
    """Cylindrical web for arms/legs. p in local part coords."""
    ang = math.atan2(p[0] / (w / 2), -p[2] / (d / 2))  # 0 at front
    a = (ang / (2 * math.pi) * spokes + phase)
    da = a - math.floor(a)
    on_spoke = min(da, 1 - da) * (2 * math.pi * 2 / spokes) < thick
    y = p[1] + sag * math.sin(math.pi * da)
    k = y / ring
    on_ring = abs(k - round(k)) * ring < thick
    return on_spoke or on_ring


def raised(cv, region, line_mask, line_col, hi_col, sh_col=None):
    """Apply a raised-webbing look: line_mask is a set of (x, y) texels."""
    x0, y0, w, h = region
    for (x, y) in line_mask:
        cv.px[x, y] = line_col(x, y) if callable(line_col) else line_col
    for (x, y) in line_mask:
        for (dx, dy, col) in ((-1, -1, hi_col), (0, -1, hi_col), (1, 1, sh_col), (0, 1, sh_col)):
            nx, ny = x + dx, y + dy
            if col is None or (nx, ny) in line_mask:
                continue
            if x0 <= nx < x0 + w and y0 <= ny < y0 + h:
                base = cv.px[nx, ny]
                cv.px[nx, ny] = col(base) if callable(col) else col


def upscale(img, factor):
    return img.resize((img.width * factor, img.height * factor), Image.NEAREST)


def outline_alpha(img, col):
    """Add a 1px outline around opaque pixels (for icons)."""
    out = img.copy()
    p = img.load()
    q = out.load()
    for y in range(img.height):
        for x in range(img.width):
            if p[x, y][3] == 0:
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < img.width and 0 <= ny < img.height and p[nx, ny][3] > 200:
                        q[x, y] = col
                        break
    return out


def rng(seed):
    return random.Random(seed)
