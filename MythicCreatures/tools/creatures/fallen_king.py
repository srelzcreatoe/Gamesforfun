from modelkit import Model, Mat, ramp
from creatures.palette import GOLD, BONE, BLADE, EYE_SOUL, BLACK
from anim import anim, sym, kf, look_at, attack_controller, SPEED, DIST, LIFE, swing
import common as C

NAME = 'fallen_king'
A = f'animation.mythic.{NAME}'

ARMOR = Mat(ramp('#3d4049', 6, 0.42, 1.45), 'plates', base=0.55, params={'band': 4})
CAPE = Mat(ramp('#5a2468', 6, 0.42, 1.3, hue_shift=0.03), 'cloth', base=0.55)
CAPE_IN = Mat(ramp('#8c1f2a', 6, 0.45, 1.25), 'cloth', base=0.55)
SKULL = Mat(ramp('#d8d2c0', 6, 0.45, 1.12), 'bone', base=0.62)
FUR_TRIM = Mat(ramp('#e8e4da', 6, 0.55, 1.08), 'fur', base=0.6)
SOUL_GEM = '#40e8ff30'
RUBY = '#d1213a'


def model():
    m = Model('geometry.mythic.fallen_king', seed=37)
    m.bone('root', [0, 0, 0])
    body = m.bone('body', [0, 19, 0], 'root')
    body.cube([-4, 18, -2.5], [8, 6, 5], SKULL)                       # spine / ribs
    body.cube([-5, 17, -3], [10, 2, 6], GOLD, inflate=0.2)             # royal belt
    tab = m.bone('tabard_front', [0, 18, -3.2], 'body')
    t = tab.cube([-3.5, 6, -3.2], [7, 12, 0], CAPE)
    t.decal('north', ['...G...', '..GGG..', '...G...', '.......', '..G.G..'], {'G': '#e2b53c'}, ('top', 2))
    tab2 = m.bone('tabard_back', [0, 18, 3.2], 'body')
    tab2.cube([-3.5, 7, 3.2], [7, 11, 0], CAPE)

    chest = m.bone('chest', [0, 24, 0], 'body')
    cp = chest.cube([-6.5, 24, -3.5], [13, 10, 7], ARMOR)
    cp.decal('north', ['.............', '..GG.....GG..', '...GG...GG...', '....GGGGG....', '.....G.G.....',
                       '......G......'], {'G': '#d9a93a'}, ('top', 1))
    chest.cube([-5, 33, -3], [10, 2, 6], FUR_TRIM, inflate=0.3)        # ermine collar
    cape = m.bone('cape', [0, 34, 4], 'chest', rotation=[6, 0, 0])
    cape.cube([-7.5, 4, 3.6], [15, 30, 0], CAPE_IN)
    cape.cube([-7.5, 4, 3.7], [15, 30, 0], CAPE)

    head = m.bone('head', [0, 34, 0], 'chest')
    sk = head.cube([-4, 34, -4], [8, 8, 8], SKULL)
    sk.decal('north', ['........', '.dd..dd.', '.dE..Ed.', '........', '...dd...', '.d.d.d.d'],
             {'d': BLACK, 'E': EYE_SOUL}, ('top', 1))
    head.cube([-3, 32.5, -4.3], [6, 2, 5], SKULL)                      # jaw
    # crown: a hollow golden ring with spikes and gems
    crown = m.bone('crown', [0, 42, 0], 'head')
    front = crown.cube([-4.5, 41.5, -4.5], [9, 3, 1], GOLD)
    front.decal('north', ['....R....', '.R.....R.'], {'R': RUBY}, ('top', 0))
    crown.cube([-4.5, 41.5, 3.5], [9, 3, 1], GOLD)
    crown.cube([-1, 44.5, -4.5], [2, 3, 1], GOLD)
    crown.cube([-1, 44.5, 3.5], [2, 3, 1], GOLD)
    side = m.bone('crown_side_r', [-4, 42, 0], 'crown')
    side.cube([-4.5, 41.5, -3.5], [1, 3, 7], GOLD)
    side.cube([-4.5, 44.5, -4.5], [1, 2, 1], GOLD)
    side.cube([-4.5, 44.5, 3.5], [1, 2, 1], GOLD)
    side.cube([-4.5, 44.5, -0.5], [1, 3, 1], GOLD)
    halo = m.bone('soul_flame', [0, 46, 0], 'crown')
    halo.cube([-1, 45, -1], [2, 2, 2], Mat(ramp('#44d7ff', 6, 0.6, 1.3), 'flame', base=0.6, alpha=40))

    # arms (bone + gauntlet + great pauldrons)
    shoulder = m.bone('shoulder_r', [-7, 32, 0], 'chest', rotation=[0, 0, -8])
    shoulder.cube([-11.5, 29, -4], [7, 5, 8], ARMOR, inflate=0.3)
    shoulder.cube([-11.5, 33.3, -4], [7, 1, 8], GOLD, inflate=0.3)
    m.bone('hold', [0, 32, 0], 'chest')      # arms + sword move as one rigid grip
    arm = m.bone('arm_r', [-7, 32, 0], 'hold', rotation=[-27, 0, -42])
    arm.cube([-9.5, 21, -1.5], [3, 11, 3], SKULL)
    arm.cube([-10, 18, -2], [4, 5, 4], ARMOR, inflate=0.2)
    leg = m.bone('leg_r', [-2.5, 18, 0], 'root')
    leg.cube([-4.5, 7, -2], [4, 11, 4], ARMOR)
    leg.cube([-4, 10, -1.5], [3, 3, 3], SKULL, inflate=0.6)            # knee
    leg.cube([-5, 0, -3], [5, 7, 5], ARMOR, inflate=0.1)               # sabaton

    # two-handed greatsword held point-down in front (synced to both arms)
    sword = m.bone('sword', [0, 32, 0], 'hold')
    sword.cube([-1, 20.5, -6.2], [2, 6, 2], Mat(ramp('#3b2a22', 6), 'wood', base=0.5))   # grip
    sword.cube([-5, 18.5, -6.7], [10, 2, 3], GOLD)                    # cross-guard
    sword.cube([-1.5, 26.5, -6.7], [3, 2, 3], GOLD)                   # pommel
    blade = sword.cube([-2, -1.5, -5.7], [4, 20, 1], BLADE)
    blade.decal('north', ['.SS.', '.SS.', '.SS.', '.SS.'], {'S': SOUL_GEM}, ('top', 2))
    sword.cube([-1, -3.5, -5.7], [2, 2, 1], BLADE)
    m.mirror()
    m.visible_bounds = (5, 5, (0, 1.5, 0))
    return m


def animations():
    F = 30
    g = f'math.cos({DIST} * {F})'
    walk = {}
    sym(walk, 'leg_r', rotation=[f'{{P}}{g} * 30 * {SPEED}', 0, 0], phase_flip=True)
    walk['body'] = {'position': [0, f'math.abs(math.sin({DIST} * {F})) * 0.6 * {SPEED}', 0]}
    walk['cape'] = {'rotation': [f'{SPEED} * 30 + math.abs({g}) * 6 * {SPEED}', 0, 0]}
    walk['tabard_front'] = {'rotation': [f'-math.abs({g}) * 20 * {SPEED}', 0, 0]}
    walk['tabard_back'] = {'rotation': [f'math.abs({g}) * 20 * {SPEED}', 0, 0]}
    idle = {
        'chest': {'rotation': [f'math.sin({LIFE} * 80) * 1.2', 0, 0]},
        'cape': {'rotation': [f'math.sin({LIFE} * 60) * 3', 0, f'math.sin({LIFE} * 45) * 1.5']},
        'soul_flame': {'scale': [f'1 + math.sin({LIFE} * 400) * 0.2', f'1.2 + math.sin({LIFE} * 300) * 0.4', f'1 + math.sin({LIFE} * 350) * 0.2'],
                       'position': [0, f'math.sin({LIFE} * 120) * 0.4', 0]},
        'head': {'rotation': [0, 0, f'math.sin({LIFE} * 40) * 2']},
    }
    # overhead two-handed chop: arms and sword share the same rotation
    chop = f'(-{swing()} * 120 + math.sin(variable.attack_time * 360) * 30)'
    attack = {'hold': {'rotation': [chop, 0, 0]}, 'chest': {'rotation': [f'{swing()} * 12', 0, 0]}}

    def both(frames):
        return {'hold': {'rotation': kf(*frames)}}

    summon = both([(0, [0, 0, 0]), (0.5, [-150, 0, 0]), (1.5, [-150, 0, 0]), (2.0, [0, 0, 0])])
    summon['head'] = {'rotation': kf((0, [0, 0, 0]), (0.5, [-25, 0, 0]), (1.5, [-25, 0, 0]), (2.0, [0, 0, 0]))}
    summon['soul_flame'] = {'scale': kf((0, [1, 1, 1]), (0.5, [3, 4, 3]), (1.5, [3, 4, 3]), (2.0, [1, 1, 1]))}
    lightning = both([(0, [0, 0, 0]), (0.6, [-160, 0, 0]), (1.1, [-160, 0, 0]), (1.3, [-70, 0, 0]), (1.8, [0, 0, 0])])
    lightning['chest'] = {'rotation': kf((0, [0, 0, 0]), (0.6, [-10, 0, 0]), (1.3, [12, 0, 0]), (1.8, [0, 0, 0]))}
    slam = both([(0, [0, 0, 0]), (0.5, [-170, 0, 0]), (0.9, [-170, 0, 0]), (1.1, [-35, 0, 0]), (1.7, [0, 0, 0])])
    slam['body'] = {'position': kf((0, [0, 0, 0]), (0.5, [0, -2, 0]), (0.9, [0, 1, 0]), (1.1, [0, -3, 0]), (1.7, [0, 0, 0]))}
    slam['chest'] = {'rotation': kf((0, [0, 0, 0]), (0.9, [-10, 0, 0]), (1.1, [28, 0, 0]), (1.7, [0, 0, 0]))}
    decree = both([(0, [0, 0, 0]), (0.4, [-70, 0, 0]), (1.4, [-70, 0, 0]), (1.8, [0, 0, 0])])
    decree['head'] = {'rotation': kf((0, [0, 0, 0]), (0.4, [-8, 0, 0]), (1.4, [-8, 0, 0]), (1.8, [0, 0, 0]))}
    wrath = both([(0, [0, 0, 0]), (0.4, [-160, 0, 0]), (2.2, [-160, 0, 0]), (2.6, [0, 0, 0])])
    wrath['head'] = {'rotation': kf((0, [0, 0, 0]), (0.4, [-35, 0, 0]), (2.2, [-35, 0, 0]), (2.6, [0, 0, 0]))}
    wrath['cape'] = {'rotation': kf((0, [0, 0, 0]), (0.4, [40, 0, 0]), (2.2, [40, 0, 0]), (2.6, [0, 0, 0]))}
    return {
        f'{A}.idle': anim(True, idle),
        f'{A}.walk': anim(True, walk),
        f'{A}.look': look_at('head', 35, 60),
        f'{A}.attack': anim(True, attack),
        f'{A}.summon': anim(False, summon, length=2.0),
        f'{A}.lightning': anim(False, lightning, length=1.8),
        f'{A}.slam': anim(False, slam, length=1.7),
        f'{A}.decree': anim(False, decree, length=1.8),
        f'{A}.wrath': anim(False, wrath, length=2.6),
    }


def controllers():
    return attack_controller(NAME)


def client():
    return C.client_entity(
        NAME,
        geometry={'default': 'geometry.mythic.fallen_king'},
        textures={'default': 'textures/entity/mythic/fallen_king'},
        materials={'default': 'entity_emissive_alpha'},
        animations={'idle': f'{A}.idle', 'walk': f'{A}.walk', 'look': f'{A}.look', 'attack': f'{A}.attack',
                    'attack_controller': f'controller.animation.mythic.{NAME}.attack'},
        animate=['idle', 'walk', 'look', 'attack_controller'],
        egg=('#3d4049', '#e2b53c'),
    )


def behavior():
    comps = C.merge(
        C.families('fallen_king', 'mythic', 'mythic_boss', 'undead', 'skeleton_king', 'monster', 'mob'),
        C.health(400),
        {'minecraft:attack': {'damage': 15}},
        C.base_mob(0.9, 2.7, speed=0.28, follow=48, kb_resist=1.0, fall_damage=False),
        C.nav_walk(can_open_doors=True),
        {'minecraft:annotation.open_door': {}},
        {'minecraft:movement.basic': {}},
        {'minecraft:fire_immune': True},
        {'minecraft:mob_effect_immunity': {'mob_effects': ['wither', 'poison']}},
        C.boss('Fallen King', 48, darken=True),
        C.xp(300),
        C.loot(NAME),
        {'minecraft:behavior.float': {'priority': 0}},
        {'minecraft:behavior.open_door': {'priority': 6, 'close_door_after': False}},
        {'minecraft:behavior.hurt_by_target': {'priority': 1}},
        C.hostile_targets(priority=2, radius=32, must_see=False),
        {'minecraft:behavior.melee_box_attack': {
            'priority': 3, 'speed_multiplier': 1.2, 'track_target': True,
            'horizontal_reach': 1.5, 'cooldown_time': 1.2}},
        C.wander(7, 0.6),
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
        C.cond(C.biome_any('roofed', 'pale_garden'), weight=2, light=(0, 7), density=(1, 1), difficulty='normal'),
        C.cond(C.biome_any('soulsand_valley'), weight=3, density=(1, 1), difficulty='easy'),
    ])


def loot():
    return {NAME: {'pools': [
        {'rolls': 1, 'entries': [{'type': 'item', 'name': 'mythic:kings_crown', 'weight': 1}]},
        {'rolls': 1, 'conditions': [{'condition': 'killed_by_player'},
                                    {'condition': 'random_chance_with_looting', 'chance': 0.5, 'looting_multiplier': 0.1}],
         'entries': [{'type': 'item', 'name': 'mythic:royal_greatsword', 'weight': 1}]},
        {'rolls': {'min': 3, 'max': 5}, 'entries': [
            {'type': 'item', 'name': 'minecraft:gold_ingot', 'weight': 4, 'functions': [{'function': 'set_count', 'count': {'min': 2, 'max': 6}}]},
            {'type': 'item', 'name': 'minecraft:diamond', 'weight': 2, 'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 3}}]},
            {'type': 'item', 'name': 'minecraft:emerald', 'weight': 3, 'functions': [{'function': 'set_count', 'count': {'min': 2, 'max': 6}}]},
            {'type': 'item', 'name': 'minecraft:bone', 'weight': 4, 'functions': [{'function': 'set_count', 'count': {'min': 2, 'max': 8}}]},
            {'type': 'item', 'name': 'minecraft:enchanted_golden_apple', 'weight': 1},
            {'type': 'item', 'name': 'minecraft:experience_bottle', 'weight': 3, 'functions': [{'function': 'set_count', 'count': {'min': 3, 'max': 8}}]},
        ]},
    ]}}


SOUNDS = {'volume': 1.0, 'pitch': [0.55, 0.65], 'events': {
    'ambient': 'mob.wither.ambient', 'hurt': 'entity.wither_skeleton.hurt', 'death': 'mob.wither.death',
    'step': {'sound': 'entity.wither_skeleton.step', 'volume': 0.7}}}
LANG = {'name': 'Fallen King'}
POSES = [
    {'label': 'rest', 'panels': [{'yaw': 30}, {'yaw': 90}, {'yaw': 165}, {'yaw': -25, 'pitch': 35}]},
    {'label': 'actions', 'panels': [
        {'yaw': 50, 'anims': [['walk', 0]], 'query': {'modified_move_speed': 1, 'modified_distance_moved': 2.5}},
        {'yaw': 60, 'anims': [['attack', 0]], 'vars': {'attack_time': 0.4}},
        {'yaw': 30, 'anims': [['summon', 1.0]]},
        {'yaw': 70, 'anims': [['slam', 1.1]]},
        {'yaw': 40, 'anims': [['decree', 1.0]]},
    ]},
]
