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
    d = 0.22
    n = noise(d)
    cut = np.linspace(9000, 1200, len(n))
    x = lowpass(n, cut) * env(len(n), 0.002, 0.06)
    x += 0.35 * sweep(2400, 600, d) * env(len(n), 0.001, 0.03)
    return x


def swing():
    d = 0.7
    n = noise(d)
    tt = t(d)
    cut = 300 + 1800 * np.sin(np.pi * tt / d) ** 2
    return lowpass(n, cut) * np.sin(np.pi * tt / d) ** 1.5


def zip_():
    d = 0.35
    x = lowpass(noise(d), np.linspace(2000, 8000, int(SR * d))) * env(int(SR * d), 0.01, 0.2)
    return x + 0.3 * sweep(300, 1600, d) * env(int(SR * d), 0.01, 0.15)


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
    d = 0.18
    tt = t(d)
    body = np.sin(2 * np.pi * (90 + 160 * np.exp(-tt / 0.02)) * tt) * np.exp(-tt / 0.05)
    slap = highpass(noise(d), 1800) * np.exp(-tt / 0.012)
    return body + 0.6 * slap


def kick_hit():
    d = 0.3
    tt = t(d)
    body = np.sin(2 * np.pi * (60 + 140 * np.exp(-tt / 0.03)) * tt) * np.exp(-tt / 0.09)
    crack = highpass(noise(d), 1200) * np.exp(-tt / 0.02)
    return body + 0.7 * crack


def whoosh():
    d = 0.35
    n = noise(d)
    tt = t(d)
    cut = 300 + 3200 * np.sin(np.pi * tt / d) ** 2
    return lowpass(n, cut) * np.sin(np.pi * tt / d) ** 2


def combo():
    d = 0.5
    tt = t(d)
    x = sum(np.sin(2 * np.pi * f * tt) * np.exp(-tt / 0.25) for f in (880, 1320, 1760))
    return x * np.minimum(1, tt / 0.004)


def heavy_impact():
    d = 1.2
    tt = t(d)
    sub = np.sin(2 * np.pi * (40 + 120 * np.exp(-tt / 0.06)) * tt) * np.exp(-tt / 0.35)
    debris = lowpass(noise(d), 1500) * np.exp(-tt / 0.25)
    crack = highpass(noise(d), 2500) * np.exp(-tt / 0.03)
    return sub + 0.5 * debris + 0.6 * crack


def web_bomb():
    d = 0.6
    tt = t(d)
    pop = np.sin(2 * np.pi * (300 * np.exp(-tt / 0.05) + 80) * tt) * np.exp(-tt / 0.08)
    spray = lowpass(noise(d), np.linspace(8000, 900, len(tt))) * np.exp(-tt / 0.2)
    return pop + 0.8 * spray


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
    d = 1.5
    tt = t(d)
    return lowpass(noise(d), 500 + 300 * np.sin(2 * np.pi * 0.7 * tt) ** 2) * np.minimum(1, tt / 0.3) * np.minimum(1, (d - tt) / 0.4)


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


SOUNDS = {
    'thwip': thwip, 'swing': swing, 'zip': zip_, 'sense': sense, 'bite': bite, 'hormone': hormone,
    'symbiote': symbiote, 'bond': bond, 'rift': rift, 'rumble': rumble, 'snikt': snikt, 'slash': slash,
    'gunshot': gunshot, 'teleport': teleport, 'roar': roar, 'core_hum': core_hum, 'ui_open': ui_open,
    'chapter': chapter, 'boss_music': boss_music, 'punch': punch, 'kick_hit': kick_hit, 'whoosh': whoosh,
    'combo': combo, 'heavy_impact': heavy_impact, 'web_bomb': web_bomb, 'blossom': blossom, 'tendril': tendril,
    'surge': surge, 'glide': glide, 'heartbeat': heartbeat, 'levelup': levelup, 'dodge': dodge, 'wrap': wrap,
    'zap': zap, 'drone': drone,
}

if __name__ == '__main__':
    only = sys.argv[1:]
    for k, fn in SOUNDS.items():
        if only and k not in only:
            continue
        save(k, fn())
        print('sound', k)
