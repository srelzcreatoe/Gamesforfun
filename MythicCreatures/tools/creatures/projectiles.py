"""Projectiles fired by the scripted boss AI (Basilisk venom, Cyclops boulder)."""
from modelkit import Model, Mat, ramp
from creatures.palette import STONE
from anim import anim, LIFE
import common as C


def _projectile_behavior(name, damage, power, gravity, effect=None, size=0.5, sound=None):
    on_hit = {
        'impact_damage': {'damage': damage, 'knockback': True, 'destroy_on_hit': True},
        'remove_on_hit': {},
    }
    if effect:
        on_hit['mob_effect'] = effect
    proj = {
        'on_hit': on_hit, 'power': power, 'gravity': gravity, 'inertia': 1.0, 'liquid_inertia': 0.6,
        'uncertainty_base': 0, 'uncertainty_multiplier': 0, 'offset': [0, -0.1, 0],
        'reflect_on_hurt': False,
    }
    if sound:
        proj['hit_sound'] = sound
    comps = {
        'minecraft:collision_box': {'width': size, 'height': size},
        'minecraft:projectile': proj,
        'minecraft:physics': {},
        'minecraft:pushable': {'is_pushable': False, 'is_pushable_by_piston': True},
        'minecraft:conditional_bandwidth_optimization': {'default_values': {
            'max_optimized_distance': 80.0, 'max_dropped_ticks': 7, 'use_motion_prediction_hints': True}},
        'minecraft:type_family': {'family': ['mythic_projectile', 'projectile']},
    }
    return C.entity(name, comps, spawnable=False, runtime_identifier='minecraft:snowball')


class VenomSpit:
    NAME = 'venom_spit'
    EGG = False
    LANG = {'name': 'Venom Spit'}

    @staticmethod
    def model():
        venom = Mat(ramp('#7bd13a', 6, 0.55, 1.25), 'noise', base=0.6, noise=0.18, alpha=90)
        m = Model('geometry.mythic.venom_spit', seed=5)
        b = m.bone('body', [0, 2, 0])
        b.cube([-2, 0, -2], [4, 4, 4], venom)
        b.cube([-1, 1, 2], [2, 2, 3], venom)
        b.cube([-1.5, 0.5, -3], [3, 3, 1], venom)
        m.visible_bounds = (1, 1, (0, 0.2, 0))
        return m

    @staticmethod
    def animations():
        return {'animation.mythic.venom_spit.wobble': anim(True, {'body': {
            'scale': [f'1 + math.sin({LIFE} * 1400) * 0.15', f'1 - math.sin({LIFE} * 1400) * 0.15', 1]}})}

    @staticmethod
    def client():
        return C.client_entity(
            'venom_spit', geometry={'default': 'geometry.mythic.venom_spit'},
            textures={'default': 'textures/entity/mythic/venom_spit'},
            materials={'default': 'entity_emissive_alpha'},
            animations={'wobble': 'animation.mythic.venom_spit.wobble'}, animate=['wobble'],
            render_controllers=['controller.render.mythic.projectile'])

    @staticmethod
    def behavior():
        return _projectile_behavior('venom_spit', 7, 1.5, 0.02, size=0.4, sound='mob.slime.small',
                                    effect={'effect': 'poison', 'durationeasy': 100, 'durationnormal': 160,
                                            'durationhard': 220, 'amplifier': 1})


class Boulder:
    NAME = 'boulder'
    EGG = False
    LANG = {'name': 'Boulder'}

    @staticmethod
    def model():
        rock = Mat(STONE.ramp, 'stone', base=0.55)
        moss = Mat(ramp('#5d7a3a', 6, 0.5, 1.3), 'noise', base=0.55, noise=0.14)
        m = Model('geometry.mythic.boulder', seed=9)
        b = m.bone('body', [0, 5, 0])
        b.cube([-5, 0, -5], [10, 10, 10], rock)
        b.cube([-4, -1, -4], [8, 12, 8], rock)
        b.cube([-6, 1, -4], [12, 8, 8], rock)
        b.cube([-4, 1, -6], [8, 8, 12], rock)
        b.cube([-3, 10.5, -2], [5, 1, 4], moss)
        m.visible_bounds = (2, 2, (0, 0.3, 0))
        return m

    @staticmethod
    def animations():
        return {'animation.mythic.boulder.tumble': anim(True, {'body': {
            'rotation': [f'{LIFE} * -540', f'{LIFE} * 90', 0]}})}

    @staticmethod
    def client():
        return C.client_entity(
            'boulder', geometry={'default': 'geometry.mythic.boulder'},
            textures={'default': 'textures/entity/mythic/boulder'},
            animations={'tumble': 'animation.mythic.boulder.tumble'}, animate=['tumble'],
            render_controllers=['controller.render.mythic.projectile'])

    @staticmethod
    def behavior():
        return _projectile_behavior('boulder', 14, 1.4, 0.06, size=0.8, sound='random.explode')


ENTITIES = [VenomSpit, Boulder]
