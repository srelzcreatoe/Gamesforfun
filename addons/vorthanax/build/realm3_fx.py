"""Layered particle effects for the Rift's and the Abyss's new mobs, mechanics, towns and landmarks (realm3).

Every effect is a stack of simple layers the script fires together (a soft glow, a bright flash, velocity-aligned
spark streaks, a flat shockwave ring, rising motes or embers, smoke), the dense glow / spark / shockwave look of the
Java particle mods, built from our own atlas. The atlas cells are white or grey so one shape serves both realms:
the Rift tints them violet / lilac / cyan, the Abyss amber / orange / ash.

build(BP, RP) writes RP/textures/particle/vorthanax_realmfx.png and RP/particles/vorthanax_rl_*.json"""
import json, os
import numpy as np
from PIL import Image

NS = 'vorthanax'
ATLAS = f'textures/particle/{NS}_realmfx'
AW = 128
AGE = "v.particle_age / v.particle_lifetime"
CELLS = {}


# ------------------------------------------------------------------------------------------------ atlas cells
def _grid(w=16):
    yy, xx = np.mgrid[0:w, 0:w]
    c = (w - 1) / 2
    return xx - c, yy - c


def _img(a, rgb=(255, 255, 255)):
    out = np.zeros(a.shape + (4,), np.uint8)
    out[..., 0], out[..., 1], out[..., 2] = rgb
    out[..., 3] = np.clip(a * 255, 0, 255).astype(np.uint8)
    return out


def c_glow():
    x, y = _grid()
    d = np.hypot(x, y) / 8
    return _img(np.clip(1 - d, 0, 1) ** 2.2)


def c_flash():
    x, y = _grid()
    d = np.hypot(x, y) / 8
    a = np.clip(1 - d, 0, 1) ** 1.2
    a = np.maximum(a, np.clip(1 - np.abs(x) / 1.2, 0, 1) * np.clip(1 - np.abs(y) / 8, 0, 1))
    a = np.maximum(a, np.clip(1 - np.abs(y) / 1.2, 0, 1) * np.clip(1 - np.abs(x) / 8, 0, 1))
    return _img(a)


def c_dot():
    x, y = _grid()
    return _img((np.maximum(np.abs(x), np.abs(y)) < 2.6).astype(float))


def c_streak():
    x, y = _grid()
    a = np.clip(1 - np.abs(y) / 2.2, 0, 1) * np.clip(1 - np.abs(x) / 8, 0, 1) ** 0.6
    return _img(a)


def c_mote():
    x, y = _grid()
    d = np.hypot(x, y)
    return _img(np.clip(1 - d / 3.5, 0, 1) ** 1.5 + (d < 1.6) * 0.5)


def c_ring(r0, r1, w=16):
    x, y = _grid(w)
    d = np.hypot(x, y)
    mid, half = (r0 + r1) / 2, (r1 - r0) / 2
    a = np.clip(1 - np.abs(d - mid) / half, 0, 1) ** 0.8
    return _img(a)


def c_shard():
    x, y = _grid()
    a = (np.abs(x) * 2.2 + np.abs(y) * 0.8 < 7).astype(float)
    a *= 0.75 + 0.25 * (x > 0)
    return _img(a)


def c_chevron():
    x, y = _grid()
    a = ((np.abs(np.abs(x) * 0.8 + y - 0) < 1.6) & (np.abs(x) < 6)).astype(float)
    return _img(a)


def c_flake():
    x, y = _grid()
    a = ((np.abs(x + y * 0.3) < 3.2) & (np.abs(y - x * 0.2) < 1.6)).astype(float)
    return _img(a, (200, 196, 192))


def c_rune():
    x, y = _grid()
    d = np.hypot(x, y)
    ang = np.arctan2(y, x)
    a = ((d > 5.6) & (d < 7.2)).astype(float) * (0.5 + 0.5 * (np.sin(ang * 8) > 0))
    a = np.maximum(a, ((d > 2.4) & (d < 3.4)).astype(float))
    return _img(a)


def c_smoke(k, n=8):
    r = np.random.RandomState(31 + k)
    x, y = _grid()
    d = np.hypot(x, y)
    rad = 3.2 + 4.2 * k / (n - 1)
    a = np.clip(1 - d / rad, 0, 1) ** 0.8
    a *= 0.75 + 0.25 * r.rand(16, 16)
    a *= (1 - 0.6 * k / (n - 1))
    return _img(a, (226, 222, 220))


def c_flame(k, n=6):
    x, y = _grid()
    h = 7.5 - k * 0.6
    w = 3.6 * (1 - (y + 7.5) / 16) ** 0.5 + 0.8
    a = ((np.abs(x + np.sin(y * 0.6 + k) * 0.8) < w * 0.9) & (y > -h)).astype(float)
    a *= np.clip((y + h) / 6, 0, 1)
    return _img(a)


def atlas():
    A = np.zeros((AW, AW, 4), np.uint8)

    def put(name, img, cx, cy):
        h, w = img.shape[:2]
        A[cy:cy + h, cx:cx + w] = img
        CELLS[name] = (cx, cy, w, h)
    row = [('glow', c_glow()), ('flash', c_flash()), ('dot', c_dot()), ('streak', c_streak()), ('mote', c_mote()),
           ('ring', c_ring(5.0, 7.5)), ('shock', c_ring(3.0, 7.6)), ('shard', c_shard())]
    for i, (n, im) in enumerate(row):
        put(n, im, i * 16, 0)
    row = [('chevron', c_chevron()), ('flake', c_flake()), ('rune', c_rune())]
    for i, (n, im) in enumerate(row):
        put(n, im, i * 16, 16)
    for k in range(8):
        put(f'smoke{k}', c_smoke(k), k * 16, 32)
    for k in range(6):
        put(f'fire{k}', c_flame(k), k * 16, 48)
    put('bigring', c_ring(10.0, 15.5, 32), 0, 64)
    put('bigshock', c_ring(6.0, 15.5, 32), 32, 64)
    return Image.fromarray(A, 'RGBA')


# ------------------------------------------------------------------------------------------------ particle JSON
def _uv(name, frames=None, fps=12):
    x, y, w, h = CELLS[name]
    if frames:
        return {"texture_width": AW, "texture_height": AW,
                "flipbook": {"base_UV": [x, y], "size_UV": [w, h], "step_UV": [w, 0], "frames_per_second": fps,
                             "max_frame": frames, "stretch_to_lifetime": True}}
    return {"texture_width": AW, "texture_height": AW, "uv": [x, y], "uv_size": [w, h]}


def _tint(*stops):
    return {"color": {"gradient": {f"{t:.2f}": c for t, c in stops}, "interpolant": AGE}}


def _size(a, b):
    s = f"{a} + ({b} - {a}) * {AGE}"
    return [s, s]


def _p(ident, comps, material='particles_add'):
    return {"format_version": "1.10.0", "particle_effect": {
        "description": {"identifier": f"{NS}:{ident}", "basic_render_parameters": {"material": material, "texture": ATLAS}},
        "components": comps}}


def burst(n, life, speed, s0, s1, uv, tint, radius=0.3, accel=(0, 0, 0), drag=1.5, facing='rotate_xyz', spin=True,
          direction='outwards', collide=None, rate=None, active=0.05, shape='sphere', size=None, offset=None,
          max_particles=120):
    c = {"minecraft:emitter_lifetime_once": {"active_time": active},
         "minecraft:particle_lifetime_expression": {"max_lifetime": life},
         "minecraft:particle_initial_speed": speed,
         "minecraft:particle_motion_dynamic": {"linear_acceleration": list(accel), "linear_drag_coefficient": drag},
         "minecraft:particle_appearance_billboard": {"size": size or _size(s0, s1), "facing_camera_mode": facing, "uv": uv},
         "minecraft:particle_appearance_tinting": tint}
    if shape == 'sphere':
        c["minecraft:emitter_shape_sphere"] = {"radius": radius, "direction": direction}
    elif shape == 'disc':
        c["minecraft:emitter_shape_disc"] = {"radius": radius, "plane_normal": "y", "direction": direction}
    elif shape == 'box':
        c["minecraft:emitter_shape_box"] = {"half_dimensions": list(radius), "direction": direction}
    else:
        c["minecraft:emitter_shape_point"] = {"direction": direction} if direction != 'outwards' else {}
    if offset:
        for k in ("minecraft:emitter_shape_sphere", "minecraft:emitter_shape_disc", "minecraft:emitter_shape_box"):
            if k in c:
                c[k]["offset"] = list(offset)
    if rate:
        c["minecraft:emitter_rate_steady"] = {"spawn_rate": rate, "max_particles": max_particles}
    else:
        c["minecraft:emitter_rate_instant"] = {"num_particles": n}
    if spin:
        c["minecraft:particle_initial_spin"] = {"rotation": "math.random(0, 360)", "rotation_rate": "math.random(-90, 90)"}
    if collide:
        c["minecraft:particle_motion_collision"] = {"collision_drag": 4.0, "coefficient_of_restitution": collide,
                                                    "collision_radius": 0.05}
    if facing == 'lookat_direction':
        c["minecraft:particle_appearance_billboard"]["direction"] = {"mode": "derive_from_velocity",
                                                                     "min_speed_threshold": 0.01}
    return c


def flat(s0, s1, life, uv, tint, lift=0.1, spin=0):
    c = {"minecraft:emitter_rate_instant": {"num_particles": 1},
         "minecraft:emitter_lifetime_once": {"active_time": 0.05},
         "minecraft:emitter_shape_point": {"offset": [0, lift, 0]},
         "minecraft:particle_lifetime_expression": {"max_lifetime": life},
         "minecraft:particle_appearance_billboard": {"size": _size(s0, s1), "facing_camera_mode": "emitter_transform_xz",
                                                     "uv": uv},
         "minecraft:particle_appearance_tinting": tint}
    if spin:
        c["minecraft:particle_initial_spin"] = {"rotation": "math.random(0, 360)", "rotation_rate": spin}
    return c


# the realms' colours: hot core -> mid -> fade
PAL = {
    'rift': ("#FFFFFFFF", "#FFE6D2FF", "#FFB070FF", "#00803CD0"),       # white -> lilac -> violet
    'abyss': ("#FFFFFFFF", "#FFFFE0A0", "#FFFF9A3A", "#00C83A0A"),      # white -> pale gold -> orange -> ember
    'cyan': ("#FFFFFFFF", "#FFD8F4FF", "#FF8AD0FF", "#003A80D0"),       # drift crystals / currents
    'ash': ("#00FFFFFF", "#C8A8A0A0", "#A0807878", "#00403838"),        # ash and smoke (blend)
}


def T3(p):
    a, b, c, d = PAL[p]
    return _tint((0, a), (0.25, b), (0.65, c), (1, d))


def particles():
    atlas()
    P = {}
    for realm in ('rift', 'abyss'):
        t = T3(realm)
        r = realm
        P[f'rl_{r}_glow'] = (burst(1, 0.4, 0, 2.6, 0.6, _uv('glow'), t, 0.0, spin=False), 'particles_add')
        P[f'rl_{r}_flash'] = (burst(1, 0.18, 0, 1.6, 3.0, _uv('flash'), t, 0.0), 'particles_add')
        P[f'rl_{r}_sparks'] = (burst(14, "math.random(0.4, 0.8)", "math.random(5, 12)", 0, 0, _uv('streak'), t, 0.2,
                                     (0, -14, 0), 1.2, 'lookat_direction', spin=False, collide=0.4,
                                     size=[f"0.32 * (1 - {AGE})", "0.06"]), 'particles_add')
        P[f'rl_{r}_ring'] = (flat(0.6, 6.0, 0.45, _uv('bigshock'), t, 0.12), 'particles_add')
        P[f'rl_{r}_ring_big'] = (flat(1.0, 11.0, 0.6, _uv('bigshock'), t, 0.12), 'particles_add')
        P[f'rl_{r}_ring_air'] = (burst(1, 0.35, 0, 0.5, 3.6, _uv('ring'), t, 0.0, spin=False), 'particles_add')
        P[f'rl_{r}_pixels'] = (burst(10, "math.random(0.5, 1.0)", "math.random(2, 6)", 0.1, 0.04, _uv('dot'), t, 0.3,
                                     (0, -8, 0), 1.0, collide=0.3), 'particles_add')
        P[f'rl_{r}_aura'] = (burst(3, "math.random(0.8, 1.4)", "math.random(0.2, 0.6)", 0.14, 0.04, _uv('mote'), t,
                                   0.6, (0, 0.8, 0), 1.0, spin=False), 'particles_add')
        P[f'rl_{r}_trail'] = (burst(2, "math.random(0.3, 0.5)", "math.random(0.1, 0.4)", 0.5, 0.08, _uv('glow'), t, 0.15,
                                    (0, 0, 0), 1.0, spin=False), 'particles_add')
        P[f'rl_{r}_orb'] = (burst(1, 0.1, 0, 0.8, 0.7, _uv('glow'), _tint((0, "#FFFFFFFF"), (1, "#FFFFFFFF")), 0.0,
                                  spin=False), 'particles_add')
        P[f'rl_{r}_ward'] = (flat(2.0, 18.0, 1.0, _uv('bigring'), t, 0.2, spin=20), 'particles_add')
    # --- the Rift
    rift, cyan = T3('rift'), T3('cyan')
    P['rl_rift_motes'] = (burst(6, "math.random(1.2, 2.2)", "math.random(0.3, 1.0)", 0.12, 0.04, _uv('mote'), rift, 1.6,
                                (0, 0.5, 0), 0.8, spin=False), 'particles_add')
    P['rl_updraft'] = (burst(0, "math.random(0.8, 1.3)", "math.random(4, 7)", 0.35, 0.15, _uv('chevron'), cyan,
                             (1.3, 0.1, 1.3), (0, 2, 0), 0.4, 'lookat_y', spin=False, direction=[0, 1, 0], rate=26,
                             active=1.0, shape='box', offset=(0, 0.6, 0)), 'particles_add')
    P['rl_updraft_motes'] = (burst(0, "math.random(1.2, 1.8)", "math.random(3, 6)", 0.1, 0.04, _uv('mote'), rift,
                                   (1.4, 0.1, 1.4), (0, 1, 0), 0.3, spin=False, direction=[0, 1, 0], rate=20, active=1.0,
                                   shape='box', offset=(0, 0.6, 0)), 'particles_add')
    P['rl_current'] = (burst(3, "math.random(0.6, 1.0)", "math.random(0.2, 0.6)", 0.35, 0.05, _uv('glow'), cyan, 0.5,
                             (0, 0, 0), 1.2, spin=False), 'particles_add')
    P['rl_current_streak'] = (burst(2, "math.random(0.3, 0.5)", "math.random(6, 10)", 0, 0, _uv('streak'), cyan, 0.4,
                                    (0, 0, 0), 2.0, 'lookat_direction', spin=False,
                                    size=[f"0.6 * (1 - {AGE})", "0.07"]), 'particles_add')
    P['rl_drift'] = (burst(0, "math.random(2.0, 3.0)", "math.random(0.1, 0.4)", 0.16, 0.05, _uv('shard'), cyan, 6.0,
                           (0, 0.25, 0), 0.6, rate=10, active=1.0, max_particles=40), 'particles_add')
    P['rl_shard'] = (burst(1, 0.12, 0, 0.5, 0.45, _uv('shard'), rift, 0.0, spin=False, facing='lookat_xyz'),
                     'particles_add')
    P['rl_blink'] = (burst(18, "math.random(0.3, 0.6)", "math.random(2, 6)", 0.4, 0.05, _uv('mote'), rift, 0.6,
                           (0, 0, 0), 2.5, spin=False, direction='inwards'), 'particles_add')
    P['rl_rift_smoke'] = (burst(6, "math.random(0.8, 1.4)", "math.random(0.4, 1.2)", 0.8, 1.8, _uv('smoke0', 8),
                                _tint((0, "#00FFFFFF"), (0.1, "#C0B898E0"), (1, "#003A2050")), 0.6, (0, 0.6, 0), 1.6),
                          'particles_blend')
    # --- the Abyss
    abyss, ash = T3('abyss'), T3('ash')
    P['rl_embers'] = (burst(8, "math.random(1.0, 1.8)", "math.random(0.6, 2.0)", 0.1, 0.03, _uv('dot'), abyss, 1.0,
                            (0, 1.8, 0), 0.6, spin=False), 'particles_add')
    P['rl_smoke'] = (burst(6, "math.random(1.2, 2.0)", "math.random(0.6, 1.8)", 1.0, 2.6, _uv('smoke0', 8), ash, 0.8,
                           (0, 1.0, 0), 1.6), 'particles_blend')
    P['rl_ash_fall'] = (burst(0, "math.random(2.5, 3.5)", "math.random(0.2, 0.8)", 0.14, 0.12, _uv('flake'),
                              _tint((0, "#00FFFFFF"), (0.15, "#E0D8D0C8"), (0.85, "#C0A09890"), (1, "#00807070")),
                              (14, 1, 14), (1.2, -2.2, 0.6), 0.4, rate=70, active=2.0, shape='box', offset=(0, 9, 0),
                              max_particles=220), 'particles_blend')
    P['rl_ash_cloud'] = (burst(0, "math.random(2.0, 3.0)", "math.random(0.2, 0.6)", 3.0, 5.0, _uv('smoke0', 8),
                               _tint((0, "#00FFFFFF"), (0.2, "#90706868"), (1, "#00403838")), (16, 3, 16), (1.0, 0, 0.4),
                               0.4, rate=12, active=2.0, shape='box', offset=(0, 4, 0), max_particles=60),
                         'particles_blend')
    P['rl_geyser_warn'] = (burst(5, "math.random(0.6, 1.0)", "math.random(0.8, 2.0)", 0.5, 1.2, _uv('smoke0', 8), ash,
                                 (1.2, 0.1, 1.2), (0, 2.0, 0), 1.2, shape='box', direction=[0, 1, 0]), 'particles_blend')
    P['rl_geyser_jet'] = (burst(0, "math.random(0.7, 1.1)", "math.random(14, 20)", 0.9, 2.6, _uv('smoke0', 8),
                                _tint((0, "#FFFFFFFF"), (0.3, "#F0F0E8E0"), (1, "#00A09890")), (1.0, 0.1, 1.0),
                                (0, -6, 0), 1.4, direction=[0, 1, 0], rate=60, active=0.9, shape='box',
                                max_particles=80), 'particles_blend')
    P['rl_geyser_fire'] = (burst(0, "math.random(0.4, 0.7)", "math.random(10, 16)", 0.6, 1.2, _uv('fire0', 6), abyss,
                                 (0.8, 0.1, 0.8), (0, -4, 0), 1.0, 'lookat_y', spin=False, direction=[0, 1, 0], rate=40,
                                 active=0.7, shape='box', max_particles=50), 'particles_add')
    P['rl_bridge'] = (burst(6, "math.random(0.4, 0.8)", "math.random(0.5, 2.0)", 0.25, 0.05, _uv('dot'), abyss, 0.6,
                            (0, 2.5, 0), 1.0, spin=False), 'particles_add')
    P['rl_spit'] = (burst(1, 0.12, 0, 0.55, 0.45, _uv('glow'), abyss, 0.0, spin=False), 'particles_add')
    P['rl_fire'] = (burst(3, "math.random(0.45, 0.8)", "math.random(0.3, 1.0)", 0.45, 0.9, _uv('fire0', 6), abyss, 0.5,
                          (0, 2.2, 0), 1.5, 'lookat_y', spin=False), 'particles_add')
    P['rl_heat'] = (burst(4, "math.random(0.6, 1.0)", "math.random(0.3, 0.9)", 0.08, 0.02, _uv('dot'), abyss, 0.5,
                          (0, 1.5, 0), 0.8, spin=False), 'particles_add')
    P['rl_shade_wisp'] = (burst(4, "math.random(0.8, 1.4)", "math.random(0.2, 0.8)", 0.6, 1.4, _uv('smoke0', 8),
                                _tint((0, "#00FFFFFF"), (0.15, "#C0505050"), (1, "#00201818")), 0.6, (0, 0.6, 0), 1.0),
                          'particles_blend')
    P['rl_quench'] = (burst(12, "math.random(0.6, 1.0)", "math.random(1, 3)", 0.6, 1.6, _uv('smoke0', 8),
                            _tint((0, "#00FFFFFF"), (0.1, "#E0F0FAFF"), (1, "#00C0D8E8")), 0.5, (0, 1.5, 0), 1.4),
                      'particles_blend')
    # --- the skies (spawned far out around each explorer: starfall over the Rift, rising sky-embers and heat
    # flashes behind the Abyss's haze)
    P['rl_rift_starfall'] = (burst(1, "math.random(0.9, 1.4)", "math.random(26, 34)", 0, 0, _uv('streak'), rift, 0.0,
                                   (0, -6, 0), 0.2, 'lookat_direction', spin=False, shape='point',
                                   direction=["math.random(-1, 1)", -0.35, "math.random(-1, 1)"],
                                   size=[f"3.2 * (1 - {AGE} * 0.6)", "0.16"]), 'particles_add')
    P['rl_rift_starglint'] = (burst(1, "math.random(1.5, 2.5)", 0, 1.4, 0.2, _uv('flash'), cyan, 0.0, spin=False),
                              'particles_add')
    P['rl_abyss_skyember'] = (burst(3, "math.random(3.0, 4.5)", "math.random(1, 3)", 1.2, 0.3, _uv('glow'), abyss, 6.0,
                                    (0.6, 2.4, 0.2), 0.3, spin=False), 'particles_add')
    P['rl_abyss_heatflash'] = (burst(1, 0.5, 0, 26.0, 34.0, _uv('glow'),
                                     _tint((0, "#00FFFFFF"), (0.2, "#60FF8A3A"), (1, "#00C83A0A")), 0.0, spin=False),
                               'particles_add')
    out = {}
    for k, (comps, mat) in P.items():
        out[k] = _p(k, comps, mat)
    return out


def names():
    return sorted(particles())


def build(BP, RP):
    os.makedirs(f'{RP}/textures/particle', exist_ok=True)
    atlas().save(f'{RP}/{ATLAS}.png')
    os.makedirs(f'{RP}/particles', exist_ok=True)
    for k, v in particles().items():
        with open(f'{RP}/particles/{NS}_{k}.json', 'w') as f:
            json.dump(v, f, indent=1)


if __name__ == '__main__':
    import sys
    img = atlas()
    out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/realmfx_atlas.png'
    img.resize((AW * 4, AW * 4), Image.NEAREST).save(out)
    print('atlas ->', out, len(particles()), 'particles')
