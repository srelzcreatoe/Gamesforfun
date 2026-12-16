// Bedrock JSON for NPCs, capsules and helper entities.
import { NPCS, CAPSULE_ORDER } from './npc.mjs';

export function npcGeometry() {
  const c = (origin, size, uv, inflate) => (inflate ? { origin, size, uv, inflate } : { origin, size, uv });
  return {
    format_version: '1.16.0',
    'minecraft:geometry': [{
      description: { identifier: 'geometry.dbmon.npc', texture_width: 64, texture_height: 64, visible_bounds_width: 2, visible_bounds_height: 2.5, visible_bounds_offset: [0, 1.1, 0] },
      bones: [
        { name: 'root', pivot: [0, 0, 0] },
        { name: 'waist', parent: 'root', pivot: [0, 12, 0] },
        { name: 'body', parent: 'waist', pivot: [0, 24, 0], cubes: [c([-4, 12, -2], [8, 12, 4], [16, 16]), c([-4, 12, -2], [8, 12, 4], [16, 32], 0.25)] },
        { name: 'head', parent: 'body', pivot: [0, 24, 0], cubes: [c([-4, 24, -4], [8, 8, 8], [0, 0]), c([-4, 24, -4], [8, 8, 8], [32, 0], 0.5)], locators: { above: [0, 35, 0] } },
        { name: 'rightArm', parent: 'body', pivot: [-5, 22, 0], cubes: [c([-8, 12, -2], [4, 12, 4], [40, 16]), c([-8, 12, -2], [4, 12, 4], [40, 32], 0.25)], locators: { hand: [-6, 12, 0] } },
        { name: 'leftArm', parent: 'body', pivot: [5, 22, 0], cubes: [c([4, 12, -2], [4, 12, 4], [32, 48]), c([4, 12, -2], [4, 12, 4], [48, 48], 0.25)] },
        { name: 'rightLeg', parent: 'root', pivot: [-1.9, 12, 0], cubes: [c([-3.9, 0, -2], [4, 12, 4], [0, 16]), c([-3.9, 0, -2], [4, 12, 4], [0, 32], 0.25)] },
        { name: 'leftLeg', parent: 'root', pivot: [1.9, 12, 0], cubes: [c([-0.1, 0, -2], [4, 12, 4], [16, 48]), c([-0.1, 0, -2], [4, 12, 4], [0, 48], 0.25)] },
      ],
    }],
  };
}

export function npcAnimations() {
  const id = (n) => `animation.dbmon.npc.${n}`;
  const LT = 'q.life_time';
  const sp = 'math.min(1, q.modified_move_speed * 6)';
  const sw = `math.cos(q.modified_distance_moved * 38.17) * 38 * ${sp}`;
  // fidget windows (offset per NPC by v.seed): a smooth 0..1..0 bump `dur` seconds long every `per`
  const clock = (per, off) => `math.mod(${LT} + v.seed * ${1.7 + off}, ${per})`;
  const win = (per, dur, off = 0) => `(${clock(per, off)} < ${dur} ? math.sin(${clock(per, off)} * ${+(180 / dur).toFixed(2)}) : 0)`;
  const sweep = (per, dur, off = 0) => `math.sin(${clock(per, off)} * ${+(360 / dur).toFixed(2)})`;
  return {
    format_version: '1.8.0',
    animations: {
      // breathing, a slow weight shift, idle arm sway; every few seconds the NPC looks around,
      // puts a hand on the hip or rubs the back of the neck
      [id('idle')]: {
        loop: true,
        bones: {
          body: { position: [0, `math.sin(${LT} * 100) * 0.12`, 0], rotation: [0, 0, `math.sin(${LT} * 25) * 1.2`] },
          waist: { rotation: [0, `math.sin(${LT} * 18) * 2`, `math.sin(${LT} * 25) * -1.2`] },
          head: { rotation: [`${win(8.7, 2.6)} * -4`, `${win(8.7, 2.6)} * ${sweep(8.7, 2.6)} * 38`, 0] },
          rightArm: { rotation: [`math.sin(${LT} * 60) * 2 + ${win(13.3, 2.2, 3)} * -150`, `${win(13.3, 2.2, 3)} * 20`, `2 + math.sin(${LT} * 70) * 2 + ${win(13.3, 2.2, 3)} * 25`] },
          leftArm: { rotation: [`-math.sin(${LT} * 60) * 2 + ${win(17.9, 2.6, 6)} * -18`, `${win(17.9, 2.6, 6)} * 30`, `-2 - math.sin(${LT} * 70) * 2 + ${win(17.9, 2.6, 6)} * -38`] },
        },
      },
      [id('walk')]: {
        loop: true,
        bones: {
          rightLeg: { rotation: [sw, 0, 0] }, leftLeg: { rotation: [`-${sw}`, 0, 0] },
          rightArm: { rotation: [`-${sw} * 0.8`, 0, 0] }, leftArm: { rotation: [`${sw} * 0.8`, 0, 0] },
          body: { position: [0, `math.abs(math.cos(q.modified_distance_moved * 38.17)) * 0.6 * ${sp}`, 0] },
          waist: { rotation: [0, `math.cos(q.modified_distance_moved * 38.17) * 5 * ${sp}`, 0] },
          head: { rotation: [`math.sin(q.modified_distance_moved * 76.34) * 1.5 * ${sp}`, `math.cos(q.modified_distance_moved * 38.17) * -4 * ${sp}`, 0] },
        },
      },
      [id('look_at')]: { loop: true, bones: { head: { rotation: ['math.clamp(q.target_x_rotation, -40, 40)', 'math.clamp(q.target_y_rotation, -60, 60)', 0] } } },
      [id('throw')]: { animation_length: 0.8, bones: { rightArm: { rotation: { '0.0': [0, 0, 0], '0.22': [-175, 15, 0], '0.4': [-30, -10, 0], '0.8': [0, 0, 0] } }, leftArm: { rotation: { '0.0': [0, 0, 0], '0.22': [-50, 0, -10], '0.4': [10, 0, 0], '0.8': [0, 0, 0] } }, body: { rotation: { '0.0': [0, 0, 0], '0.22': [-6, 24, 0], '0.4': [8, -26, 0], '0.8': [0, 0, 0] } }, rightLeg: { rotation: { '0.0': [0, 0, 0], '0.22': [12, 0, 0], '0.4': [-18, 0, 0], '0.8': [0, 0, 0] } } } },
      [id('wave')]: { animation_length: 1.6, bones: { rightArm: { rotation: { '0.0': [0, 0, 0], '0.25': [-150, 0, 20], '0.5': [-150, 0, -10], '0.75': [-150, 0, 20], '1.0': [-150, 0, -10], '1.25': [-150, 0, 20], '1.6': [0, 0, 0] } }, head: { rotation: { '0.0': [0, 0, 0], '0.3': [0, 0, -6], '1.3': [0, 0, -6], '1.6': [0, 0, 0] } } } },
      [id('cheer')]: { animation_length: 1.4, bones: { rightArm: { rotation: { '0.0': [0, 0, 0], '0.3': [-165, 0, 15], '1.1': [-165, 0, 15], '1.4': [0, 0, 0] } }, leftArm: { rotation: { '0.0': [0, 0, 0], '0.3': [-165, 0, -15], '1.1': [-165, 0, -15], '1.4': [0, 0, 0] } }, root: { position: { '0.0': [0, 0, 0], '0.35': [0, 3, 0], '0.55': [0, 0, 0], '0.75': [0, 3, 0], '0.95': [0, 0, 0] } } } },
      [id('point')]: { animation_length: 1.2, bones: { rightArm: { rotation: { '0.0': [0, 0, 0], '0.2': [-90, 0, 0], '1.0': [-90, 0, 0], '1.2': [0, 0, 0] } }, body: { rotation: { '0.0': [0, 0, 0], '0.2': [0, -8, 0], '1.0': [0, -8, 0], '1.2': [0, 0, 0] } } } },
      [id('defeat')]: { animation_length: 2.0, bones: { head: { rotation: { '0.0': [0, 0, 0], '0.4': [32, 0, 0], '1.5': [30, 8, 0], '2.0': [0, 0, 0] } }, body: { rotation: { '0.0': [0, 0, 0], '0.4': [10, 0, 0], '1.5': [10, 0, 0], '2.0': [0, 0, 0] } }, rightArm: { rotation: { '0.0': [0, 0, 0], '0.5': [-120, -30, 0], '1.5': [-120, -30, 0], '2.0': [0, 0, 0] } }, leftArm: { rotation: { '0.0': [0, 0, 0], '0.4': [0, 0, -6], '2.0': [0, 0, 0] } } } },
      // dialogue: open-hand gestures that alternate between the arms, with nods
      [id('talk')]: {
        animation_length: 2.4,
        bones: {
          head: { rotation: { '0.0': [0, 0, 0], '0.3': [6, 0, 0], '0.6': [-2, 4, 0], '1.0': [5, -3, 0], '1.5': [-3, 0, 2], '2.0': [4, 2, 0], '2.4': [0, 0, 0] } },
          rightArm: { rotation: { '0.0': [0, 0, 0], '0.35': [-55, -20, 10], '0.8': [-40, 10, 5], '1.2': [-10, 0, 0], '2.4': [0, 0, 0] } },
          leftArm: { rotation: { '0.0': [0, 0, 0], '1.0': [0, 0, 0], '1.4': [-50, 20, -10], '1.9': [-35, -10, -5], '2.4': [0, 0, 0] } },
          body: { rotation: { '0.0': [0, 0, 0], '0.5': [0, 6, 0], '1.5': [0, -6, 0], '2.4': [0, 0, 0] } },
        },
      },
      [id('bow')]: { animation_length: 1.4, bones: { body: { rotation: { '0.0': [0, 0, 0], '0.35': [35, 0, 0], '0.9': [35, 0, 0], '1.4': [0, 0, 0] } }, head: { rotation: { '0.0': [0, 0, 0], '0.35': [15, 0, 0], '0.9': [15, 0, 0], '1.4': [0, 0, 0] } }, rightArm: { rotation: { '0.0': [0, 0, 0], '0.35': [-40, 0, 30], '0.9': [-40, 0, 30], '1.4': [0, 0, 0] } } } },
      [id('think')]: { animation_length: 2.2, bones: { rightArm: { rotation: { '0.0': [0, 0, 0], '0.35': [-120, -35, 0], '1.8': [-120, -35, 0], '2.2': [0, 0, 0] } }, leftArm: { rotation: { '0.0': [0, 0, 0], '0.35': [-35, 40, 0], '1.8': [-35, 40, 0], '2.2': [0, 0, 0] } }, head: { rotation: { '0.0': [0, 0, 0], '0.4': [-10, 0, 10], '1.0': [-10, 10, 10], '1.8': [-10, -5, 10], '2.2': [0, 0, 0] } } } },
      [id('shrug')]: { animation_length: 1.2, bones: { rightArm: { rotation: { '0.0': [0, 0, 0], '0.3': [-35, 0, 35], '0.8': [-35, 0, 35], '1.2': [0, 0, 0] } }, leftArm: { rotation: { '0.0': [0, 0, 0], '0.3': [-35, 0, -35], '0.8': [-35, 0, -35], '1.2': [0, 0, 0] } }, head: { rotation: { '0.0': [0, 0, 0], '0.3': [0, 0, 10], '0.8': [0, 0, 10], '1.2': [0, 0, 0] } }, body: { position: { '0.0': [0, 0, 0], '0.3': [0, 0.6, 0], '0.8': [0, 0.6, 0], '1.2': [0, 0, 0] } } } },
      [id('victory')]: { animation_length: 1.8, bones: { rightArm: { rotation: { '0.0': [0, 0, 0], '0.25': [-60, 0, 0], '0.5': [-175, 0, 10], '0.65': [-160, 0, 10], '0.8': [-175, 0, 10], '1.5': [-175, 0, 10], '1.8': [0, 0, 0] } }, body: { rotation: { '0.0': [0, 0, 0], '0.5': [-8, 0, 0], '1.5': [-8, 0, 0], '1.8': [0, 0, 0] } }, head: { rotation: { '0.0': [0, 0, 0], '0.5': [-15, 0, 0], '1.5': [-15, 0, 0], '1.8': [0, 0, 0] } }, root: { position: { '0.0': [0, 0, 0], '0.5': [0, 2.5, 0], '0.7': [0, 0, 0] } } } },
      [id('surprised')]: { animation_length: 1.0, bones: { root: { position: { '0.0': [0, 0, 0], '0.12': [0, 2.2, 0], '0.3': [0, 0, 0] } }, head: { rotation: { '0.0': [0, 0, 0], '0.12': [-14, 0, 0], '0.7': [-8, 0, 0], '1.0': [0, 0, 0] } }, rightArm: { rotation: { '0.0': [0, 0, 0], '0.12': [-40, 0, 40], '0.7': [-30, 0, 30], '1.0': [0, 0, 0] } }, leftArm: { rotation: { '0.0': [0, 0, 0], '0.12': [-40, 0, -40], '0.7': [-30, 0, -30], '1.0': [0, 0, 0] } } } },
      [id('battle_ready')]: { animation_length: 2.0, bones: { body: { rotation: { '0.0': [0, 0, 0], '0.3': [6, -18, 0], '1.7': [6, -18, 0], '2.0': [0, 0, 0] } }, rightArm: { rotation: { '0.0': [0, 0, 0], '0.3': [-75, 30, 0], '1.7': [-75, 30, 0], '2.0': [0, 0, 0] } }, leftArm: { rotation: { '0.0': [0, 0, 0], '0.3': [-30, 0, -20], '1.7': [-30, 0, -20], '2.0': [0, 0, 0] } }, rightLeg: { rotation: { '0.0': [0, 0, 0], '0.3': [14, 0, 6], '1.7': [14, 0, 6], '2.0': [0, 0, 0] } }, leftLeg: { rotation: { '0.0': [0, 0, 0], '0.3': [-14, 0, -6], '1.7': [-14, 0, -6], '2.0': [0, 0, 0] } } } },
      [id('laugh')]: { animation_length: 1.4, bones: { body: { rotation: { '0.0': [0, 0, 0], '0.2': [-10, 0, 0], '0.4': [4, 0, 0], '0.6': [-8, 0, 0], '0.8': [3, 0, 0], '1.0': [-6, 0, 0], '1.4': [0, 0, 0] } }, head: { rotation: { '0.0': [0, 0, 0], '0.2': [-20, 0, 0], '1.0': [-15, 0, 0], '1.4': [0, 0, 0] } }, leftArm: { rotation: { '0.0': [0, 0, 0], '0.2': [-45, 30, -10], '1.1': [-45, 30, -10], '1.4': [0, 0, 0] } } } },
    },
  };
}

export function npcAnimControllers() {
  return {
    format_version: '1.10.0',
    animation_controllers: {
      'controller.animation.dbmon.npc_move': {
        initial_state: 'idle',
        states: {
          idle: { animations: ['idle', 'look_at'], transitions: [{ walk: 'q.modified_move_speed > 0.02' }], blend_transition: 0.2 },
          walk: { animations: ['walk', 'look_at'], transitions: [{ idle: 'q.modified_move_speed <= 0.02' }], blend_transition: 0.2 },
        },
      },
    },
  };
}

export function npcClientEntity() {
  const textures = {};
  NPCS.forEach((n, i) => (textures[`s${i}`] = `textures/entity/dbmon_npc/${n.id}`));
  return {
    format_version: '1.10.0',
    'minecraft:client_entity': {
      description: {
        identifier: 'dbmon:npc',
        materials: { default: 'entity_alphatest' },
        textures,
        geometry: { default: 'geometry.dbmon.npc' },
        animations: { idle: 'animation.dbmon.npc.idle', walk: 'animation.dbmon.npc.walk', look_at: 'animation.dbmon.npc.look_at', ctrl: 'controller.animation.dbmon.npc_move' },
        particle_effects: { station: 'dbmon:station' },
        scripts: { initialize: ['v.seed = math.random(0, 10);'], animate: ['ctrl'] },
        render_controllers: ['controller.render.dbmon_npc'],
        spawn_egg: { base_color: '#e84a3a', overlay_color: '#ffffff' },
      },
    },
  };
}

export function npcRenderController() {
  return {
    'controller.render.dbmon_npc': {
      arrays: { textures: { 'Array.skins': NPCS.map((_, i) => `Texture.s${i}`) } },
      geometry: 'Geometry.default',
      materials: [{ '*': 'Material.default' }],
      textures: ["Array.skins[q.property('dbmon:skin')]"],
    },
    'controller.render.dbmon_capsule': {
      arrays: { textures: { 'Array.caps': CAPSULE_ORDER.map((k) => `Texture.${k}`) } },
      geometry: 'Geometry.default',
      materials: [{ '*': 'Material.default' }],
      textures: ["Array.caps[q.property('dbmon:cap')]"],
    },
  };
}

export function npcBehavior() {
  return {
    format_version: '1.21.0',
    'minecraft:entity': {
      description: {
        identifier: 'dbmon:npc',
        is_spawnable: false,
        is_summonable: true,
        properties: {
          'dbmon:skin': { type: 'int', range: [0, NPCS.length - 1], default: 0, client_sync: true },
          'dbmon:role': { type: 'int', range: [0, 15], default: 0, client_sync: false },
        },
      },
      component_groups: {
        'dbmon:wander': {
          'minecraft:behavior.random_stroll': { priority: 6, speed_multiplier: 0.6, interval: 160, xz_dist: 5, y_dist: 2 },
          'minecraft:home': { restriction_radius: 10 },
          'minecraft:behavior.move_towards_home_restriction': { priority: 5, speed_multiplier: 0.8 },
        },
        'dbmon:still': {},
        'dbmon:despawn': { 'minecraft:instant_despawn': {} },
      },
      components: {
        'minecraft:type_family': { family: ['dbmon_npc', 'npc', 'mob'] },
        'minecraft:collision_box': { width: 0.6, height: 1.85 },
        'minecraft:health': { value: 20, max: 20 },
        'minecraft:damage_sensor': { triggers: [{ cause: 'all', deals_damage: 'no' }] },
        'minecraft:knockback_resistance': { value: 1 },
        'minecraft:persistent': {},
        'minecraft:physics': {},
        'minecraft:pushable': { is_pushable: false, is_pushable_by_piston: false },
        'minecraft:nameable': { always_show: true, allow_name_tag_renaming: false },
        'minecraft:movement': { value: 0.22 },
        'minecraft:movement.basic': {},
        'minecraft:navigation.walk': { can_path_over_water: false, avoid_water: true, can_open_doors: true, can_pass_doors: true },
        'minecraft:jump.static': {},
        'minecraft:behavior.look_at_player': { priority: 7, look_distance: 8, probability: 0.6 },
        'minecraft:behavior.random_look_around': { priority: 9 },
        'minecraft:fire_immune': {},
        'minecraft:breathable': { breathes_air: true, breathes_water: true, total_supply: 15, suffocate_time: 0 },
        'minecraft:interact': {
          interactions: [{ on_interact: { filters: { test: 'is_family', subject: 'other', value: 'player' }, event: 'dbmon:on_interact', target: 'self' }, interact_text: 'action.interact.dbmon.talk', swing: false, cooldown: 0.6 }],
        },
      },
      events: {
        'dbmon:on_interact': { set_property: { 'dbmon:role': "q.property('dbmon:role')" } },
        'dbmon:wander': { add: { component_groups: ['dbmon:wander'] }, remove: { component_groups: ['dbmon:still'] } },
        'dbmon:still': { add: { component_groups: ['dbmon:still'] }, remove: { component_groups: ['dbmon:wander'] } },
        'dbmon:despawn': { add: { component_groups: ['dbmon:despawn'] } },
      },
    },
  };
}

// ---------------------------------------------------------------------------------------- capsules
export function capsuleThrownBehavior() {
  return {
    format_version: '1.21.0',
    'minecraft:entity': {
      description: { identifier: 'dbmon:capsule_thrown', is_spawnable: false, is_summonable: true, properties: { 'dbmon:cap': { type: 'int', range: [0, CAPSULE_ORDER.length - 1], default: 0, client_sync: true } } },
      component_groups: { 'dbmon:despawn': { 'minecraft:instant_despawn': {} } },
      components: {
        'minecraft:collision_box': { width: 0.3, height: 0.3 },
        'minecraft:projectile': { on_hit: { impact_damage: { damage: 0, knockback: false }, remove_on_hit: {} }, power: 1.3, gravity: 0.045, uncertainty_base: 0, uncertainty_multiplier: 0, anchor: 1, offset: [0, -0.1, 0], inertia: 0.99, liquid_inertia: 0.6 },
        'minecraft:physics': {},
        'minecraft:pushable': { is_pushable: false, is_pushable_by_piston: true },
        'minecraft:conditional_bandwidth_optimization': { default_values: { max_optimized_distance: 80, max_dropped_ticks: 5, use_motion_prediction_hints: true } },
      },
      events: { 'dbmon:despawn': { add: { component_groups: ['dbmon:despawn'] } } },
    },
  };
}

export function capsuleDisplayBehavior() {
  return {
    format_version: '1.21.0',
    'minecraft:entity': {
      description: { identifier: 'dbmon:capsule_display', is_spawnable: false, is_summonable: true, properties: { 'dbmon:cap': { type: 'int', range: [0, CAPSULE_ORDER.length - 1], default: 0, client_sync: true } } },
      component_groups: { 'dbmon:despawn': { 'minecraft:instant_despawn': {} } },
      components: {
        'minecraft:collision_box': { width: 0.4, height: 0.4 },
        'minecraft:health': { value: 1, max: 1 },
        'minecraft:damage_sensor': { triggers: [{ cause: 'all', deals_damage: 'no' }] },
        'minecraft:physics': { has_gravity: true, has_collision: true },
        'minecraft:pushable': { is_pushable: false, is_pushable_by_piston: false },
        'minecraft:knockback_resistance': { value: 1 },
        'minecraft:scale': { value: 1.6 },
      },
      events: { 'dbmon:despawn': { add: { component_groups: ['dbmon:despawn'] } } },
    },
  };
}

export function capsuleClientEntities() {
  const textures = Object.fromEntries(CAPSULE_ORDER.map((k) => [k, `textures/entity/dbmon_capsule/${k}`]));
  const mk = (id, anims, animate) => ({
    format_version: '1.10.0',
    'minecraft:client_entity': {
      description: {
        identifier: id,
        materials: { default: 'entity_emissive_alpha' },
        textures,
        geometry: { default: 'geometry.dbmon.capsule' },
        animations: anims,
        scripts: { animate, scale: '0.5' },
        render_controllers: ['controller.render.dbmon_capsule'],
      },
    },
  });
  return {
    thrown: mk('dbmon:capsule_thrown', { spin: 'animation.dbmon.capsule.spin' }, ['spin']),
    display: mk('dbmon:capsule_display', { idle: 'animation.dbmon.capsule.idle' }, ['idle']),
  };
}

// floating text (damage numbers, "Super effective!") - invisible entity with a name tag
export function floatTextBehavior() {
  return {
    format_version: '1.21.0',
    'minecraft:entity': {
      description: { identifier: 'dbmon:float_text', is_spawnable: false, is_summonable: true },
      component_groups: { 'dbmon:despawn': { 'minecraft:instant_despawn': {} } },
      components: {
        'minecraft:collision_box': { width: 0.01, height: 0.01 },
        'minecraft:health': { value: 1, max: 1 },
        'minecraft:damage_sensor': { triggers: [{ cause: 'all', deals_damage: 'no' }] },
        'minecraft:physics': { has_gravity: false, has_collision: false },
        'minecraft:pushable': { is_pushable: false, is_pushable_by_piston: false },
        'minecraft:nameable': { always_show: true, allow_name_tag_renaming: false },
        'minecraft:timer': { looping: false, time: 3, time_down_event: { event: 'dbmon:despawn', target: 'self' } },
      },
      events: { 'dbmon:despawn': { add: { component_groups: ['dbmon:despawn'] } } },
    },
  };
}
export function floatTextClient() {
  return {
    format_version: '1.10.0',
    'minecraft:client_entity': {
      description: {
        identifier: 'dbmon:float_text',
        materials: { default: 'entity_alphatest' },
        textures: { default: 'textures/entity/dbmon_capsule/capsule' },
        geometry: { default: 'geometry.dbmon.empty' },
        render_controllers: ['controller.render.dbmon_simple'],
      },
    },
  };
}
export function emptyGeometry() {
  return { format_version: '1.16.0', 'minecraft:geometry': [{ description: { identifier: 'geometry.dbmon.empty', texture_width: 16, texture_height: 16 }, bones: [{ name: 'root', pivot: [0, 0, 0] }] }] };
}
