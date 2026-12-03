from modelkit import Model, Mat, ramp
from creatures.palette import GOLD, BLADE, EYE_SOUL, BLACK, WOOD
from anim import anim, sym, kf, look_at, attack_controller, SPEED, DIST, LIFE, swing
import common as C

NAME = 'royal_guard'
A = f'animation.mythic.{NAME}'

PLATE = Mat(ramp('#7f858d', 6, 0.42, 1.4), 'plates', base=0.56, params={'band': 4})
HELM = Mat(ramp('#8b9199', 6, 0.42, 1.4), 'metal', base=0.58)
CHAIN = Mat(ramp('#5d6168', 6, 0.45, 1.5), 'cloth', base=0.5)
TABARD = Mat(ramp('#5a2468', 6, 0.42, 1.3), 'cloth', base=0.55)
PLUME = Mat(ramp('#7d2a8f', 6, 0.42, 1.3), 'feathers', base=0.55, params={'feather_w': 2, 'feather_h': 3})
BONE_ = Mat(ramp('#cfc8b4', 6, 0.45, 1.12), 'bone', base=0.6)


def model():
    m = Model('geometry.mythic.royal_guard', seed=41)
    m.bone('root', [0, 0, 0])
    body = m.bone('body', [0, 24, 0], 'root')
    chest = body.cube([-4, 12, -2], [8, 12, 4], PLATE, inflate=0.25)
    chest.decal('north', ['........', '...GG...', '..GGGG..', '...GG...'], {'G': '#e2b53c'}, ('top', 1))
    body.cube([-4.5, 11, -2.5], [9, 2, 5], Mat(ramp('#3f2b1c', 6), 'cloth'), inflate=0.1)
    tab = m.bone('tabard', [0, 12, -2.6], 'body')
    t = tab.cube([-3, 1, -2.6], [6, 11, 0], TABARD)
    t.decal('north', ['......', '..GG..', '.GGGG.', '..GG..', '..GG..'], {'G': '#e2b53c'}, ('top', 1))
    head = m.bone('head', [0, 24, 0], 'body')
    helm = head.cube([-4, 24, -4], [8, 8, 8], HELM, inflate=0.5)
    helm.decal('north', ['........', '........', '........', 'dddddddd', 'dEd..dEd', 'dddddddd', '...dd...', '...dd...'],
               {'d': BLACK, 'E': EYE_SOUL}, ('top', 0))
    head.cube([-0.5, 32.5, -4], [1, 4, 9], PLUME)
    head.cube([-4.5, 31.5, -0.5], [9, 1, 1], GOLD, inflate=0.3)       # helm crest band
    arm = m.bone('arm_r', [-5, 22, 0], 'body')
    arm.cube([-8, 12, -2], [4, 12, 4], CHAIN)
    arm.cube([-9, 19, -3], [5, 5, 6], PLATE, inflate=0.2)              # pauldron
    arm.cube([-8, 12, -2], [4, 4, 4], PLATE, inflate=0.35)             # gauntlet
    leg = m.bone('leg_r', [-2, 12, 0], 'root')
    leg.cube([-4, 0, -2], [4, 12, 4], CHAIN)
    leg.cube([-4, 0, -2], [4, 5, 4], PLATE, inflate=0.3)               # greave
    leg.cube([-4, 7, -2], [4, 3, 4], BONE_, inflate=0.1)               # bony knee
    m.mirror()
    # right hand: longsword pointing forward
    sword = m.bone('sword', [-6, 13, 0], 'arm_r', rotation=[0, 0, 0])
    sword.cube([-6.5, 12, -3], [1, 2, 4], WOOD)                        # grip
    sword.cube([-7.5, 11.5, -4], [3, 3, 1], GOLD)                      # guard
    sword.cube([-6.5, 12, -17], [1, 2, 13], BLADE)
    # left hand: kite shield with the royal emblem
    shield = m.bone('shield', [6, 13, 0], 'arm_l')
    sh = shield.cube([8.2, 7, -5], [1, 14, 10], PLATE)
    art = ['..........', '..........', '....GG....', '...GGGG...', '..GGGGGG..', '...GGGG...', '....GG....']
    sh.decal('west', art, {'G': '#e2b53c'}, ('top', 2))
    sh.decal('east', art, {'G': '#e2b53c'}, ('top', 2))
    m.visible_bounds = (3, 3, (0, 1, 0))
    return m


def animations():
    F = 38
    g = f'math.cos({DIST} * {F})'
    walk = {}
    sym(walk, 'leg_r', rotation=[f'{{P}}{g} * 40 * {SPEED}', 0, 0], phase_flip=True)
    walk['arm_r'] = {'rotation': [f'-{g} * 30 * {SPEED} - 20', 0, 0]}
    walk['arm_l'] = {'rotation': [f'{g} * 15 * {SPEED} - 30', '-15', 0]}
    walk['tabard'] = {'rotation': [f'-math.abs({g}) * 18 * {SPEED}', 0, 0]}
    idle = {'body': {'rotation': [f'math.sin({LIFE} * 80) * 1', 0, 0]}}
    attack = {'arm_r': {'rotation': [f'-{swing()} * 110 + math.sin(variable.attack_time * 360) * 20', 0, 0]},
              'body': {'rotation': [0, f'{swing()} * 18', 0]}}
    block = {'arm_l': {'rotation': kf((0, [0, 0, 0]), (0.2, [-60, -30, 0]), (1.0, [-60, -30, 0]), (1.2, [0, 0, 0]))}}
    return {
        f'{A}.idle': anim(True, idle),
        f'{A}.walk': anim(True, walk),
        f'{A}.look': look_at('head', 40, 70),
        f'{A}.attack': anim(True, attack),
        f'{A}.block': anim(False, block, length=1.2),
    }


def controllers():
    return attack_controller(NAME)


def client():
    return C.client_entity(
        NAME,
        geometry={'default': 'geometry.mythic.royal_guard'},
        textures={'default': 'textures/entity/mythic/royal_guard'},
        materials={'default': 'entity_emissive_alpha'},
        animations={'idle': f'{A}.idle', 'walk': f'{A}.walk', 'look': f'{A}.look', 'attack': f'{A}.attack',
                    'attack_controller': f'controller.animation.mythic.{NAME}.attack'},
        animate=['idle', 'walk', 'look', 'attack_controller'],
        egg=('#7f858d', '#5a2468'),
    )


def behavior():
    comps = C.merge(
        C.families('royal_guard', 'mythic', 'undead', 'skeleton', 'monster', 'mob'),
        C.health(36),
        {'minecraft:attack': {'damage': 7}},
        C.base_mob(0.7, 2.05, speed=0.25, follow=32, kb_resist=0.4, step=0.5625),
        C.nav_walk(can_open_doors=True),
        {'minecraft:annotation.open_door': {}},
        {'minecraft:movement.basic': {}},
        {'minecraft:damage_sensor': {'triggers': [
            {'cause': 'projectile', 'damage_multiplier': 0.5},      # shield blocks arrows
            {'cause': 'fall', 'damage_multiplier': 0.5},
        ]}},
        C.xp(12),
        C.loot(NAME),
        {'minecraft:equip_item': {}},
        {'minecraft:behavior.float': {'priority': 0}},
        {'minecraft:behavior.open_door': {'priority': 6, 'close_door_after': True}},
        {'minecraft:behavior.hurt_by_target': {'priority': 1, 'alert_same_type': True}},
        C.hostile_targets(priority=2, radius=24, must_see=True),
        {'minecraft:behavior.melee_box_attack': {'priority': 3, 'speed_multiplier': 1.2, 'track_target': True}},
        {'minecraft:behavior.follow_mob': {'priority': 5, 'speed_multiplier': 1.0, 'stop_distance': 4,
                                           'search_range': 16}},
        C.wander(7, 0.8),
        C.look(8, 12),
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
        C.cond(C.biome_any('roofed', 'pale_garden'), weight=14, herd=(2, 3), light=(0, 7), difficulty='easy',
               distance=None),
        C.cond(C.biome_any('soulsand_valley'), weight=10, herd=(2, 3), difficulty='easy', distance=None),
    ])


def loot():
    return {NAME: {'pools': [
        {'rolls': 1, 'entries': [
            {'type': 'item', 'name': 'minecraft:bone', 'weight': 1,
             'functions': [{'function': 'set_count', 'count': {'min': 0, 'max': 2}},
                           {'function': 'looting_enchant', 'count': {'min': 0, 'max': 1}}]}]},
        {'rolls': 1, 'entries': [
            {'type': 'item', 'name': 'minecraft:iron_nugget', 'weight': 1,
             'functions': [{'function': 'set_count', 'count': {'min': 1, 'max': 4}}]}]},
        {'rolls': 1, 'conditions': [{'condition': 'killed_by_player'},
                                    {'condition': 'random_chance_with_looting', 'chance': 0.06, 'looting_multiplier': 0.02}],
         'entries': [{'type': 'item', 'name': 'minecraft:iron_sword', 'weight': 1,
                      'functions': [{'function': 'set_damage', 'damage': {'min': 0.3, 'max': 0.9}}]},
                     {'type': 'item', 'name': 'mythic:royal_sigil', 'weight': 1}]},
    ]}}


SOUNDS = {'volume': 1.0, 'pitch': [0.8, 0.95], 'events': {
    'ambient': 'mob.skeleton.say', 'hurt': 'mob.skeleton.hurt', 'death': 'mob.skeleton.death',
    'step': {'sound': 'armor.equip_iron', 'volume': 0.25, 'pitch': [1.1, 1.3]}}}
LANG = {'name': 'Royal Guard'}
POSES = [
    {'label': 'rest', 'panels': [{'yaw': 30}, {'yaw': 90}, {'yaw': 200}, {'yaw': -40, 'pitch': 30},
                                 {'yaw': 40, 'anims': [['attack', 0]], 'vars': {'attack_time': 0.4}}]},
]
