"""Particles of THE SOULSPIRE EXPANSE and its guardian, THE WITHER LORD (one sheet for both).

The sheet (textures/particle/vorthanax_wl_fx.png) reuses Pyrathrax's white pixel sprites and swaps two cells: a
chain link (where the bar was) and a little skull (where the rock was). Every particle tints them.
realm_particles() are written by gen_soul.py, boss_particles() by gen_witherlord.py."""
import os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

NS = 'vorthanax'
TEX = f'textures/particle/{NS}_wl_fx'
AGE = "v.particle_age / v.particle_lifetime"
CELLS = {'glow': (0, 0), 'ring': (32, 0), 'star': (64, 0), 'smoke': (96, 0), 'flame': (0, 32), 'link': (0, 64),
         'pixel': (32, 64), 'strip': (64, 64), 'flake': (96, 64), 'mote': (0, 96), 'ember': (32, 96),
         'crack': (64, 96), 'skull': (96, 96)}


def uv(cell, frames=None, fps=10):
    pos = CELLS[cell]
    if frames:
        return {"texture_width": 128, "texture_height": 128,
                "flipbook": {"base_UV": list(pos), "size_UV": [32, 32], "step_UV": [32, 0], "frames_per_second": fps,
                             "max_frame": frames, "stretch_to_lifetime": True}}
    return {"texture_width": 128, "texture_height": 128, "uv": list(pos), "uv_size": [32, 32]}


def grad(*stops):
    return {"color": {"gradient": {f"{t:.2f}": c for t, c in stops}, "interpolant": AGE}}


def P(ident, comps, material='particles_add'):
    return {"format_version": "1.10.0", "particle_effect": {
        "description": {"identifier": f"{NS}:{ident}",
                        "basic_render_parameters": {"material": material, "texture": TEX}},
        "components": comps}}


def burst(n, life, speed, size0, size1, g, cell='glow', frames=None, radius=0.3, accel=(0, 0, 0), drag=1.5,
          direction='outwards', spin=True, shape='sphere', local=False):
    c = {"minecraft:emitter_rate_instant": {"num_particles": n},
         "minecraft:emitter_lifetime_once": {"active_time": 0.05},
         "minecraft:particle_lifetime_expression": {"max_lifetime": life},
         "minecraft:particle_initial_speed": speed,
         "minecraft:particle_motion_dynamic": {"linear_acceleration": list(accel), "linear_drag_coefficient": drag},
         "minecraft:particle_appearance_billboard": {
             "size": [f"{size0} + ({size1} - {size0}) * {AGE}", f"{size0} + ({size1} - {size0}) * {AGE}"],
             "facing_camera_mode": "rotate_xyz", "uv": uv(cell, frames)},
         "minecraft:particle_appearance_tinting": g}
    if shape == 'sphere':
        c["minecraft:emitter_shape_sphere"] = {"radius": radius, "direction": direction}
    else:
        c["minecraft:emitter_shape_disc"] = {"radius": radius, "plane_normal": "y", "direction": direction}
    if spin:
        c["minecraft:particle_initial_spin"] = {"rotation": "math.random(0, 360)", "rotation_rate": "math.random(-90, 90)"}
    if local:
        c["minecraft:emitter_local_space"] = {"position": True, "rotation": False}
    return c


def flat(size0, size1, life, g, cell='ring'):
    return {"minecraft:emitter_rate_instant": {"num_particles": 1},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_point": {},
            "minecraft:particle_lifetime_expression": {"max_lifetime": life},
            "minecraft:particle_appearance_billboard": {
                "size": [f"{size0} + ({size1} - {size0}) * {AGE}", f"{size0} + ({size1} - {size0}) * {AGE}"],
                "facing_camera_mode": "emitter_transform_xz", "uv": uv(cell)},
            "minecraft:particle_appearance_tinting": g}


def seg(life, g, wk=1.0, cell='strip'):
    """one stretched piece from the script (v.dir / v.len / v.width through a MolangVariableMap, lib.js segment())"""
    return {"minecraft:emitter_rate_instant": {"num_particles": 1},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_point": {},
            "minecraft:particle_lifetime_expression": {"max_lifetime": life},
            "minecraft:particle_appearance_billboard": {
                "size": ["v.len * 0.5", f"v.width * {0.5 * wk}"], "facing_camera_mode": "lookat_direction",
                "direction": {"mode": "custom", "custom_direction": ["v.dir.x", "v.dir.y", "v.dir.z"]},
                "uv": uv(cell)},
            "minecraft:particle_appearance_tinting": g}


# the palette: pale soul fire (white -> cyan -> teal), wither violet, ash and gold
SOUL = grad((0, "#FFF2FFFF"), (0.2, "#FFA8FFF6"), (0.5, "#E048D8DC"), (0.8, "#A01A7A86"), (1, "#00083A40"))
HOT = grad((0, "#FFFFFFFF"), (0.3, "#FFC8FFFA"), (0.7, "#E040D0D8"), (1, "#00106A70"))
WITHER = grad((0, "#C0342A3E"), (0.4, "#A0241C2E"), (1, "#00100C16"))
MIST = grad((0, "#00282036"), (0.25, "#90302640"), (0.7, "#70221A30"), (1, "#0014101C"))
ASH = grad((0, "#C0646E70"), (1, "#003C4446"))
GOLD = grad((0, "#FFFFF4C0"), (0.4, "#FFE8B848"), (1, "#00805A10"))
ROCK = grad((0, "#FF2A2C34"), (0.8, "#FF1C1E26"), (1, "#000E1014"))


def realm_particles():
    R = {}
    # the gateway's tear and the vortex round its sheet (portals.js, realm.js openRift)
    R['soul_rift_small'] = P('soul_rift_small', {
        "minecraft:emitter_rate_instant": {"num_particles": 1},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_point": {},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.35},
        "minecraft:particle_appearance_billboard": {"size": [f"1.6 + 1.4 * {AGE}", f"2.4 + 1.6 * {AGE}"],
                                                    "facing_camera_mode": "rotate_xyz", "uv": uv('ring')},
        "minecraft:particle_initial_spin": {"rotation": "math.random(0, 360)"},
        "minecraft:particle_appearance_tinting": grad((0, "#FFFFFFFF"), (0.4, "#FF7CF2F0"), (1, "#00402A70"))})
    R['soul_vortex'] = P('soul_vortex', {
        "minecraft:emitter_rate_instant": {"num_particles": 10},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_disc": {"radius": 9, "plane_normal": "y", "direction": "inwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 1.0},
        "minecraft:particle_initial_speed": 8,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 2.5, 0]},
        "minecraft:particle_appearance_billboard": {"size": [0.35, 0.35], "facing_camera_mode": "rotate_xyz",
                                                    "uv": uv('star')},
        "minecraft:particle_appearance_tinting": grad((0, "#0020E0E0"), (0.3, "#FFA8FFF6"), (1, "#00FFFFFF"))})
    # ambience: grey ash drifting down with the odd soul spark (realm.js plays it round every explorer)
    R['soul_ash'] = P('soul_ash', {
        "minecraft:emitter_rate_instant": {"num_particles": 5},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_box": {"half_dimensions": [7, 1, 7], "direction": [0, -1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(3, 5)"},
        "minecraft:particle_initial_speed": 0.5,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": ["math.sin(v.particle_age * 80) * 0.4", -0.2, 0.15]},
        "minecraft:particle_appearance_billboard": {"size": [0.09, 0.09], "facing_camera_mode": "rotate_xyz",
                                                    "uv": uv('flake')},
        "minecraft:particle_initial_spin": {"rotation": "math.random(0, 360)", "rotation_rate": "math.random(-90, 90)"},
        "minecraft:particle_appearance_tinting": {"color": ["v.particle_random_1 > 0.82 ? 0.45 : 0.40",
                                                            "v.particle_random_1 > 0.82 ? 0.95 : 0.43",
                                                            "v.particle_random_1 > 0.82 ? 0.92 : 0.45", 0.9]}},
        'particles_alpha')
    # the Soul Wells: pale flames rise off the core; a ring pulses out when a well wards someone
    R['soul_well_flame'] = P('soul_well_flame', burst(3, "math.random(0.7, 1.2)", "math.random(0.8, 1.8)", 0.5, 0.1,
                                                      SOUL, 'flame', 4, 0.6, (0, 1.8, 0), 1.0, direction=[0, 1, 0],
                                                      shape='disc'))
    R['soul_well_ring'] = P('soul_well_ring', flat(1.0, 7.0, 0.7, grad((0, "#FFE8FFFF"), (0.4, "#C040E0E0"),
                                                                      (1, "#00106A70"))))
    R['soul_well_burst'] = P('soul_well_burst', burst(24, "math.random(0.6, 1.2)", "math.random(3, 7)", 0.4, 0.05,
                                                      HOT, 'star', None, 0.6, (0, 2.5, 0), 2.0))
    # the ward: soul motes circling a warded player (emitted every second at their feet)
    R['soul_ward'] = P('soul_ward', {
        "minecraft:emitter_rate_instant": {"num_particles": 6},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_disc": {"radius": 0.8, "plane_normal": "y", "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.8, 1.3)"},
        "minecraft:particle_initial_speed": "math.random(0.6, 1.4)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 0.6, 0], "linear_drag_coefficient": 0.8},
        "minecraft:particle_appearance_billboard": {"size": [f"0.14 * (1 - {AGE} * 0.6)", f"0.14 * (1 - {AGE} * 0.6)"],
                                                    "facing_camera_mode": "rotate_xyz", "uv": uv('mote')},
        "minecraft:particle_appearance_tinting": SOUL})
    # the wither mist: heavy violet-black smoke that hugs the walkways
    R['soul_mist'] = P('soul_mist', {
        "minecraft:emitter_rate_instant": {"num_particles": 5},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_disc": {"radius": 3.6, "plane_normal": "y", "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(1.6, 2.6)"},
        "minecraft:particle_initial_speed": "math.random(0.1, 0.5)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 0.25, 0], "linear_drag_coefficient": 1.0},
        "minecraft:particle_appearance_billboard": {"size": [f"1.4 + 1.6 * {AGE}", f"1.4 + 1.6 * {AGE}"],
                                                    "facing_camera_mode": "rotate_xyz", "uv": uv('smoke')},
        "minecraft:particle_initial_spin": {"rotation": "math.random(0, 360)", "rotation_rate": "math.random(-30, 30)"},
        "minecraft:particle_appearance_tinting": MIST}, 'particles_alpha')
    R['soul_mist_skull'] = P('soul_mist_skull', burst(1, "math.random(0.9, 1.4)", 0.6, 0.6, 0.9,
                                                      grad((0, "#00684E80"), (0.3, "#B07A5A96"), (1, "#00301C40")),
                                                      'skull', None, 2.5, (0, 0.8, 0), 1.0, spin=False))
    # cleansing: a warded player walks into the mist and it burns away in pale fire
    R['soul_cleanse'] = P('soul_cleanse', burst(30, "math.random(0.5, 1.1)", "math.random(4, 9)", 0.5, 0.05, HOT, 'star',
                                                None, 2.5, (0, 3, 0), 2.2))
    R['soul_cleanse_ring'] = P('soul_cleanse_ring', flat(2.0, 11.0, 0.6, grad((0, "#FFFFFFFF"), (0.35, "#D060F0F0"),
                                                                            (1, "#00106A70"))))
    # soul-fire falls: spray where the sheet meets the void
    R['soul_mote'] = P('soul_mote', burst(4, "math.random(1.0, 1.8)", "math.random(0.2, 0.7)", 0.16, 0.04, SOUL, 'mote',
                                          None, 1.2, (0, 0.6, 0), 1.0))
    return R


def boss_particles():
    B = {}
    # impacts: flare, flash, rings, soul sparks, soul embers, smoke, rock and dust
    B['wl_flare'] = P('wl_flare', burst(1, 0.32, 0, 2.5, 10.0, HOT, 'glow', spin=False))
    B['wl_flare_small'] = P('wl_flare_small', burst(1, 0.22, 0, 1.2, 4.0, HOT, 'glow', spin=False))
    B['wl_flash'] = P('wl_flash', burst(1, 0.18, 0, 4.0, 1.0, grad((0, "#FFFFFFFF"), (1, "#0040F0F0")), 'star', spin=False))
    B['wl_ring'] = P('wl_ring', flat(2, 16, 0.6, grad((0, "#FFE8FFFF"), (0.35, "#E040E0E0"), (1, "#00106A70"))))
    B['wl_ring_big'] = P('wl_ring_big', flat(4, 46, 1.2, grad((0, "#FFE8FFFF"), (0.3, "#E040D8DC"), (0.7, "#A0187078"),
                                                              (1, "#00083A40"))))
    B['wl_sparks'] = P('wl_sparks', burst(12, "math.random(0.4, 0.8)", "math.random(7, 13)", 0.3, 0.05, HOT, 'star', None,
                                          0.4, (0, -16, 0), 0.6))
    B['wl_embers'] = P('wl_embers', burst(16, "math.random(0.9, 1.8)", "math.random(2, 7)", 0.32, 0.06, SOUL, 'ember', None,
                                          1.0, (0, 2.5, 0), 1.2))
    B['wl_smoke'] = P('wl_smoke', burst(4, "math.random(1.6, 2.6)", "math.random(0.8, 2)", 1.8, 5.5, WITHER, 'smoke', None,
                                        1.0, (0, 1.8, 0), 1.4), 'particles_alpha')
    B['wl_smoke_big'] = P('wl_smoke_big', burst(10, "math.random(2.4, 3.8)", "math.random(2, 5)", 3.0, 10.0, WITHER,
                                                'smoke', None, 2.5, (0, 2.6, 0), 1.2), 'particles_alpha')
    B['wl_debris'] = P('wl_debris', burst(12, "math.random(0.8, 1.4)", "math.random(5, 10)", 0.5, 0.35, ROCK, 'pixel', None,
                                          1.0, (0, -22, 0), 0.4,
                                          direction=["math.random(-1, 1)", "math.random(1, 2.2)", "math.random(-1, 1)"],
                                          shape='disc'), 'particles_alpha')
    B['wl_dust'] = P('wl_dust', burst(12, "math.random(0.8, 1.4)", "math.random(2, 5)", 1.0, 2.8, ASH, 'smoke', None, 1.8,
                                      (0, 0.8, 0), 2.0, shape='disc'), 'particles_alpha')
    # the maws: soul fire licking at the jaws (client side), souls sucked in before the beam
    B['wl_maw'] = P('wl_maw', {
        "minecraft:emitter_local_space": {"position": True, "rotation": False},
        "minecraft:emitter_rate_steady": {"spawn_rate": 16, "max_particles": 36},
        "minecraft:emitter_lifetime_once": {"active_time": 1.6},
        "minecraft:emitter_shape_sphere": {"radius": 0.8, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.55},
        "minecraft:particle_initial_speed": 1.2,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 2.5, 0]},
        "minecraft:particle_appearance_billboard": {"size": [f"0.9 - 0.6 * {AGE}", f"0.9 - 0.6 * {AGE}"],
                                                    "facing_camera_mode": "rotate_xyz", "uv": uv('flame', 4)},
        "minecraft:particle_appearance_tinting": SOUL})
    B['wl_charge_in'] = P('wl_charge_in', {
        "minecraft:emitter_rate_instant": {"num_particles": 7},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 5.0, "direction": "inwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.45},
        "minecraft:particle_initial_speed": 11.0,
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": {"size": [0.42, 0.42], "facing_camera_mode": "rotate_xyz",
                                                    "uv": uv('skull')},
        "minecraft:particle_appearance_tinting": grad((0, "#00106A70"), (0.3, "#FF40E0E0"), (1, "#FFF2FFFF"))})
    B['wl_flame_burst'] = P('wl_flame_burst', burst(14, "math.random(0.3, 0.6)", "math.random(4, 9)", 1.1, 0.3, SOUL,
                                                    'flame', 4, 0.5, (0, 2, 0), 2.5))
    # the war cry: a pale ring and wailing souls blasting out
    B['wl_wail'] = P('wl_wail', burst(22, "math.random(0.6, 1.0)", "math.random(9, 15)", 0.5, 1.2,
                                      grad((0, "#D0E0FFFC"), (0.5, "#8040C8D0"), (1, "#00106A70")), 'skull', None,
                                      0.8, (0, 1, 0), 2.0, spin=False))
    B['wl_wail_ring'] = P('wl_wail_ring', burst(1, 0.6, 0, 3.0, 30.0, grad((0, "#C0E8FFFF"), (0.5, "#6040D0D8"),
                                                                            (1, "#00106A70")), 'ring', spin=False))
    # telegraphs: warning circles and cracks
    B['wl_warn'] = P('wl_warn', flat(3.4, 4.6, 0.4, grad((0, "#0020C0C8"), (0.3, "#E048E0E8"), (1, "#00A8FFF6"))))
    B['wl_warn_big'] = P('wl_warn_big', flat(6.5, 8.0, 0.45, grad((0, "#0020C0C8"), (0.3, "#F048E0E8"), (1, "#00A8FFF6"))))
    B['wl_crack'] = P('wl_crack', {
        "minecraft:emitter_rate_instant": {"num_particles": 3},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_disc": {"radius": 1.6, "plane_normal": "y", "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.7, 1.2)"},
        "minecraft:particle_initial_speed": "math.random(0.5, 2)",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 1.0},
        "minecraft:particle_appearance_billboard": {
            "size": ["0.4 + 0.2 * v.particle_random_1", f"(1.4 + 2.2 * v.particle_random_2) * (1 - {AGE} * 0.6)"],
            "facing_camera_mode": "lookat_y", "uv": uv('crack')},
        "minecraft:particle_appearance_tinting": grad((0, "#FFE8FFFF"), (0.4, "#E040D8DC"), (1, "#00105A60"))})
    # soul-fire columns (the slam's pillars, the eclipse's falling stars)
    B['wl_column'] = P('wl_column', burst(12, "math.random(0.8, 1.4)", "math.random(10, 19)", 1.3, 0.4, SOUL, 'glow', None,
                                          0.9, (0, -14, 0), 0.3, direction=[0, 1, 0], shape='disc'))
    B['wl_trail'] = P('wl_trail', burst(2, "math.random(0.4, 0.7)", "math.random(0.2, 0.8)", 1.2, 0.2, SOUL, 'flame', 4,
                                        0.3, (0, 1, 0), 1.0))
    B['wl_trail_smoke'] = P('wl_trail_smoke', burst(1, "math.random(1.2, 1.8)", 0.3, 1.0, 3.0, WITHER, 'smoke', None, 0.3,
                                                    (0, 1.2, 0), 1.0), 'particles_alpha')
    B['wl_beam_spark'] = P('wl_beam_spark', burst(3, "math.random(0.25, 0.5)", "math.random(2, 5)", 0.5, 0.05, HOT, 'star',
                                                  None, 1.2, (0, 3, 0), 2.0))
    B['wl_pool'] = P('wl_pool', flat(3.4, 3.0, 0.4, grad((0, "#0020C0C8"), (0.3, "#C040D8DC"), (1, "#00105A60")), 'glow'))
    # the legion: souls rising out of the floor where the dead climb up
    B['wl_rise'] = P('wl_rise', burst(10, "math.random(0.8, 1.4)", "math.random(2, 5)", 0.5, 0.1,
                                      grad((0, "#E0E8FFFF"), (0.5, "#9040C8D0"), (1, "#00106A70")), 'skull', None, 1.0,
                                      (0, 2, 0), 1.2, direction=[0, 1, 0], shape='disc', spin=False))
    # the chain of the damned: one stretched iron-and-gold piece per link run (lib.js segment)
    B['wl_chain'] = P('wl_chain', seg(0.1, grad((0, "#FFE8D070"), (1, "#C0B08A40")), 1.0, 'link'))
    B['wl_chain_spark'] = P('wl_chain_spark', burst(8, "math.random(0.3, 0.6)", "math.random(3, 7)", 0.25, 0.05, GOLD,
                                                    'star', None, 0.3, (0, -10, 0), 0.8))
    # the eclipse: black motes raining out of the dark disc, and the corona's pale light
    B['wl_eclipse_motes'] = P('wl_eclipse_motes', {
        "minecraft:emitter_rate_instant": {"num_particles": 14},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_disc": {"radius": 30, "plane_normal": "y", "direction": [0, -1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(2.0, 3.2)"},
        "minecraft:particle_initial_speed": "math.random(2, 5)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -2, 0]},
        "minecraft:particle_appearance_billboard": {"size": [0.35, 0.35], "facing_camera_mode": "rotate_xyz",
                                                    "uv": uv('flake')},
        "minecraft:particle_appearance_tinting": grad((0, "#00100C16"), (0.2, "#E0201828"), (1, "#00100C16"))},
        'particles_alpha')
    B['wl_corona'] = P('wl_corona', flat(20, 30, 1.0, grad((0, "#00A8FFF6"), (0.3, "#C060F0F0"), (1, "#00106A70"))))
    # stage III: soul motes and wither ash pouring off it
    B['wl_aura'] = P('wl_aura', {
        "minecraft:emitter_rate_instant": {"num_particles": 6},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 5.0, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(2.0, 3.4)"},
        "minecraft:particle_initial_speed": "math.random(0.2, 0.8)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [
            "math.sin(v.particle_age * 90 + v.particle_random_1 * 360) * 0.6", 1.2, "math.cos(v.particle_age * 80) * 0.6"],
            "linear_drag_coefficient": 0.9},
        "minecraft:particle_appearance_billboard": {"size": [f"0.2 * (1 - {AGE} * 0.5)", f"0.2 * (1 - {AGE} * 0.5)"],
                                                    "facing_camera_mode": "rotate_xyz", "uv": uv('ember')},
        "minecraft:particle_appearance_tinting": SOUL})
    return B


def sheet():
    """the 128 x 128 sprite sheet (white, tinted by every particle)"""
    import gen_pyrathrax
    im = np.asarray(gen_pyrathrax.particle_sheet(), dtype=np.float64).copy()

    def put(cx, cy, a8, k=4):
        n = a8.shape[0]
        big = np.kron(a8, np.ones((k, k)))
        o = (32 - n * k) // 2
        im[cy:cy + 32, cx:cx + 32] = 0
        im[cy + o:cy + o + n * k, cx + o:cx + o + n * k, :3] = 255
        im[cy + o:cy + o + n * k, cx + o:cx + o + n * k, 3] = np.clip(big, 0, 1) * 255
    link = np.zeros((8, 8))                     # a chain link seen from the side, repeating along the strip
    link[2:6, 0:3] = 1.0
    link[3:5, 1:2] = 0.0
    link[3:5, 3:8] = 0.8
    link[2:6, 5:8] = 1.0
    link[3:5, 6:7] = 0.0
    put(*CELLS['link'], link)
    sk = np.array([[0, 1, 1, 1, 1, 1, 1, 0],    # a small skull
                   [1, 1, 1, 1, 1, 1, 1, 1],
                   [1, 1, 1, 1, 1, 1, 1, 1],
                   [1, .2, .2, 1, 1, .2, .2, 1],
                   [1, .2, .2, 1, 1, .2, .2, 1],
                   [1, 1, 1, .4, .4, 1, 1, 1],
                   [0, 1, .5, 1, 1, .5, 1, 0],
                   [0, 1, 1, .5, .5, 1, 1, 0]], float)
    put(*CELLS['skull'], sk)
    return Image.fromarray(im.round().astype(np.uint8), 'RGBA')


def write(RP, particles):
    import json
    os.makedirs(f'{RP}/particles', exist_ok=True)
    for k, v in particles.items():
        with open(f'{RP}/particles/{NS}_{k}.json', 'w') as f:
            json.dump(v, f, indent=2)
    os.makedirs(f'{RP}/textures/particle', exist_ok=True)
    if not os.path.exists(f'{RP}/{TEX}.png'):
        sheet().save(f'{RP}/{TEX}.png')


if __name__ == '__main__':
    sheet().resize((512, 512), Image.NEAREST).save(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'preview', 'dev', 'wl_sheet.png'))
    print(len(realm_particles()), len(boss_particles()))
