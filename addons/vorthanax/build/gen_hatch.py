"""BOSS HATCHLINGS slice: the pups of Pyrathrax, Gorgauth, Cinderwake, Skarnox and the Wither Lord and the eggs they
hatch from.
Called by gen_pet.build() (it shares the pet's UI, horn and records); writes its own files and hands back
{'lang', 'sounds', 'item_textures', 'terrain_textures'} for the main builder to merge.

Per pup: BP entity vorthanax:pet_<key> (baby / juvenile / adult groups, rideable adult, tame + heal items,
AI that only ever targets hostile things), RP client entity (scale by vorthanax:growth, the parent's painter
on a chibi model from hatch_model.py, rigid animations from hatch_anims.py, saddle shown when grown, the
Skarnox pup's crystal charge overlay), spawn egg, sounds (the parent's voice, pitched up). The Wither Lord's pup
floats (its model hovers over its feet' box) and is never hurt by wither; its soul skulls are a particle
(vorthanax:hatch_soul_skull on the Soulspire sheet).
Per egg: block vorthanax:<egg> with its own geometry and 16x16 textures (+3 crack stages), loot table,
terrain texture, block sound; the Cinder Egg (Pyrathrax) is restyled in place.
hatch_data.js: scale, seat, mouths, crystal tops, ability timings for scripts/hatchlings.js."""
import os, sys, json, math
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hatch_model, hatch_anims, hatch_paint, soul_fx
from geo import bone_matrices, to3
from molang import pose_from_anims

NS = 'vorthanax'
KEYS = ['pyrathrax', 'gorgauth', 'cinderwake', 'skarnox', 'witherlord']
SEAT_DROP = 0.3       # blocks between the saddle top and the rider's seat point

INFO = {
    'pyrathrax': dict(egg='cinder_egg', egg_name='§6Cinder Egg', name='Pyrathrax Pup', parent='Pyrathrax',
                      tame='ember_scale', hp=(30, 90, 220), dmg=(3, 7, 14), speed=(0.28, 0.28, 0.26),
                      box=((0.7, 0.6), (1.2, 1.0), (2.0, 1.8)), fire=True, colors=('#1c100c', '#ff7a1e'),
                      map='#3A1408', light=6),
    'gorgauth': dict(egg='titan_egg', egg_name='§6Titan Egg', name='Gorgauth Pup', parent='Gorgauth',
                     tame='ember_crystal', hp=(36, 110, 260), dmg=(4, 9, 18), speed=(0.27, 0.27, 0.25),
                     box=((0.8, 0.7), (1.3, 1.2), (2.2, 2.0)), fire=True, colors=('#2b2626', '#a05ae0'),
                     map='#2B2626', light=5),
    'cinderwake': dict(egg='leviathan_egg', egg_name='§bLeviathan Egg', name='Cinderwake Pup', parent='Cinderwake',
                       tame='tide_scale', hp=(30, 90, 220), dmg=(3, 7, 14), speed=(0.28, 0.28, 0.27),
                       box=((0.7, 0.5), (1.1, 0.8), (1.8, 1.3)), fire=False, colors=('#0e2340', '#58f0ff'),
                       map='#0E2340', light=6),
    'skarnox': dict(egg='tyrant_egg', egg_name='§aTyrant Egg', name='Skarnox Pup', parent='Skarnox',
                    tame='tyrant_scale', hp=(30, 90, 230), dmg=(3, 8, 15), speed=(0.29, 0.29, 0.27),
                    box=((0.6, 0.9), (0.9, 1.5), (1.4, 2.6)), fire=False, colors=('#1b211a', '#7ceb5a'),
                    map='#1B211A', light=7),
    'witherlord': dict(egg='soul_egg', egg_name='§3Soul Egg', name='Wither Lord Pup', parent='Wither Lord',
                       tame='soul_ember', hp=(30, 90, 240), dmg=(3, 8, 15), speed=(0.28, 0.28, 0.27),
                       box=((0.6, 1.0), (0.9, 1.7), (1.3, 2.7)), fire=False, colors=('#141018', '#3cc6be'),
                       map='#0B5258', light=8, flyer=True),
}
STAGE_G = (0.0, 0.35, 1.0)


def W(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        if isinstance(obj, str):
            f.write(obj)
        else:
            json.dump(obj, f, indent=2)


def scale_at(key, g):
    b, k = hatch_model.SCALE[key]
    return b + k * g


# ===================================================================== anchors
def _eval(M, A, lst, pts, g=1.0):
    pose = pose_from_anims([(A['base'], 0.0)] + lst, {'Q': {'life_time': 0.0}, 'P': {f'{NS}:growth': g}})
    mats = bone_matrices(M, pose)
    out = []
    for bone, p in pts:
        q = mats[bone] @ np.r_[to3(p), 1.0]
        out.append([round(-q[0] / 16.0, 3), round(q[1] / 16.0, 3), round(-q[2] / 16.0, 3)])   # +x left, +z forward
    return out


def anchors(key, M, A):
    """blocks at render scale 1 (the script multiplies by the live scale): x left, y up, z forward"""
    fire = hatch_anims.FIRE[key]
    sd = M.bones['saddle'].locators['seat']
    ride = [(A['fly'], 0.0)] if 'fly' in A else [(A['idle'], 0.0)]        # the Wither Lord's pup leans in to fly
    seat_local = _eval(M, A, ride, [('saddle', tuple(sd))])[0]
    s = scale_at(key, 1.0)
    seat = [0.0, round(seat_local[1] * s - SEAT_DROP, 2), round(seat_local[2] * s, 2)]
    if key == 'pyrathrax':
        mpts = [(f'head_{h}', tuple(M.bones[f'head_{h}'].locators[f'mouth_{h}'])) for h in 'lcr']
    elif key == 'witherlord':       # the crowned skull and the two little ones each spit a skull
        mpts = [('head', tuple(M.bones['head'].locators['mouth']))] + \
               [(f'shead_{s}', tuple(M.bones[f'shead_{s}'].locators[f'mouth_{s}'])) for s in 'lr']
    else:
        mpts = [('head', tuple(M.bones['head'].locators['mouth']))]
    out = {'seat': seat, 'mouths': _eval(M, A, [(A['idle'], 0.0), (A['ability'], fire)], mpts),
           'mouths_idle': _eval(M, A, [(A['idle'], 0.0)], mpts)}
    if key == 'gorgauth':
        out['fists'] = _eval(M, A, [(A['idle'], 0.0), (A['ability'], fire)],
                             [(f'fore_{s}', tuple(M.bones[f'fore_{s}'].locators[f'fist_{s}'])) for s in 'lr'])
    if key == 'skarnox':
        out['crystals'] = _eval(M, A, [(A['idle'], 0.0)],
                                [(n, tuple(M.bones[n].locators[f'{n}_top'])) for n, *_r in hatch_model.CRYSTALS])
    if key == 'cinderwake':
        out['vents'] = _eval(M, A, [(A['idle'], 0.0)], [('body', tuple(M.bones['body'].locators[f'vent{i}'])) for i in range(3)])
    if key == 'pyrathrax':
        out['crown'] = _eval(M, A, [(A['idle'], 0.0)], [('body', tuple(M.bones['body'].locators['crown']))])[0]
    if key == 'witherlord':
        out['mouths_fly'] = _eval(M, A, [(A['fly'], 0.0), (A['ability'], fire)], mpts)
        out['orb'] = _eval(M, A, [(A['idle'], 0.0), (A['ability'], fire)], [('scepter', tuple(M.bones['scepter'].locators['orb']))])[0]
        out['wisp'] = _eval(M, A, [(A['idle'], 0.0)], [('wisp', tuple(M.bones['wisp'].locators['wisp']))])[0]
        out['heart'] = _eval(M, A, [(A['idle'], 0.0)], [('chest', tuple(M.bones['chest'].locators['heart']))])[0]
    return out


def data_js(all_anc):
    D = {}
    for k in KEYS:
        I = INFO[k]
        D[k] = {
            'entity': f'{NS}:pet_{k}', 'egg': f'{NS}:{I["egg"]}', 'scale': list(hatch_model.SCALE[k]),
            'fireTicks': int(round(hatch_anims.FIRE[k] * 20)), 'lenTicks': int(round(hatch_anims.ABILITY_LEN[k] * 20)),
            **all_anc[k]}
    D['cinderwake']['jetEndTicks'] = int(round(hatch_anims.JET_END * 20))
    D['skarnox']['chargeEndTicks'] = int(round(hatch_anims.CHARGE_END * 20))
    D['witherlord']['flyMode'] = hatch_anims.MODES['fly']
    js = ("// generated by build/gen_hatch.py - boss hatchling anchors (blocks at render scale 1: x = left, y = up,\n"
          "// z = forward; multiply by the live scale = scale[0] + scale[1] * growth), seats (adult) and ability timings\n")
    js += "export const HATCH_DATA = " + json.dumps(D, separators=(',', ':')) + ";\n"
    js += "export const HATCH_MODES = " + json.dumps(hatch_anims.MODES) + ";\n"
    js += "export const HATCH_ACTIONS = " + json.dumps(hatch_anims.ACTIONS) + ";\n"
    return js


# ===================================================================== behavior pack
def ds_triggers(key):
    t = [
        {"on_damage": {"filters": {"test": "is_owner", "subject": "other", "value": True}}, "deals_damage": "no"},
        {"on_damage": {"filters": {"any_of": [
            {"test": "is_family", "subject": "other", "value": "vorthanax_pet"},
            {"test": "is_family", "subject": "other", "value": "vorthanax_part"}]}}, "deals_damage": "no"},
        {"cause": "fall", "deals_damage": "no"},
        {"cause": "suffocation", "deals_damage": "no"},
        {"cause": "drowning", "deals_damage": "no"},
    ]
    if INFO[key]['fire']:
        t += [{"cause": "lava", "deals_damage": "no"}, {"cause": "magma", "deals_damage": "no"}]
    if key == 'witherlord':         # a child of the Wither Lord: wither never hurts it (pet.js clears it off its rider)
        t += [{"cause": "wither", "deals_damage": "no"}]
    return {"triggers": t}


FRIENDS = ["player", "vorthanax_pet", "villager", "wandering_trader", "irongolem", "inanimate", "vorthanax_npc"]


def foe_filter():
    """targets the AI may pick: never a player, a villager, the realm folk or another pet"""
    return [{"filters": {"none_of": [{"test": "is_family", "subject": "other", "value": f} for f in FRIENDS]
                         + [{"test": "is_tamed", "subject": "other", "value": True}]},
             "max_dist": 24}]


def bp_entity(key, seat):
    I = INFO[key]

    def stage(i, extra=None):
        w, h = I['box'][i]
        g = {"minecraft:collision_box": {"width": w, "height": h},
             "minecraft:health": {"value": I['hp'][i], "max": I['hp'][i]},
             "minecraft:movement": {"value": I['speed'][i]},
             "minecraft:attack": {"damage": I['dmg'][i]}}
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
        "minecraft:behavior.owner_hurt_by_target": {"priority": 1, "entity_types": foe_filter()},
        "minecraft:behavior.owner_hurt_target": {"priority": 2, "entity_types": foe_filter()},
        "minecraft:behavior.hurt_by_target": {"priority": 3, "entity_types": foe_filter()},
        "minecraft:behavior.melee_attack": {"priority": 3, "speed_multiplier": 1.4, "track_target": True},
    }
    comps = {
        "minecraft:type_family": {"family": ["vorthanax_pet", "mob"]},
        "minecraft:nameable": {"always_show": False, "allow_name_tag_renaming": True},
        "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_air": True, "breathes_water": True},
        "minecraft:pushable": {"is_pushable": True, "is_pushable_by_piston": True},
        "minecraft:jump.static": {},
        "minecraft:can_climb": {},
        "minecraft:knockback_resistance": {"value": 0.6},
        "minecraft:persistent": {},
        "minecraft:physics": {"has_gravity": True, "has_collision": True},
        "minecraft:damage_sensor": ds_triggers(key),
        "minecraft:tameable": {"probability": 1.0, "tame_items": f"{NS}:{I['tame']}",
                               "tame_event": {"event": f"{NS}:on_tame", "target": "self"}},
        "minecraft:healable": {"force_use": True, "items": [
            {"item": f"{NS}:riftfruit", "heal_amount": 10}, {"item": f"{NS}:{I['tame']}", "heal_amount": 30}]},
        "minecraft:behavior.look_at_player": {"priority": 8, "look_distance": 10, "probability": 0.03},
        "minecraft:behavior.random_look_around": {"priority": 9},
        "minecraft:conditional_bandwidth_optimization": {"default_values": {
            "max_optimized_distance": 80.0, "max_dropped_ticks": 0, "use_motion_prediction_hints": True}},
        "minecraft:experience_reward": {"on_death": "0"},
    }
    if key == 'cinderwake':     # a sea pup: swims (fast) as well as it walks
        comps.update({
            "minecraft:movement.amphibious": {"max_turn": 15},
            "minecraft:navigation.generic": {"can_path_over_water": False, "can_swim": True, "can_walk": True,
                                             "can_breach": True, "can_sink": False, "avoid_damage_blocks": True},
            "minecraft:underwater_movement": {"value": 0.32},
            "minecraft:water_movement": {"drag_factor": 0.4},
            "minecraft:behavior.random_swim": {"priority": 8, "speed_multiplier": 1.0, "xz_dist": 10, "y_dist": 4},
        })
    else:
        comps.update({
            "minecraft:movement.basic": {},
            "minecraft:navigation.walk": {"can_path_over_water": True, "avoid_damage_blocks": True,
                                          "can_open_doors": False, "can_pass_doors": True},
            "minecraft:behavior.float": {"priority": 0},
        })
    if I['fire']:
        comps["minecraft:fire_immune"] = {}
    groups = {}
    ev_spawn = [f"{NS}:baby", f"{NS}:wild"]
    ev_mount = {"remove": {"component_groups": [f"{NS}:ai", f"{NS}:wild"]}}
    ev_dismount = {"add": {"component_groups": [f"{NS}:ai"]}}
    if I.get('flyer'):          # a flying mount: no gravity while ridden (the script flies it), back to walking after
        del comps["minecraft:physics"]
        groups = {f"{NS}:grounded": {"minecraft:physics": {"has_gravity": True, "has_collision": True}},
                  f"{NS}:flight": {"minecraft:physics": {"has_gravity": False, "has_collision": True}}}
        ev_spawn = ev_spawn + [f"{NS}:grounded"]
        ev_mount = {"add": {"component_groups": [f"{NS}:flight"]},
                    "remove": {"component_groups": [f"{NS}:ai", f"{NS}:wild", f"{NS}:grounded"]}}
        ev_dismount = {"add": {"component_groups": [f"{NS}:ai", f"{NS}:grounded"]},
                       "remove": {"component_groups": [f"{NS}:flight"]}}
    props = {
        f"{NS}:growth": {"type": "float", "range": [0.0, 1.0], "default": 0.0, "client_sync": True},
        f"{NS}:mode": {"type": "int", "range": [0, 3], "default": 0, "client_sync": True},
        f"{NS}:action": {"type": "int", "range": [0, 7], "default": 0, "client_sync": True},
    }
    if key == 'skarnox':
        props[f"{NS}:charge"] = {"type": "int", "range": [0, 7], "default": 0, "client_sync": True}
    return {"format_version": "1.21.100", "minecraft:entity": {
        "description": {"identifier": f"{NS}:pet_{key}", "is_spawnable": True, "is_summonable": True,
                        "properties": props},
        "component_groups": {
            f"{NS}:baby": stage(0),
            f"{NS}:juvenile": stage(1),
            f"{NS}:adult": stage(2, rideable),
            f"{NS}:ai": ai,
            f"{NS}:wild": {"minecraft:behavior.random_stroll": {"priority": 7, "speed_multiplier": 0.8}},
            **groups,
        },
        "components": comps,
        "events": {
            "minecraft:entity_spawned": {"add": {"component_groups": ev_spawn}},
            f"{NS}:on_tame": {"add": {"component_groups": [f"{NS}:ai"]}, "remove": {"component_groups": [f"{NS}:wild"]}},
            f"{NS}:to_baby": {"add": {"component_groups": [f"{NS}:baby"]},
                              "remove": {"component_groups": [f"{NS}:juvenile", f"{NS}:adult"]}},
            f"{NS}:to_juvenile": {"add": {"component_groups": [f"{NS}:juvenile"]},
                                  "remove": {"component_groups": [f"{NS}:baby", f"{NS}:adult"]}},
            f"{NS}:to_adult": {"add": {"component_groups": [f"{NS}:adult"]},
                               "remove": {"component_groups": [f"{NS}:baby", f"{NS}:juvenile"]}},
            f"{NS}:mounted": ev_mount,
            f"{NS}:dismounted": ev_dismount,
            f"{NS}:stay": {"remove": {"component_groups": [f"{NS}:ai", f"{NS}:wild"]}},
            f"{NS}:follow": {"add": {"component_groups": [f"{NS}:ai"]}},
        }}}


# ===================================================================== resource pack
def anim_json(key, A):
    out = {}
    for name, an in A.items():
        out[f'animation.{NS}.pet_{key}.{name}'] = an
    return {"format_version": "1.8.0", "animations": out}


def controllers(key, A):
    modes = {m: v for m, v in hatch_anims.MODES.items() if m in A}
    st = {}
    for nm, v in modes.items():
        st[nm] = {"animations": [nm],
                  "transitions": [{o: f"q.property('{NS}:mode') == {ov}"} for o, ov in modes.items() if o != nm],
                  "blend_transition": 0.25}
    acts = hatch_anims.ACTIONS
    ast = {"none": {"transitions": [{nm: f"q.property('{NS}:action') == {v}"} for nm, v in acts.items()]}}
    for nm, v in acts.items():
        ast[nm] = {"animations": [nm], "transitions": [{"none": f"q.property('{NS}:action') != {v}"}],
                   "blend_transition": 0.15}
    return {"format_version": "1.10.0", "animation_controllers": {
        f"controller.animation.{NS}.pet_{key}.locomotion": {"initial_state": "idle", "states": st},
        f"controller.animation.{NS}.pet_{key}.action": {"initial_state": "none", "states": ast}}}


def render_controllers(key, leaves):
    rc = {f"controller.render.{NS}.pet_{key}": {
        "geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"],
        "part_visibility": [{"*": True}, {"saddle": f"q.property('{NS}:growth') >= 0.999"}]}}
    if leaves:
        vis = [{"*": True}] + [{leaf: expr} for leaf, _, _, expr in leaves] + \
              [{"saddle": f"q.property('{NS}:growth') >= 0.999"}]
        rc[f"controller.render.{NS}.pet_{key}_glow"] = {
            "geometry": "Geometry.glow", "materials": [{"*": "Material.glow"}], "textures": ["Texture.glow"],
            "ignore_lighting": True, "part_visibility": vis}
    return {"format_version": "1.10.0", "render_controllers": rc}


def rp_entity(key, A, leaves):
    I = INFO[key]
    b, k = hatch_model.SCALE[key]
    an = {n: f"animation.{NS}.pet_{key}.{n}" for n in A}
    an['locomotion'] = f"controller.animation.{NS}.pet_{key}.locomotion"
    an['action'] = f"controller.animation.{NS}.pet_{key}.action"
    d = {"identifier": f"{NS}:pet_{key}",
         "materials": {"default": "entity_emissive_alpha"},
         "textures": {"default": f"textures/entity/{NS}/pet_{key}"},
         "geometry": {"default": f"geometry.{NS}.pet_{key}"},
         "scripts": {"scale": f"{b} + {k} * q.property('{NS}:growth')", "animate": ["base", "locomotion", "action"]},
         "animations": an,
         "render_controllers": [f"controller.render.{NS}.pet_{key}"],
         "spawn_egg": {"base_color": I['colors'][0], "overlay_color": I['colors'][1]},
         "enable_attachables": False}
    if leaves:
        d["materials"]["glow"] = "entity_emissive_alpha"
        d["textures"]["glow"] = f"textures/entity/{NS}/pet_{key}_glow"
        d["geometry"]["glow"] = f"geometry.{NS}.pet_{key}_glow"
        d["render_controllers"].append({f"controller.render.{NS}.pet_{key}_glow": f"q.property('{NS}:charge') > 0"})
    return {"format_version": "1.10.0", "minecraft:client_entity": {"description": d}}


# ===================================================================== eggs
# stacked boxes (origin, size) in block px; per-face uvs wrap a 16x16 texture whose rows run top (v 0) to
# bottom (v 16) of the egg, like gen_world.egg_geo
EGG_SHAPES = {
    # Pyrathrax: a stepped basalt-and-gold shell, a little crater on top
    'cinder_egg': [((-3, 0, -3), (6, 1, 6)), ((-4, 1, -4), (8, 2, 8)), ((-5.5, 3, -5.5), (11, 2, 11)),
                   ((-4.5, 5, -4.5), (9, 3, 9)), ((-3.5, 8, -3.5), (7, 2, 7)), ((-2.5, 10, -2.5), (5, 1, 5)),
                   ((-2.5, 11, -2.5), (1, 1, 5)), ((1.5, 11, -2.5), (1, 1, 5)), ((-1.5, 11, -2.5), (3, 1, 1)),
                   ((-1.5, 11, 1.5), (3, 1, 1))],
    # Gorgauth: a squat basalt boulder with two obsidian horn nubs
    'titan_egg': [((-4, 0, -4), (8, 1, 8)), ((-5.5, 1, -5.5), (11, 4, 11)), ((-5, 5, -5), (10, 3, 10)),
                  ((-4, 8, -4), (8, 2, 8)), ((-2.5, 10, -2.5), (5, 1, 5)), ((-2.5, 11, -1.5), (1, 2, 1)),
                  ((1.5, 11, -1.5), (1, 2, 1))],
    # Cinderwake: a tall sea egg crowned by a small reef stack
    'leviathan_egg': [((-3, 0, -3), (6, 1, 6)), ((-4, 1, -4), (8, 3, 8)), ((-4.5, 4, -4.5), (9, 4, 9)),
                      ((-4, 8, -4), (8, 3, 8)), ((-3, 11, -3), (6, 1, 6)), ((-2, 12, -2), (4, 1, 4)),
                      ((-1, 13, -1), (2, 2, 2))],
    # Skarnox: a dark egg split by green fission crystals
    'tyrant_egg': [((-3, 0, -3), (6, 1, 6)), ((-4, 1, -4), (8, 2, 8)), ((-5, 3, -5), (10, 5, 10)),
                   ((-4, 8, -4), (8, 3, 8)), ((-3, 11, -3), (6, 1, 6)), ((-2, 12, -2), (4, 1, 4)),
                   ((4.5, 5, -1), (2, 4, 2)), ((-6.5, 4, 0), (2, 3, 2)), ((-1, 10, 3.5), (2, 3, 2)),
                   ((0, 13, -1), (1, 2, 1))],
    # the Wither Lord: a black-bone egg ringed by a gilded crown of five little spires, soul fire in its cracks
    'soul_egg': [((-3, 0, -3), (6, 1, 6)), ((-4, 1, -4), (8, 3, 8)), ((-4.5, 4, -4.5), (9, 4, 9)),
                 ((-4, 8, -4), (8, 2, 8)), ((-3.5, 10, -3.5), (7, 1, 7)), ((-2.5, 11, -2.5), (5, 1, 5)),
                 ((-0.5, 12, -3), (1, 3, 1)), ((-2.5, 12, -3), (1, 2, 1)), ((1.5, 12, -3), (1, 2, 1)),
                 ((-3, 11, 0), (1, 2, 1)), ((2, 11, 0), (1, 2, 1))],
}
EGG_BOX = {'cinder_egg': (11, 12), 'titan_egg': (11, 13), 'leviathan_egg': (9, 15), 'tyrant_egg': (13, 15),
           'soul_egg': (9, 15)}


def egg_geo(egg):
    cubes = []
    for (ox, oy, oz), (sx, sy, sz) in EGG_SHAPES[egg]:
        def f(w, h, u=0, v=0):
            return {"uv": [u, v], "uv_size": [min(16, w), min(16, h)]}
        top = max(0, 16 - oy - sy)
        cubes.append({"origin": [ox, oy, oz], "size": [sx, sy, sz], "uv": {
            "north": f(sx, sy, 0, top), "south": f(sx, sy, 3, top), "east": f(sz, sy, 5, top), "west": f(sz, sy, 2, top),
            "up": f(sx, sz, 3, 2), "down": f(sx, sz, 3, 2)}})
    return {"format_version": "1.12.0", "minecraft:geometry": [{
        "description": {"identifier": f"geometry.{NS}.{egg}", "texture_width": 16, "texture_height": 16,
                        "visible_bounds_width": 2, "visible_bounds_height": 2, "visible_bounds_offset": [0, 0.5, 0]},
        "bones": [{"name": "egg", "pivot": [0, 0, 0], "cubes": cubes}]}]}


def egg_block_json(key):
    I = INFO[key]
    egg = I['egg']
    w, h = EGG_BOX[egg]
    perms = [{"condition": f"q.block_state('{NS}:crack') == {k}",
              "components": {"minecraft:material_instances": {
                  "*": {"texture": f"{NS}_{egg}_crack{k}", "render_method": "alpha_test"}}}} for k in range(1, 4)]
    return {"format_version": "1.21.100", "minecraft:block": {
        "description": {"identifier": f"{NS}:{egg}", "menu_category": {"category": "nature"},
                        "states": {f"{NS}:crack": [0, 1, 2, 3]}},
        "components": {
            "minecraft:geometry": f"geometry.{NS}.{egg}",
            "minecraft:material_instances": {"*": {"texture": f"{NS}_{egg}", "render_method": "alpha_test"}},
            "minecraft:collision_box": {"origin": [-w / 2, 0, -w / 2], "size": [w, h, w]},
            "minecraft:selection_box": {"origin": [-w / 2, 0, -w / 2], "size": [w, h, w]},
            "minecraft:destructible_by_mining": {"seconds_to_destroy": 1.0},
            "minecraft:destructible_by_explosion": {"explosion_resistance": 1200},
            "minecraft:light_emission": I['light'],
            "minecraft:light_dampening": 0,
            "minecraft:map_color": I['map'],
            "minecraft:loot": f"loot_tables/{NS}/blocks/{egg}.json",
            "minecraft:tick": {"interval_range": [300, 420], "looping": True},
            f"{NS}:hydra_egg": {},
        },
        "permutations": perms}}


def _hx(*cs):
    return np.array([[int(c[i:i + 2], 16) for i in (1, 3, 5)] for c in cs], float)


EGG_PAL = {
    'cinder_egg': dict(base=_hx('#120c0c', '#1d1516', '#2a1f1d', '#382a27', '#4a3833'), accent=_hx('#6b460c', '#b0801c', '#ecc444'),
                       glow=_hx('#741a05', '#ec6612', '#ffc252', '#fff0b0')),
    'titan_egg': dict(base=_hx('#1d1b1f', '#2b2729', '#3b3534', '#4d4542', '#615753'), accent=_hx('#1f132e', '#382352', '#5f3e86'),
                      glow=_hx('#7a1705', '#e05a10', '#ffbb3a', '#fff0b0')),
    'leviathan_egg': dict(base=_hx('#0a1a30', '#10284a', '#183a66', '#245089', '#3468a8'), accent=_hx('#9aa6a8', '#c9d2d0', '#eef4f0'),
                          glow=_hx('#0f6c80', '#22c2e0', '#7af4ff', '#e6ffff')),
    'tyrant_egg': dict(base=_hx('#101410', '#181e17', '#222a20', '#2e382b', '#3c4838'), accent=_hx('#2e5a1e', '#4e9a2e', '#7ceb5a'),
                       glow=_hx('#2a7a1a', '#5ad83a', '#a6ff7a', '#f0ffe0')),
    'soul_egg': dict(base=_hx('#0b0a0c', '#141118', '#1c1822', '#26202e', '#322a3c'), accent=_hx('#7f5d22', '#b9923a', '#e8cb76'),
                     glow=_hx('#0b5258', '#22aaa6', '#6ce0d6', '#e6fffb')),
}
# crack paths (x, y) on the 16x16 wrap, one list per stage, drawn cumulatively
CRACKS = [[(7, 6), (8, 7), (8, 8), (9, 9), (9, 10), (10, 11)],
          [(3, 5), (4, 6), (4, 7), (5, 8), (12, 6), (12, 7), (13, 8), (13, 9), (6, 9), (6, 10)],
          [(2, 9), (3, 10), (3, 11), (11, 3), (11, 4), (10, 5), (14, 10), (14, 11), (7, 12), (8, 13), (5, 3), (6, 4)]]


def _rnd(i, j, s):
    h = (np.asarray(i, np.int64) * 374761393 + np.asarray(j, np.int64) * 668265263 + s * 2654435761) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return (h & 0xFFFF) / 65535.0


def egg_texture(egg, stage):
    P = EGG_PAL[egg]
    jj, ii = np.mgrid[0:16, 0:16]
    r = _rnd(ii, jj, 7)
    base = P['base']
    if egg == 'cinder_egg':        # blackstone plates, gold flecks, a gilded band, magma veins
        idx = 2 + np.round((r - 0.5) * 2) - ((ii + (jj // 3) * 2) % 5 == 0) + (jj % 3 == 0) * 0.6
        rgb = base[np.clip(idx, 0, 4).astype(int)]
        fl = _rnd(ii * 3, jj, 9) > 0.9
        rgb[fl] = P['accent'][1]
        band = (jj >= 11) & (jj <= 12)
        rgb[band] = P['accent'][np.clip(1 + (jj[band] == 11) + np.round(r[band] - 0.5), 0, 2).astype(int)]
        vein = ((ii * 2 + jj) % 9 == 0) & (jj < 10) & (r > 0.35)
        rgb[vein] = P['glow'][1]
    elif egg == 'titan_egg':       # vertical basalt columns, obsidian specks, a smouldering seam
        idx = 2 + (ii % 3 == 0) * 1.0 - (ii % 3 == 2) * 1.0 + np.round(_rnd(ii, jj // 2, 3) - 0.5)
        rgb = base[np.clip(idx, 0, 4).astype(int)]
        ob = _rnd(ii // 2, jj // 2, 11) > 0.82
        rgb[ob] = P['accent'][np.clip(np.round(r[ob] * 2), 0, 2).astype(int)]
        seam = (np.abs(ii - 8 - np.round(np.sin(jj * 0.9) * 2)) < 0.6) & (jj > 7)
        rgb[seam] = P['glow'][1]
    elif egg == 'leviathan_egg':   # navy shingles, a pale belly band, cyan dots, reef rock at the crown
        idx = 2 + ((ii + (jj % 2) * 2) % 4 == 0) * 1.0 - (jj % 2 == 1) * 0.6 + np.round(r - 0.5)
        rgb = base[np.clip(idx, 0, 4).astype(int)]
        dots = ((ii + jj * 3) % 7 == 0) & (jj % 3 == 1)
        rgb[dots] = P['glow'][2]
        reef = (jj <= 3) | (_rnd(ii, jj, 4) > 0.93)
        rgb[reef & (jj <= 4)] = P['accent'][np.clip(np.round(r[reef & (jj <= 4)] * 2), 0, 2).astype(int)]
    elif egg == 'soul_egg':        # black bone, faint soul runes and specks, a gilded band and crown at the top
        idx = 2 + np.round((r - 0.5) * 2) - ((ii * 3 + jj) % 7 == 0) + (jj % 4 == 1) * 0.6
        rgb = base[np.clip(idx, 0, 4).astype(int)]
        rune = (ii % 5 == 2) & (jj >= 8) & (jj <= 13) & (r > 0.3)
        rgb[rune] = P['glow'][0]
        speck = (_rnd(ii, jj * 5, 17) > 0.9) & (jj > 7)
        rgb[speck] = P['glow'][1]
        gold = jj <= 6
        rgb[gold] = P['accent'][np.clip(1 + (jj[gold] == 5) - (jj[gold] == 4) + np.round(r[gold] - 0.5), 0, 2).astype(int)]
    else:                          # charcoal hide, moss, green crystal glints
        idx = 2 + np.round((r - 0.5) * 2.2) - ((ii * 2 + jj) % 6 == 0)
        rgb = base[np.clip(idx, 0, 4).astype(int)]
        moss = _rnd(ii // 2, jj // 3, 5) > 0.78
        rgb[moss] = P['accent'][0]
        gl = _rnd(ii, jj * 7, 13) > 0.92
        rgb[gl] = P['accent'][2]
    rgba = np.concatenate([rgb, np.full((16, 16, 1), 255.0)], 2)
    pts = [p for s in CRACKS[:stage] for p in s]
    for i, (x, y) in enumerate(pts):
        rgba[y, x, :3] = P['glow'][3 if i % 3 == 1 else 2]
        if x + 1 < 16 and (x + 1, y) not in pts:
            rgba[y, x + 1, :3] = P['glow'][0]
    return Image.fromarray(np.clip(rgba, 0, 255).round().astype(np.uint8), 'RGBA')


def egg_icon(egg):
    """a 32x32 menu / codex icon: the egg's silhouette filled with its shell texture, outlined"""
    tex = np.asarray(egg_texture(egg, 1).resize((32, 32), Image.NEAREST)).astype(float)
    out = np.zeros((32, 32, 4))
    jj, ii = np.mgrid[0:32, 0:32]
    cx, cy = 15.5, 17.5
    rx = np.where(jj < cy, 9.5, 11.0)
    ry = np.where(jj < cy, 13.0, 11.0)
    inside = ((ii - cx) / rx) ** 2 + ((jj - cy) / ry) ** 2 <= 1.0
    edge = inside & ~(((ii - cx) / (rx - 1.4)) ** 2 + ((jj - cy) / (ry - 1.4)) ** 2 <= 1.0)
    out[inside] = tex[inside]
    lit = inside & (ii < cx - 3) & (jj < cy - 3) & (((ii - cx + 5) / 3) ** 2 + ((jj - cy + 7) / 4) ** 2 <= 1)
    out[lit, :3] = np.clip(out[lit, :3] * 1.35 + 20, 0, 255)
    out[edge, :3] = 12
    out[edge, 3] = 255
    return Image.fromarray(np.clip(out, 0, 255).round().astype(np.uint8), 'RGBA')


# ===================================================================== sounds + text
def sounds():
    def cs(files, pitch=1.0, vol=1.0, maxd=48.0, mind=6.0, cat="neutral"):
        return {"category": cat, "max_distance": maxd, "min_distance": mind,
                "sounds": [{"name": f"sounds/vorthanax/{f}", "volume": vol, "pitch": pitch} for f in files]}
    S = {}
    voice = {'pyrathrax': 'py_growl', 'gorgauth': 'roar_hell', 'cinderwake': 'cw_growl', 'skarnox': 'sk_growl'}
    for k, f in voice.items():
        S[f"{NS}.hatch.{k}.chirp"] = cs([f], 1.75, 0.7)
        S[f"{NS}.hatch.{k}.growl"] = cs([f], 1.3, 1.0, 64.0, 8.0)
    S[f"{NS}.hatch.pyrathrax.spit"] = cs(["py_spit"], 1.45, 1.0, 64.0, 8.0)
    S[f"{NS}.hatch.pyrathrax.splat"] = cs(["py_impact"], 1.6, 0.8, 48.0, 6.0)
    S[f"{NS}.hatch.gorgauth.pound"] = cs(["stomp", "quake"], 1.35, 1.0, 64.0, 8.0)
    S[f"{NS}.hatch.cinderwake.jet"] = cs(["cw_lance_fire"], 1.5, 0.9, 64.0, 8.0)
    S[f"{NS}.hatch.cinderwake.splash"] = cs(["cw_bite"], 1.4, 0.8, 48.0, 6.0)
    S[f"{NS}.hatch.skarnox.charge"] = cs(["sk_charge"], 1.6, 0.8, 64.0, 8.0)
    S[f"{NS}.hatch.skarnox.spit"] = cs(["sk_pulse", "fission_blast"], 1.5, 1.0, 64.0, 8.0)
    # each egg cracks with a hint of its parent
    S[f"{NS}.hatch.pyrathrax.egg"] = cs(["py_spit"], 1.9, 0.5, 32.0, 4.0, "block")
    S[f"{NS}.hatch.gorgauth.egg"] = cs(["stomp"], 1.8, 0.6, 32.0, 4.0, "block")
    S[f"{NS}.hatch.cinderwake.egg"] = cs(["cw_vent"], 1.6, 0.6, 32.0, 4.0, "block")
    S[f"{NS}.hatch.skarnox.egg"] = cs(["sk_charge"], 1.9, 0.5, 32.0, 4.0, "block")
    # the Wither Lord's pup: its parent's shriek and roar, pitched up; the soul skulls and their bursts
    S[f"{NS}.hatch.witherlord.chirp"] = cs(["wl_hurt"], 1.8, 0.6)
    S[f"{NS}.hatch.witherlord.growl"] = cs(["wl_roar"], 1.55, 1.0, 64.0, 8.0)
    S[f"{NS}.hatch.witherlord.skulls"] = cs(["wl_skull"], 1.5, 1.0, 64.0, 8.0)
    S[f"{NS}.hatch.witherlord.burst"] = cs(["wl_blast"], 1.7, 0.6, 48.0, 6.0)
    S[f"{NS}.hatch.witherlord.egg"] = cs(["soul_well"], 1.7, 0.6, 32.0, 4.0, "block")
    return S


def particles():
    """the Wither Lord's pup's soul skull: one small skull sprite (Soulspire sheet), re-emitted every tick where the
    skull flies, with the parent's soul-fire trail behind it"""
    return {'hatch_soul_skull': soul_fx.P('hatch_soul_skull', {
        "minecraft:emitter_rate_instant": {"num_particles": 1},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_point": {},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.12},
        "minecraft:particle_appearance_billboard": {"size": [0.42, 0.42], "facing_camera_mode": "rotate_xyz",
                                                    "uv": soul_fx.uv('skull')},
        "minecraft:particle_appearance_tinting": soul_fx.grad((0, "#FFF2FFFF"), (1, "#FF7CF2F0"))})}


def lang():
    L = {}
    for k in KEYS:
        I = INFO[k]
        L[f"entity.{NS}:pet_{k}.name"] = I['name']
        L[f"item.spawn_egg.entity.{NS}:pet_{k}.name"] = f"Spawn {I['name']}"
        L[f"tile.{NS}:{I['egg']}.name"] = I['egg_name']
    return L


# ===================================================================== build
def build_one(key, BP, RP):
    M = hatch_model.build(key)
    A = hatch_anims.build_all(key, M)
    tex = hatch_paint.paint(key, M)
    g = hatch_paint.glow(key, M)
    leaves = g[2] if g else None
    vis = {'pyrathrax': (4, 3, (0, 1, 0)), 'gorgauth': (4, 3, (0, 1, 0)), 'cinderwake': (6, 3, (0, 1, 0)),
           'skarnox': (5, 4, (0, 1.5, 0)), 'witherlord': (4, 4, (0, 1.5, 0))}[key]
    W(f'{RP}/models/entity/{NS}_pet_{key}.geo.json', M.to_json(*vis))
    os.makedirs(f'{RP}/textures/entity/{NS}', exist_ok=True)
    tex.save(f'{RP}/textures/entity/{NS}/pet_{key}.png')
    if g:
        G, gimg, _ = g
        W(f'{RP}/models/entity/{NS}_pet_{key}_glow.geo.json', G.to_json(*vis))
        gimg.save(f'{RP}/textures/entity/{NS}/pet_{key}_glow.png')
    W(f'{RP}/animations/{NS}_pet_{key}.animation.json', anim_json(key, A))
    W(f'{RP}/animation_controllers/{NS}_pet_{key}.animation_controllers.json', controllers(key, A))
    W(f'{RP}/render_controllers/{NS}_pet_{key}.render_controllers.json', render_controllers(key, leaves))
    W(f'{RP}/entity/{NS}_pet_{key}.entity.json', rp_entity(key, A, leaves))
    anc = anchors(key, M, A)
    W(f'{BP}/entities/{NS}_pet_{key}.json', bp_entity(key, anc['seat']))
    # the egg
    I = INFO[key]
    egg = I['egg']
    W(f'{BP}/blocks/{NS}_{egg}.json', egg_block_json(key))
    W(f'{RP}/models/blocks/{NS}_{egg}.geo.json', egg_geo(egg))
    W(f'{BP}/loot_tables/{NS}/blocks/{egg}.json', {"pools": [{"rolls": 1, "entries": [
        {"type": "item", "name": f"{NS}:{egg}", "weight": 1}]}]})
    os.makedirs(f'{RP}/textures/blocks/{NS}', exist_ok=True)
    terrain = {}
    for s in range(4):
        n = egg if s == 0 else f'{egg}_crack{s}'
        egg_texture(egg, s).save(f'{RP}/textures/blocks/{NS}/{n}.png')
        terrain[f'{NS}_{n}'] = {"textures": f"textures/blocks/{NS}/{n}"}
    os.makedirs(f'{RP}/textures/ui/{NS}', exist_ok=True)
    egg_icon(egg).save(f'{RP}/textures/ui/{NS}/icon_hatch_{key}.png')
    return anc, terrain


def build(BP, RP):
    all_anc = {}
    terrain = {}
    for k in KEYS:
        anc, t = build_one(k, BP, RP)
        all_anc[k] = anc
        terrain.update(t)
    W(f'{BP}/scripts/hatch_data.js', data_js(all_anc))
    soul_fx.write(RP, particles())
    # block sounds (blocks.json is written by the realm builder before the slices run)
    bj = f'{RP}/blocks.json'
    data = json.load(open(bj)) if os.path.exists(bj) else {"format_version": [1, 1, 0]}
    for k in KEYS:
        data[f"{NS}:{INFO[k]['egg']}"] = {"sound": "stone"}
    W(bj, data)
    return {'lang': lang(), 'sounds': sounds(), 'item_textures': {}, 'terrain_textures': terrain, 'anchors': all_anc}


if __name__ == '__main__':
    import tempfile
    d = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp(prefix='hatchbuild_')
    r = build(f'{d}/BP', f'{d}/RP')
    print('built into', d)
    for k, a in r['anchors'].items():
        print(k, 'seat', a['seat'], 'mouths', a['mouths'])
