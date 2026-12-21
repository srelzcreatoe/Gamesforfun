"""Synthesise every sound effect (and a short boss-battle loop) from scratch.

Writes WAV via numpy, then encodes OGG Vorbis with ffmpeg.
"""
import os
import subprocess
import sys
import wave
import numpy as np

SR = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), 'packs', 'RP', 'sounds', 'spidey')
rng = np.random.default_rng(1962)


def t(d):
    return np.linspace(0, d, int(SR * d), endpoint=False)


def env(n, a=0.005, r=0.1, total=None):
    total = total or n / SR
    tt = np.linspace(0, total, n, endpoint=False)
    e = np.minimum(1, tt / max(a, 1e-4)) * np.exp(-tt / max(r, 1e-4))
    return e


def noise(d):
    return rng.uniform(-1, 1, int(SR * d))


def lowpass(x, cutoff):
    # one-pole lowpass, cutoff can be an array
    a = np.exp(-2 * np.pi * np.asarray(cutoff) / SR)
    y = np.zeros_like(x)
    acc = 0.0
    av = np.broadcast_to(a, x.shape)
    for i in range(len(x)):
        acc = (1 - av[i]) * x[i] + av[i] * acc
        y[i] = acc
    return y


def highpass(x, cutoff):
    return x - lowpass(x, cutoff)


def sweep(f0, f1, d, shape='sin'):
    tt = t(d)
    f = f0 * (f1 / f0) ** (tt / d)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) if shape == 'sin' else np.sign(np.sin(ph)) * 0.6


def norm(x, peak=0.9):
    m = np.max(np.abs(x)) or 1
    return x / m * peak


from scipy.signal import lfilter


def bandpass(x, freq, q=4.0):
    """Resonant band-pass (RBJ biquad). freq may be an array: the filter sweeps sample by sample."""
    f = np.broadcast_to(np.asarray(freq, dtype=float), x.shape)
    y = np.zeros_like(x)
    x1 = x2 = y1 = y2 = 0.0
    for i in range(len(x)):
        w = 2 * np.pi * min(f[i], SR * 0.45) / SR
        al = np.sin(w) / (2 * q)
        a0 = 1 + al
        b0, b2 = al / a0, -al / a0
        a1, a2 = -2 * np.cos(w) / a0, (1 - al) / a0
        yi = b0 * x[i] + b2 * x2 - a1 * y1 - a2 * y2
        x2, x1 = x1, x[i]
        y2, y1 = y1, yi
        y[i] = yi
    return y


def sat(x, drive=2.0):
    """Soft saturation: thickens a hit without clipping."""
    return np.tanh(x * drive) / np.tanh(drive)


def room(x, size=0.25, mix=0.25, tail=0.6):
    """A small Schroeder room: four combs and two all-passes. Pads the sound with `tail` seconds."""
    x = np.concatenate([x, np.zeros(int(SR * tail))])
    wet = np.zeros_like(x)
    for ms, g in ((29.7, 0.78), (37.1, 0.76), (41.1, 0.74), (43.7, 0.72)):
        dl = int(SR * ms / 1000 * (0.6 + size))
        a = np.zeros(dl + 1)
        a[0], a[dl] = 1, -g
        wet += lfilter([1], a, x)
    for ms, g in ((5.0, 0.7), (1.7, 0.7)):
        dl = int(SR * ms / 1000)
        b = np.zeros(dl + 1)
        b[0], b[dl] = -g, 1
        a = np.zeros(dl + 1)
        a[0], a[dl] = 1, -g
        wet = lfilter(b, a, wet)
    wet = lowpass(wet, 5000)
    return x * (1 - mix) + wet / (np.max(np.abs(wet)) or 1) * np.max(np.abs(x)) * mix


def decay(tt, tau):
    return np.exp(-tt / tau)


def save(name, x):
    os.makedirs(OUT, exist_ok=True)
    wav = os.path.join(OUT, name + '.wav')
    x = np.clip(norm(x), -1, 1)
    with wave.open(wav, 'w') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())
    ogg = os.path.join(OUT, name + '.ogg')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-c:a', 'libvorbis', '-q:a', '4', ogg], check=True)
    os.remove(wav)


def thwip():
    # the shot: a resonant hiss sweeping down fast, a tight tonal "tw", and the web sticking
    d = 0.26
    tt = t(d)
    hiss = bandpass(noise(d), 6500 * np.exp(-tt / 0.05) + 900, q=2.5) * (np.minimum(1, tt / 0.003) * decay(tt, 0.055))
    tw = np.sin(2 * np.pi * np.cumsum(2600 * np.exp(-tt / 0.02) + 420) / SR) * decay(tt, 0.025)
    stick = highpass(noise(d), 3000) * np.exp(-np.maximum(0, tt - 0.12) / 0.006) * (tt > 0.12)
    return room(sat(hiss * 1.6 + 0.45 * tw + 0.25 * stick, 1.6), 0.1, 0.12, 0.15)


def swing():
    # the web going taut and the air rushing past: a stretch creak under a rising and falling whoosh
    d = 0.8
    tt = t(d)
    shape = np.sin(np.pi * tt / d) ** 1.5
    air = bandpass(noise(d), 350 + 2200 * np.sin(np.pi * tt / d) ** 2, q=1.4) * shape
    creak = bandpass(noise(d), 260 + 90 * np.sin(2 * np.pi * 7 * tt), q=9) * decay(tt, 0.12) * 0.8
    snap = np.sin(2 * np.pi * np.cumsum(180 + 900 * decay(tt, 0.01)) / SR) * decay(tt, 0.03) * 0.5
    return room(air * 1.4 + creak + snap, 0.3, 0.15, 0.2)


def zip_():
    # zipping up the web line: a rising whirr with a hiss
    d = 0.4
    tt = t(d)
    whirr = bandpass(noise(d), 600 + 3500 * (tt / d) ** 1.5, q=6) * np.minimum(1, tt / 0.02) * decay(tt, 0.25)
    tone = np.sin(2 * np.pi * np.cumsum(300 + 1500 * (tt / d)) / SR) * decay(tt, 0.2) * 0.3
    return room(whirr * 1.6 + tone, 0.15, 0.12, 0.15)


def sense():
    # the tingle: shimmering detuned high tones with tremolo
    d = 0.9
    tt = t(d)
    x = sum(np.sin(2 * np.pi * f * tt) for f in (1760, 1772, 2637, 3520 * 1.003))
    trem = 0.5 + 0.5 * np.sin(2 * np.pi * 22 * tt)
    return x * trem * env(len(tt), 0.02, 0.35)


def bite():
    d = 0.25
    x = highpass(noise(d), 1500) * env(int(SR * d), 0.001, 0.03)
    return x + 0.5 * sweep(900, 300, d) * env(int(SR * d), 0.001, 0.05)


def hormone():
    d = 1.1
    tt = t(d)
    hiss = highpass(noise(d), 4000) * env(len(tt), 0.05, 0.4)
    bub = np.zeros(len(tt))
    for k in range(9):
        s = int(rng.uniform(0.1, 0.9) * len(tt))
        L = int(0.06 * SR)
        f = rng.uniform(500, 1100)
        seg = np.sin(2 * np.pi * np.linspace(f, f * 1.8, L) * np.arange(L) / SR) * np.exp(-np.arange(L) / (0.015 * SR))
        bub[s:s + L] += seg[: len(bub[s:s + L])]
    return hiss * 0.6 + bub * 0.4


def symbiote():
    d = 1.0
    tt = t(d)
    x = lowpass(noise(d), 500 + 400 * np.sin(2 * np.pi * 3 * tt) ** 2)
    x += 0.5 * np.sin(2 * np.pi * (70 + 20 * np.sin(2 * np.pi * 2 * tt)) * tt)
    return x * env(len(tt), 0.08, 0.5)


def bond():
    d = 1.6
    tt = t(d)
    x = symbiote_long(d) + 0.4 * sweep(60, 220, d, 'sq')
    return x * env(len(tt), 0.05, 0.8)


def symbiote_long(d):
    tt = t(d)
    return lowpass(noise(d), 350 + 500 * np.sin(2 * np.pi * 2.2 * tt) ** 2)


def rift():
    d = 2.5
    tt = t(d)
    x = sum(np.sin(2 * np.pi * f * tt + 0.3 * np.sin(2 * np.pi * 0.7 * tt)) for f in (55, 82.4, 110.3, 164.8))
    x += 0.6 * lowpass(noise(d), 800) * (0.5 + 0.5 * np.sin(2 * np.pi * 1.3 * tt))
    x += 0.25 * sweep(200, 1400, d) * (tt / d)
    return x * np.minimum(1, tt / 0.3) * np.minimum(1, (d - tt) / 0.6)


def rumble():
    d = 3.0
    tt = t(d)
    x = lowpass(noise(d), 90) * 3 + 0.4 * np.sin(2 * np.pi * 38 * tt)
    return x * np.minimum(1, tt / 0.6) * np.minimum(1, (d - tt) / 1.2)


def snikt():
    d = 0.45
    tt = t(d)
    ring = sum(np.sin(2 * np.pi * f * tt) * np.exp(-tt / dd) for f, dd in ((2900, 0.12), (4310, 0.08), (6120, 0.05)))
    scrape = highpass(noise(d), 3000) * env(len(tt), 0.001, 0.05)
    return ring * 0.6 + scrape


def slash():
    d = 0.3
    return lowpass(noise(d), np.linspace(9000, 2000, int(SR * d))) * env(int(SR * d), 0.005, 0.08)


def gunshot():
    d = 0.5
    tt = t(d)
    crack = noise(d) * np.exp(-tt / 0.012)
    body = lowpass(noise(d), 600) * np.exp(-tt / 0.12) * 1.5
    return crack + body + 0.5 * np.sin(2 * np.pi * 70 * tt) * np.exp(-tt / 0.08)


def teleport():
    d = 0.5
    x = sweep(1800, 120, d) * env(int(SR * d), 0.002, 0.2)
    pop = lowpass(noise(d), 1200) * np.exp(-t(d) / 0.04)
    return x * 0.6 + pop


def roar():
    d = 1.6
    tt = t(d)
    f = 90 + 30 * np.sin(2 * np.pi * 5 * tt)
    ph = 2 * np.pi * np.cumsum(f) / SR
    saw = 2 * ((ph / (2 * np.pi)) % 1) - 1
    x = lowpass(saw + 0.6 * noise(d), 900) * env(len(tt), 0.1, 0.9)
    return x


def core_hum():
    d = 2.0
    tt = t(d)
    x = np.sin(2 * np.pi * 110 * tt) + 0.5 * np.sin(2 * np.pi * 220.7 * tt) + 0.3 * np.sin(2 * np.pi * 331 * tt)
    return x * (0.6 + 0.4 * np.sin(2 * np.pi * 4 * tt))


def ui_open():
    d = 0.35
    tt = t(d)
    x = np.sin(2 * np.pi * 880 * tt) * (tt < 0.12) + np.sin(2 * np.pi * 1318.5 * tt) * (tt >= 0.1)
    return x * env(len(tt), 0.005, 0.12)


def chapter():
    # triumphant little sting: arpeggio + shimmer
    d = 1.8
    tt = t(d)
    x = np.zeros(len(tt))
    for k, f in enumerate((392, 523.25, 659.25, 784, 1046.5)):
        s = int(k * 0.11 * SR)
        seg = tt[: len(tt) - s]
        x[s:] += np.sin(2 * np.pi * f * seg) * np.exp(-seg / 0.6) * (0.6 if k < 4 else 1.0)
    return x


def boss_music():
    """16-bar driving battle loop in D minor: bass ostinato, drums, synth stabs."""
    bpm = 150
    beat = 60 / bpm
    bars = 8
    d = bars * 4 * beat
    tt = t(d)
    x = np.zeros(len(tt))
    notes = [38, 38, 41, 38, 43, 38, 41, 36]  # D D F D G D F C (midi)

    def mf(m):
        return 440 * 2 ** ((m - 69) / 12)
    # bass 8ths
    for i in range(bars * 8):
        m = notes[(i // 2) % len(notes)] if (i // 8) % 2 == 0 else notes[(i // 2 + 3) % len(notes)]
        s = int(i * beat / 2 * SR)
        L = int(beat / 2 * SR * 0.9)
        seg = np.arange(L) / SR
        ph = 2 * np.pi * mf(m) * seg
        saw = 2 * ((ph / (2 * np.pi)) % 1) - 1
        x[s:s + L] += 0.35 * lowpass(saw, 700) * np.exp(-seg / 0.18)
    # drums
    for b in range(bars * 4):
        s = int(b * beat * SR)
        L = int(0.25 * SR)
        seg = np.arange(L) / SR
        kick = np.sin(2 * np.pi * (50 + 120 * np.exp(-seg / 0.03)) * seg) * np.exp(-seg / 0.12)
        x[s:s + L] += 0.9 * kick[: len(x[s:s + L])]
        if b % 2 == 1:
            sn = noise(0.2) * np.exp(-np.arange(int(0.2 * SR)) / SR / 0.06)
            x[s:s + len(sn)] += 0.45 * highpass(sn, 1200)[: len(x[s:s + len(sn)])]
        for h in (0, 0.5):
            hs = int((b + h) * beat * SR)
            hh = highpass(noise(0.05), 7000) * np.exp(-np.arange(int(0.05 * SR)) / SR / 0.01)
            x[hs:hs + len(hh)] += 0.18 * hh[: len(x[hs:hs + len(hh)])]
    # stabs on bar starts
    for bar in range(bars):
        s = int(bar * 4 * beat * SR)
        L = int(0.4 * SR)
        seg = np.arange(L) / SR
        chord = sum(np.sign(np.sin(2 * np.pi * mf(m + 12) * seg)) for m in (notes[bar % len(notes)], notes[bar % len(notes)] + 3, notes[bar % len(notes)] + 7))
        x[s:s + L] += 0.12 * lowpass(chord, 2500) * np.exp(-seg / 0.15)
    return x


# ---------------------------------------------------------------- combat & movement (v1.1)
def punch():
    # a body thump, a leathery smack and a snap on top, saturated, in a small room
    d = 0.22
    tt = t(d)
    body = np.sin(2 * np.pi * np.cumsum(55 + 170 * decay(tt, 0.018)) / SR) * decay(tt, 0.06)
    smack = bandpass(noise(d), 1400, q=1.2) * decay(tt, 0.02)
    snap = highpass(noise(d), 4000) * decay(tt, 0.006)
    return room(sat(body * 1.2 + 0.8 * smack + 0.5 * snap, 2.5), 0.15, 0.18, 0.25)


def kick_hit():
    d = 0.32
    tt = t(d)
    body = np.sin(2 * np.pi * np.cumsum(45 + 150 * decay(tt, 0.025)) / SR) * decay(tt, 0.09)
    smack = bandpass(noise(d), 1100, q=1.0) * decay(tt, 0.03)
    crack = highpass(noise(d), 3000) * decay(tt, 0.012)
    return room(sat(body * 1.3 + 0.9 * smack + 0.6 * crack, 3.0), 0.2, 0.2, 0.3)


def whoosh():
    # air tearing past: a resonant band sweeping up and back down, like something flying by
    d = 0.42
    tt = t(d)
    shape = np.sin(np.pi * tt / d) ** 2
    a = bandpass(noise(d), 300 + 2600 * np.sin(np.pi * tt / d) ** 3, q=1.8) * shape
    b = lowpass(noise(d), 500) * shape * 0.5
    return room(a * 1.5 + b, 0.2, 0.12, 0.15)


def combo():
    d = 0.5
    tt = t(d)
    x = sum(np.sin(2 * np.pi * f * tt) * np.exp(-tt / 0.25) for f in (880, 1320, 1760))
    return x * np.minimum(1, tt / 0.004)


def heavy_impact():
    # a finisher: a sub drop, a boom with a crack on top, debris settling, and a big room
    d = 1.0
    tt = t(d)
    sub = np.sin(2 * np.pi * np.cumsum(32 + 110 * decay(tt, 0.05)) / SR) * decay(tt, 0.3)
    boom = bandpass(noise(d), 180, q=0.9) * decay(tt, 0.12) * 1.4
    crack = highpass(noise(d), 2500) * decay(tt, 0.02)
    debris = bandpass(noise(d), 2400, q=0.8) * decay(np.maximum(0, tt - 0.05), 0.2) * (tt > 0.05) * 0.35
    return room(sat(sub * 1.4 + boom + 0.8 * crack + debris, 2.2), 0.45, 0.28, 0.7)


def web_bomb():
    # a pop, then webbing spraying out in every direction
    d = 0.7
    tt = t(d)
    pop = np.sin(2 * np.pi * np.cumsum(90 + 420 * decay(tt, 0.03)) / SR) * decay(tt, 0.08)
    spray = bandpass(noise(d), 7000 * decay(tt, 0.15) + 900, q=1.5) * decay(tt, 0.22)
    return room(sat(pop * 1.2 + spray * 1.3, 1.8), 0.3, 0.2, 0.3)


def blossom():
    d = 0.9
    x = np.zeros(int(SR * d))
    for k in range(7):
        s = int(k * 0.09 * SR)
        th = thwip()
        x[s:s + len(th)] += th[: len(x) - s] * (0.7 + 0.05 * k)
    return x


def tendril():
    d = 0.6
    tt = t(d)
    wet = lowpass(noise(d), 600 + 400 * np.sin(2 * np.pi * 9 * tt)) * np.sin(np.pi * tt / d)
    growl = np.sin(2 * np.pi * (70 + 20 * np.sin(2 * np.pi * 6 * tt)) * tt) * np.sin(np.pi * tt / d)
    return wet + 0.6 * growl


def surge():
    d = 1.4
    tt = t(d)
    rise = sweep(60, 220, d) * np.minimum(1, tt / 0.8)
    blast = heavy_impact()
    x = 0.5 * rise
    s = int(0.55 * SR)
    x[s:] += blast[: len(x) - s]
    return x


def glide():
    # steady wind with slow gusts (also the rush of air at speed)
    d = 1.4
    tt = t(d)
    gust = 0.6 + 0.4 * np.sin(2 * np.pi * 0.9 * tt) * np.sin(2 * np.pi * 0.37 * tt + 1)
    w = bandpass(noise(d), 500 + 600 * gust, q=0.9) * gust
    hi = bandpass(noise(d), 2400 + 800 * gust, q=2.0) * gust * 0.25
    edge = np.minimum(1, tt / 0.25) * np.minimum(1, (d - tt) / 0.35)
    return (w + hi) * edge


def heartbeat():
    d = 1.0
    x = np.zeros(int(SR * d))
    for s0, g in ((0.0, 1.0), (0.22, 0.7)):
        tt = t(0.25)
        beat = np.sin(2 * np.pi * (45 + 30 * np.exp(-tt / 0.03)) * tt) * np.exp(-tt / 0.07)
        s = int(s0 * SR)
        x[s:s + len(beat)] += g * beat
    return x


def levelup():
    d = 1.0
    x = np.zeros(int(SR * d))
    for k, f in enumerate((523.25, 659.25, 783.99, 1046.5)):
        tt = t(0.5)
        s = int(k * 0.09 * SR)
        tone = (np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(4 * np.pi * f * tt)) * np.exp(-tt / 0.18)
        x[s:s + len(tone)] += tone[: len(x) - s]
    return x


def dodge():
    return whoosh() * 0.8 + 0.2 * sweep(1200, 300, 0.35) * np.exp(-t(0.35) / 0.1)


def wrap():
    d = 0.5
    tt = t(d)
    return lowpass(noise(d), 2500) * (0.5 + 0.5 * np.sin(2 * np.pi * 14 * tt)) * np.exp(-tt / 0.2)


def zap():
    d = 0.7
    tt = t(d)
    # crackling arcs: bursts of filtered noise gated by a random square, over a buzzing saw
    gate = (rng.uniform(0, 1, int(d * 90)) > 0.45).astype(float)
    gate = np.repeat(gate, int(np.ceil(len(tt) / len(gate))))[: len(tt)]
    crack = highpass(noise(d), 1800) * gate
    buzz = np.sign(np.sin(2 * np.pi * 120 * tt)) * 0.25 + np.sin(2 * np.pi * 240 * tt) * 0.2
    return (crack + buzz) * np.minimum(1, tt / 0.01) * np.exp(-tt / 0.35)


def drone():
    d = 0.9
    tt = t(d)
    # small rotor whine with a chirp: the Spider-Drone launching
    whine = np.sin(2 * np.pi * (420 + 160 * np.sin(2 * np.pi * 3 * tt)) * tt) * 0.5
    rotor = lowpass(noise(d), 900) * (0.6 + 0.4 * np.sin(2 * np.pi * 38 * tt))
    chirp = sweep(900, 1800, 0.18) * np.exp(-t(0.18) / 0.08)
    x = (whine + rotor) * np.minimum(1, tt / 0.08) * np.minimum(1, (d - tt) / 0.3)
    x[: len(chirp)] += chirp * 0.7
    return x


# ------------------------------------------------------------------ 2.3 sounds
def echo():
    """Echo Fragment pickup: a bright glassy chord that rings out, with a shimmer on top."""
    d = 1.6
    tt = t(d)
    x = np.zeros(len(tt))
    for k, f in enumerate((659.25, 987.77, 1318.5, 1975.5)):
        s0 = int(k * 0.05 * SR)
        tone = np.sin(2 * np.pi * f * tt) * np.exp(-tt / (0.55 - k * 0.08)) * (1.0 - k * 0.15)
        x[s0:] += tone[: len(x) - s0]
    shimmer = highpass(noise(d), 6000) * np.exp(-tt / 0.25) * 0.25
    return room(x + shimmer, 0.35, 0.35)


def cure():
    """An Echo Cure taking hold: rising filtered sweep that resolves on a soft major chord."""
    d = 2.0
    tt = t(d)
    rise = sweep(180, 1400, d) * np.minimum(1, tt / 0.2) * np.exp(-np.maximum(0, tt - 1.2) / 0.3) * 0.5
    air = bandpass(noise(d), 900 + 0 * tt.mean(), 2.0) * np.minimum(1, tt / 1.2) * 0.4
    x = rise + air
    chord = np.zeros(len(tt))
    s0 = int(1.2 * SR)
    ct = t(d - 1.2)
    for f in (523.25, 659.25, 783.99):
        chord[s0:] += np.sin(2 * np.pi * f * ct) * np.exp(-ct / 0.4)
    return room(x + chord * 0.6, 0.4, 0.3)


def servo():
    """Mechanical tentacle: a whirring servo with clicks."""
    d = 0.8
    tt = t(d)
    whir = np.sign(np.sin(2 * np.pi * (180 + 220 * tt) * tt)) * 0.25 + np.sin(2 * np.pi * (360 + 440 * tt) * tt) * 0.3
    whir = lowpass(whir, 2500) * np.minimum(1, tt / 0.05) * np.minimum(1, (d - tt) / 0.15)
    clicks = np.zeros(len(tt))
    for c in (0.05, 0.4, 0.7):
        i = int(c * SR)
        n = int(0.01 * SR)
        clicks[i:i + n] += highpass(noise(0.01), 3000)[:n] * 0.8
    return whir + clicks


def sand():
    """Sand rushing: a wide gritty hiss with a heavy low swell."""
    d = 1.4
    tt = t(d)
    grit = bandpass(noise(d), 2400, 1.2) * 0.6 + lowpass(noise(d), 300) * 0.8
    return grit * np.sin(np.pi * tt / d) ** 0.7


def hiss():
    """A reptile hiss with a throaty growl under it."""
    d = 1.0
    tt = t(d)
    h = highpass(noise(d), 3500) * np.minimum(1, tt / 0.08) * np.exp(-tt / 0.6)
    growl = np.sin(2 * np.pi * (70 + 8 * np.sin(2 * np.pi * 22 * tt)) * tt) * 0.4 * np.exp(-tt / 0.5)
    return h + growl


def cackle():
    """A villain's laugh, as pitched bursts (no voice samples): ha-ha-ha with a falling pitch."""
    d = 1.3
    x = np.zeros(int(SR * d))
    for k in range(6):
        s0 = int((0.05 + k * 0.17) * SR)
        bt = t(0.13)
        f = 420 - k * 25
        burst = (np.sin(2 * np.pi * f * bt) + 0.6 * np.sin(2 * np.pi * f * 2.02 * bt) + 0.3 * np.sin(2 * np.pi * f * 3.1 * bt))
        burst *= np.sin(np.pi * bt / 0.13) * (1 - k * 0.1)
        burst += bandpass(noise(0.13), 1800, 3) * 0.3 * np.sin(np.pi * bt / 0.13)
        x[s0:s0 + len(burst)] += burst
    return room(x, 0.3, 0.3)


def glider_jet():
    """A jet glider passing: roaring noise with a doppler sweep."""
    d = 1.6
    tt = t(d)
    roar = lowpass(noise(d), 1200) + 0.4 * bandpass(noise(d), 3000, 2)
    tone = sweep(900, 420, d) * 0.25
    return (roar + tone) * np.sin(np.pi * tt / d) ** 1.5


def thunder():
    """An electric strike: sharp crack, then a rolling rumble."""
    d = 2.2
    tt = t(d)
    crack = highpass(noise(0.12), 1500) * np.exp(-t(0.12) / 0.03)
    roll = lowpass(noise(d), 160) * np.exp(-tt / 0.7) * (0.7 + 0.3 * np.sin(2 * np.pi * 3 * tt))
    x = roll * 1.2
    x[: len(crack)] += crack * 1.5
    return x


def shatter():
    """Glass and stone breaking apart."""
    d = 1.0
    tt = t(d)
    x = highpass(noise(d), 2500) * np.exp(-tt / 0.18) * 0.7
    for k in range(9):
        s0 = int(rng.uniform(0, 0.45) * SR)
        f = rng.uniform(2500, 6000)
        pt = t(0.2)
        x[s0:s0 + len(pt)] += np.sin(2 * np.pi * f * pt) * np.exp(-pt / 0.05) * 0.4
    thump = np.sin(2 * np.pi * 60 * tt) * np.exp(-tt / 0.1)
    return x + thump


def electric_hum():
    """A charged-up power hum, for an electric villain winding up."""
    d = 1.5
    tt = t(d)
    hum = np.sin(2 * np.pi * 60 * tt) * 0.5 + np.sin(2 * np.pi * 120 * tt) * 0.3 + np.sign(np.sin(2 * np.pi * 180 * tt)) * 0.1
    hum *= np.minimum(1, tt / 0.6)
    crackle = highpass(noise(d), 4000) * (rng.uniform(0, 1, len(tt)) > 0.985) * 1.5
    return hum + crackle


def stinger():
    """A cutscene hit: low boom, a bright metallic ring and a reverse swell into it."""
    d = 2.4
    tt = t(d)
    swell = sweep(80, 600, 0.5) * np.linspace(0, 1, int(0.5 * SR)) ** 2 * 0.5
    x = np.zeros(len(tt))
    x[: len(swell)] += swell
    s0 = int(0.5 * SR)
    bt = t(d - 0.5)
    boom = np.sin(2 * np.pi * (40 + 40 * np.exp(-bt / 0.05)) * bt) * np.exp(-bt / 0.6)
    ring = sum(np.sin(2 * np.pi * f * bt) * np.exp(-bt / 0.9) for f in (220, 330.5, 441.3)) * 0.25
    x[s0:] += boom + ring
    return room(x, 0.5, 0.35)


def cine_whoosh():
    """A long cinematic whoosh for camera moves."""
    d = 1.4
    tt = t(d)
    env_ = np.sin(np.pi * tt / d) ** 2
    return bandpass(noise(d), 700, 0.8) * env_ + sweep(200, 900, d) * env_ * 0.1


SOUNDS = {
    'thwip': thwip, 'swing': swing, 'zip': zip_, 'sense': sense, 'bite': bite, 'hormone': hormone,
    'symbiote': symbiote, 'bond': bond, 'rift': rift, 'rumble': rumble, 'snikt': snikt, 'slash': slash,
    'gunshot': gunshot, 'teleport': teleport, 'roar': roar, 'core_hum': core_hum, 'ui_open': ui_open,
    'chapter': chapter, 'boss_music': boss_music, 'punch': punch, 'kick_hit': kick_hit, 'whoosh': whoosh,
    'combo': combo, 'heavy_impact': heavy_impact, 'web_bomb': web_bomb, 'blossom': blossom, 'tendril': tendril,
    'surge': surge, 'glide': glide, 'heartbeat': heartbeat, 'levelup': levelup, 'dodge': dodge, 'wrap': wrap,
    'zap': zap, 'drone': drone,
    'echo': echo, 'cure': cure, 'servo': servo, 'sand': sand, 'hiss': hiss, 'cackle': cackle,
    'glider_jet': glider_jet, 'thunder': thunder, 'shatter': shatter, 'electric_hum': electric_hum,
    'stinger': stinger, 'cine_whoosh': cine_whoosh,
}

if __name__ == '__main__':
    only = sys.argv[1:]
    for k, fn in SOUNDS.items():
        if only and k not in only:
            continue
        save(k, fn())
        print('sound', k)
