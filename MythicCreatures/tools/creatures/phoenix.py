from modelkit import Model, Mat, ramp
from creatures.palette import BLACK
from anim import anim, sym, kf, look_at, LIFE, SPEED
import common as C

NAME = 'phoenix'
A = f'animation.mythic.{NAME}'

# (body, belly, wing, flame tip, beak, eye) - first life burns with fire, the reborn phoenix with soul fire
FIRE = dict(body='#c8401c', belly='#f09a2a', wing='#d4521c', tip='#ffc436', crest='#ffd24a', beak='#e8c05a',
            eye='#fff4a020')
SOUL = dict(body='#1f5d74', belly='#46b6c9', wing='#227089', tip='#7ff6ff', crest='#b8fbff', beak='#c9e6e8',
            eye='#e8ffff20')


def _mats(p):
    glow = 175   # partial emissive: the whole bird smoulders under entity_emissive_alpha
    return dict(
        body=Mat(ramp(p['body'], 6, 0.5, 1.35), 'feathers', base=0.58, alpha=glow,
                 params={'feather_w': 3, 'feather_h': 3}),
        belly=Mat(ramp(p['belly'], 6, 0.55, 1.2), 'feathers', base=0.6, alpha=glow,
                  params={'feather_w': 2, 'feather_h': 2}),
        wing=Mat(ramp(p['wing'], 6, 0.45, 1.45), 'feathers', base=0.55,
                 params={'feather_w': 3, 'feather_h': 5, 'cut': {'period': 3, 'depth': 2}}),
        tip=Mat(ramp(p['tip'], 6, 0.5, 1.15), 'flame', base=0.6,
                params={'cut': {'period': 2, 'depth': 3}}),
        crest=Mat(ramp(p['crest'], 6, 0.55, 1.1), 'flame', base=0.62, alpha=70),
        beak=Mat(ramp(p['beak'], 6, 0.5, 1.2), 'horn', base=0.6, params={'axis': 'z'}),
        talon=Mat(ramp('#3a2a22', 6, 0.5, 1.6), 'horn', base=0.5),
        eye=p['eye'],
    )


def _build(p, seed=88):
    M = _mats(p)
    m = Model('geometry.mythic.phoenix', seed=seed)
    m.bone('root', [0, 0, 0])
    body = m.bone('body', [0, 18, 0], 'root')
    chest_mat = Mat(M['body'].ramp, 'feathers', base=0.58, alpha=M['body'].alpha,
                    params={'feather_w': 3, 'feather_h': 3, 'faces': {'down': M['belly'], 'north': M['belly']}})
    body.cube([-4, 13, -7], [8, 9, 9], chest_mat)
    body.cube([-3.5, 14, 2], [7, 7, 6], M['body'])
    body.cube([-2.5, 15, 8], [5, 5, 3], M['body'])
    body.locator('core', [0, 17, 0])

    neck = m.bone('neck', [0, 20, -6], 'body', rotation=[-35, 0, 0])
    neck.cube([-2.5, 19, -11], [5, 5, 6], M['body'], inflate=0.1)
    head = m.bone('head', [0, 24, -10], 'neck', rotation=[35, 0, 0])
    sk = head.cube([-3, 23, -15], [6, 6, 6], M['body'])
    eye_art = ['......', '.YY...', '.Yd...']
    sk.decal('west', eye_art, {'Y': M['eye'], 'd': BLACK}, ('top', 1))
    sk.decal('east', [r[::-1] for r in eye_art], {'Y': M['eye'], 'd': BLACK}, ('top', 1))
    head.cube([-1.5, 24, -18], [3, 3, 3], M['beak'])
    head.cube([-1, 23, -18.5], [2, 1.5, 1.5], M['beak'])
    head.locator('beak', [0, 25, -19])
    crest = m.bone('crest', [0, 29, -12], 'head', rotation=[-30, 0, 0])
    crest.cube([-0.5, 29, -13], [1, 5, 2], M['crest'])
    crest.cube([-0.5, 28, -11], [1, 7, 2], M['crest'])
    crest.cube([-0.5, 27, -9], [1, 6, 2], M['crest'])
    crest.cube([-1.5, 29, -12], [3, 2, 4], M['crest'])

    leg = m.bone('leg_r', [-2, 14, -1], 'body')
    leg.cube([-3, 10, -2], [2, 4, 2], M['belly'])
    leg.cube([-3.5, 9, -4], [3, 1, 4], M['talon'])

    # wings: spread at rest (it lives in the air); the perch animation folds them
    wing = m.bone('wing_r', [-4, 21, -4], 'body')
    wing.cube([-15, 20.5, -5], [11, 2, 3], M['body'])
    wing.cube([-15, 21.5, -2], [11, 0, 12], M['wing'])
    tip = m.bone('wing_tip_r', [-15, 21.5, -4], 'wing_r')
    tip.cube([-25, 21, -4.5], [10, 1, 2], M['body'])
    tip.cube([-28, 21.5, -2.5], [13, 0, 15], M['tip'])
    tip.locator('wingtip_r', [-26, 21.5, 4])

    # long flame tail
    tail = m.bone('feather_tail', [0, 17, 10], 'body', rotation=[-12, 0, 0])
    tail.cube([-2, 17, 10], [4, 0, 12], M['wing'])
    tail2 = m.bone('feather_tail2', [0, 17, 22], 'feather_tail')
    tail2.cube([-2.5, 17, 22], [5, 0, 12], M['tip'])
    tail2.locator('tail_tip', [0, 17, 32])
    side = m.bone('feather_side_r', [-1.5, 17.5, 10], 'body', rotation=[-8, 25, 0])
    side.cube([-3.5, 17.5, 10], [3, 0, 16], M['tip'])
    m.mirror()
    m.visible_bounds = (7, 5, (0, 1.2, 0))
    return m


def model():
    return _build(FIRE)


def variants():
    return [('soul', _build(SOUL))]


FOLD = [0, 80, 70]


def animations():
    flap = 'math.sin({t} * 300)'
    fly = {
        'body': {'rotation': [f'-6 + {SPEED} * 14', 0, 0],
                 'position': [0, f'math.sin({LIFE} * 300 - 90) * 0.8', 0]},
        'leg_r': {'rotation': [70, 0, 0]}, 'leg_l': {'rotation': [70, 0, 0]},
        'feather_tail': {'rotation': [f'math.sin({LIFE} * 300 - 60) * 6', f'math.sin({LIFE} * 90) * 8', 0]},
        'feather_tail2': {'rotation': [f'math.sin({LIFE} * 300 - 120) * 10', f'math.sin({LIFE} * 90 - 40) * 10', 0]},
        'crest': {'rotation': [f'math.sin({LIFE} * 300) * 5', 0, 0]},
    }
    sym(fly, 'wing_r', rotation=[0, 0, f'{flap.format(t=LIFE)} * 38 + 4'])
    sym(fly, 'wing_tip_r', rotation=[0, 0, f'{flap.format(t=LIFE + " - 0.12")} * 26'])
    sym(fly, 'feather_side_r', rotation=[0, f'math.sin({LIFE} * 120) * 6', 0])
    perch = {
        'leg_r': {'rotation': [0, 0, 0]},
        'feather_tail': {'rotation': [25, 0, 0]},
        'feather_tail2': {'rotation': [15, 0, 0]},
    }
    sym(perch, 'wing_r', rotation=FOLD)
    sym(perch, 'wing_tip_r', rotation=[0, 0, 168])
    # script-played abilities
    nova = {'body': {'rotation': kf((0, [0, 0, 0]), (0.5, [-35, 0, 0]), (0.8, [10, 0, 0]), (1.4, [0, 0, 0])),
                     'scale': kf((0, [1, 1, 1]), (0.5, [1.08, 1.08, 1.08]), (0.8, [0.95, 0.95, 0.95]),
                                 (1.4, [1, 1, 1]))}}
    sym(nova, 'wing_r', rotation=kf((0, [0, 0, 0]), (0.5, [0, -25, -55]), (0.8, [0, 10, 40]), (1.4, [0, 0, 0])))
    dive = {'body': {'rotation': kf((0, [0, 0, 0]), (0.3, [45, 0, 0]), (1.2, [45, 0, 0]), (1.5, [0, 0, 0]))}}
    sym(dive, 'wing_r', rotation=kf((0, [0, 0, 0]), (0.3, [0, 60, 30]), (1.2, [0, 60, 30]), (1.5, [0, 0, 0])))
    sym(dive, 'wing_tip_r', rotation=kf((0, [0, 0, 0]), (0.3, [0, 30, 0]), (1.2, [0, 30, 0]), (1.5, [0, 0, 0])))
    rebirth = {'root': {'scale': kf((0, [0.2, 0.2, 0.2]), (1.2, [1.1, 1.1, 1.1]), (1.6, [1, 1, 1])),
                        'rotation': kf((0, [0, 0, 0]), (1.2, [0, 720, 0]), (1.6, [0, 720, 0]))}}
    sym(rebirth, 'wing_r', rotation=kf((0, FOLD), (1.0, FOLD), (1.4, [0, 0, -30]), (1.6, [0, 0, 0])))
    screech = {'neck': {'rotation': kf((0, [0, 0, 0]), (0.25, [-20, 0, 0]), (0.9, [-20, 0, 0]), (1.1, [0, 0, 0]))},
               'head': {'rotation': kf((0, [0, 0, 0]), (0.25, [-25, 0, 0]), (0.9, [-25, 0, 0]), (1.1, [0, 0, 0]))}}
    return {
        f'{A}.fly': anim(True, fly),
        f'{A}.perch': anim(True, perch),
        f'{A}.look': look_at('head', 30, 60),
        f'{A}.embers': anim(True, {}, length=0.6, particles={
            '0.0': [{'effect': 'flame', 'locator': 'tail_tip'}, {'effect': 'smoke', 'locator': 'core'}],
            '0.3': [{'effect': 'flame', 'locator': 'wingtip_r'}, {'effect': 'flame', 'locator': 'wingtip_l'}]}),
        f'{A}.nova': anim(False, nova, length=1.4),
        f'{A}.dive': anim(False, dive, length=1.5),
        f'{A}.rebirth': anim(False, rebirth, length=1.6),
        f'{A}.screech': anim(False, screech, length=1.1),
    }


def controllers():
    return {f'controller.animation.mythic.{NAME}.move': {
        'initial_state': 'flying',
        'states': {
            'flying': {'animations': ['fly'], 'blend_transition': 0.3,
                       'transitions': [{'perched': 'query.is_on_ground && query.modified_move_speed < 0.05'}]},
            'perched': {'animations': ['perch'], 'blend_transition': 0.3,
                        'transitions': [{'flying': '!query.is_on_ground || query.modified_move_speed > 0.05'}]},
        },
    }}


def client():
    return C.client_entity(
        NAME,
        geometry={'default': 'geometry.mythic.phoenix'},
        textures={'default': 'textures/entity/mythic/phoenix', 'variant': 'textures/entity/mythic/phoenix_soul'},
        materials={'default': 'entity_emissive_alpha', 'wings': 'entity_alphatest'},
        animations={'fly': f'{A}.fly', 'perch': f'{A}.perch', 'look': f'{A}.look', 'embers': f'{A}.embers',
                    'move_controller': f'controller.animation.mythic.{NAME}.move'},
        animate=['move_controller', 'look', 'embers'],
        render_controllers=['controller.render.mythic.winged_variant'],
        egg=('#c8401c', '#ffc436'),
        scale=1.3,
        extra={'particle_effects': {'flame': 'minecraft:basic_flame_particle',
                                    'smoke': 'minecraft:basic_smoke_particle'}},
    )


def behavior():
    comps = C.merge(
        C.families('phoenix', 'mythic', 'mythic_boss', 'mob'),
        C.health(150),
        {'minecraft:attack': {'damage': 9}},
        C.base_mob(1.3, 1.9, speed=0.3, follow=40, kb_resist=0.4, fall_damage=False),
        {'minecraft:navigation.hover': {
            'can_path_over_water': True, 'can_path_over_lava': True, 'can_sink': False, 'can_pass_doors': False,
            'can_path_from_air': True, 'avoid_water': True, 'avoid_damage_blocks': False, 'avoid_sun': False}},
        {'minecraft:movement.hover': {}},
        {'minecraft:flying_speed': {'value': 0.32}},
        {'minecraft:can_fly': {}},
        {'minecraft:fire_immune': {}},
        {'minecraft:damage_sensor': {'triggers': [
            {'cause': 'fall', 'deals_damage': 'no'},
            {'cause': 'fire', 'deals_damage': 'no'},
            {'cause': 'fire_tick', 'deals_damage': 'no'},
            {'cause': 'lava', 'deals_damage': 'no'},
            {'cause': 'magma', 'deals_damage': 'no'},
            {'cause': 'drowning', 'damage_multiplier': 2.0},
        ]}},
        {'minecraft:shooter': {'def': 'minecraft:small_fireball'}},
        C.boss('Phoenix', 48),
        C.xp(120),
        {'minecraft:variant': {'value': 0}},
        {'minecraft:behavior.hurt_by_target': {'priority': 1, 'alert_same_type': True}},
        {'minecraft:behavior.ranged_attack': {
            'priority': 3, 'burst_shots': 3, 'burst_interval': 0.3, 'charge_charged_trigger': 0.0,
            'charge_shoot_trigger': 2.0, 'attack_interval_min': 2.0, 'attack_interval_max': 3.5,
            'attack_radius': 22.0}},
        {'minecraft:behavior.random_hover': {'priority': 8, 'xz_dist': 14, 'y_dist': 6, 'y_offset': -1,
                                             'interval': 1, 'hover_height': [2, 9]}},
        C.look(9, 16),
    )
    for k in ('minecraft:jump.static', 'minecraft:can_climb'):
        comps.pop(k, None)
    groups = {
        'mythic:first_life': C.merge(C.despawn_default(), C.loot('phoenix_ash')),
        'mythic:reborn': C.merge(
            C.loot(NAME),
            {'minecraft:variant': {'value': 1}},
            {'minecraft:persistent': {}},
            C.boss('Reborn Phoenix', 48),
            {'minecraft:attack': {'damage': 12, 'effect_name': 'wither', 'effect_duration': 4}},
            C.hostile_targets(priority=2, radius=32, must_see=False, villagers=False, golems=False),
        ),
        'mythic:persistent': {'minecraft:persistent': {}},
    }
    events = {
        'minecraft:entity_spawned': {'add': {'component_groups': ['mythic:first_life']}},
        'mythic:rebirth': {'remove': {'component_groups': ['mythic:first_life']},
                           'add': {'component_groups': ['mythic:reborn']}},
        'mythic:persist': {'add': {'component_groups': ['mythic:persistent']}},
    }
    return C.entity(NAME, comps, groups, events)


def spawn_rules():
    return C.spawn_rule(NAME, 'monster', [
        C.cond(C.biome_any('basalt_deltas', 'crimson_forest'), weight=3, density=(2, 2), distance=(32, 128)),
        C.cond(C.biome_any('desert', 'mesa'), weight=1, light=(10, 15), density=(1, 0), distance=(32, 128),
               difficulty='easy', extra={'minecraft:height_filter': {'min': 60, 'max': 200}}),
    ])


def loot():
    first = {'pools': [
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'minecraft:blaze_powder', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 3}}]}]},
    ]}
    final = {'pools': [
        {'rolls': 1, 'conditions': [{'condition': 'killed_by_player'}],
         'entries': [{'type': 'item', 'name': 'mythic:phoenix_feather', 'weight': 1,
                      'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 2}},
                                    {'function': 'looting_enchant', 'count': {'min': 0, 'max': 1}}]}]},
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'minecraft:blaze_rod', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 2, 'max': 5}}]}]},
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'minecraft:gold_ingot', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 2, 'max': 6}}]}]},
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'minecraft:feather', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 2, 'max': 6}}]}]},
        {'rolls': 1, 'conditions': [{'condition': 'random_chance_with_looting', 'chance': 0.25,
                                     'looting_multiplier': 0.05}],
         'entries': [{'type': 'item', 'name': 'minecraft:totem_of_undying', 'weight': 1}]},
    ]}
    return {NAME: final, 'phoenix_ash': first}


SOUNDS = {'volume': 1.2, 'pitch': [1.1, 1.3], 'events': {
    'ambient': {'sound': 'mob.parrot.idle', 'pitch': [0.55, 0.7]},
    'hurt': {'sound': 'mob.blaze.hit', 'pitch': [1.0, 1.2]},
    'death': {'sound': 'mob.blaze.death', 'pitch': [0.6, 0.7]},
    'shoot': {'sound': 'mob.blaze.shoot', 'pitch': [0.8, 1.0]},
    'flap': {'sound': 'mob.enderdragon.flap', 'volume': 0.6, 'pitch': [1.5, 1.7]}}}
LANG = {'name': 'Phoenix'}
POSES = [
    {'label': 'rest', 'panels': [
        {'yaw': 35, 'pitch': 20, 'anims': [['fly', 0]], 'query': {'life_time': 0.05}},
        {'yaw': 90, 'anims': [['fly', 0]], 'query': {'life_time': 0.05}},
        {'yaw': 180, 'pitch': 50, 'anims': [['fly', 0]], 'query': {'life_time': 0.3}},
        {'yaw': 40, 'anims': [['perch', 0]]},
        {'yaw': 40, 'anims': [['nova', 0.5]]},
    ]},
    {'label': 'soul', 'texture': 'phoenix_soul', 'panels': [
        {'yaw': 35, 'pitch': 20, 'anims': [['fly', 0]], 'query': {'life_time': 0.05}},
        {'yaw': 120, 'pitch': 10, 'anims': [['dive', 0.6]]},
    ]},
]
