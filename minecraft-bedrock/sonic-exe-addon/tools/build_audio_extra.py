#!/usr/bin/env python3
"""Extra sounds (run after build_audio.py; it merges into sound_definitions.json).

v3.2
  sonicexe.fx.ring_loss   rings bursting out of you: a sparkling chime that sours as it falls
  sonicexe.fx.scream      a distorted scream, right in your ear
  sonicexe.fx.bones       bones cracking out of the ground
v3.3
  sonicexe.music.zone       his corrupted overworld zone: a bright "hill zone" chiptune left to rot -
                            slowed, detuned, crushed and decaying, with long stretches of dead air (loop)
  sonicexe.music.x_zone     Xoniezer's zone: a detuned music-box / carousel waltz for a puppet theatre,
                            over a gray drone, with the strings creaking (loop)
  sonicexe.music.dream      dragged into a dream: a muffled, underwater lullaby going wrong (loop)
  sonicexe.music.fake_hill  (record) the fake "normal Sonic" tune: clean and happy, then it sags,
                            crushes and dissolves into a low scream
  sonicexe.fx.*             smoke, charge, counter, soul, warp, flesh, invis, chaos, time_stop,
                            heartbeat, whispers, dream
  voices                    Lord X style lines for Sonic.exe, calm-god lines for Xoniezer, and
                            fake_hey: the fake, friendly Sonic before he turns (no demon at all)

All melodies here are original (the "hill" tune, the waltz and the lullaby were written for this
add-on; none of them is a Sega, Sonic or FNF tune).
"""
import json
import os
import shutil

import numpy as np
from scipy.signal import butter, lfilter

import build_audio as A

RP = A.RP
SR = A.SR
rng = A.rng

VOICE = {
    "one_more_time": "One more time.",
    "game_over": "Game over.",
    "play_again": "Again. And again. And again.",
    "look_up": "Look up.",
    "run_from_god": "Run from God? Cute.",
    "youre_mine": "You're mine.",
    "hill_act": "Hill. Act one. Your last.",
    "dont_look_up": "Don't look up.",
    # v3.3
    "my_zone": "My zone. My rules.",
    "thief": "Thief. I'll take a hand for that.",
    "gotcha": "Gotcha.",
    "which_one": "Which one's real?",
    "pathetic": "Pathetic.",
    "my_rules": "My world now. My rules.",
    "soul_taste": "Your soul tastes like fear.",
    "dream_of_me": "Sleep. Dream of me.",
    "wake_up": "Wake up. Oh. You can't.",
    "hold_still": "Hold still.",
    "knees": "On your knees.",
    "emerald_mine": "That emerald is mine. So are you.",
    "now_god": "Now you know how God feels.",
    "smell_you": "I can smell you.",
    "fragile": "So fragile.",
    "your_bones": "I'll wear your bones.",
    "not_real": "None of this is real. Except me.",
}
XVOICE = {
    "x_dance": "Dance for me.",
    "x_come_here": "Come here, puppet.",
    "x_mouth": "Step inside. My mouth is a door.",
    # v3.3
    "x_beautiful": "Your blood is the only beautiful thing about you.",
    "x_justice": "This is justice.",
    "x_ideal": "A world without mortals. How ideal.",
    "x_sin": "Your existence is the sin.",
    "x_soul": "Your soul belongs on my strings.",
    "x_dream": "Dream, mortal. I live there now.",
    "x_predictable": "Predictable.",
    "x_which": "Which of us is real? Neither, for you.",
    "x_garden": "You trespass in my garden.",
    "x_thief": "A thief. Then I'll take your hands.",
    "x_bend": "Your world bends to my will.",
    "x_mortal": "Mortal.",
    "x_gods": "Gods do not bleed. You do.",
    "x_silence": "Silence. Your screaming is ugly.",
}
FAKE = {"fake_hey": "Hey! Over here! Come play!"}


# ============================================================ v3.2 effects
def fx_ring_loss():
    n = A.secs(1.4)
    buf = np.zeros(n)
    notes = [88, 86, 83, 81, 79, 76, 74, 71]
    for i, m in enumerate(notes):
        tone = A.bell(m, 0.32, vol=0.32, detune=-9.0 * i)  # the further it falls, the more out of tune
        A.mix_at(buf, tone, i * 0.045)
    buf = A.bitcrush(buf, bits=7, hold=2)
    buf = A.reverb(buf, decay=1.2, wet=0.3)
    return A.normalize(buf, 0.85)


def fx_scream():
    n = A.secs(1.5)
    t = A.t_axis(n)
    glide = 220 + 680 * np.clip(t / 0.35, 0, 1) - 120 * np.clip((t - 0.9) / 0.6, 0, 1)
    vib = 1 + 0.03 * np.sin(2 * np.pi * 7.5 * t)
    phase = np.cumsum(glide * vib) / SR
    saw = 2 * (phase % 1.0) - 1
    noise = A.noise(n)
    formant = A.bandpass(noise, 900, 2600) * 0.9
    x = saw * 0.6 + formant * 0.8 + A.bandpass(noise, 2400, 5200) * 0.4
    env = A.env_adsr(n, 0.02, 0.2, 0.85, 0.45)
    x = A.distort(x * env, 6.0)
    x = A.bitcrush(x, bits=6, hold=3)
    x = A.reverb(x, decay=1.4, wet=0.25)
    return A.normalize(x, 0.92)


def fx_bones():
    n = A.secs(0.9)
    buf = np.zeros(n)
    r = np.random.default_rng(5)
    for i in range(7):
        k = A.secs(r.uniform(0.02, 0.06))
        crack = A.highpass(A.noise(k), 1800) * np.exp(-np.linspace(0, 9, k))
        A.mix_at(buf, crack * r.uniform(0.5, 1.0), r.uniform(0.0, 0.5))
    t = A.t_axis(n)
    thud = np.sin(2 * np.pi * (70 - 30 * t) * t) * np.exp(-t * 8) * 0.9
    buf += thud
    return A.normalize(A.distort(buf, 2.0), 0.9)


# ============================================================ helpers
def swept_band(x, f0, f1, width=0.6, block=256, curve=1.0):
    """Band-pass with a centre gliding exponentially from f0 to f1 (filter state carried across blocks)."""
    n = len(x)
    out = np.zeros(n)
    nb = max(1, (n + block - 1) // block)
    zi = np.zeros(4)
    for k in range(nb):
        u = (k / max(1, nb - 1)) ** curve
        fc = f0 * (f1 / f0) ** u
        lo, hi = max(20.0, fc * (1 - width / 2)), min(SR / 2 * 0.98, fc * (1 + width / 2))
        b, a = butter(2, [lo / (SR / 2), hi / (SR / 2)], "band")
        seg = x[k * block:(k + 1) * block]
        y, zi = lfilter(b, a, seg, zi=zi)
        out[k * block:k * block + len(seg)] = y
    return out


def fit(x, d, fade=0.3):
    """Cut a sound to d seconds, fading out over the last `fade` seconds."""
    x = np.asarray(x[: A.secs(d)], float).copy()
    f = min(len(x), A.secs(fade))
    x[len(x) - f:] *= np.linspace(1, 0, f) ** 1.5
    return x


def muffle(x, lo=500.0, hi=3000.0, amount=None):
    """Underwater: crossfade between a dark and a less dark low-pass (amount 0 = hi, 1 = lo; may be an array)."""
    a = np.clip(np.broadcast_to(np.asarray(1.0 if amount is None else amount, float), (len(x),)), 0, 1)
    return A.lowpass(x, lo, 2) * a + A.lowpass(x, hi, 2) * (1 - a)


def slowed(x, r):
    """Constant varispeed: r < 1 is slower and lower, like a tired tape."""
    return A.varispeed(np.concatenate([x, np.zeros(8)]), np.full(int(len(x) / r), r))


def bubbles(n, count, lo=250, hi=1400, start=0.0, end=None):
    buf = np.zeros(n)
    end = n / SR if end is None else end
    for _ in range(count):
        m = A.secs(rng.uniform(0.02, 0.07))
        tt = A.t_axis(m)
        f = rng.uniform(lo, hi) * (1 + 1.5 * tt / tt[-1])
        A.mix_at(buf, np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * rng.uniform(30, 70)), rng.uniform(start, end), rng.uniform(0.2, 0.6))
    return buf


def low_scream(d=4.0):
    """A low, wrecked scream: a real 'aah' dragged down, scraped raw and rattling, over a howling saw cluster."""
    x = A.tts("aaaaaaaaaaaaah", "mb-us2", 80, 60, 140)
    x = np.resize(x, A.secs(d))
    v = A.fp_shift(x, -9, -3)
    v = v * 0.6 + A.roughen(v, 0.85) * 0.7
    n = len(v)
    v = v * A.fry(n, 30, 0.45, 0.6)
    t = A.t_axis(n)
    howl = sum(A.osc(f * (1 + 0.02 * np.sin(2 * np.pi * 5.5 * t + i)), n, "saw") for i, f in enumerate((92, 97.5, 138)))
    v = A.unit(v) + A.lowpass(howl, 1800) * 0.12
    return A.distort(A.unit(v) * 2.2, 2.4)


def music_box(m, dur, vol, det=0.0):
    """A cheap music-box tine: bell partials plus the tiny pluck of the comb."""
    x = A.bell(m, dur, vol, det)
    k = A.secs(0.004)
    x[:k] += A.highpass(A.noise(k), 3000) * vol * 0.4
    return x


def calliope(m, dur, vol, det=0.0, vib=0.006):
    """A band-organ pipe: a breathy, slightly unsteady flue tone."""
    n = A.secs(dur)
    t = A.t_axis(n)
    f = A.midi_hz(m) * 2 ** (det / 1200) * (1 + vib * np.sin(2 * np.pi * 5.6 * t + rng.uniform(0, 6)))
    x = A.osc(f, n) + 0.45 * A.osc(f * 2, n) + 0.2 * A.osc(f * 3, n) + 0.08 * A.osc(f * 4, n)
    x += A.bandpass(A.noise(n), 900, 3500) * 0.05
    return x * A.env_adsr(n, 0.025, 0.06, 0.8, min(0.08, dur * 0.4)) * vol


def ratchet(d=1.4, rate=14.0):
    """Someone winding the music box: a wooden ratchet clicking under the key."""
    buf = np.zeros(A.secs(d))
    t = 0.0
    while t < d - 0.05:
        k = A.secs(0.006)
        click = A.bandpass(A.noise(k), 1800, 5200) * np.exp(-A.t_axis(k) * 900)
        A.mix_at(buf, click, t, rng.uniform(0.5, 1.0))
        t += 1 / (rate * rng.uniform(0.8, 1.2))
    return A.unit(A.reverb(buf, 0.4, 0.2)[: len(buf)])


def chip_kick():
    return A.kick_drum(130, 48, 0.12, 30)


def chip_snare():
    return A.bandpass(A.noise(A.secs(0.09)), 1500, 8000) * np.exp(-A.t_axis(A.secs(0.09)) * 35)


def chip_hat():
    return A.highpass(A.noise(A.secs(0.025)), 7000) * np.exp(-A.t_axis(A.secs(0.025)) * 160)


# ============================================================ the hill tune (original)
HILL_LEAD = [  # Bb major, 4/4: (beat, midi, beats)
    (0, 74, 0.5), (0.5, 77, 0.5), (1, 82, 1), (2, 81, 0.5), (2.5, 79, 0.5), (3, 77, 1),
    (4, 79, 0.75), (4.75, 77, 0.25), (5, 74, 1), (6, 70, 0.5), (6.5, 72, 0.5), (7, 74, 1),
    (8, 75, 0.5), (8.5, 79, 0.5), (9, 82, 1), (10, 84, 0.5), (10.5, 82, 0.5), (11, 79, 0.5), (11.5, 77, 0.5),
    (12, 77, 1.5), (13.5, 76, 0.5), (14, 77, 0.5), (14.5, 79, 0.5), (15, 81, 1),
    (16, 82, 0.5), (16.5, 81, 0.5), (17, 79, 0.5), (17.5, 77, 0.5), (18, 74, 1), (19, 77, 1),
    (20, 74, 0.5), (20.5, 72, 0.5), (21, 69, 1), (22, 74, 0.5), (22.5, 77, 0.5), (23, 81, 1),
    (24, 79, 0.5), (24.5, 75, 0.5), (25, 72, 0.5), (25.5, 75, 0.5), (26, 79, 1), (27, 77, 0.5), (27.5, 75, 0.5),
    (28, 74, 1), (29, 72, 0.5), (29.5, 69, 0.5), (30, 70, 2),
]
HILL_CHORDS = [  # per bar: bass root, arpeggio triad  (Bb  Gm  Eb  F  Bb  Dm  Cm  F)
    (46, (58, 62, 65)), (43, (55, 58, 62)), (39, (55, 58, 63)), (41, (57, 60, 65)),
    (46, (58, 62, 65)), (38, (57, 62, 65)), (36, (55, 60, 63)), (41, (57, 60, 65)),
]


def hill_tune(bpm=140, bars=8, det=None, ghost=0.0, drop=0.0, wobble=0.0, drums=True, bright=1.0):
    """The bright, bouncy 'hill zone' tune. det(beat) -> cents; ghost = level of a quarter-tone twin;
    drop = chance any note goes missing; wobble = tape-ish vibrato on the lead."""
    beat = 60 / bpm
    det = det or (lambda b: 0.0)
    buf = np.zeros(A.secs(bars * 4 * beat + 1.2))
    lead = [(b + 32 * k, m, ln) for k in range((bars + 7) // 8) for b, m, ln in HILL_LEAD]
    for b, m, ln in lead:
        if b >= bars * 4 or rng.random() < drop:
            continue
        d = det(b)
        A.mix_at(buf, A.note(m, ln * beat * 0.92, "pulse25", 0.2, s=0.65, detune=d, wobble=wobble), b * beat)
        A.mix_at(buf, A.note(m + 12, ln * beat * 0.5, "square", 0.03 * bright, detune=d), b * beat)
        if ghost:
            A.mix_at(buf, A.note(m, ln * beat * 0.9, "pulse25", 0.2 * ghost, detune=d + 50, wobble=wobble * 1.5), b * beat + 0.012)
    for bar in range(bars):
        root, triad = HILL_CHORDS[bar % 8]
        d = det(bar * 4)
        for i in range(8):
            if rng.random() < drop * 0.5:
                continue
            A.mix_at(buf, A.note(root + (0, 12, 7, 12)[i % 4], beat * 0.42, "tri", 0.3, s=0.8, detune=d), (bar * 4 + i * 0.5) * beat)
        for i in range(16):
            if rng.random() < drop:
                continue
            m = triad[i % 3] + (12 if (i // 3) % 2 else 0)
            A.mix_at(buf, A.note(m, beat * 0.2, "square", 0.045 * bright, detune=d), (bar * 4 + i * 0.25) * beat)
        if drums:
            for b in range(4):
                at = (bar * 4 + b) * beat
                if b in (0, 2):
                    A.mix_at(buf, chip_kick(), at, 0.5)
                if b in (1, 3):
                    A.mix_at(buf, chip_snare(), at, 0.22)
                A.mix_at(buf, chip_hat(), at, 0.08)
                A.mix_at(buf, chip_hat(), at + beat / 2, 0.06)
    return buf


def music_zone():
    """His corrupted overworld zone (original): the bright hill tune, left out to rot. Three passes,
    each slower, flatter, more crushed and missing more notes, with long stretches of dead air
    between them where only the hiss, the wind and something far away are left. Seamless loop."""
    L = 78.0
    n = A.secs(L)
    out = np.zeros(n + A.secs(10))
    p1 = hill_tune(140, 8, det=lambda b: -0.8 * b, ghost=0.15, drop=0.03, wobble=0.004)
    p1 = slowed(p1, 0.70)
    p1 = A.corrupt(p1, bits=7.0, swing=0.6, rate=12000, mix=0.6, drive=1.4, tone=10000)
    p1 = A.tape(p1, wow=0.004, wow_hz=0.5, drift=0.006, sags=((9.0, 0.05, 3.5),))
    A.mix_at(out, p1, 0.3)
    p2 = hill_tune(140, 8, det=lambda b: -30 - 1.6 * b + rng.normal(0, 12), ghost=0.45, drop=0.14, wobble=0.009)
    p2 = slowed(p2, 0.66)
    p2 = A.corrupt(p2, bits=5.0, swing=1.0, rate=7000, mix=0.75, drive=2.0, tone=9000)
    p2 = A.tape(p2, wow=0.006, wow_hz=0.4, drift=0.01, sags=((5.5, 0.08, 4.0), (15.0, 0.1, 3.0)))
    p2 = A.tape_stop(p2, 11.0, stop=1.2, gap=1.5, spin=0.3)
    p2 = A.dropouts(p2, 4)
    A.mix_at(out, p2, 30.0)
    p3 = hill_tune(140, 4, det=lambda b: -75 - 4 * b + rng.normal(0, 25), ghost=0.8, drop=0.3, wobble=0.015, drums=False)
    p3 = slowed(p3, 0.5)
    p3 = A.corrupt(p3, bits=4.0, swing=0.8, rate=4000, mix=0.85, drive=2.6, tone=7500)
    p3 = A.tape_stop(p3, len(p3) / SR - 2.6, stop=1.8, gap=30, spin=0)
    A.mix_at(out, p3 * A.ramp(len(p3), 0.5, 1.0, 0.0, 3.0), 59.0)
    out = A.fold(out, n)
    # the dead air: tape hiss, wind, a sub hum, and things far away
    wind = A.bandpass(A.noise(n), 180, 900) * (0.5 + 0.5 * A.smooth_mod(n, 0.05)) * 0.035
    out += A.lowpass(A.noise(n), 5000) * 0.006 + A.crackle(n, 0.9996, 0.25, 0.0) + wind
    out += A.sub_drone(n, 29.14, True) * 0.03 * (0.6 + 0.4 * A.lfo(n, 0.05, True))
    A.mix_at(out, A.reverb(music_box(77, 2.5, 0.25, -60), 3.0, 0.7), 23.0, 0.35)
    A.mix_at(out, A.reverb(A.whisper_layer("too slow", A.secs(2.0))[::-1], 2.5, 0.6), 25.5, 0.12)
    A.mix_at(out, A.reverb(A.squelch(0.6), 2.0, 0.6), 54.0, 0.08)
    A.mix_at(out, A.lowpass(A.heartbeat(0.9), 300), 56.2, 0.25)
    A.mix_at(out, A.reverb(A.whisper_layer("you are it", A.secs(2.0)), 2.5, 0.6), 75.0, 0.08)
    out = A.loop_reverb(out, decay=2.2, wet=0.25)
    out = A.loop_fx(lambda s: A.highpass(s, 25), out)
    return A.rms_level(out, -21)


def fake_hill_music():
    """The fake 'normal Sonic' tune (original): starts clean, bright and happy... then the tape sags,
    a quarter-tone twin creeps in, the bits fall away and it all dissolves into a low scream."""
    bpm = 150
    d = 20.0
    n = A.secs(d)
    t = A.t_axis(n)
    tune = hill_tune(bpm, 10, bright=1.2)
    twin = hill_tune(bpm, 10, det=lambda b: 50.0, drop=0.15, drums=False)
    rate = 1 - 0.55 * np.clip((t - 9.0) / 6.0, 0, 1) ** 1.3 - 0.25 * np.clip((t - 15.0) / 3.5, 0, 1)
    rate *= 1 + 0.03 * np.sin(2 * np.pi * 4.5 * t) * np.clip((t - 9.0) / 3.0, 0, 1)
    pad = np.zeros(A.secs(20))
    x = A.varispeed(np.concatenate([tune, pad]), rate)[:n]
    tw = A.varispeed(np.concatenate([twin, pad]), rate * 0.997)[:n]
    x = np.concatenate([x, np.zeros(n - len(x))]) + np.concatenate([tw, np.zeros(n - len(tw))]) * A.ramp(n, 0.0, 0.55, 9.0, 14.0)
    x = A.unit(x)
    crushed = A.crush(x, A.ramp(n, 10, 3.5, 9.0, 16.5), A.ramp(n, 16000, 2000, 9.0, 17.5, 0.7))
    x = x * A.ramp(n, 1.0, 0.25, 9.0, 13.0) + crushed * A.ramp(n, 0.0, 0.75, 9.0, 13.0)
    x = x + A.distort(x * 2.5, 2.5) * A.ramp(n, 0.0, 0.3, 11.0, 16.0)
    x = A.tape_stop(x, 17.6, stop=1.6, gap=10, spin=0)
    scream = low_scream(5.6)
    env = np.minimum(1, A.t_axis(len(scream)) / 2.6) ** 1.5 * np.clip((5.6 - A.t_axis(len(scream))) / 1.2, 0, 1)
    A.mix_at(x, scream * env, 14.2, 0.75)
    A.mix_at(x, A.heartbeat(0.9), 12.6, 0.5)
    A.mix_at(x, A.heartbeat(0.85), 13.5, 0.6)
    x = A.reverb(x, 1.2, 0.18)[:n]
    x = A.lowpass(x, 11000)
    return A.normalize(A.trim_tail(x, -60), 0.9)


# ============================================================ Xoniezer's waltz (original)
WALTZ = [  # A harmonic minor, 3/4: (beat, midi, beats)
    (0, 69, 1), (1, 72, 1), (2, 76, 1), (3, 75, 2), (5, 76, 1), (6, 77, 1), (7, 76, 1), (8, 72, 1), (9, 71, 3),
    (12, 68, 1), (13, 71, 1), (14, 74, 1), (15, 73, 2), (17, 74, 1), (18, 76, 1), (19, 74, 1), (20, 71, 1), (21, 69, 3),
    (24, 81, 1), (25, 80, 1), (26, 81, 1), (27, 84, 2), (29, 83, 1), (30, 81, 1), (31, 77, 1), (32, 76, 1), (33, 75, 3),
    (36, 76, 1), (37, 77, 1), (38, 76, 1), (39, 72, 2), (41, 71, 1), (42, 69, 1), (43, 68, 1), (44, 65, 1), (45, 64, 3),
]
WALTZ_CHORDS = [  # per bar: oom (bass), pah-pah (chord)   Am Am F E | E7 A7 E7 Am | Am Am Dm B7 | E Am Dm E7
    (45, (57, 60, 64)), (45, (57, 60, 64)), (41, (57, 60, 65)), (40, (56, 59, 64)),
    (40, (56, 59, 62)), (45, (55, 61, 64)), (40, (56, 59, 62)), (45, (57, 60, 64)),
    (45, (57, 60, 64)), (45, (57, 60, 64)), (38, (57, 62, 65)), (35, (54, 57, 63)),
    (40, (56, 59, 64)), (45, (57, 60, 64)), (38, (56, 62, 65)), (40, (56, 59, 62)),
]


def music_x_zone():
    """Xoniezer's zone (original): a puppet-theatre waltz. A music box plays it, then a carousel
    organ of detuned pipes takes it (its quarter-tone twin beside it), the box is wound again
    in a gray interlude while the strings creak, and finally it plays alone and winds down,
    slower and flatter, until it stops on a chord that never resolves. Seamless loop."""
    bpm = 132
    beat = 60 / bpm
    bar_len = 3 * beat
    L = 78.0
    n = A.secs(L)
    buf = np.zeros(n + A.secs(8))

    def oompah(start, det, vol=1.0):
        for bar, (root, chord) in enumerate(WALTZ_CHORDS):
            at = start + bar * bar_len
            A.mix_at(buf, A.note(root, beat * 0.8, "tri", 0.22 * vol, a=0.01, s=0.7, detune=det(bar)), at)
            for k in (1, 2):
                for m in chord:
                    A.mix_at(buf, calliope(m, beat * 0.45, 0.035 * vol, det(bar) + rng.normal(0, 6)), at + k * beat)

    # pass 1: the music box, a little out of tune, over a soft oom-pah-pah
    p1 = 0.0
    for b, m, ln in WALTZ:
        if rng.random() < 0.96:
            A.mix_at(buf, music_box(m + 12, 1.6, 0.16, rng.normal(0, 10)), p1 + b * beat)
    oompah(p1, lambda bar: 0.0, 0.7)
    # pass 2: the carousel organ, its pipes paired a few cents apart plus a quarter-tone ghost, sliding flatter
    p2 = 16 * bar_len
    for b, m, ln in WALTZ:
        det = -45 * (b / 48) + rng.normal(0, 6)
        for d2, v in ((-12, 0.06), (12, 0.06), (50, 0.035)):
            A.mix_at(buf, calliope(m, ln * beat * 0.92, v, det + d2, 0.009), p2 + b * beat)
        if b % 3 == 0 and rng.random() < 0.7:
            A.mix_at(buf, music_box(m + 24, 1.2, 0.07, det + rng.normal(0, 15)), p2 + b * beat)
    oompah(p2, lambda bar: -45 * bar / 16)
    # interlude: gray, the box being wound, a few stray notes, whispers
    p3 = 32 * bar_len
    A.mix_at(buf, ratchet(1.6), p3 + 2.0, 0.22)
    for k, m in enumerate((76, 75, 71, 68)):
        A.mix_at(buf, A.reverb(music_box(m + 12, 2.0, 0.12, rng.normal(-30, 25)), 2.0, 0.5), p3 + 4.2 + k * rng.uniform(0.8, 1.0))
    A.mix_at(buf, A.reverb(A.ghost_whispers(["dance", "puppet", "dance for me"], 3.0), 2.0, 0.5), p3 + 1.0, 0.18)
    # pass 4: the box alone, winding down - every beat a little longer, notes going missing, sagging flat
    p4 = 38 * bar_len
    last = 36

    def when(b):
        return p4 + sum(beat * (1 + 0.85 * (k / last) ** 1.3) for k in range(int(b)))

    for b, m, ln in WALTZ:
        if b >= last:
            break
        u = b / last
        if rng.random() < 0.97 - 0.3 * u:
            A.mix_at(buf, music_box(m + 12, 1.8, 0.16, -20 - 70 * u ** 1.5 + rng.normal(0, 12)), when(b))
    for k, m in enumerate((75, 78, 81, 83)):  # the B7 it stops on, never resolving
        A.mix_at(buf, A.reverb(music_box(m + 12, 3.2, 0.09, -95 + rng.normal(0, 15)), 2.5, 0.5), when(33) + 0.03 * k)
    # under all of it: the gray drone, a gray choir breathing, and the strings creaking
    drone = sum(A.osc(f * (1 + 0.005 * A.lfo(n, 0.06, True, i)), n, "saw") * a
                for i, (f, a) in enumerate(((41.2, 0.5), (43.65, 0.35), (82.4, 0.15), (87.3, 0.1))))
    buf[:n] += A.lowpass(drone, 480) * (0.32 + 0.18 * A.lfo(n, 2 / L * 1.0, True) ** 2) + A.sub_drone(n, 41.2, True) * 0.08
    for st in (3.0, 40.0):
        c = A.choir([52, 53, 59], 16.0, "u", detune=20)
        A.mix_at(buf, c * np.sin(np.pi * A.t_axis(len(c)) / 16.0) ** 2, st, 0.07)
    for st in (8.0, 19.5, 33.0, 44.5, 47.0, 58.0, 68.5):
        A.mix_at(buf, A.reverb(A.creak(rng.uniform(1.0, 2.0), 12, 50), 1.5, 0.35), st + rng.uniform(-0.5, 0.5), 0.13)
    buf[:n] += A.crackle(n, 0.9995, 0.3, 0.01)
    buf = A.fold(buf, n)
    buf = A.loop_reverb(buf, decay=2.4, wet=0.35)
    buf = A.corrupt(buf, bits=6.0, swing=1.0, rate=9000, rate_swing=0.35, mix=0.6, drive=1.7, tone=9500, loop=True)
    buf = A.tape(buf, wow=0.005, wow_hz=0.55, flutter=0.002, drift=0.006, sags=((27.0, 0.05, 4.0), (60.0, 0.06, 5.0)), loop=True)
    buf = A.tape_stop(buf, p3 - 1.4, stop=1.3, gap=0.6, spin=0.3)
    buf = A.dropouts(buf, 5, clear=(0, L, p3))
    return A.rms_level(buf, -20)


# ============================================================ the dream lullaby (original)
LULLABY = [  # F major, 3/4: (beat, midi, beats)
    (0, 72, 2), (2, 69, 1), (3, 70, 1), (4, 69, 1), (5, 67, 1), (6, 65, 2), (8, 69, 1), (9, 72, 3),
    (12, 74, 2), (14, 72, 1), (15, 70, 1), (16, 69, 1), (17, 67, 1), (18, 69, 2), (20, 67, 1), (21, 65, 3),
]
LULL_CHORDS = [(41, (53, 57, 60)), (46, (53, 58, 62)), (41, (53, 57, 60)), (48, (52, 55, 60)),
               (50, (53, 57, 62)), (46, (53, 58, 62)), (48, (52, 55, 60)), (41, (53, 57, 60))]
WRONG = {72: 71, 69: 68, 65: 64, 74: 73}   # phrase 2: a semitone sour
WORSE = {72: 66, 69: 63, 65: 59, 74: 68, 70: 64, 67: 61}   # phrase 3: tritones


def music_dream():
    """Dragged into a dream (original): a lullaby heard from underwater. Three verses; the second
    goes sour, the third falls apart into tritones while the dream's heart stumbles and something
    huge breathes under it. Muffled, wobbling, crushed. Seamless loop."""
    bpm = 84
    beat = 60 / bpm
    L = 57.0
    n = A.secs(L)
    t = A.t_axis(n)
    buf = np.zeros(n + A.secs(8))
    start = 0.0
    for v in range(3):
        drag = 1 + 0.05 * v
        for b, m, ln in LULLABY:
            if v == 1 and b in (2, 8, 14, 21):
                m = WRONG.get(m, m)
            if v == 2:
                m = WORSE.get(m, m) if rng.random() < 0.6 else m
                if rng.random() < 0.15:
                    continue
            det = -15 * v - 25 * v * (b / 24) + rng.normal(0, 6 + 6 * v)
            at = start + b * beat * drag
            A.mix_at(buf, music_box(m + 12, 2.4, 0.2, det), at)
            A.mix_at(buf, A.note(m, ln * beat * drag, "tri", 0.12, a=0.05, s=0.8, detune=det), at)
            if v:
                A.mix_at(buf, music_box(m + 12, 2.0, 0.06 * v, det + 50), at + 0.015)
        for bar, (root, triad) in enumerate(LULL_CHORDS):
            at = start + bar * 3 * beat * drag
            A.mix_at(buf, A.note(root - 12, 3 * beat * drag, "sine", 0.25, a=0.2, s=0.9, detune=-20 * v), at)
            for k, m in enumerate(triad):
                if v == 2:
                    m = m + rng.choice([0, 0, 1, -1, 6])
                A.mix_at(buf, A.note(m, beat * 0.9 * drag, "tri", 0.05, a=0.02, detune=-20 * v), at + k * beat * drag)
        start += 24 * beat * drag
    swell = np.clip((t - 36) / 12, 0, 1) * np.clip((L - 0.5 - t) / 6.0, 0, 1)   # rises in verse three, gone by the seam
    buf[:n] += A.sub_drone(n, 34.65, True) * (0.03 + 0.12 * swell)
    growl = A.lowpass(A.osc(43.65 * (1 + 0.01 * A.lfo(n, 0.3, True)), n, "saw"), 300) * swell ** 2
    buf[:n] += A.distort(growl * 2, 2) * 0.12
    hb = A.fold(A.heartbeats(n, bpm=58, wander=0.25, skip=0.12, stumble=0.25, pitch=0.85), n)
    buf[:n] += A.lowpass(hb, 180) * 0.35
    buf[:n] += bubbles(n, 26) * 0.18
    for st, txt in ((7.0, "sleep"), (21.0, "dream of me"), (37.0, "you cant wake up"), (47.0, "stay")):
        A.mix_at(buf, A.reverb(A.whisper_layer(txt, A.secs(2.5))[::-1], 2.0, 0.6), st, 0.14)
    buf = A.fold(buf, n)
    # underwater: muffled with a slowly moving surface, chorused, wobbling
    buf = A.loop_fx(lambda s: muffle(s, 550, 1600, 0.5 + 0.5 * np.tile(A.lfo(n, 0.09, True), 2)), buf)
    buf = buf * 0.7 + A.mod_delay(np.concatenate([buf, buf]), 18, 6, 0.21)[n:] * 0.4
    buf = A.loop_reverb(buf, decay=3.0, wet=0.4)
    bits = 6.5 - 2.0 * np.clip((t - 18) / 26, 0, 1) * np.clip((L - 1.0 - t) / 5.0, 0, 1)
    buf = A.corrupt(buf, bits=bits, swing=0.6, rate=7000, rate_swing=0.3, mix=0.6, drive=1.5, tone=6000, loop=True)
    buf = A.tape(buf, wow=0.012, wow_hz=0.25, flutter=0.002, drift=0.01, sags=((24.0, 0.04, 6.0), (41.0, 0.07, 7.0)), loop=True)
    return A.rms_level(buf, -21)


# ============================================================ v3.3 effects
def fx_smoke():
    """Vanishing in black smoke: a low thump, a whoosh that boils up and away, a hiss."""
    d = 1.05
    n = A.secs(d)
    t = A.t_axis(n)
    m = A.secs(0.35)
    tm = A.t_axis(m)
    thump = np.sin(2 * np.pi * np.cumsum(32 + 70 * np.exp(-tm * 14)) / SR) * np.exp(-tm * 11)
    whoosh = swept_band(A.noise(n), 260, 3800, 0.9) * np.clip(t / 0.12, 0, 1) * np.clip((0.95 - t) / 0.6, 0, 1) ** 1.5
    hiss = A.highpass(A.noise(n), 3500) * np.exp(-np.maximum(0, t - 0.06) * 5) * (t > 0.04)
    puff = A.lowpass(A.noise(n), 380) * np.exp(-t * 9)
    x = A.unit(whoosh) * 0.8 + A.unit(hiss) * 0.22 + A.unit(puff) * 0.6
    x[:m] += A.distort(thump * 1.5, 1.8) * 0.9
    x = A.crush(A.unit(x), 7, 16000) * 0.5 + A.unit(x) * 0.5
    return A.normalize(fit(A.reverb(x, 0.6, 0.2), 1.1, 0.3), 0.85)


def fx_charge():
    """Charging up, then bursting forward: a rising whoosh and engine-whine under a throat growl, then the burst."""
    d = 1.45
    n = A.secs(d)
    t = A.t_axis(n)
    hit = 1.0
    rise = np.clip(t / hit, 0, 1) ** 2 * (t < hit)
    whoosh = swept_band(A.noise(n), 220, 6000, 0.7) * rise
    whine = sum(A.osc(np.geomspace(55, 240, n) * 2 ** (c / 1200), n, "saw") for c in (-14, 0, 17)) * rise
    growl_src = A.tts("grrrraaaaaagh", "mb-us2", 80, 0, 140)
    g = A.fp_shift(growl_src, -8, -2)
    g = A.unit(g * 0.6 + A.roughen(g, 0.8) * 0.7) * A.fry(len(g), 32, 0.4, 0.6)
    g = A.distort(A.unit(g) * 2, 2.2)[: A.secs(0.95)]
    x = A.unit(whoosh) * 0.6 + A.lowpass(whine, 2500) * 0.12
    A.mix_at(x, g * np.linspace(0.4, 1.0, len(g)), 0.08, 0.55)
    m = A.secs(0.45)
    tm = A.t_axis(m)
    boom = np.sin(2 * np.pi * np.cumsum(30 + 80 * np.exp(-tm * 12)) / SR) * np.exp(-tm * 7)
    burst = A.bandpass(A.noise(m), 500, 6000) * np.exp(-tm * 18)
    past = swept_band(A.noise(m), 4500, 300, 0.8) * np.exp(-tm * 6)
    A.mix_at(x, A.distort(boom * 1.6, 2) + burst * 0.5 + past * 0.8, hit, 1.0)
    x = A.crush(A.unit(x), 6.5, 14000) * 0.4 + A.unit(x) * 0.6
    return A.normalize(fit(A.reverb(x, 0.6, 0.18), 1.6, 0.35), 0.92)


def fx_counter():
    """A parry: a reversed metal shing sucking into a hard clang that rings."""
    hit = 0.3
    n = A.secs(1.2)
    t = A.t_axis(n)
    f0 = 410.0
    clang = np.zeros(n)
    for ratio, amp, dec in ((1.0, 1.0, 3.0), (2.32, 0.6, 5.0), (4.25, 0.45, 7.0), (6.63, 0.3, 10.0), (9.38, 0.2, 14.0), (11.7, 0.12, 18.0)):
        f = f0 * ratio
        clang += (A.osc(f, n) + 0.5 * A.osc(f + 3.1, n)) * amp * np.exp(-t * dec)
    k = A.secs(0.004)
    clang[:k] += A.highpass(A.noise(k), 2000) * 2.0
    s = A.secs(0.7)
    ts = A.t_axis(s)
    shing = sum(A.osc(f, s) * np.exp(-ts * rng.uniform(4, 8)) for f in rng.uniform(2800, 7500, 9)) * 0.15
    shing += A.highpass(A.noise(s), 4000) * np.exp(-ts * 7) * 0.4
    shing = A.reverb(shing, 0.6, 0.3)[::-1]
    buf = np.zeros(A.secs(hit + 1.2))
    A.mix_at(buf, A.unit(shing) * 0.5, hit - len(shing) / SR)
    A.mix_at(buf, A.distort(A.unit(clang) * 1.3, 1.5), hit)
    return A.normalize(fit(A.reverb(buf, 0.8, 0.2), 1.15, 0.45), 0.9)


def fx_soul():
    """A soul ripped out: a reversed choir swells up, flesh tears, and a scream is dragged away."""
    d = 2.6
    buf = np.zeros(A.secs(d + 1.0))
    ch = A.reverb(A.choir([57, 60, 64, 69], 1.2, "a", 18), 1.4, 1.0)[::-1]
    A.mix_at(buf, A.unit(ch) * 0.55, 1.05 - len(ch) / SR)
    m = A.secs(0.7)
    tm = A.t_axis(m)
    grains = (rng.random(m) > 0.985) * rng.standard_normal(m)
    tear = A.bandpass(grains + A.noise(m) * 0.15, 600, 5000) * np.exp(-tm * 4)
    rip = A.lowpass(A.noise(m), 500) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 47 * tm + rng.uniform(0, 3)))) * np.exp(-tm * 5)
    A.mix_at(buf, A.unit(tear) * 0.7 + A.unit(rip) * 0.5, 0.95)
    A.mix_at(buf, A.squelch(0.45), 0.98, 0.5)
    scr = A.tts("aaaaaaaaaah", "mb-us2", 80, 99, 150)
    scr = A.grain_pitch(np.resize(scr, A.secs(1.8)), 2 ** (5 / 12))
    scr = A.varispeed(np.concatenate([scr, np.zeros(A.secs(1))]), np.linspace(1.0, 0.5, A.secs(2.2)))
    scr = A.distort(A.unit(scr) * 2, 2.5) * np.linspace(1, 0.2, len(scr))
    A.mix_at(buf, A.reverb(scr, 1.2, 0.4), 1.15, 0.55)
    buf = A.crush(A.unit(buf), 6, 12000) * 0.35 + A.unit(buf) * 0.65
    return A.normalize(fit(buf, 2.6, 0.6), 0.92)


def fx_warp():
    """Reality bending: a sub rumble diving in pitch under a crushed, accelerating warble, phasing."""
    d = 3.0
    n = A.secs(d)
    t = A.t_axis(n)
    f = 85 * (24 / 85) ** (t / d)
    rumble = A.distort(A.lowpass(A.osc(f, n, "saw") * 0.6 + A.osc(f * 0.5, n) * 0.8, 400) * 2.0, 2.5)
    vib = 0.35 * np.sin(2 * np.pi * np.cumsum(5 + 9 * t / d) / SR)
    warble = A.osc(330 * (1 + vib) * (1 - 0.3 * t / d), n, "square")
    warble = A.crush(warble * 0.8, A.ramp(n, 6, 3.5, 0.0, d), A.ramp(n, 8000, 1200, 0.0, d, 0.7))
    warble = A.bandpass(warble, 200, 3000) * np.sin(np.pi * np.clip(t / d, 0, 1)) ** 0.7
    x = A.unit(rumble) * 0.8 + A.unit(warble) * 0.45
    delay = (1.5 + 6.5 * (0.5 + 0.5 * np.sin(2 * np.pi * 0.7 * t))) * SR / 1000
    x = x + A.read_at(x, np.arange(n) - delay) * 0.7
    sw = A.reverb(A.bandpass(A.noise(A.secs(0.4)), 300, 5000) * np.linspace(1, 0, A.secs(0.4)), 1.0, 1.0)[::-1]
    out = np.zeros(n + A.secs(1.0))
    A.mix_at(out, A.unit(sw) * 0.4, 0.0)
    A.mix_at(out, x * np.clip(t / 0.15, 0, 1) * np.clip((d - t) / 0.6, 0, 1), 0.2)
    return A.normalize(fit(A.reverb(out, 0.8, 0.18), 3.1, 0.4), 0.92)


def fx_flesh():
    """A wet gore squelch."""
    d = 0.85
    buf = np.zeros(A.secs(d))
    A.mix_at(buf, A.squelch(0.75), 0.0, 1.0)
    A.mix_at(buf, A.squelch(0.45, 120, 900), 0.12, 0.7)
    n = len(buf)
    t = A.t_axis(n)
    buf += A.lowpass(A.noise(n), 250) * np.exp(-t * 7) * 1.2
    return A.normalize(A.trim_tail(A.reverb(buf, 0.5, 0.15), -55), 0.9)


def fx_invis():
    """Going invisible: a glassy shimmer filtering away to nothing, and faint whispers where you were."""
    d = 1.2
    n = A.secs(d)
    t = A.t_axis(n)
    sh = np.zeros(n)
    for f in rng.uniform(2000, 7000, 14):
        trem = 0.5 + 0.5 * np.sin(2 * np.pi * rng.uniform(12, 25) * t + rng.uniform(0, 6))
        sh += A.osc(f * (1 - 0.25 * t / d), n, phase=rng.uniform(0, 6)) * trem
    sh = swept_band(sh + A.noise(n) * 0.6, 6000, 1400, 0.7) * np.clip(t / 0.05, 0, 1) * np.clip((d - 0.1 - t) / 0.8, 0, 1)
    wh = A.highpass(A.ghost_whispers(["gone", "you cant see me", "here"], d, rev=0.6), 1500)
    x = A.unit(sh) * 0.8 + A.unit(wh) * 0.22
    return A.normalize(fit(A.reverb(x, 0.8, 0.3), 1.35, 0.3), 0.8)


def fx_chaos():
    """Corrupted chaos emerald power: a choir chord with a quarter-tone-flat twin, a rising crushed sparkle."""
    d = 2.5
    n = A.secs(d)
    t = A.t_axis(n)
    ch = A.choir([60, 64, 67, 72], d, "a", 20) + A.choir([59.5, 63.5, 66.5], d, "o", 30) * 0.7
    ch = A.unit(ch) * np.clip(t / 0.6, 0, 1) * np.clip((d - t) / 0.7, 0, 1)
    sp = np.zeros(n)
    for i in range(18):
        u = i / 17
        A.mix_at(sp, A.bell(84 + 16 * u + rng.choice([0, 0.5]), 0.35, 0.25), 0.35 + 1.6 * u ** 0.7)
    sp = A.crush(A.unit(sp), A.ramp(n, 6, 3.5, 0.4, 2.0), A.ramp(n, 12000, 3000, 0.4, 2.2))
    m = A.secs(1.2)
    tm = A.t_axis(m)
    boom = A.distort(np.sin(2 * np.pi * np.cumsum(28 + 60 * np.exp(-tm * 6)) / SR) * np.exp(-tm * 3) * 1.5, 2)
    x = ch * 0.6 + A.unit(sp) * 0.4
    A.mix_at(x, boom, 0.45, 0.6)
    return A.normalize(fit(A.reverb(x, 1.0, 0.3), 2.7, 0.5), 0.92)


def fx_time_stop():
    """Everything stops: the world's hum and a clock grind down like a tape, into a low, held drone."""
    d = 2.1
    n = A.secs(d)
    t = A.t_axis(n)
    world = A.unit(A.choir([62, 66, 69], 1.2, "o", 12)) * 0.4 + A.bandpass(A.noise(A.secs(1.2)), 300, 4000) * 0.08
    for k in range(3):
        tick = A.bandpass(A.noise(A.secs(0.01)), 2000, 6000) * np.exp(-A.t_axis(A.secs(0.01)) * 600)
        A.mix_at(world, tick, 0.05 + k * 0.25, 1.2)
    world = A.tape_stop(world, 0.25, stop=0.6, gap=10, spin=0, curve=1.4)
    drone = sum(A.osc(f * (1 + 0.003 * np.sin(2 * np.pi * 0.4 * t + i)), n, "saw") * a
                for i, (f, a) in enumerate(((41.2, 0.5), (43.65, 0.4), (61.7, 0.2))))
    drone = A.lowpass(drone, 300) + A.sub_drone(n, 41.2) * 0.3
    drone *= np.clip((t - 0.78) / 0.15, 0, 1) * np.clip((d - t) / 0.5, 0, 1)
    x = np.zeros(n)
    x[: len(world)] += world[:n]
    x += A.unit(drone) * 0.7
    frozen = A.reverb(A.bandpass(A.noise(A.secs(0.01)), 2000, 6000) * 4, 2.5, 0.9)
    A.mix_at(x, A.unit(frozen) * 0.25, 0.9)
    x = A.crush(A.unit(x), 7, 14000) * 0.4 + A.unit(x) * 0.6
    return A.normalize(A.trim_tail(x, -55), 0.9)


def fx_heartbeat():
    """Two heavy, irregular heartbeats."""
    buf = np.zeros(A.secs(1.8))
    A.mix_at(buf, A.heartbeat(1.0), 0.04)
    A.mix_at(buf, A.heartbeat(0.96), 0.04 + 0.86 + rng.uniform(-0.12, 0.06), 0.92)
    return A.normalize(A.trim_tail(A.reverb(buf, 0.5, 0.1), -55), 0.92)


def fx_whispers():
    """A crowd of whispers around your head, half of them backwards."""
    d = 4.0
    texts = ["behind you", "he sees you", "run", "you cant hide", "too late", "join us", "dont look", "he is here", "so cold"]
    buf = A.ghost_whispers(texts, d, rev=0.5)
    low = A.ghost_whispers(["stay", "forever", "with us"], d, rev=0.7)
    buf = A.unit(buf) + A.unit(A.grain_pitch(low, 0.8)) * 0.5
    t = A.t_axis(len(buf))
    buf *= np.clip(t / 0.4, 0, 1) * np.clip((d - t) / 0.6, 0, 1)
    return A.normalize(fit(A.reverb(buf, 1.4, 0.4), 4.4, 0.6), 0.8)


def fx_dream():
    """Sinking into a dream: a plunge, bubbles, a falling tone, a muffled heart, all going under."""
    d = 3.0
    n = A.secs(d)
    t = A.t_axis(n)
    x = np.zeros(n)
    m = A.secs(0.3)
    x[:m] += A.noise(m) * np.exp(-A.t_axis(m) * 12) * 0.8
    x += bubbles(n, 14, 300, 1500, 0.15, 2.4) * 0.6
    f = 220 * (55 / 220) ** (t / d)
    x += A.osc(f * (1 + 0.01 * np.sin(2 * np.pi * 5 * t)), n) * np.clip(t / 0.3, 0, 1) * 0.35
    for k, mm in enumerate((72, 69, 70)):
        A.mix_at(x, music_box(mm + 12, 1.4, 0.12, -40 * k), 1.3 + 0.35 * k)
    for at in (1.35, 2.25):
        A.mix_at(x, A.lowpass(A.heartbeat(0.8), 160), at, 0.5)
    x = muffle(x, 400, 5000, A.ramp(n, 0.0, 1.0, 0.0, 1.2, 0.6))
    x *= np.clip((d - t) / 0.7, 0, 1)
    return A.normalize(fit(A.reverb(x, 1.2, 0.35), 3.2, 0.5), 0.88)


# ============================================================ voices
def fake_sonic_line(text):
    """The fake, 'normal' Sonic: bright, friendly and cartoon-young. No demon at all - only a little
    crush and a wobble that is slightly too perfect."""
    # a formant-preserving lift keeps every word clear (a chipmunk shift turned "Hey" into "Okay")
    x = A.tts(text, "mb-us2", 125, 70, 130, gap=6)  # the word gap keeps "come play" from becoming "complete"
    y = A.highpass(A.fp_shift(x, 3, 2), 140)
    y = A.biquad(y, "peak", 3200, 3.0, 0.9)
    y = A.biquad(y, "highshelf", 5000, 2.0)
    y = A.tape(y, wow=0.008, wow_hz=4.5, flutter=0.002, drift=0.002)
    y = A.unit(y)
    y = A.crush(y, 8, 16000) * 0.45 + y * 0.55
    return A.normalize(A.trim_tail(A.reverb(y, 0.4, 0.1), -55), 0.9)


def main():
    path = os.path.join(RP, "sounds", "sound_definitions.json")
    with open(path) as f:
        data = json.load(f)
    defs = data["sound_definitions"]

    def define(key, files, max_d=48, min_d=2, category="hostile", stream=False, volume=1.0):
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

    for k, x in {"ring_loss": fx_ring_loss(), "scream": fx_scream(), "bones": fx_bones()}.items():
        define(f"sonicexe.fx.{k}", [A.write_ogg(f"fx/{k}", x)], max_d=48 if k != "ring_loss" else 24)
        print("fx", k)
    fx = {"smoke": fx_smoke, "charge": fx_charge, "counter": fx_counter, "soul": fx_soul, "warp": fx_warp,
          "flesh": fx_flesh, "invis": fx_invis, "chaos": fx_chaos, "time_stop": fx_time_stop,
          "heartbeat": fx_heartbeat, "whispers": fx_whispers, "dream": fx_dream}
    for k, fn in fx.items():
        define(f"sonicexe.fx.{k}", [A.write_ogg(f"fx/{k}", fn())], max_d=48, min_d=2)
        print("fx", k)
    for key, text in VOICE.items():
        define(f"sonicexe.voice.{key}", [A.write_ogg(f"voice/{key}", A.voice_line(text))], max_d=48, min_d=4)
        print("voice", key)
    for key, text in FAKE.items():
        define(f"sonicexe.voice.{key}", [A.write_ogg(f"voice/{key}", fake_sonic_line(text))], max_d=48, min_d=4)
        print("voice", key)
    for key, text in XVOICE.items():
        define(f"sonicexe.voice.{key}", [A.write_ogg(f"voice/{key}", A.xvoice_line(text))], max_d=64, min_d=4)
        print("xvoice", key)
    for key, fn in {"zone": music_zone, "x_zone": music_x_zone, "dream": music_dream}.items():
        define(f"sonicexe.music.{key}", [A.write_ogg(f"music/{key}", fn(), q=2)], max_d=None, min_d=None,
               category="music", stream=True, volume=0.9)
        print("music", key)
    define("sonicexe.music.fake_hill", [A.write_ogg("music/fake_hill", fake_hill_music())], max_d=32, min_d=2, category="record")
    print("music fake_hill")
    with open(path, "w") as f:
        json.dump(data, f, indent=1)
    shutil.rmtree(A.TMP, ignore_errors=True)
    print("sound definitions:", len(defs))


if __name__ == "__main__":
    main()
