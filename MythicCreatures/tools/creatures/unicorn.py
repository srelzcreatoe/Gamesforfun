import random

from modelkit import Model, Mat, ramp
from creatures.palette import LEATHER, DARK_LEATHER, IRON
from anim import anim, sym, kf, look_at, SPEED, DIST, LIFE, swing
import common as C

NAME = 'unicorn'
A = f'animation.mythic.{NAME}'

PURE = dict(coat='#eceaf4', mane='#d9a6e6', mane2='#a6c8f0', hoof='#e2b53c', horn='#f6dc8c', eye='#4f8fe8',
            stars=False)
CELESTIAL = dict(coat='#232a5c', mane='#a8ecff', mane2='#e6d2ff', hoof='#c9d6e6', horn='#cff6ff',
                 eye='#bff4ff', stars=True)


def _stars(w, h, rng, density=0.07):
    rows = []
    for _ in range(h):
        rows.append(''.join(('S' if rng.random() < 0.25 else 's') if rng.random() < density else '.'
                            for _ in range(w)))
    return rows


def _build(p):
    rng = random.Random(7)
    COAT = Mat(ramp(p['coat'], 6, 0.72, 1.06, sat_boost=0.04), 'skin', base=0.62, contrast=0.55, noise=0.05)
    MANE = Mat(ramp(p['mane'], 6, 0.55, 1.2), 'fur', base=0.58, params={'axis': 'y'})
    MANE2 = Mat(ramp(p['mane2'], 6, 0.55, 1.2), 'fur', base=0.58)
    HOOF = Mat(ramp(p['hoof'], 6, 0.5, 1.3, hue_shift=0.04), 'metal', base=0.6)
    HORN = Mat(ramp(p['horn'], 6, 0.6, 1.15), 'horn', base=0.62, alpha=90, params={'axis': 'y', 'grad': 0.4})
    star_pal = {'s': '#ffffff60', 'S': '#fff6c040'}

    m = Model('geometry.mythic.unicorn', seed=33)
    m.bone('root', [0, 0, 0])
    body = m.bone('body', [0, 16, 0], 'root')
    b = body.cube([-5, 11, -10], [10, 10, 22], COAT)
    if p['stars']:
        for face, (w, h) in {'up': (10, 22), 'east': (22, 10), 'west': (22, 10), 'south': (10, 10)}.items():
            b.decal(face, _stars(w, h, rng), star_pal, (0, 0))
    tail = m.bone('tail', [0, 20, 11.5], 'body', rotation=[28, 0, 0])
    tail.cube([-1.5, 13, 10.5], [3, 8, 3], MANE)
    tail.cube([-2, 4, 10], [4, 9, 4], MANE2)

    for nm, x, z in (('leg_front_r', -3, -7), ('leg_back_r', -3, 8)):
        leg = m.bone(nm, [x, 11, z], 'body')
        lc = leg.cube([x - 1.5, 2, z - 1.5], [3, 9, 3], COAT)
        if p['stars']:
            lc.decal('north', _stars(3, 9, rng, 0.1), star_pal, (0, 0))
        leg.cube([x - 1.5, 0, z - 1.5], [3, 2, 3], HOOF, inflate=0.1)
        leg.cube([x - 1.5, 2, z - 1.5], [3, 2, 3], MANE, inflate=0.35)  # feathered fetlocks

    neck = m.bone('neck', [0, 18, -8], 'body', rotation=[30, 0, 0])
    nc = neck.cube([-2.5, 16, -13], [5, 13, 7], COAT)
    neck.cube([-1, 17, -6.5], [2, 14, 3], MANE)
    neck.cube([-1.5, 22, -6.2], [3, 8, 2], MANE2)
    head = m.bone('head', [0, 28, -10], 'neck', rotation=[-5, 0, 0])
    hd = head.cube([-3, 28, -13.5], [6, 5, 7], COAT)
    eye = ['.......', '...E...', '...e...']
    hd.decal('west', eye, {'E': p['eye'], 'e': '#20203a'}, ('top', 1))
    hd.decal('east', [r[::-1] for r in eye], {'E': p['eye'], 'e': '#20203a'}, ('top', 1))
    mz = head.cube([-2, 27.5, -18.5], [4, 5, 5], COAT)
    mz.decal('north', ['....', '....', '....', 'd..d', '....'], {'d': '#5a4a5a'}, ('top', 0))
    head.cube([-2, 32.5, -13], [4, 2, 3], MANE2)                         # forelock
    head.locator('horn_tip', [0, 41, -17])
    ear = m.bone('ear_r', [-2, 33, -9], 'head', rotation=[0, 0, -10])
    ear.cube([-2.5, 33, -9.5], [2, 3, 1], COAT)
    horn = m.bone('horn', [0, 33, -12.5], 'head', rotation=[40, 0, 0])
    for i, (w, h) in enumerate(((2, 3), (1.5, 3), (1, 3), (1, 2))):
        y = 33 + sum(hh for _, hh in ((2, 3), (1.5, 3), (1, 3), (1, 2))[:i])
        hc = horn.cube([-w / 2, y, -12.5 - w / 2], [w, h, w], HORN)
    # saddle (only drawn while saddled)
    sad = m.bone('saddle', [0, 21, 0], 'body')
    sad.cube([-5, 21, -5], [10, 1, 9], LEATHER, inflate=0.1)
    sad.cube([-1.5, 22, -5.5], [3, 2, 2], DARK_LEATHER)
    sad.cube([-1.5, 22, 2.5], [3, 1.5, 2], DARK_LEATHER)
    sad.cube([-5.4, 13, -1.5], [1, 8, 2], DARK_LEATHER)
    sad.cube([4.4, 13, -1.5], [1, 8, 2], DARK_LEATHER)
    sad.cube([-6, 11.5, -1.5], [2, 2, 2], IRON)
    sad.cube([4, 11.5, -1.5], [2, 2, 2], IRON)
    m.mirror()
    m.visible_bounds = (4, 4, (0, 1.5, 0))
    return m


def model():
    return _build(PURE)


def variants():
    return [('celestial', _build(CELESTIAL))]


def animations():
    F = 42
    g = f'math.cos({DIST} * {F})'
    walk = {}
    sym(walk, 'leg_front_r', rotation=[f'{{P}}{g} * 40 * {SPEED}', 0, 0], phase_flip=True)
    sym(walk, 'leg_back_r', rotation=[f'-({{P}}{g}) * 40 * {SPEED}', 0, 0], phase_flip=True)
    walk['tail'] = {'rotation': [f'math.abs({g}) * 25 * {SPEED}', 0, 0]}
    walk['neck'] = {'rotation': [f'math.sin({DIST} * {F * 2}) * 5 * {SPEED}', 0, 0]}
    idle = {
        'tail': {'rotation': [0, f'math.sin({LIFE} * 70) * 14', 0]},
        'neck': {'rotation': [f'math.sin({LIFE} * 40) * 3', 0, 0]},
        'ear_r': {'rotation': [f'math.pow(math.sin({LIFE} * 50), 21) * 25', 0, 0]},
        'ear_l': {'rotation': [f'math.pow(math.sin({LIFE} * 50 + 40), 21) * 25', 0, 0]},
    }
    attack = {'neck': {'rotation': [f'{swing()} * -35 + math.sin(variable.attack_time * 360) * 20', 0, 0]}}
    rear = {'body': {'rotation': kf((0, [0, 0, 0]), (0.4, [-35, 0, 0]), (1.0, [-35, 0, 0]), (1.4, [0, 0, 0])),
                     'position': kf((0, [0, 0, 0]), (0.4, [0, 4, 0]), (1.0, [0, 4, 0]), (1.4, [0, 0, 0]))},
            'neck': {'rotation': kf((0, [0, 0, 0]), (0.4, [20, 0, 0]), (1.0, [20, 0, 0]), (1.4, [0, 0, 0]))}}
    sym(rear, 'leg_front_r', rotation=kf((0, [0, 0, 0]), (0.4, [-60, 0, 0]), (0.7, [-20, 0, 0]),
                                         (1.0, [-60, 0, 0]), (1.4, [0, 0, 0])))
    sym(rear, 'leg_back_r', rotation=kf((0, [0, 0, 0]), (0.4, [35, 0, 0]), (1.0, [35, 0, 0]), (1.4, [0, 0, 0])))
    charge = {'neck': {'rotation': kf((0, [0, 0, 0]), (0.3, [-45, 0, 0]), (1.2, [-45, 0, 0]), (1.5, [0, 0, 0]))},
              'head': {'rotation': kf((0, [0, 0, 0]), (0.3, [-20, 0, 0]), (1.2, [-20, 0, 0]), (1.5, [0, 0, 0]))}}
    return {
        f'{A}.idle': anim(True, idle),
        f'{A}.walk': anim(True, walk),
        f'{A}.look': look_at('head', 30, 50),
        f'{A}.attack': anim(True, attack),
        f'{A}.rear': anim(False, rear, length=1.4),
        f'{A}.charge': anim(False, charge, length=1.5),
        f'{A}.sparkle': anim(True, {}, length=0.8, particles={'0.0': {'effect': 'sparkle', 'locator': 'horn_tip'}}),
    }


def controllers():
    from anim import attack_controller
    return attack_controller(NAME)


def client():
    return C.client_entity(
        NAME,
        geometry={'default': 'geometry.mythic.unicorn'},
        textures={'default': 'textures/entity/mythic/unicorn', 'variant': 'textures/entity/mythic/unicorn_celestial'},
        materials={'default': 'entity_emissive_alpha'},
        animations={'idle': f'{A}.idle', 'walk': f'{A}.walk', 'look': f'{A}.look', 'attack': f'{A}.attack',
                    'sparkle': f'{A}.sparkle',
                    'attack_controller': f'controller.animation.mythic.{NAME}.attack'},
        animate=['idle', 'walk', 'look', 'attack_controller', 'sparkle'],
        render_controllers=['controller.render.mythic.unicorn'],
        egg=('#eceaf4', '#d9a6e6'),
        extra={'particle_effects': {'sparkle': 'minecraft:villager_happy'}},
    )


TAME_FOOD = ['minecraft:golden_apple', 'minecraft:golden_carrot', 'minecraft:enchanted_golden_apple']


def behavior():
    comps = C.merge(
        C.families('unicorn', 'mythic', 'mythic_mount', 'animal', 'mob'),
        C.health(70),
        {'minecraft:attack': {'damage': 9}},
        C.base_mob(1.3, 1.8, speed=0.32, follow=24, kb_resist=0.3),
        C.nav_walk(),
        {'minecraft:movement.basic': {}},
        {'minecraft:leashable': {'soft_distance': 4.0, 'hard_distance': 6.0, 'max_distance': 10.0}},
        {'minecraft:variant': {'value': 0}},
        C.loot(NAME),
        C.xp(15),
        {'minecraft:damage_sensor': {'triggers': [
            {'cause': 'fall', 'damage_multiplier': 0.4},
            {'cause': 'magic', 'damage_multiplier': 0.25},
            {'cause': 'wither', 'deals_damage': 'no'}]}},
        {'minecraft:healable': {'items': [
            {'item': 'minecraft:apple', 'heal_amount': 4}, {'item': 'minecraft:sugar', 'heal_amount': 2},
            {'item': 'minecraft:golden_carrot', 'heal_amount': 8}, {'item': 'minecraft:golden_apple', 'heal_amount': 20},
            {'item': 'minecraft:enchanted_golden_apple', 'heal_amount': 70}]}},
        {'minecraft:behavior.float': {'priority': 0}},
        {'minecraft:behavior.hurt_by_target': {'priority': 1, 'alert_same_type': True}},
        {'minecraft:behavior.melee_box_attack': {'priority': 3, 'speed_multiplier': 1.4, 'track_target': True}},
        C.wander(7, 0.8, xz=16),
        C.look(8, 10),
    )
    groups = {
        'mythic:wild': C.merge(
            C.despawn_default(),
            {'minecraft:tameable': {'probability': 0.34, 'tame_items': TAME_FOOD,
                                    'tame_event': {'event': 'mythic:on_tame', 'target': 'self'}}},
            {'minecraft:behavior.tempt': {'priority': 4, 'speed_multiplier': 0.9, 'items': TAME_FOOD,
                                          'within_radius': 12, 'can_tempt_while_ridden': False}},
            # shy: bolts from players unless they approach sneaking
            {'minecraft:behavior.avoid_mob_type': {'priority': 2, 'entity_types': [{
                'filters': {'all_of': [{'test': 'is_family', 'subject': 'other', 'value': 'player'},
                                       {'test': 'is_sneaking', 'subject': 'other', 'value': False}]},
                'max_dist': 10, 'walk_speed_multiplier': 1.1, 'sprint_speed_multiplier': 1.5}]}},
        ),
        'mythic:tamed': {
            'minecraft:is_tamed': {},
            'minecraft:persistent': {},
            'minecraft:behavior.follow_owner': {'priority': 5, 'speed_multiplier': 1.2, 'start_distance': 12,
                                                'stop_distance': 4, 'can_teleport': True},
            'minecraft:behavior.owner_hurt_by_target': {'priority': 1},
            'minecraft:behavior.owner_hurt_target': {'priority': 2},
            'minecraft:interact': {'interactions': [{
                'on_interact': {'filters': {'all_of': [
                    {'test': 'has_equipment', 'subject': 'other', 'domain': 'hand', 'value': 'saddle'},
                    {'test': 'is_family', 'subject': 'other', 'value': 'player'}]},
                    'event': 'mythic:saddle', 'target': 'self'},
                'use_item': True, 'play_sounds': 'saddle', 'interact_text': 'action.interact.saddle'}]},
        },
        'mythic:saddled': {
            'minecraft:is_saddled': {},
            'minecraft:loot': {'table': 'loot_tables/entities/mythic/unicorn_saddled.json'},
            'minecraft:input_ground_controlled': {},
            'minecraft:rideable': {
                'seat_count': 1, 'crouching_skip_interact': True, 'family_types': ['player'],
                'interact_text': 'action.interact.ride.horse',
                'seats': {'position': [0.0, 1.3, -0.15]}},
            'minecraft:behavior.player_ride_tamed': {},
        },
        'mythic:coat_pure': {'minecraft:variant': {'value': 0}},
        'mythic:coat_celestial': {'minecraft:variant': {'value': 1}},
    }
    events = {
        'minecraft:entity_spawned': {'sequence': [
            {'add': {'component_groups': ['mythic:wild']}},
            {'randomize': [{'weight': 85, 'add': {'component_groups': ['mythic:coat_pure']}},
                           {'weight': 15, 'add': {'component_groups': ['mythic:coat_celestial']}}]},
        ]},
        'mythic:on_tame': {'remove': {'component_groups': ['mythic:wild']},
                           'add': {'component_groups': ['mythic:tamed']}},
        'mythic:saddle': {'add': {'component_groups': ['mythic:saddled']}},
    }
    return C.entity(NAME, comps, groups, events)


def spawn_rules():
    return C.spawn_rule(NAME, 'animal', [
        C.cond(C.biome_any('flower_forest', 'cherry_grove', 'meadow', 'birch'), weight=3, herd=(1, 2),
               light=(7, 15), density=(2, 0), distance=(32, 128)),
    ])


def loot():
    base = [
        {'rolls': 1, 'conditions': [{'condition': 'killed_by_player'},
                                    {'condition': 'random_chance_with_looting', 'chance': 0.5,
                                     'looting_multiplier': 0.1}],
         'entries': [{'type': 'item', 'name': 'mythic:unicorn_horn', 'weight': 1}]},
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'minecraft:leather', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 0, 'max': 2}}]}]},
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'minecraft:glowstone_dust', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 4}}]}]},
    ]
    saddled = base + [{'rolls': 1, 'entries': [{'type': 'item', 'name': 'minecraft:saddle', 'weight': 1}]}]
    return {NAME: {'pools': base}, f'{NAME}_saddled': {'pools': saddled}}


SOUNDS = {'volume': 1.0, 'pitch': [1.1, 1.25], 'events': {
    'ambient': 'mob.horse.idle', 'hurt': 'mob.horse.hit', 'death': 'mob.horse.death',
    'step': {'sound': 'mob.horse.soft', 'volume': 0.4}, 'eat': 'mob.horse.eat'}}
LANG = {'name': 'Unicorn'}
POSES = [
    {'label': 'rest', 'panels': [{'yaw': 35}, {'yaw': 90}, {'yaw': 200}, {'yaw': -30, 'pitch': 30},
                                 {'yaw': 60, 'anims': [['rear', 0.6]]}]},
    {'label': 'celestial', 'texture': 'unicorn_celestial', 'panels': [
        {'yaw': 35}, {'yaw': 120, 'pitch': 30},
        {'yaw': 50, 'anims': [['walk', 0]], 'query': {'modified_move_speed': 1, 'modified_distance_moved': 2}}]},
]
