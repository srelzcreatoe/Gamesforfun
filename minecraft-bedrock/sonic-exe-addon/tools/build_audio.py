#!/usr/bin/env python3
"""Synthesize every sound in the add-on: EXE's demonic voice, laughs, effects, music.

Requirements: espeak-ng (+ mbrola-us2 voice), ffmpeg with libvorbis, numpy, scipy.
All music here is original: melodies, harmonies and sound design were written
for this add-on (nothing is sampled or transcribed from any game).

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


def normalize(x, peak=0.89):
    m = np.max(np.abs(x)) or 1.0
    return x / m * peak


def rms_level(x, db=-16.0):
    r = np.sqrt(np.mean(x ** 2)) or 1.0
    y = x * (10 ** (db / 20) / r)
    return np.tanh(y * 1.2) / np.tanh(1.2) if np.max(np.abs(y)) > 0.95 else y


def pad(x, before=0.0, after=0.0):
    return np.concatenate([np.zeros(secs(before)), x, np.zeros(secs(after))])


def mix_at(buf, x, start, gain=1.0):
    i = secs(start)
    if i >= len(buf):
        return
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


# ============================================================ voice
def tts(text, voice="mb-us2", speed=118, pitch=22, amp=120):
    w = os.path.join(TMP, "tts.wav")
    subprocess.run(["espeak-ng", "-v", voice, "-s", str(speed), "-p", str(pitch), "-a", str(amp), "-w", w, text],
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


def demon(x, depth=1.0, growl=34.0, room=1.7):
    """Layered demonic voice: lowered main voice, octave-down, sub growl, grit, reverb."""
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


def voice_line(text, speed=108, whisper=True, swell=True, wet=0.28):
    x = tts(text, speed=speed)
    v, room = demon(x)
    if whisper:
        v = v + whisper_layer(text, len(v)) * 0.22
    v = rms_level(v, -17)
    if swell:
        v = reverse_swell(v, decay=1.2, gain=0.35)
    v = reverb(v, decay=room, wet=wet)
    return normalize(v, 0.92)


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
def noise(n):
    return rng.standard_normal(n)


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
    t = t_axis(n)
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


def music_haunt():
    """Uneasy ambient for the overworld once he's awake (original)."""
    bpm = 56
    beat = 60 / bpm
    d = 96.0
    n = secs(d)
    t = t_axis(n)
    buf = np.zeros(n)
    # drone: A1 against a creeping Bb1 (semitone rub), slowly breathing
    dr = osc(55 * wow(n, 0.003, 0.1), n, "saw") * 0.5 + osc(58.27 * wow(n, 0.004, 0.13), n, "sine") * 0.6
    dr = lowpass(dr, 380) * (0.5 + 0.5 * np.sin(2 * np.pi * t / 24) ** 2)
    buf += dr * 0.5
    # music box phrase (A minor with flat 2 and flat 5 colouring)
    phrase = [(0, 69), (1, 72), (2, 76), (3, 75), (4, 74), (5.5, 72), (6, 70), (7, 69),
              (8, 69), (9, 72), (10, 76), (11, 77), (12, 75), (13.5, 74), (14, 70), (15, 64)]
    events = []
    for rep in range(0, int(d / beat) - 16, 20):
        for b, m in phrase:
            if rng.random() < 0.85:
                det = rng.normal(0, 18) + (rep / 20) * -6  # slowly goes flat
                events.append((rep + b, bell(m, 2.2, 0.16, det)))
    seq(buf, events, bpm)
    # reversed low tritone swells every 8 beats
    for b in range(4, int(d / beat), 8):
        sw = (bell(45, 3.0, 0.4) + bell(51, 3.0, 0.3))[::-1]
        mix_at(buf, sw, b * beat - 3.0 + 3.0)
    # distant whispers
    for st, txt in ((14, "i see you"), (37, "behind you"), (63, "you are not alone"), (82, "come closer")):
        w = whisper_layer(txt, secs(3))
        w = reverb(grain_pitch(w, 0.9)[::-1] if st % 2 else w, 2.5, 0.6)
        mix_at(buf, w, st, 0.12)
    crackle = (rng.random(n) > 0.9993) * rng.standard_normal(n) * 0.5 + lowpass(noise(n), 3000) * 0.015
    buf += crackle
    buf = reverb(buf, 3.0, 0.4)[:n]
    buf = bitcrush(buf, 11, 1)
    buf = varispeed(np.concatenate([buf, buf[: secs(2)]]), wow(n, 0.003, 0.25, 0.004))[:n]
    fade = np.minimum(1, np.minimum(t / 2.0, (d - t) / 2.0))
    return rms_level(buf[:n] * fade[: len(buf[:n])], -20)


def music_rift():
    """His world: a slowed, dragging, broken 16-bit-style lament (original)."""
    bpm = 70
    beat = 60 / bpm
    d = 92.0
    n = secs(d)
    t = t_axis(n)
    buf = np.zeros(n)
    lead = [  # D minor with a sour flat-5 (G#) and flat-2 (Eb)
        (0, 74, 1.5), (1.5, 72, 0.5), (2, 69, 1), (3, 68, 1), (4, 69, 2), (6, 65, 1), (7, 64, 1),
        (8, 62, 1.5), (9.5, 63, 0.5), (10, 65, 1), (11, 69, 1), (12, 68, 3), (15, 62, 1),
        (16, 74, 1.5), (17.5, 75, 0.5), (18, 74, 1), (19, 72, 1), (20, 69, 2), (22, 68, 2),
        (24, 65, 1), (25, 64, 1), (26, 62, 1), (27, 61, 1), (28, 62, 4),
    ]
    bass = [(0, 38), (4, 38), (8, 34), (12, 44), (16, 38), (20, 37), (24, 34), (28, 38)]
    ev = []
    for rep in range(0, int(d / beat) - 8, 32):
        for b, m, ln in lead:
            ev.append((rep + b, note(m, ln * beat * 0.95, "pulse25", 0.22, detune=rng.normal(0, 12), wobble=0.006)))
            ev.append((rep + b + 0.02, note(m + 12, ln * beat * 0.9, "square", 0.05, detune=25)))
        for b, m in bass:
            ev.append((rep + b, note(m, 4 * beat * 0.98, "tri", 0.35, a=0.02, s=0.8)))
        for b in range(0, 32):
            arp = [62, 65, 69, 68][b % 4] + (0 if (b // 8) % 2 == 0 else -2)
            ev.append((rep + b + 0.5, note(arp, beat * 0.4, "square", 0.05)))
    seq(buf, ev, bpm)
    drone = lowpass(osc(36.7 * wow(n, 0.004, 0.08), n, "saw"), 200) * 0.35
    buf += drone
    for st, txt in ((10, "welcome to my world"), (48, "stay here forever"), (75, "you cannot leave")):
        w = voice_line(txt, wet=0.6)[::-1]
        mix_at(buf, w, st, 0.12)
    # the whole tape drags flatter and flatter, then snaps back
    drag = 1 - 0.035 * ((t % 23.0) / 23.0) ** 2
    buf = varispeed(np.concatenate([buf, np.zeros(secs(4))]), drag)[:n]
    buf = distort(buf * 1.6, 1.8)
    buf = bitcrush(buf, 7, 2)
    buf = reverb(buf, 2.6, 0.42)[: len(buf)]
    fade = np.minimum(1, np.minimum(t_axis(len(buf)) / 2.0, (len(buf) / SR - t_axis(len(buf))) / 2.0))
    return rms_level(buf * fade, -19)


def music_chase():
    """Relentless chase: distorted pulse, chromatic bass, screaming strings (original)."""
    bpm = 158
    beat = 60 / bpm
    bars = 40
    d = bars * 4 * beat
    n = secs(d)
    buf = np.zeros(n)
    kick_n = secs(0.22)
    kt = t_axis(kick_n)
    kick = osc(150 * np.exp(-kt * 22) + 42, kick_n) * np.exp(-kt * 11)
    snare = bandpass(noise(secs(0.16)), 900, 7000) * np.exp(-t_axis(secs(0.16)) * 20)
    ev = []
    bass_line = [40, 40, 41, 40, 46, 40, 41, 43]
    for bar in range(bars):
        for b in range(4):
            pos = bar * 4 + b
            ev.append((pos, kick * 0.9))
            if b in (1, 3):
                ev.append((pos, snare * 0.45))
            if bar % 2 == 1 and b == 3:
                ev.append((pos + 0.5, kick * 0.6))
        for i in range(8):
            m = bass_line[i] + (5 if (bar // 4) % 4 == 2 else 0)
            ev.append((bar * 4 + i * 0.5, note(m, beat * 0.45, "saw", 0.3, s=0.7)))
        if bar % 2 == 0:
            for m in (64, 65, 70):
                ev.append((bar * 4 + 1.5, note(m, beat * 0.3, "saw", 0.12)))
                ev.append((bar * 4 + 3.5, note(m + 1, beat * 0.3, "saw", 0.1)))
        if bar % 8 == 4:
            sn = secs(8 * beat)
            gl = osc(np.linspace(midi_hz(88), midi_hz(76), sn) * wow(sn, 0.02, 9, 0), sn, "saw")
            ev.append((bar * 4, lowpass(gl, 6000) * env_adsr(sn, 0.6, 0.2, 0.8, 1.0) * 0.12))
    seq(buf, ev, bpm)
    buf = distort(buf * 1.3, 2.2)
    buf = reverb(buf, 1.1, 0.22)[:n]
    return rms_level(buf, -15)


def music_tv_jingle():
    """A cheerful little boot-up chime that rots into something else (original)."""
    bpm = 150
    beat = 60 / bpm
    buf = np.zeros(secs(8))
    ev = []
    for i, m in enumerate([72, 76, 79, 84, 79, 84, 88, 91]):
        ev.append((i * 0.5, note(m, beat * 0.45, "pulse25", 0.25)))
        ev.append((i * 0.5, note(m - 24, beat * 0.45, "tri", 0.25)))
    ev.append((4, note(84, beat * 2, "square", 0.22)))
    ev.append((4, note(60, beat * 2, "tri", 0.3)))
    seq(buf, ev, bpm)
    n = len(buf)
    rate = np.ones(n)
    k = secs(1.9)
    rate[k:] = np.linspace(1.0, 0.22, n - k)  # tape stop
    x = varispeed(np.concatenate([buf, np.zeros(secs(8))]), rate)
    x = x + fx_static(len(x) / SR) * np.linspace(0, 0.6, len(x))
    return normalize(reverb(bitcrush(x, 8, 2), 1.5, 0.3), 0.9)


def music_gameover():
    bpm = 90
    buf = np.zeros(secs(6))
    ev = [(0, note(64, 0.6, "square", 0.3)), (1, note(63, 0.6, "square", 0.3)), (2, note(62, 0.6, "square", 0.3)),
          (3, note(61, 1.6, "square", 0.3, wobble=0.02))]
    seq(buf, ev, bpm)
    boom_n = secs(2)
    bt = t_axis(boom_n)
    mix_at(buf, osc(60 * np.exp(-bt * 2) + 25, boom_n) * np.exp(-bt * 2), 3 * 60 / bpm, 0.8)
    return normalize(reverb(distort(buf, 2), 2.0, 0.4), 0.9)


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
    """Deeper, more metallic and glitchier than Sonic.exe's voice."""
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


def xvoice_line(text):
    x = tts(text, speed=96, pitch=14)
    v = xdemon(stutter(x, 0.12))
    v = v + whisper_layer(text, len(v))[::-1] * 0.15  # a reversed whisper under him
    v = rms_level(v, -16)
    v = reverse_swell(v, 1.6, 0.4)
    return normalize(reverb(v, 2.4, 0.35), 0.93)


def xlaugh_from_user():
    """The supplied laugh, dragged an octave down, glitched and crushed."""
    if not os.path.exists(MAIN_LAUGH_SRC):
        return laugh(12, 0.3, 0.16, 15, 40, glitch=True, tail=2.6)
    x = main_laugh()
    low = grain_pitch(x, 2 ** (-7 / 12)) + grain_pitch(x, 2 ** (-14 / 12)) * 0.6
    low = stutter(low, 0.25)
    t = t_axis(len(low))
    low = low * (0.65 + 0.35 * np.sin(2 * np.pi * 40 * t))
    low = bitcrush(distort(low * 1.6, 3.0), 8, 2)
    return normalize(reverb(low, 2.6, 0.4), 0.95)


def xlaugh_synth():
    v = laugh(15, 0.32, 0.12, 8, 34, tail=2.8)
    v = stutter(v, 0.3)
    v = bitcrush(distort(grain_pitch(v, 2 ** (-4 / 12)) * 1.4, 2.8), 8, 2)
    return normalize(v, 0.95)


def music_x_realm():
    """Gray dread: a detuned organ drone, a broken music box, tape stops and static (original)."""
    bpm = 52
    beat = 60 / bpm
    d = 100.0
    n = secs(d)
    t = t_axis(n)
    buf = np.zeros(n)
    organ = sum(osc(f * wow(n, 0.006, 0.07), n, "saw") * a for f, a in ((41.2, 0.5), (43.65, 0.35), (61.7, 0.25), (87.3, 0.15)))
    buf += lowpass(organ, 600) * (0.45 + 0.35 * np.sin(2 * np.pi * t / 31) ** 2)
    phrase = [(0, 64), (1, 67), (2, 70), (3, 69), (4, 64), (5.5, 63), (6, 62), (7, 58),
              (8, 64), (9, 67), (10, 71), (11, 70), (12, 66), (13.5, 63), (14, 61), (15, 52)]
    ev = []
    for rep in range(0, int(d / beat) - 16, 18):
        for b, m in phrase:
            if rng.random() < 0.8:
                ev.append((rep + b + rng.uniform(-0.15, 0.15), bell(m, 2.6, 0.17, rng.normal(0, 30) - rep * 2)))
    seq(buf, ev, bpm)
    for st, txt in ((12, "every world is mine"), (40, "i pull the strings"), (66, "no mercy"), (88, "kneel")):
        w = reverb(grain_pitch(whisper_layer(txt, secs(3)), 0.75)[::-1], 2.8, 0.6)
        mix_at(buf, w, st, 0.16)
    buf += (rng.random(n) > 0.9992) * rng.standard_normal(n) * 0.6 + lowpass(noise(n), 2500) * 0.02
    buf = reverb(buf, 3.4, 0.45)[:n]
    # sudden tape stops and static bursts
    rate = np.ones(n)
    for st in (23.0, 57.0, 81.0):
        a, b = secs(st), secs(st + 1.6)
        rate[a:b] = np.linspace(1.0, 0.15, b - a)
    buf = varispeed(np.concatenate([buf, np.zeros(secs(6))]), rate * wow(n, 0.004, 0.2, 0.006))[:n]
    for st in (23.0, 57.0, 81.0):
        mix_at(buf, fx_static(0.9), st + 1.5, 0.5)
    buf = bitcrush(distort(buf * 1.5, 2.0), 8, 2)
    fade = np.minimum(1, np.minimum(t_axis(len(buf)) / 2.0, (len(buf) / SR - t_axis(len(buf))) / 2.0))
    return rms_level(buf * fade, -19)


def music_x_chase():
    """Merciless: crushed drums, a sliding detuned bass, screeching, stutter cuts (original)."""
    bpm = 172
    beat = 60 / bpm
    bars = 44
    d = bars * 4 * beat
    n = secs(d)
    buf = np.zeros(n)
    kn = secs(0.2)
    kt = t_axis(kn)
    kick = osc(170 * np.exp(-kt * 26) + 38, kn) * np.exp(-kt * 12)
    snare = bandpass(noise(secs(0.18)), 700, 8000) * np.exp(-t_axis(secs(0.18)) * 16)
    ev = []
    bass = [38, 38, 39, 38, 44, 38, 39, 41, 38, 38, 37, 38, 44, 45, 44, 39]
    for bar in range(bars):
        for b in range(4):
            ev.append((bar * 4 + b, kick))
            if b % 2:
                ev.append((bar * 4 + b, snare * 0.5))
            if bar % 2 and b == 3:
                ev.append((bar * 4 + b + 0.5, kick * 0.7))
        for i in range(8):
            m = bass[(bar * 8 + i) % 16]
            ev.append((bar * 4 + i * 0.5, note(m, beat * 0.45, "saw", 0.32, s=0.8, wobble=0.01)))
        if bar % 4 == 2:
            sn = secs(4 * beat)
            sc = osc(np.linspace(midi_hz(96), midi_hz(80), sn) * wow(sn, 0.03, 11, 0), sn, "saw")
            ev.append((bar * 4, lowpass(sc, 7000) * env_adsr(sn, 0.3, 0.2, 0.8, 0.6) * 0.11))
        if bar % 2 == 0:
            for m in (62, 63, 68):
                ev.append((bar * 4 + 1.5, note(m, beat * 0.3, "pulse25", 0.12)))
    seq(buf, ev, bpm)
    buf = stutter(buf, 0.06, 0.05, 0.14)[:n]
    buf = bitcrush(distort(buf * 1.6, 2.6), 7, 2)
    buf = reverb(buf, 1.2, 0.2)[:n]
    return rms_level(buf, -14)


def music_x_disc():
    """The disc spins up into a warped chime that melts into a scream (original)."""
    bpm = 140
    beat = 60 / bpm
    buf = np.zeros(secs(9))
    ev = [(i * 0.5, note(m, beat * 0.45, "pulse25", 0.24)) for i, m in enumerate([60, 63, 67, 72, 75, 79, 84, 78])]
    seq(buf, ev, bpm)
    n = len(buf)
    rate = np.ones(n)
    k = secs(2.0)
    rate[k:] = np.linspace(1.0, 0.18, n - k)
    x = varispeed(np.concatenate([buf, np.zeros(secs(9))]), rate)
    scr = grain_pitch(np.resize(tts("aaaaaaaah", speed=70, pitch=90), secs(2.5)), 2 ** (-5 / 12))
    mix_at(x, distort(scr, 3.0) * np.linspace(0, 1, len(scr)), 4.6, 0.7)
    x = x + fx_static(len(x) / SR) * np.linspace(0, 0.5, len(x))
    return normalize(reverb(bitcrush(x, 7, 2), 2.0, 0.35), 0.92)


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
    creak = bandpass(noise(n), 300, 1400) * (0.5 + 0.5 * np.sin(2 * np.pi * 3.5 * t)) ** 4
    screech = osc(np.linspace(midi_hz(86), midi_hz(91), n) * wow(n, 0.02, 7, 0), n, "saw") * 0.15
    return normalize(reverb((creak * 2 + lowpass(screech, 6000)) * env_adsr(n, 0.2, 0.3, 0.8, 0.6), 1.8, 0.35), 0.85)


XVOICE = {
    "x_iam": "I am Xoniezer.",
    "x_strings": "I pull the strings.",
    "x_every": "Every world is mine.",
    "x_dimension": "There is no dimension I can't reach.",
    "x_poison": "I drank every drop.",
    "x_hate": "I hate all of you.",
    "x_void": "The void answered me.",
    "x_nomercy": "No mercy.",
    "x_remorse": "I feel nothing.",
    "x_see": "I see everything.",
    "x_puppet": "You are my puppet now.",
    "x_kneel": "Kneel.",
    "x_cant_hide": "You can't hide. Not here. Not anywhere.",
    "x_nether": "The Nether won't save you.",
    "x_end": "Even the End belongs to me.",
    "x_kingdom": "Welcome to my kingdom.",
    "x_closer": "Closer.",
    "x_disc": "You played the disc.",
    "x_exe": "Did you think he was the one in control?",
    "x_weak": "You're weak.",
    "x_run": "Run. It won't matter.",
    "x_behind": "Behind you.",
    "x_found": "There you are.",
    "x_again": "Again.",
    "x_liar": "Liar.",
    "x_never": "Never.",
    "x_hello": "Hello again.",
    "x_watch": "Watch closely.",
}


# ============================================================ catalogue
VOICE = {
    "hello": "Hello.",
    "play_with_me": "Do you want to play with me?",
    "i_am_god": "I am god.",
    "too_slow": "You're too slow.",
    "try_again": "Want to try again?",
    "found_you": "Found you.",
    "cant_run": "You can't run.",
    "i_see_you": "I see you.",
    "behind_you": "Behind you.",
    "no_escape": "There is no escape.",
    "lets_play": "Let's play a game.",
    "run": "Run.",
    "dont_turn": "Don't turn around.",
    "hide_seek": "Let's play hide and seek.",
    "ready": "Ready or not, here I come.",
    "welcome": "Welcome to my world.",
    "not_alone": "You are not alone.",
    "join_me": "Join me.",
    "soul": "Your soul is mine.",
    "forever": "Stay here. Forever.",
    "fun": "Isn't this fun?",
    "look_at_me": "Look at me.",
    "too_late": "It's too late.",
    "everywhere": "I'm everywhere.",
    "why_run": "Why are you running?",
    "youre_it": "You're it.",
    "ten_seconds": "I'll give you ten seconds.",
    "come_closer": "Come closer.",
    "let_me_in": "You let me in.",
    "sleep": "Sleep tight.",
    "for_now": "You win. For now.",
    "hear_me": "Can you hear me?",
    "watching": "I'm watching you.",
    "gift": "I left you a gift.",
    "wrong": "Wrong answer.",
    "good": "Good.",
    "boring": "You're boring me.",
    "cant_hide": "You can't hide from me.",
    "nobody": "Nobody is coming to save you.",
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
    music = {"haunt": music_haunt(), "rift": music_rift(), "chase": music_chase(),
             "x_realm": music_x_realm(), "x_chase": music_x_chase()}
    for k, x in music.items():
        define(f"sonicexe.music.{k}", [write_ogg(f"music/{k}", x, q=2)], category="music", stream=True, volume=0.9)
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
