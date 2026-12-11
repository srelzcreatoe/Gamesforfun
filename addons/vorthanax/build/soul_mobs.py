"""The creatures of the Soulspire Expanse - four original, vanilla-style mobs (rigid box models, painted by
wl_paint, simple Molang animation) that soulspire.js hands to the realm spawner (registerRealmMob). Every one
carries the family vtx_realm_hostile, so the arena guard keeps them out of the Throne Hall.

  ashbound        Ashbound: a charred skeletal archer in a tattered violet hood, one soul-lit eye. Looses arrows
                  from a bone bow (soulspire.js aims them) and bashes with it up close. 20 health. Common on the isles and in the Citadel's ruins.
  soul_sentinel   Soulbound Sentinel: an empty suit of black plate kept standing by the soul fire inside it - a
                  visor slit and a crest of soul flame, a tower shield and a halberd. Slow, heavy blows. 36 health.
  gloom_hound     Gloom Hound: a skeletal hound in tatters of ash fur with a soul-fire mane; hunts in pairs and
                  leaps. 16 health.
  soul_wisp       Soul Wisp: a floating skull in a soul flame trailing a chain; drifts by night and bites with a
                  withering chill (Wither I for 4 s). 10 health. Rare.

build(BP, RP) -> {'lang', 'sounds'};  clip_models() -> {key: (Model, anims, tests)} for wl_clipcheck.py"""
import json, os
from geo import Model
import wl_paint

NS = 'vorthanax'
LT = 'q.life_time'
WALK = "math.cos(q.modified_distance_moved * 38.17) * {a} * math.min(q.modified_move_speed, 1.0)"


def _walk(a, phase=0):
    s = WALK.format(a=a)
    return s if not phase else f"-{s}"


# ================================================================================================ models
def ashbound():
    M = Model(f'geometry.{NS}.ashbound')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 24, 0))
    b.box((-3, 12, -1.5), (6, 2, 3), 'blackbone')                        # pelvis
    b.box((-0.5, 13, 0.5), (1, 10, 1), 'blackbone')                      # spine
    for i, y in enumerate((15, 17, 19)):
        b.box((-3.5, y, -2), (7, 1, 3), 'blackbone', uvkey='ab_rib')     # ribs
    b.box((-4, 21, -2), (8, 3, 4), 'cloth')                              # the hood's mantle on the shoulders
    h = M.bone('head', 'body', (0, 24, 0))
    h.box((-4, 24, -4), (8, 8, 8), 'blackbone')                          # skull
    h.box((-3, 27, -4.05), (2, 2, 0), 'void', uvkey='ab_sock')           # empty socket
    h.box((1, 27, -4.1), (2, 2, 0), 'eye', uvkey='ab_eye')               # the soul-lit eye
    h.box((-3, 24.5, -4.05), (6, 1, 0), 'bone', uvkey='ab_teeth')
    h.box((-4.5, 32, -4.5), (9, 1, 9), 'cloth', uvkey='ab_hoodt')        # the hood
    h.box((-5, 26, -4.5), (1, 7, 9), 'cloth', uvkey='ab_hoods')
    h.box((4, 26, -4.5), (1, 7, 9), 'cloth', uvkey='ab_hoods')
    h.box((-4.5, 25, 4), (9, 8, 1), 'cloth', uvkey='ab_hoodb')
    for nm, sx in (('rightArm', -1), ('leftArm', 1)):
        a = M.bone(nm, 'body', (sx * 5, 22, 0))
        a.box((sx * 5 - 1, 10, -1), (2, 12, 2), 'blackbone', uvkey='ab_arm')
    bw = M.bone('bow', 'rightArm', (-5, 10, 0))                          # the bone bow, across the hand
    bw.box((-5.5, 9, -1.5), (1, 2, 3), 'ash')
    bw.box((-5.5, 9.5, -6.5), (1, 1, 5), 'bone', uvkey='ab_limb')
    bw.box((-5.5, 9.5, 1.5), (1, 1, 5), 'bone', uvkey='ab_limb')
    bw.box((-5.5, 10.5, -7), (1, 1, 1), 'bone', uvkey='ab_tip')
    bw.box((-5.5, 10.5, 6), (1, 1, 1), 'bone', uvkey='ab_tip')
    for nm, sx in (('rightLeg', -1), ('leftLeg', 1)):
        lg = M.bone(nm, 'root', (sx * 2, 12, 0))
        lg.box((sx * 2 - 1, 0, -1), (2, 12, 2), 'blackbone', uvkey='ab_leg')
    M.bone('wl_root', 'root', (0, 0, 0)).locators['lead'] = [0, 26, -4]
    return M


def soul_sentinel():
    M = Model(f'geometry.{NS}.soul_sentinel')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 28, 0))
    b.box((-5, 14, -3), (10, 14, 6), 'iron')                             # cuirass
    b.box((-1, 20, -3.1), (2, 6, 0), 'soul', uvkey='ss_gap')             # the soul fire seen through the plates
    b.box((-5, 14, -3), (10, 2, 6), 'gild', inflate=0.2, uvkey='ss_belt')
    b.box((-4, 26, -3.5), (8, 2, 7), 'iron', uvkey='ss_gorget')
    h = M.bone('head', 'body', (0, 28, 0))
    h.box((-4, 28, -4), (8, 9, 8), 'iron')                               # great helm
    h.box((-3, 32, -4.1), (6, 1, 0), 'eye', uvkey='ss_visor')
    h.box((-3, 30, -4.3), (6, 1, 1), 'gild', uvkey='ss_brow')
    h.box((-1, 37, -3), (2, 1, 6), 'gild', uvkey='ss_crest')
    h.box((-0.5, 38, -2.5), (1, 4, 5), 'soul', uvkey='ss_flame')         # a crest of soul flame
    for nm, sx in (('rightArm', -1), ('leftArm', 1)):
        a = M.bone(nm, 'body', (sx * 6.5, 26, 0))
        a.box((sx * 6.5 - 1.5, 14, -1.5), (3, 12, 3), 'iron', uvkey='ss_arm')
        a.box((sx * 7 - 2.5, 23, -2.5), (5, 4, 5), 'iron', uvkey='ss_paul')       # pauldron
        a.box((sx * 6.5 - 1.5, 14, -1.5), (3, 3, 3), 'gild', inflate=0.3, uvkey='ss_gaunt')
    w = M.bone('halberd', 'rightArm', (-6.5, 15, 0))                     # the halberd, upright in the fist
    w.box((-7, 2, -4), (1, 30, 1), 'blackbone')
    w.box((-7, 26, -8), (1, 5, 4), 'iron', uvkey='ss_axe')
    w.box((-7, 31, -4.5), (1, 3, 2), 'iron', uvkey='ss_point')
    w.box((-7.25, 14, -4.25), (1, 2, 1), 'gild', inflate=0.25, uvkey='ss_grip')
    sh = M.bone('shield', 'leftArm', (9, 20, 0))                         # tower shield on the forearm
    sh.box((9, 9, -5), (1, 14, 10), 'iron')
    sh.box((9.3, 14, -1), (1, 4, 2), 'soul', uvkey='ss_sigil')
    sh.box((9, 9, -5), (1, 14, 10), 'gild', inflate=0.15, uvkey='ss_rim')
    for nm, sx in (('rightLeg', -1), ('leftLeg', 1)):
        lg = M.bone(nm, 'root', (sx * 2.5, 14, 0))
        lg.box((sx * 2.5 - 2, 0, -2), (4, 13, 4), 'iron', uvkey='ss_leg')     # (a px short of the belt: the hip swings)
        lg.box((sx * 2.5 - 2, 6, -2.6), (4, 2, 1), 'gild', uvkey='ss_knee')
        lg.box((sx * 2.5 - 2, 0, -3), (4, 2, 1), 'iron', uvkey='ss_toe')
    return M


def gloom_hound():
    M = Model(f'geometry.{NS}.gloom_hound')
    M.bone('root', None, (0, 0, 0))
    b = M.bone('body', 'root', (0, 10, 0))
    b.box((-3, 8, -5), (6, 5, 10), 'ash')                                # torso in ash fur
    for z in (-3, -1, 1):
        b.box((-3.2, 8.5, z), (0, 4, 1), 'bone', uvkey='gh_ribl')        # ribs showing through
        b.box((3.2, 8.5, z), (0, 4, 1), 'bone', uvkey='gh_ribr')
    b.box((-1, 13, -5), (2, 2, 7), 'soul')                               # soul-fire mane along the spine
    t = M.bone('tail', 'body', (0, 12, 5), (30, 0, 0))
    t.box((-0.5, 11.5, 5), (1, 1, 6), 'bone')
    t.box((-1, 11, 11), (2, 2, 2), 'soul', uvkey='gh_tailfire')
    h = M.bone('head', 'body', (0, 12, -5))
    h.box((-2.5, 10, -10), (5, 5, 5), 'bone')                            # skull
    h.box((-1.5, 10, -13), (3, 3, 3), 'bone', uvkey='gh_snout')
    h.box((-2, 13, -10.05), (1, 1, 0), 'eye', uvkey='gh_eye')
    h.box((1, 13, -10.05), (1, 1, 0), 'eye', uvkey='gh_eye')
    h.box((-2.5, 15, -8), (1, 2, 1), 'horn', uvkey='gh_horn')
    h.box((1.5, 15, -8), (1, 2, 1), 'horn', uvkey='gh_horn')
    j = M.bone('jaw', 'head', (0, 10, -9))
    j.box((-1.5, 9, -13), (3, 1, 4), 'bone', uvkey='gh_jaw')
    for nm, x, z in (('legFR', -2, -3.5), ('legFL', 2, -3.5), ('legBR', -2, 3.5), ('legBL', 2, 3.5)):
        lg = M.bone(nm, 'body', (x, 8, z))
        lg.box((x - 1, 0, z - 1), (2, 8, 2), 'blackbone', uvkey='gh_leg')
    return M


def soul_wisp():
    M = Model(f'geometry.{NS}.soul_wisp')
    M.bone('root', None, (0, 0, 0))
    f = M.bone('float', 'root', (0, 8, 0))
    f.box((-3, 6, -3), (6, 6, 6), 'bone')                                # skull
    f.box((-2, 8.5, -3.05), (1, 1, 0), 'eye', uvkey='sw_eye')
    f.box((1, 8.5, -3.05), (1, 1, 0), 'eye', uvkey='sw_eye')
    j = M.bone('jaw', 'float', (0, 6, 1))
    j.box((-2.5, 4.5, -2.5), (5, 2, 4), 'bone', uvkey='sw_jaw')
    fl = M.bone('flame', 'float', (0, 12, 0))
    fl.box((-2, 12, -2), (4, 4, 4), 'soul', uvkey='sw_fl0')
    fl.box((-1, 16, -1), (2, 3, 2), 'soul', uvkey='sw_fl1')
    c = M.bone('chain', 'float', (0, 4.5, 1))
    for i in range(3):
        c.box((-0.5, 2.5 - i * 2, 0.5), (1, 2, 1), 'iron', uvkey='sw_link')
    c.box((-1, -3.5, 0), (2, 2, 2), 'soul', uvkey='sw_mote')
    return M


# ================================================================================================ animations
def _A(name, bones, loop=True):
    return f'animation.{NS}.{name}', {"loop": loop, "bones": bones}


def anims(key):
    A = {}
    look = {'head': {"rotation": ["q.target_x_rotation", "q.target_y_rotation", 0]}}
    if key == 'ashbound':
        A['look'] = look
        A['walk'] = {'rightArm': {"rotation": [_walk(30), 0, 0]}, 'leftArm': {"rotation": [_walk(30, 1), 0, 0]},
                     'rightLeg': {"rotation": [_walk(40, 1), 0, 0]}, 'leftLeg': {"rotation": [_walk(40), 0, 0]}}
        A['idle'] = {'rightArm': {"rotation": [f"math.sin({LT} * 60) * 3", 0, f"2 + math.sin({LT} * 50) * 2"]},
                     'leftArm': {"rotation": [f"-math.sin({LT} * 60) * 3", 0, f"-2 - math.sin({LT} * 50) * 2"]}}
        # bow raised and drawn while it has a target
        A['aim'] = {'rightArm': {"rotation": [-86, -8, 0]}, 'leftArm': {"rotation": [-80, 34, 0]},
                    'body': {"rotation": [0, 6, 0]}}
    elif key == 'soul_sentinel':
        A['look'] = look
        A['walk'] = {'rightArm': {"rotation": [_walk(18), 0, 0]}, 'leftArm': {"rotation": [_walk(14, 1), 0, 0]},
                     'rightLeg': {"rotation": [_walk(30, 1), 0, 0]}, 'leftLeg': {"rotation": [_walk(30), 0, 0]}}
        A['idle'] = {'head': {"scale": 1.0}, 'body': {"rotation": [f"math.sin({LT} * 45) * 1.2", 0, 0]}}
        # a two-handed chop of the halberd (v.attack_time runs 0..1 over the swing)
        A['attack'] = {'rightArm': {"rotation": ["-60 - math.sin(v.attack_time * 180) * 50", 0, 0]},
                       'body': {"rotation": ["math.sin(v.attack_time * 180) * 8", 0, 0]}}
    elif key == 'gloom_hound':
        A['look'] = look
        A['walk'] = {'legFR': {"rotation": [_walk(45), 0, 0]}, 'legBL': {"rotation": [_walk(45), 0, 0]},
                     'legFL': {"rotation": [_walk(45, 1), 0, 0]}, 'legBR': {"rotation": [_walk(45, 1), 0, 0]},
                     'tail': {"rotation": [f"math.sin({LT} * 400) * 6", f"math.sin({LT} * 300) * 12", 0]}}
        A['idle'] = {'jaw': {"rotation": [f"6 + math.sin({LT} * 90) * 4", 0, 0]},
                     'tail': {"rotation": [0, f"math.sin({LT} * 120) * 10", 0]}}
        A['attack'] = {'jaw': {"rotation": ["math.sin(v.attack_time * 180) * 32", 0, 0]},
                       'head': {"rotation": ["math.sin(v.attack_time * 180) * 14", 0, 0]}}
    else:   # soul_wisp
        A['idle'] = {'float': {"position": [0, f"math.sin({LT} * 120) * 1.5", 0],
                               "rotation": [0, f"math.sin({LT} * 40) * 12", 0]},
                     'flame': {"scale": [f"1 + math.sin({LT} * 900) * 0.08", f"1 + math.sin({LT} * 700) * 0.15",
                                         f"1 + math.sin({LT} * 900 + 90) * 0.08"]},
                     'jaw': {"rotation": [f"8 + math.sin({LT} * 200) * 6", 0, 0]},
                     'chain': {"rotation": [f"math.sin({LT} * 90) * 10", 0, f"math.sin({LT} * 70) * 8"]}}
        A['attack'] = {'jaw': {"rotation": ["math.sin(v.attack_time * 180) * 30", 0, 0]},
                       'float': {"rotation": ["math.sin(v.attack_time * 180) * 20", 0, 0]}}
    return A


def anim_json(key):
    return {"format_version": "1.8.0", "animations": {
        f'animation.{NS}.{key}.{n}': {"loop": True, "bones": bones} for n, bones in anims(key).items()}}


# ================================================================================================ entities
MOBS = {
    # key: (name, health, speed, damage, collision (w, h), egg (base, overlay), scale, xp)
    'ashbound': ("Ashbound", 20, 0.25, 3, (0.6, 1.99), ('#1b1820', '#6ce0d6'), 1.0, 6),
    'soul_sentinel': ("Soulbound Sentinel", 36, 0.22, 7, (0.8, 2.6), ('#1c1c27', '#d4ae52'), 1.0, 12),
    'gloom_hound': ("Gloom Hound", 16, 0.34, 4, (0.7, 0.9), ('#2a2726', '#22aaa6'), 1.0, 5),
    'soul_wisp': ("Soul Wisp", 10, 0.3, 3, (0.6, 0.8), ('#9a9280', '#3cc6be'), 1.0, 8),
}
FX = {'ashbound': 'soul_mote', 'soul_sentinel': 'soul_mote', 'gloom_hound': 'soul_mote', 'soul_wisp': 'soul_mote'}


def bp_entity(key):
    name, hp, spd, dmg, (w, h), egg, scale, xp = MOBS[key]
    fam = ["vtx_realm_hostile", key, "undead", "monster", "mob"]
    C = {
        "minecraft:type_family": {"family": fam},
        "minecraft:health": {"value": hp, "max": hp},
        "minecraft:collision_box": {"width": w, "height": h},
        "minecraft:physics": {},
        "minecraft:pushable": {"is_pushable": True, "is_pushable_by_piston": True},
        "minecraft:movement": {"value": spd},
        "minecraft:follow_range": {"value": 24, "max": 32},
        "minecraft:fire_immune": {},
        "minecraft:nameable": {},
        "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_air": True, "breathes_water": True},
        "minecraft:loot": {"table": f"loot_tables/{NS}/entities/{key}.json"},
        "minecraft:experience_reward": {"on_death": f"q.last_hit_by_player ? {xp} : 0"},
        "minecraft:despawn": {"despawn_from_distance": {"min_distance": 96, "max_distance": 128}},
        "minecraft:behavior.hurt_by_target": {"priority": 1},
        "minecraft:behavior.nearest_attackable_target": {
            "priority": 2, "must_see": True, "reselect_targets": True, "within_radius": 20.0,
            "entity_types": [{"filters": {"test": "is_family", "subject": "other", "value": "player"}, "max_dist": 20}]},
        "minecraft:behavior.look_at_player": {"priority": 8, "look_distance": 8},
        "minecraft:behavior.random_look_around": {"priority": 9},
        "minecraft:attack": {"damage": dmg},
    }
    if key == 'soul_wisp':
        C["minecraft:physics"] = {"has_gravity": False}
        C["minecraft:can_fly"] = {}
        C["minecraft:flying_speed"] = {"value": 0.12}
        C["minecraft:navigation.hover"] = {"can_path_over_water": True, "can_path_from_air": True, "can_sink": False,
                                           "avoid_water": True, "avoid_damage_blocks": True}
        C["minecraft:movement.hover"] = {}
        C["minecraft:behavior.random_hover"] = {"priority": 7, "xz_dist": 8, "y_dist": 4, "y_offset": -1, "interval": 1}
        C["minecraft:behavior.melee_attack"] = {"priority": 3, "speed_multiplier": 1.4, "track_target": True}
        C["minecraft:attack"] = {"damage": dmg, "effect_name": "wither", "effect_duration": 4}
        C["minecraft:fall_damage"] = {"value": 0.0}
    else:
        C["minecraft:navigation.walk"] = {"can_path_over_water": False, "avoid_water": True, "avoid_damage_blocks": True,
                                          "can_open_doors": False}
        C["minecraft:movement.basic"] = {}
        C["minecraft:jump.static"] = {}
        C["minecraft:can_climb"] = {}
        C["minecraft:behavior.float"] = {"priority": 0}
        C["minecraft:behavior.random_stroll"] = {"priority": 6, "speed_multiplier": 0.8}
    if key == 'ashbound':
        # a bow-bash up close; its arrows are loosed by soulspire.js (aimed, with line of sight, every 2-3.5 s)
        C["minecraft:behavior.melee_attack"] = {"priority": 3, "speed_multiplier": 1.0, "track_target": True}
    elif key == 'soul_sentinel':
        C["minecraft:behavior.melee_attack"] = {"priority": 3, "speed_multiplier": 1.1, "track_target": True}
        C["minecraft:knockback_resistance"] = {"value": 0.6}
    elif key == 'gloom_hound':
        C["minecraft:behavior.leap_at_target"] = {"priority": 3, "yd": 0.4, "must_be_on_ground": True}
        C["minecraft:behavior.melee_attack"] = {"priority": 4, "speed_multiplier": 1.3, "track_target": True}
    return {"format_version": "1.21.100", "minecraft:entity": {
        "description": {"identifier": f"{NS}:{key}", "is_spawnable": True, "is_summonable": True},
        "components": C}}


def rp_entity(key):
    name, hp, spd, dmg, (w, h), egg, scale, xp = MOBS[key]
    A = anims(key)
    animate = []
    if 'look' in A:
        animate.append("look")
    if 'walk' in A:
        animate.append("walk")
    animate.append("idle")
    if 'aim' in A:
        animate.append({"aim": "q.has_target"})
    if 'attack' in A:
        animate.append({"attack": "v.attack_time > 0.0"})
    return {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": f"{NS}:{key}",
        "materials": {"default": "entity_emissive_alpha"},
        "textures": {"default": f"textures/entity/{NS}/{key}"},
        "geometry": {"default": f"geometry.{NS}.{key}"},
        "scripts": {"scale": str(scale), "animate": animate},
        "animations": {n: f"animation.{NS}.{key}.{n}" for n in A},
        "render_controllers": [f"controller.render.{NS}.soul_mob"],
        "spawn_egg": {"base_color": egg[0], "overlay_color": egg[1]},
        "enable_attachables": False}}}


def loot(key):
    E = f'{NS}:soul_ember'
    pools = [{"rolls": 1, "entries": [
        {"type": "item", "name": "minecraft:bone", "weight": 1,
         "functions": [{"function": "set_count", "count": {"min": 0, "max": 2}},
                       {"function": "looting_enchant", "count": {"min": 0, "max": 1}}]}]},
        {"rolls": 1, "conditions": [{"condition": "killed_by_player"}, {"condition": "random_chance_with_looting",
                                                                         "chance": 0.25, "looting_multiplier": 0.05}],
         "entries": [{"type": "item", "name": E, "weight": 1}]}]
    if key == 'ashbound':
        pools.append({"rolls": 1, "entries": [{"type": "item", "name": "minecraft:arrow", "weight": 1,
                                               "functions": [{"function": "set_count", "count": {"min": 0, "max": 2}}]}]})
    elif key == 'soul_sentinel':
        pools.append({"rolls": 1, "entries": [
            {"type": "item", "name": "minecraft:iron_nugget", "weight": 3,
             "functions": [{"function": "set_count", "count": {"min": 2, "max": 6}}]},
            {"type": "item", "name": "minecraft:gold_nugget", "weight": 2,
             "functions": [{"function": "set_count", "count": {"min": 2, "max": 5}}]}]})
    elif key == 'soul_wisp':
        pools.append({"rolls": 1, "entries": [{"type": "item", "name": "minecraft:soul_sand", "weight": 1}]})
    return {"pools": pools}


def render_controller():
    return {"format_version": "1.8.0", "render_controllers": {f"controller.render.{NS}.soul_mob": {
        "geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"]}}}


BUILDERS = {'ashbound': ashbound, 'soul_sentinel': soul_sentinel, 'gloom_hound': gloom_hound, 'soul_wisp': soul_wisp}


def build(BP, RP):
    def W(path, obj):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w') as f:
            json.dump(obj, f, indent=2)
    os.makedirs(f'{RP}/textures/entity/{NS}', exist_ok=True)
    lang = {}
    for key, fn in BUILDERS.items():
        M = fn()
        M.pack(width=64, pad=1)
        wl_paint.paint(M, stage=1, glow=70.0).save(f'{RP}/textures/entity/{NS}/{key}.png')
        W(f'{RP}/models/entity/{NS}_{key}.geo.json', M.to_json(vis_w=3, vis_h=3.5, vis_off=(0, 1.5, 0)))
        W(f'{RP}/animations/{NS}_{key}.animation.json', anim_json(key))
        W(f'{RP}/entity/{NS}_{key}.entity.json', rp_entity(key))
        W(f'{BP}/entities/{NS}_{key}.json', bp_entity(key))
        W(f'{BP}/loot_tables/{NS}/entities/{key}.json', loot(key))
        lang[f"entity.{NS}:{key}.name"] = MOBS[key][0]
        lang[f"item.spawn_egg.entity.{NS}:{key}.name"] = f"Spawn {MOBS[key][0]}"
    W(f'{RP}/render_controllers/{NS}_soul_mob.render_controllers.json', render_controller())
    return {'lang': lang, 'sounds': {}}


# ================================================================================================ clip check data
def clip_models():
    """{key: (model, {anim name: anim dict}, [(anims [(name, t)], label, extra Q/V)])} for wl_clipcheck.py"""
    out = {}
    for key, fn in BUILDERS.items():
        M = fn()
        M.pack(width=64, pad=1)
        An = {n: {"loop": True, "bones": b} for n, b in anims(key).items()}
        tests = [([('idle', 0)], 'idle', {})]
        looks = [(-40, 0), (30, 0), (0, 50), (0, -50), (25, 40), (-30, -45)]
        for d in (0.0, 0.25, 0.5, 0.75):
            lst = [('idle', 0)] + ([('walk', 0)] if 'walk' in An else [])
            tests.append((lst, f'walk{d}', {'Q': {'modified_distance_moved': d * 9.43}}))
        if 'look' in An:
            for lx, ly in looks:
                lst = [('idle', 0), ('look', 0)] + ([('walk', 0)] if 'walk' in An else [])
                for d in (0.0, 0.5):
                    tests.append((lst, f'look{lx},{ly}@{d}', {'Q': {'target_x_rotation': lx, 'target_y_rotation': ly,
                                                                     'modified_distance_moved': d * 9.43}}))
        if 'aim' in An:
            for lx, ly in looks:
                tests.append(([('idle', 0), ('aim', 0), ('look', 0)], f'aim{lx},{ly}',
                              {'Q': {'target_x_rotation': lx, 'target_y_rotation': ly}}))
        if 'attack' in An:
            for at in (0.1, 0.3, 0.5, 0.7, 0.9):
                lst = [('idle', 0), ('attack', 0)] + ([('look', 0)] if 'look' in An else [])
                tests.append((lst, f'attack{at}', {'V': {'attack_time': at}, 'Q': {'target_x_rotation': 10,
                                                                                    'target_y_rotation': 0}}))
        out[key] = (M, An, tests)
    return out


if __name__ == '__main__':
    import tempfile
    d = tempfile.mkdtemp()
    print(build(f'{d}/BP', f'{d}/RP'))
