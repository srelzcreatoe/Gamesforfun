from modelkit import Model, Mat, ramp
from creatures.palette import IRON, STONE, WOOD, BONE, BLACK, DARK_LEATHER, WHITE
from anim import anim, sym, kf, look_at, attack_controller, SPEED, DIST, LIFE, swing
import common as C

NAME = 'cyclops'
A = f'animation.mythic.{NAME}'

SKIN = Mat(ramp('#8b9a9c', 6, 0.42, 1.28, hue_shift=0.03), 'skin', base=0.55)
SKIN_DARK = Mat(ramp('#6c7b7e', 6, 0.42, 1.3, hue_shift=0.03), 'skin', base=0.52)
PELT = Mat(ramp('#6b4b33', 6, 0.42, 1.3), 'fur', base=0.55)
NAIL = Mat(ramp('#3b3632', 6, 0.5, 1.5), 'horn', base=0.5)
IRIS = '#ffae1a30'


def model():
    m = Model('geometry.mythic.cyclops', seed=61)
    m.bone('root', [0, 0, 0])
    body = m.bone('body', [0, 22, 0], 'root')
    body.cube([-9, 20, -6], [18, 8, 12], SKIN_DARK)                        # hips
    pelt = body.cube([-9.5, 15, -6.5], [19, 7, 13], PELT, inflate=0.2)     # fur loincloth
    pelt.decal('north', ['...................', '.B.B.B.B.B.B.B.B.B.'], {'B': BONE.ramp[4]}, ('top', 0))
    body.cube([-10, 21, -7], [20, 2, 14], DARK_LEATHER, inflate=0.2)       # belt
    torso = m.bone('torso', [0, 28, 0], 'body', rotation=[8, 0, 0])
    belly = torso.cube([-10, 26, -8], [20, 12, 15], SKIN)
    belly.decal('north', ['....................', '.........dd.........', '....................',
                          '....................', '........dddd........'], {'d': 1}, ('top', 3))
    chest = torso.cube([-11, 37, -6], [22, 10, 13], SKIN)
    chest.decal('north', ['......................', '...ddddd......ddddd...', '..d.....d....d.....d..'],
                {'d': 1}, ('top', 2))
    torso.cube([-7, 46, -3], [14, 3, 9], SKIN_DARK)                        # neck hump

    head = m.bone('head', [0, 46, -4], 'torso')
    face = head.cube([-8, 44, -11], [16, 14, 12], SKIN)
    face.decal('north', [
        '................',
        '................',
        '................',
        '......WWWW......',
        '.....WIIIIW.....',
        '....WIIddIIW....',
        '....WIIddIIW....',
        '.....WIIIIW.....',
        '......WWWW......',
    ], {'W': WHITE, 'I': IRIS, 'd': BLACK}, ('top', 0))
    head.cube([-8.5, 55, -11.5], [17, 3, 5], SKIN_DARK)                    # heavy brow
    head.cube([-1.5, 45, -12.5], [3, 2, 2], SKIN_DARK)                     # nose
    head.cube([-1.5, 58, -8], [3, 4, 3], NAIL)                             # horn
    head.cube([-1, 62, -7.5], [2, 2, 2], NAIL)
    # eyelid hides just behind the face and slides out to blink
    eyelid = m.bone('eyelid', [0, 55, -10.9], 'head')
    eyelid.cube([-3, 49, -10.9], [6, 6, 0], SKIN_DARK)
    jaw = m.bone('jaw', [0, 45, -6], 'head')
    j = jaw.cube([-6, 41, -12], [12, 4, 8], SKIN)
    j.decal('north', ['.T........T.', '............'], {'T': WHITE}, ('top', 0))
    tusk = m.bone('tusk_r', [-4.5, 45, -11], 'jaw', rotation=[-15, 0, 10])
    tusk.cube([-5.5, 45, -12], [2, 4, 2], BONE)
    ear = m.bone('ear_r', [-8, 51, -5], 'head', rotation=[0, 25, 0])
    ear.cube([-11, 49, -6], [3, 5, 2], SKIN_DARK)

    arm = m.bone('arm_r', [-11, 44, 0], 'torso', rotation=[0, 0, 8])
    arm.cube([-17, 30, -4], [7, 15, 8], SKIN)
    arm.cube([-17.5, 39, -4.5], [8, 6, 9], PELT, inflate=0.2)              # shoulder pelt
    fore = m.bone('forearm_r', [-13.5, 30, 0], 'arm_r')
    fore.cube([-17.5, 17, -4.5], [8, 13, 9], SKIN)
    fore.cube([-17.5, 20, -4.5], [8, 3, 9], DARK_LEATHER, inflate=0.3)     # wrist wrap
    fore.cube([-17.5, 11, -4.5], [8, 6, 9], SKIN_DARK)                     # huge fist

    leg = m.bone('leg_r', [-5, 21, 0], 'root')
    leg.cube([-9.5, 11, -4], [8, 10, 8], SKIN)
    shin = m.bone('shin_r', [-5.5, 11, 0], 'leg_r')
    shin.cube([-9, 3, -3.5], [7, 8, 7], SKIN)
    shin.cube([-9.5, 0, -6], [8, 3, 9], SKIN_DARK)                         # foot
    shin.cube([-9.5, 6, -4], [8, 3, 8], PELT, inflate=0.3)                 # fur wrap
    m.mirror()
    # the club: a stone slab lashed to a log, held in the right fist
    club = m.bone('club', [-13.5, 14, 0], 'forearm_r', rotation=[55, 0, 0])
    club.cube([-15, 12.5, -16], [3, 3, 18], WOOD)
    head_ = club.cube([-17, 10.5, -30], [7, 7, 14], STONE)
    for z in (-28, -24, -20):
        club.cube([-18, 13.5, z], [9, 1, 1], IRON)
    m.visible_bounds = (6, 6, (0, 2, 0))
    return m


def animations():
    F = 20
    g = f'math.cos({DIST} * {F})'
    walk = {}
    sym(walk, 'leg_r', rotation=[f'{{P}}{g} * 30 * {SPEED}', 0, 0], phase_flip=True)
    sym(walk, 'shin_r', rotation=[f'math.max(0, {{P}}math.sin({DIST} * {F})) * 30 * {SPEED}', 0, 0], phase_flip=True)
    sym(walk, 'arm_r', rotation=[f'-({{P}}{g}) * 20 * {SPEED}', 0, 0], phase_flip=True)
    walk['body'] = {'position': [0, f'math.abs(math.sin({DIST} * {F})) * 1.2 * {SPEED}', 0],
                    'rotation': [0, 0, f'{g} * 4 * {SPEED}']}
    idle = {
        'torso': {'scale': [f'1 + math.sin({LIFE} * 70) * 0.015', 1, f'1 + math.sin({LIFE} * 70) * 0.03']},
        'eyelid': {'position': [0, 0, f'(math.mod({LIFE}, 4.5) < 0.18) ? -0.3 : 0']},
        'jaw': {'rotation': [f'2 + math.sin({LIFE} * 70) * 2', 0, 0]},
    }
    attack = {
        'arm_r': {'rotation': [f'-{swing()} * 150 + math.sin(variable.attack_time * 360) * 30', 0, 0]},
        'torso': {'rotation': [f'{swing()} * 15', f'-{swing()} * 15', 0]},
    }
    throw = {'torso': {'rotation': kf((0, [0, 0, 0]), (0.6, [-18, 0, 0]), (0.85, [22, 0, 0]), (1.4, [0, 0, 0]))}}
    sym(throw, 'arm_r', rotation=kf((0, [0, 0, 0]), (0.6, [-170, 0, 20]), (0.85, [-60, 0, 10]), (1.4, [0, 0, 0])))
    stomp = {
        'leg_r': {'rotation': kf((0, [0, 0, 0]), (0.5, [-60, 0, 0]), (0.7, [0, 0, 0]), (1.2, [0, 0, 0]))},
        'shin_r': {'rotation': kf((0, [0, 0, 0]), (0.5, [50, 0, 0]), (0.7, [0, 0, 0]))},
        'torso': {'rotation': kf((0, [0, 0, 0]), (0.5, [-10, 0, 0]), (0.7, [14, 0, 0]), (1.2, [0, 0, 0]))},
        'body': {'position': kf((0, [0, 0, 0]), (0.7, [0, -2, 0]), (1.2, [0, 0, 0]))},
    }
    roar = {
        'head': {'rotation': kf((0, [0, 0, 0]), (0.3, [-30, 0, 0]), (1.4, [-30, 0, 0]), (1.7, [0, 0, 0]))},
        'jaw': {'rotation': kf((0, [0, 0, 0]), (0.3, [35, 0, 0]), (1.4, [35, 0, 0]), (1.7, [0, 0, 0]))},
    }
    sym(roar, 'arm_r', rotation=kf((0, [0, 0, 0]), (0.3, [-30, 0, 45]), (1.4, [-30, 0, 45]), (1.7, [0, 0, 0])))
    stunned = {'head': {'rotation': [f'20 + math.sin({LIFE} * 150) * 10', f'math.sin({LIFE} * 110) * 20', 0]},
               'eyelid': {'position': [0, 0, -0.3]}}
    return {
        f'{A}.idle': anim(True, idle),
        f'{A}.walk': anim(True, walk),
        f'{A}.look': look_at('head', 35, 60),
        f'{A}.attack': anim(True, attack),
        f'{A}.throw': anim(False, throw, length=1.4),
        f'{A}.stomp': anim(False, stomp, length=1.2),
        f'{A}.roar': anim(False, roar, length=1.7),
        f'{A}.stunned': anim(True, stunned, length=1.0),
    }


def controllers():
    return attack_controller(NAME)


def client():
    return C.client_entity(
        NAME,
        geometry={'default': 'geometry.mythic.cyclops'},
        textures={'default': 'textures/entity/mythic/cyclops'},
        materials={'default': 'entity_emissive_alpha'},
        animations={'idle': f'{A}.idle', 'walk': f'{A}.walk', 'look': f'{A}.look', 'attack': f'{A}.attack',
                    'attack_controller': f'controller.animation.mythic.{NAME}.attack'},
        animate=['idle', 'walk', 'look', 'attack_controller'],
        egg=('#8b9a9c', '#ffae1a'),
    )


def behavior():
    comps = C.merge(
        C.families('cyclops', 'giant', 'mythic', 'mythic_boss', 'monster', 'mob'),
        C.health(230),
        {'minecraft:attack': {'damage': 16}},
        C.base_mob(1.7, 3.7, speed=0.25, follow=40, kb_resist=1.0, fall_damage=False),
        C.nav_walk(),
        {'minecraft:movement.basic': {}},
        C.boss('Cyclops', 40),
        C.xp(170),
        C.loot(NAME),
        {'minecraft:behavior.float': {'priority': 0}},
        {'minecraft:behavior.hurt_by_target': {'priority': 1}},
        C.hostile_targets(priority=2, radius=30, must_see=True, extra=[
            {'filters': {'any_of': [{'test': 'is_family', 'subject': 'other', 'value': v}
                                    for v in ('goat', 'sheep', 'cow')]},
             'max_dist': 12, 'priority': 3}]),
        {'minecraft:behavior.melee_box_attack': {
            'priority': 3, 'speed_multiplier': 1.25, 'track_target': True,
            'horizontal_reach': 1.8, 'cooldown_time': 1.5}},
        C.wander(7, 0.65, xz=14),
        C.look(8, 24),
    )
    groups = {'mythic:wild': C.despawn_default(), 'mythic:persistent': {'minecraft:persistent': {}}}
    events = {
        'minecraft:entity_spawned': {'add': {'component_groups': ['mythic:wild']}},
        'mythic:persist': {'remove': {'component_groups': ['mythic:wild']},
                           'add': {'component_groups': ['mythic:persistent']}},
    }
    return C.entity(NAME, comps, groups, events)


def spawn_rules():
    return C.spawn_rule(NAME, 'monster', [
        C.cond({'all_of': [C.biome_any('mountains', 'extreme_hills'),
                           {'test': 'has_biome_tag', 'operator': '!=', 'value': 'cherry_grove'}]},
               weight=4, density=(1, 1), difficulty='easy'),
    ])


def loot():
    return {NAME: {'pools': [
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'mythic:cyclops_eye', 'weight': 1}]},
        {'rolls': {'min': 2, 'max': 4}, 'entries': [
            {'type': 'item', 'name': 'minecraft:leather', 'weight': 3, 'functions': [{'function': 'set_count', 'count': {'min': 2, 'max': 6}}]},
            {'type': 'item', 'name': 'minecraft:mutton', 'weight': 2, 'functions': [{'function': 'set_count', 'count': {'min': 2, 'max': 5}}]},
            {'type': 'item', 'name': 'minecraft:iron_ingot', 'weight': 2, 'functions': [{'function': 'set_count', 'count': {'min': 2, 'max': 5}}]},
            {'type': 'item', 'name': 'minecraft:emerald', 'weight': 2, 'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 4}}]},
            {'type': 'item', 'name': 'minecraft:raw_copper', 'weight': 2, 'functions': [{'function': 'set_count', 'count': {'min': 3, 'max': 9}}]},
        ]},
    ]}}


SOUNDS = {'volume': 1.3, 'pitch': [0.5, 0.6], 'events': {
    'ambient': 'mob.polarbear.warning', 'hurt': 'mob.irongolem.hit', 'death': 'mob.irongolem.death',
    'step': {'sound': 'mob.irongolem.walk', 'volume': 0.9, 'pitch': [0.5, 0.6]}}}
LANG = {'name': 'Cyclops'}
POSES = [
    {'label': 'rest', 'panels': [{'yaw': 30}, {'yaw': 90}, {'yaw': 170}, {'yaw': -30, 'pitch': 30}]},
    {'label': 'actions', 'panels': [
        {'yaw': 50, 'anims': [['walk', 0]], 'query': {'modified_move_speed': 1, 'modified_distance_moved': 4}},
        {'yaw': 60, 'anims': [['attack', 0]], 'vars': {'attack_time': 0.4}},
        {'yaw': 70, 'anims': [['throw', 0.6]]},
        {'yaw': 50, 'anims': [['stomp', 0.5]]},
        {'yaw': 20, 'anims': [['roar', 0.8]]},
    ]},
]
