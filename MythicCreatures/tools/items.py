"""Custom items: trophies, weapons, the King's crown, charms and boss-summoning relics."""
import os

from icons import draw, orb, overlay
from modelkit import Model, Mat, ramp, dump
from creatures.palette import GOLD

ITEM_FORMAT = '1.21.90'
NS = 'mythic'

# --------------------------------------------------------------------------- icons ---
FEATHER = ['.............kk.', '............kwwk', '...........kwbwk', '..........kwbwk.', '.........kwbbwk.',
           '........kwbbwk..', '.......kwbbwk...', '......kwbbwk....', '.....kwbbwk.....', '....kwbbwk......',
           '...kwbwwk.......', '...kwwkk........', '..kqk...........', '.kqk............', '.kk.............']

ICONS = {
    'minotaur_horn': (['............kk..', '...........kdk..', '..........kddk..', '..........kswk..',
                       '.........kswk...', '........kswwk...', '.......ksswk....', '......ksswwk....',
                       '.....kgsswk.....', '....kggswwk.....', '...kbbgwwk......', '..kbbbgwk.......',
                       '..kbbbkk........', '...kkk..........'],
                      {'w': '#e6dcc0', 's': '#bfae8a', 'd': '#4a3a2c', 'b': '#6e4a2c', 'g': '#e2b53c'}),
    'labrys': (['.......kk.......', '..kkk.kggk.kkk..', '.kmmmkkggkkmmmk.', 'kmllmmkwwkmmllmk',
                'kmlmmmkwwkmmmlmk', 'kmlmmmkwwkmmmlmk', 'kmllmmkwwkmmllmk', '.kmmmkkwwkkmmmk.',
                '..kkk.kwwk.kkk..', '......kbbk......', '......kwwk......', '......kbbk......',
                '......kwwk......', '......kbbk......', '.......kk.......'],
               {'w': '#7a5530', 'b': '#3f2b1c', 'm': '#9aa1a8', 'l': '#dfe4e8', 'g': '#e2b53c'}),
    'basilisk_scale': (['......kkkk......', '....kkllggkk....', '...klllggggdk...', '...kllggggddk...',
                        '..klgggggggddk..', '..klggggggdddk..', '..kgggggggdddk..', '..kggggggddddk..',
                        '...kgggggdddk...', '...kggggdddk....', '....kgggddk.....', '.....kgddk......',
                        '......kdk.......', '.......k........'],
                       {'l': '#b8e07a', 'g': '#5c9a32', 'd': '#2f5a22'}),
    'basilisk_fang': (['....kkkk........', '...kwwwwk.......', '...kwwwwsk......', '....kwwwsk......',
                       '....kwwwsk......', '.....kwwsk......', '.....kwwsk......', '......kwsk......',
                       '......kwsk......', '.......ksk......', '.......kvk......', '........v.......',
                       '........v.......'],
                      {'w': '#efe9d6', 's': '#bdb59a', 'v': '#7bd13a'}),
    'venomfang': (['.............kk.', '............kwk.', '...........kwgk.', '..........kwgk..',
                   '.........kwgk...', '........kwgk....', '.......kwgk.....', '...kk.kwgk......',
                   '...kbkkwgk......', '....kbwgk.......', '.....kbk........', '....kpkbk.......',
                   '...kpk.kbk......', '..kpk...kk......', '..kk............'],
                  {'w': '#efe9d6', 'g': '#5fbf2a', 'b': '#2f6a2a', 'p': '#3f2b1c'}),
    'kings_crown': (['..k....kk....k..', '.kgk..kggk..kgk.', '.kggk.kggk.kggk.', '.kgggkggggkgggk.',
                     '.kgrgggsgggrggk.', '.kggggggggggggk.', '.kddddddddddddk.', '.kggggggggggggk.',
                     '..kkkkkkkkkkkk..'],
                    {'g': '#f2c94c', 'd': '#a87e22', 'r': '#d8233a', 's': '#5ff3ff'}),
    'royal_greatsword': (['..............kk', '.............klk', '............klmk', '...........klmk.',
                          '..........klmk..', '.........klmk...', '........klmk....', '...k...klmk.....',
                          '...kk.klmk......', '....kgsmk.......', '.....kgk........', '....kpkgk.......',
                          '...kpk..kk......', '..kpk...........', '..kk............'],
                         {'l': '#c9d1d8', 'm': '#5d6168', 'g': '#e2b53c', 's': '#5ff3ff', 'p': '#3a2448'}),
    'royal_sigil': (['.....kkkkkk.....', '....kggggggk....', '...kgddddddgk...', '..kgdppppppdgk..',
                     '..kgdgpggpgdgk..', '..kgdggggggdgk..', '..kgdggggggdgk..', '..kgdppppppdgk..',
                     '...kgddddddgk...', '....kggggggk....', '.....kkkkkk.....', '......kppk......',
                     '.....kpk.kpk....', '.....kk...kk....'],
                    {'g': '#f2c94c', 'd': '#a87e22', 'p': '#5a2468'}),
    'kraken_tentacle': (['.........kkkk...', '........kppppk..', '.......kpkkkpk..', '.......kpk.kpk..',
                         '.......kpk.kk...', '......kppk......', '......kpsk......', '.....kppk.......',
                         '.....kpsk.......', '....kpppk.......', '...kppspk.......', '..kppppk........',
                         '..kpspk.........', '..kkkk..........'],
                        {'p': '#8c3a5a', 's': '#e8b8c0'}),
    'griffin_feather': (FEATHER, {'w': '#efe7d6', 'b': '#8a5a2b', 'q': '#d8c8a0'}),
    'phoenix_feather': (FEATHER, {'w': '#ffc436', 'b': '#d4401c', 'q': '#ffe9a0'}),
    'unicorn_horn': (['..............k.', '.............kwk', '............kwsk', '...........kwsk.',
                      '..........kswk..', '.........kwwsk..', '........kswsk...', '.......kwwsk....',
                      '......kswwk.....', '.....kwwssk.....', '....kswwsk......', '...kwwswk.......',
                      '...kswwk........', '..kgggk.........', '..kggk..........', '...kk...........'],
                     {'w': '#f8f0d4', 's': '#d9b860', 'g': '#e2b53c'}),
    'wendigo_heart': (['...kkk....kkk...', '..krrrk..krrrk..', '.krlrrrkkrrrrdk.', '.krlrfrrrrrrrdk.',
                       '.krrrrfrrrfrrdk.', '.krrrrrfrfrrddk.', '..krrrrrfrrddk..', '...krrrrfrrdk...',
                       '....krrrfrdk....', '.....krrrdk.....', '......krdk......', '.......kk.......'],
                      {'r': '#7a1c22', 'l': '#b83a3a', 'd': '#3f0c12', 'f': '#bfeaff'}),
    'wendigo_antler': (['..k.......k.....', '.kak.....kak....', '.kak..k..kak....', '..kak.kakkak....',
                        '..kaakkakak.....', '...kaaaaak......', '....kaaak.......', '.....kak........',
                        '.....kak........', '....kaak........', '....kak.........', '....kak.........',
                        '....kbbk........', '.....kk.........'],
                       {'a': '#7a6248', 'b': '#d6cfba'}),
    'centaur_hoof': (['.....kkkkkk.....', '....kffffffk....', '....kfFfffFk....', '....khhhhhhk....',
                      '...khhhhhhhhk...', '...khHhhhhhhk...', '..khHhhhhhhhhk..', '..khhhhhhhhhhk..',
                      '..kddddddddddk..', '..kgggggggggk...', '...kkkkkkkkk....'],
                     {'f': '#7a4e2d', 'F': '#5a3820', 'h': '#3b3632', 'H': '#6a625a', 'd': '#26221f',
                      'g': '#c8ccd0'}),
    # boss summoning relics
    'minotaur_totem': (['.kk..........kk.', 'kwwk........kwwk', '.kwwk......kwwk.', '..kwwkkkkkkwwk..',
                        '...kkbbbbbbkk...', '...kbbbbbbbbk...', '...kbrbbbbrbk...', '...kbbbbbbbbk...',
                        '....kbbbbbbk....', '....kbnnnnbk....', '....kbnggnbk....', '.....kbbbbk.....',
                        '......kkkk......', '......kddk......', '.....kddddk.....', '.....kkkkkk.....'],
                       {'w': '#e6dcc0', 'b': '#6b4a30', 'r': '#ff3b1f', 'n': '#4a3020', 'g': '#e2b53c',
                        'd': '#8a8a8a'}),
    'royal_decree': (['..kkkkkkkkkkk...', '.kbbbbbbbbbbbk..', '..kcccccccccck..', '..kcdddddddcck..',
                      '..kccccccccck...', '..kcdddddddcck..', '..kccccccccck...', '..kcddddddcck...',
                      '..kcccccppccck..', '..kccccpPPpcck..', '..kcccccppcck...', '.kbbbbbbbbbbbk..',
                      '..kkkkkkkkkkk...'],
                     {'b': '#c8b88a', 'c': '#efe3bd', 'd': '#9a8a6a', 'p': '#5a2468', 'P': '#8a3aa0'}),
    'kraken_lure': (['.....kkkkk......', '....kiiiiik.....', '...kiillliik....', '...kilwwliik....',
                     '...kilwwliik....', '...kiilllik.....', '....kiiiik......', '.....kkkk.......',
                     '......kk........', '......kmk.......', '.......km.......', '.......km...k...',
                     '........kmmmk...', '.........kkk....'],
                    {'i': '#1f5d74', 'l': '#5fe8ff', 'w': '#eaffff', 'm': '#9aa1a8'}),
    'giants_effigy': (['.....kkkkkk.....', '....kssssssk....', '...kssssssssk...', '...kskkkkkksk...',
                       '...kskwwrwwksk..', '...kskwrRrwksk..', '...kskkkkkksk...', '...kssssssssk...',
                       '...ksmmssmmssk..', '....kssssssk....', '....ksskkssk....', '...kssk..kssk...',
                       '...kkkk..kkkk...'],
                      {'s': '#7d7d7d', 'm': '#5d7a3a', 'w': '#f2efe6', 'r': '#ff8a1f', 'R': '#141010'}),
    'wendigo_effigy': (['.k...........k..', '.kk.k.....k.kk..', '..kkk.....kkk...', '...kk.....kk....',
                        '....kkbbbbkk....', '.....kbwwbk.....', '.....kbbbbk.....', '......kbbk......',
                        '...kkkkbbkkkk...', '......kbbk......', '......kbbk......', '.....kbkkbk.....',
                        '....kbk..kbk....', '....kk....kk....'],
                       {'b': '#d6cfba', 'w': '#8ff0ff'}),
}


def build_icons():
    out = {k: draw(rows, pal) for k, (rows, pal) in ICONS.items()}
    out['abyssal_pearl'] = orb('#1f6f86', '#8ff6ff', '#0a1f33', rx=5, ry=5)
    eye = orb('#efeae0', '#ffffff', '#b8a99a', rx=5.5, ry=5.5)
    out['cyclops_eye'] = overlay(eye, ['................'] * 5 + [
        '......kkk.......', '.....kooork.....', '.....korRok.....', '.....kooook.....', '......kkk.......'],
        {'o': '#ff8a1f', 'r': '#c85010', 'R': '#141010'})
    out['basilisk_egg'] = orb('#5c9a32', '#b8e07a', '#244a1c', rx=4.6, ry=6.2, cy=8,
                              spots={(6, 5): '#2f5a22', (9, 9): '#2f5a22', (5, 10): '#2f5a22',
                                     (8, 12): '#2f5a22', (10, 6): '#d8f0a0'})
    out['phoenix_ember'] = overlay(orb('#ff7a1a', '#ffe38a', '#8a1a0a', rx=5, ry=5, cy=8.5), [
        '.......k........', '......kyk..k....', '.....kyok.kyk...', '.....kyok.kyk...'],
        {'y': '#ffd24a', 'o': '#ff7a1a'})
    return out


# --------------------------------------------------------------------------- items ---
def _base(name, icon, stack=64, category='items', rarity=None, glint=False, offhand=False):
    c = {
        'minecraft:icon': {'textures': {'default': f'{NS}_{icon}'}},
        'minecraft:display_name': {'value': f'item.{NS}:{name}.name'},
        'minecraft:max_stack_size': {'value': stack},
    }
    if rarity:
        c['minecraft:rarity'] = {'value': rarity}
    if glint:
        c['minecraft:glint'] = {'value': True}
    if offhand:
        c['minecraft:allow_off_hand'] = {'value': True}
    return c, category


def _weapon(damage, durability, slot, repair_items, repair_amount, enchant=14, tags=()):
    c = {
        'minecraft:hand_equipped': {'value': True},
        'minecraft:damage': {'value': damage},
        'minecraft:durability': {'max_durability': durability, 'damage_chance': {'min': 60, 'max': 100}},
        'minecraft:enchantable': {'slot': slot, 'value': enchant},
        'minecraft:repairable': {'repair_items': [{'items': list(repair_items), 'repair_amount': repair_amount}]},
        'minecraft:can_destroy_in_creative': {'value': False},
    }
    if tags:
        c['minecraft:tags'] = {'tags': list(tags)}
    return c


def _cooldown(category, seconds):
    return {'minecraft:cooldown': {'category': f'{NS}:{category}', 'duration': seconds, 'type': 'use'}}


def _food(nutrition, saturation, seconds=1.6):
    return {
        'minecraft:food': {'nutrition': nutrition, 'saturation_modifier': saturation, 'can_always_eat': True},
        'minecraft:use_modifiers': {'use_duration': seconds, 'movement_modifier': 0.35},
        'minecraft:use_animation': 'eat',
    }


ITEMS = [
    # id, display name, extra components, base kwargs
    ('minotaur_horn', 'Minotaur War Horn', lambda: _cooldown('war_horn', 60), dict(stack=1, rarity='rare')),
    ('labrys', 'Labrys', lambda: _weapon(11, 1400, 'axe', ['mythic:minotaur_horn', 'minecraft:iron_ingot'],
                                          'query.max_durability * 0.25'), dict(stack=1, category='equipment',
                                                                               rarity='epic')),
    ('basilisk_scale', 'Basilisk Scale', lambda: _cooldown('scale_ward', 20), dict(stack=64, rarity='uncommon')),
    ('basilisk_fang', 'Basilisk Fang', lambda: {}, dict(stack=16, rarity='rare')),
    ('venomfang', 'Venomfang', lambda: _weapon(9, 1100, 'sword', ['mythic:basilisk_scale'],
                                                'query.max_durability * 0.3', tags=['minecraft:is_sword']),
     dict(stack=1, category='equipment', rarity='epic')),
    ('kings_crown', "Fallen King's Crown", lambda: {
        'minecraft:wearable': {'slot': 'slot.armor.head', 'protection': 4},
        'minecraft:durability': {'max_durability': 700},
        'minecraft:enchantable': {'slot': 'armor_head', 'value': 25},
        'minecraft:repairable': {'repair_items': [{'items': ['minecraft:gold_ingot', 'mythic:royal_sigil'],
                                                   'repair_amount': 'query.max_durability * 0.25'}]},
    }, dict(stack=1, category='equipment', rarity='epic')),
    ('royal_greatsword', 'Royal Greatsword', lambda: {
        **_weapon(13, 2200, 'sword', ['mythic:royal_sigil', 'minecraft:diamond'], 'query.max_durability * 0.25',
                  enchant=18, tags=['minecraft:is_sword']), **_cooldown('soul_lightning', 6)},
     dict(stack=1, category='equipment', rarity='epic')),
    ('royal_sigil', 'Royal Sigil', lambda: {}, dict(stack=64, rarity='uncommon')),
    ('kraken_tentacle', 'Kraken Tentacle', lambda: _food(5, 0.8), dict(stack=64, rarity='uncommon')),
    ('abyssal_pearl', 'Abyssal Pearl', lambda: {}, dict(stack=1, rarity='epic', glint=True, offhand=True)),
    ('cyclops_eye', 'Cyclops Eye', lambda: {}, dict(stack=1, rarity='rare', offhand=True)),
    ('griffin_feather', 'Griffin Feather', lambda: {}, dict(stack=16, rarity='rare', offhand=True)),
    ('phoenix_feather', 'Phoenix Feather', lambda: {}, dict(stack=16, rarity='epic', glint=True)),
    ('unicorn_horn', 'Unicorn Horn', lambda: {**_cooldown('purify', 40), 'minecraft:hand_equipped': {'value': True},
                                              'minecraft:damage': {'value': 7}},
     dict(stack=1, rarity='epic', glint=True)),
    ('wendigo_heart', 'Wendigo Heart', lambda: _food(8, 1.0, 2.0), dict(stack=16, rarity='rare')),
    ('wendigo_antler', 'Wendigo Antler', lambda: {}, dict(stack=16, rarity='uncommon', offhand=True)),
    ('centaur_hoof', 'Centaur Hoof', lambda: {}, dict(stack=1, rarity='rare', offhand=True)),
    # summoning relics (script spawns the boss in front of the player)
    ('minotaur_totem', 'Labyrinth Totem', lambda: {}, dict(stack=16, rarity='epic')),
    ('basilisk_egg', 'Basilisk Egg', lambda: {}, dict(stack=16, rarity='epic')),
    ('royal_decree', 'Royal Decree', lambda: {}, dict(stack=16, rarity='epic')),
    ('kraken_lure', 'Abyssal Lure', lambda: {}, dict(stack=16, rarity='epic')),
    ('giants_effigy', "Giant's Effigy", lambda: {}, dict(stack=16, rarity='epic')),
    ('phoenix_ember', 'Phoenix Ember', lambda: {}, dict(stack=16, rarity='epic', glint=True)),
    ('wendigo_effigy', 'Wendigo Effigy', lambda: {}, dict(stack=16, rarity='epic')),
]


def item_json(name, display, extra, kw):
    comps, category = _base(name, name, **kw)
    comps.update(extra())
    return {'format_version': ITEM_FORMAT, 'minecraft:item': {
        'description': {'identifier': f'{NS}:{name}', 'menu_category': {'category': category}},
        'components': comps}}


# ------------------------------------------------------------------------- recipes ---
def shaped(name, pattern, key, count=1, unlock=None):
    return {'format_version': '1.21.90', 'minecraft:recipe_shaped': {
        'description': {'identifier': f'{NS}:{name}'},
        'tags': ['crafting_table'],
        'pattern': pattern,
        'key': {k: {'item': v} for k, v in key.items()},
        'unlock': [{'item': unlock}] if unlock else {'context': 'AlwaysUnlocked'},
        'result': {'item': f'{NS}:{name}', 'count': count},
    }}


RECIPES = [
    shaped('labrys', ['IHI', 'ISI', ' S '], {'I': 'minecraft:iron_ingot', 'H': 'mythic:minotaur_horn',
                                              'S': 'minecraft:stick'}, unlock='mythic:minotaur_horn'),
    shaped('venomfang', ['F', 'C', 'S'], {'F': 'mythic:basilisk_fang', 'C': 'mythic:basilisk_scale',
                                          'S': 'minecraft:stick'}, unlock='mythic:basilisk_fang'),
    shaped('minotaur_totem', ['BHB', 'HIH', 'BHB'], {'B': 'minecraft:bone_block', 'H': 'minecraft:hay_block',
                                                     'I': 'minecraft:iron_block'}),
    shaped('basilisk_egg', ['SPS', 'PEP', 'SPS'], {'S': 'minecraft:slime_ball', 'P': 'minecraft:spider_eye',
                                                   'E': 'minecraft:emerald_block'}),
    shaped('royal_decree', ['GDG', 'SCS', 'GDG'], {'G': 'minecraft:gold_ingot', 'D': 'minecraft:diamond',
                                                   'S': 'mythic:royal_sigil', 'C': 'minecraft:skeleton_skull'},
           unlock='mythic:royal_sigil'),
    shaped('kraken_lure', ['PIP', 'INI', 'PIP'], {'P': 'minecraft:prismarine_shard', 'I': 'minecraft:ink_sac',
                                                  'N': 'minecraft:nautilus_shell'}),
    shaped('giants_effigy', ['MRM', 'RER', 'MRM'], {'M': 'minecraft:mossy_cobblestone', 'R': 'minecraft:raw_iron',
                                                    'E': 'minecraft:ender_eye'}),
    shaped('phoenix_ember', ['BGB', 'GFG', 'BGB'], {'B': 'minecraft:blaze_rod', 'G': 'minecraft:gold_ingot',
                                                    'F': 'minecraft:fire_charge'}),
    shaped('wendigo_effigy', ['BRB', 'RLR', 'BRB'], {'B': 'minecraft:bone', 'R': 'minecraft:rotten_flesh',
                                                     'L': 'minecraft:soul_lantern'}),
]


# ------------------------------------------------------------------- crown attachable ---
def crown_model():
    gold = Mat(GOLD.ramp, 'metal', base=0.62)
    band_mat = Mat(GOLD.ramp, 'metal', base=0.6,
                   params={'faces': {'up': Mat(GOLD.ramp, 'flat', alpha=0), 'down': Mat(GOLD.ramp, 'flat', alpha=0)}})
    m = Model('geometry.mythic.kings_crown_worn', seed=12)
    m.bone('head', [0, 24, 0])
    crown = m.bone('crown', [0, 32, 0], 'head')
    band = crown.cube([-4, 31, -4], [8, 2, 8], band_mat, inflate=0.6)
    gem = ['........', '.r..s..r']
    band.decal('north', gem, {'r': '#d8233a', 's': '#5ff3ff20'}, (0, 0))
    band.decal('south', gem, {'r': '#d8233a', 's': '#5ff3ff20'}, (0, 0))
    for x in (-4.6, -0.5, 3.6):
        crown.cube([x, 33.6, -4.6], [1, 2, 1], gold)
        crown.cube([x, 33.6, 3.6], [1, 2, 1], gold)
    for z in (-0.5,):
        crown.cube([-4.6, 33.6, z], [1, 2, 1], gold)
        crown.cube([3.6, 33.6, z], [1, 2, 1], gold)
    m.visible_bounds = (1, 1, (0, 1.5, 0))
    return m


def build(BP, RP, lang):
    lang.append('')
    lang.append('## Items')
    icons = build_icons()
    tex_data = {}
    for name, img in icons.items():
        p = os.path.join(RP, 'textures', 'items', 'mythic', f'{name}.png')
        os.makedirs(os.path.dirname(p), exist_ok=True)
        img.save(p)
        tex_data[f'{NS}_{name}'] = {'textures': f'textures/items/mythic/{name}'}
    for name, display, extra, kw in ITEMS:
        assert name in icons, f'missing icon {name}'
        dump(item_json(name, display, extra, kw), os.path.join(BP, 'items', f'{name}.json'))
        lang.append(f'item.{NS}:{name}.name={display}')
    dump({'resource_pack_name': 'mythic', 'texture_name': 'atlas.items', 'texture_data': tex_data},
         os.path.join(RP, 'textures', 'item_texture.json'))
    for r in RECIPES:
        rid = r['minecraft:recipe_shaped']['description']['identifier'].split(':')[1]
        dump(r, os.path.join(BP, 'recipes', f'{rid}.json'))
    # crown worn on the head
    m = crown_model()
    geo, img = m.compile()
    dump(geo, os.path.join(RP, 'models', 'entity', 'kings_crown_worn.geo.json'))
    os.makedirs(os.path.join(RP, 'textures', 'models', 'mythic'), exist_ok=True)
    img.save(os.path.join(RP, 'textures', 'models', 'mythic', 'kings_crown.png'))
    dump({'format_version': '1.10.0', 'minecraft:attachable': {'description': {
        'identifier': f'{NS}:kings_crown',
        'materials': {'default': 'armor'},
        'textures': {'default': 'textures/models/mythic/kings_crown'},
        'geometry': {'default': 'geometry.mythic.kings_crown_worn'},
        'scripts': {'parent_setup': 'variable.helmet_layer_visible = 0.0;'},
        'render_controllers': ['controller.render.mythic.crown'],
    }}}, os.path.join(RP, 'attachables', 'kings_crown.json'))
