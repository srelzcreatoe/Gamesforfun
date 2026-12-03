from modelkit import Model, Mat, ramp
from creatures.palette import GOLD, LEATHER, DARK_LEATHER, WOOD, BLACK
from anim import anim, sym, kf, look_at, SPEED, DIST, LIFE
import common as C

NAME = 'centaur'
A = f'animation.mythic.{NAME}'

BAY = dict(coat='#7a4e2d', hair='#2c1f17', skin='#c8916a')
GREY = dict(coat='#b4aca0', hair='#ece6da', skin='#d8a882')


def _build(p):
    COAT = Mat(ramp(p['coat'], 6, 0.5, 1.3), 'fur', base=0.56)
    HAIR = Mat(ramp(p['hair'], 6, 0.5, 1.5), 'fur', base=0.52)
    SKIN = Mat(ramp(p['skin'], 6, 0.55, 1.15), 'skin', base=0.58)
    HOOF = Mat(ramp('#3b3632', 6, 0.5, 1.5), 'horn', base=0.5)
    FLETCH = Mat(ramp('#e8e4da', 6, 0.6, 1.05), 'feathers', base=0.6, params={'feather_w': 1, 'feather_h': 1})
    STRING = Mat(ramp('#efeae0', 6, 0.7, 1.0), 'flat', base=0.6)

    m = Model('geometry.mythic.centaur', seed=52)
    m.bone('root', [0, 0, 0])
    body = m.bone('body', [0, 16, 0], 'root')
    body.cube([-5, 11, -9], [10, 10, 20], COAT)
    body.cube([-5.5, 18.5, -1], [11, 2, 5], LEATHER, inflate=0.05)       # saddle blanket strap
    tail = m.bone('tail', [0, 20, 11], 'body', rotation=[30, 0, 0])
    tail.cube([-1.5, 8, 10], [3, 12, 3], HAIR)
    for nm, x, z in (('leg_front_r', -3, -6.5), ('leg_back_r', -3, 7.5)):
        leg = m.bone(nm, [x, 11, z], 'body')
        leg.cube([x - 1.5, 2, z - 1.5], [3, 9, 3], COAT)
        leg.cube([x - 1.5, 0, z - 1.5], [3, 2, 3], HOOF, inflate=0.15)
        leg.cube([x - 1.5, 2, z - 1.5], [3, 2, 3], HAIR, inflate=0.1)  # fetlock feathering
    # human torso rising from the withers
    torso = m.bone('torso', [0, 20, -6.5], 'body')
    torso.cube([-3.5, 19, -9], [7, 4, 4], SKIN)
    belt = torso.cube([-4, 20, -9.5], [8, 2, 5], DARK_LEATHER, inflate=0.1)
    belt.decal('north', ['........', '...GG...'], {'G': '#e2b53c'}, ('top', 0))
    ch = torso.cube([-4, 23, -9.5], [8, 9, 5], SKIN)
    ch.decal('north', ['d.......', '.d......', '..d.....', '...d....', '....d...', '.....d..', '......d.',
                       '.......d'], {'d': '#5a3a22'}, ('top', 0))
    ch.decal('south', ['.......d', '......d.', '.....d..', '....d...', '...d....', '..d.....', '.d......',
                       'd.......'], {'d': '#5a3a22'}, ('top', 0))
    quiver = torso.cube([0.5, 24, -4.3], [3, 9, 3], LEATHER)
    torso.cube([0.75, 33, -4.05], [2.5, 2, 2.5], FLETCH)
    head = m.bone('head', [0, 32, -7], 'torso')
    face = head.cube([-4, 32, -11], [8, 8, 8], SKIN)
    face.decal('north', ['........', '........', '.dd..dd.', '.bw..wb.', '........', '........', '........',
                         '........'], {'b': '#3a2a1e', 'w': '#f2efe6', 'd': p['hair']}, ('top', 0))
    head.cube([-4, 38, -11], [8, 2.5, 8], HAIR, inflate=0.3)            # hair cap
    head.cube([-4, 29, -7], [8, 8, 4], HAIR, inflate=0.25)              # long hair down the back
    head.cube([-3, 29.5, -11.6], [6, 3.5, 2], HAIR)                      # beard
    head.cube([-4, 38, -11], [8, 1, 8], GOLD, inflate=0.45)             # circlet
    arm = m.bone('arm_r', [-5, 31, -7], 'torso')
    arm.cube([-7, 20, -8.5], [3, 12, 3], SKIN)
    arm.cube([-7, 20, -8.5], [3, 4, 3], LEATHER, inflate=0.2)           # bracer
    arm.cube([-7.5, 29, -9], [4, 3, 4], LEATHER, inflate=0.1)           # shoulder guard
    m.mirror()
    # longbow carried in the left hand, long axis along z so it stands upright when aimed
    bow = m.bone('bow', [5.5, 21, -7], 'arm_l')
    bow.cube([5, 18.5, -8], [1, 2, 2], DARK_LEATHER)
    bow.cube([5, 19, -15], [1, 1, 7], WOOD, pivot=[5.5, 19.5, -8], rotation=[-14, 0, 0])
    bow.cube([5, 19, -6], [1, 1, 7], WOOD, pivot=[5.5, 19.5, -6], rotation=[14, 0, 0])
    bow.cube([5.5, 21.2, -14.5], [0, 1, 15], STRING)
    m.visible_bounds = (4, 4, (0, 1.5, 0))
    return m


def model():
    return _build(BAY)


def variants():
    return [('grey', _build(GREY))]


def animations():
    F = 40
    g = f'math.cos({DIST} * {F})'
    walk = {}
    sym(walk, 'leg_front_r', rotation=[f'{{P}}{g} * 38 * {SPEED}', 0, 0], phase_flip=True)
    sym(walk, 'leg_back_r', rotation=[f'-({{P}}{g}) * 38 * {SPEED}', 0, 0], phase_flip=True)
    walk['tail'] = {'rotation': [f'math.abs({g}) * 15 * {SPEED}', f'{g} * 10 * {SPEED}', 0]}
    walk['torso'] = {'rotation': [f'math.sin({DIST} * {F * 2}) * 3 * {SPEED}', 0, 0]}
    sym(walk, 'arm_r', rotation=[f'{{P}}{g} * 20 * {SPEED}', 0, 0], phase_flip=True)
    idle = {
        'tail': {'rotation': [0, f'math.sin({LIFE} * 60) * 12', 0]},
        'torso': {'rotation': [f'math.sin({LIFE} * 60) * 1.5', 0, 0]},
    }
    aim = {
        'arm_l': {'rotation': [-85, -10, 0]},
        'arm_r': {'rotation': [-90, 35, 0]},
        'torso': {'rotation': [0, 10, 0]},
    }
    volley = {
        'torso': {'rotation': kf((0, [0, 0, 0]), (0.3, [-15, 0, 0]), (0.9, [-15, 0, 0]), (1.2, [0, 0, 0]))},
        'arm_l': {'rotation': kf((0, [-85, -10, 0]), (0.3, [-130, -10, 0]), (0.9, [-130, -10, 0]),
                                 (1.2, [-85, -10, 0]))},
        'arm_r': {'rotation': kf((0, [-90, 35, 0]), (0.3, [-130, 35, 0]), (0.9, [-130, 35, 0]),
                                 (1.2, [-90, 35, 0]))},
    }
    kick = {'body': {'rotation': kf((0, [0, 0, 0]), (0.25, [-6, 0, 0]), (0.45, [8, 0, 0]), (0.8, [0, 0, 0]))},
            'leg_back_r': {'rotation': kf((0, [0, 0, 0]), (0.25, [-20, 0, 0]), (0.45, [70, 0, 0]),
                                          (0.8, [0, 0, 0]))},
            'leg_back_l': {'rotation': kf((0, [0, 0, 0]), (0.25, [-20, 0, 0]), (0.45, [70, 0, 0]),
                                          (0.8, [0, 0, 0]))}}
    rear = {'body': {'rotation': kf((0, [0, 0, 0]), (0.4, [-35, 0, 0]), (1.0, [-35, 0, 0]), (1.4, [0, 0, 0])),
                     'position': kf((0, [0, 0, 0]), (0.4, [0, 4, 0]), (1.0, [0, 4, 0]), (1.4, [0, 0, 0]))},
            'torso': {'rotation': kf((0, [0, 0, 0]), (0.4, [25, 0, 0]), (1.0, [25, 0, 0]), (1.4, [0, 0, 0]))}}
    sym(rear, 'leg_front_r', rotation=kf((0, [0, 0, 0]), (0.4, [-60, 0, 0]), (0.7, [-20, 0, 0]),
                                         (1.0, [-60, 0, 0]), (1.4, [0, 0, 0])))
    sym(rear, 'leg_back_r', rotation=kf((0, [0, 0, 0]), (0.4, [35, 0, 0]), (1.0, [35, 0, 0]), (1.4, [0, 0, 0])))
    return {
        f'{A}.idle': anim(True, idle),
        f'{A}.walk': anim(True, walk),
        f'{A}.look': look_at('head', 35, 60),
        f'{A}.aim': anim(True, aim),
        f'{A}.volley': anim(False, volley, length=1.2),
        f'{A}.kick': anim(False, kick, length=0.8),
        f'{A}.rear': anim(False, rear, length=1.4),
    }


def controllers():
    return {f'controller.animation.mythic.{NAME}.aim': {
        'initial_state': 'default',
        'states': {
            'default': {'transitions': [{'aiming': 'query.has_target'}]},
            'aiming': {'animations': ['aim'], 'blend_transition': 0.2,
                       'transitions': [{'default': '!query.has_target'}]},
        },
    }}


def client():
    return C.client_entity(
        NAME,
        geometry={'default': 'geometry.mythic.centaur'},
        textures={'default': 'textures/entity/mythic/centaur', 'variant': 'textures/entity/mythic/centaur_grey'},
        materials={'default': 'entity_alphatest'},
        animations={'idle': f'{A}.idle', 'walk': f'{A}.walk', 'look': f'{A}.look', 'aim': f'{A}.aim',
                    'aim_controller': f'controller.animation.mythic.{NAME}.aim'},
        animate=['idle', 'walk', 'look', 'aim_controller'],
        render_controllers=['controller.render.mythic.variant'],
        egg=('#7a4e2d', '#c8916a'),
    )


def behavior():
    hostile_mobs = {'all_of': [
        {'test': 'is_family', 'subject': 'other', 'value': 'monster'},
        {'test': 'is_family', 'subject': 'other', 'operator': '!=', 'value': 'creeper'},
        {'test': 'is_family', 'subject': 'other', 'operator': '!=', 'value': 'enderman'},
        {'test': 'is_family', 'subject': 'other', 'operator': '!=', 'value': 'mythic_boss'},
    ]}
    comps = C.merge(
        C.families('centaur', 'mythic', 'mob'),
        C.health(80),
        {'minecraft:attack': {'damage': 7}},
        C.base_mob(1.2, 2.6, speed=0.3, follow=32, kb_resist=0.5),
        C.nav_walk(),
        {'minecraft:movement.basic': {}},
        C.loot(NAME),
        C.xp(20),
        {'minecraft:shooter': {'def': 'minecraft:arrow', 'power': 1.8}},
        {'minecraft:variant': {'value': 0}},
        {'minecraft:healable': {'items': [{'item': 'minecraft:apple', 'heal_amount': 6},
                                          {'item': 'minecraft:golden_apple', 'heal_amount': 20},
                                          {'item': 'minecraft:golden_carrot', 'heal_amount': 10}]}},
        {'minecraft:behavior.float': {'priority': 0}},
        {'minecraft:behavior.hurt_by_target': {'priority': 1, 'alert_same_type': True}},
        {'minecraft:behavior.nearest_attackable_target': {
            'priority': 2, 'must_see': True, 'reselect_targets': True, 'within_radius': 24,
            'entity_types': [{'filters': hostile_mobs, 'max_dist': 24}]}},
        {'minecraft:behavior.ranged_attack': {
            'priority': 3, 'attack_interval_min': 1.0, 'attack_interval_max': 2.0, 'attack_radius': 20.0,
            'speed_multiplier': 1.1}},
        {'minecraft:behavior.follow_mob': {'priority': 6, 'speed_multiplier': 1.0, 'stop_distance': 5,
                                           'search_range': 16}},
        {'minecraft:behavior.tempt': {'priority': 5, 'speed_multiplier': 1.0, 'within_radius': 10,
                                      'items': ['minecraft:golden_apple', 'minecraft:golden_carrot']}},
        C.wander(7, 0.8, xz=18),
        C.look(8, 12),
    )
    groups = {
        'mythic:wild': C.despawn_default(),
        'mythic:persistent': {'minecraft:persistent': {}},
        'mythic:coat_bay': {'minecraft:variant': {'value': 0}},
        'mythic:coat_grey': {'minecraft:variant': {'value': 1}},
    }
    events = {
        'minecraft:entity_spawned': {'sequence': [
            {'add': {'component_groups': ['mythic:wild']}},
            {'randomize': [{'weight': 3, 'add': {'component_groups': ['mythic:coat_bay']}},
                           {'weight': 2, 'add': {'component_groups': ['mythic:coat_grey']}}]},
        ]},
        'mythic:persist': {'remove': {'component_groups': ['mythic:wild']},
                           'add': {'component_groups': ['mythic:persistent']}},
    }
    return C.entity(NAME, comps, groups, events)


def spawn_rules():
    return C.spawn_rule(NAME, 'animal', [
        C.cond(C.biome_any('plains', 'savanna', 'meadow'), weight=4, herd=(2, 4), light=(7, 15),
               density=(4, 0), distance=(32, 128)),
    ])


def loot():
    return {NAME: {'pools': [
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'minecraft:arrow', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 2, 'max': 8}},
                                                {'function': 'looting_enchant', 'count': {'min': 0, 'max': 2}}]}]},
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'minecraft:leather', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 3}}]}]},
        {'rolls': 1, 'conditions': [{'condition': 'killed_by_player'},
                                    {'condition': 'random_chance_with_looting', 'chance': 0.2,
                                     'looting_multiplier': 0.05}],
         'entries': [{'type': 'item', 'name': 'minecraft:bow', 'weight': 1,
                      'functions': [{'function': 'enchant_with_levels', 'levels': {'min': 10, 'max': 25},
                                     'treasure': False}]}]},
        {'rolls': 1, 'conditions': [{'condition': 'killed_by_player'},
                                    {'condition': 'random_chance_with_looting', 'chance': 0.35,
                                     'looting_multiplier': 0.05}],
         'entries': [{'type': 'item', 'name': 'mythic:centaur_hoof', 'weight': 1}]},
    ]}}


SOUNDS = {'volume': 1.0, 'pitch': [0.85, 1.0], 'events': {
    'ambient': {'sound': 'mob.horse.idle', 'pitch': [0.7, 0.8]},
    'hurt': {'sound': 'mob.horse.hit', 'pitch': [0.8, 0.9]},
    'death': {'sound': 'mob.horse.death', 'pitch': [0.8, 0.9]},
    'step': {'sound': 'mob.horse.soft', 'volume': 0.4},
    'shoot': {'sound': 'random.bow', 'pitch': [0.9, 1.1]}}}
LANG = {'name': 'Centaur'}
POSES = [
    {'label': 'rest', 'panels': [{'yaw': 35}, {'yaw': 90}, {'yaw': 200}, {'yaw': -30, 'pitch': 30},
                                 {'yaw': 50, 'anims': [['aim', 0]]}]},
    {'label': 'actions', 'texture': 'centaur_grey', 'panels': [
        {'yaw': 50, 'anims': [['walk', 0]], 'query': {'modified_move_speed': 1, 'modified_distance_moved': 2}},
        {'yaw': 80, 'anims': [['rear', 0.6]]},
        {'yaw': 120, 'anims': [['kick', 0.45]]},
        {'yaw': 30, 'anims': [['aim', 0], ['volley', 0.5]]}]},
]
