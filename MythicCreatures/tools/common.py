"""Shared builders for behaviour-pack and resource-pack JSON."""
NS = 'mythic'
ENTITY_FORMAT = '1.21.90'


def ident(name):
    return f'{NS}:{name}'


# ----------------------------------------------------------------- client ---
def client_entity(name, geometry, textures, animations, animate, *, materials=None,
                  render_controllers=None, pre_animation=None, initialize=None, egg=None,
                  scale=None, should_update_bones_and_effects_offscreen=True, extra=None):
    desc = {
        'identifier': ident(name),
        'materials': materials or {'default': 'entity_alphatest'},
        'textures': textures,
        'geometry': geometry,
        'animations': animations,
        'scripts': {'animate': animate},
        'render_controllers': render_controllers or ['controller.render.mythic.default'],
    }
    if pre_animation:
        desc['scripts']['pre_animation'] = pre_animation
    if initialize:
        desc['scripts']['initialize'] = initialize
    if scale is not None:
        desc['scripts']['scale'] = str(scale)
    if should_update_bones_and_effects_offscreen:
        desc['scripts']['should_update_bones_and_effects_offscreen'] = 1.0
    if egg:
        desc['spawn_egg'] = {'base_color': egg[0], 'overlay_color': egg[1]}
    if extra:
        desc.update(extra)
    return {'format_version': '1.10.0', 'minecraft:client_entity': {'description': desc}}


RENDER_CONTROLLERS = {
    'format_version': '1.8.0',
    'render_controllers': {
        'controller.render.mythic.default': {
            'geometry': 'Geometry.default',
            'materials': [{'*': 'Material.default'}],
            'textures': ['Texture.default'],
        },
        # body glows (emissive alpha), wings/feathers use alpha cut-out
        'controller.render.mythic.winged': {
            'geometry': 'Geometry.default',
            'materials': [{'*': 'Material.default'}, {'wing*': 'Material.wings'}, {'feather*': 'Material.wings'}],
            'textures': ['Texture.default'],
        },
        'controller.render.mythic.winged_variant': {
            'arrays': {'textures': {'Array.skins': ['Texture.default', 'Texture.variant']}},
            'geometry': 'Geometry.default',
            'materials': [{'*': 'Material.default'}, {'wing*': 'Material.wings'}, {'feather*': 'Material.wings'}],
            'textures': ['Array.skins[query.variant]'],
        },
        'controller.render.mythic.mount': {
            'geometry': 'Geometry.default',
            'materials': [{'*': 'Material.default'}, {'wing*': 'Material.wings'}, {'feather*': 'Material.wings'}],
            'textures': ['Texture.default'],
            'part_visibility': [{'*': True}, {'saddle': 'query.is_saddled'}],
        },
        'controller.render.mythic.unicorn': {
            'arrays': {'textures': {'Array.skins': ['Texture.default', 'Texture.variant']}},
            'geometry': 'Geometry.default',
            'materials': [{'*': 'Material.default'}],
            'textures': ['Array.skins[query.variant]'],
            'part_visibility': [{'*': True}, {'saddle': 'query.is_saddled'}],
        },
        'controller.render.mythic.variant': {
            'arrays': {'textures': {'Array.skins': ['Texture.default', 'Texture.variant']}},
            'geometry': 'Geometry.default',
            'materials': [{'*': 'Material.default'}],
            'textures': ['Array.skins[query.variant]'],
        },
        'controller.render.mythic.crown': {
            'geometry': 'Geometry.default',
            'materials': [{'*': 'Material.default'}],
            'textures': ['Texture.default'],
        },
        'controller.render.mythic.projectile': {
            'geometry': 'Geometry.default',
            'materials': [{'*': 'Material.default'}],
            'textures': ['Texture.default'],
        },
    },
}


# --------------------------------------------------------------- behaviour ---
def entity(name, components, groups=None, events=None, *, spawnable=True, summonable=True,
           runtime_identifier=None):
    desc = {
        'identifier': ident(name),
        'is_spawnable': spawnable,
        'is_summonable': summonable,
    }
    if runtime_identifier:
        desc['runtime_identifier'] = runtime_identifier
    body = {'description': desc}
    if groups:
        body['component_groups'] = groups
    body['components'] = components
    if events:
        body['events'] = events
    return {'format_version': ENTITY_FORMAT, 'minecraft:entity': body}


def families(*names):
    return {'minecraft:type_family': {'family': list(names)}}


def health(v):
    return {'minecraft:health': {'value': v, 'max': v}}


def nav_walk(**kw):
    d = {
        'can_path_over_water': True,
        'avoid_water': True,
        'avoid_damage_blocks': True,
        'can_pass_doors': True,
        'can_jump': True,
        'can_walk': True,
        'can_sink': False,
        'avoid_portals': True,
    }
    d.update(kw)
    return {'minecraft:navigation.walk': d}


def base_mob(width, height, *, speed, follow=32, kb_resist=0.0, step=1.0625, breathes_water=False,
             push=True, fall_damage=True):
    c = {
        'minecraft:collision_box': {'width': width, 'height': height},
        'minecraft:movement': {'value': speed},
        'minecraft:physics': {},
        'minecraft:pushable': {'is_pushable': push, 'is_pushable_by_piston': True},
        'minecraft:nameable': {},
        'minecraft:follow_range': {'value': follow, 'max': follow},
        'minecraft:jump.static': {},
        'minecraft:can_climb': {},
        'minecraft:conditional_bandwidth_optimization': {},
        'minecraft:breathable': {
            'total_supply': 15, 'suffocate_time': 0,
            'breathes_water': breathes_water, 'breathes_air': True,
            'generates_bubbles': not breathes_water,
        },
        'minecraft:variable_max_auto_step': {
            'base_value': step, 'jump_prevented_value': min(step, 0.5625),
        },
    }
    if kb_resist:
        c['minecraft:knockback_resistance'] = {'value': kb_resist}
    if not fall_damage:
        c['minecraft:damage_sensor'] = {'triggers': [{'cause': 'fall', 'deals_damage': 'no'}]}
    return c


def hostile_targets(priority=2, radius=32, must_see=False, extra=None, players=True, villagers=True,
                    golems=True):
    types = []
    if players:
        types.append({'filters': {'test': 'is_family', 'subject': 'other', 'value': 'player'},
                      'max_dist': radius, 'priority': 0})
    if golems:
        types.append({'filters': {'test': 'is_family', 'subject': 'other', 'value': 'irongolem'},
                      'max_dist': radius * 0.6, 'priority': 1})
    if villagers:
        types.append({'filters': {'any_of': [
            {'test': 'is_family', 'subject': 'other', 'value': 'villager'},
            {'test': 'is_family', 'subject': 'other', 'value': 'wandering_trader'},
        ]}, 'max_dist': radius * 0.6, 'priority': 2})
    if extra:
        types.extend(extra)
    return {'minecraft:behavior.nearest_prioritized_attackable_target': {
        'priority': priority,
        'must_see': must_see,
        'must_see_forget_duration': 6.0,
        'reselect_targets': True,
        'scan_interval': 10,
        'within_radius': radius,
        'persist_time': 2.0,
        'entity_types': types,
    }}


def despawn_default():
    return {'minecraft:despawn': {'despawn_from_distance': {'min_distance': 54, 'max_distance': 128}}}


def boss(name, hud_range=40, darken=False):
    return {'minecraft:boss': {'name': name, 'hud_range': hud_range, 'should_darken_sky': darken}}


def xp(amount):
    return {'minecraft:experience_reward': {'on_death': f'query.last_hit_by_player ? {amount} : 0'}}


def loot(name):
    return {'minecraft:loot': {'table': f'loot_tables/entities/mythic/{name}.json'}}


def wander(priority=7, speed=0.8, interval=120, xz=12, y=7):
    return {'minecraft:behavior.random_stroll': {
        'priority': priority, 'speed_multiplier': speed, 'interval': interval, 'xz_dist': xz, 'y_dist': y}}


def look(priority=8, distance=16):
    return {
        'minecraft:behavior.look_at_player': {'priority': priority, 'look_distance': distance, 'probability': 0.03},
        'minecraft:behavior.random_look_around': {'priority': priority + 1},
    }


def merge(*dicts):
    out = {}
    for d in dicts:
        out.update(d)
    return out


# ------------------------------------------------------------ spawn rules ---
def spawn_rule(name, population, conditions):
    return {
        'format_version': '1.8.0',
        'minecraft:spawn_rules': {
            'description': {'identifier': ident(name), 'population_control': population},
            'conditions': conditions,
        },
    }


def cond(biome_filter, *, weight, herd=(1, 1), surface=True, underground=False, underwater=False,
         light=None, height=None, density=None, difficulty=None, distance=(24, 128), extra=None):
    c = {}
    if surface:
        c['minecraft:spawns_on_surface'] = {}
    if underground:
        c['minecraft:spawns_underground'] = {}
    if underwater:
        c['minecraft:spawns_underwater'] = {}
    if light is not None:
        c['minecraft:brightness_filter'] = {'min': light[0], 'max': light[1], 'adjust_for_weather': True}
    if height is not None:
        c['minecraft:height_filter'] = {'min': height[0], 'max': height[1]}
    if difficulty:
        c['minecraft:difficulty_filter'] = {'min': difficulty, 'max': 'hard'}
    if density is not None:
        c['minecraft:density_limit'] = {'surface': density[0], 'underground': density[1]}
    if distance:
        c['minecraft:distance_filter'] = {'min': distance[0], 'max': distance[1]}
    c['minecraft:weight'] = {'default': weight}
    c['minecraft:herd'] = {'min_size': herd[0], 'max_size': herd[1]}
    c['minecraft:biome_filter'] = biome_filter
    if extra:
        c.update(extra)
    return c


def biome_any(*tags):
    return {'any_of': [{'test': 'has_biome_tag', 'operator': '==', 'value': t} for t in tags]}


def biome_all(*tags):
    return {'all_of': [{'test': 'has_biome_tag', 'operator': '==', 'value': t} for t in tags]}
