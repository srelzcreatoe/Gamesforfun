#!/usr/bin/env python3
"""Sounds of the Soulspire Expanse and its guardian, the Wither Lord.

Synthesised from math with the helpers in make_sounds.py (no samples). Writes
assets_src/sounds/vorthanax/<name>.ogg and checks every file with ffprobe + a full decode.
gen_soul.py and gen_witherlord.py register them as vorthanax.<name> sound events.

Usage (from this folder)
  python3 wl_sounds.py               build + check all of them
  python3 wl_sounds.py wl_roar ...   only these
"""
import os
import sys
import time

import numpy as np

import make_sounds as MS
from make_sounds import (SR, TAU, timeline, norm, sat, contour, hit_env, smooth_noise, colored_noise, phase, saw,
                         drop_tone, highpass, lowpass, bandpass, tv_band, tv_lowpass, stft_filter, g_lp, g_hp,
                         crackle, noise_burst, crack, pings, poisson_times, reverb, rms, voice, growl_am)

WL = []


def snd(name, dur, desc, loop=False, xfade=0.0, fade_in=0.002, fade_out=0.06, hp=25.0):
    def deco(fn):
        WL.append(dict(name=name, dur=dur, desc=desc, loop=loop, xfade=xfade, fade_in=fade_in,
                       fade_out=fade_out, hp=hp, fn=fn))
        return fn
    return deco


def choir(rng, t, notes, amp, vowel=(520, 900, 2500), voices=5, spread=0.012):
    """a dark wordless choir: detuned saw voices through fixed vowel formants"""
    n = len(t)
    x = np.zeros(n)
    for f in notes:
        for k in range(voices):
            fk = f * (1 + spread * (2 * k / max(1, voices - 1) - 1)) * (1 + 0.004 * smooth_noise(rng, n, 5))
            x += saw(fk, rng.random())
    F1, F2, F3 = vowel
    y = stft_filter(x, lambda tt, f: 0.05 + MS.g_res(f, F1, 90) + 0.6 * MS.g_res(f, F2, 130)
                    + 0.25 * MS.g_res(f, F3, 220))
    return norm(y) * amp


def soul_whoosh(rng, t, t0, dur, lo=300, hi=3000):
    n = len(t)
    fc = lambda tt: lo + (hi - lo) * np.clip((tt - t0) / max(dur, 1e-3), 0, 1) ** 0.6
    w = tv_band(colored_noise(rng, n, -0.5), fc, 1.0)
    return w * contour(t, [(0, 0), (t0, 0), (t0 + dur * 0.6, 1.0), (t0 + dur, 0.0), (t[-1] + 1, 0)])


# ------------------------------------------------------------------------------------------------ the realm
@snd('soul_ambient', 12.0, 'The Soulspire Expanse: a hollow sky wind, a low minor drone, distant soul-fire '
     'crackle and faint far-off chimes.', loop=True, xfade=1.5, fade_in=0.0, fade_out=0.0)
def soul_ambient(rng, T, dur):
    t = timeline(T)
    n = len(t)
    wind = stft_filter(colored_noise(rng, n, -0.6),
                       lambda tt, f: MS.g_band(f, 420 + 160 * np.sin(TAU * tt / 6.0), 1.4) + 0.2 * g_lp(f, 200, 2))
    wind *= 0.6 + 0.4 * np.clip(smooth_noise(rng, n, 0.4) * 1.5, -1, 1)
    drone = sum(np.sin(phase(np.full(n, f) * (1 + 0.003 * smooth_noise(rng, n, 0.7)))) / (1 + k)
                for k, f in enumerate((55.0, 65.4, 82.4, 110.0)))
    crk = crackle(rng, n, 9, 1200, 6000, 0.0008, 1.6)
    chimes = pings(rng, t, poisson_times(rng, 0.5, T - 1.0, lambda c: 0.5, 8), [659.3, 784.0, 987.8, 1046.5],
                   (0.9, 2.2), ratio2=2.0)
    x = norm(wind) * 0.8 + 0.35 * norm(drone) + 0.18 * norm(crk) + 0.12 * norm(chimes)
    return reverb(x, rng, t60=3.0, wet=0.35, damp=0.6)


@snd('soul_portal', 1.9, 'A soul gateway tearing open: a choir swell, a sucking rush of cold air and a low bell.',
     fade_in=0.01, fade_out=0.3)
def soul_portal(rng, T, dur):
    t = timeline(T)
    ch = choir(rng, t, (110, 164.8, 220), 1.0, (480, 820, 2400)) * contour(t, [(0, 0), (0.6, 1.0), (1.4, 0.6), (1.9, 0)])
    rush = soul_whoosh(rng, t, 0.1, 1.1, 200, 2600)
    bell = drop_tone(t, 0.55, 98, 96, 2.0, 1.2)
    x = norm(ch) + 0.7 * norm(rush) + 0.5 * bell
    return reverb(x, rng, t60=2.6, wet=0.4)


@snd('soul_well', 1.6, 'Drawing on a soul-fire well: a soft blue flame bloom and a rising glassy chord.',
     fade_in=0.005, fade_out=0.3)
def soul_well(rng, T, dur):
    t = timeline(T)
    n = len(t)
    bloom = tv_lowpass(colored_noise(rng, n, -0.8), lambda tt: 300 + 2400 * np.clip(tt / 0.5, 0, 1), 2, 1024)
    bloom *= contour(t, [(0, 0), (0.25, 1.0), (1.0, 0.4), (1.6, 0)])
    chord = sum(np.sin(phase(np.full(n, f) * (1 + 0.15 * np.clip(t / 1.2, 0, 1))))
                for f in (392.0, 466.2, 587.3, 784.0)) * contour(t, [(0, 0), (0.3, 0.8), (1.2, 0.5), (1.6, 0)])
    x = 0.8 * norm(bloom) + 0.5 * norm(chord)
    return reverb(x, rng, t60=2.0, wet=0.35)


# ------------------------------------------------------------------------------------------------ the Wither Lord
def lord_voice(rng, t, f0pts, amppts, fscale=0.8, drive=2.4):
    f0 = contour(t, f0pts)
    amp = contour(t, amppts)
    F = [([(0, 380), (t[-1], 420)], 160, 1.0), ([(0, 800), (t[-1], 760)], 220, 0.7),
         ([(0, 2300), (t[-1], 2200)], 320, 0.3), ([(0, 130), (t[-1], 130)], 160, 0.4)]
    return voice(rng, t, f0, amp, F, fscale=fscale, sub=0.6, noise=0.38, bright=(900, 4200), drive=drive,
                 growl=(22, 30), growl_depth=0.55, tilt=0.4)


@snd('wl_roar', 3.4, 'The Wither Lord\'s war cry: a deep layered growl from three skulls with a cold choir '
     'beneath it.', fade_out=0.2)
def wl_roar(rng, T, dur):
    t = timeline(T)
    a = lord_voice(rng, t, [(0, 46), (0.5, 66), (1.4, 72), (2.5, 58), (3.4, 40)],
                   [(0, 0), (0.1, 0.8), (0.6, 1.0), (2.2, 0.9), (3.0, 0.2), (3.4, 0)])
    b = lord_voice(rng, t, [(0, 92), (0.6, 120), (1.5, 132), (2.6, 104), (3.4, 80)],
                   [(0, 0), (0.25, 0.6), (0.8, 0.8), (2.4, 0.6), (3.4, 0)], 1.1, 2.8)
    ch = choir(rng, t, (55, 82.4, 98), 1.0, (420, 760, 2300)) * contour(t, [(0, 0), (0.6, 0.8), (2.6, 0.7), (3.4, 0)])
    x = norm(a) + 0.6 * norm(b) + 0.35 * norm(ch)
    return reverb(sat(x, 1.6), rng, t60=2.8, wet=0.35, damp=0.6)


@snd('wl_awaken', 4.5, 'The guardian wakes on its throne: bones grinding, a rising sub drone, the choir '
     'swelling to a held chord.', fade_in=0.05, fade_out=0.4)
def wl_awaken(rng, T, dur):
    t = timeline(T)
    n = len(t)
    prog = np.clip(t / T, 0, 1)
    drone = sum(saw(np.full(n, 36.7 * r) * 2 ** (0.5 * prog), rng.random()) / (1 + k)
                for k, r in enumerate((1, 1.5, 2, 3)))
    drone = tv_lowpass(drone, lambda tt: 90 * 2 ** (3.2 * np.clip(tt / T, 0, 1)), 2, 1024)
    grind = crackle(rng, n, 20 + 140 * np.sin(np.pi * prog), 200, 2500, 0.003, 1.3)
    ch = choir(rng, t, (73.4, 110, 146.8, 174.6), 1.0) * prog ** 1.5
    x = norm(drone) * (0.3 + 0.7 * prog) + 0.4 * norm(grind) + 0.6 * norm(ch)
    return reverb(sat(x, 1.5), rng, t60=3.0, wet=0.35)


@snd('wl_skull', 0.9, 'A wither skull launched: a hissing soul-fire shriek that streaks away.', fade_in=0.001,
     fade_out=0.15)
def wl_skull(rng, T, dur):
    t = timeline(T)
    n = len(t)
    shriek = np.sin(phase(contour(t, [(0, 900), (0.15, 1400), (0.9, 500)]) * (1 + 0.02 * smooth_noise(rng, n, 40))))
    shriek *= contour(t, [(0, 0), (0.04, 1), (0.5, 0.4), (0.9, 0)])
    hiss = tv_band(rng.standard_normal(n), lambda tt: 5000 - 3000 * np.clip(tt / 0.9, 0, 1), 1.2) \
        * hit_env(t, 0.0, 0.3, 0.005)
    thump = drop_tone(t, 0.0, 180, 60, 0.04, 0.08)
    x = 0.5 * norm(shriek) + norm(hiss) + 0.6 * thump
    return reverb(sat(x, 1.6), rng, t60=1.0, wet=0.2)


@snd('wl_blast', 1.4, 'A wither skull bursting: a dark detonation, crackling soul embers and a short echo.',
     fade_in=0.0005, fade_out=0.25)
def wl_blast(rng, T, dur):
    t = timeline(T)
    n = len(t)
    x = np.zeros(n)
    crack(rng, x, 0.003, 1.0, clicks=5, spread=0.03, fmin=900, fmax=6000)
    body = lowpass(rng.standard_normal(n), 700) * hit_env(t, 0.004, 0.22, 0.001)
    sub = drop_tone(t, 0.004, 110, 34, 0.2, 0.5, 0.001)
    emb = crackle(rng, n, contour(t, [(0, 0), (0.1, 200), (0.6, 50), (1.4, 0)], False), 1500, 9000, 0.0008, 1.5)
    x = 0.7 * norm(x) + norm(body) + 1.1 * sub + 0.3 * norm(emb)
    return reverb(sat(x, 2.0), rng, t60=1.6, wet=0.28, damp=0.6)


@snd('wl_beam_charge', 1.7, 'The soul beam gathering in the crown: a rising, whispering choir over a building hum.',
     fade_in=0.02, fade_out=0.08)
def wl_beam_charge(rng, T, dur):
    t = timeline(T)
    n = len(t)
    prog = np.clip(t / T, 0, 1)
    hum = sum(np.sin(phase(np.full(n, f) * 2 ** (1.2 * prog))) / (1 + k) for k, f in enumerate((110, 220, 330)))
    whisper = tv_band(colored_noise(rng, n, -0.2), lambda tt: 1200 * 2 ** (2 * np.clip(tt / T, 0, 1)), 0.8)
    ch = choir(rng, t, (220, 261.6, 329.6), 1.0, (600, 1000, 2600))
    x = (0.6 * norm(hum) + 0.5 * norm(whisper) + 0.6 * norm(ch)) * prog ** 1.2
    return reverb(x, rng, t60=1.6, wet=0.3)


@snd('wl_beam', 2.0, 'The soul beam firing (loops): a roaring, shuddering column of cold fire with a choir '
     'chord held inside it.', loop=True, xfade=0.4, fade_in=0.0, fade_out=0.0)
def wl_beam(rng, T, dur):
    t = timeline(T)
    n = len(t)
    roar = stft_filter(colored_noise(rng, n, -0.3), lambda tt, f: g_lp(f, 2600, 2) * g_hp(f, 90, 2))
    roar *= 0.8 + 0.2 * smooth_noise(rng, n, 18)
    buzz = sum(saw(np.full(n, f) * (1 + 0.004 * smooth_noise(rng, n, 6)), rng.random()) / (1 + k)
               for k, f in enumerate((73.4, 110, 146.8)))
    buzz = lowpass(buzz, 900, 2)
    ch = choir(rng, t, (146.8, 220, 293.7), 1.0)
    x = norm(roar) + 0.5 * norm(buzz) + 0.35 * norm(ch)
    return sat(x, 1.5)


@snd('wl_slam', 2.0, 'The scepter slammed into the floor: a crushing sub hit, cracking stone and a soul-fire '
     'shockwave rushing out.', fade_in=0.0005, fade_out=0.3)
def wl_slam(rng, T, dur):
    t = timeline(T)
    n = len(t)
    sub = drop_tone(t, 0.004, 130, 30, 0.3, 1.0, 0.001)
    x = np.zeros(n)
    crack(rng, x, 0.005, 1.0, clicks=6, spread=0.05, fmin=500, fmax=3800)
    wave = soul_whoosh(rng, t, 0.05, 0.9, 1600, 300)
    debris = crackle(rng, n, contour(t, [(0, 0), (0.1, 140), (0.9, 40), (2.0, 0)], False), 400, 5000, 0.003, 1.2)
    x = 1.2 * sub + 0.7 * norm(x) + 0.6 * norm(wave) + 0.3 * norm(debris)
    return reverb(sat(x, 2.0), rng, t60=2.2, wet=0.3, damp=0.6)


@snd('wl_swing', 0.8, 'A heavy scepter sweep: a low whoosh trailing soul-fire.', fade_in=0.003, fade_out=0.15)
def wl_swing(rng, T, dur):
    t = timeline(T)
    w = soul_whoosh(rng, t, 0.05, 0.6, 250, 1800)
    flame = tv_lowpass(colored_noise(rng, len(t), -0.9), lambda tt: 600 + 1500 * np.clip(tt / 0.4, 0, 1), 2, 1024) \
        * contour(t, [(0, 0), (0.3, 0.8), (0.8, 0)])
    return reverb(norm(w) + 0.4 * norm(flame), rng, t60=0.9, wet=0.2)


@snd('wl_summon', 2.2, 'Raising the dead: bones rattling up out of the stone and a low chant.', fade_in=0.02,
     fade_out=0.3)
def wl_summon(rng, T, dur):
    t = timeline(T)
    n = len(t)
    rattle = pings(rng, t, poisson_times(rng, 0.1, 1.8, lambda c: 45, 120), np.linspace(700, 2600, 12),
                   (0.01, 0.04), ratio2=3.1)
    chant = lord_voice(rng, t, [(0, 58), (1.0, 62), (2.2, 55)], [(0, 0), (0.3, 0.7), (1.6, 0.8), (2.2, 0)], 0.9, 1.8)
    rumble = lowpass(colored_noise(rng, n, -1.5), 140, 4) * contour(t, [(0, 0), (0.4, 1), (1.8, 0.5), (2.2, 0)])
    x = 0.7 * norm(rattle) + 0.7 * norm(chant) + 0.6 * norm(rumble)
    return reverb(x, rng, t60=2.0, wet=0.3)


@snd('wl_mist', 2.2, 'Wither mist spilling out: a long, cold hiss with a sinking moan inside it.', fade_in=0.05,
     fade_out=0.4)
def wl_mist(rng, T, dur):
    t = timeline(T)
    n = len(t)
    hiss = stft_filter(colored_noise(rng, n, -0.1), lambda tt, f: MS.g_band(f, 2600 - 900 * np.clip(tt / T, 0, 1), 1.4))
    hiss *= contour(t, [(0, 0), (0.3, 1.0), (1.6, 0.7), (2.2, 0)])
    moan = np.sin(phase(contour(t, [(0, 260), (2.2, 150)]) * (1 + 0.01 * smooth_noise(rng, n, 6))))
    moan = lowpass(moan + 0.4 * np.sin(phase(contour(t, [(0, 391), (2.2, 225)]))), 900) * \
        contour(t, [(0, 0), (0.6, 0.6), (2.2, 0)])
    return reverb(norm(hiss) + 0.4 * norm(moan), rng, t60=2.4, wet=0.35)


@snd('wl_eclipse', 4.5, 'The eclipse falls: the choir climbs to a dissonant cry, the light dies with a deep boom '
     'and a long ringing tail.', fade_in=0.05, fade_out=0.6)
def wl_eclipse(rng, T, dur):
    t = timeline(T)
    n = len(t)
    ch = choir(rng, t, (110, 116.5, 164.8, 233.1), 1.0, (560, 900, 2500)) * \
        contour(t, [(0, 0), (1.6, 1.0), (1.9, 0.4), (4.5, 0)])
    boom = drop_tone(t, 1.7, 90, 24, 0.6, 1.6, 0.002)
    ring = sum(np.sin(phase(np.full(n, f))) * hit_env(t, 1.7, 1.6, 0.01) for f in (233.1, 349.2, 466.2))
    air = soul_whoosh(rng, t, 0.0, 1.7, 200, 4000)
    x = norm(ch) + 1.2 * boom + 0.35 * norm(ring) + 0.5 * norm(air)
    return reverb(sat(x, 1.6), rng, t60=3.5, wet=0.4, damp=0.55)


@snd('wl_hurt', 0.7, 'The Wither Lord struck: a rattling growl from its skulls.', fade_in=0.002, fade_out=0.12)
def wl_hurt(rng, T, dur):
    t = timeline(T)
    g = lord_voice(rng, t, [(0, 80), (0.2, 96), (0.7, 70)], [(0, 0), (0.05, 1), (0.4, 0.6), (0.7, 0)], 1.0, 2.6)
    rattle = pings(rng, t, poisson_times(rng, 0.0, 0.3, lambda c: 60, 30), np.linspace(900, 2800, 8), (0.01, 0.04))
    return reverb(norm(g) + 0.4 * norm(rattle), rng, t60=1.2, wet=0.2)


@snd('wl_death', 6.0, 'The Wither Lord falls: a failing cry from all three skulls, bones cracking apart, the soul '
     'fire guttering out to a last low chord.', fade_in=0.02, fade_out=0.8)
def wl_death(rng, T, dur):
    t = timeline(T)
    n = len(t)
    cry = lord_voice(rng, t, [(0, 70), (0.6, 92), (2.0, 64), (3.6, 34), (6.0, 30)],
                     [(0, 0), (0.15, 1.0), (1.8, 0.9), (3.5, 0.3), (4.5, 0), (6.0, 0)])
    hi = lord_voice(rng, t, [(0, 150), (0.8, 190), (2.2, 120), (3.6, 80), (6.0, 70)],
                    [(0, 0), (0.3, 0.7), (1.8, 0.6), (3.0, 0.1), (6.0, 0)], 1.2, 2.8)
    x = np.zeros(n)
    for t0 in (2.4, 2.9, 3.3):
        crack(rng, x, t0, 0.8, clicks=5, spread=0.04, fmin=700, fmax=5000)
    ch = choir(rng, t, (55, 65.4, 82.4), 1.0, (440, 780, 2300)) * contour(t, [(0, 0), (3.0, 0.2), (4.2, 0.8), (6.0, 0)])
    boom = drop_tone(t, 3.4, 80, 26, 0.8, 1.5, 0.002)
    x = norm(cry) + 0.5 * norm(hi) + 0.6 * norm(x) + 0.5 * norm(ch) + 0.9 * boom
    return reverb(sat(x, 1.5), rng, t60=3.5, wet=0.38)


@snd('wl_aura', 1.0, 'The Wither Lord armour\'s soul-fire flaring: a soft cold flame burst and a low chord.',
     fade_in=0.003, fade_out=0.2)
def wl_aura(rng, T, dur):
    t = timeline(T)
    n = len(t)
    fl = tv_lowpass(colored_noise(rng, n, -0.7), lambda tt: 500 + 2000 * np.exp(-tt * 4), 2, 1024) * hit_env(t, 0.01, 0.35)
    ch = sum(np.sin(phase(np.full(n, f))) for f in (146.8, 220, 277.2)) * hit_env(t, 0.02, 0.5, 0.02)
    return reverb(norm(fl) + 0.4 * norm(ch), rng, t60=1.4, wet=0.3)


def main(argv):
    names = [s['name'] for s in WL]
    todo = [s for s in WL if not argv or s['name'] in argv]
    bad = []
    for s in todo:
        t0 = time.time()
        x = MS.render(s)
        path = os.path.join(MS.OUT_DIR, s['name'] + '.ogg')
        MS.encode(x, path)
        ok, info, y = MS.check(s, path)
        peak = float(np.max(np.abs(y))) if len(y) else 0.0
        print('  %-16s %5.2f s  peak %.2f  rms %.3f  %s (%.1f s)' % (s['name'], s['dur'], peak, rms(y) if len(y) else 0,
                                                                   'ok' if ok else 'BAD', time.time() - t0))
        if not ok:
            bad.append((s['name'], info))
    if bad:
        sys.exit('bad: %s' % bad)
    print('known:', ', '.join(names))


if __name__ == '__main__':
    main(sys.argv[1:])
