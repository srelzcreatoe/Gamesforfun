import math
from modelkit import Model, Mat, ramp
from creatures.palette import BLACK, BONE
from anim import anim, sym, kf, look_at, attack_controller, SPEED, DIST, LIFE, swing
import common as C

NAME = 'kraken'
A = f'animation.mythic.{NAME}'

SUCKER = Mat(ramp('#d39a95', 6, 0.5, 1.15), 'tentacle', base=0.6, params={'suckers_on': 'down'})
SKIN = Mat(ramp('#6e1f33', 6, 0.42, 1.35, hue_shift=0.04), 'skin', base=0.55, params={'faces': {'down': SUCKER}})
SKIN_DARK = Mat(ramp('#4a1526', 6, 0.42, 1.4, hue_shift=0.04), 'skin', base=0.52, params={'faces': {'down': SUCKER}})
SPOTS = Mat(ramp('#6e1f33', 6, 0.42, 1.35, hue_shift=0.04), 'stone', base=0.55, contrast=0.6)
EYE = '#ffb52e30'

# (yaw angle of the tentacle root, seen from above; front tentacles first)
ANGLES = [28, 70, 115, 160]
SEGS = [(7, 11), (6, 10), (5, 9), (4, 8), (3, 7), (2, 6)]   # (thickness, length)


def model():
    m = Model('geometry.mythic.kraken', seed=53)
    m.bone('root', [0, 0, 0])
    body = m.bone('body', [0, 12, 0], 'root')
    body.cube([-9, 6, -8], [18, 7, 16], SKIN_DARK)                      # arm ring / web
    head = body.cube([-10, 12, -9], [20, 13, 18], SKIN)
    head.decal('north', [
        '....................',
        '.EEEE..........EEEE.',
        'EEddEE........EEddEE',
        '.EEEE..........EEEE.',
    ], {'E': EYE, 'd': BLACK}, ('top', 3))
    head.decal('north', ['..dd....dd..', '...dd..dd...'], {'d': 0}, ('top', 0))
    # the bulbous mantle sac sweeps up and back like a real octopus
    mantle = m.bone('mantle', [0, 24, 3], 'body', rotation=[42, 0, 0])
    mantle.cube([-9, 23, -7], [18, 12, 17], SPOTS)
    mantle.cube([-7.5, 35, -5.5], [15, 7, 14], SKIN)
    mantle.cube([-5.5, 42, -4], [11, 4, 11], SKIN_DARK)
    mantle.cube([-3, 46, -2], [6, 2, 7], SKIN)
    fin = m.bone('fin_r', [-7.5, 38, 2], 'mantle', rotation=[0, 0, -25])
    fin.cube([-15.5, 36, -2], [8, 0, 10], SKIN)
    beak = m.bone('beak', [0, 9, -4], 'body')
    beak.cube([-2, 6, -6], [4, 3, 4], Mat(ramp('#2c2420', 6, 0.5, 1.6), 'horn', base=0.5))

    for i, ang in enumerate(ANGLES):
        rad = math.radians(ang)
        px, pz = -math.sin(rad) * 6.5, -math.cos(rad) * 6.5
        parent = 'body'
        root_name = f't{i}_r'
        b = m.bone(root_name, [round(px, 2), 9, round(pz, 2)], parent, rotation=[0, -ang, 0])
        b.cube([round(px - 3, 2), 6, round(pz - 3, 2)], [6, 6, 6], SKIN_DARK)
        # the chain extends along local -Z, starting at the root pivot
        z = pz
        x = px
        y = 9
        prev = root_name
        for j, (th, L) in enumerate(SEGS):
            bn = f't{i}s{j}_r'
            curl = [48, -22, -12, -14, -20, -28][j]
            seg = m.bone(bn, [round(x, 2), y, round(z, 2)], prev, rotation=[curl, 0, 0])
            mat = SKIN if j % 2 == 0 else SKIN_DARK
            seg.cube([round(x - th / 2, 2), y - th / 2, round(z - L, 2)], [th, th, L], mat)
            z -= L
            prev = bn
    m.mirror()
    m.visible_bounds = (14, 8, (0, 2, 0))
    return m


def _tentacle_wave(amp_expr, speed=110, phase=55, seg_phase=40, extra=''):
    bones = {}
    for i in range(len(ANGLES)):
        for j in range(len(SEGS)):
            for side, sgn in (('_r', 0), ('_l', 1)):
                off = i * phase + sgn * 90
                bones[f't{i}s{j}{side}'] = {'rotation': [
                    f'math.sin({LIFE} * {speed} - {off} - {j * seg_phase}) * {amp_expr}{extra}',
                    f'math.cos({LIFE} * {speed * 0.7} - {off} - {j * seg_phase}) * ({amp_expr}) * 0.4', 0]}
    return bones


def animations():
    idle = _tentacle_wave('(7 + 3 * 1)')
    idle['mantle'] = {'scale': [f'1 + math.sin({LIFE} * 90) * 0.03', f'1 - math.sin({LIFE} * 90) * 0.02',
                                f'1 + math.sin({LIFE} * 90) * 0.03'],
                      'rotation': [f'math.sin({LIFE} * 45) * 3', 0, 0]}
    idle['body'] = {'position': [0, f'math.sin({LIFE} * 60) * 1.2', 0]}
    sym(idle, 'fin_r', rotation=[0, 0, f'math.sin({LIFE} * 140) * 15'])
    swim = {}
    curls = [48, -22, -12, -14, -20, -28]
    for i in range(len(ANGLES)):
        for j in range(len(SEGS)):
            for side in ('_r', '_l'):
                amt = 22 if j == 0 else -curls[j] * 0.85
                swim[f't{i}s{j}{side}'] = {'rotation': [f'{SPEED} * {amt}', 0, 0]}
    swim['mantle'] = {'rotation': [f'{SPEED} * 30', 0, 0]}
    attack = {}
    for side in ('_r', '_l'):
        attack[f't0s0{side}'] = {'rotation': [f'-{swing()} * 70', 0, 0]}
        attack[f't0s1{side}'] = {'rotation': [f'-{swing()} * 40', 0, 0]}
        attack[f't0s2{side}'] = {'rotation': [f'{swing()} * 30', 0, 0]}
    grab = {}
    for side in ('_r', '_l'):
        grab[f't0s0{side}'] = {'rotation': kf((0, [0, 0, 0]), (0.4, [-80, 0, 0]), (0.8, [-40, 0, 0]), (1.6, [0, 0, 0]))}
        grab[f't0s1{side}'] = {'rotation': kf((0, [0, 0, 0]), (0.4, [-30, 0, 0]), (0.8, [40, 0, 0]), (1.6, [0, 0, 0]))}
        grab[f't0s2{side}'] = {'rotation': kf((0, [0, 0, 0]), (0.4, [-10, 0, 0]), (0.8, [50, 0, 0]), (1.6, [0, 0, 0]))}
        grab[f't0s3{side}'] = {'rotation': kf((0, [0, 0, 0]), (0.8, [60, 0, 0]), (1.6, [0, 0, 0]))}
    ink = {'mantle': {'scale': kf((0, [1, 1, 1]), (0.3, [1.15, 0.9, 1.15]), (0.5, [0.85, 1.1, 0.85]), (1.0, [1, 1, 1]))}}
    whirl = _tentacle_wave('25', speed=600, phase=20, seg_phase=25)
    whirl['body'] = {'rotation': [0, f'{LIFE} * 360', 0]}
    slam = {}
    for i in range(len(ANGLES)):
        for side in ('_r', '_l'):
            slam[f't{i}s0{side}'] = {'rotation': kf((0, [0, 0, 0]), (0.5, [-60, 0, 0]), (0.75, [40, 0, 0]), (1.3, [0, 0, 0]))}
    slam['body'] = {'position': kf((0, [0, 0, 0]), (0.5, [0, 6, 0]), (0.75, [0, -2, 0]), (1.3, [0, 0, 0]))}
    return {
        f'{A}.idle': anim(True, idle),
        f'{A}.swim': anim(True, swim),
        f'{A}.look': look_at('mantle', 15, 25),
        f'{A}.attack': anim(True, attack),
        f'{A}.grab': anim(False, grab, length=1.6),
        f'{A}.ink': anim(False, ink, length=1.0),
        f'{A}.whirlpool': anim(True, whirl, length=3.0),
        f'{A}.slam': anim(False, slam, length=1.3),
    }


def controllers():
    return attack_controller(NAME)


def client():
    return C.client_entity(
        NAME,
        geometry={'default': 'geometry.mythic.kraken'},
        textures={'default': 'textures/entity/mythic/kraken'},
        materials={'default': 'entity_emissive_alpha'},
        animations={'idle': f'{A}.idle', 'swim': f'{A}.swim', 'look': f'{A}.look', 'attack': f'{A}.attack',
                    'attack_controller': f'controller.animation.mythic.{NAME}.attack'},
        animate=['idle', 'swim', 'look', 'attack_controller'],
        egg=('#6e1f33', '#ffb52e'),
    )


def behavior():
    comps = C.merge(
        C.families('kraken', 'mythic', 'mythic_boss', 'monster', 'aquatic', 'mob'),
        C.health(320),
        {'minecraft:attack': {'damage': 12}},
        C.base_mob(2.6, 2.8, speed=0.2, follow=48, kb_resist=1.0, breathes_water=True, fall_damage=False, push=False),
        {'minecraft:navigation.generic': {
            'is_amphibious': True, 'can_path_over_water': False, 'can_swim': True, 'can_walk': True,
            'can_breach': True, 'can_sink': False, 'avoid_damage_blocks': True}},
        {'minecraft:movement.basic': {}},
        {'minecraft:underwater_movement': {'value': 0.16}},
        {'minecraft:fire_immune': True},
        C.boss('Kraken', 56),
        C.xp(260),
        C.loot(NAME),
        {'minecraft:behavior.move_to_water': {'priority': 1, 'search_range': 24, 'search_height': 6, 'goal_radius': 2}},
        {'minecraft:behavior.hurt_by_target': {'priority': 1}},
        C.hostile_targets(priority=2, radius=36, villagers=False, golems=False, extra=[
            {'filters': {'any_of': [{'test': 'is_family', 'subject': 'other', 'value': v}
                                    for v in ('dolphin', 'squid', 'turtle', 'drowned')]},
             'max_dist': 20, 'priority': 3}]),
        {'minecraft:behavior.melee_box_attack': {
            'priority': 3, 'speed_multiplier': 1.4, 'track_target': True, 'horizontal_reach': 2.0}},
        {'minecraft:behavior.random_swim': {'priority': 7, 'speed_multiplier': 1.0, 'xz_dist': 16, 'y_dist': 6,
                                            'interval': 60, 'avoid_surface': True}},
        C.look(8, 20),
    )
    # the default breathable from base_mob already allows water; drop land steps
    comps.pop('minecraft:jump.static', None)
    comps.pop('minecraft:can_climb', None)
    groups = {'mythic:wild': C.despawn_default(), 'mythic:persistent': {'minecraft:persistent': {}}}
    events = {
        'minecraft:entity_spawned': {'add': {'component_groups': ['mythic:wild']}},
        'mythic:persist': {'remove': {'component_groups': ['mythic:wild']},
                           'add': {'component_groups': ['mythic:persistent']}},
    }
    return C.entity(NAME, comps, groups, events)


def spawn_rules():
    return C.spawn_rule(NAME, 'monster', [
        C.cond(C.biome_all('ocean', 'deep'), weight=3, surface=False, underwater=True, height=(-10, 52),
               density=(1, 1), difficulty='easy'),
    ])


def loot():
    return {NAME: {'pools': [
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'mythic:kraken_tentacle', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 2, 'max': 5}},
                                                {'function': 'looting_enchant', 'count': {'min': 0, 'max': 2}}]}]},
        {'rolls': 1, 'conditions': [{'condition': 'killed_by_player'}],
         'entries': [{'type': 'item', 'name': 'mythic:abyssal_pearl', 'weight': 1}]},
        {'rolls': {'min': 2, 'max': 4}, 'entries': [
            {'type': 'item', 'name': 'minecraft:ink_sac', 'weight': 3, 'functions': [{'function': 'set_count', 'count': {'min': 3, 'max': 8}}]},
            {'type': 'item', 'name': 'minecraft:prismarine_shard', 'weight': 3, 'functions': [{'function': 'set_count', 'count': {'min': 2, 'max': 6}}]},
            {'type': 'item', 'name': 'minecraft:nautilus_shell', 'weight': 2},
            {'type': 'item', 'name': 'minecraft:heart_of_the_sea', 'weight': 1},
            {'type': 'item', 'name': 'minecraft:gold_ingot', 'weight': 2, 'functions': [{'function': 'set_count', 'count': {'min': 2, 'max': 5}}]},
        ]},
    ]}}


SOUNDS = {'volume': 1.6, 'pitch': [0.4, 0.5], 'events': {
    'ambient': 'mob.elderguardian.idle', 'hurt': 'mob.elderguardian.hit', 'death': 'mob.elderguardian.death'}}
LANG = {'name': 'Kraken'}
POSES = [
    {'label': 'rest', 'panels': [{'yaw': 30, 'pitch': 25}, {'yaw': 90}, {'yaw': 180, 'pitch': 30}, {'yaw': -30, 'pitch': 60}]},
    {'label': 'actions', 'panels': [
        {'yaw': 30, 'pitch': 25, 'anims': [['idle', 0]], 'query': {'life_time': 1.3}},
        {'yaw': 70, 'anims': [['swim', 0]], 'query': {'modified_move_speed': 1}},
        {'yaw': 40, 'anims': [['grab', 0.5]]},
        {'yaw': 50, 'pitch': 30, 'anims': [['slam', 0.5]]},
    ]},
]
