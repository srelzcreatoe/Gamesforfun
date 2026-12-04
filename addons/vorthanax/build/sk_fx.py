"""Effect emitters for SKARNOX in the preview renderer (they mirror the sk_* particles in gen_skarnox.py).
P is a scene.Particles; every particle is additive (kind 0 soft glow, 1 pixel square, 2 ring)."""
import numpy as np
rng = np.random.default_rng(23)

G_HOT = (1.7, 2.4, 1.5, 1.0)        # white-green core
G_MID = (0.55, 1.9, 0.45, 1.0)      # fission green
G_OUT = (0.05, 0.5, 0.06, 0.0)      # fading to dark green
ASH0, ASH1 = (0.34, 0.36, 0.30, 0.55), (0.10, 0.11, 0.09, 0.0)
ROCK0, ROCK1 = (0.30, 0.30, 0.27, 1.0), (0.16, 0.16, 0.14, 0.0)


def unit(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v) + 1e-9)


def ambient(P, center, R=40, n=6):
    """drifting green fallout motes"""
    c = np.asarray(center, float)
    for _ in range(n):
        p = c + np.array([(rng.random() - 0.5) * 2 * R, rng.random() * 22, (rng.random() - 0.5) * 2 * R])
        P.emit(p, (rng.random() - 0.5, -0.6, rng.random() - 0.5), 3.0, 0.22, 0.12, (0.5, 1.6, 0.4, 1.0),
               (0.1, 0.5, 0.1, 0.0), kind=1, drag=0.4)


def fallout(P, around, n=4, r=6):
    c = np.asarray(around, float)
    for _ in range(n):
        p = c + (rng.random(3) - 0.5) * 2 * np.array([r, r * 1.2, r])
        P.emit(p, ((rng.random() - 0.5) * 1.2, -0.5, (rng.random() - 0.5) * 1.2), 2.6, 0.3, 0.16, (0.7, 2.0, 0.6, 1.0),
               (0.1, 0.6, 0.1, 0.0), kind=1, drag=0.6)


def fission_beam(P, m, end, t=0.0, width=1.0):
    """the beam for one frame: a fat green halo, a white-hot core and sparks spiralling round it"""
    a, b = np.asarray(m, float), np.asarray(end, float)
    L = np.linalg.norm(b - a)
    d = (b - a) / max(L, 1e-6)
    side = unit(np.cross(d, (0, 1, 0))) if abs(d[1]) < 0.98 else np.array([1.0, 0, 0])
    up = np.cross(side, d)
    k = max(2, int(L / 0.7))
    for i in range(k + 1):
        p = a + (b - a) * i / k
        wob = 1.0 + 0.12 * np.sin(i * 0.9 + t * 40)
        P.emit(p, (0, 0, 0), 0.06, 4.6 * width * wob, 4.0 * width, (0.25, 1.2, 0.22, 1.0), (0.05, 0.5, 0.05, 0.6), kind=0)
        P.emit(p, (0, 0, 0), 0.06, 1.9 * width, 1.6 * width, G_HOT, (0.9, 2.0, 0.8, 0.8), kind=0)
        if i % 4 == 0:
            ang = t * 14 + i * 0.7
            off = (side * np.cos(ang) + up * np.sin(ang)) * 1.6 * width
            P.emit(p + off, (rng.random(3) - 0.5) * 3 + off * 0.8, 0.35, 0.45, 0.05, G_HOT, G_OUT, kind=1)
    P.emit(a, (0, 0, 0), 0.08, 5.2 * width, 3.8 * width, (2.0, 2.4, 1.9, 1.0), (0.4, 1.4, 0.4, 0.5), kind=0)   # muzzle


def aim_line(P, m, end):
    """the faint targeting line in the last part of the charge"""
    a, b = np.asarray(m, float), np.asarray(end, float)
    L = np.linalg.norm(b - a)
    k = max(2, int(L / 1.2))
    for i in range(k + 1):
        P.emit(a + (b - a) * i / k, (0, 0, 0), 0.06, 0.5, 0.5, (0.15, 0.7, 0.12, 0.8), (0.05, 0.3, 0.05, 0.0), kind=0)


def impact(P, at, scale=1.0):
    at = np.asarray(at, float)
    P.emit(at, (0, 3, 0), 0.6, 1.6 * scale, 4.0 * scale, G_MID, G_OUT, kind=0, drag=3.0, n=6, spread=0.8, vspread=6)
    P.emit(at, (0, 6, 0), 0.8, 0.5, 0.08, G_HOT, G_OUT, kind=1, grav=-14, drag=0.5, n=8, vspread=7)
    P.emit(at, (0, 1.5, 0), 1.6, 1.6, 4.2, ASH0, ASH1, kind=0, drag=1.2, n=2, spread=1.0, vspread=1.2)


def charge_in(P, mouth, n=8, R=5.5):
    """motes of green light pulled into the maw"""
    m = np.asarray(mouth, float)
    for _ in range(n):
        d = unit(rng.random(3) - 0.5)
        p = m + d * R * (0.7 + 0.5 * rng.random())
        life = 0.45
        P.emit(p, (m - p) / life, life, 0.4, 0.15, (0.1, 0.8, 0.1, 0.4), G_HOT, kind=1)


def crystal_flare(P, pos, n=7):
    p = np.asarray(pos, float)
    P.emit(p, (0, 3.5, 0), 0.8, 0.6, 0.1, G_HOT, G_OUT, kind=1, grav=3.0, drag=1.6, n=n, spread=0.6, vspread=2.5)
    P.emit(p, (0, 0, 0), 0.5, 3.0, 1.2, (0.5, 1.6, 0.45, 1.0), G_OUT, kind=0)


def maw(P, mouth, n=3):
    m = np.asarray(mouth, float)
    P.emit(m, (0, 1.2, 0), 0.5, 0.9, 0.3, G_MID, G_OUT, kind=0, n=n, spread=1.0, vspread=1.0)


def crack(P, ground, n=3, R=2.0):
    """bars of green light leaking out of the cracked ground"""
    g = np.asarray(ground, float)
    for _ in range(n):
        p = g + np.array([(rng.random() - 0.5) * 2 * R, 0.1, (rng.random() - 0.5) * 2 * R])
        h = 1.2 + rng.random() * 2.2
        for j in range(4):
            P.emit(p + np.array([0, h * j / 4, 0]), (0, 1.5, 0), 0.7, 0.55, 0.2, (0.6, 1.9, 0.5, 1.0) if j else G_HOT,
                   G_OUT, kind=0)


def spike(P, ground, h=7.0, age=0.0):
    """one crystal spike bursting out of the ground: a tapering column of green light"""
    g = np.asarray(ground, float)
    grow = min(1.0, age * 7)
    H = h * grow
    k = max(2, int(H / 0.6))
    for j in range(k):
        f = j / k
        w = 1.4 * (1 - f) + 0.25
        P.emit(g + np.array([0, H * f, 0]), (0, 0, 0), 0.06, w * 1.6, w * 1.4, (0.35 + f, 1.6 + 0.6 * f, 0.3 + f * 0.8, 1.0),
               (0.1, 0.6, 0.1, 0.7), kind=0)


def debris(P, at, n=10, scale=1.0):
    a = np.asarray(at, float)
    P.emit(a, (0, 8 * scale, 0), 1.2, 0.5, 0.35, ROCK0, ROCK1, kind=1, grav=-22, drag=0.4, n=n, spread=0.8, vspread=5 * scale)


def dust(P, at, n=8, scale=1.0):
    a = np.asarray(at, float)
    for i in range(n):
        ang = rng.random() * 2 * np.pi
        d = np.array([np.cos(ang), 0, np.sin(ang)])
        P.emit(a + d * 1.5, d * 4 * scale + np.array([0, 0.8, 0]), 1.4, 1.4 * scale, 3.4 * scale, ASH0, ASH1, kind=0, drag=1.8)


def ring(P, c, r0=3.0, n=48, speed=16, col=G_MID):
    c = np.asarray(c, float)
    for i in range(n):
        a = i / n * 2 * np.pi
        d = np.array([np.cos(a), 0, np.sin(a)])
        P.emit(c + d * r0, d * speed, 0.9, 1.4, 0.4, col, G_OUT, kind=0, drag=1.2)


def pulse_warn(P, chest, r=7.0):
    P.emit(np.asarray(chest, float), (0, 0, 0), 0.25, r, r * 1.25, (0.15, 0.6, 0.12, 0.9), G_OUT, kind=0)


def pulse(P, chest, ground):
    """the stage III fission pulse: a sphere of green fire and a ground ring rolling out"""
    c = np.asarray(chest, float)
    for _ in range(70):
        d = unit(rng.random(3) - 0.5)
        P.emit(c + d * 2, d * (14 + rng.random() * 12), 1.0, 1.8, 3.6, G_MID, G_OUT, kind=0, drag=2.2)
    for _ in range(40):
        d = unit(rng.random(3) - 0.5)
        P.emit(c, d * 30, 0.7, 0.5, 0.05, G_HOT, G_OUT, kind=1, drag=1.2)
    P.emit(c, (0, 0, 0), 0.3, 12, 22, (1.6, 2.4, 1.5, 1.0), G_OUT, kind=0)
    ring(P, ground, 4, 90, 30)
    ring(P, ground, 3, 60, 20, (0.9, 2.2, 0.8, 1.0))
