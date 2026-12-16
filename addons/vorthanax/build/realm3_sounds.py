#!/usr/bin/env python3
"""Sounds for the Rift's and the Abyss's new mobs, folk and mechanics (realm3).

Synthesised from math with make_sounds.py (no samples). Writes assets_src/sounds/vorthanax/rl_<name>.ogg and checks
every file with ffprobe + a full decode. gen_realm3.py registers EVENTS as vorthanax.<event> sound events.

Usage (from this folder)
  python3 realm3_sounds.py            build + check all of them
  python3 realm3_sounds.py blink      only these
"""
import os
import sys
import time

import numpy as np

import make_sounds as MS
from make_sounds import (SR, TAU, timeline, norm, sat, contour, hit_env, smooth_noise, colored_noise, phase, saw,
                         drop_tone, highpass, lowpass, bandpass, crackle, noise_burst, crack, zap, pings, reverb, rms,
                         partials, growl_am)

RL = []
# sound event -> ([files], volume, max distance, category)
EVENTS = {}


def rl(name, dur, desc, events=None, vol=1.0, maxd=32.0, cat='hostile', fade_out=0.06, loop=False):
    def deco(fn):
        RL.append(dict(name='rl_' + name, dur=dur, desc=desc, loop=loop, xfade=0.0, fade_in=0.002,
                       fade_out=fade_out, hp=25.0, fn=fn))
        for ev in (events or [name]):
            EVENTS.setdefault(ev, ([], vol, maxd, cat))[0].append('rl_' + name)
        return fn
    return deco


def env(t, a, d):
    return np.clip(t / max(a, 1e-4), 0, 1) * np.exp(-np.maximum(t - a, 0) / d)


# ------------------------------------------------------------------------------------------- the Rift
@rl('shardback_idle', 1.3, 'Crystal plates grinding: a low scrape with faint chimes', events=['shardback_idle'], vol=0.7)
def shardback_idle(rng, T, dur):
    t = timeline(T)
    x = bandpass(colored_noise(rng, len(t), -1.0), 150, 900) * contour(t, [(0, 0), (0.3, 0.6), (0.9, 0.5), (T, 0)])
    x += pings(rng, t, [0.25, 0.55, 0.8], [1320, 1760, 2093], tau=(0.08, 0.2), amp=0.25)
    return reverb(x, rng, 0.9, 0.25)


@rl('shardback_hurt', 0.5, 'A glassy clink over a dull thud', events=['shardback_hurt'])
def shardback_hurt(rng, T, dur):
    t = timeline(T)
    x = drop_tone(t, 0.0, 180, 90, 0.1, 0.12) * 0.8
    x += pings(rng, t, [0.005, 0.03], [2400, 3100, 3700], tau=(0.05, 0.12), amp=0.6)
    return x


@rl('shardback_death', 1.3, 'Crystal shattering: a burst of glassy shards and a falling rumble',
    events=['shardback_death'])
def shardback_death(rng, T, dur):
    t = timeline(T)
    x = drop_tone(t, 0.0, 120, 40, 0.4, 0.5) * 0.7
    x += noise_burst(rng, t, 0.0, 0.3, 2000, 9000, 0.12) * 0.6
    x += pings(rng, t, list(np.sort(rng.uniform(0.0, 0.6, 14))), [1900, 2500, 3100, 3600, 4200], tau=(0.04, 0.2), amp=0.4)
    return reverb(x, rng, 1.2, 0.3)


@rl('shard_volley', 1.0, 'A rising crystalline whine, then five sharp shard launches', events=['shard_volley'])
def shard_volley(rng, T, dur):
    t = timeline(T)
    f = contour(t, [(0, 500), (0.45, 1600), (T, 1700)])
    x = np.sin(phase(f)) * contour(t, [(0, 0), (0.4, 0.35), (0.48, 0.0), (T, 0)])
    for k in range(5):
        x += zap(t, 0.48 + k * 0.07, 3200, 800, 0.05, 0.08) * 0.5
    return reverb(x, rng, 0.8, 0.2)


@rl('blink', 0.6, 'A reversed whoosh snapping into a bright pop (a blink)', events=['blink'])
def blink(rng, T, dur):
    t = timeline(T)
    sw = bandpass(colored_noise(rng, len(t), 0.0), 600, 5000) * contour(t, [(0, 0), (0.22, 0.8), (0.25, 0), (T, 0)])
    x = sw + zap(t, 0.24, 2600, 300, 0.06, 0.1) * 0.8
    return reverb(x, rng, 0.6, 0.25)


@rl('hound_growl', 1.0, 'A low rumbling growl with a hollow, echoing throat', events=['hound_idle'], vol=0.8)
def hound_growl(rng, T, dur):
    t = timeline(T)
    f0 = contour(t, [(0, 70), (0.5, 85), (T, 65)])
    x = saw(f0) * growl_am(rng, len(t), (22, 30), 0.7) * contour(t, [(0, 0), (0.15, 0.7), (0.8, 0.6), (T, 0)])
    return reverb(lowpass(x, 900), rng, 0.7, 0.3)


@rl('hound_hurt', 0.4, 'A short sharp yelp', events=['hound_hurt'])
def hound_hurt(rng, T, dur):
    t = timeline(T)
    f = contour(t, [(0, 900), (0.08, 1300), (T, 500)])
    return np.sin(phase(f)) * env(t, 0.005, 0.1) * 0.8 + noise_burst(rng, t, 0, 0.1, 800, 4000, 0.05) * 0.3


@rl('ray_call', 1.6, 'A soft airy call, rising then falling, like a distant whale in the wind', events=['ray_idle'],
    vol=0.6, maxd=40.0, cat='neutral')
def ray_call(rng, T, dur):
    t = timeline(T)
    f = contour(t, [(0, 320), (0.6, 520), (1.2, 380), (T, 300)])
    x = np.sin(phase(f)) * 0.5 + np.sin(phase(f * 1.5)) * 0.18
    x *= contour(t, [(0, 0), (0.3, 0.8), (1.2, 0.6), (T, 0)])
    x += bandpass(colored_noise(rng, len(t), -1.0), 400, 2500) * 0.15
    return reverb(x, rng, 1.6, 0.4)


@rl('obelith_hum', 2.0, 'A deep pulsing drone with a glassy shimmer on top', events=['obelith_idle'], vol=0.7)
def obelith_hum(rng, T, dur):
    t = timeline(T)
    x = np.sin(TAU * 55 * t) * 0.5 + np.sin(TAU * 110.5 * t) * 0.25
    x *= 0.6 + 0.4 * np.sin(TAU * 2.0 * t)
    x += pings(rng, t, [0.3, 0.9, 1.4], [1760, 2217, 2637], tau=(0.2, 0.4), amp=0.15)
    return x * contour(t, [(0, 0), (0.3, 1), (1.6, 1), (T, 0)])


@rl('obelith_bolt', 0.8, 'A charged void bolt: a rising hum snapping into a zap', events=['obelith_bolt'])
def obelith_bolt(rng, T, dur):
    t = timeline(T)
    f = contour(t, [(0, 200), (0.3, 900), (T, 900)])
    x = saw(f) * contour(t, [(0, 0), (0.28, 0.3), (0.3, 0), (T, 0)]) * 0.5
    x = lowpass(x, 2500) + zap(t, 0.3, 4000, 200, 0.08, 0.2) * 0.9
    return reverb(x, rng, 0.7, 0.25)


@rl('rift_mob_death', 1.0, 'A hollow fading echo as a Rift creature dissolves into motes', events=['rift_mob_death'])
def rift_mob_death(rng, T, dur):
    t = timeline(T)
    f = contour(t, [(0, 600), (T, 150)])
    x = np.sin(phase(f)) * env(t, 0.01, 0.4) * 0.6
    x += pings(rng, t, list(np.sort(rng.uniform(0.0, 0.5, 8))), [1400, 1760, 2093], tau=(0.1, 0.3), amp=0.2)
    return reverb(x, rng, 1.4, 0.4)


@rl('updraft', 1.4, 'An airy rising whoosh with a soft chime: an updraft carrying you up', events=['updraft'],
    vol=0.8, cat='ambient')
def updraft(rng, T, dur):
    t = timeline(T)
    fc = contour(t, [(0, 300), (T, 2600)])
    x = MS.tv_band(colored_noise(rng, len(t), -0.5), lambda tt: np.interp(tt, t, fc), 1.2)
    x *= contour(t, [(0, 0), (0.25, 0.9), (1.0, 0.7), (T, 0)])
    x += pings(rng, t, [0.2, 0.5], [1568, 2093], tau=(0.2, 0.4), amp=0.15)
    return reverb(x, rng, 1.0, 0.3)


@rl('current', 2.0, 'A streaming rush of wind with a shimmering drone: riding an ender current', events=['current'],
    vol=0.9, cat='ambient', fade_out=0.3)
def current(rng, T, dur):
    t = timeline(T)
    x = bandpass(colored_noise(rng, len(t), -0.5), 500, 4000) * (0.6 + 0.3 * np.sin(TAU * 1.3 * t))
    x += np.sin(TAU * 220 * t + 2 * np.sin(TAU * 3 * t)) * 0.12 + np.sin(TAU * 330 * t) * 0.06
    return x * contour(t, [(0, 0), (0.2, 1), (1.6, 1), (T, 0)])


@rl('drift', 1.4, 'A bright crystalline shimmer: gravity lets go', events=['drift'], vol=0.7, cat='ambient')
def drift(rng, T, dur):
    t = timeline(T)
    x = pings(rng, t, list(np.linspace(0.0, 0.8, 9)), [1760, 2093, 2349, 2637, 3136], tau=(0.2, 0.5), amp=0.3)
    x += np.sin(TAU * 880 * t) * env(t, 0.1, 0.6) * 0.1
    return reverb(x, rng, 1.8, 0.5)


@rl('riftkin_1', 0.7, 'A soft, breathy two-note hum (Riftkin greeting)', events=['riftkin'], vol=0.8, cat='neutral')
def riftkin_1(rng, T, dur):
    t = timeline(T)
    f = contour(t, [(0, 330), (0.3, 330), (0.35, 440), (T, 420)], smooth=False)
    x = np.sin(phase(f)) * 0.4 + np.sin(phase(f * 2)) * 0.12
    x += bandpass(colored_noise(rng, len(t), -1.0), 500, 3000) * 0.08
    return reverb(x * contour(t, [(0, 0), (0.05, 1), (0.6, 0.8), (T, 0)]), rng, 0.9, 0.3)


@rl('riftkin_2', 0.6, 'A soft, breathy questioning hum (Riftkin)', events=['riftkin'], vol=0.8, cat='neutral')
def riftkin_2(rng, T, dur):
    t = timeline(T)
    f = contour(t, [(0, 300), (T, 470)])
    x = np.sin(phase(f)) * 0.4 + np.sin(phase(f * 2)) * 0.1
    x += bandpass(colored_noise(rng, len(t), -1.0), 500, 3000) * 0.08
    return reverb(x * contour(t, [(0, 0), (0.05, 1), (0.5, 0.8), (T, 0)]), rng, 0.9, 0.3)


@rl('ward', 1.8, 'A clear bell-like chime with a long tail: a village ward pulses', events=['ward'], vol=0.8,
    maxd=48.0, cat='block')
def ward(rng, T, dur):
    t = timeline(T)
    x = partials(t, 0.0, [523, 1046, 1568, 2637], [0.5, 0.3, 0.15, 0.08], [1.2, 0.8, 0.5, 0.3])
    return reverb(x, rng, 2.0, 0.35)


# ------------------------------------------------------------------------------------------- the Abyss
@rl('slag_idle', 1.2, 'A deep rocky grumble with a sizzle', events=['slag_idle'], vol=0.8)
def slag_idle(rng, T, dur):
    t = timeline(T)
    x = saw(contour(t, [(0, 55), (0.6, 62), (T, 50)])) * growl_am(rng, len(t), (14, 20), 0.6)
    x = lowpass(x, 500) * contour(t, [(0, 0), (0.2, 0.8), (0.9, 0.6), (T, 0)])
    x += crackle(rng, len(t), 30, 2000, 8000) * 0.1
    return x


@rl('slag_slam', 1.2, 'A crushing stomp: a sub thump, rock crack and a spray of gravel', events=['slag_slam'])
def slag_slam(rng, T, dur):
    t = timeline(T)
    x = drop_tone(t, 0.0, 90, 30, 0.2, 0.35) * 1.2
    crack(rng, x, 0.0, 0.8, clicks=5, spread=0.05, fmin=800, fmax=4000)
    x += noise_burst(rng, t, 0.02, 0.5, 200, 3000, 0.2) * 0.5
    return reverb(sat(x, 1.5), rng, 1.0, 0.25)


@rl('slag_hurt', 0.5, 'A rocky thud with a grunt', events=['slag_hurt'])
def slag_hurt(rng, T, dur):
    t = timeline(T)
    x = drop_tone(t, 0.0, 140, 60, 0.08, 0.12)
    x += saw(contour(t, [(0, 110), (T, 80)])) * env(t, 0.01, 0.12) * 0.3
    crack(rng, x, 0.0, 0.4, clicks=3, fmin=600, fmax=3000)
    return lowpass(x, 3000)


@rl('skink_idle', 0.6, 'A dry chittering rattle', events=['skink_idle'], vol=0.7)
def skink_idle(rng, T, dur):
    t = timeline(T)
    x = bandpass(colored_noise(rng, len(t), 0.0), 1500, 6000) * (0.5 + 0.5 * np.sign(np.sin(TAU * 28 * t)))
    return x * contour(t, [(0, 0), (0.05, 0.6), (0.45, 0.5), (T, 0)])


@rl('skink_spit', 0.6, 'A wet hiss and a pop of molten spit', events=['skink_spit'])
def skink_spit(rng, T, dur):
    t = timeline(T)
    x = bandpass(colored_noise(rng, len(t), 0.0), 2000, 9000) * env(t, 0.02, 0.15) * 0.6
    x += drop_tone(t, 0.12, 500, 150, 0.05, 0.08) * 0.7
    x += crackle(rng, len(t), 60, 1500, 7000) * contour(t, [(0, 0), (0.15, 0.3), (T, 0)])
    return x


@rl('moth_flutter', 0.8, 'A papery fluttering of big wings', events=['moth_idle'], vol=0.6, cat='hostile')
def moth_flutter(rng, T, dur):
    t = timeline(T)
    x = bandpass(colored_noise(rng, len(t), -0.5), 300, 3000) * (0.5 + 0.5 * np.sin(TAU * 14 * t)) ** 2
    return x * contour(t, [(0, 0), (0.1, 0.8), (0.6, 0.7), (T, 0)])


@rl('moth_bomb', 0.9, 'A soft whump and a crackling shower of embers', events=['moth_bomb'])
def moth_bomb(rng, T, dur):
    t = timeline(T)
    x = drop_tone(t, 0.0, 160, 60, 0.12, 0.2) * 0.8 + noise_burst(rng, t, 0.0, 0.3, 300, 5000, 0.15) * 0.5
    x += crackle(rng, len(t), 120, 2000, 9000) * contour(t, [(0, 0.5), (T, 0)])
    return reverb(x, rng, 0.8, 0.2)


@rl('shade_wail', 1.8, 'A breathy, hollow wail carried on the wind', events=['shade_idle'], vol=0.7, maxd=40.0)
def shade_wail(rng, T, dur):
    t = timeline(T)
    f = contour(t, [(0, 260), (0.6, 380), (1.4, 240), (T, 200)])
    v = np.sin(phase(f)) * 0.3 + np.sin(phase(f * 1.01 + 3)) * 0.2
    x = v * contour(t, [(0, 0), (0.4, 0.8), (1.4, 0.5), (T, 0)])
    x += bandpass(colored_noise(rng, len(t), -0.5), 300, 2500) * 0.35 * contour(t, [(0, 0), (0.5, 1), (T, 0)])
    return reverb(x, rng, 2.0, 0.5)


@rl('abyss_mob_death', 1.0, 'A sizzling collapse into ash and cinders', events=['abyss_mob_death'])
def abyss_mob_death(rng, T, dur):
    t = timeline(T)
    x = drop_tone(t, 0.0, 200, 50, 0.3, 0.3) * 0.6
    x += crackle(rng, len(t), 90, 1500, 8000) * contour(t, [(0, 0.6), (T, 0)])
    x += bandpass(colored_noise(rng, len(t), 0.0), 3000, 9000) * env(t, 0.02, 0.4) * 0.3
    return reverb(x, rng, 1.0, 0.3)


@rl('geyser_rumble', 1.2, 'A building rumble and gurgle under the ground: a geyser about to blow',
    events=['geyser_rumble'], vol=0.9, maxd=32.0, cat='block')
def geyser_rumble(rng, T, dur):
    t = timeline(T)
    x = lowpass(colored_noise(rng, len(t), -2.0), 180) * contour(t, [(0, 0.2), (T, 1.2)])
    x += pings(rng, t, list(np.sort(rng.uniform(0, T, 10))), [180, 240, 300], tau=(0.03, 0.06), amp=0.3)
    return sat(x, 1.3)


@rl('geyser_blast', 1.6, 'A roaring steam blast with a deep thump', events=['geyser_blast'], vol=1.0, maxd=48.0,
    cat='block')
def geyser_blast(rng, T, dur):
    t = timeline(T)
    x = drop_tone(t, 0.0, 70, 35, 0.2, 0.3) * 1.0
    x += bandpass(colored_noise(rng, len(t), -0.3), 400, 7000) * contour(t, [(0, 0), (0.03, 1), (0.8, 0.6), (T, 0)])
    return reverb(sat(x, 1.2), rng, 1.0, 0.2)


@rl('bridge_form', 1.4, 'Lava hissing and cracking as it hardens into a ringing obsidian bridge',
    events=['bridge_form'], vol=1.0, maxd=48.0, cat='block')
def bridge_form(rng, T, dur):
    t = timeline(T)
    x = bandpass(colored_noise(rng, len(t), 0.0), 2500, 9000) * contour(t, [(0, 0), (0.1, 0.7), (1.0, 0.3), (T, 0)])
    for k in range(6):
        crack(rng, x, 0.1 + k * 0.15, 0.4, clicks=3, fmin=900, fmax=4000)
    x += partials(t, 0.3, [196, 392, 588], [0.3, 0.15, 0.08], [0.8, 0.5, 0.3])
    return reverb(x, rng, 1.2, 0.3)


@rl('ash_storm', 4.0, 'A howling storm wind laden with ash and distant thunder', events=['ash_storm'], vol=0.9,
    maxd=64.0, cat='weather', fade_out=0.6)
def ash_storm(rng, T, dur):
    t = timeline(T)
    g = 0.6 + 0.4 * smooth_noise(rng, len(t), 1.5)
    x = bandpass(colored_noise(rng, len(t), -1.0), 150, 2500) * g
    x += lowpass(colored_noise(rng, len(t), -2.0), 120) * 0.6 * contour(t, [(0, 0), (1.8, 0), (2.2, 1), (T, 0.2)])
    return x * contour(t, [(0, 0), (0.6, 1), (3.2, 1), (T, 0)])


@rl('cinderfolk_1', 0.7, 'A low gruff hum (Cinderfolk greeting)', events=['cinderfolk'], vol=0.8, cat='neutral')
def cinderfolk_1(rng, T, dur):
    t = timeline(T)
    f = contour(t, [(0, 120), (0.3, 140), (T, 110)])
    x = saw(f) * 0.3 * contour(t, [(0, 0), (0.05, 1), (0.6, 0.8), (T, 0)])
    return reverb(lowpass(x, 1200), rng, 0.7, 0.2)


@rl('cinderfolk_2', 0.6, 'A low gruff grunt of agreement (Cinderfolk)', events=['cinderfolk'], vol=0.8, cat='neutral')
def cinderfolk_2(rng, T, dur):
    t = timeline(T)
    f = contour(t, [(0, 150), (T, 105)])
    x = saw(f) * 0.3 * env(t, 0.02, 0.25)
    return reverb(lowpass(x, 1100), rng, 0.7, 0.2)


def main(argv):
    todo = [s for s in RL if not argv or s['name'][3:] in argv]
    bad = []
    for s in todo:
        t0 = time.time()
        x = MS.render(s)
        path = os.path.join(MS.OUT_DIR, s['name'] + '.ogg')
        MS.encode(x, path)
        ok, info, y = MS.check(s, path)
        peak = float(np.max(np.abs(y))) if len(y) else 0.0
        print('  %-20s %5.2f s  peak %.2f  rms %.3f  %s (%.1f s)' % (s['name'], s['dur'], peak, rms(y) if len(y) else 0,
                                                                   'ok' if ok else 'BAD', time.time() - t0))
        if not ok:
            bad.append((s['name'], info))
    if bad:
        sys.exit('bad: %s' % bad)


if __name__ == '__main__':
    main(sys.argv[1:])
