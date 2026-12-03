from modelkit import Model, Mat, ramp
from creatures.palette import BONE, IVORY_HORN, EYE_GOLD, BLACK
from anim import anim, sym, kf, look_at, attack_controller, SPEED, DIST, LIFE, swing
import common as C

NAME = 'basilisk'
A = f'animation.mythic.{NAME}'

BELLY = Mat(ramp('#b9ad6a', 6, 0.5, 1.2), 'plates', base=0.6, params={'rivets': False, 'band': 3})
SCALE = Mat(ramp('#355c2c', 6, 0.42, 1.35, hue_shift=0.04), 'scales', base=0.52,
            params={'faces': {'down': BELLY}, 'scale_w': 4, 'scale_h': 3})
SCALE_DARK = Mat(ramp('#243f22', 6, 0.42, 1.4, hue_shift=0.04), 'scales', base=0.5,
                 params={'faces': {'down': BELLY}, 'scale_w': 4, 'scale_h': 3})
TONGUE = Mat(ramp('#b8323a', 6, 0.5, 1.2), 'flat', base=0.6)
FRILL = Mat(ramp('#6e8f3a', 6, 0.45, 1.3), 'feathers', base=0.55, params={'feather_w': 4, 'feather_h': 5})
MOUTH = Mat(ramp('#7a2b33', 6, 0.5, 1.2), 'skin', base=0.55)

SEGMENTS = [  # (width, height, length)
    (13, 12, 13), (12, 11, 13), (11, 10, 12), (10, 9, 12), (9, 8, 12),
    (8, 7, 11), (7, 6, 11), (6, 5, 10), (4, 4, 10), (3, 3, 8),
]


def diamond(w):
    """A darker diamond band painted along the back (top face)."""
    return None


def model():
    m = Model('geometry.mythic.basilisk', seed=23)
    m.bone('root', [0, 0, 0])
    body = m.bone('body', [0, 6, 0], 'root')
    base = body.cube([-7, 0, -4], [14, 12, 14], SCALE)
    base.decal('up', ['..d..', '.ddd.', 'ddddd', '.ddd.', '..d..'], {'d': 0})
    # trailing body: a chain of tapering segments (slither animation bends each joint)
    z = 10
    parent = 'body'
    for i, (w, h, L) in enumerate(SEGMENTS):
        bn = f'seg{i + 1}'
        curve = [14, 16, 6, -18, -22, -8, 16, 22, 10, -12][i]
        b = m.bone(bn, [0, h / 2, z], parent, rotation=[0, curve, 0])
        mat = SCALE_DARK if i % 2 else SCALE
        c = b.cube([-w / 2, 0, z], [w, h, L], mat)
        if w >= 6:
            c.decal('up', ['..d..', '.ddd.', 'ddddd', '.ddd.', '..d..'][:min(5, L)], {'d': 0})
        z += L
        parent = bn
    tip = m.bone('tail_spike', [0, 1.5, z], parent)
    tip.cube([-1, 0.5, z], [2, 2, 5], BONE)
    tip.cube([-0.5, 1, z + 5], [1, 1, 3], BONE)

    # raised front: a cobra-like stance, the neck rises from the base coil
    neck1 = m.bone('neck1', [0, 7, -2], 'body', rotation=[-62, 0, 0])
    neck1.cube([-6.5, 0.5, -16], [13, 13, 14], SCALE)
    neck2 = m.bone('neck2', [0, 7, -15], 'neck1', rotation=[-22, 0, 0])
    neck2.cube([-6, 1, -28], [12, 12, 13], SCALE_DARK)
    # hood that flares during the petrifying gaze
    frill = m.bone('frill_r', [-6, 7, -18], 'neck2', rotation=[0, 55, 0])
    frill.cube([-15, 7, -28], [9, 0, 13], FRILL)

    head = m.bone('head', [0, 7, -27], 'neck2', rotation=[80, 0, 0])
    skull = head.cube([-6.5, 3, -39], [13, 9, 12], SCALE)
    skull.decal('west', ['............', '............', '..EEE.......', '.dEdE.......'],
                {'E': EYE_GOLD, 'd': BLACK}, ('top', 1))
    skull.decal('east', ['............', '............', '.......EEE..', '.......EdEd.'],
                {'E': EYE_GOLD, 'd': BLACK}, ('top', 1))
    skull.decal('north', ['.............', '.EEE.....EEE.', '.Edd.....ddE.'], {'E': EYE_GOLD, 'd': BLACK}, ('top', 2))
    snout = head.cube([-5.5, 4, -45], [11, 6, 6], SCALE)
    snout.decal('north', ['...........', '.d.......d.'], {'d': BLACK}, ('top', 1))
    brow = m.bone('brow_r', [-6.5, 12, -33], 'head')
    brow.cube([-7.5, 10.5, -38], [3, 2, 7], SCALE_DARK)
    # basilisk crown: a crest of horn spikes, the "king of serpents"
    crest = m.bone('crest', [0, 12, -33], 'head')
    crest.cube([-1, 12, -36], [2, 7, 2], IVORY_HORN, pivot=[0, 12, -35], rotation=[-25, 0, 0])
    crest.cube([-1, 11.5, -31], [2, 6, 2], IVORY_HORN, pivot=[0, 12, -30], rotation=[-40, 0, 0])
    horn = m.bone('horn_r', [-5, 12, -35], 'head', rotation=[-30, 0, 30])
    horn.cube([-6, 12, -36], [2, 6, 2], IVORY_HORN)
    horn.cube([-5.5, 18, -35.5], [1, 3, 1], IVORY_HORN)
    horn2 = m.bone('horn_back_r', [-5, 11, -29], 'head', rotation=[-55, 0, 35])
    horn2.cube([-6, 11, -30], [2, 7, 2], IVORY_HORN)

    jaw = m.bone('jaw', [0, 4, -29], 'head')
    jaw.cube([-5.5, 1, -44], [11, 3, 15], SCALE)
    jaw.cube([-5, 3.6, -43.5], [10, 0, 14], MOUTH)
    fang = m.bone('fang_r', [-4, 4, -43], 'head')
    fang.cube([-4.5, 1, -44.5], [1, 3, 1], BONE)
    tongue = m.bone('tongue', [0, 3.8, -42], 'jaw')
    tongue.cube([-0.5, 3.8, -49], [1, 0, 7], TONGUE)
    tongue.cube([-1.5, 3.8, -50], [1, 0, 2], TONGUE)
    tongue.cube([0.5, 3.8, -50], [1, 0, 2], TONGUE)
    m.mirror()
    m.visible_bounds = (16, 7, (0, 2.5, 2))
    return m


def animations():
    bones = {}
    n = len(SEGMENTS)
    amp = f'(6 + 16 * {SPEED})'
    for i in range(n):
        bones[f'seg{i + 1}'] = {'rotation': [0, f'math.sin({LIFE} * 160 + {DIST} * 55 - {i * 42}) * {amp}', 0]}
    bones['tail_spike'] = {'rotation': [0, f'math.sin({LIFE} * 160 + {DIST} * 55 - {n * 42}) * {amp}', 0]}
    bones['body'] = {'rotation': [0, f'math.sin({LIFE} * 160 + {DIST} * 55 + 40) * (3 + 6 * {SPEED})', 0]}
    bones['neck1'] = {'rotation': [f'math.sin({LIFE} * 70) * 3', f'math.sin({LIFE} * 160 + {DIST} * 55 + 80) * (2 + 5 * {SPEED})', 0]}
    bones['neck2'] = {'rotation': [f'math.sin({LIFE} * 70 - 40) * 3', 0, 0]}
    slither = anim(True, bones)

    idle = {
        'tongue': {'scale': [1, 1, f'(math.mod({LIFE}, 2.6) < 0.35) ? 1 : 0.05'],
                   'rotation': [f'math.sin({LIFE} * 1400) * 6', 0, 0]},
        'jaw': {'rotation': [f'(math.mod({LIFE}, 2.6) < 0.35) ? 6 : 0', 0, 0]},
    }
    attack = {
        'neck1': {'rotation': [f'{swing()} * 22', 0, 0]},
        'neck2': {'rotation': [f'{swing()} * 25', 0, 0]},
        'head': {'rotation': [f'-{swing()} * 20', 0, 0]},
        'jaw': {'rotation': [f'{swing()} * 45', 0, 0]},
    }
    # ability animations
    spit = {
        'neck1': {'rotation': kf((0, [0, 0, 0]), (0.45, [-14, 0, 0]), (0.6, [18, 0, 0]), (1.0, [0, 0, 0]))},
        'neck2': {'rotation': kf((0, [0, 0, 0]), (0.45, [-10, 0, 0]), (0.6, [12, 0, 0]), (1.0, [0, 0, 0]))},
        'jaw': {'rotation': kf((0, [0, 0, 0]), (0.4, [40, 0, 0]), (0.75, [40, 0, 0]), (1.0, [0, 0, 0]))},
    }
    sym(spit, 'frill_r', rotation=kf((0, [0, 0, 0]), (0.3, [0, -55, 0]), (0.8, [0, -55, 0]), (1.0, [0, 0, 0])))
    gaze = {
        'neck1': {'rotation': kf((0, [0, 0, 0]), (0.4, [-10, 0, 0]), (1.8, [-10, 0, 0]), (2.2, [0, 0, 0]))},
        'head': {'rotation': kf((0, [0, 0, 0]), (0.4, [10, 0, 0]), (1.8, [10, 0, 0]), (2.2, [0, 0, 0]))},
        'jaw': {'rotation': kf((0, [0, 0, 0]), (0.4, [30, 0, 0]), (1.8, [30, 0, 0]), (2.2, [0, 0, 0]))},
    }
    sym(gaze, 'frill_r', rotation=kf((0, [0, 0, 0]), (0.4, [0, -60, -10]), (1.8, [0, -60, -10]), (2.2, [0, 0, 0])))
    constrict = {
        'neck1': {'rotation': kf((0, [0, 0, 0]), (0.3, [25, 0, 0]), (3.0, [25, 0, 0]), (3.3, [0, 0, 0]))},
        'neck2': {'rotation': kf((0, [0, 0, 0]), (0.3, [20, 0, 0]), (3.0, [20, 0, 0]), (3.3, [0, 0, 0]))},
        'jaw': {'rotation': kf((0, [0, 0, 0]), (0.2, [45, 0, 0]), (0.4, [8, 0, 0]), (3.3, [0, 0, 0]))},
    }
    for i in range(3, len(SEGMENTS) + 1):
        constrict[f'seg{i}'] = {'rotation': kf((0, [0, 0, 0]), (0.4, [0, -32, 0]), (3.0, [0, -32, 0]), (3.3, [0, 0, 0]))}
    tail_sweep = {}
    for i in range(1, len(SEGMENTS) + 1):
        a = 10 + i * 2
        tail_sweep[f'seg{i}'] = {'rotation': kf((0, [0, 0, 0]), (0.3, [0, -a, 0]), (0.6, [0, a * 1.6, 0]), (1.0, [0, 0, 0]))}
    return {
        f'{A}.slither': slither,
        f'{A}.idle': anim(True, idle),
        f'{A}.look': look_at('head', 30, 50),
        f'{A}.attack': anim(True, attack),
        f'{A}.spit': anim(False, spit, length=1.0),
        f'{A}.gaze': anim(False, gaze, length=2.2),
        f'{A}.constrict': anim(False, constrict, length=3.3),
        f'{A}.tail_sweep': anim(False, tail_sweep, length=1.0),
    }


def controllers():
    return attack_controller(NAME)


def client():
    return C.client_entity(
        NAME,
        geometry={'default': 'geometry.mythic.basilisk'},
        textures={'default': 'textures/entity/mythic/basilisk'},
        materials={'default': 'entity_emissive_alpha'},
        animations={'slither': f'{A}.slither', 'idle': f'{A}.idle', 'look': f'{A}.look', 'attack': f'{A}.attack',
                    'attack_controller': f'controller.animation.mythic.{NAME}.attack'},
        animate=['slither', 'idle', 'look', 'attack_controller'],
        egg=('#355c2c', '#d6c15a'),
    )


def behavior():
    comps = C.merge(
        C.families('basilisk', 'serpent', 'mythic', 'mythic_boss', 'monster', 'mob', 'arthropod'),
        C.health(260),
        {'minecraft:attack': {'damage': 11, 'effect_name': 'poison', 'effect_duration': 7}},
        C.base_mob(2.0, 2.4, speed=0.27, follow=40, kb_resist=0.9, fall_damage=False),
        {'minecraft:custom_hit_test': {'hitboxes': [{'pivot': [0, 1.3, 0], 'width': 3.4, 'height': 2.7}]}},
        C.nav_walk(can_swim=True, avoid_water=False),
        {'minecraft:movement.basic': {}},
        {'minecraft:underwater_movement': {'value': 0.18}},
        {'minecraft:mob_effect_immunity': {'mob_effects': ['poison']}},
        C.boss('Basilisk', 40),
        C.xp(170),
        C.loot(NAME),
        {'minecraft:behavior.float': {'priority': 0}},
        {'minecraft:behavior.hurt_by_target': {'priority': 1}},
        C.hostile_targets(priority=2, radius=26, must_see=True, golems=False, extra=[
            {'filters': {'any_of': [{'test': 'is_family', 'subject': 'other', 'value': v}
                                    for v in ('pig', 'sheep', 'chicken', 'rabbit', 'goat', 'frog')]},
             'max_dist': 16, 'priority': 3}]),
        {'minecraft:behavior.melee_box_attack': {
            'priority': 3, 'speed_multiplier': 1.35, 'track_target': True,
            'horizontal_reach': 1.6, 'cooldown_time': 1.0}},
        C.wander(7, 0.75, xz=16),
        C.look(8, 20),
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
        C.cond(C.biome_any('jungle', 'swamp', 'mangrove_swamp'), weight=4, light=(0, 7), density=(1, 1),
               difficulty='easy'),
        C.cond(C.biome_any('lush_caves'), weight=3, surface=False, underground=True, density=(1, 1),
               difficulty='easy'),
    ])


def loot():
    return {NAME: {'pools': [
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'mythic:basilisk_scale', 'weight': 1,
                                  'functions': [{'function': 'set_count', 'count': {'min': 3, 'max': 7}},
                                                {'function': 'looting_enchant', 'count': {'min': 0, 'max': 2}}]}]},
        {'rolls': 1, 'conditions': [{'condition': 'killed_by_player'}],
         'entries': [{'type': 'item', 'name': 'mythic:basilisk_fang', 'weight': 1,
                      'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 2}}]}]},
        {'rolls': 1, 'entries': [
            {'type': 'item', 'name': 'minecraft:emerald', 'weight': 2, 'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 4}}]},
            {'type': 'item', 'name': 'minecraft:spider_eye', 'weight': 2, 'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 3}}]},
            {'type': 'item', 'name': 'minecraft:slime_ball', 'weight': 1, 'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 3}}]},
        ]},
    ]}}


SOUNDS = {'volume': 1.2, 'pitch': [0.45, 0.6], 'events': {
    'ambient': 'mob.cat.hiss', 'hurt': {'sound': 'mob.hoglin.hurt', 'pitch': [0.6, 0.7]},
    'death': {'sound': 'mob.ravager.death', 'pitch': [1.1, 1.2]},
    'step': {'sound': 'mob.silverfish.step', 'volume': 0.3, 'pitch': 0.5}}}
LANG = {'name': 'Basilisk'}
POSES = [
    {'label': 'rest', 'panels': [{'yaw': 35}, {'yaw': 90}, {'yaw': 160}, {'yaw': -30, 'pitch': 45}]},
    {'label': 'actions', 'panels': [
        {'yaw': 50, 'pitch': 40, 'anims': [['slither', 0]], 'query': {'modified_move_speed': 1, 'modified_distance_moved': 2, 'life_time': 1}},
        {'yaw': 60, 'anims': [['attack', 0]], 'vars': {'attack_time': 0.5}},
        {'yaw': 20, 'anims': [['gaze', 1.0]]},
        {'yaw': 50, 'pitch': 45, 'anims': [['constrict', 1.0]]},
        {'yaw': 50, 'pitch': 45, 'anims': [['tail_sweep', 0.6]]},
    ]},
]
