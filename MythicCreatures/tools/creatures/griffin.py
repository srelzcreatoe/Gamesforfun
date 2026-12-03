from modelkit import Model, Mat, ramp
from creatures.palette import GOLD, LEATHER, DARK_LEATHER, BLACK, IRON
from anim import anim, sym, kf, look_at, attack_controller, SPEED, DIST, LIFE, swing
import common as C

REST = [0, 90, 80]
TIP_REST = [0, 0, 172]
NAME = 'griffin'
A = f'animation.mythic.{NAME}'

WHITE_F = Mat(ramp('#efe7d6', 6, 0.55, 1.08), 'feathers', base=0.6, params={'feather_w': 3, 'feather_h': 3})
BROWN_F = Mat(ramp('#8a5a2b', 6, 0.45, 1.3), 'feathers', base=0.55, params={'feather_w': 3, 'feather_h': 4})
WING_F = Mat(ramp('#8a5a2b', 6, 0.42, 1.35), 'feathers', base=0.55,
             params={'feather_w': 3, 'feather_h': 5, 'cut': {'period': 3, 'depth': 2}})
WING_TIP_F = Mat(ramp('#5e3a1c', 6, 0.42, 1.45), 'feathers', base=0.55,
                 params={'feather_w': 3, 'feather_h': 6, 'cut': {'period': 3, 'depth': 3}})
LION = Mat(ramp('#c08a45', 6, 0.45, 1.25), 'fur', base=0.55)
LION_DARK = Mat(ramp('#7a5226', 6, 0.45, 1.3), 'fur', base=0.5)
BEAK = Mat(ramp('#e0b040', 6, 0.5, 1.25), 'horn', base=0.6, params={'axis': 'x'})
TALON = Mat(ramp('#d9a836', 6, 0.5, 1.2), 'scales', base=0.55, params={'scale_w': 2, 'scale_h': 2})
CLAW = Mat(ramp('#2a2420', 6, 0.5, 1.6), 'horn', base=0.45)
EYE = '#ffb000'


def model():
    m = Model('geometry.mythic.griffin', seed=71)
    m.bone('root', [0, 0, 0])
    body = m.bone('body', [0, 17, 0], 'root')
    body.cube([-5.5, 11, -11], [11, 12, 11], WHITE_F)                      # feathered chest
    body.cube([-5, 12, -1], [10, 10, 13], LION)                            # lion hindquarters
    body.cube([-4.5, 11.5, 8], [9, 9, 5], LION_DARK, inflate=-0.2)
    saddle = m.bone('saddle', [0, 22, 0], 'body')
    saddle.cube([-5, 22, -5], [10, 1, 10], LEATHER, inflate=0.2)
    saddle.cube([-2, 23, 3], [4, 2, 2], DARK_LEATHER)
    saddle.cube([-5.6, 13, -2], [1, 9, 2], DARK_LEATHER)
    saddle.cube([4.6, 13, -2], [1, 9, 2], DARK_LEATHER)
    saddle.cube([-6, 12, -2], [2, 2, 2], IRON)
    saddle.cube([4, 12, -2], [2, 2, 2], IRON)

    neck = m.bone('neck', [0, 21, -9], 'body', rotation=[-20, 0, 0])
    neck.cube([-3.5, 18, -15], [7, 8, 7], WHITE_F)
    head = m.bone('head', [0, 25, -13], 'neck', rotation=[20, 0, 0])
    sk = head.cube([-4, 24, -19], [8, 8, 8], WHITE_F)
    sk.decal('west', ['........', '..YY....', '..Yd....'], {'Y': EYE, 'd': BLACK}, ('top', 1))
    sk.decal('east', ['........', '....YY..', '....dY..'], {'Y': EYE, 'd': BLACK}, ('top', 1))
    sk.decal('north', ['........', '.d....d.', '.dd..dd.'], {'d': 1}, ('top', 1))
    head.cube([-2, 25, -23], [4, 4, 4], BEAK)                              # beak
    head.cube([-1.5, 23, -24], [3, 3, 2], BEAK)                            # hooked tip
    crest = m.bone('crest', [0, 31, -12], 'head', rotation=[35, 0, 0])
    crest.cube([-2, 30, -13], [4, 0, 8], BROWN_F)
    crest.cube([-3, 29, -12], [6, 0, 6], BROWN_F)
    ear = m.bone('ear_r', [-3, 31, -13], 'head', rotation=[20, 0, -20])
    ear.cube([-4, 31, -13], [2, 3, 1], BROWN_F)

    # eagle forelegs
    fl = m.bone('leg_front_r', [-3.5, 12, -6], 'body')
    fl.cube([-5.5, 3, -7.5], [3, 9, 3], TALON)
    fl.cube([-6, 0, -9.5], [4, 3, 4], TALON)
    fl.cube([-6, 0, -10.5], [1, 1, 1], CLAW)
    fl.cube([-3, 0, -10.5], [1, 1, 1], CLAW)
    # lion hind legs
    hl = m.bone('leg_back_r', [-3.5, 13, 8], 'body')
    hl.cube([-6, 5, 5.5], [4, 9, 5], LION)
    hl.cube([-6, 0, 5], [4, 5, 5], LION)
    tail = m.bone('tail', [0, 21, 12], 'body', rotation=[-35, 0, 0])
    tail.cube([-1, 20, 12], [2, 2, 12], LION)
    tail.cube([-1.5, 19.5, 23], [3, 3, 4], LION_DARK)

    # wings: rest pose is folded along the back; the flight animation unfolds them
    wing = m.bone('wing_r', [-6.6, 23, -6], 'body', rotation=REST)
    wing.cube([-18.6, 22, -7], [12, 2, 3], BROWN_F)
    wing.cube([-18.6, 23, -4], [12, 0, 12], WING_F)
    tip = m.bone('wing_tip_r', [-18.6, 23, -6], 'wing_r', rotation=TIP_REST)
    tip.cube([-30.6, 22.5, -6.5], [12, 1, 2], BROWN_F)
    tip.cube([-32.6, 23, -4.5], [14, 0, 14], WING_TIP_F)
    m.mirror()
    m.visible_bounds = (6, 4, (0, 1, 0))
    return m


UNFOLD = [-REST[0], -REST[1], -REST[2]]


def animations():
    F = 40
    g = f'math.cos({DIST} * {F})'
    walk = {}
    sym(walk, 'leg_front_r', rotation=[f'{{P}}{g} * 35 * {SPEED}', 0, 0], phase_flip=True)
    sym(walk, 'leg_back_r', rotation=[f'-({{P}}{g}) * 35 * {SPEED}', 0, 0], phase_flip=True)
    walk['tail'] = {'rotation': [0, f'{g} * 15 * {SPEED}', 0]}
    walk['neck'] = {'rotation': [f'math.sin({DIST} * {F * 2}) * 4 * {SPEED}', 0, 0]}
    idle = {
        'tail': {'rotation': [f'math.sin({LIFE} * 50) * 5', f'math.sin({LIFE} * 70) * 12', 0]},
        'crest': {'rotation': [f'math.sin({LIFE} * 90) * 4', 0, 0]},
        'body': {'scale': [1, f'1 + math.sin({LIFE} * 100) * 0.01', 1]},
    }
    fly = {
        'body': {'rotation': [f'-5 + {SPEED} * 10', 0, 0]},
        'leg_front_r': {'rotation': [55, 0, 0]}, 'leg_front_l': {'rotation': [55, 0, 0]},
        'leg_back_r': {'rotation': [60, 0, 0]}, 'leg_back_l': {'rotation': [60, 0, 0]},
        'tail': {'rotation': [30, 0, 0]},
    }
    sym(fly, 'wing_r', rotation=[0, UNFOLD[1], f'{UNFOLD[2]} + math.sin({LIFE} * 480) * 38'])
    sym(fly, 'wing_tip_r', rotation=[0, 0, f'{-TIP_REST[2]} + math.sin({LIFE} * 480 - 50) * 28'])
    attack = {
        'neck': {'rotation': [f'{swing()} * 25', 0, 0]},
        'head': {'rotation': [f'{swing()} * 15', 0, 0]},
        'leg_front_r': {'rotation': [f'-{swing()} * 70', 0, 0]},
        'leg_front_l': {'rotation': [f'-{swing()} * 70', 0, 0]},
    }
    screech = {'neck': {'rotation': kf((0, [0, 0, 0]), (0.3, [-25, 0, 0]), (1.0, [-25, 0, 0]), (1.3, [0, 0, 0]))},
               'head': {'rotation': kf((0, [0, 0, 0]), (0.3, [-20, 0, 0]), (1.0, [-20, 0, 0]), (1.3, [0, 0, 0]))}}
    sym(screech, 'wing_r', rotation=kf((0, [0, 0, 0]), (0.3, [0, -70, 40]), (1.0, [0, -70, 40]), (1.3, [0, 0, 0])))
    return {
        f'{A}.idle': anim(True, idle),
        f'{A}.walk': anim(True, walk),
        f'{A}.fly': anim(True, fly),
        f'{A}.look': look_at('head', 35, 60),
        f'{A}.attack': anim(True, attack),
        f'{A}.screech': anim(False, screech, length=1.3),
    }


def controllers():
    c = attack_controller(NAME)
    c[f'controller.animation.mythic.{NAME}.move'] = {
        'initial_state': 'ground',
        'states': {
            'ground': {'animations': ['walk'], 'transitions': [{'flying': '!query.is_on_ground && !query.is_in_water'}],
                       'blend_transition': 0.25},
            'flying': {'animations': ['fly'], 'transitions': [{'ground': 'query.is_on_ground || query.is_in_water'}],
                       'blend_transition': 0.25},
        },
    }
    return c


def client():
    return C.client_entity(
        NAME,
        geometry={'default': 'geometry.mythic.griffin'},
        textures={'default': 'textures/entity/mythic/griffin'},
        materials={'default': 'entity_alphatest', 'wings': 'entity_alphatest'},
        animations={'idle': f'{A}.idle', 'walk': f'{A}.walk', 'fly': f'{A}.fly', 'look': f'{A}.look',
                    'attack': f'{A}.attack',
                    'move_controller': f'controller.animation.mythic.{NAME}.move',
                    'attack_controller': f'controller.animation.mythic.{NAME}.attack'},
        animate=['idle', 'move_controller', 'look', 'attack_controller'],
        render_controllers=['controller.render.mythic.mount'],
        egg=('#efe7d6', '#c08a45'),
    )


TAME_FOOD = ['minecraft:beef', 'minecraft:mutton', 'minecraft:chicken', 'minecraft:rabbit',
             'minecraft:porkchop', 'minecraft:cod', 'minecraft:salmon']


def behavior():
    comps = C.merge(
        C.families('griffin', 'mythic', 'mythic_mount', 'animal', 'mob'),
        C.health(60),
        {'minecraft:attack': {'damage': 8}},
        C.base_mob(1.3, 1.9, speed=0.3, follow=24, kb_resist=0.3, fall_damage=False),
        C.nav_walk(),
        {'minecraft:movement.basic': {}},
        {'minecraft:physics': {}},
        {'minecraft:leashable': {'soft_distance': 4.0, 'hard_distance': 6.0, 'max_distance': 10.0}},
        C.loot(NAME),
        C.xp(10),
        {'minecraft:healable': {'items': [{'item': f, 'heal_amount': 6} for f in TAME_FOOD]}},
        {'minecraft:behavior.float': {'priority': 0}},
        {'minecraft:behavior.hurt_by_target': {'priority': 1, 'alert_same_type': True}},
        {'minecraft:behavior.melee_box_attack': {'priority': 3, 'speed_multiplier': 1.4, 'track_target': True}},
        {'minecraft:behavior.leap_at_target': {'priority': 4, 'yd': 0.5, 'must_be_on_ground': True}},
        C.wander(8, 0.8, xz=14),
        C.look(9, 12),
    )
    groups = {
        'mythic:wild': C.merge(
            C.despawn_default(),
            {'minecraft:tameable': {'probability': 0.25, 'tame_items': TAME_FOOD,
                                    'tame_event': {'event': 'mythic:on_tame', 'target': 'self'}}},
            {'minecraft:behavior.tempt': {'priority': 5, 'speed_multiplier': 1.0, 'items': TAME_FOOD,
                                          'within_radius': 10}},
            {'minecraft:behavior.nearest_prioritized_attackable_target': {
                'priority': 2, 'reselect_targets': True, 'must_see': True, 'within_radius': 16,
                'entity_types': [{'filters': {'any_of': [
                    {'test': 'is_family', 'subject': 'other', 'value': 'horse'},
                    {'test': 'is_family', 'subject': 'other', 'value': 'rabbit'},
                    {'test': 'is_family', 'subject': 'other', 'value': 'chicken'}]}, 'max_dist': 16}]}},
        ),
        'mythic:tamed': {
            'minecraft:is_tamed': {},
            'minecraft:persistent': {},
            'minecraft:behavior.follow_owner': {'priority': 5, 'speed_multiplier': 1.2, 'start_distance': 10,
                                                'stop_distance': 3, 'can_teleport': True},
            'minecraft:sittable': {},
            'minecraft:behavior.stay_while_sitting': {'priority': 2},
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
            'minecraft:loot': {'table': 'loot_tables/entities/mythic/griffin_saddled.json'},
            'minecraft:input_ground_controlled': {},
            'minecraft:rideable': {
                'seat_count': 1, 'crouching_skip_interact': True, 'family_types': ['player'],
                'interact_text': 'action.interact.ride.horse',
                'seats': {'position': [0.0, 1.45, 0.15]}},
            'minecraft:behavior.player_ride_tamed': {},
        },
    }
    events = {
        'minecraft:entity_spawned': {'add': {'component_groups': ['mythic:wild']}},
        'mythic:on_tame': {'remove': {'component_groups': ['mythic:wild']},
                           'add': {'component_groups': ['mythic:tamed']}},
        'mythic:saddle': {'remove': {'component_groups': ['mythic:tamed']},
                          'add': {'component_groups': ['mythic:tamed', 'mythic:saddled']}},
    }
    return C.entity(NAME, comps, groups, events)


def spawn_rules():
    return C.spawn_rule(NAME, 'animal', [
        C.cond(C.biome_any('extreme_hills', 'meadow', 'stony_peaks', 'mesa', 'savanna'), weight=5, herd=(1, 2),
               light=(7, 15), difficulty=None, density=(2, 0)),
    ])


def loot():
    base = [
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'mythic:griffin_feather', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 3}},
                                                {'function': 'looting_enchant', 'count': {'min': 0, 'max': 1}}]}]},
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'minecraft:feather', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 4}}]}]},
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'minecraft:leather', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 0, 'max': 2}}]}]},
    ]
    saddled = base + [{'rolls': 1, 'entries': [{'type': 'item', 'name': 'minecraft:saddle', 'weight': 1}]}]
    return {NAME: {'pools': base}, f'{NAME}_saddled': {'pools': saddled}}


SOUNDS = {'volume': 1.0, 'pitch': [0.7, 0.85], 'events': {
    'ambient': 'mob.parrot.idle', 'hurt': {'sound': 'mob.phantom.hurt', 'pitch': [1.2, 1.4]},
    'death': {'sound': 'mob.phantom.death', 'pitch': [1.1, 1.3]},
    'step': {'sound': 'mob.horse.wood', 'volume': 0.3} if False else {'sound': 'mob.wolf.step', 'volume': 0.4}}}
LANG = {'name': 'Griffin'}
POSES = [
    {'label': 'rest', 'panels': [{'yaw': 35}, {'yaw': 90}, {'yaw': 160}, {'yaw': -30, 'pitch': 40}]},
    {'label': 'actions', 'panels': [
        {'yaw': 50, 'anims': [['walk', 0]], 'query': {'modified_move_speed': 1, 'modified_distance_moved': 2}},
        {'yaw': 30, 'pitch': 30, 'anims': [['fly', 0]], 'query': {'life_time': 0.1}},
        {'yaw': 160, 'pitch': 40, 'anims': [['fly', 0]], 'query': {'life_time': 0.5}},
        {'yaw': 50, 'anims': [['attack', 0]], 'vars': {'attack_time': 0.5}},
    ]},
]
