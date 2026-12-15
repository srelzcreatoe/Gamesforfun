#!/usr/bin/env python3
"""DBMon - procedural audio generator (creature cries, sound effects, chiptune music).

    python3 tools/gen/audio.py --data data --out <dir> [--jobs N] [--only cry,sfx,music]
                               [--force] [--preview previews/audio]

Writes mono OGG Vorbis files to <dir>/sounds/dbmon/{cry,sfx,music}/<name>.ogg and
<dir>/sound_manifest.json:

    { "<event_id>": { "file": "sounds/dbmon/cry/cindercub", "category": "neutral", "volume": 1.0,
                      "pitch": 1.0, "stream": false, "min_distance": 4.0, "max_distance": 32.0 } }

Event ids: dbmon.cry.<species key>, dbmon.sfx.<name>, dbmon.music.<name>.

Everything is synthesized from scratch with numpy (no samples, no scipy); every melody here is an
original composition. Output is deterministic: all random choices are seeded from a hash of the
sound's name (cries partly from the evolution family, so a line shares its voice).
Unchanged sounds are not re-rendered: <dir>/.dbmon_audio_cache.json stores a hash of
(generator source + sound parameters) per file.
"""
import argparse
import hashlib
import json
import math
import multiprocessing as mp
import os
import re
import shutil
import subprocess
import sys
import time
from concurrent.futures import ProcessPoolExecutor

import numpy as np

FFMPEG = shutil.which('ffmpeg') or '/usr/bin/ffmpeg'
SR_CRY = 22050
SR_SFX = 44100
SR_MUS = 44100
TAU = 2.0 * np.pi
CACHE_NAME = '.dbmon_audio_cache.json'
CRY_MAX_BYTES = 12 * 1024
MUSIC_MAX_BYTES = 600 * 1024
SOUND_ROOT = 'sounds/dbmon'


# =============================================================================================
# small helpers
# =============================================================================================
def seed_of(*parts):
    return int.from_bytes(hashlib.sha256('\x1f'.join(map(str, parts)).encode()).digest()[:8], 'little')


def rng_of(*parts):
    return np.random.default_rng(seed_of(*parts))


def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


def ns(sec, sr):
    return max(1, int(round(sec * sr)))


def db(x):
    return 10.0 ** (x / 20.0)


def tt(n, sr):
    return np.arange(n) / sr


def nrm(x):
    m = np.abs(x).max() if len(x) else 0.0
    return x / m if m > 1e-12 else x


def midi_hz(m):
    return 440.0 * 2.0 ** ((float(m) - 69.0) / 12.0)


_PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def note_midi(s):
    m = re.fullmatch(r'([A-G])([#b]*)(-?\d)', s)
    if not m:
        raise ValueError(f'bad note name {s!r}')
    pc = _PC[m.group(1)] + m.group(2).count('#') - m.group(2).count('b')
    return 12 * (int(m.group(3)) + 1) + pc


def nhz(name):
    return midi_hz(note_midi(name))


def white(n, r):
    return r.uniform(-1.0, 1.0, n)


def sh_noise(n, rate, sr, r):
    """Sample-and-hold ('chip') noise."""
    step = max(1, int(round(sr / rate)))
    return np.repeat(r.uniform(-1.0, 1.0, n // step + 2), step)[:n]


def smooth_noise(n, rate, sr, r, sd=1.0):
    """Smooth random curve (linear interpolation of random points at `rate` Hz)."""
    k = int(n / sr * rate) + 3
    pts = r.normal(0.0, sd, k)
    return np.interp(np.arange(n) * rate / sr, np.arange(k), pts)


def _put(buf, y, t, sr, g=1.0):
    i = int(round(t * sr))
    if i >= len(buf) or i < 0:
        return
    L = min(len(y), len(buf) - i)
    buf[i:i + L] += g * y[:L]


def fftconv(a, b):
    n = len(a) + len(b) - 1
    N = 1 << int(math.ceil(math.log2(max(n, 2))))
    return np.fft.irfft(np.fft.rfft(a, N) * np.fft.rfft(b, N), N)[:n]


# =============================================================================================
# oscillators / envelopes
# =============================================================================================
def _blep(t, dt):
    y = np.zeros_like(t)
    m = t < dt
    if m.any():
        u = t[m] / dt[m]
        y[m] = 2.0 * u - u * u - 1.0
    m = t > 1.0 - dt
    if m.any():
        u = (t[m] - 1.0) / dt[m]
        y[m] = u * u + 2.0 * u + 1.0
    return y


def osc(kind, f, sr, n=None, duty=0.5, ph0=0.0):
    """Band-limited (polyBLEP) oscillators. f: Hz scalar (needs n) or per-sample array."""
    if np.ndim(f) == 0:
        fa = np.full(n, float(f))
        ph = ph0 + float(f) * np.arange(n) / sr
    else:
        fa = np.asarray(f, float)
        n = len(fa)
        ph = np.empty(n)
        if n:
            ph[0] = 0.0
            np.cumsum(fa[:-1], out=ph[1:])
        ph = ph / sr + ph0
    if kind == 'sine':
        return np.sin(TAU * ph)
    t = ph % 1.0
    dt = np.clip(np.abs(fa) / sr, 1e-7, 0.5)
    if kind == 'tri':
        return 4.0 * np.abs(t - 0.5) - 1.0
    if kind == 'saw':
        return 2.0 * t - 1.0 - _blep(t, dt)
    if kind == 'pulse':
        d = np.clip(duty, 0.03, 0.97)
        y = np.where(t < d, 1.0, -1.0) + _blep(t, dt) - _blep((t - d) % 1.0, dt)
        return y - (2.0 * d - 1.0)
    raise ValueError(kind)


def env_pts(n, sr, pts, curve=1.0):
    e = np.interp(tt(n, sr), [p[0] for p in pts], [p[1] for p in pts])
    return e ** curve if curve != 1.0 else e


def env_ad(n, sr, a, d):
    t = tt(n, sr)
    e = np.exp(-t / max(d, 1e-5))
    if a > 0:
        e = e * (0.5 - 0.5 * np.cos(np.pi * np.clip(t / a, 0.0, 1.0)))
    return e


def fade(x, sr, fi=0.002, fo=0.01):
    n = len(x)
    a = min(n // 2, ns(fi, sr))
    b = min(n // 2, ns(fo, sr))
    if a > 1:
        x[:a] *= np.sin(0.5 * np.pi * np.linspace(0, 1, a)) ** 2
    if b > 1:
        x[-b:] *= np.cos(0.5 * np.pi * np.linspace(0, 1, b)) ** 2
    return x


# =============================================================================================
# filters (RBJ biquads, applied through their exact frequency response) + reverb/echo
# =============================================================================================
def rbj(kind, f0, q, sr, gain_db=0.0):
    f0 = np.clip(np.asarray(f0, float), 1.0, sr * 0.49)
    w = TAU * f0 / sr
    c, s = np.cos(w), np.sin(w)
    al = s / (2.0 * q)
    if kind == 'lp':
        return ((1 - c) / 2, 1 - c, (1 - c) / 2), (1 + al, -2 * c, 1 - al)
    if kind == 'hp':
        return ((1 + c) / 2, -(1 + c), (1 + c) / 2), (1 + al, -2 * c, 1 - al)
    if kind == 'bp':  # constant 0 dB peak
        return (al, 0.0 * c, -al), (1 + al, -2 * c, 1 - al)
    if kind == 'peak':
        A = 10 ** (gain_db / 40.0)
        return (1 + al * A, -2 * c, 1 - al * A), (1 + al / A, -2 * c, 1 - al / A)
    raise ValueError(kind)


def rbj_resp(stage, f, sr):
    """Complex response of one biquad stage (kind, f0, q[, gain]) at frequencies f (broadcasts)."""
    b, a = rbj(stage[0], stage[1], stage[2], sr, stage[3] if len(stage) > 3 else 0.0)
    z1 = np.exp(-1j * TAU * np.asarray(f, float) / sr)
    z2 = z1 * z1
    return (b[0] + b[1] * z1 + b[2] * z2) / (a[0] + a[1] * z1 + a[2] * z2)


def filt(x, sr, stages, circular=False):
    """Cascade of biquads. circular=True filters x as one period of an endless loop."""
    n = len(x)
    N = n if circular else 1 << int(math.ceil(math.log2(n + ns(0.25, sr))))
    X = np.fft.rfft(x, N)
    f = np.fft.rfftfreq(N, 1.0 / sr)
    H = np.ones(len(f), complex)
    for st in stages:
        H *= rbj_resp(st, f, sr)
    return np.fft.irfft(X * H, N)[:n]


def stft_filter(x, sr, gain_fn, nfft=1024, hop=256):
    """Time-varying filter: gain_fn(t[frames,1], f[1,bins]) -> magnitude gains."""
    n = len(x)
    win = np.sin(np.pi * (np.arange(nfft) + 0.5) / nfft)
    pad = nfft
    xp = np.concatenate([np.zeros(pad), x, np.zeros(pad + nfft)])
    nfr = (len(xp) - nfft) // hop + 1
    idx = hop * np.arange(nfr)[:, None] + np.arange(nfft)[None, :]
    F = np.fft.rfft(xp[idx] * win, axis=1)
    tc = (hop * np.arange(nfr) + nfft / 2 - pad) / sr
    fr = np.fft.rfftfreq(nfft, 1.0 / sr)
    G = gain_fn(tc[:, None], fr[None, :])
    Y = np.fft.irfft(F * G, nfft, axis=1) * win
    k = nfft // hop
    out = np.zeros(hop * (nfr + k))
    for j in range(k):
        seg = Y[:, j * hop:(j + 1) * hop].reshape(-1)
        out[j * hop:j * hop + len(seg)] += seg
    return out[pad:pad + n] / (k / 2.0)


def bp_gain(fc, q):
    return lambda t, f, sr: np.abs(rbj_resp(('bp', fc(t) if callable(fc) else fc, q), f, sr))


def _comb(x, D, g):
    y = x.copy()
    n = len(y)
    for i in range(D, n, D):
        L = min(D, n - i)
        y[i:i + L] += g * y[i - D:i - D + L]
    return y


def _allpass(x, D, g):
    n = len(x)
    y = -g * x
    y[D:] += x[:-D]
    for i in range(D, n, D):
        L = min(D, n - i)
        y[i:i + L] += g * y[i - D:i - D + L]
    return y


def reverb(x, sr, size=1.0, fb=0.78, mix=0.3, tail=0.8, damp=4500.0):
    """Small Schroeder reverb (4 feedback combs + 2 allpasses), vectorised block-wise."""
    xp = np.concatenate([x, np.zeros(ns(tail, sr))])
    wet = np.zeros_like(xp)
    for ms in (29.7, 37.1, 41.1, 43.7):
        wet += _comb(xp, ns(ms * size / 1000.0, sr), fb)
    wet = _allpass(wet, ns(0.005 * size, sr), 0.7)
    wet = _allpass(wet, ns(0.0017 * size, sr), 0.7)
    wet = filt(wet, sr, [('lp', damp, 0.7)])
    return xp + mix * 0.25 * wet


def echo(x, sr, delay, fb=0.35, taps=3, mix=0.3):
    D = ns(delay, sr)
    n = len(x)
    out = np.concatenate([x, np.zeros(D * taps)])
    g = mix
    for k in range(1, taps + 1):
        out[k * D:k * D + n] += g * x
        g *= fb
    return out


def finish(x, sr, peak_db=-3.0, hp=35.0, soft=0.6, fi=0.002, fo=0.012, max_len=None, min_len=None,
           trim_db=-50.0):
    """DC/rumble removal, tail trim, gentle soft-clip, fades, peak normalisation."""
    x = filt(np.asarray(x, float), sr, [('hp', hp, 0.707)])
    a = np.abs(x)
    pk = a.max()
    if pk < 1e-9:
        raise RuntimeError('silent render')
    nz = np.nonzero(a > pk * db(trim_db))[0]
    x = x[:min(len(x), nz[-1] + ns(0.02, sr))]
    if max_len and len(x) > ns(max_len, sr):
        x = x[:ns(max_len, sr)]
        fo = max(fo, 0.12)
    x = x / pk
    if soft > 0:
        x = np.tanh(x * (1.0 + soft)) / np.tanh(1.0 + soft)
    x = fade(x, sr, fi, fo)
    w = np.sin(np.pi * (np.arange(len(x)) + 0.5) / len(x)) ** 2
    x = x - w * (x.sum() / w.sum())  # remove residual DC (the soft clip skews asymmetric waves)
    if min_len and len(x) < ns(min_len, sr):
        x = np.concatenate([x, np.zeros(ns(min_len, sr) - len(x))])
    x = x * (db(peak_db) / np.abs(x).max())
    return x.astype(np.float32)


# =============================================================================================
# CRIES
# =============================================================================================
VOWELS = {
    'a': (800, 1250, 2600), 'o': (520, 900, 2450), 'u': (340, 760, 2300), 'e': (480, 1850, 2550),
    'i': (300, 2250, 2950), 'ae': (680, 1650, 2450), 'er': (500, 1350, 1750), 'aw': (650, 1000, 2500),
}
VOWEL_PAIRS = [('a', 'o'), ('i', 'a'), ('u', 'a'), ('e', 'o'), ('a', 'u'), ('o', 'u'), ('i', 'u'),
               ('ae', 'a'), ('er', 'a'), ('a', 'a'), ('o', 'o'), ('u', 'i'), ('aw', 'u'), ('e', 'i')]
CONTOURS = {
    'rise': [-4, 3], 'fall': [4, -5], 'arch': [-3, 5, -4], 'dip': [3, -3, 2], 'flat': [0, 1, 0],
    'yip': [7, 1, -3], 'swoop': [-6, 4, 2], 'wail': [0, 5, 4, -5], 'hop': [0, 6, 1, 4], 'sigh': [3, 0, -7],
}
RHYTHMS = {
    1: [[1.0]],
    2: [[0.35, 0.65], [0.5, 0.5], [0.62, 0.38], [0.25, 0.75]],
    3: [[0.25, 0.25, 0.5], [0.2, 0.45, 0.35], [0.34, 0.33, 0.33], [0.4, 0.2, 0.4]],
    4: [[0.2, 0.2, 0.2, 0.4], [0.3, 0.15, 0.15, 0.4], [0.25, 0.25, 0.25, 0.25]],
    5: [[0.16, 0.16, 0.16, 0.16, 0.36], [0.2] * 5],
    6: [[0.14, 0.14, 0.14, 0.14, 0.14, 0.3]],
}
# timbre per primary type
TYPE_T = {
    'beast':  dict(tilt=1.25, sub=0.12, breath=0.10, vib=(5.5, 0.12), jitter=0.25, form=1.0, pm=1.0, att=0.012, layers=['bark']),
    'flame':  dict(tilt=1.0, sub=0.10, breath=0.22, vib=(7.0, 0.20), jitter=0.35, form=0.8, pm=1.0, att=0.015, layers=['crackle', 'flare']),
    'aqua':   dict(tilt=1.8, sub=0.0, breath=0.05, vib=(7.5, 0.45), am=(21, 0.30), jitter=0.1, form=0.7, pm=1.05, att=0.02, layers=['bubbles']),
    'leaf':   dict(tilt=2.6, sub=0.0, breath=0.16, vib=(5.0, 0.25), jitter=0.05, form=0.35, pm=1.1, att=0.03, layers=['whistle', 'rustle']),
    'volt':   dict(tilt=1.0, sub=0.0, odd=True, breath=0.04, vib=(9.0, 0.15), am=(48, 0.25), jitter=0.1, form=0.5, pm=1.08, att=0.006, layers=['zaps']),
    'frost':  dict(tilt=2.2, sub=0.0, breath=0.08, vib=(6.0, 0.12), jitter=0.03, form=0.4, pm=1.15, att=0.01, layers=['bells']),
    'terra':  dict(tilt=1.35, sub=0.45, breath=0.15, vib=(4.0, 0.10), jitter=0.45, form=0.9, pm=0.82, att=0.02, layers=['rumble']),
    'gale':   dict(tilt=2.8, sub=0.0, breath=0.32, vib=(5.0, 0.30), jitter=0.05, form=0.3, pm=1.1, att=0.04, layers=['whoosh', 'whistle']),
    'brawl':  dict(tilt=1.1, sub=0.25, breath=0.15, vib=(5.0, 0.08), jitter=0.3, form=1.0, pm=0.85, att=0.004, punch=True, layers=['thump']),
    'toxic':  dict(tilt=1.3, sub=0.15, breath=0.10, vib=(3.0, 0.35), am=(13, 0.35), jitter=0.2, form=1.0, pm=0.95, att=0.02, wah=(6.5, 0.45), detune=0.03, layers=['gurgle']),
    'metal':  dict(tilt=1.4, sub=0.0, breath=0.03, vib=(6.0, 0.08), jitter=0.0, form=0.6, pm=0.95, att=0.005, robot=0.35, layers=['clang']),
    'shade':  dict(tilt=1.2, sub=0.40, breath=0.20, vib=(4.0, 0.20), jitter=0.4, form=0.9, pm=0.85, att=0.03, reverse=0.65, layers=['shadow']),
    'lumen':  dict(tilt=2.2, sub=0.0, breath=0.05, vib=(6.5, 0.15), jitter=0.03, form=0.4, pm=1.2, att=0.015, layers=['chimes']),
    'spirit': dict(tilt=2.0, sub=0.0, breath=0.20, vib=(4.5, 0.9), jitter=0.0, form=0.5, pm=1.0, att=0.09, detune=0.012, echo=True, layers=['wisp']),
    'swarm':  dict(tilt=0.9, sub=0.0, breath=0.08, vib=(8.0, 0.10), am=(88, 0.6), jitter=0.1, form=0.6, pm=1.15, att=0.008, layers=['buzz']),
    'wyrm':   dict(tilt=1.0, sub=0.40, breath=0.30, vib=(5.0, 0.12), jitter=0.35, form=1.0, pm=0.8, att=0.025, layers=['roar']),
}
PLAN_T = {
    'quad':    dict(pm=1.0, len=1.0, syl=0),
    'biped':   dict(pm=0.95, len=1.05, syl=0, form=0.15),
    'bird':    dict(pm=1.5, len=0.75, syl=2, tilt=0.6, chirp=True),
    'serpent': dict(pm=0.9, len=1.1, syl=-1, layers=['hiss']),
    'fish':    dict(pm=1.1, len=0.9, syl=0, tilt=0.6, bloop=True, layers=['bubbles']),
    'blob':    dict(pm=1.2, len=0.85, syl=0, tilt=0.5, boing=True),
    'insect':  dict(pm=1.3, len=0.9, syl=1, am=(70, 0.45), layers=['clicks']),
    'dragon':  dict(pm=0.75, len=1.2, syl=0, sub=0.2, breath=0.12, layers=['roar']),
    'floater': dict(pm=1.0, len=1.2, syl=-1, att=0.12, vibx=2.0, breath=0.12, echo=True, layers=['wisp']),
    'golem':   dict(pm=0.62, len=1.15, syl=-1, att=0.04, sub=0.2, layers=['rumble', 'grind']),
}
EYES_T = {
    'cute': dict(pm=1.1, expr=1.25, bias=1.0),
    'fierce': dict(pm=0.9, expr=0.85, bias=-1.0, sub=0.1, tilt=-0.2),
    'sleepy': dict(pm=0.92, expr=0.5, bias=-1.5, len=1.2, att=0.04, vibr=0.6),
    'bead': dict(pm=1.08, len=0.9),
    'visor': dict(robot=0.5),
    'compound': dict(am=(60, 0.3)),
    'round': {},
}
MOUTH_T = {
    'fang': dict(sub=0.12, breath=0.04, pm=0.95), 'tusks': dict(sub=0.15, pm=0.92),
    'beak': dict(tilt=0.3, pm=1.05), 'w': dict(vowel='u', pm=1.05), 'smile': dict(vowel='o'),
    'open': dict(vowel='a'), 'mandibles': dict(layers=['clicks']), 'neutral': {},
}


def _contour(points, u):
    p = np.asarray(points, float)
    m = len(p) - 1
    x = np.clip(u, 0.0, 1.0) * m
    i = np.minimum(x.astype(int), m - 1)
    fr = x - i
    fr = 0.5 - 0.5 * np.cos(np.pi * fr)
    return p[i] * (1.0 - fr) + p[i + 1] * fr


def formant_gain(fk, Fs, sr, gains=(1.0, 0.55, 0.28), floor=0.05):
    """Parallel formant bank (sum of RBJ band-pass magnitudes) evaluated at frequencies fk."""
    g = floor
    for F, gi in zip(Fs, gains):
        q = F / (90.0 + 0.06 * F)
        g = g + gi * np.abs(rbj_resp(('bp', F, q), fk, sr))
    return g


def harm_voice(f, sr, r, tilt=1.2, odd=False, sub=0.0, vowel_fn=None, form=1.0, kmax=40, ctl=32):
    """Additive harmonic voice with time-varying formant filtering (amplitudes at control rate)."""
    n = len(f)
    base = f * 0.5 if sub > 0 else f
    kk = 2 if sub > 0 else 1
    K = int(min(kmax * kk, max(2, math.ceil(0.45 * sr / max(base.min(), 20.0)))))
    ks = np.arange(1, K + 1)
    hk = ks / kk
    w = np.where(np.abs(hk - np.round(hk)) > 0.01, sub, 1.0)
    if odd:
        w = w * np.where((np.abs(hk - np.round(hk)) < 0.01) & (np.round(hk) % 2 == 0), 0.1, 1.0)
    w = w * np.maximum(hk, 1.0) ** (-tilt)
    ci = np.arange(0, n, ctl)
    if ci[-1] != n - 1:
        ci = np.append(ci, n - 1)
    fk = ks[:, None] * base[ci][None, :]
    A = w[:, None] * np.ones_like(fk)
    if vowel_fn is not None and form > 0:
        G = formant_gain(fk, vowel_fn(ci / sr), sr)
        A = A * ((1.0 - form) + form * 1.6 * G)
    A *= np.clip((0.45 * sr - fk) / (0.05 * sr), 0.0, 1.0)
    ph = osc_phase(base, sr)
    t = np.arange(n)
    out = np.zeros(n)
    phis = r.uniform(0, 1, K)
    for i in range(K):
        row = A[i]
        if row.max() < 2e-4:
            continue
        out += np.interp(t, ci, row) * np.sin(TAU * (ks[i] * ph + phis[i]))
    return out


def osc_phase(f, sr):
    ph = np.empty(len(f))
    ph[0] = 0.0
    np.cumsum(f[:-1], out=ph[1:])
    return ph / sr


def _envx(C, decay):
    """Overall cry envelope, optionally with a decaying hold (for layers that linger)."""
    e = C['env']
    if decay <= 0:
        return e
    sr = C['sr']
    k = np.exp(-np.arange(ns(decay * 5, sr)) / (decay * sr))
    y = fftconv(e, k)[:len(e)] / (decay * sr)
    return np.maximum(e, np.minimum(y, 1.0))


def _ly_crackle(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    imp = np.where(r.random(n) < 110.0 / sr, r.uniform(-1, 1, n), 0.0)
    k = ns(0.004, sr)
    y = fftconv(imp, r.uniform(-1, 1, k) * np.exp(-np.arange(k) / (k / 5.0)))[:n]
    y = filt(y, sr, [('hp', 1800, 0.7)])
    return lv * 0.6 * nrm(y) * _envx(C, 0.05)


def _ly_flare(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    y = filt(white(n, r), sr, [('bp', 1100 * C['fs'], 0.9)])
    return lv * 0.35 * nrm(y) * _envx(C, 0.03)


def _ly_bubbles(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    y = np.zeros(n)
    for _ in range(int(C['D'] * 11) + 2):
        L = r.uniform(0.025, 0.06)
        m = ns(L, sr)
        t = tt(m, sr)
        f = r.uniform(300, 1000) * C['fs'] * (1.0 + 1.5 * (t / L) ** 1.3)
        _put(y, osc('sine', f, sr) * env_ad(m, sr, 0.002, L / 2.5) * r.uniform(0.4, 1.0), r.uniform(0, C['D']), sr)
    return lv * 0.4 * nrm(y)


def _ly_whistle(C, lv):
    k = clamp(round(2200.0 / max(C['f0'], 1.0)), 1, 8)
    return lv * 0.22 * osc('sine', C['f'] * k, C['sr']) * _envx(C, 0.0)


def _ly_rustle(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    y = filt(white(n, r), sr, [('hp', 3500, 0.7)])
    am = np.abs(smooth_noise(n, 30, sr, r))
    return lv * 0.25 * nrm(y * am) * _envx(C, 0.03)


def _ly_zaps(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    y = np.zeros(n)
    starts = [o[0] for o in C['onsets']] + list(r.uniform(0, C['D'], 2))
    for s in starts:
        L = r.uniform(0.04, 0.09)
        m = ns(L, sr)
        t = tt(m, sr)
        f = r.uniform(2400, 4000) * r.uniform(0.08, 0.15) ** (t / L)
        z = 0.7 * osc('pulse', f, sr, duty=0.3) + 0.3 * white(m, r)
        _put(y, z * np.exp(-t / (L / 3.0)) * r.uniform(0.6, 1.0), s, sr)
    return lv * 0.4 * nrm(y)


def _bellp(f, m, sr, r, dec, parts=((1.0, 1.0, 1.0), (2.76, 0.4, 0.5), (5.4, 0.22, 0.27), (8.93, 0.1, 0.15))):
    t = tt(m, sr)
    y = np.zeros(m)
    for ratio, a, dk in parts:
        if f * ratio < 0.45 * sr:
            y += a * np.sin(TAU * f * ratio * t + r.uniform(0, TAU)) * np.exp(-t / (dec * dk))
    return y * np.clip(t / 0.0015, 0, 1)


def _ly_bells(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    y = np.zeros(n)
    base = clamp(C['f0'] * 2 * r.choice([1.0, 1.5, 2.0]), 900, 3800)
    times = [C['onsets'][0][0], C['onsets'][-1][0] + C['onsets'][-1][1] * 0.6]
    for i, s in enumerate(times):
        _put(y, _bellp(base * (1.0 if i == 0 else 1.335), ns(0.6, sr), sr, r, 0.45), s, sr, 1.0 - 0.3 * i)
    return lv * 0.4 * nrm(y)


def _ly_rumble(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    y = filt(white(n, r), sr, [('lp', 140, 0.7), ('lp', 140, 0.7)])
    return lv * 0.6 * nrm(y) * _envx(C, 0.08)


def _ly_grind(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    imp = np.where(r.random(n) < 260.0 / sr, r.uniform(-1, 1, n), 0.0)
    k = ns(0.006, sr)
    y = fftconv(imp, r.uniform(-1, 1, k) * np.exp(-np.arange(k) / (k / 4.0)))[:n]
    y = filt(y, sr, [('lp', 1400, 0.7), ('hp', 200, 0.7)])
    return lv * 0.3 * nrm(y) * _envx(C, 0.05)


def _ly_whoosh(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    e = _envx(C, 0.05)
    tl = tt(n, sr)
    y = stft_filter(white(n, r), sr, lambda t, f: np.abs(rbj_resp(('bp', 600 + 2600 * np.interp(t, tl, e), 1.3), f, sr)))
    return lv * 0.45 * nrm(y) * e


def _ly_thump(C, lv):
    n, sr = C['n'], C['sr']
    y = np.zeros(n)
    for s, d, fm in C['onsets']:
        m = ns(0.25, sr)
        t = tt(m, sr)
        _put(y, osc('sine', 45 + 100 * np.exp(-t / 0.03), sr) * np.exp(-t / 0.07), s, sr)
    return lv * 0.55 * nrm(y)


def _ly_gurgle(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    y = filt(white(n, r), sr, [('lp', 700, 1.0)])
    rate = 14.0 + 5.0 * smooth_noise(n, 6, sr, r)
    am = 0.5 + 0.5 * np.tanh(4.0 * np.sin(TAU * osc_phase(rate, sr)))
    return lv * 0.4 * nrm(y * am) * _envx(C, 0.04)


def _ly_clang(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    y = np.zeros(n)
    for s, d, fm in C['onsets'][:3]:
        m = ns(0.6, sr)
        t = tt(m, sr)
        fc = clamp(fm * r.choice([1.5, 2.0, 3.0]), 300, 2600)
        idx = 4.0 * np.exp(-t / 0.08) + 0.5
        _put(y, np.sin(TAU * fc * t + idx * np.sin(TAU * fc * 1.41 * t)) * np.exp(-t / 0.28), s, sr)
    return lv * 0.45 * nrm(y)


def _ly_shadow(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    y = filt(white(n, r), sr, [('lp', 450, 0.8)])
    t = tt(n, sr)
    D = C['D']
    e = np.clip(t / D, 0, 1) ** 2.5 * np.where(t < D, 1.0, np.exp(-(t - D) / 0.05))
    return lv * 0.4 * nrm(y) * e


def _ly_chimes(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    y = np.zeros(n)
    base = clamp(C['f0'] * 4, 1500, 3000)
    cnt = int(4 + 4 * C['D'])
    times = np.sort(r.uniform(0, C['D'], cnt))
    for i, s in enumerate(times):
        f = base * 2 ** (r.choice([0, 2, 4, 7, 9, 12, 14]) / 12.0)
        if f > 0.42 * sr:
            f /= 2
        m = ns(0.5, sr)
        t = tt(m, sr)
        dk = r.uniform(0.1, 0.25)
        ping = (np.sin(TAU * f * t) + 0.25 * np.sin(TAU * 2 * f * t) * (2 * f < 0.45 * sr)) * np.exp(-t / dk)
        _put(y, ping * np.clip(t / 0.002, 0, 1) * r.uniform(0.5, 1.0), s, sr)
    return lv * 0.3 * nrm(y)


def _ly_wisp(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    y = filt(white(n, r), sr, [('bp', clamp(C['f0'] * 3, 1200, 5000), 4.0)])
    trem = 0.6 + 0.4 * np.sin(TAU * 3.0 * tt(n, sr))
    return lv * 0.3 * nrm(y) * trem * _envx(C, 0.15)


def _ly_buzz(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    y = filt(white(n, r), sr, [('bp', 3800, 1.5)]) * (0.5 + 0.5 * np.sin(TAU * 140 * tt(n, sr))) ** 2
    return lv * 0.22 * nrm(y) * _envx(C, 0.01)


def _ly_roar(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    fs = C['fs']
    Fs = [700 * fs, 1150 * fs, 2500 * fs]
    y = stft_filter(white(n, r), sr, lambda t, f: formant_gain(f, Fs, sr) * (f / 500.0 + 1.0) ** -0.6)
    return lv * 0.45 * nrm(y) * _envx(C, 0.03)


def _ly_bark(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    y = np.zeros(n)
    for s, d, fm in C['onsets']:
        m = ns(0.05, sr)
        t = tt(m, sr)
        _put(y, filt(white(m, r), sr, [('bp', 1400 * C['fs'], 1.2)]) * np.exp(-t / 0.012), s, sr)
    return lv * 0.4 * nrm(y)


def _ly_hiss(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    y = filt(white(n, r), sr, [('hp', 4500, 0.7)])
    t = tt(n, sr)
    D = C['D']
    e = np.exp(-t / 0.08) * np.clip(t / 0.02, 0, 1) + np.clip((t - D + 0.15) / 0.15, 0, 1) * np.exp(-np.maximum(t - D, 0) / 0.1)
    return lv * 0.28 * nrm(y) * e


def _ly_clicks(C, lv):
    n, sr, r = C['n'], C['sr'], C['r']
    y = np.zeros(n)
    for _ in range(r.integers(1, 3)):
        s0 = r.uniform(0, max(0.01, C['D'] - 0.2))
        for k in range(int(r.integers(5, 9))):
            m = ns(0.01, sr)
            t = tt(m, sr)
            _put(y, white(m, r) * np.exp(-t / 0.0012), s0 + k / 28.0, sr, r.uniform(0.5, 1))
    y = filt(y, sr, [('hp', 3000, 0.7)])
    return lv * 0.35 * nrm(y)


LAYERS = {
    'crackle': _ly_crackle, 'flare': _ly_flare, 'bubbles': _ly_bubbles, 'whistle': _ly_whistle,
    'rustle': _ly_rustle, 'zaps': _ly_zaps, 'bells': _ly_bells, 'rumble': _ly_rumble, 'grind': _ly_grind,
    'whoosh': _ly_whoosh, 'thump': _ly_thump, 'gurgle': _ly_gurgle, 'clang': _ly_clang, 'shadow': _ly_shadow,
    'chimes': _ly_chimes, 'wisp': _ly_wisp, 'buzz': _ly_buzz, 'roar': _ly_roar, 'bark': _ly_bark,
    'hiss': _ly_hiss, 'clicks': _ly_clicks,
}


def synth_cry(p, sr=SR_CRY):
    key, fam = p['key'], p['family']
    rf = rng_of('cryfam', fam)   # family character (shared by the evolution line)
    rk = rng_of('cry', key)      # individual details
    types = p['types']
    T = dict(TYPE_T[types[0]])
    layers2 = []
    if len(types) > 1 and types[1] != types[0]:
        T2 = TYPE_T[types[1]]
        for k in ('tilt', 'sub', 'breath', 'jitter', 'form', 'pm', 'att'):
            T[k] = 0.75 * T[k] + 0.25 * T2[k]
        layers2 = T2['layers'][:1]
    P = PLAN_T.get(p['plan'], PLAN_T['quad'])
    E = EYES_T.get(p['eyes'], {})
    M = MOUTH_T.get(p['mouth'], {})
    stage = int(clamp(p['stage'], 1, 3))
    h = clamp(p['height'], 0.2, 5.0)
    legend = p['rarity'] in ('legendary', 'mythic')
    mythic = p['rarity'] == 'mythic'

    tilt = T['tilt'] + P.get('tilt', 0) + E.get('tilt', 0) + M.get('tilt', 0) + rf.uniform(-0.25, 0.25)
    sub = min(0.75, T['sub'] + P.get('sub', 0) + E.get('sub', 0) + M.get('sub', 0) + 0.1 * (stage - 1) + (0.15 if legend else 0))
    breath = T['breath'] + P.get('breath', 0) + M.get('breath', 0)
    form = clamp(T['form'] + P.get('form', 0), 0.0, 1.0)
    att = max(T['att'], P.get('att', 0), E.get('att', 0))
    vib_rate = T['vib'][0] * E.get('vibr', 1.0)
    vib_depth = T['vib'][1] * P.get('vibx', 1.0)
    am = T.get('am') or P.get('am') or E.get('am')
    robot = max(T.get('robot', 0), E.get('robot', 0))
    f0 = 1150.0 * (h / 0.3) ** -0.8 * T['pm'] * P['pm'] * E.get('pm', 1) * M.get('pm', 1)
    f0 *= 2 ** (rf.uniform(-2.5, 2.5) / 12) * 2 ** (rk.uniform(-0.8, 0.8) / 12)
    f0 = clamp(f0, 55.0, 1500.0)
    fs = clamp(h ** -0.22, 0.7, 1.45) * rf.uniform(0.92, 1.08)

    # ---- syllable plan (family-shared rhythm/contours/vowels, deepened by stage) -------------
    n_base = int(rf.choice([1, 2, 2, 2, 3, 3, 4]))
    nsyl = n_base + P['syl'] + (1 if (stage == 3 and rk.random() < 0.4) else 0)
    if legend:
        nsyl = int(clamp(nsyl, 2, 3))
    nsyl = int(clamp(nsyl, 1, 6))
    D = (0.42 + 0.2 * (stage - 1) + 0.1 * math.log2(h / 0.4 + 1)) * rf.uniform(0.85, 1.15) * P['len'] * E.get('len', 1)
    D = clamp(D, 0.36, 1.3)
    if legend:
        D = rk.uniform(1.3, 1.6)
    rh = RHYTHMS[nsyl][int(rf.integers(len(RHYTHMS[nsyl])))]
    glo, ghi = (0.015, 0.04) if P.get('chirp') else (0.03, 0.08)
    gaps = [rf.uniform(glo, ghi) for _ in range(nsyl - 1)]
    voiced = max(0.2, D - sum(gaps))
    durs = [max(0.05, voiced * w) for w in rh]
    names = list(CONTOURS)
    fam_contours = [names[i] for i in rf.integers(len(names), size=6)]
    fam_vowels = [VOWEL_PAIRS[i] for i in rf.integers(len(VOWEL_PAIRS), size=6)]
    expr = rf.uniform(0.7, 1.3) * E.get('expr', 1.0) * (1.0 + 0.1 * (stage - 1))
    bias = E.get('bias', 0.0)
    wah = T.get('wah')
    det = T.get('detune', 0.0)

    tail = 1.2
    N = ns(D + tail, sr)
    voice = np.zeros(N)
    envb = np.zeros(N)
    fbuf = np.zeros(N)
    onsets = []
    pos = 0.01
    for i in range(nsyl):
        d = durs[i]
        n = ns(d, sr)
        t = tt(n, sr)
        u = t / d
        st = _contour(np.array(CONTOURS[fam_contours[i]]) * expr, u) + bias * u
        if i == 0 and nsyl > 1:
            st += 1.0
        if i == nsyl - 1 and nsyl > 1:
            st -= 1.5 * u
        st += rk.normal(0, 0.6)
        if P.get('chirp'):
            st = st * 1.6 + rk.choice([-1, 1]) * 7 * np.exp(-t / 0.025)
        if P.get('bloop'):
            st += -9.0 * np.exp(-t / 0.05)
        if P.get('boing'):
            st += 5.0 * np.exp(-t / 0.09) * np.sin(TAU * 13 * t)
        if robot:
            st = np.round(st)
        st += vib_depth * np.sin(TAU * vib_rate * t + rk.uniform(0, TAU)) * np.clip(t / 0.12, 0, 1)
        if T['jitter'] > 0:
            st += smooth_noise(n, 25, sr, rk, T['jitter'])
        f = f0 * 2.0 ** (st / 12.0)
        # amplitude envelope
        rel = min(0.08, d * 0.35)
        if T.get('punch'):
            env = np.clip(t / 0.004, 0, 1) * (0.55 + 0.45 * np.exp(-t / 0.06))
        else:
            env = (0.5 - 0.5 * np.cos(np.pi * np.clip(t / att, 0, 1))) * (1.0 - 0.25 * u)
        env *= np.cos(0.5 * np.pi * np.clip((t - (d - rel)) / rel, 0, 1)) ** 2
        env *= 1.0 + 0.08 * smooth_noise(n, 18, sr, rk)
        v0, v1 = fam_vowels[i]
        if M.get('vowel') and rk.random() < 0.5:
            v1 = M['vowel']
        F0s = np.array(VOWELS[v0]) * fs
        F1s = np.array(VOWELS[v1]) * fs

        def vowel_fn(tc, F0s=F0s, F1s=F1s, d=d):
            w = 0.5 - 0.5 * np.cos(np.pi * np.clip(tc / d, 0, 1))
            out = [F0s[j] * (1 - w) + F1s[j] * w for j in range(3)]
            if wah:
                mod = 2.0 ** (wah[1] * np.sin(TAU * wah[0] * tc))
                out = [o * mod for o in out]
            return out

        v = harm_voice(f, sr, rk, tilt, T.get('odd', False), sub, vowel_fn, form)
        if det:
            v += 0.6 * harm_voice(f * (1 + det), sr, rk, tilt + 0.3, False, 0.0, vowel_fn, form)
        if am:
            rate = am[0] * (1.0 + 0.08 * smooth_noise(n, 5, sr, rk))
            v *= 1.0 - am[1] * (0.5 + 0.5 * np.sin(TAU * osc_phase(rate, sr)))
        if P.get('chirp') and rk.random() < 0.3:
            v *= 0.6 + 0.4 * np.sin(TAU * 32 * t)
        if robot:
            v = (1 - robot) * v + robot * v * np.sin(TAU * rk.uniform(70, 110) * t)
        v = nrm(v)
        if breath > 0:
            b = stft_filter(white(n, rk), sr, lambda tc, fr: formant_gain(fr, vowel_fn(tc), sr) * (fr / 800.0 + 1.0) ** -0.5)
            v = v + 1.4 * breath * nrm(b)
        syl = v * env
        if T.get('reverse') and rk.random() < T['reverse']:
            syl = syl[::-1]
            env = env[::-1]
        _put(voice, syl, pos, sr)
        i0 = int(round(pos * sr))
        L = min(n, N - i0)
        envb[i0:i0 + L] = np.maximum(envb[i0:i0 + L], np.abs(env[:L]))
        fbuf[i0:i0 + L] = f[:L]
        onsets.append((pos, d, float(np.mean(f))))
        pos += d + (gaps[i] if i < nsyl - 1 else 0)

    x = nrm(voice)
    C = dict(n=N, sr=sr, r=rk, onsets=onsets, env=np.minimum(envb, 1.0), f=fbuf, f0=f0, fs=fs, D=pos)
    lay = [(nm, 1.0) for nm in T['layers']] + [(nm, 0.5) for nm in layers2]
    lay += [(nm, 0.7) for nm in P.get('layers', [])] + [(nm, 0.5) for nm in M.get('layers', [])]
    if mythic:
        lay.append(('chimes', 0.6))
    elif legend:
        lay.append(('roar', 0.4))
    seen = set()
    for nm, lv in lay:
        if nm in seen:
            continue
        seen.add(nm)
        x = x + LAYERS[nm](C, lv)
    if legend:
        x = x + 0.3 * osc('sine', fbuf * 0.5, sr) * C['env']
        if mythic:
            x = x + 0.12 * osc('sine', fbuf * 2.0, sr) * C['env']
    if T.get('echo') or P.get('echo'):
        x = echo(x, sr, rf.uniform(0.11, 0.16), 0.35, 3, 0.3)[:N]
    if legend:
        x = reverb(x, sr, size=1.3, fb=0.78, mix=0.45, tail=0.8)
        return finish(x, sr, -3.0, max_len=2.3, min_len=0.4, trim_db=-42.0)
    if stage == 3:
        x = reverb(x, sr, size=0.8, fb=0.7, mix=0.15, tail=0.25)
    return finish(x, sr, -3.0, max_len=1.6, min_len=0.4)


# =============================================================================================
# music engine (tiny step sequencer)
# =============================================================================================
CHORD_Q = {'': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 7, 10), 'm7': (0, 3, 7, 10), 'maj7': (0, 4, 7, 11),
           'dim': (0, 3, 6), 'dim7': (0, 3, 6, 9), 'aug': (0, 4, 8), 'sus4': (0, 5, 7), 'sus2': (0, 2, 7),
           '5': (0, 7), 'm7b5': (0, 3, 6, 10)}


def parse_chord(sym):
    m = re.fullmatch(r'([A-G][#b]?)(.*)', sym)
    return note_midi(m.group(1) + '4') % 12, CHORD_Q[m.group(2)]


def parse_chords(s, bars, spb=16):
    parts = [p.split() for p in s.split('|')]
    if len(parts) != bars:
        raise ValueError(f'chords {s!r}: {len(parts)} bars, expected {bars}')
    out = []
    for syms in parts:
        L = spb // len(syms)
        for i, sym in enumerate(syms):
            out += [parse_chord(sym)] * (L if i < len(syms) - 1 else spb - L * (len(syms) - 1))
    return out


def parse_line(s, bars, spb=16):
    """'E5:4 G5:2 r:2 ~:2 | ...' -> [[start_step, dur_steps, midi], ...] ('|' asserts bar lines)."""
    ev, pos, last = [], 0, 2
    for tok in s.split():
        if tok == '|':
            if pos % spb:
                raise ValueError(f'bar line at step {pos} in {s!r}')
            continue
        name, _, d = tok.partition(':')
        dur = int(d) if d else last
        last = dur
        if name == '~':
            ev[-1][1] += dur
        elif name not in ('r', '-'):
            ev.append([pos, dur, note_midi(name)])
        pos += dur
    if pos != bars * spb:
        raise ValueError(f'line has {pos} steps, expected {bars * spb}: {s!r}')
    return ev


def synth_note(m, gate, sr, wave='pulse', duty=0.25, a=0.004, d=0.15, s=0.7, r=0.05, vib=None, pwm=None,
               t_abs=0.0, bend=None, hz=None):
    f0 = hz if hz is not None else midi_hz(m)
    ng, nr = ns(gate, sr), ns(r, sr)
    n = ng + nr
    t = tt(n, sr)
    semi = np.zeros(n)
    if vib is not None and gate > vib[2] + 0.04:
        semi += vib[1] * np.sin(TAU * vib[0] * np.maximum(t - vib[2], 0)) * np.clip((t - vib[2]) / 0.12, 0, 1)
    if bend is not None:
        semi += bend(t)
    du = duty if pwm is None else duty + pwm[1] * np.sin(TAU * pwm[0] * (t + t_abs))
    y = osc(wave, f0 * 2.0 ** (semi / 12.0), sr, n, du)
    e = s + (1.0 - s) * np.exp(-np.maximum(t - a, 0) / max(d, 1e-4))
    if a > 0:
        e = e * np.clip(t / a, 0, 1)
    e[ng:] = e[ng - 1] * (1.0 - np.arange(nr) / nr) ** 2
    return y * e


def drum_kit(sr, r):
    K = {}
    n = ns(0.32, sr)
    t = tt(n, sr)
    body = osc('sine', 46 + 125 * np.exp(-t / 0.028), sr) * np.exp(-t / 0.13)
    click = filt(white(n, r) * np.exp(-t / 0.0012), sr, [('lp', 4000, 0.7)])
    K['k'] = nrm(np.tanh(1.8 * (body + 0.35 * click)))
    n = ns(0.28, sr)
    t = tt(n, sr)
    nz = filt(sh_noise(n, 15000, sr, r), sr, [('hp', 1000, 0.7)]) * np.exp(-t / 0.075)
    tone = osc('tri', 190 * 2 ** (-t * 3), sr) * np.exp(-t / 0.045)
    K['s'] = nrm(0.85 * nrm(nz) + 0.45 * tone)
    seq = r.choice([-1.0, 1.0], 93)

    def metal(dur, dec, hp):
        m = ns(dur, sr)
        x = 0.55 * white(m, r) + 0.45 * np.resize(seq, m)
        return nrm(filt(x, sr, [('hp', hp, 0.7)]) * np.exp(-tt(m, sr) / dec))

    K['h'] = metal(0.08, 0.016, 7000)
    K['o'] = metal(0.4, 0.11, 6500)
    K['c'] = metal(1.6, 0.45, 3500)
    for nm, f1, f2 in (('th', 180, 120), ('tl', 120, 78)):
        n = ns(0.3, sr)
        t = tt(n, sr)
        K[nm] = nrm(osc('tri', f2 + (f1 - f2) * np.exp(-t / 0.05), sr) * np.exp(-t / 0.11))
    return K


DRUM_CH = {'k': [('k', 1.0)], 's': [('s', 0.8)], 'S': [('s', 1.0)], 'g': [('s', 0.3)],
           'x': [('k', 1.0), ('s', 0.85)], 't': [('th', 0.85)], 'T': [('tl', 0.9)],
           'c': [('k', 1.0), ('c', 0.8)], '.': []}
HATS = {'8': [(i, 0.7 if i % 4 == 0 else 0.5, 'h') for i in range(0, 16, 2)],
        '16': [(i, 0.6 if i % 2 == 0 else 0.33, 'h') for i in range(16)],
        '4': [(i, 0.5, 'h') for i in range(0, 16, 4)],
        'off': [(i, 0.45, 'o') for i in range(2, 16, 4)],
        'none': []}
BASS_PAT = {
    'drive':   'R.r.R.r.R.r.R.r.',
    'drive16': 'RRrRRRrRRRrRRRrR',
    'gallop':  'R.RRR.RRR.RRR.RR',
    'stabs':   'R.-.R.-.R.R.-.r.',
    'synco':   'R..R..r.R..R..5.',
    'walk':    'R...5...r...5...',
    'half':    'R.......5.......',
    'bounce':  'R.5.r.5.R.5.r.5.',
    'pump':    'R.RrR.RrR.RrR.Rr',
}
ARP_PAT = {'up': [0, 1, 2, 3], 'updown': [0, 1, 2, 3, 2, 1], 'broken': [0, 2, 1, 3], 'roll': [0, 1, 2, 1]}


def chord_tones(root, ivs, lo):
    b = lo + ((root - lo) % 12)
    tones = [b + iv for iv in ivs]
    if len(ivs) < 4:
        tones.append(b + 12)
    return tones


def render_song(name, song, sr=SR_MUS, stems=False):
    r = rng_of('music', name)
    step = 60.0 / song['bpm'] / 4.0
    spb = 16
    secs_ = song['sections']
    total = spb * sum(s['bars'] for s in secs_)
    N = int(round(total * step * sr))
    tail = ns(3.0, sr)
    tr = {k: np.zeros(N + tail) for k in ('lead', 'harm', 'bass', 'drums')}
    kit = drum_kit(sr, r)
    LS = dict(a=0.004, d=0.18, s=0.65, r=0.06, vib=(5.5, 0.2, 0.22), gate=0.9)
    LS.update(song.get('lead', {}))
    tp = song.get('transpose', 0)
    pos = 0
    for sec in secs_:
        bars = sec['bars']
        S = bars * spb
        chords = parse_chords(sec['chords'], bars, spb)
        lead = [(s, d, m + tp) for s, d, m in parse_line(sec['lead'], bars, spb)]
        duty, pwm = sec.get('duty', 0.25), sec.get('pwm')
        for s, d, m in lead:
            t0 = (pos + s) * step
            gate = d * step * (LS['gate'] if d > 1 else 0.8)
            _put(tr['lead'], synth_note(m, gate, sr, 'pulse', duty, LS['a'], LS['d'], LS['s'], LS['r'],
                                        LS['vib'], pwm, t0), t0, sr)
        # ---- harmony voice
        mode = sec.get('harm', 'arp')
        hv = []
        if mode in ('arp', 'arp8'):
            every = 1 if mode == 'arp' else 2
            pat = ARP_PAT[sec.get('arp', 'updown')]
            for st in range(0, S, every):
                root, ivs = chords[st]
                tones = chord_tones(root, ivs, sec.get('arp_lo', 57))
                hv.append((st, every, tones[pat[(st // every) % len(pat)] % len(tones)]))
        elif mode == 'third':
            for s, d, m in lead:
                root, ivs = chords[s]
                cand = [x for x in chord_tones(root, ivs, m - 12) + chord_tones(root, ivs, m - 24) if m - 9 <= x <= m - 3]
                hv.append((s, d, max(cand) if cand else m - 5))
        elif mode == 'octave':
            hv = [(s, d, m - 12) for s, d, m in lead]
        elif mode == 'octave_up':
            hv = [(s, d, m + 12) for s, d, m in lead]
        elif mode == 'pad':
            st = 0
            while st < S:
                e = st + 1
                while e < S and chords[e] == chords[st]:
                    e += 1
                root, ivs = chords[st]
                hv.append((st, e - st, chord_tones(root, ivs, 62)[1]))
                st = e
        HS = {'arp': (0.125, 0.002, 0.07, 0.35, 0.03, 0.55, None, 0.75),
              'arp8': (0.125, 0.002, 0.1, 0.4, 0.04, 0.6, None, 0.85),
              'third': (0.25, 0.004, 0.18, 0.6, 0.06, 0.6, (5.5, 0.15, 0.25), 0.9),
              'octave': (0.5, 0.004, 0.15, 0.6, 0.05, 0.6, None, 0.9),
              'octave_up': (0.125, 0.004, 0.15, 0.5, 0.05, 0.35, (5.5, 0.15, 0.25), 0.9),
              'pad': (0.5, 0.08, 0.5, 0.8, 0.15, 0.5, (4.5, 0.1, 0.3), 1.0),
              'none': (0.5, 0, 0, 0, 0, 0, None, 1)}[mode]
        for s, d, m in hv:
            t0 = (pos + s) * step
            _put(tr['harm'], synth_note(m, d * step * HS[7], sr, 'pulse', HS[0], HS[1], HS[2], HS[3], HS[4], HS[6]),
                 t0, sr, HS[5])
        # ---- bass (triangle)
        bpat = BASS_PAT[sec.get('bass', 'drive')]
        notes, cur = [], None
        for st in range(S):
            ch = bpat[st % 16]
            if ch == '.':
                if cur:
                    cur[1] += 1
                continue
            if ch == '-':
                cur = None
                continue
            root, ivs = chords[st]
            bm = 40 + ((root - 4) % 12)
            off = {'R': 0, 'r': 12, '5': 7, '3': ivs[1] if len(ivs) > 2 else 4,
                   '7': ivs[3] if len(ivs) > 3 else 10, 'o': -12}[ch]
            cur = [st, 1, bm + off]
            notes.append(cur)
        for s, d, m in notes:
            t0 = (pos + s) * step
            _put(tr['bass'], synth_note(m, d * step * (0.8 if d <= 2 else 0.92), sr, 'tri', 0.5, 0.002, 0.25, 0.85, 0.02),
                 t0, sr)
        # ---- drums
        dp = sec.get('drums', ['k...s...k.k.s...'])
        fill = sec.get('fill')
        hats = HATS[sec.get('hats', '8')]
        for b in range(bars):
            pat = fill if (fill and b == bars - 1) else dp[b % len(dp)]
            if len(pat) != 16:
                raise ValueError(f'drum pattern {pat!r}')
            if sec.get('crash') and b == 0:
                pat = 'c' + pat[1:]
            for i, ch in enumerate(pat):
                for hit, vel in DRUM_CH[ch]:
                    _put(tr['drums'], kit[hit], (pos + b * 16 + i) * step, sr, vel)
            for i, vel, hk in hats:
                if pat[i] != 'c':
                    _put(tr['drums'], kit[hk], (pos + b * 16 + i) * step, sr, vel * song.get('hat_vol', 1.0))
        pos += S
    # ---- wrap the tails around so the loop is seamless
    loop = {}
    for k, b in tr.items():
        x = b[:N].copy()
        x[:tail] += b[N:N + tail]
        loop[k] = x
    lead = loop['lead']
    if song.get('lead_lp'):
        lead = filt(lead, sr, [('lp', song['lead_lp'], 0.7)], circular=True)
    es, efb, emix = song.get('echo', (3, 0.3, 0.2))
    D = int(round(es * step * sr))
    e, g = np.zeros(N), emix
    for k in range(1, 4):
        e += g * np.roll(lead, k * D)
        g *= efb
    lead = lead + filt(e, sr, [('lp', 2600, 0.7)], circular=True)
    mx = song.get('mix', {})
    out = (mx.get('lead', 0.30) * lead + mx.get('harm', 0.13) * loop['harm'] + mx.get('bass', 0.34) * loop['bass']
           + mx.get('drums', 0.30) * loop['drums'])
    if stems:
        return dict(lead=mx.get('lead', 0.30) * lead, harm=mx.get('harm', 0.13) * loop['harm'],
                    bass=mx.get('bass', 0.34) * loop['bass'], drums=mx.get('drums', 0.30) * loop['drums'])
    out = filt(out, sr, [('hp', 28, 0.707)], circular=True)
    out = nrm(out)
    out = np.tanh(1.4 * out) / np.tanh(1.4)
    out -= out.mean()
    out *= db(-1.5) / np.abs(out).max()
    return out.astype(np.float32)


def _A(*bars):
    return ' | '.join(bars)


_WILD_A1 = ['E5:3 B4:3 E5:2 F#5:2 G5:4 F#5:2', 'E5:4 D5:2 C5:2 B4:4 G4:2 A4:2',
            'A4:3 D5:3 F#5:2 A5:4 G5:2 F#5:2', 'G5:4 F#5:2 E5:2 B4:8']
_TRN_A1 = ['D5:2 r:1 D5:1 F5:2 A5:2 G5:2 F5:2 E5:2 F5:2', 'D5:6 C5:2 Bb4:4 D5:4',
           'C5:2 r:1 C5:1 E5:2 G5:2 F5:2 E5:2 D5:2 E5:2', 'A5:4 F5:4 D5:8']
_GYM_A1 = ['G5:4 D5:2 G5:2 A5:2 Bb5:4 A5:2', 'G5:2 F5:2 Eb5:4 D5:2 Eb5:2 G5:4',
           'F5:4 C5:2 F5:2 G5:2 A5:4 G5:2', 'F#5:6 D5:2 A4:4 D5:4']
_CH_A1 = ['C6:6 G5:2 Eb5:4 G5:4', 'C6:4 D6:2 Eb6:2 D6:4 C6:2 Bb5:2', 'C6:6 Ab5:2 Eb5:4 Ab5:4',
          'Bb5:4 C6:2 D6:2 F6:4 D6:4']

SONGS = {
    # E minor, 160 bpm, 32 bars (48 s)
    'battle_wild': dict(bpm=160, mix=dict(lead=0.30, harm=0.13, bass=0.34, drums=0.30), echo=(3, 0.3, 0.2), sections=[
        dict(bars=2, chords='Em | B7', harm='octave', bass='stabs', duty=0.5, hats='8', crash=True,
             lead=_A('B4:2 E5:2 G5:2 B5:2 A5:2 G5:2 F#5:2 D#5:2', 'D#5:2 r:2 D#5:2 r:2 F#5:2 A5:2 B5:4'),
             drums=['k.k.s.k.k.k.s.k.'], fill='k.k.s.k.s.s.ssss'),
        dict(bars=8, chords='Em | C | D | Em | Em | C | D | B7', harm='arp', bass='drive', duty=0.25, crash=True,
             lead=_A(*_WILD_A1, 'E5:3 B4:3 E5:2 F#5:2 G5:4 A5:2', 'C6:4 B5:2 A5:2 G5:6 E5:2',
                     'F#5:3 A5:3 D6:2 C6:2 B5:2 A5:2 F#5:2', 'D#5:4 F#5:4 B5:6 A5:2'),
             drums=['k...s...k.k.s...', 'k...s...k.k.s..k'], fill='k...s...k.s.sSsS'),
        dict(bars=8, chords='Em | C | D | Em | C | D | B7 | Em', harm='third', bass='drive', duty=0.25, pwm=(0.5, 0.12),
             hats='16', crash=True,
             lead=_A(*_WILD_A1, 'E5:2 G5:2 C6:4 B5:2 A5:2 G5:4', 'F#5:2 A5:2 D6:4 C6:2 B5:2 A5:4',
                     'B5:3 A5:3 G5:2 F#5:4 D#5:4', 'E5:8 r:2 B4:2 E5:2 F#5:2'),
             drums=['k...s...k.k.s...', 'k.k.s...k.k.s..k'], fill='k.k.s.k.ssssSSSS'),
        dict(bars=8, chords='C | D | Bm | Em | Am | D | G | B7', harm='arp', arp='broken', bass='gallop', duty=0.5,
             crash=True,
             lead=_A('G5:6 E5:2 C5:4 E5:4', 'F#5:6 D5:2 A4:4 D5:4', 'D5:4 F#5:4 B5:4 A5:2 F#5:2',
                     'G5:10 r:2 B4:2 E5:2', 'A5:6 G5:2 E5:4 C5:4', 'F#5:4 A5:2 F#5:2 D5:4 C5:2 D5:2',
                     'B4:2 D5:2 G5:4 F#5:2 G5:2 A5:4', 'B5:8 A5:4 F#5:4'),
             drums=['k...s..kk...s...', 'k...s..kk.k.s...'], fill='k...s...ssssSSSS'),
        dict(bars=6, chords='Am | Em | Am | Em | C | B', harm='arp8', bass='synco', duty=0.125, hats='4', crash=True,
             lead=_A('r:2 A4:2 C5:2 E5:2 A5:4 G5:2 E5:2', 'G5:4 F#5:2 E5:2 B4:8', 'r:2 A4:2 C5:2 E5:2 A5:4 B5:2 C6:2',
                     'B5:6 G5:2 E5:8', 'C6:4 B5:2 A5:2 G5:4 E5:4', 'F#5:4 D#5:4 B4:4 D#5:2 F#5:2'),
             drums=['k.......s.......', 'k.......s.....k.', 'k.......s.......', 'k.....k.s.......',
                    'k...s...k...s...', 'k.s.s.s.ssssSSSS']),
    ]),
    # D minor, 156 bpm, 34 bars (52 s)
    'battle_trainer': dict(bpm=156, mix=dict(lead=0.30, harm=0.13, bass=0.34, drums=0.30), echo=(3, 0.3, 0.18), sections=[
        dict(bars=2, chords='Dm | A', harm='octave', bass='stabs', duty=0.5, hats='none', crash=True,
             lead=_A('D6:2 C#6:2 C6:2 B5:2 Bb5:2 A5:2 G#5:2 A5:2', 'A4:2 r:2 A4:2 r:2 A4:2 C#5:2 E5:2 G5:2'),
             drums=['k.k.k.k.s.s.s.s.'], fill='k.k.k.k.ssssSSSS'),
        dict(bars=8, chords='Dm | Bb | C | Dm | Dm | Bb | Gm | A', harm='arp', arp='up', bass='drive', duty=0.25,
             crash=True,
             lead=_A(*_TRN_A1, 'D5:2 r:1 D5:1 F5:2 A5:2 C6:2 A5:2 G5:2 A5:2', 'Bb5:6 A5:2 F5:4 D5:4',
                     'G5:3 A5:3 Bb5:2 A5:3 G5:3 F5:2', 'E5:4 C#5:4 A4:4 E5:2 C#5:2'),
             drums=['k...s..k.kk.s...', 'k...s..k.k..s.k.'], fill='k...s..k.ks.sSsS'),
        dict(bars=8, chords='F | C | Gm | Dm | Bb | F | Gm | A', harm='arp', arp='updown', bass='pump', duty=0.5,
             hats='16', crash=True,
             lead=_A('A5:4 C6:4 A5:2 G5:2 F5:4', 'G5:4 E5:2 G5:2 C6:6 Bb5:2', 'Bb5:4 A5:2 G5:2 D5:4 G5:4',
                     'F5:3 E5:3 D5:2 A4:8', 'Bb4:2 D5:2 F5:2 Bb5:2 A5:4 F5:4', 'C6:4 A5:2 F5:2 C5:4 F5:4',
                     'D5:2 G5:2 Bb5:4 A5:2 G5:2 F5:2 G5:2', 'A5:8 G5:2 F5:2 E5:2 C#5:2'),
             drums=['k...s..k.kk.s...', 'k.k.s..k.kk.s..k'], fill='k.k.s.s.ssssSSSS'),
        dict(bars=8, chords='Bb | C | Am | Dm | Bb | C | A | A', harm='third', bass='half', duty=0.25, pwm=(0.4, 0.15),
             hats='off', crash=True,
             lead=_A('F5:8 D5:4 F5:4', 'G5:8 E5:4 G5:4', 'A5:6 G5:2 E5:8', 'F5:8 D5:8', 'D6:8 C6:4 Bb5:4',
                     'C6:8 Bb5:4 G5:4', 'A5:4 C#6:4 E6:8', 'E5:2 A5:2 E5:2 A5:2 C#6:2 A5:2 E5:2 C#5:2'),
             drums=['k.......s.......', 'k.......s...k...', 'k.......s.......', 'k...k...s.......',
                    'k...s...k...s...', 'k...s...k.k.s...', 'k.k.s.k.k.k.s.k.', 'k.s.s.s.ssssSSSS']),
        dict(bars=8, chords='Dm | Bb | C | Dm | Gm | Bb | C | A', harm='third', bass='gallop', duty=0.25, hats='8',
             crash=True,
             lead=_A(*_TRN_A1, 'G5:2 r:1 G5:1 Bb5:2 D6:2 C6:2 Bb5:2 A5:2 Bb5:2', 'D6:6 C6:2 Bb5:4 F5:4',
                     'E5:2 G5:2 C6:4 Bb5:2 G5:2 E5:4', 'A5:4 E5:2 C#5:2 A4:4 r:4'),
             drums=['k...s..k.kk.s...', 'k...s..k.k..s.k.'], fill='k...s...ssssSSSS'),
    ]),
    # G minor, 168 bpm, 40 bars (57 s)
    'battle_gym': dict(bpm=168, mix=dict(lead=0.29, harm=0.14, bass=0.34, drums=0.32), echo=(3, 0.28, 0.16), sections=[
        dict(bars=4, chords='Gm | Gm | Eb | D', harm='octave', bass='drive16', duty=0.5, hats='8', crash=True,
             lead=_A('G4:2 G4:2 r:2 G4:2 Bb4:2 r:2 C5:2 D5:2', 'G4:2 G4:2 r:2 G4:2 Bb4:2 r:2 Db5:2 D5:2',
                     'G4:2 G4:2 r:2 G4:2 Bb4:2 r:2 C5:2 Eb5:2', 'D5:2 r:2 D5:2 r:2 F#5:2 A5:2 C6:2 D6:2'),
             drums=['kk..s.k.kk..s...', 'kk..s.k.kk..s.k.', 'kk..s.k.kk..s...'], fill='k.k.s.k.ssssSSSS'),
        dict(bars=8, chords='Gm | Eb | F | D | Gm | Eb | Cm | D', harm='arp', arp='updown', bass='drive', duty=0.25,
             hats='16', crash=True,
             lead=_A(*_GYM_A1, 'G5:4 D5:2 G5:2 A5:2 Bb5:4 C6:2', 'D6:4 C6:2 Bb5:2 G5:4 Eb5:4',
                     'Eb5:2 G5:2 C6:4 Bb5:2 A5:2 G5:2 Eb5:2', 'F#5:4 A5:4 D6:8'),
             drums=['k.kks..kk.kks...', 'k.kks..kk.kks.k.'], fill='k.kks.k.ssssSSSS'),
        dict(bars=8, chords='Gm | Eb | F | D | Cm | Gm | Eb | D', harm='third', bass='pump', duty=0.25, pwm=(0.6, 0.12),
             hats='16', crash=True,
             lead=_A(*_GYM_A1, 'C6:4 Bb5:2 G5:2 Eb5:4 G5:4', 'D6:4 Bb5:2 G5:2 D5:8', 'Eb5:2 G5:2 Bb5:4 C6:2 Bb5:2 G5:4',
                     'A5:4 F#5:4 D5:4 F#5:2 A5:2'),
             drums=['k.kks..kk.kks...', 'kk.ks..kk.kks.k.'], fill='kkkks.s.ssssSSSS'),
        dict(bars=8, chords='Eb | F | Dm | Gm | Cm | F | Bb | D', harm='arp', arp='broken', bass='gallop', duty=0.5,
             hats='8', crash=True,
             lead=_A('Bb5:6 G5:2 Eb5:4 G5:4', 'A5:6 F5:2 C5:4 F5:4', 'D5:4 F5:4 A5:4 C6:4', 'Bb5:8 A5:4 G5:4',
                     'G5:4 Eb5:4 C5:2 Eb5:2 G5:4', 'A5:4 F5:4 C6:4 A5:4', 'D6:6 C6:2 Bb5:4 F5:4', 'F#5:8 A5:8'),
             drums=['k...s..kk.k.s...', 'k...s..kk.k.s..k'], fill='k...s.k.ssssSSSS'),
        dict(bars=8, chords='Gm | Gm | Ab | Ab | Gm | Gm | Ab | D', harm='octave', bass='drive16', duty=0.125,
             hats='16', crash=True,
             lead=_A('G5:2 F#5:2 G5:2 D5:2 Bb5:2 A5:2 G5:2 D5:2', 'G5:2 F#5:2 G5:2 D5:2 C6:2 Bb5:2 A5:2 F#5:2',
                     'Ab5:2 G5:2 Ab5:2 Eb5:2 C6:2 Bb5:2 Ab5:2 Eb5:2', 'Ab5:2 G5:2 Ab5:2 Eb5:2 Db6:2 C6:2 Bb5:2 Ab5:2',
                     'G5:2 F#5:2 G5:2 D5:2 Bb5:2 A5:2 G5:2 D5:2', 'D6:2 C6:2 Bb5:2 A5:2 G5:2 F#5:2 G5:2 A5:2',
                     'Bb5:2 C6:2 Eb6:4 D6:2 C6:2 Bb5:2 Ab5:2', 'F#5:4 A5:4 D6:4 C6:4'),
             drums=['kkkks.kkkkkks.k.', 'kkkks.kkkkkks.ss'], fill='kkkkSSSSttttTTTT'),
        dict(bars=4, chords='Gm | Eb | Cm | D', harm='pad', bass='half', duty=0.25, hats='4', crash=True,
             lead=_A('G5:8 D5:8', 'Eb5:8 G5:8', 'C6:6 Bb5:2 G5:8', 'A5:4 D6:4 F#5:4 D5:4'),
             drums=['k.......s.......', 'k.......s.......', 'k...s...k...s...', 'k.s.s.s.ssssSSSS']),
    ]),
    # C minor, 172 bpm, 44 bars (61 s); lead written an octave up and transposed down
    'battle_champion': dict(bpm=172, transpose=-12, mix=dict(lead=0.31, harm=0.13, bass=0.34, drums=0.31),
                            echo=(3, 0.3, 0.2), sections=[
        dict(bars=4, chords='Cm | Ab | Bb | G', harm='octave_up', bass='stabs', duty=0.5, hats='4', crash=True,
             lead=_A('C5:4 G5:4 C6:4 Eb6:4', 'D6:4 C6:4 Ab5:4 Eb5:4', 'F5:4 Bb5:4 D6:4 F6:4', 'G6:8 F6:2 D6:2 B5:2 G5:2'),
             drums=['x...k...x...k...', 'x...k...x...k.k.', 'x...k...x...k...'], fill='k.t.t.T.T.SSSSSS'),
        dict(bars=8, chords='Cm | Cm | Ab | Bb | Cm | Fm | G | G', harm='arp', arp='updown', bass='drive', duty=0.25,
             hats='16', crash=True,
             lead=_A(*_CH_A1, 'Eb6:6 D6:2 C6:4 G5:4', 'Ab5:4 C6:4 F6:4 Eb6:2 D6:2', 'D6:4 B5:4 G5:4 B5:2 D6:2',
                     'F6:6 Eb6:2 D6:4 B5:4'),
             drums=['k...s...k.k.s...', 'k...s..kk.k.s...'], fill='k...s.k.ssssSSSS'),
        dict(bars=8, chords='Ab | Bb | Gm | Cm | Ab | Bb | Fm G | Cm', harm='third', bass='pump', duty=0.25,
             pwm=(0.5, 0.12), hats='16', crash=True,
             lead=_A('Eb6:6 C6:2 Ab5:4 C6:4', 'D6:6 Bb5:2 F5:4 Bb5:4', 'G5:4 Bb5:2 D6:2 G6:4 F6:2 D6:2',
                     'Eb6:8 D6:4 C6:4', 'C6:4 Eb6:4 Ab6:4 G6:2 F6:2', 'F6:4 D6:4 Bb5:4 D6:2 F6:2',
                     'Ab6:4 F6:4 G6:4 D6:4', 'C6:12 r:4'),
             drums=['k.k.s..kk.k.s...', 'k.k.s..kk.k.s..k'], fill='k.k.s.k.ssssSSSS'),
        dict(bars=8, chords='Eb | Bb | Cm | Ab | Eb | Bb | Ab | G', harm='arp', arp='broken', bass='gallop', duty=0.5,
             hats='8', crash=True,
             lead=_A('G5:4 Bb5:4 Eb6:6 D6:2', 'D6:4 C6:2 Bb5:2 F5:8', 'G5:4 C6:4 Eb6:4 D6:2 C6:2', 'C6:8 Ab5:4 Bb5:4',
                     'G5:4 Bb5:4 Eb6:4 G6:4', 'F6:6 Eb6:2 D6:4 Bb5:4', 'C6:4 Eb6:4 Ab6:4 G6:2 F6:2', 'G6:8 B5:4 D6:4'),
             drums=['k...s...k.k.s...', 'k...s..kk.k.s..k'], fill='k...s...ttTTSSSS'),
        dict(bars=8, chords='Cm | Db | Cm | Db | Ab | Bb | Bdim | G', harm='octave', bass='drive16', duty=0.125,
             hats='16', crash=True,
             lead=_A('G5:2 C6:2 Eb6:2 G6:2 F6:2 Eb6:2 D6:2 C6:2', 'Db6:2 F6:2 Ab6:2 F6:2 Db6:2 C6:2 Bb5:2 Ab5:2',
                     'G5:2 C6:2 Eb6:2 G6:2 Ab6:2 G6:2 F6:2 Eb6:2', 'F6:4 Db6:4 Ab5:4 Db6:4', 'Eb6:6 C6:2 Ab5:4 C6:4',
                     'D6:6 Bb5:2 F5:4 D6:4', 'B5:4 D6:4 F6:4 Ab6:4', 'G6:16'),
             drums=['kkkks.kkkkkks.k.', 'kkkks.kkkkkks.ss', 'kkkks.kkkkkks.k.', 'kkkks.kkkkkks.ss',
                    'k.k.s.k.k.k.s.k.', 'k.k.s.k.k.k.s.k.', 'k.s.k.s.k.s.k.s.', 'ttttTTTTSSSSSSSS']),
        dict(bars=8, chords='Cm | Cm | Ab | Bb | Cm | Fm | G | G', harm='third', bass='drive', duty=0.25,
             pwm=(0.7, 0.1), hats='16', crash=True,
             lead=_A(*_CH_A1, 'Eb6:6 D6:2 C6:4 G5:4', 'Ab5:4 C6:4 F6:4 Eb6:2 D6:2', 'D6:4 B5:4 G5:4 B5:2 D6:2',
                     'G5:2 B5:2 D6:2 F6:2 G6:4 r:4'),
             drums=['k...s...k.k.s...', 'k...s..kk.k.s...'], fill='k.k.s.s.ssssSSSS'),
    ]),
    # A minor, 164 bpm, 26 bars: Rook's theme - cocky, bright, always in a hurry
    'battle_rival': dict(bpm=164, mix=dict(lead=0.30, harm=0.13, bass=0.34, drums=0.30), echo=(3, 0.28, 0.18), sections=[
        dict(bars=2, chords='Am | E', harm='octave', bass='stabs', duty=0.5, hats='8', crash=True,
             lead=_A('A5:2 E5:2 A5:2 C6:2 B5:2 A5:2 G#5:2 E5:2', 'E5:2 r:2 E5:2 r:2 G#5:2 B5:2 E6:4'),
             drums=['k.k.s.k.k.k.s.k.'], fill='k.k.s.k.s.s.ssss'),
        dict(bars=8, chords='Am | F | G | E | Am | F | Dm | E', harm='arp', arp='updown', bass='drive', duty=0.25, crash=True,
             lead=_A('A5:3 C6:3 E6:2 D6:4 C6:2 B5:2', 'A5:4 F5:2 A5:2 C6:6 A5:2', 'B5:3 D6:3 G6:2 F6:4 E6:2 D6:2',
                     'E6:6 D6:2 B5:4 G#5:4', 'A5:3 C6:3 E6:2 A6:4 G6:2 E6:2', 'F6:4 E6:2 C6:2 A5:6 C6:2',
                     'D6:3 C6:3 A5:2 F5:4 A5:2 D6:2', 'B5:4 G#5:4 E5:4 B5:2 G#5:2'),
             drums=['k...s..kk.k.s...', 'k...s..kk.k.s..k'], fill='k...s.k.ssssSSSS'),
        dict(bars=8, chords='F | G | Em | Am | F | G | E | E', harm='third', bass='pump', duty=0.25, pwm=(0.5, 0.12),
             hats='16', crash=True,
             lead=_A('C6:6 A5:2 F5:4 A5:4', 'D6:6 B5:2 G5:4 B5:4', 'E6:4 D6:2 B5:2 G5:6 B5:2', 'C6:4 E6:4 A6:8',
                     'A6:4 G6:2 F6:2 C6:4 F6:4', 'G6:4 F6:2 D6:2 B5:4 D6:4', 'E6:3 D6:3 C6:2 B5:4 G#5:4',
                     'E5:2 G#5:2 B5:2 E6:2 G#6:4 r:4'),
             drums=['k.k.s..kk.k.s...', 'k.k.s..kk.k.s..k'], fill='k.k.s.s.ssssSSSS'),
        dict(bars=8, chords='Am | Am | F | F | G | G | E | E', harm='octave', bass='drive16', duty=0.125, hats='16', crash=True,
             lead=_A('A5:2 B5:2 C6:2 E6:2 A6:2 G6:2 E6:2 C6:2', 'D6:2 C6:2 B5:2 A5:2 E5:4 A5:4',
                     'F5:2 A5:2 C6:2 F6:2 A6:2 G6:2 F6:2 C6:2', 'D6:2 C6:2 A5:2 F5:2 C6:4 F6:4',
                     'G5:2 B5:2 D6:2 G6:2 B6:2 A6:2 G6:2 D6:2', 'F6:2 E6:2 D6:2 B5:2 G5:4 D6:4',
                     'E6:4 G#6:4 B6:4 G#6:4', 'E6:2 D6:2 C6:2 B5:2 G#5:4 E5:4'),
             drums=['kkkks.kkkkkks.k.', 'kkkks.kkkkkks.ss'], fill='kkkkSSSSttttTTTT'),
    ]),
    # F# minor, 150 bpm, 24 bars: Team Hollow - creeping chromatic menace
    'battle_hollow': dict(bpm=150, mix=dict(lead=0.29, harm=0.14, bass=0.36, drums=0.30), echo=(3, 0.32, 0.2), sections=[
        dict(bars=2, chords='F#m | G', harm='octave', bass='stabs', duty=0.5, hats='none', crash=True,
             lead=_A('F#5:2 r:2 F#5:2 G5:2 F#5:2 r:2 C#6:4', 'G5:2 r:2 G5:2 A5:2 G5:2 F#5:2 D5:4'),
             drums=['k.k.k.k.s.s.s.s.'], fill='k.k.k.k.ssssSSSS'),
        dict(bars=8, chords='F#m | D | E | C# | F#m | D | Bm | C#', harm='arp', arp='broken', bass='drive', duty=0.25, crash=True,
             lead=_A('F#5:3 A5:3 C#6:2 C6:2 C#6:2 A5:4', 'F#5:4 D5:2 F#5:2 A5:6 F#5:2', 'G#5:3 B5:3 E6:2 D6:4 B5:2 G#5:2',
                     'C#6:6 B5:2 G#5:4 F5:4', 'F#5:3 A5:3 C#6:2 F#6:4 E6:2 C#6:2', 'D6:4 C#6:2 A5:2 F#5:6 A5:2',
                     'B5:3 A5:3 F#5:2 D5:4 F#5:2 B5:2', 'C#6:4 G#5:4 F5:4 G#5:2 C#6:2'),
             drums=['k..ks...k.k.s...', 'k..ks...k.k.s..k'], fill='k..ks.k.ssssSSSS'),
        dict(bars=8, chords='D | E | F#m | F#m | D | E | C# | C#', harm='third', bass='half', duty=0.25, pwm=(0.4, 0.15),
             hats='off', crash=True,
             lead=_A('A5:8 F#5:4 A5:4', 'B5:8 G#5:4 B5:4', 'C#6:6 B5:2 A5:8', 'F#5:8 r:4 C#5:4', 'D6:8 C#6:4 A5:4',
                     'E6:8 D6:4 B5:4', 'F6:4 E6:4 C#6:4 G#5:4', 'C#6:2 G#5:2 C#6:2 G#5:2 F5:2 G#5:2 C#6:4'),
             drums=['k.......s.......', 'k.......s...k...'], fill='k...s...k.s.sSsS'),
        dict(bars=6, chords='F#m | G | F#m | G | Bm | C#', harm='octave', bass='drive16', duty=0.125, hats='16', crash=True,
             lead=_A('F#5:2 C#6:2 F#6:2 C#6:2 G6:2 F#6:2 C#6:2 A5:2', 'G5:2 D6:2 G6:2 D6:2 A6:2 G6:2 D6:2 B5:2',
                     'F#5:2 C#6:2 F#6:2 C#6:2 A6:2 G#6:2 F#6:2 C#6:2', 'G6:4 D6:4 B5:4 G5:4',
                     'B5:2 D6:2 F#6:2 B6:2 A6:2 F#6:2 D6:2 B5:2', 'C#6:4 F5:4 G#5:4 C#6:4'),
             drums=['kkkks.kkkkkks.k.', 'kkkks.kkkkkks.ss'], fill='kkkkSSSSttttTTTT'),
    ]),
    # Bb minor, 148 bpm, 28 bars: legendary encounters - epic, wide, with timpani rolls
    'battle_legend': dict(bpm=148, transpose=-12, mix=dict(lead=0.31, harm=0.14, bass=0.34, drums=0.31), echo=(3, 0.32, 0.22),
                          sections=[
        dict(bars=4, chords='Bbm | Gb | Ab | F', harm='octave_up', bass='stabs', duty=0.5, hats='4', crash=True,
             lead=_A('Bb5:4 F6:4 Bb6:4 Db7:4', 'C7:4 Bb6:4 Gb6:4 Db6:4', 'Eb6:4 Ab6:4 C7:4 Eb7:4', 'F7:8 Eb7:2 C7:2 A6:2 F6:2'),
             drums=['x...k...x...k...', 'x...k...x...k.k.', 'x...k...x...k...'], fill='k.t.t.T.T.SSSSSS'),
        dict(bars=8, chords='Bbm | Bbm | Gb | Ab | Bbm | Ebm | F | F', harm='arp', arp='updown', bass='drive', duty=0.25,
             hats='16', crash=True,
             lead=_A('Bb6:6 F6:2 Db6:4 F6:4', 'Bb6:4 C7:2 Db7:2 C7:4 Bb6:2 Ab6:2', 'Bb6:6 Gb6:2 Db6:4 Gb6:4',
                     'Ab6:4 Bb6:2 C7:2 Eb7:4 C7:4', 'Db7:6 C7:2 Bb6:4 F6:4', 'Gb6:4 Bb6:4 Eb7:4 Db7:2 C7:2',
                     'C7:4 A6:4 F6:4 A6:2 C7:2', 'Eb7:6 Db7:2 C7:4 A6:4'),
             drums=['k...s...k.k.s...', 'k...s..kk.k.s...'], fill='k...s.k.ssssSSSS'),
        dict(bars=8, chords='Gb | Ab | Fm | Bbm | Gb | Ab | Eb F | Bbm', harm='third', bass='pump', duty=0.25,
             pwm=(0.5, 0.12), hats='16', crash=True,
             lead=_A('Db7:6 Bb6:2 Gb6:4 Bb6:4', 'C7:6 Ab6:2 Eb6:4 Ab6:4', 'F6:4 Ab6:2 C7:2 F7:4 Eb7:2 C7:2',
                     'Db7:8 C7:4 Bb6:4', 'Bb6:4 Db7:4 Gb7:4 F7:2 Eb7:2', 'Eb7:4 C7:4 Ab6:4 C7:2 Eb7:2',
                     'Gb7:4 Eb7:4 F7:4 C7:4', 'Bb6:12 r:4'),
             drums=['k.k.s..kk.k.s...', 'k.k.s..kk.k.s..k'], fill='k.k.s.k.ssssSSSS'),
        dict(bars=8, chords='Bbm | B | Bbm | B | Gb | Ab | Adim | F', harm='octave', bass='drive16', duty=0.125,
             hats='16', crash=True,
             lead=_A('F6:2 Bb6:2 Db7:2 F7:2 Eb7:2 Db7:2 C7:2 Bb6:2', 'B6:2 Eb7:2 Gb7:2 Eb7:2 B6:2 Bb6:2 Ab6:2 Gb6:2',
                     'F6:2 Bb6:2 Db7:2 F7:2 Gb7:2 F7:2 Eb7:2 Db7:2', 'Eb7:4 B6:4 Gb6:4 B6:4', 'Db7:6 Bb6:2 Gb6:4 Bb6:4',
                     'C7:6 Ab6:2 Eb6:4 C7:4', 'A6:4 C7:4 Eb7:4 Gb7:4', 'F7:16'),
             drums=['kkkks.kkkkkks.k.', 'kkkks.kkkkkks.ss', 'kkkks.kkkkkks.k.', 'kkkks.kkkkkks.ss',
                    'k.k.s.k.k.k.s.k.', 'k.k.s.k.k.k.s.k.', 'k.s.k.s.k.s.k.s.', 'ttttTTTTSSSSSSSS']),
    ]),
    # G major, 140 bpm, 6 bars (10.3 s)
    'victory': dict(bpm=140, mix=dict(lead=0.30, harm=0.14, bass=0.32, drums=0.24), echo=(3, 0.3, 0.18), sections=[
        dict(bars=2, chords='G | C D', harm='third', bass='bounce', duty=0.25, hats='8', crash=True,
             lead=_A('D5:2 G5:2 B5:2 D6:6 B5:2 D6:2', 'E6:6 C6:2 D6:6 A5:2'),
             drums=['k...s...k.k.s...', 'k...s...k.s.s.ss']),
        dict(bars=4, chords='G | Em | C | D', harm='arp8', arp='roll', bass='bounce', duty=0.5, hats='8',
             lead=_A('B5:4 G5:2 A5:2 B5:4 D6:4', 'G5:4 E5:2 F#5:2 G5:4 B5:4', 'C6:4 B5:2 A5:2 G5:4 E5:4',
                     'F#5:4 A5:2 G5:2 F#5:4 D5:4'),
             drums=['k...s...k.k.s...', 'k...s...k.k.s...', 'k...s...k.k.s...', 'k...s...k.s.sSsS']),
    ]),
    # F major, 96 bpm, 16 bars (40 s)
    'town': dict(bpm=96, mix=dict(lead=0.30, harm=0.13, bass=0.30, drums=0.16), echo=(3, 0.35, 0.25), lead_lp=4200,
                 hat_vol=0.6, lead=dict(a=0.01, d=0.3, s=0.6, r=0.12, vib=(5.0, 0.18, 0.3), gate=0.92), sections=[
        dict(bars=8, chords='F | Dm | Bb | C | F | Am | Bb | C', harm='arp8', arp='broken', arp_lo=53, bass='walk',
             duty=0.5, hats='off',
             lead=_A('C5:2 F5:2 A5:6 G5:2 F5:4', 'A5:2 G5:2 F5:4 D5:8', 'D5:2 F5:2 Bb5:6 A5:2 G5:4',
                     'G5:4 A5:2 G5:2 E5:4 C5:4', 'C5:2 F5:2 A5:6 Bb5:2 C6:4', 'C6:4 A5:2 G5:2 A5:4 E5:4',
                     'F5:2 G5:2 A5:4 Bb5:2 A5:2 G5:4', 'G5:12 r:4'),
             drums=['k.......k.......', 'k.......k.....k.']),
        dict(bars=8, chords='Dm | Am | Bb | F | Gm | C | F | C7', harm='third', bass='walk', duty=0.5, hats='off',
             lead=_A('F5:2 A5:2 D6:6 C6:2 A5:4', 'C6:2 A5:2 E5:4 A5:8', 'Bb5:4 A5:2 G5:2 F5:4 D5:4', 'C5:4 F5:4 A5:8',
                     'Bb5:4 A5:2 G5:2 D5:4 G5:4', 'E5:4 G5:2 C6:2 Bb5:4 G5:4', 'A5:6 G5:2 F5:4 C5:4',
                     'E5:4 G5:2 Bb5:2 C6:4 r:4'),
             drums=['k.......k.......', 'k.......k...g...']),
    ]),
}


# =============================================================================================
# SFX
# =============================================================================================
def jingle(sr, step, parts, tail=0.4):
    end = max(s + l for p in parts for (s, l, _) in p['notes']) * step + tail
    buf = np.zeros(ns(end, sr))
    for p in parts:
        for s, l, nm in p['notes']:
            y = synth_note(note_midi(nm), l * step * p.get('gate', 0.92), sr, p.get('wave', 'pulse'), p.get('duty', 0.5),
                           p.get('a', 0.003), p.get('d', 0.12), p.get('s', 0.6), p.get('r', 0.08), p.get('vib'),
                           bend=p.get('bend'))
            _put(buf, y, s * step, sr, p.get('vol', 0.5))
    return buf


def sparkle(n, sr, r, t0, t1, density, fmin=2500, fmax=7000, decay=0.1, level=0.2):
    y = np.zeros(n)
    for _ in range(int((t1 - t0) * density)):
        f = r.uniform(fmin, fmax)
        m = ns(decay * 4, sr)
        t = tt(m, sr)
        _put(y, np.sin(TAU * f * t) * np.exp(-t / decay) * np.clip(t / 0.002, 0, 1), r.uniform(t0, t1), sr,
             level * r.uniform(0.4, 1.0))
    return y


def whoosh(sr, r, dur, f0, f1, q=1.2, peak=0.5, curve=1.5):
    n = ns(dur, sr)
    y = stft_filter(white(n, r), sr, lambda t, f: np.abs(rbj_resp(('bp', f0 * (f1 / f0) ** np.clip(t / dur, 0, 1), q), f, sr)))
    return nrm(y) * env_pts(n, sr, [(0, 0), (dur * peak, 1), (dur, 0)], curve)


def thump(sr, f_hi=140, f_lo=45, dur=0.25, sweep=0.03, decay=0.08):
    n = ns(dur, sr)
    t = tt(n, sr)
    return osc('sine', f_lo + (f_hi - f_lo) * np.exp(-t / sweep), sr) * env_ad(n, sr, 0.0008, decay)


def burst(sr, r, dur, kind='hp', fc=3000, q=0.7, decay=0.02):
    n = ns(dur, sr)
    return nrm(filt(white(n, r), sr, [(kind, fc, q)])) * env_ad(n, sr, 0.0005, decay)


def bell(f, dur, sr, decay=0.5, parts=((1.0, 1.0, 1.0), (2.0, 0.22, 0.5), (3.0, 0.07, 0.3))):
    n = ns(dur, sr)
    t = tt(n, sr)
    y = np.zeros(n)
    for ratio, a, dk in parts:
        if f * ratio < 0.45 * sr:
            y += a * np.sin(TAU * f * ratio * t) * np.exp(-t / (decay * dk))
    return y * np.clip(t / 0.002, 0, 1)


GLASS = ((1.0, 1.0, 1.0), (2.76, 0.4, 0.5), (5.4, 0.2, 0.3), (8.93, 0.1, 0.15))


def crackle(sr, r, dur, rate=120, hp=2000, decay=None):
    n = ns(dur, sr)
    imp = np.where(r.random(n) < rate / sr, r.uniform(-1, 1, n), 0.0)
    k = ns(0.003, sr)
    y = filt(fftconv(imp, r.uniform(-1, 1, k) * np.exp(-np.arange(k) / (k / 5)))[:n], sr, [('hp', hp, 0.7)])
    y = nrm(y)
    return y * np.exp(-tt(n, sr) / decay) if decay else y


def _clack(sr, r, scale=1.0, dur=0.22):
    n = ns(dur, sr)
    t = tt(n, sr)
    click = filt(white(n, r) * np.exp(-t / 0.003), sr, [('hp', 1500, 0.7)])
    modes = np.zeros(n)
    for f, a, dc in ((1850, 1.0, 0.03), (3150, 0.7, 0.022), (4700, 0.45, 0.015), (7100, 0.25, 0.008)):
        modes += a * np.sin(TAU * f * scale * t + r.uniform(0, TAU)) * np.exp(-t / dc)
    thunk = osc('sine', 120 + 140 * np.exp(-t / 0.01), sr) * np.exp(-t / 0.025)
    return (0.7 * nrm(click) + 0.45 * nrm(modes) + 0.35 * thunk) * np.clip(t / 0.0005, 0, 1)


def _zap(sr, r, dur, f0, f1, duty=0.3):
    n = ns(dur, sr)
    t = tt(n, sr)
    f = f0 * (f1 / f0) ** (t / dur)
    z = 0.6 * osc('pulse', f, sr, duty=duty) + 0.25 * osc('saw', f * 1.5, sr) + 0.15 * white(n, r)
    return z * np.exp(-t / (dur / 3)) * np.clip(t / 0.002, 0, 1)


def S_capsule_throw(sr, r):
    d = 0.55
    n = ns(d, sr)
    t = tt(n, sr)
    y = stft_filter(white(n, r), sr,
                    lambda tc, f: np.abs(rbj_resp(('bp', 450 * 2 ** (2.6 * np.sin(np.pi * np.clip(tc / d, 0, 1) ** 0.8)), 1.3), f, sr)))
    y = nrm(y) * env_pts(n, sr, [(0, 0), (0.2, 1), (d, 0)], 1.6)
    w = osc('sine', 1500 * 2 ** (0.35 * np.sin(np.pi * t / d) - 0.5 * t / d), sr)
    w *= env_pts(n, sr, [(0, 0), (0.15, 1), (d, 0)], 2.0) * (0.6 + 0.4 * np.sin(TAU * 16 * t))
    return y + 0.18 * w


def S_capsule_hit(sr, r):
    b = np.zeros(ns(0.42, sr))
    _put(b, _clack(sr, r), 0.0, sr)
    _put(b, _clack(sr, r, 1.06), 0.12, sr, 0.35)
    _put(b, _clack(sr, r, 1.1, 0.15), 0.2, sr, 0.12)
    return b


def S_capsule_shake(sr, r):
    b = np.zeros(ns(0.45, sr))
    _put(b, _clack(sr, r, 1.15, 0.12), 0.0, sr, 0.6)
    m = ns(0.26, sr)
    tw = tt(m, sr)
    wob = osc('tri', 240 * 2 ** (0.3 * np.sin(TAU * 7 * tw)), sr) * env_pts(m, sr, [(0, 0), (0.03, 1), (0.26, 0)])
    _put(b, wob * (0.65 + 0.35 * np.sin(TAU * 21 * tw)), 0.04, sr, 0.45)
    for k in range(4):
        _put(b, _clack(sr, r, 1.3 + 0.1 * k, 0.05), 0.06 + 0.045 * k + r.uniform(0, 0.01), sr, 0.18)
    _put(b, _clack(sr, r, 1.2, 0.12), 0.29, sr, 0.5)
    return b


def S_capture_success(sr, r):
    step = 0.075
    b = jingle(sr, step, [
        dict(duty=0.25, vol=0.5, d=0.12, s=0.6, r=0.1, vib=(6, 0.15, 0.15),
             notes=[(0, 1, 'G5'), (1, 1, 'B5'), (2, 1, 'D6'), (3, 3, 'G6'), (6, 1, 'F#6'), (7, 8, 'G6')]),
        dict(duty=0.125, vol=0.28, notes=[(3, 3, 'D6'), (6, 1, 'D6'), (7, 8, 'B5')]),
        dict(wave='tri', vol=0.55, a=0.002, d=0.3, s=0.8, r=0.05, notes=[(0, 3, 'G3'), (3, 4, 'D3'), (7, 8, 'G3')]),
    ], tail=0.35)
    return b + sparkle(len(b), sr, r, 7 * step, 7 * step + 0.4, 30, level=0.25)


def S_capture_fail(sr, r):
    b = np.zeros(ns(0.85, sr))
    m = ns(0.06, sr)
    t = tt(m, sr)
    pop = osc('sine', 500 + 900 * (1 - np.exp(-t / 0.01)), sr) * np.exp(-t / 0.015)
    pop += 0.6 * nrm(filt(white(m, r) * np.exp(-t / 0.006), sr, [('bp', 2500, 0.8)]))
    _put(b, pop * np.clip(t / 0.001, 0, 1), 0, sr)
    m = ns(0.62, sr)
    t = tt(m, sr)
    u = t / t[-1]
    f = 820 * (140 / 820) ** (u ** 0.85) * 2 ** (0.25 * np.sin(TAU * 9 * t) / 12)
    sw = filt(osc('pulse', f, sr, duty=0.5), sr, [('lp', 3000, 0.7)])
    _put(b, sw * env_pts(m, sr, [(0, 0), (0.01, 1), (0.62, 0)], 1.3), 0.07, sr, 0.5)
    return b


def S_sendout(sr, r):
    b = np.zeros(ns(0.85, sr))
    m = ns(0.14, sr)
    t = tt(m, sr)
    _put(b, osc('sine', 220 * 2 ** (t / 0.14 * 2.2), sr) * env_pts(m, sr, [(0, 0), (0.12, 1), (0.14, 0.6)]), 0, sr, 0.5)
    m = ns(0.3, sr)
    t = tt(m, sr)
    pop = 0.8 * nrm(filt(white(m, r) * np.exp(-t / 0.012), sr, [('bp', 1800, 0.7)]))
    pop += osc('sine', 1100 * 2 ** (-t * 2), sr) * np.exp(-t / 0.06)
    whump = osc('sine', 70 + 90 * np.exp(-t / 0.04), sr) * np.exp(-t / 0.12)
    _put(b, 0.7 * pop + 0.7 * whump, 0.13, sr)
    return b + sparkle(len(b), sr, r, 0.14, 0.65, 45, 2500, 7500, 0.09, 0.22)


def S_recall(sr, r):
    z = _zap(sr, r, 0.5, 1600, 180, 0.3)
    z = filt(z, sr, [('lp', 5000, 0.7)])[::-1].copy()
    m = ns(0.05, sr)
    t = tt(m, sr)
    fwip = osc('sine', 900 * 2 ** (t / 0.05), sr) * env_pts(m, sr, [(0, 0), (0.005, 1), (0.05, 0)])
    b = np.zeros(ns(0.62, sr))
    _put(b, z, 0, sr)
    _put(b, fwip, 0.5, sr, 0.35)
    return b


def S_hit(sr, r):
    b = np.zeros(ns(0.32, sr))
    _put(b, thump(sr, 150, 52, 0.3, 0.025, 0.07), 0, sr, 0.9)
    _put(b, burst(sr, r, 0.08, 'lp', 1800, 0.7, 0.018), 0, sr, 0.5)
    _put(b, burst(sr, r, 0.02, 'hp', 3000, 0.7, 0.003), 0, sr, 0.25)
    return b


def S_hit_super(sr, r):
    b = np.zeros(ns(0.55, sr))
    _put(b, thump(sr, 120, 38, 0.5, 0.03, 0.13), 0, sr, 1.0)
    m = ns(0.2, sr)
    cr = np.clip(nrm(filt(white(m, r), sr, [('bp', 1300, 0.6)])) * 3.5, -1, 1) * env_ad(m, sr, 0.0008, 0.05)
    _put(b, cr, 0.0, sr, 0.55)
    _put(b, burst(sr, r, 0.05, 'hp', 4500, 0.7, 0.01), 0.004, sr, 0.5)
    _put(b, thump(sr, 220, 90, 0.12, 0.01, 0.04), 0.06, sr, 0.3)
    return b


def S_hit_weak(sr, r):
    b = np.zeros(ns(0.2, sr))
    _put(b, thump(sr, 210, 120, 0.15, 0.015, 0.035), 0, sr, 0.8)
    _put(b, burst(sr, r, 0.05, 'lp', 600, 0.7, 0.012), 0, sr, 0.4)
    return b


def S_miss(sr, r):
    return whoosh(sr, r, 0.32, 3500, 700, 2.0, 0.35, 1.4)


def S_faint(sr, r):
    d = 1.1
    n = ns(d, sr)
    t = tt(n, sr)
    u = t / d
    f = 700 * (95 / 700) ** (u ** 1.3) * 2 ** (0.35 * np.sin(TAU * np.cumsum(6 + 6 * u) / sr) / 12)
    y = osc('pulse', f, sr, duty=0.25 + 0.2 * u)
    y = stft_filter(y, sr, lambda tc, fr: np.abs(rbj_resp(('lp', 4000 * 0.08 ** np.clip(tc / d, 0, 1), 0.8), fr, sr)))
    y = nrm(y) * env_pts(n, sr, [(0, 0), (0.01, 1), (0.6, 0.8), (d, 0)])
    b = np.zeros(ns(d + 0.3, sr))
    _put(b, y, 0, sr, 0.7)
    _put(b, thump(sr, 110, 45, 0.25, 0.03, 0.08), d - 0.08, sr, 0.45)
    return b


def S_stat_up(sr, r):
    step = 0.055
    notes = ['C5', 'E5', 'G5', 'C6', 'E6', 'G6', 'C7']
    b = jingle(sr, step, [dict(duty=0.25, vol=0.45, a=0.002, d=0.08, s=0.5, r=0.12, notes=[(i, 1.6, nm) for i, nm in enumerate(notes)]),
                          dict(duty=0.125, vol=0.18, a=0.002, d=0.08, s=0.4, r=0.1, notes=[(i + 0.5, 1.2, nm) for i, nm in enumerate(notes[:-1])])],
               tail=0.25)
    b = echo(b, sr, 0.09, 0.4, 3, 0.3)
    return b + sparkle(len(b), sr, r, 0.15, 0.55, 30, 3000, 8000, 0.07, 0.15)


def S_stat_down(sr, r):
    step = 0.065
    notes = ['G5', 'Eb5', 'C5', 'Ab4', 'Eb4', 'C4']
    b = jingle(sr, step, [dict(duty=0.5, vol=0.5, a=0.002, d=0.1, s=0.5, r=0.1,
                               bend=lambda t: -1.5 * np.clip(t / 0.09, 0, 1),
                               notes=[(i, 1.5, nm) for i, nm in enumerate(notes)])], tail=0.25)
    b = filt(b, sr, [('lp', 2500, 0.7)])
    return echo(b, sr, 0.1, 0.35, 2, 0.25)


def S_heal(sr, r):
    b = np.zeros(ns(1.2, sr))
    for i, nm in enumerate(['A5', 'C#6', 'E6', 'A6']):
        _put(b, bell(nhz(nm), 0.85, sr, decay=0.35), 0.1 * i, sr, 0.35)
    n = len(b)
    t = tt(n, sr)
    pad = (osc('sine', nhz('A4'), sr, n) + 0.7 * osc('sine', nhz('E5'), sr, n)) * (0.8 + 0.2 * np.sin(TAU * 5 * t))
    pad *= env_pts(n, sr, [(0, 0), (0.35, 1), (1.2, 0)], 1.5)
    air = filt(white(n, r), sr, [('hp', 6000, 0.7)]) * env_pts(n, sr, [(0, 0), (0.3, 1), (1.0, 0)])
    return b + 0.15 * pad + 0.04 * nrm(air)


def S_level_up(sr, r):
    step = 0.065
    b = jingle(sr, step, [
        dict(duty=0.25, vol=0.5, d=0.14, s=0.6, r=0.12, vib=(6, 0.18, 0.2),
             notes=[(0, 1, 'C5'), (1, 1, 'F5'), (2, 1, 'A5'), (3, 2, 'C6'), (5, 1, 'A5'), (6, 1, 'C6'), (7, 1, 'D6'),
                    (8, 2, 'E6'), (10, 9, 'F6')]),
        dict(duty=0.125, vol=0.3, notes=[(0, 3, 'A4'), (3, 4, 'F5'), (7, 3, 'Bb5'), (10, 9, 'C6')]),
        dict(wave='tri', vol=0.55, a=0.002, d=0.3, s=0.85, r=0.05, notes=[(0, 3, 'F2'), (3, 4, 'A2'), (7, 3, 'C3'), (10, 9, 'F3')]),
    ], tail=0.3)
    kit = drum_kit(sr, r)
    for s, h, v in ((0, 'k', 0.5), (3, 'k', 0.4), (7, 's', 0.25), (8, 's', 0.3), (9, 's', 0.35), (10, 'k', 0.5), (10, 'c', 0.25)):
        _put(b, kit[h], s * step, sr, v)
    return b


def S_evolve_start(sr, r):
    d = 3.0
    n = ns(d, sr)
    t = tt(n, sr)
    u = t / d
    trem = 0.6 + 0.4 * np.sin(TAU * np.cumsum(4 + 14 * u) / sr)
    y = np.zeros(n)
    for k, ratio in enumerate([1, 1.5, 2, 3]):
        y += osc('sine' if k % 2 == 0 else 'tri', 220 * ratio * 2 ** (2 * u ** 1.2), sr) / (k + 1)
    y = nrm(y * trem) * env_pts(n, sr, [(0, 0), (0.3, 0.35), (2.7, 1.0), (2.96, 1.0), (3.0, 0)])
    riser = stft_filter(white(n, r), sr, lambda tc, f: np.abs(rbj_resp(('bp', 800 * 2 ** (3.1 * np.clip(tc / d, 0, 1)), 2.0), f, sr)))
    riser = nrm(riser) * u ** 2 * env_pts(n, sr, [(0, 1), (2.96, 1), (3.0, 0)])
    sp = sparkle(n, sr, r, 0, 1, 10, level=0.15) + sparkle(n, sr, r, 1, 2, 25, level=0.18) + sparkle(n, sr, r, 2, 2.9, 60, level=0.2)
    return 0.6 * y + 0.3 * riser + sp


def S_evolve_done(sr, r):
    step = 0.085
    b = jingle(sr, step, [
        dict(duty=0.25, vol=0.5, d=0.2, s=0.7, r=0.15, vib=(6, 0.2, 0.25),
             notes=[(0, 3, 'Bb5'), (4, 1, 'F5'), (5, 1, 'G5'), (6, 1, 'A5'), (7, 14, 'Bb5')]),
        dict(duty=0.5, vol=0.25, notes=[(0, 3, 'F5'), (4, 1, 'D5'), (5, 1, 'Eb5'), (6, 1, 'F5'), (7, 14, 'F5')]),
        dict(duty=0.125, vol=0.22, notes=[(0, 3, 'D5'), (7, 14, 'D6')]),
        dict(wave='tri', vol=0.55, a=0.002, d=0.3, s=0.85, r=0.05, notes=[(0, 3, 'Bb2'), (4, 3, 'F2'), (7, 14, 'Bb2')]),
    ], tail=0.3)
    kit = drum_kit(sr, r)
    for s, h, v in ((0, 'k', 0.5), (0, 'c', 0.3), (4, 's', 0.25), (5, 's', 0.3), (6, 's', 0.35), (7, 'k', 0.55), (7, 'c', 0.35)):
        _put(b, kit[h], s * step, sr, v)
    return b + sparkle(len(b), sr, r, 7 * step, 7 * step + 1.0, 35, level=0.2)


def S_signature(sr, r):
    """Signature-move sting: orchestral hit, rising brass-like fifths and a cymbal swell."""
    d = 1.6
    n = ns(d, sr)
    b = np.zeros(n)
    _put(b, thump(sr, 110, 36, 0.7, 0.02, 0.35), 0, sr, 0.9)
    for k, (nm, t0) in enumerate((('D4', 0.0), ('A4', 0.0), ('D5', 0.18), ('A5', 0.36))):
        m = ns(d - t0, sr)
        tone = osc('saw', nhz(nm), sr, m) + 0.5 * osc('saw', nhz(nm) * 1.003, sr, m)
        tone = filt(tone, sr, [('lp', 2400, 0.7)]) * env_pts(m, sr, [(0, 0), (0.03, 1.0), (0.5, 0.7), (d - t0, 0)])
        _put(b, tone, t0, sr, 0.22)
    sw = stft_filter(white(n, r), sr, lambda tc, f: np.abs(rbj_resp(('hp', 3000 + 4000 * np.clip(tc / d, 0, 1), 0.7), f, sr)))
    b += 0.18 * nrm(sw) * env_pts(n, sr, [(0, 0), (1.2, 1.0), (1.6, 0)])
    return reverb(b, sr, size=1.4, mix=0.3)


def S_mega_arm(sr, r):
    """Mega Ring arming: bright rising arpeggio with a glassy shimmer."""
    step = 0.055
    b = jingle(sr, step, [
        dict(duty=0.125, vol=0.45, d=0.15, s=0.6, r=0.2, notes=[(0, 1, 'E5'), (1, 1, 'G#5'), (2, 1, 'B5'), (3, 1, 'E6'), (4, 8, 'G#6')]),
        dict(wave='tri', vol=0.35, notes=[(0, 4, 'E4'), (4, 8, 'B4')]),
    ], tail=0.4)
    return reverb(b + sparkle(len(b), sr, r, 0.15, 0.7, 50, level=0.25), sr, size=1.2, mix=0.35)


def S_mega_charge(sr, r):
    """Energy gathering into the crystal cocoon: sub swell, rising chord, filtered noise riser."""
    d = 1.7
    n = ns(d, sr)
    t = tt(n, sr)
    u = t / d
    y = np.zeros(n)
    for k, ratio in enumerate([1, 1.25, 1.5, 2, 3]):
        y += osc('saw' if k < 2 else 'tri', 110 * ratio * 2 ** (1.5 * u ** 1.4), sr) / (k + 1.5)
    y = filt(y, sr, [('lp', 600 + 5000 * 0.5, 0.7)])
    y = nrm(y) * env_pts(n, sr, [(0, 0), (0.2, 0.3), (1.6, 1.0), (1.7, 0)])
    sub = osc('sine', 45 + 20 * u, sr) * env_pts(n, sr, [(0, 0), (0.4, 0.8), (1.65, 1.0), (1.7, 0)])
    riser = stft_filter(white(n, r), sr, lambda tc, f: np.abs(rbj_resp(('bp', 500 * 2 ** (3.4 * np.clip(tc / d, 0, 1)), 1.8), f, sr)))
    riser = nrm(riser) * u ** 2
    return 0.5 * y + 0.45 * sub + 0.35 * riser + sparkle(n, sr, r, 0.6, 1.7, 45, level=0.2)


def S_mega_burst(sr, r):
    """The transformation completes: deep impact, crystalline crash and a triumphant major chord."""
    d = 2.2
    n = ns(d, sr)
    b = np.zeros(n)
    _put(b, thump(sr, 90, 30, 0.9, 0.02, 0.5), 0, sr, 1.0)
    crash = filt(white(ns(1.4, sr), r), sr, [('hp', 2500, 0.7)]) * env_ad(ns(1.4, sr), sr, 0.002, 1.3)
    _put(b, crash, 0, sr, 0.45)
    t = tt(n, sr)
    chord = sum(osc('saw', nhz(nm), sr, n) for nm in ('C4', 'E4', 'G4', 'C5', 'G5')) / 5
    chord = filt(chord, sr, [('lp', 3200, 0.7)]) * env_pts(n, sr, [(0, 0), (0.05, 1.0), (1.2, 0.6), (2.2, 0)])
    return reverb(b + 0.5 * chord + sparkle(n, sr, r, 0.0, 1.6, 70, level=0.25), sr, size=1.6, mix=0.3)


def S_shadow_surge(sr, r):
    """Darkness gathers: detuned low drone, sinking pitch and a breathy noise swell."""
    d = 1.8
    n = ns(d, sr)
    t = tt(n, sr)
    u = t / d
    y = osc('saw', 55 * 2 ** (-0.3 * u), sr) + osc('saw', 55.8 * 2 ** (-0.3 * u), sr) + 0.6 * osc('pulse', 27.5, sr, n)
    y = filt(y, sr, [('lp', 420, 0.9)])
    y = np.tanh(2.5 * nrm(y)) * env_pts(n, sr, [(0, 0), (0.5, 0.6), (1.7, 1.0), (1.8, 0)])
    air = stft_filter(white(n, r), sr, lambda tc, f: np.abs(rbj_resp(('bp', 900 * 2 ** (-1.5 * np.clip(tc / d, 0, 1)), 1.2), f, sr)))
    air = nrm(air) * env_pts(n, sr, [(0, 0), (1.2, 0.8), (1.8, 0)])
    return 0.75 * y + 0.35 * air


def S_shadow_burst(sr, r):
    """Shadow form unleashed: heavy distorted boom with a minor stab and a long dark tail."""
    d = 2.2
    n = ns(d, sr)
    b = np.zeros(n)
    _put(b, thump(sr, 70, 24, 1.0, 0.02, 0.6), 0, sr, 1.0)
    stab = sum(osc('saw', nhz(nm), sr, n) for nm in ('C3', 'Eb3', 'Gb3', 'C4')) / 4
    stab = np.tanh(3 * filt(stab, sr, [('lp', 1400, 0.8)])) * env_pts(n, sr, [(0, 0), (0.03, 1.0), (0.9, 0.35), (2.2, 0)])
    return reverb(b + 0.45 * stab, sr, size=1.8, mix=0.35, damp=2500.0)


def S_encounter(sr, r):
    step = 0.03
    run = ['E4', 'F4', 'F#4', 'G4', 'G#4', 'A4', 'A#4', 'B4', 'C5', 'C#5']
    b = jingle(sr, step, [
        dict(duty=0.25, vol=0.4, a=0.001, d=0.05, s=0.7, r=0.02, notes=[(i, 1, nm) for i, nm in enumerate(run)]),
        dict(duty=0.25, vol=0.45, d=0.25, s=0.55, r=0.12, vib=(14, 0.25, 0.05), notes=[(11, 18, 'A#5')]),
        dict(duty=0.5, vol=0.35, d=0.25, s=0.55, r=0.12, notes=[(11, 18, 'E5')]),
        dict(duty=0.125, vol=0.25, d=0.25, s=0.55, r=0.12, notes=[(11, 18, 'C#6')]),
        dict(wave='tri', vol=0.6, a=0.002, d=0.3, s=0.8, r=0.06, notes=[(11, 18, 'E2')]),
    ], tail=0.15)
    kit = drum_kit(sr, r)
    _put(b, kit['k'], 11 * step, sr, 0.6)
    _put(b, kit['c'], 11 * step, sr, 0.35)
    return b


def S_ui_click(sr, r):
    m = ns(0.07, sr)
    t = tt(m, sr)
    y = osc('sine', 1500 * 2 ** (-t * 4), sr) * np.exp(-t / 0.018) * np.clip(t / 0.001, 0, 1)
    return y + 0.15 * burst(sr, r, 0.07, 'hp', 4000, 0.7, 0.002)


def S_ui_open(sr, r):
    return jingle(sr, 0.055, [dict(duty=0.25, vol=0.5, a=0.001, d=0.05, s=0.35, r=0.04,
                                   notes=[(0, 1, 'D6'), (1, 1.6, 'A6')]),
                              dict(wave='sine', vol=0.25, a=0.001, d=0.05, s=0.3, r=0.04,
                                   notes=[(0, 1, 'D5'), (1, 1.6, 'A5')])], tail=0.06)


def S_ui_close(sr, r):
    return jingle(sr, 0.05, [dict(duty=0.25, vol=0.45, a=0.001, d=0.05, s=0.3, r=0.04,
                                  notes=[(0, 1, 'A6'), (1, 1.5, 'D6')]),
                             dict(wave='sine', vol=0.25, a=0.001, d=0.05, s=0.3, r=0.04,
                                  notes=[(0, 1, 'A5'), (1, 1.5, 'D5')])], tail=0.06)


def S_ui_error(sr, r):
    b = np.zeros(ns(0.3, sr))
    for k in range(2):
        m = ns(0.09, sr)
        z = osc('pulse', 120, sr, m, 0.5) + osc('pulse', 127, sr, m, 0.3)
        z = filt(z, sr, [('lp', 2200, 0.7)]) * env_pts(m, sr, [(0, 0), (0.004, 1), (0.08, 0.8), (0.09, 0)])
        _put(b, z, k * 0.13, sr, 0.5)
    return b


def S_coin(sr, r):
    b = np.zeros(ns(0.55, sr))
    _put(b, burst(sr, r, 0.03, 'hp', 5000, 0.7, 0.003), 0, sr, 0.25)
    _put(b, bell(nhz('A6'), 0.5, sr, 0.3, GLASS), 0.0, sr, 0.5)
    _put(b, bell(nhz('C#7'), 0.48, sr, 0.35, GLASS), 0.07, sr, 0.5)
    return b


def S_badge(sr, r):
    step = 0.1
    b = jingle(sr, step, [
        dict(duty=0.25, vol=0.5, d=0.2, s=0.65, r=0.15, vib=(5.5, 0.2, 0.25),
             notes=[(0, 1, 'A4'), (1, 1, 'D5'), (2, 1, 'F#5'), (3, 3, 'A5'), (6, 1, 'F#5'), (7, 1, 'A5'), (8, 2, 'B5'),
                    (10, 2, 'C#6'), (12, 12, 'D6')]),
        dict(duty=0.125, vol=0.28, notes=[(3, 3, 'F#5'), (6, 2, 'D5'), (8, 2, 'G5'), (10, 2, 'A5'), (12, 12, 'F#5')]),
        dict(duty=0.5, vol=0.18, notes=[(12, 12, 'A5')]),
        dict(wave='tri', vol=0.55, a=0.002, d=0.3, s=0.85, r=0.05,
             notes=[(0, 3, 'D3'), (3, 3, 'D3'), (6, 2, 'A2'), (8, 2, 'G2'), (10, 2, 'A2'), (12, 12, 'D3')]),
    ], tail=0.15)
    kit = drum_kit(sr, r)
    for s, h, v in ((0, 'k', 0.45), (3, 'k', 0.45), (6, 'k', 0.4), (8, 's', 0.25), (9, 's', 0.28), (10, 's', 0.32),
                    (11, 's', 0.36), (11.5, 's', 0.4), (12, 'k', 0.55), (12, 'c', 0.35)):
        _put(b, kit[h], s * step, sr, v)
    return b + sparkle(len(b), sr, r, 12 * step, 12 * step + 1.0, 25, level=0.18)


def S_heal_station(sr, r):
    step = 0.12
    b = jingle(sr, step, [
        dict(duty=0.5, vol=0.4, a=0.006, d=0.2, s=0.55, r=0.12, vib=(5, 0.12, 0.25),
             notes=[(0, 2, 'E5'), (2, 2, 'G5'), (4, 2, 'C6'), (6, 1, 'B5'), (7, 1, 'C6'), (8, 2, 'D6'), (10, 2, 'B5'),
                    (12, 8, 'C6')]),
        dict(wave='sine', vol=0.25, a=0.004, d=0.3, s=0.5, r=0.1,
             notes=[(0, 2, 'E6'), (2, 2, 'G6'), (4, 2, 'C7'), (6, 1, 'B6'), (7, 1, 'C7'), (8, 2, 'D7'), (10, 2, 'B6'),
                    (12, 8, 'C7')]),
        dict(duty=0.125, vol=0.25, notes=[(0, 6, 'C5'), (6, 6, 'G4'), (12, 8, 'E5')]),
        dict(wave='tri', vol=0.5, a=0.002, d=0.3, s=0.85, r=0.06, notes=[(0, 6, 'C3'), (6, 6, 'G2'), (12, 8, 'C3')]),
    ], tail=0.2)
    return b + sparkle(len(b), sr, r, 12 * step, 12 * step + 0.7, 20, level=0.15)


def S_exclaim(sr, r):
    b = np.zeros(ns(0.5, sr))
    m = ns(0.36, sr)
    t = tt(m, sr)
    semi = 15 * np.clip(t / 0.06, 0, 1) ** 0.7 + 0.4 * np.sin(TAU * 12 * t) * np.clip((t - 0.08) / 0.05, 0, 1)
    y = osc('pulse', nhz('D#5') * 2 ** (semi / 12), sr, duty=0.25)
    y2 = osc('pulse', nhz('A#4') * 2 ** (semi / 12), sr, duty=0.125)
    e = env_pts(m, sr, [(0, 0), (0.005, 1), (0.25, 0.7), (0.36, 0)])
    _put(b, (0.55 * y + 0.3 * y2) * e, 0, sr)
    _put(b, burst(sr, r, 0.12, 'hp', 3000, 0.7, 0.03), 0.0, sr, 0.3)
    return b


def S_status_burn(sr, r):
    b = np.zeros(ns(0.7, sr))
    _put(b, whoosh(sr, r, 0.45, 400, 3200, 0.9, 0.3, 1.2), 0, sr, 0.6)
    _put(b, crackle(sr, r, 0.65, 120, 2000, 0.25), 0.03, sr, 0.45)
    _put(b, thump(sr, 120, 55, 0.25, 0.04, 0.08), 0, sr, 0.35)
    return b


def S_status_poison(sr, r):
    b = np.zeros(ns(0.75, sr))
    for k in range(7):
        L = r.uniform(0.04, 0.07)
        m = ns(L, sr)
        t = tt(m, sr)
        f = r.uniform(250, 700) * (1 + 1.4 * (t / L) ** 1.3)
        _put(b, osc('sine', f, sr) * env_ad(m, sr, 0.002, L / 2.5), 0.03 + k * 0.085 + r.uniform(0, 0.03), sr, r.uniform(0.4, 0.7))
    m = ns(0.6, sr)
    t = tt(m, sr)
    tone = osc('tri', 320 * 2 ** ((np.sin(TAU * 7 * t) - 4 * t / 0.6) / 12), sr) * env_pts(m, sr, [(0, 0), (0.05, 1), (0.6, 0)])
    _put(b, filt(tone, sr, [('lp', 1500, 0.7)]), 0.0, sr, 0.35)
    return b


def S_status_paralyze(sr, r):
    b = np.zeros(ns(0.65, sr))
    t0 = 0.0
    for k in range(4):
        L = r.uniform(0.04, 0.09)
        m = ns(L, sr)
        f = np.repeat(r.uniform(1200, 3200, m // ns(0.005, sr) + 2), ns(0.005, sr))[:m]
        z = osc('pulse', f, sr, duty=0.125) * 0.7 + 0.3 * white(m, r)
        _put(b, z * env_pts(m, sr, [(0, 0), (0.003, 1), (L * 0.7, 0.8), (L, 0)]), t0, sr, r.uniform(0.5, 0.8))
        t0 += L + r.uniform(0.04, 0.1)
    _put(b, crackle(sr, r, 0.6, 200, 4000, 0.2), 0, sr, 0.2)
    return b


def S_status_freeze(sr, r):
    b = np.zeros(ns(0.95, sr))
    _put(b, crackle(sr, r, 0.3, 400, 5000, 0.12), 0, sr, 0.4)
    for i, nm in enumerate(['C7', 'G7', 'D7']):
        _put(b, bell(nhz(nm) * 0.5, 0.8, sr, 0.4, GLASS), 0.05 + 0.06 * i, sr, 0.3)
    n = len(b)
    sh = filt(white(n, r), sr, [('bp', 7000, 2.0)]) * env_pts(n, sr, [(0, 0), (0.15, 1), (0.95, 0)])
    return b + 0.08 * nrm(sh)


def S_status_sleep(sr, r):
    b = jingle(sr, 0.13, [dict(wave='sine', vol=0.5, a=0.02, d=0.3, s=0.6, r=0.2, vib=(4, 0.25, 0.1),
                               notes=[(0, 2, 'E5'), (2, 2, 'C5'), (4, 3, 'A4')]),
                          dict(wave='tri', vol=0.15, a=0.02, d=0.3, s=0.6, r=0.2, notes=[(0, 7, 'A3')])], tail=0.35)
    n = len(b)
    br = filt(white(n, r), sr, [('lp', 1000, 0.7)]) * env_pts(n, sr, [(0, 0), (0.5, 1), (n / sr, 0)], 1.5)
    return b + 0.08 * nrm(br)


# ---- move fx (type-agnostic) ------------------------------------------------------------------
def M_tackle(sr, r):
    b = np.zeros(ns(0.45, sr))
    _put(b, whoosh(sr, r, 0.18, 600, 1800, 1.0, 0.7), 0, sr, 0.4)
    _put(b, thump(sr, 150, 50, 0.3, 0.03, 0.1), 0.15, sr, 1.0)
    _put(b, burst(sr, r, 0.08, 'lp', 1500, 0.7, 0.03), 0.15, sr, 0.45)
    return b


def M_bite(sr, r):
    b = np.zeros(ns(0.38, sr))
    for s in (0.0, 0.13):
        m = ns(0.12, sr)
        c = np.clip(nrm(filt(white(m, r), sr, [('bp', 1600, 1.5)])) * 2.5, -1, 1) * env_ad(m, sr, 0.001, 0.025)
        _put(b, c, s, sr, 0.5)
        _put(b, burst(sr, r, 0.02, 'hp', 5000, 0.7, 0.003), s, sr, 0.35)
        _put(b, thump(sr, 220, 90, 0.1, 0.01, 0.04), s, sr, 0.5)
    return b


def M_slash(sr, r):
    b = np.zeros(ns(0.45, sr))
    _put(b, whoosh(sr, r, 0.2, 6000, 1500, 2.5, 0.6, 1.2), 0, sr, 0.6)
    m = ns(0.3, sr)
    t = tt(m, sr)
    ring = (np.sin(TAU * 3400 * t) + 0.6 * np.sin(TAU * 5150 * t) + 0.3 * np.sin(TAU * 7300 * t)) * np.exp(-t / 0.08)
    _put(b, ring * np.clip(t / 0.002, 0, 1), 0.11, sr, 0.15)
    _put(b, burst(sr, r, 0.05, 'hp', 2500, 0.7, 0.01), 0.11, sr, 0.3)
    return b


def M_punch(sr, r):
    b = np.zeros(ns(0.4, sr))
    _put(b, whoosh(sr, r, 0.12, 400, 1200, 1.0, 0.8), 0, sr, 0.35)
    _put(b, thump(sr, 130, 45, 0.28, 0.025, 0.09), 0.1, sr, 1.0)
    _put(b, burst(sr, r, 0.05, 'bp', 900, 1.0, 0.012), 0.1, sr, 0.5)
    return b


def M_kick(sr, r):
    b = np.zeros(ns(0.4, sr))
    _put(b, whoosh(sr, r, 0.16, 800, 3000, 1.5, 0.8), 0, sr, 0.4)
    _put(b, burst(sr, r, 0.04, 'hp', 2500, 0.7, 0.008), 0.14, sr, 0.55)
    _put(b, thump(sr, 180, 70, 0.2, 0.02, 0.07), 0.14, sr, 0.9)
    return b


def M_projectile(sr, r):
    b = np.zeros(ns(0.6, sr))
    m = ns(0.14, sr)
    t = tt(m, sr)
    pew = osc('pulse', 1800 * (500 / 1800) ** (t / 0.14), sr, duty=0.25) * env_ad(m, sr, 0.002, 0.06)
    _put(b, filt(pew, sr, [('lp', 6000, 0.7)]), 0, sr, 0.5)
    _put(b, whoosh(sr, r, 0.3, 1500, 700, 1.5, 0.5), 0.08, sr, 0.35)
    _put(b, thump(sr, 300, 100, 0.15, 0.01, 0.04), 0.4, sr, 0.6)
    _put(b, burst(sr, r, 0.06, 'bp', 2000, 0.8, 0.012), 0.4, sr, 0.4)
    return b


def M_beam(sr, r):
    b = np.zeros(ns(1.15, sr))
    m = ns(0.25, sr)
    t = tt(m, sr)
    charge = osc('sine', 300 * 4 ** (t / 0.25), sr) * env_pts(m, sr, [(0, 0), (0.25, 1)]) * (0.7 + 0.3 * np.sin(TAU * 30 * t))
    _put(b, charge, 0, sr, 0.35)
    m = ns(0.8, sr)
    t = tt(m, sr)
    wob = 2 ** (0.3 * np.sin(TAU * 30 * t) / 12)
    beam = osc('saw', 220 * wob, sr) + osc('saw', 221.7 * wob, sr) + 0.6 * osc('pulse', 440 * wob, sr, duty=0.25)
    beam = filt(beam, sr, [('lp', 3000, 0.7)]) + 0.3 * filt(white(m, r), sr, [('hp', 6000, 0.7)])
    _put(b, nrm(beam) * env_pts(m, sr, [(0, 0), (0.02, 1), (0.6, 0.85), (0.8, 0)]), 0.25, sr, 0.6)
    return b


def M_burst(sr, r):
    d = 1.0
    n = ns(d, sr)
    y = stft_filter(white(n, r), sr, lambda tc, f: np.abs(rbj_resp(('lp', 6000 * (300 / 6000) ** np.clip(tc / 0.6, 0, 1), 0.8), f, sr)))
    y = nrm(y) * env_ad(n, sr, 0.002, 0.2)
    b = np.zeros(n)
    _put(b, y, 0, sr, 0.7)
    _put(b, thump(sr, 90, 30, 0.6, 0.05, 0.25), 0, sr, 0.8)
    _put(b, crackle(sr, r, 0.7, 60, 1500, 0.3), 0.1, sr, 0.25)
    return b


def M_wave(sr, r):
    d = 1.1
    n = ns(d, sr)
    t = tt(n, sr)
    fc = lambda tc: 300 * 5 ** (np.sin(np.pi * np.clip(tc / d, 0, 1) * 2) ** 2)
    y = nrm(stft_filter(white(n, r), sr, lambda tc, f: np.abs(rbj_resp(('bp', fc(tc), 0.9), f, sr))))
    e = env_pts(n, sr, [(0, 0), (0.3, 1), (0.55, 0.6), (0.8, 0.9), (d, 0)])
    low = osc('sine', 70 + 15 * np.sin(TAU * 1.5 * t), sr) * e
    hiss = filt(white(n, r), sr, [('hp', 5000, 0.7)]) * e
    return 0.7 * y * e + 0.35 * low + 0.06 * nrm(hiss)


def M_rain(sr, r):
    d = 1.2
    n = ns(d, sr)
    b = np.zeros(n)
    for _ in range(60):
        m = ns(0.03, sr)
        t = tt(m, sr)
        f0 = r.uniform(2000, 5000)
        _put(b, osc('sine', f0 * 0.6 ** (t / 0.015), sr) * env_ad(m, sr, 0.0005, 0.008), r.uniform(0, d - 0.05), sr, r.uniform(0.2, 0.6))
    bed = filt(white(n, r), sr, [('bp', 4500, 0.8)])
    e = env_pts(n, sr, [(0, 0), (0.2, 1), (0.9, 1), (d, 0)])
    return (b + 0.12 * nrm(bed)) * e


def M_spikes(sr, r):
    b = np.zeros(ns(0.8, sr))
    for k in range(6):
        s = 0.02 + k * 0.09 + r.uniform(0, 0.03)
        f = r.uniform(1800, 3200)
        _put(b, bell(f, 0.3, sr, r.uniform(0.08, 0.15), ((1.0, 1.0, 1.0), (2.4, 0.5, 0.6), (3.9, 0.3, 0.4), (5.6, 0.15, 0.25))), s, sr, 0.4)
        _put(b, burst(sr, r, 0.03, 'hp', 4000, 0.7, 0.006), s, sr, 0.2)
    return b


def M_aura(sr, r):
    d = 1.3
    n = ns(d, sr)
    t = tt(n, sr)
    y = np.zeros(n)
    for f, a in ((220, 1.0), (330, 0.7), (440, 0.6), (660, 0.3), (1320, 0.12)):
        y += a * (osc('sine', f, sr, n) + 0.5 * osc('sine', f * 1.004, sr, n))
    y *= 0.75 + 0.25 * np.sin(TAU * 5 * t)
    air = filt(white(n, r), sr, [('lp', 2500, 0.7)])
    e = env_pts(n, sr, [(0, 0), (0.4, 1), (0.7, 1), (d, 0)], 1.3)
    return (nrm(y) + 0.08 * nrm(air)) * e


def M_orb(sr, r):
    b = np.zeros(ns(1.0, sr))
    m = ns(0.7, sr)
    t = tt(m, sr)
    f = 300 * 2 ** (t * 1.2) * (1 + 0.15 * np.sin(TAU * 12 * t))
    y = np.sin(TAU * osc_phase(f, sr) + 1.5 * np.sin(TAU * osc_phase(f * 2, sr)))
    _put(b, y * env_pts(m, sr, [(0, 0), (0.1, 1), (0.65, 0.9), (0.7, 0)]), 0, sr, 0.5)
    _put(b, burst(sr, r, 0.1, 'bp', 2500, 0.8, 0.02), 0.68, sr, 0.5)
    _put(b, bell(1200, 0.3, sr, 0.15), 0.68, sr, 0.35)
    return b


def M_breath(sr, r):
    d = 1.1
    n = ns(d, sr)
    y = stft_filter(white(n, r), sr, lambda tc, f: formant_gain(f, [500, 1400, 2600], sr) * (f / 500 + 1) ** -0.4)
    am = 0.75 + 0.25 * np.sin(TAU * osc_phase(18 + 4 * smooth_noise(n, 8, sr, r), sr))
    e = env_pts(n, sr, [(0, 0), (0.12, 1), (0.8, 0.9), (d, 0)])
    return 0.8 * nrm(y) * am * e + 0.25 * crackle(sr, r, d, 80, 1500) * e


def M_quake(sr, r):
    d = 1.6
    n = ns(d, sr)
    t = tt(n, sr)
    rum = nrm(filt(white(n, r), sr, [('lp', 120, 0.7), ('lp', 120, 0.7)]))
    rum *= 0.6 + 0.4 * np.abs(smooth_noise(n, 8, sr, r))
    sub = osc('sine', 40 * 2 ** (0.5 * smooth_noise(n, 3, sr, r) / 12), sr)
    cl = np.zeros(n)
    for _ in range(25):
        m = ns(0.03, sr)
        _put(cl, white(m, r) * np.exp(-tt(m, sr) / 0.006), r.uniform(0.05, d - 0.3), sr, r.uniform(0.3, 1.0))
    cl = filt(cl, sr, [('lp', 2000, 0.7)])
    e = env_pts(n, sr, [(0, 0), (0.1, 1), (1.0, 0.8), (d, 0)])
    return (0.8 * rum + 0.5 * sub + 0.3 * nrm(cl)) * e


def M_storm(sr, r):
    d = 1.5
    n = ns(d, sr)
    t = tt(n, sr)
    wind = stft_filter(white(n, r), sr, lambda tc, f: np.abs(rbj_resp(('bp', 700 * 2 ** (0.8 * np.sin(TAU * 0.9 * tc)), 1.5), f, sr)))
    wind = nrm(wind) * env_pts(n, sr, [(0, 0), (0.3, 1), (1.1, 0.8), (d, 0)])
    b = 0.35 * wind
    _put(b, burst(sr, r, 0.1, 'hp', 2000, 0.7, 0.03), 0.25, sr, 0.8)
    m = ns(1.2, sr)
    thunder = nrm(filt(white(m, r), sr, [('lp', 200, 0.7)])) * env_ad(m, sr, 0.02, 0.35)
    _put(b, thunder, 0.27, sr, 0.9)
    return b


def M_heal(sr, r):
    b = np.zeros(ns(1.0, sr))
    for i, nm in enumerate(['C6', 'D6', 'E6', 'G6', 'A6', 'C7', 'D7', 'E7']):
        _put(b, bell(nhz(nm), 0.4, sr, 0.18), i * 0.07, sr, 0.25)
    n = len(b)
    pad = osc('sine', nhz('C5'), sr, n) + 0.6 * osc('sine', nhz('G5'), sr, n)
    return b + 0.12 * pad * env_pts(n, sr, [(0, 0), (0.3, 1), (1.0, 0)], 1.5)


def M_shield(sr, r):
    b = np.zeros(ns(1.0, sr))
    m = ns(0.6, sr)
    v = osc('saw', 150, sr, m) + osc('saw', 151.3, sr, m) + osc('saw', 148.8, sr, m)
    v = stft_filter(v, sr, lambda tc, f: np.abs(rbj_resp(('lp', 200 * 20 ** np.clip(tc / 0.4, 0, 1), 1.5), f, sr)))
    _put(b, nrm(v) * env_pts(m, sr, [(0, 0), (0.05, 1), (0.45, 1), (0.6, 0)]), 0, sr, 0.45)
    _put(b, bell(2400, 0.5, sr, 0.35, GLASS), 0.42, sr, 0.35)
    return b


def M_buff(sr, r):
    m = ns(0.05, sr)
    b = np.zeros(ns(0.75, sr))
    for k in range(8):
        f = 330 * 2 ** (2 * k / 12)
        _put(b, osc('pulse', f, sr, m, 0.25) * env_pts(m, sr, [(0, 0), (0.003, 1), (0.05, 0.6)]), k * 0.05, sr, 0.4)
    m2 = ns(0.3, sr)
    t = tt(m2, sr)
    hold = osc('pulse', 330 * 2 ** ((16 + 0.3 * np.sin(TAU * 10 * t)) / 12), sr, duty=0.25) * env_pts(m2, sr, [(0, 0.6), (0.3, 0)])
    _put(b, hold, 0.4, sr, 0.4)
    return b + sparkle(len(b), sr, r, 0.2, 0.65, 30, level=0.15)


def M_debuff(sr, r):
    b = np.zeros(ns(0.85, sr))
    for k in range(6):
        m = ns(0.12, sr)
        t = tt(m, sr)
        f = 700 * 2 ** ((-2 * k + 0.6 * np.sin(TAU * 9 * t)) / 12)
        _put(b, osc('pulse', f, sr, duty=0.5) * env_pts(m, sr, [(0, 0), (0.005, 1), (0.12, 0.3)]), k * 0.11, sr, 0.4)
    return filt(b, sr, [('lp', 1800, 0.7)])


def M_song(sr, r):
    b = jingle(sr, 0.12, [dict(wave='sine', vol=0.5, a=0.01, d=0.3, s=0.7, r=0.15, vib=(5.5, 0.3, 0.12),
                               notes=[(0, 2, 'A5'), (2, 1, 'C6'), (3, 1, 'D6'), (4, 3, 'E6'), (7, 1, 'D6'), (8, 3, 'C6')]),
                          dict(wave='tri', vol=0.25, a=0.01, d=0.3, s=0.7, r=0.15,
                               notes=[(0, 2, 'A4'), (2, 1, 'C5'), (3, 1, 'D5'), (4, 3, 'E5'), (7, 1, 'D5'), (8, 3, 'C5')])],
               tail=0.25)
    return echo(b, sr, 0.18, 0.35, 2, 0.3)


def M_generic(name):
    def fn(sr, r):
        b = np.zeros(ns(0.5, sr))
        _put(b, whoosh(sr, r, 0.2, r.uniform(400, 1500), r.uniform(1500, 4000), 1.2, 0.7), 0, sr, 0.5)
        _put(b, thump(sr, r.uniform(120, 220), 50, 0.3, 0.03, 0.08), 0.18, sr, 0.9)
        return b
    return fn


MOVE_FX = ['tackle', 'bite', 'slash', 'punch', 'kick', 'projectile', 'beam', 'burst', 'wave', 'rain', 'spikes',
           'aura', 'orb', 'breath', 'quake', 'storm', 'heal', 'shield', 'buff', 'debuff', 'song']

# name -> (fn, category, peak dB)
SFX = {
    'capsule_throw': (S_capsule_throw, 'player', -3), 'capsule_hit': (S_capsule_hit, 'player', -3),
    'capsule_shake': (S_capsule_shake, 'player', -5), 'capture_success': (S_capture_success, 'ui', -3),
    'capture_fail': (S_capture_fail, 'ui', -3), 'sendout': (S_sendout, 'player', -3), 'recall': (S_recall, 'player', -3),
    'hit': (S_hit, 'neutral', -3), 'hit_super': (S_hit_super, 'neutral', -2), 'hit_weak': (S_hit_weak, 'neutral', -7),
    'miss': (S_miss, 'neutral', -5), 'faint': (S_faint, 'neutral', -3), 'stat_up': (S_stat_up, 'neutral', -4),
    'stat_down': (S_stat_down, 'neutral', -4), 'heal': (S_heal, 'neutral', -4), 'level_up': (S_level_up, 'ui', -3),
    'evolve_start': (S_evolve_start, 'ui', -3), 'evolve_done': (S_evolve_done, 'ui', -3),
    'signature': (S_signature, 'ui', -3), 'mega_arm': (S_mega_arm, 'ui', -4), 'mega_charge': (S_mega_charge, 'ui', -3), 'mega_burst': (S_mega_burst, 'ui', -2),
    'shadow_surge': (S_shadow_surge, 'ui', -3), 'shadow_burst': (S_shadow_burst, 'ui', -2),
    'encounter': (S_encounter, 'ui', -3), 'ui_click': (S_ui_click, 'ui', -9), 'ui_open': (S_ui_open, 'ui', -7),
    'ui_close': (S_ui_close, 'ui', -8), 'ui_error': (S_ui_error, 'ui', -7), 'coin': (S_coin, 'ui', -5),
    'badge': (S_badge, 'ui', -3), 'heal_station': (S_heal_station, 'ui', -3), 'exclaim': (S_exclaim, 'ui', -3),
    'status_burn': (S_status_burn, 'neutral', -4), 'status_poison': (S_status_poison, 'neutral', -4),
    'status_paralyze': (S_status_paralyze, 'neutral', -5), 'status_freeze': (S_status_freeze, 'neutral', -4),
    'status_sleep': (S_status_sleep, 'neutral', -5),
}
for _fx in MOVE_FX:
    SFX['move_' + _fx] = (globals()['M_' + _fx], 'neutral', -3)


def synth_sfx(name, sr=SR_SFX):
    if name in SFX:
        fn, cat, pk = SFX[name]
    else:  # an fx style that appeared in moves.json after this file was written
        fn, pk = M_generic(name), -3
    x = fn(sr, rng_of('sfx', name))
    return finish(x, sr, pk, hp=30.0, soft=0.3, fi=0.0005, fo=0.01, max_len=4.0)


# =============================================================================================
# encoding, tasks, cache, manifest
# =============================================================================================
def encode_ogg(x, sr, path, q=3.0, max_bytes=None, min_q=0.0):
    tmp = path + '.tmp.ogg'
    data = np.ascontiguousarray(x, dtype='<f4').tobytes()
    while True:
        cmd = [FFMPEG, '-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', '1',
               '-i', 'pipe:0', '-map_metadata', '-1', '-c:a', 'libvorbis', '-q:a', f'{q:g}',
               '-fflags', '+bitexact', '-flags:a', '+bitexact', tmp]
        subprocess.run(cmd, input=data, check=True, capture_output=True)
        size = os.path.getsize(tmp)
        if max_bytes is None or size <= max_bytes or q <= min_q:
            break
        q = max(min_q, q - 0.5)
    os.replace(tmp, path)
    return size, q


def render_task(task):
    t0 = time.time()
    kind, name = task['kind'], task['name']
    if kind == 'cry':
        x, sr = synth_cry(task['params']), SR_CRY
        size, q = encode_ogg(x, sr, task['path'], 3.0, CRY_MAX_BYTES, -1.0)
    elif kind == 'sfx':
        x, sr = synth_sfx(name), SR_SFX
        size, q = encode_ogg(x, sr, task['path'], 3.0)
    else:
        x, sr = render_song(name, SONGS[name]), SR_MUS
        size, q = encode_ogg(x, sr, task['path'], 3.0, MUSIC_MAX_BYTES, 1.0)
    return dict(rel=task['rel'], hash=task['hash'], bytes=size, q=q, dur=round(len(x) / sr, 3),
                peak=round(float(np.abs(x).max()), 4), secs=round(time.time() - t0, 3))


def _salvage_json_array(text):
    """Parse as many complete objects as possible from a (possibly truncated) JSON array."""
    dec = json.JSONDecoder()
    i = text.find('[')
    out = []
    if i < 0:
        return out
    i += 1
    while True:
        while i < len(text) and text[i] in ' \t\r\n,':
            i += 1
        if i >= len(text) or text[i] != '{':
            break
        try:
            obj, i = dec.raw_decode(text, i)
        except json.JSONDecodeError:
            break
        out.append(obj)
    return out


def load_species(path):
    if not os.path.exists(path):
        print(f'[audio] note: {path} not found - no cries generated', file=sys.stderr)
        return []
    with open(path, encoding='utf-8') as fh:
        text = fh.read()
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        data = _salvage_json_array(text)
        print(f'[audio] warning: {path} is incomplete JSON, salvaged {len(data)} entries', file=sys.stderr)
    if isinstance(data, dict):
        data = data.get('species') or list(data.values())
    raw = [s for s in data if isinstance(s, dict) and isinstance(s.get('key'), str) and re.fullmatch(r'[a-z0-9_]+', s['key'])]
    # family: explicit, else follow evolution links back to the root
    parent = {}
    for s in raw:
        for ev in s.get('evolves') or []:
            if isinstance(ev, dict) and isinstance(ev.get('to'), str):
                parent.setdefault(ev['to'], s['key'])
    out, seen = [], set()
    for s in raw:
        if s['key'] in seen:
            continue
        seen.add(s['key'])
        fam = s.get('family')
        if not isinstance(fam, str) or not fam:
            fam, hops = s['key'], 0
            while fam in parent and hops < 5:
                fam, hops = parent[fam], hops + 1
        look = s.get('look') if isinstance(s.get('look'), dict) else {}
        types = [t for t in (s.get('types') or []) if t in TYPE_T] or ['beast']
        try:
            height = float(s.get('height') or 1.0)
        except (TypeError, ValueError):
            height = 1.0
        try:
            stage = int(s.get('stage') or 1)
        except (TypeError, ValueError):
            stage = 1
        out.append(dict(key=s['key'], types=types[:2], height=round(height, 3), stage=stage,
                        rarity=str(s.get('rarity') or 'common'), family=fam,
                        plan=str(look.get('plan') or 'quad'), eyes=str(look.get('eyes') or 'round'),
                        mouth=str(look.get('mouth') or 'smile'), id=s.get('id', 0)))
    return out


def load_fx(path):
    fx = list(MOVE_FX)
    try:
        with open(path, encoding='utf-8') as fh:
            moves = json.load(fh)
        for m in moves if isinstance(moves, list) else []:
            f = m.get('fx') if isinstance(m, dict) else None
            if isinstance(f, str) and re.fullmatch(r'[a-z0-9_]+', f) and f not in fx:
                fx.append(f)
    except (OSError, json.JSONDecodeError):
        pass
    return fx


def build_tasks(species, fx, only):
    tasks = []
    if 'cry' in only:
        for p in species:
            params = {k: v for k, v in p.items() if k != 'id'}
            legend = p['rarity'] in ('legendary', 'mythic')
            tasks.append(dict(kind='cry', name=p['key'], event=f"dbmon.cry.{p['key']}", rel=f"{SOUND_ROOT}/cry/{p['key']}",
                              params=params, category='neutral', volume=1.0, stream=False,
                              min_distance=8.0 if legend else 4.0, max_distance=64.0 if legend else 32.0))
    if 'sfx' in only:
        names = [n for n in SFX if not n.startswith('move_')] + ['move_' + f for f in fx]
        for n in names:
            cat = SFX[n][1] if n in SFX else 'neutral'
            tasks.append(dict(kind='sfx', name=n, event=f'dbmon.sfx.{n}', rel=f'{SOUND_ROOT}/sfx/{n}', params={'name': n},
                              category=cat, volume=1.0, stream=False,
                              min_distance=1.0 if cat == 'ui' else 4.0, max_distance=16.0 if cat == 'ui' else 32.0))
    if 'music' in only:
        for n in SONGS:
            tasks.append(dict(kind='music', name=n, event=f'dbmon.music.{n}', rel=f'{SOUND_ROOT}/music/{n}',
                              params={'name': n}, category='music', volume=0.8, stream=True,
                              min_distance=1.0, max_distance=64.0))
    return tasks


def make_preview(out_dir, preview_dir, species):
    """Concatenate a few cries, two jingles and the first 20 s of two battle themes into one MP3."""
    sr = 44100

    def dec(rel, max_s=None):
        cmd = [FFMPEG, '-hide_banner', '-loglevel', 'error', '-i', os.path.join(out_dir, rel + '.ogg')]
        if max_s:
            cmd += ['-t', str(max_s)]
        cmd += ['-f', 'f32le', '-ac', '1', '-ar', str(sr), 'pipe:1']
        return np.frombuffer(subprocess.run(cmd, check=True, capture_output=True).stdout, '<f4').astype(float)

    picks, used_t, used_p = [], set(), set()
    pool = sorted(species, key=lambda p: seed_of('preview', p['key']))
    legend = [p for p in pool if p['rarity'] in ('legendary', 'mythic')]
    for p in pool:
        if len(picks) >= (5 if legend else 6):
            break
        if p['types'][0] in used_t or p['plan'] in used_p:
            continue
        picks.append(p)
        used_t.add(p['types'][0])
        used_p.add(p['plan'])
    if legend:
        picks.append(legend[0])
    gap = lambda s: np.zeros(int(s * sr))
    segs, listing = [], []
    for p in picks:
        if os.path.exists(os.path.join(out_dir, f"{SOUND_ROOT}/cry/{p['key']}.ogg")):
            segs += [dec(f"{SOUND_ROOT}/cry/{p['key']}"), gap(0.45)]
            listing.append(f"cry:{p['key']}")
    for n in ('capture_success', 'level_up'):
        if os.path.exists(os.path.join(out_dir, f'{SOUND_ROOT}/sfx/{n}.ogg')):
            segs += [gap(0.3), dec(f'{SOUND_ROOT}/sfx/{n}'), gap(0.6)]
            listing.append(f'sfx:{n}')
    for n in ('battle_wild', 'battle_champion'):
        if os.path.exists(os.path.join(out_dir, f'{SOUND_ROOT}/music/{n}.ogg')):
            m = dec(f'{SOUND_ROOT}/music/{n}', 20)
            k = int(1.5 * sr)
            m[-k:] *= np.linspace(1, 0, k) ** 2
            segs += [m, gap(0.8)]
            listing.append(f'music:{n} (first 20 s)')
    if not segs:
        return None, []
    x = np.concatenate(segs).astype('<f4')
    os.makedirs(preview_dir, exist_ok=True)
    path = os.path.join(preview_dir, 'dbmons_audio_preview.mp3')
    subprocess.run([FFMPEG, '-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', '1',
                    '-i', 'pipe:0', '-c:a', 'libmp3lame', '-b:a', '96k', path], input=x.tobytes(), check=True)
    return path, listing


def main(argv=None):
    ap = argparse.ArgumentParser(description='DBMon procedural audio generator')
    ap.add_argument('--data', default='data', help='data folder (species.json, moves.json)')
    ap.add_argument('--out', required=True, help='output folder (sounds/dbmon/... + sound_manifest.json)')
    ap.add_argument('--jobs', type=int, default=os.cpu_count() or 2)
    ap.add_argument('--only', default='cry,sfx,music', help='comma list of cry,sfx,music')
    ap.add_argument('--force', action='store_true', help='ignore the cache and re-render everything')
    ap.add_argument('--preview', default=None, help='also write <dir>/dbmons_audio_preview.mp3')
    args = ap.parse_args(argv)
    t_start = time.time()
    only = set(x.strip() for x in args.only.split(',') if x.strip())

    species = load_species(os.path.join(args.data, 'species.json'))
    fx = load_fx(os.path.join(args.data, 'moves.json'))
    tasks = build_tasks(species, fx, only)

    with open(os.path.abspath(__file__), 'rb') as fh:
        code_hash = hashlib.sha1(fh.read()).hexdigest()
    os.makedirs(args.out, exist_ok=True)
    cache_path = os.path.join(args.out, CACHE_NAME)
    try:
        with open(cache_path, encoding='utf-8') as fh:
            cache = json.load(fh)
        if not isinstance(cache.get('files'), dict):
            raise ValueError
    except (OSError, ValueError, json.JSONDecodeError, AttributeError):
        cache = {'files': {}}
    files = cache['files']

    todo = []
    for t in tasks:
        t['hash'] = hashlib.sha1(json.dumps([code_hash, t['kind'], t['params']], sort_keys=True).encode()).hexdigest()
        t['path'] = os.path.join(args.out, t['rel'] + '.ogg')
        os.makedirs(os.path.dirname(t['path']), exist_ok=True)
        if args.force or files.get(t['rel'], {}).get('hash') != t['hash'] or not os.path.exists(t['path']):
            todo.append(t)
    # longest jobs first for better packing
    order = {'music': 0, 'sfx': 1, 'cry': 2}
    todo.sort(key=lambda t: order[t['kind']])

    results = []
    if todo:
        if args.jobs > 1 and len(todo) > 1:
            ctx = mp.get_context('fork') if 'fork' in mp.get_all_start_methods() else None
            with ProcessPoolExecutor(max_workers=args.jobs, mp_context=ctx) as ex:
                results = list(ex.map(render_task, todo, chunksize=1))
        else:
            results = [render_task(t) for t in todo]
    for res in results:
        files[res['rel']] = {k: res[k] for k in ('hash', 'bytes', 'q', 'dur', 'peak')}

    # remove files we generated earlier that are no longer produced (e.g. a species was renamed)
    live = {t['rel'] for t in tasks}
    for rel in list(files):
        kind = rel.split('/')[2] if rel.count('/') >= 3 else ''
        if rel not in live and kind in only:
            p = os.path.join(args.out, rel + '.ogg')
            if os.path.exists(p):
                os.remove(p)
            del files[rel]

    manifest = {}
    for t in sorted(tasks, key=lambda t: t['event']):
        if not os.path.exists(t['path']):
            continue
        manifest[t['event']] = dict(file=t['rel'], category=t['category'], volume=t['volume'], pitch=1.0,
                                    stream=t['stream'], min_distance=t['min_distance'], max_distance=t['max_distance'])
    # keep entries of kinds not regenerated in this run (when --only is used)
    man_path = os.path.join(args.out, 'sound_manifest.json')
    if only != {'cry', 'sfx', 'music'} and os.path.exists(man_path):
        try:
            with open(man_path, encoding='utf-8') as fh:
                old = json.load(fh)
            for k, v in old.items():
                kind = k.split('.')[1] if k.count('.') >= 2 else ''
                if kind not in only and k not in manifest and os.path.exists(os.path.join(args.out, v['file'] + '.ogg')):
                    manifest[k] = v
            manifest = dict(sorted(manifest.items()))
        except (OSError, ValueError, KeyError, AttributeError):
            pass
    with open(man_path, 'w', encoding='utf-8') as fh:
        json.dump(manifest, fh, indent=1)
        fh.write('\n')
    with open(cache_path, 'w', encoding='utf-8') as fh:
        json.dump(cache, fh, indent=0, sort_keys=True)

    total = sum(os.path.getsize(os.path.join(args.out, v['file'] + '.ogg')) for v in manifest.values())
    counts = {k: sum(1 for e in manifest if e.split('.')[1] == k) for k in ('cry', 'sfx', 'music')}
    print(f"[audio] {len(manifest)} events ({counts['cry']} cries, {counts['sfx']} sfx, {counts['music']} music); "
          f"rendered {len(results)}, cached {len(tasks) - len(todo)}; {total / 1024:.0f} KiB; "
          f"{time.time() - t_start:.1f} s")
    if args.preview:
        path, listing = make_preview(args.out, args.preview, species)
        if path:
            print(f'[audio] preview: {path} ({os.path.getsize(path) / 1024:.0f} KiB): ' + ', '.join(listing))
    return 0


if __name__ == '__main__':
    sys.exit(main())
