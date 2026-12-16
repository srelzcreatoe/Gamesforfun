// Per-species Bedrock files: behavior entity, client entity, geometry, textures (default + shiny),
// animations. Shared controllers live in shared.mjs.
import { buildCreature } from '../model/plans.mjs';
import { packAndPaint, toGeometryJSON } from '../model/model.mjs';
import { makePainter, makePalette } from '../model/paint.mjs';
import { buildAnimations } from '../anim/animations.mjs';
import { clamp, r1, hex2rgb, rgb2hex, rgb2hsl, hsl2rgb } from '../lib/util.mjs';

export const POSE = { normal: 0, battle: 1, sleep: 2, faint: 3, sit: 4, display: 5 };

const rnd = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;

/** Build model/textures/animations for one species. Returns everything the writers need. */
export function buildSpeciesAssets(spec) {
  const { model, S, meta } = buildCreature(spec);
  const painter = makePainter({ pal: S.pal, look: S.look, seed: S.seed });
  const { img, W, H } = packAndPaint(model, painter);
  // shiny: same layout, alternate palette (keeps detail/eye colours)
  const shinyColors = { ...spec.look.colors, ...(spec.look.shiny || {}) };
  const shinyPal = makePalette(shinyColors);
  const { img: shinyImg } = packAndPaint(model, makePainter({ pal: shinyPal, look: S.look, seed: S.seed }));
  // locators used by particles and scripts
  const { mn, mx } = model.bounds();
  const cy = r1((mx[1] + Math.max(0, mn[1])) / 2);
  model.locators.root = { ...(model.locators.root || {}), center: [0, cy, 0], top: [0, r1(mx[1] + 2), 0], base: [0, 0, 0] };
  const geo = toGeometryJSON(model, `geometry.dbmon.${spec.key}`, W, H);
  const anims = buildAnimations(spec, meta, model);
  anims.animations[`animation.dbmon.${spec.key}.capture`] = captureAnimation(cy);
  const mega = spec.mega ? buildMegaAssets(spec, anims, geo) : null;
  return { model, S, meta, img, shinyImg, W, H, geo, anims, bounds: { mn, mx }, mega };
}

/**
 * Being pulled into a capsule: a quick squash, then the whole body shrinks into a point at its middle
 * (lifted a little toward the capsule) with a spin, and stays gone while the capsule shakes. Played by
 * controller.animation.dbmon.capture while the capture tint is on; a break-out ends it instantly.
 */
function captureAnimation(cy) {
  const up = (k) => [0, r1(cy * (1 - k) + 3 * (1 - k)), 0];
  return {
    loop: 'hold_on_last_frame',
    animation_length: 0.6,
    bones: {
      root: {
        scale: { '0.0': [1, 1, 1], '0.1': [1.18, 0.86, 1.18], '0.22': [0.82, 1.12, 0.82], '0.42': [0.25, 0.25, 0.25], '0.55': [0.02, 0.02, 0.02], '0.6': [0, 0, 0] },
        position: { '0.0': [0, 0, 0], '0.1': [0, 0, 0], '0.22': up(0.82), '0.42': up(0.25), '0.55': up(0.02), '0.6': up(0) },
        rotation: { '0.0': [0, 0, 0], '0.22': [0, 40, 0], '0.6': [0, 260, 0] },
      },
    },
  };
}

/** The species spec of a Mega / Shadow form: the Mega look merged over the base look. */
/** Dark armour still needs room for pixel shading: body colours get a minimum lightness. */
function liftDark(hex, minL) {
  if (!hex) return hex;
  const [h, s, l] = rgb2hsl(hex2rgb(hex));
  return l >= minL ? hex : rgb2hex(hsl2rgb([h, Math.min(1, s * 1.1), minL]));
}
export function megaSpec(spec) {
  const L = spec.mega.look || {};
  const colors = { ...spec.look.colors, ...(L.colors || {}) };
  colors.primary = liftDark(colors.primary, 0.24);
  colors.secondary = liftDark(colors.secondary, 0.2);
  return { ...spec, height: +(spec.height * (spec.mega.scale || 1.15)).toFixed(2), look: { ...spec.look, ...L, colors, shiny: { ...(spec.look.shiny || {}), ...(L.shiny || {}) } } };
}

/** Mega geometry + textures. Bones only the Mega model has are animated by merging its animations into the base set. */
/** Locators by name -> [bone, position] in a geometry JSON. */
function locatorMap(geo) {
  const out = {};
  for (const b of geo['minecraft:geometry'][0].bones) for (const [k, v] of Object.entries(b.locators || {})) out[k] = [b.name, v];
  return out;
}
/**
 * Bedrock keeps one locator table per client entity, built from all of its geometries, and logs an error
 * whenever two geometries disagree. The Mega geometry therefore reuses the base form's locators exactly.
 */
function shareLocators(baseGeo, megaGeo) {
  const base = locatorMap(baseGeo);
  const bones = megaGeo['minecraft:geometry'][0].bones;
  for (const b of bones) if (b.locators) { for (const k of Object.keys(b.locators)) if (base[k]) delete b.locators[k]; if (!Object.keys(b.locators).length) delete b.locators; }
  for (const [k, [bone, v]] of Object.entries(base)) {
    const t = bones.find((x) => x.name === bone) || bones.find((x) => x.name === 'root') || bones[0];
    t.locators = { ...(t.locators || {}), [k]: v };
  }
}

function buildMegaAssets(spec, anims, baseGeo) {
  const ms = megaSpec(spec);
  const { model, S, meta } = buildCreature(ms);
  const { img, W, H } = packAndPaint(model, makePainter({ pal: S.pal, look: S.look, seed: S.seed }));
  const shinyPal = makePalette({ ...ms.look.colors, ...(spec.look.shiny || {}) });
  const { img: shinyImg } = packAndPaint(model, makePainter({ pal: shinyPal, look: S.look, seed: S.seed }));
  const { mn, mx } = model.bounds();
  const cy = r1((mx[1] + Math.max(0, mn[1])) / 2);
  model.locators.root = { ...(model.locators.root || {}), center: [0, cy, 0], top: [0, r1(mx[1] + 2), 0], base: [0, 0, 0] };
  const geo = toGeometryJSON(model, `geometry.dbmon.${spec.key}.mega`, W, H);
  shareLocators(baseGeo, geo);
  const ma = buildAnimations(ms, meta, model);
  for (const [name, an] of Object.entries(ma.animations)) {
    const base = anims.animations[name];
    if (!base) { anims.animations[name] = an; continue; }
    for (const [b, v] of Object.entries(an.bones || {})) if (!base.bones?.[b]) base.bones = { ...(base.bones || {}), [b]: v };
  }
  return { model, img, shinyImg, geo, aura: ms.look.aura };
}

function sizeClass(meta) {
  const s = Math.max(meta.width, meta.height);
  return s < 0.9 ? 's' : s < 2 ? 'm' : 'l';
}

// ---------------------------------------------------------------------------------------- BP
export function behaviorEntity(spec, A) {
  const { meta } = A;
  const id = `dbmon:${spec.key}`;
  const w = rnd(clamp(meta.width * 0.72, 0.4, 2.4), 2);
  const h = rnd(clamp(meta.height * 0.92, 0.35, 3.4), 2);
  const speed = rnd(0.2 + clamp(spec.stats.spd, 10, 160) / 900);
  const mv = spec.move;
  const fam = ['dbmon', 'mob', `dbmon_${mv}`, ...spec.types.map((t) => `dbmon_${t}`)];
  if (spec.rarity === 'legendary' || spec.rarity === 'mythic') fam.push('dbmon_legend');

  const lightTempt = ['dbmon:rosy_berry', 'dbmon:honey_berry', 'dbmon:mint_berry'];
  const base = {
    'minecraft:type_family': { family: fam },
    'minecraft:collision_box': { width: w, height: h },
    'minecraft:health': { value: 20, max: 20 },
    'minecraft:damage_sensor': { triggers: [{ cause: 'all', deals_damage: 'no' }] },
    'minecraft:knockback_resistance': { value: 1.0 },
    'minecraft:physics': mv === 'hover' ? { has_gravity: false } : {},
    'minecraft:pushable': { is_pushable: true, is_pushable_by_piston: true },
    'minecraft:nameable': { always_show: false, allow_name_tag_renaming: false },
    'minecraft:breathable': { total_supply: 15, suffocate_time: 0, breathes_air: true, breathes_water: true },
    'minecraft:jump.static': {},
    'minecraft:can_climb': {},
    'minecraft:tameable': { probability: 0, tame_items: 'minecraft:structure_void', tame_event: { event: 'dbmon:on_tamed', target: 'self' } },
    'minecraft:conditional_bandwidth_optimization': {},
    'minecraft:movement': { value: speed },
  };
  if (spec.types.includes('flame') || spec.habitats.includes('nether')) base['minecraft:fire_immune'] = {};

  // movement profile ----------------------------------------------------------------------
  const mobile = {};
  if (mv === 'walk') {
    Object.assign(mobile, {
      'minecraft:movement.basic': {},
      'minecraft:navigation.walk': { can_path_over_water: true, avoid_water: true, avoid_damage_blocks: true, can_open_doors: false, can_pass_doors: true },
      'minecraft:behavior.float': { priority: 0 },
    });
  } else if (mv === 'amphibious') {
    Object.assign(mobile, {
      'minecraft:movement.amphibious': { max_turn: 15 },
      'minecraft:underwater_movement': { value: rnd(speed * 0.75) },
      'minecraft:navigation.generic': { is_amphibious: true, can_path_over_water: true, can_swim: true, can_walk: true, can_breach: true, can_sink: false, avoid_damage_blocks: true },
    });
  } else if (mv === 'swim') {
    Object.assign(mobile, {
      'minecraft:movement.sway': { sway_amplitude: 0 },
      'minecraft:underwater_movement': { value: rnd(speed * 0.7) },
      'minecraft:navigation.generic': { is_amphibious: false, can_path_over_water: false, can_swim: true, can_walk: false, can_breach: false, can_sink: false },
      'minecraft:behavior.move_to_water': { priority: 1, search_range: 12, search_height: 6, search_count: 0, goal_radius: 0.1 },
    });
  } else if (mv === 'fly') {
    Object.assign(mobile, {
      'minecraft:movement.basic': {},
      'minecraft:can_fly': {},
      'minecraft:flying_speed': { value: rnd(speed * 1.2) },
      'minecraft:navigation.fly': { can_path_over_water: true, can_path_from_air: true, avoid_damage_blocks: true, can_open_doors: false },
      'minecraft:behavior.float': { priority: 0 },
    });
  } else if (mv === 'hover') {
    Object.assign(mobile, {
      'minecraft:movement.hover': {},
      'minecraft:can_fly': {},
      'minecraft:flying_speed': { value: rnd(speed * 0.9) },
      'minecraft:navigation.hover': { can_path_over_water: true, can_sink: false, can_pass_doors: true, can_path_from_air: true, avoid_water: true, avoid_damage_blocks: true },
    });
  }

  const wander = {};
  if (mv === 'walk') wander['minecraft:behavior.random_stroll'] = { priority: 6, speed_multiplier: 0.8, interval: 100, xz_dist: 8, y_dist: 4 };
  if (mv === 'amphibious') {
    wander['minecraft:behavior.random_stroll'] = { priority: 6, speed_multiplier: 0.8, interval: 100 };
    wander['minecraft:behavior.random_swim'] = { priority: 7, speed_multiplier: 1.0, interval: 80, xz_dist: 10, y_dist: 4 };
  }
  if (mv === 'swim') {
    wander['minecraft:behavior.swim_wander'] = { priority: 4, interval: 0.02, look_ahead: 2.0, speed_multiplier: 1.0, wander_time: 5.0 };
    wander['minecraft:behavior.random_swim'] = { priority: 5, speed_multiplier: 1.0, interval: 60, xz_dist: 12, y_dist: 5 };
  }
  if (mv === 'fly') {
    wander['minecraft:behavior.random_fly'] = { priority: 6, xz_dist: 14, y_dist: 5, y_offset: 0, speed_multiplier: 1.0, can_land_on_trees: true, avoid_damage_blocks: true };
    wander['minecraft:behavior.random_stroll'] = { priority: 7, speed_multiplier: 0.7, interval: 160 };
  }
  if (mv === 'hover') wander['minecraft:behavior.random_hover'] = { priority: 6, xz_dist: 8, y_dist: 4, y_offset: -1, interval: 1, hover_height: [1, 3] };
  const looks = {
    'minecraft:behavior.look_at_player': { priority: 8, look_distance: 6, probability: 0.04 },
    'minecraft:behavior.random_look_around': { priority: 9 },
  };

  // sleep schedule (wild, ground creatures only)
  const sleeper = (mv === 'walk' || mv === 'amphibious') && spec.time !== 'any';
  const sleepWhenDay = spec.time === 'night';

  const groups = {
    'dbmon:mobile': mobile,
    'dbmon:wild_ai': {
      ...wander,
      ...looks,
      'minecraft:behavior.tempt': { priority: 4, speed_multiplier: 1.1, within_radius: 10, items: lightTempt, can_tempt_vertically: true },
      'minecraft:despawn': { despawn_from_distance: { min_distance: 48, max_distance: 80 } },
      'minecraft:interact': {
        interactions: [{ on_interact: { filters: { test: 'is_family', subject: 'other', value: 'player' }, event: 'dbmon:on_interact', target: 'self' }, interact_text: 'action.interact.dbmon.battle', swing: true, cooldown: 1.0 }],
      },
      ...(sleeper ? { 'minecraft:environment_sensor': { triggers: [{ filters: { test: 'is_daytime', value: !sleepWhenDay ? false : true }, event: 'dbmon:sleep' }] } } : {}),
    },
    'dbmon:owned_ai': {
      ...wander,
      ...looks,
      'minecraft:is_tamed': {},
      'minecraft:behavior.follow_owner': { priority: 3, speed_multiplier: 1.25, start_distance: 7, stop_distance: 2.5, can_teleport: true, ignore_vibration: true },
      'minecraft:interact': {
        interactions: [{ on_interact: { filters: { test: 'is_family', subject: 'other', value: 'player' }, event: 'dbmon:on_interact', target: 'self' }, interact_text: 'action.interact.dbmon.menu', swing: true, cooldown: 0.5 }],
      },
    },
    'dbmon:owned_ridden': { 'minecraft:is_tamed': {} },
    'dbmon:frozen': {},
    'dbmon:sleeping': {
      ...(sleeper ? { 'minecraft:environment_sensor': { triggers: [{ filters: { test: 'is_daytime', value: sleepWhenDay ? false : true }, event: 'dbmon:wake' }] } } : {}),
      'minecraft:despawn': { despawn_from_distance: { min_distance: 48, max_distance: 80 } },
      'minecraft:interact': {
        interactions: [{ on_interact: { filters: { test: 'is_family', subject: 'other', value: 'player' }, event: 'dbmon:on_interact', target: 'self' }, interact_text: 'action.interact.dbmon.battle', swing: true, cooldown: 1.0 }],
      },
    },
    'dbmon:despawn': { 'minecraft:instant_despawn': {} },
  };
  // the frozen group must still have *a* movement so the entity can turn when teleported; base has it
  const ridable = spec.ride && spec.ride !== 'none';
  if (ridable) {
    const seatY = rnd(Math.max(0.4, ((meta.seatY || meta.height * 16 * 0.7) * (meta.renderScale || 1)) / 16 - 0.05), 2);
    groups['dbmon:rideable'] = {
      'minecraft:rideable': {
        seat_count: 1,
        family_types: ['player'],
        interact_text: 'action.interact.ride.horse',
        crouching_skip_interact: true,
        pull_in_entities: false,
        on_rider_enter_event: 'dbmon:mounted',
        on_rider_exit_event: 'dbmon:dismounted',
        seats: [{ position: [0, seatY, 0], third_person_camera_radius: rnd(clamp(meta.height * 2.2 + 3, 4, 12), 1) }],
      },
      'minecraft:input_ground_controlled': {},
    };
    // with rideable present, sneaking players get the menu instead (crouching_skip_interact)
    groups['dbmon:owned_ai']['minecraft:interact'].interactions[0].on_interact.filters = {
      all_of: [
        { test: 'is_family', subject: 'other', value: 'player' },
        { test: 'is_sneaking', subject: 'other', value: true },
      ],
    };
  }

  const ALL = Object.keys(groups).filter((g) => g !== 'dbmon:despawn');
  const without = (...keep) => ALL.filter((g) => !keep.includes(g));
  const ev = (add, extra = {}) => ({ add: { component_groups: add }, remove: { component_groups: without(...add) }, ...extra });
  const events = {
    'minecraft:entity_spawned': ev(['dbmon:wild_ai', 'dbmon:mobile']),
    'dbmon:to_wild': ev(['dbmon:wild_ai', 'dbmon:mobile'], { set_property: { 'dbmon:pose': 0 } }),
    'dbmon:to_owned': ev(ridable ? ['dbmon:owned_ai', 'dbmon:mobile', 'dbmon:rideable'] : ['dbmon:owned_ai', 'dbmon:mobile'], { set_property: { 'dbmon:pose': 0 } }),
    'dbmon:on_tamed': ev(ridable ? ['dbmon:owned_ai', 'dbmon:mobile', 'dbmon:rideable'] : ['dbmon:owned_ai', 'dbmon:mobile']),
    'dbmon:to_frozen': ev(['dbmon:frozen']),
    'dbmon:sleep': ev(['dbmon:sleeping'], { set_property: { 'dbmon:pose': POSE.sleep } }),
    'dbmon:wake': ev(['dbmon:wild_ai', 'dbmon:mobile'], { set_property: { 'dbmon:pose': 0 } }),
    'dbmon:despawn': { add: { component_groups: ['dbmon:despawn'] } },
    'dbmon:on_interact': { set_property: { 'dbmon:tint': "q.property('dbmon:tint')" } },
  };
  if (ridable) {
    events['dbmon:mounted'] = { add: { component_groups: ['dbmon:owned_ridden'] }, remove: { component_groups: ['dbmon:owned_ai'] } };
    events['dbmon:dismounted'] = { add: { component_groups: ['dbmon:owned_ai'] }, remove: { component_groups: ['dbmon:owned_ridden'] } };
  }

  return {
    format_version: '1.21.0',
    'minecraft:entity': {
      description: {
        identifier: id,
        is_spawnable: true,
        is_summonable: true,
        properties: {
          'dbmon:pose': { type: 'int', range: [0, 6], default: 0, client_sync: true },
          'dbmon:shiny': { type: 'bool', default: false, client_sync: true },
          'dbmon:tint': { type: 'int', range: [0, 9], default: 0, client_sync: true },
          ...(spec.mega ? { 'dbmon:form': { type: 'int', range: [0, 1], default: 0, client_sync: true } } : {}),
        },
      },
      component_groups: groups,
      components: base,
      events,
    },
  };
}

// ---------------------------------------------------------------------------------------- RP
export function clientEntity(spec, A) {
  const { meta, anims } = A;
  const key = spec.key;
  const animNames = Object.keys(anims.animations).map((n) => n.split('.').pop());
  const animations = {};
  for (const n of animNames) animations[n] = `animation.dbmon.${key}.${n}`;
  const flier = meta.flier || spec.move === 'fly' || spec.move === 'hover';
  animations['ctrl.pose'] = flier && animNames.includes('fly') ? 'controller.animation.dbmon.pose_flier' : 'controller.animation.dbmon.pose';
  const hasAura = spec.look.aura && spec.look.aura !== 'none';
  if (hasAura) animations['ctrl.aura'] = 'controller.animation.dbmon.aura';
  animations['ctrl.shiny'] = 'controller.animation.dbmon.shiny';
  animations['ctrl.capture'] = 'controller.animation.dbmon.capture';
  const particle_effects = { sleep: 'dbmon:sleep_z', shiny: 'dbmon:shiny_sparkle' };
  if (hasAura) particle_effects.aura = `dbmon:aura_${spec.look.aura}_${sizeClass(meta)}`;
  const mega = spec.mega && A.mega;
  if (mega) {
    animations['ctrl.mega'] = 'controller.animation.dbmon.mega';
    const shadow = spec.mega.form === 'shadow';
    particle_effects.mega_aura = `dbmon:${shadow ? 'shadow' : 'mega'}_aura_${sizeClass(meta)}`;
    particle_effects.mega_form_aura = `dbmon:aura_${mega.aura && mega.aura !== 'none' ? mega.aura : 'sparkle'}_${sizeClass(meta)}`;
  }
  const c = spec.look.colors;
  return {
    format_version: '1.10.0',
    'minecraft:client_entity': {
      description: {
        identifier: `dbmon:${key}`,
        materials: { default: 'entity_emissive_alpha' },
        textures: {
          default: `textures/entity/dbmon/${key}`, shiny: `textures/entity/dbmon/${key}_shiny`,
          ...(mega ? { mega: `textures/entity/dbmon/${key}_mega`, mega_shiny: `textures/entity/dbmon/${key}_mega_shiny` } : {}),
        },
        geometry: { default: `geometry.dbmon.${key}`, ...(mega ? { mega: `geometry.dbmon.${key}.mega` } : {}) },
        animations,
        particle_effects,
        scripts: {
          initialize: ['v.seed = math.random(0, 10);'],
          pre_animation: [
            'v.walkw = math.clamp(q.modified_move_speed * 3.0, 0.0, 1.0);',
            'v.idlew = 1.0 - v.walkw;',
            'v.air = (!q.is_on_ground && !q.is_in_water) ? 1.0 : 0.0;',
          ],
          animate: ['blink', 'pupils', 'ctrl.pose', 'ctrl.aura', 'ctrl.shiny', 'ctrl.mega', 'ctrl.capture'].filter((n) => animations[n]),
          ...(meta.renderScale < 0.999 ? { scale: String(Math.round(meta.renderScale * 1000) / 1000) } : {}),
        },
        render_controllers: [mega ? 'controller.render.dbmon_mega' : 'controller.render.dbmon'],
        spawn_egg: { base_color: c.primary, overlay_color: c.accent },
      },
    },
  };
}

export const SIZE_CLASS = sizeClass;
