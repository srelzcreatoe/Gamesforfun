#!/usr/bin/env python3
"""Synthesize every sound in the add-on: the voices, laughs, effects and music.

Requirements: espeak-ng (+ mbrola us2 and us3 voices), ffmpeg with libvorbis, numpy, scipy.
All music here is original: melodies, harmonies and sound design were written
for this add-on (nothing is sampled or transcribed from any game).

v3.3 "rot" pass:
  * every music track runs through a shared corrupt chain: saturation, a wandering 4-7 bit
    crush with sample-and-hold rate reduction, sagging tape wow and flutter, tape stops and
    dropouts, quarter-tone ghost layers, notes that slip out of tune as the loop goes on,
    sub drones, wet flesh, reversed whispers and (in the chases) an irregular heartbeat.
    Looping tracks are rendered as seamless loops (tails wrap, modulation is periodic).
  * Sonic.exe speaks like Lord X: slow, deep, raspy and close to your ear. The words stay
    intelligible because the pitch drops while the formants mostly stay put, and the
    gravel (rough phase, vocal fry, throat saturation) lives under a clean consonant band.
  * Xoniezer speaks like a calm, smooth, arrogant god: a lightly lowered clean voice, an
    octave-down shadow, a faint glassy chorus and ring. No stutter, almost no growl.

Writes packs/SonicEXE_RP/sounds/sonicexe/**.ogg and
packs/SonicEXE_RP/sounds/sound_definitions.json.
"""
import json
import os
import shutil
import subprocess
import tempfile

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, lfilter, resample_poly

HERE = os.path.dirname(os.path.abspath(__file__))
RP = os.path.join(os.path.dirname(HERE), "packs", "SonicEXE_RP")
OUT = os.path.join(RP, "sounds", "sonicexe")
SR = 32000
rng = np.random.default_rng(666)
TMP = tempfile.mkdtemp(prefix="exe_audio_")


# ============================================================ basics
def t_axis(n):
    return np.arange(n) / SR


def secs(s):
    return int(round(s * SR))


def lowpass(x, hz, order=2):
    b, a = butter(order, min(hz / (SR / 2), 0.99), "low")
    return lfilter(b, a, x)


def highpass(x, hz, order=2):
    b, a = butter(order, hz / (SR / 2), "high")
    return lfilter(b, a, x)


def bandpass(x, lo, hi, order=2):
    b, a = butter(order, [lo / (SR / 2), min(hi / (SR / 2), 0.99)], "band")
    return lfilter(b, a, x)


def biquad(x, kind, f0, gain_db=0.0, q=0.707):
    """RBJ cookbook peaking / shelving EQ."""
    amp = 10 ** (gain_db / 40)
    w = 2 * np.pi * f0 / SR
    cw, sw = np.cos(w), np.sin(w)
    al = sw / (2 * q)
    if kind == "peak":
        b = [1 + al * amp, -2 * cw, 1 - al * amp]
        a = [1 + al / amp, -2 * cw, 1 - al / amp]
    else:
        s = 2 * np.sqrt(amp) * al
        if kind == "lowshelf":
            b = [amp * ((amp + 1) - (amp - 1) * cw + s), 2 * amp * ((amp - 1) - (amp + 1) * cw), amp * ((amp + 1) - (amp - 1) * cw - s)]
            a = [(amp + 1) + (amp - 1) * cw + s, -2 * ((amp - 1) + (amp + 1) * cw), (amp + 1) + (amp - 1) * cw - s]
        else:  # highshelf
            b = [amp * ((amp + 1) + (amp - 1) * cw + s), -2 * amp * ((amp - 1) + (amp + 1) * cw), amp * ((amp + 1) + (amp - 1) * cw - s)]
            a = [(amp + 1) - (amp - 1) * cw + s, 2 * ((amp - 1) - (amp + 1) * cw), (amp + 1) - (amp - 1) * cw - s]
    return lfilter(np.array(b) / a[0], np.array(a) / a[0], x)


def normalize(x, peak=0.89):
    m = np.max(np.abs(x)) or 1.0
    return x / m * peak


def unit(x):
    return x / (np.max(np.abs(x)) or 1.0)


def rms_level(x, db=-16.0):
    r = np.sqrt(np.mean(x ** 2)) or 1.0
    y = x * (10 ** (db / 20) / r)
    return np.tanh(y * 1.2) / np.tanh(1.2) if np.max(np.abs(y)) > 0.95 else y


def pad(x, before=0.0, after=0.0):
    return np.concatenate([np.zeros(secs(before)), x, np.zeros(secs(after))])


def mix_at(buf, x, start, gain=1.0):
    i = secs(start)
    if i >= len(buf) or i + len(x) <= 0:
        return
    if i < 0:
        x, i = x[-i:], 0
    n = min(len(x), len(buf) - i)
    buf[i:i + n] += x[:n] * gain


def reverb(x, decay=1.8, wet=0.35, pre=0.02, bright=5000):
    n = secs(decay * 1.6)
    t = t_axis(n)
    ir = rng.standard_normal(n) * np.exp(-t * 6.9 / decay)
    ir = lowpass(ir, bright)
    ir[: secs(pre)] = 0
    ir /= np.sqrt(np.sum(ir ** 2)) or 1
    tail = np.zeros(len(x) + n)
    conv = fftconvolve(x, ir)[: len(x) + n]
    tail[: len(conv)] = conv
    dry = np.concatenate([x, np.zeros(n)])
    return dry * (1 - wet) + tail * wet * 2.2


def reverse_swell(x, decay=1.4, gain=0.5):
    """Reverse reverb: a ghostly inhale that rises into the sound."""
    r = reverb(x[::-1], decay=decay, wet=1.0)[::-1]
    lead = len(r) - len(x)
    out = np.zeros(len(r))
    out[lead:] += x
    return out + r * gain


def bitcrush(x, bits=8, hold=2):
    q = 2 ** (bits - 1)
    y = np.round(x * q) / q
    if hold > 1:
        y = np.repeat(y[::hold], hold)[: len(x)]
    return y


def distort(x, drive=3.0):
    return np.tanh(x * drive) / np.tanh(drive)


def env_adsr(n, a=0.01, d=0.1, s=0.6, r=0.2):
    e = np.ones(n) * s
    ai, di, ri = secs(a), secs(d), secs(r)
    ai = min(ai, n)
    e[:ai] = np.linspace(0, 1, ai, endpoint=False) if ai else e[:ai]
    di = min(di, n - ai)
    e[ai:ai + di] = np.linspace(1, s, di, endpoint=False) if di else e[ai:ai + di]
    if ri and ri < n:
        e[n - ri:] *= np.linspace(1, 0, ri)
    return e


def midi_hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def osc(freq, n, wave="sine", phase=0.0):
    f = np.broadcast_to(np.asarray(freq, dtype=float), (n,))
    ph = phase + 2 * np.pi * np.cumsum(f) / SR
    if wave == "sine":
        return np.sin(ph)
    if wave == "square":
        return np.sign(np.sin(ph))
    if wave == "pulse25":
        return np.where(np.mod(ph, 2 * np.pi) < np.pi / 2, 1.0, -1.0)
    if wave == "saw":
        return 2 * (np.mod(ph, 2 * np.pi) / (2 * np.pi)) - 1
    if wave == "tri":
        return 2 * np.abs(2 * (np.mod(ph, 2 * np.pi) / (2 * np.pi)) - 1) - 1
    raise ValueError(wave)


def wow(n, depth=0.004, rate=0.6, drift=0.002):
    t = t_axis(n)
    walk = np.cumsum(rng.standard_normal(n)) / SR
    walk = lowpass(walk, 0.5, 1)
    walk = walk / (np.max(np.abs(walk)) or 1) * drift
    return 1 + depth * np.sin(2 * np.pi * rate * t) + walk


def varispeed(x, rate):
    """Play x back at a time-varying rate (array per output sample)."""
    pos = np.cumsum(rate)
    pos = pos[pos < len(x) - 1]
    i = pos.astype(int)
    frac = pos - i
    return x[i] * (1 - frac) + x[i + 1] * frac


def write_ogg(rel, x, q=3):
    path = os.path.join(OUT, rel + ".ogg")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmpw = os.path.join(TMP, "o.wav")
    wavfile.write(tmpw, SR, (np.clip(x, -1, 1) * 32767).astype(np.int16))
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmpw, "-ac", "1", "-c:a", "libvorbis", "-q:a", str(q), path], check=True)
    return "sounds/sonicexe/" + rel


def noise(n):
    return rng.standard_normal(n)


# ============================================================ corruption toolkit
def fold(x, n):
    """Wrap everything past n back onto the start, so a loop's tail rings into its own head."""
    out = np.zeros(n)
    for i in range(0, len(x), n):
        seg = x[i:i + n]
        out[:len(seg)] += seg
    return out


def loop_fx(fn, x):
    """Run a stateful effect over a loop seamlessly: process two laps, keep the second."""
    n = len(x)
    return fn(np.concatenate([x, x]))[n:2 * n]


def loop_reverb(x, **kw):
    return fold(reverb(x, **kw), len(x))


def lfo(n, hz, loop=False, phase=0.0):
    """Sine LFO; in loop mode the rate is nudged so a whole number of cycles fits the loop."""
    if loop:
        hz = max(1, round(hz * n / SR)) * SR / n
    return np.sin(2 * np.pi * hz * t_axis(n) + phase)


def smooth_mod(n, hz):
    """Smooth random wander in [-1, 1] below `hz`. Built in the frequency domain, so it is periodic over n."""
    k = max(1, int(hz * n / SR))
    spec = np.zeros(n // 2 + 1, complex)
    spec[1:k + 1] = rng.standard_normal(k) + 1j * rng.standard_normal(k)
    return unit(np.fft.irfft(spec, n))


def ramp(n, a, b, start=0.0, end=None, curve=1.0):
    """Automation: a for t < start, glide to b by `end`, then hold b."""
    t = t_axis(n)
    end = n / SR if end is None else end
    u = np.clip((t - start) / max(1e-6, end - start), 0, 1) ** curve
    return a + (b - a) * u


def crush(x, bits=6.0, rate=8000.0):
    """Bitcrusher: sample-and-hold down to `rate` Hz, then quantise to `bits`. Both may be arrays."""
    n = len(x)
    r = np.broadcast_to(np.asarray(rate, float), (n,))
    k = np.floor(np.cumsum(r) / SR).astype(np.int64)
    new = np.empty(n, bool)
    new[0] = True
    np.not_equal(k[1:], k[:-1], out=new[1:])
    idx = np.maximum.accumulate(np.where(new, np.arange(n), 0))
    q = 2.0 ** (np.broadcast_to(np.asarray(bits, float), (n,)) - 1)
    return np.round(x[idx] * q) / q


def corrupt(x, bits=5.5, swing=1.0, rate=9000.0, rate_swing=0.35, mix=0.7, drive=2.0, tone=9500.0, mod_hz=0.12, loop=False):
    """The shared corrupt chain: asymmetric saturation, then a wandering 4-7 bit crush with
    sample-and-hold rate reduction blended over it, then a reconstruction low-pass (keeps the
    grit, drops the aliasing hash that would only cost bytes). `bits`/`rate` may be arrays."""
    n = len(x)
    pk = np.max(np.abs(x)) or 1.0
    sat = unit(np.tanh(x / pk * drive + 0.08) - np.tanh(0.08))
    b = np.clip(bits + swing * smooth_mod(n, mod_hz), 2.5, 12)
    r = np.clip(rate * (1 + rate_swing * smooth_mod(n, mod_hz * 1.7)), 1200, SR)
    y = crush(sat, b, r) * mix + sat * (1 - mix)
    y = loop_fx(lambda s: lowpass(s, tone, 2), y) if loop else lowpass(y, tone, 2)
    return y * pk


def read_at(x, pos, wrap=False):
    """Linear-interpolated read at fractional positions (silence outside, or wrapped)."""
    n = len(x)
    i = np.floor(pos).astype(np.int64)
    f = pos - i
    if wrap:
        return x[i % n] * (1 - f) + x[(i + 1) % n] * f
    xp = np.concatenate([x, [0.0, 0.0]])
    out = xp[np.clip(i, 0, n)] * (1 - f) + xp[np.clip(i + 1, 0, n)] * f
    out[(pos < 0) | (pos >= n)] = 0
    return out


def tape(x, wow=0.004, wow_hz=0.45, flutter=0.0012, flutter_hz=7.3, drift=0.004, sags=(), extra=None, loop=False):
    """Tape transport: wow, flutter, slow random drift, pitch sags [(start, depth, length)] and an
    optional extra speed curve. In loop mode the speed averages to exactly 1 and reading wraps."""
    n = len(x)
    rate = (1 + wow * lfo(n, wow_hz, loop) + flutter * lfo(n, flutter_hz, loop) * (0.7 + 0.3 * smooth_mod(n, 0.4))
            + drift * smooth_mod(n, 0.07))
    for st, depth, length in sags:
        a, m = secs(st), secs(length)
        if a >= n or m < 2:
            continue
        u = np.arange(m) / m
        bump = np.where(u < 0.7, np.sin(np.pi / 2 * u / 0.7) ** 2, np.cos(np.pi / 2 * (u - 0.7) / 0.3) ** 2)
        e = min(n, a + m)
        rate[a:e] -= depth * bump[:e - a]
    if extra is not None:
        rate = rate + extra
    if loop:
        rate += 1 - rate.mean()
    pos = np.concatenate([[0.0], np.cumsum(rate)[:-1]])
    return read_at(x, pos, wrap=loop)


def tape_stop(x, t0, stop=1.0, gap=0.5, spin=0.2, curve=1.6):
    """The tape grinds to a halt at t0 (pitch dives to nothing over `stop` s), hangs dead for `gap` s,
    then jerks back up to speed over `spin` s, landing on the original timeline (the stop eats time)."""
    y = x.copy()
    n = len(x)
    a = secs(t0)
    if a >= n:
        return y
    m = min(secs(stop), n - a)
    r = (1 - np.arange(m) / max(1, m)) ** curve
    seg = read_at(x, a + np.concatenate([[0.0], np.cumsum(r)[:-1]]))
    k = min(m, secs(0.015))
    seg[m - k:] *= np.linspace(1, 0, k)
    y[a:a + m] = seg
    c = min(n, a + m + secs(gap))
    y[a + m:c] = 0
    return spin_up(y, c / SR, spin, src=x) if spin > 0 else y


def spin_up(x, t0=0.0, spin=0.25, src=None):
    """The tape lurches from standstill back to speed over `spin` s, landing exactly on the timeline."""
    src = x if src is None else src
    y = x.copy()
    c = secs(t0)
    k = min(secs(spin), len(x) - c)
    if k < 8:
        return y
    r = (np.arange(1, k + 1) / k) ** 2
    pos = (c + k) - np.cumsum(r[::-1])[::-1]
    s = read_at(src, pos)
    f = min(k, secs(0.006))
    s[:f] *= np.linspace(0, 1, f)
    y[c:c + k] = s
    return y


def dropouts(x, count=6, shortest=0.03, longest=0.3, depth=0.9, clear=()):
    """Oxide dropouts: the signal sinks into a muffled hole for a moment."""
    n = len(x)
    g = np.ones(n)
    for _ in range(count):
        m = secs(rng.uniform(shortest, longest))
        a = int(rng.integers(0, max(1, n - m)))
        if any(abs(a / SR - c) < 1.5 for c in clear):
            continue
        lo = 1 - depth * rng.uniform(0.7, 1.0)
        k = max(1, min(m // 2, secs(0.008)))
        e = np.full(m, lo)
        e[:k] = np.linspace(1, lo, k)
        e[m - k:] = np.linspace(lo, 1, k)
        g[a:a + m] = np.minimum(g[a:a + m], e)
    return x * g + lowpass(x, 700) * (1 - g) * 0.3


def stutter_at(x, t0, length=0.4, chunk=0.06):
    """A skipping-CD stutter in place: [t0, t0+length) repeats its first `chunk`."""
    y = x.copy()
    a, m, c = secs(t0), secs(length), max(32, secs(chunk))
    if a + m > len(x):
        return y
    piece = x[a:a + c].copy()
    f = min(c // 4, secs(0.002))
    piece[:f] *= np.linspace(0, 1, f)
    piece[c - f:] *= np.linspace(1, 0, f)
    y[a:a + m] = np.tile(piece, m // c + 1)[:m]
    return y


def sub_drone(n, hz, loop=False):
    """A sub-bass sine with a little saturation so small speakers still feel it."""
    if loop:
        hz = max(1, round(hz * n / SR)) * SR / n
    return np.tanh(1.6 * np.sin(2 * np.pi * hz * t_axis(n))) / np.tanh(1.6)


def squelch(d=0.5, low=160, high=1300):
    """One wet gore squelch: mushy resonant noise, bubbling pops and sticky clicks."""
    n = secs(d)
    t = t_axis(n)
    env = np.zeros(n)
    for _ in range(int(rng.integers(3, 7))):
        c, w = rng.uniform(0, d * 0.65), rng.uniform(0.012, 0.05)
        env += np.exp(-((t - c) / w) ** 2) * rng.uniform(0.4, 1.0)
    env = np.minimum(env, 1.4)
    buf = bandpass(noise(n), low, high, 2) * env * 2.5
    buf += bandpass(noise(n), 280, 700, 2) * env * np.sin(2 * np.pi * rng.uniform(6, 14) * t) ** 2 * 2.0
    for _ in range(int(rng.integers(4, 10))):
        m = secs(rng.uniform(0.012, 0.045))
        tt = t_axis(m)
        f = rng.uniform(180, 900) * (1 + 1.3 * tt / max(tt[-1], 1e-4))
        mix_at(buf, np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * rng.uniform(45, 110)), rng.uniform(0, d * 0.8), rng.uniform(0.3, 0.8))
    for _ in range(int(rng.integers(2, 6))):
        m = secs(rng.uniform(0.002, 0.006))
        mix_at(buf, highpass(noise(m), 2500) * np.hanning(m), rng.uniform(0, d * 0.8), rng.uniform(0.2, 0.5))
    return distort(unit(lowpass(buf, 4500)) * 1.4, 1.5)


def heartbeat(pitch=1.0):
    """One heavy lub-dub, saturated so it reads on small speakers."""
    def thump(f0, d, g):
        m = secs(d)
        tt = t_axis(m)
        f = f0 * pitch * (1 + 1.4 * np.exp(-tt * 35))
        s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 16)
        return (s + lowpass(noise(m), 160) * np.exp(-tt * 30) * 0.6) * g
    out = np.zeros(secs(0.62))
    mix_at(out, thump(52, 0.3, 1.0), 0.0)
    mix_at(out, thump(64, 0.24, 0.7), 0.17 + rng.uniform(-0.015, 0.02))
    return distort(out * 1.8, 1.7)


def heartbeats(n, bpm=92, wander=0.2, skip=0.1, stumble=0.12, pitch=1.0):
    """An irregular heart: wandering tempo, skipped beats, stumbling double beats."""
    buf = np.zeros(n + secs(1))
    t = 0.05
    while t < n / SR:
        if rng.random() > skip:
            mix_at(buf, heartbeat(pitch), t, rng.uniform(0.8, 1.0))
        if rng.random() < stumble:
            mix_at(buf, heartbeat(pitch * 1.05), t + rng.uniform(0.3, 0.42), 0.55)
        t += 60 / bpm * (1 + rng.uniform(-wander, wander))
    return buf


def creak(d=1.2, lo=14.0, hi=55.0, bright=1.0):
    """Stick-slip creak: an irregular click train through woody resonances (rope, strings, old wood)."""
    n = secs(d)
    rate = lo + (hi - lo) * (0.5 + 0.5 * smooth_mod(n, 3.0))
    k = np.floor(np.cumsum(rate) / SR)
    imp = np.zeros(n)
    imp[1:][k[1:] != k[:-1]] = 1.0
    imp *= rng.uniform(0.3, 1.0, n) * np.sin(np.pi * t_axis(n) / d) ** 0.7
    res = bandpass(imp, 300, 520, 2) + bandpass(imp, 800, 1100, 2) * 0.7 + bandpass(imp, 1900, 2500, 2) * 0.4 * bright
    return unit(res)


FORMANTS = {"a": ((750, 1.0), (1200, 0.55), (2700, 0.25)), "o": ((480, 1.0), (850, 0.45), (2600, 0.15)),
            "u": ((330, 1.0), (750, 0.3), (2400, 0.1))}


def choir(midis, d, vowel="a", detune=14.0, voices=3, vib=5.0):
    """A crude formant choir: detuned, vibrating saw voices through vowel formants."""
    n = secs(d)
    src = np.zeros(n)
    for m in midis:
        for _ in range(voices):
            f = midi_hz(m) * 2 ** (rng.normal(0, detune) / 1200) * wow(n, 0.004, vib * rng.uniform(0.8, 1.2), 0.002)
            src += osc(f, n, "saw", phase=rng.uniform(0, 2 * np.pi))
    out = sum(bandpass(src, f * 0.88, f * 1.12, 2) * g for f, g in FORMANTS[vowel])
    return unit(out + highpass(noise(n), 3000) * 0.02 * np.max(np.abs(out)))


def ghost_whispers(texts, d, rev=0.5):
    """A crowd of whispers at different pitches and speeds, some of them backwards."""
    buf = np.zeros(secs(d))
    for txt in texts:
        w = tts(txt, voice="en-us+whisper", speed=int(rng.integers(105, 165)), pitch=int(rng.integers(15, 85)), amp=160)
        w = highpass(w, 650)
        if rng.random() < rev:
            w = w[::-1]
        w = w[: secs(d)]
        mix_at(buf, w, rng.uniform(0, max(0.01, d - len(w) / SR)), rng.uniform(0.35, 1.0))
    return buf


# ============================================================ voice
def tts(text, voice="mb-us2", speed=118, pitch=22, amp=120, gap=0):
    w = os.path.join(TMP, "tts.wav")
    subprocess.run(["espeak-ng", "-v", voice, "-s", str(speed), "-p", str(pitch), "-a", str(amp), "-g", str(gap), "-w", w, text],
                   check=True, capture_output=True)
    sr, x = wavfile.read(w)
    x = x.astype(float)
    if x.ndim > 1:
        x = x.mean(axis=1)
    x /= (np.max(np.abs(x)) or 1)
    g = np.gcd(SR, sr)
    x = resample_poly(x, SR // g, sr // g)
    # trim silence
    nz = np.where(np.abs(x) > 0.02)[0]
    if len(nz):
        x = x[max(0, nz[0] - 200): nz[-1] + 400]
    return x


def grain_pitch(x, ratio, grain=0.046):
    """Time-preserving granular pitch shift (ratio < 1 lowers pitch)."""
    G = secs(grain)
    H = G // 4
    win = np.hanning(G)
    out = np.zeros(len(x) + G)
    norm = np.zeros(len(x) + G)
    src = np.concatenate([x, np.zeros(G * 2)])
    n = np.arange(G)
    for start in range(0, len(x), H):
        idx = start + n * ratio
        i = idx.astype(int)
        f = idx - i
        g = (src[i] * (1 - f) + src[i + 1] * f) * win
        out[start:start + G] += g
        norm[start:start + G] += win
    norm[norm < 1e-3] = 1
    return (out / norm)[: len(x)]


N_FFT, HOP = 1024, 256
_WIN = np.hanning(N_FFT + 1)[:-1]


def stft(x):
    xp = np.concatenate([np.zeros(N_FFT), x, np.zeros(2 * N_FFT)])
    frames = (len(xp) - N_FFT) // HOP + 1
    idx = np.arange(N_FFT)[None, :] + HOP * np.arange(frames)[:, None]
    return np.fft.rfft(xp[idx] * _WIN, axis=1)


def istft(F, length):
    frames = F.shape[0]
    y = np.zeros(HOP * (frames - 1) + N_FFT)
    ws = np.zeros_like(y)
    idx = np.arange(N_FFT)[None, :] + HOP * np.arange(frames)[:, None]
    np.add.at(y, idx, np.fft.irfft(F, n=N_FFT, axis=1) * _WIN)
    np.add.at(ws, idx, np.broadcast_to(_WIN ** 2, idx.shape))
    return (y / np.maximum(ws, 1e-6))[N_FFT:N_FFT + length]


def spectral_envelope(F, lifter=48):
    """Cepstrally smoothed magnitude envelope per frame (the formants, without the harmonics)."""
    cep = np.fft.irfft(np.log(np.abs(F) + 1e-7), n=N_FFT, axis=1)
    cep[:, lifter:N_FFT - lifter] = 0
    return np.exp(np.fft.rfft(cep, axis=1).real)


def fp_shift(x, pitch_st, formant_st=0.0):
    """Shift the pitch by pitch_st semitones but move the formants only by formant_st,
    so a voice can drop very low and still say its words."""
    y = grain_pitch(x, 2 ** (pitch_st / 12))
    X, Y = stft(x), stft(y)
    env_x = spectral_envelope(X)
    k = np.arange(env_x.shape[1])
    src = np.clip(k / 2 ** (formant_st / 12), 0, env_x.shape[1] - 1)
    i = src.astype(int)
    j = np.minimum(i + 1, env_x.shape[1] - 1)
    f = src - i
    target = env_x[:, i] * (1 - f) + env_x[:, j] * f
    return istft(Y * np.minimum(target / np.maximum(spectral_envelope(Y), 1e-6), 8.0), len(x))


def roughen(x, amount=0.6):
    """Partial phase scrambling: a hoarse, gravelly copy that keeps every word in place."""
    X = stft(x)
    return istft(X * np.exp(1j * rng.uniform(-np.pi, np.pi, X.shape) * amount), len(x))


def fry(n, rate=34.0, jitter=0.35, depth=0.5, width=0.45):
    """Irregular vocal-fry pulse train used as an amplitude modulator: the creak in the throat."""
    m = np.zeros(n)
    pos = 0.0
    while pos < n:
        per = SR / (rate * (1 + rng.uniform(-jitter, jitter)))
        w = max(4, int(per * width * rng.uniform(0.8, 1.2)))
        a = int(pos)
        seg = np.hanning(2 * w + 1)[: min(2 * w + 1, n - a)]
        m[a:a + len(seg)] = np.maximum(m[a:a + len(seg)], seg * rng.uniform(0.7, 1.0))
        pos += per
    return (1 - depth) + depth * m


def mod_delay(x, base_ms, depth_ms, rate, phase=0.0):
    """A slowly modulated delay line (one chorus voice)."""
    n = len(x)
    d = (base_ms + depth_ms * np.sin(2 * np.pi * rate * t_axis(n) + phase)) * SR / 1000
    return read_at(x, np.arange(n) - d)


def squeeze_pauses(x, max_gap=0.32, thr=0.015):
    """Shorten internal silences longer than max_gap: keeps the slow syllables, trims dead air."""
    h = secs(0.01)
    quiet = np.array([np.max(np.abs(x[i:i + h])) < thr for i in range(0, len(x), h)])
    keep = max(2, int(max_gap / 0.01))
    out, i, nf = [], 0, len(quiet)
    while i < nf:
        j = i
        while j < nf and quiet[j] == quiet[i]:
            j += 1
        if quiet[i] and 0 < i and j < nf and j - i > keep:
            out.append(x[i * h: i * h + keep * h // 2])
            out.append(x[j * h - keep * h // 2: j * h])
        else:
            out.append(x[i * h: j * h])
        i = j
    return np.concatenate(out)


def trim_tail(x, db=-58):
    thr = 10 ** (db / 20) * (np.max(np.abs(x)) or 1)
    nz = np.where(np.abs(x) > thr)[0]
    if len(nz):
        x = x[: min(len(x), nz[-1] + secs(0.05))].copy()
        f = min(len(x), secs(0.04))
        x[len(x) - f:] *= np.linspace(1, 0, f)
    return x


def fitted_tts(text, voice, speed, pitch, gap, max_gap, max_dry, top=150):
    """Say it at `speed` if it fits in max_dry seconds, otherwise a little faster until it does."""
    while True:
        x = squeeze_pauses(tts(text, voice, speed, pitch, 120, gap), max_gap)
        if len(x) / SR <= max_dry or speed >= top:
            return x
        speed += 6


def demon(x, depth=1.0, growl=34.0, room=1.7):
    """Layered demonic voice: lowered main voice, octave-down, sub growl, grit, reverb (laughs, hurt, death)."""
    t = t_axis(len(x))
    main = grain_pitch(x, 2 ** (-5 / 12))
    low = grain_pitch(x, 2 ** (-12 / 12)) * 0.6 * depth
    sub = grain_pitch(x, 2 ** (-19 / 12)) * 0.28 * depth
    v = main + low + sub
    v = v * (0.72 + 0.28 * np.sin(2 * np.pi * growl * t))  # throat flutter
    v = distort(v * 1.2, 2.0)
    v = lowpass(v, 5200)
    v = highpass(v, 70)
    return v, room


def whisper_layer(text, length):
    w = tts(text, voice="en-us+whisper", speed=120, pitch=60, amp=160)
    w = highpass(w, 900)
    out = np.zeros(length)
    out[: min(length, len(w))] = w[:length]
    return out


def exe_breath(d=0.42):
    """A slow, close exhale through the teeth."""
    n = secs(d)
    t = t_axis(n)
    b = bandpass(noise(n), 500, 3800) * np.sin(np.pi * t / d) ** 1.5 * (0.7 + 0.3 * fry(n, 30, 0.4, 0.6))
    return b * 0.6


def voice_line(text, speed=80, max_dry=4.1, **_):
    """Sonic.exe as Lord X: slow, deep, raspy, deliberate and close to your ear.

    The pitch drops 6 semitones while the formants only drop 1, so the words survive. The body of
    the voice (below 3.2 kHz) gets the gravel: scrambled phase for hoarseness, an irregular vocal
    fry and throat saturation. The band above it is taken from the unshifted voice: the granular
    shifter smears t/k/p bursts, and layering the original top end back in lifted speech-recognition
    word accuracy on these lines from about 72% to 80%. A low-passed octave-down shadow gives chest,
    and a tiny dry room keeps him right next to you rather than in a cathedral."""
    x = fitted_tts(text, "mb-us2", speed, 0, 3, 0.34, max_dry)
    body = lowpass(fp_shift(x, -6, -1), 3200, 4)
    edge = x - lowpass(x, 3200, 4)
    body = body * 0.75 + roughen(body, 0.65) * 0.55
    n = len(body)
    body = body * fry(n, 34, 0.35, 0.5)
    pk = np.max(np.abs(body)) or 1
    body = body + (np.tanh(3.0 * body / pk + 0.15) - np.tanh(0.15)) * 0.35 * pk
    v = unit(body + edge * 1.1)
    v = v + unit(lowpass(grain_pitch(x, 0.5), 380, 4)) * 0.35
    v = biquad(v, "lowshelf", 170, 2.5)
    v = biquad(v, "peak", 2800, 4.0, 0.8)
    v = biquad(v, "highshelf", 4500, 2.0)
    v = highpass(lowpass(v, 8500), 40)
    v = rms_level(v, -17)
    br = exe_breath(0.36) * 0.18 * np.max(np.abs(v))
    v = np.concatenate([v, np.zeros(len(br) - secs(0.08))])
    v[len(v) - len(br):] += br
    v = reverb(v, decay=0.45, wet=0.12, pre=0.004, bright=4500)
    return trim_tail(normalize(v, 0.92))


# ============================================================ laughs
def ha(pitch, syl="ha", speed=150):
    return tts(syl, speed=speed, pitch=pitch)


def laugh(count=12, start_gap=0.26, end_gap=0.15, p0=30, p1=55, syl="ha", deep=True, glitch=False, tail=1.6):
    gaps = np.linspace(start_gap, end_gap, count)
    pitches = np.concatenate([np.linspace(p0, p1, count // 2), np.linspace(p1, p0 - 10, count - count // 2)])
    total = float(np.sum(gaps)) + 1.0
    buf = np.zeros(secs(total))
    pos = 0.0
    for g, p in zip(gaps, pitches):
        s = ha(int(np.clip(p + rng.integers(-6, 6), 0, 99)), syl)
        s = s[: secs(0.32)] * np.hanning(len(s[: secs(0.32)])) ** 0.3
        mix_at(buf, s, pos, 0.7 + 0.3 * rng.random())
        pos += g
    if deep:
        v, _ = demon(buf)
    else:
        v = grain_pitch(buf, 2 ** (3 / 12)) + grain_pitch(buf, 2 ** (-2 / 12)) * 0.4
        v = highpass(v, 200)
    if glitch:
        out = []
        i = 0
        while i < len(v):
            n = secs(rng.uniform(0.03, 0.09))
            chunk = v[i:i + n]
            reps = rng.choice([1, 1, 1, 2, 3])
            out.extend([chunk] * reps)
            i += n
        v = bitcrush(np.concatenate(out), 7, 3)
    v = rms_level(v, -16)
    v = reverse_swell(v, 1.0, 0.25)
    return normalize(reverb(v, decay=tail, wet=0.35), 0.92)


# ============================================================ effects
def fx_static(d=1.4):
    n = secs(d)
    x = noise(n) * (0.6 + 0.4 * (rng.random(n) > 0.995).cumsum() % 2)
    x = bitcrush(bandpass(x, 300, 9000), 6, 2)
    e = env_adsr(n, 0.01, 0.2, 0.8, 0.4)
    return normalize(x * e, 0.7)


def fx_glitch(d=0.8):
    n = secs(d)
    x = np.zeros(n)
    pos = 0
    while pos < n:
        ln = secs(rng.uniform(0.02, 0.08))
        f = rng.choice([110, 220, 440, 880, 1760, 3520]) * rng.uniform(0.9, 1.1)
        seg = osc(f, ln, rng.choice(["square", "saw", "pulse25"])) * 0.5 + noise(ln) * 0.3
        x[pos:pos + ln] = seg[: max(0, min(ln, n - pos))]
        pos += ln
    return normalize(bitcrush(x, 5, 3) * env_adsr(n, 0.005, 0.1, 0.9, 0.1), 0.75)


def fx_teleport(d=1.2):
    n = secs(d)
    t = t_axis(n)
    sw = noise(n) * np.linspace(0, 1, n) ** 3
    sw = bandpass(sw, 400, 6000)
    boom = osc(np.linspace(90, 30, n), n) * np.exp(-np.maximum(0, t - d * 0.7) * 8) * (t > d * 0.7)
    return normalize(reverb(sw * 0.6 + boom, 1.0, 0.3)[:n + secs(0.8)], 0.85)


def fx_jumpscare():
    d = 1.8
    n = secs(d)
    t = t_axis(n)
    cluster = sum(osc(midi_hz(m) * wow(n, 0.01, 7), n, "saw") for m in (52, 53, 58, 59, 64, 65))
    scr = tts("aaaaaah", speed=80, pitch=99)
    scr = grain_pitch(np.resize(scr, n), 2 ** (7 / 12))
    x = distort(cluster * 0.25 + scr * 0.8 + noise(n) * 0.3, 4)
    x *= np.exp(-t * 1.6)
    return normalize(reverb(x, 1.4, 0.3), 0.98)


def fx_tentacle(d=1.6):
    n = secs(d)
    t = t_axis(n)
    wet = noise(n)
    mod = 0.5 + 0.5 * np.sin(2 * np.pi * (6 + 4 * np.sin(2 * np.pi * 0.7 * t)) * t)
    x = lowpass(wet, 900) * mod * 3
    x += osc(np.linspace(80, 40, n), n, "saw") * 0.3
    x *= env_adsr(n, 0.05, 0.3, 0.7, 0.5)
    return normalize(reverb(distort(x, 2), 0.8, 0.25), 0.85)


def fx_rift_open(d=4.5):
    n = secs(d)
    t = t_axis(n)
    rumble = lowpass(noise(n), 120) * 6
    swell = bandpass(noise(n), 600, 5000) * (t / d) ** 2
    tone = sum(osc(f * wow(n, 0.01, 0.3), n, "saw") for f in (55, 58.3, 82.4)) * 0.2
    x = (rumble + swell * 0.8 + tone) * env_adsr(n, 1.0, 0.5, 0.9, 1.0)
    w = whisper_layer("come with me", n) * 0.5
    return normalize(reverb(x + w, 2.5, 0.45), 0.9)


def fx_tv_on():
    d = 1.6
    n = secs(d)
    thump = osc(np.linspace(120, 40, secs(0.25)), secs(0.25)) * np.exp(-t_axis(secs(0.25)) * 14)
    whine = osc(7800, n) * 0.05 * env_adsr(n, 0.05, 0.1, 1, 0.3)
    st = fx_static(d) * 0.6
    x = st + whine
    x[: len(thump)] += thump
    return normalize(x, 0.85)


def fx_hurt():
    x = tts("argh", speed=150, pitch=30)
    v, _ = demon(x)
    return normalize(reverb(distort(v, 3), 0.6, 0.2), 0.9)


def fx_death():
    x = tts("noooooo", speed=70, pitch=20)
    v, _ = demon(x)
    v = varispeed(v, np.linspace(1.0, 0.4, len(v) * 2))
    return normalize(reverb(v, 3.0, 0.5), 0.9)


def fx_footsteps():
    d = 2.4
    buf = np.zeros(secs(d))
    for i, st in enumerate(np.arange(0.1, d - 0.2, 0.45)):
        n = secs(0.12)
        step = lowpass(noise(n), 700) * np.exp(-t_axis(n) * 40)
        mix_at(buf, step, st + rng.uniform(-0.03, 0.03), 0.6 + 0.2 * i / 5)
    return normalize(reverb(buf, 0.9, 0.3), 0.7)


def fx_breath():
    d = 2.2
    n = secs(d)
    t = t_axis(n)
    b = bandpass(noise(n), 300, 2500) * (np.sin(np.pi * np.clip(t / 0.9, 0, 1)) ** 2 + 0.7 * np.sin(np.pi * np.clip((t - 1.1) / 1.0, 0, 1)) ** 2)
    b = grain_pitch(b, 0.7)
    return normalize(reverb(b, 0.8, 0.25), 0.6)


# ============================================================ music
def note(m, dur, wave="square", vol=0.3, a=0.005, d=0.08, s=0.5, r=0.08, detune=0.0, wobble=0.0):
    n = secs(dur)
    f = midi_hz(m) * 2 ** (detune / 1200)
    if wobble:
        f = f * wow(n, wobble, 5.5, 0)
    return osc(f, n, wave) * env_adsr(n, a, d, s, min(r, dur * 0.5)) * vol


def bent(m, dur, wave="square", vol=0.3, bend=-60.0, detune=0.0, a=0.005, s=0.7):
    """A note whose pitch sags `bend` cents across its length (tired tape, dying toy)."""
    n = secs(dur)
    cents = detune + bend * np.linspace(0, 1, n) ** 1.5
    return osc(midi_hz(m) * 2 ** (cents / 1200), n, wave) * env_adsr(n, a, 0.08, s, min(0.1, dur * 0.4)) * vol


def bell(m, dur, vol=0.3, detune=0.0):
    n = secs(dur)
    t = t_axis(n)
    f = midi_hz(m) * 2 ** (detune / 1200)
    x = osc(f, n) + 0.4 * osc(f * 2.76, n) * np.exp(-t * 6) + 0.25 * osc(f * 5.4, n) * np.exp(-t * 12)
    return x * np.exp(-t * 2.2) * vol


def seq(buf, events, bpm):
    beat = 60.0 / bpm
    for ev in events:
        start, x = ev
        mix_at(buf, x, start * beat)


def crackle(n, rate=0.9993, level=0.5, hiss=0.015):
    return (rng.random(n) > rate) * rng.standard_normal(n) * level + lowpass(noise(n), 3000) * hiss


def kick_drum(f0=150, floor=42, d=0.22, k=22):
    m = secs(d)
    kt = t_axis(m)
    return osc(f0 * np.exp(-kt * k) + floor, m) * np.exp(-kt * 11)


def snare_drum(d=0.16, lo=900, hi=7000, k=20):
    return bandpass(noise(secs(d)), lo, hi) * np.exp(-t_axis(secs(d)) * k)


def crushed_drums(drums, bits=4.5, rate=11000):
    """Drums hit the crusher hardest: 4-5 bits over the top of the clean hits."""
    pk = np.max(np.abs(drums)) or 1
    return (crush(drums / pk, bits, rate) * 0.65 + drums / pk * 0.35) * pk


def music_haunt():
    """Uneasy ambient for the overworld once he's awake (original): a music box rotting on a
    crushed, sagging tape over a semitone drone, with wet things and whispers in the dark."""
    bpm = 56
    beat = 60 / bpm
    d = 88.0
    n = secs(d)
    t = t_axis(n)
    buf = np.zeros(n + secs(6))
    # drone: A1 against a creeping Bb1 (semitone rub), slowly breathing, with a beating sub under it
    dr = osc(55 * wow(n, 0.003, 0.1), n, "saw") * 0.5 + osc(58.27 * wow(n, 0.004, 0.13), n, "sine") * 0.6
    dr = lowpass(dr, 380) * (0.5 + 0.5 * np.sin(2 * np.pi * t / 24) ** 2)
    buf[:n] += dr * 0.5 + (sub_drone(n, 27.5) + sub_drone(n, 29.14) * 0.7) * 0.18
    # music box phrase (A minor with flat 2 and flat 5 colouring); every lap loses teeth, slides
    # flatter, and drags a quarter-tone ghost of itself along
    phrase = [(0, 69), (1, 72), (2, 76), (3, 75), (4, 74), (5.5, 72), (6, 70), (7, 69),
              (8, 69), (9, 72), (10, 76), (11, 77), (12, 75), (13.5, 74), (14, 70), (15, 64)]
    for lap, rep in enumerate(range(0, int(d / beat) - 16, 20)):
        for b, m in phrase:
            if rng.random() < 0.9 - 0.1 * lap:
                det = rng.normal(0, 14) - 12 * lap - 30 * lap * (b / 16)
                when = (rep + b) * beat + rng.uniform(-0.04, 0.04) * lap
                mix_at(buf, bell(m, 2.2, 0.16, det), when)
                mix_at(buf, bell(m, 2.0, 0.05 + 0.02 * lap, det + 50), when + 0.011)
    # reversed low tritone swells every 8 beats
    for b in range(4, int(d / beat), 8):
        mix_at(buf, (bell(45, 3.0, 0.4) + bell(51, 3.0, 0.3))[::-1], b * beat)
    # distant whispers and wet things in the dark
    for st, txt in ((14, "i see you"), (37, "behind you"), (60, "you are not alone"), (79, "come closer")):
        w = whisper_layer(txt, secs(3))
        w = reverb(grain_pitch(w, 0.9)[::-1] if st % 2 else w, 2.5, 0.6)
        mix_at(buf, w, st, 0.12)
    for c in (8.5, 23.0, 41.5, 55.0, 69.5, 83.0):
        mix_at(buf, reverb(squelch(rng.uniform(0.4, 0.7)), 1.6, 0.5), c + rng.uniform(-1, 1), 0.09)
    buf[:n] += crackle(n)
    buf = reverb(buf, 3.0, 0.4)[:n]
    buf = corrupt(buf, bits=5.5, swing=1.2, rate=8000, rate_swing=0.4, mix=0.6, drive=1.6, tone=9000)
    buf = tape(buf, wow=0.004, wow_hz=0.22, flutter=0.0015, drift=0.006, sags=((17, 0.05, 4), (45, 0.07, 5), (72, 0.1, 6)))
    for st in (30.5, 63.0):
        buf = tape_stop(buf, st, stop=1.2, gap=1.6, spin=0.25)
    buf = dropouts(buf, 8)
    fade = np.minimum(1, np.minimum(t / 2.5, (d - t) / 3.0))
    return rms_level(buf * fade, -20)


def music_rift():
    """His world: a slowed, dragging, broken 16-bit-style lament (original). Seamless loop: three laps
    of the lament, each one flatter, crushed down to 4-6 bits, with his voice running backwards."""
    bpm = 70
    beat = 60 / bpm
    laps = 3
    lap_beats = 32
    L = laps * lap_beats * beat
    n = secs(L)
    t = t_axis(n)
    buf = np.zeros(n + secs(8))
    lead = [  # D minor with a sour flat-5 (G#) and flat-2 (Eb)
        (0, 74, 1.5), (1.5, 72, 0.5), (2, 69, 1), (3, 68, 1), (4, 69, 2), (6, 65, 1), (7, 64, 1),
        (8, 62, 1.5), (9.5, 63, 0.5), (10, 65, 1), (11, 69, 1), (12, 68, 3), (15, 62, 1),
        (16, 74, 1.5), (17.5, 75, 0.5), (18, 74, 1), (19, 72, 1), (20, 69, 2), (22, 68, 2),
        (24, 65, 1), (25, 64, 1), (26, 62, 1), (27, 61, 1), (28, 62, 4),
    ]
    bass = [(0, 38), (4, 38), (8, 34), (12, 44), (16, 38), (20, 37), (24, 34), (28, 38)]
    for lap in range(laps):
        rep = lap * lap_beats
        for b, m, ln in lead:
            det = rng.normal(0, 10) - 45 * ((rep + b) / (laps * lap_beats)) ** 1.4  # slips flatter through the loop
            at = (rep + b) * beat
            mix_at(buf, note(m, ln * beat * 0.95, "pulse25", 0.22, detune=det, wobble=0.006), at)
            mix_at(buf, note(m + 12, ln * beat * 0.9, "square", 0.05, detune=25 + det * 1.5), at + 0.02 * beat)
            if lap:  # a quarter-tone ghost creeps in under the lead
                mix_at(buf, note(m, ln * beat * 0.9, "pulse25", 0.05 + 0.04 * lap, detune=det + 50, wobble=0.012), at + 0.03 * beat)
        for b, m in bass:
            mix_at(buf, note(m, 4 * beat * 0.98, "tri", 0.35, a=0.02, s=0.8, detune=-18 * lap), (rep + b) * beat)
        for b in range(lap_beats):
            if rng.random() < 0.94 - 0.12 * lap:
                arp = [62, 65, 69, 68][b % 4] + (0 if (b // 8) % 2 == 0 else -2)
                mix_at(buf, note(arp, beat * 0.4, "square", 0.05, detune=rng.normal(0, 15) - 15 * lap), (rep + b + 0.5) * beat)
        for bar in range(1, 8, 2):  # something wet on the off-bars
            mix_at(buf, reverb(squelch(rng.uniform(0.35, 0.6)), 1.2, 0.4), (rep + bar * 4 + 3.5) * beat, 0.1)
    buf[:n] += lowpass(osc(36.7 * (1 + 0.004 * lfo(n, 0.08, True)), n, "saw"), 200) * 0.35 + sub_drone(n, 36.7, True) * 0.16
    for st, txt in ((9, "welcome to my world"), (37, "stay here forever"), (64, "you cannot leave")):
        mix_at(buf, voice_line(txt)[::-1], st, 0.12)
    buf = fold(buf, n)
    buf = loop_reverb(buf, decay=2.6, wet=0.42)
    buf = corrupt(buf, bits=5.0, swing=1.1, rate=7000, rate_swing=0.4, mix=0.75, drive=2.4, tone=8500, loop=True)
    lap_len = lap_beats * beat
    drag = -0.035 * ((t % lap_len) / lap_len) ** 2  # every lap the tape drags flatter, then snaps back
    buf = tape(buf, wow=0.003, wow_hz=0.3, flutter=0.0015, drift=0.004, extra=drag, loop=True)
    buf = tape_stop(buf, 40.0, stop=1.3, gap=0.8, spin=0.25)
    buf = tape_stop(buf, L - 2.1, stop=1.4, gap=0.7, spin=0)  # the seam: it dies, then lurches back to life
    buf = spin_up(buf, 0.0, 0.3)
    buf = dropouts(buf, 7, clear=(0, L, 40.0))
    return rms_level(buf, -19)


def music_chase():
    """Relentless chase: distorted pulse, chromatic bass, screaming strings (original). Now with a
    crushed kit, a band sliding out of tune, wet hits, a breakdown where only your heart is left,
    and stutters. Seamless 40-bar loop."""
    bpm = 158
    beat = 60 / bpm
    bars = 40
    L = bars * 4 * beat
    n = secs(L)
    buf = np.zeros(n + secs(4))
    drums = np.zeros(n + secs(4))
    kick = kick_drum()
    snare = snare_drum()
    bass_line = [40, 40, 41, 40, 46, 40, 41, 43]
    for bar in range(bars):
        brk = 24 <= bar < 28
        drift = -38 * (bar / bars) ** 1.5
        for b in range(4):
            pos = bar * 4 + b
            if not brk:
                mix_at(drums, kick * 0.9, pos * beat)
                if b in (1, 3):
                    mix_at(drums, snare * 0.45, pos * beat)
                if bar % 2 == 1 and b == 3:
                    mix_at(drums, kick * 0.6, (pos + 0.5) * beat)
        for i in range(8):
            m = bass_line[i] + (5 if (bar // 4) % 4 == 2 else 0)
            at = (bar * 4 + i * 0.5) * beat
            mix_at(buf, note(m, beat * 0.45, "saw", 0.3, s=0.7, detune=drift), at)
            if bar >= 16:
                mix_at(buf, note(m, beat * 0.4, "saw", 0.07, detune=drift + 50), at + 0.01)
        if bar % 2 == 0 and not brk:
            for m in (64, 65, 70):
                mix_at(buf, note(m, beat * 0.3, "saw", 0.12, detune=drift), (bar * 4 + 1.5) * beat)
                mix_at(buf, note(m + 1, beat * 0.3, "saw", 0.1, detune=drift), (bar * 4 + 3.5) * beat)
                mix_at(buf, note(m, beat * 0.3, "saw", 0.04, detune=drift - 50), (bar * 4 + 1.52) * beat)
        if bar % 8 == 4:
            sn = secs(8 * beat)
            gl = osc(np.linspace(midi_hz(88), midi_hz(76), sn) * wow(sn, 0.02, 9, 0), sn, "saw")
            mix_at(buf, lowpass(gl, 6000) * env_adsr(sn, 0.6, 0.2, 0.8, 1.0) * 0.12, bar * 4 * beat)
            gq = osc(np.linspace(midi_hz(88.5), midi_hz(75.5), sn) * wow(sn, 0.03, 7, 0), sn, "saw")
            mix_at(buf, lowpass(gq, 5000) * env_adsr(sn, 0.9, 0.2, 0.8, 1.0) * 0.05, bar * 4 * beat)
        if bar % 4 == 3 and not brk:
            mix_at(drums, squelch(0.4), (bar * 4 + 3) * beat, 0.5)
    # the breakdown: a reversed swell drags you back in at bar 28
    sw = reverb(bell(40, 2.0, 0.5) + bell(46, 2.0, 0.4) + note(76, 2.0, "saw", 0.1, a=0.05, s=0.6, r=1.0), 2.0, 0.8)[::-1]
    mix_at(buf, sw, 28 * 4 * beat - len(sw) / SR)
    mix_at(buf, reverb(ghost_whispers(["run", "faster", "he is behind you", "too slow"], 3.0), 1.6, 0.4), 24 * 4 * beat + 1.0, 0.2)
    hb = fold(heartbeats(n, bpm=104, wander=0.18, skip=0.08, stumble=0.15), n)
    hb_gain = np.where((t_axis(n) >= 24 * 4 * beat) & (t_axis(n) < 28 * 4 * beat), 0.85, 0.22)
    buf[:n] += lowpass(hb * hb_gain, 1200)
    buf[:len(drums)] += crushed_drums(drums)
    buf = fold(buf, n)
    buf = distort(buf * 1.3 / (np.max(np.abs(buf)) or 1), 2.2)
    buf = loop_reverb(buf, decay=1.1, wet=0.22)
    buf = corrupt(buf, bits=6.0, swing=1.0, rate=10000, rate_swing=0.4, mix=0.55, drive=1.8, tone=10500, loop=True)
    buf = tape(buf, wow=0.0015, wow_hz=0.5, flutter=0.002, drift=0.003, loop=True)
    for bar, b, length, chunk in ((15, 2, 0.35, 0.045), (31, 3, 0.3, 0.06), (35, 1, 0.25, 0.03)):
        buf = stutter_at(buf, (bar * 4 + b) * beat, length, chunk)
    buf = tape_stop(buf, L - 1.25, stop=0.85, gap=0.4, spin=0)
    buf = spin_up(buf, 0.0, 0.18)
    buf = dropouts(buf, 5, 0.03, 0.15, clear=(0, L))
    return rms_level(buf, -15)


def music_tv_jingle():
    """A cheerful little boot-up chime that rots into something else (original): it plays once,
    clean, then keeps trying to play again - each attempt flatter, slower, missing notes, its
    quarter-tone twin louder - while the bits fall away and something speaks backwards."""
    bpm = 150
    beat = 60 / bpm
    motif = [72, 76, 79, 84, 79, 84, 88, 91]
    buf = np.zeros(secs(9))
    for rep, (at, det) in enumerate(((0.0, 0.0), (2.7, -35.0), (4.6, -80.0), (6.2, -140.0))):
        for i, m in enumerate(motif):
            if rep and rng.random() < 0.2 * rep:
                continue
            t0 = at + i * 0.5 * beat * (1 + 0.15 * rep)
            mix_at(buf, note(m, beat * 0.45, "pulse25", 0.25, detune=det + rng.normal(0, 8 * rep)), t0)
            mix_at(buf, note(m - 24, beat * 0.45, "tri", 0.25, detune=det), t0)
            if rep or i >= 4:
                mix_at(buf, note(m, beat * 0.45, "pulse25", 0.04 + 0.05 * rep, detune=det + 50), t0 + 0.02)
        end = at + 8 * 0.5 * beat * (1 + 0.15 * rep)
        mix_at(buf, bent(84, beat * 2, "square", 0.22, bend=-40 * (rep + 1), detune=det), end)
        mix_at(buf, bent(84, beat * 2, "square", 0.06 + 0.04 * rep, bend=-80 * (rep + 1), detune=det + 50), end + 0.01)
        mix_at(buf, note(60, beat * 2, "tri", 0.3, detune=det), end)
    n = len(buf)
    rate = np.ones(n)
    k = secs(2.4)
    rate[k:] = np.linspace(1.0, 0.45, n - k) * (1 + 0.04 * np.sin(2 * np.pi * 3.1 * t_axis(n - k)))  # the tape sags
    x = varispeed(np.concatenate([buf, np.zeros(secs(8))]), rate)
    m = len(x)
    mix_at(x, voice_line("Hello.")[::-1], 5.2, 0.4)
    mix_at(x, squelch(0.5), 7.0, 0.25)
    x = unit(x) + fx_static(m / SR) * ramp(m, 0.0, 0.3, 1.5, 8.0)
    x = unit(x)
    x = crush(x, ramp(m, 8, 4, 2.4, 7.5), ramp(m, 16000, 3500, 2.4, 8.0, 0.7)) * 0.7 + distort(x * 2.0, 2.0) * 0.3
    x = tape_stop(x, (m / SR) - 1.0, stop=0.7, gap=2.0, spin=0)
    return normalize(lowpass(reverb(x, 1.5, 0.3), 9500), 0.9)


def music_gameover():
    """Game over: four falling notes that sag, a quarter-tone twin, a crushed boom, then the tape dies."""
    bpm = 90
    beat = 60 / bpm
    buf = np.zeros(secs(7.5))
    for i, m in enumerate((64, 63, 62, 61)):
        dur = 0.6 if i < 3 else 2.4
        mix_at(buf, bent(m, dur, "square", 0.3, bend=-25 - 20 * i), i * beat)
        mix_at(buf, bent(m, dur, "square", 0.1, bend=-40 - 25 * i, detune=50), i * beat + 0.012)
    mix_at(buf, note(49, 2.4, "saw", 0.12, wobble=0.02), 3 * beat)
    boom_n = secs(2.4)
    bt = t_axis(boom_n)
    boom = osc(60 * np.exp(-bt * 2) + 25, boom_n) * np.exp(-bt * 1.6)
    sw = reverb(bell(40, 1.5, 0.6) + bell(46, 1.5, 0.5), 1.5, 0.9)[::-1]
    mix_at(buf, sw * 0.5, 3 * beat - len(sw) / SR)
    mix_at(buf, distort(boom * 1.5, 2.5), 3 * beat, 0.8)
    mix_at(buf, reverb(whisper_layer("game over", secs(1.6)), 1.2, 0.4), 3.2, 0.3)
    buf = reverb(distort(buf, 2), 2.0, 0.4)
    buf = corrupt(buf, bits=5.0, swing=0.8, rate=7000, mix=0.6, drive=1.6, tone=9000)
    buf = tape_stop(buf, 4.4, stop=2.0, gap=30.0, spin=0, curve=1.2)
    buf = rms_level(trim_tail(buf, -60), -17)  # as loud as the old sting, not 6 dB hotter
    return buf / max(1.0, np.max(np.abs(buf)) / 0.9)


# ============================================================ user-supplied main laugh
MAIN_LAUGH_SRC = os.path.join(os.path.dirname(HERE), "assets", "exe_main_laugh.mp3")


def main_laugh():
    """EXE's main laugh, supplied by the add-on's owner (assets/exe_main_laugh.mp3)."""
    tmpw = os.path.join(TMP, "main_laugh.wav")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", MAIN_LAUGH_SRC, "-map", "0:a", "-ac", "1", "-ar", str(SR), tmpw], check=True)
    _, x = wavfile.read(tmpw)
    x = x.astype(float) / 32768.0
    nz = np.where(np.abs(x) > 0.01)[0]
    if len(nz):
        x = x[max(0, nz[0] - 160): nz[-1] + 1600]
    return normalize(x, 0.95)


# ============================================================ Xoniezer
def stutter(x, prob=0.18, min_s=0.03, max_s=0.09):
    out, i = [], 0
    while i < len(x):
        n = secs(rng.uniform(min_s, max_s))
        chunk = x[i:i + n]
        reps = 1 if rng.random() > prob else int(rng.integers(2, 5))
        out.extend([chunk] * reps)
        if rng.random() < prob * 0.4:
            out.append(chunk[::-1])
        i += n
    return np.concatenate(out)


def xdemon(x):
    """Deeper, more metallic and glitchier than Sonic.exe's voice (his pain sounds)."""
    t = t_axis(len(x))
    main = grain_pitch(x, 2 ** (-8 / 12))
    low = grain_pitch(x, 2 ** (-15 / 12)) * 0.75
    sub = grain_pitch(x, 2 ** (-22 / 12)) * 0.4
    v = main + low + sub
    v = v * (0.6 + 0.4 * np.sin(2 * np.pi * 52 * t))  # metallic ring
    v = distort(v * 1.5, 2.6)
    v = bitcrush(v, 9, 2)
    v = lowpass(v, 4800)
    return highpass(v, 60)


def xgod(x, shadow=0.32, chorus=0.14, glass=0.05, ring=0.035, room=1.2, wet=0.1):
    """Xoniezer's divinity on any clean source: an octave-down shadow (formants kept), a chorus of
    doubles a hair too sharp, a glassy octave-up shimmer and a faint ring. Calm, smooth and wrong."""
    n = len(x)
    v = x + unit(lowpass(fp_shift(x, -12, -3), 1800, 2)) * np.max(np.abs(x)) * shadow
    doubles = mod_delay(x, 14, 3, 0.31) * 0.5 + mod_delay(x, 21, 4, 0.23, 1.3) * 0.5
    v = v + fp_shift(doubles, 0.15, 0) * chorus
    v = v + highpass(grain_pitch(x, 2.0), 2500, 2) * glass
    v = v + highpass(x * np.sin(2 * np.pi * 1130 * t_axis(n)), 1500, 2) * ring
    v = biquad(biquad(v, "peak", 3000, 2.0, 0.8), "lowshelf", 150, 2.0)
    v = highpass(lowpass(v, 9500), 45)
    v = rms_level(v, -17)
    return reverb(v, decay=room, wet=wet, pre=0.04, bright=6000)


def xvoice_line(text, speed=108, max_dry=4.0):
    """Xoniezer, a calm and arrogant god: a clean us3 voice lowered by espeak itself (formants
    untouched), measured pace, no stutter and almost no growl - the wrongness is all in the halo."""
    x = fitted_tts(text, "mb-us3", speed, 28, 1, 0.26, max_dry, top=160)
    return trim_tail(normalize(xgod(x), 0.92), -50)


def xlaugh_from_user():
    """The owner's laugh, made his: slowed into a controlled, contemptuous chuckle that swells cruel,
    with the octave shadow, chorus and ring of his voice. No stutter."""
    if not os.path.exists(MAIN_LAUGH_SRC):
        return xlaugh_synth()
    x = main_laugh()
    x = varispeed(np.concatenate([x, np.zeros(secs(1))]), np.full(secs(8), 0.8))
    x = fp_shift(x, -3, -1)
    x = x * ramp(len(x), 0.5, 1.0, 0.0, 2.6)
    v = xgod(unit(x), shadow=0.4, chorus=0.18, glass=0.04, ring=0.05, room=1.6, wet=0.16)
    v = v + distort(unit(v) * 1.4, 1.6) * ramp(len(v), 0.0, 0.25, 1.0, 3.0) * np.max(np.abs(v))
    return normalize(trim_tail(v, -55), 0.95)


def xlaugh_synth():
    """A god amused: three soft, low 'heh's held in check... then the restraint snaps into a cold,
    climbing 'ha ha ha' with a too-wide smile in it."""
    buf = np.zeros(secs(4.6))
    pos = 0.0
    for p in (22, 18, 20):
        s = tts("heh", "mb-us3", 110, p, 90)
        s = s[: secs(0.3)] * np.hanning(len(s[: secs(0.3)])) ** 0.4
        mix_at(buf, s, pos, 0.55)
        pos += rng.uniform(0.42, 0.5)
    pos += 0.35
    for i in range(7):
        s = tts("ha", "mb-us3", 150, int(28 + i * 7), 140)
        s = s[: secs(0.17)] * np.hanning(len(s[: secs(0.17)])) ** 0.8
        mix_at(buf, s, pos, 0.75 + 0.04 * i)
        pos += 0.25 - 0.01 * i
    buf = trim_tail(buf, -50)
    v = xgod(buf, shadow=0.42, chorus=0.22, glass=0.08, ring=0.06, room=1.8, wet=0.18)
    v = v + distort(unit(v) * 1.6, 1.8) * ramp(len(v), 0.0, 0.3, 1.6, 2.6) * np.max(np.abs(v))
    return normalize(trim_tail(v, -55), 0.95)


def music_x_realm():
    """Gray dread: a detuned organ drone, a broken music box, tape stops and static (original).
    Seamless loop: the box goes further out of tune every lap, a gray choir breathes under it,
    puppet strings creak, and it all lives on a crushed, sagging tape."""
    bpm = 52
    beat = 60 / bpm
    L = 72 * beat
    n = secs(L)
    t = t_axis(n)
    buf = np.zeros(n + secs(9))
    organ = sum(osc(f * (1 + 0.006 * lfo(n, 0.07, True, i)), n, "saw") * a
                for i, (f, a) in enumerate(((41.2, 0.5), (43.65, 0.35), (61.7, 0.25), (87.3, 0.15))))
    buf[:n] += lowpass(organ, 600) * (0.45 + 0.35 * np.sin(2 * np.pi * 3 * t / L) ** 2) + sub_drone(n, 41.2, True) * 0.12
    phrase = [(0, 64), (1, 67), (2, 70), (3, 69), (4, 64), (5.5, 63), (6, 62), (7, 58),
              (8, 64), (9, 67), (10, 71), (11, 70), (12, 66), (13.5, 63), (14, 61), (15, 52)]
    for lap, rep in enumerate(range(0, 72, 18)):
        for b, m in phrase:
            if rng.random() < 0.84 - 0.06 * lap:
                det = rng.normal(0, 25) - 8 * lap - 20 * lap * (b / 16)
                when = (rep + b + rng.uniform(-0.15, 0.15)) * beat
                mix_at(buf, bell(m, 2.6, 0.17, det), when)
                mix_at(buf, bell(m, 2.4, 0.05 + 0.02 * lap, det - 50), when + 0.017)
    for st in (6.0, 47.0):
        c = choir([52, 53, 58], 14.0, "u", detune=22)
        mix_at(buf, c * np.sin(np.pi * t_axis(len(c)) / 14.0) ** 2, st, 0.1)
    for st in (15.5, 29.0, 38.5, 58.5, 71.0):
        mix_at(buf, reverb(creak(rng.uniform(1.0, 1.8)), 1.4, 0.35), st, 0.12)
    for st, txt in ((10, "every world is mine"), (33, "i pull the strings"), (55, "no mercy"), (70, "kneel")):
        w = reverb(grain_pitch(whisper_layer(txt, secs(3)), 0.75)[::-1], 2.8, 0.6)
        mix_at(buf, w, st, 0.16)
    buf[:n] += crackle(n, 0.9992, 0.6, 0.02)
    buf = fold(buf, n)
    buf = loop_reverb(buf, decay=3.4, wet=0.45)
    buf = corrupt(buf, bits=5.5, swing=1.2, rate=8000, rate_swing=0.4, mix=0.7, drive=2.0, tone=9000, loop=True)
    buf = tape(buf, wow=0.004, wow_hz=0.2, flutter=0.0015, drift=0.006, loop=True)
    for st in (21.0, 47.0):
        buf = tape_stop(buf, st, stop=1.6, gap=0.9, spin=0.3)
        mix_at(buf, fx_static(0.8), st + 1.6, 0.35)
    buf = tape_stop(buf, L - 2.4, stop=1.6, gap=0.8, spin=0)
    buf = spin_up(buf, 0.0, 0.3)
    buf = dropouts(buf, 6, clear=(0, L, 21.0, 47.0))
    return rms_level(buf, -19)


def music_x_chase():
    """Merciless: crushed drums, a sliding detuned bass, screeching, stutter cuts (original). Now with
    his strings creaking, a racing irregular heart, quarter-tone ghosts and a 4-bit kit. Seamless loop."""
    bpm = 172
    beat = 60 / bpm
    bars = 44
    L = bars * 4 * beat
    n = secs(L)
    buf = np.zeros(n + secs(4))
    drums = np.zeros(n + secs(4))
    kick = kick_drum(170, 38, 0.2, 26)
    snare = snare_drum(0.18, 700, 8000, 16)
    bass = [38, 38, 39, 38, 44, 38, 39, 41, 38, 38, 37, 38, 44, 45, 44, 39]
    for bar in range(bars):
        brk = 28 <= bar < 32
        drift = -42 * (bar / bars) ** 1.3
        for b in range(4):
            if not brk:
                mix_at(drums, kick, (bar * 4 + b) * beat)
                if b % 2:
                    mix_at(drums, snare * 0.5, (bar * 4 + b) * beat)
                if bar % 2 and b == 3:
                    mix_at(drums, kick * 0.7, (bar * 4 + b + 0.5) * beat)
        for i in range(8):
            m = bass[(bar * 8 + i) % 16]
            at = (bar * 4 + i * 0.5) * beat
            mix_at(buf, note(m, beat * 0.45, "saw", 0.32, s=0.8, wobble=0.01, detune=drift), at)
            if bar >= 12:
                mix_at(buf, note(m, beat * 0.4, "saw", 0.08, detune=drift - 50), at + 0.012)
        if bar % 4 == 2:
            sn = secs(4 * beat)
            sc = osc(np.linspace(midi_hz(96), midi_hz(80), sn) * wow(sn, 0.03, 11, 0), sn, "saw")
            mix_at(buf, lowpass(sc, 7000) * env_adsr(sn, 0.3, 0.2, 0.8, 0.6) * 0.11, bar * 4 * beat)
            sq = osc(np.linspace(midi_hz(96.5), midi_hz(79.5), sn) * wow(sn, 0.03, 8, 0), sn, "saw")
            mix_at(buf, lowpass(sq, 6000) * env_adsr(sn, 0.5, 0.2, 0.8, 0.6) * 0.05, bar * 4 * beat)
        if bar % 2 == 0 and not brk:
            for m in (62, 63, 68):
                mix_at(buf, note(m, beat * 0.3, "pulse25", 0.12, detune=drift), (bar * 4 + 1.5) * beat)
                mix_at(buf, note(m, beat * 0.3, "pulse25", 0.04, detune=drift + 50), (bar * 4 + 1.52) * beat)
        if bar % 8 == 6:
            mix_at(buf, creak(1.0, 20, 60), (bar * 4 + 2) * beat, 0.18)
        if bar % 4 == 1 and not brk:
            mix_at(drums, squelch(0.35), (bar * 4 + 3) * beat, 0.45)
    ch = reverb(choir([50, 51, 57], 1.6, "a", 25), 1.5, 0.6)[::-1]
    for bar in (8, 24, 32, 40):
        mix_at(buf, ch, bar * 4 * beat - len(ch) / SR, 0.25)
    mix_at(buf, reverb(ghost_whispers(["dance", "puppet", "kneel", "mortal"], 3.0), 1.8, 0.45), 28 * 4 * beat + 0.6, 0.22)
    hb = fold(heartbeats(n, bpm=126, wander=0.2, skip=0.1, stumble=0.18, pitch=1.1), n)
    tt = t_axis(n)
    buf[:n] += lowpass(hb * np.where((tt >= 28 * 4 * beat) & (tt < 32 * 4 * beat), 0.85, 0.2), 1300)
    buf[:len(drums)] += crushed_drums(drums, 4.0, 10000)
    buf = fold(buf, n)
    buf = distort(buf * 1.6 / (np.max(np.abs(buf)) or 1), 2.6)
    buf = loop_reverb(buf, decay=1.2, wet=0.2)
    buf = corrupt(buf, bits=5.5, swing=1.2, rate=9000, rate_swing=0.45, mix=0.65, drive=2.0, tone=10000, loop=True)
    buf = tape(buf, wow=0.002, wow_hz=0.6, flutter=0.002, drift=0.003, loop=True)
    for bar, b, length, chunk in ((7, 3, 0.25, 0.04), (19, 2, 0.35, 0.055), (35, 3, 0.3, 0.03), (39, 1, 0.4, 0.07)):
        buf = stutter_at(buf, (bar * 4 + b) * beat, length, chunk)
    buf = tape_stop(buf, L - 1.2, stop=0.8, gap=0.4, spin=0)
    buf = spin_up(buf, 0.0, 0.16)
    buf = dropouts(buf, 5, 0.03, 0.15, clear=(0, L))
    return rms_level(buf, -14)


def music_x_disc():
    """The disc spins up into a warped chime that melts into a scream (original): the chime keeps
    restarting lower and more broken as the disc slows, the bits rot away, a quarter-tone twin
    creeps under it and his glassy ring takes the tail."""
    bpm = 140
    beat = 60 / bpm
    motif = [60, 63, 67, 72, 75, 79, 84, 78]
    buf = np.zeros(secs(10))
    for rep, (at, det) in enumerate(((0.0, 0.0), (2.2, -40.0), (3.9, -95.0), (5.3, -160.0))):
        for i, m in enumerate(motif):
            if rep and rng.random() < 0.22 * rep:
                continue
            t0 = at + i * 0.5 * beat * (1 + 0.12 * rep)
            mix_at(buf, note(m, beat * 0.45, "pulse25", 0.24, detune=det + rng.normal(0, 10 * rep)), t0)
            if rep or i >= 3:
                mix_at(buf, note(m, beat * 0.45, "pulse25", 0.04 + 0.05 * rep, detune=det - 50), t0 + 0.02)
    n = len(buf)
    rate = np.ones(n)
    k = secs(2.0)
    rate[k:] = np.linspace(1.0, 0.25, n - k) * (1 + 0.05 * np.sin(2 * np.pi * 2.3 * t_axis(n - k)))
    x = varispeed(np.concatenate([buf, np.zeros(secs(9))]), rate)
    scr = grain_pitch(np.resize(tts("aaaaaaaah", speed=70, pitch=90), secs(2.5)), 2 ** (-5 / 12))
    mix_at(x, distort(scr, 3.0) * np.linspace(0, 1, len(scr)), 4.8, 0.6)
    m = len(x)
    x = unit(x) + fx_static(m / SR) * ramp(m, 0.0, 0.3, 1.5, 9.0)
    x = unit(x)
    x = crush(x, ramp(m, 7.5, 3.5, 2.0, 8.5), ramp(m, 14000, 2500, 2.0, 9.0, 0.7)) * 0.7 + distort(x * 2, 2) * 0.3
    x = x + highpass(x * np.sin(2 * np.pi * 1130 * t_axis(m)), 1500) * ramp(m, 0.0, 0.3, 4.0, 8.0)
    x = tape_stop(x, (m / SR) - 1.2, stop=0.9, gap=2.0, spin=0)
    return normalize(lowpass(reverb(x, 2.0, 0.35), 9500), 0.92)


def fx_x_gateway():
    d = 4.0
    n = secs(d)
    t = t_axis(n)
    wet = lowpass(noise(n), 700) * (0.5 + 0.5 * np.sin(2 * np.pi * 5 * t)) * 3
    roar = grain_pitch(np.resize(tts("raaaaaagh", speed=60, pitch=10), n), 2 ** (-14 / 12))
    chatter = sum(np.exp(-((t - c) * 60) ** 2) * noise(n) for c in np.arange(0.5, d, 0.11)) * 0.4
    x = (wet + distort(roar, 3) * 0.8 + bandpass(chatter, 2000, 7000)) * env_adsr(n, 0.4, 0.4, 0.9, 1.0)
    return normalize(reverb(x, 2.4, 0.4), 0.92)


def fx_x_transform():
    d = 3.2
    n = secs(d)
    buf = np.zeros(n)
    for c in np.sort(rng.uniform(0.0, 2.2, 22)):
        k = secs(0.03)
        mix_at(buf, bandpass(noise(k), 1500, 9000) * np.exp(-t_axis(k) * 120), c, rng.uniform(0.5, 1.0))
    roar = grain_pitch(np.resize(tts("graaaaaah", speed=55, pitch=5), secs(2.2)), 2 ** (-12 / 12))
    mix_at(buf, distort(roar, 3.5), 0.8, 0.9)
    return normalize(reverb(bitcrush(buf, 8, 2), 2.0, 0.35), 0.95)


def fx_x_spasm():
    d = 0.9
    buf = np.zeros(secs(d))
    for c in np.sort(rng.uniform(0.0, 0.7, 9)):
        k = secs(0.025)
        mix_at(buf, bandpass(noise(k), 1200, 8000) * np.exp(-t_axis(k) * 150), c, rng.uniform(0.6, 1.0))
    return normalize(buf, 0.8)


def fx_x_strings():
    d = 2.4
    n = secs(d)
    t = t_axis(n)
    creak_ = bandpass(noise(n), 300, 1400) * (0.5 + 0.5 * np.sin(2 * np.pi * 3.5 * t)) ** 4
    screech = osc(np.linspace(midi_hz(86), midi_hz(91), n) * wow(n, 0.02, 7, 0), n, "saw") * 0.15
    return normalize(reverb((creak_ * 2 + lowpass(screech, 6000)) * env_adsr(n, 0.2, 0.3, 0.8, 0.6), 1.8, 0.35), 0.85)


XVOICE = {
    "x_iam": "Behold. I am Xoniezer.",
    "x_strings": "Every string in this world ends in my hand.",
    "x_every": "Every world is mine. I simply haven't emptied them yet.",
    "x_dimension": "No world is beyond my reach, mortal.",
    "x_poison": "I drank death once. It tasted like freedom.",
    "x_hate": "Mortals. Such noisy, ugly things.",
    "x_void": "The void chose me. It chose well.",
    "x_nomercy": "Mercy is a mortal weakness.",
    "x_remorse": "I feel nothing. That is divinity.",
    "x_see": "I see all. Every vein. Every lie.",
    "x_puppet": "Dance, puppet. Your tendons are my strings.",
    "x_kneel": "Kneel before a god.",
    "x_cant_hide": "Hiding? How very mortal.",
    "x_nether": "Even hell kneels to me.",
    "x_end": "The End is merely my doorstep.",
    "x_kingdom": "Welcome to paradise. Built on your kind.",
    "x_closer": "Come. Let me watch you bleed up close.",
    "x_disc": "You played the disc. How foolish.",
    "x_exe": "Did you think he was the god here?",
    "x_weak": "How fragile. How beautiful.",
    "x_run": "Run. A god has patience.",
    "x_behind": "Behind you, mortal.",
    "x_found": "Ah. There you are.",
    "x_again": "Again. I'm not finished with you.",
    "x_liar": "Liar. Mortals always lie.",
    "x_never": "Never.",
    "x_hello": "Hello again, mortal.",
    "x_watch": "Watch closely. This is justice.",
}


# ============================================================ catalogue
VOICE = {
    "hello": "Well. Hello.",
    "play_with_me": "Play with me.",
    "i_am_god": "I am God.",
    "too_slow": "Too slow.",
    "try_again": "Again? Bleed slower this time.",
    "found_you": "Found you.",
    "cant_run": "Run. Your legs give out first.",
    "i_see_you": "I see you.",
    "behind_you": "Behind you.",
    "no_escape": "No way out. Only through me.",
    "lets_play": "A game. The loser gets opened up.",
    "run": "Run.",
    "dont_turn": "Don't. Turn. Around.",
    "hide_seek": "Hide. I'll follow the blood.",
    "ready": "Ready or not.",
    "welcome": "My world. Your grave.",
    "not_alone": "Never alone. Not anymore.",
    "join_me": "Join the others. In pieces.",
    "soul": "Your soul. Mine.",
    "forever": "Stay. Forever.",
    "fun": "Fun, isn't it?",
    "look_at_me": "Look. At. Me.",
    "too_late": "Too late.",
    "everywhere": "I'm in every shadow.",
    "why_run": "Why run? You'll just die tired.",
    "youre_it": "You're it.",
    "ten_seconds": "Ten seconds. Then I start cutting.",
    "come_closer": "Come closer.",
    "let_me_in": "You let me in. Mistake.",
    "sleep": "Sleep. I'll be inside your head.",
    "for_now": "Enjoy it. It won't last.",
    "hear_me": "Hear that? Your heart. Racing.",
    "watching": "Watching. Always.",
    "gift": "A gift. Still warm.",
    "wrong": "Wrong answer.",
    "good": "Good.",
    "boring": "Boring. Scream louder.",
    "cant_hide": "Hide. It's cute.",
    "nobody": "Nobody's coming.",
    "again": "Again.",
}


def main():
    if not shutil.which("espeak-ng"):
        raise SystemExit("espeak-ng is required")
    defs = {}

    def define(key, files, category="hostile", stream=False, volume=1.0, max_d=None, min_d=None):
        sounds = []
        for f in files:
            s = {"name": f, "volume": volume, "load_on_low_memory": True}
            if stream:
                s["stream"] = True
            sounds.append(s)
        d = {"category": category, "sounds": sounds}
        if max_d:
            d["max_distance"] = max_d
        if min_d is not None:
            d["min_distance"] = min_d
        defs[key] = d

    for key, text in VOICE.items():
        define(f"sonicexe.voice.{key}", [write_ogg(f"voice/{key}", voice_line(text))], max_d=48, min_d=4)
        print("voice", key)

    laughs = [
        write_ogg("laugh/laugh_long", laugh(14, 0.28, 0.14, 25, 58)),
        write_ogg("laugh/laugh_short", laugh(6, 0.22, 0.18, 30, 45, tail=1.2)),
        write_ogg("laugh/laugh_deep", laugh(9, 0.34, 0.24, 12, 30, tail=2.2)),
    ]
    giggles = [
        write_ogg("laugh/giggle", laugh(10, 0.16, 0.11, 55, 80, syl="he", deep=False, tail=1.0)),
        write_ogg("laugh/giggle_2", laugh(7, 0.14, 0.12, 60, 75, syl="hi", deep=False, tail=0.9)),
    ]
    glitchy = [write_ogg("laugh/laugh_glitch", laugh(12, 0.22, 0.13, 25, 60, glitch=True))]
    # His main laugh is the owner-supplied recording; the synthesized ones stay as extras.
    if os.path.exists(MAIN_LAUGH_SRC):
        define("sonicexe.laugh", [write_ogg("laugh/main_laugh", main_laugh(), q=5)], max_d=64, min_d=6)
    else:
        define("sonicexe.laugh", laughs, max_d=64, min_d=6)
    define("sonicexe.laugh_alt", laughs, max_d=64, min_d=6)
    define("sonicexe.giggle", giggles, max_d=32, min_d=2)
    define("sonicexe.laugh_glitch", glitchy, max_d=64, min_d=6)
    print("laughs")

    fx = {
        "static": fx_static(), "glitch": fx_glitch(), "teleport": fx_teleport(), "jumpscare": fx_jumpscare(),
        "tentacle": fx_tentacle(), "rift_open": fx_rift_open(), "tv_on": fx_tv_on(), "hurt": fx_hurt(),
        "death": fx_death(), "footsteps": fx_footsteps(), "breath": fx_breath(),
    }
    for k, x in fx.items():
        define(f"sonicexe.fx.{k}", [write_ogg(f"fx/{k}", x)], max_d=48, min_d=2)
    print("fx")

    for key, text in XVOICE.items():
        define(f"sonicexe.voice.{key}", [write_ogg(f"voice/{key}", xvoice_line(text))], max_d=64, min_d=4)
        print("xvoice", key)
    define("sonicexe.xlaugh", [write_ogg("laugh/x_laugh_main", xlaugh_from_user(), q=5),
                               write_ogg("laugh/x_laugh_maniac", xlaugh_synth())], max_d=80, min_d=6)
    xfx = {"x_gateway": fx_x_gateway(), "x_transform": fx_x_transform(), "x_spasm": fx_x_spasm(), "x_strings": fx_x_strings(),
           "x_hurt": normalize(xdemon(tts("hagh", speed=150, pitch=20)), 0.9),
           "x_death": normalize(reverb(xdemon(tts("nooooooo", speed=60, pitch=10)), 3.0, 0.5), 0.9)}
    for k, x in xfx.items():
        define(f"sonicexe.fx.{k}", [write_ogg(f"fx/{k}", x)], max_d=64, min_d=3)
    music = {"haunt": music_haunt, "rift": music_rift, "chase": music_chase,
             "x_realm": music_x_realm, "x_chase": music_x_chase}
    for k, fn in music.items():
        define(f"sonicexe.music.{k}", [write_ogg(f"music/{k}", fn(), q=2)], category="music", stream=True, volume=0.9)
        print("music", k)
    define("sonicexe.music.tv_jingle", [write_ogg("music/tv_jingle", music_tv_jingle())], category="record", max_d=24, min_d=2)
    define("sonicexe.music.gameover", [write_ogg("music/gameover", music_gameover())], category="ui")
    define("sonicexe.music.x_disc", [write_ogg("music/x_disc", music_x_disc())], category="record", max_d=24, min_d=2)

    with open(os.path.join(RP, "sounds", "sound_definitions.json"), "w") as f:
        json.dump({"format_version": "1.20.20", "sound_definitions": defs}, f, indent=1)
    shutil.rmtree(TMP, ignore_errors=True)
    print("sound definitions:", len(defs))


if __name__ == "__main__":
    main()
