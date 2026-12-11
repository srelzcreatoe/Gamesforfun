"""PET HYDRA: a hatchable, growable, rideable Vorthanax.

build(BP, RP) writes every file of the pet slice into the given pack folders and returns
{'lang', 'sounds', 'item_textures', 'terrain_textures'} for the shared files.

The pet uses its own copy of the hydra geometry ("geometry.vorthanax.pet_hydra"): the same
bones (so every boss animation plays on it) minus the four dorsal spikes where the rider
sits, plus a saddle bone that only shows once the hydra is fully grown.

The boss hatchlings (gen_hatch.py: the Pyrathrax, Gorgauth, Cinderwake and Skarnox pups and their eggs) are
built from here too and merged into what this slice returns."""
import json, math, os, shutil, sys
from contextlib import contextmanager
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
import hydra_model, paint, anims
import gen_hatch
from geo import bone_matrices, to3
from molang import pose_from_anims

NS = 'vorthanax'
GEO_ID = f'geometry.{NS}.pet_hydra'
ICON_SRC = os.path.join(P.ROOT, 'assets_src', 'textures', 'items')
# render scale = SCALE0 + SCALE1 * growth  (keep in sync with pet.js)
SCALE0, SCALE1 = 0.3, 1.2
ADULT_SCALE = SCALE0 + SCALE1
SEAT_Y_DROP = 0.42          # blocks between the saddle top and the rider seat point
SADDLE_TOP = (0, 65, -11)   # bedrock px on the body bone (cushion top, middle of the seat)
SPIKES_REMOVED = (-24, -16, -8, 0)


def W(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        if isinstance(obj, str):
            f.write(obj)
        else:
            json.dump(obj, f, indent=2)


# ===================================================================== MODEL
def pet_model():
    M = hydra_model.build()
    M.identifier = GEO_ID
    body = M.bones['body']
    # the dorsal spikes over the seat go (two cubes per spike, pivot on the centre line)
    body.cubes = [c for c in body.cubes
                  if not (c.mat == 'bone' and c.pivot and abs(c.pivot[0]) < 1e-6
                          and any(abs(c.pivot[2] - z) < 1e-6 for z in SPIKES_REMOVED) and abs(c.pivot[1] - 62) < 1e-6)]
    s = M.bone('saddle', 'body', (0, 62, -11))
    s.box((-7, 62, -22), (14, 2, 22), 'obsidian')         # saddle tree
    s.box((-5, 64, -17), (10, 1, 12), 'red')              # cushion
    s.box((-5, 64, -5), (10, 4, 3), 'obsidian')           # cantle
    s.box((-5, 68, -5), (10, 1, 3), 'gold')
    s.box((-2, 64, -21), (4, 5, 3), 'obsidian')           # pommel horn
    s.box((-2, 69, -21), (4, 1, 3), 'gold')
    s.box((-1, 70, -20), (2, 1, 2), 'gem')
    s.box((-15, 60, -8), (30, 1, 2), 'gold')              # girth strap
    s.box((-8, 61, -20), (1, 2, 14), 'gold')              # trim rails
    s.box((7, 61, -20), (1, 2, 14), 'gold')
    M.pack()
    return M


EMBER_PAL = {
    'scale': ('#0c0807', '#160f0c', '#211611', '#2d1d15', '#3b2519', '#4b2f1d', '#5f3a22', '#764727'),
    'plate': ('#080504', '#100a08', '#18100c', '#221611', '#2e1d15', '#3b261a', '#4c311f'),
    'belly': ('#3d2a22', '#4f372c', '#634537', '#785443', '#8e6551', '#a57861', '#bd8d74'),
    'horn': ('#140c09', '#24160f', '#372217', '#4d3020', '#67412a', '#855634', '#a66e3f', '#c98c4c', '#e8b066'),
    'claw': ('#0d0907', '#1a120e', '#2a1d16', '#3e2b20', '#563c2c', '#724f39', '#926447'),
    'membrane': ('#4a0f02', '#661703', '#842105', '#a42e07', '#c23e0b', '#de5511', '#f5731c'),
    'frill': ('#0c0705', '#160d09', '#22140e', '#311c14', '#43271b'),
    'tongue': ('#3b120a', '#55190d', '#6e2312', '#892e17'),
    'crack2': ('#8a2a06', '#b8400a', '#e0601a', '#ff8a2a'),
    'crack3': ('#e0601a', '#ff8a2a', '#ffb24a', '#ffd88a', '#fff2c8'),
}
EMBER_MOUTH = ('#2a0703', '#561208', '#a8300c', '#ff7a1e', '#ffe2a0')


@contextmanager
def ember_palette():
    """temporarily repaint with the Ember Abyss palette (paint.py itself stays untouched)"""
    old_pal = dict(paint.PAL)
    old_mouth = dict(paint.MOUTH)
    try:
        for k, v in EMBER_PAL.items():
            paint.PAL[k] = paint.hexs(*v)
        for k in list(paint.MOUTH):
            paint.MOUTH[k] = paint.hexs(*EMBER_MOUTH)
        yield
    finally:
        paint.PAL.clear(); paint.PAL.update(old_pal)
        paint.MOUTH.clear(); paint.MOUTH.update(old_mouth)


def _recolor_eyes(img):
    """the eye painter hard-codes Ender purple; turn glowing purple texels into ember gold"""
    a = np.asarray(img).copy()
    rgb = a[..., :3].astype(int)
    purple = (a[..., 3] < 255) & (rgb[..., 2] > rgb[..., 1] + 40) & (rgb[..., 0] > 120)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    light = (r + g + b) / 3.0
    a[..., 0] = np.where(purple, 255, a[..., 0])
    a[..., 1] = np.where(purple, np.clip(110 + (light - 150) * 1.2, 90, 235), a[..., 1]).astype(np.uint8)
    a[..., 2] = np.where(purple, np.clip(30 + (light - 150) * 0.9, 20, 160), a[..., 2]).astype(np.uint8)
    return Image.fromarray(a, 'RGBA')


def pet_textures(M):
    void = paint.paint_model(M, phases=(1,))[1]
    with ember_palette():
        ember = paint.paint_model(M, phases=(1,))[1]
    return {'void': void, 'ember': _recolor_eyes(ember)}


# ===================================================================== ANCHORS (seat + mouths)
def _eval(M, A, lst, pts):
    mats = bone_matrices(M, pose_from_anims([(A['base'], 0.0)] + lst, {'Q': {'life_time': 0.0}}))
    out = []
    for bone, p in pts:
        q = mats[bone] @ np.r_[to3(p), 1.0]
        out.append([-q[0] / 16.0, q[1] / 16.0, q[2] / 16.0 * -1.0])   # model-local blocks: +x left, +z forward
    return out


def anchors(M, A):
    """mouth positions (blocks at render scale 1) per animation mode for the laser"""
    pts = [(f'head_{s}', tuple(M.bones[f'head_{s}'].locators[f'mouth_{s}'])) for s in 'lcr']
    pts.append(('body', SADDLE_TOP))
    res = {}
    modes = {'fly': [(A['fly'], t) for t in (0.0, 0.35, 0.7, 1.05)],
             'hover': [(A['hover'], t) for t in (0.0, 0.3, 0.6, 0.9)],
             'ground': [(A['ground'], 0.0)], 'glide': [(A['glide'], 0.0)], 'dive': [(A['dive'], 0.0)]}
    for name, frames in modes.items():
        acc = np.mean([_eval(M, A, [f], pts) for f in frames], axis=0)
        res[name] = np.round(acc, 3).tolist()
    # firing pose: all three maws forward (tri_beam held between 0.3 s and 0.8 s)
    for loco in ('hover', 'ground'):
        acc = np.mean([_eval(M, A, [(A[loco], 0.0), (A['tri_beam'], t)], pts) for t in (0.35, 0.55, 0.75)], axis=0)
        res['beam_' + loco] = np.round(acc, 3).tolist()
    return res


def pet_data_js(anc):
    seat = [round(v * ADULT_SCALE, 3) for v in anc['hover'][3]]
    js = ("// generated by build/gen_pet.py - pet hydra anchor points (blocks at render scale 1,"
          " x = left, y = up, z = forward); index 0..2 = mouths l, c, r; 3 = saddle top\n")
    js += f"export const PET_SCALE = {{ base: {SCALE0}, growth: {SCALE1} }};\n"
    js += "export const PET_ANCHORS = " + json.dumps(anc, separators=(',', ':')) + ";\n"
    js += "export const ADULT_SEAT = " + json.dumps(seat) + ";\n"
    return js


def seat_position(anc):
    # average of the air and ground poses, rider sits slightly into the cushion
    xs = [anc[m][3] for m in ('hover', 'fly', 'ground', 'glide')]
    y = float(np.mean([p[1] for p in xs])) * ADULT_SCALE - SEAT_Y_DROP
    z = float(np.mean([p[2] for p in xs])) * ADULT_SCALE
    return [0.0, round(y, 2), round(z, 2)]


# ===================================================================== BEHAVIOR PACK
def ds_triggers():
    return {"triggers": [
        {"on_damage": {"filters": {"test": "is_owner", "subject": "other", "value": True}}, "deals_damage": "no"},
        {"on_damage": {"filters": {"any_of": [
            {"test": "is_family", "subject": "other", "value": "vorthanax_pet"},
            {"test": "is_family", "subject": "other", "value": "vorthanax_part"}]}}, "deals_damage": "no"},
        {"cause": "fall", "deals_damage": "no"},
        {"cause": "fly_into_wall", "deals_damage": "no"},
        {"cause": "suffocation", "deals_damage": "no"},
        {"cause": "drowning", "deals_damage": "no"},
    ]}


def bp_entity(seat):
    def stage(w, h, hp, speed, dmg, extra=None):
        g = {"minecraft:collision_box": {"width": w, "height": h},
             "minecraft:health": {"value": hp, "max": hp},
             "minecraft:movement": {"value": speed},
             "minecraft:attack": {"damage": dmg}}
        if extra:
            g.update(extra)
        return g

    rideable = {"minecraft:rideable": {
        "seat_count": 1, "family_types": ["player"], "interact_text": "action.interact.ride.horse",
        "crouching_skip_interact": True, "pull_in_entities": False,
        "seats": [{"position": seat, "min_rider_count": 0, "max_rider_count": 1, "lock_rider_rotation": 0}]}}
    ai = {
        "minecraft:behavior.follow_owner": {"priority": 4, "speed_multiplier": 1.3, "start_distance": 10,
                                            "stop_distance": 3, "can_teleport": True},
        "minecraft:behavior.owner_hurt_by_target": {"priority": 1, "entity_types": gen_hatch.foe_filter()},
        "minecraft:behavior.owner_hurt_target": {"priority": 2, "entity_types": gen_hatch.foe_filter()},
        "minecraft:behavior.hurt_by_target": {"priority": 3, "entity_types": gen_hatch.foe_filter()},
        "minecraft:behavior.melee_attack": {"priority": 3, "speed_multiplier": 1.4, "track_target": True},
    }
    ent = {"format_version": "1.21.100", "minecraft:entity": {
        "description": {
            "identifier": f"{NS}:pet_hydra", "is_spawnable": True, "is_summonable": True,
            "properties": {
                f"{NS}:growth": {"type": "float", "range": [0.0, 1.0], "default": 0.0, "client_sync": True},
                f"{NS}:variant": {"type": "int", "range": [0, 1], "default": 0, "client_sync": True},
                f"{NS}:mode": {"type": "int", "range": [0, 6], "default": 2, "client_sync": True},
                f"{NS}:action": {"type": "int", "range": [0, 15], "default": 0, "client_sync": True}}},
        "component_groups": {
            f"{NS}:baby": stage(0.8, 0.8, 30, 0.3, 3),
            f"{NS}:juvenile": stage(1.8, 2.0, 90, 0.3, 8),
            f"{NS}:adult": stage(3.0, 3.6, 220, 0.28, 16, rideable),
            f"{NS}:grounded": {"minecraft:physics": {"has_gravity": True, "has_collision": True}},
            f"{NS}:flight": {"minecraft:physics": {"has_gravity": False, "has_collision": True}},
            f"{NS}:ai": ai,
            f"{NS}:wild": {"minecraft:behavior.random_stroll": {"priority": 7, "speed_multiplier": 0.8}},
            f"{NS}:ember": {"minecraft:fire_immune": {}},
        },
        "components": {
            "minecraft:type_family": {"family": ["vorthanax_pet", "mob"]},
            "minecraft:nameable": {"always_show": False, "allow_name_tag_renaming": True},
            "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_air": True,
                                     "breathes_water": True},
            "minecraft:pushable": {"is_pushable": True, "is_pushable_by_piston": True},
            "minecraft:movement.basic": {},
            "minecraft:navigation.walk": {"can_path_over_water": True, "avoid_damage_blocks": True,
                                          "can_open_doors": False, "can_pass_doors": True},
            "minecraft:jump.static": {},
            "minecraft:can_climb": {},
            "minecraft:knockback_resistance": {"value": 0.6},
            "minecraft:persistent": {},
            "minecraft:damage_sensor": ds_triggers(),
            "minecraft:tameable": {"probability": 1.0, "tame_items": f"{NS}:hydra_scale",
                                   "tame_event": {"event": f"{NS}:on_tame", "target": "self"}},
            "minecraft:healable": {"force_use": True, "items": [
                {"item": f"{NS}:riftfruit", "heal_amount": 10},
                {"item": f"{NS}:hydra_scale", "heal_amount": 30}]},
            "minecraft:behavior.float": {"priority": 0},
            "minecraft:behavior.look_at_player": {"priority": 8, "look_distance": 10, "probability": 0.03},
            "minecraft:behavior.random_look_around": {"priority": 9},
            "minecraft:conditional_bandwidth_optimization": {"default_values": {
                "max_optimized_distance": 80.0, "max_dropped_ticks": 0, "use_motion_prediction_hints": True}},
            "minecraft:experience_reward": {"on_death": "0"},
        },
        "events": {
            "minecraft:entity_spawned": {"add": {"component_groups": [f"{NS}:baby", f"{NS}:grounded", f"{NS}:wild"]}},
            f"{NS}:on_tame": {"add": {"component_groups": [f"{NS}:ai"]}, "remove": {"component_groups": [f"{NS}:wild"]}},
            f"{NS}:to_baby": {"add": {"component_groups": [f"{NS}:baby"]},
                              "remove": {"component_groups": [f"{NS}:juvenile", f"{NS}:adult"]}},
            f"{NS}:to_juvenile": {"add": {"component_groups": [f"{NS}:juvenile"]},
                                  "remove": {"component_groups": [f"{NS}:baby", f"{NS}:adult"]}},
            f"{NS}:to_adult": {"add": {"component_groups": [f"{NS}:adult"]},
                               "remove": {"component_groups": [f"{NS}:baby", f"{NS}:juvenile"]}},
            f"{NS}:mounted": {"add": {"component_groups": [f"{NS}:flight"]},
                              "remove": {"component_groups": [f"{NS}:grounded", f"{NS}:ai", f"{NS}:wild"]}},
            f"{NS}:dismounted": {"add": {"component_groups": [f"{NS}:grounded", f"{NS}:ai"]},
                                 "remove": {"component_groups": [f"{NS}:flight"]}},
            f"{NS}:stay": {"remove": {"component_groups": [f"{NS}:ai", f"{NS}:wild"]}},
            f"{NS}:follow": {"add": {"component_groups": [f"{NS}:ai"]}},
            f"{NS}:set_ember": {"add": {"component_groups": [f"{NS}:ember"]}},
        }}}
    return ent


def bp_items():
    def item(name, comps):
        base = {"minecraft:icon": {"textures": {"default": f"{NS}_{name}"}},
                "minecraft:display_name": {"value": f"item.{NS}:{name}.name"},
                "minecraft:max_stack_size": 1}
        base.update(comps)
        return {"format_version": "1.21.100", "minecraft:item": {
            "description": {"identifier": f"{NS}:{name}", "menu_category": {"category": "items"}},
            "components": base}}
    return {
        'bond_horn': item('bond_horn', {"minecraft:cooldown": {"category": f"{NS}_bond_horn", "duration": 0.6},
                                        "minecraft:hand_equipped": False}),
        'rift_compass': item('rift_compass', {"minecraft:glint": True,
                                              "minecraft:cooldown": {"category": f"{NS}_rift_compass", "duration": 0.6}}),
    }


def bp_recipes():
    def shaped(name, pat, key, result):
        return {"format_version": "1.20.10", "minecraft:recipe_shaped": {
            "description": {"identifier": f"{NS}:{name}"}, "tags": ["crafting_table"], "pattern": pat,
            "key": {k: {"item": v} for k, v in key.items()},
            "unlock": [{"item": list(key.values())[0]}],
            "result": {"item": result, "count": 1}}}
    return {
        'bond_horn': shaped('bond_horn', ["S S", "GHG", " S "],
                            {'S': f'{NS}:hydra_scale', 'G': 'minecraft:gold_ingot', 'H': 'minecraft:goat_horn'},
                            f'{NS}:bond_horn'),
        'rift_compass': shaped('rift_compass', [" R ", "RCR", " E "],
                               {'R': f'{NS}:rift_shard', 'C': 'minecraft:compass', 'E': 'minecraft:ender_eye'},
                               f'{NS}:rift_compass'),
    }


# ===================================================================== RESOURCE PACK
def rp_entity():
    A = anims.build_all()
    names = ['base', 'fly', 'glide', 'hover', 'ground', 'walk', 'dive', 'roar', 'breath_c', 'tri_beam', 'bite']
    an = {n: f"animation.{NS}.{n}" for n in names}
    an['locomotion'] = f"controller.animation.{NS}.pet_locomotion"
    an['action'] = f"controller.animation.{NS}.pet_action"
    return {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": f"{NS}:pet_hydra",
        "materials": {"default": "entity_emissive_alpha"},
        "textures": {"void": f"textures/entity/{NS}/pet_hydra_void", "ember": f"textures/entity/{NS}/pet_hydra_ember"},
        "geometry": {"default": GEO_ID},
        "scripts": {"scale": f"{SCALE0} + {SCALE1} * q.property('{NS}:growth')",
                    "animate": ["base", "locomotion", "action"]},
        "animations": an,
        "particle_effects": {f"glow_{s}": f"{NS}:mouth_glow_{s}" for s in 'lcr'},
        "sound_effects": {"flap": f"{NS}.wing_flap"},
        "render_controllers": [f"controller.render.{NS}.pet_hydra"],
        "spawn_egg": {"base_color": "#1b1024", "overlay_color": "#b45af5"},
        "enable_attachables": False}}}


def rp_controllers():
    modes = dict(anims.MODES)
    st = {}
    for nm, v in modes.items():
        st[nm] = {"animations": ['ground', 'walk'] if nm == 'walk' else [nm],
                  "transitions": [{o: f"q.property('{NS}:mode') == {ov}"} for o, ov in modes.items() if o != nm],
                  "blend_transition": 0.35}
    acts = {'roar': 1, 'breath_c': 3, 'tri_beam': 5, 'bite': 6}
    ast = {"none": {"transitions": [{nm: f"q.property('{NS}:action') == {v}"} for nm, v in acts.items()]}}
    for nm, v in acts.items():
        ast[nm] = {"animations": [nm], "transitions": [{"none": f"q.property('{NS}:action') != {v}"}],
                   "blend_transition": 0.2}
    return {"format_version": "1.10.0", "animation_controllers": {
        f"controller.animation.{NS}.pet_locomotion": {"initial_state": "ground", "states": st},
        f"controller.animation.{NS}.pet_action": {"initial_state": "none", "states": ast}}}


def rp_render_controller():
    return {"format_version": "1.10.0", "render_controllers": {
        f"controller.render.{NS}.pet_hydra": {
            "arrays": {"textures": {"Array.skins": ["Texture.void", "Texture.ember"]}},
            "geometry": "Geometry.default",
            "materials": [{"*": "Material.default"}],
            "textures": [f"Array.skins[q.property('{NS}:variant')]"],
            "part_visibility": [{"*": True}, {"saddle": f"q.property('{NS}:growth') >= 0.999"}]}}}


# ===================================================================== UI ART (pixel nine-slices + icons)
VOID = dict(edge=(12, 6, 20), deep=(20, 10, 32), mid=(34, 18, 52), hi=(58, 30, 86), purple=(150, 70, 230),
            lilac=(205, 150, 255), gold=(214, 166, 58), gold_hi=(255, 226, 120), gold_lo=(120, 82, 24))


def _px(img, x, y, c, a=255):
    if 0 <= x < img.width and 0 <= y < img.height:
        img.putpixel((x, y), tuple(c) + (a,))


def ui_panel(n=32):
    """dark void slab, gold outer frame, purple inner glow; nineslice 8"""
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    rng = np.random.default_rng(7)
    for y in range(n):
        for x in range(n):
            d = min(x, y, n - 1 - x, n - 1 - y)
            if d == 0:
                c = VOID['gold_lo']
            elif d == 1:
                c = VOID['gold'] if (x + y) % 2 else VOID['gold_hi']
            elif d == 2:
                c = VOID['gold_lo']
            elif d == 3:
                c = VOID['purple']
            elif d == 4:
                c = VOID['hi']
            else:
                k = rng.integers(-3, 4)
                c = tuple(int(v + k) for v in VOID['deep'])
            _px(img, x, y, c, 248 if d > 4 else 255)
    for cx, cy in ((2, 2), (n - 3, 2), (2, n - 3), (n - 3, n - 3)):     # corner gems
        _px(img, cx, cy, VOID['lilac'])
    return img


def ui_header(w=32, h=16):
    img = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    for y in range(h):
        for x in range(w):
            d = min(x, y, w - 1 - x, h - 1 - y)
            if d == 0:
                c = VOID['gold_lo']
            elif d == 1:
                c = VOID['gold_hi'] if y == 1 else VOID['gold']
            else:
                t = y / (h - 1)
                c = tuple(int(VOID['hi'][i] * (1 - t) + VOID['mid'][i] * t) for i in range(3))
            _px(img, x, y, c)
    return img


def ui_button(state, n=24):
    fill = {'default': VOID['mid'], 'hover': (70, 36, 104), 'pressed': (28, 14, 42)}[state]
    rim = {'default': VOID['purple'], 'hover': VOID['gold_hi'], 'pressed': VOID['gold_lo']}[state]
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    for y in range(n):
        for x in range(n):
            d = min(x, y, n - 1 - x, n - 1 - y)
            if d == 0:
                c = VOID['edge']
            elif d == 1:
                c = rim
            else:
                shade = -10 if (state != 'pressed' and y > n - 5) else (8 if y < 5 and state != 'pressed' else 0)
                c = tuple(max(0, min(255, v + shade)) for v in fill)
            _px(img, x, y, c)
    return img


ICONS = {
    # 16x16 pixel icons, drawn from little ascii maps: . clear, k dark, p purple, l lilac, g gold, w white, o orange
    'call': ["................", "......gggg......", ".....gwwwwg.....", "....gwggggwg....", "....gg....gg....",
             "....g......g....", ".....g....g.....", "......gggg......", "......g..g......", ".....gg..gg.....",
             "....gpppppppg...", "...gpllllllllpg.", "...gppppppppppg.", "....gggggggggg..", "................",
             "................"],
    'mount': ["................", "................", "....kkkkkkk.....", "...kppppppppk...", "..kplllppppppk..",
              "..kppppppppppk..", "..kggggggggggk..", "...kp......pk...", "...kp......pk...", "...kg......gk...",
              "...kk......kk...", "................", "..pppp....pppp..", ".pllllp..pllllp.", "..pppp....pppp..",
              "................"],
    'travel': ["................", ".......pp.......", "......plpp......", ".....plllpp.....", "....plwwllpp....",
               "...pllwwwllpp...", "..pplllwlllppp..", "..ppllllllpppp..", "..pppllllppppp..", "...ppppppppppp..",
               "....pppppppp....", ".....gggggg.....", "....gg....gg....", "...gg......gg...", "..gggggggggggg..",
               "................"],
    'save': ["................", "......pppp......", ".....pllllp.....", "....pllwwllp....", "....pllwwllp....",
             "....plllllpp....", ".....pllllp.....", ".....pllllp.....", "......pllp......", "......pllp......",
             ".......pp.......", ".......pp.......", "....gggggggg....", "...gggggggggg...", "................",
             "................"],
    'waypoint': ["................", "......llll......", ".....lwwwwl.....", "....lwppppwl....", "....lwpkkpwl....",
                 "....lwpkkpwl....", "....lwppppwl....", ".....lwwwwl.....", "......lwwl......", ".......ll.......",
                 ".......ll.......", "......gggg......", ".....gggggg.....", "................", "................",
                 "................"],
    'delete': ["................", "..oo........oo..", "..ooo......ooo..", "...ooo....ooo...", "....ooo..ooo....",
               ".....oooooo.....", "......oooo......", "......oooo......", ".....oooooo.....", "....ooo..ooo....",
               "...ooo....ooo...", "..ooo......ooo..", "..oo........oo..", "................", "................",
               "................"],
    'status': ["................", "....pp....pp....", "...pllp..pllp...", "..pllllppllllp..", "..pllwlllllllp..",
               "..plwllllllllp..", "..pllllllllllp..", "...pllllllllp...", "....pllllllp....", ".....pllllp.....",
               "......pllp......", ".......pp.......", "................", "..gggggggggggg..", "..g.ggggg.....g.",
               "..gggggggggggg.."],
    'stay': ["................", "......kkkk......", ".....kppppk.....", ".....kplppk.....", ".....kppppk.....",
             "......kkkk......", ".....kggggk.....", "....kgggggk.....", "....kgk..kgk....", "....kgk..kgk....",
             "....kk....kk....", "................", "..gggggggggggg..", "..gggggggggggg..", "................",
             "................"],
    'follow': ["................", ".pp.............", ".plp............", ".pllp...........", ".plllp..........",
               ".pllllp...gg....", ".plllp...gggg...", ".pllp...gg..gg..", ".plp...gg....gg.", ".pp.....gg..gg..",
               ".........gggg...", "..........gg....", "................", "................", "................",
               "................"],
    'rename': ["................", "............gg..", "...........gwg..", "..........gwg...", ".........gwg....",
               "........gwg.....", ".......gwg......", "......gwg.......", ".....gwg........", "....ppg.........",
               "...pp...........", "..pp............", "................", "..llllllllllll..", "................",
               "................"],
    'back': ["................", "................", "......pp........", ".....plp........", "....pllp........",
             "...pllllppppp...", "..plllllllllp...", "...pllllppppp...", "....pllp........", ".....plp........",
             "......pp........", "................", "................", "................", "................",
             "................"],
    'egg': ["................", "......kkkk......", ".....kppppk.....", "....kpplpppk....", "....kplppppk....",
            "...kpplpppppk...", "...kppppppppk...", "...kpppplpppk...", "...kpppplpppk...", "...kppppplppk...",
            "....kpppppppk...", "....kppppppk....", ".....kkkkkk.....", "................", "................",
            "................"],
}
ICON_COLORS = {'k': (20, 10, 30), 'p': (122, 52, 200), 'l': (200, 140, 255), 'g': (226, 176, 64),
               'w': (255, 244, 255), 'o': (255, 120, 40)}


def ui_icon(name):
    rows = ICONS[name]
    img = Image.new('RGBA', (16, 16), (0, 0, 0, 0))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row[:16]):
            if ch in ICON_COLORS:
                _px(img, x, y, ICON_COLORS[ch])
    # one-pixel dark outline so icons read on any background
    a = np.asarray(img).copy()
    filled = a[..., 3] > 0
    out = np.zeros_like(filled)
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        out |= np.roll(np.roll(filled, dy, 0), dx, 1)
    ring = out & ~filled
    a[ring] = (16, 8, 24, 200)
    return Image.fromarray(a, 'RGBA')


def write_ui(RP):
    d = f'{RP}/textures/ui/{NS}'
    os.makedirs(d, exist_ok=True)
    ui_panel().save(f'{d}/panel.png')
    W(f'{d}/panel.json', {"nineslice_size": 8, "base_size": [32, 32]})
    ui_header().save(f'{d}/header.png')
    W(f'{d}/header.json', {"nineslice_size": [6, 4, 6, 4], "base_size": [32, 16]})
    for st in ('default', 'hover', 'pressed'):
        ui_button(st).save(f'{d}/button_{st}.png')
        W(f'{d}/button_{st}.json', {"nineslice_size": 4, "base_size": [24, 24]})
    for n in ICONS:
        ui_icon(n).resize((32, 32), Image.NEAREST).save(f'{d}/icon_{n}.png')
    W(f'{RP}/ui/server_form.json', server_form_ui())


UI_MARKER = 'vtxui'


def server_form_ui():
    """Overrides server_form.long_form: forms whose title contains the marker get the Vorthanax
    layout; every other form keeps the exact vanilla layout (copied from vanilla server_form.json)."""
    tex = f'textures/ui/{NS}'
    is_ours = f"(not ((#title_text - '{UI_MARKER}') = #title_text))"
    not_ours = f"((#title_text - '{UI_MARKER}') = #title_text)"
    return {
        "namespace": "server_form",
        "long_form": {
            "type": "panel",
            "size": [0, 0],
            "controls": [
                {"vanilla_long_form@common_dialogs.main_panel_no_buttons": {
                    "$title_panel": "common_dialogs.standard_title_label",
                    "$title_size": ["100% - 15px", 10],
                    "$title_max_size": ["100% - 15px", 10],
                    "size": [225, 200],
                    "$text_name": "#title_text",
                    "$title_text_binding_type": "none",
                    "$child_control": "server_form.long_form_panel",
                    "layer": 2,
                    "bindings": [
                        {"binding_name": "#title_text"},
                        {"binding_type": "view", "source_property_name": not_ours, "target_property_name": "#visible"}]}},
                {"vtx_long_form@server_form.vtx_long_form": {
                    "bindings": [
                        {"binding_name": "#title_text"},
                        {"binding_type": "view", "source_property_name": is_ours, "target_property_name": "#visible"}]}},
            ]},
        "vtx_long_form": {
            "type": "panel",
            "size": [264, 232],
            "layer": 2,
            "controls": [
                {"shadow": {"type": "image", "texture": "textures/ui/screen_background", "size": ["100% + 6px", "100% + 6px"],
                            "alpha": 0.55, "layer": 0}},
                {"frame": {"type": "image", "texture": f"{tex}/panel", "size": ["100%", "100%"], "layer": 1}},
                {"header": {"type": "image", "texture": f"{tex}/header", "size": ["100% - 16px", 22],
                            "anchor_from": "top_middle", "anchor_to": "top_middle", "offset": [0, 7], "layer": 2,
                            "controls": [
                                {"title": {"type": "label", "text": "#vtx_title", "color": [1.0, 0.9, 0.55],
                                           "shadow": True, "layer": 3, "font_scale_factor": 1.0,
                                           "text_alignment": "center", "size": ["100% - 30px", 10],
                                           "anchor_from": "center", "anchor_to": "center", "offset": [0, 1],
                                           "bindings": [
                                               {"binding_name": "#title_text"},
                                               {"binding_type": "view",
                                                "source_property_name": f"(#title_text - '{UI_MARKER}')",
                                                "target_property_name": "#vtx_title"}]}}]}},
                {"close@common.close_button": {"$close_button_offset": [-9, 10], "layer": 6}},
                {"body_area": {"type": "panel", "size": ["100% - 20px", "100% - 42px"], "offset": [0, 34],
                               "anchor_from": "top_middle", "anchor_to": "top_middle", "layer": 2,
                               "controls": [{"scroll@common.scrolling_panel": {
                                   "anchor_to": "top_left", "anchor_from": "top_left",
                                   "$show_background": False,
                                   "size": ["100%", "100%"],
                                   "$scrolling_content": "server_form.vtx_scroll_content",
                                   "$scroll_size": [5, "100% - 4px"],
                                   "$scrolling_pane_size": ["100% - 4px", "100% - 2px"],
                                   "$scrolling_pane_offset": [2, 0],
                                   "$scroll_bar_right_padding_size": [0, 0]}}]}},
            ]},
        "vtx_scroll_content": {
            "type": "stack_panel",
            "size": ["100% - 4px", "100%c"],
            "orientation": "vertical",
            "anchor_from": "top_left",
            "anchor_to": "top_left",
            "controls": [
                {"body_text": {"type": "label", "text": "#form_text", "color": [0.86, 0.78, 0.96], "shadow": True,
                               "size": ["100% - 6px", "default"], "offset": [3, 0],
                               "anchor_from": "top_left", "anchor_to": "top_left",
                               "bindings": [{"binding_name": "#form_text"}]}},
                {"gap": {"type": "panel", "size": ["100%", 5]}},
                {"buttons_panel": {
                    "type": "stack_panel",
                    "size": ["100%", "100%c"],
                    "orientation": "vertical",
                    "anchor_from": "top_left",
                    "anchor_to": "top_left",
                    "factory": {"name": "buttons", "control_ids": {
                        "button": "server_form.vtx_button",
                        "label": "@server_form.dynamic_label",
                        "header": "@server_form.dynamic_header",
                        "divider": "@settings_common.option_group_section_divider"}},
                    "collection_name": "form_buttons",
                    "bindings": [{"binding_name": "#form_button_contents", "binding_name_override": "#collection_length"}]}},
            ]},
        "vtx_button": {
            "type": "panel",
            "size": ["100%", 32],
            "controls": [
                {"vtx_button_main@common.button": {
                    "size": ["100%", 30],
                    "anchor_from": "top_left", "anchor_to": "top_left",
                    "$pressed_button_name": "button.form_button_click",
                    "bindings": [{"binding_type": "collection_details", "binding_collection_name": "form_buttons"}],
                    "controls": [
                        {"default": {"type": "image", "texture": f"{tex}/button_default", "layer": 1}},
                        {"hover": {"type": "image", "texture": f"{tex}/button_hover", "layer": 1}},
                        {"pressed": {"type": "image", "texture": f"{tex}/button_pressed", "layer": 1}}]}},
                {"icon": {
                    "type": "image", "size": [22, 22], "offset": [5, -1], "layer": 4,
                    "anchor_from": "left_middle", "anchor_to": "left_middle",
                    "bindings": [
                        {"binding_name": "#form_button_texture", "binding_name_override": "#texture",
                         "binding_type": "collection", "binding_collection_name": "form_buttons"},
                        {"binding_name": "#form_button_texture_file_system", "binding_name_override": "#texture_file_system",
                         "binding_type": "collection", "binding_collection_name": "form_buttons"},
                        {"binding_type": "view", "source_property_name": "(not ((#texture = '') or (#texture = 'loading')))",
                         "target_property_name": "#visible"}]}},
                {"label": {
                    "type": "label", "text": "#form_button_text", "color": [0.98, 0.93, 1.0], "shadow": True,
                    "size": ["100% - 38px", "default"], "offset": [32, -1], "layer": 4,
                    "anchor_from": "left_middle", "anchor_to": "left_middle",
                    "bindings": [{"binding_name": "#form_button_text", "binding_type": "collection",
                                  "binding_collection_name": "form_buttons"}]}},
            ]},
    }


# ===================================================================== BUILD
LANG = {
    f"entity.{NS}:pet_hydra.name": "Hydra Companion",
    f"item.spawn_egg.entity.{NS}:pet_hydra.name": "Spawn Hydra Hatchling",
    f"item.{NS}:bond_horn.name": "§dBond Horn",
    f"item.{NS}:rift_compass.name": "§5Rift Compass",
    f"action.interact.{NS}.feed_pet": "Feed",
}


def build(BP, RP):
    M = pet_model()
    A = anims.build_all()
    anc = anchors(M, A)
    seat = seat_position(anc)
    # RP: geometry + textures
    W(f'{RP}/models/entity/{NS}_pet_hydra.geo.json', M.to_json(vis_w=64, vis_h=48, vis_off=(0, 12, 0)))
    tx = pet_textures(M)
    os.makedirs(f'{RP}/textures/entity/{NS}', exist_ok=True)
    for k, im in tx.items():
        im.save(f'{RP}/textures/entity/{NS}/pet_hydra_{k}.png')
    W(f'{RP}/entity/{NS}_pet_hydra.entity.json', rp_entity())
    W(f'{RP}/animation_controllers/{NS}_pet_hydra.animation_controllers.json', rp_controllers())
    W(f'{RP}/render_controllers/{NS}_pet_hydra.render_controllers.json', rp_render_controller())
    write_ui(RP)
    item_tex = {}
    os.makedirs(f'{RP}/textures/items', exist_ok=True)
    for name in ('bond_horn', 'rift_compass'):
        src = os.path.join(ICON_SRC, name + '.png')
        dst = f'{RP}/textures/items/{NS}_{name}.png'
        if os.path.exists(src):
            shutil.copy(src, dst)
        else:
            ui_icon('call' if name == 'bond_horn' else 'travel').save(dst)
        item_tex[f'{NS}_{name}'] = {"textures": f"textures/items/{NS}_{name}"}
    # BP
    W(f'{BP}/entities/{NS}_pet_hydra.json', bp_entity(seat))
    for k, v in bp_items().items():
        W(f'{BP}/items/{NS}_pet_{k}.json', v)
    for k, v in bp_recipes().items():
        W(f'{BP}/recipes/{NS}_pet_{k}.json', v)
    W(f'{BP}/scripts/pet_data.js', pet_data_js(anc))
    H = gen_hatch.build(BP, RP)      # the boss hatchlings + their eggs
    return {'lang': {**LANG, **H['lang']}, 'sounds': H['sounds'], 'item_textures': {**item_tex, **H['item_textures']},
            'terrain_textures': H['terrain_textures'], 'model': M, 'textures': tx, 'anchors': anc, 'seat': seat}


if __name__ == '__main__':
    import tempfile
    d = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp(prefix='petbuild_')
    r = build(f'{d}/BP', f'{d}/RP')
    print('built into', d, 'seat', r['seat'])
    print('anchors hover', r['anchors']['hover'])
