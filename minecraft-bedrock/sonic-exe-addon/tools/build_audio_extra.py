#!/usr/bin/env python3
"""Extra sounds for v3.2 (run after build_audio.py; it merges into sound_definitions.json).

  sonicexe.fx.ring_loss   rings bursting out of you: a sparkling chime that sours as it falls
  sonicexe.fx.scream      a distorted scream, right in your ear
  sonicexe.fx.bones       bones cracking out of the ground
  voices                  "One more time." "Game over." "Look up." Lord X style lines, and
                          Xoniezer's "Dance for me." / "Come here, puppet."
"""
import json
import os
import shutil

import numpy as np

import build_audio as A

RP = A.RP
SR = A.SR

VOICE = {
    "one_more_time": "One more time.",
    "game_over": "Game over.",
    "play_again": "Let's play again.",
    "look_up": "Look up.",
    "run_from_god": "Did you really think you could run from a god?",
    "youre_mine": "You're mine.",
    "hill_act": "Welcome to my zone.",
    "dont_look_up": "Don't look up.",
}
XVOICE = {
    "x_dance": "Dance for me.",
    "x_come_here": "Come here, puppet.",
    "x_mouth": "Step inside.",
}


def fx_ring_loss():
    n = A.secs(1.4)
    buf = np.zeros(n)
    notes = [88, 86, 83, 81, 79, 76, 74, 71]
    for i, m in enumerate(notes):
        tone = A.bell(m, 0.32, vol=0.32, detune=0.004 * i)  # the further it falls, the more out of tune
        A.mix_at(buf, tone, int(i * 0.045 * SR))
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
    rng = np.random.default_rng(5)
    for i in range(7):
        k = A.secs(rng.uniform(0.02, 0.06))
        crack = A.highpass(A.noise(k), 1800) * np.exp(-np.linspace(0, 9, k))
        A.mix_at(buf, crack * rng.uniform(0.5, 1.0), int(rng.uniform(0.0, 0.5) * SR))
    t = A.t_axis(n)
    thud = np.sin(2 * np.pi * (70 - 30 * t) * t) * np.exp(-t * 8) * 0.9
    buf += thud
    return A.normalize(A.distort(buf, 2.0), 0.9)


def main():
    path = os.path.join(RP, "sounds", "sound_definitions.json")
    with open(path) as f:
        data = json.load(f)
    defs = data["sound_definitions"]

    def define(key, files, max_d=48, min_d=2, category="hostile"):
        defs[key] = {"category": category, "max_distance": max_d, "min_distance": min_d,
                     "sounds": [{"name": f, "volume": 1.0, "load_on_low_memory": True} for f in files]}

    for k, x in {"ring_loss": fx_ring_loss(), "scream": fx_scream(), "bones": fx_bones()}.items():
        define(f"sonicexe.fx.{k}", [A.write_ogg(f"fx/{k}", x)], max_d=48 if k != "ring_loss" else 24)
        print("fx", k)
    for key, text in VOICE.items():
        define(f"sonicexe.voice.{key}", [A.write_ogg(f"voice/{key}", A.voice_line(text))], max_d=48, min_d=4)
        print("voice", key)
    for key, text in XVOICE.items():
        define(f"sonicexe.voice.{key}", [A.write_ogg(f"voice/{key}", A.xvoice_line(text))], max_d=64, min_d=4)
        print("xvoice", key)
    with open(path, "w") as f:
        json.dump(data, f, indent=1)
    shutil.rmtree(A.TMP, ignore_errors=True)
    print("sound definitions:", len(defs))


if __name__ == "__main__":
    main()
