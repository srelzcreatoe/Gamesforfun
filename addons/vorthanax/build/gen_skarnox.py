"""Pack files for SKARNOX, THE GLOWSCAR TYRANT (boss of the Glowscar Wastes).
build(BP, RP) writes every Skarnox file (via gen_kaiju) plus its summon item and returns the shared
entries the main builder merges: {'lang', 'sounds', 'item_textures', 'terrain_textures'}.
The boss drops (tyrant_scale, fission_core, the three weapons) are defined by gen_weapons2.py."""
import os, sys, shutil
import paths as P
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sk_model, sk_paint, sk_anims
import gen_kaiju
from gen_kaiju import Kaiju, NS, W
from gen_cinderwake import _p, _burst, _seg, _flat, _grad, _uv, AGE
from paint import rnd2, shade

KEY = 'skarnox'
BEAM_LEN = 64            # blocks the fission beam reaches
DY = -1.0634             # sk_model.ground() drops the whole model this far (px) so the soles touch y 0


def _pt(x, y, z):
    """authored (pre-grounding) bedrock px -> the grounded model"""
    return (x, round(y + DY, 2), z)


# ===================================================================== HITBOXES
# name, bone, point (bedrock px, rest layout of that bone), (width, height) blocks, damage multiplier
PARTS = [
    ('head', 'head', _pt(0, 137, -19), (5.4, 3.8), 1.4),
    ('snout', 'head', _pt(0, 134, -41), (3.8, 2.6), 1.3),
    ('brow', 'head', _pt(0, 147, -31), (4.4, 1.4), 0.8),          # the armoured brow shelf
    ('jaw', 'jaw', _pt(0, 123.5, -35), (4.8, 1.6), 1.3),
    ('throat', 'neck', _pt(0, 121, -19), (2.6, 3.0), 2.0),         # the glowing throat fissure: its weak spot
    ('neck', 'neck', _pt(0, 123, 0), (4.6, 4.6), 1.0),
    ('chest_l', 'chest', _pt(11, 106, -1), (4.6, 5.0), 1.2),        # the fissured pectorals: softer
    ('chest_r', 'chest', _pt(-11, 106, -1), (4.6, 5.0), 1.2),
    ('belly', 'torso', _pt(0, 86.5, 4), (6.0, 4.8), 1.0),
    ('hips', 'pelvis', _pt(0, 63.5, 11), (6.6, 5.2), 0.9),
    ('arm_l', 'arm_l', _pt(25, 102, 0), (2.8, 4.2), 0.9),
    ('arm_r', 'arm_r', _pt(-25, 102, 0), (2.8, 4.2), 0.9),
    ('forearm_l', 'forearm_l', _pt(25, 85.5, 0), (2.4, 3.6), 0.9),
    ('forearm_r', 'forearm_r', _pt(-25, 85.5, 0), (2.4, 3.6), 0.9),
    ('claw_l', 'hand_l', _pt(25, 70, -2), (2.6, 3.2), 0.85),
    ('claw_r', 'hand_r', _pt(-25, 70, -2), (2.6, 3.2), 0.85),
    ('thigh_l', 'thigh_l', _pt(17, 50.5, 9.5), (4.8, 6.6), 0.85),
    ('thigh_r', 'thigh_r', _pt(-17, 50.5, 9.5), (4.8, 6.6), 0.85),
    ('shin_l', 'shin_l', _pt(17, 26, 9), (3.2, 5.5), 0.85),
    ('shin_r', 'shin_r', _pt(-17, 26, 9), (3.2, 5.5), 0.85),
    ('heel_l', 'ankle_l', _pt(17, 7.5, 9), (2.6, 3.6), 0.8),
    ('heel_r', 'ankle_r', _pt(-17, 7.5, 9), (2.6, 3.6), 0.8),
    ('foot_l', 'foot_l', _pt(17, -2, 2), (3.8, 1.6), 0.8),
    ('foot_r', 'foot_r', _pt(-17, -2, 2), (3.8, 1.6), 0.8),
    ('tail0', 'tail0', _pt(0, 64, 36.5), (5.6, 5.4), 0.85),
    ('tail1', 'tail1', _pt(0, 64, 59), (4.8, 4.6), 0.85),
    ('tail2', 'tail2', _pt(0, 64, 80), (4.0, 3.8), 0.85),
    ('tail3', 'tail3', _pt(0, 64, 99), (3.2, 3.0), 0.85),
    ('tail4', 'tail4', _pt(0, 64, 116), (2.6, 2.4), 0.85),
    ('club', 'club', _pt(0, 64, 135), (4.6, 3.8), 0.75),           # the crystal-studded club
    # dorsal fission crystals: armoured (0.55 of the way from the root to the tip of each cluster)
    ('cr_back0', 'cr_back0', _pt(3.5, 109.5, 29), (3.0, 3.4), 0.6),
    ('cr_spine', 'cr_spine', _pt(1.2, 121.7, 23), (2.6, 3.0), 0.6),
    ('cr_back1', 'cr_back1', _pt(3.9, 92, 26.7), (3.0, 3.4), 0.6),
    ('cr_hip', 'cr_hip', _pt(-1.5, 83.5, 31.5), (2.4, 2.6), 0.6),
    ('cr_sh_l', 'cr_sh_l', _pt(29.5, 123.3, 11.7), (2.4, 2.6), 0.6),
    ('cr_sh_r', 'cr_sh_r', _pt(-29.3, 123.4, 11.8), (2.4, 2.6), 0.6),
    ('cr_tail0', 'cr_tail0', _pt(0.5, 83.2, 41.9), (2.6, 3.0), 0.6),
    ('cr_tail1', 'cr_tail1', _pt(-0.4, 80.4, 63.8), (2.4, 2.6), 0.6),
]
# effect anchors; cry0 .. cry9 are the crystal cluster tips from the tail end to the shoulders (the charge wave)
ANCHORS = [('mouth', 'head', 'mouth'), ('aim', 'head', 'aim'), ('eye', 'head', 'eye'), ('throat', 'neck', 'throat'),
           ('core', 'pelvis', 'core'), ('chest', 'chest', 'chest'),
           ('claw_l', 'hand_l', 'claw_l'), ('claw_r', 'hand_r', 'claw_r'),
           ('foot_l', 'foot_l', 'foot_l'), ('foot_r', 'foot_r', 'foot_r'), ('tail_tip', 'club', 'tail_tip')] + \
          [(f'cry{i}', c, f'{c}_top') for i, c in enumerate(sk_anims.CLUSTERS)]


# ===================================================================== GLOW OVERLAY (the charge wave, tail -> head)
CHG = f"q.property('{NS}:charge')"
LEVELS = {
    'g_club': 1, 'g_cr_tail3': 1, 'g_cr_tail2': 2, 'g_cr_tail1': 3, 'g_cr_tail0': 4, 'g_cr_hip': 5,
    'g_cr_back1': 6, 'g_cr_back0': 7, 'g_cr_spine': 7, 'g_cr_sh_l': 7, 'g_cr_sh_r': 7, 'g_chest': 7,
    'g_neck': 8, 'g_head': 8, 'g_jaw': 8,
}
_LEAF_MATS = {'g_club': ('club', {'crystal'}), 'g_chest': ('chest', {'fissure'}), 'g_neck': ('neck', {'fissure'}),
              'g_head': ('head', {'eye', 'crystal', 'mouth'}), 'g_jaw': ('jaw', {'mouth'})}
GLOW_LEAVES = [(leaf, *(_LEAF_MATS.get(leaf) or (leaf[2:], {'crystal'})), f"{CHG} >= {lvl}") for leaf, lvl in LEVELS.items()]


# ===================================================================== PARTICLES
FISSION = _grad((0, "#FFECFFDC"), (0.25, "#FF7CEB5A"), (0.6, "#E02EB02A"), (1, "#000C4410"))
SMOKE = _grad((0, "#B0464E3C"), (0.5, "#8C383E30"), (1, "#00242820"))
ASH = _grad((0, "#C0827E72"), (1, "#00524E46"))


def particles():
    P = {}
    # --- the fission beam (drawn by the script every tick while it fires)
    P['sk_beam_halo'] = _p('sk_beam_halo', _seg(0.12, _grad((0, "#C07CEB5A"), (0.5, "#A02EB02A"), (1, "#000C4410")), 1.0, True))
    P['sk_beam_core'] = _p('sk_beam_core', _seg(0.1, _grad((0, "#FFFFFFFF"), (0.6, "#FFECFFDC"), (1, "#C0B2F98E")), 0.9))
    P['sk_beam_aim'] = _p('sk_beam_aim', _seg(0.1, _grad((0, "#802EB02A"), (1, "#007CEB5A")), 1.0, True))
    P['sk_beam_spark'] = _p('sk_beam_spark', _burst(2, "math.random(0.25, 0.5)", "math.random(1.5, 4)", 0.45, 0.05,
                                                   _grad((0, "#FFFFFFFF"), (0.4, "#FF7CEB5A"), (1, "#002EB02A")),
                                                   'star', None, 0.8, (0, 0, 0), 2.0))
    P['sk_beam_muzzle'] = _p('sk_beam_muzzle', _burst(1, 0.12, 0, 5.4, 3.8,
                                                     _grad((0, "#FFFFFFFF"), (1, "#C07CEB5A")), 'glow', None, 0.0, spin=False))
    P['sk_beam_impact'] = _p('sk_beam_impact', _burst(6, "math.random(0.4, 0.8)", "math.random(4, 9)", 1.4, 3.8, FISSION,
                                                     'glow', None, 0.6, (0, 2.5, 0), 3.0))
    P['sk_smoke'] = _p('sk_smoke', _burst(3, "math.random(1.2, 2.0)", "math.random(0.6, 1.8)", 1.4, 4.2, SMOKE, 'smoke', None,
                                         0.8, (0, 1.8, 0), 1.2), 'particles_alpha')
    # --- charge-up: light pours into the maw, the crystals flare one cluster at a time
    P['sk_charge_in'] = _p('sk_charge_in', {
        "minecraft:emitter_rate_instant": {"num_particles": 6},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 5.5, "direction": "inwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.5},
        "minecraft:particle_initial_speed": 11.0,
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": {"size": [0.38, 0.38], "facing_camera_mode": "rotate_xyz", "uv": _uv('star')},
        "minecraft:particle_appearance_tinting": _grad((0, "#000C4410"), (0.3, "#FF4ED23A"), (1, "#FFECFFDC"))})
    P['sk_crystal_flare'] = _p('sk_crystal_flare', _burst(7, "math.random(0.5, 1.0)", "math.random(2, 5)", 0.7, 0.12,
                                                         _grad((0, "#FFECFFDC"), (0.3, "#FF7CEB5A"), (1, "#002EB02A")),
                                                         'star', None, 0.7, (0, 3.0, 0), 1.6, direction=[0, 1, 0]))
    P['sk_crystal_glow'] = _p('sk_crystal_glow', _burst(1, 0.7, 0, 3.4, 1.2, _grad((0, "#E07CEB5A"), (1, "#002EB02A")),
                                                       'glow', None, 0.0, spin=False, local=True))
    P['sk_maw'] = _p('sk_maw', {
        "minecraft:emitter_local_space": {"position": True, "rotation": False},
        "minecraft:emitter_rate_steady": {"spawn_rate": 18, "max_particles": 40},
        "minecraft:emitter_lifetime_once": {"active_time": 1.8},
        "minecraft:emitter_shape_sphere": {"radius": 1.4, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.5},
        "minecraft:particle_initial_speed": 1.0,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 1.5, 0]},
        "minecraft:particle_appearance_billboard": {"size": [f"0.9 - 0.6 * {AGE}", f"0.9 - 0.6 * {AGE}"],
                                                    "facing_camera_mode": "rotate_xyz", "uv": _uv('glow')},
        "minecraft:particle_appearance_tinting": FISSION})
    # --- ground: footfalls, stomp quake rings, the crater cracks
    P['sk_step'] = _p('sk_step', _burst(14, "math.random(0.8, 1.4)", "math.random(2, 5)", 1.0, 2.6, ASH, 'smoke', None,
                                       1.8, (0, 0.8, 0), 2.0, shape='disc'), 'particles_alpha')
    P['sk_debris'] = _p('sk_debris', _burst(12, "math.random(0.8, 1.4)", "math.random(5, 10)", 0.45, 0.3,
                                           _grad((0, "#FF4A4640"), (0.7, "#FF34302C"), (1, "#00282420")), 'pixel', None,
                                           1.2, (0, -22, 0), 0.4, direction=["math.random(-1, 1)", "math.random(1, 2.2)",
                                                                              "math.random(-1, 1)"], shape='disc'),
                     'particles_alpha')
    P['sk_ring'] = _p('sk_ring', _flat(3, 30, 0.9, _grad((0, "#FFECFFDC"), (0.3, "#E07CEB5A"), (1, "#002EB02A"))))
    P['sk_crack'] = _p('sk_crack', {
        "minecraft:emitter_rate_instant": {"num_particles": 4},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_disc": {"radius": 2.0, "plane_normal": "y", "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.6, 1.1)"},
        "minecraft:particle_initial_speed": "math.random(1, 3)",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 1.0},
        "minecraft:particle_appearance_billboard": {
            "size": [f"0.35 + 0.2 * v.particle_random_1", f"(1.6 + 2.4 * v.particle_random_2) * (1 - {AGE} * 0.6)"],
            "facing_camera_mode": "lookat_y", "uv": _uv('bar')},
        "minecraft:particle_appearance_tinting": _grad((0, "#FFB2F98E"), (0.4, "#E04ED23A"), (1, "#001C8C20"))})
    # --- the crystal eruption: a green crack races out, then crystal spikes burst from it
    P['sk_spike_warn'] = _p('sk_spike_warn', _burst(6, "math.random(0.4, 0.7)", "math.random(0.5, 2)", 0.6, 0.3,
                                                   _grad((0, "#FF7CEB5A"), (1, "#002EB02A")), 'star', None, 1.2,
                                                   (0, 1.5, 0), 1.0, direction=[0, 1, 0], shape='disc'))
    P['sk_spike'] = _p('sk_spike', {
        "minecraft:emitter_rate_instant": {"num_particles": 4},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_disc": {"radius": 1.1, "plane_normal": "y", "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(1.1, 1.5)"},
        "minecraft:particle_initial_speed": 0,
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": {
            "size": [f"0.7 + 0.5 * v.particle_random_1",
                     f"(4 + 5 * v.particle_random_2) * math.min(1, {AGE} * 7) * (1 - math.max(0, {AGE} - 0.7) * 3.3)"],
            "facing_camera_mode": "lookat_y", "uv": _uv('bar')},
        "minecraft:particle_appearance_tinting": _grad((0, "#FFECFFDC"), (0.15, "#FF7CEB5A"), (0.7, "#F02EB02A"),
                                                       (1, "#00126618"))})
    # --- the fission pulse (stage III): every crystal blazes, then a ring of green fire rolls out
    P['sk_pulse_warn'] = _p('sk_pulse_warn', _burst(1, 0.35, 0, 7.0, 9.0, _grad((0, "#507CEB5A"), (0.5, "#A04ED23A"),
                                                                               (1, "#002EB02A")),
                                                   'glow', None, 0.0, spin=False))
    P['sk_pulse_ring'] = _p('sk_pulse_ring', _flat(4, 52, 1.1, _grad((0, "#FFFFFFFF"), (0.2, "#FFB2F98E"),
                                                                     (0.6, "#E04ED23A"), (1, "#000C4410"))))
    P['sk_pulse_burst'] = _p('sk_pulse_burst', _burst(40, "math.random(0.6, 1.2)", "math.random(14, 26)", 1.6, 3.4, FISSION,
                                                     'glow', None, 2.0, (0, 1.0, 0), 2.2))
    # --- stage III passive: drifting green fallout
    P['sk_fallout'] = _p('sk_fallout', {
        "minecraft:emitter_rate_instant": {"num_particles": 6},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 7.0, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(2.2, 3.6)"},
        "minecraft:particle_initial_speed": "math.random(0.2, 0.8)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": ["math.sin(v.particle_age * 90 + v.particle_random_1 * 360) * 0.6",
                                                                      -0.5, "math.cos(v.particle_age * 80) * 0.6"],
                                              "linear_drag_coefficient": 0.9},
        "minecraft:particle_appearance_billboard": {"size": [f"0.22 * (1 - {AGE} * 0.5)", f"0.22 * (1 - {AGE} * 0.5)"],
                                                    "facing_camera_mode": "rotate_xyz", "uv": _uv('mote')},
        "minecraft:particle_appearance_tinting": _grad((0, "#00B2F98E"), (0.15, "#FF7CEB5A"), (0.8, "#C02EB02A"),
                                                       (1, "#00126618"))})
    return P


# ===================================================================== SOUNDS + TEXT
def sounds():
    def cs(files, vol=1.0, maxd=192.0, mind=32.0, cat="hostile", pitch=1.0):
        return {"category": cat, "max_distance": maxd, "min_distance": mind,
                "sounds": [{"name": f"sounds/vorthanax/{f}", "volume": vol, "pitch": pitch} for f in files]}
    return {
        f"{NS}.sk.roar": cs(["sk_roar"], 1.0, 256.0, 48.0),
        f"{NS}.sk.growl": cs(["sk_growl"], 1.0, 128.0, 24.0),
        f"{NS}.sk.hurt": cs(["sk_hurt"], 1.0, 96.0, 16.0),
        f"{NS}.sk.death": cs(["sk_death"], 1.0, 256.0, 64.0),
        f"{NS}.sk.stomp": cs(["sk_stomp"], 1.0, 192.0, 32.0),
        f"{NS}.sk.step": cs(["sk_stomp"], 0.5, 96.0, 16.0, pitch=1.2),
        f"{NS}.sk.tail": cs(["sk_tail"], 1.0, 128.0, 24.0),
        f"{NS}.sk.charge": cs(["sk_charge"], 1.0, 160.0, 32.0),
        f"{NS}.sk.breath_loop": cs(["sk_breath_loop"], 0.9, 160.0, 32.0),
        f"{NS}.sk.pulse": cs(["sk_pulse"], 1.0, 192.0, 40.0),
    }


LANG = {
    f"entity.{NS}:{KEY}.name": "§aSkarnox, the Glowscar Tyrant",
    f"item.spawn_egg.entity.{NS}:{KEY}.name": "Spawn Skarnox (Glowscar Tyrant)",
    f"entity.{NS}:{KEY}_part.name": "Skarnox",
    f"entity.{NS}:{KEY}_corpse.name": "Fallen Tyrant",
    f"item.{NS}:tyrant_lure.name": "§aTyrant Lure",
    f"item.{NS}:tyrant_lure.desc": "Use it at the altar of the Ground Zero crater in the Glowscar Wastes",
}


# ===================================================================== ITEM (the summon lure)
def _icon():
    """fallback 16x16 icon (the real art lives in assets_src/textures/items/tyrant_lure.png)"""
    im = np.zeros((16, 16, 4), np.uint8)
    metal = [(40, 42, 38), (70, 72, 64), (104, 106, 94)]
    green = [(46, 176, 42), (124, 235, 90), (236, 255, 220)]
    for y in range(3, 14):
        for x in range(5, 11):
            im[y, x] = (*metal[1 if x in (5, 10) else 2 if x == 6 else 0], 255)
    for y in range(5, 12):
        for x in range(7, 10):
            im[y, x] = (*green[2 if (x, y) == (8, 8) else 1 if abs(x - 8) + abs(y - 8) < 3 else 0], 255)
    return Image.fromarray(im, 'RGBA')


def bp_items():
    lure = {"format_version": "1.21.100", "minecraft:item": {
        "description": {"identifier": f"{NS}:tyrant_lure", "menu_category": {"category": "items"}},
        "components": {
            "minecraft:icon": {"textures": {"default": f"{NS}_tyrant_lure"}},
            "minecraft:display_name": {"value": f"item.{NS}:tyrant_lure.name"},
            "minecraft:max_stack_size": 1,
            "minecraft:glint": True,
            "minecraft:rarity": "epic",
        }}}
    return {'tyrant_lure': lure}


# ===================================================================== SPEC + BUILD
def spec():
    k = Kaiju()
    k.key = KEY
    k.js_name = 'SKARNOX_DATA'
    k.scale = sk_anims.SCALE
    k.max_hp = 4000
    k.collision = (3.0, 6.0)
    k.families = ['vorthanax', 'kaiju', 'tyrant', 'boss', 'mob']
    k.egg = ('#26282a', '#7ceb5a')
    k.parts = PARTS
    k.anchors = ANCHORS
    k.glow = {'leaves': GLOW_LEAVES, 'paint': sk_paint.glow_paint, 'inflate': 0.25, 'tex_w': 256}
    k.vis = (80, 48, (0, 16, 0))
    k.extra_props = {f"{NS}:charge": {"type": "int", "range": [0, 8], "default": 0, "client_sync": True}}
    k.client_particles = {"step_dust": f"{NS}:sk_step", "maw_glow": f"{NS}:sk_maw", "crystal_glow": f"{NS}:sk_crystal_glow",
                          "crystal_flare": f"{NS}:sk_crystal_flare", "charge_in": f"{NS}:sk_charge_in",
                          "debris": f"{NS}:sk_debris"}
    k.client_sounds = {"step": f"{NS}.sk.step"}
    feet = {"0.02": "foot_l", "1.2": "foot_r"}
    tops = [f'{c}_top' for c in sk_anims.CLUSTERS]
    C = sk_anims.BREATH_CHARGE
    k.anim_fx = {
        'walk': {"sound_effects": {t: {"effect": "step"} for t in feet},
                 "particle_effects": {t: {"effect": "step_dust", "locator": loc} for t, loc in feet.items()}},
        'roar': {"particle_effects": {"0.6": {"effect": "maw_glow", "locator": "mouth"}}},
        'stomp': {"particle_effects": {"1.1": [{"effect": "step_dust", "locator": "foot_l"},
                                               {"effect": "debris", "locator": "foot_l"}]}},
        'eruption': {"particle_effects": {
            "0.5": [{"effect": "crystal_flare", "locator": t} for t in tops],
            "1.0": [{"effect": "step_dust", "locator": "foot_r"}, {"effect": "debris", "locator": "foot_r"}]}},
        'breath': {"particle_effects": {
            **{f"{(C - 0.3) * i / len(tops) + 0.05:.2f}": [{"effect": "crystal_glow", "locator": t},
                                                           {"effect": "crystal_flare", "locator": t}]
               for i, t in enumerate(tops)},
            "1.4": {"effect": "charge_in", "locator": "mouth"}, "1.8": {"effect": "charge_in", "locator": "mouth"},
            "2.15": {"effect": "charge_in", "locator": "mouth"}, "2.0": {"effect": "maw_glow", "locator": "mouth"}}},
        'pulse': {"particle_effects": {
            "0.5": [{"effect": "crystal_glow", "locator": t} for t in tops],
            f"{sk_anims.PULSE_BURST:.2f}": [{"effect": "crystal_flare", "locator": t} for t in tops]}},
        'emerge': {"particle_effects": {f"{sk_anims.EMERGE_ROAR:.2f}": {"effect": "maw_glow", "locator": "mouth"}}},
    }
    k.lang = LANG
    k.sounds = sounds()
    k.particles = particles()
    k.walk_avg = {'idle': (4.0, 4), 'walk': (sk_anims.WALK_LEN, 6)}
    k.corpse_fade = True          # the corpse's crystals flicker out (skarnox.js deathTick)
    k.corpse_still = True         # and the body lies still once it is down (no 'base' sway on the corpse)
    return k


def build(BP, RP):
    S = spec()
    M = sk_model.build()
    M.pack()
    tex = sk_paint.paint_model(M, (1, 2, 3))
    tex['dead'] = sk_paint.dead_texture(tex[3])
    A = sk_anims.build_all(M)
    out = gen_kaiju.write(S, BP, RP, M, tex, A, sk_anims.MODES, sk_anims.ACTIONS)
    os.makedirs(f'{RP}/textures/items', exist_ok=True)
    tex_entries = {}
    for name, item in bp_items().items():
        W(f'{BP}/items/{NS}_{name}.json', item)
        art = os.path.join(P.ROOT, 'assets_src', 'textures', 'items', f'{name}.png')
        if os.path.exists(art):
            shutil.copy(art, f'{RP}/textures/items/{NS}_{name}.png')
        else:
            _icon().save(f'{RP}/textures/items/{NS}_{name}.png')
        tex_entries[f'{NS}_{name}'] = f'textures/items/{NS}_{name}'
    return {'lang': out['lang'], 'sounds': out['sounds'], 'item_textures': tex_entries, 'terrain_textures': {}}


if __name__ == '__main__':
    import tempfile
    out = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()
    r = build(f'{out}/BP', f'{out}/RP')
    print(out, {k: len(v) for k, v in r.items()})
