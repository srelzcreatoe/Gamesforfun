from modelkit import Model, Mat, ramp
from creatures.palette import BLACK
from anim import anim, sym, kf, look_at, attack_controller, SPEED, DIST, LIFE, swing
import common as C

NAME = 'wendigo'
A = f'animation.mythic.{NAME}'

SKIN = Mat(ramp('#77716a', 6, 0.45, 1.3), 'skin', base=0.55)
FUR = Mat(ramp('#3a312b', 6, 0.5, 1.6), 'fur', base=0.5)
FUR_TATTER = Mat(ramp('#3a312b', 6, 0.5, 1.6), 'fur', base=0.5, params={'cut': {'period': 2, 'depth': 3}})
SKULL = Mat(ramp('#d6cfba', 6, 0.5, 1.12), 'bone', base=0.62)
ANTLER = Mat(ramp('#5b4a3a', 6, 0.5, 1.5), 'wood', base=0.55)
CLAW = Mat(ramp('#1d1a18', 6, 0.5, 2.0), 'horn', base=0.45)
EYE = '#8ff0ff18'


def model():
    m = Model('geometry.mythic.wendigo', seed=66)
    m.bone('root', [0, 0, 0])
    # digitigrade legs: thigh -> shin -> foot
    leg = m.bone('leg_r', [-2.5, 21.5, 0], 'root', rotation=[-20, 0, 0])
    leg.cube([-4, 12, -1.5], [3, 10, 3], FUR)
    shin = m.bone('shin_r', [-2.5, 12.5, 0], 'leg_r', rotation=[45, 0, 0])
    shin.cube([-3.5, 2, -1], [2, 11, 2], SKIN)
    foot = m.bone('foot_r', [-2.5, 2.5, 0], 'shin_r', rotation=[-25, 0, 0])
    foot.cube([-4, 0, -3], [3, 2, 4], SKIN)
    foot.cube([-4, 0, -4.5], [1, 1, 2], CLAW)
    foot.cube([-2, 0, -4.5], [1, 1, 2], CLAW)

    body = m.bone('body', [0, 21, 0], 'root')
    body.cube([-4, 19, -2], [8, 4, 4], FUR)
    loin = m.bone('loin', [0, 20, -2.2], 'body')
    loin.cube([-3, 13, -2.3], [6, 7, 0], FUR_TATTER)
    chest = m.bone('chest', [0, 23, 0], 'body', rotation=[25, 0, 0])
    ribs = chest.cube([-4.5, 23, -3], [9, 11, 6], SKIN)
    rib_art = ['.........', '....d....', '.ddd.ddd.', '....d....', '.ddd.ddd.', '....d....', '..dd.dd..',
               '....d....', '...d.d...']
    ribs.decal('north', rib_art, {'d': 0}, ('top', 1))
    spine = ['..', 'dd', '..', 'dd', '..', 'dd', '..', 'dd']
    ribs.decal('south', ['....d....', '....d....', '...ddd...', '....d....', '...ddd...', '....d....',
                         '...ddd...', '....d....'], {'d': 0}, ('top', 1))
    chest.cube([-6, 32, -3.5], [12, 3, 7], FUR, inflate=0.2)            # shaggy shoulders
    chest.cube([-1, 33, 2.5], [2, 3, 1], SKULL)                          # spine knobs
    chest.cube([-1, 29, 2.5], [2, 2, 1], SKULL)
    tat = m.bone('tatter_r', [-4, 33, 3.7], 'chest', rotation=[10, 0, 0])
    tat.cube([-5, 24, 3.7], [4, 9, 0], FUR_TATTER)

    neck = m.bone('neck', [0, 34, -1], 'chest', rotation=[-15, 0, 0])
    neck.cube([-1.5, 34, -2.5], [3, 4, 3], SKIN)
    head = m.bone('head', [0, 37.5, -2], 'neck', rotation=[-10, 0, 0])
    cr = head.cube([-3, 37.5, -6], [6, 7, 7], SKULL)
    cr.decal('north', ['......', 'dd..dd', 'Ed..dE', 'dd..dd'], {'d': BLACK, 'E': EYE}, ('top', 0))
    cr.decal('west', ['.......', '.....dd', '.....dE', '.....dd'], {'d': BLACK, 'E': EYE}, ('top', 0))
    cr.decal('east', ['.......', 'dd.....', 'Ed.....', 'dd.....'], {'d': BLACK, 'E': EYE}, ('top', 0))
    sn = head.cube([-2, 37.5, -11], [4, 4, 5], SKULL)
    sn.decal('north', ['....', '.dd.', '.dd.', '....'], {'d': BLACK}, ('top', 0))
    sn.decal('down', ['w..w', 'w..w', 'w..w', 'w..w', 'wwww'], {'w': '#f2efe6'}, (0, 0))
    jaw = m.bone('jaw', [0, 37.5, -6], 'head')
    j = jaw.cube([-2, 36, -10.5], [4, 1.5, 4.5], SKULL)
    j.decal('up', ['w..w', 'w..w', 'w..w', 'wwww'], {'w': '#f2efe6'}, (0, 0))
    # antlers: beam with tines, splayed outward
    ant = m.bone('antler_r', [-2, 44.5, -3], 'head', rotation=[-15, 0, -30])
    ant.cube([-2.5, 44.5, -3.5], [1, 10, 1], ANTLER)
    ant.cube([-5.5, 47.5, -3.5], [3, 1, 1], ANTLER)
    ant.cube([-5.5, 48.5, -3.5], [1, 3, 1], ANTLER)
    ant.cube([-2.5, 50.5, -6.5], [1, 1, 3], ANTLER)
    ant.cube([-2.5, 51.5, -6.5], [1, 3, 1], ANTLER)
    ant.cube([-4.5, 53.5, -3.5], [2, 1, 1], ANTLER)
    ant.cube([-4.5, 54.5, -3.5], [1, 3, 1], ANTLER)
    ant.cube([-2.5, 53.5, -1.5], [1, 1, 3], ANTLER)
    ant.cube([-2.5, 54.5, 0.5], [1, 2, 1], ANTLER)

    arm = m.bone('arm_r', [-5.5, 32, 0], 'chest')
    arm.cube([-8, 20, -1.5], [3, 13, 3], SKIN)
    arm.cube([-8.5, 29, -2], [4, 4, 4], FUR, inflate=0.2)
    fore = m.bone('forearm_r', [-6.5, 21, 0], 'arm_r', rotation=[-15, 0, 0])
    fore.cube([-7.5, 9, -1], [2, 12, 2], SKIN)
    fore.cube([-8, 6.5, -1.5], [3, 3, 3], SKIN)
    for i, x in enumerate((-8, -6.5)):
        fore.cube([x, 2, -1.5], [1, 5, 1], CLAW)
    fore.cube([-8, 3, 0.5], [1, 4, 1], CLAW)
    m.mirror()
    m.visible_bounds = (4, 5, (0, 1.8, 0))
    return m


def animations():
    F = 26
    g = f'math.cos({DIST} * {F})'
    walk = {}
    sym(walk, 'leg_r', rotation=[f'{{P}}{g} * 34 * {SPEED}', 0, 0], phase_flip=True)
    sym(walk, 'shin_r', rotation=[f'math.max(0, -({{P}}{g})) * 30 * {SPEED}', 0, 0], phase_flip=True)
    sym(walk, 'arm_r', rotation=[f'-({{P}}{g}) * 28 * {SPEED}', 0, f'{{P}}0'], phase_flip=True)
    walk['chest'] = {'rotation': [f'{SPEED} * 10', f'{g} * 8 * {SPEED}', 0]}
    walk['head'] = {'rotation': [f'-{SPEED} * 10', f'-{g} * 6 * {SPEED}', 0]}
    idle = {
        'chest': {'rotation': [f'math.sin({LIFE} * 70) * 2', 0, 0]},
        'head': {'rotation': [0, 0, f'math.pow(math.sin({LIFE} * 40), 31) * 25']},     # sudden head twitch
        'jaw': {'rotation': [f'4 + math.sin({LIFE} * 70) * 3', 0, 0]},
    }
    sym(idle, 'arm_r', rotation=[0, 0, f'{{P}}(3 + math.sin({LIFE} * 70) * 2)'])
    sym(idle, 'tatter_r', rotation=[f'math.sin({LIFE} * 90) * 6', 0, 0])
    idle['loin'] = {'rotation': [f'math.sin({LIFE} * 80) * 5', 0, 0]}
    attack = {
        'arm_r': {'rotation': [f'-{swing()} * 120', f'{swing()} * 25', 0]},
        'arm_l': {'rotation': [f'-math.sin(math.clamp(variable.attack_time * 1.4 - 0.4, 0, 1) * 180) * 120',
                               f'-{swing()} * 25', 0]},
        'chest': {'rotation': [f'{swing()} * 15', 0, 0]},
        'jaw': {'rotation': [f'{swing()} * 30', 0, 0]},
    }
    screech = {
        'chest': {'rotation': kf((0, [0, 0, 0]), (0.3, [-30, 0, 0]), (1.5, [-30, 0, 0]), (1.9, [0, 0, 0]))},
        'head': {'rotation': kf((0, [0, 0, 0]), (0.3, [-30, 0, 0]), (1.5, [-30, 0, 0]), (1.9, [0, 0, 0]))},
        'jaw': {'rotation': kf((0, [0, 0, 0]), (0.3, [45, 0, 0]), (1.5, [45, 0, 0]), (1.9, [0, 0, 0]))},
    }
    sym(screech, 'arm_r', rotation=kf((0, [0, 0, 0]), (0.3, [-20, 0, 55]), (1.5, [-20, 0, 55]), (1.9, [0, 0, 0])))
    lunge = {
        'chest': {'rotation': kf((0, [0, 0, 0]), (0.4, [25, 0, 0]), (0.6, [-10, 0, 0]), (1.0, [0, 0, 0]))},
        'body': {'position': kf((0, [0, 0, 0]), (0.4, [0, -3, 0]), (0.6, [0, 0, 0]))},
    }
    sym(lunge, 'arm_r', rotation=kf((0, [0, 0, 0]), (0.4, [40, 0, 10]), (0.6, [-150, 0, 10]), (1.0, [0, 0, 0])))
    sym(lunge, 'leg_r', rotation=kf((0, [0, 0, 0]), (0.4, [-30, 0, 0]), (0.6, [20, 0, 0]), (1.0, [0, 0, 0])))
    sym(lunge, 'shin_r', rotation=kf((0, [0, 0, 0]), (0.4, [35, 0, 0]), (0.6, [-10, 0, 0]), (1.0, [0, 0, 0])))
    feast = {'chest': {'rotation': kf((0, [0, 0, 0]), (0.3, [35, 0, 0]), (1.0, [35, 0, 0]), (1.3, [0, 0, 0]))},
             'jaw': {'rotation': kf((0, [0, 0, 0]), (0.3, [35, 0, 0]), (0.45, [0, 0, 0]), (0.6, [35, 0, 0]),
                                    (0.75, [0, 0, 0]), (0.9, [35, 0, 0]), (1.3, [0, 0, 0]))}}
    return {
        f'{A}.idle': anim(True, idle),
        f'{A}.walk': anim(True, walk),
        f'{A}.look': look_at('neck', 30, 60),
        f'{A}.attack': anim(True, attack),
        f'{A}.screech': anim(False, screech, length=1.9),
        f'{A}.lunge': anim(False, lunge, length=1.0),
        f'{A}.feast': anim(False, feast, length=1.3),
    }


def controllers():
    return attack_controller(NAME)


def client():
    return C.client_entity(
        NAME,
        geometry={'default': 'geometry.mythic.wendigo'},
        textures={'default': 'textures/entity/mythic/wendigo'},
        materials={'default': 'entity_emissive_alpha'},
        animations={'idle': f'{A}.idle', 'walk': f'{A}.walk', 'look': f'{A}.look', 'attack': f'{A}.attack',
                    'attack_controller': f'controller.animation.mythic.{NAME}.attack'},
        animate=['idle', 'walk', 'look', 'attack_controller'],
        render_controllers=['controller.render.mythic.default'],
        egg=('#3a312b', '#d6cfba'),
    )


def behavior():
    comps = C.merge(
        C.families('wendigo', 'mythic', 'mythic_boss', 'monster', 'mob'),
        C.health(140),
        {'minecraft:attack': {'damage': 10}},
        C.base_mob(0.9, 2.9, speed=0.33, follow=48, kb_resist=0.5, step=1.0625),
        C.nav_walk(can_open_doors=True, can_break_doors=True, avoid_sun=False),
        {'minecraft:annotation.break_door': {}},
        {'minecraft:movement.basic': {}},
        {'minecraft:damage_sensor': {'triggers': [
            {'cause': 'fall', 'damage_multiplier': 0.3},
            {'cause': 'freezing', 'deals_damage': 'no'},
            {'cause': 'fire', 'damage_multiplier': 2.0},
            {'cause': 'fire_tick', 'damage_multiplier': 2.0},
        ]}},
        C.boss('Wendigo', 40, darken=True),
        C.xp(90),
        C.loot(NAME),
        {'minecraft:behavior.float': {'priority': 0}},
        {'minecraft:behavior.break_door': {'priority': 1}},
        {'minecraft:behavior.hurt_by_target': {'priority': 1}},
        C.hostile_targets(priority=2, radius=40, must_see=False, extra=[
            {'filters': {'any_of': [{'test': 'is_family', 'subject': 'other', 'value': 'sheep'},
                                    {'test': 'is_family', 'subject': 'other', 'value': 'cow'},
                                    {'test': 'is_family', 'subject': 'other', 'value': 'pig'},
                                    {'test': 'is_family', 'subject': 'other', 'value': 'fox'}]},
             'max_dist': 20, 'priority': 3}]),
        {'minecraft:behavior.leap_at_target': {'priority': 3, 'yd': 0.55, 'must_be_on_ground': True,
                                               'set_persistent': False}},
        {'minecraft:behavior.melee_box_attack': {'priority': 4, 'speed_multiplier': 1.45, 'track_target': True,
                                                 'horizontal_reach': 1.1}},
        C.wander(7, 0.7, xz=20),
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
        C.cond(C.biome_any('taiga', 'grove', 'snowy_slopes', 'frozen', 'cold'), weight=4, light=(0, 7),
               difficulty='easy', density=(1, 0), distance=(32, 128)),
    ])


def loot():
    return {NAME: {'pools': [
        {'rolls': 1, 'conditions': [{'condition': 'killed_by_player'}],
         'entries': [{'type': 'item', 'name': 'mythic:wendigo_heart', 'weight': 1}]},
        {'rolls': 1, 'conditions': [{'condition': 'random_chance_with_looting', 'chance': 0.5,
                                     'looting_multiplier': 0.1}],
         'entries': [{'type': 'item', 'name': 'mythic:wendigo_antler', 'weight': 1,
                      'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 2}}]}]},
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'minecraft:bone', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 2, 'max': 5}}]}]},
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'minecraft:rotten_flesh', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 4}}]}]},
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'minecraft:leather', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 3}}]}]},
    ]}}


SOUNDS = {'volume': 1.0, 'pitch': [0.6, 0.75], 'events': {
    'ambient': {'sound': 'mob.warden.idle', 'pitch': [1.2, 1.4], 'volume': 0.7},
    'hurt': {'sound': 'mob.zombie.hurt', 'pitch': [0.6, 0.7]},
    'death': {'sound': 'mob.warden.death', 'pitch': [1.3, 1.5]},
    'step': {'sound': 'mob.skeleton.step', 'volume': 0.4, 'pitch': [0.6, 0.7]}}}
LANG = {'name': 'Wendigo'}
POSES = [
    {'label': 'rest', 'panels': [{'yaw': 35}, {'yaw': 90}, {'yaw': 200}, {'yaw': -30, 'pitch': 30},
                                 {'yaw': 50, 'anims': [['walk', 0]],
                                  'query': {'modified_move_speed': 1, 'modified_distance_moved': 2.5}}]},
    {'label': 'actions', 'panels': [{'yaw': 40, 'anims': [['attack', 0]], 'vars': {'attack_time': 0.45}},
                                    {'yaw': 30, 'anims': [['screech', 0.8]]},
                                    {'yaw': 80, 'anims': [['lunge', 0.4]]}]},
]
