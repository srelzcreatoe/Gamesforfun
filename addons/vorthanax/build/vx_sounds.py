#!/usr/bin/env python3
"""Vorthanax's own attack sounds (void beam, lightning, blink, rift portals, gravity slam, wing gust).

Synthesised from math with the helpers in make_sounds.py (no samples). Writes
assets_src/sounds/vorthanax/vx_<name>.ogg and checks every file with ffprobe + a full decode.
gen_vx.py registers them as vorthanax.vx_<name> sound events.

Usage (from this folder)
  python3 vx_sounds.py            build + check all of them
  python3 vx_sounds.py bolt arc   only these
"""
import os
import sys
import time

import numpy as np

import make_sounds as MS
from make_sounds import (SR, TAU, timeline, norm, sat, contour, hit_env, smooth_noise, colored_noise, phase, saw,
                         drop_tone, highpass, lowpass, bandpass, tv_band, tv_lowpass, stft_filter, g_lp, g_hp,
                         crackle, noise_burst, crack, zap, pings, poisson_times, reverb, rms)

VX = []


def vx(name, dur, desc, loop=False, xfade=0.0, fade_in=0.002, fade_out=0.06, hp=25.0):
    def deco(fn):
        VX.append(dict(name='vx_' + name, dur=dur, desc=desc, loop=loop, xfade=xfade, fade_in=fade_in,
                       fade_out=fade_out, hp=hp, fn=fn))
        return fn
    return deco


@vx('bolt', 2.2, 'Close lightning strike: a split-second ripping crack, a white-noise slap, crackling '
    'discharge and a long rolling rumble.', fade_in=0.0005, fade_out=0.25)
def bolt(rng, T, dur):
    t = timeline(T)
    n = len(t)
    x = np.zeros(n)
    crack(rng, x, 0.004, 1.4, clicks=7, spread=0.05, fmin=1500, fmax=9000)
    slap = highpass(rng.standard_normal(n), 300) * hit_env(t, 0.006, 0.05, 0.0004)
    rip = tv_band(rng.standard_normal(n), lambda tt: 6000 * 2 ** (-3 * np.clip(tt / 0.25, 0, 1)), 1.2) \
        * hit_env(t, 0.004, 0.12, 0.0005)
    crk = crackle(rng, n, contour(t, [(0, 700), (0.15, 300), (0.5, 60), (1.0, 5), (2.2, 0)], False),
                  900, 12000, 0.0005, 1.4)
    rumble = lowpass(colored_noise(rng, n, -1.6), 160, 4)
    roll = 0.55 + 0.45 * np.clip(smooth_noise(rng, n, 5) * 1.6, -1, 1)
    rumble = rumble * contour(t, [(0, 0), (0.05, 1.0), (0.5, 0.75), (1.3, 0.35), (2.2, 0)]) * roll
    sub = drop_tone(t, 0.01, 70, 32, 0.5, 0.6)
    x = norm(x) + 0.9 * norm(slap) + 0.6 * norm(rip) + 0.4 * norm(crk)
    x = sat(x, 2.2) + 0.9 * norm(rumble) + 0.6 * sub
    return reverb(x, rng, t60=2.4, wet=0.3, damp=0.6, predelay=0.02)


@vx('arc', 0.7, 'Arcing void electricity between the heads: a gated buzzing arc, snapping sparks and '
    'falling zaps.', fade_in=0.001, fade_out=0.08)
def arc(rng, T, dur):
    t = timeline(T)
    n = len(t)
    gate = ((smooth_noise(rng, n, 90) > -0.1) * 1.0)
    buzz = saw(np.full(n, 96.0) * (1 + 0.04 * smooth_noise(rng, n, 30)))
    buzz = bandpass(np.tanh(3 * buzz) * gate, 250, 5000) * contour(t, [(0, 0), (0.01, 1), (0.45, 0.7), (0.7, 0)])
    crk = crackle(rng, n, contour(t, [(0, 900), (0.3, 500), (0.7, 0)], False), 1500, 12000, 0.0004)
    z = sum(rng.uniform(0.4, 0.8) * zap(t, t0, rng.uniform(3500, 7000), rng.uniform(300, 600), 0.02, 0.05)
            for t0 in (0.003, 0.11, 0.24, 0.4))
    x = norm(buzz) + 0.6 * norm(crk) + 0.7 * norm(z)
    return reverb(sat(x, 1.8), rng, t60=0.7, wet=0.15)


@vx('beam_charge', 1.8, 'Void beam charge-up: a rising, pulsing whine over a swelling sub hum, sucking air and '
    'sparkles converging, choked off at the top.', fade_in=0.01, fade_out=0.02)
def beam_charge(rng, T, dur):
    t = timeline(T)
    n = len(t)
    prog = np.clip(t / (T * 0.94), 0, 1)
    f0 = 90 * 2 ** (3.4 * prog ** 1.7)
    tone = sum(saw(f0 * r * (1 + 0.002 * k), rng.random()) / (1 + k) for k, r in enumerate((1, 1.5, 2, 3)))
    tone = tv_lowpass(tone, lambda tt: 300 * 2 ** (5.5 * np.clip(tt / T, 0, 1)), 2, 1024)
    pulse = 0.5 + 0.5 * np.sin(phase(6 + 40 * prog ** 2))
    suck = tv_band(rng.standard_normal(n), lambda tt: 500 * 2 ** (4 * np.clip(tt / T, 0, 1)), 0.9)
    sp_t = poisson_times(rng, 0.05, T - 0.05, lambda c: 6 + 90 * (c / T) ** 2, 96)
    spark = pings(rng, t, sp_t, np.linspace(2500, 12000, 19), (0.01, 0.035), ratio2=2.2)
    hum = np.sin(phase(36 + 30 * prog)) * prog
    env = 0.05 + 0.95 * prog ** 1.2
    cut = 1 - hit_env(t, T * 0.97, 0.01) * 0  # (hard stop handled by fade_out)
    x = (norm(tone) * (0.6 + 0.4 * pulse) + 0.45 * norm(suck) * prog + 0.35 * norm(spark) * np.sqrt(prog)
         + 0.5 * hum) * env * cut
    return sat(x, 1.7)


@vx('beam_fire', 1.6, 'Void beam ignition: a sub-bass punch, a white blast and a tearing high zap that '
    'settles into a roaring hiss.', fade_in=0.0005, fade_out=0.2)
def beam_fire(rng, T, dur):
    t = timeline(T)
    n = len(t)
    punch = drop_tone(t, 0.003, 160, 38, 0.08, 0.5, 0.001)
    blast = bandpass(rng.standard_normal(n), 200, 9000) * hit_env(t, 0.003, 0.18, 0.0005)
    tear = zap(t, 0.004, 9000, 900, 0.06, 0.25)
    roar = tv_band(colored_noise(rng, n, -0.6), lambda tt: 900 + 600 * np.sin(TAU * 3 * tt), 1.4)
    roar *= contour(t, [(0, 0), (0.05, 0.9), (1.0, 0.6), (1.6, 0)])
    crk = crackle(rng, n, contour(t, [(0, 400), (0.4, 200), (1.6, 0)], False), 1500, 10000, 0.0005)
    x = 1.1 * punch + 0.8 * norm(blast) + 0.6 * norm(tear) + 0.5 * norm(roar) + 0.3 * norm(crk)
    return reverb(sat(x, 2.0), rng, t60=1.6, wet=0.25, damp=0.55)


@vx('beam_loop', 2.0, 'Roaring void-beam stream: noisy sawtooth choir, phasing roar and crackle (loops).',
    loop=True, xfade=0.25)
def beam_loop(rng, T, dur):
    t = timeline(T)
    n = len(t)
    x = np.zeros(n)
    for f, a in [(73.5, 1.0), (74, 0.7), (73, 0.7), (147, 0.5), (220.5, 0.3)]:
        x += a * saw(np.full(n, f), rng.random())
    noise = colored_noise(rng, n, -0.4)

    def sweep(tt, f):
        c = 700 * 2 ** (1.0 * (0.5 + 0.5 * np.sin(TAU * 1.0 * tt)))
        return g_lp(f, c * 3, 2) * g_hp(f, c / 3, 2)

    roar = stft_filter(noise, sweep)
    crk = crackle(rng, n, 60, 1500, 9000, 0.0005)
    x = norm(x) * (1 + 0.15 * np.sin(TAU * 8 * t)) + 0.7 * norm(roar) + 0.25 * norm(crk) \
        + 0.4 * np.sin(TAU * 36.75 * t)
    return sat(x, 2.2)


@vx('blink', 1.0, 'Void blink: air sucked into a point (rising reversed whoosh), a hollow pop and a '
    'glassy shimmer as the hydra reappears.', fade_in=0.005, fade_out=0.15)
def blink(rng, T, dur):
    t = timeline(T)
    n = len(t)
    suck = tv_band(colored_noise(rng, n, -0.3), lambda tt: 300 * 2 ** (4 * np.clip(tt / 0.42, 0, 1)), 0.8)
    suck *= contour(t, [(0, 0), (0.38, 1.0), (0.42, 0)], smooth=False) ** 2
    pop = drop_tone(t, 0.42, 420, 60, 0.03, 0.12, 0.0005) + 0.5 * noise_burst(rng, t, 0.42, 0.08, 400, 6000, 0.03)
    sh_t = poisson_times(rng, 0.44, 0.95, lambda c: 70, 40)
    shimmer = pings(rng, t, sh_t, np.linspace(1800, 7000, 13), (0.03, 0.12), ratio2=2.76)
    sub = drop_tone(t, 0.42, 90, 40, 0.2, 0.3)
    x = 0.9 * norm(suck) + 1.0 * norm(pop) + 0.45 * norm(shimmer) + 0.6 * sub
    return reverb(sat(x, 1.5), rng, t60=1.4, wet=0.3)


@vx('portal', 1.8, 'A rift portal tearing open: a deep warbling swell, a ripping tear and a glassy hum.',
    fade_in=0.01, fade_out=0.3)
def portal(rng, T, dur):
    t = timeline(T)
    n = len(t)
    wob = 1 + 0.06 * np.sin(phase(5 + 3 * t))
    low = sum(np.sin(phase(f * wob * (1 + 0.25 * t))) / (1 + k) for k, f in enumerate((55, 82.5, 110, 165)))
    low *= contour(t, [(0, 0), (0.5, 1.0), (1.4, 0.7), (1.8, 0)])
    tear = noise_burst(rng, t, 0.35, 0.4, 600, 7000, 0.15)
    glass = pings(rng, t, poisson_times(rng, 0.4, 1.7, lambda c: 25, 40), np.linspace(1200, 4800, 9),
                  (0.15, 0.4), ratio2=2.4)
    x = norm(low) + 0.6 * norm(tear) + 0.35 * norm(glass)
    return reverb(sat(x, 1.4), rng, t60=2.0, wet=0.35)


@vx('gravity', 2.4, 'Gravity well: pressure building as a rising sub drone with a strained metallic whine '
    'and grinding debris.', fade_in=0.05, fade_out=0.2)
def gravity(rng, T, dur):
    t = timeline(T)
    n = len(t)
    prog = np.clip(t / T, 0, 1)
    drone = sum(saw(np.full(n, 41.0 * r) * 2 ** (0.8 * prog), rng.random()) / (1 + k)
                for k, r in enumerate((1, 1.01, 2, 3.02)))
    drone = tv_lowpass(drone, lambda tt: 120 * 2 ** (3 * np.clip(tt / T, 0, 1)), 2, 1024)
    whine = np.sin(phase(800 * 2 ** (1.5 * prog) * (1 + 0.01 * smooth_noise(rng, n, 8)))) * prog ** 2
    grind = crackle(rng, n, 40 + 260 * prog, 300, 3000, 0.002, 1.2)
    x = norm(drone) * (0.4 + 0.6 * prog) + 0.25 * whine + 0.4 * norm(grind) * prog
    return reverb(sat(x, 1.8), rng, t60=1.5, wet=0.25)


@vx('slam', 1.8, 'The gravity slam lands: a crushing sub-bass hit, a rock-splitting crack and debris '
    'raining down.', fade_in=0.0005, fade_out=0.3)
def slam(rng, T, dur):
    t = timeline(T)
    n = len(t)
    sub = drop_tone(t, 0.005, 120, 28, 0.25, 0.9, 0.001)
    x = np.zeros(n)
    crack(rng, x, 0.006, 1.0, clicks=5, spread=0.04, fmin=600, fmax=4000)
    body = lowpass(rng.standard_normal(n), 900) * hit_env(t, 0.005, 0.25, 0.001)
    debris = crackle(rng, n, contour(t, [(0, 0), (0.15, 120), (0.8, 60), (1.8, 0)], False), 400, 5000, 0.003, 1.2)
    x = 1.2 * sub + 0.8 * norm(x) + 0.8 * norm(body) + 0.35 * norm(debris)
    return reverb(sat(x, 2.0), rng, t60=1.8, wet=0.25, damp=0.6)


@vx('gust', 1.4, 'Wing gust: a huge rushing wall of wind, low thump at the stroke.', fade_in=0.02, fade_out=0.25)
def gust(rng, T, dur):
    t = timeline(T)
    n = len(t)
    fc = lambda tt: contour(tt, [(0, 200), (0.25, 600), (0.4, 2400), (0.7, 900), (1.4, 250)])
    air = stft_filter(colored_noise(rng, n, -0.4), lambda tt, f: g_lp(f, fc(tt), 2) * g_hp(f, 70, 2))
    air *= contour(t, [(0, 0), (0.35, 0.4), (0.42, 1.0), (0.9, 0.5), (1.4, 0)])
    thump = drop_tone(t, 0.4, 90, 40, 0.08, 0.2)
    x = norm(air) + 0.7 * thump
    return reverb(sat(x, 1.3), rng, t60=1.2, wet=0.2)


@vx('shatter', 0.9, 'A void crystal shard shattering: bright glassy pings and a burst of grit.',
    fade_in=0.0005, fade_out=0.15)
def shatter(rng, T, dur):
    t = timeline(T)
    n = len(t)
    p = pings(rng, t, poisson_times(rng, 0.0, 0.35, lambda c: 120, 50), np.linspace(2200, 9000, 15),
              (0.04, 0.2), ratio2=2.76)
    burst = noise_burst(rng, t, 0.002, 0.15, 1500, 12000, 0.04)
    thud = drop_tone(t, 0.002, 300, 90, 0.02, 0.06)
    x = norm(p) + 0.7 * norm(burst) + 0.4 * thud
    return reverb(x, rng, t60=1.0, wet=0.2)


def main(argv):
    names = [s['name'][3:] for s in VX]
    todo = [s for s in VX if not argv or s['name'][3:] in argv]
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
