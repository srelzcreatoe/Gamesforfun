"""Pack files for PYRATHRAX, THE CALDERA HYDRA (boss of the Ember Abyss).
build(BP, RP) writes every Pyrathrax file (via gen_kaiju), the breath-beam overlay, its own effect entity
(vorthanax:py_fx: magma bombs, meteors, lava pillars, shockwave rings and the lava wave, all made of
geometry) and its own particle sheet, and returns the shared entries the main builder merges:
{'lang', 'sounds', 'item_textures', 'terrain_textures'}.
The drops (ember_heart, ember_scale, ember_crystal, cinder_egg) are the add-on's existing items/blocks."""
import os, sys, json
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
import py_model, py_paint, py_anims
import gen_kaiju
from gen_kaiju import Kaiju, NS, W
from gen_cinderwake import AGE
from geo import Model, cube_local_corners, cube_matrix
from paint import rnd2, shade

KEY = 'pyrathrax'
BEAM_SEG = 24            # px per breath-beam segment (x 2.75 / 16 = 4.125 blocks)
BEAM_N = 14              # segments: the beam reaches 57.75 blocks from the maw
SCALE = py_anims.SCALE
PARTICLE_TEX = f'textures/particle/{NS}_py_fx'


# ===================================================================== HITBOXES
_M = py_model.build()


def _ctr(bone, mats=None):
    """bedrock px centre (x = the entity's left) of a bone's cubes (optionally only some materials)"""
    pts = []
    for c in _M.bones[bone].cubes:
        if mats and c.mat not in mats:
            continue
        lo, hi = cube_local_corners(c)
        CM = cube_matrix(c)
        for x in (lo[0], hi[0]):
            for y in (lo[1], hi[1]):
                for z in (lo[2], hi[2]):
                    pts.append((CM @ np.r_[x, y, z, 1.0])[:3])
    p = np.array(pts)
    c = (p.min(0) + p.max(0)) / 2
    return (round(float(-c[0]), 1), round(float(c[1]), 1), round(float(c[2]), 1))


def _parts():
    out = []
    # the three heads: centre (big, horned) and the two side heads; the magma throats are the weak spots
    out += [('head0', 'head0', _ctr('head0', {'skull'}), (3.6, 3.6), 1.4),
            ('snout0', 'head0', _ctr('head0', {'snout'}), (3.0, 2.4), 1.3),
            ('jaw0', 'jaw0', _ctr('jaw0', {'jaw'}), (2.4, 1.6), 1.3),
            ('throat0', 'head0', _ctr('head0', {'throat'}), (2.0, 2.0), 2.0)]
    for h in (1, 2):
        out += [(f'head{h}', f'head{h}', _ctr(f'head{h}', {'skull', 'snout'}), (3.0, 3.0), 1.4),
                (f'jaw{h}', f'jaw{h}', _ctr(f'jaw{h}', {'jaw'}), (2.0, 1.4), 1.3),
                (f'throat{h}', f'head{h}', _ctr(f'head{h}', {'throat'}), (2.0, 2.0), 2.0)]
    # necks: the base, the middle and the top segment of each
    for h in (0, 1, 2):
        for i, sz in ((0, (3.0, 3.0)), (2, (2.4, 2.4)), (4, (2.4, 2.4))):
            out.append((f'neck{h}_{i}', f'nk{h}_{i}', _ctr(f'nk{h}_{i}', {'hide'}), sz, 1.0))
    # the volcanic crown on its back: the open crater is soft and glowing; the basalt shell is armour
    out += [('crown', 'vent0', _ctr('vent0'), (3.0, 1.6), 1.6),
            ('chimney_l', 'vent1', _ctr('vent1'), (2.0, 2.4), 1.3),
            ('chimney_r', 'vent2', _ctr('vent2'), (2.0, 2.4), 1.3)]
    sx, sy, sz_ = 15, 50, 16
    out += [('shell_f', 'shell', (0, sy, -sz_), (4.4, 3.0), 0.5), ('shell_b', 'shell', (0, sy, sz_), (4.4, 3.0), 0.5),
            ('shell_l', 'shell', (sx, sy - 2, 0), (4.4, 3.0), 0.5), ('shell_r', 'shell', (-sx, sy - 2, 0), (4.4, 3.0), 0.5)]
    out += [('belly', 'body', (0, 22, 0), (5.0, 2.4), 1.2), ('chest', 'body', (0, 33, -36), (4.4, 3.0), 1.0),
            ('rump', 'body', (0, 31, 36), (4.4, 3.0), 0.9),
            ('flank_l', 'body', (28, 33, 0), (3.0, 3.0), 0.8), ('flank_r', 'body', (-28, 33, 0), (3.0, 3.0), 0.8)]
    for s, i in py_anims.LEGS:
        out.append((f'thigh_{s}{i}', f'thigh_{s}{i}', _ctr(f'thigh_{s}{i}'), (3.0, 3.0), 0.85))
        lc = _ctr(f'shin_{s}{i}')
        out.append((f'leg_{s}{i}', f'shin_{s}{i}', (lc[0], 8.0, lc[2]), (2.4, 2.4), 0.85))
    out += [('tail0', 'tail0', _ctr('tail0'), (2.4, 2.4), 0.9), ('tail2', 'tail2', _ctr('tail2'), (2.0, 2.0), 0.9)]
    return out


PARTS = _parts()
ANCHORS = [(f'mouth{h}', f'head{h}', f'mouth{h}') for h in (0, 1, 2)] + \
          [(f'aim{h}', f'head{h}', f'aim{h}') for h in (0, 1, 2)] + \
          [(f'eye{h}', f'head{h}', f'eye{h}') for h in (0, 1, 2)] + \
          [('crown', 'vent0', 'crown'), ('chim1', 'vent1', 'chim1'), ('chim2', 'vent2', 'chim2'),
           ('core', 'body', 'core'), ('chest', 'body', 'chest'), ('under', 'body', 'under'),
           ('tail_tip', 'tail2', 'tail_tip')] + \
          [(f'foot_{s}{i}', f'foot_{s}{i}', f'foot_{s}{i}') for s, i in py_anims.LEGS] + \
          [(f'c{h}2', f'nk{h}_2', f'c{h}2') for h in (0, 1, 2)] + \
          [('mouth', 'head0', 'mouth0')]      # kaiju_core plays the hurt sound at K.at("mouth"): the centre head's


# ===================================================================== GLOW OVERLAY
# vorthanax:charge 0-8 is how far the magma has climbed; vorthanax:heads picks which necks light (bits 1, 2, 4
# = centre, left, right) and >= 8 lights the volcanic crown and the shell cracks; vorthanax:beam is how many
# segments of the molten breath are drawn
CHG = f"q.property('{NS}:charge')"
HDS = f"q.property('{NS}:heads')"
BMS = f"q.property('{NS}:beam')"


def _bit(h):
    return f"math.mod(math.floor({HDS} / {1 << h}), 2) == 1"


def _leaves():
    L = []   # (leaf, bone, mats, molang, python visibility)
    for h in (0, 1, 2):
        for i in range(py_anims.NECK_N):
            L.append((f'g_nk{h}_{i}', f'nk{h}_{i}', {'vein'}, f"{_bit(h)} && {CHG} >= {i + 1}",
                      (lambda ch, hd, bm, h=h, i=i: (hd >> h) & 1 == 1 and ch >= i + 1)))
        L.append((f'g_head{h}', f'head{h}', {'eye', 'mouth', 'throat', 'nostril'}, f"{_bit(h)} && {CHG} >= 6",
                  (lambda ch, hd, bm, h=h: (hd >> h) & 1 == 1 and ch >= 6)))
        L.append((f'g_jaw{h}', f'jaw{h}', {'mouth'}, f"{_bit(h)} && {CHG} >= 7",
                  (lambda ch, hd, bm, h=h: (hd >> h) & 1 == 1 and ch >= 7)))
    for leaf, bone, mats, lvl in (('g_vent0', 'vent0', {'vent'}, 2), ('g_vent1', 'vent1', {'vent', 'crack'}, 4),
                                  ('g_vent2', 'vent2', {'vent', 'crack'}, 4), ('g_shell', 'shell', {'crack'}, 6),
                                  ('g_body', 'body', {'crack'}, 7)):
        L.append((leaf, bone, mats, f"{HDS} >= 8 && {CHG} >= {lvl}", (lambda ch, hd, bm, lvl=lvl: hd >= 8 and ch >= lvl)))
    for k in range(BEAM_N):
        L.append((f'g_beam{k}', 'beam0', {'beam_core', 'beam_ring', 'beam_bulb'}, f"{BMS} > {k}",
                  (lambda ch, hd, bm, k=k: bm > k)))
    return L


_LV = _leaves()
GLOW_LEAVES = [(leaf, bone, mats, expr) for leaf, bone, mats, expr, _ in _LV]
leaf_visibility = {leaf: fn for leaf, _, _, _, fn in _LV}


def glow_geometry(spec, M):
    """the glow overlay model: inflated copies of the glowing cubes (gen_kaiju.glow_model) plus the layered
    breath beam, built from geometry: per segment a white-hot core, four flame sheets around it with open
    corners and a spinning square fire ring; a fireball at the maw"""
    G = gen_kaiju.glow_model(spec, M)
    px, py_, pz = M.bones['beam0'].pivot
    for k in range(BEAM_N):
        b = G.bones[f'g_beam{k}']
        z1 = pz - BEAM_SEG * k
        z0 = z1 - BEAM_SEG
        b.box((px - 2, py_ - 2, z0), (4, 4, BEAM_SEG), 'beam_core', uvkey='bm_core')
        L = BEAM_SEG - 4
        b.box((px - 3, py_ + 3, z0 + 2), (6, 1, L), 'beam_ring', uvkey='bm_sh_h')
        b.box((px - 3, py_ - 4, z0 + 2), (6, 1, L), 'beam_ring', uvkey='bm_sh_h')
        b.box((px + 3, py_ - 3, z0 + 2), (1, 6, L), 'beam_ring', uvkey='bm_sh_v')
        b.box((px - 4, py_ - 3, z0 + 2), (1, 6, L), 'beam_ring', uvkey='bm_sh_v')
        r = 7 if k % 2 == 0 else 6
        zr = z1 - 3
        b.box((px - r, py_ + r - 2, zr), (2 * r, 2, 2), 'beam_bulb', uvkey=f'bm_rh{r}')
        b.box((px - r, py_ - r, zr), (2 * r, 2, 2), 'beam_bulb', uvkey=f'bm_rh{r}')
        b.box((px - r, py_ - r + 2, zr), (2, 2 * r - 4, 2), 'beam_bulb', uvkey=f'bm_rv{r}')
        b.box((px + r - 2, py_ - r + 2, zr), (2, 2 * r - 4, 2), 'beam_bulb', uvkey=f'bm_rv{r}')
        if k == 0:
            b.box((px - 5, py_ - 5, pz - 8), (10, 10, 8), 'beam_bulb', uvkey='bm_ball')
            b.box((px - 8, py_ - 2, pz - 6), (16, 4, 4), 'beam_bulb', uvkey='bm_flare_h')
            b.box((px - 2, py_ - 8, pz - 6), (4, 16, 4), 'beam_bulb', uvkey='bm_flare_v')
    G.pack(width=spec.glow.get('tex_w', 256))
    gtex = gen_kaiju.paint_glow_model(spec, G)
    return G, gtex


# ===================================================================== PARTICLES (own sheet, drawn here)
def _uv(cell, frames=None, fps=10):
    pos = {'glow': (0, 0), 'ring': (32, 0), 'star': (64, 0), 'smoke': (96, 0), 'flame': (0, 32), 'bar': (0, 64),
           'pixel': (32, 64), 'strip': (64, 64), 'flake': (96, 64), 'mote': (0, 96), 'ember': (32, 96),
           'crack': (64, 96), 'rock': (96, 96)}[cell]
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
                        "basic_render_parameters": {"material": material, "texture": PARTICLE_TEX}},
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
        c["minecraft:particle_initial_spin"] = {"rotation": "math.random(0, 360)", "rotation_rate": "math.random(-90, 90)"}
    if local:
        c["minecraft:emitter_local_space"] = {"position": True, "rotation": False}
    return c


def _flat(size0, size1, life, g, cell='ring'):
    return {"minecraft:emitter_rate_instant": {"num_particles": 1},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_point": {},
            "minecraft:particle_lifetime_expression": {"max_lifetime": life},
            "minecraft:particle_appearance_billboard": {
                "size": [f"{size0} + ({size1} - {size0}) * {AGE}", f"{size0} + ({size1} - {size0}) * {AGE}"],
                "facing_camera_mode": "emitter_transform_xz", "uv": _uv(cell)},
            "minecraft:particle_appearance_tinting": g}


FIRE = _grad((0, "#FFFFF6D2"), (0.18, "#FFFFD04A"), (0.45, "#F0FF8A1E"), (0.75, "#B0D8400C"), (1, "#00501004"))
HOT = _grad((0, "#FFFFFFF0"), (0.3, "#FFFFE070"), (0.7, "#E0FF8A1E"), (1, "#00C03008"))
SMOKE = _grad((0, "#D0463A34"), (0.35, "#C0322A26"), (1, "#001A1614"))
ASH = _grad((0, "#C0645650"), (1, "#003C3230"))
ROCK = _grad((0, "#FF3A2C26"), (0.8, "#FF241C18"), (1, "#00140E0C"))


def particles():
    P = {}
    # --- impact flares, shockwave rings, embers, sparks and smoke (every impact layers several of these)
    P['py_flare'] = _p('py_flare', _burst(1, 0.32, 0, 2.5, 10.0, HOT, 'glow', spin=False))
    P['py_flare_small'] = _p('py_flare_small', _burst(1, 0.22, 0, 1.2, 4.0, HOT, 'glow', spin=False))
    P['py_flash'] = _p('py_flash', _burst(1, 0.18, 0, 4.0, 1.0, _grad((0, "#FFFFFFFF"), (1, "#00FFD04A")), 'star',
                                         spin=False))
    P['py_ring'] = _p('py_ring', _flat(2, 16, 0.6, _grad((0, "#FFFFF0B0"), (0.35, "#E0FF9A2A"), (1, "#00C02808"))))
    P['py_ring_big'] = _p('py_ring_big', _flat(4, 46, 1.2, _grad((0, "#FFFFF0B0"), (0.3, "#E0FF8A1E"),
                                                                  (0.7, "#A0C02808"), (1, "#00500A02"))))
    P['py_embers'] = _p('py_embers', _burst(16, "math.random(0.9, 1.8)", "math.random(2, 7)", 0.32, 0.06, FIRE, 'ember',
                                            None, 1.0, (0, 2.5, 0), 1.2))
    P['py_sparks'] = _p('py_sparks', _burst(12, "math.random(0.4, 0.8)", "math.random(7, 13)", 0.3, 0.05, HOT, 'star',
                                            None, 0.4, (0, -16, 0), 0.6))
    P['py_smoke'] = _p('py_smoke', _burst(4, "math.random(1.6, 2.6)", "math.random(0.8, 2)", 1.8, 5.5, SMOKE, 'smoke',
                                          None, 1.0, (0, 1.8, 0), 1.4), 'particles_alpha')
    P['py_smoke_big'] = _p('py_smoke_big', _burst(10, "math.random(2.4, 3.8)", "math.random(2, 5)", 3.0, 10.0, SMOKE,
                                                  'smoke', None, 2.5, (0, 2.6, 0), 1.2), 'particles_alpha')
    P['py_debris'] = _p('py_debris', _burst(12, "math.random(0.8, 1.4)", "math.random(5, 10)", 0.5, 0.35, ROCK, 'rock',
                                            None, 1.0, (0, -22, 0), 0.4,
                                            direction=["math.random(-1, 1)", "math.random(1, 2.2)", "math.random(-1, 1)"],
                                            shape='disc'), 'particles_alpha')
    P['py_splash'] = _p('py_splash', _burst(16, "math.random(0.6, 1.1)", "math.random(5, 11)", 0.5, 0.2, FIRE, 'pixel',
                                            None, 0.6, (0, -20, 0), 0.4,
                                            direction=["math.random(-1, 1)", "math.random(1, 2.4)", "math.random(-1, 1)"]))
    P['py_dust'] = _p('py_dust', _burst(12, "math.random(0.8, 1.4)", "math.random(2, 5)", 1.0, 2.8, ASH, 'smoke', None,
                                        1.8, (0, 0.8, 0), 2.0, shape='disc'), 'particles_alpha')
    # --- charge-up: the glow climbs the necks (client side at the neck locators) and fire is sucked into the maw
    P['py_neck_glow'] = _p('py_neck_glow', _burst(1, 0.5, 0, 3.0, 1.2, _grad((0, "#E0FFC040"), (0.5, "#A0FF7A18"),
                                                                              (1, "#00C02808")), 'glow', spin=False,
                                                  local=True))
    P['py_charge_in'] = _p('py_charge_in', {
        "minecraft:emitter_rate_instant": {"num_particles": 7},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 5.0, "direction": "inwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.45},
        "minecraft:particle_initial_speed": 11.0,
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": {"size": [0.42, 0.42], "facing_camera_mode": "rotate_xyz", "uv": _uv('ember')},
        "minecraft:particle_appearance_tinting": _grad((0, "#00C03008"), (0.3, "#FFFF8A1E"), (1, "#FFFFF6D2"))})
    P['py_maw'] = _p('py_maw', {
        "minecraft:emitter_local_space": {"position": True, "rotation": False},
        "minecraft:emitter_rate_steady": {"spawn_rate": 16, "max_particles": 36},
        "minecraft:emitter_lifetime_once": {"active_time": 1.6},
        "minecraft:emitter_shape_sphere": {"radius": 1.0, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.55},
        "minecraft:particle_initial_speed": 1.2,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 2.5, 0]},
        "minecraft:particle_appearance_billboard": {"size": [f"1.0 - 0.6 * {AGE}", f"1.0 - 0.6 * {AGE}"],
                                                    "facing_camera_mode": "rotate_xyz", "uv": _uv('flame', 4)},
        "minecraft:particle_appearance_tinting": FIRE})
    P['py_flame_burst'] = _p('py_flame_burst', _burst(14, "math.random(0.3, 0.6)", "math.random(4, 9)", 1.2, 0.3, FIRE,
                                                      'flame', 4, 0.5, (0, 2, 0), 2.5))
    # --- the heat-shimmer roar: a pale ring blasting out, wavering heat flakes and embers
    P['py_heat'] = _p('py_heat', _burst(26, "math.random(0.5, 0.9)", "math.random(10, 17)", 1.4, 3.2,
                                        _grad((0, "#90FFF0C8"), (0.4, "#50FFB060"), (1, "#00FF6010")), 'flake', None,
                                        0.8, (0, 1, 0), 2.0))
    P['py_heat_ring'] = _p('py_heat_ring', _burst(1, 0.6, 0, 3.0, 30.0, _grad((0, "#C0FFF0C8"), (0.5, "#60FFA040"),
                                                                                (1, "#00FF6010")), 'ring', spin=False))
    # --- ground: cracks that race out, warning circles, burning ground left by the breath
    P['py_crack'] = _p('py_crack', {
        "minecraft:emitter_rate_instant": {"num_particles": 3},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_disc": {"radius": 1.6, "plane_normal": "y", "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.7, 1.2)"},
        "minecraft:particle_initial_speed": "math.random(0.5, 2)",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 1.0},
        "minecraft:particle_appearance_billboard": {
            "size": [f"0.4 + 0.2 * v.particle_random_1", f"(1.4 + 2.2 * v.particle_random_2) * (1 - {AGE} * 0.6)"],
            "facing_camera_mode": "lookat_y", "uv": _uv('crack')},
        "minecraft:particle_appearance_tinting": _grad((0, "#FFFFE070"), (0.4, "#E0FF7A18"), (1, "#00801804"))})
    P['py_warn'] = _p('py_warn', _flat(3.4, 4.6, 0.4, _grad((0, "#00FF6010"), (0.3, "#E0FF8A1E"), (1, "#00FFB040"))))
    P['py_warn_big'] = _p('py_warn_big', _flat(6.5, 8.0, 0.45, _grad((0, "#00FF6010"), (0.3, "#F0FF7A18"),
                                                                       (1, "#00FFB040"))))
    P['py_pool'] = _p('py_pool', _flat(3.4, 3.0, 0.4, _grad((0, "#00FF6010"), (0.3, "#C0FF7A18"), (1, "#00C02808")), 'glow'))
    P['py_pool_flame'] = _p('py_pool_flame', _burst(3, "math.random(0.5, 0.9)", "math.random(0.5, 1.5)", 0.9, 0.2, FIRE,
                                                    'flame', 4, 1.6, (0, 2, 0), 1.0, direction=[0, 1, 0], shape='disc'))
    # --- geysers / the crown eruption / bombs / meteors
    P['py_column'] = _p('py_column', _burst(12, "math.random(0.8, 1.4)", "math.random(10, 19)", 1.3, 0.4, FIRE, 'glow',
                                            None, 0.9, (0, -14, 0), 0.3, direction=[0, 1, 0], shape='disc'))
    P['py_trail'] = _p('py_trail', _burst(2, "math.random(0.4, 0.7)", "math.random(0.2, 0.8)", 1.4, 0.2, FIRE, 'flame',
                                          4, 0.3, (0, 1, 0), 1.0))
    P['py_trail_smoke'] = _p('py_trail_smoke', _burst(1, "math.random(1.2, 1.8)", 0.3, 1.2, 3.6, SMOKE, 'smoke', None, 0.3,
                                                      (0, 1.2, 0), 1.0), 'particles_alpha')
    P['py_beam_spark'] = _p('py_beam_spark', _burst(3, "math.random(0.25, 0.5)", "math.random(2, 5)", 0.5, 0.05, HOT,
                                                    'star', None, 1.2, (0, 3, 0), 2.0))
    # --- stage III: cinders drifting off it
    P['py_cinders'] = _p('py_cinders', {
        "minecraft:emitter_rate_instant": {"num_particles": 6},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 7.0, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(2.0, 3.4)"},
        "minecraft:particle_initial_speed": "math.random(0.2, 0.8)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": ["math.sin(v.particle_age * 90 + v.particle_random_1 * 360) * 0.6",
                                                                      1.2, "math.cos(v.particle_age * 80) * 0.6"],
                                              "linear_drag_coefficient": 0.9},
        "minecraft:particle_appearance_billboard": {"size": [f"0.2 * (1 - {AGE} * 0.5)", f"0.2 * (1 - {AGE} * 0.5)"],
                                                    "facing_camera_mode": "rotate_xyz", "uv": _uv('ember')},
        "minecraft:particle_appearance_tinting": FIRE})
    return P


def particle_sheet():
    """128x128, 32 px cells drawn as crisp 8x8 (or 16x16) pixel sprites, white so the particles tint them"""
    im = np.zeros((128, 128, 4), np.float64)

    def put(cx, cy, a8, k=4):
        n = a8.shape[0]
        big = np.kron(a8, np.ones((k, k)))
        o = (32 - n * k) // 2
        im[cy + o:cy + o + n * k, cx + o:cx + o + n * k, :3] = 255
        im[cy + o:cy + o + n * k, cx + o:cx + o + n * k, 3] = np.clip(big, 0, 1) * 255

    yy, xx = np.mgrid[0:8, 0:8] + 0.5
    d = np.hypot(xx - 4, yy - 4)
    put(0, 0, np.select([d < 1.6, d < 2.6, d < 3.6], [1.0, 0.7, 0.35], 0))                     # glow
    y16, x16 = np.mgrid[0:16, 0:16] + 0.5
    d16 = np.hypot(x16 - 8, y16 - 8)
    put(32, 0, ((d16 > 5.6) & (d16 < 7.6)).astype(float) * np.where(d16 > 6.6, 1.0, 0.75), 2)   # ring
    star = np.zeros((8, 8))
    star[3:5, :] = 0.7
    star[:, 3:5] = 0.7
    star[3:5, 3:5] = 1.0
    star[2:6, 2:6] = np.maximum(star[2:6, 2:6], 0.35)
    put(64, 0, star)                                                                            # star
    rng = np.random.default_rng(7)
    smoke = np.select([d < 2.2, d < 3.4, d < 3.9], [1.0, 0.85, 0.5], 0) * (0.75 + 0.25 * (rng.random((8, 8)) > 0.4))
    put(96, 0, smoke)                                                                           # smoke
    for f in range(4):                                                                          # flame (4 frames)
        fl = np.zeros((8, 8))
        w = [3.2, 3.0, 2.6, 2.0, 1.4, 0.9, 0.5, 0.2][::-1]
        sway = [0, 0.4, -0.3, 0.5][f]
        for y in range(8):
            cxx = 4 + sway * (7 - y) / 7
            for x in range(8):
                if abs(x + 0.5 - cxx) < w[y] * (1 - 0.18 * f):
                    fl[y, x] = 1.0 if abs(x + 0.5 - cxx) < w[y] * 0.45 else 0.7
        put(f * 32, 32, fl)
    bar = np.zeros((8, 8))
    bar[:, 3:5] = 1.0
    bar[:, 2] = bar[:, 5] = 0.4
    put(0, 64, bar)                                                                             # bar
    px = np.zeros((8, 8))
    px[2:6, 2:6] = 0.6
    px[3:5, 3:5] = 1.0
    put(32, 64, px)                                                                             # pixel
    strip = np.zeros((8, 8))
    strip[2:6, :] = 0.6
    strip[3:5, :] = 1.0
    put(64, 64, strip)                                                                          # strip
    put(96, 64, (np.abs(xx - 4) + np.abs(yy - 4) < 3.2).astype(float))                          # flake
    mote = np.zeros((8, 8))
    mote[3:5, 3:5] = 1.0
    mote[2, 3:5] = mote[5, 3:5] = mote[3:5, 2] = mote[3:5, 5] = 0.45
    put(0, 96, mote)                                                                            # mote
    em = np.zeros((8, 8))
    em[3:5, 3:5] = 1.0
    em[2:6, 2:6] = np.maximum(em[2:6, 2:6], 0.3)
    put(32, 96, em)                                                                             # ember
    ck = np.zeros((8, 8))
    for y, x in ((0, 4), (1, 4), (2, 3), (3, 3), (4, 4), (5, 4), (6, 3), (7, 3)):
        ck[y, x] = 1.0
        ck[y, x + (1 if y % 2 else -1)] = 0.5
    put(64, 96, ck)                                                                             # crack
    rk = np.zeros((8, 8))
    rk[2:6, 2:6] = 1.0
    rk[2, 2] = rk[5, 5] = 0.0
    put(96, 96, rk)                                                                             # rock
    return Image.fromarray(im.round().astype(np.uint8), 'RGBA')


# ===================================================================== THE EFFECT ENTITY (geometry fx)
FX_ID = f'{NS}:py_fx'
FX_KINDS = {'bomb': 1, 'meteor': 2, 'pillar': 3, 'ring': 4, 'wave': 5, 'flare': 6}
WAVE_SEGS = 24
WAVE_R0 = 3.0          # blocks at spawn
WAVE_SPEED = 20.0      # blocks per second (the script's hazard ring grows 1 block per tick)
WAVE_LIFE = 1.9        # s


def fx_model():
    M = Model(f'geometry.{NS}.py_fx')
    M.bone('root', None, (0, 0, 0))
    # magma bomb: a molten core in a broken crust, spinning
    b = M.bone('bomb', 'root', (0, 8, 0))
    b.box((-4, 4, -4), (8, 8, 8), 'core', uvkey='core8')
    for i, (o, s) in enumerate([((-5, 6, -3), (2, 5, 6)), ((3, 5, -2), (2, 5, 5)), ((-3, 11, -3), (6, 2, 5)),
                                ((-2, 3, -5), (5, 4, 2)), ((-3, 5, 3), (5, 5, 2))]):
        b.box(o, s, 'crust', uvkey=f'bc{i}')
    # meteor: a big burning rock with a fire tail streaming up behind it
    m = M.bone('meteor', 'root', (0, 12, 0))
    m.box((-7, 5, -7), (14, 14, 14), 'crust', uvkey='mrock')
    m.box((-5, 7, -8), (10, 10, 1), 'core', uvkey='mface')
    m.box((-8, 7, -5), (1, 10, 10), 'core', uvkey='mside')
    t = M.bone('meteor_tail', 'meteor', (0, 12, 0))
    for i, (w, h, y) in enumerate([(10, 12, 19), (7, 14, 31), (4, 12, 45)]):
        t.box((-w / 2, y, -w / 2), (w, h, w), 'fire' if i else 'core', uvkey=f'mt{i}')
    # lava pillar: a molten column with crusted bands, a white-hot core and a crown of splashes
    p = M.bone('pillar', 'root', (0, 0, 0))
    p.box((-8, 0, -8), (16, 64, 16), 'fire', uvkey='pcol')
    p.box((-5, 0, -5), (10, 70, 10), 'core', uvkey='pcore')
    for i, y in enumerate((10, 30, 50)):
        p.box((-10, y, -10), (20, 3, 20), 'crust', uvkey='pband')
    for i, (x, z) in enumerate(((-12, 0), (12, 0), (0, -12), (0, 12))):
        p.box((x - 2, 62, z - 2), (4, 6, 4), 'fire', uvkey='psp')
    # shockwave ring: sixteen glowing bars laid in a circle on the ground (scaled out by its animation)
    r = M.bone('ring', 'root', (0, 0, 0))
    for k in range(16):
        a = k / 16 * 2 * np.pi
        cx, cz = np.sin(a) * 16, np.cos(a) * 16
        r.box((cx - 3, 0, cz - 1), (6, 2, 2), 'fire', rot=(0, np.degrees(a), 0), pivot=(cx, 1, cz), uvkey='rbar')
    # impact flare: a white-hot star burst of crossed slabs
    f = M.bone('flare', 'root', (0, 8, 0))
    f.box((-12, 6, -2), (24, 4, 4), 'core', uvkey='fl_x')
    f.box((-2, 6, -12), (4, 4, 24), 'core', uvkey='fl_z')
    f.box((-2, -4, -2), (4, 24, 4), 'core', uvkey='fl_y')
    f.box((-5, 3, -5), (10, 10, 10), 'fire', uvkey='fl_c')
    # the lava wave: a ring of molten wall segments, each pushed out along its own spoke by the animation
    M.bone('wave', 'root', (0, 0, 0))
    for k in range(WAVE_SEGS):
        a = 360.0 * k / WAVE_SEGS
        M.bone(f'wspoke{k}', 'wave', (0, 0, 0), (0, a, 0))
        s = M.bone(f'wseg{k}', f'wspoke{k}', (0, 0, 0))
        s.box((-4, 0, -2), (8, 22, 4), 'fire', uvkey='wseg')
        s.box((-4, 22, -1), (8, 6, 3), 'core', uvkey='wcrest')
        s.box((-4, 0, -3), (8, 6, 1), 'crust', uvkey='wfoot')
    M.pack(width=256)
    return M


def fx_paint(M):
    img = np.zeros((M.tex_h, M.tex_w, 4))
    from geo import face_texel_points, FACES
    done = set()
    for c in M.cubes():
        key = c.uvkey if c.uvkey is not None else id(c)
        if key in done:
            continue
        done.add(key)
        for fname in FACES:
            r = face_texel_points(c, fname)
            if r is None:
                continue
            (fx, fy, fw, fh), Pp, n3, s, t = r
            jj, ii = np.mgrid[0:fh, 0:fw]
            rr = rnd2(np.asarray(ii, np.int64), np.asarray(jj, np.int64), hash(key) % 97 + 3)
            out = np.zeros((fh, fw, 4))
            pal = py_paint.PAL['magma']
            if c.mat == 'core':
                idx = 8.4 + np.round(rr * 1.4 - 0.7)
                out[..., :3] = shade(pal, idx)
                out[..., 3] = 0
            elif c.mat == 'fire':
                band = (jj + (ii // 2)) % 4
                idx = 5.6 + np.round(rr * 2 - 1) + np.where(band == 0, 1.2, 0) - (jj > fh * 0.8) * 1.0
                out[..., :3] = shade(pal, idx)
                out[..., 3] = 30
            else:   # crust: dark basalt with glowing seams
                seam = (rr > 0.8) | ((ii + jj * 3) % 7 == 0)
                rock = shade(py_paint.PAL['basalt'], 2 + np.round(rr * 2))
                lava = shade(pal, 5.5 + np.round(rr))
                out[..., :3] = np.where(seam[..., None], lava, rock)
                out[..., 3] = np.where(seam, 60, 255)
            img[fy:fy + fh, fx:fx + fw] = out
    return Image.fromarray(np.clip(img, 0, 255).round().astype(np.uint8), 'RGBA')


def fx_anims():
    LT = 'q.life_time'
    A = {}
    A['bomb'] = {'loop': True, 'bones': {
        'bomb': {'rotation': [f'{LT}*540', f'{LT}*320', 0],
                 'scale': f'1+math.sin({LT}*1400)*0.06'}}}
    A['meteor'] = {'loop': True, 'bones': {
        'meteor': {'rotation': [f'{LT}*200', f'{LT}*90', 0]},
        'meteor_tail': {'rotation': [f'-{LT}*200', f'-{LT}*90', 0],
                        'scale': [f'1+math.sin({LT}*1800)*0.15', f'1+math.sin({LT}*1300)*0.2', f'1+math.sin({LT}*1800)*0.15']}}}
    # the pillar shoots up in 0.15 s, boils for a second, then sinks back into the ground
    A['pillar'] = {'loop': True, 'bones': {
        'pillar': {'scale': [f'1+math.sin({LT}*1500)*0.07',
                             f'math.clamp({LT}/0.15,0,1)*(1-math.clamp(({LT}-1.2)/0.35,0,1))+math.sin({LT}*900)*0.04',
                             f'1+math.sin({LT}*1500+90)*0.07'],
                   'rotation': [0, f'{LT}*120', 0]}}}
    A['ring'] = {'loop': True, 'bones': {
        'ring': {'scale': [f'1+{LT}*22', f'math.max(0,1-{LT}*1.6)', f'1+{LT}*22']}}}
    A['flare'] = {'loop': True, 'bones': {
        'flare': {'scale': f'math.max(0.01,math.sin(math.min({LT}/0.45,1)*180))*(1+{LT}*2)',
                  'rotation': [0, f'{LT}*360', 0]}}}
    r_px = f'({WAVE_R0}+{LT}*{WAVE_SPEED})*16'
    w_scale = f'(({WAVE_R0}+{LT}*{WAVE_SPEED})*6.2832/{WAVE_SEGS})*16/8+0.4'
    h_scale = f'math.clamp({LT}/0.25,0,1)*(1-math.clamp(({LT}-{WAVE_LIFE - 0.4})/0.4,0,1))*(1+math.sin({LT}*900)*0.08)'
    wb = {f'wseg{k}': {'position': [0, 0, r_px], 'scale': [w_scale, h_scale, 1]} for k in range(WAVE_SEGS)}
    A['wave'] = {'loop': True, 'bones': wb}
    return {"format_version": "1.8.0",
            "animations": {f'animation.{NS}.py_fx.{k}': v for k, v in A.items()}}


def fx_entities():
    kinds = FX_KINDS
    P_FX = f'{NS}:fx'
    rp = {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": FX_ID,
        "materials": {"default": "entity_emissive_alpha"},
        "textures": {"default": f"textures/entity/{NS}/py_fx"},
        "geometry": {"default": f"geometry.{NS}.py_fx"},
        "scripts": {"animate": [{k: f"q.property('{P_FX}') == {v}"} for k, v in kinds.items()]},
        "animations": {k: f"animation.{NS}.py_fx.{k}" for k in kinds},
        "render_controllers": [f"controller.render.{NS}.py_fx"],
        "enable_attachables": False}}}
    vis = [{"*": "false"}] + [{k: f"q.property('{P_FX}') == {v}"} for k, v in kinds.items()]
    vis += [{f'wspoke{k}': f"q.property('{P_FX}') == {kinds['wave']}"} for k in range(WAVE_SEGS)]
    vis += [{f'wseg{k}': f"q.property('{P_FX}') == {kinds['wave']}"} for k in range(WAVE_SEGS)]
    vis += [{'meteor_tail': f"q.property('{P_FX}') == {kinds['meteor']}"}, {'root': "true"}]
    rc = {"format_version": "1.10.0", "render_controllers": {f"controller.render.{NS}.py_fx": {
        "geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"],
        "ignore_lighting": True, "part_visibility": vis}}}
    bp = {"format_version": "1.21.100", "minecraft:entity": {
        "description": {"identifier": FX_ID, "is_spawnable": False, "is_summonable": True,
                        "properties": {P_FX: {"type": "int", "range": [0, 7], "default": 0, "client_sync": True}}},
        "component_groups": {f"{NS}:despawn": {"minecraft:instant_despawn": {}}},
        "components": {
            "minecraft:type_family": {"family": ["vorthanax_fx", "inanimate"]},
            "minecraft:health": {"value": 1, "max": 1},
            "minecraft:collision_box": {"width": 0.1, "height": 0.1},
            "minecraft:physics": {"has_gravity": False, "has_collision": False},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:fire_immune": {},
            "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_air": True, "breathes_water": True,
                                     "breathes_lava": True},
            "minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]},
            "minecraft:experience_reward": {"on_death": "0"},
        },
        "events": {f"{NS}:despawn": {"add": {"component_groups": [f"{NS}:despawn"]}}}}}
    return rp, rc, bp


# ===================================================================== SOUNDS + TEXT
def sounds():
    def cs(files, vol=1.0, maxd=192.0, mind=32.0, cat="hostile", pitch=1.0):
        return {"category": cat, "max_distance": maxd, "min_distance": mind,
                "sounds": [{"name": f"sounds/vorthanax/{f}", "volume": vol, "pitch": pitch} for f in files]}
    return {
        f"{NS}.py.roar": cs(["py_roar"], 1.0, 256.0, 48.0),
        f"{NS}.py.growl": cs(["py_growl"], 1.0, 128.0, 24.0),
        f"{NS}.py.hurt": cs(["py_hurt"], 1.0, 96.0, 16.0),
        f"{NS}.py.death": cs(["py_death"], 1.0, 256.0, 64.0),
        f"{NS}.py.charge": cs(["py_charge"], 1.0, 160.0, 32.0),
        f"{NS}.py.breath_loop": cs(["py_breath_loop"], 0.9, 160.0, 32.0),
        f"{NS}.py.spit": cs(["py_spit"], 1.0, 128.0, 24.0),
        f"{NS}.py.impact": cs(["py_impact"], 1.0, 160.0, 24.0),
        f"{NS}.py.geyser": cs(["py_geyser"], 1.0, 160.0, 24.0),
        f"{NS}.py.step": cs(["py_step"], 0.8, 96.0, 16.0),
        f"{NS}.py.burrow": cs(["py_burrow"], 1.0, 160.0, 32.0),
        f"{NS}.py.emerge": cs(["py_emerge"], 1.0, 256.0, 48.0),
    }


LANG = {
    f"entity.{NS}:{KEY}.name": "§6Pyrathrax, the Caldera Hydra",
    f"item.spawn_egg.entity.{NS}:{KEY}.name": "Spawn Pyrathrax (Caldera Hydra)",
    f"entity.{NS}:{KEY}_part.name": "Pyrathrax",
    f"entity.{NS}:{KEY}_corpse.name": "Cooling Pyrathrax",
    f"entity.{FX_ID}.name": "Magma",
}


# ===================================================================== SPEC + BUILD
def spec():
    k = Kaiju()
    k.key = KEY
    k.js_name = 'PYRATHRAX_DATA'
    k.scale = SCALE
    k.max_hp = 3200
    k.collision = (3.0, 6.0)
    k.families = ['vorthanax', 'kaiju', 'pyrathrax', 'boss', 'mob']
    k.egg = ('#1c100c', '#ff7a1e')
    k.parts = PARTS
    k.anchors = ANCHORS
    k.glow = {'leaves': GLOW_LEAVES, 'paint': py_paint.glow_paint, 'inflate': 0.2, 'tex_w': 256}
    k.vis = (160, 72, (0, 16, 0))
    k.extra_props = {f"{NS}:charge": {"type": "int", "range": [0, 8], "default": 0, "client_sync": True},
                     f"{NS}:heads": {"type": "int", "range": [0, 15], "default": 0, "client_sync": True},
                     f"{NS}:beam": {"type": "int", "range": [0, BEAM_N], "default": 0, "client_sync": True}}
    k.client_particles = {"step_dust": f"{NS}:py_dust", "neck_glow": f"{NS}:py_neck_glow", "maw": f"{NS}:py_maw",
                          "heat": f"{NS}:py_heat", "charge_in": f"{NS}:py_charge_in", "embers": f"{NS}:py_embers",
                          "flame_burst": f"{NS}:py_flame_burst"}
    k.client_sounds = {"step": f"{NS}.py.step"}
    A = py_anims
    tri_a = [f'foot_{s}{i}' for s, i in py_anims.LEGS if (s, i) in py_anims.TRIPOD_A]
    tri_b = [f'foot_{s}{i}' for s, i in py_anims.LEGS if (s, i) not in py_anims.TRIPOD_A]
    half = f"{A.WALK_LEN / 2 + 0.02:.2f}"
    fx_sweep = {f"{0.2 + i * (A.SWEEP_CHARGE - 0.6) / 5:.2f}": {"effect": "neck_glow", "locator": f"c0{i}"} for i in range(5)}
    fx_sweep.update({"1.40": {"effect": "charge_in", "locator": "mouth0"}, "1.80": {"effect": "charge_in", "locator": "mouth0"},
                     "2.10": [{"effect": "charge_in", "locator": "mouth0"}, {"effect": "maw", "locator": "mouth0"}]})
    fx_volley = {}
    for h, f in A.VOLLEY_AT.items():
        for i in range(5):
            fx_volley[f"{f - A.VOLLEY_CHARGE + i * (A.VOLLEY_CHARGE - 0.15) / 5:.2f}"] = {"effect": "neck_glow",
                                                                                           "locator": f"c{h}{i}"}
        fx_volley[f"{f:.2f}"] = {"effect": "flame_burst", "locator": f"mouth{h}"}
    k.anim_fx = {
        'walk': {"sound_effects": {"0.02": {"effect": "step"}, half: {"effect": "step"}},
                 "particle_effects": {"0.02": [{"effect": "step_dust", "locator": f} for f in tri_a],
                                      half: [{"effect": "step_dust", "locator": f} for f in tri_b]}},
        'roar': {"particle_effects": {"0.60": [{"effect": "heat", "locator": f"mouth{h}"} for h in (0, 1, 2)] +
                                      [{"effect": "maw", "locator": f"mouth{h}"} for h in (0, 1, 2)]}},
        'sweep': {"particle_effects": fx_sweep},
        'volley': {"particle_effects": fx_volley},
        'geysers': {"particle_effects": {f"{A.GEYSER_SLAM:.2f}": [{"effect": "step_dust", "locator": "foot_l0"},
                                                                  {"effect": "step_dust", "locator": "foot_r0"}]}},
        'wave': {"particle_effects": {f"{A.WAVE_SLAM:.2f}": [{"effect": "step_dust", "locator": "foot_l0"},
                                                             {"effect": "step_dust", "locator": "foot_r0"},
                                                             {"effect": "embers", "locator": "chest"}]}},
        'meteor': {"particle_effects": {f"{t:.2f}": {"effect": "embers", "locator": "crown"} for t in A.METEOR_AT}},
        'emerge': {"particle_effects": {f"{A.EMERGE_ROAR:.2f}": [{"effect": "maw", "locator": f"mouth{h}"} for h in (0, 1, 2)]}},
    }
    k.lang = LANG
    k.sounds = sounds()
    k.particles = particles()
    k.walk_avg = {'idle': (4.0, 4), 'walk': (A.WALK_LEN, 8)}
    k.corpse_fade = True          # the corpse's magma cools (pyrathrax.js deathTick drops charge to 0)
    k.corpse_still = True
    return k


def sim_heights():
    """the Caldera tiles' column heights for the headless sims (lava, chains and lanterns are not ground)"""
    import py_world
    path = os.path.join(P.ROOT, 'out', 'sim_heights.json')
    data = {}
    if os.path.exists(path):
        with open(path) as f:
            data = json.load(f)
    SOFT = ('air', 'lava', 'chain', 'lantern', 'fire', 'torch', 'fence', 'pane', 'iron_bars', 'campfire')
    for name, G in py_world.tiles().items():
        sx, sy, sz = G.size
        h = [[0] * sz for _ in range(sx)]
        for (x, y, z), b in G.b.items():
            if any(t in b for t in SOFT):
                continue
            if y + 1 > h[x][z]:
                h[x][z] = y + 1
        data[name] = h
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w') as f:
        json.dump(data, f, separators=(',', ':'))


def build(BP, RP):
    S = spec()
    M = py_model.build()
    M.pack()
    tex = py_paint.paint_model(M, (1, 2, 3))
    tex['dead'] = py_paint.dead_texture(tex[3])
    A = py_anims.build_all(M)
    out = gen_kaiju.write(S, BP, RP, M, tex, A, py_anims.MODES, py_anims.ACTIONS)
    # the glow overlay again, now with the breath beam's geometry in it
    G, gtex = glow_geometry(S, M)
    W(f'{RP}/models/entity/{NS}_{KEY}_glow.geo.json', G.to_json(vis_w=S.vis[0], vis_h=S.vis[1], vis_off=S.vis[2]))
    gtex.save(f'{RP}/textures/entity/{NS}/{KEY}_glow.png')
    # the effect entity
    FM = fx_model()
    W(f'{RP}/models/entity/{NS}_py_fx.geo.json', FM.to_json(vis_w=96, vis_h=24, vis_off=(0, 4, 0)))
    fx_paint(FM).save(f'{RP}/textures/entity/{NS}/py_fx.png')
    W(f'{RP}/animations/{NS}_py_fx.animation.json', fx_anims())
    rp, rc, bp = fx_entities()
    W(f'{RP}/entity/{NS}_py_fx.entity.json', rp)
    W(f'{RP}/render_controllers/{NS}_py_fx.render_controllers.json', rc)
    W(f'{BP}/entities/{NS}_py_fx.json', bp)
    os.makedirs(f'{RP}/textures/particle', exist_ok=True)
    particle_sheet().save(f'{RP}/{PARTICLE_TEX}.png')
    sim_heights()
    return {'lang': out['lang'], 'sounds': out['sounds'], 'item_textures': {}, 'terrain_textures': {}}


if __name__ == '__main__':
    import tempfile
    o = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()
    r = build(f'{o}/BP', f'{o}/RP')
    print(o, {k: len(v) for k, v in r.items()})
