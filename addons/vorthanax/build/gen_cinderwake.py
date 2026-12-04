"""Pack files for CINDERWAKE, THE REEF LEVIATHAN (boss of the Tidewake Sea).
build(BP, RP) writes every Cinderwake file (via gen_kaiju) plus its two key items and returns the shared
entries the main builder merges: {'lang', 'sounds', 'item_textures', 'terrain_textures'}"""
import os, sys, shutil
import paths as P
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cw_model, cw_paint, cw_anims
import gen_kaiju
from gen_kaiju import Kaiju, NS, W
from paint import rnd2, shade

KEY = 'cinderwake'
AGE = "v.particle_age / v.particle_lifetime"
BEAM_LEN = 64            # blocks the Cinder Lance reaches


# ===================================================================== HITBOXES
# name, bone, point (bedrock px, rest layout of that bone), (width, height) blocks, damage multiplier
PARTS = [
    ('head', 'head', (0, 64.5, -119), (5.0, 3.0), 1.5),
    ('snout', 'head', (0, 61, -145), (4.0, 2.0), 1.4),
    ('jaw', 'jaw', (0, 49.5, -136), (4.2, 1.4), 1.3),
    ('throat', 'sac', (0, 47, -100), (2.6, 1.8), 2.0),       # the glowing throat sac: its weak spot
    ('neck0', 'neck0', (0, 62, -63), (4.6, 4.4), 1.1),
    ('neck1', 'neck1', (0, 62, -81), (4.0, 3.8), 1.1),
    ('neck2', 'neck2', (0, 62.5, -98), (3.4, 3.3), 1.1),
    ('chest_l', 'chest', (14, 54, -41), (4.6, 6.8), 1.0),
    ('chest_r', 'chest', (-14, 54, -41), (4.6, 6.8), 1.0),
    ('flank_fl', 'torso', (12.5, 50, -12), (5.3, 6.2), 1.0),
    ('flank_fr', 'torso', (-12.5, 50, -12), (5.3, 6.2), 1.0),
    ('flank_bl', 'torso', (12.5, 50, 22), (5.3, 6.2), 1.0),
    ('flank_br', 'torso', (-12.5, 50, 22), (5.3, 6.2), 1.0),
    ('back_f', 'chest', (0, 88, -41), (3.0, 3.8), 0.6),      # reef-rock stacks: hard
    ('back_m', 'torso', (0, 86, -8), (3.6, 5.0), 0.6),
    ('back_b', 'torso', (0, 81, 24), (3.4, 3.8), 0.6),
    ('hips_l', 'hips', (12, 52, 47), (3.8, 5.6), 0.9),
    ('hips_r', 'hips', (-12, 52, 47), (3.8, 5.6), 0.9),
    ('leg_fl', 'leg_fl', (29, 46, -44), (3.6, 6.0), 0.85),
    ('shin_fl', 'shin_fl', (29, 19.5, -44), (2.8, 3.6), 0.85),
    ('foot_fl', 'foot_fl', (29, 4.5, -46), (3.8, 1.4), 0.8),
    ('leg_fr', 'leg_fr', (-29, 46, -44), (3.6, 6.0), 0.85),
    ('shin_fr', 'shin_fr', (-29, 19.5, -44), (2.8, 3.6), 0.85),
    ('foot_fr', 'foot_fr', (-29, 4.5, -46), (3.8, 1.4), 0.8),
    ('leg_hl', 'leg_hl', (27, 44, 47), (3.8, 5.4), 0.85),
    ('shin_hl', 'shin_hl', (27, 19.5, 47), (2.8, 3.6), 0.85),
    ('foot_hl', 'foot_hl', (27, 4.5, 45), (3.8, 1.4), 0.8),
    ('leg_hr', 'leg_hr', (-27, 44, 47), (3.8, 5.4), 0.85),
    ('shin_hr', 'shin_hr', (-27, 19.5, 47), (2.8, 3.6), 0.85),
    ('foot_hr', 'foot_hr', (-27, 4.5, 45), (3.8, 1.4), 0.8),
    ('tail0', 'tail0', (0, 54, 67), (4.6, 4.6), 0.85),
    ('tail1', 'tail1', (0, 54, 89), (4.0, 3.8), 0.85),
    ('tail2', 'tail2', (0, 54, 110), (3.4, 3.1), 0.85),
    ('tail3', 'tail3', (0, 54, 130), (2.8, 2.5), 0.85),
    ('tail4', 'tail4', (0, 54, 149), (2.2, 1.9), 0.85),
    ('tail5', 'tail5', (0, 54, 166), (1.8, 1.4), 0.85),
    ('fluke', 'fluke', (0, 58, 180), (2.4, 4.6), 0.8),
]
ANCHORS = [('mouth', 'head', 'mouth'), ('aim', 'head', 'aim'), ('eye', 'head', 'eye'), ('throat', 'sac', 'throat'),
           ('core', 'torso', 'core'), ('chest', 'chest', 'chest')] + \
          [(f'vent{i}', f'stack{i}', f'stack{i}_top') for i in range(7)] + \
          [(f'foot_{t}', f'foot_{t}', f'foot_{t}') for t in ('fl', 'fr', 'hl', 'hr')] + [('tail_tip', 'fluke', 'tail_tip')]


# ===================================================================== GLOW OVERLAY (the charge wave)
CHG = f"q.property('{NS}:charge')"
GLOW_LEAVES = [(f'g_stack{i}', f'stack{i}', {'vent'}, f"{CHG} >= {7 - i}") for i in range(7)] + [
    ('g_gills', 'torso', {'gill'}, f"{CHG} >= 4"),
    ('g_sac', 'sac', {'sac'}, f"{CHG} >= 7"),
    ('g_head', 'head', {'mouth', 'eye'}, f"{CHG} >= 8"),
    ('g_jaw', 'jaw', {'mouth'}, f"{CHG} >= 8"),
]
GLOW_PAL = cw_paint.PAL['glow']


def glow_paint(c, fname, P, n3, fw, fh):
    jj, ii = np.mgrid[0:fh, 0:fw]
    out = np.zeros((fh, fw, 4))
    r = rnd2(np.asarray(ii, np.int64), np.asarray(jj, np.int64), 11)
    if c.mat == 'vent':
        cx, cy = (fw - 1) / 2, (fh - 1) / 2
        rr = np.maximum(np.abs(ii - cx) / max(fw / 2, 1), np.abs(jj - cy) / max(fh / 2, 1))
        idx = 8 - rr * 3 + np.round(r - 0.5)
    elif c.mat == 'sac':
        idx = 6 + np.round(r * 2) - (jj % 3 == 0)
    elif c.mat == 'eye':
        idx = np.full((fh, fw), 8.0)
    else:
        idx = 6 + np.round(r * 2.4)
    out[..., :3] = shade(GLOW_PAL, idx)
    out[..., 3] = 0          # fully emissive
    return out


# ===================================================================== PARTICLES
def _uv(cell, frames=None, fps=10):
    pos = {'glow': (0, 0), 'ring': (32, 0), 'star': (64, 0), 'smoke': (96, 0), 'flame': (0, 32), 'bar': (0, 64),
           'pixel': (32, 64), 'strip': (64, 64), 'flake': (96, 64), 'mote': (0, 96)}[cell]
    if frames:
        return {"texture_width": 128, "texture_height": 128,
                "flipbook": {"base_UV": list(pos), "size_UV": [32, 32], "step_UV": [32, 0], "frames_per_second": fps,
                             "max_frame": frames, "stretch_to_lifetime": True}}
    return {"texture_width": 128, "texture_height": 128, "uv": list(pos), "uv_size": [32, 32]}


def _grad(*stops):
    return {"color": {"gradient": {f"{t:.2f}": c for t, c in stops}, "interpolant": AGE}}


def _p(ident, comps, material='particles_add'):
    return {"format_version": "1.10.0", "particle_effect": {
        "description": {"identifier": f"{NS}:{ident}",
                        "basic_render_parameters": {"material": material, "texture": f"textures/particle/{NS}_particles"}},
        "components": comps}}


def _burst(n, life, speed, size0, size1, g, cell='glow', frames=None, radius=0.3, accel=(0, 0, 0), drag=1.5,
           direction='outwards', spin=True, shape='sphere', local=False):
    c = {"minecraft:emitter_rate_instant": {"num_particles": n},
         "minecraft:emitter_lifetime_once": {"active_time": 0.05},
         "minecraft:particle_lifetime_expression": {"max_lifetime": life},
         "minecraft:particle_initial_speed": speed,
         "minecraft:particle_motion_dynamic": {"linear_acceleration": list(accel), "linear_drag_coefficient": drag},
         "minecraft:particle_appearance_billboard": {
             "size": [f"{size0} + ({size1} - {size0}) * {AGE}", f"{size0} + ({size1} - {size0}) * {AGE}"],
             "facing_camera_mode": "rotate_xyz", "uv": _uv(cell, frames)},
         "minecraft:particle_appearance_tinting": g}
    if shape == 'sphere':
        c["minecraft:emitter_shape_sphere"] = {"radius": radius, "direction": direction}
    else:
        c["minecraft:emitter_shape_disc"] = {"radius": radius, "plane_normal": "y", "direction": direction}
    if spin:
        c["minecraft:particle_initial_spin"] = {"rotation": "math.random(0, 360)", "rotation_rate": "math.random(-120, 120)"}
    if local:
        c["minecraft:emitter_local_space"] = {"position": True, "rotation": False}
    return c


def _seg(life, g, wk=1.0, flicker=False):
    """stretched beam piece: the script passes v.dir, v.len and v.width"""
    w = f"v.width * {0.5 * wk} * (1.0 - 0.35 * {AGE})"
    if flicker:
        w = f"v.width * {0.5 * wk} * (0.78 + 0.22 * math.sin(v.particle_age * 2600 + v.particle_random_1 * 360))"
    return {"minecraft:emitter_rate_instant": {"num_particles": 1},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_point": {},
            "minecraft:particle_lifetime_expression": {"max_lifetime": life},
            "minecraft:particle_appearance_billboard": {
                "size": ["v.len * 0.5", w], "facing_camera_mode": "lookat_direction",
                "direction": {"mode": "custom", "custom_direction": ["v.dir.x", "v.dir.y", "v.dir.z"]},
                "uv": _uv('strip')},
            "minecraft:particle_appearance_tinting": g}


def _flat(size0, size1, life, g, cell='ring'):
    return {"minecraft:emitter_rate_instant": {"num_particles": 1},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_point": {},
            "minecraft:particle_lifetime_expression": {"max_lifetime": life},
            "minecraft:particle_appearance_billboard": {
                "size": [f"{size0} + ({size1} - {size0}) * {AGE}", f"{size0} + ({size1} - {size0}) * {AGE}"],
                "facing_camera_mode": "emitter_transform_xz", "uv": _uv(cell)},
            "minecraft:particle_appearance_tinting": g}


CYAN = _grad((0, "#FFF0FDFF"), (0.25, "#FF8AE8FF"), (0.6, "#E022B0DD"), (1, "#000A3A5A"))
STEAM = _grad((0, "#C0F4FAFF"), (0.5, "#80D8E8F0"), (1, "#00B8C8D8"))
WATER = _grad((0, "#FFE8FAFF"), (0.4, "#E0A8E0F0"), (1, "#004C8CB8"))


def particles():
    P = {}
    # --- the Cinder Lance (drawn by the script every tick while it fires)
    P['cw_lance_halo'] = _p('cw_lance_halo', _seg(0.12, _grad((0, "#C04AD2F2"), (0.5, "#A01288B8"), (1, "#00063A5A")), 1.0, True))
    P['cw_lance_core'] = _p('cw_lance_core', _seg(0.1, _grad((0, "#FFFFFFFF"), (0.6, "#FFC8F6FF"), (1, "#C08AE8FF")), 0.9))
    P['cw_lance_aim'] = _p('cw_lance_aim', _seg(0.1, _grad((0, "#8022B0DD"), (1, "#004AD2F2")), 1.0, True))
    P['cw_lance_spark'] = _p('cw_lance_spark', _burst(2, "math.random(0.25, 0.5)", "math.random(1.5, 4)", 0.45, 0.05,
                                                     _grad((0, "#FFFFFFFF"), (0.4, "#FF8AE8FF"), (1, "#0022B0DD")),
                                                     'star', None, 0.8, (0, 0, 0), 2.0))
    P['cw_lance_muzzle'] = _p('cw_lance_muzzle', _burst(1, 0.12, 0, 5.0, 3.6,
                                                       _grad((0, "#FFFFFFFF"), (1, "#C04AD2F2")), 'glow', None, 0.0, spin=False))
    P['cw_lance_impact'] = _p('cw_lance_impact', _burst(6, "math.random(0.4, 0.8)", "math.random(4, 9)", 1.4, 3.6, CYAN,
                                                       'glow', None, 0.6, (0, 2.5, 0), 3.0))
    P['cw_steam'] = _p('cw_steam', _burst(3, "math.random(1.0, 1.8)", "math.random(0.6, 1.8)", 1.2, 3.8, STEAM, 'smoke', None,
                                         0.8, (0, 2.2, 0), 1.2), 'particles_alpha')
    # --- charge-up: energy gathering at the mouth, vents puffing light, the sac glowing
    P['cw_charge_in'] = _p('cw_charge_in', {
        "minecraft:emitter_rate_instant": {"num_particles": 5},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 5.0, "direction": "inwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.5},
        "minecraft:particle_initial_speed": 10.0,
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": {"size": [0.35, 0.35], "facing_camera_mode": "rotate_xyz", "uv": _uv('star')},
        "minecraft:particle_appearance_tinting": _grad((0, "#000A3A5A"), (0.3, "#FF4AD2F2"), (1, "#FFF0FDFF"))})
    P['cw_vent'] = _p('cw_vent', _burst(6, "math.random(0.6, 1.1)", "math.random(2, 5)", 0.7, 0.15,
                                       _grad((0, "#FFF0FDFF"), (0.3, "#FF8AE8FF"), (1, "#0022B0DD")), 'star', None, 0.6,
                                       (0, 3.5, 0), 1.5, direction=[0, 1, 0]))
    P['cw_vent_glow'] = _p('cw_vent_glow', _burst(1, 0.6, 0, 3.0, 1.0, _grad((0, "#E08AE8FF"), (1, "#0022B0DD")),
                                                 'glow', None, 0.0, spin=False, local=True))
    P['cw_maw'] = _p('cw_maw', {
        "minecraft:emitter_local_space": {"position": True, "rotation": False},
        "minecraft:emitter_rate_steady": {"spawn_rate": 18, "max_particles": 40},
        "minecraft:emitter_lifetime_once": {"active_time": 1.8},
        "minecraft:emitter_shape_sphere": {"radius": 1.4, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.5},
        "minecraft:particle_initial_speed": 1.0,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 1.5, 0]},
        "minecraft:particle_appearance_billboard": {"size": [f"0.9 - 0.6 * {AGE}", f"0.9 - 0.6 * {AGE}"],
                                                    "facing_camera_mode": "rotate_xyz", "uv": _uv('glow')},
        "minecraft:particle_appearance_tinting": CYAN})
    # --- water: footfall splashes, geysers, the tidal wave
    P['cw_splash'] = _p('cw_splash', _burst(18, "math.random(0.7, 1.2)", "math.random(4, 8)", 0.5, 0.2, WATER, 'flake', None,
                                           1.6, (0, -16, 0), 0.8, direction=["math.random(-1, 1)", "math.random(0.8, 1.6)",
                                                                             "math.random(-1, 1)"], shape='disc'), 'particles_alpha')
    P['cw_step'] = _p('cw_step', _burst(14, "math.random(0.8, 1.3)", "math.random(2, 5)", 0.9, 2.4,
                                       _grad((0, "#B0B8D8E0"), (1, "#00607888")), 'smoke', None, 1.8, (0, 0.8, 0), 2.0,
                                       shape='disc'), 'particles_alpha')
    P['cw_geyser'] = _p('cw_geyser', {
        "minecraft:emitter_rate_steady": {"spawn_rate": 80, "max_particles": 160},
        "minecraft:emitter_lifetime_once": {"active_time": 0.2},
        "minecraft:emitter_shape_disc": {"radius": 1.2, "plane_normal": "y", "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.8, 1.5)"},
        "minecraft:particle_initial_speed": "math.random(16, 26)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -24, 0], "linear_drag_coefficient": 0.5},
        "minecraft:particle_appearance_billboard": {"size": [f"0.9 + 1.4 * {AGE}", f"0.9 + 1.4 * {AGE}"],
                                                    "facing_camera_mode": "rotate_xyz", "uv": _uv('smoke')},
        "minecraft:particle_initial_spin": {"rotation": "math.random(0, 360)", "rotation_rate": "math.random(-90, 90)"},
        "minecraft:particle_appearance_tinting": _grad((0, "#FFF0FDFF"), (0.3, "#E0B8F0FF"), (1, "#0060A8C8"))}, 'particles_alpha')
    P['cw_geyser_core'] = _p('cw_geyser_core', _burst(10, "math.random(0.4, 0.8)", "math.random(10, 18)", 0.6, 0.2, CYAN, 'star',
                                                     None, 0.8, (0, -6, 0), 0.5, direction=[0, 1, 0], shape='disc'))
    P['cw_geyser_warn'] = _p('cw_geyser_warn', _burst(8, "math.random(0.4, 0.7)", "math.random(1, 3)", 0.4, 0.4,
                                                     _grad((0, "#FF8AE8FF"), (1, "#0022B0DD")), 'star', None, 2.0,
                                                     (0, 2, 0), 1.0, direction=[0, 1, 0], shape='disc'))
    P['cw_wave'] = _p('cw_wave', _burst(10, "math.random(0.7, 1.2)", "math.random(3, 7)", 1.6, 3.8, WATER, 'smoke', None,
                                       2.4, (0, -6, 0), 1.0, direction=["math.random(-0.4, 0.4)", "math.random(1, 2)",
                                                                       "math.random(-0.4, 0.4)"], shape='disc'), 'particles_alpha')
    P['cw_ring'] = _p('cw_ring', _flat(3, 30, 0.9, _grad((0, "#FFF0FDFF"), (0.3, "#E08AE8FF"), (1, "#0022B0DD"))))
    P['cw_bell_ring'] = _p('cw_bell_ring', _flat(1, 18, 1.6, _grad((0, "#FFFFE8A0"), (0.4, "#C04AD2F2"), (1, "#000A3A5A"))))
    P['cw_bubbles'] = _p('cw_bubbles', _burst(16, "math.random(0.8, 1.6)", "math.random(0.5, 2)", 0.5, 0.9,
                                             _grad((0, "#E0E8FAFF"), (1, "#008AC8E8")), 'mote', None, 3.0, (0, 4, 0), 1.0,
                                             direction=[0, 1, 0], shape='disc'), 'particles_alpha')
    return P


# ===================================================================== SOUNDS + TEXT
def sounds():
    def cs(files, vol=1.0, maxd=192.0, mind=32.0, cat="hostile", pitch=1.0):
        return {"category": cat, "max_distance": maxd, "min_distance": mind,
                "sounds": [{"name": f"sounds/vorthanax/{f}", "volume": vol, "pitch": pitch} for f in files]}
    return {
        f"{NS}.cw.roar": cs(["cw_roar"], 1.0, 256.0, 48.0),
        f"{NS}.cw.growl": cs(["cw_growl"], 1.0, 128.0, 24.0),
        f"{NS}.cw.hurt": cs(["cw_hurt"], 1.0, 96.0, 16.0),
        f"{NS}.cw.bite": cs(["cw_bite"], 1.0, 96.0, 16.0),
        f"{NS}.cw.charge": cs(["cw_charge"], 1.0, 160.0, 32.0),
        f"{NS}.cw.lance_fire": cs(["cw_lance_fire"], 1.0, 192.0, 32.0),
        f"{NS}.cw.lance": cs(["cw_lance_loop"], 0.9, 160.0, 32.0),
        f"{NS}.cw.vent": cs(["cw_vent"], 1.0, 128.0, 24.0),
        f"{NS}.cw.wave": cs(["cw_wave"], 1.0, 192.0, 32.0),
        f"{NS}.cw.step": cs(["cw_step"], 1.0, 96.0, 16.0),
        f"{NS}.cw.emerge": cs(["cw_emerge"], 1.0, 256.0, 48.0),
        f"{NS}.cw.death": cs(["cw_death"], 1.0, 256.0, 64.0),
        f"{NS}.cw.bell": cs(["cw_bell"], 1.0, 256.0, 48.0, "block"),
    }


LANG = {
    f"entity.{NS}:{KEY}.name": "§bCinderwake, the Reef Leviathan",
    f"item.spawn_egg.entity.{NS}:{KEY}.name": "Spawn Cinderwake (Reef Leviathan)",
    f"entity.{NS}:{KEY}_part.name": "Cinderwake",
    f"entity.{NS}:{KEY}_corpse.name": "Fallen Leviathan",
    f"item.{NS}:sunken_bell.name": "§bSunken Bell",
    f"item.{NS}:leviathan_pearl.name": "§bLeviathan Pearl",
    f"item.{NS}:sunken_bell.desc": "Ring it at the Bell Altar of the Leviathan Reef",
}


# ===================================================================== ITEMS (summon bell + boss drop)
def _icon(kind):
    """16x16 pixel-art icons"""
    im = np.zeros((16, 16, 4), np.uint8)
    def px(x, y, c):
        if 0 <= x < 16 and 0 <= y < 16:
            im[y, x] = (*c, 255)
    if kind == 'sunken_bell':
        bronze = [(74, 46, 26), (120, 78, 38), (168, 116, 52), (206, 160, 82), (236, 204, 128)]
        teal = [(26, 92, 88), (44, 132, 118), (86, 184, 160)]
        for y in range(3, 14):
            half = 2 + (y - 3) * 0.45 if y < 12 else 7
            for x in range(16):
                dx = x - 7.5
                if abs(dx) <= half:
                    k = 3 - int(abs(dx) / max(half, 1) * 3) + (1 if dx < -half * 0.3 else 0)
                    px(x, y, bronze[max(0, min(4, k))])
        for x in range(1, 15):
            px(x, 13, bronze[1])
            px(x, 14, bronze[0])
        for x in (6, 7, 8, 9):
            px(x, 2, bronze[2])
        px(7, 1, bronze[1]); px(8, 1, bronze[1])
        for (x, y) in ((4, 11), (5, 12), (10, 10), (11, 12), (9, 6), (6, 8), (12, 11)):   # verdigris + barnacles
            px(x, y, teal[(x + y) % 3])
        px(7, 15, (138, 232, 255)); px(8, 15, (74, 210, 242))       # the glowing clapper
    else:   # leviathan pearl
        for y in range(16):
            for x in range(16):
                d = ((x - 7.5) ** 2 + (y - 7.5) ** 2) ** 0.5
                if d < 6.2:
                    shade_k = 0.55 + 0.45 * max(0, 1 - (((x - 5.5) ** 2 + (y - 5) ** 2) ** 0.5) / 8)
                    c = np.array([74, 210, 242]) * shade_k + np.array([200, 246, 255]) * (1 - shade_k) * 0.6
                    if d > 5.3:
                        c = np.array([18, 136, 184])
                    px(x, y, tuple(int(v) for v in np.clip(c, 0, 255)))
        for (x, y) in ((5, 4), (4, 5), (5, 5), (6, 4)):
            px(x, y, (240, 253, 255))
        for (x, y) in ((9, 10), (10, 9), (8, 11)):
            px(x, y, (138, 232, 255))
    return Image.fromarray(im, 'RGBA')


def bp_items():
    bell = {"format_version": "1.21.100", "minecraft:item": {
        "description": {"identifier": f"{NS}:sunken_bell", "menu_category": {"category": "items"}},
        "components": {
            "minecraft:icon": {"textures": {"default": f"{NS}_sunken_bell"}},
            "minecraft:display_name": {"value": f"item.{NS}:sunken_bell.name"},
            "minecraft:max_stack_size": 1,
            "minecraft:glint": True,
            "minecraft:rarity": "epic",
        }}}
    pearl = {"format_version": "1.21.100", "minecraft:item": {
        "description": {"identifier": f"{NS}:leviathan_pearl", "menu_category": {"category": "items"}},
        "components": {
            "minecraft:icon": {"textures": {"default": f"{NS}_leviathan_pearl"}},
            "minecraft:display_name": {"value": f"item.{NS}:leviathan_pearl.name"},
            "minecraft:max_stack_size": 16,
            "minecraft:glint": True,
            "minecraft:rarity": "epic",
        }}}
    return {'sunken_bell': bell, 'leviathan_pearl': pearl}


# ===================================================================== SPEC + BUILD
def spec():
    k = Kaiju()
    k.key = KEY
    k.js_name = 'CINDERWAKE_DATA'
    k.scale = cw_anims.SCALE
    k.max_hp = 3600
    k.collision = (3.0, 5.0)
    k.families = ['vorthanax', 'kaiju', 'leviathan', 'boss', 'mob']
    k.egg = ('#0f1838', '#4ad2f2')
    k.parts = PARTS
    k.anchors = ANCHORS
    k.glow = {'leaves': GLOW_LEAVES, 'paint': glow_paint, 'inflate': 0.25, 'tex_w': 256}
    k.vis = (80, 40, (0, 10, 0))
    k.extra_props = {f"{NS}:charge": {"type": "int", "range": [0, 8], "default": 0, "client_sync": True}}
    k.client_particles = {"step_splash": f"{NS}:cw_step", "maw_glow": f"{NS}:cw_maw", "vent_glow": f"{NS}:cw_vent_glow",
                          "vent_puff": f"{NS}:cw_vent", "charge_in": f"{NS}:cw_charge_in"}
    k.client_sounds = {"step": f"{NS}.cw.step"}
    feet = {"0.02": "foot_fl", "0.6": "foot_hl", "1.2": "foot_fr", "1.8": "foot_hr"}
    k.anim_fx = {
        'walk': {"sound_effects": {t: {"effect": "step"} for t in feet},
                 "particle_effects": {t: {"effect": "step_splash", "locator": loc} for t, loc in feet.items()}},
        'roar': {"particle_effects": {"0.5": {"effect": "maw_glow", "locator": "mouth"}}},
        'rear_stomp': {"particle_effects": {"1.35": [{"effect": "step_splash", "locator": "foot_fl"},
                                                     {"effect": "step_splash", "locator": "foot_fr"}]}},
        'tidal_crash': {"particle_effects": {"1.6": [{"effect": "step_splash", "locator": "foot_fl"},
                                                     {"effect": "step_splash", "locator": "foot_fr"}]}},
        'breath': {"particle_effects": {
            **{f"{cw_anims.BREATH_CHARGE * (6 - i) / 7 + 0.2:.2f}": [{"effect": "vent_glow", "locator": f"stack{i}_top"},
                                                                    {"effect": "vent_puff", "locator": f"stack{i}_top"}]
               for i in range(7)},
            "1.6": {"effect": "charge_in", "locator": "mouth"}, "1.9": {"effect": "charge_in", "locator": "mouth"},
            "2.1": {"effect": "charge_in", "locator": "mouth"}, "2.0": {"effect": "maw_glow", "locator": "mouth"}}},
        'vent_burst': {"particle_effects": {"1.0": [{"effect": "vent_puff", "locator": f"stack{i}_top"} for i in range(7)]}},
        'emerge': {"particle_effects": {"4.6": {"effect": "maw_glow", "locator": "mouth"}}},
    }
    k.lang = LANG
    k.sounds = sounds()
    k.particles = particles()
    k.walk_avg = {'idle': (4.0, 4), 'walk': (2.4, 6), 'swim': (3.0, 6)}
    return k


def build(BP, RP):
    S = spec()
    M = cw_model.build()
    M.pack()
    tex = cw_paint.paint_model(M, (1, 2, 3))
    A = cw_anims.build_all(M)
    out = gen_kaiju.write(S, BP, RP, M, tex, A, cw_anims.MODES, cw_anims.ACTIONS)
    os.makedirs(f'{RP}/textures/items', exist_ok=True)
    tex_entries = {}
    for name, item in bp_items().items():
        W(f'{BP}/items/{NS}_{name}.json', item)
        art = os.path.join(P.ROOT, 'assets_src', 'textures', 'items', f'{name}.png')
        if os.path.exists(art):
            shutil.copy(art, f'{RP}/textures/items/{NS}_{name}.png')
        else:
            _icon(name).save(f'{RP}/textures/items/{NS}_{name}.png')
        tex_entries[f'{NS}_{name}'] = f'textures/items/{NS}_{name}'
    return {'lang': out['lang'], 'sounds': out['sounds'], 'item_textures': tex_entries, 'terrain_textures': {}}


if __name__ == '__main__':
    import tempfile
    out = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()
    r = build(f'{out}/BP', f'{out}/RP')
    print(out, {k: len(v) for k, v in r.items()})
