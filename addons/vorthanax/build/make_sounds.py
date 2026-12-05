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


# ============================================================================= Cinderwake & Skarnox
# Two more original kaiju, their realms and weapons. Cinderwake: a colossal ocean leviathan with
# steaming reef-rock vents and a cyan beam (whale-like moans, gravel, water, steam, sonar).
# Skarnox: an irradiated bipedal reptile with toxic-green crystals and a fission beam (grinding
# metal, geiger crackle, glassy crystal hum). New building blocks below: bubbles, steam, geiger
# ticks, metallic comb filtering, glassy crystal hum, bells and stick-slip creaks.

# --- building blocks: water, steam, radiation, metal, wood ----------------------
def bubbles(rng, n, times, f_lo, f_hi, q=(6, 20), xi=(0.1, 0.6), amp_pow=1.5, big=0.4):
    """Bubble blips at the given times: each a short sine whose pitch glides upward while it
    decays (the resonance of a bubble), log-uniform pitch in [f_lo, f_hi], ringing for about
    q / pi cycles. Bigger (lower) bubbles ring longer and, with big > 0, louder. Dense clouds of
    these are what makes noise sound like water."""
    y = np.zeros(n)
    for tk in times:
        f0 = f_lo * (f_hi / f_lo) ** rng.random()
        tau = rng.uniform(*q) / (np.pi * f0)
        d = np.arange(ns(5 * tau) + 2) / SR
        f = f0 * (1 + rng.uniform(*xi) * d / tau)
        seg = np.sin(TAU * np.cumsum(f) / SR + rng.random() * TAU) * np.exp(-d / tau) * np.clip(d / 0.0004, 0, 1)
        place(y, seg, tk, rng.random() ** amp_pow * (f_lo / f0) ** big)
    return y


def steam(rng, n, lo=2500, hi=12000, turb=0.5):
    """Pressurized steam hiss: bright band of noise with fast turbulent flutter (unit RMS)."""
    x = bandpass(rng.standard_normal(n), lo, hi)
    x = x * np.clip(1 + turb * smooth_noise(rng, n, 55) + 0.6 * turb * smooth_noise(rng, n, 11), 0.15, 3.0)
    return x / rms(x)


def geiger(rng, n, times, burst=0.3, tone=3300):
    """Geiger-counter ticks: the same dry little click every time (a noise spike plus a tiny
    speaker ring), sometimes doubled or tripled in a quick burst."""
    L = ns(0.008)
    d = np.arange(L) / SR
    tick = 0.8 * rng.standard_normal(L) * np.exp(-d / 0.0002) + np.sin(TAU * tone * d) * np.exp(-d / 0.0011) \
        + 0.45 * np.sin(TAU * 1.83 * tone * d) * np.exp(-d / 0.0006)
    y = np.zeros(n)
    for tk in times:
        a = rng.uniform(0.55, 1.0)
        place(y, tick, tk, a)
        if rng.random() < burst:
            for _ in range(rng.integers(1, 4)):
                tk += rng.uniform(0.003, 0.02)
                place(y, tick, tk, a * rng.uniform(0.5, 0.9))
    return highpass(y, 700)


def metal_comb(x, delay_fn, fb=0.6, nfft=2048):
    """Time-varying feedback-comb magnitude response (peaks at multiples of 1/delay, peak gain 1):
    a flanger-like metallic, grinding resonance. delay_fn(times) -> delay in seconds."""
    return stft_filter(x, lambda tt, f: (1 - fb) / np.abs(1 - fb * np.exp(-1j * TAU * f * delay_fn(tt))), nfft)


def glass_hum(rng, t, freqs, amps, trem_rate, drift=1.0):
    """Glassy crystal resonance: inharmonic sines, each with a slightly mistuned twin (slow beating)
    and its own shimmering tremolo. trem_rate and drift (pitch factor) may be per-sample arrays."""
    n = len(t)
    tr = np.broadcast_to(np.asarray(trem_rate, float), (n,))
    y = np.zeros(n)
    for f, a in zip(freqs, amps):
        trem = 0.55 + 0.45 * np.sin(phase(tr * rng.uniform(0.7, 1.3), rng.random() * TAU))
        y += a * trem * (np.sin(phase(f * drift * np.ones(n), rng.random() * TAU))
                         + 0.6 * np.sin(phase(f * 1.0021 * drift * np.ones(n), rng.random() * TAU)))
    return y


# (ratio to the prime, amplitude, decay relative to the hum): hum, prime, tierce, quint, nominal, ...
BELL_MODES = [(0.5, 0.8, 1.0), (1.0, 0.7, 0.8), (1.183, 0.75, 0.62), (1.506, 0.4, 0.5), (2.0, 1.0, 0.45),
              (2.514, 0.45, 0.3), (2.662, 0.4, 0.28), (3.011, 0.3, 0.24), (4.166, 0.25, 0.16),
              (5.433, 0.18, 0.11), (6.8, 0.12, 0.08), (8.3, 0.08, 0.06)]


def bell(rng, t, t0, f, decay=3.0, amp=1.0, wobble=0.0, wob_rate=0.7):
    """Cast-bronze bell toll with prime f: church-bell partials, each a slightly mistuned doublet
    (so it warbles). wobble (seconds) slowly time-warps the ring (a bell heard through moving water)."""
    d = np.maximum(t - t0, 0)
    dw = d - wobble * np.sin(TAU * wob_rate * d + rng.random() * TAU) if wobble else d
    y = np.zeros_like(t)
    for r, a, rd in BELL_MODES:
        for det, g in ((1.0, 1.0), (1 + rng.uniform(0.001, 0.003), 0.7)):
            y += a * g * np.exp(-d / (decay * rd)) * np.sin(TAU * f * r * det * dw + rng.random() * TAU)
    return amp * y * (t >= t0) * np.clip(d / 0.0015, 0, 1)


def creak(rng, t, t0, dur, rate_pts, res, amp=1.0):
    """Stick-slip creak (timber, taut rope, strained metal): a jittery impulse train whose rate
    follows rate_pts [(time after t0, Hz), ...], through resonances res [(fc, bandwidth), ...]."""
    n = len(t)
    d = np.clip(t - t0, 0, dur)
    on = (t >= t0) & (t < t0 + dur)
    r = contour(d, rate_pts) * np.clip(1 + 0.2 * smooth_noise(rng, n, 25), 0.3, 2) * on
    k = np.floor(np.cumsum(r) / SR)
    imp = (np.diff(k, prepend=k[0]) > 0) * np.sin(np.pi * d / dur) ** 0.7 * rng.uniform(0.4, 1.0, n)
    return amp * fft_filter(imp, lambda f: sum(g_res(f, fc, bw) for fc, bw in res) * g_hp(f, 120, 2))


def limit(x, ceil=0.8, win=0.003):
    """Peak limiter: gain = ceil / (running max of |x| over +-win), smoothed over the same span,
    so brief spikes (where the Vorbis encoder tends to overshoot) are tucked under `ceil` of the
    peak without saturating the rest. Returns the peak-normalized, limited signal."""
    x = norm(x)
    k = ns(win)
    pk = np.lib.stride_tricks.sliding_window_view(np.pad(np.abs(x), k, mode='edge'), 2 * k + 1).max(axis=1)
    w = np.hanning(2 * k + 3)[1:-1]
    return x * np.convolve(np.minimum(1.0, ceil / np.maximum(pk, 1e-9)), w / w.sum(), 'same')


def loop_crop(x, P, dur, search=0.01):
    """Loops here are rendered with P s of pre-roll (whole loop periods, so oscillators line up)
    so reverb tails and filters have settled. Drop it, starting up to `search` s earlier so the
    loop's wrap point (dur after the start) falls where the waveform is flattest."""
    i0, n = ns(P), ns(dur)
    s = i0 - np.arange(ns(search))
    return x[s[int(np.argmin(np.abs(x[s + n] - x[s + n - 1])))]:]


# --- Cinderwake: voice --------------------------------------------------------
CW_F = [([(0, 280), (0.6, 420), (1.5, 520), (2.5, 430), (3.4, 300)], 140, 1.0),  # 'oo' -> 'oh'
        ([(0, 620), (0.7, 820), (1.6, 900), (2.6, 760), (3.4, 560)], 200, 0.7),
        ([(0, 1500), (1.5, 1750), (3.4, 1400)], 320, 0.3),
        ([(0, 2500), (3.4, 2400)], 500, 0.15),
        ([(0, 120), (3.4, 120)], 160, 0.45)]  # chest / water-filled cavity


def gargle(rng, t, amp, rate=(8, 13), lo=90, hi=700):
    """Wet gargling throat: low noise chopped by a slow, irregular flutter."""
    n = len(t)
    return bandpass(colored_noise(rng, n, -0.8), lo, hi) * growl_am(rng, n, rate, 0.85, 3.0) * amp


@sound('cw_roar', 3.4, 'Cinderwake roar: deep whale-like moan over a gravelly 17-24 Hz throat growl, '
       'wet gargle and bubbles, steam hiss, huge dark reverb.', fade_out=0.25)
def cw_roar(rng, T, dur):
    t = timeline(T)
    n = len(t)
    amp = contour(t, [(0, 0), (0.12, 0.6), (0.45, 0.9), (1.3, 1.0), (2.2, 0.92), (2.8, 0.5), (3.15, 0.12),
                      (3.4, 0)])
    f0 = contour(t, [(0, 34), (0.4, 46), (1.1, 58), (1.8, 60), (2.5, 50), (3.4, 36)])
    am = growl_am(rng, n, (17, 24), 0.7, sharp=2.0)
    throat = voice(rng, t, f0, amp, CW_F, fscale=0.8, am=am, sub=0.6, noise=0.55, bright=(900, 4000),
                   drive=2.8, jitter=0.03, tilt=0.4)
    # the whale moan glides on its own, not locked to the throat
    mf = contour(t, [(0, 92), (0.35, 118), (0.9, 172), (1.6, 188), (2.3, 166), (2.9, 122), (3.4, 90)])
    mf = mf * (1 + 0.012 * np.sin(phase(contour(t, [(0, 3.5), (3.4, 5.0)]))))
    moan = voice(rng, t, mf, amp ** 1.2, CW_F, fscale=1.0, growl=(9, 13), growl_depth=0.15, sub=0.1,
                 noise=0.08, unison=3, detune=0.006, bright=(700, 2600), drive=1.4, jitter=0.008, flutter=0.02)
    ph = phase(mf)
    song = lowpass((np.sin(ph) + 0.45 * np.sin(2 * ph) + 0.2 * np.sin(3 * ph)) * amp ** 1.3, 900)
    garg = gargle(rng, t, amp)
    blub = bubbles(rng, n, poisson_times(rng, 0.05, T - 0.3, lambda c: 70 * np.interp(c, t, amp), 70),
                   90, 600, (4, 10), (0.3, 1.2))
    hiss = steam(rng, n) * contour(t, [(0, 0), (0.3, 0.3), (1.0, 0.9), (2.2, 1.0), (2.9, 0.4), (3.4, 0)])
    sub_l = lowpass(np.sin(phase(f0)) * am * amp, 140)
    x = 0.85 * norm(throat) + 0.95 * norm(moan) + 0.4 * norm(song) + 0.35 * norm(garg) + 0.3 * norm(blub) \
        + 0.16 * norm(hiss) + 0.45 * norm(sub_l)
    return reverb(sat(x, 1.6), rng, t60=3.4, wet=0.38, damp=0.35, predelay=0.04)


@sound('cw_growl', 1.6, 'Cinderwake growl: low rumbling 15-21 Hz growl with wet bubbling in the throat.',
       fade_out=0.12)
def cw_growl(rng, T, dur):
    t = timeline(T)
    n = len(t)
    f0 = contour(t, [(0, 38), (0.3, 47), (0.9, 50), (1.6, 40)])
    amp = contour(t, [(0, 0), (0.1, 0.7), (0.4, 1.0), (1.1, 0.85), (1.45, 0.2), (1.6, 0)])
    am = growl_am(rng, n, (15, 21), 0.75, sharp=2.2)
    F = [([(0, 300), (0.5, 400), (1.6, 320)], 150, 1.0),
         ([(0, 650), (0.6, 760), (1.6, 600)], 220, 0.6),
         ([(0, 1500), (1.6, 1400)], 350, 0.25),
         ([(0, 110), (1.6, 110)], 150, 0.5)]
    v = voice(rng, t, f0, amp, F, fscale=0.85, am=am, sub=0.7, noise=0.5, bright=(700, 3000), drive=3.0,
              jitter=0.03, tilt=0.2)
    v2 = voice(rng, t, 2.02 * f0, amp, F, growl=(15, 21), growl_depth=0.6, sub=0.3, noise=0.35,
               bright=(900, 3500), drive=2.0, tilt=0.3)
    garg = gargle(rng, t, amp, (7, 11), 80, 600)
    blub = bubbles(rng, n, poisson_times(rng, 0.05, T - 0.15, lambda c: 90 * np.interp(c, t, amp), 90),
                   80, 500, (4, 10), (0.3, 1.2))
    fizz = bubbles(rng, n, poisson_times(rng, 0.05, T - 0.1, lambda c: 160 * np.interp(c, t, amp) ** 2, 160),
                   400, 1800, (6, 15), (0.1, 0.5))
    sub_l = lowpass(np.sin(phase(f0)) * am * amp, 120)
    x = norm(v) + 0.4 * norm(v2) + 0.4 * norm(garg) + 0.45 * norm(blub) + 0.2 * norm(fizz) + 0.4 * norm(sub_l)
    return reverb(sat(x, 1.1), rng, t60=2.0, wet=0.25, damp=0.4, predelay=0.03)


@sound('cw_hurt', 0.8, 'Cinderwake hurt: short pained snarl with a whale-like yelp and a spit of steam.',
       fade_out=0.08)
def cw_hurt(rng, T, dur):
    t = timeline(T)
    n = len(t)
    f0 = contour(t, [(0, 70), (0.07, 150), (0.2, 165), (0.45, 110), (0.8, 70)])
    amp = contour(t, [(0, 0), (0.03, 0.9), (0.12, 1.0), (0.35, 0.7), (0.65, 0.15), (0.8, 0)])
    F = [([(0, 450), (0.15, 700), (0.8, 450)], 200, 1.0),
         ([(0, 900), (0.15, 1300), (0.8, 850)], 260, 0.75),
         ([(0, 2000), (0.8, 1900)], 360, 0.4),
         ([(0, 2900), (0.8, 2800)], 500, 0.25)]
    v = voice(rng, t, f0, amp, F, fscale=0.9, growl=(22, 30), growl_depth=0.65, sub=0.45, noise=0.45,
              bright=(1500, 6000), drive=2.6, jitter=0.04, tilt=0.6, nfft=1024)
    yf = contour(t, [(0, 240), (0.06, 390), (0.16, 410), (0.4, 300), (0.8, 220)])
    yelp = voice(rng, t, yf, amp ** 1.5, CW_F, fscale=1.3, growl=(10, 14), growl_depth=0.2, sub=0.05, noise=0.1,
                 unison=2, detune=0.008, bright=(1200, 4000), drive=1.5, nfft=1024)
    hiss = steam(rng, n, 3000, 11000) * hit_env(t, 0.02, 0.18, 0.01)
    blub = bubbles(rng, n, poisson_times(rng, 0.03, 0.5, lambda c: 120 + 0 * c, 120), 120, 700, (4, 10), (0.3, 1.0))
    sub_l = lowpass(np.sin(phase(0.5 * f0)) * amp, 140)
    x = norm(v) + 0.45 * norm(yelp) + 0.2 * norm(hiss) + 0.2 * norm(blub) + 0.35 * norm(sub_l)
    return reverb(sat(x, 1.5), rng, t60=1.8, wet=0.25, damp=0.4, predelay=0.02)


@sound('cw_bite', 0.6, 'Cinderwake bite: water-heavy whoosh into a massive tooth-on-tooth clack and thud.',
       fade_in=0.002, fade_out=0.06)
def cw_bite(rng, T, dur):
    t = timeline(T)
    n = len(t)
    tc = 0.16  # jaws meet
    env = contour(t, [(0, 0), (0.06, 0.25), (tc - 0.01, 1.0), (tc + 0.03, 0.15), (T, 0)])
    whoosh = tv_band(colored_noise(rng, n, -0.5), lambda tt: contour(tt, [(0, 250), (tc - 0.02, 1600), (T, 500)]),
                     0.7, 1024) * env
    gulp = lowpass(colored_noise(rng, n, -1.0), 300) * env
    clack = np.zeros(n)
    for dt, a in [(0.0, 1.0), (0.011, 0.55), (0.019, 0.3)]:  # rows of teeth meeting
        fr = [380, 610, 940, 1370, 2110, 3020]
        clack += a * partials(t, tc + dt, [f * rng.uniform(0.95, 1.05) for f in fr], [1, 0.8, 0.6, 0.45, 0.3, 0.2],
                              [0.05, 0.04, 0.03, 0.022, 0.015, 0.01], 0.0003, rng)
        clack += 1.2 * a * highpass(rng.standard_normal(n), 900) * hit_env(t, tc + dt, 0.004, 0.0002)
    thud = sat(drop_tone(t, tc, 140, 48, 0.03, 0.09, 0.001) + 0.4 * drop_tone(t, tc, 80, 38, 0.05, 0.15, 0.002), 2.0)
    crunch = crackle(rng, n, 1200 * hit_env(t, tc, 0.03, 0.001), 700, 6000, 0.0006, 1.5)
    slosh = bandpass(rng.standard_normal(n), 300, 2500) * hit_env(t, tc + 0.01, 0.06, 0.005)
    drips = bubbles(rng, n, poisson_times(rng, tc + 0.02, 0.5, lambda c: 300 * np.exp(-(c - tc) / 0.1), 300),
                    500, 3500, (5, 12), (0.1, 0.5))
    x = 0.5 * norm(whoosh) + 0.3 * norm(gulp) + norm(clack) + 0.85 * norm(thud) + 0.3 * norm(crunch) \
        + 0.25 * norm(slosh) + 0.2 * norm(drips)
    return reverb(sat(x, 1.8), rng, t60=1.3, wet=0.2, damp=0.4, predelay=0.015)


# --- Cinderwake: Cinder Lance beam ---------------------------------------------
@sound('cw_charge', 2.5, 'Cinder Lance charge-up: deep sonar pulses that speed up, rising crystalline hum, '
       'building electric crackle and steam hiss; cuts off at its peak.', fade_out=0.006)
def cw_charge(rng, T, dur):
    t = timeline(T)
    n = len(t)
    prog = np.clip(t / T, 0, 1)
    sonar = np.zeros(n)
    tk, iv = 0.04, 0.5
    while tk < T - 0.03:  # pulses ever closer together, rising in pitch
        p = tk / T
        f = 190 * 2 ** p
        tau = 0.4 - 0.32 * p
        a = 0.55 + 0.45 * p
        sonar += a * partials(t, tk, [f, 2.003 * f, 3.01 * f], [1, 0.25, 0.1], [tau, 0.5 * tau, 0.3 * tau], 0.004, rng)
        sonar += 0.8 * a * drop_tone(t, tk, 95, 45, 0.05, 0.5 * tau, 0.003)
        tk += iv
        iv = max(0.055, iv * 0.8)
    sonar = reverb(sonar, rng, t60=1.4, wet=0.5, damp=0.4, predelay=0.03)  # underwater echo
    rise = 2 ** (1.5 * prog ** 1.5)
    hum = np.zeros(n)
    for b, a in [(55, 1.0), (110.4, 0.6), (165.3, 0.35)]:
        hum += a * saw(b * rise * (1 + 0.002 * smooth_noise(rng, n, 3)), rng.random())
    hum = tv_lowpass(hum, lambda tt: 250 * 2 ** (3.5 * np.clip(tt / T, 0, 1)), 2) * (0.15 + 0.85 * prog ** 1.3)
    cryst = glass_hum(rng, t, [880, 1320.6, 1980, 2641, 3522, 4403], [1, 0.8, 0.6, 0.45, 0.3, 0.2],
                      3 + 25 * prog ** 2, rise ** 0.8) * prog ** 1.6
    hiss = steam(rng, n) * prog ** 2.2
    crk = crackle(rng, n, 4 + 500 * prog ** 2.5, 1500, 11000, 0.0005, 1.3)
    zaps = np.zeros(n)
    for t0 in poisson_times(rng, 1.3, T - 0.05, lambda c: 3 + 14 * ((c - 1.3) / (T - 1.3)) ** 2, 17):
        zaps += zap(t, t0, rng.uniform(4000, 7000), rng.uniform(300, 600), 0.015, rng.uniform(0.03, 0.07))
    rumb = bandpass(colored_noise(rng, n, -1.0), 30, 180) * prog ** 1.5
    x = 0.8 * norm(sonar) + norm(hum) + 0.45 * norm(cryst) + 0.3 * norm(hiss) + 0.3 * norm(crk) \
        + 0.2 * norm(zaps) + 0.4 * norm(rumb)
    return sat(x, 1.6)


@sound('cw_lance_fire', 0.9, 'Cinder Lance eruption: huge whoomp and air push, bright electric tearing '
       'burst, cyan ring and a steam blast as the beam ignites.', fade_in=0.001, fade_out=0.12)
def cw_lance_fire(rng, T, dur):
    t = timeline(T)
    n = len(t)
    h = 0.02
    whoomp = sat(drop_tone(t, h, 150, 32, 0.07, 0.35, 0.003) + 0.4 * drop_tone(t, h, 300, 64, 0.07, 0.25, 0.003), 2.2)
    push = tv_lowpass(colored_noise(rng, n, -1.0), lambda tt: contour(tt, [(0, 3000), (h + 0.05, 1500), (T, 200)])) \
        * hit_env(t, h, 0.22, 0.004)
    gate = (smooth_noise(rng, n, 240) > -0.3) * 1.0  # tearing: jagged on/off flutter
    tear = bandpass(rng.standard_normal(n), 1500, 9000) * gate * hit_env(t, h, 0.25, 0.002)
    zaps = sum(zap(t, h + 0.03 * k + rng.uniform(0, 0.01), rng.uniform(5000, 8000), rng.uniform(300, 700), 0.02,
                   rng.uniform(0.05, 0.12)) for k in range(5))
    crk = crackle(rng, n, 60 + 1500 * hit_env(t, h, 0.15, 0.002), 1500, 12000, 0.0005, 1.3)
    flash = partials(t, h, [1567, 2349, 3135, 3149, 4699], [1, 0.7, 0.5, 0.4, 0.3], [0.3, 0.25, 0.2, 0.2, 0.15],
                     0.002, rng) * (1 + 0.3 * np.sin(TAU * 31 * t))
    hiss = steam(rng, n, 2500, 12000, 0.7) * hit_env(t, h + 0.01, 0.35, 0.02)
    body = np.zeros(n)  # the beam's own roar starting under it
    for f, a in [(36.5, 1.0), (37, 0.7), (73, 0.6), (109.5, 0.3)]:
        body += a * saw(np.full(n, f), rng.random())
    body = lowpass(body, 700) * contour(t, [(0, 0), (h + 0.05, 0), (0.3, 1.0), (T, 0.8)])
    x = 0.85 * norm(whoomp) + 0.5 * norm(push) + 0.8 * norm(tear) + 0.45 * lowpass(norm(zaps), 9000) \
        + 0.5 * norm(crk) + 0.3 * norm(flash) + 0.3 * norm(hiss) + 0.35 * norm(body)
    return reverb(sat(x, 2.0), rng, t60=1.6, wet=0.25, damp=0.45, predelay=0.015)


@sound('cw_lance_loop', 2.0, 'Cinder Lance beam: deep throbbing 36.5/73 Hz hum, roaring noise, '
       'electric sizzle and boiling water.', loop=True, xfade=0.25)
def cw_lance_loop(rng, T, dur):
    # tones/LFOs are multiples of 0.5 Hz (whole cycles in 2.0 s); rendered with one extra loop
    # period of pre-roll so the reverb and filters have settled where the loop starts
    P = dur
    t = timeline(T + P)
    n = len(t)
    hum = np.zeros(n)
    for f, a in [(36.5, 1.0), (37.0, 0.7), (36.0, 0.7), (73.0, 0.7), (73.5, 0.5), (109.5, 0.35), (146.0, 0.25),
                 (219.0, 0.12)]:
        hum += a * saw(np.full(n, f), rng.random())
    throb = 0.45 + 0.55 * (0.5 + 0.5 * np.sin(TAU * 4 * t)) ** 1.5

    def wah(tt, f):
        c = 260 * 2 ** (1.3 * (0.5 + 0.5 * np.sin(TAU * 0.5 * tt + 0.3)))
        return g_lp(f, 900, 2) * (0.35 + g_res(f, c, 0.6 * c) + 0.5 * g_res(f, 2.7 * c, 1.2 * c))

    hum = stft_filter(hum, wah) * throb
    roar = bandpass(colored_noise(rng, n, -0.6), 120, 3500)
    roar *= np.clip(0.7 + 0.3 * smooth_noise(rng, n, 20) + 0.3 * smooth_noise(rng, n, 4), 0.1, 2) * (0.6 + 0.4 * throb)
    crk = crackle(rng, n, 260, 2500, 12000, 0.0004, 1.4)
    hiss = steam(rng, n, 5000, 13000, 0.8)
    boil = bubbles(rng, n, poisson_times(rng, 0, T + P, lambda c: 300 + 0 * c, 300), 300, 2200, (6, 16), (0.2, 0.8))
    blub = bubbles(rng, n, poisson_times(rng, 0, T + P, lambda c: 22 + 0 * c, 22), 70, 260, (4, 9), (0.4, 1.2), big=0.5)
    whine = np.sin(TAU * 2200 * t + 2.5 * np.sin(TAU * 6 * t)) * (0.6 + 0.4 * np.sin(TAU * t))
    sub_l = np.sin(TAU * 36.5 * t) * throb
    x = norm(hum) + 0.55 * norm(roar) + 0.18 * norm(crk) + 0.12 * norm(hiss) + 0.3 * norm(boil) \
        + 0.3 * norm(blub) + 0.035 * whine + 0.4 * sub_l
    x = sat(x * (1 + 0.15 * np.sin(TAU * 0.5 * t) + 0.08 * np.sin(TAU * 1.5 * t + 1)), 2.2)
    return loop_crop(reverb(x, rng, t60=0.9, wet=0.15, damp=0.5), P, dur)


# --- Cinderwake: body / sea ---------------------------------------------------
@sound('cw_vent', 1.4, 'Reef-vent geyser: pressurized steam blast with a whistle, water spray and '
       'patter, deep rumble.', fade_in=0.002, fade_out=0.15)
def cw_vent(rng, T, dur):
    t = timeline(T)
    n = len(t)
    h = 0.08
    build = steam(rng, n, 3000, 9000) * contour(t, [(0, 0), (h - 0.005, 0.35), (h + 0.005, 0), (T, 0)], smooth=False)
    env = contour(t, [(0, 0), (h, 0), (h + 0.015, 1.0), (0.35, 0.85), (0.8, 0.45), (T, 0)])
    blast = tv_band(rng.standard_normal(n), lambda tt: contour(tt, [(0, 5000), (h, 5000), (T, 2200)]), 1.3) * env
    blast *= np.clip(1 + 0.35 * smooth_noise(rng, n, 40), 0.2, 2)
    hiss = steam(rng, n, 2500, 13000, 0.6) * env
    pressure = bandpass(colored_noise(rng, n, -0.8), 100, 1200) * env ** 1.5
    whistle = tv_band(rng.standard_normal(n), lambda tt: 3100 * 2 ** (0.08 * np.sin(TAU * 7 * tt) - 0.15 * tt), 0.03)
    whistle *= env ** 2
    spray = bubbles(rng, n, poisson_times(rng, h + 0.05, T - 0.1, lambda c: 900 * np.exp(-(c - h) / 0.5), 900),
                    1500, 7000, (5, 12), (0.1, 0.4), big=0.2)
    patter = crackle(rng, n, 500 * hit_env(t, h + 0.15, 0.5, 0.1), 800, 7000, 0.0008, 1.5)
    rumble = bandpass(colored_noise(rng, n, -1.0), 30, 160) * hit_env(t, h, 0.6, 0.03)
    thump = drop_tone(t, h, 90, 40, 0.06, 0.2, 0.004)
    x = 0.25 * norm(build) + norm(blast) + 0.6 * norm(hiss) + 0.5 * norm(pressure) + 0.12 * norm(whistle) \
        + 0.3 * norm(spray) + 0.3 * norm(patter) + 0.5 * norm(rumble) + 0.5 * thump
    return reverb(sat(x, 1.6), rng, t60=1.4, wet=0.2, damp=0.4, predelay=0.02)


@sound('cw_wave', 2.8, 'Tidal crash: a building wave roar, an enormous crash and thump, then rushing '
       'foaming water and a deep rumble.', fade_in=0.02, fade_out=0.3)
def cw_wave(rng, T, dur):
    t = timeline(T)
    n = len(t)
    tc = 1.0
    body = tv_lowpass(colored_noise(rng, n, -0.6), lambda tt: contour(
        tt, [(0, 250), (tc - 0.05, 1800), (tc + 0.05, 7000), (1.8, 2500), (T, 900)]), 2)
    body *= contour(t, [(0, 0), (0.5, 0.25), (tc - 0.05, 0.6), (tc + 0.03, 1.0), (1.4, 0.75), (2.2, 0.35), (T, 0)])
    body *= np.clip(1 + 0.3 * smooth_noise(rng, n, 6), 0.2, 2)
    lip = tv_band(rng.standard_normal(n), lambda tt: contour(tt, [(0, 500), (tc, 2500), (T, 1500)]), 0.6) \
        * contour(t, [(0, 0), (0.6, 0.3), (tc, 0.8), (tc + 0.1, 0), (T, 0)])  # hiss of the curling lip
    crash = lowpass(rng.standard_normal(n), 9000) * hit_env(t, tc, 0.12, 0.004)
    thump = sat(drop_tone(t, tc, 80, 30, 0.12, 0.45, 0.006), 1.8)
    foam = bubbles(rng, n, poisson_times(rng, tc, T - 0.05, lambda c: 1500 * np.exp(-(c - tc) / 0.9), 1500),
                   500, 5000, (5, 14), (0.1, 0.5), big=0.3)
    gurgle = bubbles(rng, n, poisson_times(rng, tc + 0.1, T - 0.1, lambda c: 60 * np.exp(-(c - tc) / 1.0), 60),
                     90, 450, (4, 10), (0.3, 1.0))
    fizz = crackle(rng, n, 2500 * hit_env(t, tc + 0.1, 1.0, 0.2), 3000, 11000, 0.0004, 2.0)
    rumble = bandpass(colored_noise(rng, n, -1.0), 30, 180) \
        * contour(t, [(0, 0), (tc - 0.3, 0.4), (tc + 0.1, 1.0), (T, 0.1)])
    x = norm(body) + 0.3 * norm(lip) + 0.6 * norm(crash) + 0.7 * norm(thump) + 0.45 * norm(foam) \
        + 0.3 * norm(gurgle) + 0.15 * norm(fizz) + 0.55 * norm(rumble)
    return reverb(sat(x, 1.5), rng, t60=2.0, wet=0.25, damp=0.45, predelay=0.02)


@sound('cw_step', 1.0, 'Cinderwake footfall: heavy sub thud with a wet slap, splash, mud squelch and '
       'droplets.', fade_in=0.001, fade_out=0.12)
def cw_step(rng, T, dur):
    t = timeline(T)
    n = len(t)
    h = 0.02
    sub_l = sat(drop_tone(t, h, 70, 30, 0.12, 0.35, 0.004) + 0.3 * drop_tone(t, h, 140, 60, 0.1, 0.25, 0.004), 2.0)
    thud = bandpass(rng.standard_normal(n), 60, 900) * hit_env(t, h, 0.07, 0.002)
    slap = bandpass(rng.standard_normal(n), 400, 5000) * hit_env(t, h + 0.005, 0.05, 0.001)
    splash = tv_band(rng.standard_normal(n), lambda tt: contour(tt, [(0, 3500), (0.3, 2200), (T, 1500)]), 0.8) \
        * contour(t, [(0, 0), (h + 0.01, 0), (h + 0.04, 1.0), (0.25, 0.4), (0.7, 0), (T, 0)])
    drops = bubbles(rng, n, poisson_times(rng, h + 0.03, 0.8, lambda c: 500 * np.exp(-(c - h) / 0.18), 500),
                    900, 5000, (5, 12), (0.1, 0.5))
    squelch = tv_band(rng.standard_normal(n), lambda tt: contour(tt, [(0, 250), (h + 0.05, 300), (0.3, 900),
                                                                       (T, 700)]), 0.25)
    squelch *= contour(t, [(0, 0), (h + 0.04, 0), (0.1, 1), (0.28, 0.6), (0.4, 0), (T, 0)]) \
        * growl_am(rng, n, (25, 40), 0.8, 2.0)
    blubs = bubbles(rng, n, poisson_times(rng, h + 0.05, 0.5, lambda c: 80 * np.exp(-(c - h) / 0.15), 80),
                    120, 600, (4, 10), (0.4, 1.2))
    rumble = bandpass(colored_noise(rng, n, -1.0), 35, 150) * hit_env(t, h, 0.3, 0.02)
    x = norm(sub_l) + 0.7 * norm(thud) + 0.55 * norm(slap) + 0.6 * norm(splash) + 0.35 * norm(drops) \
        + 0.35 * norm(squelch) + 0.3 * norm(blubs) + 0.4 * norm(rumble)
    return reverb(sat(x, 1.3), rng, t60=1.2, wet=0.18, damp=0.4)


@sound('cw_emerge', 4.0, 'Cinderwake surfacing: rumbling, rising bubble swarm, the breach, a steaming '
       'blowhole exhale and a huge cascade of water pouring off.', fade_in=0.05, fade_out=0.35)
def cw_emerge(rng, T, dur):
    t = timeline(T)
    n = len(t)
    tb = 2.3  # breach
    rate = lambda c: np.where(c < tb, 20 + 400 * (c / tb) ** 2, 420 * np.exp(-(c - tb) / 0.4))
    rise = bubbles(rng, n, poisson_times(rng, 0.0, T - 0.1, rate, 420), 60, 700, (5, 14), (0.3, 1.0), big=0.5)
    rise = tv_lowpass(rise, lambda tt: contour(tt, [(0, 400), (tb, 3000), (T, 5000)]))  # muffled under water
    rumble = bandpass(colored_noise(rng, n, -1.0), 30, 250) \
        * contour(t, [(0, 0.15), (1.5, 0.6), (tb, 1.0), (tb + 0.5, 0.6), (T, 0.15)]) * (1 + 0.3 * np.sin(TAU * 7 * t))
    swell = tv_lowpass(colored_noise(rng, n, -0.8), lambda tt: contour(tt, [(0, 200), (tb, 1200), (T, 800)])) \
        * contour(t, [(0, 0), (tb - 0.2, 0.8), (tb, 1.0), (tb + 0.3, 0.3), (T, 0)])  # water mounding up
    burst = lowpass(rng.standard_normal(n), 8000) * hit_env(t, tb, 0.15, 0.01)
    whoomp = drop_tone(t, tb, 90, 35, 0.15, 0.4, 0.01)
    casc = contour(t, [(0, 0), (tb, 0), (tb + 0.12, 1.0), (3.0, 0.8), (T, 0.3)])
    fall = tv_band(colored_noise(rng, n, -0.4), lambda tt: contour(tt, [(0, 1500), (tb, 2500), (T, 1400)]), 1.2) * casc
    drops = bubbles(rng, n, poisson_times(rng, tb, T, lambda c: 2500 * np.interp(c, t, casc), 2500),
                    400, 4500, (5, 14), (0.1, 0.5), big=0.3)
    sheets = bandpass(colored_noise(rng, n, -0.8), 150, 1500) * casc * np.clip(1 + 0.35 * smooth_noise(rng, n, 9), 0.2, 2)
    plops = bubbles(rng, n, poisson_times(rng, tb + 0.1, T, lambda c: 40 * np.interp(c, t, casc), 40),
                    80, 400, (4, 10), (0.3, 1.0), big=0.5)
    ts = tb + 0.35  # blowhole / vents exhale
    spout = lowpass(colored_noise(rng, n, -0.5), 2500) * contour(t, [(0, 0), (ts, 0), (ts + 0.08, 1.0), (ts + 0.6, 0.5),
                                                                     (T, 0)])
    hiss = steam(rng, n) * contour(t, [(0, 0), (ts, 0), (ts + 0.1, 1.0), (T, 0.2)])
    x = 0.55 * norm(rise) + 0.6 * norm(rumble) + 0.35 * norm(swell) + 0.5 * norm(burst) + 0.6 * whoomp \
        + 0.7 * norm(fall) + 0.45 * norm(drops) + 0.6 * norm(sheets) + 0.3 * norm(plops) + 0.35 * norm(spout) \
        + 0.15 * norm(hiss)
    return reverb(sat(x, 1.5), rng, t60=2.5, wet=0.28, damp=0.45, predelay=0.03)


@sound('cw_death', 5.0, 'Cinderwake death: long mournful whale-like moan that weakens, wobbles and falls, '
       'gargling throat; the vents hiss and sputter out.', fade_out=0.4)
def cw_death(rng, T, dur):
    t = timeline(T)
    n = len(t)
    vib = contour(t, [(0, 0.008), (2, 0.02), (4, 0.045), (5, 0.06)]) * np.sin(phase(contour(t, [(0, 5), (5, 2.5)])))
    mf = contour(t, [(0, 140), (0.5, 185), (1.3, 175), (2.2, 150), (3.0, 118), (3.8, 88), (4.5, 66), (5, 58)]) * (1 + vib)
    wob = contour(t, [(0, 0), (1.5, 0.15), (3, 0.4), (5, 0.6)])
    amp = contour(t, [(0, 0), (0.15, 0.7), (0.6, 1.0), (1.6, 0.9), (2.4, 0.75), (3.2, 0.5), (3.9, 0.25), (4.4, 0.08),
                      (5, 0)])
    amp = amp * (1 - wob * (0.5 + 0.5 * np.sin(phase(contour(t, [(0, 3.5), (5, 2.0)])))))
    F = [([(0, 330), (1.0, 480), (3.0, 420), (5, 280)], 140, 1.0),
         ([(0, 700), (1.0, 880), (3.0, 720), (5, 520)], 200, 0.7),
         ([(0, 1600), (5, 1300)], 320, 0.3),
         ([(0, 2500), (5, 2300)], 500, 0.15),
         ([(0, 120), (5, 120)], 160, 0.45)]
    moan = voice(rng, t, mf, amp, F, growl=(9, 13), growl_depth=0.2, sub=0.15,
                 noise=contour(t, [(0, 0.1), (3, 0.3), (5, 0.55)]), unison=3, detune=0.006, bright=(700, 2600),
                 drive=1.5, jitter=0.01, flutter=0.02)
    ph = phase(mf)
    song = lowpass((np.sin(ph) + 0.45 * np.sin(2 * ph) + 0.2 * np.sin(3 * ph)) * amp ** 1.3, 900)
    tf = 0.36 * mf
    am = growl_am(rng, n, contour(t, [(0, 20), (2.5, 15), (5, 8)]), contour(t, [(0, 0.6), (5, 0.9)]), 2.0)
    throat = voice(rng, t, tf, amp, F, fscale=0.8, am=am, sub=0.6, noise=0.55, bright=(800, 3500), drive=2.6,
                   unison=1, tilt=0.3)
    garg = gargle(rng, t, amp * contour(t, [(0, 0.5), (3, 1.0), (5, 1.0)]), (6, 10))
    blub = bubbles(rng, n, poisson_times(rng, 2.0, T - 0.3, lambda c: 25 + 0 * c, 25), 70, 400, (4, 10), (0.3, 1.0))
    # vents hiss out: falling pressure, sputtering
    vent_env = contour(t, [(0, 0), (2.8, 0), (3.3, 1.0), (4.2, 0.5), (T, 0)])
    sput = np.clip(smooth_noise(rng, n, 9) + contour(t, [(0, 1.5), (3.5, 1.0), (5, -0.2)]),
                   0, 1)
    vent = tv_band(steam(rng, n, 1000, 13000, 0.6), lambda tt: contour(tt, [(0, 6000), (3.0, 6000), (T, 2200)]), 1.0)
    vent *= vent_env * sput
    sub_l = lowpass(np.sin(phase(tf)) * am * amp, 140)
    x = norm(moan) + 0.35 * norm(song) + 0.55 * norm(throat) + 0.3 * norm(garg) + 0.2 * norm(blub) \
        + 0.22 * norm(vent) + 0.35 * norm(sub_l)
    return reverb(sat(x, 1.4), rng, t60=3.2, wet=0.38, damp=0.35, predelay=0.04)


@sound('cw_bell', 3.5, 'Sunken bronze bell: low inharmonic bell toll heard through water (muffled, '
       'slowly warbling), long decay, a few released bubbles.', fade_in=0.001, fade_out=0.4)
def cw_bell(rng, T, dur):
    t = timeline(T)
    n = len(t)
    h = 0.02
    toll = bell(rng, t, h, 98.0, decay=4.5, wobble=0.0015, wob_rate=0.6)
    clang = partials(t, h, [1097, 1382, 1715, 2088, 2563], [1, 0.8, 0.6, 0.45, 0.3], [0.25, 0.18, 0.12, 0.09, 0.06],
                     0.001, rng)  # high strike modes
    strike = lowpass(rng.standard_normal(n), 4000) * hit_env(t, h, 0.008, 0.0005) \
        + drop_tone(t, h, 200, 90, 0.02, 0.05, 0.001)
    x = norm(toll) + 0.35 * norm(clang) + 0.3 * norm(strike)
    x = tv_lowpass(x, lambda tt: 1700 * 2 ** (0.3 * np.sin(TAU * 0.45 * tt + 0.5)), 2)  # through moving water
    x *= 1 + 0.08 * np.sin(TAU * 0.9 * t)
    blub = bubbles(rng, n, poisson_times(rng, h + 0.05, 1.8, lambda c: 25 * np.exp(-(c - h) / 0.6), 25),
                   150, 1000, (5, 12), (0.3, 1.0))
    murk = lowpass(colored_noise(rng, n, -1.0), 150) * contour(t, [(0, 0.3), (T, 0.3)])
    x = x + 0.12 * norm(blub) + 0.05 * norm(murk)
    return reverb(x, rng, t60=4.0, wet=0.45, damp=0.3, predelay=0.05)


# --- Skarnox: voice -----------------------------------------------------------
SK_F = [([(0, 420), (0.8, 600), (1.6, 760), (2.6, 820), (3.6, 520)], 200, 1.0),
        ([(0, 900), (0.8, 1150), (1.6, 1450), (2.6, 1550), (3.6, 1000)], 260, 0.8),
        ([(0, 2100), (1.6, 2500), (2.6, 2700), (3.6, 2200)], 300, 0.5),
        ([(0, 3000), (1.6, 3500), (2.6, 3900), (3.6, 3200)], 220, 0.45),  # screech resonance
        ([(0, 170), (3.6, 170)], 200, 0.35)]  # chest


@sound('sk_roar', 3.6, 'Skarnox roar: rough bellow rising into a grinding, ring-modulated metallic '
       'screech, with geiger crackle riding on it.', fade_out=0.2)
def sk_roar(rng, T, dur):
    t = timeline(T)
    n = len(t)
    f0 = contour(t, [(0, 55), (0.4, 72), (1.0, 88), (1.5, 120), (2.0, 175), (2.5, 205), (2.9, 190), (3.3, 140),
                     (3.6, 110)])
    amp = contour(t, [(0, 0), (0.08, 0.75), (0.5, 0.9), (1.2, 0.95), (1.8, 1.0), (2.7, 1.0), (3.1, 0.55), (3.4, 0.15),
                      (3.6, 0)])
    metal = contour(t, [(0, 0), (1.2, 0), (2.0, 0.8), (2.6, 1.0), (3.1, 0.6), (3.6, 0.3)])
    g_rate = contour(t, [(0, 24), (1.2, 30), (2.0, 52), (2.7, 64), (3.6, 40)]) * (1 + 0.15 * smooth_noise(rng, n, 6))
    am = growl_am(rng, n, g_rate, contour(t, [(0, 0.55), (2.2, 0.8), (3.6, 0.6)]), sharp=2.5)
    v = voice(rng, t, f0, amp, SK_F, fscale=0.9, am=am, sub=0.45, noise=0.4, bright=(1200, 7500), drive=3.0,
              jitter=0.03, tilt=0.6)
    v = metal_comb(v, lambda tt: contour(tt, [(0, 0.006), (3.6, 0.0025)]), 0.5)
    low = voice(rng, t, 0.5 * f0, amp * (1 - 0.5 * metal), SK_F, fscale=0.65, growl=(22, 30), growl_depth=0.7,
                sub=0.7, noise=0.5, bright=(600, 2500), drive=3.0, unison=1, tilt=0.3)
    ring = np.sin(phase(contour(t, [(0, 410), (3.6, 530)]))) + 0.6 * np.sin(phase(np.full(n, 977.0))) \
        + 0.4 * np.sin(phase(np.full(n, 1733.0)))
    grind = metal_comb(v * ring, lambda tt: 0.0021 + 0.0009 * np.sin(TAU * 0.7 * tt), 0.75)
    grind = metal_comb(grind, lambda tt: 0.00137 + 0.0004 * np.sin(TAU * 1.1 * tt + 1), 0.6)
    geig = geiger(rng, n, poisson_times(rng, 0.0, T - 0.05, lambda c: 8 + 140 * np.interp(c, t, amp) ** 2
                                        * (0.5 + np.interp(c, t, metal)), 220), burst=0.4)
    hiss = highpass(rng.standard_normal(n), 3500, 3) * amp ** 1.5 * metal
    sub_l = lowpass(np.sin(phase(0.5 * f0)) * am * amp, 150)
    x = norm(v) + 0.6 * metal * norm(grind) + 0.5 * norm(low) + 0.4 * norm(sub_l) + 0.2 * norm(geig) \
        + 0.12 * norm(hiss)
    return reverb(sat(x, 1.5), rng, t60=2.2, wet=0.28, damp=0.5, predelay=0.03)


@sound('sk_growl', 1.6, 'Skarnox growl: low grinding growl with metallic comb resonance, a few geiger '
       'ticks and a faint crystal hum.', fade_out=0.12)
def sk_growl(rng, T, dur):
    t = timeline(T)
    n = len(t)
    f0 = contour(t, [(0, 50), (0.4, 62), (1.0, 60), (1.6, 48)])
    amp = contour(t, [(0, 0), (0.08, 0.7), (0.4, 1.0), (1.1, 0.9), (1.45, 0.2), (1.6, 0)])
    am = growl_am(rng, n, (30, 40), 0.75, sharp=2.5)
    F = [([(0, 400), (0.6, 520), (1.6, 420)], 200, 1.0),
         ([(0, 850), (0.6, 1050), (1.6, 900)], 260, 0.7),
         ([(0, 2100), (1.6, 2000)], 300, 0.4),
         ([(0, 3100), (1.6, 3000)], 250, 0.3),
         ([(0, 160), (1.6, 160)], 200, 0.35)]
    v = voice(rng, t, f0, amp, F, fscale=0.85, am=am, sub=0.55, noise=0.45, bright=(1000, 5000), drive=3.0,
              jitter=0.03, tilt=0.4)
    v = metal_comb(v, lambda tt: 0.0042 + 0.0012 * np.sin(TAU * 0.9 * tt), 0.6)
    grind = metal_comb(v * np.sin(phase(np.full(n, 683.0))), lambda tt: 0.0019 + 0.0005 * np.sin(TAU * 1.3 * tt), 0.7)
    geig = geiger(rng, n, poisson_times(rng, 0.05, T - 0.05, lambda c: 6 + 25 * np.interp(c, t, amp), 31), burst=0.3)
    cryst = glass_hum(rng, t, [1245, 1871, 2639, 3302], [1, 0.7, 0.5, 0.3], 5.0) * amp
    sub_l = lowpass(np.sin(phase(f0)) * am * amp, 140)
    x = norm(v) + 0.3 * norm(grind) + 0.18 * norm(geig) + 0.06 * norm(cryst) + 0.45 * norm(sub_l)
    return reverb(sat(x, 1.5), rng, t60=1.6, wet=0.22, damp=0.5, predelay=0.02)


@sound('sk_hurt', 0.8, 'Skarnox hurt: short grinding screech-snarl with a crystal crack and a burst of '
       'geiger ticks.', fade_out=0.08)
def sk_hurt(rng, T, dur):
    t = timeline(T)
    n = len(t)
    f0 = contour(t, [(0, 100), (0.06, 210), (0.18, 245), (0.4, 170), (0.8, 110)])
    amp = contour(t, [(0, 0), (0.025, 0.9), (0.12, 1.0), (0.35, 0.7), (0.65, 0.12), (0.8, 0)])
    F = [([(0, 600), (0.15, 850), (0.8, 600)], 220, 1.0),
         ([(0, 1300), (0.15, 1600), (0.8, 1200)], 280, 0.8),
         ([(0, 2500), (0.8, 2400)], 320, 0.5),
         ([(0, 3600), (0.2, 4000), (0.8, 3500)], 200, 0.6)]
    v = voice(rng, t, f0, amp, F, growl=(45, 60), growl_depth=0.6, sub=0.35, noise=0.4, bright=(2000, 8000),
              drive=2.8, jitter=0.04, tilt=0.6, nfft=1024)
    grind = metal_comb(v * np.sin(phase(np.full(n, 911.0))), lambda tt: 0.0017 + 0.0004 * np.sin(TAU * 3 * tt), 0.7,
                       1024)
    x = np.zeros(n)
    crack(rng, x, 0.03, 1.0, clicks=4, spread=0.04, fmin=2500, fmax=8000)
    geig = geiger(rng, n, poisson_times(rng, 0.02, 0.5, lambda c: 160 * np.exp(-c / 0.2), 160), burst=0.3)
    sub_l = lowpass(np.sin(phase(0.5 * f0)) * amp, 160)
    x = norm(v) + 0.35 * norm(grind) + 0.25 * norm(x) + 0.2 * norm(geig) + 0.35 * norm(sub_l)
    return reverb(lowpass(sat(x, 1.5), 12000), rng, t60=1.5, wet=0.22, damp=0.5, predelay=0.02)


# --- Skarnox: fission beam ----------------------------------------------------
@sound('sk_charge', 2.6, 'Fission charge-up: accelerating geiger clicks, rising detuned saw hum with '
       'faster beating, swelling glassy crystal resonance; cuts off at its peak.', fade_out=0.006)
def sk_charge(rng, T, dur):
    t = timeline(T)
    n = len(t)
    prog = np.clip(t / T, 0, 1)
    geig = geiger(rng, n, poisson_times(rng, 0.0, T - 0.005, lambda c: 2 + 600 * (c / T) ** 3, 602), burst=0.2)
    rise = 2 ** (1.2 * prog ** 1.5)
    hum = np.zeros(n)
    for b, a in [(62, 1.0), (93, 0.6), (124, 0.5)]:
        for det in (-1, 0, 1):
            hum += a * saw(b * rise * (1 + det * 0.004 * (1 + 3 * prog)), rng.random())
    hum = tv_lowpass(hum, lambda tt: 300 * 2 ** (3.5 * np.clip(tt / T, 0, 1)), 2) * (0.2 + 0.8 * prog ** 1.2)
    cryst = glass_hum(rng, t, [1046, 1557, 2113, 2780, 3527, 4410], [1, 0.8, 0.6, 0.45, 0.3, 0.2],
                      4 + 10 * prog, 1 + 0.15 * prog) * prog ** 2
    riser = tv_band(rng.standard_normal(n), lambda tt: 800 * 2 ** (2.9 * np.clip(tt / T, 0, 1)), 0.5) * prog ** 2
    sub_l = np.sin(phase(31 * rise)) * prog
    x = norm(hum) + 0.35 * (0.4 + 0.6 * prog) * norm(geig) + 0.5 * norm(cryst) + 0.25 * norm(riser) + 0.3 * sub_l
    return sat(x, 1.6)


@sound('sk_breath_loop', 2.0, 'Skarnox fission beam: harsh buzzing 61.5 Hz roar with a snarling '
       'formant, radioactive crackle and geiger chatter, low throb, glassy whine.', loop=True, xfade=0.25)
def sk_breath_loop(rng, T, dur):
    # tones/LFOs are multiples of 0.5 Hz (whole cycles in 2.0 s); one loop period of pre-roll
    P = dur
    t = timeline(T + P)
    n = len(t)
    buzz = np.zeros(n)
    for f, a in [(61.5, 1.0), (62.0, 0.8), (61.0, 0.8), (92.5, 0.45), (123.0, 0.5)]:
        buzz += a * saw(np.full(n, f), rng.random())
    buzz = np.tanh(3.5 * norm(buzz))  # harsh, square-ish buzz
    buzz = buzz + 0.4 * buzz * np.sin(TAU * 30.5 * t)

    def snarl(tt, f):
        c = 700 * 2 ** (0.8 * (0.5 + 0.5 * np.sin(TAU * tt)))
        return 0.25 + g_res(f, c, 0.5 * c) + 0.6 * g_res(f, 2400, 700) + 0.3 * g_res(f, 4200, 900)

    buzz = stft_filter(buzz, snarl)
    roar = bandpass(rng.standard_normal(n), 250, 6000) * (0.4 + 0.6 * (0.5 + 0.5 * np.sin(TAU * 61.5 * t)) ** 3)
    roar *= np.clip(1 + 0.3 * smooth_noise(rng, n, 15), 0.2, 2)
    crk = crackle(rng, n, 400 * np.clip(0.6 + 0.4 * np.abs(smooth_noise(rng, n, 7)), 0, 2), 1500, 11000, 0.0006, 1.2)
    geig = geiger(rng, n, poisson_times(rng, 0, T + P, lambda c: 90 + 0 * c, 90), burst=0.35)
    throb = np.sin(TAU * 30.5 * t) * (0.6 + 0.4 * np.sin(TAU * 3 * t)) + 0.4 * np.sin(TAU * 61.5 * t)
    whine = (np.sin(TAU * 1846 * t + 1.5 * np.sin(TAU * 7 * t)) + 0.6 * np.sin(TAU * 2771.5 * t)) \
        * (0.6 + 0.4 * np.sin(TAU * 5 * t))
    x = norm(buzz) + 0.5 * norm(roar) + 0.25 * norm(crk) + 0.22 * norm(geig) + 0.45 * norm(throb) + 0.05 * norm(whine)
    x = sat(x * (1 + 0.1 * np.sin(TAU * 3 * t) + 0.06 * np.sin(TAU * 0.5 * t + 2)), 2.4)
    return loop_crop(reverb(x, rng, t60=0.8, wet=0.12, damp=0.5), P, dur)


# --- Skarnox: body ------------------------------------------------------------
@sound('sk_tail', 1.0, 'Skarnox tail swipe: huge heavy whoosh building to a sharp whip crack and '
       'impact.', fade_in=0.005, fade_out=0.12)
def sk_tail(rng, T, dur):
    t = timeline(T)
    n = len(t)
    tc = 0.62
    env = contour(t, [(0, 0), (0.2, 0.25), (0.45, 0.7), (tc - 0.01, 1.0), (tc + 0.05, 0.2), (T, 0)])
    whoosh = tv_band(colored_noise(rng, n, -0.5), lambda tt: contour(tt, [(0, 150), (0.45, 900), (tc, 2500),
                                                                           (T, 900)]), 0.8) * env
    heavy = lowpass(colored_noise(rng, n, -1.0), 400) * env ** 0.7 * (1 + 0.3 * np.sin(phase(contour(t, [(0, 4), (tc, 14)]))))
    snap = bandpass(rng.standard_normal(n), 1500, 9000) * hit_env(t, tc, 0.003, 0.0001)
    nwave = np.zeros(n)  # whip crack: a tiny N-shaped pressure wave
    L = ns(0.0016)
    place(nwave, np.concatenate([np.linspace(0, 1, L // 4), np.linspace(1, -1, L // 2), np.linspace(-1, 0, L // 4)]), tc)
    cr = np.zeros(n)
    crack(rng, cr, tc + 0.002, 1.0, clicks=5, spread=0.02, fmin=1500, fmax=6000)
    impact = bandpass(rng.standard_normal(n), 200, 3000) * hit_env(t, tc + 0.004, 0.04, 0.001) \
        + drop_tone(t, tc + 0.004, 220, 70, 0.03, 0.08, 0.001)
    x = norm(whoosh) + 0.65 * norm(heavy) + 0.45 * norm(snap) + 0.5 * nwave + 0.4 * norm(cr) + 0.6 * norm(impact)
    return limit(reverb(sat(x, 2.2), rng, t60=1.4, wet=0.25, damp=0.45, predelay=0.02), 0.8)


@sound('sk_pulse', 1.8, 'Nuclear pulse: short suck-in, huge 95->26 Hz bass boom and shockwave, crackling '
       'electric shimmer, geiger burst, falling debris.', fade_in=0.01, fade_out=0.25)
def sk_pulse(rng, T, dur):
    t = timeline(T)
    n = len(t)
    th = 0.12
    suck = tv_band(rng.standard_normal(n), lambda tt: contour(tt, [(0, 400), (th, 5000), (T, 5000)]), 0.5) \
        * contour(t, [(0, 0), (th - 0.01, 1), (th, 0), (T, 0)], smooth=False) ** 2
    boom = sat(drop_tone(t, th, 95, 26, 0.2, 0.7, 0.003) + 0.4 * drop_tone(t, th, 190, 52, 0.2, 0.45, 0.003), 2.4)
    blast = bandpass(colored_noise(rng, n, -1.0), 40, 1200) * hit_env(t, th, 0.45, 0.004) \
        + lowpass(rng.standard_normal(n), 8000) * hit_env(t, th, 0.05, 0.001)
    shock = tv_band(colored_noise(rng, n, -0.5), lambda tt: contour(tt, [(0, 3000), (th, 3000), (0.8, 300), (T, 250)]),
                    0.6) * hit_env(t, th, 0.35, 0.01)
    shim = glass_hum(rng, t, [2217, 2950, 3730, 4610, 5620], [1, 0.8, 0.6, 0.45, 0.3], 22.0) \
        * hit_env(t, th, 0.5, 0.01) * growl_am(rng, n, (40, 70), 0.6)
    crk = crackle(rng, n, 2000 * hit_env(t, th, 0.25, 0.002), 1500, 12000, 0.0005, 1.3)
    zaps = sum(zap(t, th + rng.uniform(0, 0.3), rng.uniform(4000, 7000), rng.uniform(300, 600), 0.02,
                   rng.uniform(0.04, 0.08)) for _ in range(6))
    geig = geiger(rng, n, poisson_times(rng, th, T - 0.1, lambda c: 300 * np.exp(-(c - th) / 0.4), 300), burst=0.3)
    debris = crackle(rng, n, 300 * hit_env(t, th + 0.1, 0.5, 0.05), 250, 3500, 0.003, 1.5) \
        + crackle(rng, n, 25 * hit_env(t, th + 0.12, 0.6, 0.05), 100, 900, 0.012, 1.0)
    bits = pings(rng, t, poisson_times(rng, th + 0.15, T - 0.2, lambda c: 30 * np.exp(-(c - th) / 0.5), 30),
                 np.linspace(2500, 7000, 13), (0.01, 0.04), ratio2=2.2)
    rumble = bandpass(colored_noise(rng, n, -1.0), 30, 160) * hit_env(t, th, 0.9, 0.03)
    rumble *= 1 + 0.35 * np.sin(phase(8 + 3 * smooth_noise(rng, n, 2)))
    hit = norm(boom) + 0.8 * norm(blast) + 0.4 * norm(shock) + 0.25 * norm(shim) + 0.3 * norm(crk) \
        + 0.2 * norm(zaps) + 0.2 * norm(geig) + 0.4 * norm(debris) + 0.12 * norm(bits) + 0.5 * norm(rumble)
    x = sat(hit, 1.8) + 0.3 * norm(suck)
    return reverb(x, rng, t60=2.2, wet=0.3, damp=0.4, predelay=0.02)


@sound('sk_stomp', 1.8, 'Skarnox stomp: claw scrape then a deep 52->24 Hz impact, crushing rock, '
       'rattling crystals and bouncing debris, long rolling rumble.', fade_in=0.001, fade_out=0.2)
def sk_stomp(rng, T, dur):
    t = timeline(T)
    n = len(t)
    hc, h = 0.0, 0.055  # claws, then the weight
    claw = bandpass(rng.standard_normal(n), 1800, 6500) * contour(t, [(0, 0), (hc + 0.003, 1), (h, 0.4), (h + 0.01, 0),
                                                                     (T, 0)]) * growl_am(rng, n, (120, 180), 0.8, 2.0)
    sub_l = sat(drop_tone(t, h, 52, 24, 0.3, 0.7, 0.004) + 0.35 * drop_tone(t, h, 104, 48, 0.3, 0.45, 0.004), 2.2)
    body = bandpass(colored_noise(rng, n, -0.5), 60, 700) * hit_env(t, h, 0.12, 0.002)
    crunch = crackle(rng, n, 1800 * hit_env(t, h, 0.08, 0.002), 300, 5000, 0.0015, 1.3)
    jingle = pings(rng, t, poisson_times(rng, h + 0.01, 0.9, lambda c: 60 * np.exp(-(c - h) / 0.25), 60),
                   [1567, 1864, 2217, 2637, 3136, 3729, 4435], (0.08, 0.25), ratio2=2.92)  # dorsal crystals
    rattle = np.zeros(n)  # rocks bouncing: impacts closing up like a dropped stone
    for _ in range(10):
        tk = h + rng.uniform(0.15, 0.6)
        gap = rng.uniform(0.08, 0.18)
        a = rng.uniform(0.4, 1.0)
        fr = rng.uniform(500, 2500) * np.array([1, 1.7, 2.9])
        while gap > 0.012 and tk < T - 0.1:
            rattle += a * partials(t, tk, fr, [1, 0.6, 0.3], [0.012, 0.008, 0.005], 0.0005, rng)
            rattle += 0.5 * a * bandpass(rng.standard_normal(n), 800, 6000) * hit_env(t, tk, 0.002, 0.0002)
            tk += gap
            gap *= rng.uniform(0.55, 0.75)
            a *= 0.75
    gravel = crackle(rng, n, 200 * hit_env(t, h + 0.08, 0.5, 0.05), 300, 4000, 0.003, 1.5)
    rumble = bandpass(colored_noise(rng, n, -1.0), 30, 140) * hit_env(t, h, 0.8, 0.03)
    rumble *= 1 + 0.4 * np.sin(phase(6 + 2 * smooth_noise(rng, n, 2)))
    x = 0.3 * norm(claw) + norm(sub_l) + 0.8 * norm(body) + 0.5 * norm(crunch) + 0.2 * norm(jingle) \
        + 0.35 * norm(rattle) + 0.35 * norm(gravel) + 0.5 * norm(rumble)
    return reverb(sat(x, 1.2), rng, t60=1.8, wet=0.25, damp=0.35, predelay=0.03)


@sound('sk_death', 5.5, 'Skarnox death: long dying bellow, grinding fading away; the crystals\' hum '
       'flickers, droops and cracks apart, geiger ticks dying out.', fade_out=0.4)
def sk_death(rng, T, dur):
    t = timeline(T)
    n = len(t)
    vib = contour(t, [(0, 0.005), (2, 0.02), (4, 0.05), (5.5, 0.07)]) * np.sin(phase(contour(t, [(0, 5.5), (5.5, 2.5)])))
    f0 = contour(t, [(0, 70), (0.5, 100), (1.3, 118), (2.0, 105), (2.9, 80), (3.8, 58), (4.6, 44), (5.5, 36)]) * (1 + vib)
    wob = contour(t, [(0, 0), (1.5, 0.15), (3, 0.4), (5.5, 0.6)])
    amp = contour(t, [(0, 0), (0.1, 0.8), (0.6, 1.0), (1.5, 0.95), (2.3, 0.75), (3.0, 0.6), (3.8, 0.35), (4.6, 0.1),
                      (5.5, 0)])
    amp = amp * (1 - wob * (0.5 + 0.5 * np.sin(phase(contour(t, [(0, 4), (5.5, 2)])))))
    F = [([(0, 520), (1.2, 700), (3.0, 560), (5.5, 380)], 200, 1.0),
         ([(0, 1100), (1.2, 1350), (3.0, 1000), (5.5, 750)], 260, 0.75),
         ([(0, 2300), (5.5, 1900)], 320, 0.45),
         ([(0, 3500), (1.2, 3800), (5.5, 3000)], 220, 0.4),
         ([(0, 160), (5.5, 160)], 200, 0.35)]
    am = growl_am(rng, n, contour(t, [(0, 34), (2.5, 26), (4, 17), (5.5, 11)]), contour(t, [(0, 0.5), (5.5, 0.85)]), 2.2)
    v = voice(rng, t, f0, amp, F, fscale=0.9, am=am, sub=0.45, noise=contour(t, [(0, 0.35), (5.5, 0.7)]),
              bright=(1100, 6000), drive=2.4, tilt=0.6)
    v = metal_comb(v, lambda tt: contour(tt, [(0, 0.003), (5.5, 0.008)]), 0.45)
    low = voice(rng, t, 0.5 * f0, amp, F, fscale=0.62, am=am, sub=0.6, noise=0.5, bright=(500, 2200), drive=2.5,
                unison=1, tilt=0.3)
    grind = metal_comb(v * np.sin(phase(contour(t, [(0, 620), (5.5, 380)]))), lambda tt: 0.0021, 0.7) \
        * contour(t, [(0, 0.6), (1.5, 1.0), (3.5, 0.3), (5.5, 0)])
    # crystal hum: flickering, drooping, fading
    flick = np.clip(smooth_noise(rng, n, 14) + contour(t, [(0, 2.0), (2.0, 1.2), (4.0, 0.3), (5.5, -0.5)]), 0, 1)
    cryst = glass_hum(rng, t, [1046, 1557, 2113, 2780, 3527], [1, 0.8, 0.6, 0.45, 0.3],
                      contour(t, [(0, 6), (5.5, 2)]), contour(t, [(0, 1.0), (2.0, 1.0), (5.5, 0.94)]))
    cryst *= flick * contour(t, [(0, 0.5), (1.0, 1.0), (3.0, 0.7), (4.8, 0.2), (5.5, 0)])
    cracks = np.zeros(n)
    for tk in poisson_times(rng, 2.0, 5.0, lambda c: 1.5 + 2.5 * np.exp(-((c - 4.0) / 0.8) ** 2), 4):
        crack(rng, cracks, tk, rng.uniform(0.3, 0.8), clicks=int(rng.integers(3, 7)), spread=0.05, fmin=2000, fmax=8000)
    crack(rng, cracks, 4.3, 1.0, clicks=9, spread=0.12, fmin=1500, fmax=7000)  # the big one
    shards = pings(rng, t, poisson_times(rng, 4.35, 5.2, lambda c: 30 * np.exp(-(c - 4.35) / 0.3), 30),
                   np.linspace(2500, 8000, 12), (0.03, 0.12), ratio2=2.4)
    geig = geiger(rng, n, poisson_times(rng, 0.0, T - 0.2, lambda c: 2 + 100 * np.exp(-c / 1.8), 102), burst=0.3)
    sub_l = lowpass(np.sin(phase(0.5 * f0)) * am * amp, 160)
    x = norm(v) + 0.5 * norm(low) + 0.25 * norm(grind) + 0.1 * norm(cryst) + 0.35 * norm(cracks) \
        + 0.12 * norm(shards) + 0.12 * norm(geig) + 0.4 * norm(sub_l)
    return reverb(sat(x, 1.4), rng, t60=3.0, wet=0.35, damp=0.4, predelay=0.03)


# --- Pyrathrax, the Caldera Hydra ------------------------------------------------
PY_F = [([(0, 430), (0.8, 640), (2.0, 600), (3.4, 420)], 240, 1.0),
        ([(0, 900), (0.8, 1250), (3.4, 880)], 320, 0.75),
        ([(0, 2000), (3.4, 1900)], 420, 0.45),
        ([(0, 3000), (3.4, 2900)], 600, 0.3),
        ([(0, 150), (3.4, 150)], 200, 0.4)]


def lava_bubbles(rng, n, T, rate_fn, rmax, lo=60, hi=420):
    """thick molten rock bubbling: big, slow, low bubbles with a pop of crackle on each"""
    times = poisson_times(rng, 0.0, T - 0.05, rate_fn, rmax)
    b = bubbles(rng, n, times, lo, hi, q=(3, 8), xi=(0.2, 0.9), amp_pow=1.2, big=0.6)
    pop = crackle(rng, n, 0.6 * rmax, 400, 3500, 0.002, 1.2)
    return b + 0.2 * pop


@sound('py_roar', 3.4, 'Pyrathrax roar: three throats bellowing a beat apart (low, mid, high) over a molten '
       'gargle, lava bubbling and fire crackle, a heat-shimmer hiss on the tail.', fade_out=0.25)
def py_roar(rng, T, dur):
    t = timeline(T)
    n = len(t)
    x = np.zeros(n)
    for k, (t0, f_lo, f_hi, g) in enumerate([(0.0, 44, 82, 1.0), (0.16, 60, 108, 0.7), (0.32, 78, 140, 0.55)]):
        tt = np.clip(t - t0, 0, None)
        f0 = contour(tt, [(0, f_lo), (0.5, f_lo * 1.4), (1.2, f_hi), (2.0, f_hi * 0.9), (2.8, f_lo)])
        amp = contour(t, [(0, 0), (t0 + 0.06, 0.8), (t0 + 0.5, 0.95), (t0 + 1.6, 1.0), (2.6, 0.6), (3.1, 0.12), (3.4, 0)])
        am = growl_am(rng, n, (24 + 4 * k, 32 + 5 * k), 0.7, sharp=2.2)
        v = voice(rng, t, f0, amp, PY_F, fscale=0.8 + 0.12 * k, am=am, sub=0.5, noise=0.55, bright=(1200, 6000),
                  drive=2.8, jitter=0.03, tilt=0.5)
        x += g * norm(v)
    amp = contour(t, [(0, 0), (0.1, 0.8), (1.6, 1.0), (2.8, 0.4), (3.4, 0)])
    garg = gargle(rng, t, amp, (7, 12), 70, 600)
    bub = lava_bubbles(rng, n, T, lambda c: 6 + 30 * np.interp(c, t, amp), 36)
    crk = crackle(rng, n, 20 + 140 * amp ** 2, 900, 9000, 0.0008)
    hiss = steam(rng, n, 3000, 11000, 0.6) * contour(t, [(0, 0), (1.8, 0.2), (2.6, 0.7), (3.4, 0)])
    sub_l = lowpass(np.sin(phase(contour(t, [(0, 30), (1.2, 44), (3.4, 28)]))) * amp, 140)
    x = norm(x) + 0.35 * norm(garg) + 0.25 * norm(bub) + 0.3 * norm(crk) + 0.12 * hiss + 0.45 * norm(sub_l)
    x = x + 0.25 * x * x
    return reverb(sat(highpass(x, 25), 1.8), rng, t60=2.2, wet=0.28, damp=0.45, predelay=0.03)


@sound('py_growl', 1.6, 'Pyrathrax growl: low bubbling throat rumble, gargling magma and spitting pops.', fade_out=0.12)
def py_growl(rng, T, dur):
    t = timeline(T)
    n = len(t)
    f0 = contour(t, [(0, 42), (0.4, 55), (1.0, 52), (1.6, 40)])
    amp = contour(t, [(0, 0), (0.08, 0.7), (0.4, 1.0), (1.1, 0.9), (1.45, 0.2), (1.6, 0)])
    am = growl_am(rng, n, (26, 36), 0.75, sharp=2.5)
    v = voice(rng, t, f0, amp, PY_F, fscale=0.75, am=am, sub=0.6, noise=0.5, bright=(900, 4500), drive=3.0, tilt=0.3)
    garg = gargle(rng, t, amp, (8, 13), 70, 650)
    bub = lava_bubbles(rng, n, T, lambda c: 10 + 20 * np.interp(c, t, amp), 30)
    sub_l = lowpass(np.sin(phase(f0)) * am * amp, 140)
    x = norm(v) + 0.45 * norm(garg) + 0.3 * norm(bub) + 0.4 * norm(sub_l)
    return reverb(sat(x, 1.5), rng, t60=1.5, wet=0.2, damp=0.5, predelay=0.02)


@sound('py_hurt', 0.8, 'Pyrathrax hurt: short raw snarl from one throat, a crack of cooling crust and a hiss.',
       fade_out=0.1)
def py_hurt(rng, T, dur):
    t = timeline(T)
    n = len(t)
    f0 = contour(t, [(0, 90), (0.12, 150), (0.4, 120), (0.8, 70)])
    amp = contour(t, [(0, 0), (0.02, 1.0), (0.3, 0.8), (0.65, 0.2), (0.8, 0)])
    v = voice(rng, t, f0, amp, PY_F, fscale=1.05, growl=(34, 46), growl_depth=0.7, sub=0.4, noise=0.6,
              bright=(1500, 7000), drive=3.0, jitter=0.04, tilt=0.6)
    cr = np.zeros(n)
    crack(rng, cr, 0.03, 1.0, clicks=6, spread=0.04, fmin=1500, fmax=7000)
    hiss = steam(rng, n, 3500, 11000, 0.7) * contour(t, [(0, 0), (0.1, 0.6), (0.8, 0)])
    x = norm(v) + 0.4 * norm(cr) + 0.12 * hiss
    return reverb(sat(x, 1.4), rng, t60=1.2, wet=0.18, damp=0.5)


@sound('py_charge', 2.4, 'Magma climbing the neck: slow lava bubbling that speeds up and rises in pitch, a '
       'swelling furnace rumble and a hiss that sharpens to the release.', fade_out=0.05)
def py_charge(rng, T, dur):
    t = timeline(T)
    n = len(t)
    k = contour(t, [(0, 0), (2.4, 1)])
    bub = lava_bubbles(rng, n, T, lambda c: 6 + 60 * (c / T) ** 1.5, 66, 70, 520)
    hum_f = contour(t, [(0, 38), (2.4, 92)])
    hum = sat(np.sin(phase(hum_f)) + 0.5 * np.sin(phase(2.01 * hum_f)) + 0.25 * np.sin(phase(3.02 * hum_f)), 1.6)
    hum *= k ** 1.2
    roar = bandpass(colored_noise(rng, n, -1.0), 60, 900) * (0.2 + k) * np.abs(0.6 + 0.5 * smooth_noise(rng, n, 9))
    hiss = steam(rng, n, 2500, 10000, 0.5) * k ** 2.5
    x = 0.6 * norm(bub) + 0.6 * norm(hum) + 0.5 * norm(roar) + 0.18 * hiss
    return reverb(sat(x, 1.4), rng, t60=1.4, wet=0.2, damp=0.45)


@sound('py_breath_loop', 2.0, 'Molten breath: a roaring jet of liquid fire - deep flame rumble, sputtering '
       'flutter, dense crackle and spatter.', loop=True, xfade=0.5)
def py_breath_loop(rng, T, dur):
    t = timeline(T)
    n = len(t)
    flame = bandpass(colored_noise(rng, n, -1.0), 50, 1500)
    flame *= 0.75 + 0.35 * np.abs(smooth_noise(rng, n, 18)) + 0.2 * np.sin(phase(np.full(n, 11.0)))
    jet = bandpass(rng.standard_normal(n), 600, 4500) * (0.6 + 0.4 * smooth_noise(rng, n, 30))
    crk = crackle(rng, n, 220, 800, 9000, 0.0008)
    spat = lava_bubbles(rng, n, T, lambda c: 24, 24, 90, 600)
    sub_l = lowpass(rng.standard_normal(n), 90) * 3
    x = norm(flame) + 0.35 * norm(jet) + 0.35 * norm(crk) + 0.2 * norm(spat) + 0.5 * norm(sub_l)
    return sat(x, 1.6)


@sound('py_spit', 0.9, 'Magma bomb spat out: a thick wet gloop, a coughing burst of flame and a rising whoosh.',
       fade_in=0.002, fade_out=0.1)
def py_spit(rng, T, dur):
    t = timeline(T)
    n = len(t)
    gloop = drop_tone(t, 0.02, 160, 60, 0.12, 0.18, 0.004) + 0.5 * drop_tone(t, 0.05, 260, 110, 0.1, 0.12, 0.003)
    cough = bandpass(colored_noise(rng, n, -0.8), 80, 1600) * hit_env(t, 0.02, 0.18, 0.004)
    whoosh = tv_band(rng.standard_normal(n), lambda tt: contour(tt, [(0, 500), (0.4, 1800), (0.9, 3000)]), 1.0) \
        * contour(t, [(0, 0), (0.08, 0.3), (0.35, 1.0), (0.9, 0)])
    crk = crackle(rng, n, 300 * hit_env(t, 0.02, 0.3, 0.002), 900, 8000, 0.001)
    x = norm(gloop) + 0.8 * norm(cough) + 0.5 * norm(whoosh) + 0.35 * norm(crk)
    return reverb(sat(x, 1.5), rng, t60=1.0, wet=0.15, damp=0.5)


@sound('py_impact', 1.4, 'Molten rock landing: a heavy splattering thump, sizzling spray and crackling '
       'cinders, rolling rumble.', fade_in=0.001, fade_out=0.15)
def py_impact(rng, T, dur):
    t = timeline(T)
    n = len(t)
    h = 0.01
    boom = sat(drop_tone(t, h, 70, 28, 0.25, 0.5, 0.003) + 0.4 * drop_tone(t, h, 140, 56, 0.2, 0.3, 0.003), 2.0)
    splat = bandpass(colored_noise(rng, n, -0.4), 150, 3000) * hit_env(t, h, 0.09, 0.001)
    sizzle = steam(rng, n, 3000, 12000, 0.8) * hit_env(t, h + 0.03, 0.5, 0.02)
    crk = crackle(rng, n, 900 * hit_env(t, h, 0.3, 0.002), 700, 8000, 0.001, 1.3)
    bub = lava_bubbles(rng, n, T, lambda c: 40 * np.exp(-c / 0.4), 40, 80, 500)
    rumble = bandpass(colored_noise(rng, n, -1.0), 30, 140) * hit_env(t, h, 0.6, 0.02)
    x = norm(boom) + 0.7 * norm(splat) + 0.15 * sizzle + 0.4 * norm(crk) + 0.25 * norm(bub) + 0.5 * norm(rumble)
    return reverb(sat(x, 1.3), rng, t60=1.6, wet=0.22, damp=0.4, predelay=0.02)


@sound('py_geyser', 2.0, 'Lava geyser: a deep gulp under the ground, then a roaring blast of molten rock '
       'shooting up, spattering and hissing as it falls back.', fade_in=0.002, fade_out=0.25)
def py_geyser(rng, T, dur):
    t = timeline(T)
    n = len(t)
    h = 0.18
    gulp = drop_tone(t, 0.0, 70, 40, 0.15, 0.2, 0.02)
    blast = sat(drop_tone(t, h, 90, 32, 0.2, 0.4, 0.003), 2.4)
    roar = bandpass(colored_noise(rng, n, -0.9), 60, 2500) * contour(t, [(0, 0), (h, 0), (h + 0.03, 1.0), (0.9, 0.8),
                                                                       (1.6, 0.3), (2.0, 0)])
    roar *= 0.8 + 0.3 * np.abs(smooth_noise(rng, n, 16))
    crk = crackle(rng, n, 400 * contour(t, [(0, 0), (h, 1), (1.2, 0.4), (2.0, 0)]), 800, 9000, 0.0009)
    hiss = steam(rng, n, 3000, 12000, 0.7) * contour(t, [(0, 0), (0.6, 0.3), (1.4, 0.8), (2.0, 0)])
    spat = lava_bubbles(rng, n, T, lambda c: 50 * np.exp(-np.maximum(0.0, c - 0.8) / 0.5) * (c > h), 50, 90, 700)
    x = 0.6 * norm(gulp) + norm(blast) + 0.8 * norm(roar) + 0.35 * norm(crk) + 0.12 * hiss + 0.25 * norm(spat)
    return reverb(sat(x, 1.4), rng, t60=1.8, wet=0.24, damp=0.4, predelay=0.02)


@sound('py_step', 1.0, 'Pyrathrax footfall: a clawed basalt foot crunching down, crust cracking, a low thud.',
       fade_in=0.001, fade_out=0.15)
def py_step(rng, T, dur):
    t = timeline(T)
    n = len(t)
    h = 0.02
    thud = sat(drop_tone(t, h, 62, 30, 0.2, 0.32, 0.004), 1.8)
    crunch = crackle(rng, n, 1400 * hit_env(t, h, 0.07, 0.002), 300, 5000, 0.0015, 1.3)
    body = bandpass(colored_noise(rng, n, -0.5), 60, 600) * hit_env(t, h, 0.1, 0.002)
    gravel = crackle(rng, n, 120 * hit_env(t, h + 0.05, 0.3, 0.03), 400, 4000, 0.003, 1.5)
    x = norm(thud) + 0.5 * norm(crunch) + 0.6 * norm(body) + 0.3 * norm(gravel)
    return reverb(sat(x, 1.2), rng, t60=1.2, wet=0.2, damp=0.4, predelay=0.02)


@sound('py_burrow', 2.2, 'Burrowing: rock grinding and splitting, a deep churning rumble, magma gurgling '
       'up through the cracks.', fade_out=0.2)
def py_burrow(rng, T, dur):
    t = timeline(T)
    n = len(t)
    amp = contour(t, [(0, 0), (0.2, 0.8), (1.0, 1.0), (1.8, 0.7), (2.2, 0)])
    grind = bandpass(colored_noise(rng, n, -0.6), 80, 1800) * growl_am(rng, n, (14, 22), 0.8, 2.0) * amp
    rumble = bandpass(colored_noise(rng, n, -1.0), 25, 120) * amp * 2
    cracks = np.zeros(n)
    for tk in poisson_times(rng, 0.05, 1.9, lambda c: 5, 5):
        crack(rng, cracks, tk, rng.uniform(0.4, 1.0), clicks=int(rng.integers(3, 8)), spread=0.06, fmin=900, fmax=5000)
    bub = lava_bubbles(rng, n, T, lambda c: 14 * np.interp(c, t, amp), 14)
    x = norm(grind) + 0.8 * norm(rumble) + 0.45 * norm(cracks) + 0.3 * norm(bub)
    return reverb(sat(x, 1.4), rng, t60=1.6, wet=0.2, damp=0.4)


@sound('py_emerge', 5.0, 'Rising from the magma lake: a swelling deep churn, the lava heaving and bubbling '
       'faster, a hissing surge as the shell breaks the surface and molten rock pours off it.', fade_out=0.4)
def py_emerge(rng, T, dur):
    t = timeline(T)
    n = len(t)
    k = contour(t, [(0, 0.1), (2.5, 0.6), (3.2, 1.0), (4.2, 0.7), (5.0, 0)])
    churn = bandpass(colored_noise(rng, n, -1.0), 25, 260) * k * (1 + 0.4 * np.sin(phase(np.full(n, 3.0))))
    bub = lava_bubbles(rng, n, T, lambda c: 8 + 50 * np.interp(c, t, k), 58, 50, 400)
    surge = bandpass(colored_noise(rng, n, -0.7), 80, 3000) * contour(t, [(0, 0), (2.9, 0), (3.1, 1.0), (4.0, 0.6),
                                                                          (5.0, 0)])
    pour = steam(rng, n, 2500, 11000, 0.6) * contour(t, [(0, 0), (3.0, 0), (3.4, 0.7), (5.0, 0)])
    boom = sat(drop_tone(t, 3.05, 75, 26, 0.3, 0.7, 0.01), 2.0)
    x = norm(churn) + 0.4 * norm(bub) + 0.7 * norm(surge) + 0.12 * pour + 0.8 * norm(boom)
    return reverb(sat(x, 1.3), rng, t60=2.4, wet=0.3, damp=0.4, predelay=0.03)


@sound('py_death', 6.0, 'Pyrathrax death: the three throats fail one after another in falling moans, the '
       'magma inside it hisses and cools, the crust cracks apart and a last eruption gutters out.', fade_out=0.4)
def py_death(rng, T, dur):
    t = timeline(T)
    n = len(t)
    x = np.zeros(n)
    for k, (t0, f_hi, g) in enumerate([(0.0, 110, 0.8), (1.2, 95, 0.8), (2.4, 120, 1.0)]):
        tt = np.clip(t - t0, 0, None)
        f0 = contour(tt, [(0, f_hi * 0.6), (0.4, f_hi), (1.4, f_hi * 0.7), (2.6, f_hi * 0.35)])
        amp = contour(t, [(0, 0), (t0 + 0.05, 0.8), (t0 + 0.5, 1.0), (t0 + 1.6, 0.5), (t0 + 2.6, 0.0), (T, 0)])
        am = growl_am(rng, n, (30 - 4 * k, 22 - 3 * k), 0.75, sharp=2.0)
        v = voice(rng, t, f0, amp, PY_F, fscale=0.85, am=am, sub=0.5, noise=0.6, bright=(1000, 5000), drive=2.6,
                  tilt=0.4)
        x += g * norm(v)
    hiss = steam(rng, n, 2500, 11000, 0.6) * contour(t, [(0, 0.1), (2.0, 0.5), (4.0, 0.9), (6.0, 0)])
    cracks = np.zeros(n)
    for tk in poisson_times(rng, 1.0, 5.0, lambda c: 3, 3):
        crack(rng, cracks, tk, rng.uniform(0.3, 0.8), clicks=int(rng.integers(3, 7)), spread=0.05, fmin=1500, fmax=7000)
    boom = sat(drop_tone(t, 4.4, 80, 24, 0.35, 0.9, 0.01), 2.2)
    bub = lava_bubbles(rng, n, T, lambda c: 30 * np.exp(-c / 2.5), 30)
    x = norm(x) + 0.12 * hiss + 0.35 * norm(cracks) + 0.7 * norm(boom) + 0.25 * norm(bub)
    return reverb(sat(x, 1.4), rng, t60=3.0, wet=0.35, damp=0.4, predelay=0.03)


# --- realms -------------------------------------------------------------------
def lap_env(t, times, amps, rise=0.22, tau=0.5):
    """Envelope of lapping water: a swell up over `rise` s, then an exponential fall, per lap."""
    e = np.zeros_like(t)
    for tk, a in zip(times, amps):
        d = t - tk
        e += a * np.where(d < 0, 0.0, np.where(d < rise, (d / rise) ** 2, np.exp(-(d - rise) / tau)))
    return e


@sound('sea_ambient', 12.0, 'Calm open-sea harbor: lapping waves and gurgles, soft wind, a '
       'distant buoy bell, creaking ropes and timber.', loop=True, xfade=2.0)
def sea_ambient(rng, T, dur):
    # slow LFOs complete whole cycles in 12 s; the laps, bell and creaks repeat every 12 s and the
    # sound is rendered with one 12 s period of pre-roll (reverb tails wrap around the loop)
    P = dur
    t = timeline(T + P)
    n = len(t)
    reps = [k * dur for k in range(3)]
    laps = [(0.4, 0.8), (1.9, 1.0), (3.1, 0.6), (4.6, 0.9), (5.5, 0.55), (7.0, 1.0), (8.4, 0.7), (9.3, 0.5),
            (10.8, 0.85)]
    lt = [r + a for r in reps for a, _ in laps]
    la = [g * rng.uniform(0.85, 1.15) for _ in reps for _, g in laps]
    le = lap_env(t, lt, la)
    le_n = le / np.max(le)
    swash = stft_filter(colored_noise(rng, n, -0.6), lambda tt, f: g_lp(f, 350 + 2600 * np.interp(tt, t, le_n), 2)
                        * g_hp(f, 90, 2))
    swash *= 0.12 + le
    wash = stft_filter(colored_noise(rng, n, -0.7), lambda tt, f: g_band(
        f, 650 * 2 ** (0.5 * np.sin(TAU * tt / 6) + 0.3 * np.sin(TAU * tt / 4 + 1)), 1.3))
    wash *= 0.7 + 0.3 * np.sin(TAU * t / 6 + 0.5)
    g_t = np.concatenate([tk + 0.15 + 0.6 * rng.random(int(14 * a)) for tk, a in zip(lt, la)])
    gurg = bubbles(rng, n, np.sort(g_t), 220, 1500, (5, 12), (0.2, 0.8))
    plap = sum(a * drop_tone(t, tk + 0.18, 170, 95, 0.04, 0.06, 0.004) for tk, a in zip(lt, la) if a > 0.75)
    wind = stft_filter(colored_noise(rng, n, -0.5), lambda tt, f: g_band(
        f, 380 * 2 ** (0.6 * np.sin(TAU * tt / 12) + 0.3 * np.sin(TAU * tt / 4 + 1)), 0.8))
    wind *= 0.7 + 0.3 * np.sin(TAU * t / 6 + 2.0)
    buoy = np.zeros(n)
    for r in reps:
        for tk, a in [(3.3, 1.0), (3.72, 0.55), (9.0, 0.8)]:
            buoy += a * bell(rng, t, r + tk, 392.0, decay=1.6)
    buoy = reverb(lowpass(buoy, 2200), rng, t60=2.5, wet=1.0, damp=0.5, predelay=0.04)
    creaks = np.zeros(n)
    for r in reps:
        creaks += creak(rng, t, r + 1.2, 0.5, [(0, 45), (0.25, 80), (0.5, 50)], [(520, 80), (1100, 160), (2300, 300)], 0.6)
        creaks += creak(rng, t, r + 6.2, 0.9, [(0, 60), (0.4, 140), (0.9, 90)], [(820, 120), (1650, 200), (2900, 400)])
        creaks += creak(rng, t, r + 10.0, 1.2, [(0, 25), (0.5, 55), (1.2, 35)], [(380, 90), (720, 140), (1350, 250)], 0.9)
    creaks = reverb(lowpass(creaks, 3500), rng, t60=1.5, wet=0.6, damp=0.5)
    x = norm(wash) + 0.9 * norm(swash) + 0.25 * norm(gurg) + 0.12 * norm(plap) + 0.3 * norm(wind) \
        + 0.2 * norm(buoy) + 0.16 * norm(creaks)
    return loop_crop(reverb(x, rng, t60=1.8, wet=0.2, damp=0.5), P, dur)


@sound('scar_ambient', 12.0, 'Irradiated wasteland: low moaning wind, an unsettling tritone hum '
       'with slow beating, sparse distant geiger ticks, a far-off metal groan.', loop=True, xfade=2.0)
def scar_ambient(rng, T, dur):
    # tones are multiples of 1/12 Hz and slow LFOs complete whole cycles in 12 s; events repeat
    # every 12 s; one 12 s period of pre-roll
    P = dur
    t = timeline(T + P)
    n = len(t)
    reps = [k * dur for k in range(3)]
    wind = bandpass(colored_noise(rng, n, -1.0), 60, 900)
    howl = stft_filter(colored_noise(rng, n, -0.5), lambda tt, f: g_band(
        f, 230 * 2 ** (0.5 * np.sin(TAU * tt / 12) + 0.2 * np.sin(TAU * tt / 3 + 1)), 0.12)
        + 0.6 * g_band(f, 520 * 2 ** (0.4 * np.sin(TAU * tt / 6 + 2)), 0.08))
    gust = 0.6 + 0.4 * np.sin(TAU * t / 6 + 0.8) * (0.8 + 0.2 * np.sin(TAU * t / 2))
    wind = (norm(wind) + 0.6 * norm(howl)) * gust
    hum = np.zeros(n)
    # (frequency in twelfths of a Hz, gain, beat rate in twelfths of a Hz): ~41 Hz, its tritone, octaves
    # and a rubbing semitone up high; each tone is two oscillators beat/2 above and below it
    for k12, a, beat in [(495, 1.0, 2), (700, 0.8, 2), (990, 0.5, 4), (1400, 0.35, 2), (2800, 0.12, 4),
                         (2967, 0.1, 2)]:
        for s in (-1, 1):
            ph = TAU * (k12 + s * beat / 2) / 12 * t + rng.random() * TAU
            hum += a * (np.sin(ph) + 0.2 * np.sin(2 * ph))
    mains = np.tanh(3 * np.sin(TAU * 60 * t)) * (0.5 + 0.5 * np.sin(TAU * t / 12 + 1)) ** 2
    hum = lowpass(hum + 0.08 * mains, 900) * (0.75 + 0.25 * np.sin(TAU * t / 4))
    ticks = []
    for r in reps:
        for tk in (1.5, 4.4, 7.8, 10.3):
            ticks += list(r + tk + np.sort(rng.uniform(0, rng.uniform(0.2, 0.9), int(rng.integers(2, 8)))))
    geig = reverb(lowpass(geiger(rng, n, np.array(ticks), burst=0.2), 5000), rng, t60=2.0, wet=0.8, damp=0.5,
                  predelay=0.03)
    groan = np.zeros(n)
    for r in reps:
        groan += creak(rng, t, r + 6.0, 1.8, [(0, 14), (0.8, 30), (1.8, 18)],
                       [(310, 25), (745, 35), (1290, 50), (2010, 70)])
    groan = reverb(lowpass(groan, 2500), rng, t60=3.0, wet=1.0, damp=0.5, predelay=0.05)
    x = norm(wind) + 0.55 * norm(hum) + 0.18 * norm(geig) + 0.12 * norm(groan)
    return loop_crop(reverb(x, rng, t60=3.0, wet=0.35, damp=0.5), P, dur)


@sound('tide_portal', 2.5, 'Tide gateway opening: rising wavering shimmer, swelling bubbles and '
       'water whoosh, then a soft watery bloom with a deep boom and a cyan chime.', fade_in=0.01, fade_out=0.25)
def tide_portal(rng, T, dur):
    t = timeline(T)
    n = len(t)
    tb = 2.0
    shim = np.zeros(n)
    for b in [392, 523, 659, 784, 1046, 1318, 1568, 2093]:
        f = b * 2 ** (1.0 * np.clip(t / tb, 0, 1)) * (1 + 0.006 * np.sin(phase(np.full(n, rng.uniform(4, 7)),
                                                                                rng.random() * TAU)))
        trem = (0.5 + 0.5 * np.sin(phase(np.full(n, rng.uniform(6, 11)), rng.random() * TAU))) ** 2
        shim += np.sin(phase(f, rng.random() * TAU)) * trem
    shim = stft_filter(shim, lambda tt, f: 1 - 0.8 * g_band(f, 900 * 2 ** (2.5 * np.clip(tt / tb, 0, 1.2)
                                                                         + 0.4 * np.sin(TAU * 1.5 * tt)), 0.25))
    shim *= contour(t, [(0, 0), (tb - 0.05, 1), (tb + 0.1, 0.3), (T, 0)])
    rate = lambda c: np.where(c < tb, 30 + 900 * (c / tb) ** 2, 930 * np.exp(-(c - tb) / 0.15))
    bub = bubbles(rng, n, poisson_times(rng, 0.0, T - 0.05, rate, 930), 200, 3000, (5, 14), (0.3, 1.0), big=0.3)
    bub = tv_band(bub, lambda tt: 500 * 2 ** (2.2 * np.clip(tt / tb, 0, 1)), 1.2)
    whoosh = tv_band(colored_noise(rng, n, -0.5), lambda tt: contour(tt, [(0, 300), (1.2, 500), (tb, 3000), (T, 1200)]),
                     0.6) * contour(t, [(0, 0), (1.0, 0.15), (tb - 0.02, 1), (tb + 0.15, 0.2), (T, 0)])
    bloom = bandpass(rng.standard_normal(n), 300, 5000) * hit_env(t, tb, 0.15, 0.01)
    boom = drop_tone(t, tb, 70, 35, 0.15, 0.4, 0.006) + 0.5 * lowpass(rng.standard_normal(n), 250) * hit_env(t, tb, 0.12, 0.004)
    chime = partials(t, tb, [1760, 2637, 3520, 3533, 4699], [1, 0.6, 0.5, 0.4, 0.25], [0.5, 0.4, 0.3, 0.3, 0.2], 0.002,
                     rng)
    swell = lowpass(colored_noise(rng, n, -1.0), 220) + 0.6 * np.sin(phase(contour(t, [(0, 48), (tb, 66), (T, 60)])))
    swell *= contour(t, [(0, 0), (tb - 0.1, 1), (tb + 0.2, 0.3), (T, 0)]) * (1 + 0.3 * np.sin(TAU * 3 * t))
    x = 0.8 * norm(shim) + 0.45 * norm(bub) + 0.45 * norm(whoosh) + 0.3 * norm(bloom) + 0.8 * norm(boom) \
        + 0.25 * norm(chime) + 0.35 * norm(swell)
    return reverb(sat(x, 1.5), rng, t60=2.2, wet=0.35, damp=0.55, predelay=0.02)


# --- Cinderwake / Skarnox weapons ---------------------------------------------
@sound('lance_shot', 0.8, 'Cyan atomic lance shot: bright falling zap with a cyan ring, a deep '
       'punchy body, crackle and a steam tail.', fade_in=0.001, fade_out=0.08)
def lance_shot(rng, T, dur):
    t = timeline(T)
    n = len(t)
    h = 0.01
    zz = lowpass(zap(t, h, 6500, 700, 0.03, 0.12) + 0.6 * zap(t, h + 0.012, 4800, 500, 0.04, 0.1), 9000)
    ring = partials(t, h, [1975, 2960, 3950, 3966, 5270], [1, 0.7, 0.5, 0.4, 0.3], [0.2, 0.17, 0.14, 0.14, 0.1], 0.001,
                    rng) * (1 + 0.3 * np.sin(TAU * 30 * t))
    body = sat(drop_tone(t, h, 170, 50, 0.05, 0.13, 0.002) + 0.5 * drop_tone(t, h, 340, 100, 0.05, 0.09, 0.002), 2.2)
    beam = tv_band(rng.standard_normal(n), lambda tt: contour(tt, [(0, 6000), (0.3, 1200), (T, 900)]), 0.6) \
        * hit_env(t, h, 0.18, 0.002)
    crk = crackle(rng, n, 900 * hit_env(t, h, 0.12, 0.002), 2000, 12000, 0.0004, 1.3)
    hiss = steam(rng, n, 3000, 10000) * hit_env(t, h + 0.05, 0.25, 0.05)
    click = highpass(rng.standard_normal(n), 2000) * hit_env(t, h, 0.003, 0.0002)
    x = norm(zz) + 0.25 * norm(ring) + 0.9 * norm(body) + 0.45 * norm(beam) + 0.3 * norm(crk) + 0.2 * norm(hiss) \
        + 0.4 * norm(click)
    return limit(reverb(sat(x, 1.8), rng, t60=1.0, wet=0.2, damp=0.5, predelay=0.01), 0.8)


@sound('tide_slam', 1.4, 'Tidal slam: heavy ground impact and falling shockwave, then a water burst '
       'with spray and splashing patter.', fade_in=0.001, fade_out=0.15)
def tide_slam(rng, T, dur):
    t = timeline(T)
    n = len(t)
    h = 0.02
    thud = sat(drop_tone(t, h, 95, 34, 0.1, 0.35, 0.003) + 0.4 * drop_tone(t, h, 190, 68, 0.1, 0.25, 0.003), 2.0)
    slam = bandpass(rng.standard_normal(n), 100, 3000) * hit_env(t, h, 0.06, 0.001)
    shock = tv_band(colored_noise(rng, n, -0.5), lambda tt: contour(tt, [(0, 2500), (h, 2500), (0.6, 250), (T, 200)]),
                    0.6) * hit_env(t, h, 0.3, 0.01)
    splash = tv_band(rng.standard_normal(n), lambda tt: contour(tt, [(0, 3000), (0.3, 1800), (T, 1200)]), 1.0) \
        * contour(t, [(0, 0), (h + 0.015, 0), (0.1, 1.0), (0.35, 0.45), (0.9, 0.08), (T, 0)])
    spray = bubbles(rng, n, poisson_times(rng, h + 0.05, T - 0.1, lambda c: 1500 * np.exp(-(c - h - 0.05) / 0.25), 1500),
                    1000, 6000, (5, 12), (0.1, 0.5), big=0.2)
    patter = crackle(rng, n, 600 * hit_env(t, 0.3, 0.35, 0.1), 600, 6000, 0.0008, 1.5)
    blubs = bubbles(rng, n, poisson_times(rng, h + 0.08, 0.9, lambda c: 70 + 0 * c, 70), 100, 500, (4, 10), (0.3, 1.0))
    rumble = bandpass(colored_noise(rng, n, -1.0), 30, 150) * hit_env(t, h, 0.5, 0.02)
    x = norm(thud) + 0.55 * norm(slam) + 0.4 * norm(shock) + 0.6 * norm(splash) + 0.3 * norm(spray) \
        + 0.25 * norm(patter) + 0.2 * norm(blubs) + 0.5 * norm(rumble)
    return reverb(sat(x, 1.7), rng, t60=1.4, wet=0.2, damp=0.4, predelay=0.015)


@sound('fission_blast', 1.0, 'Toxic fission blast: quick rising whine, harsh distorted buzz with falling '
       'pitch, geiger burst, glassy ping, sub thump, sizzling tail.', fade_in=0.002, fade_out=0.1)
def fission_blast(rng, T, dur):
    t = timeline(T)
    n = len(t)
    h = 0.05
    whine = np.sin(phase(contour(t, [(0, 800), (h, 2400), (T, 2400)]))) \
        * contour(t, [(0, 0), (h - 0.005, 1), (h + 0.005, 0), (T, 0)], smooth=False) ** 2
    bz = drop_tone(t, h, 420, 80, 0.12, 0.3, 0.001, 'saw') + 0.7 * drop_tone(t, h, 427, 81, 0.12, 0.3, 0.001, 'saw')
    bz = np.tanh(5 * norm(bz)) * (1 + 0.6 * np.sign(np.sin(TAU * 37 * t)))  # harsh, gated buzz
    bz = bandpass(bz, 80, 7000) * hit_env(t, h, 0.3, 0.001)
    harsh = bandpass(rng.standard_normal(n), 300, 6000) * (0.5 + 0.5 * np.sin(phase(contour(t, [(0, 90), (T, 50)])))) ** 2 \
        * hit_env(t, h, 0.2, 0.001)
    geig = geiger(rng, n, poisson_times(rng, h, T - 0.05, lambda c: 800 * np.exp(-(c - h) / 0.18), 800), burst=0.2)
    ping = glass_hum(rng, t, [2349, 3322, 4698], [1, 0.7, 0.4], 9.0) * hit_env(t, h, 0.2, 0.002)
    thump = drop_tone(t, h, 120, 45, 0.04, 0.15, 0.002)
    sizzle = norm(crackle(rng, n, 700 * hit_env(t, h + 0.05, 0.35, 0.02), 2500, 11000, 0.0005, 1.3)) \
        + 0.4 * norm(steam(rng, n, 4000, 10000) * hit_env(t, h + 0.05, 0.3, 0.05))
    x = 0.25 * norm(whine) + norm(bz) + 0.5 * norm(harsh) + 0.3 * norm(geig) + 0.18 * norm(ping) \
        + 0.7 * norm(thump) + 0.3 * norm(sizzle)
    return reverb(sat(x, 1.6), rng, t60=1.1, wet=0.22, damp=0.5, predelay=0.01)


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
