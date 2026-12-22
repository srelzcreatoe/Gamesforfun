"""Generate every JSON file of the behavior pack (BP) and resource pack (RP).

Run after build_assets.py (textures/models) and gen_sounds.py (sounds).
All identifiers live in the `spidey:` namespace.
"""
import json
import math
import os
import sys
import uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fx_atlas  # noqa: E402
import mob_anims  # noqa: E402
import particles_v3  # noqa: E402
import player_anims  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
BP = os.path.join(ROOT, 'packs', 'BP')
RP = os.path.join(ROOT, 'packs', 'RP')

VERSION = [3, 0, 0]
VERSION_TEXT = '.'.join(map(str, VERSION))
MIN_ENGINE = [1, 26, 30]
ITEM_FMT = '1.21.60'
ENTITY_FMT = '1.21.60'


def uid(name):
    # v2 uses new pack UUIDs on purpose: worlds that kept a copy of the old 1.x packs in their own
    # folder would otherwise go on loading the old copy, and the update would never show up.
    return str(uuid.uuid5(uuid.NAMESPACE_URL, 'https://example.invalid/spidey-incursion-v2/' + name))


WRITTEN = set()
# folders this script owns completely: a JSON file in them that this run did not write is left over
# from an older version (a removed item, entity...) and is deleted so it can't ship by mistake
OWNED = [('BP', 'items'), ('BP', 'entities'), ('BP', 'recipes'), ('BP', 'loot_tables'), ('BP', 'spawn_rules'),
         ('BP', 'functions'), ('RP', 'attachables'), ('RP', 'entity'), ('RP', 'particles'),
         ('RP', 'animations'), ('RP', 'animation_controllers'), ('RP', 'render_controllers')]


def write(base, rel, data):
    path = os.path.join(base, rel)
    WRITTEN.add(os.path.normpath(path))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        if isinstance(data, str):
            f.write(data)
        else:
            json.dump(data, f, indent=2, ensure_ascii=False)
            f.write('\n')


# ---------------------------------------------------------------- manifests
def manifests():
    desc = ('Unofficial fan-made adventure: web-swinging, the symbiote, 10 suits, 7 sagas from the first bite '
            'to Doomsday and Battleworld. Not affiliated with Marvel, Sony or Mojang.')
    write(BP, 'manifest.json', {
        'format_version': 2,
        'header': {
            'name': f'§l§cSPIDER-MAN §6INCURSION§r §aSecret Wars §7v{VERSION_TEXT} (Behavior)',
            'description': desc,
            'uuid': uid('bp-header'),
            'version': VERSION,
            'min_engine_version': MIN_ENGINE,
        },
        'modules': [
            {'type': 'data', 'uuid': uid('bp-data'), 'version': VERSION},
            {'type': 'script', 'language': 'javascript', 'uuid': uid('bp-script'), 'version': VERSION,
             'entry': 'scripts/main.js'},
        ],
        'dependencies': [
            {'uuid': uid('rp-header'), 'version': VERSION},
            {'module_name': '@minecraft/server', 'version': '2.8.0'},
            {'module_name': '@minecraft/server-ui', 'version': '2.0.0'},
        ],
        'metadata': {'authors': ['Fan-made add-on'], 'license': 'Fan project - free, non-commercial'},
    })
    write(RP, 'manifest.json', {
        'format_version': 2,
        'header': {
            'name': f'§l§cSPIDER-MAN §6INCURSION§r §aSecret Wars §7v{VERSION_TEXT} (Resources)',
            'description': desc,
            'uuid': uid('rp-header'),
            'version': VERSION,
            'min_engine_version': MIN_ENGINE,
        },
        'modules': [{'type': 'resources', 'uuid': uid('rp-resources'), 'version': VERSION}],
        'dependencies': [{'uuid': uid('bp-header'), 'version': VERSION}],
        'metadata': {'authors': ['Fan-made add-on']},
    })


# ---------------------------------------------------------------- items
SUITS = {
    # id: (display, protection head/chest/legs/feet, durability, rarity)
    'homemade': ('Homemade Suit', (1, 3, 2, 1), 220, 'common'),
    'classic': ('Classic Suit', (3, 7, 5, 2), 480, 'uncommon'),
    'bnd': ('Brand New Day Suit', (3, 8, 6, 3), 700, 'rare'),
    # the symbiote is alien: far tougher than any man-made suit (see suits.ts for its perks)
    'black': ('Symbiote Suit', (5, 12, 10, 5), 4000, 'epic'),
    'multiverse': ('Multiverse Suit', (4, 9, 7, 4), 1100, 'epic'),
    'amazing': ('Amazing Suit', (3, 8, 6, 3), 760, 'rare'),
    'antivenom': ('Anti-Venom Suit', (4, 10, 8, 4), 1500, 'epic'),
    'integrated': ('Black & Gold Suit', (4, 10, 8, 4), 1400, 'epic'),
    'doombreaker': ('Doombreaker Suit', (4, 11, 9, 4), 2200, 'epic'),
    'cosmic': ('Cosmic Suit', (5, 11, 9, 5), 2600, 'epic'),
}
PIECES = [
    # piece, slot, enchant slot, word, geometry
    ('mask', 'slot.armor.head', 'armor_head', 'Mask', 'head', 'helmet'),
    ('chest', 'slot.armor.chest', 'armor_torso', 'Top', 'chest', 'chestplate'),
    ('legs', 'slot.armor.legs', 'armor_legs', 'Leggings', 'legs', 'leggings'),
    ('boots', 'slot.armor.feet', 'armor_feet', 'Boots', 'feet', 'boots'),
]
LAYER_VAR = {'mask': 'helmet', 'chest': 'chest', 'legs': 'leg', 'boots': 'boot'}

TEXTURES = {}  # item_texture.json entries


def icon(name, path=None):
    key = 'spidey_' + name
    TEXTURES[key] = {'textures': path or f'textures/spidey/items/{name}'}
    return key


def item(ident, comps, category='items', group=None):
    desc = {'identifier': ident, 'menu_category': {'category': category}}
    if group:
        desc['menu_category']['group'] = group
    return {'format_version': ITEM_FMT, 'minecraft:item': {'description': desc, 'components': comps}}


def items():
    out = {}
    for sid, (name, prot, dur, rarity) in SUITS.items():
        for k, (piece, slot, eslot, word, geo, grp) in enumerate(PIECES):
            ident = f'spidey:{sid}_{piece}'
            out[f'{sid}_{piece}'] = item(ident, {
                'minecraft:icon': icon(f'{sid}_{piece}'),
                'minecraft:display_name': {'value': f'{name} {word}'},
                'minecraft:max_stack_size': 1,
                'minecraft:wearable': {'slot': slot, 'protection': prot[k]},
                'minecraft:durability': {'max_durability': dur},
                'minecraft:enchantable': {'slot': eslot, 'value': 15},
                'minecraft:repairable': {'repair_items': [{'items': ['spidey:web_fluid'], 'repair_amount': dur // 4}]},
                'minecraft:rarity': rarity,
                'minecraft:tags': {'tags': ['spidey:suit', f'spidey:suit_{sid}']},
            }, 'equipment', f'minecraft:itemGroup.name.{grp}')

    def tool(name, display, extra, rarity='common', category='items'):
        c = {'minecraft:icon': icon(name), 'minecraft:display_name': {'value': display}, 'minecraft:rarity': rarity}
        c.update(extra)
        out[name] = item('spidey:' + name, c, category)

    # Holding USE keeps the web attached (like holding the swing trigger); letting go releases.
    hold = {'use_duration': 3600, 'movement_modifier': 1.0}
    tool('web_shooter', 'Web Shooters', {
        'minecraft:max_stack_size': 1,
        'minecraft:durability': {'max_durability': 640},
        'minecraft:repairable': {'repair_items': [{'items': ['spidey:web_fluid'], 'repair_amount': 160}]},
        'minecraft:use_modifiers': hold,
        'minecraft:interact_button': 'Thwip!',
        'minecraft:tags': {'tags': ['spidey:web_tool']},
    }, 'uncommon', 'equipment')
    # ---- ability items: locked in the hotbar by the script, invisible in the hand
    def ability(name, display, button, extra=None, rarity='rare', glint=False, cooldown=None):
        c = {
            'minecraft:max_stack_size': 1,
            'minecraft:interact_button': button,
            'minecraft:tags': {'tags': ['spidey:ability']},
            'minecraft:should_despawn': False,
        }
        if glint:
            c['minecraft:glint'] = True
        if cooldown:
            c['minecraft:cooldown'] = {'category': f'spidey_{name}', 'duration': cooldown}
        c.update(extra or {})
        tool(name, display, c, rarity, 'equipment')

    ability('ab_swing', 'Web Swing', 'Swing!', {'minecraft:use_modifiers': hold}, 'rare')
    ability('ab_swing_organic', 'Web Swing (Organic)', 'Swing!', {'minecraft:use_modifiers': hold}, 'epic', glint=True)
    ability('ab_webs', 'Web Shot', 'Web Shot', rarity='rare', cooldown=0.25)
    ability('ab_webs_organic', 'Web Shot (Organic)', 'Web Shot', rarity='epic', glint=True, cooldown=0.25)
    ability('ab_strike', 'Spider Strike', 'Strike!', rarity='rare', cooldown=0.2)
    ability('ab_gadgets', 'Web Gadgets', 'Web Bomb', rarity='rare', cooldown=0.5)
    ability('ab_sense', 'Spider-Sense', 'Sense', rarity='rare', cooldown=0.5)
    ability('ab_symbiote', 'Symbiote', 'Tendril Lash', rarity='epic', glint=True, cooldown=0.4)
    ability('ab_power', 'Suit Power', 'Suit Power', rarity='epic', glint=True, cooldown=1.0)
    ability('spider_wheel', 'Spider Wheel', 'Open Spider Wheel', rarity='uncommon', cooldown=0.4)
    # the toggle at the end of the hotbar: put the abilities away, or bring them back
    ability('abilities_hide', 'Put Abilities Away', 'Put Away', rarity='uncommon', cooldown=0.3)
    ability('abilities_show', 'Abilities', 'Bring Back', rarity='uncommon', cooldown=0.3)
    tool('web_fluid', 'Web Fluid', {'minecraft:max_stack_size': 64})
    tool('arachnid_hormone', 'Arachnid Hormone', {
        'minecraft:max_stack_size': 16,
        'minecraft:use_animation': 'drink',
        'minecraft:use_modifiers': {'use_duration': 1.6, 'movement_modifier': 0.35},
        'minecraft:food': {'nutrition': 0, 'saturation_modifier': 0, 'can_always_eat': True,
                           'using_converts_to': 'minecraft:glass_bottle'},
    }, 'rare')
    tool('hormone_suppressant', 'Suppressant Serum', {
        'minecraft:max_stack_size': 16,
        'minecraft:use_animation': 'drink',
        'minecraft:use_modifiers': {'use_duration': 1.6, 'movement_modifier': 0.35},
        'minecraft:food': {'nutrition': 0, 'saturation_modifier': 0, 'can_always_eat': True,
                           'using_converts_to': 'minecraft:glass_bottle'},
    }, 'uncommon')
    tool('spider_dna', 'Spider DNA', {'minecraft:max_stack_size': 64}, 'uncommon')
    tool('wheat_cakes', "Aunt's Wheat Cakes", {
        'minecraft:max_stack_size': 16,
        'minecraft:use_animation': 'eat',
        'minecraft:use_modifiers': {'use_duration': 1.2, 'movement_modifier': 0.35},
        'minecraft:food': {'nutrition': 8, 'saturation_modifier': 0.9},
    })
    tool('symbiote_sample', 'Symbiote Sample', {'minecraft:max_stack_size': 64}, 'rare')
    tool('adamantium_claws', 'Adamantium Claws', {
        'minecraft:max_stack_size': 1, 'minecraft:hand_equipped': True, 'minecraft:damage': 9,
        'minecraft:durability': {'max_durability': 2000},
        'minecraft:enchantable': {'slot': 'sword', 'value': 14},
    }, 'epic', 'equipment')
    tool('katana', "Merc's Katana", {
        'minecraft:max_stack_size': 1, 'minecraft:hand_equipped': True, 'minecraft:damage': 8,
        'minecraft:durability': {'max_durability': 1500},
        'minecraft:enchantable': {'slot': 'sword', 'value': 14},
    }, 'epic', 'equipment')
    tool('incursion_shard', 'Incursion Shard', {'minecraft:max_stack_size': 64, 'minecraft:glint': True}, 'epic')
    tool('echo_fragment', 'Echo Fragment', {'minecraft:max_stack_size': 64, 'minecraft:glint': True}, 'rare')
    tool('altered_spider_jar', 'Altered Spider (Jar)', {'minecraft:max_stack_size': 1,
                                                        'minecraft:interact_button': 'Let it bite'}, 'rare')
    # 2.3: suit tokens (Suit Fabricator currency), the Echo Cure and villain tech used in suit recipes
    tool('suit_token', 'Suit Token', {'minecraft:max_stack_size': 64, 'minecraft:glint': True}, 'rare')
    tool('cure_kit', 'Echo Cure', {'minecraft:max_stack_size': 16, 'minecraft:interact_button': 'Cure',
                                   'minecraft:cooldown': {'category': 'spidey_cure', 'duration': 1.0}}, 'epic')
    tool('electro_core', 'Overcharged Core', {'minecraft:max_stack_size': 16, 'minecraft:glint': True}, 'epic')
    tool('goblin_tech', 'Goblin Tech', {'minecraft:max_stack_size': 16}, 'epic')
    tool('doom_alloy', 'Latverian Alloy', {'minecraft:max_stack_size': 64}, 'rare')
    tool('cosmic_shard', 'Cosmic Shard', {'minecraft:max_stack_size': 64, 'minecraft:glint': True}, 'epic')
    tool('sigil_gamma', 'Gamma Sigil', {'minecraft:max_stack_size': 1, 'minecraft:glint': True}, 'epic')
    tool('sigil_time', 'Time Sigil', {'minecraft:max_stack_size': 1, 'minecraft:glint': True}, 'epic')
    tool('sigil_night', 'Night Sigil', {'minecraft:max_stack_size': 1, 'minecraft:glint': True}, 'epic')
    tool('backpack', "Peter's Backpack", {'minecraft:max_stack_size': 16, 'minecraft:interact_button': 'Open'}, 'rare')
    for name, data in out.items():
        write(BP, f'items/{name}.json', data)

    # attachables for suit pieces
    for sid in SUITS:
        for piece, slot, eslot, word, geo, grp in PIECES:
            write(RP, f'attachables/{sid}_{piece}.json', {
                'format_version': '1.10.0',
                'minecraft:attachable': {
                    'description': {
                        'identifier': f'spidey:{sid}_{piece}',
                        'materials': {'default': 'armor', 'enchanted': 'armor_enchanted'},
                        'textures': {'default': f'textures/spidey/suits/{sid}',
                                     'enchanted': 'textures/misc/enchanted_actor_glint'},
                        'geometry': {'default': f'geometry.spidey.suit.{geo}'},
                        'scripts': {'parent_setup': f'variable.{LAYER_VAR[piece]}_layer_visible = 0.0;'},
                        'render_controllers': ['controller.render.armor'],
                    }
                }
            })
    # hand-held gear: 3D models on the real wrists/fists, or nothing at all for ability items
    gear = {
        # third value: what to hide in first person ('both' wrists, the 'left' hand only, or nothing)
        'web_shooter': ('wrist_shooters', 'geometry.spidey.wrist_shooters', 'both'),
        # mechanical web abilities show the shooters on both wrists; everything else shows nothing at all
        'ab_swing': ('wrist_shooters', 'geometry.spidey.wrist_shooters', 'both'),
        'ab_webs': ('wrist_shooters', 'geometry.spidey.wrist_shooters', 'both'),
        'ab_swing_organic': ('empty', 'geometry.spidey.empty', None),
        'ab_webs_organic': ('empty', 'geometry.spidey.empty', None),
        'ab_strike': ('empty', 'geometry.spidey.empty', None),
        'ab_gadgets': ('empty', 'geometry.spidey.empty', None),
        'ab_sense': ('empty', 'geometry.spidey.empty', None),
        'ab_symbiote': ('empty', 'geometry.spidey.empty', None),
        'spider_wheel': ('empty', 'geometry.spidey.empty', None),
        'abilities_hide': ('empty', 'geometry.spidey.empty', None),
        'abilities_show': ('empty', 'geometry.spidey.empty', None),
        'ab_power': ('empty', 'geometry.spidey.empty', None),
        'adamantium_claws': ('claws', 'geometry.spidey.claws', 'left'),
        'katana': ('katana', 'geometry.spidey.katana', None),
    }
    for name, (tex, geom, hide_fp) in gear.items():
        desc = {
            'identifier': f'spidey:{name}',
            'materials': {'default': 'entity_alphatest', 'enchanted': 'entity_alphatest_glint'},
            'textures': {'default': f'textures/spidey/entity/{tex}',
                         'enchanted': 'textures/misc/enchanted_item_glint'},
            'geometry': {'default': geom},
            'render_controllers': ['controller.render.spidey.gear'],
        }
        if hide_fp:
            full = 'animation.spidey.gear.hide_first_person' + ('' if hide_fp == 'both' else '_left')
            desc['animations'] = {'hide_fp': full}
            desc['scripts'] = {'animate': ['hide_fp']}
        write(RP, f'attachables/{name}.json', {'format_version': '1.10.0', 'minecraft:attachable': {'description': desc}})
    write(RP, 'textures/item_texture.json', {
        'resource_pack_name': 'spidey', 'texture_name': 'atlas.items', 'texture_data': TEXTURES})


# ---------------------------------------------------------------- recipes
def shaped(name, pattern, key, result, count=1):
    keys = {k: {'item': v} for k, v in key.items()}
    write(BP, f'recipes/{name}.json', {
        'format_version': '1.20.10',
        'minecraft:recipe_shaped': {
            'description': {'identifier': f'spidey:{name}'},
            'tags': ['crafting_table'],
            'pattern': pattern, 'key': keys,
            'unlock': {'context': 'AlwaysUnlocked'},
            'result': {'item': result, 'count': count},
        }
    })


def shapeless(name, ingredients, result, count=1):
    write(BP, f'recipes/{name}.json', {
        'format_version': '1.20.10',
        'minecraft:recipe_shapeless': {
            'description': {'identifier': f'spidey:{name}'},
            'tags': ['crafting_table'],
            'ingredients': [{'item': i} for i in ingredients],
            'unlock': {'context': 'AlwaysUnlocked'},
            'result': {'item': result, 'count': count},
        }
    })


def recipes():
    mc = 'minecraft:'
    shapeless('web_fluid', [mc + 'slime_ball', mc + 'string', mc + 'string', mc + 'glass_bottle'], 'spidey:web_fluid', 3)
    shaped('web_shooter', ['IRI', 'IWI'], {'I': mc + 'iron_ingot', 'R': mc + 'redstone', 'W': 'spidey:web_fluid'},
           'spidey:web_shooter')
    shapeless('wheat_cakes', [mc + 'wheat', mc + 'wheat', mc + 'wheat', mc + 'egg', mc + 'sugar'], 'spidey:wheat_cakes', 2)
    shapeless('arachnid_hormone', ['spidey:spider_dna', mc + 'fermented_spider_eye', mc + 'glowstone_dust',
                                   mc + 'glass_bottle'], 'spidey:arachnid_hormone')
    shapeless('hormone_suppressant', ['spidey:spider_dna', mc + 'honey_bottle', mc + 'golden_carrot'],
              'spidey:hormone_suppressant')
    # Homemade suit: wool + string
    R, B, S, G, L = mc + 'red_wool', mc + 'blue_wool', mc + 'string', mc + 'glass_pane', mc + 'leather'
    W = 'spidey:web_fluid'
    shaped('homemade_mask', ['RRR', 'RGR'], {'R': R, 'G': G}, 'spidey:homemade_mask')
    shaped('homemade_chest', ['R R', 'RSR', 'RRR'], {'R': R, 'S': S}, 'spidey:homemade_chest')
    shaped('homemade_legs', ['BBB', 'B B', 'B B'], {'B': B}, 'spidey:homemade_legs')
    shaped('homemade_boots', ['L L', 'B B'], {'L': L, 'B': B}, 'spidey:homemade_boots')
    # Classic suit: wool + web fluid + spider eye lenses
    shaped('classic_mask', ['RWR', 'RER'], {'R': R, 'W': W, 'E': mc + 'spider_eye'}, 'spidey:classic_mask')
    shaped('classic_chest', ['R R', 'RWR', 'RBR'], {'R': R, 'W': W, 'B': B}, 'spidey:classic_chest')
    shaped('classic_legs', ['BWB', 'B B', 'R R'], {'R': R, 'W': W, 'B': B}, 'spidey:classic_legs')
    shaped('classic_boots', ['RWR', 'B B'], {'R': R, 'W': W, 'B': B}, 'spidey:classic_boots')
    for piece, *_ in PIECES:
        shaped(f'bnd_{piece}', ['DPD', ' G '], {'D': 'spidey:spider_dna', 'P': f'spidey:classic_{piece}',
                                                'G': mc + 'diamond'}, f'spidey:bnd_{piece}')
        shapeless(f'black_{piece}', [f'spidey:classic_{piece}', 'spidey:symbiote_sample', 'spidey:symbiote_sample'],
                  f'spidey:black_{piece}')
        shapeless(f'multiverse_{piece}', [f'spidey:bnd_{piece}', 'spidey:incursion_shard', 'spidey:echo_fragment',
                                          mc + 'gold_ingot'], f'spidey:multiverse_{piece}')
        shapeless(f'amazing_{piece}', [f'spidey:classic_{piece}', 'spidey:electro_core', mc + 'lapis_lazuli'],
                  f'spidey:amazing_{piece}')
        shapeless(f'antivenom_{piece}', [f'spidey:classic_{piece}', 'spidey:symbiote_sample', 'spidey:cure_kit',
                                         mc + 'white_dye'], f'spidey:antivenom_{piece}')
        shapeless(f'integrated_{piece}', [f'spidey:bnd_{piece}', 'spidey:echo_fragment', 'spidey:goblin_tech',
                                          mc + 'gold_ingot', mc + 'gold_ingot'], f'spidey:integrated_{piece}')
        shapeless(f'doombreaker_{piece}', [f'spidey:bnd_{piece}', 'spidey:doom_alloy', 'spidey:doom_alloy',
                                           'spidey:doom_alloy', mc + 'emerald'], f'spidey:doombreaker_{piece}')
        shapeless(f'cosmic_{piece}', [f'spidey:multiverse_{piece}', 'spidey:cosmic_shard', 'spidey:cosmic_shard',
                                      'spidey:echo_fragment'], f'spidey:cosmic_{piece}')
    # the Echo Cure: DNA, light and a bottle
    shapeless('cure_kit', ['spidey:spider_dna', mc + 'glowstone_dust', mc + 'glass_bottle'], 'spidey:cure_kit')


# ---------------------------------------------------------------- loot
def loot():
    def table(name, pools):
        write(BP, f'loot_tables/spidey/{name}.json', {'pools': pools})

    def entry(item, lo=1, hi=1, weight=1):
        e = {'type': 'item', 'name': item, 'weight': weight}
        if (lo, hi) != (1, 1):
            e['functions'] = [{'function': 'set_count', 'count': {'min': lo, 'max': hi}}]
        return e
    table('altered_spider', [{'rolls': 1, 'entries': [entry('spidey:spider_dna', 1, 2)]},
                             {'rolls': 1, 'entries': [entry('minecraft:string', 0, 2)]}])
    table('symbiote', [{'rolls': 1, 'entries': [entry('spidey:symbiote_sample', 1, 2)]}])
    table('venom', [{'rolls': 1, 'entries': [entry('spidey:symbiote_sample', 3, 5)]},
                    {'rolls': 1, 'entries': [entry('minecraft:diamond', 1, 3)]}])
    table('villain', [{'rolls': 1, 'entries': [entry('spidey:suit_token', 2, 4)]},
                      {'rolls': 1, 'entries': [entry('spidey:spider_dna', 1, 3)]}])
    table('wolverine', [{'rolls': 1, 'entries': [entry('spidey:adamantium_claws')]},
                        {'rolls': 1, 'entries': [entry('minecraft:iron_ingot', 3, 7)]}])
    table('deadpool', [{'rolls': 1, 'entries': [entry('spidey:katana')]},
                       {'rolls': 1, 'entries': [entry('minecraft:gold_ingot', 2, 6)]},
                       {'rolls': 1, 'entries': [entry('minecraft:cooked_chicken', 1, 3)]}])
    table('doombot', [{'rolls': 1, 'entries': [entry('spidey:doom_alloy', 1, 1, 4), entry('minecraft:iron_ingot', 1, 2, 3),
                                               entry('minecraft:redstone', 1, 3, 2), {'type': 'empty', 'weight': 2}]}])
    table('thunder_guard', [{'rolls': 1, 'entries': [entry('spidey:cosmic_shard', 1, 1, 3), entry('minecraft:gold_ingot', 1, 2, 3),
                                                     {'type': 'empty', 'weight': 2}]}])
    table('doom', [{'rolls': 1, 'entries': [entry('spidey:doom_alloy', 6, 9)]}, {'rolls': 1, 'entries': [entry('minecraft:diamond', 2, 4)]}])
    table('baron', [{'rolls': 1, 'entries': [entry('spidey:cosmic_shard', 2, 3)]},
                    {'rolls': 1, 'entries': [entry('spidey:suit_token', 2, 3)]}])
    table('thug', [{'rolls': 1, 'entries': [entry('minecraft:emerald', 1, 1, 2), entry('minecraft:bread', 1, 2, 3),
                                            entry('minecraft:iron_nugget', 2, 5, 3), {'type': 'empty', 'weight': 4}]}])


# ---------------------------------------------------------------- entities (behavior)
def prop_anim():
    return {'spidey:anim': {'type': 'int', 'range': [0, mob_anims.MAX_STATE], 'default': 0, 'client_sync': True}}


def base_entity(ident, comps, props=None, spawnable=True, summonable=True, groups=None, events=None,
                spawn_category=None):
    desc = {'identifier': ident, 'is_spawnable': spawnable, 'is_summonable': summonable}
    if props:
        desc['properties'] = props
    if spawn_category:
        desc['spawn_category'] = spawn_category
    ent = {'description': desc, 'components': comps}
    if groups:
        ent['component_groups'] = groups
    if events:
        ent['events'] = events
    return {'format_version': ENTITY_FMT, 'minecraft:entity': ent}


def target_players(radius=40, must_see=False):
    return {
        'priority': 2, 'reselect_targets': True, 'must_see': must_see, 'within_radius': radius,
        'entity_types': [{'filters': {'test': 'is_family', 'subject': 'other', 'value': 'player'},
                          'max_dist': radius}],
    }


def fighter(ident, family, health, speed, damage, size, extra=None, loot_table=None, boss_name=None,
            kb_res=0.0, follow=48, target_radius=40, despawn=False, fall_immune=True):
    c = {
        'minecraft:type_family': {'family': family},
        'minecraft:health': {'value': health, 'max': health},
        'minecraft:attack': {'damage': damage},
        'minecraft:movement': {'value': speed},
        'minecraft:movement.basic': {},
        'minecraft:navigation.walk': {'can_path_over_water': True, 'avoid_damage_blocks': True, 'can_walk': True,
                                      'can_pass_doors': True, 'can_open_doors': True},
        'minecraft:jump.static': {},
        'minecraft:can_climb': {},
        'minecraft:physics': {},
        'minecraft:pushable': {'is_pushable': True, 'is_pushable_by_piston': True},
        'minecraft:collision_box': {'width': size[0], 'height': size[1]},
        'minecraft:follow_range': {'value': follow, 'max': follow},
        'minecraft:knockback_resistance': {'value': kb_res},
        'minecraft:nameable': {},
        'minecraft:breathable': {'total_supply': 15, 'suffocate_time': 0, 'breathes_air': True, 'breathes_water': True},
        'minecraft:behavior.float': {'priority': 0},
        'minecraft:behavior.hurt_by_target': {'priority': 1},
        'minecraft:behavior.nearest_attackable_target': target_players(target_radius),
        'minecraft:behavior.melee_box_attack': {'priority': 3, 'speed_multiplier': 1.25, 'track_target': True},
        'minecraft:behavior.random_stroll': {'priority': 6, 'speed_multiplier': 0.8},
        'minecraft:behavior.look_at_player': {'priority': 7, 'look_distance': 10},
        'minecraft:behavior.random_look_around': {'priority': 8},
        'minecraft:conditional_bandwidth_optimization': {},
    }
    if fall_immune:
        c['minecraft:damage_sensor'] = {'triggers': [{'cause': 'fall', 'deals_damage': 'no'}]}
    if loot_table:
        c['minecraft:loot'] = {'table': f'loot_tables/spidey/{loot_table}.json'}
    if boss_name:
        c['minecraft:boss'] = {'should_darken_sky': False, 'hud_range': 64, 'name': boss_name}
        c['minecraft:fire_immune'] = {}
    if despawn:
        c['minecraft:despawn'] = {'despawn_from_distance': {}}
    if extra:
        c.update(extra)
    return c


def inanimate(family, size, extra=None):
    c = {
        'minecraft:type_family': {'family': family + ['inanimate', 'spidey_prop']},
        'minecraft:health': {'value': 1000, 'max': 1000},
        'minecraft:collision_box': {'width': size[0], 'height': size[1]},
        'minecraft:physics': {'has_gravity': False, 'has_collision': False},
        'minecraft:pushable': {'is_pushable': False, 'is_pushable_by_piston': False},
        'minecraft:knockback_resistance': {'value': 1.0},
        'minecraft:damage_sensor': {'triggers': [{'cause': 'all', 'deals_damage': 'no'}]},
        'minecraft:fire_immune': {},
        'minecraft:conditional_bandwidth_optimization': {},
    }
    if extra:
        c.update(extra)
    return c


# Things a shot flies straight through: other shots and the add-on's effect entities.
PASS_THROUGH = ['spidey:' + n for n in ('web_ball', 'bullet', 'hench_bullet', 'rocket', 'incursion_rift',
                                        'incursion_planet', 'echo_fragment', 'meteor', 'popup', 'web_line',
                                        'sym_aura', 'spider_drone', 'web_shield', 'aura', 'world_heart')]


def projectile(family, dmg, power, gravity, size=0.25, ignore=()):
    return {
        'minecraft:type_family': {'family': family + ['projectile']},
        'minecraft:collision_box': {'width': size, 'height': size},
        'minecraft:physics': {},
        'minecraft:pushable': {'is_pushable': False, 'is_pushable_by_piston': True},
        'minecraft:projectile': {
            # dmg 0: the script deals the damage (web shots scale with the Web Power stat)
            'on_hit': ({
                'impact_damage': {'damage': {'min': dmg, 'max': dmg}, 'knockback': True, 'destroy_on_hit': True},
                'remove_on_hit': {},
            } if dmg > 0 else {'remove_on_hit': {}}),
            'power': power, 'gravity': gravity, 'inertia': 1.0, 'liquid_inertia': 0.8,
            'anchor': 'eye_height', 'offset': [0, -0.1, 0], 'uncertainty_base': 0, 'uncertainty_multiplier': 0,
            'ignored_entities': PASS_THROUGH + list(ignore),
            # fly like a projectile: no mob drag or mob gravity, only this projectile's own gravity
            'isolated_physics': True,
        },
        'minecraft:conditional_bandwidth_optimization': {},
    }


# Henchmen: one entity, 7 looks (spidey:variant) and 4 difficulty tiers (spidey:tier). The script picks
# both when one spawns and fires spidey:setup_<variant>_<tier>, which adds that pair's stats group and
# the variant's fighting style (melee, rifle or rocket launcher).
HENCH_HP = [24, 26, 22, 34, 22, 28, 64]
HENCH_DMG = [4, 4, 3, 4, 3, 5, 8]
HENCH_SPD = [0.28, 0.29, 0.25, 0.24, 0.25, 0.31, 0.23]
TIER_HP = [1.0, 1.6, 2.4, 3.4]
TIER_DMG = [1.0, 1.35, 1.75, 2.3]
TIER_SPD = [1.0, 1.05, 1.1, 1.18]
RANGED = {2: 'spidey:launcher', 4: 'spidey:rifle'}


def henchman():
    c = fighter('spidey:thug', ['thug', 'spidey_thug', 'monster', 'mob'], 24, 0.28, 4, (0.6, 1.9), loot_table='thug',
                target_radius=24, despawn=True, fall_immune=False,
                extra={'minecraft:experience_reward': {'on_death': 'query.last_hit_by_player ? 6 : 0'}})
    melee = c.pop('minecraft:behavior.melee_box_attack')
    groups = {
        'spidey:melee': {'minecraft:behavior.melee_box_attack': melee},
        'spidey:rifle': {
            'minecraft:shooter': {'def': 'spidey:hench_bullet'},
            'minecraft:behavior.ranged_attack': {'priority': 3, 'attack_interval_min': 1.8, 'attack_interval_max': 2.8,
                                                 'attack_radius': 18, 'burst_shots': 3, 'burst_interval': 0.2,
                                                 'speed_multiplier': 1.0},
        },
        'spidey:launcher': {
            'minecraft:shooter': {'def': 'spidey:rocket'},
            'minecraft:behavior.ranged_attack': {'priority': 3, 'attack_interval_min': 4.0, 'attack_interval_max': 6.0,
                                                 'attack_radius': 22, 'speed_multiplier': 0.9},
        },
        'spidey:brute': {
            'minecraft:collision_box': {'width': 0.9, 'height': 2.5},
            'minecraft:knockback_resistance': {'value': 0.7},
        },
    }
    events = {'minecraft:entity_spawned': {'add': {'component_groups': ['spidey:melee']}}}
    for v in range(7):
        for t in range(1, 5):
            hp = int(round(HENCH_HP[v] * TIER_HP[t - 1]))
            groups[f'spidey:s{v}_{t}'] = {
                'minecraft:health': {'value': hp, 'max': hp},
                'minecraft:attack': {'damage': round(HENCH_DMG[v] * TIER_DMG[t - 1], 1)},
                'minecraft:movement': {'value': round(HENCH_SPD[v] * TIER_SPD[t - 1], 3)},
            }
            add = [f'spidey:s{v}_{t}']
            remove = []
            if v in RANGED:
                add.append(RANGED[v])
                remove.append('spidey:melee')
            if v == 6:
                add.append('spidey:brute')
            ev = {'add': {'component_groups': add}}
            if remove:
                ev['remove'] = {'component_groups': remove}
            events[f'spidey:setup_{v}_{t}'] = ev
    props = dict(prop_anim())
    props['spidey:variant'] = {'type': 'int', 'range': [0, 6], 'default': 0, 'client_sync': True}
    props['spidey:tier'] = {'type': 'int', 'range': [0, 4], 'default': 0, 'client_sync': True}
    return base_entity('spidey:thug', c, props=props, spawn_category='monster', groups=groups, events=events)


def entities():
    E = {}
    E['altered_spider'] = base_entity('spidey:altered_spider', fighter(
        'spidey:altered_spider', ['altered_spider', 'arthropod', 'monster', 'mob'], 6, 0.33, 1, (0.5, 0.35),
        loot_table='altered_spider', target_radius=10, despawn=True, follow=16,
        extra={
            'minecraft:navigation.climb': {'can_path_over_water': True},
            'minecraft:behavior.nearest_attackable_target': target_players(8, True),
            'minecraft:mark_variant': {'value': 0},
            # a glass bottle in hand shows the "Catch it" button (without this, using a bottle on it does nothing)
            'minecraft:interact': {'interactions': [{
                'on_interact': {'filters': {'all_of': [
                    {'test': 'is_family', 'subject': 'other', 'value': 'player'},
                    {'test': 'has_equipment', 'domain': 'hand', 'subject': 'other', 'value': 'glass_bottle'}]},
                    'event': 'spidey:bottled', 'target': 'self'},
                'interact_text': 'action.interact.spidey_jar', 'swing': True}]},
        }), spawn_category='monster')
    del E['altered_spider']['minecraft:entity']['components']['minecraft:navigation.walk']
    E['altered_spider']['minecraft:entity'].setdefault('events', {})['spidey:bottled'] = {}  # the script does the rest

    E['thug'] = henchman()

    # The symbiote must survive until it bonds with you: nothing but a player can hurt it (no water,
    # magma, bubble columns, fire, lava, drowning, suffocation or falls), and it floats.
    E['symbiote'] = base_entity('spidey:symbiote', fighter(
        'spidey:symbiote', ['symbiote', 'monster', 'mob'], 30, 0.24, 2, (0.8, 0.6), loot_table='symbiote',
        target_radius=24, kb_res=0.4,
        extra={'minecraft:experience_reward': {'on_death': '12'},
               'minecraft:fire_immune': {},
               'minecraft:damage_sensor': {'triggers': [
                   {'on_damage': {'filters': {'test': 'is_family', 'subject': 'other', 'value': 'player'}},
                    'deals_damage': 'yes'},
                   {'cause': 'all', 'deals_damage': 'no'}]},
               'minecraft:navigation.walk': {'can_path_over_water': True, 'avoid_water': True, 'avoid_damage_blocks': True,
                                             'can_walk': True, 'can_sink': False},
               'minecraft:breathable': {'total_supply': 15, 'suffocate_time': 0, 'breathes_air': True,
                                        'breathes_water': True, 'breathes_lava': True, 'breathes_solids': True}}))

    E['venom'] = base_entity('spidey:venom', fighter(
        'spidey:venom', ['venom', 'symbiote', 'spidey_boss', 'monster', 'mob'], 500, 0.31, 9, (1.0, 3.0),
        loot_table='venom', boss_name='Venom', kb_res=0.85, follow=64, target_radius=48,
        extra={'minecraft:experience_reward': {'on_death': '120'}}), props=prop_anim())

    boss_sensor = {'triggers': [
        {'cause': 'fall', 'deals_damage': 'no'},
        # the arena brings a guardian back if it falls out: falling into the void never wins the fight
        {'cause': 'void', 'deals_damage': 'no'},
        {'cause': 'suffocation', 'deals_damage': 'no'},
        {'on_damage': {'filters': {'test': 'is_family', 'subject': 'other', 'value': 'spidey_boss'}},
         'deals_damage': 'no'},
    ]}
    E['wolverine'] = base_entity('spidey:wolverine', fighter(
        'spidey:wolverine', ['wolverine', 'spidey_boss', 'monster', 'mob'], 800, 0.37, 10, (0.7, 1.9),
        loot_table='wolverine', boss_name='Wolverine', kb_res=0.85, follow=64, target_radius=48,
        extra={'minecraft:damage_sensor': boss_sensor,
               'minecraft:experience_reward': {'on_death': '300'}}), props=prop_anim())
    E['deadpool'] = base_entity('spidey:deadpool', fighter(
        'spidey:deadpool', ['deadpool', 'spidey_boss', 'monster', 'mob'], 680, 0.36, 9, (0.6, 1.9),
        loot_table='deadpool', boss_name='Deadpool', kb_res=0.75, follow=64, target_radius=48,
        extra={'minecraft:damage_sensor': boss_sensor,
               'minecraft:experience_reward': {'on_death': '250'}}), props=prop_anim())

    # ---- saga 5: villains from three film eras (subdued and cured, see villains.ts) + allied Spider-Men
    villain_props = prop_anim() | {'spidey:phase': {'type': 'int', 'range': [0, 3], 'default': 0, 'client_sync': True}}
    villain_sensor = {'triggers': [
        {'cause': 'fall', 'deals_damage': 'no'},
        {'cause': 'suffocation', 'deals_damage': 'no'},
        {'cause': 'drowning', 'deals_damage': 'no'},
        {'on_damage': {'filters': {'test': 'is_family', 'subject': 'other', 'value': 'spidey_boss'}},
         'deals_damage': 'no'},
        # a subdued villain waits for the cure: nothing hurts it any more, not even an ally
        {'on_damage': {'filters': {'test': 'has_tag', 'subject': 'self', 'value': 'spidey_subdued'}},
         'deals_damage': 'no'},
    ]}
    VILLAINS = {
        # id: (display, health, speed, damage, size, kb_res, xp)
        'doc_ock': ('Doctor Octopus', 520, 0.3, 9, (0.8, 2.0), 0.9, 300),
        'sandman': ('Sandman', 560, 0.28, 10, (0.9, 2.1), 0.95, 300),
        'electro': ('Electro', 460, 0.33, 8, (0.7, 1.9), 0.7, 300),
        'lizard': ('Lizard', 540, 0.36, 10, (0.9, 2.2), 0.85, 300),
        'goblin': ('Green Goblin', 700, 0.34, 10, (0.7, 1.9), 0.85, 450),
    }
    for vid, (vname, hp, spd, dmg, size, kbr, xp) in VILLAINS.items():
        E[vid] = base_entity(f'spidey:{vid}', fighter(
            f'spidey:{vid}', [vid, 'spidey_villain', 'spidey_boss', 'monster', 'mob'], hp, spd, dmg, size,
            loot_table='villain', boss_name=vname, kb_res=kbr, follow=64, target_radius=48,
            extra={'minecraft:damage_sensor': villain_sensor,
                   'minecraft:experience_reward': {'on_death': str(xp)}}), props=villain_props)
        # villains walk and leap; they don't climb walls (a cliff next to a site would strand them)
        E[vid]['minecraft:entity']['components'].pop('minecraft:can_climb', None)
    ally = fighter('spidey:echo_spider', ['echo_spider', 'spidey_ally'], 200, 0.36, 7, (0.6, 1.8), kb_res=0.6,
                   follow=48, target_radius=32, extra={
                       'minecraft:behavior.nearest_attackable_target': {
                           'priority': 2, 'reselect_targets': True, 'within_radius': 32,
                           'entity_types': [{'filters': {'test': 'is_family', 'subject': 'other', 'value': 'monster'},
                                             'max_dist': 32}]},
                       'minecraft:behavior.hurt_by_target': {'priority': 1, 'entity_types': [
                           {'filters': {'test': 'is_family', 'subject': 'other', 'operator': '!=', 'value': 'player'}}]},
                       'minecraft:damage_sensor': {'triggers': [
                           {'on_damage': {'filters': {'test': 'is_family', 'subject': 'other', 'value': 'player'}},
                            'deals_damage': 'no'},
                           {'cause': 'fall', 'deals_damage': 'no'},
                           {'cause': 'suffocation', 'deals_damage': 'no'}]},
                       'minecraft:fire_immune': {},
                   })
    E['echo_spider'] = base_entity('spidey:echo_spider', ally, props=prop_anim() | {
        # 0 and 1: Spider-Men from other worlds. 2 and 3: Wolverine and Deadpool, on your side this time
        'spidey:variant': {'type': 'int', 'range': [0, 3], 'default': 0, 'client_sync': True}})

    # ---- sagas 6 and 7: Doom, his court and Battleworld (scripts: doomsday.ts, battleworld.ts)
    story_sensor = {'triggers': [
        {'cause': 'fall', 'deals_damage': 'no'}, {'cause': 'suffocation', 'deals_damage': 'no'},
        {'cause': 'drowning', 'deals_damage': 'no'}, {'cause': 'void', 'deals_damage': 'no'},
        # a boss whose story isn't over can't be finished off by anyone (Doom at the end of saga 6)
        {'on_damage': {'filters': {'test': 'has_tag', 'subject': 'self', 'value': 'spidey_subdued'}}, 'deals_damage': 'no'},
        {'on_damage': {'filters': {'test': 'is_family', 'subject': 'other', 'value': 'spidey_doom'}}, 'deals_damage': 'no'},
    ]}
    DOOM = {
        # id: (family, display, health, speed, damage, size, kb_res, xp, boss bar)
        'doombot': (['doombot'], None, 44, 0.31, 5, (0.7, 1.95), 0.35, 12),
        'witch': (['witch', 'spidey_boss'], 'Morwenna, Doom\'s Witch', 420, 0.26, 7, (0.8, 2.2), 0.7, 220),
        'doom': (['doom', 'spidey_boss'], 'Doctor Doom', 900, 0.27, 11, (0.8, 2.0), 1.0, 500),
        'god_doom': (['doom', 'spidey_boss'], 'God Emperor Doom', 1300, 0.26, 13, (1.0, 2.5), 1.0, 1200),
        'thunder_guard': (['thunder_guard'], None, 90, 0.3, 8, (0.8, 2.1), 0.6, 25),
        'gamma_baron': (['baron', 'spidey_boss'], 'The Gamma Baron', 560, 0.3, 13, (1.5, 2.9), 0.95, 300),
        'pharaoh': (['baron', 'spidey_boss'], 'The Time Pharaoh', 460, 0.28, 9, (0.8, 2.1), 0.8, 300),
    }
    for did, (fam, dname, hp, spd, dmg, size, kbr, xp) in DOOM.items():
        E[did] = base_entity(f'spidey:{did}', fighter(
            f'spidey:{did}', [*fam, 'spidey_doom', 'monster', 'mob'], hp, spd, dmg, size, boss_name=dname, kb_res=kbr, follow=64,
            target_radius=48, loot_table={'doombot': 'doombot', 'thunder_guard': 'thunder_guard', 'doom': 'doom', 'god_doom': 'doom'}.get(did, 'baron'),
            extra={'minecraft:damage_sensor': story_sensor, 'minecraft:fire_immune': {},
                   'minecraft:experience_reward': {'on_death': str(xp)}}), props=villain_props)
        E[did]['minecraft:entity']['components'].pop('minecraft:can_climb', None)
    # Doombots go for the World Heart as well as for you (saga 6), whichever is closer
    E['doombot']['minecraft:entity']['components']['minecraft:behavior.nearest_attackable_target']['entity_types'].append(
        {'filters': {'test': 'is_family', 'subject': 'other', 'value': 'world_heart'}, 'max_dist': 40})
    E['source'] = base_entity('spidey:source', inanimate(['source'], (0.7, 1.9), {
        'minecraft:physics': {}, 'minecraft:behavior.look_at_player': {'priority': 1, 'look_distance': 12, 'probability': 1.0},
        'minecraft:interact': {'interactions': [{'on_interact': {'filters': {'test': 'is_family', 'subject': 'other', 'value': 'player'}},
                                                 'interact_text': 'action.interact.spidey_source', 'swing': True}]},
    }), props=prop_anim(), spawnable=False)
    E['siphon'] = base_entity('spidey:siphon', inanimate(['siphon', 'mob'], (1.4, 2.6), {
        'minecraft:health': {'value': 120, 'max': 120},
        'minecraft:damage_sensor': {'triggers': [
            {'on_damage': {'filters': {'test': 'bool_property', 'domain': 'spidey:shield'}}, 'deals_damage': 'no'},
            {'on_damage': {'filters': {'test': 'is_family', 'subject': 'other', 'operator': '!=', 'value': 'player'}}, 'deals_damage': 'no'}]},
    }), props={'spidey:shield': {'type': 'bool', 'default': True, 'client_sync': True}}, spawnable=False)
    E['world_heart'] = base_entity('spidey:world_heart', inanimate(['world_heart'], (1.6, 1.8)), spawnable=False)
    E['loom'] = base_entity('spidey:loom', inanimate(['loom'], (1.6, 2.2), {
        'minecraft:interact': {'interactions': [{'on_interact': {'filters': {'test': 'is_family', 'subject': 'other', 'value': 'player'}},
                                                 'interact_text': 'action.interact.spidey_loom', 'swing': True}]},
    }), spawnable=False)

    E['web_ball'] = base_entity('spidey:web_ball', projectile(['web_ball'], 0, 1.0, 0.02),
                                spawnable=False)
    E['bullet'] = base_entity('spidey:bullet', projectile(['bullet'], 6, 3.0, 0.0, 0.15), spawnable=False)
    # henchmen ammo: the script deals the damage, scaled by the shooter's tier
    E['hench_bullet'] = base_entity('spidey:hench_bullet', projectile(['bullet', 'hench_bullet'], 0, 2.6, 0.0, 0.15, ['spidey:thug']),
                                    spawnable=False)
    E['rocket'] = base_entity('spidey:rocket', projectile(['rocket'], 0, 1.05, 0.012, 0.3, ['spidey:thug']), spawnable=False)

    E['incursion_rift'] = base_entity('spidey:incursion_rift', inanimate(['incursion_rift'], (1.6, 3.2)),
                                      spawnable=False)
    core = inanimate(['incursion_core'], (2.0, 3.0), {
        'minecraft:health': {'value': 600, 'max': 600},
        'minecraft:boss': {'should_darken_sky': True, 'hud_range': 64, 'name': 'Incursion Core'},
        'minecraft:damage_sensor': {'triggers': [
            {'on_damage': {'filters': {'test': 'bool_property', 'domain': 'spidey:shield'}}, 'deals_damage': 'no'},
            {'cause': 'fall', 'deals_damage': 'no'},
            {'cause': 'fire', 'deals_damage': 'no'},
            {'cause': 'fire_tick', 'deals_damage': 'no'},
            {'cause': 'lava', 'deals_damage': 'no'},
        ]},
    })
    core['minecraft:type_family'] = {'family': ['incursion_core', 'spidey_boss', 'mob']}
    E['incursion_core'] = base_entity('spidey:incursion_core', core, props={
        'spidey:shield': {'type': 'bool', 'default': True, 'client_sync': True}}, spawnable=False)
    E['incursion_planet'] = base_entity('spidey:incursion_planet', inanimate(['incursion_planet'], (0.5, 0.5)),
                                        spawnable=False)
    E['echo_fragment'] = base_entity('spidey:echo_fragment', inanimate(['echo_fragment'], (0.6, 0.8)),
                                     spawnable=False)
    E['meteor'] = base_entity('spidey:meteor', inanimate(['meteor'], (1.2, 1.2)), spawnable=False)
    # floating damage numbers: an invisible entity that only shows its name tag; it removes itself
    # after 2 seconds even if the script that spawned it is gone
    E['popup'] = base_entity('spidey:popup', inanimate(['popup'], (0.01, 0.01), {
        'minecraft:nameable': {'always_show': True, 'allow_name_tag_renaming': False},
        'minecraft:timer': {'looping': False, 'time': 2, 'time_down_event': {'event': 'spidey:expire'}},
    }), spawnable=False, groups={'expire': {'minecraft:instant_despawn': {}}},
        events={'spidey:expire': {'add': {'component_groups': ['expire']}}})
    # web rope / symbiote tendril / electric zap: a stretched line drawn by the client (see the
    # web_line animation). It sits at one end; dx/dy/dz is the vector to the other end.
    expire_groups = {'expire': {'minecraft:instant_despawn': {}}}
    # the body yaw of the player an attached effect rides on (the model turns itself to it)
    PYAW = {'type': 'float', 'range': [-180.0, 180.0], 'default': 0.0, 'client_sync': True}
    expire_events = {'spidey:expire': {'add': {'component_groups': ['expire']}}}

    def timer(t):
        return {'minecraft:timer': {'looping': False, 'time': t, 'time_down_event': {'event': 'spidey:expire'}}}
    line_props = {f'spidey:{k}': {'type': 'float', 'range': [-128.0, 128.0], 'default': 0.0, 'client_sync': True}
                  for k in ('dx', 'dy', 'dz')}
    line_props['spidey:kind'] = {'type': 'int', 'range': [0, 3], 'default': 0, 'client_sync': True}
    # where an attached line starts on the player's body (see LINE_STARTS in geo.py)
    line_props['spidey:from'] = {'type': 'int', 'range': [0, 6], 'default': 0, 'client_sync': True}
    line_props['spidey:pyaw'] = PYAW
    E['web_line'] = base_entity('spidey:web_line', inanimate(['web_line', 'spidey_fx'], (0.01, 0.01), timer(30)),
                                props=line_props, spawnable=False, groups=expire_groups, events=expire_events)
    # symbiote tendrils (mode 0) or the Symbiote Explosion's spikes (mode 1), worn on the player
    E['sym_aura'] = base_entity('spidey:sym_aura', inanimate(['sym_aura', 'spidey_fx'], (0.01, 0.01), {
        **timer(40), 'minecraft:custom_hit_test': {'hitboxes': [{'width': 0.0, 'height': 0.0, 'pivot': [0, 0, 0]}]}}),
        props={'spidey:mode': {'type': 'int', 'range': [0, 1], 'default': 0, 'client_sync': True}, 'spidey:pyaw': PYAW},
        spawnable=False, groups=expire_groups, events=expire_events)
    drone_props = {f'spidey:{k}': {'type': 'float', 'range': [-1.0, 1.0], 'default': 0.0, 'client_sync': True}
                   for k in ('fx', 'fz')}
    # attached drones circle the player in the model itself; slot spreads them around the circle
    drone_props['spidey:slot'] = {'type': 'int', 'range': [0, 5], 'default': 0, 'client_sync': True}
    drone_props['spidey:mounted'] = {'type': 'bool', 'default': False, 'client_sync': True}
    drone_props['spidey:pyaw'] = PYAW
    E['spider_drone'] = base_entity('spidey:spider_drone', inanimate(['spider_drone', 'spidey_fx'], (0.4, 0.4), timer(45)),
                                    props=drone_props, spawnable=False, groups=expire_groups, events=expire_events)
    E['web_shield'] = base_entity('spidey:web_shield', inanimate(['web_shield', 'spidey_fx'], (0.01, 0.01), timer(40)),
                                  props={'spidey:pyaw': PYAW}, spawnable=False, groups=expire_groups,
                                  events=expire_events)
    # The anchor for every effect that must stay on the player (web shield, symbiote tendrils, web
    # rope, drones). It rides the player like a shoulder parrot (the player's own rideable takes
    # the 'parrot_tame' family), and the effects ride it. Riders are placed on the vehicle by each
    # game client every frame, so they never trail behind the way a teleported entity does.
    # The anchor sits on the player's left shoulder seat (0.4 left, 1.42 up, 0.1 back from the
    # feet) and does not turn with the player, so its riders sit exactly on it; each effect model
    # turns itself to the player's body yaw (spidey:pyaw) and draws itself at the feet (see
    # SHOULDER in geo.py).
    E['aura'] = base_entity('spidey:aura', inanimate(['aura', 'parrot_tame'], (0.01, 0.01), {
        'minecraft:custom_hit_test': {'hitboxes': [{'width': 0.0, 'height': 0.0, 'pivot': [0, 0, 0]}]},
        'minecraft:rideable': {
            'seat_count': 24, 'family_types': ['spidey_fx'], 'pull_in_entities': False,
            'crouching_skip_interact': True, 'interact_text': '',
            'seats': [{'position': [0, 0, 0], 'lock_rider_rotation': 0} for _ in range(24)],
        },
    }), spawnable=False)
    for name, data in E.items():
        write(BP, f'entities/{name}.json', data)
    return E


def spawn_rules():
    def rule(ident, conds, pop='monster'):
        write(BP, f'spawn_rules/{ident.split(":")[1]}.json', {
            'format_version': '1.8.0',
            'minecraft:spawn_rules': {'description': {'identifier': ident, 'population_control': pop},
                                      'conditions': conds}})
    rule('spidey:altered_spider', [{
        'minecraft:spawns_on_surface': {},
        'minecraft:brightness_filter': {'min': 0, 'max': 15, 'adjust_for_weather': False},
        'minecraft:difficulty_filter': {'min': 'easy', 'max': 'hard'},
        'minecraft:weight': {'default': 2},
        'minecraft:herd': {'min_size': 1, 'max_size': 1},
        'minecraft:density_limit': {'surface': 1},
        'minecraft:biome_filter': {'test': 'has_biome_tag', 'value': 'overworld'},
    }])
    rule('spidey:thug', [{
        'minecraft:spawns_on_surface': {},
        'minecraft:brightness_filter': {'min': 0, 'max': 7, 'adjust_for_weather': True},
        'minecraft:difficulty_filter': {'min': 'easy', 'max': 'hard'},
        'minecraft:weight': {'default': 6},
        'minecraft:herd': {'min_size': 1, 'max_size': 3},
        'minecraft:density_limit': {'surface': 3},
        'minecraft:biome_filter': {'test': 'has_biome_tag', 'value': 'monster'},
    }])


# ---------------------------------------------------------------- client entities
def client_entity(ident, tex, geo, anims=None, animate=None, material='entity_alphatest', scale=None,
                  egg=None, rc='controller.render.spidey.default', pre=None):
    d = {
        'identifier': ident,
        'materials': {'default': material},
        'textures': {'default': tex},
        'geometry': {'default': geo},
        'render_controllers': [rc],
    }
    scripts = {}
    if anims:
        d['animations'] = anims
        scripts['animate'] = animate or list(anims.keys())
    if scale:
        scripts['scale'] = str(scale)
    if pre:
        scripts['pre_animation'] = pre
    if scripts:
        d['scripts'] = scripts
    if egg:
        d['spawn_egg'] = {'base_color': egg[0], 'overlay_color': egg[1]}
    return {'format_version': '1.10.0', 'minecraft:client_entity': {'description': d}}


P = "q.property('spidey:anim')"


def anim(bones, loop=True, length=None):
    a = {'loop': loop, 'bones': bones}
    if length:
        a['animation_length'] = length
    return a


def animations():
    A = {}
    A.update(mob_anims.build())
    A['animation.spidey.rocket.fly'] = anim({
        'body': {'rotation': ['-q.target_x_rotation', '-q.target_y_rotation', 'q.life_time * 720']},
    })
    # venom extras
    A['animation.spidey.venom.tendrils'] = anim({
        f'tendril{i}': {'rotation': [f'math.sin(q.life_time * {120 + i * 23} + {i * 60}) * 18',
                                     f'math.cos(q.life_time * {90 + i * 17}) * 14', 0]} for i in range(4)
    } | {f'tendril{i}b': {'rotation': [f'math.sin(q.life_time * {150 + i * 19} + {i * 40}) * 24', 0, 0]}
         for i in range(4)})
    A['animation.spidey.venom.jaw'] = anim({
        'jaw': {'rotation': [f"math.max(variable.attack_time * 60, ({P} == 2) * (25 + math.sin(q.life_time * 1400) * 8))",
                             0, 0]}})
    # ---- saga 5 villains
    T = 'q.life_time'
    ock = {}
    for k in range(4):
        ock[f'arm{k}_0'] = {'rotation': [f'math.sin({T} * {80 + k * 9} + {k * 90}) * 9',
                                         f'math.cos({T} * {60 + k * 7} + {k * 70}) * 11', 0]}
        for sgi in range(1, 4):
            ock[f'arm{k}_{sgi}'] = {'rotation': [f'math.sin({T} * {110 + k * 13} + {k * 50 + sgi * 45}) * 11', 0, 0]}
        ock[f'claw{k}'] = {'rotation': [0, 0, f'math.sin({T} * 160 + {k * 80}) * 25']}
    A['animation.spidey.ock.arms'] = anim(ock)
    A['animation.spidey.ock.slam'] = anim({
        **{f'arm{k}_0': {'rotation': [60, 0, 0]} for k in range(4)},
        **{f'arm{k}_{sgi}': {'rotation': [28, 0, 0]} for k in range(4) for sgi in range(1, 4)},
    })
    A['animation.spidey.ock.reach'] = anim({
        **{f'arm{k}_0': {'rotation': [40, 0, 0]} for k in range(4)},
        **{f'arm{k}_{sgi}': {'rotation': [16, 0, 0]} for k in range(4) for sgi in range(1, 4)},
    })
    A['animation.spidey.ock.throw'] = anim({
        'arm0_0': {'rotation': [55, f'math.sin({T} * 600) * 45', 0]},
        'arm2_0': {'rotation': [70, f'math.sin({T} * 600 + 90) * 45', 0]},
        'arm0_1': {'rotation': [30, 0, 0]}, 'arm2_1': {'rotation': [30, 0, 0]},
    })
    A['animation.spidey.ock.spin'] = anim({f'arm{k}_0': {'rotation': [-10, f'{T} * 720', 0]} for k in range(4)})
    A['animation.spidey.sandman.fists_off'] = anim({'sandFistR': {'scale': 0}, 'sandFistL': {'scale': 0}})
    A['animation.spidey.sandman.swirl_off'] = anim({'sandSwirl': {'scale': 0}})
    A['animation.spidey.sandman.swirl'] = anim({'sandSwirl': {'rotation': [0, f'{T} * 360', 0],
                                                              'scale': f'1 + math.sin({T} * 400) * 0.05'}})
    A['animation.spidey.electro.crackle'] = anim({
        f'bolt{k}': {'scale': [1, f'0.75 + math.abs(math.sin({T} * {900 + k * 131} + {k * 47})) * 0.45', 1]}
        for k in range(7)})
    A['animation.spidey.lizard.tail'] = anim({
        f'tail{k}': {'rotation': [f'math.sin({T} * 90 + {k * 40}) * 6', f'math.sin({T} * 70 + {k * 50}) * {10 + k * 4}', 0]}
        for k in range(4)})
    A['animation.spidey.lizard.whip'] = anim({
        'tail0': {'rotation': [10, f'math.sin({T} * 900) * 70', 0]},
        'tail1': {'rotation': [0, f'math.sin({T} * 900 - 40) * 30', 0]},
        'body': {'rotation': [0, f'math.sin({T} * 900 + 180) * 15', 0]},
    })
    A['animation.spidey.lizard.jaw'] = anim({
        'jaw': {'rotation': [f"math.max(variable.attack_time * 70, ({P} == 2) * (30 + math.sin({T} * 1400) * 6))", 0, 0]}})
    A['animation.spidey.goblin.glider_off'] = anim({'glider': {'scale': 0}})
    A['animation.spidey.goblin.ride'] = anim({
        'rightLeg': {'rotation': [-18, 0, 6]}, 'leftLeg': {'rotation': [16, 0, -6]},
        'body': {'rotation': [8, 0, 0]},
        'rightArm': {'rotation': [f'-20 + math.sin({T} * 120) * 6', 0, 16]},
        'leftArm': {'rotation': [f'-10 + math.sin({T} * 120 + 60) * 6', 0, -16]},
        'glider': {'rotation': [f'math.sin({T} * 140) * 3', 0, f'math.sin({T} * 90) * 4']},
    })
    A['animation.spidey.venom.breathe'] = anim({'jaw': {'rotation': ['4 + math.sin(q.life_time * 90) * 4', 0, 0]}})
    orbit = f'{T} * 60'
    A['animation.spidey.god_doom.halo'] = anim({'halo': {'rotation': [0, 0, f'{T} * 14'], 'scale': f'1.0 + math.sin({T} * 120) * 0.05'}})
    A['animation.spidey.witch.orbs'] = anim({'orbs': {'rotation': [0, f'{T} * 95', 0], 'position': [0, f'math.sin({T} * 130) * 1.5', 0]}})
    A['animation.spidey.source.halo'] = anim({'halo': {'rotation': [f'math.sin({T} * 40) * 6', f'{T} * 30', 0], 'position': [0, f'math.sin({T} * 70) * 1.5', 0]}})
    A['animation.spidey.guard.hold'] = anim({'rightArm': {'rotation': [-10, 0, 4]}, 'rightForearm': {'rotation': [-26, 0, 0]}})
    A['animation.spidey.pharaoh.hold'] = anim({'rightArm': {'rotation': [4, 0, 8]}, 'weapon': {'rotation': [16, 0, 0]}})
    A['animation.spidey.deadpool.sheathed'] = anim({'handBlade': {'scale': 0}})
    A['animation.spidey.siphon.idle'] = anim({
        'beam': {'scale': [f'1.0 + math.sin({T} * 500) * 0.14', 1, f'1.0 + math.sin({T} * 500) * 0.14'], 'rotation': [0, f'{T} * 90', 0]},
        **{f'ring{j}': {'rotation': [f'math.sin({T} * {60 + j * 20}) * 8', f'{T} * {(90 + j * 40) * (1 if j % 2 else -1)}', 0],
                        'position': [0, f'math.sin({T} * 80 + {j * 60}) * 1.5', 0]} for j in range(3)},
        **{f'claw{k}b': {'rotation': [f'math.sin({T} * 70 + {k * 90}) * 3', 0, 0]} for k in range(4)},
    })
    A['animation.spidey.world_heart.idle'] = anim({
        'root': {'position': [0, f'math.sin({T} * 60) * 1.5', 0]},
        'heart': {'rotation': [f'{T} * 20', f'{T} * 34', 0], 'scale': f'1.0 + math.pow(math.max(math.sin({T} * 180), 0.0), 6) * 0.16'},
        'ring0': {'rotation': [0, f'{T} * 70', 0]}, 'ring1': {'rotation': [0, f'{T} * -50', 0]}, 'ring2': {'rotation': [0, f'{T} * 36', 0]},
    })
    A['animation.spidey.loom.idle'] = anim({
        'drop': {'rotation': [f'{T} * 24', f'{T} * 40', 0], 'position': [0, f'math.sin({T} * 90) * 1.2', 0],
                 'scale': [f'1.0 + math.sin({T} * 210) * 0.08', f'1.0 - math.sin({T} * 210) * 0.08', f'1.0 + math.sin({T} * 210) * 0.08']},
        'threads': {'rotation': [0, f'{T} * 30', 0], 'scale': [1, f'0.8 + math.abs(math.sin({T} * 150)) * 0.25', 1]},
    })
    A['animation.spidey.spin'] = anim({'root': {'rotation': [0, 'q.life_time * 90', 0]}})
    A['animation.spidey.spin_slow'] = anim({'root': {'rotation': [0, 'q.life_time * 3', 0]}})
    A['animation.spidey.bob_spin'] = anim({'root': {
        'position': [0, 'math.sin(q.life_time * 120) * 1.5', 0], 'rotation': [0, 'q.life_time * 70', 0]}})
    # the Echo Fragment: the crystal turns and breathes, shards orbit the other way, the halo tilts and spins
    A['animation.spidey.echo.idle'] = anim({
        'root': {'position': [0, 'math.sin(q.life_time * 120) * 1.2', 0]},
        'gem': {'rotation': [0, 'q.life_time * 55', 0],
                'scale': '1 + math.sin(q.life_time * 300) * 0.035'},
        'orbit': {'rotation': [0, 'q.life_time * -130', 0],
                  'position': [0, 'math.sin(q.life_time * 200) * 0.6', 0]},
        'halo': {'rotation': ['math.sin(q.life_time * 50) * 9', 'q.life_time * -40', 'math.cos(q.life_time * 40) * 6']},
    })
    A['animation.spidey.tumble'] = anim({'rock': {'rotation': ['q.life_time * 200', 'q.life_time * 130', 0]}})
    A['animation.spidey.ball_spin'] = anim({'ball': {'rotation': ['q.life_time * 720', 0, 0]}})
    A['animation.spidey.rift.pulse'] = anim({
        'root': {'scale': ['math.min(q.life_time * 1.5, 1)', 'math.min(q.life_time * 1.5, 1)', 1]},
        'tear': {'scale': ['1 + math.sin(q.life_time * 240) * 0.06', '1 + math.cos(q.life_time * 190) * 0.04', 1]},
        'halo': {'scale': ['1.05 + math.sin(q.life_time * 150 + 40) * 0.08', '1.03 + math.cos(q.life_time * 120) * 0.05', 1]},
        'swirl0': {'rotation': [0, 0, 'q.life_time * 70'],
                   'scale': ['1 + math.sin(q.life_time * 200) * 0.04', '1 + math.sin(q.life_time * 200) * 0.04', 1]},
        'swirl1': {'rotation': [0, 0, '-q.life_time * 45']},
        'debris': {'rotation': [0, 0, 'q.life_time * 25'], 'position': [0, 'math.sin(q.life_time * 60) * 0.8', 0]},
    })
    A['animation.spidey.core.spin'] = anim({
        'crystal': {'rotation': [0, 'q.life_time * 40', 0],
                    'scale': ["1 + math.sin(q.life_time * 300) * 0.05", "1 + math.sin(q.life_time * 300) * 0.05",
                              "1 + math.sin(q.life_time * 300) * 0.05"],
                    'position': [0, 'math.sin(q.life_time * 100) * 1.5', 0]},
        'ring': {'rotation': ["15", "-q.life_time * (q.property('spidey:shield') ? 60 : 200)", '0']},
    })
    # ---- player poses played from script (Entity.playAnimation), see tools/player_anims.py
    A.update(player_anims.build())
    # ---- hand-held gear: hide wrist gear in first person (the arm itself is hidden there)
    A['animation.spidey.gear.hide_first_person'] = anim({
        'gearR': {'scale': ['c.is_first_person ? 0.0 : 1.0', 'c.is_first_person ? 0.0 : 1.0', 'c.is_first_person ? 0.0 : 1.0']},
        'gearL': {'scale': ['c.is_first_person ? 0.0 : 1.0', 'c.is_first_person ? 0.0 : 1.0', 'c.is_first_person ? 0.0 : 1.0']},
    })
    # claws: the right-hand claws stay in view in first person, the left (arm not drawn there) hide
    A['animation.spidey.gear.hide_first_person_left'] = anim({
        'gearL': {'scale': ['c.is_first_person ? 0.0 : 1.0', 'c.is_first_person ? 0.0 : 1.0', 'c.is_first_person ? 0.0 : 1.0']},
    })
    # the rope turns like a mob's head (rotation [pitch, yaw, 0] points the model's -Z that way) and
    # stretches along its length; v.pitch / v.yaw / v.len come from the line's pre-animation script
    # attached effects: the align bone turns the model to the player's body yaw (v.py, smoothed)
    ALIGN = {'align': {'rotation': [0, 'v.py - q.body_y_rotation', 0]}}

    def rope_bone(i):
        on = f"q.property('spidey:from') == {i}"
        # rope (free) aims in world space; rope1..6 sit under align, already turned to the player
        return {'rotation': ['v.pitch', 'v.yaw - q.body_y_rotation' if i == 0 else 'v.yaw - v.py', 0],
                'scale': [f'{on} ? v.th : 0.0', f'{on} ? v.th : 0.0', f'{on} ? math.max(v.len, 0.01) : 0.0']}
    A['animation.spidey.web_line.aim'] = anim({**ALIGN, **{('rope' if i == 0 else f'rope{i}'): rope_bone(i)
                                                           for i in range(7)}})
    legs = {f'leg_{s}{k}': {'rotation': [0, 0, f'math.sin(q.life_time * 720.0 + {k * 90}) * 12']}
            for s in 'lr' for k in range(4)}
    # free drones are moved by the script; attached ones circle the player's shoulders in the model
    MNT = "q.property('spidey:mounted')"
    ORB = "(q.life_time * 80.0 + q.property('spidey:slot') * 72.0)"
    A['animation.spidey.drone.fly'] = anim({
        'align': {'rotation': [0, f'{MNT} ? v.py - q.body_y_rotation : 0.0', 0]},
        'root': {'position': [f'{MNT} ? math.sin({ORB}) * 26.0 : 0.0',
                              f'({MNT} ? 34.0 : 0.0) + math.sin(q.life_time * 240.0) * 1.2',
                              f'{MNT} ? math.cos({ORB}) * 26.0 : 0.0'],
                 'rotation': ['math.sin(q.life_time * 200.0) * 4',
                              f'{MNT} ? math.sin(q.life_time * 70.0) * 18.0 : v.yaw - q.body_y_rotation',
                              'math.sin(q.life_time * 160.0) * 6']},
        **legs,
    })
    # symbiote tendrils writhe in waves that run down each one; the spikes punch out and pull back
    import geo as _g
    sym = {}
    grow = 'math.clamp(q.life_time * 5.0, 0.0, 1.0)'
    rage = "q.property('spidey:mode') == 0"
    sym['align'] = ALIGN['align']
    for i, (x, _y, kind) in enumerate(_g.SYM_TENDRILS):
        out = 1 if x < 0 else (-1 if x > 0 else 0)
        bx, by = {1: (38, 42), 0: (-12, 58), 2: (62, 0)}[kind]
        ph = i * 77
        for j in range(len(_g.SYM_SEG)):
            if j == 0:
                rot = [f'{bx} + math.sin(q.life_time * 130.0 + {ph}) * 10.0',
                       f'{by * out} + math.cos(q.life_time * 110.0 + {ph}) * 14.0', 0]
                sym[f't{i}_0'] = {'rotation': rot, 'scale': [f'{rage} ? {grow} : 0.0'] * 3}
            else:
                sym[f't{i}_{j}'] = {'rotation': [
                    f'math.sin(q.life_time * 190.0 + {ph} + {j * 55}) * {10 + j * 3}.0 - 4.0',
                    f'math.cos(q.life_time * 160.0 + {ph} + {j * 48}) * {12 + j * 3}.0', 0]}
    burst = ("math.clamp(q.life_time * 9.0, 0.0, 1.0) * math.clamp((0.75 - q.life_time) * 5.0, 0.0, 1.0)"
             " * (1.0 + math.sin(q.life_time * 2400.0) * 0.04)")
    sym['burst'] = {'rotation': [0, 'q.life_time * 40.0', 0],
                    'scale': [f'{rage} ? 0.0 : {burst}'] * 3}
    A['animation.spidey.sym_aura.move'] = anim(sym)
    A['animation.spidey.sym_aura.drip'] = {'loop': True, 'animation_length': 0.5,
                                           'particle_effects': {'0.0': [{'effect': 'drip', 'locator': 'back'}]}}
    A['animation.spidey.web_shield.spin'] = anim({**ALIGN, 'root': {
        'rotation': [0, 'q.life_time * 50.0', 0],
        'scale': ['math.min(1.0, q.life_time * 5.0)', 'math.min(1.0, q.life_time * 5.0)',
                  'math.min(1.0, q.life_time * 5.0)'],
    }})
    write(RP, 'animations/spidey.animation.json', {'format_version': '1.8.0', 'animations': A})
    return A


def client_entities():
    hum = {n: f'animation.spidey.humanoid.{n}' for n in
           ('look', 'walk', 'idle', 'attack', 'life', 'stance', *mob_anims.STATES.values())}
    BLEND = mob_anims.blend_vars()
    MOVING = mob_anims.SP
    STANCE = {'stance': f'v.w0 * q.has_target * (1.0 - {MOVING})'}

    def hum_animate(dual=False, extra=(), stance=True):
        return ['look', 'life', {'walk': 'v.w0'}, {'idle': 'v.w0'}, *([STANCE] if stance else []),
                {('dual' if dual else 'attack'): 'v.w0'}, *({n: f'v.w{k}'} for k, n in mob_anims.STATES.items()), *extra]

    C = {}
    VAR = "q.property('spidey:variant')"
    th = dict(hum)
    for k in ('walk_legs', 'walk_arms', 'walk_rarm', 'hold_melee', 'hold_launcher', 'hold_shield', 'hold_rifle',
              'hold_raider', 'hold_hammer', 'coat', 'smash', 'aim_launcher'):
        th[k] = f'animation.spidey.thug.{k}'
    one = lambda *vs: '(' + ' || '.join(f'{VAR} == {v}' for v in vs) + ')'
    C['thug'] = client_entity('spidey:thug', 'textures/spidey/entity/thug_v0', 'geometry.spidey.thug_v0', th, [
        'look', 'life',
        {'walk_legs': 'v.w0'}, {'walk_arms': f'v.w0 * {one(0, 1, 5)}'}, {'walk_rarm': f'v.w0 * ({VAR} == 3)'},
        {'idle': f'v.w0 * {one(0, 1, 5)}'}, {'attack': 'v.w0'},
        {'hold_melee': f'v.w0 * {one(0, 1, 3, 5)}'}, {'hold_launcher': f'(v.w0 + v.w3) * ({VAR} == 2)'},
        {'aim_launcher': f'v.w3 * ({VAR} == 2)'},
        {'hold_shield': f'(1.0 - v.w4) * ({VAR} == 3)'}, {'hold_rifle': f'v.w0 * ({VAR} == 4)'},
        {'hold_raider': f'v.w0 * ({VAR} == 5)'}, {'hold_hammer': f'v.w0 * ({VAR} == 6)'},
        {'coat': f'{VAR} == 5'}, {'aim': f'v.w3 * ({VAR} != 2)'}, {'smash': 'v.w5'},
        *({n: f'v.w{k}'} for k, n in mob_anims.STATES.items() if k not in (3, 5, 14, 15, 17, 18, 19, 21, 23)),
    ], egg=('#3b3b46', '#d01d2a'), rc='controller.render.spidey.thug',
        scale=f"{VAR} == 6 ? 1.3 : (q.property('spidey:tier') == 4 ? 1.07 : 1.0)", pre=BLEND, material='entity_emissive')
    C['thug']['minecraft:client_entity']['description']['textures'] = {
        f'v{v}': f'textures/spidey/entity/thug_v{v}' for v in range(7)}
    C['thug']['minecraft:client_entity']['description']['geometry'] = {
        f'v{v}': f'geometry.spidey.thug_v{v}' for v in range(7)}
    w = dict(hum, dual='animation.spidey.humanoid.dual_attack')
    C['wolverine'] = client_entity('spidey:wolverine', 'textures/spidey/entity/wolverine', 'geometry.spidey.wolverine',
                                   w, hum_animate(True), egg=('#f2c21a', '#1d3c8f'), pre=BLEND)
    C['deadpool'] = client_entity('spidey:deadpool', 'textures/spidey/entity/deadpool', 'geometry.spidey.deadpool',
                                  dict(w, sheathed='animation.spidey.deadpool.sheathed'),
                                  hum_animate(True, ({'sheathed': f'!({P} == 9 || {P} == 10 || {P} == 11 || {P} == 12) && variable.attack_time <= 0.0'},)),
                                  egg=('#b3121b', '#111111'), pre=BLEND)
    v = dict(hum, tendrils='animation.spidey.venom.tendrils', jaw='animation.spidey.venom.jaw',
             breathe='animation.spidey.venom.breathe')
    C['venom'] = client_entity('spidey:venom', 'textures/spidey/entity/venom', 'geometry.spidey.venom', v,
                               hum_animate(False, ('tendrils', 'breathe', 'jaw')), scale=1.5,
                               egg=('#0b0b10', '#e8e8f0'), pre=BLEND, material='entity_emissive')
    # ---- saga 5 villains (emissive: glowing eyes, lights and lightning)
    PH = "q.property('spidey:phase')"
    vo = dict(hum, arms='animation.spidey.ock.arms', ock_slam='animation.spidey.ock.slam',
              reach='animation.spidey.ock.reach', ock_throw='animation.spidey.ock.throw', ock_spin='animation.spidey.ock.spin')
    C['doc_ock'] = client_entity('spidey:doc_ock', 'textures/spidey/entity/doc_ock', 'geometry.spidey.doc_ock', vo,
                                 hum_animate(False, ('arms', {'ock_slam': 'v.w5'}, {'reach': 'v.w3'},
                                                     {'ock_throw': 'v.w13'}, {'ock_spin': 'v.w12'})),
                                 material='entity_emissive', scale=1.05, egg=('#3d3b2b', '#7d848c'), pre=BLEND)
    vs = dict(hum, fists_off='animation.spidey.sandman.fists_off', swirl_off='animation.spidey.sandman.swirl_off',
              swirl='animation.spidey.sandman.swirl')
    C['sandman'] = client_entity('spidey:sandman', 'textures/spidey/entity/sandman', 'geometry.spidey.sandman', vs,
                                 hum_animate(False, ({'fists_off': f'!({P} == 5 || {P} == 10 || {P} == 11 || {P} == 13)'},
                                                     {'swirl_off': f'{PH} == 0'}, {'swirl': f'{PH} > 0'})),
                                 material='entity_emissive', scale=f'{PH} == 2 ? 1.9 : 1.12', egg=('#c8a265', '#3d7a3a'), pre=BLEND)
    ve = dict(hum, crackle='animation.spidey.electro.crackle')
    C['electro'] = client_entity('spidey:electro', 'textures/spidey/entity/electro', 'geometry.spidey.electro', ve,
                                 hum_animate(False, ('crackle',)), material='entity_emissive', scale=1.0,
                                 egg=('#1d2c4e', '#ffe04a'), pre=BLEND)
    vl = dict(hum, tail='animation.spidey.lizard.tail', whip='animation.spidey.lizard.whip',
              ljaw='animation.spidey.lizard.jaw')
    C['lizard'] = client_entity('spidey:lizard', 'textures/spidey/entity/lizard', 'geometry.spidey.lizard', vl,
                                hum_animate(False, ({'tail': '1.0 - v.w12'}, {'whip': 'v.w12'}, 'ljaw')),
                                material='entity_emissive', scale=1.2, egg=('#3f7d3a', '#c9c48a'), pre=BLEND)
    vg = dict(hum, glider_off='animation.spidey.goblin.glider_off', ride='animation.spidey.goblin.ride')
    C['goblin'] = client_entity('spidey:goblin', 'textures/spidey/entity/goblin', 'geometry.spidey.goblin', vg,
                                hum_animate(False, ({'glider_off': f'{PH} == 2'}, {'ride': f'{PH} != 2'})),
                                material='entity_emissive', scale=1.05, egg=('#3d6a22', '#4a2660'), pre=BLEND)
    C['echo_spider'] = client_entity('spidey:echo_spider', 'textures/spidey/suits/classic', 'geometry.spidey.echo_spider',
                                     dict(w, sheathed='animation.spidey.deadpool.sheathed'),
                                     hum_animate(True, ({'sheathed': f'{VAR} == 3 && !({P} == 9 || {P} == 10 || {P} == 11 || {P} == 12) && variable.attack_time <= 0.0'},)),
                                     rc='controller.render.spidey.echo_spider', egg=('#a8141b', '#1d4fae'), pre=BLEND)
    ed = C['echo_spider']['minecraft:client_entity']['description']
    ed['textures'] = {'v0': 'textures/spidey/suits/classic', 'v1': 'textures/spidey/suits/amazing',
                      'v2': 'textures/spidey/entity/wolverine', 'v3': 'textures/spidey/entity/deadpool'}
    ed['geometry'] = {'v0': 'geometry.spidey.echo_spider', 'v1': 'geometry.spidey.echo_spider',
                      'v2': 'geometry.spidey.wolverine', 'v3': 'geometry.spidey.deadpool'}
    # ---- sagas 6 and 7
    def court(ident, eggs, scale=1.0, dual=False, cape=True, own=None, own_when=None, stance=False):
        an = dict(w if dual else hum)
        extra = []
        if cape:
            an['cape'] = 'animation.spidey.humanoid.cape'
            extra.append('cape')
        if own:
            an['own'] = f'animation.spidey.{own}'
            extra.append({'own': own_when} if own_when else 'own')
        return client_entity(f'spidey:{ident}', f'textures/spidey/entity/{ident}', f'geometry.spidey.{ident}', an,
                             hum_animate(dual, tuple(extra), stance), material='entity_emissive', scale=scale, egg=eggs, pre=BLEND)
    C['doombot'] = court('doombot', ('#77818a', '#2f6b3a'), cape=False, stance=True)
    C['witch'] = court('witch', ('#4a1f5e', '#d06bff'), own='witch.orbs')
    C['doom'] = court('doom', ('#2f6b3a', '#8e979f'), 1.08)
    C['god_doom'] = court('god_doom', ('#e9e6da', '#7dffb2'), 1.35, own='god_doom.halo')
    C['thunder_guard'] = court('thunder_guard', ('#1c2742', '#8fe4ff'), 1.08, own='guard.hold', own_when='v.w0')
    C['gamma_baron'] = court('gamma_baron', ('#4d9a3a', '#4b2f63'), 1.5, dual=True, cape=False)
    C['pharaoh'] = court('pharaoh', ('#d5a13a', '#1f55b8'), 1.1, own='pharaoh.hold', own_when='v.w0')
    C['source'] = court('source', ('#5c6b4f', '#fff2a8'), cape=False, own='source.halo')
    for prop, sc in (('siphon', 1.5), ('world_heart', 1.4), ('loom', 1.6)):
        C[prop] = client_entity(f'spidey:{prop}', f'textures/spidey/entity/{prop}', f'geometry.spidey.{prop}',
                                {'idle': f'animation.spidey.{prop}.idle'}, material='entity_emissive', scale=sc)
    C['altered_spider'] = client_entity('spidey:altered_spider', 'textures/spidey/entity/altered_spider',
                                        'geometry.spidey.altered_spider',
                                        {k: f'animation.spidey.spider.{k}' for k in ('walk', 'idle', 'strike')},
                                        egg=('#161a2b', '#35e0ff'), scale=0.5, material='entity_emissive')
    C['symbiote'] = client_entity('spidey:symbiote', 'textures/spidey/entity/symbiote', 'geometry.spidey.symbiote',
                                  {'wobble': 'animation.spidey.symbiote.wobble'}, egg=('#050508', '#dcdcea'),
                                  scale=0.85, material='entity_emissive')
    C['web_ball'] = client_entity('spidey:web_ball', 'textures/spidey/entity/web_ball', 'geometry.spidey.web_ball',
                                  {'spin': 'animation.spidey.ball_spin'})
    C['bullet'] = client_entity('spidey:bullet', 'textures/spidey/entity/bullet', 'geometry.spidey.bullet',
                                material='entity_emissive')
    C['hench_bullet'] = client_entity('spidey:hench_bullet', 'textures/spidey/entity/bullet', 'geometry.spidey.bullet',
                                      material='entity_emissive')
    C['rocket'] = client_entity('spidey:rocket', 'textures/spidey/entity/rocket', 'geometry.spidey.rocket',
                                {'fly': 'animation.spidey.rocket.fly'})
    C['incursion_rift'] = client_entity('spidey:incursion_rift', 'textures/spidey/entity/rift', 'geometry.spidey.rift',
                                        {'pulse': 'animation.spidey.rift.pulse'}, material='entity_emissive',
                                        scale=1.6)
    C['incursion_core'] = client_entity('spidey:incursion_core', 'textures/spidey/entity/core', 'geometry.spidey.core',
                                        {'spin': 'animation.spidey.core.spin'}, material='entity_emissive',
                                        scale=1.6)
    C['incursion_planet'] = client_entity('spidey:incursion_planet', 'textures/spidey/entity/planet',
                                          'geometry.spidey.planet', {'spin': 'animation.spidey.spin_slow'},
                                          material='entity_emissive', scale=10)
    C['echo_fragment'] = client_entity('spidey:echo_fragment', 'textures/spidey/entity/echo_fragment',
                                       'geometry.spidey.echo_fragment', {'idle': 'animation.spidey.echo.idle'},
                                       material='entity_emissive', scale=1.0)
    C['meteor'] = client_entity('spidey:meteor', 'textures/spidey/entity/meteor', 'geometry.spidey.meteor',
                                {'tumble': 'animation.spidey.tumble'}, material='entity_emissive', scale=1.5)
    C['popup'] = client_entity('spidey:popup', 'textures/spidey/entity/empty', 'geometry.spidey.empty')
    smooth = lambda var, prop: (f"v.{var} = (v.init ?? 0.0) ? v.{var} + (q.property('spidey:{prop}') - v.{var}) * v.k"
                                f" : q.property('spidey:{prop}');")
    # the player's body yaw, smoothed the short way round (an angle wraps at 180)
    PY = "q.property('spidey:pyaw')"
    pyaw_pre = [f"v.py = (v.pinit ?? 0.0) ? v.py + ({PY} - v.py - 360.0 * math.round(({PY} - v.py) / 360.0))"
                f" * math.clamp(q.delta_time * 24.0, 0.0, 1.0) : {PY};", 'v.pinit = 1.0;']
    C['web_line'] = client_entity('spidey:web_line', 'textures/spidey/entity/web_line_web', 'geometry.spidey.web_line',
                                  {'aim': 'animation.spidey.web_line.aim'}, rc='controller.render.spidey.web_line',
                                  pre=[
                                      *pyaw_pre,
                                      # attached lines follow faster (their start already moves with the player)
                                      "v.k = math.clamp(q.delta_time * (q.property('spidey:from') > 0 ? 30.0 : 16.0), 0.0, 1.0);",
                                      smooth('lx', 'dx'), smooth('ly', 'dy'), smooth('lz', 'dz'),
                                      'v.init = 1.0;',
                                      'v.h = math.sqrt(v.lx * v.lx + v.lz * v.lz);',
                                      'v.len = math.sqrt(v.h * v.h + v.ly * v.ly);',
                                      'v.yaw = math.atan2(-v.lx, v.lz);',
                                      'v.pitch = -math.atan2(v.ly, v.h);',
                                      "v.th = q.property('spidey:kind') == 2 ? 3.0 + math.sin(q.life_time * 600.0) * 0.4"
                                      " : (q.property('spidey:kind') == 3 ? 0.8 : 1.0);",
                                  ])
    C['web_line']['minecraft:client_entity']['description']['textures'] = {
        'web': 'textures/spidey/entity/web_line_web', 'dark': 'textures/spidey/entity/web_line_dark',
        'tendril': 'textures/spidey/entity/web_line_tendril', 'zap': 'textures/spidey/entity/web_line_zap'}
    C['spider_drone'] = client_entity('spidey:spider_drone', 'textures/spidey/entity/spider_drone',
                                      'geometry.spidey.spider_drone', {'fly': 'animation.spidey.drone.fly'},
                                      pre=[*pyaw_pre, 'v.k = math.clamp(q.delta_time * 8.0, 0.0, 1.0);',
                                           smooth('fx', 'fx'), smooth('fz', 'fz'), 'v.init = 1.0;',
                                           'v.yaw = math.atan2(-v.fx, v.fz);'])
    C['web_shield'] = client_entity('spidey:web_shield', 'textures/spidey/entity/web_shield',
                                    'geometry.spidey.web_shield', {'spin': 'animation.spidey.web_shield.spin'},
                                    pre=pyaw_pre)
    C['sym_aura'] = client_entity('spidey:sym_aura', 'textures/spidey/entity/sym_aura', 'geometry.spidey.sym_aura',
                                  {'move': 'animation.spidey.sym_aura.move', 'drip': 'animation.spidey.sym_aura.drip'},
                                  animate=['move', {'drip': "q.property('spidey:mode') == 0"}], material='entity',
                                  pre=pyaw_pre)
    C['sym_aura']['minecraft:client_entity']['description']['particle_effects'] = {'drip': 'spidey:sym_drip'}
    C['aura'] = client_entity('spidey:aura', 'textures/spidey/entity/empty', 'geometry.spidey.empty')
    for name, data in C.items():
        write(RP, f'entity/{name}.entity.json', data)
    write(RP, 'render_controllers/spidey.render_controllers.json', {
        'format_version': '1.8.0',
        'render_controllers': {
            'controller.render.spidey.default': {
                'geometry': 'Geometry.default',
                'materials': [{'*': 'Material.default'}],
                'textures': ['Texture.default'],
            },
            'controller.render.spidey.thug': {
                'arrays': {
                    'textures': {'Array.skins': [f'Texture.v{v}' for v in range(7)]},
                    'geometries': {'Array.geos': [f'Geometry.v{v}' for v in range(7)]},
                },
                'geometry': "Array.geos[math.clamp(q.property('spidey:variant'), 0, 6)]",
                'materials': [{'*': 'Material.default'}],
                'textures': ["Array.skins[math.clamp(q.property('spidey:variant'), 0, 6)]"],
            },
            'controller.render.spidey.echo_spider': {
                'arrays': {'textures': {'Array.skins': [f'Texture.v{v}' for v in range(4)]},
                           'geometries': {'Array.geos': [f'Geometry.v{v}' for v in range(4)]}},
                'geometry': "Array.geos[math.clamp(q.property('spidey:variant'), 0, 3)]",
                'materials': [{'*': 'Material.default'}],
                'textures': ["Array.skins[math.clamp(q.property('spidey:variant'), 0, 3)]"],
            },
            'controller.render.spidey.web_line': {
                'arrays': {'textures': {'Array.kinds': ['Texture.web', 'Texture.dark', 'Texture.tendril',
                                                        'Texture.zap']}},
                'geometry': 'Geometry.default',
                'materials': [{'*': 'Material.default'}],
                'textures': ["Array.kinds[q.property('spidey:kind')]"],
            },
            'controller.render.spidey.gear': {
                'geometry': 'Geometry.default',
                'materials': [{'*': 'variable.is_enchanted ? Material.enchanted : Material.default'}],
                'textures': ['Texture.default', 'Texture.enchanted'],
            },
        }
    })
    return C


# ---------------------------------------------------------------- particles
CELL = fx_atlas.CELL


def uv_cell(name):
    c = CELL[name]
    n = fx_atlas.N
    return {'texture_width': n * 8, 'texture_height': n * 8, 'uv': [(c % 8) * n, (c // 8) * n], 'uv_size': [n, n]}


def particle(ident, comps, material='particles_alpha'):
    write(RP, f'particles/{ident.split(":")[1]}.json', {
        'format_version': '1.10.0',
        'particle_effect': {
            'description': {'identifier': ident,
                            'basic_render_parameters': {'material': material, 'texture': 'textures/spidey/fx'}},
            'components': comps,
        }
    })


def particles():
    once = {'minecraft:emitter_lifetime_once': {'active_time': 0.05}}
    particle('spidey:web_dot', {
        'minecraft:emitter_rate_instant': {'num_particles': 1}, **once,
        'minecraft:emitter_shape_point': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.11},
        'minecraft:particle_appearance_billboard': {'size': [0.045, 0.045], 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('web')},
        'minecraft:particle_appearance_tinting': {'color': [0.97, 0.97, 1.0, 1.0]},
    })
    particle('spidey:wind_dot', {
        'minecraft:emitter_rate_instant': {'num_particles': 1}, **once,
        'minecraft:emitter_shape_point': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.14},
        'minecraft:particle_appearance_billboard': {'size': [0.03, 0.03], 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('glow')},
        'minecraft:particle_appearance_tinting': {'color': [1.0, 1.0, 1.0, '0.6 * (1 - v.particle_age / v.particle_lifetime)']},
    }, 'particles_blend')
    particle('spidey:web_dot_dark', {
        'minecraft:emitter_rate_instant': {'num_particles': 1}, **once,
        'minecraft:emitter_shape_point': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.11},
        'minecraft:particle_appearance_billboard': {'size': [0.05, 0.05], 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('web')},
        'minecraft:particle_appearance_tinting': {'color': [0.12, 0.12, 0.16, 1.0]},
    })
    particle('spidey:web_splat', {
        'minecraft:emitter_rate_instant': {'num_particles': 10}, **once,
        'minecraft:emitter_shape_sphere': {'radius': 0.3, 'direction': 'outwards'},
        'minecraft:particle_initial_speed': 2.5,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, -4, 0], 'linear_drag_coefficient': 3},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.4, 0.8)'},
        'minecraft:particle_appearance_billboard': {
            'size': ['0.18 * (1 - v.particle_age / v.particle_lifetime * 0.5)', '0.18 * (1 - v.particle_age / v.particle_lifetime * 0.5)'],
            'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('splat')},
    })
    particle('spidey:ash', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 30, 'max_particles': 120},
        'minecraft:emitter_lifetime_once': {'active_time': 1.2},
        'minecraft:emitter_shape_box': {'half_dimensions': [14, 8, 14], 'direction': [0, -1, 0]},
        'minecraft:particle_initial_speed': 0.6,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': ['math.sin(v.particle_age * 90) * 0.4', -0.35,
                                                                      'math.cos(v.particle_age * 70) * 0.4']},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 5},
        'minecraft:particle_appearance_billboard': {'size': [0.07, 0.07], 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('ash')},
        'minecraft:particle_appearance_tinting': {'color': [0.55, 0.52, 0.5, 0.9]},
    }, 'particles_blend')
    particle('spidey:ember', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 10, 'max_particles': 40},
        'minecraft:emitter_lifetime_once': {'active_time': 1.2},
        'minecraft:emitter_shape_box': {'half_dimensions': [12, 3, 12], 'direction': [0, 1, 0]},
        'minecraft:particle_initial_speed': 1.2,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': ['math.sin(v.particle_age * 200) * 1.2', 0.5, 0]},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(2, 4)'},
        'minecraft:particle_appearance_billboard': {
            'size': ['0.08 * (1 - v.particle_age / v.particle_lifetime)', '0.08 * (1 - v.particle_age / v.particle_lifetime)'],
            'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('ember')},
        'minecraft:particle_appearance_lighting': {},
    }, 'particles_add')
    particle('spidey:sense', {
        'minecraft:emitter_rate_instant': {'num_particles': 8}, **once,
        'minecraft:emitter_shape_disc': {'radius': 0.55, 'plane_normal': 'y', 'direction': 'outwards',
                                         'offset': [0, 0.35, 0]},
        'minecraft:particle_initial_speed': 0.6,
        'minecraft:particle_motion_dynamic': {'linear_drag_coefficient': 2},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.5},
        'minecraft:particle_appearance_billboard': {
            'size': ['0.12 + math.sin(v.particle_age * 1600) * 0.03', '0.12 + math.sin(v.particle_age * 1600) * 0.03'],
            'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('sense')},
        'minecraft:particle_appearance_tinting': {'color': [1.0, 0.85, 0.3, 1.0]},
    }, 'particles_add')
    particle('spidey:rift_spark', {
        'minecraft:emitter_rate_instant': {'num_particles': 14}, **once,
        'minecraft:emitter_shape_sphere': {'radius': 1.2, 'direction': 'inwards'},
        'minecraft:particle_initial_speed': 1.6,
        'minecraft:particle_motion_dynamic': {'linear_drag_coefficient': 1},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.5, 1.0)'},
        'minecraft:particle_appearance_billboard': {
            'size': ['0.14 * (1 - v.particle_age / v.particle_lifetime)', '0.14 * (1 - v.particle_age / v.particle_lifetime)'],
            'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('rift')},
    }, 'particles_add')
    particle('spidey:goo', {
        'minecraft:emitter_rate_instant': {'num_particles': 6}, **once,
        'minecraft:emitter_shape_sphere': {'radius': 0.5, 'direction': 'outwards'},
        'minecraft:particle_initial_speed': 1.2,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, -6, 0]},
        'minecraft:particle_motion_collision': {'collision_radius': 0.05, 'coefficient_of_restitution': 0,
                                                'collision_drag': 10},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.6, 1.2)'},
        'minecraft:particle_appearance_billboard': {'size': [0.12, 0.12], 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('goo')},
    })
    particle('spidey:glitch', {
        'minecraft:emitter_rate_instant': {'num_particles': 12}, **once,
        'minecraft:emitter_shape_box': {'half_dimensions': [0.4, 0.9, 0.4], 'offset': [0, 0.9, 0],
                                        'direction': 'outwards'},
        'minecraft:particle_initial_speed': 0.4,
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.15, 0.4)'},
        'minecraft:particle_appearance_billboard': {'size': ['math.random(0.06, 0.2)', 'math.random(0.04, 0.1)'],
                                                    'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('glitch')},
    }, 'particles_add')
    particle('spidey:gold', {
        'minecraft:emitter_rate_instant': {'num_particles': 16}, **once,
        'minecraft:emitter_shape_sphere': {'radius': 0.8, 'direction': 'outwards', 'offset': [0, 1, 0]},
        'minecraft:particle_initial_speed': 1.5,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, 0.6, 0], 'linear_drag_coefficient': 2},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.6, 1.2)'},
        'minecraft:particle_appearance_billboard': {
            'size': ['0.12 * (1 - v.particle_age / v.particle_lifetime)', '0.12 * (1 - v.particle_age / v.particle_lifetime)'],
            'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('gold')},
    }, 'particles_add')
    particle('spidey:shockwave', {
        'minecraft:emitter_rate_instant': {'num_particles': 26}, **once,
        'minecraft:emitter_shape_disc': {'radius': 0.4, 'plane_normal': 'y', 'direction': 'outwards',
                                         'offset': [0, 0.1, 0]},
        'minecraft:particle_initial_speed': 7,
        'minecraft:particle_motion_dynamic': {'linear_drag_coefficient': 5},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.5},
        'minecraft:particle_appearance_billboard': {
            'size': ['0.35 * (1 - v.particle_age / v.particle_lifetime)', '0.35 * (1 - v.particle_age / v.particle_lifetime)'],
            'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('glow')},
        'minecraft:particle_appearance_tinting': {'color': [1.0, 0.9, 0.8, 0.8]},
    }, 'particles_add')
    particle('spidey:glow', {
        'minecraft:emitter_rate_instant': {'num_particles': 5}, **once,
        'minecraft:emitter_shape_box': {'half_dimensions': [0.35, 0.8, 0.35], 'direction': [0, 1, 0]},
        'minecraft:particle_initial_speed': 0.5,
        'minecraft:particle_motion_dynamic': {'linear_drag_coefficient': 1.5},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.8},
        'minecraft:particle_appearance_billboard': {
            'size': ['0.2 * (1 - v.particle_age / v.particle_lifetime)', '0.2 * (1 - v.particle_age / v.particle_lifetime)'],
            'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('glow')},
        'minecraft:particle_appearance_tinting': {'color': [0.55, 1.0, 0.55, 0.9]},
    }, 'particles_add')
    particle('spidey:portal_swirl', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 40, 'max_particles': 80},
        'minecraft:emitter_lifetime_once': {'active_time': 1.0},
        'minecraft:emitter_shape_disc': {'radius': 1.6, 'plane_normal': 'z', 'direction': 'inwards'},
        'minecraft:particle_initial_speed': 1.4,
        'minecraft:particle_motion_dynamic': {'linear_drag_coefficient': 0.5},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.9},
        'minecraft:particle_appearance_billboard': {
            'size': ['0.16 * (1 - v.particle_age / v.particle_lifetime)', '0.16 * (1 - v.particle_age / v.particle_lifetime)'],
            'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('rift')},
    }, 'particles_add')

    # ---- v1.1: combat, traversal and cinematic effects
    fade = '1 - v.particle_age / v.particle_lifetime'
    shrink = lambda sz: [f'{sz} * ({fade})', f'{sz} * ({fade})']  # noqa: E731
    particle('spidey:hit_spark', {
        'minecraft:emitter_rate_instant': {'num_particles': 12}, **once,
        'minecraft:emitter_shape_sphere': {'radius': 0.15, 'direction': 'outwards'},
        'minecraft:particle_initial_speed': 'math.random(3, 6)',
        'minecraft:particle_motion_dynamic': {'linear_drag_coefficient': 7},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.15, 0.35)'},
        'minecraft:particle_appearance_billboard': {'size': shrink(0.16), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('rift')},
        'minecraft:particle_appearance_tinting': {'color': [1.0, 0.85, 0.55, 1.0]},
    }, 'particles_add')
    # a bright flash where a heavy hit lands
    particle('spidey:impact_flash', {
        'minecraft:emitter_rate_instant': {'num_particles': 1}, **once,
        'minecraft:emitter_shape_point': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.16},
        'minecraft:particle_appearance_billboard': {
            'size': ['0.35 + v.particle_age / v.particle_lifetime * 0.9', '0.35 + v.particle_age / v.particle_lifetime * 0.9'],
            'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('glow')},
        'minecraft:particle_appearance_tinting': {'color': [1.0, 0.95, 0.8, '1 - v.particle_age / v.particle_lifetime']},
    }, 'particles_add')
    # three parallel claw streaks raking across (Wolverine), a single katana arc (Deadpool)
    def slash(ident, n, color, spread):
        particle(ident, {
            'minecraft:emitter_rate_instant': {'num_particles': n}, **once,
            'minecraft:emitter_shape_point': {'offset': [0, f'(v.particle_random_1 - 0.5) * {spread}', 0],
                                              'direction': ['math.cos(variable.emitter_random_1 * 360)', -0.6,
                                                            'math.sin(variable.emitter_random_1 * 360)']},
            'minecraft:particle_initial_speed': 9,
            'minecraft:particle_motion_dynamic': {'linear_drag_coefficient': 14},
            'minecraft:particle_lifetime_expression': {'max_lifetime': 0.22},
            'minecraft:particle_appearance_billboard': {
                'size': ['0.7 * (1 - v.particle_age / v.particle_lifetime)', 0.05],
                'facing_camera_mode': 'lookat_direction', 'uv': uv_cell('slash')},
            'minecraft:particle_appearance_tinting': {'color': color},
        }, 'particles_add')
    slash('spidey:claw_slash', 3, [0.85, 0.92, 1.0, 1.0], 0.45)
    slash('spidey:katana_slash', 2, [1.0, 0.75, 0.7, 1.0], 0.2)
    particle('spidey:muzzle', {
        'minecraft:emitter_rate_instant': {'num_particles': 5}, **once,
        'minecraft:emitter_shape_sphere': {'radius': 0.05, 'direction': 'outwards'},
        'minecraft:particle_initial_speed': 1.5,
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.08},
        'minecraft:particle_appearance_billboard': {'size': [0.18, 0.18], 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('dot')},
        'minecraft:particle_appearance_tinting': {'color': [1.0, 0.78, 0.3, 1.0]},
    }, 'particles_add')
    particle('spidey:grenade', {
        'minecraft:emitter_rate_instant': {'num_particles': 1}, **once,
        'minecraft:emitter_shape_point': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.07},
        'minecraft:particle_appearance_billboard': {'size': [0.16, 0.16], 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('dot')},
        'minecraft:particle_appearance_tinting': {'color': [0.35, 0.42, 0.22, 1.0]},
    })
    particle('spidey:hit_spark_dark', {
        'minecraft:emitter_rate_instant': {'num_particles': 14}, **once,
        'minecraft:emitter_shape_sphere': {'radius': 0.2, 'direction': 'outwards'},
        'minecraft:particle_initial_speed': 'math.random(3, 7)',
        'minecraft:particle_motion_dynamic': {'linear_drag_coefficient': 6},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.2, 0.45)'},
        'minecraft:particle_appearance_billboard': {'size': shrink(0.22), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('goo')},
    })
    particle('spidey:tendril', {
        'minecraft:emitter_rate_instant': {'num_particles': 40}, **once,
        'minecraft:emitter_shape_disc': {'radius': 0.4, 'plane_normal': 'y', 'direction': 'outwards',
                                         'offset': [0, 1.0, 0]},
        'minecraft:particle_initial_speed': 'math.random(6, 11)',
        'minecraft:particle_motion_dynamic': {'linear_drag_coefficient': 4,
                                              'linear_acceleration': [0, 'math.sin(v.particle_age * 900) * 6', 0]},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.3, 0.55)'},
        'minecraft:particle_appearance_billboard': {'size': shrink(0.2), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('goo')},
    })
    particle('spidey:trail', {
        'minecraft:emitter_rate_instant': {'num_particles': 1}, **once,
        'minecraft:emitter_shape_point': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.45},
        'minecraft:particle_appearance_billboard': {'size': shrink(0.07), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('glow')},
        'minecraft:particle_appearance_tinting': {'color': [1.0, 1.0, 1.0, fade]},
    }, 'particles_blend')
    particle('spidey:sense_mark', {
        'minecraft:emitter_rate_instant': {'num_particles': 1}, **once,
        'minecraft:emitter_shape_point': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.3},
        'minecraft:particle_appearance_billboard': {
            'size': ['0.28 + math.sin(v.particle_age * 1400) * 0.05', '0.28 + math.sin(v.particle_age * 1400) * 0.05'],
            'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('sense')},
        'minecraft:particle_appearance_tinting': {'color': [1.0, 0.25, 0.15, 1.0]},
    }, 'particles_add')
    particle('spidey:sense_danger', {
        'minecraft:emitter_rate_instant': {'num_particles': 12}, **once,
        'minecraft:emitter_shape_disc': {'radius': 0.6, 'plane_normal': 'y', 'direction': 'outwards',
                                         'offset': [0, 0.35, 0]},
        'minecraft:particle_initial_speed': 0.9,
        'minecraft:particle_motion_dynamic': {'linear_drag_coefficient': 2},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.55},
        'minecraft:particle_appearance_billboard': {
            'size': ['0.15 + math.sin(v.particle_age * 1600) * 0.04', '0.15 + math.sin(v.particle_age * 1600) * 0.04'],
            'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('sense')},
        'minecraft:particle_appearance_tinting': {'color': [1.0, 0.2, 0.15, 1.0]},
    }, 'particles_add')
    particle('spidey:web_burst', {
        'minecraft:emitter_rate_instant': {'num_particles': 40}, **once,
        'minecraft:emitter_shape_sphere': {'radius': 0.5, 'direction': 'outwards'},
        'minecraft:particle_initial_speed': 'math.random(4, 8)',
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, -6, 0], 'linear_drag_coefficient': 3},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.5, 1.0)'},
        'minecraft:particle_appearance_billboard': {'size': shrink(0.25), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('splat')},
    })
    particle('spidey:wrap', {
        'minecraft:emitter_rate_instant': {'num_particles': 18}, **once,
        'minecraft:emitter_shape_point': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 1.2},
        'minecraft:particle_motion_parametric': {'relative_position': [
            'math.cos(v.particle_random_1 * 360 + v.particle_age * 500) * 0.55',
            'v.particle_random_2 * 1.8',
            'math.sin(v.particle_random_1 * 360 + v.particle_age * 500) * 0.55']},
        'minecraft:particle_appearance_billboard': {'size': [0.14, 0.14], 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('splat')},
    })
    particle('spidey:dna', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 60, 'max_particles': 120},
        'minecraft:emitter_lifetime_once': {'active_time': 1.6},
        'minecraft:emitter_shape_point': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 1.4},
        'minecraft:particle_motion_parametric': {'relative_position': [
            'math.cos(v.particle_random_1 * 720 + (v.particle_random_2 > 0.5 ? 180 : 0)) * 0.75',
            'v.particle_random_1 * 2.2',
            'math.sin(v.particle_random_1 * 720 + (v.particle_random_2 > 0.5 ? 180 : 0)) * 0.75']},
        'minecraft:particle_appearance_billboard': {'size': shrink(0.12), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('glow')},
        'minecraft:particle_appearance_tinting': {'color': [
            'v.particle_random_2 > 0.5 ? 1.0 : 0.25', '0.2', 'v.particle_random_2 > 0.5 ? 0.25 : 1.0', 1.0]},
    }, 'particles_add')
    # goo running off the symbiote tendrils; it moves with the player (local space)
    particle('spidey:sym_drip', {
        'minecraft:emitter_local_space': {'position': True, 'rotation': True},
        'minecraft:emitter_rate_steady': {'spawn_rate': 14, 'max_particles': 20},
        'minecraft:emitter_lifetime_once': {'active_time': 0.5},
        'minecraft:emitter_shape_box': {'half_dimensions': [0.45, 0.4, 0.25], 'offset': [0, 0, 0.2],
                                        'direction': [0, -1, 0]},
        'minecraft:particle_initial_speed': 0.3,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, -2.5, 0], 'linear_drag_coefficient': 1.5},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.4, 0.7)'},
        'minecraft:particle_appearance_billboard': {
            'size': ['0.07 * (1 - v.particle_age / v.particle_lifetime * 0.6)',
                     '0.1 * (1 - v.particle_age / v.particle_lifetime * 0.6)'],
            'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('goo')},
        'minecraft:particle_appearance_tinting': {'color': [0.16, 0.14, 0.2, 1.0]},
    })
    particle('spidey:goo_spiral', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 80, 'max_particles': 200},
        'minecraft:emitter_lifetime_once': {'active_time': 1.0},
        'minecraft:emitter_shape_point': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.9},
        'minecraft:particle_motion_parametric': {'relative_position': [
            'math.cos(v.particle_random_1 * 360 + v.particle_age * 400) * (1.1 - v.particle_age)',
            'v.particle_random_2 * 2.0',
            'math.sin(v.particle_random_1 * 360 + v.particle_age * 400) * (1.1 - v.particle_age)']},
        'minecraft:particle_appearance_billboard': {'size': [0.16, 0.16], 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('goo')},
    })
    particle('spidey:vortex', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 45, 'max_particles': 90},
        'minecraft:emitter_lifetime_once': {'active_time': 1.0},
        'minecraft:emitter_shape_point': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 1.6},
        'minecraft:particle_motion_parametric': {'relative_position': [
            'math.cos(v.particle_random_1 * 360 + v.particle_age * 260) * 4.2 * (1 - v.particle_age / 1.6)',
            'math.sin(v.particle_random_1 * 360 + v.particle_age * 260) * 5.2 * (1 - v.particle_age / 1.6)',
            '(v.particle_random_2 - 0.5) * 0.6']},
        'minecraft:particle_appearance_billboard': {'size': ['0.08 + 0.18 * (1 - v.particle_age / 1.6)',
                                                             '0.08 + 0.18 * (1 - v.particle_age / 1.6)'],
                                                    'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('rift')},
        'minecraft:particle_appearance_tinting': {'color': [
            'v.particle_random_3 > 0.5 ? 1.0 : 0.55', 'v.particle_random_3 > 0.5 ? 0.55 : 0.35', '1.0', 1.0]},
    }, 'particles_add')
    particle('spidey:rift_debris', {
        'minecraft:emitter_rate_instant': {'num_particles': 8}, **once,
        'minecraft:emitter_shape_sphere': {'radius': 7, 'direction': 'inwards', 'surface_only': True},
        'minecraft:particle_initial_speed': 'math.random(3.5, 5.5)',
        'minecraft:particle_motion_dynamic': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 1.4},
        'minecraft:particle_appearance_billboard': {'size': ['math.random(0.12, 0.3)', 'math.random(0.12, 0.3)'],
                                                    'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('ash')},
        'minecraft:particle_appearance_tinting': {'color': [0.25, 0.2, 0.22, 1.0]},
    })
    particle('spidey:smoke', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 5, 'max_particles': 30},
        'minecraft:emitter_lifetime_once': {'active_time': 1.0},
        'minecraft:emitter_shape_disc': {'radius': 0.8, 'plane_normal': 'y', 'direction': [0, 1, 0]},
        'minecraft:particle_initial_speed': 'math.random(1.2, 2.2)',
        'minecraft:particle_motion_dynamic': {'linear_acceleration': ['math.sin(v.particle_age * 40) * 0.3', 0.2, 0.15]},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(5, 7)'},
        'minecraft:particle_appearance_billboard': {
            'size': ['0.6 + v.particle_age * 0.45', '0.6 + v.particle_age * 0.45'],
            'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('glow')},
        'minecraft:particle_appearance_tinting': {'color': [0.16, 0.13, 0.13, '0.55 * (1 - v.particle_age / v.particle_lifetime)']},
    }, 'particles_blend')
    particle('spidey:meteor_trail', {
        'minecraft:emitter_rate_instant': {'num_particles': 6}, **once,
        'minecraft:emitter_shape_sphere': {'radius': 0.7, 'direction': 'outwards'},
        'minecraft:particle_initial_speed': 0.4,
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(1.0, 1.8)'},
        'minecraft:particle_appearance_billboard': {
            'size': ['0.4 + v.particle_age * 0.9', '0.4 + v.particle_age * 0.9'],
            'facing_camera_mode': 'rotate_xyz', 'uv': uv_cell('glow')},
        'minecraft:particle_appearance_tinting': {'color': [
            'math.lerp(1.0, 0.2, math.min(v.particle_age * 2, 1))', 'math.lerp(0.55, 0.18, math.min(v.particle_age * 2, 1))',
            'math.lerp(0.15, 0.18, math.min(v.particle_age * 2, 1))', '0.8 * (1 - v.particle_age / v.particle_lifetime)']},
    }, 'particles_blend')
    particle('spidey:shockwave_dark', {
        'minecraft:emitter_rate_instant': {'num_particles': 36}, **once,
        'minecraft:emitter_shape_disc': {'radius': 0.5, 'plane_normal': 'y', 'direction': 'outwards',
                                         'offset': [0, 0.2, 0]},
        'minecraft:particle_initial_speed': 11,
        'minecraft:particle_motion_dynamic': {'linear_drag_coefficient': 5},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.6},
        'minecraft:particle_appearance_billboard': {'size': shrink(0.5), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('goo')},
    })
    particle('spidey:focus', {
        'minecraft:emitter_rate_instant': {'num_particles': 6}, **once,
        'minecraft:emitter_shape_box': {'half_dimensions': [0.4, 0.9, 0.4], 'offset': [0, 0.9, 0],
                                        'direction': [0, 1, 0]},
        'minecraft:particle_initial_speed': 0.8,
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.6},
        'minecraft:particle_appearance_billboard': {'size': shrink(0.1), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('gold')},
        'minecraft:particle_appearance_tinting': {'color': [1.0, 0.35, 0.25, 1.0]},
    }, 'particles_add')



def particles_v23():
    """Particles added in 2.3: echoes, the cure, and the crossover villains' attacks."""
    once = {'minecraft:emitter_lifetime_once': {'active_time': 0.05}}
    fade = '(1 - v.particle_age / v.particle_lifetime)'

    def sz(k):
        return [f'{k} * {fade}', f'{k} * {fade}']
    # an uncollected echo: motes rising in a slow column
    particle('spidey:echo_beam', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 14, 'max_particles': 40},
        'minecraft:emitter_lifetime_once': {'active_time': 1.0},
        'minecraft:emitter_shape_disc': {'radius': 0.35, 'plane_normal': 'y', 'offset': [0, 0.6, 0]},
        'minecraft:particle_initial_speed': 0.0,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, 2.2, 0], 'linear_drag_coefficient': 0.6},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(1.6, 2.4)'},
        'minecraft:particle_appearance_billboard': {'size': sz(0.11), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('glow')},
        'minecraft:particle_appearance_tinting': {'color': ['0.45 + math.random(0, 0.3)', 0.85, 1.0, 1.0]},
    }, 'particles_add')
    # collecting an echo: a spiral of cyan and gold light
    particle('spidey:echo_burst', {
        'minecraft:emitter_rate_instant': {'num_particles': 60}, **once,
        'minecraft:emitter_shape_sphere': {'radius': 0.4, 'direction': 'outwards', 'offset': [0, 1.0, 0]},
        'minecraft:particle_initial_speed': 4.0,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, 1.5, 0], 'linear_drag_coefficient': 3.5},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.7, 1.4)'},
        'minecraft:particle_appearance_billboard': {'size': sz(0.16), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('gold')},
        'minecraft:particle_appearance_tinting': {'color': ['math.random(0, 1) > 0.5 ? 1.0 : 0.45', 0.9,
                                                            'math.random(0, 1) > 0.5 ? 0.45 : 1.0', 1.0]},
    }, 'particles_add')
    # the Echo Cure taking hold: a gold spiral rising around the villain
    particle('spidey:cure_swirl', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 40, 'max_particles': 80},
        'minecraft:emitter_lifetime_once': {'active_time': 0.5},
        'minecraft:emitter_shape_point': {'offset': ['math.cos(v.emitter_age * 720) * 1.1', 'v.emitter_age * 4',
                                                     'math.sin(v.emitter_age * 720) * 1.1']},
        'minecraft:particle_initial_speed': 0.2,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, 0.8, 0]},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 1.2},
        'minecraft:particle_appearance_billboard': {'size': sz(0.18), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('glow')},
        'minecraft:particle_appearance_tinting': {'color': [1.0, 0.85, 0.35, 1.0]},
    }, 'particles_add')
    # a villain sent home: a column of light shooting up
    particle('spidey:cure_beam', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 90, 'max_particles': 200},
        'minecraft:emitter_lifetime_once': {'active_time': 0.8},
        'minecraft:emitter_shape_disc': {'radius': 0.7, 'plane_normal': 'y'},
        'minecraft:particle_initial_speed': 0,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, 30, 0]},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 1.0},
        'minecraft:particle_appearance_billboard': {'size': sz(0.3), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('glow')},
        'minecraft:particle_appearance_tinting': {'color': [1.0, 0.95, 0.7, 1.0]},
    }, 'particles_add')
    # sand: a burst of grains
    particle('spidey:sand_burst', {
        'minecraft:emitter_rate_instant': {'num_particles': 40}, **once,
        'minecraft:emitter_shape_sphere': {'radius': 0.6, 'direction': 'outwards', 'offset': [0, 0.8, 0]},
        'minecraft:particle_initial_speed': 5,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, -9, 0], 'linear_drag_coefficient': 2},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.6, 1.2)'},
        'minecraft:particle_appearance_billboard': {'size': sz(0.16), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('ash')},
        'minecraft:particle_appearance_tinting': {'color': ['0.82 + math.random(-0.08, 0.08)', 0.7, 0.45, 1.0]},
    }, 'particles_blend')
    # sand: the storm ring swirling around Sandman
    particle('spidey:sand_storm', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 120, 'max_particles': 260},
        'minecraft:emitter_lifetime_once': {'active_time': 0.5},
        'minecraft:emitter_shape_point': {'offset': ['math.cos(v.emitter_age * 1400 + math.random(0, 360)) * math.random(1.5, 4.5)',
                                                     'math.random(0, 4)',
                                                     'math.sin(v.emitter_age * 1400 + math.random(0, 360)) * math.random(1.5, 4.5)']},
        'minecraft:particle_initial_speed': 0,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, 0.6, 0]},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.9},
        'minecraft:particle_appearance_billboard': {'size': sz(0.22), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('ash')},
        'minecraft:particle_appearance_tinting': {'color': [0.85, 0.72, 0.46, 0.9]},
    }, 'particles_blend')
    # sand: a puff for the travelling sand wave and the burrow trail
    particle('spidey:sand_puff', {
        'minecraft:emitter_rate_instant': {'num_particles': 14}, **once,
        'minecraft:emitter_shape_disc': {'radius': 1.0, 'plane_normal': 'y', 'direction': 'outwards'},
        'minecraft:particle_initial_speed': 1.5,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, 3, 0], 'linear_drag_coefficient': 2},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.5, 0.9)'},
        'minecraft:particle_appearance_billboard': {'size': sz(0.3), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('ash')},
        'minecraft:particle_appearance_tinting': {'color': [0.86, 0.74, 0.5, 0.85]},
    }, 'particles_blend')
    # electricity: crackling sparks
    particle('spidey:electric', {
        'minecraft:emitter_rate_instant': {'num_particles': 24}, **once,
        'minecraft:emitter_shape_sphere': {'radius': 0.5, 'direction': 'outwards', 'offset': [0, 1.0, 0]},
        'minecraft:particle_initial_speed': 6,
        'minecraft:particle_motion_dynamic': {'linear_drag_coefficient': 6},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.15, 0.4)'},
        'minecraft:particle_appearance_billboard': {'size': sz(0.14), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('glow')},
        'minecraft:particle_appearance_tinting': {'color': ['0.5 + math.random(0, 0.5)', 0.9, 1.0, 1.0]},
    }, 'particles_add')
    # a warning ring on the ground where an attack is about to land (red), or an electric field (blue)
    for ident, col in (('spidey:telegraph', [1.0, 0.25, 0.15, 0.95]), ('spidey:electric_ring', [0.4, 0.85, 1.0, 1.0]),
                       ('spidey:goblin_ring', [0.45, 1.0, 0.3, 0.95])):
        particle(ident, {
            'minecraft:emitter_rate_instant': {'num_particles': 36}, **once,
            'minecraft:emitter_shape_disc': {'radius': 'v.r ?? 3', 'plane_normal': 'y', 'surface_only': True,
                                             'offset': [0, 0.15, 0]},
            'minecraft:particle_initial_speed': 0,
            'minecraft:particle_lifetime_expression': {'max_lifetime': 0.45},
            'minecraft:particle_appearance_billboard': {'size': sz(0.22), 'facing_camera_mode': 'rotate_xyz',
                                                        'uv': uv_cell('glow')},
            'minecraft:particle_appearance_tinting': {'color': col},
        }, 'particles_add')
    # a pumpkin bomb going off
    particle('spidey:pumpkin_flash', {
        'minecraft:emitter_rate_instant': {'num_particles': 50}, **once,
        'minecraft:emitter_shape_sphere': {'radius': 0.5, 'direction': 'outwards'},
        'minecraft:particle_initial_speed': 7,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, -3, 0], 'linear_drag_coefficient': 4},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.4, 0.9)'},
        'minecraft:particle_appearance_billboard': {'size': sz(0.3), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('ember')},
        'minecraft:particle_appearance_tinting': {'color': [1.0, '0.45 + math.random(0, 0.35)', 0.1, 1.0]},
    }, 'particles_add')
    # the Goblin's glider exhaust and his pumpkin bombs in flight
    particle('spidey:goblin_jet', {
        'minecraft:emitter_rate_instant': {'num_particles': 3}, **once,
        'minecraft:emitter_shape_point': {},
        'minecraft:particle_initial_speed': 0.4,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, -1, 0]},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.25, 0.45)'},
        'minecraft:particle_appearance_billboard': {'size': sz(0.2), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('glow')},
        'minecraft:particle_appearance_tinting': {'color': ['math.random(0, 1) > 0.5 ? 0.5 : 1.0', 1.0, 0.3, 1.0]},
    }, 'particles_add')
    particle('spidey:pumpkin', {
        'minecraft:emitter_rate_instant': {'num_particles': 1}, **once,
        'minecraft:emitter_shape_point': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.12},
        'minecraft:particle_appearance_billboard': {'size': [0.28, 0.28], 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('glow')},
        'minecraft:particle_appearance_tinting': {'color': [1.0, 0.55, 0.08, 1.0]},
    }, 'particles_add')
    # razor bats: small dark wings with a glint, moved by the script
    particle('spidey:razor_bat', {
        'minecraft:emitter_rate_instant': {'num_particles': 1}, **once,
        'minecraft:emitter_shape_point': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.12},
        'minecraft:particle_appearance_billboard': {'size': [0.26, 0.16], 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('slash')},
        'minecraft:particle_appearance_tinting': {'color': [0.75, 0.55, 0.2, 1.0]},
    }, 'particles_blend')
    # the fusion reactor Doctor Octopus builds in his second phase: a small sun
    particle('spidey:reactor', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 40, 'max_particles': 60},
        'minecraft:emitter_lifetime_once': {'active_time': 0.5},
        'minecraft:emitter_shape_sphere': {'radius': 0.9, 'direction': 'outwards'},
        'minecraft:particle_initial_speed': 0.3,
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.6},
        'minecraft:particle_appearance_billboard': {'size': sz(0.55), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('glow')},
        'minecraft:particle_appearance_tinting': {'color': [1.0, '0.7 + math.random(0, 0.25)', 0.3, 1.0]},
    }, 'particles_add')
    # the Lizard: green slime and a regeneration glow
    particle('spidey:lizard_goo', {
        'minecraft:emitter_rate_instant': {'num_particles': 12}, **once,
        'minecraft:emitter_shape_sphere': {'radius': 0.5, 'direction': 'outwards', 'offset': [0, 1.2, 0]},
        'minecraft:particle_initial_speed': 2,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, -6, 0]},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.4, 0.8)'},
        'minecraft:particle_appearance_billboard': {'size': sz(0.16), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('goo')},
        'minecraft:particle_appearance_tinting': {'color': [0.35, 0.8, 0.25, 1.0]},
    }, 'particles_blend')
    # the echo Spider-Men arriving from their universes
    particle('spidey:echo_arrive', {
        'minecraft:emitter_rate_instant': {'num_particles': 40}, **once,
        'minecraft:emitter_shape_box': {'half_dimensions': [0.4, 1.0, 0.4], 'offset': [0, 1, 0], 'direction': 'outwards'},
        'minecraft:particle_initial_speed': 2.5,
        'minecraft:particle_motion_dynamic': {'linear_drag_coefficient': 3},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.5, 1.0)'},
        'minecraft:particle_appearance_billboard': {'size': sz(0.14), 'facing_camera_mode': 'rotate_xyz',
                                                    'uv': uv_cell('glitch')},
        'minecraft:particle_appearance_tinting': {'color': ['math.random(0, 1) > 0.5 ? 1.0 : 0.4', 0.75, 1.0, 1.0]},
    }, 'particles_add')


# ---------------------------------------------------------------- sounds, fog, lang
SOUNDS = {
    'thwip': ('player', 0.8), 'swing': ('player', 0.7), 'zip': ('player', 0.8), 'sense': ('player', 0.6),
    'bite': ('hostile', 1.0), 'hormone': ('player', 0.8), 'symbiote': ('hostile', 0.9), 'bond': ('player', 1.0),
    'rift': ('ambient', 1.0), 'rumble': ('ambient', 1.0), 'snikt': ('hostile', 1.0), 'slash': ('hostile', 0.8),
    'gunshot': ('hostile', 0.8), 'teleport': ('hostile', 0.9), 'roar': ('hostile', 1.0), 'core_hum': ('ambient', 0.7),
    'ui_open': ('ui', 0.5), 'chapter': ('ui', 0.8),
    'punch': ('player', 0.8), 'kick_hit': ('player', 0.9), 'whoosh': ('player', 0.6), 'combo': ('player', 0.5),
    'heavy_impact': ('player', 1.0), 'web_bomb': ('player', 0.9), 'blossom': ('player', 0.8),
    'tendril': ('player', 0.9), 'surge': ('player', 1.0), 'glide': ('player', 0.4), 'heartbeat': ('player', 1.0),
    'levelup': ('ui', 0.7), 'dodge': ('player', 0.7), 'wrap': ('player', 0.7),
    'zap': ('player', 0.8), 'drone': ('neutral', 0.6),
    'echo': ('ui', 0.9), 'cure': ('player', 1.0), 'servo': ('hostile', 0.8), 'sand': ('hostile', 1.0),
    'hiss': ('hostile', 0.9), 'cackle': ('hostile', 1.0), 'glider_jet': ('hostile', 1.0), 'thunder': ('hostile', 1.0),
    'shatter': ('hostile', 0.9), 'electric_hum': ('hostile', 0.8), 'stinger': ('ui', 0.9), 'cine_whoosh': ('ui', 0.7),
    'force': ('hostile', 0.9), 'beam': ('hostile', 1.0), 'nova': ('player', 1.0), 'doom_step': ('hostile', 0.7), 'doom_hit': ('ui', 0.9),
    'horn': ('ambient', 1.0), 'loom': ('ambient', 0.9), 'shield_break': ('hostile', 1.0), 'cine_hit': ('ui', 0.9), 'cine_rise': ('ui', 0.7),
}
MUSIC = {'theme': 0.55, 'symbiote': 0.6, 'incursion': 0.65, 'boss': 0.55, 'rooftops': 0.55, 'doomsday': 0.6, 'doom': 0.55,
         'battleworld': 0.6, 'farewell': 0.6}


def takes(name):
    """Every recorded take of a sound (thwip, thwip_2, thwip_3...): the game picks one at random."""
    have = [name]
    while os.path.exists(os.path.join(RP, 'sounds', 'spidey', f'{name}_{len(have) + 1}.ogg')):
        have.append(f'{name}_{len(have) + 1}')
    return have


def sounds():
    defs = {}
    for k, (cat, vol) in SOUNDS.items():
        defs[f'spidey.{k}'] = {'category': cat, 'max_distance': 48.0,
                               'sounds': [{'name': f'sounds/spidey/{f}', 'volume': vol} for f in takes(k)]}
    for k, vol in MUSIC.items():
        defs[f'spidey.music.{k}'] = {'category': 'music', 'sounds': [
            {'name': f'sounds/spidey/music/{k}', 'stream': True, 'volume': vol}]}
    defs['spidey.music.victory'] = {'category': 'music', 'sounds': [
        {'name': 'sounds/spidey/music/victory', 'stream': True, 'volume': 0.8}]}
    write(RP, 'sounds/sound_definitions.json', {'format_version': '1.20.20', 'sound_definitions': defs})


def fog():
    write(RP, 'fogs/incursion_fog.json', {
        'format_version': '1.16.100',
        'minecraft:fog_settings': {
            'description': {'identifier': 'spidey:incursion_fog'},
            'distance': {
                # a burnt orange-crimson haze: the light of the other Earth through the smoke
                'air': {'fog_start': 22, 'fog_end': 135, 'fog_color': '#5c2216', 'render_distance_type': 'fixed'},
                'weather': {'fog_start': 14, 'fog_end': 95, 'fog_color': '#43160f', 'render_distance_type': 'fixed'},
                'water': {'fog_start': 0, 'fog_end': 18, 'fog_color': '#2a0f22', 'render_distance_type': 'fixed'},
            }
        }
    })


def battle_fog():
    # Battleworld: a pale green dusk, clear enough to see the citadel from every domain
    write(RP, 'fogs/battle_fog.json', {
        'format_version': '1.16.100',
        'minecraft:fog_settings': {
            'description': {'identifier': 'spidey:battle_fog'},
            'distance': {
                'air': {'fog_start': 48, 'fog_end': 190, 'fog_color': '#3f4f45', 'render_distance_type': 'fixed'},
                'weather': {'fog_start': 30, 'fog_end': 130, 'fog_color': '#2e3b35', 'render_distance_type': 'fixed'},
                'water': {'fog_start': 0, 'fog_end': 18, 'fog_color': '#12301f', 'render_distance_type': 'fixed'},
            }
        }
    })


def lang(E):
    names = {
        'altered_spider': 'Altered Spider', 'thug': 'Henchman', 'hench_bullet': 'Bullet', 'rocket': 'Rocket', 'symbiote': 'Symbiote', 'venom': 'Venom',
        'wolverine': 'Wolverine', 'deadpool': 'Deadpool', 'web_ball': 'Web Ball', 'bullet': 'Bullet',
        'incursion_rift': 'Incursion Rift', 'incursion_core': 'Incursion Core', 'incursion_planet': 'Colliding Earth',
        'echo_fragment': 'Echo Fragment', 'meteor': 'Meteor', 'popup': 'Damage', 'web_line': 'Web Line',
        'sym_aura': 'Symbiote', 'aura': 'Effect Anchor',
        'spider_drone': 'Spider-Drone', 'web_shield': 'Web Shield',
        'doc_ock': 'Doctor Octopus', 'sandman': 'Sandman', 'electro': 'Electro', 'lizard': 'Lizard',
        'goblin': 'Green Goblin', 'echo_spider': 'Spider-Man (Echo)',
        'doombot': 'Doombot', 'witch': 'Morwenna, Doom\'s Witch', 'doom': 'Doctor Doom', 'god_doom': 'God Emperor Doom',
        'thunder_guard': 'Thunder Guard', 'gamma_baron': 'The Gamma Baron', 'pharaoh': 'The Time Pharaoh', 'source': 'The Source',
        'siphon': 'Reality Siphon', 'world_heart': 'The World Heart', 'loom': 'Alien Loom',
    }
    lines = ['## Spider-Man: Incursion (unofficial fan add-on)']
    for k, v in names.items():
        lines.append(f'entity.spidey:{k}.name={v}')
        lines.append(f'item.spawn_egg.entity.spidey:{k}.name=Spawn {v}')
    lines += ['action.interact.spidey_source=Talk', 'action.interact.spidey_loom=Use the loom',
              'action.interact.spidey_jar=Catch it']
    for base in (BP, RP):
        write(base, 'texts/en_US.lang', '\n'.join(lines) + '\n')
        write(base, 'texts/languages.json', ['en_US'])
    write(BP, 'texts/en_US.lang', '\n'.join(lines + [
        'pack.name=Spider-Man: Incursion - Secret Wars (Behavior)',
        'pack.description=Unofficial fan-made Spider-Man adventure.',
    ]) + '\n')


# ---------------------------------------------------------------- custom UI
TAG = '§s§p§d§r'
WTAG = '§w§h§e§l'   # second tag: the radial Spider Wheel layout


def wheel_controls(coll, vis, wheel_vis):
    """The Spider Wheel: eight round buttons on a ring around a hub that shows the form body.
    Each ring slot is bound to a fixed index of the form's button collection."""
    # fits a phone in landscape (about 200 UI units tall): 184 tall in all
    rx, ry, bs = 98, 69, 44
    slots = []
    for i in range(8):
        a = math.radians(-90 + i * 45)
        slots.append({f'slot{i}': {
            'type': 'stack_panel', 'size': [bs, bs], 'collection_name': 'form_buttons',
            'offset': [round(math.cos(a) * rx), round(math.sin(a) * ry)],
            'controls': [{f'b{i}@server_form.spidey_wheel_button': {'collection_index': i}}],
        }})

    def wstate(tex, text_color):
        return {
            'type': 'image', 'texture': tex, 'size': ['100%', '100%'],
            'controls': [
                {'icon': {
                    'type': 'image', 'size': [18, 18], 'offset': [0, -6], 'layer': 2,
                    'bindings': [coll('#form_button_texture', '#texture'),
                                 coll('#form_button_texture_file_system', '#texture_file_system'),
                                 {'binding_type': 'view',
                                  'source_property_name': "(not ((#texture = '') or (#texture = 'loading')))",
                                  'target_property_name': '#visible'}],
                }},
                {'text': {
                    'type': 'label', 'text': '#form_button_text', 'layer': 3, 'color': text_color,
                    'shadow': True, 'size': [64, 'default'], 'offset': [0, 11], 'text_alignment': 'center',
                    'font_type': 'smooth', 'font_scale_factor': 0.7,
                    'bindings': [coll('#form_button_text')],
                }},
            ]
        }

    return {
        'spidey_wheel': {
            'type': 'panel', 'size': [264, 184], 'layer': 2,
            'anims': ['@server_form.spidey_wheel_in'],
            'bindings': vis(wheel_vis),
            'controls': [
                {'shade': {'type': 'image', 'texture': 'textures/ui/Black', 'alpha': 0.5, 'size': [2000, 2000],
                           'layer': 0}},
                {'disc': {'type': 'image', 'texture': 'textures/spidey/ui/wheel_bg', 'size': [184, 184],
                          'layer': 1}},
                {'title': {
                    'type': 'label', 'text': '#spidey_title', 'font_type': 'MinecraftTen', 'color': [1, 1, 1],
                    'shadow': True, 'layer': 4, 'offset': [0, -22], 'text_alignment': 'center',
                    'size': [110, 'default'], 'font_scale_factor': 0.8,
                    'bindings': [{'binding_name': '#title_text'},
                                 {'binding_type': 'view',
                                  'source_property_name': f"((#title_text - '{TAG}') - '{WTAG}')",
                                  'target_property_name': '#spidey_title'}],
                }},
                {'hub_text': {
                    'type': 'label', 'text': '#form_text', 'layer': 4, 'offset': [0, 8],
                    'color': [0.92, 0.9, 0.95], 'font_type': 'smooth', 'font_scale_factor': 0.62,
                    'text_alignment': 'center', 'size': [96, 'default'], 'max_size': [96, 44],
                }},
                {'close@common.close_button': {'anchor_from': 'top_right', 'anchor_to': 'top_right',
                                               'offset': [-2, 2], 'layer': 5}},
                {'ring': {'type': 'panel', 'size': ['100%', '100%'], 'layer': 3, 'controls': slots}},
            ]
        },
        'spidey_wheel_button@common.button': {
            'size': ['100%', '100%'],
            '$pressed_button_name': 'button.form_button_click',
            'sound_name': 'random.click',
            'bindings': [{'binding_type': 'collection_details', 'binding_collection_name': 'form_buttons'}],
            'controls': [
                {'default@server_form.spidey_wheel_default': {}},
                {'hover@server_form.spidey_wheel_hover': {}},
                {'pressed@server_form.spidey_wheel_pressed': {}},
            ]
        },
        'spidey_wheel_default': wstate('textures/spidey/ui/wheel_btn', [1, 1, 1]),
        'spidey_wheel_hover': wstate('textures/spidey/ui/wheel_btn_hover', [1, 0.93, 0.55]),
        'spidey_wheel_pressed': wstate('textures/spidey/ui/wheel_btn_pressed', [0.85, 0.85, 0.9]),
    }


LETTERBOX = '\u00a70\u00a71\u00a72\u00a7r'


def hud_letterbox():
    """Cinematic letterbox bars: shown while the title text carries the (invisible) cutscene marker."""
    bar = {'type': 'image', 'texture': 'textures/ui/Black', 'size': ['100%', '12%'], 'layer': 1}
    write(RP, 'ui/hud_screen.json', {
        'namespace': 'hud',
        'spidey_letterbox': {
            'type': 'panel',
            'size': ['100%', '100%'],
            'layer': 1,
            'controls': [
                {'spidey_bar_top': dict(bar, anchor_from='top_middle', anchor_to='top_middle')},
                {'spidey_bar_bottom': dict(bar, anchor_from='bottom_middle', anchor_to='bottom_middle')},
            ],
            'bindings': [
                {'binding_name': '#hud_title_text_string', 'binding_type': 'global'},
                {'binding_type': 'view',
                 'source_property_name': f"(not ((#hud_title_text_string - '{LETTERBOX}') = #hud_title_text_string))",
                 'target_property_name': '#visible'},
            ],
        },
        'root_panel': {
            'modifications': [
                {'array_name': 'controls', 'operation': 'insert_front',
                 'value': [{'spidey_letterbox@hud.spidey_letterbox': {}}]},
            ],
        },
        # /title text that fits the screen: a little smaller than vanilla and wrapped onto more lines
        # instead of running off the edges
        'hud_title_text': {'controls': [title_frame('title', 0.78, '84%'), title_frame('subtitle', 0.82, '90%')]},
        # the action bar wraps instead of running off a phone screen
        'hud_actionbar_text': {'controls': [{'actionbar_message': {
            'type': 'label', 'anchor_from': 'center', 'anchor_to': 'center', 'color': '$tool_tip_text',
            'enable_profanity_filter': True, 'layer': 31, 'text': '$actionbar_text', 'shadow': True,
            'localize': False, 'alpha': '@hud.anim_actionbar_text_alpha_out', 'text_alignment': 'center',
            'size': ['default', 'default'], 'max_size': [300, 'default'],
        }}]},
    })
    sidebar_ui()


def title_frame(kind, scale, width):
    title = kind == 'title'
    bind = '#hud_title_text_string' if title else '#hud_subtitle_text_string'
    label = {
        'type': 'label', 'anchor_from': 'top_middle', 'anchor_to': 'top_middle',
        'color': '$title_command_text_color', 'enable_profanity_filter': True, 'text': '#text', 'layer': 31,
        'localize': False, 'font_size': 'extra_large' if title else 'large', 'font_scale_factor': scale,
        'size': ['default', 'default'], 'max_size': [width, 'default'],
        'shadow': True, 'text_alignment': 'center', 'offset': [0, 6] if title else [1, 19],
        'bindings': [{'binding_name': bind, 'binding_name_override': '#text', 'binding_type': 'global'}],
    }
    if not title:
        label['alpha'] = '@hud.anim_subtitle_text_alpha_in'
    bg = {
        'type': 'image', 'texture': 'textures/ui/hud_tip_text_background',
        'size': ['100%sm + 30px', '100%sm + 6px'] if title else ['100%sm + 20px', '100%sm + 5px'],
        'alpha': '@hud.anim_title_background_alpha_in' if title else '@hud.anim_subtitle_background_alpha_in',
    }
    if not title:
        bg['offset'] = [0, 16]
    return {f'{kind}_frame': {
        'type': 'panel', 'size': ['100%', '100%cm'],
        'controls': [{f'{kind}_background': bg}, {kind: label}],
    }}


def sidebar_ui():
    """SPIDER-OS sidebar: the vanilla scoreboard without the red score column, wider lines, red header."""
    players = {
        'type': 'stack_panel', 'anchor_from': 'top_left', 'anchor_to': 'top_left',
        'size': ['100%cm', '100%c'], 'orientation': 'vertical', 'collection_name': 'scoreboard_players',
        'factory': {'name': 'player_list_factory', 'control_name': 'scoreboard.scoreboard_sidebar_player'},
        'bindings': [{'binding_name': '#scoreboard_sidebar_size', 'binding_type': 'global',
                      'binding_name_override': '#collection_length'}],
    }
    write(RP, 'ui/scoreboards.json', {
        'namespace': 'scoreboard',
        'scoreboard_sidebar_player': {'max_size': [190, 10]},
        'scoreboard_sidebar': {
            'type': 'panel', 'size': ['100%cm', '100%c'],
            'anchor_from': 'right_middle', 'anchor_to': 'right_middle', 'offset': [-2, 0],
            'controls': [
                {'main': {
                    'type': 'image', 'texture': 'textures/ui/Black', 'alpha': 0.62,
                    'size': ['100%cm + 8px', '100%c + 3px'],
                    'anchor_from': 'top_middle', 'anchor_to': 'top_middle',
                    'controls': [
                        {'displayed_objective': {
                            'type': 'label', 'size': ['default', 10], 'max_size': [190, 10],
                            'text': '#objective_sidebar_name', 'anchor_from': 'top_middle', 'anchor_to': 'top_middle',
                            'text_alignment': 'center', 'locked_alpha': 1.0, 'layer': 3, 'shadow': True,
                            'color': [1, 1, 1], 'localize': False, 'offset': [0, 1],
                            'bindings': [{'binding_name': '#objective_sidebar_name', 'binding_type': 'global'}],
                        }},
                        {'lists': {
                            'type': 'panel', 'anchor_from': 'top_left', 'anchor_to': 'top_left',
                            'offset': [4, 13], 'size': ['100%c', '100%cm'],
                            'controls': [{'players': players}],
                        }},
                    ],
                }},
                {'header': {
                    'type': 'image', 'texture': 'textures/ui/White', 'color': [0.62, 0.05, 0.09], 'alpha': 0.9,
                    'size': ['100%sm', 11], 'anchor_from': 'top_middle', 'anchor_to': 'top_middle', 'layer': 1,
                }},
                {'accent': {
                    'type': 'image', 'texture': 'textures/ui/White', 'color': [1.0, 0.82, 0.25], 'alpha': 0.95,
                    'size': ['100%sm', 1], 'offset': [0, 11], 'anchor_from': 'top_middle', 'anchor_to': 'top_middle',
                    'layer': 2,
                }},
            ],
        },
    })


def ui():
    """Override the vanilla server form so ActionForms whose title starts with TAG render as a
    console-style hero menu (tile list, live 3D preview of the player, info card); every other
    add-on's forms keep the vanilla look. A second tag switches to the radial Spider Wheel."""
    is_ours = f"(not ((#title_text - '{TAG}') = #title_text))"
    not_ours = f"((#title_text - '{TAG}') = #title_text)"
    is_wheel = f"(not ((#title_text - '{WTAG}') = #title_text))"
    not_wheel = f"((#title_text - '{WTAG}') = #title_text)"
    list_vis = f"({is_ours} and {not_wheel})"
    wheel_vis = f"({is_ours} and {is_wheel})"
    clean_title = f"((#title_text - '{TAG}') - '{WTAG}')"
    vis = lambda expr: [{'binding_name': '#title_text'},
                        {'binding_type': 'view', 'source_property_name': expr, 'target_property_name': '#visible'}]
    coll = lambda name, override=None: dict({'binding_name': name, 'binding_type': 'collection',
                                             'binding_collection_name': 'form_buttons'},
                                            **({'binding_name_override': override} if override else {}))
    title_bind = [{'binding_name': '#title_text'},
                  {'binding_type': 'view', 'source_property_name': clean_title,
                   'target_property_name': '#spidey_title'}]
    UI = 'textures/spidey/ui/'

    def state(tex, text_color):
        return {
            'type': 'image', 'texture': UI + tex, 'size': ['100%', '100%'],
            # room for three lines; anything longer is cut at the tile edge instead of spilling over
            'clips_children': True,
            'controls': [
                {'icon': {
                    'type': 'image', 'size': [18, 18], 'offset': [5, 0], 'layer': 2,
                    'anchor_from': 'left_middle', 'anchor_to': 'left_middle',
                    'bindings': [coll('#form_button_texture', '#texture'),
                                 coll('#form_button_texture_file_system', '#texture_file_system'),
                                 {'binding_type': 'view',
                                  'source_property_name': "(not ((#texture = '') or (#texture = 'loading')))",
                                  'target_property_name': '#visible'}],
                }},
                {'text': {
                    'type': 'label', 'text': '#form_button_text', 'layer': 3, 'color': text_color,
                    'shadow': False, 'size': ['100% - 30px', 'default'], 'offset': [27, 0],
                    'anchor_from': 'left_middle', 'anchor_to': 'left_middle', 'text_alignment': 'left',
                    'font_type': 'smooth', 'font_scale_factor': 0.82,
                    'bindings': [coll('#form_button_text')],
                }},
            ]
        }

    def scroll(content, size=('100%', '100%')):
        return {'scroll@common.scrolling_panel': {
            'anchor_to': 'top_left', 'anchor_from': 'top_left', '$show_background': False,
            'size': list(size),
            '$scrolling_content': content,
            '$scroll_size': [4, '100% - 4px'],
            '$scrolling_pane_size': ['100% - 4px', '100% - 2px'],
            '$scrolling_pane_offset': [1, 0],
            '$scroll_bar_right_padding_size': [0, 0],
        }}

    data = {
        'namespace': 'server_form',
        # vanilla long form, unchanged but renamed and hidden for our tagged forms
        'spidey_vanilla_long_form@common_dialogs.main_panel_no_buttons': {
            '$title_panel': 'common_dialogs.standard_title_label',
            '$title_size': ['100% - 15px', 10],
            '$title_max_size': ['100% - 15px', 10],
            'size': [225, 200],
            '$text_name': '#title_text',
            '$title_text_binding_type': 'none',
            '$child_control': 'server_form.long_form_panel',
            'layer': 2,
            'bindings': vis(not_ours),
        },
        # vanilla's container is 0x0 (its own forms use fixed sizes). Ours is sized from the screen,
        # so the container is made full-screen; vanilla's fixed-size forms stay centred as before.
        'main_screen_content': {
            'type': 'panel',
            'size': ['100%', '100%'],
            'controls': [{'server_form_factory': {
                'type': 'factory',
                'control_ids': {'long_form': '@server_form.long_form', 'custom_form': '@server_form.custom_form'},
            }}],
        },
        'long_form': {
            'type': 'panel',
            'size': ['100%', '100%'],
            'controls': [
                {'vanilla@server_form.spidey_vanilla_long_form': {}},
                {'spidey@server_form.spidey_form': {}},
                {'wheel@server_form.spidey_wheel': {}},
            ]
        },
        # menus glide up into place as they open
        'spidey_slide_in': {'anim_type': 'offset', 'easing': 'out_cubic', 'duration': 0.22,
                            'from': [0, 18], 'to': [0, 0]},
        'spidey_wheel_in': {'anim_type': 'offset', 'easing': 'out_back', 'duration': 0.26,
                            'from': [0, 12], 'to': [0, 0]},
        # ---------------------------------------------------------------- hero menu
        'spidey_form': {
            'type': 'panel',
            'size': ['100% - 8px', '100% - 8px'],
            'max_size': [480, 272],
            'layer': 2,
            'anims': ['@server_form.spidey_slide_in'],
            'bindings': vis(list_vis),
            'controls': [
                {'shade': {'type': 'image', 'texture': 'textures/ui/Black', 'alpha': 0.62, 'size': [3000, 3000],
                           'layer': 0}},
                {'bg': {'type': 'image', 'texture': UI + 'ps_panel', 'size': ['100%', '100%'], 'layer': 1}},
                {'header': {
                    'type': 'image', 'texture': UI + 'ps_header', 'size': ['100%', 24],
                    'anchor_from': 'top_middle', 'anchor_to': 'top_middle', 'layer': 3,
                    'controls': [
                        {'logo': {'type': 'image', 'texture': UI + 'logo', 'size': [16, 16],
                                  'offset': [5, -1], 'anchor_from': 'left_middle', 'anchor_to': 'left_middle',
                                  'layer': 4}},
                        {'os': {'type': 'label', 'text': 'SPIDER-OS', 'color': [1.0, 0.77, 0.33],
                                'font_type': 'smooth', 'font_scale_factor': 0.75, 'layer': 4, 'offset': [24, -1],
                                'anchor_from': 'left_middle', 'anchor_to': 'left_middle'}},
                        {'tab': {
                            'type': 'image', 'texture': UI + 'ps_tab', 'size': ['100%c + 14px', 18],
                            'offset': [78, 1], 'anchor_from': 'left_middle', 'anchor_to': 'left_middle', 'layer': 4,
                            'controls': [{'title': {
                                'type': 'label', 'text': '#spidey_title', 'font_type': 'MinecraftTen',
                                'color': [1, 1, 1], 'shadow': True, 'layer': 5, 'offset': [0, -1],
                                'max_size': [260, 10],
                                'bindings': title_bind,
                            }}],
                        }},
                        {'close@common.close_button': {'anchor_from': 'right_middle', 'anchor_to': 'right_middle',
                                                       'offset': [-4, -1], 'layer': 5}},
                    ]
                }},
                {'body': {
                    'type': 'stack_panel', 'orientation': 'horizontal', 'layer': 3,
                    'size': ['100% - 10px', '100% - 32px'], 'offset': [0, 28],
                    'anchor_from': 'top_middle', 'anchor_to': 'top_middle',
                    'controls': [
                        {'list': {
                            'type': 'panel', 'size': ['42%', '100%'],
                            'controls': [scroll('server_form.spidey_buttons')],
                        }},
                        {'stage@server_form.spidey_stage': {'size': ['24%', '100%']}},
                        {'info': {
                            'type': 'image', 'texture': UI + 'ps_card', 'size': ['fill', '100%'],
                            'controls': [
                                {'band': {'type': 'label', 'text': '#spidey_title', 'font_type': 'smooth',
                                          'font_scale_factor': 0.8, 'color': [1.0, 0.95, 0.88], 'layer': 2,
                                          'offset': [6, 3], 'anchor_from': 'top_left', 'anchor_to': 'top_left',
                                          'max_size': ['100% - 10px', 10], 'bindings': title_bind}},
                                {'text_area': {
                                    'type': 'panel', 'size': ['100% - 8px', '100% - 22px'], 'offset': [4, 19],
                                    'anchor_from': 'top_left', 'anchor_to': 'top_left', 'layer': 2,
                                    'controls': [scroll('server_form.spidey_info_text')],
                                }},
                            ]
                        }},
                    ]
                }},
            ]
        },
        'spidey_stage': {
            'type': 'panel',
            'controls': [
                {'glow': {'type': 'image', 'texture': UI + 'ps_glow', 'size': ['120%', '90%'], 'layer': 1,
                          'offset': [0, -4]}},
                {'floor': {'type': 'image', 'texture': UI + 'ps_floor', 'size': ['95%', 14], 'layer': 2,
                           'anchor_from': 'bottom_middle', 'anchor_to': 'bottom_middle', 'offset': [0, -10]}},
                {'player_panel': {
                    # the vanilla paper doll draws a ~2.3x taller model than its square panel: a 60px panel
                    # gives a ~140px hero standing on the floor ring, like the console suit screen
                    'type': 'panel', 'size': [60, 60], 'offset': [0, -12], 'layer': 3,
                    'controls': [{'player_renderer': {
                        'type': 'custom', 'renderer': 'live_player_renderer',
                        'property_bag': {'#look_at_cursor': True},
                        'layer': 8, 'anchor_from': 'center', 'anchor_to': 'center',
                    }}],
                }},
            ]
        },
        'spidey_info_text': {
            'type': 'stack_panel', 'size': ['100% - 4px', '100%c'], 'orientation': 'vertical',
            'anchor_from': 'top_left', 'anchor_to': 'top_left',
            'controls': [
                {'text': {'type': 'label', 'text': '#form_text', 'color': [0.96, 0.93, 0.98], 'shadow': False,
                          'font_type': 'smooth', 'font_scale_factor': 0.85, 'size': ['100% - 4px', 'default'],
                          'offset': [2, 1], 'anchor_from': 'top_left', 'anchor_to': 'top_left'}},
                {'pad': {'type': 'panel', 'size': ['100%', 4]}},
            ]
        },
        'spidey_buttons': {
            'type': 'stack_panel', 'size': ['100% - 6px', '100%c'], 'orientation': 'vertical',
            'anchor_from': 'top_left', 'anchor_to': 'top_left',
            'factory': {'name': 'buttons', 'control_ids': {
                'button': '@server_form.spidey_button',
                'label': '@server_form.spidey_label',
                'header': '@server_form.spidey_header',
                'divider': '@server_form.spidey_divider'}},
            'collection_name': 'form_buttons',
            'bindings': [{'binding_name': '#form_button_contents',
                          'binding_name_override': '#collection_length'}],
        },
        'spidey_button': {
            'type': 'panel', 'size': ['100%', 32],
            'controls': [{'btn@common.button': {
                'size': ['100%', 30], 'anchor_from': 'top_middle', 'anchor_to': 'top_middle',
                '$pressed_button_name': 'button.form_button_click',
                'sound_name': 'random.click',
                'bindings': [{'binding_type': 'collection_details', 'binding_collection_name': 'form_buttons'}],
                'controls': [
                    {'default@server_form.spidey_btn_default': {}},
                    {'hover@server_form.spidey_btn_hover': {}},
                    {'pressed@server_form.spidey_btn_pressed': {}},
                ]
            }}]
        },
        **wheel_controls(coll, vis, wheel_vis),
        'spidey_btn_default': state('ps_tile', [0.93, 0.97, 1.0]),
        'spidey_btn_hover': state('ps_tile_hover', [1.0, 1.0, 1.0]),
        'spidey_btn_pressed': state('ps_tile_pressed', [0.02, 0.08, 0.1]),
        'spidey_label': {
            'type': 'panel', 'size': ['100%', '100%c + 4px'],
            'controls': [{'l': {'type': 'label', 'text': '#form_button_text', 'color': [0.86, 0.8, 0.9],
                                'font_type': 'smooth', 'font_scale_factor': 0.85, 'size': ['100% - 6px', 'default'],
                                'offset': [3, 2], 'anchor_from': 'top_left', 'anchor_to': 'top_left',
                                'bindings': [coll('#form_button_text')]}}]
        },
        'spidey_header': {
            'type': 'panel', 'size': ['100%', '100%c + 7px'],
            'controls': [
                {'l': {'type': 'label', 'text': '#form_button_text', 'color': [1.0, 0.77, 0.33],
                       'font_type': 'MinecraftTen', 'shadow': True, 'size': ['100% - 6px', 'default'],
                       'offset': [3, 3], 'anchor_from': 'top_left', 'anchor_to': 'top_left',
                       'bindings': [coll('#form_button_text')]}},
                {'line': {'type': 'image', 'texture': 'textures/ui/White', 'color': [1.0, 0.77, 0.33],
                          'alpha': 0.55, 'size': ['100% - 6px', 1], 'offset': [3, 0],
                          'anchor_from': 'bottom_left', 'anchor_to': 'bottom_left'}},
            ]
        },
        'spidey_divider': {
            'type': 'panel', 'size': ['100%', 7],
            'controls': [{'line': {'type': 'image', 'texture': 'textures/ui/White', 'color': [1.0, 0.77, 0.33],
                                   'alpha': 0.35, 'size': ['100% - 10px', 1]}}]
        },
    }
    write(RP, 'ui/server_form.json', data)


def functions():
    """/function spidey/complete_all (and friends): handy for players who prefer commands."""
    fns = {
        'complete_all': ['# Spider-Man: Incursion - finish every saga and unlock every reward (sagas stay replayable)',
                         'scriptevent spidey:complete_all'],
        'menu': ['# Open Spider-OS (the full list menu)', 'scriptevent spidey:form'],
        'wheel': ['# Open the Spider Wheel', 'scriptevent spidey:wheel'],
        'powers': ['# Get spider powers right away', 'scriptevent spidey:powers'],
        'abilities': ['# Put every ability you own back into the hotbar (locked, kept on death)', 'scriptevent spidey:abilities'],
        'cooldowns': ['# Recharge every gadget, symbiote power and suit power', 'scriptevent spidey:cdreset'],
        'crime': ['# Start a street crime near you', 'scriptevent spidey:crime'],
        'max_level': ['# Jump to the max hero level with every point to spend', 'scriptevent spidey:xp 999999'],
    }
    for name, lines in fns.items():
        write(BP, f'functions/spidey/{name}.mcfunction', '\n'.join(lines) + '\n')


def main():
    hud_letterbox()
    functions()
    manifests()
    items()
    recipes()
    loot()
    E = entities()
    spawn_rules()
    animations()
    client_entities()
    particles()
    particles_v23()
    particles_v3.build(particle, uv_cell)
    sounds()
    fog()
    battle_fog()
    lang(E)
    ui()
    prune()
    print('packs ok')


def prune():
    for pack, sub in OWNED:
        top = os.path.join(BP if pack == 'BP' else RP, sub)
        for dirpath, _dirs, files in os.walk(top):
            for f in files:
                path = os.path.normpath(os.path.join(dirpath, f))
                if f.endswith(('.json', '.mcfunction')) and path not in WRITTEN:
                    os.remove(path)
                    print('  removed stale', os.path.relpath(path, ROOT))


if __name__ == '__main__':
    main()
