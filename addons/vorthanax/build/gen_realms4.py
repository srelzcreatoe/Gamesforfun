"""Pack files for the creatures, loot, items, effects and weather of the Tidewake Sea and the Glowscar Wastes
(v4 of both realms; the structures themselves are built by gen_sea / sea4 and gen_scar / scar4 through
gen_realms2).

  * eight creatures (realm4_mobs: models, textures, animations): client entities, animation controllers driven by
    the vorthanax:act property, behavior entities in the vtx_realm_hostile family (the arena guard clears that
    family out of boss arenas), loot tables;
  * the four new chest tables of the spire cities and the wrecks (sea_spire, sea_galleon, scar_spire, scar_wreck);
  * three items: the Air Bladder (breathe under water), the Glow Gland and the Antirad Tonic (clears radiation);
  * a particle atlas of its own and layered effects (a core flash, a glow, sparks, a shock ring, smoke or foam) for
    the creatures, the tides, currents, whirlpools and vents, and the radiation, acid storms and geysers;
  * the acid storm and tide mist fogs; the realms' base fogs are tuned in gen_realms2;
  * realm4_data.js: what the scripts need to know (creature ids, act lengths, sites).

build(BP, RP) -> {'lang', 'sounds', 'item_textures', 'terrain_textures'}"""
import json, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import realm4_mobs as RM

NS = 'vorthanax'
FX = f'textures/particle/{NS}_realm4_fx'


def W(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        if isinstance(obj, str):
            f.write(obj)
        else:
            json.dump(obj, f, indent=2)


# ===================================================================== CREATURE STATS
# hp, melee damage, walk speed, hit box (w, h), xp, knockback resistance, kind
STATS = {
    'reef_clacker': dict(hp=24, dmg=4, speed=0.22, box=(1.2, 0.8), xp=6, kb=0.4, kind='walk'),
    'lantern_eel': dict(hp=18, dmg=4, speed=0.14, box=(0.8, 0.6), xp=6, kb=0.2, kind='swim'),
    'tide_sentinel': dict(hp=60, dmg=7, speed=0.2, box=(1.3, 2.4), xp=15, kb=0.8, kind='walk'),
    'gale_ray': dict(hp=16, dmg=3, speed=0.3, box=(1.6, 0.6), xp=6, kb=0.1, kind='fly'),
    'glowmaw_stalker': dict(hp=22, dmg=5, speed=0.32, box=(0.9, 1.1), xp=8, kb=0.2, kind='walk'),
    'sludge_bloater': dict(hp=30, dmg=3, speed=0.18, box=(1.1, 1.3), xp=8, kb=0.5, kind='walk'),
    'scrap_walker': dict(hp=40, dmg=6, speed=0.2, box=(1.0, 2.3), xp=12, kb=0.6, kind='walk'),
    'fission_mite': dict(hp=6, dmg=2, speed=0.34, box=(0.6, 0.4), xp=2, kb=0.0, kind='walk'),
}
NAMES = {
    'reef_clacker': '§3Reef Clacker', 'lantern_eel': '§3Lantern Eel', 'tide_sentinel': '§3Tide Sentinel',
    'gale_ray': '§3Gale Ray', 'glowmaw_stalker': '§aGlowmaw Stalker', 'sludge_bloater': '§aSludge Bloater',
    'scrap_walker': '§aScrap Walker', 'fission_mite': '§aFission Mite',
}
EGG = {'reef_clacker': ('#3a7688', '#ec6896'), 'lantern_eel': ('#283e54', '#ffec8c'),
       'tide_sentinel': ('#5ca296', '#ceffF4'), 'gale_ray': ('#285c7c', '#e0eaec'),
       'glowmaw_stalker': ('#4a423a', '#7cff5c'), 'sludge_bloater': ('#607a32', '#d6ff5c'),
       'scrap_walker': ('#7a7060', '#ffc054'), 'fission_mite': ('#3a4636', '#8cff78')}
# particle effects each creature's animations use: key -> particle id (and where the animation spawns them)
CREATURE_FX = {
    'reef_clacker': {'snap': 'tw_snap', 'shell': 'tw_shell'},
    'lantern_eel': {'lamp': 'tw_lamp', 'charge': 'tw_zap_charge'},
    'tide_sentinel': {'core': 'tw_core', 'raise': 'tw_slam_charge'},
    'gale_ray': {'trail': 'tw_ray_trail'},
    'glowmaw_stalker': {'drool': 'sc_drool', 'trail': 'sc_pounce_trail'},
    'sludge_bloater': {'bubbles': 'sc_bubbles', 'vent': 'sc_gas_puff'},
    'scrap_walker': {'lamp': 'sc_lamp', 'muzzle': 'sc_muzzle', 'smoke': 'sc_stack_smoke'},
    'fission_mite': {'glint': 'sc_mite_glint'},
}


def anim_extras(name, A):
    """sounds and particles keyed into the animations (client side, so they follow the model)"""
    se = lambda t, e: {f'{t:g}': {"effect": e}}
    pe = lambda t, e, loc=None: {f'{t:g}': dict({"effect": e}, **({"locator": loc} if loc else {}))}
    def add(an, key, d):
        A[an].setdefault(key, {}).update(d)
    if name == 'reef_clacker':
        add('move', 'sound_effects', {**se(0.0, 'step'), **se(0.25, 'step')})
        add('attack', 'sound_effects', se(0.2, 'snap'))
        add('attack', 'particle_effects', pe(0.2, 'snap', 'snap'))
        add('guard', 'particle_effects', pe(0.15, 'shell', 'top'))
        add('guard', 'sound_effects', se(0.1, 'guard'))
    elif name == 'lantern_eel':
        add('move', 'particle_effects', pe(0.0, 'lamp', 'lamp'))
        add('idle', 'particle_effects', pe(0.0, 'lamp', 'lamp'))
        add('zap', 'particle_effects', pe(0.05, 'charge', 'lamp'))
        add('zap', 'sound_effects', se(0.05, 'charge'))
        add('attack', 'sound_effects', se(0.1, 'bite'))
    elif name == 'tide_sentinel':
        add('idle', 'particle_effects', pe(0.0, 'core', 'core'))
        add('move', 'particle_effects', pe(0.0, 'core', 'core'))
        add('move', 'sound_effects', {**se(0.0, 'step'), **se(0.7, 'step')})
        add('slam', 'particle_effects', {**pe(0.1, 'raise', 'fist_l'), **pe(0.12, 'raise', 'fist_r')})
        add('slam', 'sound_effects', se(0.1, 'charge'))
        add('attack', 'sound_effects', se(0.3, 'swing'))
    elif name == 'gale_ray':
        add('move', 'sound_effects', {**se(0.3, 'flap'), **se(0.9, 'flap')})
        add('dive', 'particle_effects', {**pe(0.2, 'trail', 'tip_l'), **pe(0.21, 'trail', 'tip_r')})
        add('dive', 'sound_effects', se(0.15, 'swoop'))
    elif name == 'glowmaw_stalker':
        add('idle', 'particle_effects', pe(0.6, 'drool', 'mouth'))
        add('move', 'sound_effects', {**se(0.0, 'step'), **se(0.3, 'step')})
        add('pounce', 'particle_effects', pe(0.42, 'trail', 'mouth'))
        add('pounce', 'sound_effects', se(0.3, 'growl'))
        add('attack', 'sound_effects', se(0.12, 'bite'))
    elif name == 'sludge_bloater':
        add('move', 'sound_effects', {**se(0.0, 'step'), **se(0.4, 'step')})
        add('idle', 'particle_effects', pe(0.3, 'bubbles', 'valve'))
        add('inflate', 'particle_effects', {**pe(0.1, 'bubbles', 'valve'), **pe(0.8, 'bubbles', 'mouth')})
        add('inflate', 'sound_effects', {**se(0.05, 'inflate'), **se(0.8, 'inflate')})
        add('burst', 'particle_effects', pe(0.02, 'vent', 'valve'))
        add('attack', 'sound_effects', se(0.12, 'bite'))
    elif name == 'scrap_walker':
        add('idle', 'particle_effects', pe(0.0, 'smoke', 'stack'))
        add('move', 'particle_effects', pe(0.0, 'smoke', 'stack'))
        add('move', 'sound_effects', {**se(0.0, 'step'), **se(0.5, 'step')})
        add('volley', 'particle_effects', {**pe(0.05, 'lamp', 'lens'), **pe(0.81, 'muzzle', 'muzzle'),
                                          **pe(1.01, 'muzzle', 'muzzle'), **pe(1.21, 'muzzle', 'muzzle')})
        add('volley', 'sound_effects', {**se(0.05, 'lock'), **se(0.8, 'shot'), **se(1.0, 'shot'), **se(1.2, 'shot')})
        add('attack', 'sound_effects', se(0.2, 'swing'))
    elif name == 'fission_mite':
        add('move', 'sound_effects', se(0.0, 'step'))
        add('idle', 'particle_effects', pe(0.5, 'glint', 'core'))
    return A


# ===================================================================== RESOURCE PACK: creatures
def anim_file(name, A):
    return {"format_version": "1.8.0", "animations": {f"animation.{NS}.{name}.{k}": v for k, v in A.items()}}


def controller_file(name):
    acts = RM.ACTS[name]
    prop = f"q.property('{NS}:act')"
    if name in RM.ALWAYS_MOVING:
        loco = {"initial_state": "move", "states": {"move": {"animations": ["move"]}}}
    else:
        loco = {"initial_state": "idle", "states": {
            "idle": {"animations": ["idle"], "transitions": [{"move": "q.modified_move_speed > 0.08"}], "blend_transition": 0.2},
            "move": {"animations": ["move"], "transitions": [{"idle": "q.modified_move_speed <= 0.08"}], "blend_transition": 0.2}}}
    st = {"none": {"transitions": [{acts[v]: f"{prop} == {v}"} for v in sorted(acts)]}}
    for v, an in acts.items():
        st[an] = {"animations": [an], "transitions": [{"none": f"{prop} != {v}"}], "blend_transition": 0.15}
    return {"format_version": "1.10.0", "animation_controllers": {
        f"controller.animation.{NS}.{name}.locomotion": loco,
        f"controller.animation.{NS}.{name}.action": {"initial_state": "none", "states": st}}}


def render_controller(name):
    return {"format_version": "1.10.0", "render_controllers": {
        f"controller.render.{NS}.{name}": {"geometry": "Geometry.default", "materials": [{"*": "Material.default"}],
                                            "textures": ["Texture.default"]}}}


def client_entity(name, A):
    anims = {k: f"animation.{NS}.{name}.{k}" for k in A}
    anims["locomotion"] = f"controller.animation.{NS}.{name}.locomotion"
    anims["action"] = f"controller.animation.{NS}.{name}.action"
    snd = {k: f"{NS}.r4.{name}.{k}" for k in SOUND_KEYS[name]}
    return {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": f"{NS}:{name}",
        "materials": {"default": "entity_emissive_alpha"},
        "textures": {"default": f"textures/entity/{NS}/{name}"},
        "geometry": {"default": f"geometry.{NS}.{name}"},
        "scripts": {"animate": ["locomotion", "action"]},
        "animations": anims,
        "particle_effects": {k: f"{NS}:{v}" for k, v in CREATURE_FX[name].items()},
        "sound_effects": snd,
        "render_controllers": [f"controller.render.{NS}.{name}"],
        "spawn_egg": {"base_color": EGG[name][0], "overlay_color": EGG[name][1]},
        "enable_attachables": False}}}


# ===================================================================== BEHAVIOR PACK: creatures
def _target(radius, water_only=False):
    f = {"test": "is_family", "subject": "other", "value": "player"}
    if water_only:
        f = {"all_of": [f, {"test": "in_water", "subject": "other", "value": True}]}
    return {"priority": 2, "must_see": True, "reselect_targets": True, "within_radius": radius,
            "entity_types": [{"filters": f, "max_dist": radius}]}


def bp_entity(name):
    s = STATS[name]
    realm = RM.REALM[name]
    comps = {
        "minecraft:type_family": {"family": ["vtx_realm_hostile", f"vtx_{realm}", name, "monster", "mob"]},
        "minecraft:health": {"value": s['hp'], "max": s['hp']},
        "minecraft:attack": {"damage": s['dmg']},
        "minecraft:collision_box": {"width": s['box'][0], "height": s['box'][1]},
        "minecraft:movement": {"value": s['speed']},
        "minecraft:knockback_resistance": {"value": s['kb']},
        "minecraft:nameable": {},
        "minecraft:loot": {"table": f"loot_tables/{NS}/entities/{name}.json"},
        "minecraft:experience_reward": {"on_death": f"q.last_hit_by_player ? {s['xp']} : 0"},
        "minecraft:despawn": {"despawn_from_distance": {"min_distance": 64, "max_distance": 128}},
        "minecraft:conditional_bandwidth_optimization": {},
        "minecraft:behavior.hurt_by_target": {"priority": 1},
        "minecraft:behavior.look_at_player": {"priority": 8, "look_distance": 8, "probability": 0.02},
        "minecraft:behavior.random_look_around": {"priority": 9},
    }
    k = s['kind']
    if k == 'walk':
        comps.update({
            "minecraft:physics": {},
            "minecraft:movement.basic": {},
            "minecraft:jump.static": {},
            "minecraft:navigation.walk": {"can_path_over_water": False, "avoid_water": name != 'reef_clacker',
                                          "avoid_damage_blocks": True, "can_pass_doors": True},
            "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_air": True, "breathes_water": True},
            "minecraft:behavior.float": {"priority": 0},
            "minecraft:behavior.melee_attack": {"priority": 3, "speed_multiplier": 1.25, "track_target": True},
            "minecraft:behavior.nearest_attackable_target": _target(20),
            "minecraft:behavior.random_stroll": {"priority": 6, "speed_multiplier": 0.8},
        })
    elif k == 'swim':
        comps.update({
            "minecraft:physics": {},
            "minecraft:movement.generic": {},
            "minecraft:underwater_movement": {"value": s['speed']},
            "minecraft:navigation.generic": {"is_amphibious": False, "can_path_over_water": False, "can_swim": True,
                                             "can_walk": False, "can_breach": False, "can_sink": False},
            "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_air": False,
                                     "breathes_water": True, "generates_bubbles": False},
            "minecraft:behavior.melee_attack": {"priority": 3, "speed_multiplier": 1.3, "track_target": True},
            "minecraft:behavior.nearest_attackable_target": _target(16, True),
            "minecraft:behavior.random_swim": {"priority": 7, "speed_multiplier": 1.0, "xz_dist": 16, "y_dist": 4},
        })
    else:   # fly
        comps.update({
            "minecraft:physics": {"has_gravity": False},
            "minecraft:can_fly": {},
            "minecraft:flying_speed": {"value": s['speed']},
            "minecraft:movement.hover": {},
            "minecraft:navigation.hover": {"can_path_over_water": True, "can_sink": False, "can_pass_doors": False,
                                           "can_path_from_air": True, "avoid_water": True, "avoid_damage_blocks": True},
            "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_air": True, "breathes_water": True},
            "minecraft:behavior.melee_attack": {"priority": 3, "speed_multiplier": 1.3, "track_target": True},
            "minecraft:behavior.nearest_attackable_target": _target(18),
            "minecraft:behavior.random_hover": {"priority": 7, "xz_dist": 10, "y_dist": 4, "y_offset": 1, "interval": 2},
        })
    triggers = [{"cause": "fall", "deals_damage": "no"}]
    if realm == 'scar':
        triggers.append({"cause": "wither", "deals_damage": "no"})
    comps["minecraft:damage_sensor"] = {"triggers": triggers}
    return {"format_version": "1.21.100", "minecraft:entity": {
        "description": {"identifier": f"{NS}:{name}", "is_spawnable": True, "is_summonable": True,
                        "properties": {f"{NS}:act": {"type": "int", "range": [0, 7], "default": 0, "client_sync": True}}},
        "components": comps}}


# ---------------------------------------------------------------- loot
def _e(item, lo=1, hi=1, w=10, fn=None):
    e = {"type": "item", "name": item if ':' in item else f'minecraft:{item}', "weight": w}
    fns = []
    if lo != 1 or hi != 1:
        fns.append({"function": "set_count", "count": {"min": lo, "max": hi}})
    if fn:
        fns.extend(fn)
    if fns:
        e["functions"] = fns
    return e


def _drop(item, lo, hi, chance=None, looting=True, player=False):
    """one pool: `item` lo..hi (looting adds one), only `chance` of the time / only on a player kill"""
    fns = [{"function": "set_count", "count": {"min": lo, "max": hi}}]
    if looting:
        fns.append({"function": "looting_enchant", "count": {"min": 0, "max": 1}})
    pool = {"rolls": 1, "entries": [{"type": "item", "name": item if ':' in item else f'minecraft:{item}', "weight": 1,
                                     "functions": fns}]}
    cond = []
    if player:
        cond.append({"condition": "killed_by_player"})
    if chance is not None:
        cond.append({"condition": "random_chance_with_looting", "chance": chance, "looting_multiplier": 0.02})
    if cond:
        pool["conditions"] = cond
    return pool


def mob_loot():
    G = f'{NS}:'
    return {
        'reef_clacker': [_drop('prismarine_shard', 1, 3), _drop('cod', 0, 2), _drop(G + 'tide_scale', 1, 1, 0.12, player=True),
                         _drop('nautilus_shell', 1, 1, 0.05, player=True), _drop('emerald', 1, 2, 0.3)],
        'lantern_eel': [_drop(G + 'air_bladder', 1, 1, 0.6), _drop('glow_ink_sac', 1, 2), _drop('prismarine_crystals', 1, 2),
                        _drop('emerald', 1, 2, 0.25)],
        'tide_sentinel': [_drop('prismarine_shard', 3, 6), _drop('prismarine_crystals', 2, 4), _drop('sea_lantern', 1, 1, 0.3),
                          _drop(G + 'tide_scale', 1, 2, 0.5, player=True), _drop('heart_of_the_sea', 1, 1, 0.03, False, True),
                          _drop('emerald', 2, 4)],
        'gale_ray': [_drop(G + 'air_bladder', 1, 1, 0.4), _drop('phantom_membrane', 1, 2), _drop('feather', 1, 2),
                     _drop(G + 'tide_scale', 1, 1, 0.1, player=True)],
        'glowmaw_stalker': [_drop(G + 'glow_gland', 1, 1, 0.5), _drop('bone', 1, 2), _drop('leather', 0, 2),
                            _drop(G + 'fission_crystal', 1, 1, 0.15, player=True)],
        'sludge_bloater': [_drop(G + 'glow_gland', 1, 2, 0.7), _drop('slime_ball', 1, 3),
                           _drop(G + 'antirad_tonic', 1, 1, 0.06, False, True)],
        'scrap_walker': [_drop('iron_ingot', 1, 3), _drop('copper_ingot', 2, 5), _drop('redstone', 2, 4), _drop('gunpowder', 1, 2),
                         _drop(G + 'fission_crystal', 1, 2, 0.25, player=True), _drop('netherite_scrap', 1, 1, 0.03, False, True)],
        'fission_mite': [_drop('glowstone_dust', 1, 2), _drop(G + 'fission_crystal', 1, 1, 0.12, player=True),
                         _drop('amethyst_shard', 1, 1, 0.1)],
    }


ENCH_RAND = [{"function": "enchant_randomly"}]


def ENCH(lo, hi, treasure=True):
    return [{"function": "enchant_with_levels", "levels": {"min": lo, "max": hi}, "treasure": treasure}]


def chest_tables():
    """the End-city-like spires and the End-ship-like wrecks: better than the town chests, short of the vaults"""
    T = {}
    T['sea_spire'] = {"pools": [
        {"rolls": {"min": 4, "max": 7}, "entries": [
            _e('diamond', 2, 5, 10), _e('emerald', 4, 10, 12), _e('gold_ingot', 3, 8, 10), _e('iron_ingot', 4, 9, 8),
            _e('prismarine_crystals', 4, 10, 8), _e('nautilus_shell', 1, 2, 5), _e('golden_apple', 1, 2, 5),
            _e('experience_bottle', 3, 8, 8), _e('book', 1, 1, 6, ENCH(20, 39)),
            _e('diamond_sword', 1, 1, 3, ENCH(20, 39)), _e('diamond_helmet', 1, 1, 3, ENCH(20, 39)),
            _e('diamond_boots', 1, 1, 3, ENCH(20, 39)), _e('trident', 1, 1, 2, ENCH(15, 30)),
            _e(f'{NS}:tide_scale', 1, 3, 5), _e(f'{NS}:air_bladder', 1, 3, 6), _e('heart_of_the_sea', 1, 1, 1)]},
        {"rolls": 1, "entries": [_e('elytra', 1, 1, 1), _e('enchanted_golden_apple', 1, 1, 1), {"type": "empty", "weight": 22}]}]}
    T['sea_galleon'] = {"pools": [
        {"rolls": {"min": 5, "max": 8}, "entries": [
            _e('gold_ingot', 6, 14, 12), _e('emerald', 8, 16, 12), _e('gold_block', 1, 2, 4), _e('diamond', 1, 4, 8),
            _e('iron_ingot', 4, 10, 8), _e('map', 1, 1, 4), _e('compass', 1, 1, 4), _e('spyglass', 1, 1, 4),
            _e('cooked_cod', 4, 8, 6), _e('experience_bottle', 3, 8, 6), _e('trident', 1, 1, 2, ENCH(15, 30)),
            _e('crossbow', 1, 1, 3, ENCH(15, 30)), _e('book', 1, 1, 5, ENCH(15, 30)), _e(f'{NS}:tide_scale', 1, 2, 4),
            _e(f'{NS}:air_bladder', 1, 2, 5)]},
        {"rolls": 1, "entries": [_e('heart_of_the_sea', 1, 1, 2), _e('enchanted_golden_apple', 1, 1, 1),
                                 {"type": "empty", "weight": 12}]}]}
    T['scar_spire'] = {"pools": [
        {"rolls": {"min": 4, "max": 7}, "entries": [
            _e('diamond', 2, 5, 10), _e('emerald', 4, 10, 10), _e('netherite_scrap', 1, 2, 5), _e('gold_ingot', 3, 8, 8),
            _e('redstone_block', 1, 3, 6), _e('echo_shard', 1, 2, 3), _e('golden_apple', 1, 2, 5),
            _e('experience_bottle', 3, 8, 8), _e('book', 1, 1, 6, ENCH(20, 39)),
            _e('diamond_pickaxe', 1, 1, 3, ENCH(20, 39)), _e('diamond_chestplate', 1, 1, 3, ENCH(20, 39)),
            _e('diamond_leggings', 1, 1, 3, ENCH(20, 39)), _e(f'{NS}:fission_crystal', 2, 6, 8),
            _e(f'{NS}:antirad_tonic', 1, 2, 8)]},
        {"rolls": 1, "entries": [_e('totem_of_undying', 1, 1, 1), _e('enchanted_golden_apple', 1, 1, 1),
                                 {"type": "empty", "weight": 20}]}]}
    T['scar_wreck'] = {"pools": [
        {"rolls": {"min": 5, "max": 8}, "entries": [
            _e('iron_block', 1, 2, 6), _e('iron_ingot', 4, 10, 12), _e('copper_block', 1, 3, 6), _e('gold_ingot', 2, 6, 8),
            _e('redstone', 6, 16, 8), _e('gunpowder', 4, 10, 8), _e('tnt', 1, 3, 4), _e('arrow', 12, 24, 6),
            _e('crossbow', 1, 1, 4, ENCH(15, 30)), _e('iron_chestplate', 1, 1, 4, ENCH(10, 25)),
            _e('emerald', 4, 10, 8), _e('netherite_scrap', 1, 2, 3), _e(f'{NS}:antirad_tonic', 1, 2, 6),
            _e(f'{NS}:fission_crystal', 1, 4, 6), _e('experience_bottle', 2, 6, 6)]},
        {"rolls": 1, "entries": [_e('diamond', 2, 4, 3), _e('netherite_ingot', 1, 1, 1), {"type": "empty", "weight": 10}]}]}
    return T


# ===================================================================== ITEMS
ITEMS = ['air_bladder', 'glow_gland', 'antirad_tonic']


def bp_items():
    def item(name, comps, cat="items"):
        base = {"minecraft:icon": {"textures": {"default": f"{NS}_{name}"}},
                "minecraft:display_name": {"value": f"item.{NS}:{name}.name"}}
        base.update(comps)
        return {"format_version": "1.21.100", "minecraft:item": {
            "description": {"identifier": f"{NS}:{name}", "menu_category": {"category": cat}}, "components": base}}
    return {
        # squeezed for its air: Conduit Power (breathe and see under water) for a minute and a half
        'air_bladder': item('air_bladder', {
            "minecraft:max_stack_size": 16,
            "minecraft:food": {"can_always_eat": True, "nutrition": 1, "saturation_modifier": 0.1},
            "minecraft:use_animation": "eat", "minecraft:use_modifiers": {"use_duration": 0.8, "movement_modifier": 0.6}}),
        'glow_gland': item('glow_gland', {"minecraft:max_stack_size": 64}),
        # clears radiation and wards it off for two minutes
        'antirad_tonic': item('antirad_tonic', {
            "minecraft:max_stack_size": 16,
            "minecraft:food": {"can_always_eat": True, "nutrition": 0, "saturation_modifier": 0},
            "minecraft:use_animation": "drink", "minecraft:use_modifiers": {"use_duration": 1.6, "movement_modifier": 0.35},
            "minecraft:rarity": "uncommon"}),
    }


def recipes():
    return {'antirad_tonic': {"format_version": "1.20.10", "minecraft:recipe_shapeless": {
        "description": {"identifier": f"{NS}:antirad_tonic"}, "tags": ["crafting_table"],
        "ingredients": [{"item": "minecraft:glass_bottle"}, {"item": f"{NS}:glow_gland"}, {"item": "minecraft:charcoal"}],
        "unlock": [{"item": f"{NS}:glow_gland"}],
        "result": {"item": f"{NS}:antirad_tonic", "count": 1}}}}


def item_icon(name):
    """16x16 pixel-art icons"""
    a = np.zeros((16, 16, 4), np.uint8)

    def px(pts, c):
        for x, y in pts:
            a[y, x] = (*c, 255)
    if name == 'air_bladder':
        for y in range(16):
            for x in range(16):
                d = ((x - 7.5) / 6.0) ** 2 + ((y - 8.5) / 5.2) ** 2
                if d <= 1.0:
                    k = 1.0 - 0.35 * d
                    a[y, x] = (int(150 * k), int(206 * k), int(220 * k), 255)
                    if d > 0.78:
                        a[y, x] = (70, 120, 140, 255)
        px([(5, 5), (6, 5), (5, 6)], (236, 250, 255))
        px([(13, 8), (14, 7), (14, 9), (15, 8)], (180, 120, 110))
    elif name == 'glow_gland':
        for y in range(16):
            for x in range(16):
                d = ((x - 7.5) / 5.5) ** 2 + ((y - 8) / 6.0) ** 2
                if d <= 1.0:
                    k = 1.0 - 0.45 * d
                    a[y, x] = (int(120 * k + 40), int(255 * k), int(70 * k + 10), 255)
                    if d > 0.75:
                        a[y, x] = (60, 110, 30, 255)
        px([(6, 6), (7, 6), (6, 7)], (230, 255, 190))
        px([(9, 10), (10, 9)], (200, 255, 120))
    else:   # antirad_tonic: a bottle of amber tonic with a pale label
        glass = (210, 230, 236)
        for y in range(4, 15):
            for x in range(4, 12):
                if (y >= 7) or (6 <= x <= 9):
                    a[y, x] = (*glass, 255)
        for y in range(8, 14):
            for x in range(5, 11):
                a[y, x] = (240, 170, 40, 255) if y > 8 else (255, 210, 90, 255)
        px([(x, 11) for x in range(5, 11)], (250, 244, 220))
        px([(7, 11), (8, 11)], (40, 40, 40))
        px([(6, 2), (7, 2), (8, 2), (9, 2), (6, 3), (9, 3)], (120, 80, 50))
        px([(7, 3), (8, 3)], (150, 100, 60))
        px([(5, 8), (5, 9)], (255, 240, 200))
    return Image.fromarray(a, 'RGBA')


# ===================================================================== PARTICLES
def fx_atlas():
    """128 x 128, 32 px cells (white, tinted by each effect):
    row 0: bubble, droplet, shard, streak   row 1: puff, ring, glow, spark
    row 2: four arc frames                  row 3: rad sign, drip, swirl, foam"""
    S = 128
    img = np.zeros((S, S, 4), np.float32)
    yy, xx = np.mgrid[0:32, 0:32].astype(float)
    cx = cy = 15.5
    r = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / 16.0
    rng = np.random.default_rng(11)

    def put(col, row, alpha):
        img[row * 32:(row + 1) * 32, col * 32:(col + 1) * 32, :3] = 1.0
        img[row * 32:(row + 1) * 32, col * 32:(col + 1) * 32, 3] = np.clip(alpha, 0, 1)
    # bubble: a rim and a highlight
    hl = np.sqrt((xx - 11) ** 2 + (yy - 10) ** 2) / 16.0
    put(0, 0, np.clip(1 - np.abs(r - 0.78) / 0.13, 0, 1) + 0.18 * (r < 0.78) + np.clip(1 - hl / 0.14, 0, 1))
    # droplet: a teardrop
    dy = (yy - 18) / 11.0
    dx = (xx - cx) / (7.0 * np.clip(1 - np.clip(-dy, 0, 1) * 0.85, 0.15, 1))
    put(1, 0, np.clip(1.2 - np.sqrt(dx ** 2 + np.clip(dy, 0, None) ** 2) * 1.2, 0, 1) * (yy > 4))
    # shard: a diamond
    put(2, 0, np.clip(1.25 - (np.abs(xx - cx) / 8 + np.abs(yy - cy) / 15), 0, 1) ** 0.7)
    # streak: a soft vertical line
    put(3, 0, np.clip(1 - np.abs(xx - cx) / 3.0, 0, 1) * np.clip(1 - np.abs(yy - cy) / 15.5, 0, 1) ** 0.6)
    # puff
    n = np.zeros((32, 32))
    for o in range(4):
        k = 2 ** (o + 2)
        z = rng.random((k, k))
        n += np.array(Image.fromarray((z * 255).astype(np.uint8)).resize((32, 32), Image.BICUBIC)) / 255.0 / (o + 1)
    n /= n.max()
    put(0, 1, np.clip(1 - r * 1.1, 0, 1) * (0.5 + 0.5 * n) * 1.4)
    # ring: thin and crisp
    put(1, 1, np.clip(1 - np.abs(r - 0.86) / 0.07, 0, 1) ** 1.2)
    # glow
    put(2, 1, np.clip(1 - r, 0, 1) ** 1.8)
    # spark: four points
    ax, ay = np.abs(xx - cx) / 16, np.abs(yy - cy) / 16
    put(3, 1, np.clip(1 - np.minimum(ax * 9 + ay, ay * 9 + ax) * 1.0, 0, 1) ** 1.5 + np.clip(1 - r * 3, 0, 1))
    # electric arcs: jagged lines, four frames
    for f in range(4):
        al = np.zeros((32, 32))
        x = 16.0
        for y in range(2, 30):
            x += rng.uniform(-2.2, 2.2)
            x = min(28, max(4, x))
            for dxp in range(-2, 3):
                xi = int(round(x)) + dxp
                if 0 <= xi < 32:
                    al[y, xi] = max(al[y, xi], 1.0 - abs(dxp) * 0.38)
            if rng.random() < 0.12:
                bx = x
                for k2 in range(6):
                    bx += rng.choice([-1, 1]) * rng.uniform(0.5, 1.5)
                    yi = min(31, y + k2)
                    xi = int(round(bx))
                    if 0 <= xi < 32:
                        al[yi, xi] = max(al[yi, xi], 0.7)
        put(f, 2, al)
    # rad sign: three blades round a dot, inside a ring
    ang = np.degrees(np.arctan2(yy - cy, xx - cx)) % 360
    blade = ((ang % 120) < 60) & (r > 0.24) & (r < 0.72)
    put(0, 3, blade * 1.0 + (r < 0.16) + np.clip(1 - np.abs(r - 0.9) / 0.07, 0, 1))
    # drip: a small round drop with a tail
    put(1, 3, np.clip(1 - np.sqrt(((xx - cx) / 5) ** 2 + ((yy - 20) / 6) ** 2), 0, 1) * 1.5 +
        np.clip(1 - np.abs(xx - cx) / 1.5, 0, 1) * (yy < 16) * (yy > 6) * 0.6)
    # swirl: a spiral arm
    th = np.arctan2(yy - cy, xx - cx)
    spiral = np.abs(((r * 3.2 - th / (2 * np.pi)) % 1.0) - 0.5)
    put(2, 3, np.clip(1 - spiral / 0.12, 0, 1) * np.clip(1 - r, 0, 1) * (r > 0.12) * 1.4)
    # foam: a cluster of small dots
    foam = np.zeros((32, 32))
    for _ in range(14):
        px_, py_, pr = rng.uniform(6, 26), rng.uniform(6, 26), rng.uniform(1.5, 3.5)
        foam = np.maximum(foam, np.clip(1 - np.sqrt((xx - px_) ** 2 + (yy - py_) ** 2) / pr, 0, 1))
    put(3, 3, foam * 1.3)
    return Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8), 'RGBA')


CELLS = {'bubble': (0, 0), 'drop': (32, 0), 'shard': (64, 0), 'streak': (96, 0), 'puff': (0, 32), 'ring': (32, 32),
         'glow': (64, 32), 'spark': (96, 32), 'arc': (0, 64), 'rad': (0, 96), 'drip': (32, 96), 'swirl': (64, 96),
         'foam': (96, 96)}
AGE = "v.particle_age / v.particle_lifetime"


def _uv(cell, frames=None, fps=12):
    pos = CELLS[cell]
    if frames:
        return {"texture_width": 128, "texture_height": 128,
                "flipbook": {"base_UV": list(pos), "size_UV": [32, 32], "step_UV": [32, 0], "frames_per_second": fps,
                             "max_frame": frames, "loop": True}}
    return {"texture_width": 128, "texture_height": 128, "uv": list(pos), "uv_size": [32, 32]}


def _grad(*stops):
    return {"color": {"gradient": {f"{t:.2f}": c for t, c in stops}, "interpolant": AGE}}


def _p(ident, comps, material='particles_add'):
    return {"format_version": "1.10.0", "particle_effect": {
        "description": {"identifier": f"{NS}:{ident}",
                        "basic_render_parameters": {"material": material, "texture": FX}},
        "components": comps}}


def _burst(n, life, shape, speed=None, accel=(0, 0, 0), drag=0.0, size=(0.3, 0.1), cell='spark', tint=None,
           face="rotate_xyz", spin=False, local=False, material='particles_add', frames=None, steady=None, active=0.05,
           collide=False):
    """the building block of every effect: n particles (or `steady` per second for `active` seconds)"""
    s0, s1 = size
    c = {}
    if local:
        c["minecraft:emitter_local_space"] = {"position": True, "rotation": False}
    if steady:
        c["minecraft:emitter_rate_steady"] = {"spawn_rate": steady, "max_particles": max(4, int(steady * (max(life) if isinstance(life, tuple) else life) * 1.5))}
    else:
        c["minecraft:emitter_rate_instant"] = {"num_particles": n}
    c["minecraft:emitter_lifetime_once"] = {"active_time": active}
    c.update(shape)
    c["minecraft:particle_lifetime_expression"] = {"max_lifetime": life if not isinstance(life, tuple) else
                                                   f"math.random({life[0]}, {life[1]})"}
    if speed is not None:
        c["minecraft:particle_initial_speed"] = speed if not isinstance(speed, tuple) else f"math.random({speed[0]}, {speed[1]})"
    if any(accel) or drag:
        c["minecraft:particle_motion_dynamic"] = {"linear_acceleration": list(accel), "linear_drag_coefficient": drag}
    sz = f"{s0} + {s1 - s0} * {AGE}" if s0 != s1 else s0
    c["minecraft:particle_appearance_billboard"] = {"size": [sz, sz], "facing_camera_mode": face,
                                                     "uv": _uv(cell, frames)}
    if spin:
        c["minecraft:particle_initial_spin"] = {"rotation": "math.random(0, 360)", "rotation_rate": "math.random(-120, 120)"}
    if tint:
        c["minecraft:particle_appearance_tinting"] = tint
    if collide:
        c["minecraft:particle_motion_collision"] = {"coefficient_of_restitution": 0.1, "collision_radius": 0.1,
                                                    "expire_on_contact": True}
    return c


def sphere(r, out=True):
    return {"minecraft:emitter_shape_sphere": {"radius": r, "direction": "outwards" if out else "inwards"}}


def disc(r, d=(0, 1, 0), normal="y"):
    return {"minecraft:emitter_shape_disc": {"radius": r, "plane_normal": normal, "direction": list(d) if not isinstance(d, str) else d}}


def point(d=None):
    return {"minecraft:emitter_shape_point": {"direction": list(d)} if d else {}}


def boxs(h, d=(0, 1, 0)):
    return {"minecraft:emitter_shape_box": {"half_dimensions": list(h), "direction": list(d)}}


def particles():
    """#AARRGGBB gradients. Each effect is one layer; the scripts and animations stack several at once
    (flash + glow + sparks + ring + smoke) for the dense layered look"""
    P = {}
    AQUA = _grad((0, "#FFE8FFFF"), (0.3, "#E09AF6FF"), (1, "#0040B0D0"))
    FOAM = _grad((0, "#F0FFFFFF"), (0.6, "#B0D8F4F4"), (1, "#00A0D0E0"))
    BLUEFLASH = _grad((0, "#FFFFFFFF"), (0.25, "#E0A8F8FF"), (1, "#0040C0FF"))
    ELEC = _grad((0, "#FFFFFFE0"), (0.4, "#F0B8F0FF"), (1, "#0060C8FF"))
    GOLD = _grad((0, "#FFFFF8D0"), (0.5, "#C0FFD070"), (1, "#00FF9030"))
    TOX = _grad((0, "#FFE8FFA0"), (0.3, "#E0B4FF50"), (1, "#0050A020"))
    GAS = _grad((0, "#00B8E060"), (0.2, "#90A8D048"), (0.7, "#6080A034"), (1, "#00506020"))
    ACID = _grad((0, "#E0E0FF70"), (1, "#40A0D040"))
    SMOKE = _grad((0, "#A0605850"), (1, "#00302A26"))
    AMBER = _grad((0, "#FFFFF0C0"), (0.4, "#E0FFB040"), (1, "#00FF5010"))
    RED = _grad((0, "#FFFFD0C0"), (0.5, "#E0FF5030"), (1, "#00A01010"))
    # ---------------------------------------------------------------- Tidewake: creatures
    P['tw_snap'] = _p('tw_snap', _burst(10, (0.25, 0.45), sphere(0.25), (2, 5), (0, -6, 0), 1.0, (0.22, 0.05), 'drop', FOAM))
    P['tw_shell'] = _p('tw_shell', _burst(1, 0.5, point(), None, size=(0.6, 2.2), cell='ring', tint=AQUA, face="rotate_xyz"))
    P['tw_lamp'] = _p('tw_lamp', _burst(0, 0.6, sphere(0.15), 0.2, (0, 0.4, 0), 0, (0.45, 0.1), 'glow', GOLD,
                                        local=True, steady=6, active=1.0))
    P['tw_zap_charge'] = _p('tw_zap_charge', _burst(0, 0.35, sphere(1.2, out=False), 3.0, size=(0.35, 0.05), cell='spark',
                                                      tint=ELEC, local=True, steady=30, active=1.0))
    P['tw_zap'] = _p('tw_zap', _burst(14, (0.12, 0.3), sphere(0.6), (2, 6), size=(0.9, 0.4), cell='arc', tint=ELEC, frames=4,
                                      spin=True))
    P['tw_zap_flash'] = _p('tw_zap_flash', _burst(1, 0.22, point(), None, size=(1.0, 4.5), cell='glow', tint=BLUEFLASH))
    P['tw_zap_ring'] = _p('tw_zap_ring', _burst(1, 0.4, point(), None, size=(1.0, 9.0), cell='ring', tint=ELEC,
                                                face="emitter_transform_xz"))
    P['tw_arc'] = _p('tw_arc', _burst(1, 0.18, point(), None, size=(0.9, 0.9), cell='arc', tint=ELEC, frames=4, spin=True))
    P['tw_core'] = _p('tw_core', _burst(0, 0.8, sphere(0.3), 0.1, (0, 0.3, 0), 0, (0.5, 0.2), 'glow', AQUA, local=True,
                                        steady=4, active=1.4))
    P['tw_slam_charge'] = _p('tw_slam_charge', _burst(0, 0.5, sphere(0.9, out=False), 2.0, size=(0.3, 0.05), cell='drop',
                                                        tint=FOAM, local=True, steady=24, active=0.7))
    P['tw_slam_ring'] = _p('tw_slam_ring', _burst(1, 0.7, point(), None, size=(1.5, 13.0), cell='ring', tint=AQUA,
                                                  face="emitter_transform_xz"))
    P['tw_slam_ring2'] = _p('tw_slam_ring2', _burst(1, 0.9, point(), None, size=(1.0, 9.0), cell='foam', tint=FOAM,
                                                    face="emitter_transform_xz", spin=True))
    P['tw_foam'] = _p('tw_foam', _burst(30, (0.6, 1.1), disc(1.2, "outwards"), (3, 7), (0, -9, 0), 0.6, (0.4, 0.15), 'drop',
                                        FOAM, spin=True))
    P['tw_flash'] = _p('tw_flash', _burst(1, 0.25, point(), None, size=(1.5, 5.5), cell='glow', tint=BLUEFLASH))
    P['tw_ray_trail'] = _p('tw_ray_trail', _burst(0, 0.7, sphere(0.2), 0.3, (0, -1, 0), 0.5, (0.35, 0.05), 'drop', FOAM,
                                                  steady=30, active=0.7))
    P['tw_spray'] = _p('tw_spray', _burst(24, (0.5, 0.9), sphere(0.8), (2, 5), (0, -8, 0), 0.4, (0.35, 0.1), 'drop', FOAM,
                                          spin=True))
    # ---------------------------------------------------------------- Tidewake: the sea
    P['tw_vent'] = _p('tw_vent', _burst(0, (1.6, 2.6), disc(0.6), (1.5, 2.5), (0, 3.0, 0), 0.4, (0.25, 0.4), 'bubble', AQUA,
                                        steady=18, active=1.0))
    P['tw_vent_glow'] = _p('tw_vent_glow', _burst(1, 1.0, point(), None, size=(2.6, 3.2), cell='glow',
                                                  tint=_grad((0, "#0080F0FF"), (0.5, "#9080F0FF"), (1, "#0060D0FF"))))
    P['tw_breath'] = _p('tw_breath', _burst(12, (0.6, 1.0), sphere(0.6), (0.5, 1.5), (0, 2.5, 0), 0.5, (0.2, 0.35), 'bubble', AQUA))
    # a streak along the current: the script passes the flow as variable.dir (no variable: it hangs in place)
    P['tw_current'] = _p('tw_current', _burst(1, (1.0, 1.5), point(["v.dir.x", "v.dir.y", "v.dir.z"]), (3.0, 4.5), (0, 0, 0),
                                              0.6, (0.45, 0.15), 'streak', FOAM, face="lookat_direction"))
    P['tw_current_foam'] = _p('tw_current_foam', _burst(2, (0.8, 1.3), disc(0.8), (0.1, 0.3), size=(0.6, 0.9), cell='foam',
                                                        tint=FOAM, face="emitter_transform_xz", spin=True))
    P['tw_whirl'] = _p('tw_whirl', _burst(1, 1.6, point(), None, size=(4.0, 13.0), cell='swirl', tint=FOAM,
                                          face="emitter_transform_xz", spin=True))
    P['tw_whirl_core'] = _p('tw_whirl_core', _burst(10, (0.6, 1.2), disc(1.0), (1, 3), (0, -4, 0), 0.5, (0.3, 0.1), 'bubble', AQUA))
    P['tw_whirl_toss'] = _p('tw_whirl_toss', _burst(40, (0.7, 1.3), disc(1.6, (0, 1, 0)), (6, 11), (0, -12, 0), 0.4,
                                                    (0.45, 0.15), 'drop', FOAM, spin=True))
    P['tw_tide_turn'] = _p('tw_tide_turn', _burst(1, 1.4, point(), None, size=(2.0, 18.0), cell='ring', tint=FOAM,
                                                  face="emitter_transform_xz"))
    # ---------------------------------------------------------------- Glowscar: creatures
    P['sc_drool'] = _p('sc_drool', _burst(2, (0.5, 0.9), sphere(0.15), 0.2, (0, -5, 0), 0.2, (0.12, 0.06), 'drip', TOX))
    P['sc_pounce_trail'] = _p('sc_pounce_trail', _burst(0, 0.5, sphere(0.3), 0.3, (0, 0, 0), 1.0, (0.5, 0.05), 'glow', TOX,
                                                        steady=40, active=0.45))
    P['sc_bubbles'] = _p('sc_bubbles', _burst(0, (0.5, 0.9), sphere(0.3), (0.3, 0.8), (0, 1.5, 0), 0.4, (0.15, 0.3), 'bubble',
                                              TOX, steady=10, active=0.8))
    P['sc_gas_puff'] = _p('sc_gas_puff', _burst(16, (1.2, 2.2), sphere(0.6), (1.5, 3.5), (0, 0.4, 0), 1.6, (0.8, 2.6), 'puff',
                                                GAS, spin=True, material='particles_blend'))
    P['sc_gas'] = _p('sc_gas', _burst(9, (1.6, 2.6), sphere(2.6), (0.2, 0.6), (0, 0.15, 0), 0.6, (1.4, 3.2), 'puff', GAS,
                                      spin=True, material='particles_blend'))
    P['sc_gas_glow'] = _p('sc_gas_glow', _burst(1, 0.6, point(), None, size=(2.5, 7.0), cell='glow', tint=TOX))
    P['sc_acid_pool'] = _p('sc_acid_pool', _burst(6, (0.5, 0.9), disc(1.6), (0.3, 1.0), (0, 1.5, 0), 0.3, (0.18, 0.05), 'bubble', TOX))
    P['sc_lamp'] = _p('sc_lamp', _burst(0, 0.3, sphere(0.1), 0, size=(0.9, 0.7), cell='glow', tint=RED, local=True,
                                        steady=12, active=0.8))
    P['sc_muzzle'] = _p('sc_muzzle', _burst(8, (0.1, 0.25), sphere(0.1), (2, 6), size=(0.35, 0.05), cell='spark', tint=AMBER))
    P['sc_rivet'] = _p('sc_rivet', _burst(1, 0.12, point(), None, size=(0.5, 0.3), cell='spark', tint=AMBER))
    P['sc_rivet_hit'] = _p('sc_rivet_hit', _burst(12, (0.2, 0.45), sphere(0.2), (3, 7), (0, -12, 0), 0.5, (0.18, 0.04), 'spark', AMBER))
    P['sc_stack_smoke'] = _p('sc_stack_smoke', _burst(0, (1.2, 2.0), sphere(0.15), (0.6, 1.0), (0, 0.8, 0), 0.6, (0.3, 1.1),
                                                      'puff', SMOKE, steady=3, active=1.0, spin=True, material='particles_blend'))
    P['sc_mite_glint'] = _p('sc_mite_glint', _burst(2, 0.4, sphere(0.25), 0.2, size=(0.2, 0.02), cell='spark', tint=TOX))
    P['sc_mite_pop'] = _p('sc_mite_pop', _burst(16, (0.3, 0.6), sphere(0.3), (3, 7), (0, -10, 0), 0.6, (0.3, 0.05), 'shard', TOX,
                                                spin=True, collide=True))
    P['sc_flash'] = _p('sc_flash', _burst(1, 0.25, point(), None, size=(1.5, 6.0), cell='glow', tint=TOX))
    P['sc_ring'] = _p('sc_ring', _burst(1, 0.5, point(), None, size=(1.0, 8.0), cell='ring', tint=TOX, face="emitter_transform_xz"))
    # ---------------------------------------------------------------- Glowscar: the wastes
    P['sc_rad_sign'] = _p('sc_rad_sign', _burst(1, 2.0, point(), None, (0, 0.2, 0), 0, (1.6, 1.6), 'rad',
                                                _grad((0, "#00B8FF50"), (0.25, "#C0B8FF50"), (0.75, "#C0B8FF50"), (1, "#00B8FF50"))))
    P['sc_rad_motes'] = _p('sc_rad_motes', _burst(6, (1.2, 2.0), disc(4.0), (0.2, 0.6), (0, 0.6, 0), 0.4, (0.15, 0.05), 'glow', TOX))
    P['sc_geyser_warn'] = _p('sc_geyser_warn', _burst(10, (0.5, 0.8), disc(1.4), (1, 3), (0, 1, 0), 0.5, (0.3, 0.05), 'spark', TOX))
    P['sc_geyser_ring'] = _p('sc_geyser_ring', _burst(1, 0.6, point(), None, size=(1.0, 6.0), cell='ring', tint=TOX,
                                                      face="emitter_transform_xz"))
    P['sc_geyser'] = _p('sc_geyser', _burst(0, (0.8, 1.3), disc(0.8), (12, 18), (0, -14, 0), 0.6, (0.9, 0.3), 'glow', TOX,
                                            steady=60, active=0.5))
    P['sc_geyser_steam'] = _p('sc_geyser_steam', _burst(0, (1.4, 2.4), disc(1.0), (6, 10), (0, -2, 0), 1.2, (0.8, 2.6), 'puff',
                                                        GAS, steady=20, active=0.5, spin=True, material='particles_blend'))
    P['sc_acid_rain'] = _p('sc_acid_rain', _burst(26, (0.5, 0.8), boxs((9, 0.5, 9), (0, -1, 0)), (18, 22), size=(0.18, 0.18),
                                                  cell='streak', tint=ACID, face="lookat_direction", collide=True))
    P['sc_acid_hiss'] = _p('sc_acid_hiss', _burst(5, (0.6, 1.1), boxs((7, 0.1, 7)), (0.4, 1.0), (0, 1.2, 0), 0.5, (0.25, 0.7),
                                                  'puff', GAS, spin=True, material='particles_blend'))
    P['sc_decon'] = _p('sc_decon', _burst(10, (0.6, 1.0), disc(0.8), (1, 2), (0, -3, 0), 0.4, (0.18, 0.05), 'drop',
                                          _grad((0, "#FFE0F8FF"), (1, "#0080C0FF"))))
    P['sc_tonic'] = _p('sc_tonic', _burst(16, (0.5, 0.9), sphere(0.5), (1, 2), (0, 1, 0), 0.5, (0.25, 0.05), 'spark', GOLD))
    return P


# ===================================================================== SOUNDS
SOUND_KEYS = {
    'reef_clacker': ['step', 'snap', 'guard'], 'lantern_eel': ['charge', 'bite'],
    'tide_sentinel': ['step', 'charge', 'swing'], 'gale_ray': ['flap', 'swoop'],
    'glowmaw_stalker': ['step', 'growl', 'bite'], 'sludge_bloater': ['step', 'inflate', 'bite'],
    'scrap_walker': ['step', 'lock', 'shot', 'swing'], 'fission_mite': ['step'],
}


def sounds():
    def ev(files, pitch, vol=1.0, maxd=32.0, mind=4.0, cat="hostile"):
        return {"category": cat, "max_distance": maxd, "min_distance": mind,
                "sounds": [{"name": f, "pitch": pitch, "volume": vol} for f in files]}
    g = lambda base, n, start=1: [f"sounds/{base}{i}" for i in range(start, start + n)]
    k = lambda m, x: f"{NS}.r4.{m}.{x}"
    S = {
        k('reef_clacker', 'step'): ev(g("mob/spider/step", 4), 1.6, 0.35, 16.0),
        k('reef_clacker', 'snap'): ev(g("mob/armadillo/ambient", 4), 1.5, 0.9),
        k('reef_clacker', 'guard'): ev(g("mob/turtle/hurt", 4), 1.2, 0.8),
        k('reef_clacker', 'hurt'): ev(g("mob/turtle/hurt", 4), 1.4, 0.8),
        k('reef_clacker', 'death'): ev(g("mob/turtle/death", 3), 1.3, 0.9),
        k('reef_clacker', 'ambient'): ev(g("mob/armadillo/ambient", 4), 1.2, 0.5),
        k('lantern_eel', 'charge'): ev(["sounds/mob/guardian/attack_loop"], 1.4, 0.8),
        k('lantern_eel', 'bite'): ev(g("mob/dolphin/attack", 3), 0.7, 0.9),
        k('lantern_eel', 'zap'): ev(g("mob/breeze/charge", 3), 1.6, 1.0, 40.0),
        k('lantern_eel', 'hurt'): ev(g("mob/guardian/guardian_hit", 4), 1.2, 0.8),
        k('lantern_eel', 'death'): ev(["sounds/mob/guardian/guardian_death"], 1.2, 0.9),
        k('lantern_eel', 'ambient'): ev(g("mob/guardian/ambient", 4), 1.3, 0.5),
        k('tide_sentinel', 'step'): ev(g("mob/irongolem/walk", 4), 0.8, 0.7, 24.0),
        k('tide_sentinel', 'charge'): ev(["sounds/block/beacon/power1"], 0.7, 0.9, 40.0),
        k('tide_sentinel', 'swing'): ev(["sounds/mob/irongolem/throw"], 0.7, 1.0),
        k('tide_sentinel', 'slam'): ev(g("random/explode", 4), 0.6, 0.8, 48.0),
        k('tide_sentinel', 'hurt'): ev(g("mob/irongolem/hit", 4), 0.8, 0.9),
        k('tide_sentinel', 'death'): ev(["sounds/mob/irongolem/death"], 0.7, 1.0),
        k('tide_sentinel', 'ambient'): ev(g("mob/guardian/elder_idle", 3), 0.9, 0.5),
        k('gale_ray', 'flap'): ev(g("mob/phantom/flap", 6), 1.3, 0.5, 24.0),
        k('gale_ray', 'swoop'): ev(g("mob/phantom/swoop", 4), 1.2, 1.0, 40.0),
        k('gale_ray', 'hurt'): ev(g("mob/phantom/hurt", 3), 1.4, 0.8),
        k('gale_ray', 'death'): ev(g("mob/phantom/death", 3), 1.3, 0.9),
        k('gale_ray', 'ambient'): ev(g("mob/dolphin/idle", 1, 2), 1.4, 0.5),
        k('glowmaw_stalker', 'step'): ev(g("mob/wolf/step", 5), 0.8, 0.4, 16.0),
        k('glowmaw_stalker', 'growl'): ev(g("mob/wolf/big/growl", 3), 0.8, 1.0),
        k('glowmaw_stalker', 'bite'): ev(g("mob/hoglin/attack", 2), 1.3, 0.9),
        k('glowmaw_stalker', 'hurt'): ev(g("mob/wolf/big/hurt", 3), 0.9, 0.9),
        k('glowmaw_stalker', 'death'): ev(["sounds/mob/wolf/big/death"], 0.8, 1.0),
        k('glowmaw_stalker', 'ambient'): ev(g("mob/hoglin/angry", 6), 1.2, 0.5),
        k('sludge_bloater', 'step'): ev(g("mob/slime/small", 5), 0.6, 0.4, 16.0),
        k('sludge_bloater', 'inflate'): ev(g("mob/strider/idle", 3), 0.5, 0.9),
        k('sludge_bloater', 'burst'): ev(g("mob/slime/big", 4), 0.5, 1.0, 40.0),
        k('sludge_bloater', 'bite'): ev(g("mob/slime/attack", 2), 0.6, 0.9),
        k('sludge_bloater', 'hurt'): ev(g("mob/slime/big", 4), 0.8, 0.9),
        k('sludge_bloater', 'death'): ev(["sounds/random/fizz"], 0.6, 1.0),
        k('sludge_bloater', 'ambient'): ev(g("mob/frog/idle", 4), 0.5, 0.6),
        k('scrap_walker', 'step'): ev(g("mob/irongolem/walk", 4), 1.3, 0.6, 24.0),
        k('scrap_walker', 'lock'): ev(["sounds/crossbow/loading_start", "sounds/crossbow/loading_end"], 0.8, 1.0, 40.0),
        k('scrap_walker', 'shot'): ev(g("random/bowhit", 4), 0.6, 1.0, 40.0),
        k('scrap_walker', 'swing'): ev(["sounds/mob/irongolem/throw"], 1.2, 0.9),
        k('scrap_walker', 'hurt'): ev(g("mob/irongolem/hit", 4), 1.3, 0.9),
        k('scrap_walker', 'death'): ev(["sounds/random/anvil_land"], 0.7, 1.0),
        k('scrap_walker', 'ambient'): ev(g("block/trial_spawner/ambient", 5), 0.7, 0.5),
        k('fission_mite', 'step'): ev(g("mob/silverfish/step", 4), 1.4, 0.3, 12.0),
        k('fission_mite', 'pop'): ev(g("block/amethyst/break", 4), 1.2, 1.0, 32.0),
        k('fission_mite', 'hurt'): ev(g("mob/silverfish/hit", 3), 1.2, 0.8),
        k('fission_mite', 'death'): ev(["sounds/mob/silverfish/kill"], 1.2, 0.9),
        k('fission_mite', 'ambient'): ev(g("mob/silverfish/say", 4), 1.3, 0.4),
        # the realms
        f"{NS}.r4.vent": ev(g("bubbles/upwards_ambient", 5), 1.0, 0.7, 20.0, 3.0, "ambient"),
        f"{NS}.r4.breath": ev(g("bubbles/bubble", 3), 1.2, 0.9, 12.0, 2.0, "player"),
        f"{NS}.r4.current": ev(["sounds/liquid/water"], 1.2, 0.35, 16.0, 2.0, "ambient"),
        f"{NS}.r4.whirlpool": ev(g("bubbles/whirlpool_ambient", 5), 0.8, 1.0, 48.0, 8.0, "ambient"),
        f"{NS}.r4.whirl_toss": ev(["sounds/liquid/splash", "sounds/liquid/splash2"], 0.8, 1.0, 32.0, 4.0, "ambient"),
        f"{NS}.r4.tide_turn": ev(g("mob/guardian/elder_idle", 3), 0.6, 0.6, 64.0, 16.0, "ambient"),
        f"{NS}.r4.geiger": ev(["sounds/random/click"], 2.0, 0.35, 8.0, 1.0, "player"),
        f"{NS}.r4.rad_warn": ev(["sounds/block/beacon/deactivate"], 1.4, 0.6, 8.0, 1.0, "player"),
        f"{NS}.r4.tonic": ev(["sounds/block/beacon/activate"], 1.6, 0.6, 8.0, 1.0, "player"),
        f"{NS}.r4.storm_warn": ev(g("ambient/weather/thunder", 3), 0.6, 0.6, 64.0, 16.0, "weather"),
        f"{NS}.r4.acid_rain": ev(g("ambient/weather/rain", 4), 0.7, 0.4, 16.0, 2.0, "weather"),
        f"{NS}.r4.hiss": ev(["sounds/random/fizz"], 0.9, 0.4, 12.0, 2.0, "weather"),
        f"{NS}.r4.geyser_warn": ev(g("bubbles/whirlpool_ambient", 5), 0.5, 0.8, 32.0, 4.0, "block"),
        f"{NS}.r4.geyser": ev(g("mob/breeze/charge", 3), 0.5, 1.0, 48.0, 6.0, "block"),
    }
    return S


# ===================================================================== FOGS
def fog(ident, color, start, end, wcolor, wstart=0.0, wend=24.0, wx_start=None):
    return {"format_version": "1.16.100", "minecraft:fog_settings": {
        "description": {"identifier": ident},
        "distance": {
            "air": {"fog_start": start, "fog_end": end, "fog_color": color, "render_distance_type": "fixed"},
            "weather": {"fog_start": wx_start if wx_start is not None else start * 0.7, "fog_end": end, "fog_color": color,
                        "render_distance_type": "fixed"},
            "water": {"fog_start": wstart, "fog_end": wend, "fog_color": wcolor, "render_distance_type": "fixed"}}}}


# ===================================================================== DATA FOR THE SCRIPTS
def data_js():
    lens = {}
    for n in RM.ORDER:
        A = RM.anims(n)
        lens[n] = {str(v): int(round(A[an]['animation_length'] * 20)) for v, an in RM.ACTS[n].items()}
    js = "// generated by build/gen_realms4.py - the Tidewake Sea and Glowscar Wastes creatures\n"
    js += f"export const R4_MOBS = {json.dumps(RM.ORDER)};\n"
    js += f"export const R4_REALM = {json.dumps(RM.REALM)};\n"
    js += f"export const R4_ACT_TICKS = {json.dumps(lens)};\n"
    js += f"export const R4_HP = {json.dumps({n: STATS[n]['hp'] for n in RM.ORDER})};\n"
    return js


LANG = {
    f"item.{NS}:air_bladder.name": "§bAir Bladder",
    f"item.{NS}:glow_gland.name": "§aGlow Gland",
    f"item.{NS}:antirad_tonic.name": "§eAntirad Tonic",
}


# ===================================================================== BUILD
def build(BP, RP):
    lang = dict(LANG)
    os.makedirs(f'{RP}/textures/entity/{NS}', exist_ok=True)
    for n in RM.ORDER:
        M = RM.build(n)
        A = anim_extras(n, RM.anims(n))
        W(f'{RP}/models/entity/{NS}_{n}.geo.json', M.to_json(vis_w=4, vis_h=4, vis_off=(0, 1, 0)))
        RM.paint(n, M).save(f'{RP}/textures/entity/{NS}/{n}.png')
        W(f'{RP}/animations/{NS}_{n}.animation.json', anim_file(n, A))
        W(f'{RP}/animation_controllers/{NS}_{n}.animation_controllers.json', controller_file(n))
        W(f'{RP}/render_controllers/{NS}_{n}.render_controllers.json', render_controller(n))
        W(f'{RP}/entity/{NS}_{n}.entity.json', client_entity(n, A))
        W(f'{BP}/entities/{NS}_{n}.json', bp_entity(n))
        lang[f"entity.{NS}:{n}.name"] = NAMES[n]
        lang[f"item.spawn_egg.entity.{NS}:{n}.name"] = f"Spawn {NAMES[n][2:]}"
    for n, pools in mob_loot().items():
        W(f'{BP}/loot_tables/{NS}/entities/{n}.json', {"pools": pools})
    for k, v in chest_tables().items():
        W(f'{BP}/loot_tables/{NS}/chests/{k}.json', v)
    for k, v in bp_items().items():
        W(f'{BP}/items/{NS}_{k}.json', v)
    for k, v in recipes().items():
        W(f'{BP}/recipes/{NS}_{k}.json', v)
    os.makedirs(f'{RP}/textures/particle', exist_ok=True)
    fx_atlas().save(f'{RP}/{FX}.png')
    for k, v in particles().items():
        W(f'{RP}/particles/{NS}_{k}.json', v)
    W(f'{RP}/fogs/{NS}_acid_storm.json', fog(f'{NS}:acid_storm', '#9DB24A', 4.0, 46.0, '#3E6A1C', 0.0, 16.0, 2.0))
    W(f'{RP}/fogs/{NS}_tide_mist.json', fog(f'{NS}:tide_mist', '#CDEFEA', 6.0, 40.0, '#1E7FA0', 0.0, 24.0, 4.0))
    W(f'{BP}/scripts/realm4_data.js', data_js())
    tex = {}
    os.makedirs(f'{RP}/textures/items', exist_ok=True)
    for name in ITEMS:
        item_icon(name).save(f'{RP}/textures/items/{NS}_{name}.png')
        tex[f'{NS}_{name}'] = f'textures/items/{NS}_{name}'
    return {'lang': lang, 'sounds': sounds(), 'item_textures': tex, 'terrain_textures': {}}


if __name__ == '__main__':
    import tempfile
    out = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()
    r = build(f'{out}/BP', f'{out}/RP')
    print(out, {k: len(v) for k, v in r.items()})
