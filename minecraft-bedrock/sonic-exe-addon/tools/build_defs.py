#!/usr/bin/env python3
"""Write all behavior/resource JSON definitions (entities, items, blocks, client
entities, render controllers, prop animations, fogs, particles, texts).

Hand-tuned values live here so every file stays consistent.
"""
import json
import os

from build_anims import exe_client_animate, EXE_ANIMS, MOVES

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
BP = os.path.join(ROOT, "packs", "SonicEXE_BP")
RP = os.path.join(ROOT, "packs", "SonicEXE_RP")
LT = "query.life_time"


def write(base, rel, data):
    path = os.path.join(base, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(data, f, indent=1)


def seq(*steps):
    return {"sequence": list(steps)}


IMMUNE = {"minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": False}]}}
STATIC_BODY = {
    "minecraft:physics": {"has_gravity": False, "has_collision": True},
    "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
    "minecraft:knockback_resistance": {"value": 1.0},
}


def entity(identifier, components, groups=None, events=None, properties=None, spawnable=False):
    desc = {"identifier": identifier, "is_spawnable": spawnable, "is_summonable": True, "is_experimental": False}
    if properties:
        desc["properties"] = properties
    e = {"description": desc, "components": components}
    if groups:
        e["component_groups"] = groups
    if events:
        e["events"] = events
    return {"format_version": "1.20.50", "minecraft:entity": e}


MOVE_PROPS = {
    # v3.3: hunt moves and powers (a second channel; enums hold at most 16 values)
    "sonicexe:move": {"type": "enum", "values": ["none"] + MOVES, "default": "none", "client_sync": True},
    # invisible: only the eyes render
    "sonicexe:invis": {"type": "bool", "default": False, "client_sync": True},
}
EXE_PROPS = {
    "sonicexe:state": {"type": "enum", "values": ["stalk", "chase", "rage"], "default": "stalk", "client_sync": True},
    "sonicexe:action": {"type": "enum", "values": ["none", "laugh", "point", "spindash", "tentacles", "grab", "float", "glitch", "peek", "crawl",
                                                    "scream", "too_slow", "stretch", "slam"],
                        "default": "none", "client_sync": True},
    **MOVE_PROPS,
}


def target_players(radius):
    return {
        "priority": 1, "must_see": False, "reselect_targets": True, "within_radius": radius,
        "entity_types": [{"filters": {"all_of": [
            {"test": "is_family", "subject": "other", "value": "player"},
            {"test": "has_tag", "subject": "other", "operator": "!=", "value": "sonicexe:spared"},
        ]}, "max_dist": radius}],
    }


def bp_entities():
    # ------------------------------------------------------------- Sonic.exe
    exe = entity(
        "sonicexe:sonic_exe",
        {
            "minecraft:type_family": {"family": ["sonic_exe", "sonicexe", "monster", "mob"]},
            "minecraft:health": {"value": 300, "max": 300},
            "minecraft:collision_box": {"width": 0.7, "height": 2.4},
            "minecraft:movement": {"value": 0.3},
            "minecraft:movement.basic": {},
            "minecraft:jump.static": {},
            "minecraft:navigation.walk": {"can_path_over_water": True, "avoid_water": True, "avoid_damage_blocks": True,
                                          "can_open_doors": True, "can_pass_doors": True, "can_break_doors": True},
            "minecraft:annotation.open_door": {},
            "minecraft:annotation.break_door": {},
            "minecraft:can_climb": {},
            "minecraft:follow_range": {"value": 96, "max": 96},
            "minecraft:knockback_resistance": {"value": 0.85},
            "minecraft:fire_immune": {},
            "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_water": True},
            "minecraft:damage_sensor": {"triggers": [
                {"cause": "fall", "deals_damage": False},
                {"cause": "suffocation", "deals_damage": False},
                {"cause": "drowning", "deals_damage": False},
                {"cause": "lava", "deals_damage": False},
            ]},
            "minecraft:physics": {},
            "minecraft:pushable": {"is_pushable": True, "is_pushable_by_piston": True},
            "minecraft:nameable": {},
            "minecraft:despawn": {"despawn_from_distance": {"min_distance": 96, "max_distance": 160}},
            "minecraft:loot": {"table": "loot_tables/entities/sonic_exe.json"},
            "minecraft:experience_reward": {"on_death": "query.last_hit_by_player ? 120 : 0"},
            "minecraft:behavior.float": {"priority": 0},
            "minecraft:is_hidden_when_invisible": {},
            "minecraft:conditional_bandwidth_optimization": {},
        },
        groups={
            "sonicexe:stalk": {
                "minecraft:movement": {"value": 0.3},
                "minecraft:behavior.look_at_player": {"priority": 1, "look_distance": 96, "probability": 1.0,
                                                      "angle_of_view_horizontal": 360, "look_time": [400, 600]},
            },
            "sonicexe:chase": {
                "minecraft:movement": {"value": 0.35},
                "minecraft:attack": {"damage": 8, "effect_name": "wither", "effect_duration": 3},
                "minecraft:behavior.melee_attack": {"priority": 2, "speed_multiplier": 1.3, "track_target": True, "require_complete_path": False},
                "minecraft:behavior.leap_at_target": {"priority": 3, "yd": 0.45, "must_be_on_ground": True},
                "minecraft:behavior.hurt_by_target": {"priority": 1},
                "minecraft:behavior.nearest_attackable_target": target_players(64),
                "minecraft:ambient_sound_interval": {"value": 8, "range": 8, "event_name": "ambient"},
                "minecraft:boss": {"should_darken_sky": True, "hud_range": 48},
            },
            "sonicexe:rage": {
                "minecraft:movement": {"value": 0.43},
                "minecraft:attack": {"damage": 12, "effect_name": "wither", "effect_duration": 5},
                "minecraft:behavior.melee_attack": {"priority": 2, "speed_multiplier": 1.4, "track_target": True, "require_complete_path": False},
                "minecraft:behavior.leap_at_target": {"priority": 3, "yd": 0.55, "must_be_on_ground": True},
                "minecraft:behavior.hurt_by_target": {"priority": 1},
                "minecraft:behavior.nearest_attackable_target": target_players(96),
                "minecraft:ambient_sound_interval": {"value": 5, "range": 5, "event_name": "ambient"},
                "minecraft:boss": {"should_darken_sky": True, "hud_range": 64},
            },
            "sonicexe:float": {"minecraft:physics": {"has_gravity": False}},
            "sonicexe:vanish": {"minecraft:instant_despawn": {}},
        },
        events={
            "minecraft:entity_spawned": seq({"add": {"component_groups": ["sonicexe:stalk"]}}, {"set_property": {"sonicexe:state": "stalk"}}),
            "sonicexe:stalk": seq({"remove": {"component_groups": ["sonicexe:chase", "sonicexe:rage"]}},
                                  {"add": {"component_groups": ["sonicexe:stalk"]}}, {"set_property": {"sonicexe:state": "stalk"}}),
            "sonicexe:start_chase": seq({"remove": {"component_groups": ["sonicexe:stalk", "sonicexe:rage"]}},
                                        {"add": {"component_groups": ["sonicexe:chase"]}}, {"set_property": {"sonicexe:state": "chase"}}),
            "sonicexe:enrage": seq({"remove": {"component_groups": ["sonicexe:stalk", "sonicexe:chase"]}},
                                   {"add": {"component_groups": ["sonicexe:rage"]}}, {"set_property": {"sonicexe:state": "rage"}}),
            "sonicexe:float_on": {"add": {"component_groups": ["sonicexe:float"]}},
            "sonicexe:float_off": {"remove": {"component_groups": ["sonicexe:float"]}},
            "sonicexe:vanish": {"add": {"component_groups": ["sonicexe:vanish"]}},
        },
        properties=EXE_PROPS,
        spawnable=True,
    )
    write(BP, "entities/sonic_exe.json", exe)

    # ------------------------------------------------------------- illusion
    ill = entity(
        "sonicexe:exe_illusion",
        {
            "minecraft:type_family": {"family": ["sonicexe", "sonicexe_illusion", "inanimate"]},
            "minecraft:health": {"value": 20, "max": 20},
            "minecraft:collision_box": {"width": 0.7, "height": 2.4},
            "minecraft:movement": {"value": 0.0},
            "minecraft:movement.basic": {},
            "minecraft:behavior.look_at_player": {"priority": 0, "look_distance": 96, "probability": 1.0,
                                                  "angle_of_view_horizontal": 360, "look_time": [1000, 1000]},
            "minecraft:timer": {"time": 30, "looping": False, "time_down_event": {"event": "sonicexe:vanish"}},
            **IMMUNE, **STATIC_BODY,
        },
        groups={"sonicexe:vanish": {"minecraft:instant_despawn": {}}},
        events={"sonicexe:vanish": {"add": {"component_groups": ["sonicexe:vanish"]}}},
        properties=EXE_PROPS,
    )
    write(BP, "entities/exe_illusion.json", ill)

    # ------------------------------------------------------------- the fake (v3.3): normal Sonic, waving. It isn't.
    fake = entity(
        "sonicexe:fake_sonic",
        {
            "minecraft:type_family": {"family": ["sonicexe", "sonicexe_illusion", "inanimate"]},
            "minecraft:health": {"value": 20, "max": 20},
            "minecraft:collision_box": {"width": 0.7, "height": 2.4},
            "minecraft:movement": {"value": 0.0},
            "minecraft:movement.basic": {},
            "minecraft:behavior.look_at_player": {"priority": 0, "look_distance": 96, "probability": 1.0,
                                                  "angle_of_view_horizontal": 360, "look_time": [1000, 1000]},
            "minecraft:timer": {"time": 150, "looping": False, "time_down_event": {"event": "sonicexe:vanish"}},
            **IMMUNE, **STATIC_BODY,
        },
        groups={"sonicexe:vanish": {"minecraft:instant_despawn": {}}},
        events={"sonicexe:vanish": {"add": {"component_groups": ["sonicexe:vanish"]}}},
        properties={"sonicexe:turn": {"type": "bool", "default": False, "client_sync": True}},
    )
    write(BP, "entities/fake_sonic.json", fake)

    # ------------------------------------------------------------- haunted TV
    tv = entity(
        "sonicexe:haunted_tv",
        {
            "minecraft:type_family": {"family": ["sonicexe_tv", "inanimate"]},
            "minecraft:health": {"value": 10, "max": 10},
            "minecraft:collision_box": {"width": 0.8, "height": 0.85},
            "minecraft:physics": {},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": True},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:persistent": {},
            "minecraft:loot": {"table": "loot_tables/entities/haunted_tv.json"},
            "minecraft:damage_sensor": {"triggers": [{"cause": "fall", "deals_damage": False}]},
            "minecraft:interact": {"interactions": [{
                "on_interact": {"filters": {"all_of": [
                    {"test": "is_family", "subject": "other", "value": "player"},
                    {"test": "has_equipment", "subject": "other", "domain": "hand", "value": "sonicexe:cursed_cartridge"},
                ]}, "event": "sonicexe:insert_cartridge", "target": "self"},
                "use_item": True,
                "interact_text": "action.interact.sonicexe.insert",
            }, {
                "on_interact": {"filters": {"all_of": [
                    {"test": "is_family", "subject": "other", "value": "player"},
                    {"test": "has_equipment", "subject": "other", "domain": "hand", "value": "sonicexe:xoniezer_disc"},
                ]}, "event": "sonicexe:insert_disc", "target": "self"},
                "use_item": True,
                "interact_text": "action.interact.sonicexe.insert_disc",
            }]},
        },
        events={"sonicexe:insert_cartridge": {"set_property": {"sonicexe:screen": "static"}},
                "sonicexe:insert_disc": {"set_property": {"sonicexe:screen": "static"}}},
        properties={"sonicexe:screen": {"type": "enum", "values": ["off", "static", "face"], "default": "off", "client_sync": True}},
    )
    write(BP, "entities/haunted_tv.json", tv)

    # ------------------------------------------------------------- tentacle
    tent = entity(
        "sonicexe:tentacle",
        {
            "minecraft:type_family": {"family": ["sonicexe", "sonicexe_tentacle", "inanimate"]},
            "minecraft:health": {"value": 16, "max": 16},
            "minecraft:collision_box": {"width": 0.6, "height": 2.6},
            "minecraft:movement": {"value": 0.0},
            "minecraft:movement.basic": {},
            "minecraft:behavior.look_at_player": {"priority": 0, "look_distance": 16, "probability": 1.0,
                                                  "angle_of_view_horizontal": 360, "look_time": [1000, 1000]},
            "minecraft:timer": {"time": 9, "looping": False, "time_down_event": {"event": "sonicexe:vanish"}},
            "minecraft:damage_sensor": {"triggers": [{"cause": "fall", "deals_damage": False}, {"cause": "suffocation", "deals_damage": False}]},
            **STATIC_BODY,
        },
        groups={"sonicexe:vanish": {"minecraft:instant_despawn": {}}},
        events={"sonicexe:vanish": {"add": {"component_groups": ["sonicexe:vanish"]}}},
    )
    write(BP, "entities/tentacle.json", tent)

    # ------------------------------------------------------------- rift props
    def prop(identifier, extra=None, variants=0, look=False, collision=(0.6, 1.0), persistent=True, timer=None, family="sonicexe_prop", look_dist=20):
        comps = {
            "minecraft:type_family": {"family": [family, "sonicexe_prop", "inanimate"]},
            "minecraft:health": {"value": 1000, "max": 1000},
            "minecraft:collision_box": {"width": collision[0], "height": collision[1]},
            **IMMUNE, **STATIC_BODY,
        }
        if persistent:
            comps["minecraft:persistent"] = {}
        if look:
            comps.update({
                "minecraft:movement": {"value": 0.0},
                "minecraft:movement.basic": {},
                "minecraft:behavior.look_at_player": {"priority": 0, "look_distance": look_dist, "probability": 1.0,
                                                      "angle_of_view_horizontal": 360, "look_time": [1000, 1000]},
            })
        if timer:
            comps["minecraft:timer"] = {"time": timer, "looping": False, "time_down_event": {"event": "sonicexe:vanish"}}
        if extra:
            comps.update(extra)
        groups = {"sonicexe:vanish": {"minecraft:instant_despawn": {}},
                  "sonicexe:temporary": {"minecraft:timer": {"time": 300, "looping": False, "time_down_event": {"event": "sonicexe:vanish"}}}}
        events = {"sonicexe:vanish": {"add": {"component_groups": ["sonicexe:vanish"]}},
                  "sonicexe:make_temporary": {"add": {"component_groups": ["sonicexe:temporary"]}}}
        if variants:
            for v in range(variants):
                groups[f"sonicexe:v{v}"] = {"minecraft:variant": {"value": v}}
            events["minecraft:entity_spawned"] = {"randomize": [{"weight": 1, "add": {"component_groups": [f"sonicexe:v{v}"]}} for v in range(variants)]}
            for v in range(variants):
                events[f"sonicexe:set_v{v}"] = {"add": {"component_groups": [f"sonicexe:v{v}"]}}
        write(BP, f"entities/{identifier.split(':')[1]}.json", entity(identifier, comps, groups, events))

    prop("sonicexe:dead_palm", variants=2, collision=(0.5, 3.0))
    prop("sonicexe:eye_flower", variants=2, look=True, collision=(0.4, 2.2))
    prop("sonicexe:corpse", variants=3, collision=(0.6, 0.3))
    prop("sonicexe:totem", collision=(0.6, 2.2))
    prop("sonicexe:rift_sky", collision=(0.1, 0.1), persistent=False, family="sonicexe_sky")
    prop("sonicexe:rift_portal", look=True, collision=(0.1, 0.1), persistent=False, timer=90, family="sonicexe_portal")
    # Xoniezer's world
    prop("sonicexe:x_tree", collision=(0.7, 6.0))
    prop("sonicexe:hanging_body", collision=(0.5, 2.0))
    prop("sonicexe:x_eye_flower", look=True, collision=(0.4, 2.2))
    prop("sonicexe:flesh_tentacle", look=True, collision=(0.6, 2.6))
    prop("sonicexe:x_sky", collision=(0.1, 0.1), persistent=False, family="sonicexe_sky")
    prop("sonicexe:sky_eye", look=True, collision=(0.1, 0.1), persistent=False, family="sonicexe_sky", look_dist=160)
    # v3.2 nightmares
    prop("sonicexe:bone_spike", collision=(0.5, 2.2), persistent=False, timer=4)
    prop("sonicexe:sky_face", look=True, collision=(0.1, 0.1), persistent=False, timer=40, family="sonicexe_sky", look_dist=200)
    prop("sonicexe:sky_face_x", look=True, collision=(0.1, 0.1), persistent=False, timer=40, family="sonicexe_sky", look_dist=200)
    prop("sonicexe:remains", collision=(0.8, 0.4), timer=300)
    prop("sonicexe:x_gateway", look=True, collision=(0.1, 0.1), persistent=False, timer=90, family="sonicexe_portal")
    bp_xoniezer()


X_PROPS = {
    "sonicexe:state": {"type": "enum", "values": ["stalk", "chase", "rage"], "default": "stalk", "client_sync": True},
    "sonicexe:action": {"type": "enum", "values": ["none", "talk", "laugh", "point", "float", "grab", "strings", "lunge", "glitch", "transform", "peek", "crawl",
                                                    "scream", "too_slow", "stretch", "slam"],
                        "default": "none", "client_sync": True},
    "sonicexe:form": {"type": "int", "range": [1, 2], "default": 1, "client_sync": True},
    **MOVE_PROPS,
}


def bp_xoniezer():
    x = entity(
        "sonicexe:xoniezer",
        {
            "minecraft:type_family": {"family": ["xoniezer", "sonicexe", "monster", "mob"]},
            "minecraft:health": {"value": 600, "max": 600},
            "minecraft:collision_box": {"width": 0.7, "height": 2.4},
            "minecraft:movement": {"value": 0.32},
            "minecraft:movement.basic": {},
            "minecraft:jump.static": {},
            "minecraft:navigation.walk": {"can_path_over_water": True, "avoid_water": True, "avoid_damage_blocks": True,
                                          "can_open_doors": True, "can_pass_doors": True, "can_break_doors": True},
            "minecraft:annotation.open_door": {},
            "minecraft:annotation.break_door": {},
            "minecraft:can_climb": {},
            "minecraft:follow_range": {"value": 128, "max": 128},
            "minecraft:knockback_resistance": {"value": 0.95},
            "minecraft:fire_immune": {},
            "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_water": True},
            "minecraft:damage_sensor": {"triggers": [
                {"cause": "fall", "deals_damage": False}, {"cause": "suffocation", "deals_damage": False},
                {"cause": "drowning", "deals_damage": False}, {"cause": "lava", "deals_damage": False},
                {"cause": "fire", "deals_damage": False}, {"cause": "fire_tick", "deals_damage": False},
            ]},
            "minecraft:physics": {},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": True},
            "minecraft:nameable": {},
            "minecraft:despawn": {"despawn_from_distance": {"min_distance": 128, "max_distance": 200}},
            "minecraft:loot": {"table": "loot_tables/entities/xoniezer.json"},
            "minecraft:experience_reward": {"on_death": "query.last_hit_by_player ? 300 : 0"},
            "minecraft:behavior.float": {"priority": 0},
            "minecraft:conditional_bandwidth_optimization": {},
        },
        groups={
            "sonicexe:stalk": {
                "minecraft:movement": {"value": 0.32},
                "minecraft:behavior.look_at_player": {"priority": 1, "look_distance": 128, "probability": 1.0,
                                                      "angle_of_view_horizontal": 360, "look_time": [400, 600]},
            },
            "sonicexe:chase": {
                "minecraft:movement": {"value": 0.37},
                "minecraft:attack": {"damage": 10, "effect_name": "wither", "effect_duration": 4},
                "minecraft:behavior.melee_attack": {"priority": 2, "speed_multiplier": 1.35, "track_target": True, "require_complete_path": False},
                "minecraft:behavior.leap_at_target": {"priority": 3, "yd": 0.5, "must_be_on_ground": True},
                "minecraft:behavior.hurt_by_target": {"priority": 1},
                "minecraft:behavior.nearest_attackable_target": target_players(96),
                "minecraft:ambient_sound_interval": {"value": 9, "range": 8, "event_name": "ambient"},
                "minecraft:boss": {"should_darken_sky": True, "hud_range": 64},
            },
            "sonicexe:rage": {
                "minecraft:movement": {"value": 0.45},
                "minecraft:attack": {"damage": 15, "effect_name": "wither", "effect_duration": 6},
                "minecraft:behavior.melee_attack": {"priority": 2, "speed_multiplier": 1.45, "track_target": True, "require_complete_path": False},
                "minecraft:behavior.leap_at_target": {"priority": 3, "yd": 0.6, "must_be_on_ground": True},
                "minecraft:behavior.hurt_by_target": {"priority": 1},
                "minecraft:behavior.nearest_attackable_target": target_players(128),
                "minecraft:ambient_sound_interval": {"value": 5, "range": 5, "event_name": "ambient"},
                "minecraft:boss": {"should_darken_sky": True, "hud_range": 80},
            },
            "sonicexe:form2": {
                "minecraft:scale": {"value": 1.2},
                "minecraft:collision_box": {"width": 0.8, "height": 2.9},
            },
            "sonicexe:float": {"minecraft:physics": {"has_gravity": False}},
            "sonicexe:vanish": {"minecraft:instant_despawn": {}},
        },
        events={
            "minecraft:entity_spawned": seq({"add": {"component_groups": ["sonicexe:stalk"]}}, {"set_property": {"sonicexe:state": "stalk"}}),
            "sonicexe:stalk": seq({"remove": {"component_groups": ["sonicexe:chase", "sonicexe:rage"]}},
                                  {"add": {"component_groups": ["sonicexe:stalk"]}}, {"set_property": {"sonicexe:state": "stalk"}}),
            "sonicexe:start_chase": seq({"remove": {"component_groups": ["sonicexe:stalk", "sonicexe:rage"]}},
                                        {"add": {"component_groups": ["sonicexe:chase"]}}, {"set_property": {"sonicexe:state": "chase"}}),
            "sonicexe:enrage": seq({"remove": {"component_groups": ["sonicexe:stalk", "sonicexe:chase"]}},
                                   {"add": {"component_groups": ["sonicexe:rage"]}}, {"set_property": {"sonicexe:state": "rage"}}),
            "sonicexe:transform": seq({"add": {"component_groups": ["sonicexe:form2"]}}, {"set_property": {"sonicexe:form": 2}}),
            "sonicexe:float_on": {"add": {"component_groups": ["sonicexe:float"]}},
            "sonicexe:float_off": {"remove": {"component_groups": ["sonicexe:float"]}},
            "sonicexe:vanish": {"add": {"component_groups": ["sonicexe:vanish"]}},
        },
        properties=X_PROPS,
        spawnable=True,
    )
    write(BP, "entities/xoniezer.json", x)
    ill = entity(
        "sonicexe:x_illusion",
        {
            "minecraft:type_family": {"family": ["sonicexe", "sonicexe_illusion", "inanimate"]},
            "minecraft:health": {"value": 20, "max": 20},
            "minecraft:collision_box": {"width": 0.7, "height": 2.4},
            "minecraft:movement": {"value": 0.0},
            "minecraft:movement.basic": {},
            "minecraft:behavior.look_at_player": {"priority": 0, "look_distance": 96, "probability": 1.0,
                                                  "angle_of_view_horizontal": 360, "look_time": [1000, 1000]},
            "minecraft:timer": {"time": 30, "looping": False, "time_down_event": {"event": "sonicexe:vanish"}},
            **IMMUNE, **STATIC_BODY,
        },
        groups={"sonicexe:vanish": {"minecraft:instant_despawn": {}}},
        events={"sonicexe:vanish": {"add": {"component_groups": ["sonicexe:vanish"]}}},
        properties=X_PROPS,
    )
    write(BP, "entities/x_illusion.json", ill)


def bp_misc():
    write(BP, "loot_tables/entities/sonic_exe.json", {"pools": [
        {"rolls": 1, "entries": [{"type": "item", "name": "minecraft:gold_nugget", "weight": 1,
                                  "functions": [{"function": "set_count", "count": {"min": 16, "max": 40}}]}]},
        {"rolls": 1, "entries": [{"type": "item", "name": "minecraft:redstone", "weight": 1,
                                  "functions": [{"function": "set_count", "count": {"min": 3, "max": 8}}]}]},
        {"conditions": [{"condition": "killed_by_player"}, {"condition": "random_chance", "chance": 0.25}],
         "rolls": 1, "entries": [{"type": "item", "name": "minecraft:echo_shard", "weight": 1}]},
    ]})
    write(BP, "loot_tables/entities/xoniezer.json", {"pools": [
        {"rolls": 1, "entries": [{"type": "item", "name": "minecraft:gold_nugget", "weight": 1,
                                  "functions": [{"function": "set_count", "count": {"min": 24, "max": 64}}]}]},
        {"rolls": 1, "entries": [{"type": "item", "name": "minecraft:echo_shard", "weight": 1,
                                  "functions": [{"function": "set_count", "count": {"min": 1, "max": 3}}]}]},
        {"conditions": [{"condition": "killed_by_player"}], "rolls": 1,
         "entries": [{"type": "item", "name": "minecraft:nether_star", "weight": 1}]},
    ]})
    write(BP, "loot_tables/entities/haunted_tv.json", {"pools": [
        {"rolls": 1, "entries": [{"type": "item", "name": "sonicexe:small_tv", "weight": 1}]}]})
    write(BP, "loot_tables/empty.json", {"pools": []})

    def item(ident, icon, extra=None, stack=1):
        comps = {
            "minecraft:icon": {"texture": icon},
            "minecraft:display_name": {"value": f"item.{ident}.name"},
            "minecraft:max_stack_size": stack,
        }
        if extra:
            comps.update(extra)
        write(BP, f"items/{ident.split(':')[1]}.json", {"format_version": "1.20.50", "minecraft:item": {
            "description": {"identifier": ident, "menu_category": {"category": "items"}}, "components": comps}})

    item("sonicexe:cursed_cartridge", "sonicexe_cursed_cartridge", {"minecraft:glint": True})
    item("sonicexe:small_tv", "sonicexe_small_tv", {"minecraft:entity_placer": {"entity": "sonicexe:haunted_tv"}}, stack=16)
    item("sonicexe:config_wheel", "sonicexe_config_wheel", {"minecraft:glint": True})
    item("sonicexe:xoniezer_disc", "sonicexe_xoniezer_disc", {"minecraft:glint": True})
    # the two cursed god items found in their worlds (script: loot.js)
    item("sonicexe:dark_emerald", "sonicexe_dark_emerald", {"minecraft:glint": True})
    item("sonicexe:void_eye", "sonicexe_void_eye", {"minecraft:glint": True})
    item("sonicexe:ring", "sonicexe_ring", stack=64)

    def block(ident, geo, tex, sel_h=1, solid=False, color="#7a0000"):
        comps = {
            "minecraft:geometry": geo,
            "minecraft:material_instances": {"*": {"texture": tex, "render_method": "alpha_test", "ambient_occlusion": False, "face_dimming": False}},
            "minecraft:collision_box": False,
            "minecraft:selection_box": {"origin": [-8, 0, -8], "size": [16, sel_h, 16]},
            "minecraft:destructible_by_mining": {"seconds_to_destroy": 0.1},
            "minecraft:destructible_by_explosion": {"explosion_resistance": 0},
            "minecraft:light_dampening": 0,
            "minecraft:map_color": color,
            "minecraft:loot": "loot_tables/empty.json",
        }
        write(BP, f"blocks/{ident.split(':')[1]}.json", {"format_version": "1.20.60", "minecraft:block": {
            "description": {"identifier": ident, "menu_category": {"category": "nature"}}, "components": comps}})

    block("sonicexe:blood_puddle", "geometry.sonicexe_decal", "sonicexe_blood_puddle")
    block("sonicexe:blood_splatter", "geometry.sonicexe_decal", "sonicexe_blood_splatter")
    block("sonicexe:dead_grass", "geometry.sonicexe_cross", "sonicexe_dead_grass", sel_h=12, color="#8a7a3a")


# =================================================================== RP
def client(identifier, textures, geometry, material, animations=None, animate=None, rc=None, extra=None):
    desc = {
        "identifier": identifier,
        "materials": {"default": material},
        "textures": textures,
        "geometry": geometry,
        "render_controllers": [rc or "controller.render.sonicexe_default"],
    }
    if animations:
        desc["animations"] = animations
    if animate:
        desc["scripts"] = {"animate": animate}
    if extra:
        desc.update(extra)
    return {"format_version": "1.10.0", "minecraft:client_entity": {"description": desc}}


def rp_entities():
    exe_anims = {k: f"animation.sonic_exe.{k}" for k in EXE_ANIMS}
    exe_anims["move"] = "controller.animation.sonic_exe.move"
    write(RP, "entity/sonic_exe.entity.json", client(
        "sonicexe:sonic_exe", {"default": "textures/entity/sonic_exe", "invis": "textures/entity/sonic_exe_invis"}, {"default": "geometry.sonic_exe"},
        "entity_emissive_alpha", exe_anims, exe_client_animate(), rc="controller.render.sonicexe_invis",
        extra={"spawn_egg": {"base_color": "#1b2a9c", "overlay_color": "#a00000"}}))
    fake_anims = {k: f"animation.sonic_exe.{k}" for k in
                  ["look_at_target", "breathe", "ears", "fingers_idle", "fluff", "quill_flow", "hide_tentacles", "hide_ball", "fake_wave", "glitch"]}
    turn = "query.property('sonicexe:turn')"
    write(RP, "entity/fake_sonic.entity.json", client(
        "sonicexe:fake_sonic", {"fake": "textures/entity/fake_sonic", "exe": "textures/entity/sonic_exe"}, {"default": "geometry.sonic_exe"},
        "entity_emissive_alpha", fake_anims,
        ["look_at_target", "breathe", "ears", "fingers_idle", "fluff", "quill_flow", "hide_tentacles", "hide_ball",
         {"fake_wave": f"!{turn}"}, {"glitch": turn}], rc="controller.render.sonicexe_fake"))
    ill_anims = dict(exe_anims)
    ill_anims["flicker"] = "animation.sonicexe.illusion_flicker"
    write(RP, "entity/exe_illusion.entity.json", client(
        "sonicexe:exe_illusion", {"default": "textures/entity/sonic_exe"}, {"default": "geometry.sonic_exe"},
        "entity_emissive_alpha", ill_anims, exe_client_animate() + ["flicker"]))
    write(RP, "entity/haunted_tv.entity.json", client(
        "sonicexe:haunted_tv",
        {"off": "textures/entity/tv_off", "static_a": "textures/entity/tv_static_a", "static_b": "textures/entity/tv_static_b",
         "face_a": "textures/entity/tv_face_a", "face_b": "textures/entity/tv_face_b"},
        {"default": "geometry.sonicexe_tv"}, "entity_alphatest", rc="controller.render.sonicexe_tv"))
    write(RP, "entity/tentacle.entity.json", client(
        "sonicexe:tentacle", {"default": "textures/entity/tentacle"}, {"default": "geometry.sonicexe_tentacle"},
        "entity_alphatest", {"writhe": "animation.sonicexe.tentacle.writhe"}, ["writhe"]))
    write(RP, "entity/dead_palm.entity.json", client(
        "sonicexe:dead_palm", {"default": "textures/entity/dead_palm"}, {"default": "geometry.sonicexe_dead_palm"},
        "entity_alphatest", {"sway": "animation.sonicexe.palm.sway"}, ["sway"], rc="controller.render.sonicexe_palm"))
    write(RP, "entity/eye_flower.entity.json", client(
        "sonicexe:eye_flower", {"green": "textures/entity/eye_flower_green", "gray": "textures/entity/eye_flower_gray"},
        {"default": "geometry.sonicexe_eye_flower"}, "entity_alphatest",
        {"look": "animation.sonicexe.flower.look", "sway": "animation.sonicexe.flower.sway", "blink": "animation.sonicexe.flower.blink"},
        ["look", "sway", "blink"], rc="controller.render.sonicexe_flower"))
    write(RP, "entity/corpse.entity.json", client(
        "sonicexe:corpse",
        {"bird": "textures/entity/corpse_bird", "rabbit": "textures/entity/corpse_rabbit", "chick": "textures/entity/corpse_chick"},
        {"bird": "geometry.sonicexe_corpse_bird", "rabbit": "geometry.sonicexe_corpse_rabbit", "chick": "geometry.sonicexe_corpse_chick"},
        "entity_alphatest", {"twitch": "animation.sonicexe.corpse.twitch"}, ["twitch"], rc="controller.render.sonicexe_corpse"))
    write(RP, "entity/totem.entity.json", client(
        "sonicexe:totem", {"default": "textures/entity/totem"}, {"default": "geometry.sonicexe_totem"},
        "entity_alphatest", {"flap": "animation.sonicexe.totem.flap"}, ["flap"]))
    write(RP, "entity/rift_sky.entity.json", client(
        "sonicexe:rift_sky", {"default": "textures/entity/rift_sky"}, {"default": "geometry.sonicexe_rift_sky"}, "entity_alphatest"))
    write(RP, "entity/rift_portal.entity.json", client(
        "sonicexe:rift_portal", {"default": "textures/entity/rift_portal"}, {"default": "geometry.sonicexe_rift_portal"},
        "entity_emissive_alpha", {"open": "animation.sonicexe.rift.open"}, ["open"]))

    write(RP, "render_controllers/sonicexe.render_controllers.json", {"format_version": "1.8.0", "render_controllers": {
        "controller.render.sonicexe_default": {
            "geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"]},
        "controller.render.sonicexe_invis": {
            "arrays": {"textures": {"Array.skins": ["Texture.default", "Texture.invis"]}},
            "geometry": "Geometry.default", "materials": [{"*": "Material.default"}],
            "textures": ["Array.skins[query.property('sonicexe:invis') ? 1 : 0]"]},
        "controller.render.sonicexe_fake": {
            "arrays": {"textures": {"Array.skins": ["Texture.fake", "Texture.exe"]}},
            "geometry": "Geometry.default", "materials": [{"*": "Material.default"}],
            "textures": ["Array.skins[query.property('sonicexe:turn') ? ((math.mod(math.floor(query.life_time * 14.0), 4.0) == 0.0) ? 0 : 1) : 0]"]},
        "controller.render.sonicexe_tv": {
            "arrays": {"textures": {"Array.screen": ["Texture.off", "Texture.static_a", "Texture.static_b", "Texture.face_a", "Texture.face_b"]}},
            "geometry": "Geometry.default", "materials": [{"*": "Material.default"}],
            "textures": ["Array.screen[query.property('sonicexe:screen') == 'static' ? (1 + math.mod(math.floor(query.life_time * 10.0), 2.0)) : (query.property('sonicexe:screen') == 'face' ? (3 + math.mod(math.floor(query.life_time * 6.0), 2.0)) : 0)]"],
        },
        "controller.render.sonicexe_palm": {
            "geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"],
            "part_visibility": [{"*": True}, {"corpse": "query.variant == 1"}],
        },
        "controller.render.sonicexe_flower": {
            "arrays": {"textures": {"Array.skins": ["Texture.green", "Texture.gray"]}},
            "geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Array.skins[query.variant]"],
        },
        "controller.render.sonicexe_corpse": {
            "arrays": {"textures": {"Array.skins": ["Texture.bird", "Texture.rabbit", "Texture.chick"]},
                       "geometries": {"Array.geos": ["Geometry.bird", "Geometry.rabbit", "Geometry.chick"]}},
            "geometry": "Array.geos[query.variant]", "materials": [{"*": "Material.default"}], "textures": ["Array.skins[query.variant]"],
        },
    }})


def rp_xoniezer():
    from build_anims import XONIEZER_ANIMS, xoniezer_client_animate
    anims = {k: f"animation.xoniezer.{k}" for k in XONIEZER_ANIMS}
    anims["move"] = "controller.animation.xoniezer.move"
    write(RP, "entity/xoniezer.entity.json", client(
        "sonicexe:xoniezer", {"default": "textures/entity/xoniezer", "invis": "textures/entity/xoniezer_invis"}, {"default": "geometry.sonicexe_xoniezer"},
        "entity_emissive_alpha", anims, xoniezer_client_animate(), rc="controller.render.sonicexe_invis",
        extra={"spawn_egg": {"base_color": "#3a1670", "overlay_color": "#c01020"}}))
    ill = dict(anims)
    ill["flicker"] = "animation.sonicexe.illusion_flicker"
    write(RP, "entity/x_illusion.entity.json", client(
        "sonicexe:x_illusion", {"default": "textures/entity/xoniezer"}, {"default": "geometry.sonicexe_xoniezer"},
        "entity_emissive_alpha", ill, xoniezer_client_animate() + ["flicker"]))
    write(RP, "entity/x_tree.entity.json", client(
        "sonicexe:x_tree", {"default": "textures/entity/x_tree"}, {"default": "geometry.sonicexe_x_tree"},
        "entity_alphatest", {"sway": "animation.sonicexe.x_tree.sway"}, ["sway"]))
    write(RP, "entity/hanging_body.entity.json", client(
        "sonicexe:hanging_body", {"default": "textures/entity/hanging_body"}, {"default": "geometry.sonicexe_hanging_body"},
        "entity_alphatest", {"sway": "animation.sonicexe.hanging.sway"}, ["sway"]))
    write(RP, "entity/x_eye_flower.entity.json", client(
        "sonicexe:x_eye_flower", {"default": "textures/entity/eye_flower_red"}, {"default": "geometry.sonicexe_eye_flower"},
        "entity_alphatest",
        {"look": "animation.sonicexe.flower.look", "sway": "animation.sonicexe.flower.sway", "blink": "animation.sonicexe.flower.blink"},
        ["look", "sway", "blink"]))
    write(RP, "entity/flesh_tentacle.entity.json", client(
        "sonicexe:flesh_tentacle", {"default": "textures/entity/tentacle"}, {"default": "geometry.sonicexe_tentacle"},
        "entity_alphatest", {"writhe": "animation.sonicexe.tentacle.writhe"}, ["writhe"]))
    write(RP, "entity/x_sky.entity.json", client(
        "sonicexe:x_sky", {"default": "textures/entity/x_sky"}, {"default": "geometry.sonicexe_rift_sky"}, "entity_alphatest"))
    write(RP, "entity/sky_eye.entity.json", client(
        "sonicexe:sky_eye", {"default": "textures/entity/sky_eye"}, {"default": "geometry.sonicexe_sky_eye"},
        "entity_alphatest", {"watch": "animation.sonicexe.sky_eye.watch"}, ["watch"]))
    write(RP, "entity/bone_spike.entity.json", client(
        "sonicexe:bone_spike", {"default": "textures/entity/bone_spike"}, {"default": "geometry.sonicexe_bone_spike"},
        "entity_alphatest", {"erupt": "animation.sonicexe.spike.erupt"}, ["erupt"]))
    for ident, tex in (("sonicexe:sky_face", "sky_face"), ("sonicexe:sky_face_x", "sky_face_x")):
        write(RP, f"entity/{tex}.entity.json", client(
            ident, {"default": f"textures/entity/{tex}"}, {"default": f"geometry.sonicexe_{tex}"},
            "entity_emissive_alpha", {"stare": "animation.sonicexe.sky_face.stare"}, ["stare"]))
    write(RP, "entity/remains.entity.json", client(
        "sonicexe:remains", {"default": "textures/entity/remains"}, {"default": "geometry.sonicexe_remains"},
        "entity_alphatest", {"twitch": "animation.sonicexe.remains.twitch"}, ["twitch"]))
    write(RP, "entity/x_gateway.entity.json", client(
        "sonicexe:x_gateway", {"default": "textures/entity/x_gateway"}, {"default": "geometry.sonicexe_x_gateway"},
        "entity_emissive_alpha", {"open": "animation.sonicexe.gateway.open"}, ["open"]))


def rp_prop_animations():
    a = {}
    a["animation.sonicexe.illusion_flicker"] = {"loop": True, "bones": {"root": {
        "scale": f"(math.mod({LT} * 7.0, 5.3) < 0.25) ? 0.0 : 1.0"}}}
    writhe = {"root": {"position": [0.0, "math.min(0.0, -48.0 + query.anim_time * 110.0)", 0.0]}}
    for i in range(8):
        writhe[f"seg{i}"] = {"rotation": [f"math.sin({LT} * 260.0 + {i * 55}) * {6 + i * 3}",
                                          0.0, f"math.cos({LT} * 200.0 + {i * 40}) * {5 + i * 3}"]}
    a["animation.sonicexe.tentacle.writhe"] = {"loop": True, "bones": writhe}
    sway = {f"trunk{i}": {"rotation": [f"math.sin({LT} * 30.0 + {i * 10}) * 0.6", 0.0, f"math.cos({LT} * 24.0) * 0.5"]} for i in range(9)}
    for k in range(7):
        sway[f"frond{k}"] = {"rotation": [f"math.sin({LT} * 70.0 + {k * 50}) * 4.0", 0.0, f"math.cos({LT} * 55.0 + {k * 30}) * 3.0"]}
    sway["corpse"] = {"rotation": [0.0, 0.0, f"math.sin({LT} * 45.0) * 4.0"]}
    a["animation.sonicexe.palm.sway"] = {"loop": True, "bones": sway}
    a["animation.sonicexe.flower.look"] = {"loop": True, "bones": {"head": {
        "rotation": ["query.target_x_rotation * 0.8", "query.target_y_rotation", 0.0]}}}
    a["animation.sonicexe.flower.sway"] = {"loop": True, "bones": {
        "stem0": {"rotation": [f"math.sin({LT} * 50.0) * 3.0", 0.0, f"math.cos({LT} * 40.0) * 4.0"]},
        "stem1": {"rotation": [f"math.sin({LT} * 50.0 + 40.0) * 4.0", 0.0, f"math.cos({LT} * 40.0 + 40.0) * 5.0"]},
        "stem2": {"rotation": [f"math.sin({LT} * 50.0 + 80.0) * 5.0", 0.0, f"math.cos({LT} * 40.0 + 80.0) * 6.0"]},
    }}
    blink = f"(math.mod({LT} + query.variant * 1.3, 4.1) < 0.18) ? 1.0 : 0.0"
    a["animation.sonicexe.flower.blink"] = {"loop": True, "bones": {
        "lid_top": {"scale": [1.0, blink, 1.0]}, "lid_bottom": {"scale": [1.0, blink, 1.0]}}}
    a["animation.sonicexe.corpse.twitch"] = {"loop": True, "bones": {"body": {
        "rotation": [0.0, 0.0, f"(math.mod({LT}, 6.7) < 0.2) ? math.sin({LT} * 3000.0) * 6.0 : 0.0"]}}}
    a["animation.sonicexe.totem.flap"] = {"loop": True, "bones": {"wings": {
        "rotation": [0.0, 0.0, 0.0], "scale": [f"1.0 + math.sin({LT} * 40.0) * 0.04", 1.0, 1.0]}}}
    tsway = {f"trunk{i}": {"rotation": [f"math.sin({LT} * 22.0 + {i * 12}) * 0.5", 0.0, f"math.cos({LT} * 18.0 + {i * 7}) * 0.4"]} for i in range(12)}
    for k in range(9):
        tsway[f"frond{k}"] = {"rotation": [f"math.sin({LT} * 60.0 + {k * 45}) * 4.0", 0.0, f"math.cos({LT} * 48.0 + {k * 30}) * 3.0"]}
    a["animation.sonicexe.x_tree.sway"] = {"loop": True, "bones": tsway}
    a["animation.sonicexe.hanging.sway"] = {"loop": True, "bones": {
        "rope": {"rotation": [f"math.sin({LT} * 40.0) * 5.0", f"math.sin({LT} * 13.0) * 25.0", f"math.cos({LT} * 33.0) * 4.0"]},
        "body": {"rotation": [0.0, 0.0, f"(math.mod({LT}, 9.1) < 0.25) ? math.sin({LT} * 3000.0) * 8.0 : 0.0"]},
    }}
    a["animation.sonicexe.sky_eye.watch"] = {"loop": True, "bones": {
        "eye": {"rotation": ["query.target_x_rotation", "query.target_y_rotation", 0.0]},
        "iris": {"position": [f"(math.mod({LT}, 3.1) < 0.4) ? math.random(-6.0, 6.0) : 0.0",
                              f"(math.mod({LT}, 3.1) < 0.4) ? math.random(-6.0, 6.0) : 0.0", 0.0]},
        "pupil": {"scale": f"0.8 + math.sin({LT} * 40.0) * 0.25"},
    }}
    write(RP, "animations/sonicexe_props.animation.json", {"format_version": "1.8.0", "animations": a})


def rp_blocks():
    write(RP, "textures/terrain_texture.json", {
        "resource_pack_name": "sonicexe", "texture_name": "atlas.terrain", "padding": 8, "num_mip_levels": 4,
        "texture_data": {
            "sonicexe_blood_puddle": {"textures": "textures/blocks/blood_puddle"},
            "sonicexe_blood_splatter": {"textures": "textures/blocks/blood_splatter"},
            "sonicexe_dead_grass": {"textures": "textures/blocks/dead_grass"},
        }})
    write(RP, "textures/item_texture.json", {
        "resource_pack_name": "sonicexe", "texture_name": "atlas.items", "texture_data": {
            "sonicexe_cursed_cartridge": {"textures": "textures/items/cursed_cartridge"},
            "sonicexe_small_tv": {"textures": "textures/items/small_tv"},
            "sonicexe_config_wheel": {"textures": "textures/items/config_wheel"},
            "sonicexe_xoniezer_disc": {"textures": "textures/items/xoniezer_disc"},
            "sonicexe_dark_emerald": {"textures": "textures/items/dark_emerald"},
            "sonicexe_void_eye": {"textures": "textures/items/void_eye"},
            "sonicexe_ring": {"textures": "textures/items/ring"},
        }})
    write(RP, "blocks.json", {"format_version": [1, 1, 0],
                              "sonicexe:blood_puddle": {"sound": "slime"},
                              "sonicexe:blood_splatter": {"sound": "slime"},
                              "sonicexe:dead_grass": {"sound": "grass"}})
    decal = {"format_version": "1.12.0", "minecraft:geometry": [
        {"description": {"identifier": "geometry.sonicexe_decal", "texture_width": 16, "texture_height": 16},
         "bones": [{"name": "decal", "pivot": [0, 0, 0], "cubes": [
             {"origin": [-8, 0.05, -8], "size": [16, 0.05, 16], "uv": {"up": {"uv": [0, 0], "uv_size": [16, 16]}}}]}]},
        {"description": {"identifier": "geometry.sonicexe_cross", "texture_width": 16, "texture_height": 16},
         "bones": [{"name": "cross", "pivot": [0, 0, 0], "cubes": [
             {"origin": [-8, 0, 0], "size": [16, 16, 0], "pivot": [0, 0, 0], "rotation": [0, 45, 0],
              "uv": {"north": {"uv": [0, 0], "uv_size": [16, 16]}, "south": {"uv": [16, 0], "uv_size": [-16, 16]}}},
             {"origin": [-8, 0, 0], "size": [16, 16, 0], "pivot": [0, 0, 0], "rotation": [0, -45, 0],
              "uv": {"north": {"uv": [0, 0], "uv_size": [16, 16]}, "south": {"uv": [16, 0], "uv_size": [-16, 16]}}},
         ]}]},
    ]}
    write(RP, "models/blocks/sonicexe_blocks.geo.json", decal)


def rp_fx():
    write(RP, "fogs/chase_fog.json", {"format_version": "1.16.100", "minecraft:fog_settings": {
        "description": {"identifier": "sonicexe:chase_fog"},
        "distance": {"air": {"fog_start": 2.0, "fog_end": 30.0, "fog_color": "#1a0204", "render_distance_type": "fixed"},
                     "weather": {"fog_start": 2.0, "fog_end": 22.0, "fog_color": "#1a0204", "render_distance_type": "fixed"}}}})
    write(RP, "fogs/rift_fog.json", {"format_version": "1.16.100", "minecraft:fog_settings": {
        "description": {"identifier": "sonicexe:rift_fog"},
        "distance": {"air": {"fog_start": 40.0, "fog_end": 150.0, "fog_color": "#f2a670", "render_distance_type": "fixed"},
                     "weather": {"fog_start": 40.0, "fog_end": 150.0, "fog_color": "#f2a670", "render_distance_type": "fixed"}}}})
    write(RP, "fogs/x_fog.json", {"format_version": "1.16.100", "minecraft:fog_settings": {
        "description": {"identifier": "sonicexe:x_fog"},
        "distance": {"air": {"fog_start": 30.0, "fog_end": 150.0, "fog_color": "#8a8a8f", "render_distance_type": "fixed"},
                     "weather": {"fog_start": 20.0, "fog_end": 120.0, "fog_color": "#8a8a8f", "render_distance_type": "fixed"}}}})
    write(RP, "fogs/haunt_fog.json", {"format_version": "1.16.100", "minecraft:fog_settings": {
        "description": {"identifier": "sonicexe:haunt_fog"},
        "distance": {"air": {"fog_start": 6.0, "fog_end": 48.0, "fog_color": "#0a0608", "render_distance_type": "fixed"}}}})
    # v3.3: their zones in the overworld, the nightmare, and the reality warp
    for ident, start, end, color in (("zone_fog", 8.0, 64.0, "#2e0907"), ("x_zone_fog", 6.0, 56.0, "#57575e"),
                                     ("dream_fog", 1.5, 20.0, "#040206"), ("hell_fog", 3.0, 36.0, "#3a0000")):
        write(RP, f"fogs/{ident}.json", {"format_version": "1.16.100", "minecraft:fog_settings": {
            "description": {"identifier": f"sonicexe:{ident}"},
            "distance": {"air": {"fog_start": start, "fog_end": end, "fog_color": color, "render_distance_type": "fixed"},
                         "weather": {"fog_start": start * 0.7, "fog_end": end * 0.75, "fog_color": color, "render_distance_type": "fixed"},
                         "water": {"fog_start": 0.0, "fog_end": end * 0.4, "fog_color": color, "render_distance_type": "fixed"}}}})

    smoke_uv = {"texture_width": 128, "texture_height": 128, "flipbook": {
        "base_UV": [56, 0], "size_UV": [8, 8], "step_UV": [-8, 0], "frames_per_second": 8, "max_frame": 8,
        "stretch_to_lifetime": True, "loop": False}}

    def particle(ident, comps):
        write(RP, f"particles/{ident.split(':')[1]}.json", {"format_version": "1.10.0", "particle_effect": {
            "description": {"identifier": ident, "basic_render_parameters": {"material": "particles_alpha", "texture": "textures/particle/particles"}},
            "components": comps}})

    particle("sonicexe:glitch_burst", {
        "minecraft:emitter_rate_instant": {"num_particles": 45},
        "minecraft:emitter_lifetime_once": {"active_time": 0.1},
        "minecraft:emitter_shape_box": {"offset": [0, 1.2, 0], "half_dimensions": [0.45, 1.2, 0.45], "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.4, 1.1)"},
        "minecraft:particle_initial_speed": 2.5,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 0.6, 0], "linear_drag_coefficient": 3.0},
        "minecraft:particle_appearance_billboard": {"size": ["0.08 + variable.particle_random_1 * 0.12", "0.08 + variable.particle_random_1 * 0.12"],
                                                    "facing_camera_mode": "lookat_xyz", "uv": smoke_uv},
        "minecraft:particle_appearance_tinting": {"color": [
            "variable.particle_random_2 > 0.55 ? 0.7 : (variable.particle_random_2 > 0.25 ? 0.08 : 0.12)",
            "variable.particle_random_2 > 0.55 ? 0.0 : (variable.particle_random_2 > 0.25 ? 0.1 : 0.0)",
            "variable.particle_random_2 > 0.55 ? 0.0 : (variable.particle_random_2 > 0.25 ? 0.55 : 0.0)", 1.0]},
    })
    particle("sonicexe:blood_drip", {
        "minecraft:emitter_rate_instant": {"num_particles": 6},
        "minecraft:emitter_lifetime_once": {"active_time": 0.1},
        "minecraft:emitter_shape_sphere": {"radius": 0.3, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 1.2},
        "minecraft:particle_initial_speed": 0.4,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -9.0, 0]},
        "minecraft:particle_motion_collision": {"coefficient_of_restitution": 0.0, "collision_radius": 0.05, "expire_on_contact": True},
        "minecraft:particle_appearance_billboard": {"size": [0.05, 0.08], "facing_camera_mode": "lookat_y",
                                                    "uv": {"texture_width": 128, "texture_height": 128, "uv": [8, 88], "uv_size": [8, 8]}},
        "minecraft:particle_appearance_tinting": {"color": [0.5, 0.0, 0.0, 1.0]},
    })
    for ident, v in (("sonicexe:eyes_red", 0), ("sonicexe:eyes_white", 16)):
        write(RP, f"particles/{ident.split(':')[1]}.json", {"format_version": "1.10.0", "particle_effect": {
            "description": {"identifier": ident, "basic_render_parameters": {"material": "particles_blend", "texture": "textures/particle/sonicexe_eyes"}},
            "components": {
                "minecraft:emitter_rate_instant": {"num_particles": 1},
                "minecraft:emitter_lifetime_once": {"active_time": 0.05},
                "minecraft:emitter_shape_point": {"offset": [0, 0, 0]},
                "minecraft:particle_lifetime_expression": {"max_lifetime": 0.62},
                "minecraft:particle_initial_speed": 0.0,
                "minecraft:particle_appearance_billboard": {"size": [0.32, 0.16], "facing_camera_mode": "rotate_xyz",
                                                            "uv": {"texture_width": 32, "texture_height": 32, "uv": [0, v], "uv_size": [32, 16]}},
            }}})
    particle("sonicexe:ash", {
        "minecraft:emitter_rate_instant": {"num_particles": 22},
        "minecraft:emitter_lifetime_once": {"active_time": 0.1},
        "minecraft:emitter_shape_disc": {"offset": [0, 9, 0], "radius": 10.0, "direction": [0, -1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(3.0, 5.0)"},
        "minecraft:particle_initial_speed": "math.random(0.2, 0.6)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": ["math.sin(variable.particle_age * 120) * 0.4", -0.6, 0], "linear_drag_coefficient": 0.6},
        "minecraft:particle_appearance_billboard": {"size": [0.07, 0.07], "facing_camera_mode": "lookat_xyz",
                                                    "uv": {"texture_width": 128, "texture_height": 128, "uv": [0, 24], "uv_size": [8, 8]}},
        "minecraft:particle_appearance_tinting": {"color": ["0.25 + variable.particle_random_1 * 0.2", "0.25 + variable.particle_random_1 * 0.2",
                                                            "0.27 + variable.particle_random_1 * 0.2", "1.0 - variable.particle_age / variable.particle_lifetime"]},
    })
    # v3.3: black smoke when they vanish or travel, souls, the red flashes before a charge
    particle("sonicexe:black_smoke", {
        "minecraft:emitter_rate_instant": {"num_particles": 46},
        "minecraft:emitter_lifetime_once": {"active_time": 0.1},
        "minecraft:emitter_shape_box": {"offset": [0, 0.2, 0], "half_dimensions": [0.4, 1.1, 0.4], "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.9, 2.0)"},
        "minecraft:particle_initial_speed": "math.random(0.6, 1.8)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": ["math.sin(variable.particle_age * 200 + variable.particle_random_3 * 360) * 0.5", 1.1, 0],
                                              "linear_drag_coefficient": 2.2},
        "minecraft:particle_appearance_billboard": {"size": ["(0.22 + variable.particle_random_1 * 0.3) * (1 + variable.particle_age)",
                                                             "(0.22 + variable.particle_random_1 * 0.3) * (1 + variable.particle_age)"],
                                                    "facing_camera_mode": "lookat_xyz", "uv": smoke_uv},
        "minecraft:particle_appearance_tinting": {"color": [
            "variable.particle_random_2 > 0.93 ? 0.75 : 0.03 + variable.particle_random_1 * 0.04",
            "variable.particle_random_2 > 0.93 ? 0.0 : 0.02 + variable.particle_random_1 * 0.03",
            "variable.particle_random_2 > 0.93 ? 0.0 : 0.03 + variable.particle_random_1 * 0.05",
            "math.clamp(1.4 - variable.particle_age / variable.particle_lifetime * 1.4, 0, 1)"]},
    })
    particle("sonicexe:smoke_trail", {
        "minecraft:emitter_rate_instant": {"num_particles": 10},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"offset": [0, 1.0, 0], "radius": 0.5, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.5, 1.1)"},
        "minecraft:particle_initial_speed": 0.4,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 0.5, 0], "linear_drag_coefficient": 1.5},
        "minecraft:particle_appearance_billboard": {"size": ["0.18 + variable.particle_random_1 * 0.2", "0.18 + variable.particle_random_1 * 0.2"],
                                                    "facing_camera_mode": "lookat_xyz", "uv": smoke_uv},
        "minecraft:particle_appearance_tinting": {"color": [0.04, 0.03, 0.05, "1.0 - variable.particle_age / variable.particle_lifetime"]},
    })
    particle("sonicexe:soul_wisp", {
        "minecraft:emitter_rate_instant": {"num_particles": 24},
        "minecraft:emitter_lifetime_once": {"active_time": 0.1},
        "minecraft:emitter_shape_sphere": {"offset": [0, 1.1, 0], "radius": 0.35, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(1.2, 2.4)"},
        "minecraft:particle_initial_speed": "math.random(0.2, 0.7)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": ["math.sin(variable.particle_age * 300) * 0.8", 0.9,
                                                                      "math.cos(variable.particle_age * 300) * 0.8"], "linear_drag_coefficient": 0.8},
        "minecraft:particle_appearance_billboard": {"size": ["0.06 + variable.particle_random_1 * 0.1", "0.06 + variable.particle_random_1 * 0.1"],
                                                    "facing_camera_mode": "lookat_xyz",
                                                    "uv": {"texture_width": 128, "texture_height": 128, "uv": [0, 24], "uv_size": [8, 8]}},
        "minecraft:particle_appearance_lighting": {},
        "minecraft:particle_appearance_tinting": {"color": ["0.55 + variable.particle_random_1 * 0.3", "0.85 + variable.particle_random_2 * 0.15", 1.0,
                                                            "1.0 - variable.particle_age / variable.particle_lifetime"]},
    })
    particle("sonicexe:red_pulse", {
        "minecraft:emitter_rate_instant": {"num_particles": 36},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"offset": [0, 1.1, 0], "radius": 1.3, "surface_only": True, "direction": "inwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.35},
        "minecraft:particle_initial_speed": 3.5,
        "minecraft:particle_appearance_billboard": {"size": [0.12, 0.12], "facing_camera_mode": "lookat_xyz",
                                                    "uv": {"texture_width": 128, "texture_height": 128, "uv": [0, 24], "uv_size": [8, 8]}},
        "minecraft:particle_appearance_tinting": {"color": [0.95, 0.02, 0.02, "1.0 - variable.particle_age / variable.particle_lifetime"]},
    })
    particle("sonicexe:x_motes", {
        "minecraft:emitter_rate_instant": {"num_particles": 16},
        "minecraft:emitter_lifetime_once": {"active_time": 0.1},
        "minecraft:emitter_shape_disc": {"offset": [0, 2, 0], "radius": 9.0, "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(3.0, 5.0)"},
        "minecraft:particle_initial_speed": "math.random(0.05, 0.25)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": ["math.sin(variable.particle_age * 70) * 0.2", 0.08, "math.cos(variable.particle_age * 50) * 0.2"]},
        "minecraft:particle_appearance_billboard": {"size": [0.05, 0.05], "facing_camera_mode": "lookat_xyz",
                                                    "uv": {"texture_width": 128, "texture_height": 128, "uv": [0, 24], "uv_size": [8, 8]}},
        "minecraft:particle_appearance_tinting": {"color": ["0.75 + variable.particle_random_1 * 0.2", "0.75 + variable.particle_random_1 * 0.2", 0.8,
                                                            "math.clamp(math.sin(variable.particle_age / variable.particle_lifetime * 180), 0, 1)"]},
    })
    particle("sonicexe:rift_embers", {
        "minecraft:emitter_rate_instant": {"num_particles": 18},
        "minecraft:emitter_lifetime_once": {"active_time": 0.1},
        "minecraft:emitter_shape_disc": {"offset": [0, 0.2, 0], "radius": 6.0, "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(2.0, 4.0)"},
        "minecraft:particle_initial_speed": "math.random(0.3, 1.0)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": ["math.sin(variable.particle_age * 90) * 0.3", 0.25, 0]},
        "minecraft:particle_appearance_billboard": {"size": [0.06, 0.06], "facing_camera_mode": "lookat_xyz",
                                                    "uv": {"texture_width": 128, "texture_height": 128, "uv": [0, 24], "uv_size": [8, 8]}},
        "minecraft:particle_appearance_tinting": {"color": ["0.9 + variable.particle_random_1 * 0.1", "0.25 + variable.particle_random_2 * 0.3", 0.05,
                                                            "1.0 - variable.particle_age / variable.particle_lifetime"]},
    })


def texts():
    rp_lang = {
        "pack.name": "Sonic.exe Horror v3.2 [Resources]",
        "pack.description": "v3.2.0 - Sonic.exe and Xoniezer: models, animations, voices, music, portals, their worlds and their loot.",
        "entity.sonicexe:sonic_exe.name": "Sonic.exe",
        "entity.sonicexe:exe_illusion.name": "Sonic.exe",
        "entity.sonicexe:fake_sonic.name": "Sonic",
        "entity.sonicexe:haunted_tv.name": "Haunted TV",
        "entity.sonicexe:tentacle.name": "Tentacle",
        "entity.sonicexe:dead_palm.name": "Dead Palm",
        "entity.sonicexe:eye_flower.name": "Watching Flower",
        "entity.sonicexe:corpse.name": "Corpse",
        "entity.sonicexe:totem.name": "Totem",
        "entity.sonicexe:rift_sky.name": "The Sky",
        "entity.sonicexe:rift_portal.name": "Rift",
        "item.spawn_egg.entity.sonicexe:sonic_exe.name": "Spawn Sonic.exe",
        "item.sonicexe:cursed_cartridge.name": "§4Cursed Cartridge",
        "item.sonicexe:small_tv.name": "Small TV",
        "item.sonicexe:config_wheel.name": "§cEXE Config Wheel",
        "action.interact.sonicexe.insert": "Insert Cartridge",
        "action.interact.sonicexe.insert_disc": "Insert Disc",
        "entity.sonicexe:xoniezer.name": "Xoniezer",
        "entity.sonicexe:x_illusion.name": "Xoniezer",
        "entity.sonicexe:x_tree.name": "Dead Tree",
        "entity.sonicexe:hanging_body.name": "Hanging Body",
        "entity.sonicexe:x_eye_flower.name": "Watching Flower",
        "entity.sonicexe:flesh_tentacle.name": "Tentacle",
        "entity.sonicexe:x_sky.name": "The Sky",
        "entity.sonicexe:sky_eye.name": "The Eye",
        "entity.sonicexe:x_gateway.name": "Gateway",
        "item.spawn_egg.entity.sonicexe:xoniezer.name": "Spawn Xoniezer",
        "item.sonicexe:xoniezer_disc.name": "§5Xoniezer's Disc",
        "item.sonicexe:dark_emerald.name": "§4Corrupted Chaos Emerald",
        "item.sonicexe:void_eye.name": "§5Xoniezer's Eye",
        "item.sonicexe:ring.name": "§eRing",
        "entity.sonicexe:bone_spike.name": "Bone Spike",
        "entity.sonicexe:sky_face.name": "Look Up",
        "entity.sonicexe:sky_face_x.name": "Look Up",
        "entity.sonicexe:remains.name": "Remains",
        "tile.sonicexe:blood_puddle.name": "Blood",
        "tile.sonicexe:blood_splatter.name": "Blood Splatter",
        "tile.sonicexe:dead_grass.name": "Dead Grass",
    }
    with open(os.path.join(RP, "texts", "en_US.lang"), "w") as f:
        for k, v in rp_lang.items():
            f.write(f"{k}={v}\n")
    with open(os.path.join(BP, "texts", "en_US.lang"), "w") as f:
        f.write("pack.name=Sonic.exe Horror v3.2 [Behavior]\n")
        f.write("pack.description=v3.2.0 - Sonic.exe and Xoniezer. Nightmare fuel.\n")


def main():
    bp_entities()
    bp_misc()
    rp_entities()
    rp_xoniezer()
    rp_prop_animations()
    rp_blocks()
    rp_fx()
    texts()
    print("definitions written")


if __name__ == "__main__":
    main()
