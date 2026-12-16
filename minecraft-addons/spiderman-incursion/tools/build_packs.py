"""Generate every JSON file of the behavior pack (BP) and resource pack (RP).

Run after build_assets.py (textures/models) and gen_sounds.py (sounds).
All identifiers live in the `spidey:` namespace.
"""
import json
import os
import sys
import uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import player_anims  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
BP = os.path.join(ROOT, 'packs', 'BP')
RP = os.path.join(ROOT, 'packs', 'RP')

VERSION = [1, 1, 0]
MIN_ENGINE = [1, 21, 130]
ITEM_FMT = '1.21.60'
ENTITY_FMT = '1.21.60'


def uid(name):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, 'https://example.invalid/spidey-incursion/' + name))


def write(base, rel, data):
    path = os.path.join(base, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        if isinstance(data, str):
            f.write(data)
        else:
            json.dump(data, f, indent=2, ensure_ascii=False)
            f.write('\n')


# ---------------------------------------------------------------- manifests
def manifests():
    desc = ('Unofficial fan-made Spider-Man adventure: suits, web-swinging, the arachnid hormone, '
            'the symbiote, sagas and a multiverse incursion. Not affiliated with Marvel, Sony or Mojang.')
    write(BP, 'manifest.json', {
        'format_version': 2,
        'header': {
            'name': '§cSpider-Man§r: §6Incursion§r §7(Behavior)',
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
            {'module_name': '@minecraft/server', 'version': '2.4.0'},
            {'module_name': '@minecraft/server-ui', 'version': '2.0.0'},
        ],
        'metadata': {'authors': ['Fan-made add-on'], 'license': 'Fan project - free, non-commercial'},
    })
    write(RP, 'manifest.json', {
        'format_version': 2,
        'header': {
            'name': '§cSpider-Man§r: §6Incursion§r §7(Resources)',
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
    tool('organic_webs', 'Organic Webs', {
        'minecraft:max_stack_size': 1,
        'minecraft:glint': True,
        'minecraft:use_modifiers': hold,
        'minecraft:interact_button': 'Thwip!',
        'minecraft:tags': {'tags': ['spidey:web_tool']},
    }, 'rare', 'equipment')
    tool('web_gadgets', 'Web Gadgets', {
        'minecraft:max_stack_size': 1,
        'minecraft:cooldown': {'category': 'spidey_gadget', 'duration': 0.5},
        'minecraft:interact_button': 'Web Bomb',
        'minecraft:tags': {'tags': ['spidey:ability']},
    }, 'rare', 'equipment')
    tool('symbiote_powers', 'Symbiote Powers', {
        'minecraft:max_stack_size': 1,
        'minecraft:glint': True,
        'minecraft:cooldown': {'category': 'spidey_symbiote', 'duration': 0.5},
        'minecraft:interact_button': 'Tendril Lash',
        'minecraft:tags': {'tags': ['spidey:ability']},
    }, 'epic', 'equipment')
    tool('web_fluid', 'Web Fluid', {'minecraft:max_stack_size': 64})
    tool('spider_phone', 'Spider-Phone', {
        'minecraft:max_stack_size': 1,
        'minecraft:cooldown': {'category': 'spidey_phone', 'duration': 0.4},
        'minecraft:interact_button': 'Open Spider-OS',
    }, 'uncommon', 'equipment')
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
        'organic_webs': ('empty', 'geometry.spidey.empty', None),
        'web_gadgets': ('empty', 'geometry.spidey.empty', None),
        'symbiote_powers': ('empty', 'geometry.spidey.empty', None),
        'adamantium_claws': ('claws', 'geometry.spidey.claws', 'left'),
        'katana': ('katana', 'geometry.spidey.katana', None),
        'spider_phone': ('phone', 'geometry.spidey.phone', 'both'),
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
    shaped('spider_phone', ['IGI', 'IRI'], {'I': mc + 'iron_ingot', 'G': mc + 'glass_pane', 'R': mc + 'redstone'},
           'spidey:spider_phone')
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
    table('wolverine', [{'rolls': 1, 'entries': [entry('spidey:adamantium_claws')]},
                        {'rolls': 1, 'entries': [entry('minecraft:iron_ingot', 3, 7)]}])
    table('deadpool', [{'rolls': 1, 'entries': [entry('spidey:katana')]},
                       {'rolls': 1, 'entries': [entry('minecraft:gold_ingot', 2, 6)]},
                       {'rolls': 1, 'entries': [entry('minecraft:cooked_chicken', 1, 3)]}])
    table('thug', [{'rolls': 1, 'entries': [entry('minecraft:emerald', 1, 1, 2), entry('minecraft:bread', 1, 2, 3),
                                            entry('minecraft:iron_nugget', 2, 5, 3), {'type': 'empty', 'weight': 4}]}])


# ---------------------------------------------------------------- entities (behavior)
def prop_anim():
    return {'spidey:anim': {'type': 'int', 'range': [0, 8], 'default': 0, 'client_sync': True}}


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


def projectile(family, dmg, power, gravity, size=0.25):
    return {
        'minecraft:type_family': {'family': family + ['projectile']},
        'minecraft:collision_box': {'width': size, 'height': size},
        'minecraft:physics': {},
        'minecraft:pushable': {'is_pushable': False, 'is_pushable_by_piston': True},
        'minecraft:projectile': {
            'on_hit': {
                'impact_damage': {'damage': {'min': dmg, 'max': dmg}, 'knockback': True, 'destroy_on_hit': True},
                'remove_on_hit': {},
            },
            'power': power, 'gravity': gravity, 'inertia': 1.0, 'liquid_inertia': 0.8,
            'anchor': 'eye_height', 'offset': [0, -0.1, 0], 'uncertainty_base': 0, 'uncertainty_multiplier': 0,
        },
        'minecraft:conditional_bandwidth_optimization': {},
    }


def entities():
    E = {}
    E['altered_spider'] = base_entity('spidey:altered_spider', fighter(
        'spidey:altered_spider', ['altered_spider', 'arthropod', 'monster', 'mob'], 6, 0.33, 1, (0.5, 0.35),
        loot_table='altered_spider', target_radius=10, despawn=True, follow=16,
        extra={
            'minecraft:navigation.climb': {'can_path_over_water': True},
            'minecraft:behavior.nearest_attackable_target': target_players(8, True),
            'minecraft:mark_variant': {'value': 0},
        }), spawn_category='monster')
    del E['altered_spider']['minecraft:entity']['components']['minecraft:navigation.walk']

    E['thug'] = base_entity('spidey:thug', fighter(
        'spidey:thug', ['thug', 'spidey_thug', 'monster', 'mob'], 26, 0.27, 4, (0.6, 1.9), loot_table='thug',
        target_radius=24, despawn=True, fall_immune=False,
        extra={'minecraft:experience_reward': {'on_death': 'query.last_hit_by_player ? 6 : 0'}}),
        props=prop_anim(), spawn_category='monster')

    E['symbiote'] = base_entity('spidey:symbiote', fighter(
        'spidey:symbiote', ['symbiote', 'monster', 'mob'], 30, 0.24, 2, (0.8, 0.6), loot_table='symbiote',
        target_radius=24, kb_res=0.4,
        extra={'minecraft:experience_reward': {'on_death': '12'}}))

    E['venom'] = base_entity('spidey:venom', fighter(
        'spidey:venom', ['venom', 'symbiote', 'spidey_boss', 'monster', 'mob'], 320, 0.31, 9, (1.0, 3.0),
        loot_table='venom', boss_name='Venom', kb_res=0.85, follow=64, target_radius=48,
        extra={'minecraft:experience_reward': {'on_death': '120'}}), props=prop_anim())

    boss_sensor = {'triggers': [
        {'cause': 'fall', 'deals_damage': 'no'},
        {'on_damage': {'filters': {'test': 'is_family', 'subject': 'other', 'value': 'spidey_boss'}},
         'deals_damage': 'no'},
    ]}
    E['wolverine'] = base_entity('spidey:wolverine', fighter(
        'spidey:wolverine', ['wolverine', 'spidey_boss', 'monster', 'mob'], 260, 0.34, 7, (0.7, 1.9),
        loot_table='wolverine', boss_name='Wolverine', kb_res=0.6, follow=64, target_radius=48,
        extra={'minecraft:damage_sensor': boss_sensor,
               'minecraft:experience_reward': {'on_death': '150'}}), props=prop_anim())
    E['deadpool'] = base_entity('spidey:deadpool', fighter(
        'spidey:deadpool', ['deadpool', 'spidey_boss', 'monster', 'mob'], 230, 0.33, 6, (0.6, 1.9),
        loot_table='deadpool', boss_name='Deadpool', kb_res=0.4, follow=64, target_radius=48,
        extra={'minecraft:damage_sensor': boss_sensor,
               'minecraft:experience_reward': {'on_death': '150'}}), props=prop_anim())

    E['web_ball'] = base_entity('spidey:web_ball', projectile(['web_ball'], 2, 2.2, 0.02),
                                spawnable=False)
    E['bullet'] = base_entity('spidey:bullet', projectile(['bullet'], 4, 3.0, 0.0, 0.15), spawnable=False)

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


WALK = 'math.cos(q.modified_distance_moved * 38.17) * math.min(q.modified_move_speed, 1.0) * 57.3'
P = "q.property('spidey:anim')"


def anim(bones, loop=True, length=None):
    a = {'loop': loop, 'bones': bones}
    if length:
        a['animation_length'] = length
    return a


def animations():
    A = {}
    A['animation.spidey.humanoid.look'] = anim({'head': {'rotation': ['q.target_x_rotation', 'q.target_y_rotation', 0]}})
    A['animation.spidey.humanoid.walk'] = anim({
        'leftArm': {'rotation': [WALK, 0, 0]},
        'rightArm': {'rotation': [f'-({WALK})', 0, 0]},
        'leftLeg': {'rotation': [f'({WALK}) * -1.4', 0, 0]},
        'rightLeg': {'rotation': [f'({WALK}) * 1.4', 0, 0]},
    })
    A['animation.spidey.humanoid.idle'] = anim({
        'rightArm': {'rotation': ['math.sin(q.life_time * 80) * 3', 0, 'math.cos(q.life_time * 60) * 3 + 3']},
        'leftArm': {'rotation': ['-math.sin(q.life_time * 80) * 3', 0, '-math.cos(q.life_time * 60) * 3 - 3']},
    })
    atk = 'math.sin(math.sqrt(variable.attack_time) * 360)'
    A['animation.spidey.humanoid.attack'] = anim({
        'body': {'rotation': [0, f'{atk} * 11.46', 0]},
        'rightArm': {'rotation': [
            'math.sin(1.0 - math.pow(1.0 - variable.attack_time, 3.0) * 180.0) * -80.0 - 10.0', 0, 0]},
        'leftArm': {'rotation': [f'{atk} * -20.0', 0, 0]},
    })
    # dual-wield slash (Wolverine / Deadpool): both arms
    A['animation.spidey.humanoid.dual_attack'] = anim({
        'body': {'rotation': [0, f'{atk} * 16', 0]},
        'rightArm': {'rotation': ['math.sin(1.0 - math.pow(1.0 - variable.attack_time, 3.0) * 180.0) * -90.0', 0, 10]},
        'leftArm': {'rotation': ['math.sin(1.0 - math.pow(1.0 - variable.attack_time, 2.0) * 180.0) * -70.0', 0, -10]},
    })
    # special states driven by the spidey:anim property
    A['animation.spidey.humanoid.leap'] = anim({
        'body': {'rotation': [20, 0, 0]},
        'rightArm': {'rotation': [-150, 0, 15]}, 'leftArm': {'rotation': [-150, 0, -15]},
        'rightLeg': {'rotation': [35, 0, 0]}, 'leftLeg': {'rotation': [-25, 0, 0]},
    })
    A['animation.spidey.humanoid.roar'] = anim({
        'body': {'rotation': ['-15 + math.sin(q.life_time * 900) * 2', 0, 0]},
        'head': {'rotation': [-30, 'math.sin(q.life_time * 1300) * 6', 0]},
        'rightArm': {'rotation': [-20, 0, 70]}, 'leftArm': {'rotation': [-20, 0, -70]},
    })
    A['animation.spidey.humanoid.aim'] = anim({
        'rightArm': {'rotation': ['q.target_x_rotation - 90', 'q.target_y_rotation', 0]},
        'leftArm': {'rotation': ['q.target_x_rotation - 85', 'q.target_y_rotation + 30', 0]},
    })
    A['animation.spidey.humanoid.stunned'] = anim({
        'head': {'rotation': [25, 'math.sin(q.life_time * 400) * 25', 'math.cos(q.life_time * 300) * 10']},
        'body': {'rotation': [12, 0, 'math.sin(q.life_time * 200) * 6']},
        'rightArm': {'rotation': [10, 0, 8]}, 'leftArm': {'rotation': [10, 0, -8]},
    })
    A['animation.spidey.humanoid.slam'] = anim({
        'body': {'rotation': [30, 0, 0]},
        'rightArm': {'rotation': [-170, 0, 0]}, 'leftArm': {'rotation': [-170, 0, 0]},
    })
    A['animation.spidey.humanoid.guard'] = anim({
        'rightArm': {'rotation': [-80, -30, 0]}, 'leftArm': {'rotation': [-80, 30, 0]},
        'body': {'rotation': [8, 0, 0]},
    })
    A['animation.spidey.humanoid.taunt'] = anim({
        'rightArm': {'rotation': ['-120 + math.sin(q.life_time * 720) * 25', 0, -20]},
        'leftArm': {'rotation': [0, 0, -40]},
        'body': {'rotation': [0, 0, 'math.sin(q.life_time * 360) * 8']},
        'head': {'rotation': [0, 0, 'math.sin(q.life_time * 360) * 15']},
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
    A['animation.spidey.venom.breathe'] = anim({'jaw': {'rotation': ['4 + math.sin(q.life_time * 90) * 4', 0, 0]}})
    # spider
    legs = {}
    for side, sgn in (('R', 1), ('L', -1)):
        for k in range(4):
            ph = k * 90 + (0 if side == 'R' else 180)
            legs[f'leg{side}{k}'] = {'rotation': [
                0, f'math.cos(q.modified_distance_moved * 80 + {ph}) * 22 * math.min(q.modified_move_speed * 3, 1)',
                f'math.abs(math.sin(q.modified_distance_moved * 80 + {ph})) * {sgn * 16} * math.min(q.modified_move_speed * 3, 1)']}
    A['animation.spidey.spider.walk'] = anim(legs)
    A['animation.spidey.symbiote.wobble'] = anim({
        'blob': {'scale': ['1 + math.sin(q.life_time * 300) * 0.06', '1 + math.cos(q.life_time * 300) * 0.08',
                           '1 + math.sin(q.life_time * 300) * 0.06']},
        **{f'tendril{i}': {'rotation': [f'math.sin(q.life_time * {200 + i * 31} + {i * 50}) * 30',
                                        f'math.cos(q.life_time * {170 + i * 13}) * 25', 0]} for i in range(6)},
    })
    A['animation.spidey.spin'] = anim({'root': {'rotation': [0, 'q.life_time * 90', 0]}})
    A['animation.spidey.spin_slow'] = anim({'root': {'rotation': [0, 'q.life_time * 3', 0]}})
    A['animation.spidey.bob_spin'] = anim({'root': {
        'position': [0, 'math.sin(q.life_time * 120) * 1.5', 0], 'rotation': [0, 'q.life_time * 70', 0]}})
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
    write(RP, 'animations/spidey.animation.json', {'format_version': '1.8.0', 'animations': A})
    return A


def client_entities():
    hum = {
        'look': 'animation.spidey.humanoid.look', 'walk': 'animation.spidey.humanoid.walk',
        'idle': 'animation.spidey.humanoid.idle', 'attack': 'animation.spidey.humanoid.attack',
        'leap': 'animation.spidey.humanoid.leap', 'roar': 'animation.spidey.humanoid.roar',
        'aim': 'animation.spidey.humanoid.aim', 'stunned': 'animation.spidey.humanoid.stunned',
        'slam': 'animation.spidey.humanoid.slam', 'guard': 'animation.spidey.humanoid.guard',
        'taunt': 'animation.spidey.humanoid.taunt',
    }

    def hum_animate(dual=False, extra=()):
        return ['look', {'walk': f'{P} == 0'}, {'idle': f'{P} == 0'}, {('dual' if dual else 'attack'): f'{P} == 0'},
                {'leap': f'{P} == 1'}, {'roar': f'{P} == 2'}, {'aim': f'{P} == 3'}, {'stunned': f'{P} == 4'},
                {'slam': f'{P} == 5'}, {'guard': f'{P} == 6'}, {'taunt': f'{P} == 7'}, *extra]

    C = {}
    C['thug'] = client_entity('spidey:thug', 'textures/spidey/entity/thug', 'geometry.spidey.thug', hum,
                              hum_animate(), egg=('#3b3b46', '#d01d2a'))
    w = dict(hum, dual='animation.spidey.humanoid.dual_attack')
    C['wolverine'] = client_entity('spidey:wolverine', 'textures/spidey/entity/wolverine', 'geometry.spidey.wolverine',
                                   w, hum_animate(True), egg=('#f2c21a', '#1d3c8f'))
    C['deadpool'] = client_entity('spidey:deadpool', 'textures/spidey/entity/deadpool', 'geometry.spidey.deadpool',
                                  w, hum_animate(True), egg=('#b3121b', '#111111'))
    v = dict(hum, tendrils='animation.spidey.venom.tendrils', jaw='animation.spidey.venom.jaw',
             breathe='animation.spidey.venom.breathe')
    C['venom'] = client_entity('spidey:venom', 'textures/spidey/entity/venom', 'geometry.spidey.venom', v,
                               hum_animate(False, ('tendrils', 'breathe', 'jaw')), scale=1.5,
                               egg=('#0b0b10', '#e8e8f0'))
    C['altered_spider'] = client_entity('spidey:altered_spider', 'textures/spidey/entity/altered_spider',
                                        'geometry.spidey.altered_spider',
                                        {'walk': 'animation.spidey.spider.walk'}, egg=('#1e3a8c', '#c8141e'))
    C['symbiote'] = client_entity('spidey:symbiote', 'textures/spidey/entity/symbiote', 'geometry.spidey.symbiote',
                                  {'wobble': 'animation.spidey.symbiote.wobble'}, egg=('#050508', '#dcdcea'))
    C['web_ball'] = client_entity('spidey:web_ball', 'textures/spidey/entity/web_ball', 'geometry.spidey.web_ball',
                                  {'spin': 'animation.spidey.ball_spin'})
    C['bullet'] = client_entity('spidey:bullet', 'textures/spidey/entity/bullet', 'geometry.spidey.bullet',
                                material='entity_emissive')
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
                                       'geometry.spidey.echo_fragment', {'bob': 'animation.spidey.bob_spin'},
                                       material='entity_emissive', scale=1.3)
    C['meteor'] = client_entity('spidey:meteor', 'textures/spidey/entity/meteor', 'geometry.spidey.meteor',
                                {'tumble': 'animation.spidey.tumble'}, material='entity_emissive', scale=1.5)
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
            'controller.render.spidey.gear': {
                'geometry': 'Geometry.default',
                'materials': [{'*': 'variable.is_enchanted ? Material.enchanted : Material.default'}],
                'textures': ['Texture.default', 'Texture.enchanted'],
            },
        }
    })
    return C


# ---------------------------------------------------------------- particles
CELL = {'web': 0, 'splat': 1, 'ash': 2, 'ember': 3, 'sense': 4, 'rift': 5, 'goo': 6, 'glitch': 7, 'gold': 8,
        'glow': 9}


def uv_cell(name):
    c = CELL[name]
    return {'texture_width': 64, 'texture_height': 64, 'uv': [(c % 8) * 8, (c // 8) * 8], 'uv_size': [8, 8]}


def particle(ident, comps, material='particles_alpha'):
    write(RP, f'particles/{ident.split(":")[1]}.json', {
        'format_version': '1.10.0',
        'particle_effect': {
            'description': {'identifier': ident,
                            'basic_render_parameters': {'material': material, 'texture': 'textures/spidey/particles'}},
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
}
MUSIC = {'theme': 0.55, 'symbiote': 0.6, 'incursion': 0.65, 'boss': 0.55}


def sounds():
    defs = {}
    for k, (cat, vol) in SOUNDS.items():
        defs[f'spidey.{k}'] = {'category': cat, 'max_distance': 48.0,
                               'sounds': [{'name': f'sounds/spidey/{k}', 'volume': vol}]}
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
                'air': {'fog_start': 18, 'fog_end': 120, 'fog_color': '#4a1a14', 'render_distance_type': 'fixed'},
                'weather': {'fog_start': 12, 'fog_end': 90, 'fog_color': '#3a1410', 'render_distance_type': 'fixed'},
            }
        }
    })


def lang(E):
    names = {
        'altered_spider': 'Altered Spider', 'thug': 'Variant Thug', 'symbiote': 'Symbiote', 'venom': 'Venom',
        'wolverine': 'Wolverine', 'deadpool': 'Deadpool', 'web_ball': 'Web Ball', 'bullet': 'Bullet',
        'incursion_rift': 'Incursion Rift', 'incursion_core': 'Incursion Core', 'incursion_planet': 'Colliding Earth',
        'echo_fragment': 'Echo Fragment', 'meteor': 'Meteor',
    }
    lines = ['## Spider-Man: Incursion (unofficial fan add-on)']
    for k, v in names.items():
        lines.append(f'entity.spidey:{k}.name={v}')
        lines.append(f'item.spawn_egg.entity.spidey:{k}.name=Spawn {v}')
    for base in (BP, RP):
        write(base, 'texts/en_US.lang', '\n'.join(lines) + '\n')
        write(base, 'texts/languages.json', ['en_US'])
    write(BP, 'texts/en_US.lang', '\n'.join(lines + [
        'pack.name=Spider-Man: Incursion (Behavior)',
        'pack.description=Unofficial fan-made Spider-Man adventure.',
    ]) + '\n')


# ---------------------------------------------------------------- custom UI
TAG = '§s§p§d§r'


def ui():
    """Override the vanilla server form so ActionForms whose title starts with TAG render
    with the SPIDER-OS theme; every other add-on's forms keep the vanilla look."""
    is_ours = f"(not ((#title_text - '{TAG}') = #title_text))"
    not_ours = f"((#title_text - '{TAG}') = #title_text)"
    vis = lambda expr: [{'binding_name': '#title_text'},
                        {'binding_type': 'view', 'source_property_name': expr, 'target_property_name': '#visible'}]
    coll = lambda name, override=None: dict({'binding_name': name, 'binding_type': 'collection',
                                             'binding_collection_name': 'form_buttons'},
                                            **({'binding_name_override': override} if override else {}))

    def state(tex, text_color):
        return {
            'type': 'image', 'texture': tex, 'size': ['100%', '100%'],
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
                    'shadow': True, 'size': ['100% - 32px', 'default'], 'offset': [28, 0],
                    'anchor_from': 'left_middle', 'anchor_to': 'left_middle', 'text_alignment': 'left',
                    'font_type': 'smooth',
                    'bindings': [coll('#form_button_text')],
                }},
            ]
        }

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
        'long_form': {
            'type': 'panel',
            'size': [0, 0],
            'controls': [
                {'vanilla@server_form.spidey_vanilla_long_form': {}},
                {'spidey@server_form.spidey_form': {}},
            ]
        },
        'spidey_form': {
            'type': 'panel',
            'size': [320, 206],
            'layer': 2,
            'bindings': vis(is_ours),
            'controls': [
                {'shade': {'type': 'image', 'texture': 'textures/ui/Black', 'alpha': 0.55, 'size': [2000, 2000],
                           'layer': 0}},
                {'bg': {'type': 'image', 'texture': 'textures/spidey/ui/panel', 'size': ['100%', '100%'], 'layer': 1}},
                {'web': {'type': 'image', 'texture': 'textures/spidey/ui/web', 'size': [110, 110], 'alpha': 0.22,
                         'anchor_from': 'bottom_right', 'anchor_to': 'bottom_right', 'offset': [-4, -4], 'layer': 2}},
                {'header': {
                    'type': 'image', 'texture': 'textures/spidey/ui/header', 'size': ['100% - 8px', 26],
                    'offset': [0, 4], 'anchor_from': 'top_middle', 'anchor_to': 'top_middle', 'layer': 3,
                    'controls': [
                        {'logo': {'type': 'image', 'texture': 'textures/spidey/ui/logo', 'size': [20, 20],
                                  'offset': [4, 0], 'anchor_from': 'left_middle', 'anchor_to': 'left_middle',
                                  'layer': 4}},
                        {'title': {
                            'type': 'label', 'text': '#spidey_title', 'font_type': 'MinecraftTen',
                            'font_scale_factor': 1.0, 'color': [1, 1, 1], 'shadow': True, 'layer': 4,
                            'offset': [28, 0], 'size': ['100% - 60px', 'default'],
                            'anchor_from': 'left_middle', 'anchor_to': 'left_middle',
                            'bindings': [{'binding_name': '#title_text'},
                                         {'binding_type': 'view',
                                          'source_property_name': f"(#title_text - '{TAG}')",
                                          'target_property_name': '#spidey_title'}],
                        }},
                        {'close@common.close_button': {'$close_button_offset': [-3, 0], 'anchor_from': 'right_middle',
                                                       'anchor_to': 'right_middle', 'layer': 5}},
                    ]
                }},
                {'content': {
                    'type': 'panel', 'size': ['100% - 12px', '100% - 38px'], 'offset': [0, 33],
                    'anchor_from': 'top_middle', 'anchor_to': 'top_middle', 'layer': 3,
                    'controls': [{'scroll@common.scrolling_panel': {
                        'anchor_to': 'top_left', 'anchor_from': 'top_left', '$show_background': False,
                        'size': ['100%', '100%'],
                        '$scrolling_content': 'server_form.spidey_scroll_content',
                        '$scroll_size': [5, '100% - 4px'],
                        '$scrolling_pane_size': ['100% - 4px', '100% - 2px'],
                        '$scrolling_pane_offset': [2, 0],
                        '$scroll_bar_right_padding_size': [0, 0],
                    }}]
                }},
            ]
        },
        'spidey_scroll_content': {
            'type': 'stack_panel', 'size': ['100% - 6px', '100%c'], 'orientation': 'vertical',
            'anchor_from': 'top_left', 'anchor_to': 'top_left',
            'controls': [
                {'body': {'type': 'panel', 'size': ['100%', '100%c + 4px'], 'controls': [
                    {'text': {'type': 'label', 'text': '#form_text', 'color': [0.92, 0.9, 0.95], 'shadow': False,
                              'font_type': 'smooth', 'size': ['100% - 6px', 'default'], 'offset': [3, 2],
                              'anchor_from': 'top_left', 'anchor_to': 'top_left'}}]}},
                {'buttons': {
                    'type': 'stack_panel', 'size': ['100%', '100%c'], 'orientation': 'vertical',
                    'factory': {'name': 'buttons', 'control_ids': {
                        'button': '@server_form.spidey_button',
                        'label': '@server_form.spidey_label',
                        'header': '@server_form.spidey_header',
                        'divider': '@server_form.spidey_divider'}},
                    'collection_name': 'form_buttons',
                    'bindings': [{'binding_name': '#form_button_contents',
                                  'binding_name_override': '#collection_length'}],
                }},
            ]
        },
        'spidey_button': {
            'type': 'panel', 'size': ['100%', 30],
            'controls': [{'btn@common.button': {
                'size': ['100%', 27], 'anchor_from': 'top_middle', 'anchor_to': 'top_middle',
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
        'spidey_btn_default': state('textures/spidey/ui/btn_default', [1, 1, 1]),
        'spidey_btn_hover': state('textures/spidey/ui/btn_hover', [1, 0.93, 0.55]),
        'spidey_btn_pressed': state('textures/spidey/ui/btn_pressed', [0.85, 0.85, 0.9]),
        'spidey_label': {
            'type': 'panel', 'size': ['100%', '100%c + 4px'],
            'controls': [{'l': {'type': 'label', 'text': '#form_button_text', 'color': [0.85, 0.85, 0.92],
                                'font_type': 'smooth', 'size': ['100% - 6px', 'default'], 'offset': [3, 2],
                                'anchor_from': 'top_left', 'anchor_to': 'top_left',
                                'bindings': [coll('#form_button_text')]}}]
        },
        'spidey_header': {
            'type': 'panel', 'size': ['100%', '100%c + 6px'],
            'controls': [{'l': {'type': 'label', 'text': '#form_button_text', 'color': [1.0, 0.82, 0.3],
                                'font_type': 'MinecraftTen', 'shadow': True, 'size': ['100% - 6px', 'default'],
                                'offset': [3, 4], 'anchor_from': 'top_left', 'anchor_to': 'top_left',
                                'bindings': [coll('#form_button_text')]}}]
        },
        'spidey_divider': {
            'type': 'panel', 'size': ['100%', 7],
            'controls': [{'line': {'type': 'image', 'texture': 'textures/ui/White', 'color': [0.75, 0.1, 0.12],
                                   'alpha': 0.8, 'size': ['100% - 10px', 1]}}]
        },
    }
    write(RP, 'ui/server_form.json', data)


def functions():
    """/function spidey/complete_all (and friends): handy for players who prefer commands."""
    fns = {
        'complete_all': ['# Spider-Man: Incursion - finish every saga and unlock every reward (sagas stay replayable)',
                         'scriptevent spidey:complete_all'],
        'menu': ['# Open Spider-OS', 'scriptevent spidey:form'],
        'powers': ['# Get spider powers right away', 'scriptevent spidey:powers'],
    }
    for name, lines in fns.items():
        write(BP, f'functions/spidey/{name}.mcfunction', '\n'.join(lines) + '\n')


def main():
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
    sounds()
    fog()
    lang(E)
    ui()
    print('packs ok')


if __name__ == '__main__':
    main()
