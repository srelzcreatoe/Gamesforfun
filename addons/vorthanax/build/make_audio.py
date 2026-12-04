"""Procedural sound design for the preview video (drone, booms, roars, beam)."""
import numpy as np, wave
import paths as P

SR = 44100
DUR = 45.2
N = int(SR * DUR)
rng = np.random.default_rng(5)
t = np.arange(N) / SR


def lp(x, a):
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += a * (x[i] - acc)
        y[i] = acc
    return y


def lp_fast(x, cutoff):
    # FFT brick-ish low-pass
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    X *= 1 / (1 + (f / cutoff) ** 4)
    return np.fft.irfft(X, len(x))


def bp_fast(x, lo, hi):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    X *= (1 / (1 + (f / hi) ** 4)) * (1 - 1 / (1 + (f / lo) ** 4))
    return np.fft.irfft(X, len(x))


out = np.zeros(N)
# drone
brown = np.cumsum(rng.standard_normal(N))
brown -= lp_fast(brown, 8)
brown = lp_fast(brown, 120)
brown /= np.abs(brown).max()
swell = np.clip((t - 4) / 8, 0, 1) * 0.8 + 0.2
out += brown * 0.22 * swell
out += np.sin(2 * np.pi * 38 * t + 0.6 * np.sin(2 * np.pi * 0.07 * t)) * 0.08 * swell


def env(t0, a, d, length):
    n = int(length * SR)
    e = np.zeros(n)
    na = max(1, int(a * SR))
    e[:na] = np.linspace(0, 1, na)
    e[na:] = np.exp(-np.arange(n - na) / (d * SR))
    return e


def add(sig, t0, gain=1.0):
    i0 = int(t0 * SR)
    j = min(N, i0 + len(sig))
    out[i0:j] += sig[:j - i0] * gain


def boom(t0, strength=1.0, length=3.0):
    n = int(length * SR)
    tt = np.arange(n) / SR
    noise = lp_fast(rng.standard_normal(n), 180) * 3
    sweep = np.sin(2 * np.pi * (70 * tt - 18 * tt ** 2))
    s = (noise * 0.6 + sweep) * env(0, 0.005, 0.55, length)
    add(s, t0, 0.55 * strength)


def roar(t0, length=2.2, f0=85, gain=0.5, grit=0.7):
    n = int(length * SR)
    tt = np.arange(n) / SR
    vib = 1 + 0.06 * np.sin(2 * np.pi * 6.5 * tt) + 0.03 * lp_fast(rng.standard_normal(n), 30)
    f = f0 * vib * (1 + 0.25 * np.exp(-tt * 3))
    ph = 2 * np.pi * np.cumsum(f) / SR
    saw = 2 * ((ph / (2 * np.pi)) % 1) - 1
    noise = bp_fast(rng.standard_normal(n), 150, 2400)
    s = saw * (1 - grit) + saw * noise * grit * 2.5
    s = bp_fast(s, 60, 1800)
    e = np.minimum(1, tt / 0.18) * np.clip((length - tt) / 0.6, 0, 1)
    s = s * e
    s /= np.abs(s).max() + 1e-9
    add(s, t0, gain)


def whoosh(t0, length=0.9, gain=0.25):
    n = int(length * SR)
    tt = np.arange(n) / SR
    s = bp_fast(rng.standard_normal(n), 80, 600) * np.sin(np.pi * tt / length) ** 2
    s /= np.abs(s).max() + 1e-9
    add(s, t0, gain)


def buzz(t0, length, gain=0.3):
    n = int(length * SR)
    tt = np.arange(n) / SR
    f = 110 + 60 * tt / length
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = np.sign(np.sin(ph)) * 0.5 + bp_fast(rng.standard_normal(n), 300, 4000) * 2
    s = bp_fast(s, 90, 3000) * np.minimum(1, tt / 0.3) * np.clip((length - tt) / 0.4, 0, 1)
    s /= np.abs(s).max() + 1e-9
    add(s, t0, gain)


# ritual heartbeat thumps
for k in range(6):
    boom(0.6 + k * 0.75, 0.25 + k * 0.05, 1.0)
boom(6.0, 1.0)              # rift flash
roar(7.2, 1.8, 70, 0.35)    # roar from the rift
for k in range(5):
    whoosh(9.0 + k * 0.42, 0.6, 0.3)
boom(11.0, 1.4, 3.5)        # landing slam
roar(12.15, 1.5, 95, 0.55)  # left head
roar(13.15, 1.5, 80, 0.55, 0.85)  # right head
roar(14.1, 2.0, 62, 0.7, 0.6)     # centre head
roar(16.4, 3.0, 55, 0.75)
roar(16.5, 3.0, 82, 0.45, 0.9)
boom(16.6, 0.8)
for k in range(8):
    whoosh(20.2 + k * 0.6, 0.6, 0.2)
buzz(22.3, 2.6, 0.22)       # hellfire
boom(25.0, 1.0)             # stage II
roar(25.2, 1.6, 72, 0.5)
for k, s in enumerate((26.9, 27.3, 27.7)):
    boom(s + 0.4, 0.45, 1.2)
buzz(28.2, 1.8, 0.2)
boom(30.0, 1.2)             # stage III
roar(30.2, 1.4, 58, 0.6)
buzz(32.6, 3.4, 0.35)       # tri-beam
for k in range(6):
    boom(32.8 + k * 0.55, 0.35, 0.8)
roar(36.3, 2.6, 66, 0.6, 0.8)
roar(37.6, 2.0, 48, 0.5, 0.9)
boom(40.6, 2.0, 4.0)        # death blast
out = np.tanh(out * 1.3)
fade = np.clip((DUR - t) / 2.0, 0, 1) * np.clip(t / 0.5, 0, 1)
out *= fade
out /= np.abs(out).max() + 1e-9
out *= 0.85
pcm = (out * 32767).astype(np.int16)
stereo = np.stack([pcm, pcm], 1)
with wave.open(P.PREVIEW + '/audio.wav', 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(stereo.tobytes())
print('audio ok')
