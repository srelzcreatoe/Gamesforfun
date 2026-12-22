"""The effects atlas (512x512, 64x64 per cell) used by every particle.

    python3 tools/fx_atlas.py        writes textures/spidey/fx.png

All shapes are drawn from maths (signed distances, noise, polar curves), original artwork.
"""
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

N = 64
SS = 4
W = N * SS
OUT = os.path.join(os.path.dirname(__file__), '..', 'packs', 'RP', 'textures', 'spidey', 'fx.png')

NAMES = ['web', 'splat', 'ash', 'ember', 'sense', 'rift', 'goo', 'glitch',
         'gold', 'glow', 'slash', 'dot', 'ring', 'ring_dust', 'impact', 'crescent',
         'smoke', 'smoke2', 'ring_goo', 'bolt', 'bolt2', 'web_disc', 'rune', 'nova',
         'crack', 'shard', 'streak', 'hex', 'rake', 'flame', 'strand', 'goo2',
         'pumpkin', 'bat', 'flare', 'grain', 'leaf', 'spiral']
CELL = {n: i for i, n in enumerate(NAMES)}

yy, xx = np.mgrid[0:W, 0:W].astype(np.float64)
X = (xx + 0.5) / W * 2 - 1
Y = (yy + 0.5) / W * 2 - 1
R = np.hypot(X, Y)
A = np.arctan2(Y, X)


def clamp(v):
    return np.clip(v, 0, 1)


def smooth(a, b, v):
    t = clamp((v - a) / (b - a))
    return t * t * (3 - 2 * t)


def noise(freq, seed, octaves=4):
    """Tileable-ish value noise in [0, 1]."""
    out = np.zeros((W, W))
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        n = int(freq * 2 ** o) + 1
        g = np.random.default_rng(seed + o * 101).random((n + 1, n + 1))
        im = Image.fromarray((g * 255).astype(np.uint8)).resize((W, W), Image.BICUBIC)
        out += np.asarray(im, dtype=np.float64) / 255 * amp
        tot += amp
        amp *= 0.5
    return out / tot


def edge(limit=0.98):
    """Fade to nothing before the cell border, so cells never bleed into each other."""
    return 1 - smooth(limit - 0.12, limit, np.maximum(np.abs(X), np.abs(Y)))


def cell(rgb, a):
    """rgb: 3 arrays or constants in 0..1, a: alpha array."""
    im = np.zeros((W, W, 4))
    for k in range(3):
        im[..., k] = rgb[k]
    im[..., 3] = clamp(a * edge())
    big = Image.fromarray((clamp(im) * 255).astype(np.uint8), 'RGBA')
    # average premultiplied, so soft edges keep their colour
    arr = np.asarray(big, dtype=np.float64) / 255
    pm = arr.copy()
    pm[..., :3] *= pm[..., 3:4]
    pm = pm.reshape(N, SS, N, SS, 4).mean(axis=(1, 3))
    out = np.zeros_like(pm)
    al = pm[..., 3:4]
    out[..., :3] = np.where(al > 1e-4, pm[..., :3] / np.maximum(al, 1e-4), arr.reshape(N, SS, N, SS, 4).mean(axis=(1, 3))[..., :3])
    out[..., 3:4] = al
    return Image.fromarray((clamp(out) * 255).round().astype(np.uint8), 'RGBA')


def poly(pts, blur=0.0):
    im = Image.new('L', (W, W), 0)
    ImageDraw.Draw(im).polygon([((x + 1) / 2 * W, (y + 1) / 2 * W) for x, y in pts], fill=255)
    if blur:
        im = im.filter(ImageFilter.GaussianBlur(blur * SS))
    return np.asarray(im, dtype=np.float64) / 255


def lines(segs, width, blur=0.0):
    im = Image.new('L', (W, W), 0)
    d = ImageDraw.Draw(im)
    for seg in segs:
        d.line([((x + 1) / 2 * W, (y + 1) / 2 * W) for x, y in seg], fill=255, width=max(1, int(width * SS)), joint='curve')
    if blur:
        im = im.filter(ImageFilter.GaussianBlur(blur * SS))
    return np.asarray(im, dtype=np.float64) / 255


def star(points, inner, outer, rot=0.0, jag=None):
    pts = []
    for i in range(points * 2):
        r = outer * (jag[i // 2 % len(jag)] if jag else 1) if i % 2 == 0 else inner
        a = rot + i * math.pi / points
        pts.append((math.cos(a) * r, math.sin(a) * r))
    return pts


def web_lines(spokes, rings, r, sag=0.16, seed=0):
    rng = np.random.default_rng(seed)
    segs = []
    ang = [2 * math.pi * k / spokes + (rng.random() - 0.5) * 0.2 for k in range(spokes)]
    ln = [r * (0.8 + rng.random() * 0.2) for _ in range(spokes)]
    for a, l in zip(ang, ln):
        segs.append([(0, 0), (math.cos(a) * l, math.sin(a) * l)])
    for j in range(1, rings + 1):
        t = j / (rings + 0.35)
        for k in range(spokes):
            a0, a1 = ang[k], ang[(k + 1) % spokes] + (2 * math.pi if k == spokes - 1 else 0)
            r0, r1 = ln[k] * t, ln[(k + 1) % spokes] * t
            seg = []
            for i in range(9):
                u = i / 8
                rr = (r0 + (r1 - r0) * u) * (1 - sag * math.sin(math.pi * u))
                a = a0 + (a1 - a0) * u
                seg.append((math.cos(a) * rr, math.sin(a) * rr))
            segs.append(seg)
    return segs


def zigzag(seed, n=9, amp=0.2, branch=2):
    rng = np.random.default_rng(seed)
    main = [(-0.92 + 1.84 * i / n, (rng.random() - 0.5) * 2 * amp * (1 if 0 < i < n else 0.2)) for i in range(n + 1)]
    segs = [main]
    for _ in range(branch):
        i = int(rng.integers(2, n - 2))
        x, y = main[i]
        s = 1 if rng.random() > 0.5 else -1
        segs.append([(x, y), (x + 0.16, y + s * 0.2), (x + 0.26, y + s * 0.3), (x + 0.42, y + s * 0.52)])
    return segs


def build():
    c = {}
    white = (1, 1, 1)
    # --- webbing
    c['web'] = cell(white, 1 - smooth(0.55, 0.9, R))
    a = lines(web_lines(9, 4, 0.94, seed=3), 1.9) + 0.35 * lines(web_lines(9, 4, 0.94, seed=3), 3.5, 1.4)
    core = 1 - smooth(0.12, 0.3, R + noise(6, 5) * 0.1)
    c['splat'] = cell((0.97, 0.98, 1.0), clamp(a + core))
    a = lines(web_lines(14, 7, 0.97, sag=0.12, seed=8), 1.3) + 0.3 * lines(web_lines(14, 7, 0.97, sag=0.12, seed=8), 3, 1.2)
    c['web_disc'] = cell((0.95, 0.97, 1.0), a)
    # --- solid flecks
    n = noise(5, 11)
    ash = smooth(0.0, 0.08, 0.62 - R + (n - 0.5) * 0.9)
    v = 0.55 + noise(9, 12) * 0.6
    c['ash'] = cell((v, v, v), ash)
    sh = poly([(-0.55, 0.7), (-0.1, -0.85), (0.6, 0.25), (0.2, 0.75)])
    lit = 0.62 + 0.38 * (X * 0.6 - Y * 0.8 > 0.05)
    c['shard'] = cell((lit, lit, lit), sh)
    c['grain'] = cell((0.8 + noise(12, 14) * 0.3,) * 3, smooth(0, 0.1, 0.42 - R + (noise(8, 15) - 0.5) * 0.4))
    c['leaf'] = cell((0.75 + 0.25 * (Y > X * 0.2), 1.0, 0.8), poly([(-0.85, 0.1), (-0.3, -0.35), (0.4, -0.3), (0.9, 0.0), (0.3, 0.35), (-0.3, 0.32)]))
    # --- light
    g = np.exp(-R * R * 5.5)
    c['glow'] = cell(white, clamp(g * 1.05 - 0.02))
    c['dot'] = cell(white, clamp(np.exp(-(R / 0.42) ** 4) + 0.4 * np.exp(-R * R * 7)))
    ember = clamp(np.exp(-R * R * 26) * 1.5) + 0.55 * np.exp(-R * R * 7)
    c['ember'] = cell((1, clamp(0.45 + np.exp(-R * R * 24) * 0.6), clamp(np.exp(-R * R * 34) * 0.95 + 0.08)), ember)
    c['flare'] = cell(white, clamp(np.exp(-np.abs(Y) * 26) * np.exp(-(X * 1.25) ** 2 * 1.6) + np.exp(-np.abs(X) * 30) * np.exp(-(Y * 2) ** 2 * 1.4) * 0.7 +
                                   np.exp(-R * R * 28)))
    c['rift'] = cell(white, clamp(np.exp(-np.abs(X * Y) * 130) * np.exp(-R * R * 3.6) + np.exp(-R * R * 30)))
    d4 = np.abs(X) + np.abs(Y)
    c['gold'] = cell((1, clamp(0.72 + 0.3 * np.exp(-d4 * 5)), clamp(0.25 + 0.8 * np.exp(-d4 * 5))),
                     clamp(smooth(0.6, 0.5, d4) * 0.95 + 0.6 * np.exp(-np.abs(X * Y) * 90) * np.exp(-R * R * 3)))
    sq = lines([[(-0.8, 0.12), (-0.45, -0.28), (-0.15, 0.24), (0.15, -0.28), (0.45, 0.24), (0.8, -0.12)]], 5.5)
    c['sense'] = cell(white, clamp(sq + 0.55 * lines([[(-0.8, 0.12), (-0.45, -0.28), (-0.15, 0.24), (0.15, -0.28), (0.45, 0.24), (0.8, -0.12)]], 9, 3)))
    # --- streaks
    taper = clamp(1 - np.abs(X)) ** 1.1
    c['slash'] = cell(white, clamp(np.exp(-(Y / (0.05 + 0.13 * taper)) ** 2) * taper * 1.5))
    c['streak'] = cell(white, clamp(np.exp(-(Y / 0.14) ** 2) * clamp((X + 1) / 2) ** 1.6 * smooth(1.0, 0.86, X)))
    # a wide crescent, bright along its outer edge
    d1 = np.hypot(X, Y - 0.55)
    d2 = np.hypot(X, Y - 1.02)
    cres = smooth(1.32, 1.26, d1) * smooth(1.42, 1.62, d2 + 0.12 * 0)
    cres = cres * smooth(0.98, 0.72, np.abs(X))
    rim = np.exp(-((d1 - 1.22) / 0.06) ** 2) * smooth(0.98, 0.6, np.abs(X))
    c['crescent'] = cell(white, clamp(cres * 0.75 * clamp((d1 - 0.75) * 2) + rim))
    rk = np.zeros((W, W))
    for k, o in enumerate((-0.42, 0.0, 0.42)):
        u = X * 0.92 + Y * 0.38
        w = -X * 0.38 + Y * 0.92 - o - 0.10 * (1 - u * u) + 0.05
        t = clamp(1 - np.abs(u) * (1.02 + 0.12 * abs(k - 1)))
        rk += np.exp(-(w / (0.028 + 0.075 * t)) ** 2) * smooth(0, 0.35, t)
    c['rake'] = cell(white, clamp(rk * 1.3))
    # --- impacts
    js = [1, .62, .86, .55, .95, .66, .8, .58, .9, .6]
    im = poly(star(10, 0.34, 0.95, 0.2, js))
    inner = poly(star(10, 0.2, 0.62, 0.2, js))
    c['impact'] = cell((1, 0.78 + 0.22 * inner, 0.45 + 0.55 * inner), clamp(im * 0.95 + 0.3 * poly(star(10, 0.34, 0.95, 0.2, js), 3)))
    ring = np.exp(-((R - 0.82) / 0.05) ** 2) + 0.5 * np.exp(-((R - 0.7) / 0.14) ** 2) * (R < 0.84)
    c['ring'] = cell(white, clamp(ring))
    nn = noise(9, 21)
    dust = smooth(0.26, 0.0, np.abs(R - 0.7) + (nn - 0.5) * 0.36) * (0.6 + 0.5 * noise(14, 25))
    c['ring_dust'] = cell((0.92, 0.9, 0.86), clamp(dust))
    spikes = 0.62 + 0.3 * np.abs(np.sin(A * 6.5 + 0.7)) ** 6 + 0.08 * np.sin(A * 3 + 1.2)
    goo_r = smooth(0.03, -0.02, np.abs(R - spikes * 0.86) - 0.09 - 0.07 * np.abs(np.sin(A * 6.5 + 0.7)) ** 3)
    gl = np.exp(-((R - spikes * 0.86 + 0.03) / 0.03) ** 2) * (Y < 0.1)
    c['ring_goo'] = cell((0.09 + gl * 0.55, 0.06 + gl * 0.5, 0.12 + gl * 0.65), goo_r)
    segs = []
    rng = np.random.default_rng(33)
    for k in range(9):
        a0 = 2 * math.pi * k / 9 + rng.random() * 0.4
        pt, seg = (0.0, 0.0), [(0.0, 0.0)]
        for j in range(5):
            a0 += (rng.random() - 0.5) * 0.9
            st = 0.1 + rng.random() * 0.13
            pt = (pt[0] + math.cos(a0) * st, pt[1] + math.sin(a0) * st)
            seg.append(pt)
        segs.append(seg)
    cr = lines(segs, 3.2) + 0.8 * (1 - smooth(0.1, 0.24, R))
    c['crack'] = cell((0.08, 0.07, 0.08), clamp(cr))
    # --- smoke
    for name, sd in (('smoke', 41), ('smoke2', 57)):
        q = noise(4, sd, 5)
        blob = np.zeros((W, W))
        rng = np.random.default_rng(sd)
        for _ in range(9):
            a0, rr, s = rng.random() * 6.28, rng.random() * 0.4, 0.28 + rng.random() * 0.2
            blob = np.maximum(blob, np.exp(-((X - math.cos(a0) * rr) ** 2 + (Y - math.sin(a0) * rr) ** 2) / (s * s)))
        al = smooth(0.25, 0.95, blob * (0.62 + q * 0.75))
        lit = clamp(0.62 + 0.5 * (q - 0.5) - Y * 0.22)
        c[name] = cell((lit, lit, lit), al)
    # --- goo
    for name, sd in (('goo', 61), ('goo2', 67)):
        w = 0.5 + 0.1 * np.sin(A * 3 + sd) + 0.09 * np.sin(A * 5 + sd * 2) + 0.05 * np.sin(A * 8 + sd * 3)
        body = smooth(0.03, -0.03, R - w)
        dr = np.random.default_rng(sd)
        for _ in range(4):
            a0, rr, s = dr.random() * 6.28, 0.62 + dr.random() * 0.2, 0.05 + dr.random() * 0.07
            body = np.maximum(body, smooth(0.02, -0.02, np.hypot(X - math.cos(a0) * rr, Y - math.sin(a0) * rr) - s))
        hi = np.exp(-(((X + 0.17) / 0.17) ** 2 + ((Y + 0.2) / 0.09) ** 2)) + 0.35 * np.exp(-((R - w + 0.07) / 0.03) ** 2) * (Y > 0.1)
        c[name] = cell((0.10 + hi * 0.75, 0.08 + hi * 0.7, 0.14 + hi * 0.8), body)
    st = smooth(0.02, -0.02, np.abs(X + 0.14 * np.sin(Y * 4)) - (0.05 + 0.2 * clamp((Y + 0.95) / 1.9) ** 1.4)) * (np.abs(Y) < 0.94)
    hl = np.exp(-((X + 0.14 * np.sin(Y * 4) + 0.05) / 0.04) ** 2)
    c['strand'] = cell((0.1 + hl * 0.6, 0.08 + hl * 0.55, 0.14 + hl * 0.65), st)
    # --- electricity
    for name, sd in (('bolt', 71), ('bolt2', 83)):
        z = zigzag(sd, 10, 0.3, 3)
        c[name] = cell(white, clamp(lines(z, 2.2) + 0.65 * lines(z, 5, 2.5)))
    # --- tech and magic
    ru = lines([], 1)
    ru = ru + np.exp(-((R - 0.9) / 0.022) ** 2) + np.exp(-((R - 0.72) / 0.016) ** 2) + np.exp(-((R - 0.34) / 0.018) ** 2)
    ticks = (np.abs(((A / (2 * math.pi) * 24) % 1) - 0.5) < 0.12) * (np.abs(R - 0.81) < 0.05)
    tri = lines([[(math.cos(a0) * 0.72, math.sin(a0) * 0.72) for a0 in (k0 + j * math.pi / 2 for j in range(5))]
                 for k0 in (math.pi / 8, math.pi * 3 / 8)], 1.6)
    c['rune'] = cell(white, clamp(ru + ticks + tri + 0.25 * np.exp(-((R - 0.6) / 0.35) ** 2)))
    hx = np.maximum(np.abs(X) * 0.866 + np.abs(Y) * 0.5, np.abs(Y))
    c['hex'] = cell(white, clamp(np.exp(-((hx - 0.78) / 0.035) ** 2) + 0.28 * (hx < 0.78) * (0.4 + 0.6 * hx)))
    neb = noise(5, 91, 5)
    ray = 0.5 + 0.5 * np.sin(A * 14 + np.sin(A * 5) * 2)
    nv = np.exp(-R * R * 9) * 1.4 + np.exp(-((R - 0.62) / 0.2) ** 2) * (0.35 + 0.65 * neb) * (0.55 + 0.45 * ray)
    c['nova'] = cell((clamp(0.75 + np.exp(-R * 5)), clamp(0.85 + np.exp(-R * 5)), 1.0), clamp(nv * smooth(1.0, 0.75, R)))
    sp = np.cos(2 * A - np.log(R + 0.05) * 5.5)
    c['spiral'] = cell(white, clamp(smooth(0.35, 0.95, sp) * smooth(1.0, 0.7, R) * smooth(0.04, 0.2, R) + np.exp(-R * R * 40)))
    # digital tearing
    gz = np.zeros((W, W))
    col = np.ones((W, W, 3))
    rng = np.random.default_rng(97)
    for _ in range(11):
        x0, y0 = rng.random() * 1.3 - 0.9, rng.random() * 1.6 - 0.85
        w, h = 0.25 + rng.random() * 0.6, 0.05 + rng.random() * 0.12
        m = (X > x0) & (X < x0 + w) & (Y > y0) & (Y < y0 + h)
        gz[m] = 0.95
        col[m] = [(1, .25, .45), (.25, .95, 1), (1, 1, 1), (.75, .35, 1)][int(rng.integers(0, 4))]
    c['glitch'] = cell((col[..., 0], col[..., 1], col[..., 2]), gz)
    # flame
    fy = (Y + 0.95) / 1.9
    wv = 0.12 * np.sin(Y * 6 + 1) * (1 - fy)
    fl = smooth(0.06, -0.06, np.abs(X + wv) - 0.46 * np.sin(clamp(fy) ** 1.6 * math.pi * 0.93) - (noise(7, 99) - 0.5) * 0.18)
    hot = np.exp(-(((X + wv) / 0.22) ** 2 + ((Y - 0.42) / 0.42) ** 2))
    c['flame'] = cell((1, clamp(0.38 + hot * 0.75), clamp(0.05 + hot * 0.7)), clamp(fl))
    # a pumpkin bomb
    pk = smooth(0.02, -0.02, np.hypot(X, (Y - 0.08) * 1.12) - 0.66)
    rib = 0.72 + 0.28 * np.abs(np.cos(X * 5.2))
    face = np.maximum(poly([(-0.42, -0.12), (-0.1, 0.06), (-0.38, 0.12)]), poly([(0.42, -0.12), (0.1, 0.06), (0.38, 0.12)]))
    face = np.maximum(face, poly([(-0.46, 0.26), (-0.2, 0.36), (-0.1, 0.27), (0.02, 0.38), (0.14, 0.27), (0.24, 0.36), (0.46, 0.26), (0.24, 0.55), (-0.24, 0.55)]))
    stem = poly([(-0.09, -0.52), (0.09, -0.52), (0.16, -0.82), (0.0, -0.8)])
    c['pumpkin'] = cell((rib * 1.0 * (1 - stem * 0.75), rib * 0.48 * (1 - face) + face * 0.95, 0.05 + face * 0.4), np.maximum(pk, stem))
    wing = [(0, -0.12), (0.16, -0.3), (0.5, -0.42), (0.95, -0.2), (0.72, 0.02), (0.55, -0.02), (0.42, 0.2), (0.26, 0.08), (0, 0.34)]
    bat = np.maximum(poly(wing), poly([(-x, y) for x, y in wing]))
    eg = lines([wing[0:4], [(-x, y) for x, y in wing[0:4]]], 2.5)
    c['bat'] = cell((0.16 + eg * 0.8, 0.15 + eg * 0.8, 0.18 + eg * 0.8), clamp(bat + eg))
    return c


def main():
    cells = build()
    atlas = Image.new('RGBA', (N * 8, N * 8), (255, 255, 255, 0))
    for name, i in CELL.items():
        atlas.paste(cells[name], ((i % 8) * N, (i // 8) * N))
    atlas.save(OUT)
    return atlas


if __name__ == '__main__':
    at = main()
    print('fx atlas', at.size, len(CELL), 'cells')
