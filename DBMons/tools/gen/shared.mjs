// Shared resource-pack definitions: creature render controller and animation controllers.

// dbmon:tint overlay colours (status/battle flashes). index -> [r,g,b,a]
export const TINTS = [
  null,
  [1.0, 0.38, 0.12, 0.38], // 1 burn
  [0.62, 0.22, 0.85, 0.38], // 2 poison
  [1.0, 0.9, 0.2, 0.4], // 3 paralysis
  [0.55, 0.88, 1.0, 0.5], // 4 freeze
  [1.0, 1.0, 1.0, 0.7], // 5 white flash
  [0.12, 0.05, 0.22, 0.5], // 6 shadow
  [0.35, 1.0, 0.45, 0.4], // 7 heal
  [1.0, 0.85, 0.3, 0.5], // 8 gold
  [1.0, 0.2, 0.2, 0.6], // 9 capture red
];

function tintChannel(c) {
  let expr = '0.0';
  for (let i = TINTS.length - 1; i >= 1; i--) expr = `(t.t == ${i} ? ${TINTS[i][c]} : ${expr})`;
  return expr;
}

export function renderControllers() {
  const pre = "t.t = q.property('dbmon:tint');";
  const alpha = `${pre} return ${tintChannel(3)} * (t.t == 3 ? (math.sin(q.life_time * 1400) > 0 ? 1.0 : 0.35) : 1.0);`;
  return {
    format_version: '1.8.0',
    render_controllers: {
      'controller.render.dbmon': {
        arrays: { textures: { 'Array.skins': ['Texture.default', 'Texture.shiny'] } },
        geometry: 'Geometry.default',
        materials: [{ '*': 'Material.default' }],
        textures: ["Array.skins[q.property('dbmon:shiny') ? 1 : 0]"],
        overlay_color: {
          r: `${pre} return ${tintChannel(0)};`,
          g: `${pre} return ${tintChannel(1)};`,
          b: `${pre} return ${tintChannel(2)};`,
          a: alpha,
        },
      },
      'controller.render.dbmon_mega': {
        arrays: {
          textures: { 'Array.skins': ['Texture.default', 'Texture.shiny', 'Texture.mega', 'Texture.mega_shiny'] },
          geometries: { 'Array.geos': ['Geometry.default', 'Geometry.mega'] },
        },
        geometry: "Array.geos[q.property('dbmon:form')]",
        materials: [{ '*': 'Material.default' }],
        textures: ["Array.skins[q.property('dbmon:form') * 2 + (q.property('dbmon:shiny') ? 1 : 0)]"],
        overlay_color: {
          r: `${pre} return ${tintChannel(0)};`,
          g: `${pre} return ${tintChannel(1)};`,
          b: `${pre} return ${tintChannel(2)};`,
          a: alpha,
        },
      },
      'controller.render.dbmon_simple': {
        geometry: 'Geometry.default',
        materials: [{ '*': 'Material.default' }],
        textures: ['Texture.default'],
      },
    },
  };
}

const P = "q.property('dbmon:pose')";
function poseController(flier) {
  const def = flier
    ? [{ idle: 'v.idlew * (1.0 - v.air)' }, { walk: 'v.walkw * (1.0 - v.air)' }, { fly: 'v.air' }, 'look_at']
    : [{ idle: 'v.idlew' }, { walk: 'v.walkw' }, 'look_at'];
  const go = (except) =>
    [
      { default: `${P} == 0` },
      { battle: `${P} == 1` },
      { sleep: `${P} == 2` },
      { faint: `${P} == 3` },
      { rest: `${P} >= 4` },
    ].filter((t) => Object.keys(t)[0] !== except);
  return {
    initial_state: 'default',
    states: {
      default: { animations: def, transitions: go('default'), blend_transition: 0.25 },
      battle: { animations: ['battle'], transitions: go('battle'), blend_transition: 0.25 },
      sleep: { animations: ['sleep'], particle_effects: [{ effect: 'sleep', locator: 'top' }], transitions: go('sleep'), blend_transition: 0.4 },
      faint: { animations: ['faint'], transitions: go('faint'), blend_transition: 0.15 },
      rest: { animations: ['rest', 'idle', 'look_at'], transitions: go('rest'), blend_transition: 0.3 },
    },
  };
}

export function animationControllers() {
  return {
    format_version: '1.10.0',
    animation_controllers: {
      'controller.animation.dbmon.pose': poseController(false),
      'controller.animation.dbmon.pose_flier': poseController(true),
      'controller.animation.dbmon.aura': {
        initial_state: 'off',
        states: {
          off: { transitions: [{ on: `${P} != 2 && ${P} != 3 && !q.is_invisible` }] },
          on: { particle_effects: [{ effect: 'aura', locator: 'center' }], transitions: [{ off: `${P} == 2 || ${P} == 3 || q.is_invisible` }] },
        },
      },
      'controller.animation.dbmon.mega': {
        initial_state: 'off',
        states: {
          off: { transitions: [{ on: "q.property('dbmon:form') == 1 && " + `${P} != 3 && ${P} != 2` }] },
          on: {
            particle_effects: [{ effect: 'mega_aura', locator: 'center' }, { effect: 'mega_form_aura', locator: 'center' }],
            transitions: [{ off: "q.property('dbmon:form') != 1 || " + `${P} == 3 || ${P} == 2` }],
          },
        },
      },
      'controller.animation.dbmon.capture': {
        initial_state: 'out',
        states: {
          out: { transitions: [{ absorbed: "q.property('dbmon:tint') == 9" }] },
          absorbed: { animations: ['capture'], transitions: [{ out: "q.property('dbmon:tint') != 9" }], blend_transition: 0.05 },
        },
      },
      'controller.animation.dbmon.shiny': {
        initial_state: 'off',
        states: {
          off: { transitions: [{ on: "q.property('dbmon:shiny') && !q.is_invisible && " + `${P} != 3` }] },
          on: { particle_effects: [{ effect: 'shiny', locator: 'center' }], transitions: [{ off: "!q.property('dbmon:shiny') || q.is_invisible || " + `${P} == 3` }] },
        },
      },
    },
  };
}
