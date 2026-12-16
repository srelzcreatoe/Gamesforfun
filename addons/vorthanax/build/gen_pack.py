"""Builds the complete VORTHANAX add-on (behavior + resource pack)."""
import json, math, os, shutil, sys, uuid
import paths as P
import numpy as np
from PIL import Image
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import hydra_model, paint, anims, gen_assets, gen_world, gen_ui
from geo import bone_matrices, to3
from molang import pose_from_anims

OUT = P.OUT
BP = f'{OUT}/Vorthanax_BP'
RP = f'{OUT}/Vorthanax_RP'
NS = 'vorthanax'
SCALE = 3.0
VERSION = [3, 4, 0]
MIN_ENGINE = [1, 26, 60]
SERVER_API = "2.11.0"
UI_API = "2.0.0"
# fixed UUIDs so updates replace the old version instead of duplicating it
U = {
    'bp': '5a7c9e1b-3d42-4f6a-9b8e-1c2d3e4f5a61', 'bp_data': '5a7c9e1b-3d42-4f6a-9b8e-1c2d3e4f5a62',
    'bp_script': '5a7c9e1b-3d42-4f6a-9b8e-1c2d3e4f5a63',
    'rp': '6b8d0f2c-4e53-4a7b-8c9f-2d3e4f5a6b71', 'rp_res': '6b8d0f2c-4e53-4a7b-8c9f-2d3e4f5a6b72',
}


def W(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        if isinstance(obj, str):
            f.write(obj)
        else:
            json.dump(obj, f, indent=2)


def ds_triggers(extra_immune=()):
    trig = [{"on_damage": {"filters": {"any_of": [
        {"test": "is_family", "subject": "other", "value": "vorthanax"},
        {"test": "is_family", "subject": "other", "value": "vorthanax_part"}]}}, "deals_damage": "no"}]
    for c in ["fall", "fire", "fire_tick", "lava", "lightning", "drowning", "suffocation", "fly_into_wall", "magma",
              "freezing", "contact", "falling_block", "anvil", "stalactite", "stalagmite", "campfire", "soul_campfire",
              "temperature", "sonic_boom"] + list(extra_immune):
        trig.append({"cause": c, "deals_damage": "no"})
    return trig


# ===================================================================== MODEL
def build_model():
    M = hydra_model.build()
    M.pack()
    tex = paint.paint_model(M, phases=(1, 2, 3))
    return M, tex


# ===================================================================== POSE DATA for hitboxes
PARTS = [
    # name, bone, point (bedrock, unposed), size-class, damage multiplier
    ('head_l', 'head_l', None, 0, 1.5), ('head_c', 'head_c', None, 0, 1.5), ('head_r', 'head_r', None, 0, 1.5),
    ('neck_l1', 'neck_l1', None, 1, 1.15), ('neck_l4', 'neck_l4', None, 1, 1.15),
    ('neck_c1', 'neck_c1', None, 1, 1.15), ('neck_c4', 'neck_c4', None, 1, 1.15),
    ('neck_r1', 'neck_r1', None, 1, 1.15), ('neck_r4', 'neck_r4', None, 1, 1.15),
    ('chest', 'body', (0, 45, -14), 2, 1.0), ('hips', 'body', (0, 45, 18), 3, 1.0),
    ('tail_a', 'tail2', None, 4, 0.9), ('tail_b', 'tail6', None, 5, 0.9), ('tail_c', 'tail10', None, 5, 0.9),
    ('wing_li', 'wing_l', (40, 57.5, 2), 6, 0.75), ('wing_lo', 'wing_l_tip', (95, 57.5, 6), 6, 0.75),
    ('wing_ri', 'wing_r', (-40, 57.5, 2), 6, 0.75), ('wing_ro', 'wing_r_tip', (-95, 57.5, 6), 6, 0.75),
    ('fleg_l', 'fleg_l1', None, 7, 0.85), ('fleg_r', 'fleg_r1', None, 7, 0.85),
    ('hleg_l', 'hleg_l1', None, 7, 0.85), ('hleg_r', 'hleg_r1', None, 7, 0.85),
]
BASE_CLASSES = [  # width, height (blocks)
    (3.6, 3.2), (2.8, 2.8), (6.2, 5.8), (5.4, 5.2), (3.0, 2.8), (2.0, 2.0), (5.4, 1.8), (2.8, 4.4)]
# classes 8..15: the same boxes for Pyrathrax, who is 1.2x bigger
EMBER_SCALE = 1.2
SIZE_CLASSES = BASE_CLASSES + [(round(w * EMBER_SCALE, 2), round(h * EMBER_SCALE, 2)) for w, h in BASE_CLASSES]


def part_points(M):
    pts = []
    for name, bone, p, cls, mult in PARTS:
        b = M.bones[bone]
        if p is None:
            if bone.startswith('head_'):
                p = tuple(b.info['center'])
            elif bone.startswith('neck_') or bone.startswith('tail'):
                d = -4.5 if bone.startswith('neck_') else 5
                p = (b.pivot[0], b.pivot[1], b.pivot[2] + d)
            else:  # legs
                p = (b.pivot[0], b.pivot[1] - 9, b.pivot[2])
        pts.append((bone, p))
    for s in 'lcr':
        b = M.bones[f'head_{s}']
        loc = b.locators[f'mouth_{s}']
        pts.append((f'head_{s}', tuple(loc)))
    return pts


def eval_points(M, pose, pts):
    mats = bone_matrices(M, pose)
    out = []
    s = SCALE / 16.0
    for bone, p in pts:
        q = mats[bone] @ np.r_[to3(p), 1.0]
        bx, by, bz = -q[0], q[1], q[2]   # back to bedrock coords
        out.append([round(bx * s, 2), round(by * s, 2), round(-bz * s, 2)])   # model-local: +x left, +z forward
    return out


def build_pose_data(M, A):
    pts = part_points(M)
    MODE = anims.MODES
    ACT = anims.ACTIONS
    poses = {}

    def static(mode_anim, extra=None, t_list=(0.0,)):
        frames = []
        acc = None
        for t in t_list:
            lst = [(A['base'], 0.0), (A[mode_anim], t)]
            if extra:
                lst.append((A[extra], t))
            f = eval_points(M, pose_from_anims(lst, {'Q': {'life_time': 0.0}}), pts)
            acc = np.array(f) if acc is None else acc + np.array(f)
        return [np.round(acc / len(t_list), 2).tolist()]

    poses['0:0'] = static('fly', t_list=(0.0, 0.35, 0.7, 1.05))
    poses['1:0'] = static('hover', t_list=(0.0, 0.3, 0.6, 0.9))
    poses['2:0'] = static('ground')
    poses['4:0'] = static('dive')
    poses['5:0'] = static('glide')
    for act, aid in ACT.items():
        an = A[act]
        L = an.get('animation_length', 1.0)
        for mode in ('ground', 'hover', 'glide'):
            if act in ('bite', 'tail_sweep', 'stomp', 'phase_roar') and mode != 'ground':
                continue
            if mode == 'glide' and act not in ('rift_lightning', 'sky_call'):
                continue
            mid = MODE[mode]
            if an.get('loop') is True:   # held poses
                poses[f'{mid}:{aid}'] = static(mode, act, t_list=(0.0, 0.25, 0.5, 0.75))
            else:
                frames = []
                t = 0.0
                while t <= L + 1e-6:
                    lst = [(A['base'], 0.0), (A[mode], t), (an, t)]
                    frames.append(eval_points(M, pose_from_anims(lst, {'Q': {'life_time': 0.0}}), pts))
                    t += 0.1
                poses[f'{mid}:{aid}'] = frames
    # fly + actions reuse the hover tables
    for k in list(poses):
        if k.startswith('1:') and k != '1:0':
            poses['0:' + k[2:]] = poses[k]
    nb = len(BASE_CLASSES)
    sets = {
        'vorthanax': [{"name": n, "cls": c, "mult": m, "h": SIZE_CLASSES[c][1], "head": n.startswith('head_')}
                      for n, _, _, c, m in PARTS],
        # Pyrathrax shares the skeleton; anchors are scaled by its partScale in the script
        'pyrathrax': [{"name": n, "cls": c + nb, "mult": m, "h": SIZE_CLASSES[c + nb][1], "head": n.startswith('head_')}
                      for n, _, _, c, m in PARTS],
    }
    js = "// generated from the model - hitbox anchor positions per pose (blocks, x=left y=up z=forward)\n"
    js += "export const PART_SETS = " + json.dumps(sets) + ";\n"
    js += "export const MOUTHS = [\"l\", \"c\", \"r\"];\n"
    js += "const POSES = " + json.dumps(poses, separators=(',', ':')) + ";\n"
    js += "export const POSE_SETS = { vorthanax: POSES, pyrathrax: POSES };\n"
    return js


# ===================================================================== RESOURCE PACK
def anim_json(A):
    out = {}
    for name, an in A.items():
        a = dict(an)
        if name == 'fly':
            a['sound_effects'] = {"0.45": {"effect": "flap"}}
        if name == 'hover':
            a['sound_effects'] = {"0.4": {"effect": "flap"}}
        if name.startswith('breath_'):
            s = name[-1]
            a['particle_effects'] = {"0.0": {"effect": f"glow_{s}", "locator": f"mouth_{s}"}}
        if name == 'tri_beam':
            a['particle_effects'] = {"0.0": [{"effect": f"glow_{s}", "locator": f"mouth_{s}"} for s in 'lcr']}
        out[f'animation.{NS}.{name}'] = a
    return {"format_version": "1.8.0", "animations": out}


def controllers():
    mode_states = dict(anims.MODES)
    st = {}
    for nm, v in mode_states.items():
        anims_ = {'walk': ['ground', 'walk']}.get(nm, [nm])
        st[nm] = {"animations": anims_,
                  "transitions": [{o: f"q.property('{NS}:mode') == {ov}"} for o, ov in mode_states.items() if o != nm],
                  "blend_transition": 0.3}
    act_states = dict(anims.ACTIONS)
    ast = {"none": {"transitions": [{nm: f"q.property('{NS}:action') == {v}"} for nm, v in act_states.items()]}}
    for nm, v in act_states.items():
        ast[nm] = {"animations": [nm],
                   "transitions": [{"none": f"q.property('{NS}:action') != {v}"}],
                   "blend_transition": 0.15}
    return {"format_version": "1.10.0", "animation_controllers": {
        f"controller.animation.{NS}.locomotion": {"initial_state": "fly", "states": st},
        f"controller.animation.{NS}.action": {"initial_state": "none", "states": ast},
    }}


def particle(ident, comps, material='particles_add', tex=f'textures/particle/{NS}_particles'):
    return {"format_version": "1.10.0", "particle_effect": {
        "description": {"identifier": f"{NS}:{ident}",
                        "basic_render_parameters": {"material": material, "texture": tex}},
        "components": comps}}


def uv(cell, frames=None, fps=10):
    # cells on the 128x128 atlas (32px each)
    pos = {'glow': (0, 0), 'ring': (32, 0), 'star': (64, 0), 'smoke': (96, 0), 'flame': (0, 32), 'bar': (0, 64),
           'pixel': (32, 64), 'strip': (64, 64), 'flake': (96, 64), 'mote': (0, 96)}[cell]
    if frames:
        return {"texture_width": 128, "texture_height": 128,
                "flipbook": {"base_UV": list(pos), "size_UV": [32, 32], "step_UV": [32, 0], "frames_per_second": fps,
                             "max_frame": frames, "stretch_to_lifetime": True}}
    return {"texture_width": 128, "texture_height": 128, "uv": list(pos), "uv_size": [32, 32]}


def grad(*stops):
    return {"color": {"gradient": {f"{t:.2f}": c for t, c in stops}, "interpolant": "v.particle_age / v.particle_lifetime"}}


AGE = "v.particle_age / v.particle_lifetime"


def particles():
    """Custom particles. Colors are #AARRGGBB."""
    P = {}

    def burst(n, life, speed, size0, size1, g, cell='glow', frames=None, radius=0.3, accel=(0, 0, 0), drag=1.5,
              facing='rotate_xyz', spin=True, direction='outwards', active=0.05, rate=None):
        c = {
            "minecraft:emitter_lifetime_once": {"active_time": active},
            "minecraft:emitter_shape_sphere": {"radius": radius, "direction": direction},
            "minecraft:particle_lifetime_expression": {"max_lifetime": life},
            "minecraft:particle_initial_speed": speed,
            "minecraft:particle_motion_dynamic": {"linear_acceleration": list(accel), "linear_drag_coefficient": drag},
            "minecraft:particle_appearance_billboard": {
                "size": [f"{size0} + ({size1} - {size0}) * {AGE}", f"{size0} + ({size1} - {size0}) * {AGE}"],
                "facing_camera_mode": facing, "uv": uv(cell, frames)},
            "minecraft:particle_appearance_tinting": g,
        }
        if rate:
            c["minecraft:emitter_rate_steady"] = {"spawn_rate": rate, "max_particles": 200}
        else:
            c["minecraft:emitter_rate_instant"] = {"num_particles": n}
        if spin:
            c["minecraft:particle_initial_spin"] = {"rotation": "math.random(0, 360)", "rotation_rate": "math.random(-120, 120)"}
        return c

    VOID = grad((0, "#FFF8E8FF"), (0.2, "#FFD58CFF"), (0.55, "#F09B3DF0"), (1, "#00401060"))
    HELL = grad((0, "#FFFFF7D8"), (0.2, "#FFFFC040"), (0.55, "#F0F0501E"), (1, "#00300800"))
    P['void_flame'] = burst(2, "math.random(0.5, 0.8)", "math.random(0.6, 1.6)", 0.5, 2.0, VOID, 'flame', 4, 0.4, (0, 1.2, 0), 2.0)
    P['hell_flame'] = burst(2, "math.random(0.45, 0.75)", "math.random(0.6, 1.6)", 0.5, 2.1, HELL, 'flame', 4, 0.4, (0, 2.0, 0), 2.0)
    P['void_spark'] = burst(3, "math.random(0.4, 0.9)", "math.random(1, 3)", 0.25, 0.05,
                            grad((0, "#FFFFE0FF"), (0.5, "#FFC870FF"), (1, "#00702AA0")), 'star', None, 0.3, (0, -1, 0), 1.0)
    P['hell_ember'] = burst(3, "math.random(0.4, 0.9)", "math.random(1, 3)", 0.25, 0.05,
                            grad((0, "#FFFFF0B0"), (0.5, "#FFFF8030"), (1, "#00801000")), 'star', None, 0.3, (0, 1, 0), 1.0)
    P['wing_spark'] = burst(2, "math.random(0.3, 0.6)", "math.random(0.5, 1.2)", 0.2, 0.05,
                            grad((0, "#FFFF6A6A"), (1, "#00A0103A")), 'star', None, 0.6, (0, -0.5, 0), 1.0)
    P['void_burst'] = burst(18, "math.random(0.6, 1.1)", "math.random(4, 9)", 1.2, 3.2, VOID, 'smoke', None, 0.6, (0, 0.5, 0), 3.0)
    P['void_burst_small'] = burst(6, "math.random(0.35, 0.6)", "math.random(2, 4)", 0.6, 1.6, VOID, 'smoke', None, 0.3, (0, 0.5, 0), 3.0)
    P['hell_burst'] = burst(6, "math.random(0.35, 0.6)", "math.random(2, 4)", 0.6, 1.8, HELL, 'flame', 4, 0.3, (0, 2.0, 0), 3.0)
    P['phase_burst'] = burst(40, "math.random(0.8, 1.5)", "math.random(8, 16)", 1.5, 0.3,
                             grad((0, "#FFFFFFFF"), (0.3, "#FFE58CFF"), (1, "#00500A90")), 'star', None, 1.0, (0, 0, 0), 2.5)
    P['orb_core'] = burst(1, 0.12, 0, 1.3, 1.1, grad((0, "#FFFFF0FF"), (1, "#80C860FF")), 'glow', None, 0.0, spin=False)
    P['meteor_core'] = burst(1, 0.14, 0, 2.6, 2.0, grad((0, "#FFFFF0FF"), (1, "#A0D070FF")), 'glow', None, 0.0, spin=False)
    P['void_trail'] = burst(2, "math.random(0.4, 0.8)", "math.random(0.1, 0.6)", 0.9, 0.1, VOID, 'smoke', None, 0.3, (0, 0.3, 0), 1.0)
    P['acid_cloud'] = burst(2, "math.random(1.2, 2.0)", "math.random(0.2, 0.5)", 1.0, 2.6,
                            grad((0, "#00B040FF"), (0.2, "#C07A1FC8"), (0.8, "#90501090"), (1, "#00200840")), 'smoke', None, 0.6,
                            (0, 0.25, 0), 1.0, direction='outwards')
    P['beam_core'] = burst(1, 0.12, 0, 1.0, 0.7, grad((0, "#FFFFFFFF"), (0.5, "#FFF0A0FF"), (1, "#00D060FF")), 'glow', None, 0.0,
                           spin=False)
    P['beam_charge'] = {
        "minecraft:emitter_rate_instant": {"num_particles": 4},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 3.5, "direction": "inwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.45},
        "minecraft:particle_initial_speed": 7.5,
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": {"size": [0.3, 0.3], "facing_camera_mode": "rotate_xyz", "uv": uv('star')},
        "minecraft:particle_appearance_tinting": grad((0, "#00E080FF"), (0.3, "#FFF0B0FF"), (1, "#FFFFFFFF")),
    }
    P['bite_flash'] = burst(1, 0.18, 0, 2.5, 4.0, grad((0, "#FFFFFFFF"), (1, "#00FF60FF")), 'star', None, 0.0)
    P['crystal_beam'] = burst(1, 0.25, 0, 0.6, 0.2, grad((0, "#FFFFC8FF"), (1, "#00FF60D0")), 'glow', None, 0.2, spin=False)
    P['bolt'] = burst(1, 0.2, 0, 0.8, 0.5, grad((0, "#FFFFFFFF"), (0.4, "#FFE8C8FF"), (1, "#00B070FF")), 'glow', None, 0.0, spin=False)
    P['dust'] = burst(2, "math.random(0.8, 1.4)", "math.random(0.8, 2.0)", 1.2, 3.0,
                      grad((0, "#C08C8478"), (1, "#00605A52")), 'smoke', None, 0.6, (0, 0.6, 0), 2.0)
    P['dust_ring'] = {
        "minecraft:emitter_rate_instant": {"num_particles": 36},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_disc": {"radius": 3.5, "plane_normal": "y", "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.9, 1.5)"},
        "minecraft:particle_initial_speed": "math.random(8, 14)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 0.8, 0], "linear_drag_coefficient": 3.0},
        "minecraft:particle_appearance_billboard": {"size": [f"1.5 + 2.5 * {AGE}", f"1.5 + 2.5 * {AGE}"],
                                                    "facing_camera_mode": "rotate_xyz", "uv": uv('smoke')},
        "minecraft:particle_initial_spin": {"rotation": "math.random(0, 360)", "rotation_rate": "math.random(-60, 60)"},
        "minecraft:particle_appearance_tinting": grad((0, "#C0857D74"), (1, "#00504A44")),
    }
    flat = lambda size0, size1, life, g, cell='ring': {
        "minecraft:emitter_rate_instant": {"num_particles": 1},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_point": {},
        "minecraft:particle_lifetime_expression": {"max_lifetime": life},
        "minecraft:particle_appearance_billboard": {"size": [f"{size0} + ({size1} - {size0}) * {AGE}",
                                                             f"{size0} + ({size1} - {size0}) * {AGE}"],
                                                    "facing_camera_mode": "emitter_transform_xz", "uv": uv(cell)},
        "minecraft:particle_appearance_tinting": g,
    }
    P['shockwave'] = flat(2, 20, 0.9, grad((0, "#FFFFE8FF"), (0.3, "#E0C06AFF"), (1, "#00500A80")))
    P['warning_ring'] = flat(2.6, 3.4, 0.35, grad((0, "#00FF3050"), (0.3, "#FFFF3050"), (1, "#00FF60FF")))
    P['rift'] = flat(28, 34, 4.0, grad((0, "#00FFFFFF"), (0.15, "#FFE8A8FF"), (0.8, "#E09030F0"), (1, "#00300080")))
    P['black_hole'] = {
        "minecraft:emitter_rate_instant": {"num_particles": 1},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_point": {},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.15},
        "minecraft:particle_appearance_billboard": {"size": [4.5, 4.5], "facing_camera_mode": "rotate_xyz", "uv": uv('ring')},
        "minecraft:particle_appearance_tinting": grad((0, "#FFF0A0FF"), (1, "#FFB040FF")),
    }
    P['vortex'] = {
        "minecraft:emitter_rate_instant": {"num_particles": 10},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_disc": {"radius": 9, "plane_normal": "y", "direction": "inwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 1.0},
        "minecraft:particle_initial_speed": 8,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 2.5, 0]},
        "minecraft:particle_appearance_billboard": {"size": [0.35, 0.35], "facing_camera_mode": "rotate_xyz", "uv": uv('star')},
        "minecraft:particle_appearance_tinting": grad((0, "#00D070FF"), (0.3, "#FFE7A0FF"), (1, "#00FFFFFF")),
    }
    P['summon_pillar'] = {
        "minecraft:emitter_rate_instant": {"num_particles": 3},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_disc": {"radius": 1.2, "plane_normal": "y", "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 1.6},
        "minecraft:particle_initial_speed": "math.random(18, 30)",
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": {"size": [0.7, 4.0], "facing_camera_mode": "lookat_y", "uv": uv('bar')},
        "minecraft:particle_appearance_tinting": grad((0, "#FFFFFFFF"), (0.3, "#FFE59CFF"), (1, "#00A040FF")),
    }
    P['death_ray'] = {
        "minecraft:emitter_rate_instant": {"num_particles": 2},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_point": {"direction": ["math.random(-1, 1)", "math.random(0.1, 1)", "math.random(-1, 1)"]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 1.4},
        "minecraft:particle_initial_speed": "math.random(16, 26)",
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": {"size": [0.9, 6.0], "facing_camera_mode": "direction_y", "uv": uv('bar')},
        "minecraft:particle_appearance_tinting": grad((0, "#FFFFFFFF"), (0.4, "#FFF6D0FF"), (1, "#00E090FF")),
    }
    for s, col in (('l', "#FFB45AF5"), ('c', "#FFE38CFF"), ('r', "#FFFF7A2A")):
        P[f'mouth_glow_{s}'] = {
            "minecraft:emitter_local_space": {"position": True, "rotation": False},
            "minecraft:emitter_rate_steady": {"spawn_rate": 14, "max_particles": 24},
            "minecraft:emitter_lifetime_once": {"active_time": 1.0},
            "minecraft:emitter_shape_sphere": {"radius": 0.9, "direction": "outwards"},
            "minecraft:particle_lifetime_expression": {"max_lifetime": 0.4},
            "minecraft:particle_initial_speed": 0.8,
            "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 1.0, 0]},
            "minecraft:particle_appearance_billboard": {"size": [f"0.9 - 0.6 * {AGE}", f"0.9 - 0.6 * {AGE}"],
                                                        "facing_camera_mode": "rotate_xyz", "uv": uv('glow')},
            "minecraft:particle_appearance_tinting": grad((0, col), (1, "#00000000")),
        }
    P['crystal_aura'] = {
        "minecraft:emitter_local_space": {"position": True, "rotation": False},
        "minecraft:emitter_rate_steady": {"spawn_rate": 6, "max_particles": 20},
        "minecraft:emitter_lifetime_once": {"active_time": 1.0},
        "minecraft:emitter_shape_sphere": {"radius": 1.6, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 1.0},
        "minecraft:particle_initial_speed": 0.4,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 0.6, 0]},
        "minecraft:particle_appearance_billboard": {"size": [0.25, 0.25], "facing_camera_mode": "rotate_xyz", "uv": uv('star')},
        "minecraft:particle_appearance_tinting": grad((0, "#FFFFD0FF"), (1, "#00C050FF")),
    }
    # ---- stretched segments: one particle spans a whole beam / lightning piece.
    # The script passes v.dir (unit vector), v.len (blocks) and v.width (blocks) through a MolangVariableMap.
    def seg(life, g, wk=1.0, flicker=False):
        w = f"v.width * {0.5 * wk} * (1.0 - 0.35 * {AGE})"
        if flicker:
            w = f"v.width * {0.5 * wk} * (0.7 + 0.3 * math.sin(v.particle_age * 2600 + v.particle_random_1 * 360))"
        return {
            "minecraft:emitter_rate_instant": {"num_particles": 1},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_point": {},
            "minecraft:particle_lifetime_expression": {"max_lifetime": life},
            "minecraft:particle_appearance_billboard": {
                "size": ["v.len * 0.5", w], "facing_camera_mode": "lookat_direction",
                "direction": {"mode": "custom", "custom_direction": ["v.dir.x", "v.dir.y", "v.dir.z"]},
                "uv": uv('strip')},
            "minecraft:particle_appearance_tinting": g,
        }
    P['beam_void'] = seg(0.12, grad((0, "#F0D27AFF"), (0.6, "#C08A2EE0"), (1, "#30601AA0")))
    P['beam_core'] = seg(0.1, grad((0, "#FFFFFFFF"), (1, "#A0FFD8FF")), 0.9)
    P['beam_ember'] = seg(0.12, grad((0, "#F0FF8A28"), (0.6, "#C0E0500E"), (1, "#30A02806")))
    P['beam_ember_core'] = seg(0.1, grad((0, "#FFFFFFF0"), (1, "#A0FFE890")), 0.9)
    P['lightning_void'] = seg(0.16, grad((0, "#FFF8ECFF"), (0.35, "#FFD08CFF"), (1, "#00A040F0")), 1.0, True)
    P['lightning_ember'] = seg(0.16, grad((0, "#FFFFF8E0"), (0.35, "#FFFFB050"), (1, "#00E05010")), 1.0, True)

    # ---- the Cinder Hydra's palette (same shapes as the void set, re-coloured)
    EMB = grad((0, "#FFFFF7D0"), (0.2, "#FFFFB040"), (0.55, "#F0E05010"), (1, "#00401004"))
    P['ember_burst'] = burst(18, "math.random(0.6, 1.1)", "math.random(4, 9)", 1.2, 3.4, EMB, 'flame', 4, 0.6, (0, 1.5, 0), 3.0)
    P['ember_phase_burst'] = burst(40, "math.random(0.8, 1.5)", "math.random(8, 16)", 1.5, 0.3,
                                   grad((0, "#FFFFFFFF"), (0.3, "#FFFFC060"), (1, "#00A02008")), 'star', None, 1.0, (0, 0, 0), 2.5)
    P['ember_trail'] = burst(2, "math.random(0.4, 0.8)", "math.random(0.1, 0.6)", 0.9, 0.1, EMB, 'smoke', None, 0.3, (0, 0.6, 0), 1.0)
    P['magma_core'] = burst(1, 0.12, 0, 1.3, 1.1, grad((0, "#FFFFF4C0"), (1, "#80FF8020")), 'glow', None, 0.0, spin=False)
    P['magma_meteor'] = burst(1, 0.14, 0, 2.8, 2.2, grad((0, "#FFFFF4C0"), (1, "#A0FF7018")), 'glow', None, 0.0, spin=False)
    P['ember_charge'] = dict(P['beam_charge'])
    P['ember_charge']["minecraft:particle_appearance_tinting"] = grad((0, "#00FF6010"), (0.3, "#FFFFD080"), (1, "#FFFFFFFF"))
    P['ember_flash'] = burst(1, 0.18, 0, 2.5, 4.0, grad((0, "#FFFFFFFF"), (1, "#00FF8020")), 'star', None, 0.0)
    P['ember_death_ray'] = dict(P['death_ray'])
    P['ember_death_ray']["minecraft:particle_appearance_tinting"] = grad((0, "#FFFFFFFF"), (0.4, "#FFFFE0A0"), (1, "#00FF7010"))
    P['ember_vortex'] = dict(P['vortex'])
    P['ember_vortex']["minecraft:particle_appearance_tinting"] = grad((0, "#00FF6010"), (0.3, "#FFFFD070"), (1, "#00FFFFFF"))
    P['magma_pool'] = burst(2, "math.random(1.0, 1.8)", "math.random(0.2, 0.6)", 0.8, 2.0,
                            grad((0, "#00FFB040"), (0.2, "#D0FF6A10"), (0.8, "#90801808"), (1, "#00200804")), 'flame', 4, 0.8,
                            (0, 0.9, 0), 1.0)
    P['geyser'] = {
        "minecraft:emitter_rate_instant": {"num_particles": 6},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_disc": {"radius": 1.1, "plane_normal": "y", "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.7, 1.1)"},
        "minecraft:particle_initial_speed": "math.random(14, 22)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -12, 0], "linear_drag_coefficient": 0.6},
        "minecraft:particle_appearance_billboard": {"size": [f"1.0 + 1.6 * {AGE}", f"1.0 + 1.6 * {AGE}"],
                                                    "facing_camera_mode": "rotate_xyz", "uv": uv('flame', 4)},
        "minecraft:particle_initial_spin": {"rotation": "math.random(0, 360)", "rotation_rate": "math.random(-90, 90)"},
        "minecraft:particle_appearance_tinting": grad((0, "#FFFFF0B0"), (0.3, "#FFFFA030"), (0.7, "#E0D0400C"), (1, "#00301008")),
    }
    P['xp_fountain'] = {
        "minecraft:emitter_rate_instant": {"num_particles": 8},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 0.6, "direction": ["math.random(-0.6, 0.6)", 1, "math.random(-0.6, 0.6)"]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.8, 1.4)"},
        "minecraft:particle_initial_speed": "math.random(6, 11)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -9, 0]},
        "minecraft:particle_appearance_billboard": {"size": [0.3, 0.3], "facing_camera_mode": "rotate_xyz", "uv": uv('mote')},
        "minecraft:particle_appearance_tinting": grad((0, "#FFF4FF9A"), (0.6, "#FFB8F040"), (1, "#0060C020")),
    }
    P['warning_ring_ember'] = flat(2.6, 3.4, 0.35, grad((0, "#00FF6010"), (0.3, "#FFFF7020"), (1, "#00FFB040")))
    P['ember_rift'] = flat(28, 34, 4.0, grad((0, "#00FFFFFF"), (0.15, "#FFFFD080"), (0.8, "#E0E05010"), (1, "#00300800")))

    def tear(g):
        return {
            "minecraft:emitter_rate_instant": {"num_particles": 1},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_point": {},
            "minecraft:particle_lifetime_expression": {"max_lifetime": 0.35},
            "minecraft:particle_appearance_billboard": {"size": [f"1.6 + 1.4 * {AGE}", f"2.4 + 1.6 * {AGE}"],
                                                        "facing_camera_mode": "rotate_xyz", "uv": uv('ring')},
            "minecraft:particle_initial_spin": {"rotation": "math.random(0, 360)"},
            "minecraft:particle_appearance_tinting": g,
        }
    P['rift_small'] = tear(grad((0, "#FFFFFFFF"), (0.4, "#FFD58CFF"), (1, "#00702AD0")))
    P['ember_rift_small'] = tear(grad((0, "#FFFFFFF0"), (0.4, "#FFFFB040"), (1, "#00D04010")))
    P['tide_rift_small'] = tear(grad((0, "#FFFFFFFF"), (0.4, "#FF8CF0FF"), (1, "#002A90D0")))
    P['scar_rift_small'] = tear(grad((0, "#FFFFFFF0"), (0.4, "#FFC8FF50"), (1, "#0040D010")))
    P['tide_vortex'] = dict(P['vortex'])
    P['tide_vortex']["minecraft:particle_appearance_tinting"] = grad((0, "#0060E0FF"), (0.3, "#FFC0FFFF"), (1, "#00FFFFFF"))
    P['scar_vortex'] = dict(P['vortex'])
    P['scar_vortex']["minecraft:particle_appearance_tinting"] = grad((0, "#0060FF20"), (0.3, "#FFD8FF70"), (1, "#00FFFFFF"))
    P['sea_spray'] = {
        "minecraft:emitter_rate_instant": {"num_particles": 3},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 6, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(2.0, 3.5)"},
        "minecraft:particle_initial_speed": 0.25,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": ["math.sin(v.particle_age * 70) * 0.2", 0.05, 0.15]},
        "minecraft:particle_appearance_billboard": {
            "size": [f"0.14 * math.sin({AGE} * 180)", f"0.14 * math.sin({AGE} * 180)"], "facing_camera_mode": "rotate_xyz",
            "uv": uv('mote')},
        "minecraft:particle_appearance_tinting": grad((0, "#FFFFFFFF"), (0.5, "#E0C8F8FF"), (1, "#C0A0E8F0")),
    }
    P['scar_fallout'] = {
        "minecraft:emitter_rate_instant": {"num_particles": 4},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_box": {"half_dimensions": [7, 1, 7], "direction": [0, -1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(3, 5)"},
        "minecraft:particle_initial_speed": 0.5,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": ["math.sin(v.particle_age * 90) * 0.3", -0.2, 0.1]},
        "minecraft:particle_appearance_billboard": {"size": [0.08, 0.08], "facing_camera_mode": "rotate_xyz", "uv": uv('flake')},
        "minecraft:particle_initial_spin": {"rotation": "math.random(0, 360)", "rotation_rate": "math.random(-90, 90)"},
        "minecraft:particle_appearance_tinting": {"color": ["v.particle_random_1 > 0.7 ? 0.62 : 0.48",
                                                            "v.particle_random_1 > 0.7 ? 1.0 : 0.5",
                                                            "v.particle_random_1 > 0.7 ? 0.25 : 0.42", 0.9]},
    }
    P['sludge_bubble'] = burst(5, "math.random(0.4, 0.8)", "math.random(0.6, 1.4)", 0.25, 0.05,
                               grad((0, "#FFD0FF60"), (0.6, "#C080E020"), (1, "#00406010")), 'glow', None, 0.5,
                               (0, 2.0, 0), 2.0)
    P['rift_motes'] = {
        "minecraft:emitter_rate_instant": {"num_particles": 3},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 5, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(2.5, 4.0)"},
        "minecraft:particle_initial_speed": 0.3,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 0.15, 0]},
        "minecraft:particle_appearance_billboard": {
            "size": [f"0.18 * math.sin({AGE} * 180)", f"0.18 * math.sin({AGE} * 180)"], "facing_camera_mode": "rotate_xyz",
            "uv": uv('mote')},
        "minecraft:particle_appearance_tinting": grad((0, "#FFF0C8FF"), (0.5, "#FFFFB8E8"), (1, "#FFC890FF")),
    }
    P['ash_fall'] = {
        "minecraft:emitter_rate_instant": {"num_particles": 4},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_box": {"half_dimensions": [7, 1, 7], "direction": [0, -1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(3, 5)"},
        "minecraft:particle_initial_speed": 0.6,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": ["math.sin(v.particle_age * 90) * 0.4", -0.25, 0.2]},
        "minecraft:particle_appearance_billboard": {"size": [0.09, 0.09], "facing_camera_mode": "rotate_xyz", "uv": uv('flake')},
        "minecraft:particle_initial_spin": {"rotation": "math.random(0, 360)", "rotation_rate": "math.random(-90, 90)"},
        "minecraft:particle_appearance_tinting": {"color": ["v.particle_random_1 > 0.8 ? 1.0 : 0.42",
                                                            "v.particle_random_1 > 0.8 ? 0.55 : 0.38",
                                                            "v.particle_random_1 > 0.8 ? 0.15 : 0.36", 0.9]},
    }
    out = {}
    for k, comps in P.items():
        mat = 'particles_add'
        if k in ('ash_fall', 'scar_fallout'):
            mat = 'particles_alpha'
        if k in ('magma_pool',):
            mat = 'particles_blend'
        if k in ('dust', 'dust_ring'):
            mat = 'particles_alpha'
        if k in ('acid_cloud', 'void_trail'):
            mat = 'particles_blend'
        out[k] = particle(k, comps, mat)
    return out


# ===================================================================== SOUNDS
def sound_defs():
    def ev(files, pitch, vol=1.0, maxd=160.0, mind=24.0, cat="hostile"):
        return {"category": cat, "max_distance": maxd, "min_distance": mind,
                "sounds": [{"name": f, "pitch": pitch, "volume": vol} for f in files]}
    g = lambda base, n, start=1, sep='': [f"sounds/{base}{sep}{i}" for i in range(start, start + n)]
    return {"format_version": "1.20.20", "sound_definitions": {
        "vorthanax.roar.low": ev(g("mob/enderdragon/growl", 4), 0.55),
        "vorthanax.roar.beast": ev(g("mob/ravager/roar", 4), 0.5),
        "vorthanax.roar.deep": ev(g("mob/warden/roar_", 5), 0.62),
        "vorthanax.flap": ev(g("mob/enderdragon/wings", 6), 0.55, 1.0, 96.0, 12.0),
        "vorthanax.boom": ev(g("mob/warden/sonic_boom", 4), 0.55, 1.0, 192.0, 32.0),
        "vorthanax.explode": ev(g("random/explode", 4), 0.65, 1.0, 128.0, 16.0),
        "vorthanax.thunder": ev(g("ambient/weather/thunder", 3), 0.85, 1.0, 192.0, 32.0, "weather"),
        "vorthanax.breath.fire": ev(g("mob/blaze/breathe", 4), 0.45, 1.0, 96.0, 16.0),
        "vorthanax.breath.void": ev(["sounds/mob/enderdragon/growl1", "sounds/mob/enderdragon/growl3"], 0.8, 1.0, 96.0, 16.0),
        "vorthanax.shoot": ev(["sounds/mob/ghast/fireball4"], 0.5, 1.0, 96.0, 16.0),
        "vorthanax.beam": ev(["sounds/mob/guardian/curse", "sounds/block/beacon/activate"], 0.5, 1.0, 128.0, 24.0),
        "vorthanax.charge": ev(["sounds/block/beacon/activate", "sounds/mob/evocation_illager/prepare_summon"], 0.55,
                               1.0, 128.0, 24.0),
        "vorthanax.portal": ev(["sounds/block/end_portal/endportal"], 0.7, 1.0, 160.0, 24.0, "block"),
        "vorthanax.heartbeat": ev(g("mob/warden/heartbeat_", 4), 0.5, 1.0, 96.0, 24.0),
        "vorthanax.spawn": ev(["sounds/mob/wither/spawn"], 0.6, 1.0, 256.0, 48.0),
        "vorthanax.death": ev(["sounds/mob/enderdragon/end"], 0.75, 1.0, 256.0, 64.0),
        "vorthanax.bite": ev(g("mob/enderdragon/hit", 4), 0.5, 1.0, 64.0, 12.0),
        "vorthanax.whoosh": ev(g("mob/enderdragon/wings", 6), 0.35, 1.0, 64.0, 12.0),
        "vorthanax.crystal_break": ev(["sounds/random/glass1", "sounds/random/glass2", "sounds/random/glass3"], 0.6,
                                      1.0, 64.0, 12.0, "block"),
        "vorthanax.rift_charge": ev(["sounds/vorthanax/beam_charge"], 0.8, 1.0, 128.0, 24.0),
        **custom_sound_defs(),
    }}


# original sounds made for the add-on (assets_src/sounds/vorthanax, see its README): event -> (files, category,
# max distance, min distance, volume)
CUSTOM_SOUNDS = {
    "roar_alpha": (["roar_alpha"], "hostile", 256.0, 48.0, 1.0),
    "roar_void": (["roar_void"], "hostile", 192.0, 32.0, 1.0),
    "roar_hell": (["roar_hell"], "hostile", 192.0, 32.0, 1.0),
    "phase_shriek": (["phase_shriek"], "hostile", 256.0, 48.0, 1.0),
    "beam_charge": (["beam_charge"], "hostile", 128.0, 24.0, 1.0),
    "beam_loop": (["beam_loop"], "hostile", 128.0, 24.0, 0.9),
    "rift_lightning": (["rift_lightning"], "hostile", 160.0, 24.0, 1.0),
    "rift_zap": (["rift_zap"], "hostile", 64.0, 12.0, 1.0),
    "wing_flap": (["wing_flap"], "hostile", 96.0, 16.0, 0.9),
    "stomp": (["stomp"], "hostile", 128.0, 24.0, 1.0),
    "death_wail": (["death_wail"], "hostile", 256.0, 64.0, 1.0),
    "death_blast": (["death_blast"], "hostile", 256.0, 64.0, 1.0),
    "portal_ambient": (["portal_ambient"], "block", 24.0, 4.0, 0.6),
    "gateway_open": (["gateway_open"], "block", 48.0, 8.0, 1.0),
    "realm_ambient": (["realm_ambient"], "ambient", 64.0, 8.0, 0.5),
    "egg_crack": (["egg_crack"], "block", 24.0, 4.0, 1.0),
    "egg_hatch": (["egg_hatch"], "block", 32.0, 6.0, 1.0),
    "pet_chirp": (["pet_chirp1", "pet_chirp2", "pet_chirp3"], "neutral", 24.0, 4.0, 0.9),
    "pet_growl": (["pet_growl"], "neutral", 32.0, 6.0, 1.0),
    "slash": (["slash"], "player", 24.0, 4.0, 0.9),
    "quake": (["quake"], "player", 64.0, 12.0, 1.0),
    "spear_throw": (["spear_throw"], "player", 32.0, 6.0, 0.9),
    "scythe_whirl": (["scythe_whirl"], "player", 32.0, 6.0, 0.9),
    "staff_cast": (["staff_cast"], "player", 32.0, 6.0, 0.9),
    "glide_wind": (["glide_wind"], "player", 16.0, 2.0, 0.5),
    "wing_boost": (["wing_boost"], "player", 32.0, 6.0, 0.9),
}


def custom_sound_defs():
    out = {}
    for name, (files, cat, maxd, mind, vol) in CUSTOM_SOUNDS.items():
        out[f"vorthanax.{name}"] = {"category": cat, "max_distance": maxd, "min_distance": mind,
                                    "sounds": [{"name": f"sounds/vorthanax/{f}", "volume": vol} for f in files]}
    return out


# ===================================================================== TEXTS
LANG = {
    f"entity.{NS}:ender_hydra.name": "§5Vorthanax, the Ender Hydra",
    f"item.spawn_egg.entity.{NS}:ender_hydra.name": "Spawn Vorthanax (Ender Hydra)",
    f"entity.{NS}:ember_hydra.name": "§6Cinder Hydra (retired)",
    f"entity.{NS}:void_crystal.name": "Void Crystal",
    f"item.spawn_egg.entity.{NS}:void_crystal.name": "Spawn Void Crystal",
    f"entity.{NS}:corpse.name": "Fallen Hydra",
    f"entity.{NS}:hitbox.name": "Hydra",
    f"item.{NS}:abyssal_egg.name": "§dAbyssal Hydra Egg",
    f"item.{NS}:hydra_scale.name": "§5Hydra Scale",
    f"item.{NS}:void_heart.name": "§dVoid Heart",
    f"item.{NS}:rift_shard.name": "§bRift Shard",
    f"item.{NS}:ember_crystal.name": "§6Ember Crystal",
    f"item.{NS}:ember_scale.name": "§cCinder Scale",
    f"item.{NS}:ember_heart.name": "§6Ember Heart",
    f"item.{NS}:rift_key.name": "§dRift Key",
    f"item.{NS}:cinder_key.name": "§6Cinder Key",
    f"item.{NS}:riftfruit.name": "§dRiftfruit",
    f"tile.{NS}:cinder_egg.name": "§6Cinder Egg",
}
for _k, _v in gen_world.BLOCK_NAMES.items():
    LANG[f"tile.{NS}:{_k}.name"] = _v
LANG[f"tile.{NS}:hydra_egg.name"] = "§5Hydra Egg"
EXTRA_LANG = {}   # filled by the gear / pet / titan generators


def lang_text():
    allk = dict(LANG)
    allk.update(EXTRA_LANG)
    return "\n".join(f"{k}={v}" for k, v in allk.items()) + "\n"


# ===================================================================== BEHAVIOR PACK
def bp_entities():
    hydra = {"format_version": "1.21.100", "minecraft:entity": {
        "description": {"identifier": f"{NS}:ender_hydra", "is_spawnable": True, "is_summonable": True,
                        "properties": {
                            f"{NS}:mode": {"type": "int", "range": [0, 6], "default": 0, "client_sync": True},
                            f"{NS}:action": {"type": "int", "range": [0, 15], "default": 0, "client_sync": True},
                            f"{NS}:phase": {"type": "int", "range": [0, 3], "default": 0, "client_sync": True}}},
        "component_groups": {
            f"{NS}:vulnerable": {"minecraft:damage_sensor": {"triggers": ds_triggers()}},
            f"{NS}:invulnerable": {"minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]}},
        },
        "components": {
            "minecraft:type_family": {"family": ["vorthanax", "kaiju", "dragon", "boss", "mob"]},
            "minecraft:health": {"value": 1500, "max": 1500},
            "minecraft:boss": {"hud_range": 128, "should_darken_sky": True},
            "minecraft:collision_box": {"width": 5.0, "height": 5.0},
            "minecraft:custom_hit_test": {"hitboxes": [{"pivot": [0, 8, 0], "width": 6.5, "height": 6.5}]},
            "minecraft:physics": {"has_gravity": False, "has_collision": True},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:push_through": {"value": 1},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:fire_immune": {},
            "minecraft:persistent": {},
            "minecraft:can_fly": {},
            "minecraft:movement": {"value": 0.25},
            "minecraft:flying_speed": {"value": 0.5},
            "minecraft:body_rotation_always_follows_head": {},
            "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_air": True, "breathes_water": True,
                                     "breathes_lava": True},
            "minecraft:conditional_bandwidth_optimization": {"default_values": {
                "max_optimized_distance": 192.0, "max_dropped_ticks": 1, "use_motion_prediction_hints": True}},
            "minecraft:tick_world": {"never_despawn": True, "radius": 3},
            "minecraft:experience_reward": {"on_death": "0"},
            "minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]},
        },
        "events": {
            "minecraft:entity_spawned": {"add": {"component_groups": [f"{NS}:invulnerable"]}},
            f"{NS}:make_vulnerable": {"remove": {"component_groups": [f"{NS}:invulnerable"]},
                                      "add": {"component_groups": [f"{NS}:vulnerable"]}},
            f"{NS}:make_invulnerable": {"remove": {"component_groups": [f"{NS}:vulnerable"]},
                                        "add": {"component_groups": [f"{NS}:invulnerable"]}},
        }}}
    size_groups = {f"{NS}:s{i}": {"minecraft:collision_box": {"width": w, "height": h}} for i, (w, h) in enumerate(SIZE_CLASSES)}
    hitbox = {"format_version": "1.21.100", "minecraft:entity": {
        "description": {"identifier": f"{NS}:hitbox", "is_spawnable": False, "is_summonable": True},
        "component_groups": size_groups,
        "components": {
            "minecraft:type_family": {"family": ["vorthanax_part", "inanimate"]},
            "minecraft:health": {"value": 5000, "max": 5000},
            "minecraft:collision_box": {"width": 2.0, "height": 2.0},
            "minecraft:physics": {"has_gravity": False, "has_collision": False},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:fire_immune": {},
            "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_air": True, "breathes_water": True,
                                     "breathes_lava": True},
            "minecraft:damage_sensor": {"triggers": [
                {"on_damage": {"filters": {"any_of": [
                    {"test": "is_family", "subject": "other", "value": "vorthanax"},
                    {"test": "is_family", "subject": "other", "value": "vorthanax_part"}]}}, "deals_damage": "no"},
                {"cause": "entity_attack", "deals_damage": "yes"},
                {"cause": "projectile", "deals_damage": "yes"},
                {"cause": "magic", "deals_damage": "yes"},
                {"cause": "all", "deals_damage": "no"}]},
            "minecraft:conditional_bandwidth_optimization": {"default_values": {
                "max_optimized_distance": 160.0, "max_dropped_ticks": 0, "use_motion_prediction_hints": False}},
            "minecraft:experience_reward": {"on_death": "0"},
        },
        "events": {f"{NS}:size_{i}": {"add": {"component_groups": [f"{NS}:s{i}"]}} for i in range(len(SIZE_CLASSES))}}}
    crystal = {"format_version": "1.21.100", "minecraft:entity": {
        "description": {"identifier": f"{NS}:void_crystal", "is_spawnable": False, "is_summonable": True},
        "components": {
            "minecraft:type_family": {"family": ["vorthanax_crystal", "mob"]},
            "minecraft:health": {"value": 8, "max": 8},
            "minecraft:collision_box": {"width": 1.8, "height": 3.4},
            "minecraft:physics": {"has_gravity": False, "has_collision": False},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:fire_immune": {},
            "minecraft:persistent": {},
            "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_air": True, "breathes_water": True},
            "minecraft:damage_sensor": {"triggers": ds_triggers()},
            "minecraft:experience_reward": {"on_death": "0"},
        }}}
    corpse = {"format_version": "1.21.100", "minecraft:entity": {
        "description": {"identifier": f"{NS}:corpse", "is_spawnable": False, "is_summonable": True},
        "components": {
            "minecraft:type_family": {"family": ["vorthanax_corpse", "inanimate"]},
            "minecraft:body_rotation_always_follows_head": {},
            "minecraft:health": {"value": 100, "max": 100},
            "minecraft:collision_box": {"width": 1.0, "height": 1.0},
            "minecraft:physics": {"has_gravity": False, "has_collision": False},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:fire_immune": {},
            "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_air": True, "breathes_water": True},
            "minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]},
            "minecraft:experience_reward": {"on_death": "0"},
        }}}
    corpse["minecraft:entity"]["description"]["properties"] = {
        f"{NS}:variant": {"type": "int", "range": [0, 1], "default": 0, "client_sync": True}}
    # the retired Cinder Hydra (old worlds only: pyrathrax.js turns any left over to ash and refunds the egg)
    import copy
    ember = copy.deepcopy(hydra)
    ember["minecraft:entity"]["description"]["identifier"] = f"{NS}:ember_hydra"
    ember["minecraft:entity"]["description"]["is_spawnable"] = False   # retired: Pyrathrax is now its own kaiju (gen_pyrathrax.py)
    c = ember["minecraft:entity"]["components"]
    c["minecraft:type_family"] = {"family": ["vorthanax", "pyrathrax", "kaiju", "dragon", "boss", "mob"]}
    c["minecraft:health"] = {"value": 2400, "max": 2400}
    c["minecraft:collision_box"] = {"width": 6.0, "height": 6.0}
    c["minecraft:custom_hit_test"] = {"hitboxes": [{"pivot": [0, 9.6, 0], "width": 7.8, "height": 7.8}]}
    return {'ender_hydra': hydra, 'ember_hydra': ember, 'hitbox': hitbox, 'void_crystal': crystal, 'corpse': corpse}


def bp_items():
    items = {}

    def item(name, comps, cat="items", group=None):
        desc = {"identifier": f"{NS}:{name}", "menu_category": {"category": cat}}
        if group:
            desc["menu_category"]["group"] = group
        base = {"minecraft:icon": {"textures": {"default": f"{NS}_{name}"}},
                "minecraft:display_name": {"value": f"item.{NS}:{name}.name"}}
        base.update(comps)
        items[name] = {"format_version": "1.21.100", "minecraft:item": {"description": desc, "components": base}}
    item("abyssal_egg", {"minecraft:max_stack_size": 1, "minecraft:glint": True, "minecraft:rarity": "epic"})
    item("hydra_scale", {"minecraft:max_stack_size": 64, "minecraft:rarity": "rare"})
    item("void_heart", {"minecraft:max_stack_size": 16, "minecraft:glint": True, "minecraft:rarity": "epic"})
    item("rift_shard", {"minecraft:max_stack_size": 64, "minecraft:rarity": "uncommon"})
    item("ember_crystal", {"minecraft:max_stack_size": 64, "minecraft:rarity": "uncommon"})
    item("ember_scale", {"minecraft:max_stack_size": 64, "minecraft:rarity": "rare"})
    item("ember_heart", {"minecraft:max_stack_size": 16, "minecraft:glint": True, "minecraft:rarity": "epic"})
    item("rift_key", {"minecraft:max_stack_size": 1, "minecraft:glint": True, "minecraft:rarity": "epic"}, cat="equipment")
    item("cinder_key", {"minecraft:max_stack_size": 1, "minecraft:glint": True, "minecraft:rarity": "epic"}, cat="equipment")
    item("riftfruit", {"minecraft:max_stack_size": 64,
                       "minecraft:food": {"nutrition": 6, "saturation_modifier": 0.8, "can_always_eat": True},
                       "minecraft:use_animation": "eat",
                       "minecraft:use_modifiers": {"use_duration": 1.6, "movement_modifier": 0.35}}, cat="nature")
    return items


def bp_recipes():
    R = {}
    R["abyssal_egg"] = {"format_version": "1.20.10", "minecraft:recipe_shapeless": {
        "description": {"identifier": f"{NS}:abyssal_egg"}, "tags": ["crafting_table"],
        "unlock": [{"item": "minecraft:dragon_egg"}],
        "ingredients": [{"item": "minecraft:dragon_egg"}, {"item": "minecraft:nether_star"}, {"item": "minecraft:blaze_rod"}],
        "result": {"item": f"{NS}:abyssal_egg"}}}
    # a second egg can be grown from the realm itself once you have been there
    R["abyssal_egg_rift"] = {"format_version": "1.20.10", "minecraft:recipe_shaped": {
        "description": {"identifier": f"{NS}:abyssal_egg_rift"}, "tags": ["crafting_table"],
        "pattern": ["SHS", "HVH", "SHS"],
        "key": {"S": {"item": f"{NS}:rift_shard"}, "H": {"item": f"{NS}:hydra_scale"}, "V": {"item": f"{NS}:void_heart"}},
        "unlock": [{"item": f"{NS}:void_heart"}],
        "result": {"item": f"{NS}:abyssal_egg"}}}
    R["rift_key"] = {"format_version": "1.20.10", "minecraft:recipe_shaped": {
        "description": {"identifier": f"{NS}:rift_key"}, "tags": ["crafting_table"],
        "pattern": [" E ", "SVS", " S "],
        "key": {"E": {"item": "minecraft:ender_eye"}, "S": {"item": f"{NS}:hydra_scale"}, "V": {"item": f"{NS}:void_heart"}},
        "unlock": [{"item": f"{NS}:void_heart"}],
        "result": {"item": f"{NS}:rift_key"}}}
    R["cinder_key"] = {"format_version": "1.20.10", "minecraft:recipe_shaped": {
        "description": {"identifier": f"{NS}:cinder_key"}, "tags": ["crafting_table"],
        "pattern": [" C ", "RKR", " C "],
        "key": {"C": {"item": f"{NS}:ember_crystal"}, "R": {"item": f"{NS}:rift_shard"}, "K": {"item": f"{NS}:rift_key"}},
        "unlock": [{"item": f"{NS}:ember_crystal"}],
        "result": {"item": f"{NS}:cinder_key"}}}
    R.update(gen_world.recipes())
    return R


def manifests():
    bp = {"format_version": 2, "header": {
        "name": "§5Vorthanax §7- §dThe Ender Hydra §8[BP]",
        "description": "Five kaiju bosses (Vorthanax, Pyrathrax, Gorgauth, Cinderwake, Skarnox), four realms with harbors and folk, Kaiju Rivalry, Hydra gear, 12 boss weapons and a pet hydra. No experiments needed.",
        "uuid": U['bp'], "version": VERSION, "min_engine_version": MIN_ENGINE},
        "modules": [{"type": "data", "uuid": U['bp_data'], "version": VERSION},
                    {"type": "script", "language": "javascript", "uuid": U['bp_script'], "version": VERSION,
                     "entry": "scripts/main.js"}],
        "dependencies": [{"module_name": "@minecraft/server", "version": SERVER_API},
                         {"module_name": "@minecraft/server-ui", "version": UI_API},
                         {"uuid": U['rp'], "version": VERSION}],
        "metadata": {"authors": ["You", "Claude"]}}
    rp = {"format_version": 2, "header": {
        "name": "§5Vorthanax §7- §dThe Ender Hydra §8[RP]",
        "description": "Models, textures, animations, particles, sounds, skies and UI for Vorthanax.",
        "uuid": U['rp'], "version": VERSION, "min_engine_version": MIN_ENGINE},
        "modules": [{"type": "resources", "uuid": U['rp_res'], "version": VERSION}],
        "dependencies": [{"uuid": U['bp'], "version": VERSION}],
        "metadata": {"authors": ["You", "Claude"]}}
    return bp, rp


# ===================================================================== CLIENT ENTITIES / RP JSON
def rp_entities(A):
    anim_names = list(A.keys())
    hydra_anims = {n: f"animation.{NS}.{n}" for n in anim_names}
    hydra_anims["locomotion"] = f"controller.animation.{NS}.locomotion"
    hydra_anims["action"] = f"controller.animation.{NS}.action"
    hydra = {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": f"{NS}:ender_hydra",
        "materials": {"default": "entity_emissive_alpha"},
        "textures": {"p1": f"textures/entity/{NS}/hydra_stage1", "p2": f"textures/entity/{NS}/hydra_stage2",
                     "p3": f"textures/entity/{NS}/hydra_stage3"},
        "geometry": {"default": "geometry.vorthanax"},
        "scripts": {"scale": str(SCALE), "animate": ["base", "locomotion", "action"]},
        "animations": hydra_anims,
        "particle_effects": {f"glow_{s}": f"{NS}:vx_mouth_glow_{s}" for s in 'lcr'},
        "sound_effects": {"flap": "vorthanax.flap"},
        "render_controllers": [f"controller.render.{NS}.hydra"],
        "spawn_egg": {"base_color": "#120d18", "overlay_color": "#c0162a"},
        "enable_attachables": False}}}
    import copy
    ember = copy.deepcopy(hydra)
    d = ember["minecraft:client_entity"]["description"]
    d["identifier"] = f"{NS}:ember_hydra"
    d["textures"] = {"p1": f"textures/entity/{NS}/ember_hydra_stage1", "p2": f"textures/entity/{NS}/ember_hydra_stage2",
                     "p3": f"textures/entity/{NS}/ember_hydra_stage3"}
    d["scripts"]["scale"] = str(round(SCALE * EMBER_SCALE, 2))
    d["particle_effects"] = {f"glow_{s}": f"{NS}:mouth_glow_r" for s in 'lcr'}
    d["spawn_egg"] = {"base_color": "#1e0d08", "overlay_color": "#ff7a1e"}
    corpse = {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": f"{NS}:corpse",
        "materials": {"default": "entity_emissive_alpha"},
        "textures": {"void": f"textures/entity/{NS}/hydra_stage3", "ember": f"textures/entity/{NS}/ember_hydra_stage3"},
        "geometry": {"default": "geometry.vorthanax"},
        "scripts": {"scale": f"q.property('{NS}:variant') == 1 ? {round(SCALE * EMBER_SCALE, 2)} : {SCALE}",
                    "animate": ["ground", "death"]},
        "animations": {"ground": f"animation.{NS}.ground", "death": f"animation.{NS}.death"},
        "render_controllers": [f"controller.render.{NS}.fallen"],
        "enable_attachables": False}}}
    crystal = {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": f"{NS}:void_crystal",
        "materials": {"default": "entity_emissive_alpha"},
        "textures": {"default": f"textures/entity/{NS}/void_crystal"},
        "geometry": {"default": "geometry.vorthanax.void_crystal"},
        "scripts": {"animate": ["spin"]},
        "animations": {"spin": f"animation.{NS}.crystal_spin"},
        "particle_effects": {"aura": f"{NS}:crystal_aura"},
        "render_controllers": [f"controller.render.{NS}.corpse"],
        "spawn_egg": {"base_color": "#2a0d3a", "overlay_color": "#e070ff"},
        "enable_attachables": False}}}
    hitbox = {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": f"{NS}:hitbox",
        "materials": {"default": "entity_alphatest"},
        "textures": {"default": f"textures/entity/{NS}/void_crystal"},
        "geometry": {"default": "geometry.vorthanax.hitbox"},
        "enable_attachables": False}}}
    return {'ender_hydra': hydra, 'ember_hydra': ember, 'corpse': corpse, 'void_crystal': crystal, 'hitbox': hitbox}


def render_controllers():
    return {"format_version": "1.10.0", "render_controllers": {
        f"controller.render.{NS}.hydra": {
            "arrays": {"textures": {"Array.skins": ["Texture.p1", "Texture.p1", "Texture.p2", "Texture.p3"]}},
            "geometry": "Geometry.default",
            "materials": [{"*": "Material.default"}],
            "textures": [f"Array.skins[q.property('{NS}:phase')]"],
            "part_visibility": [{"*": "q.is_alive"}]},
        f"controller.render.{NS}.corpse": {
            "geometry": "Geometry.default",
            "materials": [{"*": "Material.default"}],
            "textures": ["Texture.default"]},
        f"controller.render.{NS}.fallen": {
            "arrays": {"textures": {"Array.skins": ["Texture.void", "Texture.ember"]}},
            "geometry": "Geometry.default",
            "materials": [{"*": "Material.default"}],
            "textures": [f"Array.skins[q.property('{NS}:variant')]"]},
    }}


def crystal_anim():
    return {"format_version": "1.8.0", "animations": {f"animation.{NS}.crystal_spin": {
        "loop": True, "animation_length": 1.0,
        "bones": {"spin": {"rotation": [0, "q.life_time * 60", 0],
                           "position": [0, "math.sin(q.life_time * 120) * 1.2", 0]},
                  "core": {"rotation": ["q.life_time * 90", "q.life_time * 140", 0]}},
        "particle_effects": {"0.0": {"effect": "aura"}}}}}


def pack_icon_placeholder(path, tex):
    img = Image.new('RGBA', (256, 256), (16, 10, 22, 255))
    img.save(path)


# ===================================================================== MAIN
MY_ITEMS = ['abyssal_egg', 'hydra_scale', 'void_heart', 'rift_shard', 'ember_crystal', 'ember_scale', 'ember_heart',
            'rift_key', 'cinder_key', 'riftfruit']
SLICES = ['gen_gear', 'gen_pet', 'gen_titan', 'gen_cinderwake', 'gen_skarnox', 'gen_realms2', 'gen_weapons2', 'gen_pyrathrax']     # generators for the gear / pet / titan parts of the add-on
SLICES.append('gen_realm3')    # the Rift's and the Abyss's overhaul: bigger lands, towns, landmarks, mobs, folk
SLICES.append('gen_realms4')   # the Tidewake Sea / Glowscar Wastes creatures, items, effects and weather
SLICES += ['gen_soul', 'gen_witherlord']   # the Soulspire Expanse and its guardian, the Wither Lord
SLICES.append('gen_systems')   # always last: codex / kit data is read from every item and recipe the others wrote


def realm_files():
    """dimensions, sky/fog looks, blocks, structures - everything for the two realms"""
    W(f'{BP}/dimensions/shattered_rift.json', gen_world.dimension_json(gen_world.RIFT, gen_world.RIFT_BIOME, 196))
    W(f'{BP}/dimensions/ember_abyss.json', gen_world.dimension_json(gen_world.ABYSS, gen_world.ABYSS_BIOME, 172))
    rb, ab = gen_world.RIFT_BIOME.split(':')[1], gen_world.ABYSS_BIOME.split(':')[1]
    W(f'{RP}/biomes/{rb}.client_biome.json',
      gen_world.client_biome(gen_world.RIFT_BIOME, gen_world.RIFT_SKY, f'{NS}:rift_fog', '#B48CFF', music='end'))
    W(f'{RP}/biomes/{ab}.client_biome.json',
      gen_world.client_biome(gen_world.ABYSS_BIOME, gen_world.ABYSS_SKY, f'{NS}:abyss_fog', '#FF7A2A', music='basalt_deltas'))
    W(f'{RP}/fogs/{NS}_rift_fog.json', gen_world.fog_json(f'{NS}:rift_fog', gen_world.RIFT_FOG, 0.55, 1.0, '#6A3FB0'))
    W(f'{RP}/fogs/{NS}_abyss_fog.json', gen_world.fog_json(f'{NS}:abyss_fog', gen_world.ABYSS_FOG, 0.3, 0.9, '#7A2008'))
    for n, d in gen_world.BLOCKS.items():
        W(f'{BP}/blocks/{NS}_{n}.json', gen_world.block_json(n, d))
    for egg in ('hydra_egg', 'cinder_egg'):
        W(f'{BP}/blocks/{NS}_{egg}.json', gen_world.egg_block_json(egg))
    W(f'{RP}/models/blocks/{NS}_hydra_egg.geo.json', gen_world.egg_geo())
    for k, v in gen_world.loot_tables().items():
        W(f'{BP}/loot_tables/{NS}/{k}.json', v)
    tt, names = gen_world.terrain_textures()
    missing = gen_world.copy_block_textures(RP, names)
    if missing:
        print('WARNING: placeholder block textures for', missing)
    W(f'{RP}/textures/flipbook_textures.json', gen_world.flipbooks())
    W(f'{RP}/blocks.json', gen_world.blocks_json())
    S = gen_world.build_rift_structures()
    S.update(gen_world.build_abyss_structures())
    os.makedirs(f'{BP}/structures/{NS}', exist_ok=True)
    for k, G in S.items():
        with open(f'{BP}/structures/{NS}/{k}.mcstructure', 'wb') as f:
            f.write(G.bytes())
    js = "// generated: realm structure sizes (x, y, z)\nexport const STRUCTS = " + json.dumps(gen_world.structure_index(S)) + ";\n"
    W(f'{BP}/scripts/realm_data.js', js)
    return tt


def ember_textures(M):
    tex = paint.paint_model(M, phases=(1, 2, 3), palette='ember')
    for ph, im in tex.items():
        im.save(f'{RP}/textures/entity/{NS}/ember_hydra_stage{ph}.png')
    return tex


def build(write_icons=True, slices=True):
    if os.path.exists(OUT):
        shutil.rmtree(OUT)
    os.makedirs(BP)
    os.makedirs(RP)
    EXTRA_LANG.clear()
    M, tex = build_model()
    A = anims.build_all()
    # --- RP: model + textures (Vorthanax + Pyrathrax share the skeleton)
    W(f'{RP}/models/entity/{NS}.geo.json', M.to_json(vis_w=64, vis_h=48, vis_off=(0, 12, 0)))
    os.makedirs(f'{RP}/textures/entity/{NS}', exist_ok=True)
    for ph, im in tex.items():
        im.save(f'{RP}/textures/entity/{NS}/hydra_stage{ph}.png')
    ember_textures(M)
    CM = gen_assets.crystal_model()
    ct = gen_assets.crystal_textures(CM)
    ct.save(f'{RP}/textures/entity/{NS}/void_crystal.png')
    W(f'{RP}/models/entity/{NS}_void_crystal.geo.json', CM.to_json(vis_w=4, vis_h=6, vis_off=(0, 2, 0)))
    W(f'{RP}/models/entity/{NS}_hitbox.geo.json', gen_assets.hitbox_geo())
    # --- RP: animations, controllers, render controllers, entities
    W(f'{RP}/animations/{NS}.animation.json', anim_json(A))
    W(f'{RP}/animations/{NS}_crystal.animation.json', crystal_anim())
    W(f'{RP}/animation_controllers/{NS}.animation_controllers.json', controllers())
    W(f'{RP}/render_controllers/{NS}.render_controllers.json', render_controllers())
    for k, v in rp_entities(A).items():
        W(f'{RP}/entity/{NS}_{k}.entity.json', v)
    # --- RP: particles
    for k, v in particles().items():
        W(f'{RP}/particles/{NS}_{k}.json', v)
    os.makedirs(f'{RP}/textures/particle', exist_ok=True)
    gen_assets.particle_atlas().save(f'{RP}/textures/particle/{NS}_particles.png')
    # --- RP: HUD boss-bar overlay
    W(f'{RP}/ui/hud_screen.json', gen_ui.hud_screen())
    gen_ui.write_textures(RP)
    # --- realms
    terrain = realm_files()
    # --- RP: item icons (pixel art from assets_src; procedural fallback)
    os.makedirs(f'{RP}/textures/items', exist_ok=True)
    tdata = {}
    for name in MY_ITEMS:
        src = f'{P.ROOT}/assets_src/textures/items/{name}.png'
        dst = f'{RP}/textures/items/{NS}_{name}.png'
        if os.path.exists(src):
            shutil.copy(src, dst)
        else:
            print('WARNING: missing item icon', name)
            gen_assets.icon('hydra_scale').save(dst)
        tdata[f'{NS}_{name}'] = {"textures": f"textures/items/{NS}_{name}"}
    # --- sound files
    os.makedirs(f'{RP}/sounds/{NS}', exist_ok=True)
    for f in os.listdir(f'{P.ROOT}/assets_src/sounds/{NS}'):
        if f.endswith('.ogg'):
            shutil.copy(f'{P.ROOT}/assets_src/sounds/{NS}/{f}', f'{RP}/sounds/{NS}/{f}')
    sdefs = sound_defs()
    # --- BP
    for k, v in bp_entities().items():
        W(f'{BP}/entities/{NS}_{k}.json', v)
    for k, v in bp_items().items():
        W(f'{BP}/items/{NS}_{k}.json', v)
    for k, v in bp_recipes().items():
        W(f'{BP}/recipes/{NS}_{k}.json', v)
    os.makedirs(f'{BP}/scripts', exist_ok=True)
    for f in sorted(os.listdir(P.PACK_SRC + '/scripts')):
        if f.endswith('.js'):
            shutil.copy(P.PACK_SRC + '/scripts/' + f, f'{BP}/scripts/{f}')
    W(f'{BP}/scripts/pose_data.js', build_pose_data(M, A))
    # --- Vorthanax's own VFX: particle atlas, vx_* particles, the void-beam entity, vx_* sounds, vx_data.js
    import gen_vx
    vx = gen_vx.build(BP, RP)
    EXTRA_LANG.update(vx['lang'])
    sdefs["sound_definitions"].update(vx['sounds'])
    # --- the gear / pet / titan generators write their own files and hand back shared entries
    built = []
    if slices:
        import importlib
        for mod in (SLICES if slices is True else slices):
            if not os.path.exists(f'{P.BUILD}/{mod}.py'):
                continue
            g = importlib.import_module(mod)
            res = g.build(BP, RP) or {}
            EXTRA_LANG.update(res.get('lang', {}))
            sdefs["sound_definitions"].update(res.get('sounds', {}))
            for k, v in res.get('item_textures', {}).items():
                tdata[k] = v if isinstance(v, dict) else {"textures": v}
            for k, v in res.get('terrain_textures', {}).items():
                terrain["texture_data"][k] = v if isinstance(v, dict) else {"textures": v}
            built.append(mod)
    W(f'{RP}/textures/item_texture.json', {"resource_pack_name": "vorthanax", "texture_name": "atlas.items",
                                            "texture_data": tdata})
    W(f'{RP}/textures/terrain_texture.json', terrain)
    W(f'{RP}/sounds/sound_definitions.json', sdefs)
    W(f'{RP}/texts/en_US.lang', lang_text())
    W(f'{RP}/texts/languages.json', ["en_US"])
    W(f'{BP}/texts/en_US.lang', "pack.name=Vorthanax BP\npack.description=Kaiju hydras and their realms\n")
    W(f'{BP}/texts/languages.json', ["en_US"])
    bpm, rpm = manifests()
    W(f'{BP}/manifest.json', bpm)
    W(f'{RP}/manifest.json', rpm)
    if write_icons:
        for d in (BP, RP):
            icon_src = P.PREVIEW + '/pack_icon.png'
            if os.path.exists(icon_src):
                shutil.copy(icon_src, f'{d}/pack_icon.png')
            else:
                pack_icon_placeholder(f'{d}/pack_icon.png', tex[1])
    print('slices built:', built)
    return M, tex, A


if __name__ == '__main__':
    import time
    t0 = time.time()
    only = [a.split('=', 1)[1].split(',') for a in sys.argv if a.startswith('--slices=')]
    build(slices=False if '--core' in sys.argv else (only[0] if only else True))
    n = sum(len(f) for _, _, f in os.walk(OUT))
    print(f'built {n} files in {time.time() - t0:.1f}s')
