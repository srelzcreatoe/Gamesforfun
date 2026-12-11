"""Pack files for THE WITHER LORD, guardian of the Soulspire Expanse (the final boss).

build(BP, RP) writes every Wither Lord file through gen_kaiju (boss, hitbox parts, corpse, the baked pose table) plus:
  * the dormant look: a fourth skin (p0, the soul fire out) worn while it sits on its throne waiting (phase 0);
  * vorthanax:wl_fx - its geometry effects (flaming skulls, slam rings, soul-fire pillars, flares, the eclipse disc
    and the rune sigils of the legion and the mist), and vorthanax:wl_beam - the soul-fire beam (a real model: an
    emissive core in additive sleeves, stretched by properties like Vorthanax's void beam);
  * its particles (soul_fx.py), sounds and the locator-bar head;
  * the spoils: Dread Plate, the Hollow Crown that calls it back, and the four-piece Wither Lord armour
    (wl_gear_models.py: models, atlas, attachables, items, recipes) with their icons (wl_icons.py).
Returns {'lang', 'sounds', 'item_textures', 'terrain_textures'}."""
import os, sys, json
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_kaiju
from gen_kaiju import Kaiju, NS, W
import wl_model, wl_anims, wl_paint, wl_gear_models, wl_icons, soul_fx
from geo import Model

KEY = 'witherlord'
SCALE = wl_anims.SCALE


# ===================================================================== THE EFFECT ENTITY (geometry fx)
FX_ID = f'{NS}:wl_fx'
FX_KINDS = {'skull': 1, 'ring': 2, 'pillar': 3, 'flare': 4, 'eclipse': 5, 'sigil': 6}


def fx_model():
    M = Model(f'geometry.{NS}.wl_fx')
    M.bone('root', None, (0, 0, 0))
    # a flaming wither skull: black bone, soul-fire eyes, a streaming soul-fire tail (it flies face first, -z)
    s = M.bone('skull', 'root', (0, 8, 0))
    s.box((-4, 5, -4), (8, 7, 8), 'blackbone', uvkey='sk_head')
    s.box((-3.5, 3, -4), (7, 2, 6), 'blackbone', uvkey='sk_jaw')
    s.box((-3, 7, -4.5), (2, 2, 1), 'eye', uvkey='sk_eye')
    s.box((1, 7, -4.5), (2, 2, 1), 'eye', uvkey='sk_eye')
    s.box((-0.5, 5.5, -4.5), (1, 1, 1), 'void', uvkey='sk_nose')
    s.box((-4.5, 10, -2), (9, 1, 5), 'gild', uvkey='sk_band')
    t = M.bone('skull_tail', 'skull', (0, 8, 4))
    for i, (w, z, d) in enumerate([(6, 4, 4), (4, 8, 4), (2, 12, 4)]):
        t.box((-w / 2, 8 - w / 2, z), (w, w, d), 'soul', uvkey=f'sk_t{i}')
    # the slam's shockwave: sixteen soul-fire bars laid in a circle (scaled out by its animation)
    r = M.bone('ring', 'root', (0, 0, 0))
    for k in range(16):
        a = k / 16 * 2 * np.pi
        cx, cz = np.sin(a) * 16, np.cos(a) * 16
        r.box((cx - 3, 0, cz - 1), (6, 2, 2), 'soul', rot=(0, np.degrees(a), 0), pivot=(cx, 1, cz), uvkey='rbar')
    # a soul-fire pillar: a pale column inside a teal sheath, bound by iron bands, a crown of flames on top
    p = M.bone('pillar', 'root', (0, 0, 0))
    p.box((-7, 0, -7), (14, 64, 14), 'soul', uvkey='pcol')
    p.box((-4, 0, -4), (8, 70, 8), 'eye', uvkey='pcore')
    for i, y in enumerate((12, 34)):
        p.box((-8, y, -8), (16, 2, 16), 'iron', uvkey='pband')
    for x, z in ((-10, 0), (10, 0), (0, -10), (0, 10)):
        p.box((x - 2, 60, z - 2), (4, 6, 4), 'soul', uvkey='psp')
    # an impact flare: crossed white-hot slabs
    f = M.bone('flare', 'root', (0, 8, 0))
    f.box((-12, 6, -2), (24, 4, 4), 'eye', uvkey='fl_x')
    f.box((-2, 6, -12), (4, 4, 24), 'eye', uvkey='fl_z')
    f.box((-2, -4, -2), (4, 24, 4), 'eye', uvkey='fl_y')
    f.box((-5, 3, -5), (10, 10, 10), 'soul', uvkey='fl_c')
    # the eclipse: a black disc ringed by a pale corona (hung high over the hall, scaled up by its animation)
    e = M.bone('eclipse', 'root', (0, 0, 0))
    e.box((-12, 0, -12), (24, 1, 24), 'void', uvkey='ec_disc')
    e.box((-16, 0.2, -8), (32, 0.6, 16), 'void', uvkey='ec_disc2')
    e.box((-8, 0.2, -16), (16, 0.6, 32), 'void', uvkey='ec_disc3')
    M.bone('corona', 'eclipse', (0, 0, 0))
    for k in range(20):
        a = k / 20 * 2 * np.pi
        cx, cz = np.sin(a) * 19, np.cos(a) * 19
        M.bones['corona'].box((cx - 3, 0, cz - 0.5), (6, 1, 1 + (k % 2) * 2), 'eye', rot=(0, np.degrees(a), 0),
                              pivot=(cx, 0.5, cz), uvkey='ec_ray')
    # a rune sigil on the floor (where the dead rise, where the mist will pool)
    g = M.bone('sigil', 'root', (0, 0, 0))
    for k in range(12):
        a = k / 12 * 2 * np.pi
        cx, cz = np.sin(a) * 20, np.cos(a) * 20
        g.box((cx - 5, 0.1, cz - 0.5), (10, 0.4, 1), 'rune', rot=(0, np.degrees(a), 0), pivot=(cx, 0.3, cz),
              uvkey='sg_outer')
    for k in range(6):
        a = (k + 0.5) / 6 * 2 * np.pi
        cx, cz = np.sin(a) * 10, np.cos(a) * 10
        g.box((cx - 5, 0.1, cz - 0.5), (10, 0.4, 1), 'soul', rot=(0, np.degrees(a) + 90, 0), pivot=(cx, 0.3, cz),
              uvkey='sg_inner')
    g.box((-2, 0.1, -2), (4, 0.4, 4), 'eye', uvkey='sg_eye')
    M.pack(width=128)
    return M


def fx_anims():
    LT = 'q.life_time'
    A = {}
    A['skull'] = {'loop': True, 'bones': {
        'skull': {'rotation': [f'math.sin({LT}*900)*4', 0, f'math.sin({LT}*700)*6'],
                  'scale': f'math.min(1,{LT}*6)*(1+math.sin({LT}*1400)*0.05)'},
        'skull_tail': {'scale': [f'1+math.sin({LT}*1800)*0.15', f'1+math.sin({LT}*1300)*0.15',
                                 f'1+math.sin({LT}*1100)*0.25']}}}
    A['ring'] = {'loop': True, 'bones': {
        'ring': {'scale': [f'1+{LT}*22', f'math.max(0,1-{LT}*1.6)', f'1+{LT}*22']}}}
    # the pillar shoots up in 0.15 s, burns for a second, then sinks
    A['pillar'] = {'loop': True, 'bones': {
        'pillar': {'scale': [f'1+math.sin({LT}*1500)*0.07',
                             f'math.clamp({LT}/0.15,0,1)*(1-math.clamp(({LT}-1.2)/0.35,0,1))+math.sin({LT}*900)*0.04',
                             f'1+math.sin({LT}*1500+90)*0.07'],
                   'rotation': [0, f'{LT}*120', 0]}}}
    A['flare'] = {'loop': True, 'bones': {
        'flare': {'scale': f'math.max(0.01,math.sin(math.min({LT}/0.45,1)*180))*(1+{LT}*2)',
                  'rotation': [0, f'{LT}*360', 0]}}}
    # the eclipse grows over a second to 30 blocks across, turns slowly, its corona pulsing
    A['eclipse'] = {'loop': True, 'bones': {
        'eclipse': {'scale': f'math.clamp({LT},0,1)*20', 'rotation': [0, f'{LT}*12', 0]},
        'corona': {'scale': [f'1+math.sin({LT}*500)*0.06', 1, f'1+math.sin({LT}*500)*0.06'],
                   'rotation': [0, f'-{LT}*30', 0]}}}
    A['sigil'] = {'loop': True, 'bones': {
        'sigil': {'scale': [f'math.min(1,{LT}*3)*(1+math.sin({LT}*400)*0.04)', 1,
                            f'math.min(1,{LT}*3)*(1+math.sin({LT}*400)*0.04)'],
                  'rotation': [0, f'{LT}*40', 0]}}}
    return {"format_version": "1.8.0", "animations": {f'animation.{NS}.wl_fx.{k}': v for k, v in A.items()}}


def fx_entities():
    kinds = FX_KINDS
    P_FX = f'{NS}:fx'
    rp = {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": FX_ID,
        "materials": {"default": "entity_emissive_alpha"},
        "textures": {"default": f"textures/entity/{NS}/wl_fx"},
        "geometry": {"default": f"geometry.{NS}.wl_fx"},
        "scripts": {"animate": [{k: f"q.property('{P_FX}') == {v}"} for k, v in kinds.items()]},
        "animations": {k: f"animation.{NS}.wl_fx.{k}" for k in kinds},
        "render_controllers": [f"controller.render.{NS}.wl_fx"],
        "enable_attachables": False}}}
    vis = [{"*": "false"}] + [{k: f"q.property('{P_FX}') == {v}"} for k, v in kinds.items()]
    vis += [{'skull_tail': f"q.property('{P_FX}') == {kinds['skull']}"},
            {'corona': f"q.property('{P_FX}') == {kinds['eclipse']}"}, {'root': "true"}]
    rc = {"format_version": "1.10.0", "render_controllers": {f"controller.render.{NS}.wl_fx": {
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


# ===================================================================== THE SOUL-FIRE BEAM (a stretched model)
BEAM_ID = f'{NS}:wl_beam'


def _hash(x, y, s):
    h = (x * 374761393 + y * 668265263 + s * 2147483647) & 0xFFFFFFFF
    h = (h ^ (h >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def beam_textures():
    """core (fully emissive white-cyan) + additive sleeves that tile along v (u 0-15 inner glow, 16-31 haze)"""
    core = np.zeros((16, 16, 4), np.uint8)
    yy, xx = np.mgrid[0:16, 0:16]
    r = np.vectorize(_hash)(xx, yy, 31)
    core[..., :3] = np.where((r > 0.8)[..., None], np.array((150, 255, 244)), np.array((236, 255, 252)))
    core[..., 3] = 0
    G = np.zeros((64, 32, 4), np.uint8)
    yy, xx = np.mgrid[0:64, 0:32]
    u = (xx % 16) + 0.5
    prof = np.clip(1 - np.abs(u - 8) / 8.0, 0, 1)
    band = ((yy + (xx % 16) * 0.5) % 16) < 5
    sparkle = np.vectorize(_hash)(xx, yy, 77) > 0.93
    flow = 0.55 + 0.3 * band + 0.25 * sparkle
    inner = xx < 16
    lvl = np.where(inner, prof ** 0.8 * flow, prof ** 1.6 * (0.45 + 0.2 * band))
    q = np.floor(np.clip(lvl, 0, 0.999) * 5).astype(int)
    pal_in = np.array([(0, 0, 0), (10, 70, 76), (24, 140, 140), (70, 214, 204), (190, 255, 248)])
    pal_out = np.array([(0, 0, 0), (26, 14, 40), (16, 74, 80), (30, 132, 132), (70, 200, 192)])
    G[..., :3] = np.where(inner[..., None], pal_in[q], pal_out[q])
    G[..., 3] = np.where(q > 0, 255, 0)
    return Image.fromarray(core, 'RGBA'), Image.fromarray(G, 'RGBA')


def _face_uv(u, v, w, h, faces=('north', 'south', 'east', 'west')):
    return {f: {"uv": [u, v], "uv_size": [w, h]} for f in faces}


def beam_geo():
    six = ('north', 'south', 'east', 'west', 'up', 'down')
    bones = [
        {"name": "root", "pivot": [0, 0, 0]},
        {"name": "aim", "parent": "root", "pivot": [0, 0, 0]},
        {"name": "beam_core", "parent": "aim", "pivot": [0, 0, 0],
         "cubes": [{"origin": [-4, 0, -4], "size": [8, 16, 8], "uv": _face_uv(0, 0, 32, 64)}]},
        {"name": "beam_glow", "parent": "aim", "pivot": [0, 0, 0],
         "cubes": [{"origin": [-8, 0, -8], "size": [16, 16, 16], "uv": _face_uv(0, 0, 16, 64)},
                   {"origin": [-15, 0, -15], "size": [30, 16, 30], "uv": _face_uv(16, 0, 16, 64)}]},
        {"name": "orb_core", "parent": "root", "pivot": [0, 0, 0],
         "cubes": [{"origin": [-4, -4, -4], "size": [8, 8, 8], "uv": _face_uv(0, 0, 32, 64, six)}]},
        {"name": "orb_glow", "parent": "root", "pivot": [0, 0, 0],
         "cubes": [{"origin": [-9, -9, -9], "size": [18, 18, 18], "uv": _face_uv(0, 0, 16, 16, six)},
                   {"origin": [-15, -15, -15], "size": [30, 30, 30], "uv": _face_uv(16, 0, 16, 16, six)}]},
    ]
    return {"format_version": "1.12.0", "minecraft:geometry": [{
        "description": {"identifier": f"geometry.{NS}.wl_beam", "texture_width": 32, "texture_height": 64,
                        "visible_bounds_width": 160, "visible_bounds_height": 160, "visible_bounds_offset": [0, 0, 0]},
        "bones": bones}]}


def beam_anim():
    Pp = lambda k: f"q.property('{NS}:{k}')"
    w1 = f"{Pp('width')} * (1 + 0.09 * math.sin(q.life_time * 1800))"
    w2 = f"{Pp('width')} * (1 + 0.16 * math.sin(q.life_time * 1260 + 90))"
    return {"format_version": "1.8.0", "animations": {f"animation.{NS}.wl_beam": {
        "loop": True,
        "bones": {
            "aim": {"rotation": [f"90 + {Pp('pitch')}", 0, 0]},
            "beam_core": {"scale": [w1, Pp('len'), w1]},
            "beam_glow": {"scale": [w2, Pp('len'), w2]},
            "orb_core": {"rotation": ["q.life_time * 360", "q.life_time * 500", 0],
                         "scale": f"{Pp('charge')} * (1 + 0.15 * math.sin(q.life_time * 2200))"},
            "orb_glow": {"rotation": ["q.life_time * -240", "q.life_time * 300", "q.life_time * 120"],
                         "scale": f"{Pp('charge')} * (1 + 0.22 * math.sin(q.life_time * 1500))"},
        }}}}


def beam_entities():
    props = {f"{NS}:len": {"type": "float", "range": [0.0, 96.0], "default": 0.0, "client_sync": True},
             f"{NS}:pitch": {"type": "float", "range": [-90.0, 90.0], "default": 0.0, "client_sync": True},
             f"{NS}:width": {"type": "float", "range": [0.0, 4.0], "default": 1.0, "client_sync": True},
             f"{NS}:charge": {"type": "float", "range": [0.0, 3.0], "default": 0.0, "client_sync": True}}
    bp = {"format_version": "1.21.100", "minecraft:entity": {
        "description": {"identifier": BEAM_ID, "is_spawnable": False, "is_summonable": True, "properties": props},
        "components": {
            "minecraft:type_family": {"family": ["vorthanax_fx", "inanimate"]},
            "minecraft:health": {"value": 100, "max": 100},
            "minecraft:collision_box": {"width": 0.1, "height": 0.1},
            "minecraft:physics": {"has_gravity": False, "has_collision": False},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:fire_immune": {},
            "minecraft:body_rotation_always_follows_head": {},
            "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_air": True, "breathes_water": True,
                                     "breathes_lava": True},
            "minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]},
            "minecraft:conditional_bandwidth_optimization": {"default_values": {
                "max_optimized_distance": 192.0, "max_dropped_ticks": 0, "use_motion_prediction_hints": False}},
            "minecraft:experience_reward": {"on_death": "0"},
        }}}
    rp = {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": BEAM_ID,
        "materials": {"core": "entity_emissive_alpha", "glow": "charged_creeper"},
        "textures": {"core": f"textures/entity/{NS}/wl_beam_core", "glow": f"textures/entity/{NS}/wl_beam_glow"},
        "geometry": {"default": f"geometry.{NS}.wl_beam"},
        "scripts": {"animate": ["beam"]},
        "animations": {"beam": f"animation.{NS}.wl_beam"},
        "render_controllers": [f"controller.render.{NS}.wl_beam_core", f"controller.render.{NS}.wl_beam_glow"],
        "enable_attachables": False}}}
    rc = {"format_version": "1.10.0", "render_controllers": {
        f"controller.render.{NS}.wl_beam_core": {
            "geometry": "Geometry.default", "materials": [{"*": "Material.core"}], "textures": ["Texture.core"],
            "part_visibility": [{"*": True}, {"beam_glow": False}, {"orb_glow": False}]},
        f"controller.render.{NS}.wl_beam_glow": {
            "geometry": "Geometry.default", "materials": [{"*": "Material.glow"}], "textures": ["Texture.glow"],
            "part_visibility": [{"*": True}, {"beam_core": False}, {"orb_core": False}],
            "uv_anim": {"offset": [0.0, "q.life_time * -2.5"],
                        "scale": [1.0, f"math.max(0.25, q.property('{NS}:len') / 4)"]}},
    }}
    return bp, rp, rc


# ===================================================================== SOUNDS + TEXT
def sounds():
    def cs(files, vol=1.0, maxd=192.0, mind=32.0, cat="hostile", pitch=1.0):
        return {"category": cat, "max_distance": maxd, "min_distance": mind,
                "sounds": [{"name": f"sounds/vorthanax/{f}", "volume": vol, "pitch": pitch} for f in files]}
    return {
        f"{NS}.wl.roar": cs(["wl_roar"], 1.0, 256.0, 48.0),
        f"{NS}.wl.awaken": cs(["wl_awaken"], 1.0, 256.0, 64.0),
        f"{NS}.wl.skull": cs(["wl_skull"], 1.0, 128.0, 24.0),
        f"{NS}.wl.blast": cs(["wl_blast"], 1.0, 160.0, 24.0),
        f"{NS}.wl.beam_charge": cs(["wl_beam_charge"], 1.0, 160.0, 32.0),
        f"{NS}.wl.beam": cs(["wl_beam"], 0.9, 160.0, 32.0),
        f"{NS}.wl.slam": cs(["wl_slam"], 1.0, 192.0, 32.0),
        f"{NS}.wl.swing": cs(["wl_swing"], 1.0, 96.0, 16.0),
        f"{NS}.wl.summon": cs(["wl_summon"], 1.0, 160.0, 32.0),
        f"{NS}.wl.mist": cs(["wl_mist"], 1.0, 128.0, 24.0),
        f"{NS}.wl.eclipse": cs(["wl_eclipse"], 1.0, 256.0, 64.0),
        f"{NS}.wl.hurt": cs(["wl_hurt"], 1.0, 96.0, 16.0),
        f"{NS}.wl.death": cs(["wl_death"], 1.0, 256.0, 64.0),
        f"{NS}.wl.aura": cs(["wl_aura"], 0.8, 64.0, 12.0),
    }


LANG = {
    f"entity.{NS}:{KEY}.name": "§3The Wither Lord",
    f"item.spawn_egg.entity.{NS}:{KEY}.name": "Spawn the Wither Lord",
    f"entity.{NS}:{KEY}_part.name": "The Wither Lord",
    f"entity.{NS}:{KEY}_corpse.name": "The Fallen Wither Lord",
    f"entity.{FX_ID}.name": "Soul Fire",
    f"entity.{BEAM_ID}.name": "Soulfire Beam",
    f"item.{NS}:dread_plate.name": "§3Dread Plate",
    f"item.{NS}:hollow_crown.name": "§3Hollow Crown",
}


# ===================================================================== SPEC + BUILD
def spec():
    k = Kaiju()
    k.key = KEY
    k.js_name = 'WITHERLORD_DATA'
    k.scale = SCALE
    k.max_hp = 4500
    k.collision = (3.0, 7.0)
    k.families = ['vorthanax', 'kaiju', 'witherlord', 'boss', 'mob']
    k.egg = ('#0d0c12', '#3cc6be')
    k.parts = wl_model.PARTS
    k.anchors = wl_model.ANCHORS
    k.vis = (40, 32, (0, 12, 0))
    k.client_particles = {"maw": f"{NS}:wl_maw", "charge_in": f"{NS}:wl_charge_in", "flame_burst": f"{NS}:wl_flame_burst",
                          "embers": f"{NS}:wl_embers", "wail": f"{NS}:wl_wail", "dust": f"{NS}:wl_dust"}
    k.client_sounds = {"swing": f"{NS}.wl.swing"}
    A = wl_anims
    sk = {f"{t:.2f}": {"effect": "flame_burst", "locator": loc}
          for t, loc in ((A.SKULL_AT['l'], 'mouth_l'), (A.SKULL_AT['r'], 'mouth_r'), (A.SKULL_AT['c'], 'mouth'))}
    k.anim_fx = {
        'roar': {"particle_effects": {f"{A.ROAR_AT:.2f}": [{"effect": "wail", "locator": "mouth"},
                                                           {"effect": "maw", "locator": "mouth"},
                                                           {"effect": "maw", "locator": "mouth_l"},
                                                           {"effect": "maw", "locator": "mouth_r"}]}},
        'awaken': {"particle_effects": {f"{A.AWAKEN_EYES:.2f}": [{"effect": "embers", "locator": "eyes"},
                                                                 {"effect": "embers", "locator": "heart"}],
                                        f"{A.AWAKEN_ROAR:.2f}": [{"effect": "wail", "locator": "mouth"},
                                                                 {"effect": "maw", "locator": "mouth"}]}},
        'skulls': {"particle_effects": sk},
        'beam': {"particle_effects": {"0.40": {"effect": "charge_in", "locator": "mouth"},
                                      "0.90": {"effect": "charge_in", "locator": "mouth"},
                                      "1.30": [{"effect": "charge_in", "locator": "mouth"}, {"effect": "maw", "locator": "mouth"}]}},
        'reap': {"sound_effects": {f"{A.REAP_HIT - 0.25:.2f}": {"effect": "swing"}}},
        'grip': {"sound_effects": {f"{A.GRIP_AT - 0.1:.2f}": {"effect": "swing"}}},
        'slam': {"particle_effects": {f"{A.SLAM_HIT:.2f}": [{"effect": "dust", "locator": "base"},
                                                            {"effect": "embers", "locator": "palm"}]}},
        'legion': {"particle_effects": {f"{A.LEGION_AT:.2f}": [{"effect": "embers", "locator": "orb"}]}},
        'eclipse': {"particle_effects": {f"{A.ECLIPSE_RISE:.2f}": [{"effect": "wail", "locator": "mouth"},
                                                                   {"effect": "embers", "locator": "crown"}]}},
    }
    k.lang = LANG
    k.sounds = sounds()
    k.particles = soul_fx.boss_particles()
    k.walk_avg = {'idle': (4.0, 4), 'walk': (2.0, 8), 'dormant': (4.0, 4)}
    k.corpse_fade = True          # the soul fire gutters out on the corpse (witherlord.js drops charge to 0)
    k.corpse_still = True         # the death animation carries the hover height itself
    return k


def dormant_skin(spec):
    """the render controller again, with a fourth skin: p0 (the soul fire out) while it waits on its throne"""
    k = spec.key
    rc = gen_kaiju.render_controllers(spec)
    rc["render_controllers"][f"controller.render.{NS}.{k}"]["arrays"]["textures"]["Array.skins"] = [
        "Texture.p0", "Texture.p1", "Texture.p2", "Texture.p3"]
    return rc


def items():
    def item(name, comps, cat="items"):
        base = {"minecraft:icon": {"textures": {"default": f"{NS}_{name}"}},
                "minecraft:display_name": {"value": f"item.{NS}:{name}.name"}}
        base.update(comps)
        return {"format_version": "1.21.100", "minecraft:item": {
            "description": {"identifier": f"{NS}:{name}", "menu_category": {"category": cat}}, "components": base}}
    out = {
        'dread_plate': item('dread_plate', {"minecraft:max_stack_size": 64, "minecraft:rarity": "rare"}),
        'hollow_crown': item('hollow_crown', {"minecraft:max_stack_size": 1, "minecraft:glint": True,
                                              "minecraft:rarity": "epic"}, "equipment"),
    }
    out.update(wl_gear_models.items())
    return out


def recipes():
    R = {}
    # the Hollow Crown (calls the Wither Lord back to its throne once it has fallen): four Soul Embers set in gold
    # round a Chiseled Soulspire heart
    R['hollow_crown'] = {"format_version": "1.20.10", "minecraft:recipe_shaped": {
        "description": {"identifier": f"{NS}:hollow_crown"}, "tags": ["crafting_table"],
        "pattern": ["E E", "ECE", "GGG"],
        "key": {"E": {"item": f"{NS}:soul_ember"}, "C": {"item": f"{NS}:chiseled_soulspire"},
                "G": {"item": "minecraft:gold_ingot"}},
        "unlock": [{"item": f"{NS}:soul_ember"}],
        "result": {"item": f"{NS}:hollow_crown", "count": 1}}}
    for name, r in wl_gear_models.recipes().items():
        R[name] = r
    return R


def build(BP, RP):
    S = spec()
    M = wl_model.build()
    M.pack(width=256)
    tex = {ph: wl_paint.paint(M, stage=ph) for ph in (1, 2, 3)}
    tex['dead'] = wl_paint.dead(tex[3])
    A = wl_anims.build_all(M)
    out = gen_kaiju.write(S, BP, RP, M, tex, A, wl_anims.MODES, wl_anims.ACTIONS)
    # the dormant skin: its soul fire out (the eyes ignite when it wakes)
    wl_paint.dead(tex[1]).save(f'{RP}/textures/entity/{NS}/{KEY}_stage0.png')
    W(f'{RP}/render_controllers/{NS}_{KEY}.render_controllers.json', dormant_skin(S))
    ent = f'{RP}/entity/{NS}_{KEY}.entity.json'
    with open(ent) as f:
        rp = json.load(f)
    rp["minecraft:client_entity"]["description"]["textures"]["p0"] = f"textures/entity/{NS}/{KEY}_stage0"
    W(ent, rp)
    # the effect entity
    FM = fx_model()
    W(f'{RP}/models/entity/{NS}_wl_fx.geo.json', FM.to_json(vis_w=96, vis_h=48, vis_off=(0, 8, 0)))
    wl_paint.paint(FM, stage=3, glow=0.0).save(f'{RP}/textures/entity/{NS}/wl_fx.png')
    W(f'{RP}/animations/{NS}_wl_fx.animation.json', fx_anims())
    rp, rc, bp = fx_entities()
    W(f'{RP}/entity/{NS}_wl_fx.entity.json', rp)
    W(f'{RP}/render_controllers/{NS}_wl_fx.render_controllers.json', rc)
    W(f'{BP}/entities/{NS}_wl_fx.json', bp)
    # the beam
    core, glow = beam_textures()
    core.save(f'{RP}/textures/entity/{NS}/wl_beam_core.png')
    glow.save(f'{RP}/textures/entity/{NS}/wl_beam_glow.png')
    W(f'{RP}/models/entity/{NS}_wl_beam.geo.json', beam_geo())
    W(f'{RP}/animations/{NS}_wl_beam.animation.json', beam_anim())
    bp, rp, rc = beam_entities()
    W(f'{BP}/entities/{NS}_wl_beam.json', bp)
    W(f'{RP}/entity/{NS}_wl_beam.entity.json', rp)
    W(f'{RP}/render_controllers/{NS}_wl_beam.render_controllers.json', rc)
    soul_fx.write(RP, {})                       # (the particle sheet, if gen_soul has not written it)
    # spoils: Dread Plate, the Hollow Crown and the armour set
    wl_gear_models.write(RP)
    for name, v in items().items():
        W(f'{BP}/items/{NS}_{name}.json', v)
    for name, v in recipes().items():
        W(f'{BP}/recipes/{NS}_{name}.json', v)
    ic = wl_icons.icons()
    os.makedirs(f'{RP}/textures/items', exist_ok=True)
    tex_items = {}
    for name in ['dread_plate', 'hollow_crown'] + [wl_gear_models.ITEM[p] for p in wl_gear_models.PIECES]:
        ic[name].save(f'{RP}/textures/items/{NS}_{name}.png')
        tex_items[f'{NS}_{name}'] = f'textures/items/{NS}_{name}'
    # its head on the locator bar
    os.makedirs(f'{RP}/textures/ui/{NS}', exist_ok=True)
    ic['wp_witherlord'].save(f'{RP}/textures/ui/{NS}/wp_witherlord.png')
    lang = dict(out['lang'])
    lang.update({f"item.{NS}:{wl_gear_models.ITEM[p]}.name": wl_gear_models.NAMES[p] for p in wl_gear_models.PIECES})
    return {'lang': lang, 'sounds': out['sounds'], 'item_textures': tex_items, 'terrain_textures': {}}


if __name__ == '__main__':
    import tempfile
    o = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()
    r = build(f'{o}/BP', f'{o}/RP')
    print(o, {k: len(v) for k, v in r.items()})
