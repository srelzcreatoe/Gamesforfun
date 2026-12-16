"""The Shattered Rift and the Ember Abyss, overhauled (slice): the bigger lands, the towns and the End-city-like
landmarks (realm3_world.py), their mechanic blocks, the realm materials and recipes, chest and mob loot, the
mobs and folk (realm3_mobs.py), their particles (realm3_fx.py) and sounds, and scripts/realm3_data.js.

The arrival centre tiles keep their names, sizes and origins (rift_arrival / abyss_arrival): this slice runs after
gen_pack's realm_files() and overwrites those two files with the new centre of the bigger arrival lands.

build(BP, RP) -> {'lang', 'sounds', 'item_textures', 'terrain_textures'}"""
import io, json, os, struct, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
import gen_world
import nbt
from gen_world import W

NS = 'vorthanax'

# ------------------------------------------------------------------------------------------------ blocks
BLOCKS3 = {
    'updraft_vent': dict(tex={'*': 'updraft_vent_side', 'up': 'updraft_vent_top', 'down': 'updraft_vent_side'},
                         hard=3.0, blast=9, sound='stone', color='#5B4A86', light=9, cat='construction',
                         name='Updraft Vent'),
    'drift_crystal': dict(tex='drift_crystal', hard=1.5, blast=6, sound='amethyst_block', color='#9FD8FF', light=11,
                          cat='nature', name='Drift Crystal'),
    'void_lantern': dict(tex='void_lantern', hard=1.0, blast=3, sound='glass', color='#D9B8FF', light=15,
                         cat='construction', name='Void Lantern'),
    'geyser_vent': dict(tex={'*': 'geyser_vent_side', 'up': 'geyser_vent_top', 'down': 'geyser_vent_side'},
                        hard=3.0, blast=9, sound='basalt', color='#E0561A', light=10, cat='construction',
                        name='Geyser Vent'),
    'bridge_rune': dict(tex={'*': 'bridge_rune_side', 'up': 'bridge_rune_top', 'down': 'bridge_rune_side'},
                        hard=-1, blast=3600000, sound='stone', color='#FF8A2A', light=8, cat='none', name='Bridge Rune'),
    'ember_lantern': dict(tex='ember_lantern', hard=1.0, blast=3, sound='basalt', color='#FFB050', light=15,
                          cat='construction', name='Ember Lantern'),
}

# ------------------------------------------------------------------------------------------------ items
MATERIALS = {
    'shard_carapace': 'Shard Carapace', 'blink_fang': 'Blink Fang', 'void_silk': 'Void Silk', 'obelith_eye': 'Obelith Eye',
    'slag_plate': 'Slag Plate', 'scorch_gland': 'Scorch Gland', 'pyre_dust': 'Pyre Dust', 'ash_essence': 'Ash Essence',
}
ITEMS3 = dict(MATERIALS, quench_tonic='Quench Tonic')

ICONS = {
    'shard_carapace': {'rows': [
        "................", "......k.........", ".....kLk...k....", "....kLlk..kLk...", "...kLllkkkLlk...",
        "..kLllldkLlldk..", "..kllddddllddk..", ".kSSSSSSSSSSSSk.", ".kSssssssssssSk.", ".kSsSSsSSsSSsSk.",
        ".kSssssssssssSk.", "..kSSSSSSSSSSk..", "...kkkkkkkkkk...", "................", "................",
        "................"],
        'pal': {'k': (26, 14, 40), 'L': (236, 200, 255), 'l': (188, 120, 250), 'd': (120, 62, 190),
                'S': (82, 70, 110), 's': (58, 48, 82)}},
    'blink_fang': {'rows': [
        "................", "........kk......", ".......kwlk.....", ".......kwlk.....", "......kwllk.....",
        "......kwlpk.....", ".....kwllpk.....", ".....kwlppk.....", "....kwllppk.....", "....kwlpppk.....",
        "...kwllppdk.....", "...kkppppdk.....", "...kmkkkkk......", "..kmmk..........", "..kkk...........",
        "................"],
        'pal': {'k': (20, 12, 30), 'w': (255, 250, 255), 'l': (230, 220, 240), 'p': (190, 170, 210),
                'd': (130, 110, 160), 'm': (60, 220, 200)}},
    'void_silk': {'rows': [
        "................", "...kkkk.........", "..kpllpkk.......", "..kplwlppk......", "...kpllpppk.....",
        "....kkpppppk....", "......kpplppk...", ".......kpllppk..", "........kpwlpk..", ".......kpplpk...",
        "......kpppkk....", ".....kplpk......", "....kpwpk.......", "....kppk........", ".....kk.........",
        "................"],
        'pal': {'k': (26, 12, 46), 'p': (98, 60, 180), 'l': (170, 130, 240), 'w': (236, 220, 255)}},
    'obelith_eye': {'rows': [
        "................", ".....kkkkkk.....", "....kOOOOOOk....", "...kOoooooOOk...", "..kOoccccccoOk..",
        "..kOcclwwlccOk..", "..kOclwwwwlcOk..", "..kOclwmmwlcOk..", "..kOclwmmwlcOk..", "..kOclwwwwlcOk..",
        "..kOcclwwlccOk..", "..kOoccccccoOk..", "...kOoooooOOk...", "....kOOOOOOk....", ".....kkkkkk.....",
        "................"],
        'pal': {'k': (10, 6, 16), 'O': (40, 24, 62), 'o': (70, 40, 108), 'c': (150, 70, 230), 'l': (210, 150, 255),
                'w': (255, 240, 255), 'm': (40, 230, 210)}},
    'slag_plate': {'rows': [
        "................", "................", "...kkkkkkkkkk...", "..kBbbBbbbBbbk..", "..kbBBbbBBbbBk..",
        "..kBboobBboobk..", "..kbBOybbOyBbk..", "..kBbooBbbooBk..", "..kbBbbBBbbBbk..", "..kBbbBbbBbbBk..",
        "..kbboobBbbobk..", "..kBbOybbBOyBk..", "..kbbBbbBBbbbk..", "...kkkkkkkkkk...", "................",
        "................"],
        'pal': {'k': (16, 12, 12), 'B': (84, 78, 80), 'b': (58, 54, 58), 'o': (214, 80, 18), 'O': (255, 140, 30),
                'y': (255, 220, 100)}},
    'scorch_gland': {'rows': [
        "................", "................", "......kkkk......", ".....kRRRRk.....", "....kRrOOrRk....",
        "...kRrOyyOrRk...", "...kROyWWyORk...", "...kROyWWyORk...", "...kRrOyyOrRk...", "....kRrOOrRk....",
        ".....kRRRRk.....", "......kddk......", ".......kdk......", "........kk......", "................",
        "................"],
        'pal': {'k': (30, 8, 6), 'R': (128, 28, 14), 'r': (190, 52, 18), 'O': (240, 110, 24), 'y': (255, 196, 70),
                'W': (255, 246, 210), 'd': (90, 40, 30)}},
    'pyre_dust': {'rows': [
        "................", "................", "........y.......", "....o.......y...", "......yo........",
        "...y..oOo..o....", ".....oOyOo......", "....oOyWyOo..y..", "...oOyWWWyOo....", "..oOyyWWWyyOo...",
        "..kOOyyyyyOOk...", "...kkOOOOOkk....", ".....kkkkk......", "................", "................",
        "................"],
        'pal': {'k': (40, 16, 10), 'o': (200, 80, 20), 'O': (240, 120, 30), 'y': (255, 200, 80), 'W': (255, 246, 214)}},
    'ash_essence': {'rows': [
        "................", ".......kk.......", "......kggk......", ".....kgGGgk.....", ".....kGwwGk.....",
        "....kgGwwGgk....", "....kGGooGGk....", "...kgGoOOoGgk...", "...kGGoOOoGGk...", "...kgGGooGGgk...",
        "....kgGGGGgk....", ".....kggggk.....", "......kkkk......", "................", "................",
        "................"],
        'pal': {'k': (24, 20, 22), 'g': (90, 84, 88), 'G': (150, 140, 142), 'w': (230, 224, 220), 'o': (230, 110, 40),
                'O': (255, 190, 90)}},
    'quench_tonic': {'rows': [
        "................", "......kkkk......", "......kccx......", "......kwwk......", ".......kk.......",
        "......kggk......", ".....kgbbgk.....", "....kgbbbbgk....", "...kgbBBbbbgk...", "...kgbBlBbbgk...",
        "...kgbbBbbbgk...", "...kgbbbbbbgk...", "....kgbbbbgk....", ".....kggggk.....", "......kkkk......",
        "................"],
        'pal': {'k': (20, 20, 30), 'c': (120, 80, 50), 'x': (90, 60, 40), 'w': (200, 220, 230), 'g': (190, 220, 235),
                'b': (40, 140, 220), 'B': (110, 210, 255), 'l': (240, 255, 255)}},
}


def draw(spec):
    img = Image.new('RGBA', (16, 16), (0, 0, 0, 0))
    px = img.load()
    for y, row in enumerate(spec['rows']):
        assert len(row) == 16, row
        for x, ch in enumerate(row):
            if ch != '.':
                px[x, y] = spec['pal'][ch] + (255,)
    return img


def bp_items():
    out = {}
    for name in MATERIALS:
        out[name] = {"format_version": "1.21.100", "minecraft:item": {
            "description": {"identifier": f"{NS}:{name}", "menu_category": {"category": "items"}},
            "components": {"minecraft:icon": {"textures": {"default": f"{NS}_{name}"}},
                           "minecraft:display_name": {"value": f"item.{NS}:{name}.name"},
                           "minecraft:max_stack_size": 64}}}
    # the Quench Tonic: drink to cool off (the script clears your heat and gives fire resistance)
    out['quench_tonic'] = {"format_version": "1.21.100", "minecraft:item": {
        "description": {"identifier": f"{NS}:quench_tonic", "menu_category": {"category": "items"}},
        "components": {"minecraft:icon": {"textures": {"default": f"{NS}_quench_tonic"}},
                       "minecraft:display_name": {"value": f"item.{NS}:quench_tonic.name"},
                       "minecraft:max_stack_size": 16,
                       "minecraft:use_animation": "drink",
                       "minecraft:use_modifiers": {"use_duration": 1.6, "movement_modifier": 0.35},
                       "minecraft:food": {"can_always_eat": True, "nutrition": 0, "saturation_modifier": 0,
                                          "using_converts_to": "minecraft:glass_bottle"}}}}
    return out


def recipes():
    R = {}

    def shaped(name, pat, key, result, count=1):
        R[name] = {"format_version": "1.20.10", "minecraft:recipe_shaped": {
            "description": {"identifier": f"{NS}:{name}"}, "tags": ["crafting_table"], "pattern": pat,
            "key": {k: {"item": v} for k, v in key.items()}, "unlock": [{"item": list(key.values())[0]}],
            "result": {"item": result, "count": count}}}

    def shapeless(name, ing, result, count=1):
        R[name] = {"format_version": "1.20.10", "minecraft:recipe_shapeless": {
            "description": {"identifier": f"{NS}:{name}"}, "tags": ["crafting_table"], "unlock": [{"item": ing[0]}],
            "ingredients": [{"item": i} for i in ing], "result": {"item": result, "count": count}}}
    m = lambda n: f'minecraft:{n}'
    v = lambda n: f'{NS}:{n}'
    # the Rift's materials
    shapeless('shulker_shell_from_carapace', [v('shard_carapace')] * 3 + [v('obelith_eye')], m('shulker_shell'))
    shapeless('ender_pearl_from_fangs', [v('blink_fang'), v('blink_fang')], m('ender_pearl'))
    shapeless('ender_eye_from_obelith', [v('obelith_eye'), m('ender_pearl')], m('ender_eye'), 2)
    shapeless('membrane_from_void_silk', [v('void_silk'), v('void_silk')], m('phantom_membrane'))
    shaped('void_lantern', ['PSP', 'SCS', 'PSP'], {'P': m('purpur_block'), 'S': v('void_silk'),
                                                  'C': v('rift_crystal_block')}, v('void_lantern'), 4)
    # the Abyss's materials
    shaped('scrap_from_slag', ['SGS', 'GSG', 'SGS'], {'S': v('slag_plate'), 'G': m('gold_ingot')}, m('netherite_scrap'))
    shapeless('fire_charge_from_gland', [v('scorch_gland'), m('coal')], m('fire_charge'), 4)
    shapeless('magma_cream_from_gland', [v('scorch_gland'), m('slime_ball')], m('magma_cream'), 3)
    shapeless('blaze_powder_from_dust', [v('pyre_dust'), v('pyre_dust')], m('blaze_powder'))
    shapeless('glowstone_from_dust', [v('pyre_dust')] * 4, m('glowstone'))
    shapeless('xp_from_ash', [v('ash_essence'), m('glass_bottle')], m('experience_bottle'), 2)
    shapeless('quench_tonic', [m('glass_bottle'), v('scorch_gland'), m('nether_wart')], v('quench_tonic'))
    shaped('ember_lantern', ['BDB', 'DCD', 'BDB'], {'B': m('polished_basalt'), 'D': v('pyre_dust'),
                                                   'C': v('ember_crystal_block')}, v('ember_lantern'), 4)
    return R


# ------------------------------------------------------------------------------------------------ loot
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


def ENCH(lo, hi, treasure=False):
    return [{"function": "enchant_with_levels", "levels": {"min": lo, "max": hi}, "treasure": treasure}]


RAND = [{"function": "enchant_randomly"}]
EMPTY = lambda w: {"type": "empty", "weight": w}
V = lambda n: f'{NS}:{n}'


def chest_tables():
    T = {}
    xp = {"rolls": 1, "entries": [_e('experience_bottle', 2, 5, 3), EMPTY(2)]}
    T['rift_cache'] = {"pools": [
        {"rolls": {"min": 3, "max": 6}, "entries": [
            _e('ender_pearl', 1, 3, 10), _e('amethyst_shard', 3, 8, 10), _e('emerald', 2, 6, 10), _e('gold_ingot', 1, 4, 8),
            _e('iron_ingot', 2, 5, 8), _e('chorus_fruit', 2, 6, 8), _e('popped_chorus_fruit', 2, 5, 5),
            _e('phantom_membrane', 1, 2, 4), _e(V('rift_crystal_block'), 1, 3, 6), _e(V('riftwood_log'), 3, 8, 6),
            _e('iron_sword', 1, 1, 3, RAND), _e('golden_carrot', 2, 5, 6), _e(V('void_silk'), 1, 2, 4),
            _e(V('blink_fang'), 1, 2, 4)]}, xp]}
    T['rift_village'] = {"pools": [
        {"rolls": {"min": 3, "max": 6}, "entries": [
            _e('bread', 2, 5, 10), _e('baked_potato', 2, 5, 8), _e('chorus_fruit', 2, 6, 8), _e('emerald', 1, 4, 8),
            _e('book', 1, 3, 6), _e('lantern', 1, 2, 5), _e('string', 2, 6, 6), _e(V('riftwood_planks'), 4, 12, 6),
            _e('map', 1, 1, 3), _e('amethyst_shard', 2, 5, 6), _e('honey_bottle', 1, 2, 4), _e(V('void_silk'), 1, 2, 3)]}]}
    T['rift_spire'] = {"pools": [
        {"rolls": {"min": 4, "max": 7}, "entries": [
            _e('diamond', 1, 3, 6), _e('iron_ingot', 3, 8, 10), _e('gold_ingot', 2, 6, 10), _e('emerald', 3, 8, 8),
            _e('ender_pearl', 1, 3, 8), _e('iron_pickaxe', 1, 1, 4, ENCH(20, 30)), _e('iron_sword', 1, 1, 4, ENCH(20, 30)),
            _e('diamond_shovel', 1, 1, 2, ENCH(20, 30)), _e('iron_chestplate', 1, 1, 3, ENCH(20, 30)),
            _e('saddle', 1, 1, 3), _e('shulker_shell', 1, 1, 2), _e('beetroot_seeds', 1, 10, 4),
            _e(V('shard_carapace'), 1, 2, 5), _e(V('obelith_eye'), 1, 1, 3), _e('book', 1, 1, 4, ENCH(20, 30))]}, xp]}
    T['rift_spire_vault'] = {"pools": [
        {"rolls": {"min": 4, "max": 6}, "entries": [
            _e('diamond', 3, 6, 10), _e('emerald', 6, 12, 8), _e('shulker_shell', 1, 2, 6), _e('golden_apple', 1, 2, 6),
            _e('diamond_helmet', 1, 1, 3, ENCH(25, 35)), _e('diamond_chestplate', 1, 1, 3, ENCH(25, 35)),
            _e('diamond_boots', 1, 1, 3, ENCH(25, 35)), _e('diamond_pickaxe', 1, 1, 3, ENCH(25, 35)),
            _e('book', 1, 1, 6, ENCH(30, 30, True)), _e('ender_pearl', 2, 4, 6), _e(V('obelith_eye'), 1, 2, 4),
            _e('totem_of_undying', 1, 1, 1)]},
        {"rolls": 1, "entries": [_e('experience_bottle', 4, 8, 1)]}]}
    T['rift_galleon'] = {"pools": [
        {"rolls": {"min": 4, "max": 6}, "entries": [
            _e('emerald', 3, 8, 10), _e('gold_ingot', 3, 7, 10), _e('diamond', 1, 2, 5), _e('ender_pearl', 1, 3, 8),
            _e('phantom_membrane', 1, 3, 6), _e(V('void_silk'), 1, 3, 6), _e('saddle', 1, 1, 3), _e('name_tag', 1, 1, 3),
            _e('bow', 1, 1, 3, ENCH(15, 25)), _e('crossbow', 1, 1, 3, ENCH(15, 25)), _e('golden_carrot', 3, 8, 6),
            _e('firework_rocket', 3, 8, 5), _e('dragon_breath', 1, 2, 2)]}, xp]}
    T['rift_galleon_vault'] = {"pools": [
        {"rolls": 1, "entries": [_e('elytra', 1, 1, 1), EMPTY(3)]},      # one galleon in four: a pair of wings
        {"rolls": {"min": 4, "max": 6}, "entries": [
            _e('diamond', 3, 6, 10), _e('emerald', 6, 14, 8), _e('diamond_sword', 1, 1, 4, ENCH(25, 35)),
            _e('diamond_leggings', 1, 1, 3, ENCH(25, 35)), _e('golden_apple', 1, 2, 6), _e('shulker_shell', 1, 2, 5),
            _e('firework_rocket', 8, 16, 6), _e('book', 1, 1, 5, ENCH(30, 30, True)), _e('ender_pearl', 2, 5, 6),
            _e('enchanted_golden_apple', 1, 1, 1)]}]}
    T['abyss_cache'] = {"pools": [
        {"rolls": {"min": 3, "max": 6}, "entries": [
            _e('magma_cream', 1, 4, 8), _e('blaze_powder', 1, 3, 8), _e('gold_ingot', 1, 4, 8), _e('gold_nugget', 4, 12, 8),
            _e('iron_ingot', 2, 5, 8), _e('obsidian', 1, 4, 6), _e('crying_obsidian', 1, 3, 5), _e('fire_charge', 2, 5, 6),
            _e(V('quench_tonic'), 1, 1, 5), _e(V('scorch_gland'), 1, 2, 4), _e(V('ember_crystal_block'), 1, 2, 5),
            _e('ancient_debris', 1, 1, 1), _e('golden_sword', 1, 1, 3, RAND)]}, xp]}
    T['abyss_village'] = {"pools": [
        {"rolls": {"min": 3, "max": 6}, "entries": [
            _e('baked_potato', 2, 6, 10), _e('cooked_porkchop', 2, 4, 8), _e('nether_wart', 2, 8, 8), _e('emerald', 1, 4, 8),
            _e('gold_nugget', 3, 10, 8), _e('iron_ingot', 1, 4, 6), _e('magma_cream', 1, 3, 5), _e(V('quench_tonic'), 1, 2, 6),
            _e('blackstone', 4, 12, 5), _e('lantern', 1, 2, 4), _e('coal', 3, 8, 6), _e(V('pyre_dust'), 1, 3, 3)]}]}
    T['abyss_forge'] = {"pools": [
        {"rolls": {"min": 4, "max": 7}, "entries": [
            _e('iron_ingot', 4, 9, 10), _e('gold_ingot', 3, 7, 10), _e('netherite_scrap', 1, 1, 3), _e('blaze_rod', 1, 3, 6),
            _e('diamond', 1, 2, 5), _e('iron_axe', 1, 1, 4, ENCH(20, 30)), _e('iron_helmet', 1, 1, 3, ENCH(20, 30)),
            _e('diamond_sword', 1, 1, 2, ENCH(20, 30)), _e('crossbow', 1, 1, 3, ENCH(15, 25)), _e('coal_block', 1, 2, 5),
            _e(V('slag_plate'), 1, 2, 5), _e('netherite_upgrade_smithing_template', 1, 1, 1), _e('anvil', 1, 1, 2)]}, xp]}
    T['abyss_forge_vault'] = {"pools": [
        {"rolls": {"min": 4, "max": 6}, "entries": [
            _e('diamond', 3, 6, 10), _e('netherite_scrap', 1, 3, 6), _e('ancient_debris', 1, 2, 5),
            _e('netherite_upgrade_smithing_template', 1, 1, 4), _e('diamond_chestplate', 1, 1, 3, ENCH(25, 35)),
            _e('diamond_helmet', 1, 1, 3, ENCH(25, 35)), _e('diamond_axe', 1, 1, 3, ENCH(25, 35)),
            _e('golden_apple', 1, 2, 6), _e('book', 1, 1, 5, ENCH(30, 30, True)), _e('gold_block', 1, 2, 5),
            _e('totem_of_undying', 1, 1, 1)]},
        {"rolls": 1, "entries": [_e('experience_bottle', 4, 8, 1)]}]}
    T['abyss_dreadnought'] = {"pools": [
        {"rolls": {"min": 4, "max": 6}, "entries": [
            _e('iron_ingot', 3, 8, 10), _e('gold_ingot', 2, 6, 10), _e('gunpowder', 3, 8, 8), _e('fire_charge', 3, 6, 6),
            _e('diamond', 1, 2, 5), _e('emerald', 3, 7, 8), _e('crossbow', 1, 1, 3, ENCH(15, 25)), _e('arrow', 8, 20, 6),
            _e('magma_cream', 2, 5, 5), _e('netherite_scrap', 1, 1, 2), _e('tnt', 1, 3, 3), _e(V('slag_plate'), 1, 2, 4)]},
        xp]}
    T['abyss_dreadnought_vault'] = {"pools": [
        {"rolls": {"min": 4, "max": 6}, "entries": [
            _e('diamond', 3, 6, 10), _e('netherite_ingot', 1, 1, 2), _e('ancient_debris', 1, 3, 5),
            _e('netherite_upgrade_smithing_template', 1, 1, 4), _e('crossbow', 1, 1, 4, ENCH(25, 35)),
            _e('diamond_axe', 1, 1, 3, ENCH(25, 35)), _e('golden_apple', 1, 3, 6), _e('enchanted_golden_apple', 1, 1, 1),
            _e('book', 1, 1, 5, ENCH(30, 30, True)), _e('gold_block', 1, 3, 5), _e('totem_of_undying', 1, 1, 1)]}]}
    return T


def mob_tables():
    """realm mob drops: their material (more with Looting) plus a vanilla extra"""
    def t(mat, lo, hi, extra, ew, xtra_lo=1, xtra_hi=1):
        loot_fn = [{"function": "looting_enchant", "count": {"min": 0, "max": 1}}]
        return {"pools": [
            {"rolls": 1, "entries": [_e(V(mat), lo, hi, 1, loot_fn)]},
            {"rolls": 1, "conditions": [{"condition": "killed_by_player"}],
             "entries": [_e(extra, xtra_lo, xtra_hi, ew), EMPTY(10 - ew)]}]}
    return {
        'shardback': t('shard_carapace', 1, 2, 'amethyst_shard', 6, 1, 3),
        'blinkhound': t('blink_fang', 0, 1, 'ender_pearl', 2),
        'driftray': t('void_silk', 1, 2, 'phantom_membrane', 3),
        'obelith': t('obelith_eye', 1, 1, 'shulker_shell', 2),
        'slagback': t('slag_plate', 1, 2, 'gold_ingot', 5, 1, 3),
        'scorch_skink': t('scorch_gland', 0, 1, 'magma_cream', 4),
        'pyremoth': t('pyre_dust', 1, 2, 'glowstone_dust', 5, 1, 3),
        'ash_shade': t('ash_essence', 1, 2, 'soul_sand', 3, 1, 2),
    }


# ------------------------------------------------------------------------------------------------ block textures
def _px(rows, pal):
    a = np.zeros((16, 16, 4), np.uint8)
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            a[y, x] = pal[ch] + (255,)
    return Image.fromarray(a, 'RGBA')


def _noise(seed):
    r = np.random.RandomState(seed)
    return r.rand(16, 16)


def _shade(base, n, amt=18):
    b = np.array(base, float)[None, None, :]
    return np.clip(b + (n[..., None] - 0.5) * 2 * amt, 0, 255)


def block_textures():
    T = {}
    yy, xx = np.mgrid[0:16, 0:16]
    cx = cy = 7.5
    d = np.hypot(xx - cx, yy - cy)
    # updraft vent: dark voidstone frame, a round grate glowing lilac, a swirl in the middle
    side = _shade((62, 50, 92), _noise(1))
    side[(xx == 0) | (xx == 15) | (yy == 0) | (yy == 15)] = (34, 26, 52)
    side[(yy >= 6) & (yy <= 9) & (xx % 4 != 0)] = (150, 120, 220)
    side[(yy == 7) & (xx % 4 != 0)] = (220, 200, 255)
    T['updraft_vent_side'] = side
    top = _shade((54, 44, 80), _noise(2))
    ring_m = (d > 4.5) & (d < 7.4)
    top[ring_m] = (88, 72, 128)
    slots = (d < 4.6) & ((xx + yy) % 3 != 0)
    top[slots] = (176, 140, 250)
    ang = np.arctan2(yy - cy, xx - cx)
    swirl = (d < 4.6) & (np.sin(ang * 3 + d * 1.2) > 0.55)
    top[swirl] = (240, 228, 255)
    top[(xx == 0) | (xx == 15) | (yy == 0) | (yy == 15)] = (34, 26, 52)
    T['updraft_vent_top'] = top
    # drift crystal: pale cyan-lilac facets
    n = _noise(3)
    facet = ((xx * 2 + yy) // 5 + (yy * 3 - xx) // 7) % 3
    col = np.array([(120, 170, 240), (170, 210, 255), (214, 236, 255)], float)[facet]
    col += (n[..., None] - 0.5) * 20
    col[(xx + yy) % 7 == 0] = (246, 252, 255)
    T['drift_crystal'] = np.clip(col, 0, 255)
    # void lantern: purpur frame, violet-white core with a cross of light
    vl = np.zeros((16, 16, 3), float)
    vl[:] = _shade((150, 100, 180), _noise(4), 12)
    core = (xx >= 3) & (xx <= 12) & (yy >= 3) & (yy <= 12)
    vl[core] = (214, 170, 255)
    vl[core & (d < 4.2)] = (240, 220, 255)
    vl[core & (d < 2.2)] = (255, 250, 255)
    vl[(xx == 0) | (xx == 15) | (yy == 0) | (yy == 15) | (xx == 3) & core | (yy == 3) & core] = (90, 56, 120)
    vl[((xx == 7) | (xx == 8)) & ~core] = (180, 130, 220)
    T['void_lantern'] = vl
    # geyser vent: basalt with a hot cracked core
    gs = _shade((64, 60, 66), _noise(5), 14)
    gs[(xx % 5 == 0)] = (44, 40, 46)
    gs[(yy > 9) & (xx % 5 == 2)] = (214, 90, 20)
    gs[(yy > 12) & (xx % 5 == 2)] = (255, 170, 60)
    gs[(yy == 0) | (yy == 15)] = (36, 32, 38)
    T['geyser_vent_side'] = gs
    gt = _shade((70, 64, 70), _noise(6), 14)
    gt[d < 6.4] = (46, 40, 44)
    cracks = (d < 5.8) & ((np.abs(np.sin(ang * 5)) < 0.22) | (d < 2.2))
    gt[cracks] = (230, 110, 26)
    gt[(d < 1.6)] = (255, 220, 120)
    T['geyser_vent_top'] = gt
    # bridge rune: polished blackstone with a glowing chevron rune
    bs = _shade((40, 34, 42), _noise(7), 8)
    bs[(xx == 0) | (xx == 15) | (yy == 0) | (yy == 15)] = (24, 20, 26)
    T['bridge_rune_side'] = bs.copy()
    rune = ((np.abs(xx - 7.5) + yy * 0.5 > 6) & (np.abs(xx - 7.5) + yy * 0.5 < 8)) | ((d > 5.6) & (d < 6.6))
    bs[rune] = (255, 130, 40)
    bs[rune & (d < 3.8)] = (255, 210, 120)
    T['bridge_rune_top'] = bs
    # ember lantern: basalt cage over an amber core
    el = _shade((255, 170, 70), _noise(8), 16)
    el[d < 3.2] = (255, 236, 170)
    cage = (xx % 5 == 0) | (yy % 5 == 0)
    el[cage] = (58, 52, 56)
    el[cage & ((xx + yy) % 2 == 0)] = (80, 72, 76)
    T['ember_lantern'] = el
    return {k: Image.fromarray(np.dstack([np.clip(v, 0, 255).astype(np.uint8),
                                          np.full((16, 16), 255, np.uint8)]), 'RGBA') for k, v in T.items()}


# ------------------------------------------------------------------------------------------------ structures
class _Ints(list):
    pass


def fast_mcstructure(blocks, size, void=True):
    """nbt.mcstructure, but the two index layers are written as packed int arrays (fast for big tiles)"""
    sx, sy, sz = size
    pal = ['minecraft:air']
    pidx = {'minecraft:air': 0}
    idx = np.full(sx * sy * sz, -1 if void else 0, np.int32)
    for (x, y, z), b in blocks.items():
        if not (0 <= x < sx and 0 <= y < sy and 0 <= z < sz):
            continue
        b = b if ':' in b else f'{NS}:{b}'
        if b not in pidx:
            pidx[b] = len(pal)
            pal.append(b)
        idx[(x * sy + y) * sz + z] = pidx[b]
    f = io.BytesIO()
    wb = lambda fmt, *a: f.write(struct.pack(fmt, *a))

    def name(s):
        e = s.encode()
        wb('<H', len(e))
        f.write(e)

    def tag(t, n):
        wb('<b', t)
        name(n)
    tag(nbt.COMPOUND, '')
    tag(nbt.INT, 'format_version'); wb('<i', 1)
    tag(nbt.LIST, 'size'); wb('<b', nbt.INT); wb('<i', 3); wb('<3i', sx, sy, sz)
    tag(nbt.COMPOUND, 'structure')
    tag(nbt.LIST, 'block_indices'); wb('<b', nbt.LIST); wb('<i', 2)
    n = sx * sy * sz
    wb('<b', nbt.INT); wb('<i', n); f.write(idx.astype('<i4').tobytes())
    wb('<b', nbt.INT); wb('<i', n); f.write(np.full(n, -1, '<i4').tobytes())
    tag(nbt.LIST, 'entities'); wb('<b', nbt.COMPOUND); wb('<i', 0)
    tag(nbt.COMPOUND, 'palette')
    tag(nbt.COMPOUND, 'default')
    tag(nbt.LIST, 'block_palette'); wb('<b', nbt.COMPOUND); wb('<i', len(pal))
    for b in pal:
        nm, inline = nbt.parse_block(b)
        st = {}
        for k, v in inline.items():
            st[k] = nbt.Byte(v) if isinstance(v, bool) else (nbt.Int(v) if isinstance(v, int) else v)
        nbt._w_payload(f, nbt.COMPOUND, {'name': nm, 'states': st, 'version': nbt.Int(nbt.BLOCK_VERSION)})
    tag(nbt.COMPOUND, 'block_position_data'); wb('<b', nbt.END)
    wb('<b', nbt.END)          # default
    wb('<b', nbt.END)          # palette
    wb('<b', nbt.END)          # structure
    tag(nbt.LIST, 'structure_world_origin'); wb('<b', nbt.INT); wb('<i', 3); wb('<3i', 0, 0, 0)
    wb('<b', nbt.END)
    return f.getvalue()


_CACHE = {}


def world():
    if 'S' not in _CACHE:
        import realm3_world
        _CACHE['S'], _CACHE['D'] = realm3_world.build_all()
    return _CACHE['S'], _CACHE['D']


def data_js(S, D):
    sizes = {k: list(v.size) for k, v in S.items()}
    return ("// generated by gen_realm3.py: the Rift's and the Abyss's new lands - tile sizes, the sites (tiles,\n"
            "// landmarks, currents, geysers, bridges), what to put in each tile (chests, folk; world coordinates)\n"
            "// and the bigger scatter isles\n"
            f"export const STRUCTS3 = {json.dumps(sizes, separators=(',', ':'))};\n"
            f"export const SITES3 = {json.dumps(D['sites'], separators=(',', ':'))};\n"
            f"export const META3 = {json.dumps(D['meta'], separators=(',', ':'))};\n"
            f"export const SCATTER3 = {json.dumps(D['scatter'], separators=(',', ':'))};\n")


def write_sim_tops(S, D):
    """for the headless sim (not packaged): per site tile, the world y of the top solid block per column"""
    out = {}
    for realm, sites in D['sites'].items():
        for s in sites:
            for name, o in s['tiles'] + ([[s['id'], None]] if s['id'] in ('rift_arrival', 'abyss_arrival') else []):
                G = S[name]
                if o is None:
                    o = [-24, 56, -24] if name == 'rift_arrival' else [-22, 58, -22]
                cols = {}
                for (x, y, z), b in G.b.items():
                    if b.startswith('minecraft:air') or 'lava' in b or 'water' in b:
                        continue
                    k = f'{x + o[0]},{z + o[2]}'
                    if cols.get(k, -1) < y + o[1]:
                        cols[k] = y + o[1]
                out[name] = cols
    with open(os.path.join(P.ROOT, 'out', 'sim_tops3.json'), 'w') as f:
        json.dump(out, f, separators=(',', ':'))


# ------------------------------------------------------------------------------------------------ lang
def lang():
    L = {}
    for k, v in ITEMS3.items():
        L[f'item.{NS}:{k}.name'] = v
    for k, d in BLOCKS3.items():
        L[f'tile.{NS}:{k}.name'] = d['name']
    return L


def sounds_defs():
    import realm3_sounds
    out = {}
    for ev, (files, vol, maxd, cat) in realm3_sounds.EVENTS.items():
        out[f'{NS}.{ev}'] = {"category": cat, "max_distance": maxd, "min_distance": 4.0,
                              "sounds": [{"name": f"sounds/vorthanax/{f}", "volume": vol} for f in files]}
    return out


def storm_fog():
    near = {"fog_start": 4.0, "fog_end": 44.0, "fog_color": "#5E3A2C", "render_distance_type": "fixed"}
    return {"format_version": "1.16.100", "minecraft:fog_settings": {
        "description": {"identifier": f"{NS}:ash_storm"},
        "distance": {"air": near, "weather": dict(near, fog_end=36.0),
                     "water": {"fog_start": 0.0, "fog_end": 12.0, "fog_color": "#3A2018", "render_distance_type": "fixed"},
                     "lava": {"fog_start": 0.0, "fog_end": 0.6, "fog_color": "#C8501A", "render_distance_type": "fixed"}}}}


def build(BP, RP):
    import realm3_mobs, realm3_fx
    # --- blocks
    tex = block_textures()
    os.makedirs(f'{RP}/textures/blocks/{NS}', exist_ok=True)
    for k, im in tex.items():
        im.save(f'{RP}/textures/blocks/{NS}/{k}.png')
    terrain = {f'{NS}_{k}': f'textures/blocks/{NS}/{k}' for k in tex}
    for k, d in BLOCKS3.items():
        dd = dict(d)
        W(f'{BP}/blocks/{NS}_{k}.json', gen_world.block_json(k, dd))
    bj_path = f'{RP}/blocks.json'
    bj = json.load(open(bj_path)) if os.path.exists(bj_path) else {"format_version": [1, 1, 0]}
    for k, d in BLOCKS3.items():
        bj[f'{NS}:{k}'] = {"sound": d['sound']}
    W(bj_path, bj)
    # --- items, recipes, loot
    for k, v in bp_items().items():
        W(f'{BP}/items/{NS}_{k}.json', v)
    os.makedirs(f'{RP}/textures/items', exist_ok=True)
    itex = {}
    for k in ITEMS3:
        draw(ICONS[k]).save(f'{RP}/textures/items/{NS}_{k}.png')
        itex[f'{NS}_{k}'] = f'textures/items/{NS}_{k}'
    for k, v in recipes().items():
        W(f'{BP}/recipes/{NS}_{k}.json', v)
    for k, v in chest_tables().items():
        W(f'{BP}/loot_tables/{NS}/chests/{k}.json', v)
    for k, v in mob_tables().items():
        W(f'{BP}/loot_tables/{NS}/entities/{k}.json', v)
    # --- structures + data
    S, D = world()
    os.makedirs(f'{BP}/structures/{NS}', exist_ok=True)
    for k, G in S.items():
        with open(f'{BP}/structures/{NS}/{k}.mcstructure', 'wb') as f:
            f.write(fast_mcstructure(G.b, G.size))
    W(f'{BP}/scripts/realm3_data.js', data_js(S, D))
    write_sim_tops(S, D)
    # --- mobs, folk, particles
    L = lang()
    L.update(realm3_mobs.build(BP, RP))
    realm3_fx.build(BP, RP)
    # --- the ash storm's haze (abyss_life.js pushes it on every player in the Abyss while a storm blows)
    W(f'{RP}/fogs/{NS}_ash_storm.json', storm_fog())
    return {'lang': L, 'sounds': sounds_defs(), 'item_textures': itex, 'terrain_textures': terrain}
