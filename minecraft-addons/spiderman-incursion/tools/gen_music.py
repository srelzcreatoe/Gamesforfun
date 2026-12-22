"""Original soundtrack for the add-on, composed and synthesised from scratch (no samples, no
existing melodies). Writes stereo OGG Vorbis files into packs/RP/sounds/spidey/music/.

Tracks
  theme      "Web of Destiny"    - heroic main theme (swinging around the overworld)
  symbiote   "Black Tide"        - dark choir and taiko (the symbiote saga / black suit)
  incursion  "Broken Earth"      - eerie ambience for the ruined city
  boss       "Claws & Katanas"   - battle music for the boss fights
  victory    "Brand New Day"     - short fanfare when a saga is complete
  rooftops   "Rooftops at Six"   - light, quick second swinging track
  doomsday   "Two Sunsets"       - the Doomsday saga: a slow march under a dying sky
  doom       "Kneel"             - Doctor Doom and the God Emperor (organ, choir, war drums)
  battleworld "Patchwork World"  - exploring Battleworld
  farewell   "Be Careful, Come Home" - quiet piano for goodbyes and endings
"""
import os
import subprocess
import sys
import wave

import numpy as np
from scipy.signal import butter, fftconvolve, lfilter, sosfilt

SR = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), 'packs', 'RP', 'sounds', 'spidey', 'music')
rng = np.random.default_rng(616)
hum = np.random.default_rng(42)   # the players' hands


def mtof(m):
    return 440.0 * 2 ** ((m - 69) / 12)


NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def n(name):
    """'D4', 'Bb3', 'F#5' -> midi"""
    base = NOTE[name[0]]
    i = 1
    while i < len(name) and name[i] in '#b':
        base += 1 if name[i] == '#' else -1
        i += 1
    return base + 12 * (int(name[i:]) + 1)


# ---------------------------------------------------------------- dsp helpers
def lp(x, fc, order=2):
    sos = butter(order, min(fc, SR * 0.45) / (SR / 2), 'low', output='sos')
    return sosfilt(sos, x)


def hp(x, fc, order=2):
    sos = butter(order, fc / (SR / 2), 'high', output='sos')
    return sosfilt(sos, x)


def bp(x, f0, q=4.0):
    lo, hi = f0 / (1 + 1 / (2 * q)), f0 * (1 + 1 / (2 * q))
    sos = butter(2, [lo / (SR / 2), min(hi, SR * 0.45) / (SR / 2)], 'band', output='sos')
    return sosfilt(sos, x)


def adsr(N, a, d, s, r, hold):
    t = np.arange(N) / SR
    e = np.where(t < a, t / max(a, 1e-4), 1.0)
    e = np.where((t >= a) & (t < a + d), 1 - (1 - s) * (t - a) / max(d, 1e-4), e)
    e = np.where((t >= a + d) & (t < hold), s, e)
    e = np.where(t >= hold, s * np.exp(-(t - hold) / max(r, 1e-4)), e)
    return e


def saw(ph):
    return 2 * ((ph / (2 * np.pi)) % 1.0) - 1


def phase(f, N, vib=0.0, rate=5.0, delay=0.25):
    t = np.arange(N) / SR
    v = 1 + vib * np.sin(2 * np.pi * rate * t) * np.clip((t - delay) / 0.4, 0, 1)
    return 2 * np.pi * np.cumsum(f * v) / SR


# ---------------------------------------------------------------- instruments: (midi, seconds) -> mono
def strings(m, dur, bright=3200):
    N = int((dur + 0.6) * SR)
    f = mtof(m)
    x = sum(saw(phase(f * 2 ** (c / 1200), N, 0.004, 5.2 + c * 0.03)) for c in (-9, -4, 0, 5, 10)) / 5
    x = lp(x, bright)
    return x * adsr(N, 0.22, 0.2, 0.85, 0.35, dur)


def brass(m, dur):
    N = int((dur + 0.4) * SR)
    f = mtof(m)
    x = sum(saw(phase(f * 2 ** (c / 1200), N, 0.003)) for c in (-6, 0, 7)) / 3
    t = np.arange(N) / SR
    # filter sweep: a bright "blat" at the attack settling into a warm tone
    bright = lp(x, 4200)
    warm = lp(x, 1300)
    mixv = np.exp(-t / 0.18)
    x = warm * (1 - mixv) + bright * mixv
    return x * adsr(N, 0.04, 0.15, 0.8, 0.22, dur)


def choir(m, dur, vowel='ah'):
    N = int((dur + 0.8) * SR)
    f = mtof(m)
    src = sum(saw(phase(f * 2 ** (c / 1200), N, 0.006, 4.6 + c * 0.05)) for c in (-12, -5, 0, 6, 11)) / 5
    formants = {'ah': (730, 1090, 2440), 'oo': (300, 870, 2240), 'eh': (530, 1840, 2480)}[vowel]
    x = sum(bp(src, fm, 6) * g for fm, g in zip(formants, (1.0, 0.6, 0.3)))
    return x * adsr(N, 0.45, 0.3, 0.9, 0.6, dur) * 2.2


def pluck(m, dur):
    N = int((dur + 1.2) * SR)
    t = np.arange(N) / SR
    f = mtof(m)
    x = sum(np.sin(2 * np.pi * k * f * t) / k * np.exp(-t * (2.2 + k * 0.9)) for k in range(1, 9))
    return x * np.clip(t / 0.003, 0, 1)


def bell(m, dur):
    N = int((dur + 3.0) * SR)
    t = np.arange(N) / SR
    f = mtof(m)
    idx = 3.2 * np.exp(-t / 0.9)
    x = np.sin(2 * np.pi * f * t + idx * np.sin(2 * np.pi * f * 2.76 * t)) * np.exp(-t / 2.2)
    return x * np.clip(t / 0.002, 0, 1)


def bass(m, dur):
    N = int((dur + 0.2) * SR)
    f = mtof(m)
    ph = phase(f, N)
    x = 0.7 * np.sin(ph) + 0.35 * lp(saw(ph), 900)
    return x * adsr(N, 0.01, 0.1, 0.8, 0.08, dur)


def pad(m, dur):
    N = int((dur + 1.5) * SR)
    f = mtof(m)
    x = sum(saw(phase(f * 2 ** (c / 1200), N, 0.002, 0.3)) for c in (-14, -7, 0, 7, 14)) / 5
    x = lp(x, 1400)
    return x * adsr(N, 1.2, 0.5, 0.9, 1.2, dur)


# percussion
def kick():
    t = np.arange(int(0.45 * SR)) / SR
    return np.sin(2 * np.pi * (45 * t + 160 * 0.035 * (1 - np.exp(-t / 0.035)))) * np.exp(-t / 0.22)


def snare():
    t = np.arange(int(0.3 * SR)) / SR
    tone = np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.05)
    nz = hp(rng.uniform(-1, 1, len(t)), 1500) * np.exp(-t / 0.09)
    return 0.6 * tone + 0.8 * nz


def hat(open_=False):
    t = np.arange(int((0.3 if open_ else 0.06) * SR)) / SR
    return hp(rng.uniform(-1, 1, len(t)), 7500) * np.exp(-t / (0.12 if open_ else 0.015))


def taiko(pitch=1.0):
    t = np.arange(int(1.2 * SR)) / SR
    body = np.sin(2 * np.pi * (62 * pitch * t + 40 * 0.05 * (1 - np.exp(-t / 0.05)))) * np.exp(-t / 0.45)
    skin = lp(rng.uniform(-1, 1, len(t)), 800) * np.exp(-t / 0.04)
    return body + 0.5 * skin


def boom():
    t = np.arange(int(3.0 * SR)) / SR
    sub = np.sin(2 * np.pi * (30 * t + 70 * 0.25 * (1 - np.exp(-t / 0.25)))) * np.exp(-t / 1.1)
    nz = lp(rng.uniform(-1, 1, len(t)), 400) * np.exp(-t / 0.5)
    return sub + 0.6 * nz


def crash(dur=3.0):
    t = np.arange(int(dur * SR)) / SR
    x = hp(rng.uniform(-1, 1, len(t)), 3500) * np.exp(-t / (dur / 3.6))
    ring = sum(np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) for f in (3170, 4210, 5330, 6890, 7930)) * np.exp(-t / (dur / 5)) * 0.08
    return (x + ring) * np.clip(t / 0.002, 0, 1)


def clap():
    t = np.arange(int(0.25 * SR)) / SR
    e = sum(np.where(t >= o, np.exp(-(t - o) / 0.012), 0) for o in (0, 0.011, 0.021)) + np.where(t >= 0.03, np.exp(-(t - 0.03) / 0.07), 0)
    return bp(rng.uniform(-1, 1, len(t)), 1700, 1.2) * e


def guitar(m, dur, mute=False):
    """A driven power chord (root, fifth, octave)."""
    N = int((dur + 0.25) * SR)
    x = np.zeros(N)
    for iv, g in ((0, 1.0), (7, 0.8), (12, 0.6)):
        for c in (-6, 5):
            x += g * saw(phase(mtof(m + iv) * 2 ** (c / 1200), N, 0.002))
    t = np.arange(N) / SR
    e = np.exp(-t / 0.075) if mute else adsr(N, 0.004, 0.4, 0.75, 0.1, dur)
    x = np.tanh(hp(x * e, 110) * 2.6)
    return lp(bp(x, 900, 0.55) + 0.35 * x, 3800 if not mute else 2600) * np.clip(t / 0.002, 0, 1)


def organ(m, dur):
    N = int((dur + 0.5) * SR)
    ph = phase(mtof(m), N, 0.0025, 5.8)
    x = sum(g * np.sin(ph * h) for h, g in ((0.5, 0.5), (1, 1), (2, 0.8), (3, 0.45), (4, 0.4), (6, 0.22), (8, 0.18)))
    return x / 3 * adsr(N, 0.03, 0.05, 0.95, 0.22, dur)


def piano(m, dur):
    N = int((dur + 1.6) * SR)
    t = np.arange(N) / SR
    f = mtof(m)
    x = np.zeros(N)
    for k in range(1, 12):
        fk = f * k * np.sqrt(1 + 0.0004 * k * k)
        if fk > 14000:
            break
        for dt in (-0.35, 0.35):
            x += np.sin(2 * np.pi * (fk + dt * k * 0.4) * t) / k ** 1.25 * np.exp(-t * (0.7 + 0.55 * k) * (f / 330) ** 0.35)
    thud = lp(rng.uniform(-1, 1, N), 900) * np.exp(-t / 0.018) * 0.25
    rel = np.where(t < dur + 0.3, 1, np.exp(-(t - dur - 0.3) / 0.2))
    return (x * 0.5 + thud) * np.clip(t / 0.003, 0, 1) * rel


def swell(dur):
    N = int(dur * SR)
    t = np.arange(N) / SR
    return hp(rng.uniform(-1, 1, N), 3000) * (t / dur) ** 3


def timpani_roll(m, dur):
    N = int((dur + 1.0) * SR)
    x = np.zeros(N)
    f = mtof(m)
    hit_t = np.arange(int(0.5 * SR)) / SR
    hit = np.sin(2 * np.pi * f * hit_t) * np.exp(-hit_t / 0.3) + 0.3 * lp(rng.uniform(-1, 1, len(hit_t)), 600) * np.exp(-hit_t / 0.03)
    k = 0
    while k * 0.06 < dur:
        s = int(k * 0.06 * SR)
        g = 0.2 + 0.8 * (k * 0.06 / dur) ** 2
        x[s:s + len(hit)] += g * hit[: N - s]
        k += 1
    return x


# ---------------------------------------------------------------- arrangement
class Mix:
    def __init__(self, bpm, beats, tail=3.0):
        self.bpm = bpm
        self.spb = 60.0 / bpm
        self.N = int((beats * self.spb + tail) * SR)
        self.L = np.zeros(self.N)
        self.R = np.zeros(self.N)
        self.verb = np.zeros((2, self.N))

    def at(self, beat):
        return int(beat * self.spb * SR)

    def put(self, x, beat, gain=1.0, pan=0.0, wet=0.25):
        s = max(0, self.at(beat) + int(hum.normal(0, 0.0045) * SR))
        if s >= self.N:
            return
        x = x[: self.N - s] * gain * float(np.clip(hum.normal(1, 0.07), 0.8, 1.2))
        gl, gr = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        self.L[s:s + len(x)] += x * gl
        self.R[s:s + len(x)] += x * gr
        self.verb[0, s:s + len(x)] += x * gl * wet
        self.verb[1, s:s + len(x)] += x * gr * wet

    def note(self, inst, m, beat, beats, gain=1.0, pan=0.0, wet=0.25, **kw):
        self.put(inst(m, beats * self.spb, **kw), beat, gain, pan, wet)

    def chord(self, inst, ms, beat, beats, gain=1.0, spread=0.6, wet=0.3, **kw):
        k = len(ms)
        for i, m in enumerate(ms):
            pan = (i / max(1, k - 1) - 0.5) * 2 * spread
            self.note(inst, m, beat, beats, gain / np.sqrt(k), pan, wet, **kw)

    def render(self, size=2.4, wet_gain=1.0):
        # stereo reverb: decaying noise impulse responses, slightly different per side
        n_ir = int(size * SR)
        t = np.arange(n_ir) / SR
        irs = []
        for seed in (1, 2):
            r = np.random.default_rng(seed)
            ir = r.normal(0, 1, n_ir) * np.exp(-t / (size / 6.5))
            ir = lp(ir, 5200)
            ir[: int(0.012 * SR)] = 0
            irs.append(ir / np.sqrt(np.sum(ir ** 2)))
        wl = fftconvolve(self.verb[0], irs[0])[: self.N]
        wr = fftconvolve(self.verb[1], irs[1])[: self.N]
        L = self.L + wl * wet_gain
        R = self.R + wr * wet_gain
        st = np.stack([L, R])
        st = hp(st, 28)
        st /= np.max(np.abs(st)) or 1
        # bass stays in the middle, the rest opens up a little
        mid, sid = (st[0] + st[1]) / 2, (st[0] - st[1]) / 2
        sid = hp(sid, 160) * 1.25
        st = np.stack([mid + sid, mid - sid])
        # glue: a slow compressor evens the loud and quiet parts out
        w = int(0.05 * SR)
        lvl = np.sqrt(np.convolve(np.mean(st ** 2, axis=0), np.ones(w) / w, 'same')) + 1e-6
        over = np.clip(lvl / 0.16, 1, None)
        gain = over ** -0.45
        gain = np.convolve(gain, np.ones(w * 2) / (w * 2), 'same')
        st = st * gain
        st /= np.max(np.abs(st)) or 1
        st = np.tanh(st * 1.75) / np.tanh(1.75)
        fade = int(1.5 * SR)
        st[:, -fade:] *= np.linspace(1, 0, fade)
        return st * 0.92


def save(name, st):
    os.makedirs(OUT, exist_ok=True)
    wav = os.path.join(OUT, name + '.wav')
    data = (np.clip(st.T, -1, 1) * 32767).astype(np.int16)
    with wave.open(wav, 'w') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())
    ogg = os.path.join(OUT, name + '.ogg')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-c:a', 'libvorbis', '-q:a', '3', ogg],
                   check=True)
    os.remove(wav)


def drums_rock(mx, bars, start=0, fill_every=4, intensity=1.0):
    for b in range(bars):
        base = (start + b) * 4
        for beat in range(4):
            if beat in (0, 2) or (beat == 3 and b % 2):
                mx.put(kick(), base + beat, 0.9 * intensity, 0, 0.05)
            if beat in (1, 3):
                mx.put(snare(), base + beat, 0.55 * intensity, 0.05, 0.2)
            for h in (0, 0.5):
                mx.put(hat(), base + beat + h, 0.16 * intensity, 0.35, 0.05)
        if (b + 1) % fill_every == 0:
            for k in range(4):
                mx.put(snare(), base + 3 + k * 0.25, 0.3 + 0.1 * k, -0.2 + k * 0.15, 0.2)


# ---------------------------------------------------------------- tracks
def theme():
    """D minor -> F major. 120 bpm, 32 bars (~66 s)."""
    mx = Mix(120, 32 * 4)
    prog_a = [('D3', 'min'), ('Bb2', 'maj'), ('F3', 'maj'), ('C3', 'maj')]
    prog_b = [('Bb2', 'maj'), ('C3', 'maj'), ('D3', 'min'), ('F3', 'maj'),
              ('G3', 'min'), ('Bb2', 'maj'), ('C3', 'sus'), ('C3', 'maj')]

    def triad(root, kind):
        r = n(root)
        return {'min': [r, r + 3, r + 7], 'maj': [r, r + 4, r + 7], 'sus': [r, r + 5, r + 7]}[kind]
    # intro (bars 0-3): low strings, timpani roll into the downbeat, rising swell
    mx.chord(strings, [x + 12 for x in triad('D3', 'min')], 0, 8, 0.5, bright=1600)
    mx.chord(strings, [x + 12 for x in triad('Bb2', 'maj')], 8, 8, 0.5, bright=1900)
    mx.put(timpani_roll(n('D2'), 7.0), 9, 0.5, 0, 0.2)
    mx.put(swell(3.5), 9, 0.25, 0, 0.4)
    mx.put(boom(), 16, 0.9, 0, 0.35)
    # A section bars 4-15: string ostinato + brass melody
    melody_a = [  # (note, beat-in-section, beats)
        ('D4', 0, 1.5), ('F4', 1.5, 0.5), ('A4', 2, 2), ('D5', 4, 3), ('C5', 7, 1),
        ('Bb4', 8, 1.5), ('A4', 9.5, 0.5), ('F4', 10, 2), ('G4', 12, 3), ('A4', 15, 1),
        ('D4', 16, 1.5), ('F4', 17.5, 0.5), ('A4', 18, 2), ('E5', 20, 2), ('F5', 22, 2),
        ('E5', 24, 1), ('D5', 25, 1), ('C5', 26, 2), ('A4', 28, 4),
    ]
    for rep in range(3):
        base = 16 + rep * 16
        for i, (root, kind) in enumerate(prog_a):
            tri = triad(root, kind)
            bar0 = base + i * 4
            mx.note(bass, tri[0] - 12, bar0, 3.8, 0.55, 0, 0.05)
            for k in range(8):  # 8th-note ostinato
                m = tri[[0, 1, 2, 1, 0, 2, 1, 2][k]] + 12
                mx.note(pluck, m, bar0 + k * 0.5, 0.5, 0.18, -0.35 if k % 2 else 0.35, 0.2)
            mx.chord(strings, [x + 12 for x in tri], bar0, 4, 0.32, bright=2600)
    drums_rock(mx, 12, start=4, intensity=0.85)
    for name, b, d in melody_a:
        mx.note(brass, n(name), 16 + 16 + b, d, 0.42, 0.1, 0.3)
        mx.note(strings, n(name) + 12, 16 + 16 + b, d, 0.12, -0.2, 0.4)
    # B section bars 16-31: lift, bigger drums, choir and the counter melody
    melody_b = [
        ('F4', 0, 2), ('A4', 2, 2), ('C5', 4, 3), ('D5', 7, 1), ('E5', 8, 2), ('C5', 10, 2),
        ('D5', 12, 4), ('A4', 16, 2), ('Bb4', 18, 2), ('D5', 20, 3), ('F5', 23, 1), ('G5', 24, 2),
        ('F5', 26, 1), ('E5', 27, 1), ('F5', 28, 4),
    ]
    for rep in range(2):
        base = 64 + rep * 32
        for i, (root, kind) in enumerate(prog_b):
            tri = triad(root, kind)
            bar0 = base + i * 4
            mx.note(bass, tri[0] - 12, bar0, 1.8, 0.6, 0, 0.05)
            mx.note(bass, tri[0] - 12, bar0 + 2, 1.8, 0.5, 0, 0.05)
            mx.chord(strings, [x + 12 for x in tri] + [tri[0] + 24], bar0, 4, 0.4, bright=3400)
            mx.chord(choir, [x + 12 for x in tri], bar0, 4, 0.22, vowel='ah')
            for k in range(8):
                mx.note(pluck, tri[[0, 2, 1, 2, 0, 2, 1, 2][k]] + 24, bar0 + k * 0.5, 0.5, 0.13,
                        0.4 if k % 2 else -0.4, 0.25)
        for name, b, d in melody_b:
            mx.note(brass, n(name), base + b, d, 0.45 + 0.05 * rep, 0.0, 0.3)
            if rep:
                mx.note(brass, n(name) - 12, base + b, d, 0.25, -0.3, 0.3)
    drums_rock(mx, 16, start=16, intensity=1.0)
    for b in (64, 96):
        mx.put(boom(), b, 0.8, 0, 0.35)
        mx.put(swell(2.0), b - 4, 0.22, 0, 0.4)
    for b in (16, 32, 48, 64, 80, 96, 112):
        mx.put(crash(), b, 0.2, 0.3 if b % 32 else -0.3, 0.3)
    # guitars double the harmony once the tune takes off, chugging in the first lift and ringing in the second
    for rep in range(2):
        for i, (root, kind) in enumerate(prog_b):
            g = n(root) - 12 if n(root) > 45 else n(root)
            bar0 = 64 + rep * 32 + i * 4
            if rep:
                mx.note(guitar, g, bar0, 3.8, 0.2, -0.55, 0.12)
                mx.note(guitar, g, bar0 + 0.02, 3.8, 0.2, 0.55, 0.12)
            else:
                for k in range(8):
                    mx.note(guitar, g, bar0 + k * 0.5, 0.3, 0.15, -0.5 if k % 2 else 0.5, 0.08, mute=True)
    mx.put(taiko(), 124, 0.9, -0.3, 0.3)
    mx.put(taiko(0.8), 126, 0.9, 0.3, 0.3)
    mx.chord(brass, [n('F3'), n('A3'), n('C4'), n('F4')], 127.5, 4, 0.5)
    return mx.render(2.6)


def symbiote():
    """C phrygian, 84 bpm, 18 bars (~51 s): low drones, choir, taiko, minor-second stabs."""
    mx = Mix(84, 18 * 4)
    for b in range(0, 72, 8):
        mx.note(pad, n('C2'), b, 8, 0.5, 0, 0.3)
        mx.note(pad, n('G2'), b, 8, 0.3, 0.3, 0.3)
    choir_line = [('C4', 'C4', 'Eb4'), ('Db4', 'F4', 'Ab4'), ('C4', 'Eb4', 'G4'), ('Bb3', 'Db4', 'F4')]
    for b in range(8, 72, 16):
        for i, ch in enumerate(choir_line):
            mx.chord(choir, [n(x) for x in ch], b + i * 4, 4, 0.35, vowel='oo' if i % 2 else 'ah')
    for b in range(16, 72):
        if b % 4 in (0, 3) or (b % 8 == 6):
            mx.put(taiko(1.0 if b % 4 == 0 else 1.3), b, 0.75, -0.25 if b % 2 else 0.25, 0.25)
        if b % 2 == 0:
            mx.put(hat(), b + 0.75, 0.08, 0.5, 0.1)
    for b in range(16, 72, 8):
        mx.chord(brass, [n('C3'), n('Db3')], b + 6, 1.5, 0.35)
        mx.chord(strings, [n('C5'), n('Db5')], b + 6, 2, 0.12, bright=2200)
    # whispered rising motif
    motif = [('G4', 0, 1), ('Ab4', 1, 1), ('G4', 2, 0.5), ('F4', 2.5, 0.5), ('Eb4', 3, 1), ('Db4', 4, 4)]
    for rep, b in enumerate((24, 40, 56)):
        for name, o, d in motif:
            mx.note(strings, n(name) + (12 if rep == 2 else 0), b + o, d, 0.3, -0.1, 0.4, bright=2000)
    for b in (16, 48):
        mx.put(boom(), b, 0.9, 0, 0.3)
        mx.put(crash(4.0), b, 0.14, 0.2, 0.5)
    # a heartbeat under everything, and low guitars crawling in from the middle on
    for b in range(0, 72, 2):
        mx.put(kick(), b, 0.4, 0, 0.1)
        mx.put(kick(), b + 0.35, 0.22, 0, 0.1)
    for b in range(32, 72, 4):
        mx.note(guitar, n('C2') if b % 8 else n('Db2'), b, 3.6, 0.17, -0.4 if b % 8 else 0.4, 0.2)
    mx.put(swell(4.0), 68, 0.25, 0, 0.5)
    return mx.render(3.2, 1.2)


def incursion():
    """D phrygian ambience, 70 bpm, 18 bars (~62 s): bells, drones, glitches, distant hits."""
    mx = Mix(70, 18 * 4, tail=5)
    for b in range(0, 72, 12):
        mx.note(pad, n('D2'), b, 12, 0.55, 0, 0.4)
        mx.note(pad, n('A2'), b + 2, 10, 0.25, -0.4, 0.4)
        mx.note(pad, n('Eb3'), b + 6, 6, 0.18, 0.4, 0.5)
    bells = [('D5', 0), ('A4', 3), ('Eb5', 6), ('D5', 9), ('F5', 14), ('Eb5', 17), ('A4', 22)]
    for rep in range(3):
        for name, o in bells:
            mx.note(bell, n(name), 4 + rep * 24 + o, 2, 0.22, -0.5 + (o % 3) * 0.5, 0.6)
    for b in range(8, 72, 4):
        if (b // 4) % 3 != 2:
            mx.put(taiko(0.7), b, 0.35, 0, 0.5)
    for k in range(40):  # glitch blips (radio from another universe)
        b = float(rng.uniform(6, 70))
        m = int(rng.choice([86, 89, 93, 98]))
        mx.note(pluck, m, b, 0.1, 0.05, float(rng.uniform(-0.9, 0.9)), 0.5)
    for b in (16, 40, 64):
        mx.put(swell(3.0), b - 4, 0.18, 0, 0.6)
        mx.put(boom(), b, 0.6, 0, 0.5)
    mx.chord(strings, [n('D4'), n('Eb4'), n('A4')], 24, 16, 0.18, bright=1500)
    mx.chord(choir, [n('D4'), n('A4')], 48, 16, 0.18, vowel='oo')
    return mx.render(4.0, 1.4)


def boss():
    """E minor, 150 bpm, 32 bars (~52 s): ostinato bass, brass stabs, choir hits, driving drums."""
    mx = Mix(150, 32 * 4)
    riff = ['E2', 'E2', 'G2', 'E2', 'A2', 'E2', 'G2', 'D2']
    prog = [('E', 'min'), ('C', 'maj'), ('A', 'min'), ('B', 'maj')]
    for b in range(32):
        bar0 = b * 4
        for k in range(8):
            m = n(riff[k]) + (5 if (b // 4) % 4 == 2 else 0)
            mx.note(bass, m, bar0 + k * 0.5, 0.45, 0.55, 0, 0.05)
        root, kind = prog[b % 4]
        r = n(root + '4')
        tri = [r, r + (3 if kind == 'min' else 4), r + 7]
        if b >= 4:
            mx.chord(brass, tri, bar0, 0.75, 0.45)
            mx.chord(brass, tri, bar0 + 1.5, 0.5, 0.3)
            mx.chord(strings, [x + 12 for x in tri], bar0 + 2, 2, 0.22)
        if b >= 16 and b % 2 == 0:
            mx.chord(choir, [x - 12 for x in tri], bar0, 4, 0.3)
    drums_rock(mx, 28, start=4, intensity=1.1)
    for b in range(4, 32, 4):
        mx.put(taiko(), b * 4, 0.8, -0.3, 0.2)
        mx.put(taiko(1.2), b * 4 + 2.5, 0.6, 0.3, 0.2)
    lead = [('B4', 0, 1), ('G4', 1, 1), ('E4', 2, 1), ('F#4', 3, 1), ('G4', 4, 2), ('A4', 6, 1), ('B4', 7, 1),
            ('C5', 8, 2), ('B4', 10, 1), ('A4', 11, 1), ('G4', 12, 2), ('F#4', 14, 2)]
    for base in (64, 96):
        for name, o, d in lead:
            mx.note(strings, n(name) + 12, base + o, d, 0.28, 0.2, 0.3, bright=4200)
            mx.note(brass, n(name), base + o, d, 0.3, -0.2, 0.3)
    # galloping guitars, both sides
    for b in range(4, 32):
        g = n(prog[b % 4][0] + '2')
        for k, on in enumerate((1, 0, 1, 1, 1, 0, 1, 1)):
            if on:
                mx.note(guitar, g, b * 4 + k * 0.5, 0.3, 0.2, -0.6, 0.06, mute=True)
                mx.note(guitar, g, b * 4 + k * 0.5 + 0.015, 0.3, 0.2, 0.6, 0.06, mute=True)
    for b in range(16, 128, 16):
        mx.put(crash(2.4), b, 0.2, 0.3, 0.2)
    mx.put(boom(), 16, 0.8, 0, 0.3)
    mx.put(boom(), 64, 0.8, 0, 0.3)
    return mx.render(2.0, 0.9)


def victory():
    mx = Mix(100, 12, tail=3)
    mx.put(boom(), 0, 0.7, 0, 0.3)
    for name, b, d in (('C4', 0, 0.5), ('F4', 0.5, 0.5), ('A4', 1, 0.5), ('C5', 1.5, 2.5)):
        mx.note(brass, n(name), b, d, 0.5, 0, 0.3)
    mx.chord(strings, [n('F4'), n('A4'), n('C5'), n('F5')], 1.5, 6, 0.4)
    mx.chord(choir, [n('F3'), n('C4'), n('A4')], 1.5, 6, 0.3)
    mx.chord(brass, [n('F3'), n('A3'), n('C4'), n('F4')], 4, 4, 0.45)
    mx.put(taiko(), 4, 0.8, 0, 0.3)
    mx.put(timpani_roll(n('F2'), 2.0), 2, 0.4, 0, 0.3)
    return mx.render(2.4)


TRI = {'min': (0, 3, 7), 'maj': (0, 4, 7), 'sus': (0, 5, 7), 'dim': (0, 3, 6), 'min7': (0, 3, 7, 10), 'maj7': (0, 4, 7, 11)}


def tri_(root, kind, up=0):
    return [n(root) + up + i for i in TRI[kind]]


def rooftops():
    """A major, 132 bpm, 32 bars (~58 s): quick and bright, plucks and claps, a tune you can whistle."""
    mx = Mix(132, 128)
    prog = [('A2', 'maj'), ('E3', 'maj'), ('F#2', 'min'), ('D3', 'maj')]
    for b in range(32):
        root, kind = prog[b % 4]
        t3 = tri_(root, kind)
        bar = b * 4
        for k, off in enumerate((0, 0.75, 1.5, 2.5, 3.0, 3.5)):
            mx.note(bass, t3[0] - (0 if t3[0] < 45 else 12), bar + off, 0.4, 0.5, 0, 0.04)
        for k in range(8):
            mx.note(pluck, t3[(k * 2) % 3] + (24 if k % 3 else 12), bar + k * 0.5, 0.4, 0.17, 0.45 if k % 2 else -0.45, 0.22)
        if b >= 4:
            for bt in (0, 2.5):
                mx.put(kick(), bar + bt, 0.75, 0, 0.04)
            for bt in (1, 3):
                mx.put(clap(), bar + bt, 0.5, 0.08, 0.25)
            for k in range(8):
                mx.put(hat(k == 7), bar + k * 0.5, 0.14, 0.4, 0.05)
        if b >= 8:
            mx.chord(strings, [x + 12 for x in t3], bar, 3.9, 0.26, bright=3000)
        if b >= 24:
            mx.note(guitar, t3[0] - (0 if t3[0] < 45 else 12), bar, 3.8, 0.14, -0.6, 0.1)
            mx.note(guitar, t3[0] - (0 if t3[0] < 45 else 12), bar, 3.8, 0.14, 0.6, 0.1)
    tune = [('C#5', 0, 1), ('E5', 1, 0.5), ('A5', 1.5, 1.5), ('G#5', 3, 1), ('E5', 4, 1.5), ('B4', 5.5, 0.5), ('E5', 6, 2),
            ('A4', 8, 1), ('C#5', 9, 0.5), ('F#5', 9.5, 1.5), ('E5', 11, 1), ('D5', 12, 1), ('C#5', 13, 1), ('B4', 14, 2)]
    for base, inst, g in ((32, pluck, 0.4), (48, pluck, 0.4), (64, strings, 0.3), (80, strings, 0.3), (96, brass, 0.36), (112, brass, 0.36)):
        for name, o, d in tune:
            mx.note(inst, n(name) - (12 if inst is brass else 0), base + o, d, g, 0.05, 0.3)
            if base >= 96:
                mx.note(strings, n(name), base + o, d, 0.16, -0.3, 0.35)
    for b in (16, 32, 64, 96):
        mx.put(crash(), b, 0.18, -0.3, 0.3)
    return mx.render(1.8, 0.9)


def doomsday():
    """B minor, 76 bpm, 20 bars (~66 s): a slow march, a bell counting down, the choir coming in like weather."""
    mx = Mix(76, 80, tail=5)
    prog = [('B2', 'min'), ('G2', 'maj'), ('E3', 'min'), ('F#2', 'sus'), ('F#2', 'maj')]
    for i in range(20):
        root, kind = prog[i % 5]
        bar = i * 4
        t3 = tri_(root, kind)
        mx.note(pad, t3[0] - 12 if t3[0] > 40 else t3[0], bar, 4, 0.4, 0, 0.3)
        mx.chord(strings, [x + 12 for x in t3], bar, 4, 0.34 + 0.01 * i, bright=1500 + 90 * i)
        mx.note(bell, n('B4') if i % 5 < 3 else n('A#4'), bar, 2, 0.16, 0.4, 0.6)
        if i >= 5:
            for bt, g in ((0, 0.9), (1.5, 0.45), (2, 0.7), (3, 0.4), (3.5, 0.55)):
                mx.put(taiko(1.0 if bt in (0, 2) else 1.35), bar + bt, g * 0.8, -0.25 if bt % 2 else 0.25, 0.3)
        if i >= 10:
            mx.chord(choir, [x + 12 for x in t3], bar, 4, 0.36, vowel='ah' if i % 2 else 'oo')
            for k in range(8):
                mx.note(strings, t3[k % 3] + 24, bar + k * 0.5, 0.35, 0.1, 0.5 if k % 2 else -0.5, 0.2, bright=2600)
        if i >= 15:
            mx.note(brass, t3[0], bar, 3.8, 0.3, 0, 0.3)
    line = [('F#4', 0, 3), ('E4', 3, 1), ('D4', 4, 3), ('B3', 7, 1), ('E4', 8, 2), ('G4', 10, 2), ('F#4', 12, 5), ('A#4', 17, 3)]
    for base in (20, 40, 60):
        for name, o, d in line:
            mx.note(brass if base == 60 else strings, n(name) + (0 if base != 40 else 12), base + o, d, 0.36, 0.1, 0.4)
    for b in (20, 40, 60):
        mx.put(boom(), b, 0.8, 0, 0.35)
        mx.put(crash(4.0), b, 0.16, 0.2, 0.5)
        mx.put(swell(3.0), b - 3.8, 0.2, 0, 0.4)
    return mx.render(3.6, 1.2)


def doom():
    """D minor, 138 bpm, 36 bars (~63 s): pipe organ and choir over war drums. He wrote it about himself."""
    mx = Mix(138, 144)
    prog = [('D2', 'min'), ('Bb1', 'maj'), ('G2', 'min'), ('A1', 'maj')]
    ost = [0, 2, 1, 2, 0, 2, 1, 0]
    for b in range(36):
        root, kind = prog[(b // 2) % 4] if b < 20 else prog[b % 4]
        t3 = tri_(root, kind)
        bar = b * 4
        for k in range(8):
            mx.note(organ, t3[ost[k]] + 36, bar + k * 0.5, 0.42, 0.15, 0.4 if k % 2 else -0.4, 0.3)
        mx.chord(organ, [t3[0], t3[0] + 12], bar, 3.9, 0.4, wet=0.3)
        if b >= 4:
            for k, on in enumerate((1, 0, 0, 1, 1, 0, 1, 0)):
                if on:
                    mx.put(taiko(0.9 if k in (0, 4) else 1.25), bar + k * 0.5, 0.75, -0.3 if k % 2 else 0.3, 0.2)
            for bt in (1, 3):
                mx.put(snare(), bar + bt, 0.42, 0, 0.3)
            mx.chord(brass, [x + 12 for x in t3], bar, 0.8, 0.42)
            mx.chord(brass, [x + 12 for x in t3], bar + 2.5, 0.5, 0.3)
        if b >= 12:
            mx.chord(choir, [x + 24 for x in t3], bar, 3.9, 0.42, vowel='ah')
            for k, on in enumerate((1, 1, 0, 1, 1, 1, 0, 1)):
                if on:
                    for pan in (-0.6, 0.6):
                        mx.note(guitar, t3[0] + (12 if t3[0] < 36 else 0), bar + k * 0.5, 0.3, 0.2, pan, 0.06, mute=True)
    theme_ = [('D5', 0, 2), ('A4', 2, 1), ('D5', 3, 1), ('F5', 4, 3), ('E5', 7, 1), ('D5', 8, 2), ('Bb4', 10, 2), ('C#5', 12, 4)]
    for base in (48, 64, 80, 96, 112, 128):
        for name, o, d in theme_:
            mx.note(brass, n(name) - 12, base + o, d, 0.44, -0.1, 0.3)
            if base >= 80:
                mx.note(strings, n(name), base + o, d, 0.22, 0.3, 0.35, bright=4200)
            if base >= 112:
                mx.note(choir, n(name), base + o, d, 0.2, 0, 0.4)
    for b in range(16, 144, 16):
        mx.put(crash(2.6), b, 0.2, 0.3, 0.25)
    for b in (16, 48, 80, 112):
        mx.put(boom(), b, 0.8, 0, 0.3)
    return mx.render(2.8, 1.0)


def battleworld():
    """G dorian, 96 bpm, 28 bars (~70 s): every piece of it is from somewhere else."""
    mx = Mix(96, 112, tail=4)
    prog = [('G2', 'min'), ('C3', 'maj'), ('G2', 'min'), ('F2', 'maj'), ('Bb2', 'maj'), ('C3', 'maj'), ('D3', 'sus'), ('G2', 'min')]
    scale = [n(x) for x in ('G4', 'A4', 'Bb4', 'C5', 'D5', 'E5', 'F5', 'G5')]
    for b in range(28):
        root, kind = prog[b % 8]
        t3 = tri_(root, kind)
        bar = b * 4
        mx.note(pad, t3[0], bar, 4, 0.4, 0, 0.3)
        mx.note(bass, t3[0] - (0 if t3[0] < 44 else 12), bar, 1.6, 0.45, 0, 0.05)
        mx.note(bass, t3[0] - (0 if t3[0] < 44 else 12), bar + 2.5, 1.2, 0.4, 0, 0.05)
        for k in range(8):
            mx.note(pluck, scale[(b * 3 + k * [1, 2, 1, 3][k % 4]) % 8], bar + k * 0.5, 0.4, 0.15, 0.5 if k % 2 else -0.5, 0.3)
        if b >= 4:
            for bt, p in ((0, 0.9), (1.5, 1.4), (2.25, 1.6), (3, 1.2), (3.5, 1.5)):
                mx.put(taiko(p), bar + bt, 0.5, (p - 1.2) * 1.2, 0.25)
            for k in range(16):
                mx.put(hat(), bar + k * 0.25, 0.05 + 0.05 * (k % 4 == 0), 0.5, 0.1)
        if b >= 12:
            mx.chord(strings, [x + 12 for x in t3], bar, 4, 0.34, bright=2600)
        if b >= 20:
            mx.chord(choir, [x + 12 for x in t3], bar, 4, 0.26, vowel='ah')
    line = [('D5', 0, 1.5), ('E5', 1.5, 0.5), ('F5', 2, 2), ('E5', 4, 1), ('C5', 5, 1), ('A4', 6, 2), ('Bb4', 8, 1.5), ('C5', 9.5, 0.5),
            ('D5', 10, 2), ('G4', 12, 4), ('Bb4', 16, 1), ('D5', 17, 1), ('F5', 18, 2), ('G5', 20, 2), ('E5', 22, 2), ('D5', 24, 4), ('G4', 28, 4)]
    for base, inst, g in ((16, pluck, 0.4), (48, strings, 0.32), (80, brass, 0.36)):
        for name, o, d in line:
            mx.note(inst, n(name) - (12 if inst is brass else 0), base + o, d, g, 0.1, 0.4)
            if base == 80:
                mx.note(strings, n(name) + 12, base + o, d, 0.12, -0.3, 0.4)
    for b in (16, 48, 80):
        mx.put(crash(3.5), b, 0.16, -0.2, 0.4)
        mx.put(boom(), b, 0.55, 0, 0.35)
    return mx.render(2.8, 1.1)


def farewell():
    """F major, 72 bpm, 16 bars (~55 s): one piano, then a few strings that don't want to leave either."""
    mx = Mix(72, 64, tail=5)
    prog = [('F2', 'maj7'), ('C3', 'maj'), ('D3', 'min7'), ('Bb2', 'maj7'), ('F2', 'maj'), ('A2', 'min7'), ('Bb2', 'maj7'), ('C3', 'sus')]
    for b in range(16):
        root, kind = prog[b % 8]
        t3 = tri_(root, kind)
        bar = b * 4
        for k, i in enumerate((0, 2, 1, 2, 0, 2, 1, 2)):
            mx.note(piano, t3[i % len(t3)] + (12 if k else 0), bar + k * 0.5, 0.9, 0.3 if k else 0.42, -0.15, 0.35)
        if b >= 6:
            mx.chord(strings, [x + 12 for x in t3], bar, 4, 0.24 + 0.008 * b, bright=1900)
        if b >= 12:
            mx.chord(choir, [x + 12 for x in t3[:3]], bar, 4, 0.14, vowel='oo')
    line = [('A4', 0, 1.5), ('C5', 1.5, 0.5), ('F5', 2, 2), ('E5', 4, 1.5), ('D5', 5.5, 0.5), ('C5', 6, 2), ('A4', 8, 1), ('Bb4', 9, 1),
            ('C5', 10, 1), ('D5', 11, 1), ('A4', 12, 3), ('F5', 16, 1.5), ('E5', 17.5, 0.5), ('C5', 18, 2), ('D5', 20, 1), ('C5', 21, 1),
            ('A4', 22, 2), ('Bb4', 24, 2), ('D5', 26, 1), ('C5', 27, 1), ('G4', 28, 1), ('A4', 29, 3)]
    for base in (0, 32):
        for name, o, d in line:
            mx.note(piano, n(name) + (12 if base else 0), base + o, d, 0.5, 0.15, 0.4)
            if base:
                mx.note(strings, n(name), base + o, d, 0.17, -0.2, 0.45, bright=2300)
    return mx.render(3.4, 1.2)


TRACKS = {'theme': theme, 'symbiote': symbiote, 'incursion': incursion, 'boss': boss, 'victory': victory,
          'rooftops': rooftops, 'doomsday': doomsday, 'doom': doom, 'battleworld': battleworld, 'farewell': farewell}

if __name__ == '__main__':
    only = sys.argv[1:]
    for k, fn in TRACKS.items():
        if only and k not in only:
            continue
        st = fn()
        save(k, st)
        print(f'music {k}: {st.shape[1] / SR:.1f}s')
