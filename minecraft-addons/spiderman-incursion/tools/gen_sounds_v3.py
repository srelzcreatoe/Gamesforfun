"""Sound design pass for 3.0: layered effects (a sharp transient, a body, a tail) and several takes of
everything you hear often, so the tenth punch doesn't sound like the first. All synthesised here.

Files are written as <name>.ogg, <name>_2.ogg, <name>_3.ogg...; build_packs.py lists every take it finds.
Run:  python3 tools/gen_sounds_v3.py [name ...]
"""
import os
import subprocess
import sys
import wave

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

SR = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), 'packs', 'RP', 'sounds', 'spidey')


class Kit:
    """Building blocks, seeded per take."""

    def __init__(self, seed):
        self.r = np.random.default_rng(seed)

    def t(self, d):
        return np.arange(int(SR * d)) / SR

    def u(self, lo, hi):
        return float(self.r.uniform(lo, hi))

    def noise(self, d):
        return self.r.normal(0, 0.4, int(SR * d))

    def filt(self, x, kind, f, order=2):
        f = np.clip(np.asarray(f, float) / (SR / 2), 1e-4, 0.98)
        return sosfilt(butter(order, f, kind, output='sos'), x)

    def lp(self, x, f, o=2):
        return self.filt(x, 'low', f, o)

    def hp(self, x, f, o=2):
        return self.filt(x, 'high', f, o)

    def bp(self, x, a, b, o=2):
        return self.filt(x, 'band', [a, b], o)

    def sweepnoise(self, d, f0, f1, q=2.5, curve=1.0):
        """Noise through a gliding band: whooshes. Done by cross-fading fixed bands."""
        x = self.noise(d)
        n = 14
        cs = f0 * (f1 / f0) ** np.linspace(0, 1, n)
        pos = np.linspace(0, 1, len(x)) ** curve * (n - 1)
        out = np.zeros(len(x))
        for i, c in enumerate(cs):
            w = np.clip(1 - np.abs(pos - i), 0, 1)
            if w.max() > 0:
                out += self.bp(x, c / (1 + 0.5 / q), min(c * (1 + 0.5 / q), 18000)) * np.sqrt(w)
        return out

    def tone(self, d, f0, f1, tau=None, shape='sin', drop=None):
        tt = self.t(d)
        f = f1 + (f0 - f1) * np.exp(-tt / (drop or d / 4))
        ph = 2 * np.pi * np.cumsum(f) / SR
        x = np.sin(ph) if shape == 'sin' else 2 * ((ph / (2 * np.pi)) % 1) - 1
        return x * np.exp(-tt / (tau or d / 3))

    def env(self, x, a=0.003, tau=0.1, hold=0.0):
        tt = np.arange(len(x)) / SR
        return x * np.minimum(1, tt / max(a, 1e-5)) * np.where(tt < hold, 1, np.exp(-(tt - hold) / tau))

    def bell(self, x, peak, w):
        tt = np.linspace(0, 1, len(x))
        return x * np.exp(-((tt - peak) / w) ** 2)

    def fm(self, d, f, ratio, idx, tau):
        tt = self.t(d)
        return np.sin(2 * np.pi * f * tt + idx * np.exp(-tt / (tau * 0.6)) * np.sin(2 * np.pi * f * ratio * tt)) * np.exp(-tt / tau)

    def drive(self, x, g=2.0):
        return np.tanh(x * g) / np.tanh(g)

    def room(self, x, size=0.4, mix=0.2, bright=5000):
        n = int(size * SR)
        ir = self.r.normal(0, 1, n) * np.exp(-np.arange(n) / SR / (size / 5))
        ir = self.lp(ir, bright)
        ir /= np.sqrt(np.sum(ir ** 2))
        y = fftconvolve(np.concatenate([x, np.zeros(n)]), ir)[:len(x) + n]
        return np.concatenate([x, np.zeros(n)]) + y * mix


def stack(*parts):
    """(offset seconds, gain, signal) mixed together."""
    n = max(int(o * SR) + len(x) for o, _, x in parts)
    out = np.zeros(n)
    for o, g, x in parts:
        s = int(o * SR)
        out[s:s + len(x)] += x * g
    return out


def write(name, x, peak=0.92):
    x = np.asarray(x, float)
    x = x / (np.max(np.abs(x)) or 1) * peak
    f = min(len(x) // 4, int(0.02 * SR))
    x[-f:] *= np.linspace(1, 0, f)
    path = os.path.join(OUT, name)
    with wave.open(path + '.wav', 'w') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', path + '.wav', '-c:a', 'libvorbis', '-q:a', '4', path + '.ogg'], check=True)
    os.remove(path + '.wav')


# ---------------------------------------------------------------- webs and movement
def thwip(k):
    """A pressurised snap, the strand hissing out, and the tick of it catching."""
    f = k.u(0.9, 1.12)
    snap = k.env(k.hp(k.noise(0.05), 3500), 0.0005, 0.006)
    valve = k.env(k.tone(0.09, 1900 * f, 620 * f, 0.03, drop=0.02), 0.001, 0.03)
    hiss = k.env(k.sweepnoise(0.24, 7800 * f, 2300 * f, 3), 0.004, 0.075)
    tick = k.env(k.bp(k.noise(0.04), 2200, 5200), 0.0005, 0.006)
    return k.room(stack((0, 0.9, snap), (0, 0.5, valve), (0.006, 1.6, hiss), (0.13, 0.5, tick)), 0.18, 0.12)


def swing(k):
    """The rope taking your weight (a low creak and thump), then the air opening up."""
    f = k.u(0.9, 1.1)
    thump = k.env(k.tone(0.22, 150 * f, 58, 0.09), 0.002, 0.09)
    creak = k.env(k.bp(k.drive(k.tone(0.2, 240 * f, 170 * f, 0.2, 'saw')), 300, 1500), 0.01, 0.06)
    air = k.bell(k.sweepnoise(0.75, 420, 1900 * f, 1.8), 0.45, 0.28)
    return stack((0, 0.9, thump), (0.01, 0.22, creak), (0.03, 1.5, air))


def zip_(k):
    f = k.u(0.94, 1.08)
    return k.room(stack((0, 0.8, k.env(k.hp(k.noise(0.05), 3000), 0.0005, 0.008)),
                        (0, 0.35, k.env(k.tone(0.3, 520 * f, 1700 * f, 0.3, drop=0.2), 0.01, 0.12)),
                        (0.01, 1.7, k.bell(k.sweepnoise(0.42, 1200, 6800 * f, 2.4), 0.45, 0.3))), 0.2, 0.12)


def whoosh(k):
    f = k.u(0.8, 1.2)
    return k.bell(k.sweepnoise(k.u(0.26, 0.34), 500 * f, 2400 * f, 1.6, 0.7), 0.42, 0.24) + 0


def dodge(k):
    f = k.u(0.92, 1.1)
    return stack((0, 1.4, k.bell(k.sweepnoise(0.3, 900 * f, 5200 * f, 2.2, 0.6), 0.35, 0.22)),
                 (0.02, 0.25, k.env(k.tone(0.3, 900 * f, 340 * f, 0.12, drop=0.06), 0.004, 0.09)))


# ---------------------------------------------------------------- hits
def punch(k):
    f = k.u(0.88, 1.14)
    body = k.drive(k.env(k.tone(0.2, 210 * f, 62 * f, 0.07, drop=0.022), 0.0008, 0.06), 2.5)
    slap = k.env(k.bp(k.noise(0.09), 900 * f, 3600 * f), 0.0005, 0.018)
    crack = k.env(k.hp(k.noise(0.02), 4500), 0.0003, 0.004)
    cloth = k.env(k.bp(k.noise(0.16), 350, 1100), 0.004, 0.04)
    return k.room(stack((0, 1.0, body), (0, 0.9, slap), (0, 0.45, crack), (0.012, 0.35, cloth)), 0.16, 0.12)


def kick_hit(k):
    f = k.u(0.88, 1.1)
    body = k.drive(k.env(k.tone(0.32, 180 * f, 44 * f, 0.11, drop=0.03), 0.0008, 0.1), 3)
    slap = k.env(k.bp(k.noise(0.12), 600 * f, 2600 * f), 0.0005, 0.03)
    debris = k.env(k.hp(k.noise(0.25), 2600) * (k.r.random(int(SR * 0.25)) > 0.93), 0.004, 0.09)
    return k.room(stack((0, 1.1, body), (0, 0.85, slap), (0.03, 0.8, debris)), 0.3, 0.2)


def heavy_impact(k):
    f = k.u(0.9, 1.08)
    sub = k.drive(k.env(k.tone(0.9, 120 * f, 31 * f, 0.34, drop=0.05), 0.001, 0.32), 2.2)
    slab = k.env(k.lp(k.noise(0.5), 700), 0.001, 0.12)
    crunch = k.env(k.bp(k.noise(0.35), 800, 3400), 0.0008, 0.05)
    rocks = np.zeros(int(SR * 0.9))
    for _ in range(16):
        s = int(k.u(0.06, 0.7) * SR)
        c = k.env(k.bp(k.noise(0.06), *sorted((k.u(500, 1500), k.u(1700, 4200)))), 0.0005, 0.014) * k.u(0.2, 0.7)
        rocks[s:s + len(c)] += c[: len(rocks) - s]
    return k.room(stack((0, 1.2, sub), (0, 1.0, slab), (0, 0.9, crunch), (0, 0.8, rocks)), 0.7, 0.28, 3200)


def slash(k):
    f = k.u(0.9, 1.14)
    ring = sum(k.fm(0.35, h * f, 1.41, 0.6, 0.07) * g for h, g in ((3100, 0.5), (4700, 0.35), (6900, 0.2)))
    return k.room(stack((0, 1.5, k.bell(k.sweepnoise(0.2, 2400 * f, 8800 * f, 3, 0.6), 0.35, 0.25)),
                        (0.05, 0.3, ring)), 0.2, 0.15, 9000)


def snikt(k):
    """Three blades, a hair apart, locking open."""
    parts = []
    for i in range(3):
        o = 0.028 * i
        parts.append((o, 1.0, k.bell(k.sweepnoise(0.12, 3000, 9800, 4, 0.7), 0.5, 0.25)))
        parts.append((o + 0.085, 0.42, sum(k.fm(0.8, h * (1 + i * 0.03), 1.507, 0.8, 0.22) * g for h, g in ((2650, 0.5), (4230, 0.4), (6800, 0.25)))))
        parts.append((o + 0.085, 0.8, k.env(k.hp(k.noise(0.02), 5000), 0.0003, 0.004)))
    return k.room(stack(*parts), 0.5, 0.2, 9000)


def tendril(k):
    """Wet, elastic and wrong: a gurgle that whips."""
    f = k.u(0.85, 1.15)
    d = 0.42
    tt = k.t(d)
    wob = np.sin(2 * np.pi * (70 * f) * tt + 5 * np.sin(2 * np.pi * 11 * tt)) * np.exp(-tt / 0.16)
    wet = k.lp(k.noise(d) * (0.4 + 0.6 * np.abs(np.sin(2 * np.pi * 23 * f * tt))), 1300) * np.exp(-tt / 0.13)
    whip = k.bell(k.sweepnoise(0.24, 500 * f, 3800 * f, 3, 1.6), 0.7, 0.2)
    crack = k.env(k.bp(k.noise(0.05), 1500, 5000), 0.0004, 0.008)
    return k.room(stack((0, 0.8, k.drive(wob, 2.5)), (0, 1.4, wet), (0.02, 1.2, whip), (0.19, 0.8, crack)), 0.3, 0.2, 2600)


def symbiote(k):
    f = k.u(0.85, 1.1)
    d = 1.0
    tt = k.t(d)
    growl = k.drive(k.lp(k.tone(d, 92 * f, 61 * f, 0.6, 'saw') * (0.55 + 0.45 * np.sin(2 * np.pi * 27 * tt)), 900), 3)
    voice = k.bp(growl, 380, 900) * 2 + growl * 0.5
    slime = k.lp(k.noise(d) * (k.r.random(len(tt)) > 0.6), 1700) * np.abs(np.sin(2 * np.pi * 6 * tt + 1)) ** 3
    hiss = k.bell(k.sweepnoise(d, 5200, 2600, 2), 0.35, 0.3)
    return k.room(stack((0, 1.0, k.env(voice, 0.05, 0.4, 0.3)), (0, 0.7, slime), (0, 0.3, hiss)), 0.7, 0.3, 2400)


def surge(k):
    d = 0.8
    return k.room(stack((0, 1.2, k.drive(k.env(k.tone(d, 60, 170, 0.6, 'saw', 0.4), 0.12, 0.25, 0.3), 2.5) * 0.5),
                        (0, 1.4, k.bell(k.sweepnoise(d, 300, 2600, 2, 1.7), 0.72, 0.2)),
                        (0.55, 1.2, k.env(k.tone(0.5, 130, 38, 0.2), 0.001, 0.16))), 0.5, 0.25, 3200)


def roar(k):
    f = k.u(0.9, 1.06)
    d = 1.5
    tt = k.t(d)
    pitch = 95 * f * (1 + 0.35 * np.exp(-((tt - 0.35) / 0.3) ** 2)) * (1 + 0.03 * np.sin(2 * np.pi * 31 * tt))
    src = 2 * ((np.cumsum(pitch) / SR) % 1) - 1
    src = src * (0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 34 * tt))) + k.noise(d) * 0.5
    x = k.bp(src, 260, 700) * 1.6 + k.bp(src, 900, 1700) + k.bp(src, 2200, 3400) * 0.5 + k.lp(src, 180) * 0.8
    e = np.minimum(1, tt / 0.08) * np.where(tt < 0.8, 1, np.exp(-(tt - 0.8) / 0.22))
    return k.room(k.drive(x * e, 2.2), 0.9, 0.3, 3000)


# ---------------------------------------------------------------- new: Doom, Battleworld, cosmic
def force(k):
    """A force bolt: a hard electric click, a hollow ring and the push of air behind it."""
    f = k.u(0.92, 1.1)
    ring = k.fm(0.5, 310 * f, 1.5, 3.2, 0.12) + 0.5 * k.fm(0.5, 622 * f, 2.01, 2, 0.08)
    return k.room(stack((0, 0.8, ring), (0, 0.7, k.env(k.hp(k.noise(0.04), 2500), 0.0004, 0.006)),
                        (0, 1.0, k.env(k.tone(0.3, 240 * f, 60, 0.09), 0.001, 0.08)),
                        (0.01, 0.9, k.bell(k.sweepnoise(0.3, 2600, 700, 2), 0.25, 0.25))), 0.4, 0.25)


def beam(k):
    d = 1.0
    tt = k.t(d)
    core = sum(np.sin(2 * np.pi * h * tt + 2.2 * np.sin(2 * np.pi * (h * 0.5 + 3) * tt)) / (i + 1) for i, h in enumerate((110, 165, 331, 662)))
    buzz = k.bp(k.noise(d), 1800, 6500) * (0.6 + 0.4 * np.sin(2 * np.pi * 58 * tt))
    e = np.minimum(1, tt / 0.012) * np.where(tt < 0.55, 1, np.exp(-(tt - 0.55) / 0.12))
    return k.room(stack((0, 0.9, k.drive(core * 0.5, 2) * e), (0, 0.6, buzz * e),
                        (0, 1.2, k.env(k.tone(0.5, 190, 40, 0.16), 0.001, 0.15))), 0.6, 0.25)


def nova(k):
    """Supernova: everything is sucked in, half a breath of silence, then the bang and a shimmer."""
    pull = k.bell(k.sweepnoise(0.7, 400, 6000, 2, 2.2), 0.95, 0.4)
    bang = k.drive(k.env(k.tone(1.8, 140, 26, 0.7, drop=0.07), 0.001, 0.6), 2.4)
    wash = k.env(k.lp(k.noise(1.8), 2600), 0.002, 0.45)
    stars = np.zeros(int(SR * 2.2))
    for i in range(22):
        s = int((0.05 + i * 0.07) * SR)
        c = k.fm(0.7, float(k.r.choice([1174, 1318, 1568, 1760, 2093, 2349, 2637])), 2.0, 1.0, 0.2) * 0.5 * (1 - i / 26)
        stars[s:s + len(c)] += c[: len(stars) - s]
    return k.room(stack((0, 1.0, pull), (0.76, 1.6, bang), (0.76, 1.1, wash), (0.8, 0.35, stars)), 1.4, 0.4)


def doom_step(k):
    """Armour: a plated boot coming down."""
    f = k.u(0.9, 1.1)
    return k.room(stack((0, 1.1, k.env(k.tone(0.25, 130 * f, 48, 0.07), 0.001, 0.07)),
                        (0, 0.35, k.fm(0.4, 640 * f, 1.414, 2.2, 0.06)), (0.05, 0.2, k.fm(0.3, 1130 * f, 1.73, 1.5, 0.04))), 0.35, 0.25)


def doom_theme_hit(k):
    """A brass-and-organ stab for title cards."""
    d = 2.4
    tt = k.t(d)
    x = np.zeros(len(tt))
    for m in (38, 45, 50, 53, 57):
        fr = 440 * 2 ** ((m - 69) / 12)
        x += sum(2 * ((tt * fr * 2 ** (c / 1200)) % 1) - 1 for c in (-7, 0, 7)) / 6
        x += np.sin(2 * np.pi * fr * 2 * tt) * 0.3
    x = k.lp(x, 2400) * np.minimum(1, tt / 0.02) * np.exp(-tt / 0.9)
    return k.room(stack((0, 1.0, k.drive(x * 0.6, 1.8)), (0, 1.2, k.env(k.tone(1.5, 90, 30, 0.6), 0.001, 0.5))), 1.6, 0.45, 4000)


def horn(k):
    """The horn of Battleworld, far away."""
    d = 2.6
    tt = k.t(d)
    fr = 98 * (1 + 0.004 * np.sin(2 * np.pi * 4.5 * tt)) * (1 - 0.06 * np.exp(-tt / 0.08))
    ph = 2 * np.pi * np.cumsum(fr) / SR
    x = sum(np.sin(ph * h) / h ** 0.9 for h in range(1, 9))
    e = np.minimum(1, tt / 0.18) * np.where(tt < 1.7, 1, np.exp(-(tt - 1.7) / 0.25))
    return k.room(k.lp(k.drive(x * 0.5, 1.6), 1500) * e, 2.0, 0.6, 2600)


def loom(k):
    """The alien loom: clacking shuttles over a rising chord."""
    parts = []
    for i in range(12):
        parts.append((i * 0.1, 0.5, k.env(k.bp(k.noise(0.05), 900 + i * 80, 2600 + i * 120), 0.0005, 0.012)))
        parts.append((i * 0.1, 0.28, k.fm(0.5, 262 * 2 ** ([0, 3, 7, 10, 12, 15, 19, 22, 24, 27, 31, 34][i] / 12), 2.0, 1.2, 0.16)))
    parts.append((0, 0.9, k.bell(k.lp(k.noise(1.5), 500), 0.6, 0.4)))
    return k.room(stack(*parts), 1.0, 0.35)


def shield_break(k):
    parts = [(0, 1.0, k.env(k.tone(0.5, 200, 50, 0.12), 0.001, 0.12)), (0, 0.8, k.env(k.hp(k.noise(0.3), 3500), 0.0004, 0.06))]
    for _ in range(14):
        parts.append((k.u(0, 0.45), k.u(0.1, 0.35), k.fm(0.35, k.u(1800, 6200), 1.34, 0.8, 0.07)))
    return k.room(stack(*parts), 0.6, 0.25, 9000)


def cine_hit(k):
    """A camera cut with weight."""
    return k.room(stack((0, 1.3, k.drive(k.env(k.tone(1.6, 110, 28, 0.55, drop=0.05), 0.001, 0.5), 2)),
                        (0, 0.6, k.env(k.lp(k.noise(0.8), 1500), 0.001, 0.16)),
                        (0, 0.18, k.fm(1.4, 196, 1.41, 3, 0.5))), 1.4, 0.4, 3500)


def cine_rise(k):
    d = 1.9
    tt = k.t(d)
    f = 90 * 2 ** (tt / d * 2)
    x = 2 * ((np.cumsum(f) / SR) % 1) - 1
    return stack((0, 0.5, k.lp(x, 1800) * (tt / d) ** 2), (0, 1.5, k.sweepnoise(d, 300, 7500, 2, 1.6) * (tt / d) ** 2.2))


# name -> (function, number of takes)
ALL = {
    'thwip': (thwip, 4), 'swing': (swing, 3), 'zip': (zip_, 2), 'whoosh': (whoosh, 4), 'dodge': (dodge, 2),
    'punch': (punch, 5), 'kick_hit': (kick_hit, 3), 'heavy_impact': (heavy_impact, 3), 'slash': (slash, 3), 'snikt': (snikt, 1),
    'tendril': (tendril, 4), 'symbiote': (symbiote, 3), 'surge': (surge, 1), 'roar': (roar, 2),
    'force': (force, 3), 'beam': (beam, 1), 'nova': (nova, 1), 'doom_step': (doom_step, 3), 'doom_hit': (doom_theme_hit, 1),
    'horn': (horn, 1), 'loom': (loom, 1), 'shield_break': (shield_break, 2), 'cine_hit': (cine_hit, 1), 'cine_rise': (cine_rise, 1),
}

if __name__ == '__main__':
    only = sys.argv[1:]
    for name, (fn, takes) in ALL.items():
        if only and name not in only:
            continue
        for i in range(takes):
            x = fn(Kit(sum(map(ord, name)) * 31 + i * 7919))
            write(name if i == 0 else f'{name}_{i + 1}', x)
        print(f'{name}: {takes} take(s)')
