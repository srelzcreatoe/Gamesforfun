"""Leviathan and Tyrant arms: the six boss weapons of Cinderwake (Tidewake Sea) and Skarnox (Glowscar
Wastes), their 3D held models (weapon_models.py), crafting materials (tide scales, tyrant scales, the
fission core), recipes, weapon-scale particles and sounds. The abilities live in pack_src/scripts/gear.js.
build(BP, RP) returns {'lang', 'sounds', 'item_textures', 'terrain_textures'} like every slice."""
import os, sys, json, shutil
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
from gen_cinderwake import _p, _seg, _burst, _flat, _grad, AGE, CYAN, STEAM, WATER
import weapon_models

NS = 'vorthanax'
ICON_SRC = os.path.join(P.ROOT, 'assets_src', 'textures', 'items')


def W(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w') as f:
        json.dump(obj, f, indent=1)


SWORD, AXE, NONE = "minecraft:itemGroup.name.sword", "minecraft:itemGroup.name.axe", None
TIDE, TYRANT, CORE, PEARL = f'{NS}:tide_scale', f'{NS}:tyrant_scale', f'{NS}:fission_core', f'{NS}:leviathan_pearl'
# name: (damage, durability, enchant slot, cooldown s, touch button, tags, group, repair item)
WEAPONS = {
    "cinder_lance": (14, 3000, "sword", 3.0, "Lance Shot", ["minecraft:is_sword"], SWORD, TIDE),
    "reefsplitter": (17, 3200, "axe", 6.0, "Tide Slam", ["minecraft:is_axe"], AXE, TIDE),
    "tidecaller": (9, 2400, "sword", 5.0, "Geyser Call", [], SWORD, TIDE),
    "tyrant_cleaver": (18, 3600, "sword", 5.0, "Fission Rend", ["minecraft:is_sword"], SWORD, TYRANT),
    "fission_blaster": (8, 2400, "sword", 6.0, "Fission Beam", [], SWORD, TYRANT),
    "meltdown_maul": (19, 3600, "sword", 8.0, "Meltdown", [], SWORD, TYRANT),
}
MATERIALS = {  # name: (stack, glint, rarity)
    "tide_scale": (64, False, "rare"),
    "tyrant_scale": (64, False, "rare"),
    "fission_core": (16, True, "epic"),
}
LANG = {
    "cinder_lance": "§bCinder Lance",
    "reefsplitter": "§bReefsplitter",
    "tidecaller": "§3Tidecaller",
    "tyrant_cleaver": "§aTyrant Cleaver",
    "fission_blaster": "§aFission Blaster",
    "meltdown_maul": "§2Meltdown Maul",
    "tide_scale": "§bTide Scale",
    "tyrant_scale": "§aTyrant Scale",
    "fission_core": "§aFission Core",
}


def items():
    out = {}

    def item(name, comps, cat="equipment", group=None, stack=1):
        desc = {"identifier": f"{NS}:{name}", "menu_category": {"category": cat}}
        if group:
            desc["menu_category"]["group"] = group
        base = {"minecraft:icon": {"textures": {"default": f"{NS}_{name}"}},
                "minecraft:display_name": {"value": f"item.{NS}:{name}.name"},
                "minecraft:max_stack_size": stack}
        base.update(comps)
        out[name] = {"format_version": "1.21.100", "minecraft:item": {"description": desc, "components": base}}

    for name, (dmg, dur, ench, cd, button, tags, grp, repair) in WEAPONS.items():
        comps = {
            "minecraft:hand_equipped": True,
            "minecraft:damage": {"value": dmg},
            "minecraft:durability": {"max_durability": dur, "damage_chance": {"min": 60, "max": 100}},
            "minecraft:enchantable": {"slot": ench, "value": 15},
            "minecraft:repairable": {"repair_items": [
                {"items": [repair], "repair_amount": "query.max_durability * 0.25"}]},
            "minecraft:cooldown": {"category": f"{NS}_{name}", "duration": cd},
            "minecraft:can_destroy_in_creative": False,
            "minecraft:interact_button": button,
            "minecraft:fire_resistant": {"value": True},
            "minecraft:rarity": "epic",
        }
        if tags:
            comps["minecraft:tags"] = {"tags": tags}
        item(name, comps, group=grp)
    for name, (stack, glint, rarity) in MATERIALS.items():
        comps = {"minecraft:rarity": rarity, "minecraft:fire_resistant": {"value": True}}
        if glint:
            comps["minecraft:glint"] = True
        item(name, comps, cat="items", stack=stack)
    return out


def recipes():
    R = {}
    N, B, H = 'minecraft:netherite_ingot', 'minecraft:blaze_rod', 'minecraft:heart_of_the_sea'
    PR = 'minecraft:prismarine_crystals'

    def shaped(name, pat, key):
        R[name] = {"format_version": "1.20.10", "minecraft:recipe_shaped": {
            "description": {"identifier": f"{NS}:arms_{name}"}, "tags": ["crafting_table"], "pattern": pat,
            "key": {k: {"item": v} for k, v in key.items()},
            "unlock": [{"item": key['T'] if 'T' in key else key['Y']}],
            "result": {"item": f"{NS}:{name}"}}}
    shaped("cinder_lance", [" TP", "TNT", "BT "], {'T': TIDE, 'P': PEARL, 'N': N, 'B': B})
    shaped("reefsplitter", ["TTC", "TN ", " B "], {'T': TIDE, 'C': PR, 'N': N, 'B': B})
    shaped("tidecaller", ["THT", " N ", " B "], {'T': TIDE, 'H': H, 'N': N, 'B': B})
    shaped("tyrant_cleaver", [" YY", "YNY", "BY "], {'Y': TYRANT, 'N': N, 'B': B})
    shaped("fission_blaster", ["YFY", " N ", " B "], {'Y': TYRANT, 'F': CORE, 'N': N, 'B': B})
    shaped("meltdown_maul", ["YFY", "YNY", " B "], {'Y': TYRANT, 'F': CORE, 'N': N, 'B': B})
    return R


# ===================================================================== PARTICLES (weapon scale)
TOXIC = _grad((0, "#FFF4FFE0"), (0.25, "#FFB8FF5A"), (0.6, "#E05AE01E"), (1, "#00104A08"))
FALLOUT = _grad((0, "#E0D8FF8A"), (0.5, "#A07ACC2A"), (1, "#00284A10"))


def particles():
    Q = {}
    # --- sea arms (cyan steam and water)
    Q['arm_lance_halo'] = _p('arm_lance_halo', _seg(0.14, _grad((0, "#C04AD2F2"), (0.5, "#A01288B8"), (1, "#00063A5A")), 1.0, True))
    Q['arm_lance_core'] = _p('arm_lance_core', _seg(0.12, _grad((0, "#FFFFFFFF"), (0.6, "#FFC8F6FF"), (1, "#C08AE8FF")), 0.9))
    Q['arm_lance_spark'] = _p('arm_lance_spark', _burst(6, "math.random(0.2, 0.45)", "math.random(2, 5)", 0.25, 0.03,
                                                       _grad((0, "#FFFFFFFF"), (0.4, "#FF8AE8FF"), (1, "#0022B0DD")),
                                                       'star', None, 0.3, (0, 0, 0), 2.5))
    Q['arm_charge_cyan'] = _p('arm_charge_cyan', {
        "minecraft:emitter_rate_instant": {"num_particles": 4},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 1.4, "direction": "inwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.3},
        "minecraft:particle_initial_speed": 4.5,
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": {"size": [0.12, 0.12], "facing_camera_mode": "rotate_xyz",
                                                    "uv": {"texture_width": 128, "texture_height": 128, "uv": [64, 0], "uv_size": [32, 32]}},
        "minecraft:particle_appearance_tinting": _grad((0, "#000A3A5A"), (0.3, "#FF4AD2F2"), (1, "#FFF0FDFF"))})
    Q['arm_steam'] = _p('arm_steam', _burst(5, "math.random(0.7, 1.3)", "math.random(0.5, 1.5)", 0.5, 1.6, STEAM, 'smoke', None,
                                           0.4, (0, 1.6, 0), 1.4), 'particles_alpha')
    Q['arm_wave'] = _p('arm_wave', _burst(9, "math.random(0.5, 0.9)", "math.random(2, 5)", 0.8, 1.9, WATER, 'smoke', None,
                                         1.4, (0, -7, 0), 1.0, direction=["math.random(-0.3, 0.3)", "math.random(1, 2)",
                                                                         "math.random(-0.3, 0.3)"], shape='disc'), 'particles_alpha')
    Q['arm_spray'] = _p('arm_spray', _burst(12, "math.random(0.5, 0.9)", "math.random(3, 6)", 0.22, 0.08, WATER, 'flake', None,
                                           1.0, (0, -14, 0), 0.6, direction=["math.random(-1, 1)", "math.random(0.8, 1.6)",
                                                                             "math.random(-1, 1)"], shape='disc'), 'particles_alpha')
    Q['arm_ring_cyan'] = _p('arm_ring_cyan', _flat(1, 9, 0.6, _grad((0, "#FFF0FDFF"), (0.3, "#E08AE8FF"), (1, "#0022B0DD"))))
    Q['arm_geyser'] = _p('arm_geyser', {
        "minecraft:emitter_rate_steady": {"spawn_rate": 60, "max_particles": 90},
        "minecraft:emitter_lifetime_once": {"active_time": 0.3},
        "minecraft:emitter_shape_disc": {"radius": 0.7, "plane_normal": "y", "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "math.random(0.6, 1.1)"},
        "minecraft:particle_initial_speed": "math.random(10, 16)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -20, 0], "linear_drag_coefficient": 0.5},
        "minecraft:particle_appearance_billboard": {"size": [f"0.5 + 0.9 * {AGE}", f"0.5 + 0.9 * {AGE}"],
                                                    "facing_camera_mode": "rotate_xyz",
                                                    "uv": {"texture_width": 128, "texture_height": 128, "uv": [96, 0], "uv_size": [32, 32]}},
        "minecraft:particle_initial_spin": {"rotation": "math.random(0, 360)", "rotation_rate": "math.random(-90, 90)"},
        "minecraft:particle_appearance_tinting": _grad((0, "#FFF0FDFF"), (0.3, "#E0B8F0FF"), (1, "#0060A8C8"))}, 'particles_alpha')
    Q['arm_geyser_warn'] = _p('arm_geyser_warn', _burst(6, "math.random(0.3, 0.6)", "math.random(0.6, 1.6)", 0.22, 0.22,
                                                       _grad((0, "#FF8AE8FF"), (1, "#0022B0DD")), 'star', None, 1.0,
                                                       (0, 1.5, 0), 1.0, direction=[0, 1, 0], shape='disc'))
    # --- tyrant arms (toxic fission green)
    Q['arm_fission_halo'] = _p('arm_fission_halo', _seg(0.14, _grad((0, "#C07AFF2A"), (0.5, "#A03AB812"), (1, "#00104A08")), 1.0, True))
    Q['arm_fission_core'] = _p('arm_fission_core', _seg(0.12, _grad((0, "#FFFFFFFF"), (0.6, "#FFE4FFB0"), (1, "#C0A8FF4A")), 0.9))
    Q['arm_fission_arc'] = _p('arm_fission_arc', _seg(0.22, TOXIC, 1.0))
    Q['arm_fission_spark'] = _p('arm_fission_spark', _burst(6, "math.random(0.25, 0.5)", "math.random(2, 5)", 0.28, 0.03, TOXIC,
                                                           'star', None, 0.3, (0, 0, 0), 2.5))
    Q['arm_charge_green'] = _p('arm_charge_green', {
        "minecraft:emitter_rate_instant": {"num_particles": 4},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 1.4, "direction": "inwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.3},
        "minecraft:particle_initial_speed": 4.5,
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": {"size": [0.12, 0.12], "facing_camera_mode": "rotate_xyz",
                                                    "uv": {"texture_width": 128, "texture_height": 128, "uv": [64, 0], "uv_size": [32, 32]}},
        "minecraft:particle_appearance_tinting": _grad((0, "#00104A08"), (0.3, "#FF7AFF2A"), (1, "#FFF4FFE0"))})
    Q['arm_crystal'] = _p('arm_crystal', _burst(14, "math.random(0.5, 0.9)", "math.random(5, 10)", 0.35, 0.1, TOXIC, 'flake', None,
                                               0.5, (0, -12, 0), 0.8, direction=["math.random(-0.4, 0.4)", "math.random(1.5, 2.5)",
                                                                                 "math.random(-0.4, 0.4)"], shape='disc'))
    Q['arm_crystal_flash'] = _p('arm_crystal_flash', _burst(1, 0.25, 0, 2.6, 0.6, _grad((0, "#FFF4FFE0"), (1, "#003AB812")),
                                                           'glow', None, 0.0, spin=False))
    Q['arm_nova'] = _p('arm_nova', _flat(1, 16, 0.7, _grad((0, "#FFF4FFE0"), (0.3, "#E07AFF2A"), (1, "#00104A08"))))
    Q['arm_fallout'] = _p('arm_fallout', _burst(16, "math.random(1.0, 2.0)", "math.random(0.5, 2.0)", 0.25, 0.1, FALLOUT, 'mote',
                                               None, 3.5, (0, 0.6, 0), 1.2, shape='disc'))
    Q['arm_toxic_puff'] = _p('arm_toxic_puff', _burst(10, "math.random(0.8, 1.4)", "math.random(1.5, 4)", 0.8, 2.6,
                                                     _grad((0, "#C0A8E05A"), (0.5, "#805A9A2A"), (1, "#00283A10")), 'smoke',
                                                     None, 1.6, (0, 1.2, 0), 2.0, shape='disc'), 'particles_alpha')
    return Q


def sounds():
    def cs(f, vol=1.0, maxd=48.0, mind=8.0):
        return {"category": "player", "max_distance": maxd, "min_distance": mind,
                "sounds": [{"name": f"sounds/vorthanax/{f}", "volume": vol}]}
    return {f"{NS}.lance_shot": cs("lance_shot"), f"{NS}.tide_slam": cs("tide_slam", 1.0, 64.0),
            f"{NS}.fission_blast": cs("fission_blast")}


# ===================================================================== placeholder icons (until painted art exists)
def _icon(name):
    im = np.zeros((16, 16, 4), np.uint8)
    sea = name in ('cinder_lance', 'reefsplitter', 'tidecaller', 'tide_scale')
    hi, mid, lo = ((200, 246, 255), (74, 210, 242), (18, 96, 140)) if sea else ((228, 255, 176), (122, 255, 42), (40, 96, 18))
    if name.endswith('scale') or name == 'fission_core':
        for y in range(16):
            for x in range(16):
                d = abs(x - 7.5) + abs(y - 7.5) * 0.8
                if d < 7:
                    im[y, x] = (*(hi if d < 2.5 else mid if d < 5 else lo), 255)
    else:
        for i in range(2, 15):          # a diagonal blade on a dark grip
            x, y = i, 15 - i
            for w in (-1, 0, 1):
                if 0 <= x + w < 16:
                    im[y, x + w] = (*(hi if w == 0 else mid if i > 5 else (60, 44, 32)), 255)
        im[12:15, 1:4] = (*lo, 255)
    return Image.fromarray(im, 'RGBA')


def build(BP, RP):
    for k, v in items().items():
        W(f'{BP}/items/{NS}_{k}.json', v)
    for k, v in recipes().items():
        W(f'{BP}/recipes/{NS}_arms_{k}.json', v)
    for k, v in particles().items():
        W(f'{RP}/particles/{NS}_{k}.json', v)
    weapon_models.write(RP, list(WEAPONS))      # 3D held models (attachables) for the six weapons
    os.makedirs(f'{RP}/textures/items', exist_ok=True)
    tex = {}
    for name in LANG:
        src, dst = os.path.join(ICON_SRC, f'{name}.png'), f'{RP}/textures/items/{NS}_{name}.png'
        if os.path.exists(src):
            shutil.copy(src, dst)
        else:
            _icon(name).save(dst)
        tex[f'{NS}_{name}'] = f'textures/items/{NS}_{name}'
    lang = {f"item.{NS}:{k}.name": v for k, v in LANG.items()}
    return {'lang': lang, 'sounds': sounds(), 'item_textures': tex, 'terrain_textures': {}}


if __name__ == '__main__':
    import tempfile
    d = tempfile.mkdtemp()
    r = build(f'{d}/BP', f'{d}/RP')
    print(d, {k: len(v) for k, v in r.items()})
