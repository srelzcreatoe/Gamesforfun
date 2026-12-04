"""Effect emitters for the preview renderer (mirrors the in-game particles)."""
import numpy as np
rng = np.random.default_rng(11)

VOID0, VOID1 = (1.3, 0.8, 1.6, 1.0), (0.35, 0.05, 0.6, 0.0)
HELL0, HELL1 = (1.6, 1.0, 0.5, 1.0), (0.6, 0.08, 0.02, 0.0)


def unit(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v) + 1e-9)


def breath(P, mouth, target, kind='void', n=14, speed=26.0):
    d = unit(np.asarray(target) - np.asarray(mouth))
    c0, c1 = (VOID0, VOID1) if kind == 'void' else (HELL0, HELL1)
    for _ in range(n):
        v = d * speed * (0.8 + 0.4 * rng.random()) + (rng.random(3) - 0.5) * 5.0
        P.emit(mouth, v, 0.9, 0.7, 4.2, c0, c1, kind=0, grav=1.5, drag=0.9, spread=0.4)
    # bright core
    P.emit(mouth, d * 4, 0.12, 2.4, 1.2, (2.0, 1.6, 2.0, 1.0) if kind == 'void' else (2.0, 1.7, 1.0, 1.0),
           (0.6, 0.2, 0.8, 0.0), kind=0)


def splash(P, at, kind='void', n=6):
    c0, c1 = (VOID0, VOID1) if kind == 'void' else (HELL0, HELL1)
    P.emit(at, (0, 3, 0), 0.7, 1.5, 4.0, c0, c1, kind=0, grav=2, drag=1.5, n=n, spread=1.5, vspread=4)


def orb(P, pos, vel):
    P.emit(pos, (0, 0, 0), 0.1, 2.6, 2.0, (2.2, 1.8, 2.4, 1.0), (1.2, 0.5, 1.8, 0.6), kind=0)
    P.emit(pos, -np.asarray(vel) * 0.1, 0.6, 1.6, 0.2, (0.9, 0.4, 1.4, 0.8), (0.2, 0.0, 0.4, 0.0), kind=0, spread=0.3)


def burst(P, pos, scale=1.0, kind='void', n=40):
    c0, c1 = (VOID0, VOID1) if kind == 'void' else (HELL0, HELL1)
    P.emit(pos, (0, 0, 0), 0.9, 2 * scale, 6 * scale, c0, c1, kind=0, drag=3.0, n=n, spread=0.8 * scale,
           vspread=14 * scale)
    P.emit(pos, (0, 0, 0), 0.25, 8 * scale, 14 * scale, (2.0, 1.7, 2.2, 1.0), (0.5, 0.2, 0.8, 0.0), kind=0)
    P.emit(pos, (0, 0, 0), 1.2, 0.5, 0.1, (2, 1.8, 2, 1), (0.8, 0.3, 1.2, 0), kind=1, grav=-14, drag=0.5, n=n // 2,
           vspread=18 * scale)


def beam(P, a, b, width=1.3):
    a, b = np.asarray(a, float), np.asarray(b, float)
    L = np.linalg.norm(b - a)
    k = max(2, int(L / 0.9))
    for i in range(k + 1):
        p = a + (b - a) * i / k
        P.emit(p, (0, 0, 0), 0.07, width * 1.6, width, (1.6, 1.2, 2.0, 1.0), (0.9, 0.3, 1.6, 0.6), kind=0)
        if i % 3 == 0:
            P.emit(p, (rng.random(3) - 0.5) * 3, 0.4, 0.5, 0.05, (1.5, 1.0, 1.8, 1.0), (0.5, 0.1, 0.8, 0), kind=1,
                   spread=0.6)


def dust_ring(P, c, r=4.0, n=60, speed=14):
    for i in range(n):
        a = i / n * 2 * np.pi
        d = np.array([np.cos(a), 0, np.sin(a)])
        P.emit(np.asarray(c) + d * r, d * speed * (0.7 + 0.6 * rng.random()) + np.array([0, 1.5, 0]), 1.4, 2.0,
               5.0, (0.40, 0.34, 0.30, 0.55), (0.15, 0.12, 0.10, 0.0), kind=0, drag=1.6)


def shock_ring(P, c, r):
    n = int(18 + r * 3)
    for i in range(n):
        a = i / n * 2 * np.pi + rng.random() * 0.1
        p = np.asarray(c) + np.array([np.cos(a) * r, 0.3, np.sin(a) * r])
        P.emit(p, (0, 2, 0), 0.25, 1.6, 2.6, (1.2, 0.8, 1.5, 0.8), (0.3, 0.1, 0.5, 0.0), kind=0)


def vortex(P, c, R=9, n=10):
    for _ in range(n):
        a = rng.random() * 2 * np.pi
        p = np.asarray(c) + np.array([np.cos(a) * R, rng.random() * 1.5, np.sin(a) * R])
        tang = np.array([-np.sin(a), 0, np.cos(a)])
        v = -np.array([np.cos(a), 0, np.sin(a)]) * 8 + tang * 6 + np.array([0, 2.5, 0])
        P.emit(p, v, 1.0, 0.5, 0.15, (1.6, 1.0, 1.9, 1.0), (0.6, 0.2, 1.0, 0.0), kind=1)


def pillar(P, c, height=40):
    for _ in range(4):
        p = np.asarray(c) + np.array([(rng.random() - 0.5) * 2, 0, (rng.random() - 0.5) * 2])
        P.emit(p, (0, 30 + rng.random() * 14, 0), 1.4, 1.4, 0.6, (1.6, 1.2, 1.9, 1.0), (0.6, 0.2, 1.0, 0.0), kind=0)


def ember_rise(P, c, R=6, n=3, col=(1.4, 0.7, 1.8, 1.0)):
    for _ in range(n):
        p = np.asarray(c) + (rng.random(3) - 0.5) * 2 * R
        P.emit(p, (0, 2 + rng.random() * 3, 0), 1.5, 0.45, 0.05, col, (0.3, 0.1, 0.5, 0), kind=1)


def bolt(P, ground, height=34):
    p = np.asarray(ground, float) + np.array([0, height, 0])
    for s in range(12):
        q = np.asarray(ground, float) if s == 11 else p + np.array([(rng.random() - 0.5) * 3.2, -height / 12,
                                                                   (rng.random() - 0.5) * 3.2])
        for k in range(5):
            P.emit(p + (q - p) * k / 5, (0, 0, 0), 0.18, 1.1, 0.8, (2.2, 2.0, 2.4, 1), (1.0, 0.6, 1.6, 0), kind=0)
        p = q


def death_rays(P, c, n=3):
    for _ in range(n):
        d = unit([rng.random() - 0.5, rng.random() * 0.9 + 0.1, rng.random() - 0.5])
        for k in range(26):
            P.emit(np.asarray(c) + d * k * 0.8, d * 40, 0.3, 1.2, 0.5, (1.6, 1.4, 1.8, 1), (0.9, 0.4, 1.4, 0), kind=0)


def crystal_beam(P, a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    k = int(np.linalg.norm(b - a) / 2.0)
    for i in range(k + 1):
        P.emit(a + (b - a) * i / max(k, 1), (0, 0, 0), 0.12, 0.8, 0.5, (1.8, 1.2, 1.8, 1.0), (0.9, 0.3, 1.2, 0), kind=0)
