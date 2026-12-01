#!/usr/bin/env python3
"""The Observer's true form, heard (1.8.0): its voice, and the Rift's music. All original — written here and rendered
from oscillators and noise with the instruments of tools/synth_dark.py. No samples, no existing songs.

What it is after: the feel of the horror fan-games where something wearing a friendly face shows what it is — a
voice dropped far too low and torn by a ring modulator, a laugh that is mostly breath and gravel, and under it all
music that does not resolve.

  voice (mono, sounds/observer/true/):
    laugh_1..3   slow, deep, broken laughter
    breath       a long, heavy breath with a growl in it
    roar         a roar that falls away into a scream
    whisper_1..2 whispered, close, wordless
    jumpscare    a screech, a roar and static, crushed, all at once
    blink        its blink-step: air torn and snapping shut
  music (stereo, sounds/observer/music/):
    rift         the Rift itself (96 s, loops): a drone that never settles, clusters of voices swelling, a music box
                 out of tune and slowing, things dragged far off, a heartbeat that stumbles
    true_chase   its true form coming for you (176 bpm, loops): crushed drums, a tritone bass, a choir crying out,
                 a lead that screams upward, the whole thing stuttering

Requires numpy and ffmpeg with libvorbis. Deterministic (seeded).
Usage: python3 tools/synth_true_form.py
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import synth_dark as SD  # noqa: E402
import synth_music as SM  # noqa: E402

SR = SM.SR
secs, midi, osc = SM.secs, SM.midi, SM.osc
add, fit, swell, space, wide, tail_into_start = SD.add, SD.fit, SD.swell, SD.space, SD.wide, SD.tail_into_start
lowpass, highpass, bandpass, formant = SD.lowpass, SD.highpass, SD.bandpass, SD.formant

VOICE = os.path.join(SD.RP, "sounds", "observer", "true")
MUSIC = os.path.join(SD.RP, "sounds", "observer", "music")


def seed(n):
    SD.rng = np.random.default_rng(n)
    return SD.rng


def ring(x, hz):
    """A ring modulator: what makes a voice not a voice."""
    t = np.arange(len(x)) / SR
    return x * np.sin(2 * np.pi * hz * t)


def demon(x, hz=38, keep=0.45):
    return x * keep + ring(x, hz) * (1 - keep)


def ha(note=31, dur=0.34, rough=0.8):
    """One 'ha' of its laugh: a growled vowel, cut short, breath behind it."""
    g = SD.growl(dur, note, rough, "a") * SM.env(secs(dur), a=0.01, d=0.08, s=0.5, r=0.12)
    b = SD.breath(dur, 0.7, 300, 1600)
    return g + b * 0.5


def laugh(v):
    rng = seed(18000 + v)
    n = secs(3.2 + v * 0.6)
    x = np.zeros(n)
    beats = 5 + v
    at = 0.05
    for i in range(beats):
        add(x, ha(31 - i * (1 if v != 1 else 0) - v, 0.3 + rng.uniform(0, 0.08), 0.7 + 0.1 * v) * (1 - 0.08 * i), at)
        at += 0.26 + rng.uniform(-0.03, 0.05) + i * 0.02
    x = demon(x, 33 + 6 * v)
    x = np.tanh(x * 2.2)
    return space(x, 2.4, 0.4, 2400, seed=v)


def breath_long():
    seed(18010)
    d = 5.5
    x = SD.breath(d, 1.0, 180, 1100) + SD.growl(d, 26, 0.5, "u") * 0.25 * swell(secs(d), 0.3, 0.5)
    return space(demon(x, 29, 0.6), 1.8, 0.35, 2000, seed=3)


def roar():
    rng = seed(18020)
    d = 4.2
    x = SD.growl(d, 27, 1.0, "a") + SD.scream(d, 60, 44, "a", 0.7) + bandpass(rng.standard_normal(secs(d)), 700, 400) * 0.5
    x = np.tanh(demon(x, 41, 0.5) * swell(secs(d), 0.05, 0.55) * 2.2)
    return space(x, 3.0, 0.4, 2600, seed=4)


def whisper(v):
    rng = seed(18030 + v)
    d = 2.8 + v * 0.4
    n = secs(d)
    x = np.zeros(n)
    at = 0.1
    while at < d - 0.5:
        w = rng.uniform(0.12, 0.3)
        s = highpass(SD.breath(w, 1.0, 1800, 6500), 1500) * SM.env(secs(w), a=0.02, d=0.05, s=0.6, r=0.06)
        add(x, formant(s * 3, "euao"[int(rng.integers(0, 4))]) * 0.6 + s * 0.4, at)
        at += w + rng.uniform(0.02, 0.18)
    return space(x, 1.2, 0.3, 5000, seed=5 + v)


def jumpscare():
    seed(18040)
    d = 1.8
    x = SD.screech(d, 66, 95, 1.0) + SD.scream(d, 72, 58, "a", 1.0) + SD.static(d, 1.2) + SD.growl(d, 28, 1.0, "a") * 0.9
    x = demon(x, 47, 0.55)
    return np.tanh(SM.crush(x, bits=4, hold=4) * 3.0) * swell(secs(d), 0.005, 0.45)


def blink():
    rng = seed(18050)
    d = 0.7
    n = secs(d)
    t = np.arange(n) / SR
    tear = highpass(rng.standard_normal(n), 2500) * np.exp(-t * 9)
    snap = np.sin(2 * np.pi * (900 - 700 * t / d) * t) * np.exp(-t * 14)
    x = SD.backwards(tear) * 0.6 + snap * 0.7 + SD.static(d, 0.6) * np.exp(-t * 6)
    return space(np.tanh(x * 1.6), 0.6, 0.2, 4000, seed=7)


# ----------------------------------------------------------------------------- music

def rift():
    """The Rift: never settles. 96 s, loops."""
    rng = seed(18100)
    L = 96.0
    n = secs(L)
    m = np.zeros(n)
    m += SD.sub_drone(L, 25, 0.23, 1.0)
    m += SD.sub_drone(L, 31, 0.11, 0.45)                      # a tritone over it, beating
    clusters = [[49, 50, 55], [48, 49, 54, 55], [50, 51, 56], [47, 48, 53, 54]]
    for k, at in enumerate(range(0, 96, 12)):
        add(m, SD.choir(clusters[k % 4], 15.0, "uoao"[k % 4], a=1.5, r=1.8) * 0.5, at)
    # a music box, out of tune, slowing, each time a little more wrong
    tune = [76, 79, 81, 79, 76, 75, 72, 71]
    for k, at in enumerate((7, 38, 70)):
        line = np.zeros(secs(12))
        for i, nt in enumerate(tune):
            add(line, SD.bell(nt - k, 2.4, 1.1) * 0.45, i * (0.55 + 0.18 * k))
        line = SM.wow(line, depth=0.006 + 0.008 * k, rate=0.5)
        add(m, line * 0.5, at)
    # things dragged a long way off; metal struck in the distance
    for at in rng.uniform(4, 90, 7):
        d = rng.uniform(2.5, 4.5)
        drag = lowpass(SD.breath(d, 1.0, 120, 600), 500) * (1 + 0.6 * np.sin(2 * np.pi * 3.1 * np.arange(secs(d)) / SR))
        add(m, drag * 0.25, at)
    for at in rng.uniform(3, 92, 6):
        add(m, lowpass(SD.anvil(int(rng.integers(52, 60)), 0.5), 1800) * 0.35, at)
    # voices: a scream far off, a laugh (its own, far down), a whisper close
    for at in (18, 64):
        add(m, SD.scream(4.0, 71, 57, "a", 0.09), at)
    add(m, fit(laugh(0), secs(4.0)) * 0.18, 44)
    add(m, fit(whisper(0), secs(3.5)) * 0.3, 81)
    # a heartbeat that stumbles
    at = 1.0
    while at < L - 1:
        add(m, SD.heartbeat(0.28), at)
        at += rng.choice([1.05, 1.1, 1.0, 1.6, 0.7])
    for at in (29, 58, 88):
        add(m, SD.static(0.3, 0.35), at)
    m = SM.wow(m, depth=0.004, rate=0.21)
    out = wide(m, 6.0, 0.55, 3000)
    return tail_into_start(out, n)


def true_chase():
    """Its true form coming: 176 bpm, 16 bars, loops."""
    rng = seed(18200)
    bpm = 176.0
    beat = 60 / bpm
    bars = 16
    L = bars * 4 * beat
    n = secs(L)
    m = np.zeros(n)
    bass = [37, 37, 43, 37, 36, 37, 43, 42]
    for b in range(bars):
        t0 = b * 4 * beat
        for i in range(4):
            add(m, SD.kick(1.0), t0 + i * beat)
            if b % 2 or i % 2:
                add(m, SD.kick(0.6), t0 + (i + 0.5) * beat)
        for i in (1, 3):
            snare = highpass(rng.standard_normal(secs(0.2)), 900) * np.exp(-np.arange(secs(0.2)) / SR * 22)
            add(m, SM.crush(snare, bits=5, hold=3) * 0.55, t0 + i * beat)
        for i in range(8):
            nt = bass[(i + (b % 4) * 2) % 8]
            note = osc("saw", SD.detune(nt, 0), beat * 0.45) + osc("saw", SD.detune(nt + 6, 9), beat * 0.45) * 0.6
            note = np.tanh(lowpass(note, 900, 2) * 4) * SM.env(len(note), a=0.002, d=0.08, s=0.7, r=0.02)
            add(m, note * 0.38, t0 + i * beat / 2)
        if b % 4 == 0:
            add(m, SD.choir([61, 64, 67, 68], 4 * beat, "a", a=0.05, r=0.6) * 0.55, t0)
        if b % 4 == 2:
            add(m, SD.organ([49, 55, 56], 2 * beat, a=0.01, r=0.2, bright=1.4) * 0.45, t0 + beat)
        if b % 4 == 3:
            add(m, SD.screech(4 * beat, 64, 92, 0.3), t0)
        if b % 8 == 7:
            add(m, fit(jumpscare(), secs(beat)) * 0.12, t0 + 3 * beat)
    lead = [73, 74, 79, 80, 73, 74, 70, 69]
    for i in range(int(L / beat)):
        if (i // 16) % 2 == 1:
            nt = lead[i % 8]
            s = osc("square", midi(nt), beat * 0.9, duty=0.15) * SM.env(secs(beat * 0.9), a=0.004, d=0.1, s=0.5, r=0.05)
            add(m, SM.crush(s, bits=5, hold=2) * 0.08, i * beat)
    for at in (L * 0.25, L * 0.75):
        m = SM.stutter(m, at, 0.045, 7)
    m = np.tanh(m * 1.35)
    out = wide(m, 2.2, 0.26, 5200)
    return tail_into_start(out, n)


def main():
    out = []
    for v in range(3):
        out.append(SD.write_stereo(os.path.join(VOICE, f"laugh_{v + 1}.ogg"), laugh(v), peak=0.85))
    out.append(SD.write_stereo(os.path.join(VOICE, "breath.ogg"), breath_long(), peak=0.8))
    out.append(SD.write_stereo(os.path.join(VOICE, "roar.ogg"), roar(), peak=0.9))
    for v in range(2):
        out.append(SD.write_stereo(os.path.join(VOICE, f"whisper_{v + 1}.ogg"), whisper(v), peak=0.75))
    out.append(SD.write_stereo(os.path.join(VOICE, "jumpscare.ogg"), jumpscare(), peak=0.92))
    out.append(SD.write_stereo(os.path.join(VOICE, "blink.ogg"), blink(), peak=0.8))
    out.append(SD.write_stereo(os.path.join(MUSIC, "rift.ogg"), rift()))
    out.append(SD.write_stereo(os.path.join(MUSIC, "true_chase.ogg"), true_chase()))
    for p in out:
        print(os.path.relpath(p, SD.ROOT))


if __name__ == "__main__":
    main()
