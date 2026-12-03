from modelkit import Model, Mat, ramp
from creatures.palette import IRON, GOLD, LEATHER, DARK_LEATHER, WOOD, IVORY_HORN, EYE_RED, BLACK, BLADE

FUR = Mat(ramp('#5a3b2a', 6, 0.42, 1.25), 'fur', base=0.55)
DARK_FUR = Mat(ramp('#3d281d', 6, 0.42, 1.3), 'fur', base=0.5)
MUZZLE = Mat(ramp('#8b6a55', 6, 0.5, 1.2), 'skin', base=0.55)
HOOF = Mat(ramp('#2b2420', 6, 0.5, 1.6), 'horn', base=0.45, params={'axis': 'y', 'grad': 0.3})
SKIN = Mat(ramp('#6a4634', 6, 0.45, 1.25), 'skin', base=0.55)


def model():
    m = Model('geometry.mythic.minotaur', seed=11)
    root = m.bone('root', [0, 0, 0])
    body = m.bone('body', [0, 22, 0], 'root')
    body.cube([-6.5, 20, -3.5], [13, 6, 7], DARK_FUR)                  # waist
    belt = body.cube([-7, 19, -4], [14, 3, 8], DARK_LEATHER, inflate=0.1)
    belt.decal('north', ['GGGG', 'G..G', 'GGGG'], {'G': '#e2b53c'}, ('center', 0))
    # loincloth (front / back flaps)
    flap = m.bone('loin_front', [0, 19, -4.2], 'body')
    flap.cube([-3.5, 10, -4.2], [7, 9, 0], LEATHER)
    flap2 = m.bone('loin_back', [0, 19, 4.2], 'body')
    flap2.cube([-3.5, 10, 4.2], [7, 9, 0], LEATHER)

    chest = m.bone('chest', [0, 26, 0], 'body')
    c = chest.cube([-8.5, 26, -5], [17, 12, 10], FUR)
    c.decal('north', [
        '...............',
        '..ddddd.ddddd..',
        '.d.....d.....d.',
        '...............',
        '.....dd.dd.....',
        '......d.d......',
        '.....dd.dd.....',
    ], {'d': 1}, ('top', 1))
    chest.cube([-6, 36, -3], [12, 4, 7], DARK_FUR)                    # trapezius hump
    # crossed leather strap
    chest.cube([-8.7, 33, -5.2], [17, 2, 0], DARK_LEATHER)

    head = m.bone('head', [0, 38, -3], 'chest')
    skull = head.cube([-4.5, 37, -10], [9, 9, 8], FUR)
    skull.decal('north', [
        '.dd...dd.',
        '.dEd.dEd.',
    ], {'d': BLACK, 'E': EYE_RED}, ('top', 1))
    head.cube([-3.5, 34, -7], [7, 6, 6], DARK_FUR)                    # thick neck
    snout = head.cube([-3.5, 37, -13.5], [7, 5, 4], MUZZLE)
    snout.decal('north', [
        '.......',
        '.N...N.',
        '.......',
        '.......',
    ], {'N': BLACK}, ('top', 0))
    head.cube([-4, 35.5, -12], [8, 2, 3], MUZZLE)                     # jaw
    ring = m.bone('nose_ring', [0, 37.5, -13.6], 'head')
    ring.cube([-1.5, 35.5, -14], [3, 2, 0], GOLD)
    # horns: three segments curving out, up and forward
    horn = m.bone('horn_r', [-4.5, 43.5, -6.5], 'head', rotation=[0, 0, 8])
    horn.cube([-9, 42, -8], [5, 3, 3], IVORY_HORN)
    horn2 = m.bone('horn_tip_r', [-8.5, 43.5, -6.5], 'horn_r', rotation=[-15, 0, -40])
    horn2.cube([-12, 42.5, -7.5], [4, 2, 2], IVORY_HORN)
    horn3 = m.bone('horn_end_r', [-11.5, 43.5, -6.5], 'horn_tip_r', rotation=[-20, 0, -35])
    horn3.cube([-14, 43, -7], [3, 1, 1], IVORY_HORN)
    ear = m.bone('ear_r', [-4.5, 42, -4], 'head', rotation=[0, 20, -25])
    ear.cube([-8, 41, -4.5], [4, 2, 1], SKIN)

    # arms (right side, mirrored later)
    arm = m.bone('arm_r', [-10, 36, -0.5], 'chest', rotation=[0, 0, 6])
    arm.cube([-14, 27, -3], [5, 10, 5], FUR)
    pad = arm.cube([-15, 34, -4], [7, 4, 7], IRON, inflate=0.2)
    fore = m.bone('forearm_r', [-11.5, 27, -0.5], 'arm_r')
    fore.cube([-14, 18, -3], [5, 9, 5], FUR)
    fore.cube([-14, 19, -3], [5, 5, 5], DARK_LEATHER, inflate=0.3)    # bracer
    fore.cube([-14, 15, -3], [5, 3, 5], SKIN)                         # fist
    axe = m.bone('axe_r', [-11.5, 16.5, -0.5], 'forearm_r')
    axe.cube([-12.5, 15.5, -20], [2, 2, 26], WOOD)                     # haft (points forward)
    axe.cube([-13, 15, 5], [3, 3, 2], IRON)                            # pommel cap
    # labrys head: two flaring crescent blades
    for sgn in (1, -1):
        for i, (dz, hz) in enumerate(((4, 2), (6, 2), (8, 2))):
            y = 17.5 + i * 2 if sgn > 0 else 15.5 - (i + 1) * 2
            axe.cube([-12, y, -19 - dz / 2 + 1], [1, hz, dz], BLADE)

    leg = m.bone('leg_r', [-4, 20, 0], 'root')
    leg.cube([-7.5, 11, -3], [6, 10, 6], FUR)
    shin = m.bone('shin_r', [-4.5, 11, 0], 'leg_r')
    shin.cube([-7, 3, -2.5], [5, 9, 5], DARK_FUR)
    shin.cube([-7.5, 0, -3.5], [6, 3, 6], HOOF)

    tail = m.bone('tail', [0, 22, 4], 'body', rotation=[18, 0, 0])
    tail.cube([-0.5, 11, 3.5], [1, 11, 1], DARK_FUR)
    tail.cube([-1.5, 7, 3], [3, 5, 2], DARK_FUR)
    m.mirror()
    m.visible_bounds = (5, 4.5, (0, 1.6, 0))
    return m


# ---------------------------------------------------------------- animation
from anim import anim, sym, kf, look_at, attack_controller, SPEED, DIST, LIFE, swing, merge as amerge  # noqa: E402
import common as C  # noqa: E402

NAME = 'minotaur'
A = f'animation.mythic.{NAME}'
F = 24  # stride frequency (bigger creature -> slower stride)


def animations():
    g = f'math.cos({DIST} * {F})'
    walk = {}
    sym(walk, 'leg_r', rotation=[f'{{P}}{g} * 34 * {SPEED}', 0, 0], phase_flip=True)
    sym(walk, 'shin_r', rotation=[f'math.max(0, {{P}}math.sin({DIST} * {F})) * 28 * {SPEED}', 0, 0], phase_flip=True)
    sym(walk, 'arm_r', rotation=[f'-({{P}}{g}) * 22 * {SPEED}', 0, 0], phase_flip=True)
    walk['body'] = {'position': [0, f'math.abs(math.sin({DIST} * {F})) * 0.8 * {SPEED}', 0],
                    'rotation': [f'4 * {SPEED}', f'{g} * 5 * {SPEED}', 0]}
    walk['loin_front'] = {'rotation': [f'math.abs({g}) * -18 * {SPEED}', 0, 0]}
    walk['loin_back'] = {'rotation': [f'math.abs({g}) * 18 * {SPEED}', 0, 0]}
    walk['tail'] = {'rotation': [f'{SPEED} * 25', 0, f'{g} * 12 * {SPEED}']}

    idle = {
        'chest': {'rotation': [f'math.sin({LIFE} * 90) * 1.5', 0, 0],
                  'scale': [f'1 + math.sin({LIFE} * 90) * 0.012', 1, f'1 + math.sin({LIFE} * 90) * 0.02']},
        'tail': {'rotation': [0, 0, f'math.sin({LIFE} * 70) * 10']},
        'nose_ring': {'rotation': [f'math.sin({LIFE} * 120) * 6', 0, 0]},
    }
    sym(idle, 'ear_r', rotation=[0, 0, f'math.sin({LIFE} * 60 + 30) * 4'])
    sym(idle, 'arm_r', rotation=[0, 0, f'math.sin({LIFE} * 90) * 1.5'])

    attack = {
        'chest': {'rotation': [f'{swing()} * 18', 0, 0]},
        'head': {'rotation': [f'{swing()} * 12', 0, 0]},
    }
    sym(attack, 'arm_r', rotation=[f'-{swing()} * 120 + math.sin(variable.attack_time * 360) * 25', 0, 0])
    sym(attack, 'forearm_r', rotation=[f'-{swing()} * 30', 0, 0])

    # ability animations (played from the script with Entity.playAnimation)
    slam = {
        'body': {'position': kf((0, [0, 0, 0]), (0.7, [0, 1.5, 0]), (0.85, [0, -2.5, 0]), (1.4, [0, 0, 0]))},
        'chest': {'rotation': kf((0, [0, 0, 0]), (0.7, [-18, 0, 0]), (0.85, [30, 0, 0]), (1.4, [0, 0, 0]))},
    }
    sym(slam, 'arm_r', rotation=kf((0, [0, 0, 0]), (0.7, [-170, 0, -10]), (0.85, [-20, 0, 5]), (1.4, [0, 0, 0])))
    sym(slam, 'leg_r', rotation=kf((0, [0, 0, 0]), (0.85, [-25, 0, 0]), (1.4, [0, 0, 0])))
    sym(slam, 'shin_r', rotation=kf((0, [0, 0, 0]), (0.85, [40, 0, 0]), (1.4, [0, 0, 0])))

    windup = {
        'head': {'rotation': kf((0, [0, 0, 0]), (0.3, [28, 0, 0]), (1.0, [30, 0, 0]))},
        'chest': {'rotation': kf((0, [0, 0, 0]), (0.3, [20, 0, 0]), (1.0, [22, 0, 0]))},
        'leg_r': {'rotation': kf((0, [0, 0, 0]), (0.2, [-30, 0, 0]), (0.35, [15, 0, 0]), (0.5, [-30, 0, 0]),
                                (0.65, [15, 0, 0]), (0.8, [-30, 0, 0]), (1.0, [0, 0, 0]))},
    }
    sym(windup, 'arm_r', rotation=kf((0, [0, 0, 0]), (0.3, [35, 0, 0]), (1.0, [40, 0, 0])))
    charge = {
        'head': {'rotation': [32, 0, 0]},
        'chest': {'rotation': [26, 0, 0]},
    }
    sym(charge, 'arm_r', rotation=[45, 0, -10])
    sym(charge, 'leg_r', rotation=[f'{{P}}math.cos({LIFE} * 900) * 45', 0, 0], phase_flip=True)
    roar = {
        'head': {'rotation': kf((0, [0, 0, 0]), (0.3, [-35, 0, 0]), (1.3, [-35, 0, 0]), (1.6, [0, 0, 0]))},
        'chest': {'rotation': kf((0, [0, 0, 0]), (0.3, [-14, 0, 0]), (1.3, [-14, 0, 0]), (1.6, [0, 0, 0])),
                  'scale': kf((0, [1, 1, 1]), (0.3, [1.06, 1.06, 1.06]), (1.3, [1.06, 1.06, 1.06]), (1.6, [1, 1, 1]))},
    }
    sym(roar, 'arm_r', rotation=kf((0, [0, 0, 0]), (0.3, [-40, 0, 55]), (1.3, [-40, 0, 55]), (1.6, [0, 0, 0])))
    cleave = {'chest': {'rotation': kf((0, [0, 0, 0]), (0.45, [0, -40, 0]), (0.7, [10, 45, 0]), (1.1, [0, 0, 0]))}}
    sym(cleave, 'arm_r', rotation=kf((0, [0, 0, 0]), (0.45, [-90, 0, -60]), (0.7, [-80, 0, 50]), (1.1, [0, 0, 0])))
    stunned = {
        'head': {'rotation': [f'25 + math.sin({LIFE} * 200) * 8', f'math.sin({LIFE} * 140) * 15', 0]},
        'chest': {'rotation': [12, 0, f'math.sin({LIFE} * 140) * 4']},
    }
    sym(stunned, 'arm_r', rotation=[20, 0, 8])
    return {
        f'{A}.idle': anim(True, idle),
        f'{A}.walk': anim(True, walk),
        f'{A}.look': look_at('head', 35, 60),
        f'{A}.attack': anim(True, attack),
        f'{A}.slam': anim(False, slam, length=1.4),
        f'{A}.charge_windup': anim(False, windup, length=1.0),
        f'{A}.charge': anim(True, charge, length=0.2),
        f'{A}.roar': anim(False, roar, length=1.6),
        f'{A}.cleave': anim(False, cleave, length=1.1),
        f'{A}.stunned': anim(True, stunned, length=1.0),
    }


def controllers():
    return attack_controller(NAME)


def client():
    return C.client_entity(
        NAME,
        geometry={'default': 'geometry.mythic.minotaur'},
        textures={'default': 'textures/entity/mythic/minotaur'},
        materials={'default': 'entity_emissive_alpha'},
        animations={
            'idle': f'{A}.idle', 'walk': f'{A}.walk', 'look': f'{A}.look', 'attack': f'{A}.attack',
            'attack_controller': f'controller.animation.mythic.{NAME}.attack',
        },
        animate=['idle', 'walk', 'look', 'attack_controller'],
        egg=('#3d281d', '#d4c6a1'),
    )


# ---------------------------------------------------------------- behaviour
def behavior():
    comps = C.merge(
        C.families('minotaur', 'mythic', 'mythic_boss', 'monster', 'mob'),
        C.health(240),
        {'minecraft:attack': {'damage': 13}},
        C.base_mob(1.3, 3.0, speed=0.3, follow=40, kb_resist=0.85, fall_damage=False),
        C.nav_walk(),
        {'minecraft:movement.basic': {}},
        C.boss('Minotaur', 40),
        C.xp(160),
        C.loot(NAME),
        {'minecraft:behavior.float': {'priority': 0}},
        {'minecraft:behavior.hurt_by_target': {'priority': 1}},
        C.hostile_targets(priority=2, radius=28, must_see=True),
        {'minecraft:behavior.melee_box_attack': {
            'priority': 3, 'speed_multiplier': 1.3, 'track_target': True,
            'horizontal_reach': 1.4, 'cooldown_time': 1.1, 'require_complete_path': False}},
        C.wander(7, 0.7),
        C.look(8, 20),
    )
    groups = {
        'mythic:wild': C.despawn_default(),
        'mythic:persistent': {'minecraft:persistent': {}},
    }
    events = {
        'minecraft:entity_spawned': {'add': {'component_groups': ['mythic:wild']}},
        'mythic:persist': {'remove': {'component_groups': ['mythic:wild']},
                           'add': {'component_groups': ['mythic:persistent']}},
    }
    return C.entity(NAME, comps, groups, events)


def spawn_rules():
    return C.spawn_rule(NAME, 'monster', [
        # the labyrinth below: deep dark caves
        C.cond({'all_of': [{'test': 'has_biome_tag', 'value': 'overworld'},
                           {'test': 'has_biome_tag', 'operator': '!=', 'value': 'deep_dark'}]},
               weight=3, surface=False, underground=True, light=(0, 7), height=(-54, 40),
               density=(1, 1), difficulty='easy'),
        # sun-baked badlands and savanna at night
        C.cond(C.biome_any('mesa', 'savanna'), weight=4, light=(0, 7), density=(1, 1), difficulty='easy'),
    ])


def loot():
    return {NAME: {'pools': [
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'mythic:minotaur_horn', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 2}},
                                                {'function': 'looting_enchant', 'count': {'min': 0, 'max': 1}}]}]},
        {'rolls': 1, 'conditions': [{'condition': 'killed_by_player'},
                                    {'condition': 'random_chance_with_looting', 'chance': 0.35, 'looting_multiplier': 0.1}],
         'entries': [{'type': 'item', 'name': 'mythic:labrys', 'weight': 1}]},
        {'rolls': {'min': 2, 'max': 4}, 'entries': [
            {'type': 'item', 'name': 'minecraft:leather', 'weight': 3, 'functions': [{'function': 'set_count', 'count': {'min': 2, 'max': 5}}]},
            {'type': 'item', 'name': 'minecraft:beef', 'weight': 3, 'functions': [{'function': 'set_count', 'count': {'min': 2, 'max': 6}},
                                                                                  {'function': 'furnace_smelt', 'conditions': [{'condition': 'entity_properties', 'entity': 'this', 'properties': {'on_fire': True}}]}]},
            {'type': 'item', 'name': 'minecraft:iron_ingot', 'weight': 2, 'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 4}}]},
            {'type': 'item', 'name': 'minecraft:gold_ingot', 'weight': 1, 'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 3}}]},
        ]},
    ]}}


SOUNDS = {'volume': 1.0, 'pitch': [0.68, 0.8], 'events': {
    'ambient': 'mob.ravager.ambient', 'hurt': 'mob.ravager.hurt', 'death': 'mob.ravager.death',
    'step': {'sound': 'mob.ravager.step', 'volume': 0.55}}}
LANG = {'name': 'Minotaur'}
POSES = [
    {'label': 'rest', 'panels': [{'yaw': 35}, {'yaw': 90}, {'yaw': 160}, {'yaw': -30, 'pitch': 35}]},
    {'label': 'actions', 'panels': [
        {'yaw': 60, 'anims': [['walk', 0]], 'query': {'modified_move_speed': 1, 'modified_distance_moved': 3.0}},
        {'yaw': 60, 'anims': [['attack', 0]], 'vars': {'attack_time': 0.45}},
        {'yaw': 70, 'anims': [['slam', 0.7]]},
        {'yaw': 70, 'anims': [['charge_windup', 0.5]]},
        {'yaw': 30, 'anims': [['roar', 0.8]]},
    ]},
]
