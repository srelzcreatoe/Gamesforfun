// Particle atlas (procedural pixel-art sprites) + all particle effect definitions.
// Sprites are greyscale/white so particle tinting gives them their colour.
import { Img, hex2rgb, clamp, hash3 } from '../lib/util.mjs';

const CELL = 16, COLS = 8, ATLAS = 128;
export const SPRITES = [
  'soft', 'dot', 'star4', 'ember', 'bubble', 'leaf', 'snow', 'bolt',
  'puff', 'swirl', 'wisp', 'diamond', 'spore', 'heart', 'zee', 'note',
  'drop', 'plus', 'shard', 'ring', 'tbubble', 'rock', 'feather', 'petal',
  'exclaim', 'up', 'down', 'cstar', 'pixel', 'star5', 'spiral', 'slash',
  'streak', 'crescent', 'glow', 'fang', 'fist', 'feather2', 'flare', 'hexa',
];
const idx = (n) => { const i = SPRITES.indexOf(n); if (i < 0) throw new Error('sprite ' + n); return i; };
export const spriteUV = (n) => { const i = idx(n); return [(i % COLS) * CELL, Math.floor(i / COLS) * CELL]; };

// ------------------------------------------------------------------------------- sprite drawing
function drawSprite(name, set) {
  const W = 16, c = 7.5;
  const px = (x, y, v, a = 1) => { if (x >= 0 && y >= 0 && x < W && y < W) set(x, y, v, a); };
  const disc = (cx, cy, r, fn) => { for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); if (d <= r) fn(x, y, d / r); } };
  const line = (x0, y0, x1, y1, v = 1) => { const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) * 2 + 1; for (let i = 0; i <= n; i++) { const t = i / n; px(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), v); } };
  const poly = (pts, v = 1) => { // scanline fill
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      let inside = false; const X = x + 0.5, Y = y + 0.5;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > Y) !== (yj > Y) && X < ((xj - xi) * (Y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) px(x, y, typeof v === 'function' ? v(x, y) : v);
    }
  };
  switch (name) {
    case 'soft': disc(8, 8, 7.6, (x, y, t) => px(x, y, 1, Math.pow(1 - t, 1.6))); break;
    case 'dot': disc(8, 8, 3.2, (x, y, t) => px(x, y, t < 0.6 ? 1 : 0.8)); break;
    case 'star4':
      for (let i = -7; i <= 7; i++) { const a = 1 - Math.abs(i) / 8; px(8 + i, 8, 1, a); px(8, 8 + i, 1, a); px(7 + i, 7, 1, a * 0.6); }
      disc(8.5, 8.5, 2.2, (x, y) => px(x, y, 1));
      break;
    case 'ember': poly([[8, 1], [12, 7], [12.5, 11], [8, 15], [3.5, 11], [4, 7]], (x, y) => (y > 9 && Math.abs(x - 7.5) < 2.5 ? 1 : 0.8)); break;
    case 'bubble': disc(8, 8, 6.5, (x, y, t) => px(x, y, 1, t > 0.72 ? 1 : 0.18)); px(5, 5, 1); px(6, 5, 1); px(5, 6, 1); break;
    case 'leaf': poly([[8, 1], [13, 6], [12, 12], [8, 15], [4, 12], [3, 6]], (x, y) => (x === 7 || x === 8 ? 0.6 : 0.95)); break;
    case 'snow':
      for (let i = -6; i <= 6; i++) { px(8 + i, 8, 1); px(8, 8 + i, 1); }
      for (let i = -4; i <= 4; i++) { px(8 + i, 8 + i, 0.85); px(8 + i, 8 - i, 0.85); }
      [[8, 3], [8, 13], [3, 8], [13, 8]].forEach(([x, y]) => { px(x - 1, y, 1); px(x + 1, y, 1); px(x, y - 1, 1); px(x, y + 1, 1); });
      break;
    case 'bolt': poly([[10, 0], [4, 9], [8, 9], [5, 16], [13, 6], [9, 6], [12, 0]], 1); break;
    case 'puff':
      disc(8, 8, 7, (x, y, t) => { const n = hash3(x, y, 3); if (t < 0.75 || n > 0.45) px(x, y, 0.7 + n * 0.3, t < 0.85 ? 0.9 : 0.5); });
      break;
    case 'swirl':
      for (let a = 0; a < 540; a += 6) { const r = 1.5 + a / 90; const x = 8 + Math.cos((a * Math.PI) / 180) * r, y = 8 + Math.sin((a * Math.PI) / 180) * r; px(Math.round(x), Math.round(y), 1, 0.5 + a / 1080); }
      break;
    case 'wisp': poly([[8, 1], [12, 6], [12, 12], [10, 15], [8, 12], [6, 15], [4, 12], [4, 6]], (x, y) => (y < 8 ? 1 : 0.8)); px(6, 6, 0.2); px(10, 6, 0.2); break;
    case 'diamond': poly([[8, 1], [14, 8], [8, 15], [2, 8]], (x, y) => (x < 8 && y < 8 ? 1 : 0.8)); break;
    case 'spore': disc(8, 8, 3.5, (x, y) => px(x, y, 1)); disc(8, 8, 6.5, (x, y, t) => { if (t > 0.85) px(x, y, 1, 0.5); }); break;
    case 'heart': for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const X = (x + 0.5 - 8) / 5.8, Y = -(y + 0.5 - 6.8) / 5.8; const v = Math.pow(X * X + Y * Y - 1, 3) - X * X * Y * Y * Y; if (v <= 0) px(x, y, x < 7 && y < 6 ? 1 : 0.85); } break;
    case 'zee': for (let i = 0; i < 9; i++) { px(4 + i, 3, 1); px(4 + i, 4, 1); px(4 + i, 11, 1); px(4 + i, 12, 1); px(12 - i, 4 + Math.round(i * 7 / 8), 1); px(11 - i, 4 + Math.round(i * 7 / 8), 1); } break;
    case 'note': disc(6, 12, 2.8, (x, y) => px(x, y, 1)); for (let y = 2; y < 12; y++) { px(8, y, 1); } for (let x = 8; x < 13; x++) { px(x, 2, 1); px(x, 3, 1); } break;
    case 'drop': for (let y = 1; y < 16; y++) { const w = y < 8 ? (y - 1) * 0.65 : Math.sqrt(Math.max(0, 25 - (y - 10) ** 2)); for (let x = 0; x < 16; x++) if (Math.abs(x + 0.5 - 8) <= w) px(x, y, x < 7 && y > 7 && y < 11 ? 1 : 0.85); } break;
    case 'plus': for (let y = 2; y < 14; y++) for (let x = 6; x < 10; x++) { px(x, y, 1); px(y, x, 1); } break;
    case 'shard': poly([[8, 0], [12, 7], [9, 16], [5, 9]], (x, y) => (x < 8 ? 1 : 0.75)); break;
    case 'ring': disc(8, 8, 7.6, (x, y, t) => { if (t > 0.78) px(x, y, 1); }); break;
    case 'tbubble': disc(8, 9, 6, (x, y, t) => px(x, y, t > 0.7 ? 1 : 0.55, t > 0.7 ? 1 : 0.6)); px(5, 6, 1); px(6, 5, 1); break;
    case 'rock': poly([[4, 3], [11, 2], [14, 8], [12, 14], [5, 14], [2, 9]], (x, y) => (hash3(x, y, 9) > 0.7 ? 0.65 : x + y < 14 ? 1 : 0.8)); break;
    case 'feather': for (let y = 1; y < 15; y++) { const w = Math.sin(((y - 1) / 14) * Math.PI) * 4; for (let x = 0; x < 16; x++) if (Math.abs(x + 0.5 - 8) <= w) px(x, y, x === 7 || x === 8 ? 0.6 : 0.95); } break;
    case 'petal': disc(8, 9, 5.5, (x, y, t) => px(x, y, t < 0.5 ? 1 : 0.85)); px(8, 3, 0.9); px(7, 3, 0.9); px(8, 2, 0.9); break;
    case 'exclaim': for (let y = 1; y < 11; y++) for (let x = 6; x < 10; x++) px(x, y, 1); for (let y = 12; y < 15; y++) for (let x = 6; x < 10; x++) px(x, y, 1); break;
    case 'up': poly([[8, 1], [14, 8], [10, 8], [10, 15], [6, 15], [6, 8], [2, 8]], 1); break;
    case 'down': poly([[8, 15], [14, 8], [10, 8], [10, 1], [6, 1], [6, 8], [2, 8]], 1); break;
    case 'cstar': poly([[8, 1], [10, 6], [15, 6], [11, 9], [13, 15], [8, 11], [3, 15], [5, 9], [1, 6], [6, 6]], 1); break;
    case 'pixel': for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) px(x, y, 1); break;
    case 'star5': poly([[8, 0], [10.5, 5.5], [16, 6], [12, 10], [13.5, 16], [8, 13], [2.5, 16], [4, 10], [0, 6], [5.5, 5.5]], (x, y) => (y < 9 ? 1 : 0.85)); break;
    case 'spiral': for (let a = 0; a < 720; a += 5) { const r = a / 110; px(Math.round(8 + Math.cos((a * Math.PI) / 180) * r), Math.round(8 + Math.sin((a * Math.PI) / 180) * r), 1); } break;
    case 'streak': for (let y = 0; y < 16; y++) { const a = Math.sin((y / 15) * Math.PI); px(7, y, 1, a); px(8, y, 1, a); px(6, y, 0.7, a * 0.4); px(9, y, 0.7, a * 0.4); } break;
    case 'crescent': disc(8, 8, 7.5, (x, y, t) => { const d2 = Math.hypot(x + 0.5 - 10.5, y + 0.5 - 6); if (t > 0.55 && d2 > 6.2) px(x, y, 1, Math.min(1, (t - 0.55) * 4)); }); break;
    case 'glow': disc(8, 8, 7.9, (x, y, t) => px(x, y, 1, Math.pow(1 - t, 2.4))); break;
    case 'fang': poly([[2, 1], [14, 1], [12, 5], [10, 15], [8, 5], [6, 15], [4, 5]], (x, y) => (y < 4 ? 0.85 : 1)); break;
    case 'fist': disc(8, 8, 6, (x, y, t) => px(x, y, t < 0.7 ? 1 : 0.8)); for (let i = 0; i < 4; i++) px(4 + i * 2, 4, 0.6); break;
    case 'feather2': for (let y = 0; y < 16; y++) { const w = Math.sin((y / 15) * Math.PI) * 3.2; for (let x = 0; x < 16; x++) { const X = x + 0.5 - 8 - (y - 8) * 0.25; if (Math.abs(X) <= w) px(x, y, Math.abs(X) < 0.7 ? 0.6 : 1); } } break;
    case 'flare': for (let a = 0; a < 8; a++) { const ang = (a / 8) * Math.PI * 2; for (let r = 0; r < 8; r++) px(Math.round(8 + Math.cos(ang) * r), Math.round(8 + Math.sin(ang) * r), 1, 1 - r / 8); } disc(8, 8, 3, (x, y, t) => px(x, y, 1)); break;
    case 'hexa': poly([[8, 1], [14, 4.5], [14, 11.5], [8, 15], [2, 11.5], [2, 4.5]], (x, y) => (x === 2 || x === 13 || y < 3 || y > 13 ? 1 : 0.35)); break;
    case 'slash': for (let i = 0; i < 3; i++) for (let t = 0; t < 14; t++) { px(2 + t + i * 2 - 2, 14 - t, 1, 1 - Math.abs(t - 7) / 10); } break;
  }
}

export function buildAtlas() {
  const img = new Img(ATLAS, ATLAS);
  SPRITES.forEach((n, i) => {
    const ox = (i % COLS) * CELL, oy = Math.floor(i / COLS) * CELL;
    drawSprite(n, (x, y, v, a = 1) => { const g = clamp(v, 0, 1) * 255; img.set(ox + x, oy + y, [g, g, g], a * 255); });
  });
  return img;
}

// ------------------------------------------------------------------------------- effect builder
const TEX = 'textures/particle/dbmon_particles';
const rgbaN = (hex, a = 1) => { const [r, g, b] = hex2rgb(hex); return [+(r / 255).toFixed(3), +(g / 255).toFixed(3), +(b / 255).toFixed(3), a]; };

/**
 * o: { id, material: add|blend, sprite, sprites? (random pick), rate: {instant:n}|{steady:n, max}, life: {once:t}|{looping:true},
 *      shape: {sphere|box|disc|point, r, dir, offset}, speed, life_p, accel:[x,y,z], drag, size:[a,b] or expr, shrink, fade,
 *      colors: [hex...] gradient or 'var', spin, local }
 */
function effect(o) {
  const comps = {};
  if (o.init) comps['minecraft:emitter_initialization'] = { creation_expression: o.init };
  if (o.rate.instant !== undefined) comps['minecraft:emitter_rate_instant'] = { num_particles: o.rate.instant };
  else comps['minecraft:emitter_rate_steady'] = { spawn_rate: o.rate.steady, max_particles: o.rate.max || 50 };
  if (o.loop) comps['minecraft:emitter_lifetime_looping'] = { active_time: 1 };
  else comps['minecraft:emitter_lifetime_once'] = { active_time: o.active || 0.1 };
  if (o.local) comps['minecraft:emitter_local_space'] = { position: true, rotation: false };
  const sh = o.shape || { type: 'point' };
  const off = sh.offset || [0, 0, 0];
  if (sh.type === 'sphere') comps['minecraft:emitter_shape_sphere'] = { offset: off, radius: sh.r, surface_only: !!sh.surface, direction: sh.dir || 'outwards' };
  else if (sh.type === 'box') comps['minecraft:emitter_shape_box'] = { offset: off, half_dimensions: sh.half, surface_only: false, direction: sh.dir || 'outwards' };
  else if (sh.type === 'disc') comps['minecraft:emitter_shape_disc'] = { offset: off, radius: sh.r, surface_only: !!sh.surface, direction: sh.dir || 'outwards', plane_normal: 'y' };
  else comps['minecraft:emitter_shape_point'] = { offset: off, direction: sh.dir || [0, 1, 0] };
  comps['minecraft:particle_initial_speed'] = o.speed ?? 0;
  comps['minecraft:particle_lifetime_expression'] = { max_lifetime: o.plife ?? 1 };
  if (o.spin) comps['minecraft:particle_initial_spin'] = { rotation: 'math.random(0, 360)', rotation_rate: o.spin };
  comps['minecraft:particle_motion_dynamic'] = { linear_acceleration: o.accel || [0, 0, 0], linear_drag_coefficient: o.drag ?? 0, ...(o.spin ? { rotation_acceleration: 0, rotation_drag_coefficient: 0 } : {}) };
  const age = 'v.particle_age / v.particle_lifetime';
  const sz = o.size || 0.1;
  const sizeExpr = o.shrink === false ? `${sz}` : `${sz} * (1 - math.pow(${age}, 2))`;
  const sizeArr = o.w !== undefined ? [String(o.w), String(o.h)] : [sizeExpr, sizeExpr];
  const sprites = o.sprites || [o.sprite];
  const uvs = sprites.map(spriteUV);
  let uv;
  if (uvs.length === 1) uv = { texture_width: ATLAS, texture_height: ATLAS, uv: uvs[0], uv_size: [CELL, CELL] };
  else {
    // pick a sprite per particle: sprites must be consecutive in the atlas for this trick, so we
    // use a flipbook frozen at a random frame instead
    const first = Math.min(...sprites.map(idx));
    uv = { texture_width: ATLAS, texture_height: ATLAS, flipbook: { base_UV: spriteUV(SPRITES[first]), size_UV: [CELL, CELL], step_UV: [CELL, 0], frames_per_second: 0, max_frame: sprites.length, stretch_to_lifetime: false, loop: false } };
  }
  comps['minecraft:particle_appearance_billboard'] = { size: sizeArr, facing_camera_mode: o.facing || 'rotate_xyz', uv };
  if (o.colors === 'var') comps['minecraft:particle_appearance_tinting'] = { color: ['v.color.r', 'v.color.g', 'v.color.b', o.fade === false ? 'v.color.a' : `v.color.a * (1 - math.pow(${age}, 3))`] };
  else {
    const cols = o.colors || ['#ffffff'];
    const fade = o.fade !== false;
    if (cols.length === 1 && !fade) comps['minecraft:particle_appearance_tinting'] = { color: rgbaN(cols[0]) };
    else {
      const g = {};
      cols.forEach((c, i) => (g[(i / Math.max(1, cols.length - 1)).toFixed(2)] = rgbaN(c, 1)));
      if (fade) { const last = cols[cols.length - 1]; g['1.00'] = rgbaN(last, 0); if (cols.length === 1) g['0.00'] = rgbaN(cols[0], 1); }
      comps['minecraft:particle_appearance_tinting'] = { color: { interpolant: age, gradient: g } };
    }
  }
  if (o.lit) comps['minecraft:particle_appearance_lighting'] = {};
  if (o.collide) comps['minecraft:particle_motion_collision'] = { collision_radius: 0.05, coefficient_of_restitution: 0.2, collision_drag: 4 };
  return {
    format_version: '1.10.0',
    particle_effect: {
      description: { identifier: o.id, basic_render_parameters: { material: o.material === 'blend' ? 'particles_blend' : o.material === 'alpha' ? 'particles_alpha' : 'particles_add', texture: TEX } },
      components: comps,
    },
  };
}

// ------------------------------------------------------------------------------- definitions
const TYPE_FX = {
  beast: { sprites: ['star4'], mat: 'blend', cols: ['#fff8e8', '#d8c8a0'] },
  flame: { sprites: ['ember'], mat: 'add', cols: ['#fff4b0', '#ffb030', '#ff5a1a', '#a02008'], accel: [0, 2.5, 0] },
  aqua: { sprites: ['drop'], mat: 'blend', cols: ['#e0f8ff', '#5ab8ff', '#2a6ae0'], accel: [0, -6, 0] },
  leaf: { sprites: ['leaf'], mat: 'blend', cols: ['#c8f070', '#5ab838', '#2e7a24'], accel: [0, -1, 0], spin: 'math.random(-200, 200)' },
  volt: { sprites: ['bolt'], mat: 'add', cols: ['#ffffff', '#fff060', '#ffc010'] },
  frost: { sprites: ['snow'], mat: 'add', cols: ['#ffffff', '#c0f0ff', '#60c8ff'], accel: [0, -0.6, 0], spin: 'math.random(-90, 90)' },
  terra: { sprites: ['rock'], mat: 'blend', cols: ['#d8b078', '#a07040', '#6a4628'], accel: [0, -12, 0], lit: true, collide: true },
  gale: { sprites: ['swirl'], mat: 'blend', cols: ['#ffffff', '#d8f0f0', '#a8d8d0'], spin: 'math.random(200, 500)' },
  brawl: { sprites: ['star5'], mat: 'add', cols: ['#ffffff', '#ffb070', '#e05a2a'] },
  toxic: { sprites: ['tbubble'], mat: 'blend', cols: ['#e8b0ff', '#a050d8', '#5a2088'], accel: [0, 1.2, 0] },
  metal: { sprites: ['diamond'], mat: 'add', cols: ['#ffffff', '#d0dce8', '#8898b0'], spin: 'math.random(-300, 300)' },
  shade: { sprites: ['wisp'], mat: 'blend', cols: ['#6a5088', '#3a2458', '#140a20'], accel: [0, 0.8, 0] },
  lumen: { sprites: ['star4'], mat: 'add', cols: ['#ffffff', '#fff2a8', '#ffd060'] },
  spirit: { sprites: ['wisp'], mat: 'add', cols: ['#e8d8ff', '#a088ff', '#6048c8'], accel: [0, 1.5, 0] },
  swarm: { sprites: ['pixel'], mat: 'blend', cols: ['#e8f080', '#a8c030', '#607018'], accel: [0, -0.5, 0] },
  wyrm: { sprites: ['diamond'], mat: 'add', cols: ['#e0d8ff', '#8a6aff', '#3a28b0'], spin: 'math.random(-200, 200)' },
};

const AURA = {
  embers: { sprite: 'ember', mat: 'add', cols: ['#fff0a0', '#ff8a20', '#c03010'], speed: 0.4, accel: [0, 1.6, 0], plife: 'math.random(0.6, 1.2)', rate: 6 },
  bubbles: { sprite: 'bubble', mat: 'blend', cols: ['#e8fbff', '#8ad8ff'], speed: 0.2, accel: [0, 0.8, 0], plife: 'math.random(0.8, 1.6)', rate: 3 },
  leaves: { sprite: 'leaf', mat: 'blend', cols: ['#b8f070', '#58b038'], speed: 0.2, accel: [0, -0.5, 0], plife: 'math.random(1.2, 2.0)', rate: 2, spin: 'math.random(-120, 120)', lit: true },
  sparks: { sprite: 'bolt', mat: 'add', cols: ['#ffffff', '#fff060'], speed: 1.2, accel: [0, 0, 0], drag: 4, plife: 'math.random(0.15, 0.35)', rate: 4 },
  snow: { sprite: 'snow', mat: 'add', cols: ['#ffffff', '#c8f0ff'], speed: 0.1, accel: [0, -0.4, 0], plife: 'math.random(1.0, 2.0)', rate: 4, spin: 'math.random(-60, 60)' },
  dust: { sprite: 'puff', mat: 'blend', cols: ['#d8c098', '#a08060'], speed: 0.2, accel: [0, 0.2, 0], plife: 'math.random(0.8, 1.4)', rate: 2, lit: true },
  wind: { sprite: 'swirl', mat: 'blend', cols: ['#ffffff', '#d8f8f0'], speed: 0.8, accel: [0, 0.3, 0], drag: 1, plife: 'math.random(0.5, 1.0)', rate: 3, spin: 'math.random(200, 400)' },
  shadow: { sprite: 'wisp', mat: 'blend', cols: ['#5a4078', '#201030'], speed: 0.2, accel: [0, 0.7, 0], plife: 'math.random(0.8, 1.4)', rate: 5 },
  sparkle: { sprite: 'star4', mat: 'add', cols: ['#ffffff', '#fff4b8', '#ffd8f0'], speed: 0.05, accel: [0, 0.2, 0], plife: 'math.random(0.4, 0.9)', rate: 4 },
  spores: { sprite: 'spore', mat: 'blend', cols: ['#f0f8c0', '#c8e070'], speed: 0.1, accel: [0, 0.25, 0], plife: 'math.random(1.5, 2.5)', rate: 2 },
  wisps: { sprite: 'wisp', mat: 'add', cols: ['#d8f0ff', '#78a8ff'], speed: 0.15, accel: [0, 0.6, 0], plife: 'math.random(0.8, 1.6)', rate: 3 },
};
const AURA_SIZE = { s: { r: 0.35, k: 0.7, rate: 0.7 }, m: { r: 0.7, k: 1, rate: 1 }, l: { r: 1.3, k: 1.4, rate: 1.8 } };

export function buildParticles() {
  const out = {};
  const add = (o) => (out[o.id] = effect(o));
  // per-type move effects ----------------------------------------------------------------------
  for (const [t, F] of Object.entries(TYPE_FX)) {
    const base = { material: F.mat, sprites: F.sprites, colors: F.cols, spin: F.spin, lit: F.lit, collide: F.collide };
    add({ ...base, id: `dbmon:burst_${t}`, rate: { instant: 28 }, shape: { type: 'sphere', r: 0.25 }, speed: 'math.random(2.5, 6)', drag: 3.5, accel: F.accel || [0, 0, 0], plife: 'math.random(0.35, 0.8)', size: 0.16 });
    add({ ...base, id: `dbmon:trail_${t}`, rate: { instant: 3 }, shape: { type: 'sphere', r: 0.12 }, speed: 'math.random(0.1, 0.6)', drag: 2, accel: F.accel ? F.accel.map((v) => v * 0.3) : [0, 0, 0], plife: 'math.random(0.25, 0.5)', size: 0.14 });
    add({ ...base, id: `dbmon:rise_${t}`, rate: { instant: 22 }, shape: { type: 'disc', r: 'v.size', surface: true, dir: [0, 1, 0] }, speed: 'math.random(1.5, 3.5)', drag: 1.5, accel: [0, 1, 0], plife: 'math.random(0.6, 1.1)', size: 0.13 });
    add({ ...base, id: `dbmon:rain_${t}`, rate: { instant: 30 }, shape: { type: 'disc', r: 'v.size', offset: [0, 3.5, 0], dir: [0, -1, 0] }, speed: 'math.random(5, 9)', accel: [0, -6, 0], plife: 'math.random(0.5, 0.8)', size: 0.12 });
  }
  // cinematic move library (per type) ----------------------------------------------------------------
  // Script passes world-space deltas: v.dx v.dy v.dz (unit direction), v.len (distance), v.size.
  const DIRV = "v.dx = v.dx ?? 0; v.dy = v.dy ?? 0; v.dz = v.dz ?? 1; v.len = v.len ?? 3; v.size = v.size ?? 1;";
  for (const [t, F] of Object.entries(TYPE_FX)) {
    const base = { material: F.mat, sprites: F.sprites, colors: F.cols, spin: F.spin, lit: F.lit };
    const hot = F.cols;
    // energy gathering into the user (accelerating inward)
    add({ ...base, id: `dbmon:charge_${t}`, init: DIRV, active: 0.6, rate: { steady: 70, max: 120 }, shape: { type: 'sphere', r: 'v.size * 1.7', surface: true, dir: 'inwards' }, speed: 0.2, drag: -4.5, plife: 0.42, size: 0.13 });
    // beam: one long billboard from the midpoint, length = distance (outer glow + white core)
    add({ id: `dbmon:beam_${t}`, init: DIRV, material: 'add', sprite: 'glow', colors: [hot[0], hot[1], hot[hot.length - 1]], rate: { instant: 1 }, shape: { type: 'point', dir: ['v.dx', 'v.dy', 'v.dz'] }, speed: 0.001, plife: 0.16, w: '0.56 * v.len', h: `0.42 * v.size * (1 - math.pow(v.particle_age / v.particle_lifetime, 2) * 0.6)`, facing: 'lookat_direction' });
    add({ id: `dbmon:beamcore_${t}`, init: DIRV, material: 'add', sprite: 'streak', colors: ['#ffffff', hot[0]], rate: { instant: 1 }, shape: { type: 'point', dir: ['v.dx', 'v.dy', 'v.dz'] }, speed: 0.001, plife: 0.12, w: '0.52 * v.len', h: '0.14 * v.size', facing: 'lookat_direction' });
    // breath / stream: a sweeping cone that stops at the target
    add({ ...base, id: `dbmon:stream_${t}`, init: DIRV, active: 0.55, rate: { steady: 90, max: 160 }, shape: { type: 'point', dir: ['v.dx + math.random(-0.22, 0.22)', 'v.dy + math.random(-0.12, 0.18)', 'v.dz + math.random(-0.22, 0.22)'] }, speed: 'v.len * 2.4', drag: 2.6, accel: F.accel ? F.accel.map((v) => v * 0.2) : [0, 0, 0], plife: 'math.random(0.55, 0.85)', size: 0.2 });
    // big impact: fast pop, hard stop
    add({ ...base, id: `dbmon:impact_${t}`, init: DIRV, rate: { instant: 46 }, shape: { type: 'sphere', r: '0.15 * v.size' }, speed: 'math.random(5, 12) * v.size', drag: 6, accel: F.accel || [0, 0, 0], plife: 'math.random(0.3, 0.75)', size: 0.24, collide: F.collide });
    // pillar erupting upward
    add({ ...base, id: `dbmon:pillar_${t}`, init: DIRV, rate: { instant: 60 }, shape: { type: 'disc', r: 'v.size * 0.45', dir: [0, 1, 0] }, speed: 'math.random(6, 13)', drag: 2.2, accel: [0, -2, 0], plife: 'math.random(0.6, 1.1)', size: 0.22 });
    // spiralling vortex around a point (rising)
    add({ ...base, id: `dbmon:vortex_${t}`, init: DIRV, active: 0.8, rate: { steady: 60, max: 120 }, shape: { type: 'point', offset: ['math.sin(v.emitter_age * 900) * v.size', 'v.emitter_age * v.size * 1.6', 'math.cos(v.emitter_age * 900) * v.size'] }, speed: 0.3, accel: [0, 1.2, 0], plife: 0.6, size: 0.16 });
  }
  // shared cinematic pieces (colour from v.color, size from v.size)
  add({ id: 'dbmon:shockwave', init: DIRV, material: 'add', sprite: 'glow', colors: 'var', rate: { instant: 110 }, shape: { type: 'point', dir: ['math.sin(v.particle_random_1 * 360)', 0.02, 'math.cos(v.particle_random_1 * 360)'] }, speed: 'v.size * 11', drag: 5.5, plife: 0.55, size: 0.3 });
  add({ id: 'dbmon:flash', init: DIRV, material: 'add', sprite: 'glow', colors: 'var', rate: { instant: 1 }, shape: { type: 'point' }, speed: 0, plife: 0.28, w: '(0.4 + v.particle_age * 9) * v.size', h: '(0.4 + v.particle_age * 9) * v.size' });
  add({ id: 'dbmon:flare', init: DIRV, material: 'add', sprite: 'flare', colors: 'var', rate: { instant: 2 }, shape: { type: 'point' }, speed: 0, plife: 0.35, size: 'v.size', shrink: true, spin: 'math.random(-200, 200)' });
  add({ id: 'dbmon:speedlines', init: DIRV, material: 'add', sprite: 'streak', colors: ['#ffffff', '#dfefff'], rate: { instant: 16 }, shape: { type: 'sphere', r: 'v.size * 0.8', dir: ['-v.dx', '-v.dy', '-v.dz'] }, speed: 'math.random(10, 16)', drag: 1, plife: 0.22, w: 0.9, h: 0.05, facing: 'lookat_direction' });
  add({ id: 'dbmon:scorch', init: DIRV, material: 'blend', sprite: 'glow', colors: ['#1a1410', '#1a1410'], rate: { instant: 1 }, shape: { type: 'point' }, speed: 0, plife: 2.4, size: 'v.size', shrink: false, facing: 'emitter_transform_xz' });
  add({ id: 'dbmon:crescent', init: DIRV, material: 'add', sprite: 'crescent', colors: 'var', rate: { instant: 1 }, shape: { type: 'point' }, speed: 0, plife: 0.3, w: '(0.6 + v.particle_age * 4) * v.size', h: '(0.6 + v.particle_age * 4) * v.size', spin: 'math.random(-60, 60)' });
  add({ id: 'dbmon:fangs', init: DIRV, material: 'add', sprite: 'fang', colors: 'var', rate: { instant: 2 }, shape: { type: 'point', offset: [0, 0, 0] }, speed: 0, plife: 0.3, size: '0.7 * v.size', shrink: false });
  add({ id: 'dbmon:fist', init: DIRV, material: 'add', sprite: 'fist', colors: 'var', rate: { instant: 1 }, shape: { type: 'point' }, speed: 0, plife: 0.22, w: '(1.1 - v.particle_age * 2) * v.size', h: '(1.1 - v.particle_age * 2) * v.size' });
  add({ id: 'dbmon:hexshield', init: DIRV, material: 'add', sprites: ['hexa'], colors: 'var', rate: { instant: 70 }, shape: { type: 'sphere', r: 'v.size', surface: true }, speed: 0.05, plife: 0.8, size: 0.2, facing: 'rotate_xyz' });
  add({ id: 'dbmon:feathers', init: DIRV, material: 'blend', sprite: 'feather2', colors: 'var', rate: { instant: 18 }, shape: { type: 'sphere', r: 'v.size * 0.6' }, speed: 'math.random(1.5, 4)', accel: [0, -1.4, 0], drag: 1.6, plife: 'math.random(0.9, 1.6)', size: 0.2, spin: 'math.random(-160, 160)' });
  add({ id: 'dbmon:meteor_trail', init: DIRV, material: 'add', sprites: ['glow'], colors: ['#ffffff', '#ffd27a', '#ff6a1f', '#5a1a08'], rate: { instant: 6 }, shape: { type: 'sphere', r: '0.25 * v.size' }, speed: 'math.random(0.2, 1.2)', drag: 2, plife: 'math.random(0.35, 0.7)', size: '0.5 * v.size' });
  add({ id: 'dbmon:dust_ring', init: DIRV, material: 'blend', sprite: 'puff', colors: ['#d8c8a8', '#9a8a70'], rate: { instant: 40 }, shape: { type: 'point', dir: ['math.sin(v.particle_random_1 * 360)', 0.1, 'math.cos(v.particle_random_1 * 360)'] }, speed: 'v.size * 6', drag: 4, accel: [0, 0.6, 0], plife: 'math.random(0.6, 1.1)', size: 0.4, lit: true });
  // generic, colour from v.color ------------------------------------------------------------------
  add({ id: 'dbmon:ring', material: 'add', sprite: 'soft', colors: 'var', rate: { instant: 40 }, shape: { type: 'disc', r: 0.2, surface: true }, speed: 'v.size * 6', drag: 4, plife: 0.5, size: 0.18 });
  add({ id: 'dbmon:orb', material: 'add', sprite: 'soft', colors: 'var', rate: { instant: 1 }, plife: 0.12, size: 'v.size', shrink: false, fade: false });
  add({ id: 'dbmon:spark', material: 'add', sprite: 'star4', colors: 'var', rate: { instant: 10 }, shape: { type: 'sphere', r: 0.15 }, speed: 'math.random(1, 4)', drag: 4, plife: 'math.random(0.2, 0.45)', size: 0.12 });
  add({ id: 'dbmon:shield', material: 'add', sprite: 'soft', colors: 'var', rate: { instant: 60 }, shape: { type: 'sphere', r: 'v.size', surface: true, dir: 'outwards' }, speed: 0.1, plife: 0.6, size: 0.12 });
  add({ id: 'dbmon:stat_up', material: 'add', sprite: 'up', colors: 'var', rate: { instant: 10 }, shape: { type: 'disc', r: 'v.size', dir: [0, 1, 0] }, speed: 'math.random(1.5, 2.5)', drag: 1, plife: 0.8, size: 0.14 });
  add({ id: 'dbmon:stat_down', material: 'blend', sprite: 'down', colors: 'var', rate: { instant: 10 }, shape: { type: 'disc', r: 'v.size', offset: [0, 1.2, 0], dir: [0, -1, 0] }, speed: 'math.random(1.5, 2.5)', drag: 1, plife: 0.8, size: 0.14 });
  add({ id: 'dbmon:slash', material: 'add', sprite: 'slash', colors: 'var', rate: { instant: 3 }, shape: { type: 'sphere', r: 0.2 }, speed: 0, plife: 0.25, size: 'v.size', facing: 'rotate_xyz' });
  add({ id: 'dbmon:note', material: 'blend', sprite: 'note', colors: 'var', rate: { instant: 6 }, shape: { type: 'sphere', r: 0.4 }, speed: 'math.random(0.6, 1.2)', accel: [0, 0.8, 0], drag: 1, plife: 1.0, size: 0.16 });
  // battle / status -------------------------------------------------------------------------------
  add({ id: 'dbmon:hit', material: 'add', sprite: 'star4', colors: ['#ffffff', '#fff0b0'], rate: { instant: 8 }, shape: { type: 'sphere', r: 0.1 }, speed: 'math.random(2, 5)', drag: 5, plife: 0.25, size: 0.2 });
  add({ id: 'dbmon:hit_big', material: 'add', sprite: 'star5', colors: ['#ffffff', '#ffe060', '#ff8020'], rate: { instant: 16 }, shape: { type: 'sphere', r: 0.15 }, speed: 'math.random(3, 7)', drag: 4, plife: 0.35, size: 0.24 });
  add({ id: 'dbmon:faint', material: 'blend', sprite: 'puff', colors: ['#e8e8e8', '#a0a0a0'], rate: { instant: 18 }, shape: { type: 'disc', r: 'v.size', dir: 'outwards' }, speed: 'math.random(0.5, 1.5)', accel: [0, 0.5, 0], drag: 2, plife: 'math.random(0.6, 1.0)', size: 0.3, lit: true });
  add({ id: 'dbmon:status_brn', material: 'add', sprite: 'ember', colors: ['#fff0a0', '#ff7020', '#b02008'], rate: { instant: 8 }, shape: { type: 'sphere', r: 'v.size' }, speed: 0.3, accel: [0, 2, 0], plife: 0.7, size: 0.14 });
  add({ id: 'dbmon:status_psn', material: 'blend', sprite: 'tbubble', colors: ['#e0a0ff', '#8030c0'], rate: { instant: 8 }, shape: { type: 'sphere', r: 'v.size' }, speed: 0.3, accel: [0, 1.2, 0], plife: 0.9, size: 0.14 });
  add({ id: 'dbmon:status_par', material: 'add', sprite: 'bolt', colors: ['#ffffff', '#ffe040'], rate: { instant: 8 }, shape: { type: 'sphere', r: 'v.size', surface: true }, speed: 1, drag: 5, plife: 0.3, size: 0.14 });
  add({ id: 'dbmon:status_frz', material: 'add', sprite: 'shard', colors: ['#ffffff', '#a0e8ff'], rate: { instant: 10 }, shape: { type: 'sphere', r: 'v.size', surface: true }, speed: 0.2, plife: 0.8, size: 0.16 });
  add({ id: 'dbmon:status_slp', material: 'blend', sprite: 'zee', colors: ['#ffffff', '#c8d8ff'], rate: { instant: 3 }, shape: { type: 'point', offset: [0, 0.2, 0] }, speed: 0.6, accel: [0.3, 0.4, 0], drag: 0.5, plife: 1.4, size: 0.16 });
  add({ id: 'dbmon:status_cnf', material: 'add', sprite: 'cstar', colors: ['#fff8a0', '#ffd040'], rate: { instant: 5 }, shape: { type: 'disc', r: 0.35, surface: true }, speed: 0, plife: 0.9, size: 0.12, spin: 300 });
  add({ id: 'dbmon:heal', material: 'add', sprite: 'plus', colors: ['#d8ffd8', '#50e070'], rate: { instant: 14 }, shape: { type: 'disc', r: 'v.size' }, speed: 'math.random(0.8, 1.6)', accel: [0, 1, 0], drag: 1, plife: 1.0, size: 0.14 });
  add({ id: 'dbmon:levelup', material: 'add', sprite: 'up', colors: ['#fffbd0', '#ffd040', '#ff9a20'], rate: { instant: 18 }, shape: { type: 'disc', r: 'v.size', surface: true, dir: [0, 1, 0] }, speed: 'math.random(2, 3.5)', drag: 1.5, plife: 1.0, size: 0.16 });
  add({ id: 'dbmon:sendout', material: 'add', sprite: 'star4', colors: ['#ffffff', '#a8e8ff', '#5a9aff'], rate: { instant: 30 }, shape: { type: 'sphere', r: 0.3 }, speed: 'math.random(2, 5)', drag: 4, plife: 0.5, size: 0.18 });
  add({ id: 'dbmon:recall', material: 'add', sprite: 'soft', colors: ['#ff8a8a', '#ff3030'], rate: { instant: 30 }, shape: { type: 'sphere', r: 'v.size', surface: true, dir: 'inwards' }, speed: 'math.random(2, 3)', plife: 0.35, size: 0.14 });
  add({ id: 'dbmon:capture_flash', material: 'add', sprite: 'soft', colors: ['#ffffff', '#ffb0b0', '#ff4040'], rate: { instant: 40 }, shape: { type: 'sphere', r: 'v.size', surface: true, dir: 'inwards' }, speed: 'math.random(3, 5)', plife: 0.35, size: 0.16 });
  add({ id: 'dbmon:capture_success', material: 'add', sprite: 'star5', colors: ['#ffffff', '#fff060', '#ffb020'], rate: { instant: 24 }, shape: { type: 'sphere', r: 0.2 }, speed: 'math.random(2, 4)', accel: [0, -3, 0], drag: 2, plife: 0.9, size: 0.16 });
  add({ id: 'dbmon:capture_break', material: 'add', sprite: 'shard', colors: ['#ffffff', '#ff8a8a'], rate: { instant: 18 }, shape: { type: 'sphere', r: 0.2 }, speed: 'math.random(2, 5)', accel: [0, -6, 0], drag: 1.5, plife: 0.6, size: 0.12 });
  add({ id: 'dbmon:evolve_swirl', material: 'add', sprite: 'star4', colors: ['#ffffff', '#c8f0ff', '#78b8ff'], active: 0.35, rate: { steady: 30, max: 80 }, shape: { type: 'disc', r: 'v.size', surface: true, dir: [0, 1, 0] }, speed: 1.2, accel: [0, 0.8, 0], plife: 1.2, size: 0.14 });
  add({ id: 'dbmon:evolve_burst', material: 'add', sprite: 'star5', colors: ['#ffffff', '#e8f8ff', '#a0d0ff'], rate: { instant: 60 }, shape: { type: 'sphere', r: 'v.size' }, speed: 'math.random(3, 7)', drag: 3, plife: 'math.random(0.6, 1.2)', size: 0.2 });
  add({ id: 'dbmon:exclaim', material: 'blend', sprite: 'exclaim', colors: ['#ff3030'], fade: false, rate: { instant: 1 }, shape: { type: 'point' }, speed: 0, plife: 1.2, size: 0.35, shrink: false });
  add({ id: 'dbmon:hearts', material: 'blend', sprite: 'heart', colors: ['#ff8ab0', '#ff3a7a'], rate: { instant: 6 }, shape: { type: 'sphere', r: 0.4 }, speed: 0.6, accel: [0, 0.8, 0], drag: 1, plife: 1.0, size: 0.16 });
  add({ id: 'dbmon:coins', material: 'add', sprite: 'dot', colors: ['#fff8c0', '#ffd040'], rate: { instant: 12 }, shape: { type: 'sphere', r: 0.2 }, speed: 'math.random(2, 4)', accel: [0, -8, 0], plife: 0.8, size: 0.1 });
  add({ id: 'dbmon:badge_glow', material: 'add', sprite: 'star4', colors: ['#ffffff', '#ffe890', '#ffb030'], rate: { instant: 50 }, shape: { type: 'sphere', r: 1.2, surface: true, dir: 'outwards' }, speed: 1.5, drag: 1, plife: 1.5, size: 0.2 });
  // ambient (looping, attached to entities) ------------------------------------------------------
  add({ id: 'dbmon:sleep_z', material: 'blend', sprite: 'zee', colors: ['#ffffff', '#d8e4ff'], loop: true, rate: { steady: 0.8, max: 4 }, shape: { type: 'point' }, speed: 0.5, accel: [0.25, 0.3, 0], drag: 0.6, plife: 2.0, size: 0.15 });
  add({ id: 'dbmon:shiny_sparkle', material: 'add', sprite: 'star4', colors: ['#ffffff', '#fff2a0'], loop: true, rate: { steady: 1.2, max: 6 }, shape: { type: 'sphere', r: 0.6 }, speed: 0, plife: 0.6, size: 0.14, local: true });
  for (const [k, A] of Object.entries(AURA))
    for (const [s, Z] of Object.entries(AURA_SIZE))
      add({ id: `dbmon:aura_${k}_${s}`, material: A.mat, sprite: A.sprite, colors: A.cols, loop: true, rate: { steady: +(A.rate * Z.rate).toFixed(2), max: 30 }, shape: { type: 'sphere', r: Z.r }, speed: A.speed, accel: A.accel, drag: A.drag || 0, plife: A.plife, size: +(0.11 * Z.k).toFixed(3), spin: A.spin, lit: A.lit });
  // Mega Evolution ---------------------------------------------------------------------------------
  const MEGA = ['#ffffff', '#ffe066', '#ff7ad8', '#7af0ff'];
  const SHADOW = ['#ff3b5c', '#8a2be2', '#2a0d3a', '#08060c'];
  for (const [s, Z] of Object.entries(AURA_SIZE)) {
    add({ id: `dbmon:mega_aura_${s}`, material: 'add', sprites: ['star4', 'ember'], colors: MEGA, loop: true, rate: { steady: +(10 * Z.rate).toFixed(1), max: 60 }, shape: { type: 'disc', r: Z.r * 1.1, surface: true, dir: [0, 1, 0], offset: [0, -Z.r * 0.6, 0] }, speed: 'math.random(0.8, 1.6)', accel: [0, 1.2, 0], drag: 0.6, plife: 'math.random(0.6, 1.1)', size: +(0.12 * Z.k).toFixed(3) });
    add({ id: `dbmon:shadow_aura_${s}`, material: 'blend', sprite: 'wisp', colors: SHADOW, loop: true, rate: { steady: +(12 * Z.rate).toFixed(1), max: 70 }, shape: { type: 'disc', r: Z.r * 1.1, surface: true, dir: [0, 1, 0], offset: [0, -Z.r * 0.6, 0] }, speed: 'math.random(0.5, 1.2)', accel: [0, 1.4, 0], drag: 0.5, plife: 'math.random(0.7, 1.3)', size: +(0.16 * Z.k).toFixed(3) });
  }
  add({ id: 'dbmon:mega_cocoon', material: 'add', sprites: ['diamond', 'shard'], colors: MEGA, active: 0.3, rate: { steady: 90, max: 240 }, shape: { type: 'sphere', r: 'v.size', surface: true, dir: 'inwards' }, speed: 'v.size * 0.9', plife: 0.9, size: 0.16, spin: 'math.random(-400, 400)' });
  add({ id: 'dbmon:shadow_cocoon', material: 'blend', sprites: ['wisp'], colors: SHADOW, active: 0.3, rate: { steady: 90, max: 240 }, shape: { type: 'sphere', r: 'v.size', surface: true, dir: 'inwards' }, speed: 'v.size * 0.9', plife: 0.9, size: 0.2 });
  add({ id: 'dbmon:mega_burst', material: 'add', sprites: ['star5', 'star4'], colors: MEGA, rate: { instant: 120 }, shape: { type: 'sphere', r: 'v.size * 0.4' }, speed: 'math.random(6, 12)', drag: 3, plife: 'math.random(0.8, 1.5)', size: 0.24 });
  add({ id: 'dbmon:mega_shards', material: 'add', sprite: 'shard', colors: ['#ffffff', '#c8f8ff', '#ff9ae8'], rate: { instant: 60 }, shape: { type: 'sphere', r: 'v.size', surface: true }, speed: 'math.random(3, 7)', accel: [0, -9, 0], drag: 0.8, plife: 'math.random(0.8, 1.4)', size: 0.2, spin: 'math.random(-500, 500)', collide: true });
  add({ id: 'dbmon:shadow_burst', material: 'blend', sprites: ['wisp'], colors: SHADOW, rate: { instant: 120 }, shape: { type: 'sphere', r: 'v.size * 0.4' }, speed: 'math.random(5, 10)', drag: 2.5, plife: 'math.random(0.9, 1.6)', size: 0.3 });
  add({ id: 'dbmon:mega_beam', material: 'add', sprite: 'soft', colors: ['#ffffff', '#ffe8a0', '#ff8ae0'], rate: { instant: 90 }, shape: { type: 'disc', r: 'v.size * 0.35', dir: [0, 1, 0] }, speed: 'math.random(10, 22)', drag: 0.5, plife: 0.7, size: 0.4 });
  add({ id: 'dbmon:mega_sigil', material: 'add', sprite: 'ring', colors: ['#ffffff', '#ffe066', '#ff7ad8'], rate: { instant: 3 }, shape: { type: 'point' }, speed: 0, plife: 1.1, size: 'v.size * (0.4 + v.particle_age * 3.2)', shrink: false, facing: 'emitter_transform_xz' });
  add({ id: 'dbmon:mega_link', material: 'add', sprite: 'star4', colors: ['#ffffff', '#ffe066', '#7af0ff'], rate: { instant: 4 }, shape: { type: 'sphere', r: 0.08 }, speed: 0.2, drag: 2, plife: 0.45, size: 0.14 });
  add({ id: 'dbmon:mega_ring_glint', material: 'add', sprite: 'star4', colors: ['#ffffff', '#ffe066', '#ff7ad8'], rate: { instant: 14 }, shape: { type: 'sphere', r: 0.15 }, speed: 'math.random(1, 3)', drag: 3, plife: 0.6, size: 0.12 });
  // world / NPC ----------------------------------------------------------------------------------
  add({ id: 'dbmon:station', material: 'add', sprite: 'plus', colors: ['#ffd0e0', '#ff7aa8'], loop: true, rate: { steady: 2, max: 10 }, shape: { type: 'box', half: [0.35, 0.1, 0.35] }, speed: 0.4, accel: [0, 0.4, 0], plife: 1.2, size: 0.1 });
  // Dreamroot Grove ambience (spawned by script around players inside a grove)
  add({ id: 'dbmon:grove_mote', material: 'add', sprites: ['soft', 'star4'], colors: ['#d8fff8', '#9af0ff', '#c8a0ff'], rate: { instant: 7 }, shape: { type: 'box', half: [9, 2.5, 9], offset: [0, 1.5, 0] }, speed: 'math.random(0.1, 0.4)', accel: [0, 0.18, 0], drag: 0.3, plife: 'math.random(3, 5)', size: 0.1, shrink: false });
  add({ id: 'dbmon:grove_petal', material: 'blend', sprite: 'petal', colors: ['#ffd0ea', '#ff9ccc', '#e88ad0'], rate: { instant: 6 }, shape: { type: 'box', half: [10, 1, 10], offset: [0, 7, 0], dir: [0.3, -1, 0.1] }, speed: 0.4, accel: [0.25, -0.55, 0.12], drag: 0.6, plife: 'math.random(5, 7)', size: 0.11, shrink: false, spin: 'math.random(-120, 120)', lit: true });
  add({ id: 'dbmon:grove_shrine', material: 'add', sprite: 'star4', colors: ['#ffffff', '#b8f8ff', '#c8a0ff'], rate: { instant: 10 }, shape: { type: 'disc', r: 3, surface: true, dir: [0, 1, 0] }, speed: 'math.random(0.4, 1.2)', accel: [0, 0.3, 0], drag: 0.8, plife: 'math.random(1.2, 2)', size: 0.13 });
  // story cutscenes
  add({ id: 'dbmon:quest_beacon', material: 'add', sprites: ['star4', 'soft'], colors: ['#fff6c8', '#ffd24a', '#ff9a2a'], rate: { instant: 12 }, shape: { type: 'disc', r: 0.5, dir: [0, 1, 0] }, speed: 'math.random(2.5, 4)', drag: 0.25, accel: [0, 0.4, 0], plife: 'math.random(1.8, 2.6)', size: 0.14, shrink: false });
  add({ id: 'dbmon:hollow_smoke', material: 'blend', sprite: 'soft', colors: ['#2a1a3a', '#4a2a6a', '#14101c'], rate: { instant: 46 }, shape: { type: 'sphere', r: 0.7 }, speed: 'math.random(0.8, 2.6)', drag: 1.8, accel: [0, 0.7, 0], plife: 'math.random(1.0, 1.8)', size: 0.42, shrink: false });
  add({ id: 'dbmon:skybolt', material: 'add', sprite: 'streak', colors: ['#ffffff', '#c8f4ff', '#7ad8ff'], rate: { instant: 3 }, shape: { type: 'point', offset: ['math.random(-0.3, 0.3)', 9, 'math.random(-0.3, 0.3)'] }, speed: 0.001, plife: 0.28, w: 0.7, h: 18, facing: 'lookat_y' });
  add({ id: 'dbmon:dream_rise', material: 'add', sprites: ['star4', 'soft'], colors: ['#ffffff', '#ffd0f4', '#b8a0ff', '#8af0ff'], rate: { instant: 40 }, shape: { type: 'disc', r: 'v.size ?? 3', dir: [0, 1, 0] }, speed: 'math.random(1.5, 4.5)', drag: 0.4, accel: [0, 0.8, 0], plife: 'math.random(2, 3.4)', size: 0.15, shrink: false });
  add({ id: 'dbmon:portal', material: 'add', sprite: 'star4', colors: ['#ffffff', '#c0a0ff', '#7a50ff'], loop: true, rate: { steady: 12, max: 60 }, shape: { type: 'disc', r: 1.2, surface: true, dir: [0, 1, 0] }, speed: 0.8, accel: [0, 0.6, 0], plife: 1.5, size: 0.12 });
  return out;
}

export const TYPE_FX_KEYS = Object.keys(TYPE_FX);
