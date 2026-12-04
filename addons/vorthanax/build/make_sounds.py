#!/usr/bin/env python3
"""Procedural sound effects for the Vorthanax add-on (boss, sky realm, pet dragon, weapons).

Every sound is synthesized from math with numpy: no samples of any kind. The script is
deterministic (each sound gets its own fixed seed derived from its name), so re-running it
gives the same audio.

Output
  assets_src/sounds/vorthanax/<name>.ogg   mono 44.1 kHz Ogg Vorbis (ffmpeg libvorbis -q:a 4),
                                           peak-normalized to -1 dBFS. One-shots get short
                                           fades; loops crossfade their tail into their head.
  assets_src/sounds/vorthanax/README.txt   file list with durations and descriptions
  preview/dev/sound_montage.wav            every sound back to back (0.4 s gaps, loops twice),
                                           decoded from the .ogg files, for auditioning
Then every .ogg is checked with ffprobe and a full ffmpeg decode (codec, rate, channels,
duration within 5%, decode errors, loop seam).

Usage (from this folder)
  python3 make_sounds.py                   build everything
  python3 make_sounds.py roar_alpha slash  rebuild and check only these (no montage)

Needs numpy and ffmpeg/ffprobe with libvorbis on PATH (override with FFMPEG / FFPROBE).
Filtering is done with FFTs (static filters) and an STFT (time-varying filters), so no
per-sample Python loops are needed and scipy is not required.
"""
import json
import os
import subprocess
import sys
import time
import wave
import zlib

import numpy as np

SR = 44100
TAU = 2 * np.pi
BASE_SEED = 7477  # fixed: changing it re-rolls every sound
PEAK = 10 ** (-1 / 20)  # -1 dBFS
GAP = 0.4  # montage gap (s)

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT_DIR = os.path.join(ROOT, 'assets_src', 'sounds', 'vorthanax')
MONTAGE = os.path.join(ROOT, 'preview', 'dev', 'sound_montage.wav')
FFMPEG = os.environ.get('FFMPEG', 'ffmpeg')
FFPROBE = os.environ.get('FFPROBE', 'ffprobe')


# ----------------------------------------------------------------------------- basics
def ns(sec):
    return int(round(sec * SR))


def timeline(sec):
    return np.arange(ns(sec)) / SR


def rms(x):
    return float(np.sqrt(np.mean(np.square(x)))) + 1e-12


def norm(x):
    m = float(np.max(np.abs(x)))
    return x / m if m > 0 else x


def sat(x, drive):
    """Soft saturation (tanh) of the peak-normalized signal; output peak ~1."""
    return np.tanh(drive * norm(x)) / np.tanh(drive)


def place(out, sig, t0, gain=1.0):
    i0 = ns(t0)
    if i0 >= len(out):
        return
    j = min(len(out), i0 + len(sig))
    out[i0:j] += gain * sig[:j - i0]


def contour(t, pts, smooth=True):
    """Breakpoint curve [(time, value), ...] evaluated at t (any shape).
    smooth=True eases between points (smoothstep), else straight lines."""
    t = np.asarray(t, float)
    xp = np.array([p[0] for p in pts], float)
    fp = np.array([p[1] for p in pts], float)
    if not smooth:
        return np.interp(t, xp, fp)
    i = np.clip(np.searchsorted(xp, t, side='right') - 1, 0, len(xp) - 2)
    x0, x1 = xp[i], xp[i + 1]
    u = np.clip((t - x0) / np.maximum(x1 - x0, 1e-9), 0, 1)
    u = u * u * (3 - 2 * u)
    return fp[i] + (fp[i + 1] - fp[i]) * u


def hit_env(t, t0, tau, attack=0.002):
    """0 before t0, short linear attack, then exponential decay with time constant tau."""
    d = t - t0
    e = np.where(d < 0, 0.0, np.exp(-np.maximum(d, 0) / tau))
    if attack > 0:
        e = e * np.clip(d / attack, 0, 1)
    return e


def smooth_noise(rng, n, rate):
    """Smooth random signal (~unit variance) that changes about `rate` times per second."""
    k = int(np.ceil(n * rate / SR)) + 3
    pts = rng.standard_normal(k)
    pos = np.arange(n) * (rate / SR)
    i = pos.astype(np.int64)
    w = 0.5 - 0.5 * np.cos(np.pi * (pos - i))
    return pts[i] * (1 - w) + pts[i + 1] * w


def colored_noise(rng, n, slope, lo=30.0):
    """Noise with amplitude spectrum ~ f**slope (-0.5 pink, -1 brown), rolled off below `lo` Hz
    (no inaudible infrasonic drift eating headroom). Periodic over n."""
    X = np.fft.rfft(rng.standard_normal(n))
    f = np.fft.rfftfreq(n, 1 / SR)
    f[0] = f[1]
    X *= (f / 1000.0) ** slope * g_hp(f, lo, 2)
    X[0] = 0
    y = np.fft.irfft(X, n)
    return y / rms(y)


# ----------------------------------------------------------------------------- oscillators
def phase(freq, ph0=0.0):
    return ph0 + TAU * np.cumsum(freq) / SR


def saw(freq, p0=0.0):
    """Band-limited (polyBLEP) sawtooth for a per-sample frequency array."""
    dt = np.clip(np.asarray(freq, float) / SR, 1e-9, 0.5)
    p = (p0 + np.cumsum(dt)) % 1.0
    y = 2 * p - 1
    m = p < dt
    u = p[m] / dt[m]
    y[m] -= u + u - u * u - 1
    m = p > 1 - dt
    u = (p[m] - 1) / dt[m]
    y[m] -= u * u + u + u + 1
    return y


def drop_tone(t, t0, f_start, f_end, tau_f, tau_a, attack=0.002, shape='sine'):
    """Tone whose pitch falls exponentially from f_start to f_end, with a decaying envelope."""
    d = np.maximum(t - t0, 0)
    f = f_end + (f_start - f_end) * np.exp(-d / tau_f)
    f = np.where(t < t0, 0.0, f)
    y = saw(f) if shape == 'saw' else np.sin(phase(f))
    return y * hit_env(t, t0, tau_a, attack)


def partials(t, t0, freqs, amps, taus, attack=0.002, rng=None):
    """Sum of exponentially decaying sines starting at t0 (bells, rings, metal)."""
    y = np.zeros_like(t)
    d = np.maximum(t - t0, 0)
    on = (t >= t0) * np.clip(d / attack, 0, 1) if attack > 0 else (t >= t0) * 1.0
    for f, a, tau in zip(freqs, amps, taus):
        ph = rng.random() * TAU if rng is not None else 0.0
        y += a * np.exp(-d / tau) * np.sin(TAU * f * d + ph)
    return y * on


# ----------------------------------------------------------------------------- filters
def _fast_len(n):
    return 1 << int(np.ceil(np.log2(max(n, 2))))


def fft_filter(x, H, pad=0.3):
    """Zero-phase static filter: multiply the spectrum by H(f). Zero-padded (no wrap-around)."""
    p = ns(pad)
    n = len(x)
    N = _fast_len(n + 2 * p)
    xp = np.zeros(N)
    xp[p:p + n] = x
    f = np.fft.rfftfreq(N, 1 / SR)
    return np.fft.irfft(np.fft.rfft(xp) * H(f), N)[p:p + n]


def g_lp(f, fc, order=2):
    return 1 / np.sqrt(1 + (f / fc) ** (2 * order))


def g_hp(f, fc, order=2):
    r = (f / fc) ** order
    return r / np.sqrt(1 + r * r)


def g_band(f, fc, width_oct):
    """Log-Gaussian band around fc, `width_oct` octaves standard deviation."""
    return np.exp(-0.5 * (np.log2(np.maximum(f, 1.0) / fc) / width_oct) ** 2)


def g_res(f, fc, bw):
    """Lorentzian resonance peak (formant) at fc with bandwidth bw."""
    return 1 / (1 + ((f - fc) / (0.5 * bw)) ** 2)


def lowpass(x, fc, order=2):
    return fft_filter(x, lambda f: g_lp(f, fc, order))


def highpass(x, fc, order=2):
    return fft_filter(x, lambda f: g_hp(f, fc, order))


def bandpass(x, lo, hi, order=2):
    return fft_filter(x, lambda f: g_hp(f, lo, order) * g_lp(f, hi, order))


_WIN = {}


def stft_filter(x, gain, nfft=2048, hop=None):
    """Time-varying filter: STFT -> multiply by gain(times[T,1], freqs[1,K]) -> overlap-add.
    `times` are frame centres in seconds from the start of x."""
    hop = hop or nfft // 4
    if nfft not in _WIN:
        _WIN[nfft] = np.hanning(nfft + 1)[:-1]
    win = _WIN[nfft]
    n = len(x)
    xp = np.concatenate([np.zeros(nfft), x, np.zeros(nfft + hop)])
    nfr = 1 + (len(xp) - nfft) // hop
    idx = np.arange(nfft)[None, :] + hop * np.arange(nfr)[:, None]
    X = np.fft.rfft(xp[idx] * win, axis=1)
    times = (hop * np.arange(nfr) + nfft / 2 - nfft) / SR
    freqs = np.fft.rfftfreq(nfft, 1 / SR)
    Y = np.fft.irfft(X * gain(times[:, None], freqs[None, :]), nfft, axis=1) * win
    out = np.zeros(len(xp))
    wsum = np.zeros(len(xp))
    w2 = win * win
    for i in range(nfr):
        s = i * hop
        out[s:s + nfft] += Y[i]
        wsum[s:s + nfft] += w2
    return (out / np.maximum(wsum, 1e-6))[nfft:nfft + n]


def tv_band(x, fc_fn, width_oct, nfft=2048):
    return stft_filter(x, lambda tt, f: g_band(f, fc_fn(tt), width_oct), nfft)


def tv_lowpass(x, fc_fn, order=2, nfft=2048):
    return stft_filter(x, lambda tt, f: g_lp(f, fc_fn(tt), order), nfft)


def fconv(x, h):
    """Linear (causal) FFT convolution, trimmed to len(x)."""
    N = _fast_len(len(x) + len(h))
    return np.fft.irfft(np.fft.rfft(x, N) * np.fft.rfft(h, N), N)[:len(x)]


# ----------------------------------------------------------------------------- reverb
def reverb_ir(rng, t60=1.5, damp=0.5, predelay=0.015):
    """Synthetic room impulse response: early reflections + 3-band exponentially decaying noise."""
    L = ns(min(t60 * 1.1, 4.0))
    t = np.arange(L) / SR
    nz = rng.standard_normal(L)
    low = lowpass(nz, 450)
    high = highpass(nz, 3500)
    mid = nz - low - high
    k = -6.91 / t60
    tail = (low * np.exp(k * t / 1.15) + mid * np.exp(k * t) + high * np.exp(k * t / max(damp, 0.05)))
    tail *= np.clip(t / 0.012, 0, 1)  # soft onset of the diffuse tail
    er = np.zeros(L)
    for _ in range(10):
        er[ns(rng.uniform(0.004, 0.07))] += rng.uniform(0.4, 1.0) * rng.choice([-1, 1])
    er = lowpass(er, 6000) * 3.0
    ir = np.concatenate([np.zeros(ns(predelay)), (tail + er)])
    return ir / np.sqrt(np.sum(ir * ir))


def reverb(x, rng, t60=1.5, wet=0.25, damp=0.5, predelay=0.015):
    return x + wet * fconv(x, reverb_ir(rng, t60, damp, predelay))


# ----------------------------------------------------------------------------- building blocks
def growl_am(rng, n, rate=(25, 35), depth=0.6, sharp=1.5):
    """Rough amplitude modulation (growl). rate: (lo, hi) wandering range or a per-sample array."""
    if isinstance(rate, tuple):
        lo, hi = rate
        r = lo + (hi - lo) * np.clip(0.5 + 0.4 * smooth_noise(rng, n, 1.7), 0, 1)
    else:
        r = np.asarray(rate, float)
    g = (0.5 + 0.5 * np.sin(phase(r, rng.random() * TAU))) ** sharp
    g = g * np.clip(1 + 0.35 * smooth_noise(rng, n, 45), 0.2, 2.0)  # uneven pulses
    return 1 - depth + depth * g


def voice(rng, t, f0, amp, formants, *, fscale=1.0, jitter=0.02, unison=2, detune=0.012,
          sub=0.4, noise=0.35, am=None, growl=(26, 34), growl_depth=0.6,
          bright=(1000, 4500), floor=0.04, drive=2.0, flutter=0.04, tilt=0.0, nfft=2048):
    """Creature vocal tract: rough glottal source (saws + subharmonic + pulsed breath noise,
    growl AM, jitter/shimmer) through moving formants, brighter when louder, then saturated.
    formants: [(contour_points, bandwidth_hz, gain), ...]; f0/amp/noise may be arrays.
    tilt > 0 lifts the spectrum above ~250 Hz (about 6*tilt dB/octave): pressed, shouting phonation."""
    n = len(t)
    f0 = np.asarray(f0, float) * (1 + jitter * smooth_noise(rng, n, 22)) \
        * (1 + 0.4 * jitter * smooth_noise(rng, n, 5))
    src = np.zeros(n)
    for k in range(unison):
        dk = 1 + (detune * (2 * k / (unison - 1) - 1) if unison > 1 else 0)
        fk = f0 * dk * (1 + 0.5 * jitter * smooth_noise(rng, n, 30))
        p0 = rng.random()
        src += saw(fk, p0) + sub * saw(0.5 * fk, 0.5 * p0)
    src /= rms(src)
    gp = (rng.random() + np.cumsum(f0) / SR) % 1.0
    nz = rng.standard_normal(n) * (0.3 + 0.7 * (0.5 + 0.5 * np.cos(TAU * gp)) ** 3)
    nz /= rms(nz)
    x = src * (1 - noise) + nz * noise
    if am is None:
        am = growl_am(rng, n, growl, growl_depth)
    x *= am * (1 + 0.2 * smooth_noise(rng, n, 70))
    an = amp / max(float(np.max(amp)), 1e-9)
    wob = [smooth_noise(rng, n, 9) for _ in formants]

    def gain(tt, f):
        a = np.interp(tt, t, an)
        G = floor + 0 * f
        for (pts, bw, g), w in zip(formants, wob):
            F = contour(tt, pts) * fscale * (1 + flutter * np.interp(tt, t, w))
            G = G + g * g_res(f, F, bw * fscale)
        G = G * g_lp(f, bright[0] + (bright[1] - bright[0]) * a, 2)
        return G * (1 + (f / 250.0) ** 2) ** (0.5 * tilt) if tilt else G

    y = stft_filter(x, gain, nfft) * amp
    return sat(y, drive) if drive else y


def crackle(rng, n, rate, lo=1000, hi=9000, grain=0.0012, amp_pow=2.0):
    """Poisson clicks (rate: per second, scalar or per-sample array) made of tiny noise bursts."""
    rate = np.broadcast_to(np.asarray(rate, float), (n,))
    hit = rng.random(n) < rate / SR
    k = int(hit.sum())
    imp = np.zeros(n)
    imp[hit] = rng.choice([-1.0, 1.0], k) * rng.random(k) ** amp_pow
    group = rng.integers(0, 3, n)
    L = ns(grain * 6)
    tk = np.arange(L) / SR
    y = np.zeros(n)
    for g in range(3):
        ker = rng.standard_normal(L) * np.exp(-tk / (grain * rng.uniform(0.5, 1.5)))
        y += fconv(imp * (group == g), ker)
    return bandpass(y, lo, hi)


def noise_burst(rng, t, t0, dur, lo, hi, tau, attack=0.001):
    """Band-passed noise burst starting at t0 (full-length array)."""
    seg = bandpass(rng.standard_normal(ns(dur)), lo, hi)
    y = np.zeros_like(t)
    place(y, seg, t0)
    return y * hit_env(t, t0, tau, attack)


def crack(rng, out, t0, amp=1.0, clicks=4, spread=0.03, fmin=1800, fmax=7500):
    """Brittle shell crack: a few sharp clicks, each with high resonant ringing."""
    L = ns(0.035)
    tt = np.arange(L) / SR
    times = np.sort(t0 + spread * rng.random(clicks) ** 1.5)
    times[0] = t0
    for k, tk in enumerate(times):
        ker = rng.standard_normal(L) * np.exp(-tt / rng.uniform(0.0005, 0.002))
        for _ in range(3):
            ker += 0.6 * rng.uniform(0.3, 1.0) * np.exp(-tt / rng.uniform(0.002, 0.009)) \
                * np.sin(TAU * rng.uniform(fmin, fmax) * tt + rng.random() * TAU)
        place(out, ker, tk, amp * rng.uniform(0.45, 1.0) * 0.85 ** k)


def zap(t, t0, f_hi, f_lo, tau_f, tau_a):
    return 0.7 * drop_tone(t, t0, f_hi, f_lo, tau_f, tau_a, 0.0005, 'saw') \
        + 0.5 * drop_tone(t, t0, f_hi * 1.5, f_lo * 1.5, tau_f, tau_a * 0.7, 0.0005)


def pings(rng, t, times, freq_choices, tau=(0.03, 0.12), ratio2=2.76, amp=1.0):
    """Sparkly little bell pings at the given times."""
    y = np.zeros_like(t)
    for tk in times:
        f = rng.choice(freq_choices) * rng.uniform(0.995, 1.005)
        d = rng.uniform(*tau)
        a = amp * rng.uniform(0.35, 1.0)
        y += partials(t, tk, [f, f * ratio2], [a, 0.3 * a], [d, d * 0.5], 0.001, rng)
    return y


def poisson_times(rng, t0, t1, rate_fn, rmax):
    """Event times in [t0, t1) of an inhomogeneous Poisson process (thinning)."""
    k = rng.poisson(rmax * (t1 - t0))
    c = np.sort(rng.uniform(t0, t1, k))
    return c[rng.random(k) < rate_fn(c) / rmax]


def chirp_voice(rng, t, f, amp, ratio=1.0, index=1.2, breath=0.08, rough=None):
    """Small-dragon chirp: FM tone + half-octave body + breath, through a light 'beak' formant."""
    ph = phase(f)
    y = np.sin(ph + index * np.sin(ratio * ph)) + 0.18 * np.sin(0.5 * ph)
    br = bandpass(rng.standard_normal(len(t)), 1500, 8000)
    y = y + breath * br / rms(br)
    if rough is not None:
        y = y * rough
    y = fft_filter(y, lambda fr: 0.35 + g_res(fr, 2600, 1800) + 0.5 * g_res(fr, 4800, 2500))
    return y * amp


# ============================================================================= sounds
SOUNDS = []


def sound(name, dur, desc, loop=False, xfade=0.0, fade_in=0.003, fade_out=0.04, hp=25.0):
    """Register a sound. fn(rng, T, dur) returns >= T seconds of audio (T = dur, plus xfade for loops)."""
    def deco(fn):
        SOUNDS.append(dict(name=name, dur=dur, desc=desc, loop=loop, xfade=xfade,
                           fade_in=fade_in, fade_out=fade_out, hp=hp, fn=fn))
        return fn
    return deco


# --- boss roars ---------------------------------------------------------------
ALPHA_F = [([(0, 330), (0.5, 560), (1.3, 680), (2.2, 540), (3.2, 320)], 170, 1.0),
           ([(0, 700), (0.6, 1000), (1.4, 1150), (2.4, 880), (3.2, 640)], 240, 0.7),
           ([(0, 1750), (1.0, 2100), (3.2, 1700)], 340, 0.35),
           ([(0, 2800), (3.2, 2650)], 500, 0.2),
           ([(0, 150), (3.2, 150)], 200, 0.35)]  # chest


@sound('roar_alpha', 3.2, 'Huge deep layered kaiju roar: growling 40-90 Hz sub, sweeping throat '
       'formants, pitch rises then falls, rough 25-35 Hz growl, saturated.', fade_out=0.15)
def roar_alpha(rng, T, dur):
    t = timeline(T)
    n = len(t)
    f0 = contour(t, [(0, 40), (0.35, 58), (0.95, 80), (1.55, 87), (2.15, 73), (2.7, 50), (3.2, 38)])
    amp = contour(t, [(0, 0), (0.07, 0.8), (0.4, 0.92), (1.1, 1.0), (1.9, 0.95), (2.45, 0.6),
                      (2.85, 0.12), (3.2, 0)])
    am = growl_am(rng, n, (25, 33), 0.62)
    main = voice(rng, t, f0, amp, ALPHA_F, fscale=0.85, am=am, sub=0.5, noise=0.32,
                 bright=(1400, 6000), drive=2.6, tilt=0.7)
    low = voice(rng, t, 0.5 * f0, amp, ALPHA_F, fscale=0.62, growl=(27, 35), growl_depth=0.7,
                sub=0.7, noise=0.5, bright=(600, 2500), drive=3.0, unison=1, tilt=0.3)
    ph = phase(f0 * (1 + 0.01 * smooth_noise(rng, n, 15)))
    sub_l = (np.sin(ph) + 0.3 * np.sin(0.5 * ph) + 0.35 * np.sin(2 * ph)) * am * amp
    sub_l = lowpass(sat(sub_l, 1.8), 180)
    hiss = tv_band(rng.standard_normal(n), lambda tt: contour(tt, [(0, 1800), (1.2, 2600), (3.2, 1600)]),
                   0.9) * amp ** 1.5 * am
    x = norm(main) + 0.5 * norm(low) + 0.45 * norm(sub_l) + 0.2 * norm(hiss)
    x = sat(x, 1.5)
    return reverb(x, rng, t60=1.7, wet=0.22, damp=0.4, predelay=0.02)


@sound('roar_void', 2.6, 'Higher hissing/screeching void roar with an eerie ring-modulated shimmer.',
       fade_out=0.15)
def roar_void(rng, T, dur):
    t = timeline(T)
    n = len(t)
    f0 = contour(t, [(0, 105), (0.25, 165), (0.8, 235), (1.35, 250), (1.9, 170), (2.6, 110)])
    amp = contour(t, [(0, 0), (0.05, 0.7), (0.3, 0.95), (1.2, 1.0), (1.85, 0.7), (2.3, 0.15), (2.6, 0)])
    F = [([(0, 600), (0.7, 950), (1.6, 900), (2.6, 520)], 220, 1.0),
         ([(0, 1300), (0.8, 1900), (2.6, 1200)], 280, 0.8),
         ([(0, 2600), (1.2, 3100), (2.6, 2500)], 300, 0.5),
         ([(0, 3600), (0.9, 4300), (2.6, 3400)], 160, 0.9)]  # screech resonance
    v = voice(rng, t, f0, amp, F, growl=(30, 42), growl_depth=0.45, sub=0.25, noise=0.5,
              bright=(2500, 9000), drive=2.2, jitter=0.025)
    rm = v * np.sin(phase(290 + 70 * np.sin(TAU * 0.8 * t) + 30 * smooth_noise(rng, n, 3)))
    rm2 = v * np.sin(phase(1130 + 90 * np.sin(TAU * 1.3 * t + 1)))
    hiss = highpass(rng.standard_normal(n), 3500, 3) * amp ** 1.3 * (0.7 + 0.3 * smooth_noise(rng, n, 25))
    glide = (f0 / 250.0) ** 0.25
    shim = np.zeros(n)
    for fi in [1873, 2417, 3191, 4050, 5207, 6620]:
        trem = (0.5 + 0.5 * np.sin(phase(np.full(n, rng.uniform(7, 13)), rng.random() * TAU))) ** 2
        shim += np.sin(phase(fi * glide, rng.random() * TAU)) * trem
    shim *= amp ** 1.5 * contour(t, [(0, 0.3), (0.9, 1.0), (2.6, 1.0)])
    low = np.sin(phase(0.5 * f0)) * amp
    x = norm(v) + 0.5 * norm(rm) + 0.2 * norm(rm2) + 0.25 * norm(hiss) + 0.22 * norm(shim) \
        + 0.3 * norm(low)
    return reverb(x, rng, t60=2.0, wet=0.35, damp=0.6, predelay=0.03)


@sound('roar_hell', 2.6, 'Raspy, crackling fiery roar: noisy throat, fire flutter, crackle bursts.',
       fade_out=0.15)
def roar_hell(rng, T, dur):
    t = timeline(T)
    n = len(t)
    f0 = contour(t, [(0, 52), (0.25, 75), (0.8, 98), (1.5, 90), (2.1, 62), (2.6, 48)])
    amp = contour(t, [(0, 0), (0.04, 0.8), (0.25, 0.95), (1.3, 1.0), (2.0, 0.65), (2.4, 0.18), (2.6, 0)])
    F = [([(0, 480), (0.8, 720), (2.6, 450)], 260, 1.0),
         ([(0, 1000), (0.9, 1400), (2.6, 950)], 360, 0.8),
         ([(0, 2200), (2.6, 2100)], 500, 0.5),
         ([(0, 3300), (2.6, 3200)], 700, 0.35)]
    am = growl_am(rng, n, (28, 38), 0.75, sharp=2.0)
    v = voice(rng, t, f0, amp, F, fscale=0.9, am=am, sub=0.5, noise=0.65, bright=(1500, 6500),
              drive=0, jitter=0.035)
    v2 = voice(rng, t, 0.5 * f0, amp, F, fscale=0.7, growl=(30, 40), growl_depth=0.7, sub=0.6,
               noise=0.7, bright=(800, 3000), drive=0, unison=1)
    x = norm(v) + 0.6 * norm(v2)
    x = x + 0.35 * x * x  # asymmetric (fuzz) distortion
    x = sat(highpass(x, 25), 4.0)
    crk = crackle(rng, n, 15 + 160 * amp ** 2, 900, 9000, 0.0008)
    pops = crackle(rng, n, 2 + 10 * amp, 250, 2500, 0.006, amp_pow=1.0)
    flame = bandpass(colored_noise(rng, n, -1.0), 70, 900)
    flame *= amp * np.abs(0.6 + 0.5 * smooth_noise(rng, n, 14))
    sub_l = lowpass(np.sin(phase(f0)) * am * amp, 160)
    x = x + 0.45 * norm(crk) + 0.4 * norm(pops) + 0.45 * norm(flame) + 0.45 * norm(sub_l)
    return reverb(x, rng, t60=1.3, wet=0.18, damp=0.45)


@sound('phase_shriek', 3.5, 'Stage-transition scream: three overlapping roars (low/mid/high) '
       'building into a distorted climax.', fade_out=0.15)
def phase_shriek(rng, T, dur):
    t = timeline(T)
    n = len(t)
    layers = [  # onset, f0 contour, formant scale, gain
        (0.0, [(0, 42), (0.6, 60), (1.6, 78), (2.6, 92), (3.1, 80), (3.5, 60)], 0.78, 1.0),
        (0.3, [(0.3, 85), (0.9, 120), (1.9, 150), (2.6, 175), (3.1, 150), (3.5, 120)], 1.0, 0.85),
        (0.6, [(0.6, 160), (1.2, 220), (2.0, 280), (2.6, 330), (3.1, 300), (3.5, 240)], 1.3, 0.7)]
    x = np.zeros(n)
    for onset, fpts, fs, g in layers:
        f0 = contour(t, fpts)
        amp = contour(t, [(onset, 0), (onset + 0.12, 0.55), (onset + 0.9, 0.7), (2.4, 1.0),
                          (3.0, 1.0), (3.4, 0.1), (3.5, 0)])
        F = [([(0, 400), (1.5, 650), (2.6, 750), (3.5, 450)], 200, 1.0),
             ([(0, 800), (1.5, 1150), (2.6, 1300), (3.5, 900)], 260, 0.75),
             ([(0, 2000), (2.6, 2500), (3.5, 2000)], 320, 0.45),
             ([(0, 3200), (2.6, 3800)], 250, 0.35 * fs)]
        v = voice(rng, t, f0, amp, F, fscale=fs, growl=(26, 36), growl_depth=0.55, sub=0.4,
                  noise=0.4, bright=(1000 * fs, 5000 * fs), drive=1.5, tilt=0.35)
        x += g * norm(v)
    riser = tv_band(rng.standard_normal(n), lambda tt: contour(tt, [(0, 500), (2.5, 6000), (3.5, 3000)]), 0.5)
    riser *= contour(t, [(0, 0), (2.4, 0.5), (2.8, 0.3), (3.5, 0)]) ** 1.5
    sub_l = np.sin(phase(contour(t, [(0, 32), (2.6, 46), (3.5, 36)]))) \
        * contour(t, [(0, 0), (1.0, 0.2), (2.5, 1.0), (3.0, 0.9), (3.5, 0)])
    x = norm(x) + 0.25 * norm(riser) + 0.4 * sub_l
    x += 0.15 * x * np.sin(phase(np.full(n, 173.0))) * contour(t, [(0, 0), (2.3, 1), (3.5, 0.5)])
    d = contour(t, [(0, 1.2), (1.5, 2.5), (2.6, 6.5), (3.5, 4.0)])
    x = np.tanh(d * norm(x)) / np.tanh(d)
    return reverb(x, rng, t60=1.8, wet=0.25, damp=0.5)


# --- beam ---------------------------------------------------------------------
@sound('beam_charge', 1.6, 'Rising energy charge: sweeping saw/sine cluster, speeding tremolo, '
       'sparkles; cuts off abruptly at its brightest.', fade_out=0.006)
def beam_charge(rng, T, dur):
    t = timeline(T)
    n = len(t)
    prog = t / T
    rise = 2 ** (2.6 * prog ** 1.6)
    x = np.zeros(n)
    for k, b in enumerate([70, 105.3, 140.6, 211, 280.4, 351.2, 422]):
        f = b * rise * (1 + 0.003 * smooth_noise(rng, n, 4))
        x += (saw(f, rng.random()) if k < 4 else np.sin(phase(f, rng.random() * TAU))) / (1 + 0.3 * k)
    x = tv_lowpass(x, lambda tt: 400 * 2 ** (5 * np.clip(tt / T, 0, 1)), 2, 1024)
    trem = 0.55 + 0.45 * np.sin(phase(5 + 35 * prog ** 2))
    x *= trem
    sp_t = poisson_times(rng, 0.0, T - 0.02, lambda c: 4 + 80 * (c / T) ** 2, 84)
    sparkle = pings(rng, t, sp_t, np.linspace(3000, 11000, 17), (0.012, 0.04), ratio2=2.4)
    riser = tv_band(rng.standard_normal(n), lambda tt: 2000 * 2 ** (2.3 * np.clip(tt / T, 0, 1)), 0.6)
    hum = np.sin(phase(40 * 2 ** prog)) * 0.8
    env = 0.08 + 0.92 * prog ** 1.3
    x = norm(x) + 0.35 * norm(sparkle) * np.sqrt(prog) + 0.3 * norm(riser) * prog ** 2 + 0.3 * hum
    return sat(x * env, 1.5)


@sound('beam_loop', 2.0, 'Thick humming energy beam, detuned 55/110 Hz saws, '
       'electric buzz, phaser sweep.', loop=True, xfade=0.25)
def beam_loop(rng, T, dur):
    # every oscillator / LFO completes a whole number of cycles in 2.0 s
    t = timeline(T)
    n = len(t)
    x = np.zeros(n)
    for f, a in [(55, 1.0), (55.5, 0.8), (54.5, 0.8), (110, 0.6), (110.5, 0.5), (109.5, 0.5), (165, 0.25)]:
        x += a * saw(np.full(n, f), rng.random())
    buzz = np.tanh(4 * np.sin(TAU * 220 * t)) * (0.6 + 0.4 * np.sin(TAU * 6 * t))
    buzz = bandpass(buzz, 700, 4000)
    sub_l = np.sin(TAU * 27.5 * t) * 0.25 + np.sin(TAU * 55 * t) * 0.6
    x = norm(x) + 0.18 * norm(buzz)

    def phaser(tt, f):
        sweep = 2 ** (1.2 * (0.5 + 0.5 * np.sin(TAU * 0.5 * tt)))
        G = 1.0 + 0 * f
        for k in range(4):
            G = G * (1 - 0.85 * g_band(f, 200 * 1.9 ** k * sweep, 0.12))
        return G * (1 + 0.6 * g_band(f, 900 * sweep, 0.35))

    x = stft_filter(x, phaser)
    crk = crackle(rng, n, 25, 2000, 8000, 0.0006)
    hiss = highpass(rng.standard_normal(n), 5000)
    x = norm(x) + 0.35 * sub_l + 0.12 * norm(crk) + 0.04 * hiss / rms(hiss) * 0.3
    x *= 1 + 0.12 * np.sin(TAU * 6 * t) + 0.08 * np.sin(TAU * 2 * t + 1)
    return sat(x, 2.0)


# --- rift lightning -----------------------------------------------------------
@sound('rift_lightning', 1.2, 'Jagged electric crackle: random impulse trains, band-passed noise '
       'bursts, falling zaps, thunder-ish tail.', fade_in=0.001, fade_out=0.1)
def rift_lightning(rng, T, dur):
    t = timeline(T)
    n = len(t)
    x = np.zeros(n)
    x += 1.2 * highpass(rng.standard_normal(n), 600) * hit_env(t, 0.012, 0.025, 0.0005)
    rate = contour(t, [(0, 450), (0.25, 250), (0.6, 90), (0.9, 20), (1.2, 0)], smooth=False)
    rate = rate * (1 + 3 * (smooth_noise(rng, n, 12) > 0.8))
    x += 0.8 * norm(crackle(rng, n, rate, 1000, 12000, 0.0005, 1.5))
    for _ in range(9):
        t0 = rng.uniform(0.02, 0.8)
        fc = rng.uniform(1500, 7000)
        x += rng.uniform(0.3, 0.7) * norm(noise_burst(rng, t, t0, 0.12, fc / 1.5, fc * 1.5,
                                                      rng.uniform(0.01, 0.04), 0.0005))
    for t0 in [0.015, 0.09, 0.2, 0.31, 0.47, 0.66]:
        x += rng.uniform(0.35, 0.7) * zap(t, t0 + rng.uniform(0, 0.02), rng.uniform(3000, 6000),
                                         rng.uniform(150, 300), rng.uniform(0.015, 0.035),
                                         rng.uniform(0.04, 0.09))
    gate = (smooth_noise(rng, n, 60) > 0.2) * 1.0
    arc = bandpass(saw(np.full(n, 120.0)) * gate, 300, 3000) * contour(t, [(0, 0), (0.02, 1), (0.6, 0.3), (0.9, 0)])
    x += 0.3 * norm(arc)
    rumble = bandpass(colored_noise(rng, n, -1.0), 50, 220) * hit_env(t, 0.02, 0.45, 0.03)
    x = sat(x, 1.8) + 0.5 * norm(rumble)
    return reverb(x, rng, t60=1.0, wet=0.2, damp=0.5)


@sound('rift_zap', 0.45, 'Short electric zap/hit with a falling pitch and a small thump.',
       fade_in=0.001, fade_out=0.05)
def rift_zap(rng, T, dur):
    t = timeline(T)
    n = len(t)
    z = drop_tone(t, 0.004, 3200, 150, 0.035, 0.09, 0.0005, 'saw') \
        + 0.5 * drop_tone(t, 0.004, 4800, 220, 0.03, 0.06, 0.0005)
    z = z + 0.4 * z * np.sin(TAU * 900 * t) * hit_env(t, 0, 0.05)
    click = highpass(rng.standard_normal(n), 2000) * hit_env(t, 0.003, 0.004, 0.0003)
    crk = crackle(rng, n, contour(t, [(0, 400), (0.15, 0), (0.45, 0)], False), 1500, 10000, 0.0005)
    thump = drop_tone(t, 0.004, 110, 50, 0.03, 0.06)
    x = norm(z) + 0.6 * norm(click) + 0.4 * norm(crk) + 0.6 * thump
    return reverb(sat(x, 1.6), rng, t60=0.6, wet=0.15)


# --- wings / ground -----------------------------------------------------------
@sound('wing_flap', 0.9, 'Heavy whoosh-thump of a giant leathery wing.', fade_in=0.01, fade_out=0.08)
def wing_flap(rng, T, dur):
    t = timeline(T)
    n = len(t)
    fc = lambda tt: contour(tt, [(0, 180), (0.3, 700), (0.42, 1100), (0.6, 450), (0.9, 200)])
    air = stft_filter(colored_noise(rng, n, -0.5), lambda tt, f: g_lp(f, fc(tt), 2) * g_hp(f, 60, 2))
    env = contour(t, [(0, 0), (0.3, 0.55), (0.42, 1.0), (0.55, 0.5), (0.9, 0)])
    air *= env * (1 + 0.25 * np.sin(phase(22 + 4 * smooth_noise(rng, n, 3))))
    leather = bandpass(rng.standard_normal(n), 900, 3000) * env ** 2 \
        * (0.5 + 0.5 * np.sin(phase(np.full(n, 35.0)))) ** 2
    thump = drop_tone(t, 0.4, 75, 42, 0.06, 0.12, 0.008)
    thump += 0.5 * lowpass(rng.standard_normal(n), 200) * hit_env(t, 0.4, 0.07, 0.006)
    x = norm(air) + 0.12 * norm(leather) + 0.55 * norm(thump)
    return reverb(x, rng, t60=0.8, wet=0.12)


@sound('stomp', 2.0, 'Ground-shaking stomp: 60->30 Hz sub drop, thud, debris crumble tail.',
       fade_in=0.001, fade_out=0.2)
def stomp(rng, T, dur):
    t = timeline(T)
    n = len(t)
    h = 0.02
    sub_l = drop_tone(t, h, 60, 30, 0.25, 0.55, 0.004)
    sub_l = sat(sub_l + 0.3 * drop_tone(t, h, 120, 60, 0.25, 0.4, 0.004), 2.0)
    thud = drop_tone(t, h, 120, 55, 0.04, 0.12, 0.002) \
        + 0.9 * bandpass(rng.standard_normal(n), 80, 1400) * hit_env(t, h, 0.09, 0.001)
    click = bandpass(rng.standard_normal(n), 1000, 6000) * hit_env(t, h, 0.008, 0.0003)
    crumble = crackle(rng, n, 260 * hit_env(t, h + 0.04, 0.5, 0.03), 250, 3500, 0.003, 1.5)
    chunks = crackle(rng, n, 22 * hit_env(t, h + 0.05, 0.6, 0.05), 100, 900, 0.012, 1.0)
    rumble = bandpass(colored_noise(rng, n, -1.0), 40, 160) * hit_env(t, h, 0.6, 0.02)
    rumble *= 1 + 0.4 * np.sin(phase(9 + 2 * smooth_noise(rng, n, 2)))
    x = 0.85 * norm(sub_l) + 0.9 * norm(thud) + 0.35 * norm(click) + 0.55 * norm(crumble) \
        + 0.5 * norm(chunks) + 0.5 * norm(rumble)
    return reverb(x, rng, t60=1.4, wet=0.2, damp=0.35)


# --- death --------------------------------------------------------------------
@sound('death_wail', 5.0, 'Long dying roar that weakens, wobbles and falls in pitch.', fade_out=0.3)
def death_wail(rng, T, dur):
    t = timeline(T)
    n = len(t)
    vib_rate = contour(t, [(0, 5.5), (2, 4.5), (5, 2.8)])
    vib_depth = contour(t, [(0, 0.005), (1.5, 0.02), (3.5, 0.06), (5, 0.08)])
    f0 = contour(t, [(0, 78), (0.45, 104), (1.1, 98), (1.9, 86), (2.8, 68), (3.7, 52), (4.4, 42), (5, 34)])
    f0 = f0 * (1 + vib_depth * np.sin(phase(vib_rate)))
    wob = contour(t, [(0, 0), (1.5, 0.15), (3, 0.4), (5, 0.6)])
    amp = contour(t, [(0, 0), (0.08, 0.8), (0.5, 1.0), (1.3, 0.85), (2.0, 0.9), (2.7, 0.6), (3.3, 0.62),
                      (4.0, 0.3), (4.6, 0.1), (5, 0)])
    amp = amp * (1 - wob * (0.5 + 0.5 * np.sin(phase(contour(t, [(0, 4), (5, 2.2)])))))
    g_rate = contour(t, [(0, 30), (2.5, 24), (4, 16), (5, 11)]) * (1 + 0.1 * smooth_noise(rng, n, 2))
    am = growl_am(rng, n, g_rate, contour(t, [(0, 0.4), (2.5, 0.6), (5, 0.85)]))
    noise = contour(t, [(0, 0.3), (3, 0.45), (5, 0.7)])
    F = [([(0, 600), (0.6, 700), (2.5, 520), (5, 300)], 180, 1.0),
         ([(0, 1100), (1, 1200), (3, 850), (5, 600)], 240, 0.7),
         ([(0, 2100), (5, 1700)], 340, 0.35),
         ([(0, 2700), (5, 2500)], 500, 0.2),
         ([(0, 150), (5, 150)], 200, 0.35)]
    main = voice(rng, t, f0, amp, F, fscale=0.85, am=am, sub=0.45, noise=noise, bright=(1200, 5000),
                 drive=2.2, tilt=0.65)
    low = voice(rng, t, 0.5 * f0, amp, F, fscale=0.6, am=am, sub=0.6, noise=noise, bright=(500, 2200),
                drive=2.5, unison=1, tilt=0.3)
    ph = phase(f0)
    sub_l = lowpass((np.sin(ph) + 0.3 * np.sin(0.5 * ph) + 0.3 * np.sin(2 * ph)) * am * amp, 200)
    x = norm(main) + 0.5 * norm(low) + 0.4 * norm(sub_l)
    return reverb(sat(x, 1.4), rng, t60=2.4, wet=0.32, damp=0.4, predelay=0.025)


@sound('death_blast', 3.0, 'Massive cosmic explosion: shimmering reverse swell, huge hit, long '
       'rumble tail.', fade_in=0.01, fade_out=0.4)
def death_blast(rng, T, dur):
    t = timeline(T)
    n = len(t)
    th = 0.9
    # reverse swell: a decaying shimmer + its reverb, played backwards so it rushes into the hit
    m = ns(th)
    tm = np.arange(m) / SR
    sh = np.zeros(m)
    for f in [523, 787, 1057, 1418, 1880, 2650, 3510]:
        trem = 0.6 + 0.4 * np.sin(phase(np.full(m, rng.uniform(6, 11)), rng.random() * TAU))
        sh += np.sin(TAU * f * tm + rng.random() * TAU) * trem * np.exp(-tm / rng.uniform(0.2, 0.45))
    sh = norm(sh) + 0.5 * norm(bandpass(rng.standard_normal(m), 2000, 8000) * np.exp(-tm / 0.15))
    sh = fconv(sh, reverb_ir(rng, 1.2, 0.7, 0.0)) + 0.3 * sh
    swell = np.zeros(n)
    swell[:m] = sh[::-1] * (tm / th) ** 1.5
    suck = tv_band(rng.standard_normal(n), lambda tt: contour(tt, [(0, 400), (th, 5000), (T, 5000)]), 0.5)
    suck *= contour(t, [(0, 0), (th - 0.05, 1), (th, 0), (T, 0)], smooth=False) ** 2
    # the hit
    trans = lowpass(rng.standard_normal(n), 7000) * hit_env(t, th, 0.08, 0.001)
    sub_l = drop_tone(t, th, 110, 38, 0.25, 0.9, 0.003)
    sub_l = sat(sub_l + 0.4 * drop_tone(t, th, 220, 76, 0.25, 0.6, 0.003), 2.2)
    body = bandpass(colored_noise(rng, n, -1.0), 50, 900) * hit_env(t, th, 0.5, 0.004) \
        + bandpass(colored_noise(rng, n, -1.0), 45, 220) * hit_env(t, th, 1.2, 0.02)
    body *= 1 + 0.35 * np.sin(phase(8 + 3 * smooth_noise(rng, n, 2)))
    debris = crackle(rng, n, 400 * hit_env(t, th + 0.03, 0.4, 0.01), 400, 6000, 0.002, 1.5)
    ring = np.zeros(n)
    for f, tau in [(97, 2.0), (151, 1.7), (233, 1.5), (389, 1.3), (541, 1.1), (757, 0.9)]:
        ring += partials(t, th, [f, f * 1.006], [1, 0.8], [tau, tau], 0.005, rng)
    ring *= contour(t, [(0, 0), (th, 0), (th + 0.3, 1), (T, 1)])
    spark_t = poisson_times(rng, th, T - 0.2, lambda c: 30 * np.exp(-(c - th) / 0.8), 30)
    sparks = pings(rng, t, spark_t, [2093, 2637, 3136, 3520, 4186, 5274], (0.05, 0.2))
    fire = bandpass(rng.standard_normal(n), 250, 3000) * hit_env(t, th, 0.55, 0.01) \
        * np.abs(0.7 + 0.5 * smooth_noise(rng, n, 16))  # fireball roar
    hit = norm(trans) + 0.8 * norm(sub_l) + 0.8 * norm(body) + 0.45 * norm(fire) + 0.45 * norm(debris) \
        + 0.3 * norm(ring)
    x = sat(hit, 2.5) + 0.55 * norm(swell) + 0.25 * norm(suck) + 0.12 * norm(sparks)
    return reverb(x, rng, t60=2.0, wet=0.3, damp=0.4, predelay=0.02)


# --- portal / realm -----------------------------------------------------------
@sound('portal_ambient', 4.0, 'Swirling portal hum with slow chorus and an airy whistle.',
       loop=True, xfade=0.5)
def portal_ambient(rng, T, dur):
    # all frequencies are multiples of 0.25 Hz and LFOs complete whole cycles in 4 s
    t = timeline(T)
    n = len(t)
    hum = np.zeros(n)
    for f, a in [(55, 0.5), (55.25, 0.4), (82.5, 0.4), (110, 0.8), (110.5, 0.6), (165, 0.5),
                 (220.25, 0.4), (330, 0.25), (440.5, 0.12)]:
        for r in (0.25, 0.5, 0.75):  # chorus: slowly drifting phase copies
            beta = rng.uniform(0.6, 2.0)
            hum += a / 3 * np.sin(TAU * f * t + beta * np.sin(TAU * r * t + rng.random() * TAU)
                                  + rng.random() * TAU)
    hum *= 1 + 0.25 * np.sin(TAU * 0.5 * t)
    hum = lowpass(hum + 0.15 * np.tanh(3 * hum), 1200)
    air = rng.standard_normal(n)

    def whistle(tt, f):
        c1 = 1600 * 2 ** (0.6 * np.sin(TAU * 0.25 * tt) + 0.25 * np.sin(TAU * 0.75 * tt + 1))
        c2 = 2600 * 2 ** (0.4 * np.sin(TAU * 0.5 * tt + 2))
        return g_band(f, c1, 0.06) + 0.6 * g_band(f, c2, 0.05) + 0.12 * g_band(f, 900, 1.0)

    air = stft_filter(air, whistle)
    air *= 0.7 + 0.3 * np.sin(TAU * 0.5 * t + 1.3)
    tone = np.sin(TAU * 1760 * t + 3 * np.sin(TAU * 0.25 * t)) * (0.5 + 0.5 * np.sin(TAU * 0.25 * t)) ** 2
    x = norm(hum) + 0.6 * norm(air) + 0.06 * tone
    return reverb(x, rng, t60=2.2, wet=0.3, damp=0.5)


@sound('gateway_open', 3.0, 'Magical gateway opening: rising shimmer, bell-like inharmonic partials, '
       'whoosh, low boom at the end.', fade_in=0.01, fade_out=0.25)
def gateway_open(rng, T, dur):
    t = timeline(T)
    n = len(t)
    tb = 2.3  # boom time
    shim = np.zeros(n)
    for b in [410, 523, 655, 787, 1046, 1310, 1572, 1970]:
        f = b * 2 ** (1.1 * np.clip(t / tb, 0, 1.0))
        trem = (0.5 + 0.5 * np.sin(phase(np.full(n, rng.uniform(8, 14)), rng.random() * TAU))) ** 2
        shim += np.sin(phase(f, rng.random() * TAU)) * trem
    shim *= contour(t, [(0, 0), (tb - 0.05, 1), (tb + 0.1, 0.25), (T, 0)])
    sparkle = pings(rng, t, poisson_times(rng, 0.1, tb, lambda c: 10 + 30 * c / tb, 40),
                    [2637, 3136, 3520, 4186, 5274, 6272], (0.03, 0.1))
    bells = np.zeros(n)
    ratios = [1, 2.0, 2.76, 4.07, 5.40, 6.9]
    bamps = [1, 0.5, 0.6, 0.3, 0.25, 0.12]
    btaus = [1.6, 1.0, 0.8, 0.5, 0.35, 0.25]
    for tk, f0 in [(0.2, 440), (0.7, 523.25), (1.2, 659.25), (1.65, 880), (2.3, 440)]:
        fr = [f0 * r for r in ratios] + [f0 * r * 1.003 for r in ratios[:3]]
        bells += partials(t, tk, fr, bamps + bamps[:3], btaus + btaus[:3], 0.002, rng)
    whoosh = tv_band(colored_noise(rng, n, -0.5), lambda tt: contour(tt, [(0, 300), (1.4, 400), (tb, 4000), (T, 1500)]), 0.6)
    whoosh *= contour(t, [(0, 0), (1.3, 0.1), (tb - 0.02, 1), (tb + 0.15, 0.2), (T, 0)])
    boom = drop_tone(t, tb, 72, 38, 0.15, 0.4, 0.004) \
        + 0.5 * lowpass(rng.standard_normal(n), 250) * hit_env(t, tb, 0.12, 0.003)
    x = 0.8 * norm(shim) + 0.2 * norm(sparkle) + 0.45 * norm(bells) + 0.45 * norm(whoosh) + 0.9 * norm(boom)
    return reverb(x, rng, t60=2.2, wet=0.35, damp=0.6, predelay=0.02)


@sound('realm_ambient', 12.0, 'Calm but eerie floating-sky drone (A minor pads with slow '
       'beating, distant wind, sparse twinkles).', loop=True, xfade=2.0)
def realm_ambient(rng, T, dur):
    # pad frequencies are multiples of 1/12 Hz, slow LFOs complete whole cycles in 12 s
    t = timeline(T)
    n = len(t)
    q = lambda f: round(f * 12) / 12
    pad = np.zeros(n)
    # A minor: A1, A2, C3, E3, A3, E4, C4; each voice = two oscillators 1/6 Hz apart (slow beating)
    for k, (f, a) in enumerate([(55, 0.5), (110, 1.0), (130.81, 0.8), (164.81, 0.8), (220, 0.6),
                                (329.63, 0.35), (261.63, 0.25)]):
        v = np.zeros(n)
        for det in (-1 / 12, 1 / 12):
            ph = TAU * (q(f) + det) * t + rng.random() * TAU
            v += np.sin(ph) + 0.25 * np.sin(2 * ph) + 0.1 * np.sin(3 * ph)
        swell = 0.65 + 0.35 * np.sin(TAU * t * (k % 3 + 1) / 12 + rng.random() * TAU)
        pad += a * v * swell
    pad = lowpass(pad, 1500)
    ghost = np.sin(TAU * q(659.25) * t + 2.0 * np.sin(TAU * t / 3)) \
        * (0.5 + 0.5 * np.sin(TAU * t / 6 - 1.0)) ** 3
    wind = stft_filter(colored_noise(rng, n, -0.5), lambda tt, f: g_band(
        f, 420 * 2 ** (0.8 * np.sin(TAU * tt / 12) + 0.4 * np.sin(TAU * tt / 4 + 1)), 0.9))
    wind *= 0.6 + 0.4 * (0.5 + 0.5 * np.sin(TAU * t / 6 + 0.7)) * (0.8 + 0.2 * smooth_noise(rng, n, 0.7))
    tw_t = np.sort(rng.uniform(0.5, T - 1.0, 9))
    tw = pings(rng, t, tw_t, [880, 1046.5, 1174.66, 1318.51, 1568, 1760], (0.5, 1.1))
    tw = reverb(tw, rng, t60=3.0, wet=1.2, damp=0.6, predelay=0.04)
    x = norm(pad) + 0.06 * ghost + 0.35 * norm(wind) + 0.25 * norm(tw)
    return reverb(x, rng, t60=3.0, wet=0.3, damp=0.5)


# --- egg / pet ----------------------------------------------------------------
@sound('egg_crack', 0.5, 'Crisp eggshell crack: sharp clicks and a small crunch.', fade_in=0.0005,
       fade_out=0.05)
def egg_crack(rng, T, dur):
    t = timeline(T)
    n = len(t)
    x = np.zeros(n)
    crack(rng, x, 0.01, 1.0, clicks=5, spread=0.06)
    crack(rng, x, 0.13, 0.5, clicks=3, spread=0.04, fmin=2500, fmax=8500)
    crunch = crackle(rng, n, 700 * contour(t, [(0, 0), (0.012, 1), (0.09, 0.4), (0.2, 0)], False),
                     1500, 7000, 0.0006, 2.0)
    knock = drop_tone(t, 0.01, 420, 300, 0.01, 0.015, 0.0005)
    x = sat(highpass(x, 500), 2.5) + 0.6 * norm(crunch) + 0.35 * knock
    return reverb(x, rng, t60=0.35, wet=0.08, damp=0.7, predelay=0.005)


@sound('egg_hatch', 1.6, 'Egg hatching: bigger burst of cracks and falling shell bits, then a tiny '
       'baby-dragon chirp.', fade_in=0.0005, fade_out=0.06)
def egg_hatch(rng, T, dur):
    t = timeline(T)
    n = len(t)
    x = np.zeros(n)
    for t0, a, c in [(0.03, 0.8, 7), (0.2, 0.7, 6), (0.36, 1.0, 9)]:
        crack(rng, x, t0, a, clicks=c, spread=0.08)
    x = highpass(x, 400)
    crunch = crackle(rng, n, 900 * contour(t, [(0, 0), (0.03, 0.6), (0.36, 1), (0.55, 0.1), (0.7, 0)], False),
                     1200, 7000, 0.0007, 2.0)
    bits_t = poisson_times(rng, 0.42, 1.0, lambda c: 30 * np.exp(-(c - 0.42) / 0.25), 30)
    bits = pings(rng, t, bits_t, np.linspace(3000, 8000, 11), (0.004, 0.012), ratio2=1.7)
    push = drop_tone(t, 0.36, 200, 140, 0.02, 0.05, 0.001)
    tc = 1.05
    f = contour(t, [(tc, 1300), (tc + 0.12, 1900), (tc + 0.22, 2300), (tc + 0.3, 1800), (tc + 0.42, 1700)])
    amp = contour(t, [(tc, 0), (tc + 0.02, 0.7), (tc + 0.2, 1.0), (tc + 0.3, 0.8), (tc + 0.42, 0)])
    idx = contour(t, [(tc, 1.6), (tc + 0.4, 0.7)])
    chirp = chirp_voice(rng, t, f, amp, 1.0, idx, 0.06)
    x = norm(x) + 0.45 * norm(crunch) + 0.25 * norm(bits) + 0.3 * push + 0.55 * norm(chirp)
    return reverb(x, rng, t60=0.5, wet=0.1, damp=0.6, predelay=0.006)


@sound('pet_chirp1', 0.5, 'Pet dragon chirp: bright upward glide with a downward flick, then a '
       'tiny "chip".', fade_in=0.002, fade_out=0.04)
def pet_chirp1(rng, T, dur):
    t = timeline(T)
    f = contour(t, [(0, 1100), (0.08, 1900), (0.16, 2300), (0.24, 2000), (0.3, 1500), (0.34, 2500),
                    (0.38, 2700), (0.43, 2200), (0.5, 2200)])
    f = f * (1 + 0.012 * np.sin(TAU * 11 * t))
    amp = contour(t, [(0, 0), (0.015, 0.8), (0.1, 1), (0.2, 0.75), (0.29, 0.25), (0.31, 0), (0.33, 0),
                      (0.35, 0.55), (0.4, 0.35), (0.44, 0), (0.5, 0)])
    y = chirp_voice(rng, t, f, amp, 1.0, contour(t, [(0, 2.0), (0.3, 0.8), (0.34, 1.4), (0.44, 0.8)]), 0.07)
    return reverb(y, rng, t60=0.4, wet=0.1, damp=0.6)


@sound('pet_chirp2', 0.5, 'Pet dragon chirp: quick warbling trill that falls in pitch.',
       fade_in=0.002, fade_out=0.04)
def pet_chirp2(rng, T, dur):
    t = timeline(T)
    trill = np.sin(phase(contour(t, [(0, 14), (0.45, 18)])))
    f = contour(t, [(0, 2000), (0.45, 1450)]) * (1 + 0.12 * np.tanh(3 * trill))
    amp = contour(t, [(0, 0), (0.02, 0.8), (0.3, 1), (0.42, 0.5), (0.47, 0), (0.5, 0)]) \
        * (0.6 + 0.4 * (0.5 + 0.5 * trill))
    y = chirp_voice(rng, t, f, amp, 2.0, 0.7, 0.05)
    return reverb(y, rng, t60=0.4, wet=0.1, damp=0.6)


@sound('pet_chirp3', 0.5, 'Pet dragon chirp: two-part "chir-rup?" with a slightly rough first note.',
       fade_in=0.002, fade_out=0.04)
def pet_chirp3(rng, T, dur):
    t = timeline(T)
    n = len(t)
    f = contour(t, [(0, 1900), (0.16, 1250), (0.2, 1150), (0.32, 1650), (0.45, 2300), (0.5, 2350)])
    amp = contour(t, [(0, 0), (0.015, 0.9), (0.12, 0.7), (0.16, 0), (0.21, 0), (0.24, 0.6), (0.4, 1.0),
                      (0.46, 0), (0.5, 0)])
    rough = np.where(t < 0.18, growl_am(rng, n, (42, 48), 0.35), 1.0)
    y = chirp_voice(rng, t, f, amp, 1.5, 0.9, 0.08, rough)
    return reverb(y, rng, t60=0.4, wet=0.1, damp=0.6)


@sound('pet_growl', 1.0, 'Small but fierce pet-dragon growl.', fade_in=0.005, fade_out=0.08)
def pet_growl(rng, T, dur):
    t = timeline(T)
    f0 = contour(t, [(0, 110), (0.3, 150), (0.7, 140), (1.0, 100)])
    amp = contour(t, [(0, 0), (0.08, 0.8), (0.3, 1.0), (0.75, 0.9), (0.95, 0.05), (1.0, 0)])
    F = [([(0, 700), (0.4, 900), (1, 650)], 250, 1.0),
         ([(0, 1400), (0.4, 1700), (1, 1300)], 300, 0.7),
         ([(0, 2600), (1, 2500)], 400, 0.4),
         ([(0, 4000), (1, 3800)], 600, 0.25)]
    v = voice(rng, t, f0, amp, F, fscale=1.15, growl=(32, 40), growl_depth=0.75, sub=0.5, noise=0.45,
              bright=(1500, 6000), drive=3.0, jitter=0.03, nfft=1024)
    return reverb(v, rng, t60=0.5, wet=0.1, damp=0.6)


# --- weapons ------------------------------------------------------------------
@sound('slash', 0.5, 'Sharp blade swish with a metallic ring.', fade_in=0.002, fade_out=0.05)
def slash(rng, T, dur):
    t = timeline(T)
    n = len(t)
    sw = tv_band(rng.standard_normal(n), lambda tt: contour(
        tt, [(0, 900), (0.06, 3500), (0.11, 6500), (0.2, 3000), (0.4, 1500)]), 0.6, 1024)
    env = contour(t, [(0, 0), (0.07, 0.4), (0.11, 1.0), (0.16, 0.45), (0.35, 0.04), (0.5, 0)])
    body = lowpass(colored_noise(rng, n, -0.5), 600) * env
    fr = [2217, 3341, 4630, 5891, 7432]
    ring = partials(t, 0.1, fr + [f * 1.004 for f in fr[:2]], [1, 0.7, 0.55, 0.4, 0.25, 0.7, 0.5],
                    [0.16, 0.13, 0.1, 0.08, 0.06, 0.16, 0.13], 0.004, rng)
    shing = highpass(rng.standard_normal(n), 6000) * hit_env(t, 0.1, 0.03, 0.002)
    x = norm(sw * env) + 0.3 * norm(body) + 0.3 * norm(ring) + 0.2 * norm(shing)
    return reverb(x, rng, t60=0.7, wet=0.12, damp=0.6)


@sound('quake', 1.6, 'Hammer slam with a clank, then a ground shockwave rumble.', fade_in=0.001,
       fade_out=0.15)
def quake(rng, T, dur):
    t = timeline(T)
    n = len(t)
    h = 0.03
    clank = partials(t, h, [410, 670, 1180, 1730, 2650], [1, 0.8, 0.6, 0.4, 0.3],
                     [0.12, 0.09, 0.07, 0.05, 0.04], 0.0005, rng)
    clank += 0.8 * lowpass(rng.standard_normal(n), 5000) * hit_env(t, h, 0.006, 0.0003)
    thud = sat(drop_tone(t, h, 100, 45, 0.08, 0.18, 0.002), 2.0)
    rumble = bandpass(colored_noise(rng, n, -1.0), 40, 200) * contour(
        t, [(0, 0), (h, 0), (h + 0.03, 0.6), (0.15, 1.0), (0.5, 0.45), (1.0, 0.15), (1.6, 0)])
    rumble *= 1 + 0.4 * np.sin(phase(9 + 2 * smooth_noise(rng, n, 2)))
    deep = np.sin(phase(np.full(n, 42.0))) * hit_env(t, h + 0.02, 0.6, 0.05)
    crumble = crackle(rng, n, 150 * hit_env(t, h + 0.05, 0.35, 0.03), 300, 3500, 0.003, 1.5)
    wave_ = tv_band(colored_noise(rng, n, -0.5), lambda tt: contour(tt, [(0, 800), (h, 800), (1.0, 200)]), 0.5)
    wave_ *= hit_env(t, h, 0.3, 0.02)
    slam = bandpass(rng.standard_normal(n), 150, 2000) * hit_env(t, h, 0.07, 0.001)
    x = 0.7 * norm(clank) + norm(thud) + 0.5 * norm(slam) + 0.7 * norm(rumble) + 0.35 * deep \
        + 0.5 * norm(crumble) + 0.45 * norm(wave_)
    return reverb(sat(x, 1.8), rng, t60=1.2, wet=0.18, damp=0.4)


@sound('spear_throw', 0.6, 'Fast throw whoosh with a rising whistle.', fade_in=0.003, fade_out=0.05)
def spear_throw(rng, T, dur):
    t = timeline(T)
    n = len(t)
    wh = tv_band(rng.standard_normal(n), lambda tt: contour(
        tt, [(0, 500), (0.12, 1400), (0.25, 3200), (0.45, 2200), (0.6, 1500)]), 0.5, 1024)
    wh *= contour(t, [(0, 0), (0.04, 0.4), (0.18, 1.0), (0.32, 0.45), (0.6, 0)])
    f = contour(t, [(0, 800), (0.3, 2100), (0.6, 2400)]) * (1 + 0.006 * np.sin(TAU * 30 * t))
    ph = phase(f)
    whistle = (np.sin(ph) + 0.2 * np.sin(2 * ph)) * contour(t, [(0, 0), (0.08, 0.2), (0.25, 0.6),
                                                                (0.4, 0.3), (0.6, 0)])
    thrust = lowpass(colored_noise(rng, n, -0.5), 500) * contour(t, [(0, 0), (0.05, 1), (0.25, 0)])
    x = norm(wh) + 0.25 * norm(whistle) + 0.3 * norm(thrust)
    return reverb(x, rng, t60=0.6, wet=0.1)


@sound('scythe_whirl', 1.0, 'Spinning scythe: rhythmic chain of whooshes.', fade_in=0.005, fade_out=0.08)
def scythe_whirl(rng, T, dur):
    t = timeline(T)
    n = len(t)
    ph = phase(contour(t, [(0, 6.5), (1.0, 9.0)]))
    pss = (0.5 + 0.5 * np.cos(ph)) ** 4
    env = contour(t, [(0, 0), (0.1, 0.7), (0.75, 1.0), (1.0, 0)])
    nz = rng.standard_normal(n)
    fc_t = 700 + 2500 * pss
    sw = stft_filter(nz, lambda tt, f: g_band(f, np.interp(tt, t, fc_t), 0.7), 1024, 128)
    low = lowpass(colored_noise(rng, n, -0.5), 500) * pss ** 0.5
    whine = np.sin(phase(1800 * (1 + 0.04 * np.sin(ph)))) * pss
    x = (norm(sw * (0.1 + pss)) + 0.35 * norm(low) + 0.05 * whine) * env
    return reverb(x, rng, t60=0.6, wet=0.1)


@sound('staff_cast', 1.0, 'Arcane spell cast: bright chimes with electric crackle and sparkles.',
       fade_in=0.002, fade_out=0.1)
def staff_cast(rng, T, dur):
    t = timeline(T)
    n = len(t)
    ratios = [1, 2.0, 2.76, 5.4]
    chime = np.zeros(n)
    for tk, f0 in [(0.03, 1318.5), (0.1, 1975.5)]:
        chime += partials(t, tk, [f0 * r for r in ratios] + [f0 * 1.004],
                          [1, 0.4, 0.5, 0.2, 0.7], [0.7, 0.45, 0.35, 0.2, 0.7], 0.001, rng)
    chime *= 1 + 0.15 * np.sin(TAU * 12 * t)
    rise = tv_band(rng.standard_normal(n), lambda tt: contour(tt, [(0, 2000), (0.06, 6000)]), 0.4) \
        * contour(t, [(0, 0), (0.05, 1), (0.09, 0), (1, 0)], False)
    crk = crackle(rng, n, 220 * hit_env(t, 0.03, 0.18, 0.005), 2500, 10000, 0.0005, 1.5)
    zaps = sum(zap(t, t0, rng.uniform(4000, 6000), 800, 0.008, 0.025) for t0 in (0.05, 0.13, 0.22))
    sp = pings(rng, t, poisson_times(rng, 0.1, 0.8, lambda c: 25 * np.exp(-(c - 0.1) / 0.3), 25),
               [3520, 4186, 4699, 5274, 6272, 7040, 8372], (0.02, 0.07))
    x = norm(chime) + 0.4 * norm(rise) + 0.35 * norm(crk) + 0.2 * norm(zaps) + 0.25 * norm(sp)
    return reverb(x, rng, t60=1.1, wet=0.3, damp=0.6)


@sound('glide_wind', 2.5, 'Rushing wind for gliding.', loop=True, xfade=0.4)
def glide_wind(rng, T, dur):
    # LFOs at 0.4/0.8/1.2/2.0 Hz complete whole cycles in 2.5 s
    t = timeline(T)
    n = len(t)
    nz = colored_noise(rng, n, -0.5) + 0.3 * rng.standard_normal(n)

    def g(tt, f):
        c1 = 900 * 2 ** (0.5 * np.sin(TAU * 0.4 * tt) + 0.2 * np.sin(TAU * 1.2 * tt + 1))
        c2 = 2400 * 2 ** (0.3 * np.sin(TAU * 0.8 * tt + 2))
        return g_band(f, c1, 1.0) + 0.9 * g_band(f, c2, 0.07) + 0.4 * g_lp(f, 180, 2)

    x = stft_filter(nz, g)
    x *= 0.75 + 0.18 * np.sin(TAU * 0.4 * t + 0.5) + 0.07 * np.sin(TAU * 2.0 * t) \
        + 0.06 * smooth_noise(rng, n, 12)
    return x


@sound('wing_boost', 0.7, 'Strong single wing beat followed by an air burst.', fade_in=0.005,
       fade_out=0.06)
def wing_boost(rng, T, dur):
    t = timeline(T)
    n = len(t)
    hb = 0.17
    down = tv_lowpass(colored_noise(rng, n, -0.5), lambda tt: contour(tt, [(0, 200), (0.12, 900), (hb, 1300), (0.7, 400)]))
    down *= contour(t, [(0, 0), (0.12, 0.6), (hb, 1.0), (0.3, 0.2), (0.7, 0)])
    thump = drop_tone(t, hb, 72, 40, 0.05, 0.1, 0.006) \
        + 0.5 * lowpass(rng.standard_normal(n), 250) * hit_env(t, hb, 0.06, 0.004)
    burst = tv_band(rng.standard_normal(n), lambda tt: contour(tt, [(0, 2500), (hb, 2500), (0.7, 1200)]), 1.0)
    burst *= hit_env(t, hb, 0.13, 0.005)
    gust = lowpass(colored_noise(rng, n, -0.5), 600) * hit_env(t, hb, 0.2, 0.01)
    x = norm(down) + 0.7 * norm(thump) + 0.6 * norm(burst) + 0.4 * norm(gust)
    return reverb(x, rng, t60=0.7, wet=0.1)


# ============================================================================= pipeline
def seed_for(name):
    return (BASE_SEED * 1000003 + zlib.crc32(name.encode())) & 0xFFFFFFFF


def fade(n, sec, rising):
    k = min(n, max(1, ns(sec)))
    r = 0.5 - 0.5 * np.cos(np.pi * np.arange(k) / k)
    return r if rising else r[::-1]


def finalize(x, spec):
    n = ns(spec['dur'])
    if spec['loop']:
        m = ns(spec['xfade'])
        assert len(x) >= n + m, 'loop render too short'
        x = highpass(x[:n + m], spec['hp'])
        a = np.sin(0.5 * np.pi * np.arange(m) / m)
        y = x[:n].copy()
        y[:m] = x[:m] * a + x[n:n + m] * np.cos(0.5 * np.pi * np.arange(m) / m)
    else:
        y = np.zeros(n)
        y[:min(n, len(x))] = x[:n]
        y = highpass(y, spec['hp'])
        y[:ns(spec['fade_in']) or 1] *= fade(n, spec['fade_in'], True)
        y[n - ns(spec['fade_out']):] *= fade(n, spec['fade_out'], False)
    assert np.all(np.isfinite(y)), spec['name']
    return y * (PEAK / max(float(np.max(np.abs(y))), 1e-9))


def render(spec):
    rng = np.random.default_rng(seed_for(spec['name']))
    T = spec['dur'] + (spec['xfade'] if spec['loop'] else 0.0)
    return finalize(spec['fn'](rng, T, spec['dur']), spec)


def encode(x, path):
    subprocess.run([FFMPEG, '-hide_banner', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1',
                    '-i', 'pipe:0', '-c:a', 'libvorbis', '-q:a', '4', '-map_metadata', '-1',
                    '-fflags', '+bitexact', '-flags:a', '+bitexact', path],
                   input=x.astype('<f4').tobytes(), check=True)


def seam_ratio(y):
    """Loop-point jump |y[0] - y[-1]| divided by the 99th percentile of the loop's own
    sample-to-sample steps. Below 1 the wrap is an ordinary step (no click)."""
    return abs(y[0] - y[-1]) / (float(np.percentile(np.abs(np.diff(y)), 99)) + 1e-12)


def check(spec, path):
    """ffprobe the stream, then fully decode it with ffmpeg. Returns (ok, info, samples).
    The stream length is taken from the Ogg granule position (ffprobe duration_ts), which is
    what game decoders play. ffmpeg's own vorbis decoder can be a few ms off at the end of very
    short single-page streams, so its sample count only has to be within the 5% tolerance, and
    the returned samples are fitted to the exact stream length (padded/trimmed at the end)."""
    pr = subprocess.run([FFPROBE, '-v', 'error', '-show_entries',
                         'stream=codec_name,sample_rate,channels,duration_ts:format=duration',
                         '-of', 'json', path], capture_output=True, text=True)
    info = {'probe_err': pr.stderr.strip()}
    try:
        j = json.loads(pr.stdout)
        st = j['streams'][0]
        info.update(codec=st.get('codec_name'), rate=int(st.get('sample_rate', 0)),
                    channels=int(st.get('channels', 0)), samples=int(st.get('duration_ts', 0)),
                    probe_dur=float(j['format']['duration']))
    except (KeyError, IndexError, ValueError, TypeError):
        info.update(codec=None, rate=0, channels=0, samples=0, probe_dur=0.0)
    dec = subprocess.run([FFMPEG, '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'],
                         capture_output=True)
    y = np.frombuffer(dec.stdout, '<f4').astype(np.float64)
    info['dec_err'] = dec.stderr.decode(errors='replace').strip()
    info['dec_dur'] = len(y) / SR
    info['stream_dur'] = info['samples'] / SR
    want = spec['dur']
    ok = (info['codec'] == 'vorbis' and info['rate'] == SR and info['channels'] == 1
          and not info['probe_err'] and not info['dec_err'] and dec.returncode == 0
          and all(abs(d - want) <= 0.05 * want for d in (info['probe_dur'], info['stream_dur'], info['dec_dur'])))
    n = info['samples'] or len(y)
    y = np.concatenate([y, np.zeros(max(0, n - len(y)))])[:n]
    info['peak_db'] = 20 * np.log10(max(float(np.max(np.abs(y))) if len(y) else 0, 1e-9))
    info['rms_db'] = 20 * np.log10(rms(y)) if len(y) else -999
    if spec['loop'] and len(y) > 2:
        info['seam'] = seam_ratio(y)
    return ok, info, y


def write_wav(path, y):
    pcm = (np.clip(y, -1, 1) * 32767).round().astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def write_readme():
    lines = ['Vorthanax sound effects',
             '=======================',
             'Original, procedurally synthesized sounds (numpy math only, no samples), generated by',
             'build/make_sounds.py with a fixed seed. Mono, 44.1 kHz, Ogg Vorbis (libvorbis q4),',
             'peak-normalized to -1 dBFS. [loop] files loop seamlessly (tail crossfaded into head).',
             'Regenerate with:  cd build && python3 make_sounds.py',
             '',
             '%-22s %8s  %s' % ('file', 'duration', 'description')]
    for s in SOUNDS:
        lines.append('%-22s %7.2fs  %s%s' % (s['name'] + '.ogg', s['dur'], '[loop] ' if s['loop'] else '',
                                            s['desc']))
    with open(os.path.join(OUT_DIR, 'README.txt'), 'w') as f:
        f.write('\n'.join(lines) + '\n')


def main(argv):
    names = [s['name'] for s in SOUNDS]
    unknown = [a for a in argv if a not in names]
    if unknown:
        sys.exit('unknown sound(s): %s\nknown: %s' % (', '.join(unknown), ', '.join(names)))
    todo = [s for s in SOUNDS if not argv or s['name'] in argv]
    os.makedirs(OUT_DIR, exist_ok=True)
    t_all = time.time()
    seam_src = {}
    for s in todo:
        t0 = time.time()
        x = render(s)
        if s['loop']:
            seam_src[s['name']] = seam_ratio(x)
        encode(x, os.path.join(OUT_DIR, s['name'] + '.ogg'))
        print('  rendered %-16s %5.2f s  (%.1f s)' % (s['name'], s['dur'], time.time() - t0), flush=True)
    write_readme()

    print('\nverify (ffprobe + full decode):')
    bad = []
    decoded = {}
    for s in todo:
        ok, info, y = check(s, os.path.join(OUT_DIR, s['name'] + '.ogg'))
        decoded[s['name']] = y
        extra = ('  loop seam %.2f x p99 step (pre-encode %.2f)%s'
                 % (info['seam'], seam_src[s['name']], ' WARNING: click?' if info['seam'] > 1 else '')) \
            if 'seam' in info else ''
        print('  %-4s %-20s %-6s %d Hz %d ch  %6.3f s (want %5.2f; ffmpeg decode %6.3f s)  '
              'peak %5.1f dBFS  rms %5.1f dBFS%s%s'
              % ('ok' if ok else 'FAIL', s['name'] + '.ogg', info['codec'], info['rate'], info['channels'],
                 info['stream_dur'], s['dur'], info['dec_dur'], info['peak_db'], info['rms_db'], extra,
                 ('  ' + info['probe_err'] + ' ' + info['dec_err']) if not ok else ''))
        if not ok:
            bad.append(s['name'])

    if not argv:
        os.makedirs(os.path.dirname(MONTAGE), exist_ok=True)
        parts, cues, pos = [], [], 0.0
        gap = np.zeros(ns(GAP))
        for s in SOUNDS:
            y = decoded[s['name']]
            if s['loop']:
                y = np.concatenate([y, y])  # play loops twice so the seam can be heard
            cues.append((pos, s['name'] + (' (x2 loop)' if s['loop'] else '')))
            parts += [y, gap]
            pos += (len(y) + len(gap)) / SR
        write_wav(MONTAGE, np.concatenate(parts[:-1]))
        print('\nmontage: %s (%.1f s)' % (MONTAGE, pos - GAP))
        for c, nm in cues:
            print('  %6.2f s  %s' % (c, nm))
    print('\n%d sound(s) in %.1f s; %s' % (len(todo), time.time() - t_all,
                                          'all checks passed' if not bad else 'FAILED: ' + ', '.join(bad)))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
